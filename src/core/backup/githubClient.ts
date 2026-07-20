/**
 * GitHub REST 封装 —— Git Data API 原子提交 + Contents API 读取
 *
 * 推送用 Git Data API：一次 commit 带多个文件的 blob，避免 Contents API 逐文件 PUT 的
 * “部分成功”半一致状态（见文档 §5.2）。恢复用 Contents API 逐文件 GET（见文档 §5.3）。
 *
 * 令牌由调用方（cloudBackup）解混淆后以明文传入，本模块不接触存储。
 * 扩展带 api.github.com 的 host 权限，fetch 不受网页 CORS 限制。
 */
const API = 'https://api.github.com'

/** 提交的单个文件 */
export interface CommitFile {
  /** 仓库内完整路径（如 ag-memory-backup/soul.md） */
  path: string
  /** 文件内容（UTF-8 文本） */
  content: string
}

/** GitHub API 错误（携带 HTTP 状态，供上层区分限流/鉴权失败等） */
export class GithubApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
    this.name = 'GithubApiError'
  }
}

/** 统一请求头 */
function headers(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json'
  }
}

/**
 * 统一 fetch：非 2xx 抛 GithubApiError（尽力读取 GitHub 的 message）。
 * @param token 明文令牌
 * @param path API 路径（以 / 开头）
 * @param init fetch 选项
 */
async function ghFetch(token: string, path: string, init?: RequestInit): Promise<Response> {
  let resp: Response
  try {
    resp = await fetch(`${API}${path}`, { ...init, headers: { ...headers(token), ...init?.headers } })
  } catch (e) {
    throw new GithubApiError(`网络请求失败：${(e as Error)?.message ?? ''}`, 0)
  }
  if (!resp.ok) {
    const body = (await resp.json().catch(() => ({}))) as { message?: string }
    const msg = body.message || resp.statusText || '请求失败'
    throw new GithubApiError(mapErrorMessage(resp.status, msg), resp.status)
  }
  return resp
}

/** 把状态码映射为更友好的中文提示 */
function mapErrorMessage(status: number, raw: string): string {
  if (status === 401) return '令牌无效或已过期，请重新连接 GitHub'
  if (status === 403) return `权限不足或触发限流：${raw}`
  if (status === 404) return '仓库或分支不存在，请检查仓库配置'
  if (status === 422) return `请求被拒绝：${raw}`
  return `GitHub 请求失败（HTTP ${status}）：${raw}`
}

/**
 * 校验仓库可访问，返回是否私有（供 UI 提示用公共仓库有隐私风险）。
 * @returns { private: boolean }
 */
export async function validateRepo(
  token: string,
  owner: string,
  repo: string
): Promise<{ private: boolean }> {
  const resp = await ghFetch(token, `/repos/${owner}/${repo}`)
  const data = (await resp.json()) as { private?: boolean }
  return { private: !!data.private }
}

/**
 * 取分支最新 commit sha；分支不存在（空仓库/新分支）时返回 null。
 */
export async function getRefSha(
  token: string,
  owner: string,
  repo: string,
  branch: string
): Promise<string | null> {
  try {
    const resp = await ghFetch(
      token,
      `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`
    )
    const data = (await resp.json()) as { object?: { sha?: string } }
    return data.object?.sha ?? null
  } catch (e) {
    if (e instanceof GithubApiError && e.status === 404) return null
    throw e
  }
}

/** 取某 commit 的 tree sha */
async function getCommitTreeSha(
  token: string,
  owner: string,
  repo: string,
  commitSha: string
): Promise<string> {
  const resp = await ghFetch(token, `/repos/${owner}/${repo}/git/commits/${commitSha}`)
  const data = (await resp.json()) as { tree?: { sha?: string } }
  if (!data.tree?.sha) throw new GithubApiError('读取 commit tree 失败', 0)
  return data.tree.sha
}

