<!--
  GitHub 云端备份卡片（S2：鉴权 + 仓库配置）
  未登录：填 client_id → 设备流程登录（展示 user_code + 打开链接 + 轮询）；或用 PAT 备用登录。
  已登录：展示 login、仓库配置（owner/repo/branch/dir）、启用开关、登出。
  备份间隔 / 立即备份 / 恢复 在 S3~S4 接入。
-->
<template>
  <article class="gh-card">
    <div class="gh-head">
      <span class="gh-icon"><RefreshIcon :size="18" /></span>
      <div class="gh-titles">
        <h2 class="gh-title">GitHub 云端备份</h2>
        <p class="gh-desc">soul.md · user.md · skill-memory.md · tool-memory.md</p>
      </div>
      <span class="gh-badge" :class="{ on: !!login }">{{ login ? '已连接' : '未连接' }}</span>
    </div>

    <!-- 未登录：登录区 -->
    <div v-if="!login" class="gh-body">
      <label class="gh-field">
        <span class="gh-label">OAuth App client_id</span>
        <input
          v-model="clientId"
          class="gh-input"
          type="text"
          placeholder="填写你自建 GitHub OAuth App 的 client_id"
          :disabled="deviceFlow.phase === 'requesting' || deviceFlow.phase === 'awaiting'"
        />
      </label>
      <p class="gh-hint">
        需在 GitHub「Settings → Developer settings → OAuth Apps」新建一个 App，勾选 Device Flow，
        把它的 client_id 填在上方（client_id 是公开值，可放心填写）。
      </p>

      <!-- 设备流程进行中：展示 user_code + 打开链接 + 轮询状态 -->
      <div v-if="deviceFlow.phase === 'awaiting'" class="gh-device">
        <p class="gh-device-tip">在打开的 GitHub 页面输入下面的验证码完成授权：</p>
        <div class="gh-code-row">
          <code class="gh-code">{{ deviceFlow.userCode }}</code>
          <button class="gh-mini" type="button" title="复制验证码" @click="onCopyCode">
            <CheckIcon v-if="copied" :size="15" />
            <CopyIcon v-else :size="15" />
          </button>
          <a class="gh-mini" :href="deviceFlow.verificationUri" target="_blank" rel="noopener" title="打开授权页">
            <LinkIcon :size="15" />
          </a>
        </div>
        <div class="gh-device-actions">
          <span class="gh-waiting">等待授权中…</span>
          <button class="gh-text-btn" type="button" @click="cancelDeviceFlow">取消</button>
        </div>
      </div>

      <button
        v-else
        class="gh-primary"
        type="button"
        :disabled="!clientId.trim() || deviceFlow.phase === 'requesting'"
        @click="onDeviceLogin"
      >
        {{ deviceFlow.phase === 'requesting' ? '正在申请设备码…' : '使用设备流程登录' }}
      </button>

      <p v-if="deviceFlow.phase === 'error'" class="gh-error">{{ deviceFlow.error }}</p>

      <!-- PAT 备用 -->
      <details class="gh-pat" :open="showPat" @toggle="showPat = ($event.target as HTMLDetailsElement).open">
        <summary class="gh-pat-summary">用个人访问令牌（PAT）登录（备用）</summary>
        <div class="gh-pat-body">
          <input
            v-model="patToken"
            class="gh-input"
            type="password"
            placeholder="粘贴 fine-grained PAT（需目标私有仓库 Contents 读写）"
          />
          <button class="gh-primary" type="button" :disabled="!patToken.trim() || patBusy" @click="onPatLogin">
            {{ patBusy ? '校验中…' : '使用令牌登录' }}
          </button>
          <p v-if="patError" class="gh-error">{{ patError }}</p>
        </div>
      </details>
    </div>

    <!-- 已登录：仓库配置区 -->
    <div v-else class="gh-body">
      <div class="gh-connected">
        <span class="gh-connected-login">已连接：<strong>{{ login }}</strong></span>
        <button class="gh-text-btn danger" type="button" @click="onLogout">
          <TrashIcon :size="14" /> 登出
        </button>
      </div>

      <div class="gh-repo-grid">
        <label class="gh-field">
          <span class="gh-label">仓库 owner</span>
          <input v-model="repo.owner" class="gh-input" type="text" placeholder="用户名或组织名" />
        </label>
        <label class="gh-field">
          <span class="gh-label">仓库名</span>
          <input v-model="repo.repo" class="gh-input" type="text" placeholder="建议使用私有仓库" />
        </label>
        <label class="gh-field">
          <span class="gh-label">分支</span>
          <input v-model="repo.branch" class="gh-input" type="text" placeholder="main" />
        </label>
        <label class="gh-field">
          <span class="gh-label">仓库内子目录</span>
          <input v-model="repo.dir" class="gh-input" type="text" placeholder="ag-memory-backup" />
        </label>
        <label class="gh-field">
          <span class="gh-label">定时推送间隔</span>
          <div class="gh-interval">
            <input v-model.number="repo.intervalValue" class="gh-input num" type="number" min="1" />
            <select v-model="repo.intervalUnit" class="gh-input">
              <option value="hour">小时</option>
              <option value="day">天</option>
            </select>
          </div>
        </label>
      </div>

      <div class="gh-repo-actions">
        <label class="gh-toggle">
          <input type="checkbox" :checked="config?.github.enabled" @change="onToggleEnabled" />
          <span>启用云端备份</span>
        </label>
        <div class="gh-btn-row">
          <button class="gh-ghost" type="button" @click="onSaveRepo">
            <CheckIcon v-if="repoSaved" :size="15" />
            <span>{{ repoSaved ? '已保存' : '保存仓库配置' }}</span>
          </button>
          <button
            class="gh-ghost"
            type="button"
            :disabled="pushing || !repo.owner.trim() || !repo.repo.trim()"
            @click="showRestore = true"
          >
            从云端恢复
          </button>
          <button
            class="gh-primary"
            type="button"
            :disabled="pushing || !repo.owner.trim() || !repo.repo.trim()"
            @click="onBackupNow"
          >
            {{ pushing ? '备份中…' : '立即备份' }}
          </button>
        </div>
      </div>

      <!-- 上次备份结果 -->
      <div v-if="lastResult" class="gh-result" :class="{ fail: !lastResult.ok }">
        <template v-if="lastResult.ok">
          <CheckIcon :size="14" />
          <span v-if="lastResult.skipped">内容无变化，已跳过（{{ fmtTime(lastResult.at) }}）</span>
          <span v-else>
            已备份 {{ lastResult.fileCount }} 个文件 · {{ fmtTime(lastResult.at) }}
            <template v-if="lastResult.commitSha">· {{ lastResult.commitSha.slice(0, 7) }}</template>
          </span>
        </template>
        <template v-else>
          <span>备份失败：{{ lastResult.error }}（{{ fmtTime(lastResult.at) }}）</span>
        </template>
      </div>

      <p class="gh-hint">
        启用后将按上面的间隔在后台定时推送（下限 15 分钟）；内容无变化的周期会自动跳过。
      </p>
    </div>

    <RestoreDialog v-if="showRestore" @close="showRestore = false" />
  </article>
