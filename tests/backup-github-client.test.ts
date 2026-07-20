/**
 * GitHub REST 封装单元测试（githubClient）
 *
 * 用 vi.fn 桩替换全局 fetch，按 URL+方法返回构造响应，覆盖：
 * - commitFiles 增量提交路径（已有 parent：带 base_tree、commit 带 parents、PATCH ref）
 * - commitFiles 空仓库路径（ref 404：无 base_tree、commit 无 parents、POST 创建 ref）
 * - getFileContent 的 base64/UTF-8 解码（含中文）
 * - 错误映射（401 → 友好中文提示）
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { commitFiles, getFileContent, validateRepo, GithubApiError } from '../src/core/backup/githubClient'

/** 一次被记录的请求 */
interface Call {
  url: string
  method: string
  body: Record<string, unknown> | null
}

let calls: Call[] = []

/** 构造一个 Response 桩 */
function res(status: number, data: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: `HTTP ${status}`,
    json: () => Promise.resolve(data)
  } as unknown as Response
}

/**
 * 安装 fetch 路由桩
 * @param router 根据 url/method 返回响应；返回 undefined 表示落默认 200 {}
 */
function installFetch(router: (url: string, method: string, body: Record<string, unknown> | null) => Response | undefined): void {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null
    calls.push({ url, method, body })
    return Promise.resolve(router(url, method, body) ?? res(200, {}))
  })
}

beforeEach(() => {
  calls = []
})

describe('commitFiles 增量提交（已有 parent）', () => {
  it('带 base_tree、commit 带 parents、用 PATCH 更新 ref', async () => {
    installFetch((url, method) => {
      if (url.includes('/git/ref/heads/') && method === 'GET') return res(200, { object: { sha: 'PARENT_SHA' } })
      if (url.includes('/git/commits/PARENT_SHA')) return res(200, { tree: { sha: 'BASE_TREE' } })
      if (url.endsWith('/git/blobs')) return res(201, { sha: 'BLOB' })
      if (url.endsWith('/git/trees')) return res(201, { sha: 'NEW_TREE' })
      if (url.endsWith('/git/commits')) return res(201, { sha: 'NEW_COMMIT' })
      if (url.includes('/git/refs/heads/')) return res(200, {})
      return undefined
    })

    const sha = await commitFiles('tok', 'me', 'repo', 'main', 'msg', [
      { path: 'dir/soul.md', content: 'A' },
      { path: 'dir/user.md', content: 'B' }
    ])

    expect(sha).toBe('NEW_COMMIT')
    const tree = calls.find((c) => c.url.endsWith('/git/trees'))
    expect(tree?.body?.base_tree).toBe('BASE_TREE')
    const commit = calls.find((c) => c.url.endsWith('/git/commits') && c.method === 'POST')
    expect(commit?.body?.parents).toEqual(['PARENT_SHA'])
    const ref = calls.find((c) => c.url.includes('/git/refs/heads/'))
    expect(ref?.method).toBe('PATCH')
    // 两个文件应各建一个 blob
    expect(calls.filter((c) => c.url.endsWith('/git/blobs')).length).toBe(2)
  })
})

describe('commitFiles 空仓库（ref 404）', () => {
  it('无 base_tree、commit 无 parents、用 POST 创建 ref', async () => {
    installFetch((url, method) => {
      if (url.includes('/git/ref/heads/') && method === 'GET') return res(404, { message: 'Not Found' })
      if (url.endsWith('/git/blobs')) return res(201, { sha: 'BLOB' })
      if (url.endsWith('/git/trees')) return res(201, { sha: 'NEW_TREE' })
      if (url.endsWith('/git/commits')) return res(201, { sha: 'INIT_COMMIT' })
      if (url.endsWith('/git/refs')) return res(201, {})
      return undefined
    })

    const sha = await commitFiles('tok', 'me', 'repo', 'main', 'msg', [{ path: 'soul.md', content: 'A' }])

    expect(sha).toBe('INIT_COMMIT')
    const tree = calls.find((c) => c.url.endsWith('/git/trees'))
    expect(tree?.body?.base_tree).toBeUndefined()
    const commit = calls.find((c) => c.url.endsWith('/git/commits') && c.method === 'POST')
    expect(commit?.body?.parents).toEqual([])
    // 创建 ref 用 POST /git/refs（非 PATCH）
    const createRef = calls.find((c) => c.url.endsWith('/git/refs') && c.method === 'POST')
    expect(createRef?.body?.ref).toBe('refs/heads/main')
    // 不应有 getCommitTreeSha 调用
    expect(calls.some((c) => c.url.includes('/git/commits/'))).toBe(false)
  })
})

describe('getFileContent', () => {
  it('正确 base64 解码含中文内容', async () => {
    const text = '# 灵魂\n你好，世界 🌏'
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    installFetch((url) => (url.includes('/contents/') ? res(200, { content: b64, encoding: 'base64' }) : undefined))
    const got = await getFileContent('tok', 'me', 'repo', 'main', 'dir/soul.md')
    expect(got).toBe(text)
  })

  it('404 返回 null', async () => {
    installFetch(() => res(404, { message: 'Not Found' }))
    const got = await getFileContent('tok', 'me', 'repo', 'main', 'x.md')
    expect(got).toBeNull()
  })
})

describe('错误映射', () => {
  it('401 抛出友好中文提示并带状态', async () => {
    installFetch(() => res(401, { message: 'Bad credentials' }))
    await expect(validateRepo('tok', 'me', 'repo')).rejects.toMatchObject({
      status: 401
    })
    await expect(validateRepo('tok', 'me', 'repo')).rejects.toThrow(/令牌无效或已过期/)
  })

  it('GithubApiError 是 Error 子类', () => {
    expect(new GithubApiError('x', 500)).toBeInstanceOf(Error)
  })
})
