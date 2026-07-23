<!--
  技能新建/编辑抽屉（全宽右侧滑出）——文件包编辑器
  头部：标题 + 副标题（name·code·启用徽标·version）+ 关闭。
  工具栏：分类/风险/启用 关键字段（写回 SKILL.md front-matter）+ 来源/最后更新 只读 chip + 运行测试/校验/保存。
  双栏：左 SkillFileTree，右 SkillFileEditor。底部：文件数·目录结构有效·自动保存 + 取消/保存修改。
-->
<template>
  <teleport to="body">
    <div class="drawer-mask" @click.self="tryClose">
      <section class="drawer" role="dialog" aria-modal="true" aria-label="编辑 Skill">
        <header class="drawer-head">
          <div class="head-main">
            <h2 class="head-title">{{ isNew ? '新建 Skill' : '编辑 Skill' }}</h2>
            <div v-if="ed" class="head-sub">
              <span class="sub-name">{{ ed.meta.value.name || '未命名' }}</span>
              <span class="sub-sep">·</span>
              <span class="sub-code">{{ ed.meta.value.code || '—' }}</span>
              <span class="sub-badge" :class="{ on: ed.enabled.value }">
                {{ ed.enabled.value ? '已启用' : '已停用' }}
              </span>
              <span class="sub-version">{{ ed.meta.value.version || 'v1.0.0' }}</span>
            </div>
          </div>
          <button class="head-close" type="button" aria-label="关闭" @click="tryClose">
            <CloseIcon :size="20" />
          </button>
        </header>
        <div v-if="ed" class="drawer-toolbar">
          <div class="tb-fields">
            <label class="tb-field">
              <span class="tb-label">分类</span>
              <select v-model="ed.category.value" class="tb-select">
                <option v-for="o in CATEGORY_OPTIONS" :key="o.value" :value="o.value">
                  {{ o.label }}
                </option>
              </select>
            </label>
            <label class="tb-field">
              <span class="tb-label">风险</span>
              <select v-model="ed.riskLevel.value" class="tb-select">
                <option v-for="r in RISK_OPTIONS" :key="r" :value="r">{{ r }}</option>
              </select>
            </label>
            <label class="tb-toggle">
              <input v-model="ed.enabled.value" type="checkbox" />
              <span class="tb-label">启用</span>
            </label>
            <span class="tb-chip">来源：{{ sourceLabel }}</span>
            <span class="tb-chip">最后更新：{{ updatedLabel }}</span>
          </div>

          <div class="tb-actions">
            <button class="tb-btn" type="button" :disabled="isNew" @click="onTest">
              <PlayIcon :size="15" />运行测试
            </button>
            <button class="tb-btn" type="button" @click="onValidate">
              <ShieldCheckIcon :size="15" />校验
            </button>
            <button class="tb-btn primary" type="button" :disabled="saving" @click="onSave">
              {{ saving ? '保存中…' : '保存' }}
            </button>
          </div>
        </div>

        <p v-if="error" class="drawer-error" role="alert">{{ error }}</p>

        <div class="drawer-body">
          <p v-if="loading" class="drawer-state">加载文件包…</p>
          <p v-else-if="loadError" class="drawer-state err">{{ loadError }}</p>
          <template v-else-if="ed">
            <SkillFileTree
              class="panel-tree"
              :files="ed.files.value"
              :empty-dirs="[...ed.emptyDirs.value]"
              :selected-path="ed.selectedPath.value"
              @select="ed.selectedPath.value = $event"
              @new-file="onNewFile"
              @new-folder="onNewFolder"
              @rename="onRename"
              @delete="onDelete"
            />
            <SkillFileEditor
              class="panel-editor"
              :code-label="pkgCode"
              :path="ed.selectedPath.value"
              :content="ed.selectedFile.value?.content ?? ''"
              :dirty="ed.dirtyPaths.value.has(ed.selectedPath.value)"
              @update:content="ed.setFileContent(ed.selectedPath.value, $event)"
              @rename="onRename"
              @delete="onDelete"
            />
          </template>
        </div>

        <footer v-if="ed" class="drawer-foot">
          <div class="foot-status">
            <span class="foot-item"><FileIcon :size="14" />{{ ed.files.value.length }} 个文件</span>
            <span class="foot-item" :class="ed.validation.value.valid ? 'ok' : 'bad'">
              {{ ed.validation.value.valid ? '目录结构有效' : '目录结构无效' }}
            </span>
            <span v-if="okHint" class="foot-item ok">{{ okHint }}</span>
          </div>
          <div class="foot-actions">
            <button class="foot-btn" type="button" @click="tryClose">取消</button>
            <button
              class="foot-btn primary"
              type="button"
              :disabled="saving || !ed.dirty.value"
              @click="onSave"
            >
              {{ saving ? '保存中…' : '保存修改' }}
            </button>
          </div>
        </footer>
      </section>
    </div>
  </teleport>
