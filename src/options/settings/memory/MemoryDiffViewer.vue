<!--
  版本差异查看器
  对两段文本做行级 LCS 差异，标注新增/删除/未变。纯前端计算，无依赖。
-->
<template>
  <div class="diff">
    <p v-if="tooLarge" class="diff-toolarge">
      两个版本内容差异过大，已跳过逐行对比以避免卡顿。请直接切换到「查看内容」比对。
    </p>
    <template v-else>
      <div class="diff-legend">
        <span class="lg add">+ 新增</span>
        <span class="lg del">- 删除</span>
      </div>
      <pre class="diff-body"><code
      v-for="(row, i) in rows"
      :key="i"
      class="diff-line"
      :class="row.kind"
    >{{ prefix(row.kind) }}{{ row.text }}</code></pre>
    </template>
  </div>
</template>

<script setup lang="ts">
  import { computed } from 'vue'

  const props = defineProps<{
    /** 旧文本（左） */
    before: string
    /** 新文本（右） */
    after: string
  }>()

  /** 一行差异 */
  interface DiffRow {
    kind: 'add' | 'del' | 'same'
    text: string
  }

  /** 行级 LCS 差异：先求最长公共子序列长度表，再回溯生成增删标注 */
  function diffLines(a: string[], b: string[]): DiffRow[] {
    const m = a.length
    const n = b.length
    // dp[i][j] = a[i..] 与 b[j..] 的 LCS 长度
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }
    const rows: DiffRow[] = []
    let i = 0
    let j = 0
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        rows.push({ kind: 'same', text: a[i] })
        i++
        j++
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        rows.push({ kind: 'del', text: a[i] })
        i++
      } else {
        rows.push({ kind: 'add', text: b[j] })
        j++
      }
    }
    while (i < m) rows.push({ kind: 'del', text: a[i++] })
    while (j < n) rows.push({ kind: 'add', text: b[j++] })
    return rows
  }

  /** DP 单元格上限：超过则不做 O(m×n) LCS，降级为提示，避免卡死/OOM */
  const MAX_DIFF_CELLS = 2_000_000

  /** 是否超出规模保护（两侧行数乘积过大） */
  const tooLarge = computed(() => {
    const m = props.before.split('\n').length
    const n = props.after.split('\n').length
    return (m + 1) * (n + 1) > MAX_DIFF_CELLS
  })

  /** 差异行（规模过大时返回空，模板改走降级提示） */
  const rows = computed<DiffRow[]>(() =>
    tooLarge.value ? [] : diffLines(props.before.split('\n'), props.after.split('\n'))
  )

  /** 行前缀符号 */
  function prefix(kind: DiffRow['kind']): string {
    return kind === 'add' ? '+ ' : kind === 'del' ? '- ' : '  '
  }
</script>

<style scoped>
  .diff-toolarge {
    padding: 20px;
    margin: 0;
    font-size: 13px;
    color: var(--set-text-secondary);
    text-align: center;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .diff-legend {
    display: flex;
    gap: 16px;
    margin-bottom: 8px;
    font-size: 11px;
  }

  .lg.add {
    color: var(--set-success);
  }

  .lg.del {
    color: var(--set-danger);
  }

  .diff-body {
    max-height: 360px;
    padding: 12px;
    margin: 0;
    overflow: auto;
    background: var(--set-page-bg);
    border: 1px solid var(--set-border-strong);
    border-radius: 8px;
  }

  .diff-line {
    display: block;
    font-family: 'SFMono-Regular', Consolas, monospace;
    font-size: 12px;
    line-height: 1.6;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .diff-line.add {
    color: #15803d;
    background: #e9faf0;
  }

  .diff-line.del {
    color: #b91c1c;
    background: #fdeeee;
  }

  .diff-line.same {
    color: var(--set-text-secondary);
  }
</style>