</template>

<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue'
  import { useBackup } from './useBackup'
  import RestoreDialog from './RestoreDialog.vue'
  import { RefreshIcon, CopyIcon, LinkIcon, CheckIcon, TrashIcon } from '../../../sidepanel/ui/icons'

  const {
    config,
    deviceFlow,
    githubLogin,
    load,
    loginWithDevice,
    cancelDeviceFlow,
    loginWithPat,
    logout,
    updateGithub,
    resetDeviceFlow,
    pushing,
    runBackup
  } = useBackup()

  /** 已登录的 GitHub 用户名 */
  const login = githubLogin

  /** client_id 输入（未登录时填写；已登录若为 oauth 则回显） */
  const clientId = ref('')
  /** PAT 输入与展开态 */
  const patToken = ref('')
  const showPat = ref(false)
  /** PAT 登录中/错误 */
  const patBusy = ref(false)
  const patError = ref('')
  /** user_code 复制反馈 */
  const copied = ref(false)

  /** 仓库配置本地表单（含定时间隔） */
  const repo = ref<{
    owner: string
    repo: string
    branch: string
    dir: string
    intervalValue: number
    intervalUnit: 'hour' | 'day'
  }>({ owner: '', repo: '', branch: 'main', dir: 'ag-memory-backup', intervalValue: 1, intervalUnit: 'day' })
  const repoSaved = ref(false)

  onMounted(async () => {
    resetDeviceFlow() // 清掉上次遗留的成功/错误态（进行中的轮询不受影响）
    await load()
    const gh = config.value?.github
    if (gh) {
      if (gh.auth?.kind === 'oauth') clientId.value = gh.auth.clientId
      repo.value = {
        owner: gh.owner,
        repo: gh.repo,
        branch: gh.branch || 'main',
        dir: gh.dir || 'ag-memory-backup',
        intervalValue: gh.intervalValue || 1,
        intervalUnit: gh.intervalUnit || 'day'
      }
    }
  })

  /** 发起设备流程登录 */
  function onDeviceLogin(): void {
    void loginWithDevice(clientId.value)
  }

  /** 复制 user_code */
  async function onCopyCode(): Promise<void> {
    try {
      await navigator.clipboard.writeText(deviceFlow.userCode)
      copied.value = true
      setTimeout(() => (copied.value = false), 1500)
    } catch {
      /* 剪贴板不可用时忽略，用户可手动复制 */
    }
  }

  /** PAT 登录 */
  async function onPatLogin(): Promise<void> {
    patBusy.value = true
    patError.value = ''
    try {
      await loginWithPat(patToken.value)
      patToken.value = ''
      showPat.value = false
    } catch (e) {
      patError.value = (e as Error)?.message ?? '令牌校验失败'
    } finally {
      patBusy.value = false
    }
  }

  /** 保存仓库配置（含定时间隔；写入后 SW 会据 storage 变更重建 alarms） */
  async function onSaveRepo(): Promise<void> {
    await updateGithub({
      owner: repo.value.owner.trim(),
      repo: repo.value.repo.trim(),
      branch: repo.value.branch.trim() || 'main',
      dir: repo.value.dir.trim() || 'ag-memory-backup',
      intervalValue: Math.max(1, Math.floor(repo.value.intervalValue) || 1),
      intervalUnit: repo.value.intervalUnit
    })
    repoSaved.value = true
    setTimeout(() => (repoSaved.value = false), 1500)
  }

  /** 切换启用 */
  async function onToggleEnabled(e: Event): Promise<void> {
    await updateGithub({ enabled: (e.target as HTMLInputElement).checked })
  }

  /** 登出 */
  async function onLogout(): Promise<void> {
    await logout()
  }

  /** 上次备份结果 */
  const lastResult = computed(() => config.value?.github.lastResult ?? null)

  /** 立即备份 */
  async function onBackupNow(): Promise<void> {
    await runBackup()
  }

  /** 格式化时间戳为本地时间 */
  function fmtTime(ts: number): string {
    return new Date(ts).toLocaleString()
  }

  /** 恢复对话框开关 */
  const showRestore = ref(false)