</template>

<script setup lang="ts">
  import { ref, computed, shallowRef, onMounted, onUnmounted } from 'vue'
  import type { SkillConfig, SkillCategory, SkillRiskLevel, SkillSource } from '../../../core/types'
  import * as skillService from '../../../core/skills/skillService'
  import { formatRelative } from '../../../core/util/time'
  import { CATEGORY_LABEL } from './skillMeta'
  import { useSkillEditor } from './useSkillEditor'
  import { useSettingsModal } from '../useSettingsModal'
  import SkillFileTree from './SkillFileTree.vue'
  import SkillFileEditor from './SkillFileEditor.vue'
  import { CloseIcon, PlayIcon, ShieldCheckIcon, FileIcon } from '../../../sidepanel/ui/icons'

  const props = defineProps<{ skill: SkillConfig | null }>()
  const emit = defineEmits<{ close: []; saved: [name: string]; test: [id: string] }>()

  const isNew = computed(() => !props.skill)
  const CATEGORY_OPTIONS = (Object.keys(CATEGORY_LABEL) as SkillCategory[]).map((value) => ({
    value,
    label: CATEGORY_LABEL[value]
  }))
  const RISK_OPTIONS: SkillRiskLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']
  const SOURCE_LABEL: Record<SkillSource, string> = {
    installed: '自定义',
    builtin: '内置',
    imported: '导入',
    hub: 'HUB'
  }

  // 编辑器实例在包加载完成后创建（useSkillEditor 仅用 ref/computed，post-mount 创建安全）
  const ed = shallowRef<ReturnType<typeof useSkillEditor> | null>(null)
  const loading = ref(true)
  const loadError = ref('')
  const error = ref('')
  const saving = ref(false)
  const pkgCode = ref('')

  const sourceLabel = computed(() => (ed.value ? SOURCE_LABEL[ed.value.pkg.value.source] : ''))
  const updatedLabel = computed(() =>
    ed.value ? (isNew.value ? '刚刚' : formatRelative(ed.value.pkg.value.updatedAt)) : ''
  )

  // 打开即计入全局模态态（布局根 inert，键盘无法 Tab 到侧边栏切页）
  const { openModal, closeModal } = useSettingsModal()

  onMounted(async () => {
    openModal()
    try {
      const source = props.skill
        ? await skillService.getPackageFiles(props.skill.code)
        : skillService.buildScaffoldPackage()
      if (!source) {
        loadError.value = '未找到该技能的文件包'
        return
      }
      pkgCode.value = source.code
      ed.value = useSkillEditor(source, isNew.value)
    } catch (e) {
      loadError.value = (e as Error)?.message ?? '加载失败'
    } finally {
      loading.value = false
    }
  })

  onUnmounted(() => {
    closeModal()
    if (hintTimer) clearTimeout(hintTimer)
  })

  /** 关闭前若有未保存改动则二次确认 */
  function tryClose(): void {
    if (ed.value?.dirty.value && !window.confirm('有未保存的改动，确定关闭并丢弃？')) return
    emit('close')
  }

  /** 保存整包 */
  async function onSave(): Promise<void> {
    if (!ed.value || saving.value) return
    error.value = ''
    saving.value = true
    try {
      const cfg = await ed.value.save()
      emit('saved', cfg.name)
    } catch (e) {
      error.value = (e as Error)?.message ?? '保存失败'
    } finally {
      saving.value = false
    }
  }

  /** 校验（不保存）：无误给出短暂成功提示，有误进错误条 */
  const okHint = ref('')
  let hintTimer: ReturnType<typeof setTimeout> | undefined
  function onValidate(): void {
    if (!ed.value) return
    const v = ed.value.validation.value
    if (v.valid) {
      error.value = ''
      okHint.value = '校验通过，目录结构有效'
      if (hintTimer) clearTimeout(hintTimer)
      hintTimer = setTimeout(() => (okHint.value = ''), 2400)
    } else {
      error.value = v.errors.join('；')
    }
  }

  /** 运行测试：仅对已保存技能有效（新建/未保存先提示保存） */
  function onTest(): void {
    if (isNew.value || !props.skill) {
      error.value = '请先保存后再运行测试'
      return
    }
    emit('test', props.skill.id)
  }

  // —— 文件操作（原生 prompt/confirm；本页为内部管理台，交互简单可靠） ——
  function onNewFile(): void {
    const name = window.prompt('新建文件（包内相对路径，如 references/api.md）')
    if (name?.trim()) ed.value?.createFile(name.trim())
  }
  function onNewFolder(): void {
    const name = window.prompt('新建文件夹名称')
    if (name?.trim()) ed.value?.createFolder(name.trim())
  }
  function onRename(path: string): void {
    const next = window.prompt('重命名为（包内相对路径）', path)
    if (next?.trim()) ed.value?.renameFile(path, next.trim())
  }
  function onDelete(path: string): void {
    if (window.confirm(`确定删除「${path}」？`)) ed.value?.deleteFile(path)
  }
