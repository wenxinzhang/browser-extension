<!--
  技能文件树（抽屉左栏）
  「技能目录」标题 + 搜索 + 新建文件/文件夹；由扁平 files[] + 空目录构建折叠树。
  文件可选中高亮、hover 显重命名/删除；SKILL.md 为事实源不可删改名。
-->
<template>
  <div class="file-tree">
    <div class="ft-head">
      <p class="ft-title">技能目录</p>
    </div>

    <div class="ft-toolbar">
      <label class="ft-search">
        <SearchIcon :size="15" class="ft-search-icon" />
        <input v-model="query" class="ft-search-input" type="search" placeholder="搜索文件" />
      </label>
    </div>

    <div class="ft-actions">
      <button class="ft-new" type="button" @click="emit('new-file')">
        <PlusIcon :size="14" />新建文件
      </button>
      <button class="ft-new" type="button" @click="emit('new-folder')">
        <FolderIcon :size="14" />新建文件夹
      </button>
    </div>

    <nav class="ft-list" aria-label="文件列表">
      <template v-for="row in rows" :key="row.kind + ':' + row.path">
        <button
          v-if="row.kind === 'dir'"
          class="ft-row dir"
          type="button"
          :style="{ paddingLeft: 8 + row.depth * 16 + 'px' }"
          @click="toggle(row.path)"
        >
          <ChevronRightIcon :size="14" class="ft-caret" :class="{ open: !collapsed.has(row.path) }" />
          <FolderIcon :size="15" class="ft-icon" />
          <span class="ft-name">{{ row.name }}</span>
        </button>

        <div
          v-else
          class="ft-row file"
          :class="{ active: row.path === selectedPath }"
          :style="{ paddingLeft: 8 + row.depth * 16 + 'px' }"
          @click="emit('select', row.path)"
        >
          <FileIcon :size="15" class="ft-icon" />
          <span class="ft-name">{{ row.name }}</span>
          <span class="ft-row-ops" @click.stop>
            <button
              v-if="!isSkillMd(row.path)"
              class="ft-op"
              type="button"
              title="重命名"
              @click="emit('rename', row.path)"
            >
              <EditIcon :size="13" />
            </button>
            <button
              v-if="!isSkillMd(row.path)"
              class="ft-op danger"
              type="button"
              title="删除"
              @click="emit('delete', row.path)"
            >
              <TrashIcon :size="13" />
            </button>
          </span>
        </div>
      </template>

      <p v-if="!rows.length" class="ft-empty">没有匹配的文件</p>
    </nav>
  </div>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import {
    SearchIcon,
    PlusIcon,
    FolderIcon,
    FileIcon,
    EditIcon,
    TrashIcon,
    ChevronRightIcon
  } from '../../../sidepanel/ui/icons'

  const props = defineProps<{
    /** 扁平文件列表（path 为包内相对路径） */
    files: { path: string }[]
    /** 仅 UI 的空文件夹（形如 'assets/template/'） */
    emptyDirs: string[]
    /** 当前选中文件路径 */
    selectedPath: string
  }>()

  const emit = defineEmits<{
    select: [path: string]
    'new-file': []
    'new-folder': []
    rename: [path: string]
    delete: [path: string]
  }>()

  const query = ref('')
  /** 折叠的目录集合（默认全展开） */
  const collapsed = ref<Set<string>>(new Set())

  function isSkillMd(path: string): boolean {
    return path.toLowerCase() === 'skill.md'
  }

  function toggle(dir: string): void {
    if (collapsed.value.has(dir)) collapsed.value.delete(dir)
    else collapsed.value.add(dir)
  }

  interface TreeRow {
    kind: 'dir' | 'file'
    path: string
    name: string
    depth: number
  }

  /**
   * 由扁平路径构建折叠树的可见行列表：
   * dir 在前、file 在后，各自字母序；折叠目录不展开子项；搜索时按文件名过滤并强制展开。
   */
  const rows = computed<TreeRow[]>(() => {
    const q = query.value.trim().toLowerCase()
    const filePaths = props.files
      .map((f) => f.path)
      .filter((p) => !q || p.toLowerCase().includes(q))

    // 收集所有目录（来自文件祖先 + 空目录及其祖先）
    const dirs = new Set<string>()
    const addAncestors = (segments: string[]): void => {
      for (let i = 1; i < segments.length; i++) dirs.add(segments.slice(0, i).join('/'))
    }
    for (const p of filePaths) addAncestors(p.split('/'))
    if (!q) {
      for (const d of props.emptyDirs) {
        const clean = d.replace(/\/+$/, '')
        if (clean) {
          dirs.add(clean)
          addAncestors(clean.split('/'))
        }
      }
    }

    // 每个目录（含根 ''）的直接子目录与子文件
    const childDirs = new Map<string, Set<string>>()
    const childFiles = new Map<string, string[]>()
    const parentOf = (path: string): string => {
      const i = path.lastIndexOf('/')
      return i === -1 ? '' : path.slice(0, i)
    }
    for (const d of dirs) {
      const parent = parentOf(d)
      if (!childDirs.has(parent)) childDirs.set(parent, new Set())
      childDirs.get(parent)!.add(d)
    }
    for (const f of filePaths) {
      const parent = parentOf(f)
      if (!childFiles.has(parent)) childFiles.set(parent, [])
      childFiles.get(parent)!.push(f)
    }

    const out: TreeRow[] = []
    const walk = (dir: string, depth: number): void => {
      const subDirs = [...(childDirs.get(dir) ?? [])].sort((a, b) => a.localeCompare(b))
      for (const sd of subDirs) {
        out.push({ kind: 'dir', path: sd, name: sd.split('/').pop() ?? sd, depth })
        if (q || !collapsed.value.has(sd)) walk(sd, depth + 1)
      }
      const subFiles = [...(childFiles.get(dir) ?? [])].sort((a, b) => a.localeCompare(b))
      for (const sf of subFiles) {
        out.push({ kind: 'file', path: sf, name: sf.split('/').pop() ?? sf, depth })
      }
    }
    walk('', 0)
    return out
  })