</script>

<style scoped>
  .gh-card {
    padding: 18px;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 12px;
  }

  .gh-head {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .gh-icon {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: #2563eb;
    background: rgba(37, 99, 235, 0.12);
    border-radius: 10px;
  }

  .gh-titles {
    flex: 1;
    min-width: 0;
  }

  .gh-title {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .gh-desc {
    margin: 2px 0 0;
    overflow: hidden;
    font-size: 12px;
    color: var(--set-text-secondary);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .gh-badge {
    flex-shrink: 0;
    padding: 3px 10px;
    font-size: 12px;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 999px;
  }

  .gh-badge.on {
    color: var(--set-primary);
    background: var(--set-primary-light);
    border-color: transparent;
  }

  .gh-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 16px;
  }

  .gh-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .gh-label {
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .gh-input {
    padding: 8px 10px;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .gh-input:focus {
    border-color: var(--set-primary);
    outline: none;
  }

  .gh-interval {
    display: flex;
    gap: 8px;
  }

  .gh-input.num {
    width: 72px;
  }

  .gh-hint {
    margin: 0;
    font-size: 12px;
    line-height: 1.5;
    color: var(--set-text-placeholder);
  }

  .gh-primary {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    align-self: flex-start;
    padding: 8px 14px;
    font-size: 13px;
    color: #fff;
    cursor: pointer;
    background: var(--set-primary);
    border: none;
    border-radius: 8px;
  }

  .gh-primary:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .gh-error {
    margin: 0;
    font-size: 12px;
    color: var(--set-danger);
  }
  .gh-device {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 10px;
  }

  .gh-device-tip {
    margin: 0;
    font-size: 12px;
    color: var(--set-text-secondary);
  }

  .gh-code-row {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .gh-code {
    padding: 6px 12px;
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 2px;
    color: var(--set-text-primary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .gh-mini {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .gh-mini:hover {
    color: var(--set-primary);
    border-color: var(--set-primary);
  }

  .gh-device-actions {
    display: flex;
    gap: 12px;
    align-items: center;
  }

  .gh-waiting {
    font-size: 12px;
    color: var(--set-primary);
  }

  .gh-text-btn {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    padding: 4px 6px;
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
  }

  .gh-text-btn:hover {
    color: var(--set-text-primary);
  }

  .gh-text-btn.danger:hover {
    color: var(--set-danger);
  }

  .gh-pat {
    padding: 8px 0 0;
    border-top: 1px solid var(--set-border);
  }

  .gh-pat-summary {
    font-size: 12px;
    color: var(--set-text-secondary);
    cursor: pointer;
  }

  .gh-pat-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 10px;
  }

  .gh-connected {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .gh-connected-login {
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .gh-connected-login strong {
    color: var(--set-text-primary);
  }

  .gh-repo-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }

  @container backup-page (max-width: 560px) {
    .gh-repo-grid {
      grid-template-columns: 1fr;
    }
  }

  .gh-repo-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .gh-toggle {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
  }

  .gh-btn-row {
    display: flex;
    gap: 8px;
  }

  .gh-ghost {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    padding: 8px 14px;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .gh-ghost:hover {
    border-color: var(--set-primary);
  }

  .gh-result {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 8px 12px;
    font-size: 12px;
    color: var(--set-success);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border);
    border-radius: 8px;
  }

  .gh-result.fail {
    color: var(--set-danger);
  }
</style>
