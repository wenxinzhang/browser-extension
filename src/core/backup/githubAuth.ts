/**
 * GitHub 鉴权 —— OAuth 设备流程（Device Flow）+ PAT 校验
 *
 * 纯扩展无后端，标准授权码流程需 client secret，无法安全实现；设备流程只需公开的
 * client_id，是唯一安全可行的 OAuth（见文档 §5.1）。用户需自建 GitHub OAuth App 并填 client_id。
 *
 * 扩展带 github.com / api.github.com 的 host 权限，fetch 不受网页 CORS 限制。
 * 令牌构造为 GithubAuth 后由调用方（backupConfig）混淆存储，本模块不落存储。
 */
import type { GithubAuth } from './types'

/** 设备码申请端点 */
const DEVICE_CODE_URL = 'https://github.com/login/device/code'
/** 令牌轮询端点 */
const TOKEN_URL = 'https://github.com/login/oauth/access_token'
/** 用户信息端点 */
const USER_URL = 'https://api.github.com/user'
/** 设备流程授权类型 */
const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code'
/** 申请的权限范围（私有仓库读写） */
export const OAUTH_SCOPE = 'repo'

/** 设备码申请结果 */
export interface DeviceCodeResult {
  deviceCode: string
  /** 展示给用户输入的码 */
  userCode: string
  /** 用户输码的页面（通常 https://github.com/login/device） */
  verificationUri: string
  /** 有效期（秒） */
  expiresIn: number
  /** 建议轮询间隔（秒） */
  interval: number
}

/** 轮询错误：携带机器可读的原因码，便于 UI 区分处理 */
export class DeviceFlowError extends Error {
  constructor(
    message: string,
    /** 'expired' | 'denied' | 'aborted' | 'network' | 'unknown' */
    readonly code: 'expired' | 'denied' | 'aborted' | 'network' | 'unknown'
  ) {
    super(message)
    this.name = 'DeviceFlowError'
  }
}

/**
 * 申请设备码（第一步）。UI 拿到后展示 userCode 并打开 verificationUri，随后调 pollForToken。
 * @param clientId 用户自建 OAuth App 的 client_id
 */
export async function requestDeviceCode(clientId: string): Promise<DeviceCodeResult> {
  const id = clientId.trim()
  if (!id) throw new DeviceFlowError('请先填写 OAuth App 的 client_id', 'unknown')
  let resp: Response
  try {
    resp = await fetch(DEVICE_CODE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ client_id: id, scope: OAUTH_SCOPE })
    })
  } catch (e) {
    throw new DeviceFlowError(`网络请求失败：${(e as Error)?.message ?? ''}`, 'network')
  }
  if (!resp.ok) {
    throw new DeviceFlowError(`申请设备码失败（HTTP ${resp.status}），请检查 client_id`, 'unknown')
  }
  const data = (await resp.json()) as {
    device_code?: string
    user_code?: string
    verification_uri?: string
    expires_in?: number
    interval?: number
    error?: string
    error_description?: string
  }
  if (data.error || !data.device_code || !data.user_code) {
    throw new DeviceFlowError(data.error_description || data.error || '申请设备码返回异常', 'unknown')
  }
  return {
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUri: data.verification_uri || 'https://github.com/login/device',
    expiresIn: data.expires_in ?? 900,
    interval: data.interval ?? 5
  }
}

/** sleep（可被 AbortSignal 打断；正常 resolve 时解绑监听，避免累积闭包） */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DeviceFlowError('已取消', 'aborted'))
    let t: ReturnType<typeof setTimeout>
    const onAbort = (): void => {
      clearTimeout(t)
      reject(new DeviceFlowError('已取消', 'aborted'))
    }
    t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * 轮询换取 access_token（第二步，用户授权后成功返回）。
 * 处理 authorization_pending（继续等）、slow_down（加大间隔）、expired_token、access_denied。
 * @param clientId client_id
 * @param dc requestDeviceCode 的结果
 * @param signal 取消信号（用户点“取消”时中断）
 * @returns 组装好的 GithubAuth（token 为明文，交由存储层混淆）
 */
export async function pollForToken(
  clientId: string,
  dc: DeviceCodeResult,
  signal?: AbortSignal
): Promise<GithubAuth> {
  let intervalMs = Math.max(dc.interval, 1) * 1000
  const deadline = Date.now() + dc.expiresIn * 1000
  while (Date.now() < deadline) {
    await sleep(intervalMs, signal)
    let resp: Response
    try {
      resp = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          client_id: clientId.trim(),
          device_code: dc.deviceCode,
          grant_type: DEVICE_GRANT_TYPE
        }),
        signal
      })
    } catch (e) {
      // 取消导致的中断作为 aborted 上抛（供 UI 静默回到 idle），其余归为网络错误
      if (signal?.aborted) throw new DeviceFlowError('已取消', 'aborted')
      throw new DeviceFlowError(`网络请求失败：${(e as Error)?.message ?? ''}`, 'network')
    }
    const data = (await resp.json().catch(() => ({}))) as {
      access_token?: string
      scope?: string
      error?: string
    }
    if (data.access_token) {
      const login = await fetchGithubLogin(data.access_token)
      return {
        kind: 'oauth',
        clientId: clientId.trim(),
        token: data.access_token,
        scope: data.scope || OAUTH_SCOPE,
        login
      }
    }
    switch (data.error) {
      case 'authorization_pending':
        break // 用户尚未授权，继续等
      case 'slow_down':
        intervalMs += 5000 // 被要求放慢
        break
      case 'expired_token':
        throw new DeviceFlowError('设备码已过期，请重新发起登录', 'expired')
      case 'access_denied':
        throw new DeviceFlowError('授权被拒绝', 'denied')
      default:
        throw new DeviceFlowError(data.error || '轮询令牌失败', 'unknown')
    }
  }
  throw new DeviceFlowError('登录超时，请重新发起', 'expired')
}

/**
 * 用令牌取 GitHub 登录名（同时用作 PAT 校验）。
 * @param token access_token 或 PAT（明文）
 * @returns login
 */
export async function fetchGithubLogin(token: string): Promise<string> {
  let resp: Response
  try {
    resp = await fetch(USER_URL, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    })
  } catch (e) {
    throw new DeviceFlowError(`网络请求失败：${(e as Error)?.message ?? ''}`, 'network')
  }
  if (resp.status === 401 || resp.status === 403) {
    throw new DeviceFlowError('令牌无效或权限不足', 'denied')
  }
  if (!resp.ok) throw new DeviceFlowError(`校验令牌失败（HTTP ${resp.status}）`, 'unknown')
  const user = (await resp.json()) as { login?: string }
  if (!user.login) throw new DeviceFlowError('未能读取 GitHub 用户信息', 'unknown')
  return user.login
}

/**
 * 校验 PAT（个人访问令牌）并组装 GithubAuth。
 * @param token 用户粘贴的 PAT（明文）
 */
export async function validatePat(token: string): Promise<GithubAuth> {
  const t = token.trim()
  if (!t) throw new DeviceFlowError('请填写个人访问令牌', 'unknown')
  const login = await fetchGithubLogin(t)
  return { kind: 'pat', token: t, login }
}