</script>

<style scoped>
  .file-tree {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }

  .ft-head {
    padding-bottom: 10px;
  }

  .ft-title {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
    color: var(--set-text-primary);
  }

  .ft-toolbar {
    padding-bottom: 8px;
  }

  .ft-search {
    position: relative;
    display: flex;
    align-items: center;
  }

  .ft-search-icon {
    position: absolute;
    left: 10px;
    color: var(--set-text-placeholder);
    pointer-events: none;
  }

  .ft-search-input {
    width: 100%;
    height: 34px;
    padding: 0 10px 0 30px;
    font-family: inherit;
    font-size: 13px;
    color: var(--set-text-primary);
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .ft-search-input:focus {
    background: var(--set-card-bg);
    border-color: var(--set-primary);
    outline: none;
  }

  .ft-actions {
    display: flex;
    gap: 8px;
    padding-bottom: 10px;
  }

  .ft-new {
    display: inline-flex;
    flex: 1;
    gap: 4px;
    align-items: center;
    justify-content: center;
    height: 32px;
    font-size: 12px;
    color: var(--set-text-primary);
    cursor: pointer;
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .ft-new:hover {
    border-color: var(--set-primary);
  }

  .ft-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .ft-row {
    display: flex;
    gap: 6px;
    align-items: center;
    width: 100%;
    padding: 6px 8px;
    font-size: 13px;
    color: var(--set-text-primary);
    text-align: left;
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 6px;
  }

  .ft-row:hover {
    background: var(--set-hover-bg);
  }

  .ft-row.file.active {
    color: var(--set-primary);
    background: var(--set-primary-light);
  }

  .ft-caret {
    flex-shrink: 0;
    color: var(--set-text-placeholder);
    transition: transform 0.15s;
  }

  .ft-caret.open {
    transform: rotate(90deg);
  }

  .ft-icon {
    flex-shrink: 0;
    color: var(--set-text-secondary);
  }

  .ft-name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ft-row-ops {
    display: none;
    flex-shrink: 0;
    gap: 2px;
  }

  .ft-row.file:hover .ft-row-ops {
    display: inline-flex;
  }

  .ft-op {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    color: var(--set-text-secondary);
    cursor: pointer;
    background: none;
    border: none;
    border-radius: 4px;
  }

  .ft-op:hover {
    background: var(--set-card-bg);
  }

  .ft-op.danger:hover {
    color: var(--set-danger);
  }

  .ft-empty {
    padding: 20px 8px;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
  }
</style>
