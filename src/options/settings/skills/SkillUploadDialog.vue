<!--
  ZIP / 文件导入技能弹层
  支持 .zip（完整技能包，与导出互逆）/ .json / .md（SKILL.md）。
  ZIP 经 parseSkillZip 重建文件包后走 importPackage 整包落库；json/md 经 parseUpload 走 create。
  解析后展示预览与告警；高危命令自动标记高风险且默认停用；唯一性由服务层校验。
-->
<template>
  <SkillModal title="ZIP 导入" @close="emit('close')">
    <div class="upload">
      <label class="drop">
        <input type="file" accept=".zip,.json,.md" class="file-input" @change="onPick" />
        <UploadIcon :size="24" />
        <span class="drop-main">选择文件或拖入</span>
        <span class="drop-sub">支持 .zip 技能包，或 .json / SKILL.md（.md）</span>
      </label>

      <p v-if="parseError" class="error">{{ parseError }}</p>

      <!-- ZIP 包预览 -->
      <div v-if="zipPkg" class="preview">
        <div class="pv-row"><span class="k">类型</span><span class="v">ZIP 技能包</span></div>
        <div class="pv-row"><span class="k">标识</span><span class="v mono">{{ zipPkg.code }}</span></div>
        <div class="pv-row"><span class="k">文件</span><span class="v">{{ zipPkg.files.length }} 个</span></div>
      </div>

      <!-- json/md 单文件预览 -->
      <div v-else-if="parsed" class="preview">
        <div class="pv-row"><span class="k">名称</span><span class="v">{{ parsed.skill.name || '（缺省）' }}</span></div>
        <div class="pv-row"><span class="k">标识</span><span class="v mono">{{ parsed.skill.code || '（将自动生成）' }}</span></div>
        <div class="pv-row"><span class="k">风险</span><span class="v">{{ parsed.skill.riskLevel || 'L0' }}</span></div>
        <div v-if="parsed.skill.command" class="pv-row">
          <span class="k">命令</span><span class="v mono">{{ maskedCommand }}</span>
        </div>

        <ul v-if="parsed.warnings.length" class="warn-list">
          <li v-for="(w, i) in parsed.warnings" :key="i">⚠ {{ w }}</li>
        </ul>
      </div>
    </div>

    <template #footer>
      <button class="btn-ghost" type="button" @click="emit('close')">取消</button>
      <button
        class="btn-primary"
        type="button"
        :disabled="(!parsed && !zipPkg) || importing"
        @click="doImport"
      >
        {{ importing ? '导入中…' : '导入' }}
      </button>
    </template>
  </SkillModal>
</template>

<script setup lang="ts">
  import { ref, computed } from 'vue'
  import type { SkillPackage } from '../../../core/types'
  import { parseUpload, maskSecrets, type ParsedUpload } from '../../../core/skills/skillService'
  import { parseSkillZip } from '../../../core/skills/skillZipImport'
  import { useSkillsAdmin } from './useSkillsAdmin'
  import SkillModal from './SkillModal.vue'
  import { UploadIcon } from '../../../sidepanel/ui/icons'

  const emit = defineEmits<{ close: []; imported: [name: string] }>()
  const { create, importPackage, error } = useSkillsAdmin()

  /** json/md 单文件解析结果 */
  const parsed = ref<ParsedUpload | null>(null)
  /** zip 整包解析结果 */
  const zipPkg = ref<SkillPackage | null>(null)
  const parseError = ref<string | null>(null)
  const importing = ref(false)

  const maskedCommand = computed(() => maskSecrets(parsed.value?.skill.command ?? ''))

  /** 是否 .zip 文件（按扩展名） */
  function isZip(name: string): boolean {
    return /\.zip$/i.test(name)
  }

  /** 选择文件并解析（zip 走整包解压，json/md 走单文件解析） */
  async function onPick(e: Event): Promise<void> {
    parseError.value = null
    parsed.value = null
    zipPkg.value = null
    const file = (e.target as HTMLInputElement).files?.[0]
    if (!file) return
    try {
      if (isZip(file.name)) {
        const bytes = new Uint8Array(await file.arrayBuffer())
        zipPkg.value = parseSkillZip(bytes)
      } else {
        const text = await file.text()
        parsed.value = parseUpload(file.name, text)
      }
    } catch (err) {
      parseError.value = (err as Error)?.message ?? '解析失败'
    }
  }

  /** 导入落库（zip 走 importPackage 整包，json/md 走 create） */
  async function doImport(): Promise<void> {
    if (!parsed.value && !zipPkg.value) return
    importing.value = true
    parseError.value = null
    try {
      if (zipPkg.value) {
        const saved = await importPackage(zipPkg.value)
        if (saved) emit('imported', saved.name)
        else parseError.value = error.value ?? '导入失败，请检查 ZIP 包内容'
        return
      }
      const created = await create(parsed.value!.skill)
      if (created) {
        emit('imported', created.name)
      } else {
        // 服务层校验失败（如 code 重复）：经 useSkillsAdmin.error 暴露，展示到对话框内，避免静默无响应
        parseError.value = error.value ?? '导入失败，请检查文件内容'
      }
    } finally {
      importing.value = false
    }
  }
</script>

<style scoped>
  .upload {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .drop {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: center;
    padding: 28px 16px;
    color: var(--set-text-secondary);
    text-align: center;
    cursor: pointer;
    background: var(--set-page-bg);
    border: 1px dashed var(--set-border-strong);
    border-radius: 10px;
  }

  .drop:hover {
    border-color: var(--set-primary);
  }

  .file-input {
    display: none;
  }

  .drop-main {
    font-size: 14px;
    font-weight: 600;
    color: var(--set-text-primary);
  }

  .drop-sub {
    font-size: 12px;
  }

  .error {
    padding: 8px 12px;
    margin: 0;
    font-size: 13px;
    color: var(--set-danger);
    background: #fdeeee;
    border-radius: 8px;
  }

  .preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    background: var(--set-page-bg);
    border-radius: 8px;
  }

  .pv-row {
    display: flex;
    gap: 10px;
    font-size: 13px;
  }

  .pv-row .k {
    flex-shrink: 0;
    width: 48px;
    color: var(--set-text-secondary);
  }

  .pv-row .v {
    color: var(--set-text-primary);
    word-break: break-all;
  }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .warn-list {
    padding: 8px 0 0;
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 1.6;
    color: #d97706;
    list-style: none;
    border-top: 1px solid var(--set-border);
  }

  .btn-ghost,
  .btn-primary {
    height: 36px;
    padding: 0 16px;
    font-size: 13px;
    cursor: pointer;
    border-radius: 8px;
  }

  .btn-ghost {
    color: var(--set-text-secondary);
    background: var(--set-card-bg);
    border: 1px solid var(--set-border-strong);
  }

  .btn-primary {
    color: #fff;
    background: var(--set-primary);
    border: none;
  }

  .btn-primary:disabled {
    cursor: not-allowed;
    background: var(--set-text-placeholder);
  }
</style>