</script>

<style scoped>
  .drawer-mask {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    justify-content: flex-end;
    background: rgb(0 0 0 / 32%);
  }

  .drawer {
    display: flex;
    flex-direction: column;
    width: calc(100vw - 200px);
    max-width: 1280px;
    height: 100vh;
    background: var(--set-card-bg);
    box-shadow: -12px 0 48px rgb(0 0 0 / 18%);
  }

  .drawer-head {
    display: flex;
    flex-shrink: 0;
    gap: 12px;
    align-items: flex-start;
    justify-content: space-between;
    padding: 18px 24px;
    border-bottom: 1px solid var(--set-border);
  }

  .head-title {
    margin: 0 0 4px;
    font-size: 18px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .head-sub {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .sub-code {
    font-family: 'SFMono-Regular', Consolas, monospace;
    color: var(--set-text-placeholder);
  }

  .sub-badge {
    padding: 1px 8px;
    font-size: 12px;
    color: var(--set-text-secondary);
    background: var(--set-page-bg);
    border-radius: 6px;
  }

  .sub-badge.on {
    color: #16a34a;
    background: #e9faf0;
  }

  .sub-version {
    font-size: 12px;
    color: var(--set-text-placeholder);
  }

  .head-close {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 8px;
  }

  .head-close:hover {
    background: var(--set-hover-bg);
  }

  .drawer-toolbar {
    display: flex;
    flex-wrap: wrap;
    flex-shrink: 0;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 12px 24px;
    background: var(--set-page-bg);
    border-bottom: 1px solid var(--set-border);
  }

  .tb-fields {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    align-items: center;
  }

  .tb-field,
  .tb-toggle {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .tb-toggle {
    cursor: pointer;
  }

  .tb-select {
    height: 30px;
    padding: 0 24px 0 8px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 7px;
  }

  .tb-chip {
    padding: 3px 10px;
    font-size: 12px;
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border);
    border-radius: 999px;
  }

  .tb-actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .tb-btn {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    height: 34px;
    padding: 0 14px;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .tb-btn:hover:not(:disabled) {
    border-color: var(--set-primary);
  }

  .tb-btn.primary {
    color: #fff;
    background: var(--set-primary);
    border-color: var(--set-primary);
  }

  .tb-btn.primary:hover:not(:disabled) {
    background: var(--set-primary-hover);
  }

  .tb-btn:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .drawer-error {
    flex-shrink: 0;
    padding: 8px 24px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fdeeee;
  }

  .drawer-body {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .drawer-state {
    padding: 40px 24px;
    margin: 0;
    font-size: 14px;
    color: var(--set-text-secondary);
  }

  .drawer-state.err {
    color: var(--set-danger);
  }

  .panel-tree {
    flex-shrink: 0;
    width: 300px;
    padding: 16px;
    overflow: hidden;
    border-right: 1px solid var(--set-border);
  }

  .panel-editor {
    flex: 1;
    min-width: 0;
    padding: 16px 20px;
  }

  .drawer-foot {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 12px 24px;
    border-top: 1px solid var(--set-border);
  }

  .foot-status {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: center;
    font-size: 13px;
    color: var(--set-text-secondary);
  }

  .foot-item {
    display: inline-flex;
    gap: 5px;
    align-items: center;
  }

  .foot-item.ok {
    color: #16a34a;
  }

  .foot-item.bad {
    color: var(--set-danger);
  }

  .foot-actions {
    display: flex;
    gap: 10px;
  }

  .foot-btn {
    height: 36px;
    padding: 0 18px;
    font-size: 13px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .foot-btn:hover:not(:disabled) {
    border-color: var(--set-primary);
  }

  .foot-btn.primary {
    color: #fff;
    background: var(--set-primary);
    border-color: var(--set-primary);
  }

  .foot-btn.primary:hover:not(:disabled) {
    background: var(--set-primary-hover);
  }

  .foot-btn:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  /* 窄屏（侧边栏挤压）：抽屉占满，左树收窄 */
  @media (max-width: 900px) {
    .drawer {
      width: 100vw;
    }

    .panel-tree {
      width: 240px;
    }
  }
</style>
