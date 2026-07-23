/**
 * 技能 HUB 目录（mock）
 *
 * 「HUB 导入」的可安装技能清单。远程市场后端尚未接入，这里以本地静态目录代替，
 * 供管理台 HUB 弹层展示与一键安装。安装即把对应 SkillPackage 经 savePackage 落库
 * （source='hub'，带 remoteVersion 供「待更新」比对）。接入真实后端后替换本模块即可。
 */
import type { SkillPackage } from '../types'
import { byteLength } from './skillPackage'

/** HUB 目录条目（展示 + 可构造成 SkillPackage 安装） */
export interface HubCatalogItem {
  code: string
  name: string
  icon: string
  description: string
  category: string
  riskLevel: string
  version: string
  /** HUB 溯源标识（仓库地址 + 子目录） */
  hubRef: string
}

/** 静态 HUB 目录 */
export const HUB_CATALOG: readonly HubCatalogItem[] = [
  {
    code: 'web-summarizer',
    name: '网页摘要',
    icon: '📰',
    description: '抓取当前网页正文并生成结构化摘要，支持长文分段与要点提取。',
    category: 'generation',
    riskLevel: 'L1',
    version: 'v1.2.0',
    hubRef: 'github.com/agent-hub/skills/web-summarizer'
  },
  {
    code: 'translate-selection',
    name: '划词翻译',
    icon: '🌐',
    description: '自动检测并翻译选中文本，支持多语言互译与术语保留。',
    category: 'generation',
    riskLevel: 'L0',
    version: 'v1.0.3',
    hubRef: 'github.com/agent-hub/skills/translate-selection'
  },
  {
    code: 'table-extractor',
    name: '表格提取',
    icon: '📊',
    description: '识别页面中的表格并导出为 CSV / JSON，支持多表批量处理。',
    category: 'query',
    riskLevel: 'L1',
    version: 'v0.9.5',
    hubRef: 'github.com/agent-hub/skills/table-extractor'
  },
  {
    code: 'form-autofill',
    name: '表单自动填写',
    icon: '✍️',
    description: '按预设资料自动填充网页表单字段，填写前逐项确认，降低误填风险。',
    category: 'operation',
    riskLevel: 'L3',
    version: 'v1.1.0',
    hubRef: 'github.com/agent-hub/skills/form-autofill'
  }
]

/**
 * 把一个 HUB 目录条目构造成可落库的 SkillPackage（source='hub'）。
 * SKILL.md front-matter 字段与 buildScaffoldPackage 对齐，保证 compileSkill 正确解析。
 * @param item HUB 目录条目
 */
export function buildHubPackage(item: HubCatalogItem): SkillPackage {
  const md = [
    '---',
    `name: ${item.name}`,
    `code: ${item.code}`,
    `icon: ${item.icon}`,
    `description: ${item.description}`,
    `category: ${item.category}`,
    `riskLevel: ${item.riskLevel}`,
    `version: ${item.version}`,
    'context: none',
    'enabled: true',
    '---',
    '',
    `# ${item.name}`,
    '',
    '## 技能说明',
    item.description,
    '',
    `> 来源：HUB（${item.hubRef}）`,
    ''
  ].join('\n')
  return {
    code: item.code,
    files: [{ path: 'SKILL.md', content: md, size: byteLength(md) }],
    source: 'hub',
    updatedAt: new Date().toISOString(),
    remoteVersion: item.version,
    hubRef: item.hubRef
  }
}