/** 创建 blob，返回 sha */
async function createBlob(
  token: string,
  owner: string,
  repo: string,
  content: string
): Promise<string> {
  const resp = await ghFetch(token, `/repos/${owner}/${repo}/git/blobs`, {
    method: 'POST',
    body: JSON.stringify({ content, encoding: 'utf-8' })
  })
  const data = (await resp.json()) as { sha?: string }
  if (!data.sha) throw new GithubApiError('创建 blob 失败', 0)
  return data.sha
}

/** 创建 tree（可基于 baseTree 增量），返回 tree sha */
async function createTree(
  token: string,
  owner: string,
  repo: string,
  baseTree: string | null,
  entries: Array<{ path: string; sha: string }>
): Promise<string> {
  const tree = entries.map((e) => ({ path: e.path, mode: '100644', type: 'blob', sha: e.sha }))
  const body: Record<string, unknown> = { tree }
  if (baseTree) body.base_tree = baseTree
  const resp = await ghFetch(token, `/repos/${owner}/${repo}/git/trees`, {
    method: 'POST',
    body: JSON.stringify(body)
  })
  const data = (await resp.json()) as { sha?: string }
  if (!data.sha) throw new GithubApiError('创建 tree 失败', 0)
  return data.sha
}

/** 创建 commit，返回 commit sha */
async function createCommit(
  token: string,
  owner: string,
  repo: string,
  message: string,
  treeSha: string,
  parents: string[]
): Promise<string> {
  const resp = await ghFetch(token, `/repos/${owner}/${repo}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message, tree: treeSha, parents })
  })
  const data = (await resp.json()) as { sha?: string }
  if (!data.sha) throw new GithubApiError('创建 commit 失败', 0)
  return data.sha
}

/** 更新（或创建）分支 ref 指向新 commit */
async function upsertRef(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  commitSha: string,
  create: boolean
): Promise<void> {
  if (create) {
    await ghFetch(token, `/repos/${owner}/${repo}/git/refs`, {
      method: 'POST',
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commitSha })
    })
  } else {
    await ghFetch(token, `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commitSha, force: false })
    })
  }
}

/**
 * 原子提交多个文件（Git Data API）。空仓库/新分支时创建初始提交与 ref。
 * @returns 新 commit sha
 */
export async function commitFiles(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  message: string,
  files: CommitFile[]
): Promise<string> {
  const parentSha = await getRefSha(token, owner, repo, branch)
  const baseTree = parentSha ? await getCommitTreeSha(token, owner, repo, parentSha) : null
  const entries: Array<{ path: string; sha: string }> = []
  for (const f of files) {
    const sha = await createBlob(token, owner, repo, f.content)
    entries.push({ path: f.path, sha })
  }
  const treeSha = await createTree(token, owner, repo, baseTree, entries)
  const commitSha = await createCommit(
    token,
    owner,
    repo,
    message,
    treeSha,
    parentSha ? [parentSha] : []
  )
  await upsertRef(token, owner, repo, branch, commitSha, !parentSha)
  return commitSha
}

/**
 * 读取仓库中某文件内容（Contents API，供恢复用）。不存在返回 null。
 * @param path 仓库内完整路径
 */
export async function getFileContent(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  path: string
): Promise<string | null> {
  try {
    // 按段编码路径，避免 dir/文件名含 ? # & 等破坏查询串
    const encodedPath = path.split('/').map(encodeURIComponent).join('/')
    const resp = await ghFetch(
      token,
      `/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`
    )
    const data = (await resp.json()) as { content?: string; encoding?: string }
    // 区分“字段缺失（非文件/异常）”与“合法空文件（content 为空串）”
    if (data.content === undefined) return null
    // GitHub 返回 base64（可能带换行）
    const b64 = data.content.replace(/\n/g, '')
    const bin = atob(b64)
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  } catch (e) {
    if (e instanceof GithubApiError && e.status === 404) return null
    throw e
  }
}
