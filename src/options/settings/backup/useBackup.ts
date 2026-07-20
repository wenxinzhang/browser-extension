/**
 * 备份与同步 页面 composable
 *
 * 收敛备份配置的读写与鉴权动作，供各卡片组件共享同一份响应式状态。
 * 模块级单例：整个备份分区共享。S2 先落 GitHub 鉴权；推送/恢复/本地在 S3~S6 扩展。
 */
import { computed, reactive, ref } from 'vue'
import {
  getBackupConfig,
  saveBackupConfig,
  obfuscateToken
} from '../../../core/backup/backupConfig'
import {
  requestDeviceCode,
  pollForToken,
  validatePat,
  DeviceFlowError,
  type DeviceCodeResult
} from '../../../core/backup/githubAuth'
import {
  runPush,
  buildRestorePlan,
  applyRestore,
  RestorePrecheckError,
  type RestoreApplyResult
} from '../../../core/backup/cloudBackup'
import {
  pickDirectory,
  writeToDirectory,
  isFsAccessSupported
} from '../../../core/backup/localBackup'
import type { BackupConfig, BackupResult, GithubAuth, RestorePlan } from '../../../core/backup/types'

/** 设备流程的实时阶段（驱动登录 UI） */
export type DeviceFlowPhase = 'idle' | 'requesting' | 'awaiting' | 'success' | 'error'

/** 当前配置（加载前为 null） */
const config = ref<BackupConfig | null>(null)
/** 是否已加载过 */
const loaded = ref(false)

/** 设备流程 UI 状态 */
const deviceFlow = reactive<{
  phase: DeviceFlowPhase
  userCode: string
  verificationUri: string
  error: string
}>({ phase: 'idle', userCode: '', verificationUri: '', error: '' })

/** 当前设备流程的取消控制器 */
let deviceAbort: AbortController | null = null

/** 是否已登录 GitHub */
const githubLogin = computed(() => config.value?.github.auth?.login ?? '')

/** 加载配置（幂等，重复调用只读一次） */
async function load(): Promise<void> {
  if (loaded.value) return
  config.value = await getBackupConfig()
  loaded.value = true
}

/** 强制重新读取配置 */
async function reload(): Promise<void> {
  config.value = await getBackupConfig()
  loaded.value = true
}

/** 把鉴权结果落库（令牌混淆存储），并刷新内存配置 */
async function persistAuth(auth: GithubAuth | null): Promise<void> {
  const stored: GithubAuth | null = auth
    ? { ...auth, token: obfuscateToken(auth.token) }
    : null
  await saveBackupConfig({ github: { auth: stored } })
  await reload()
}

/**
 * 通过设备流程登录 GitHub：申请设备码 → 展示 userCode → 轮询直至授权。
 * @param clientId 用户自建 OAuth App 的 client_id
 */
async function loginWithDevice(clientId: string): Promise<void> {
  deviceAbort?.abort()
  deviceAbort = new AbortController()
  deviceFlow.phase = 'requesting'
  deviceFlow.error = ''
  deviceFlow.userCode = ''
  try {
    const dc: DeviceCodeResult = await requestDeviceCode(clientId)
    deviceFlow.userCode = dc.userCode
    deviceFlow.verificationUri = dc.verificationUri
    deviceFlow.phase = 'awaiting'
    const auth = await pollForToken(clientId, dc, deviceAbort.signal)
    await persistAuth(auth)
    deviceFlow.phase = 'success'
  } catch (e) {
    if (e instanceof DeviceFlowError && e.code === 'aborted') {
      deviceFlow.phase = 'idle'
      return
    }
    deviceFlow.phase = 'error'
    deviceFlow.error = (e as Error)?.message ?? '登录失败'
  }
}

/** 取消进行中的设备流程 */
function cancelDeviceFlow(): void {
  deviceAbort?.abort()
  deviceAbort = null
  deviceFlow.phase = 'idle'
  deviceFlow.userCode = ''
  deviceFlow.error = ''
}

/**
 * 复位设备流程的残留状态（成功/错误态）。进行中（requesting/awaiting）时不动，
 * 避免打断正在轮询的登录。用于组件重新挂载时清掉上次遗留的错误提示。
 */
function resetDeviceFlow(): void {
  if (deviceFlow.phase === 'requesting' || deviceFlow.phase === 'awaiting') return
  deviceFlow.phase = 'idle'
  deviceFlow.userCode = ''
  deviceFlow.error = ''
}

/**
 * 用 PAT 登录（校验通过即存储）
 * @param token 个人访问令牌
 */
async function loginWithPat(token: string): Promise<void> {
  const auth = await validatePat(token)
  await persistAuth(auth)
}

/** 登出：清除鉴权凭据 */
async function logout(): Promise<void> {
  await persistAuth(null)
  cancelDeviceFlow()
}

/** 更新 GitHub 仓库配置字段 */
async function updateGithub(patch: Partial<BackupConfig['github']>): Promise<void> {
  await saveBackupConfig({ github: patch })
  await reload()
}

/** 立即推送到 GitHub（进行中标记 pushing；结果落配置后 reload 刷新 lastResult 展示） */
const pushing = ref(false)
async function runBackup(opts: { force?: boolean } = {}): Promise<BackupResult> {
  pushing.value = true
  try {
    const result = await runPush(opts)
    await reload()
    return result
  } finally {
    pushing.value = false
  }
}

// ============ 恢复 ============

/** 恢复计划（null=未加载） */
const restorePlan = ref<RestorePlan | null>(null)
/** 恢复态：拉取中 / 应用中 / 前置错误 */
const restoreLoading = ref(false)
const restoreApplying = ref(false)
const restoreError = ref('')

/** 拉取远端并生成恢复计划（打开对话框时调用） */
async function loadRestorePlan(): Promise<void> {
  restoreLoading.value = true
  restoreError.value = ''
  restorePlan.value = null
  try {
    restorePlan.value = await buildRestorePlan()
  } catch (e) {
    restoreError.value =
      e instanceof RestorePrecheckError
        ? e.message
        : (e as Error)?.message ?? '拉取云端文件失败'
  } finally {
    restoreLoading.value = false
  }
}

/** 清空恢复态（关闭对话框时调用） */
function clearRestore(): void {
  restorePlan.value = null
  restoreError.value = ''
  restoreApplying.value = false
}

/** 应用恢复（覆盖选中文件），返回逐文件结果 */
async function applyRestoreSelected(names: Set<string>): Promise<RestoreApplyResult[]> {
  if (!restorePlan.value) return []
  restoreApplying.value = true
  try {
    return await applyRestore(restorePlan.value, names)
  } finally {
    restoreApplying.value = false
  }
}

// ============ 本地磁盘（通道 A：文件系统访问 API） ============

/** 文件系统访问 API 是否可用（决定通道 A 的 UI 是否可交互） */
const fsSupported = isFsAccessSupported()
/** 通道 A 立即写盘中 / 错误 */
const localWriting = ref(false)
const localError = ref('')

/** 选择备份目录（通道 A），成功后 reload 刷新展示名 */
async function pickBackupDirectory(): Promise<void> {
  localError.value = ''
  try {
    const label = await pickDirectory()
    if (label) await reload()
  } catch (e) {
    localError.value = (e as Error)?.message ?? '选择目录失败'
  }
}

/** 立即写入本地目录（通道 A，交互式：权限失效时允许弹窗申请） */
async function writeLocalNow(): Promise<void> {
  localWriting.value = true
  localError.value = ''
  try {
    await writeToDirectory({ interactive: true })
    await reload()
  } catch (e) {
    localError.value = (e as Error)?.message ?? '写入失败'
  } finally {
    localWriting.value = false
  }
}

/** 更新本地备份配置字段 */
async function updateLocal(patch: Partial<BackupConfig['local']>): Promise<void> {
  await saveBackupConfig({ local: patch })
  await reload()
}

/** 备份分区 composable */
export function useBackup() {
  return {
    config,
    loaded,
    deviceFlow,
    githubLogin,
    load,
    reload,
    loginWithDevice,
    cancelDeviceFlow,
    loginWithPat,
    logout,
    updateGithub,
    resetDeviceFlow,
    pushing,
    runBackup,
    restorePlan,
    restoreLoading,
    restoreApplying,
    restoreError,
    loadRestorePlan,
    clearRestore,
    applyRestoreSelected,
    fsSupported,
    localWriting,
    localError,
    pickBackupDirectory,
    writeLocalNow,
    updateLocal
  }
}
