/**
 * 内联 SVG 图标集（零依赖）
 *
 * 用函数式组件封装一组线性图标，替代原先的 emoji。统一 24x24 viewBox、
 * currentColor 描边，尺寸由外部 font-size / width 控制（默认 1em）。
 * 用法：<PinIcon />、<CloseIcon :size="18" />
 */
import { h, type FunctionalComponent, type SVGAttributes } from 'vue'

/** 图标 props：可选像素尺寸（默认随字号 1em） */
interface IconProps {
  size?: number | string
}

/**
 * 由一段 <path>/<line> 等内部标记构造一个线性图标组件
 * @param name 组件名（便于调试）
 * @param children 生成 SVG 子节点的函数
 * @param opts 覆盖默认 fill/stroke 行为（如实心图标）
 */
function createIcon(
  name: string,
  children: () => ReturnType<typeof h>[],
  opts: { filled?: boolean } = {}
): FunctionalComponent<IconProps> {
  const comp: FunctionalComponent<IconProps> = (props) => {
    const size = props.size ?? '1em'
    const attrs: SVGAttributes = {
      xmlns: 'http://www.w3.org/2000/svg',
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: opts.filled ? 'currentColor' : 'none',
      stroke: opts.filled ? 'none' : 'currentColor',
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      focusable: 'false'
    }
    return h('svg', attrs, children())
  }
  comp.displayName = name
  return comp
}

/** 图钉（未固定，线框） */
export const PinIcon = createIcon('PinIcon', () => [
  h('path', { d: 'M12 17v5' }),
  h('path', { d: 'M9 10.76V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6.76a2 2 0 0 0 .59 1.42l1.12 1.12A2 2 0 0 1 17.29 17H6.71a2 2 0 0 1-1.42-3.7l1.12-1.12A2 2 0 0 0 7 10.76' })
])

/** 图钉（已固定，实心高亮） */
export const PinFilledIcon = createIcon(
  'PinFilledIcon',
  () => [
    h('path', {
      d: 'M12 17v5M9 10.76V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6.76a2 2 0 0 0 .59 1.42l1.12 1.12A2 2 0 0 1 17.29 17H6.71a2 2 0 0 1-1.42-3.7l1.12-1.12A2 2 0 0 0 7 10.76'
    })
  ],
  { filled: true }
)

/** 关闭（×） */
export const CloseIcon = createIcon('CloseIcon', () => [
  h('path', { d: 'M18 6 6 18' }),
  h('path', { d: 'M6 6l12 12' })
])

/** 文档 */
export const FileIcon = createIcon('FileIcon', () => [
  h('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }),
  h('path', { d: 'M14 2v6h6' })
])

/** 麦克风（语音） */
export const MicIcon = createIcon('MicIcon', () => [
  h('rect', { x: 9, y: 2, width: 6, height: 12, rx: 3 }),
  h('path', { d: 'M5 10a7 7 0 0 0 14 0' }),
  h('path', { d: 'M12 19v3' })
])

/** 图片 */
export const ImageIcon = createIcon('ImageIcon', () => [
  h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }),
  h('circle', { cx: 9, cy: 9, r: 2 }),
  h('path', { d: 'm21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21' })
])
/** 发送（纸飞机） */
export const SendIcon = createIcon('SendIcon', () => [
  h('path', { d: 'M22 2 11 13' }),
  h('path', { d: 'M22 2 15 22l-4-9-9-4z' })
])

/** 停止（方块，实心） */
export const StopIcon = createIcon(
  'StopIcon',
  () => [h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 })],
  { filled: true }
)

/** 设置（齿轮） */
export const SettingsIcon = createIcon('SettingsIcon', () => [
  h('circle', { cx: 12, cy: 12, r: 3 }),
  h('path', {
    d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'
  })
])

/** 复制 */
export const CopyIcon = createIcon('CopyIcon', () => [
  h('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }),
  h('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })
])

/** 重新生成（循环箭头） */
export const RegenIcon = createIcon('RegenIcon', () => [
  h('path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }),
  h('path', { d: 'M21 3v5h-5' }),
  h('path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }),
  h('path', { d: 'M8 16H3v5' })
])

/** 刷新/重新拉取（双向环形箭头），与 RegenIcon 同形，语义命名便于在设置页调用 */
export const RefreshIcon = createIcon('RefreshIcon', () => [
  h('path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }),
  h('path', { d: 'M21 3v5h-5' }),
  h('path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }),
  h('path', { d: 'M8 16H3v5' })
])

/** 赞 */
export const LikeIcon = createIcon('LikeIcon', () => [
  h('path', { d: 'M7 10v12' }),
  h('path', {
    d: 'M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88z'
  })
])

/** 踩 */
export const DislikeIcon = createIcon('DislikeIcon', () => [
  h('path', { d: 'M17 14V2' }),
  h('path', {
    d: 'M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88z'
  })
])

/** 下拉箭头（选择框指示） */
export const ChevronDownIcon = createIcon('ChevronDownIcon', () => [
  h('path', { d: 'm6 9 6 6 6-6' })
])

/** 命令斜杠（命令菜单标识） */
export const SlashIcon = createIcon('SlashIcon', () => [h('path', { d: 'M9 20 15 4' })])

// ============ 设置页导航图标 ============

/** 基础设置（滑块调节） */
export const SlidersIcon = createIcon('SlidersIcon', () => [
  h('line', { x1: 4, y1: 21, x2: 4, y2: 14 }),
  h('line', { x1: 4, y1: 10, x2: 4, y2: 3 }),
  h('line', { x1: 12, y1: 21, x2: 12, y2: 12 }),
  h('line', { x1: 12, y1: 8, x2: 12, y2: 3 }),
  h('line', { x1: 20, y1: 21, x2: 20, y2: 16 }),
  h('line', { x1: 20, y1: 12, x2: 20, y2: 3 }),
  h('line', { x1: 1, y1: 14, x2: 7, y2: 14 }),
  h('line', { x1: 9, y1: 8, x2: 15, y2: 8 }),
  h('line', { x1: 17, y1: 16, x2: 23, y2: 16 })
])

/** 模型设置（立方体） */
export const CubeIcon = createIcon('CubeIcon', () => [
  h('path', { d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z' }),
  h('path', { d: 'm3.27 6.96 8.73 5.04 8.73-5.04' }),
  h('path', { d: 'M12 22.08V12' })
])

/** 技能管理（九宫格） */
export const GridIcon = createIcon('GridIcon', () => [
  h('rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }),
  h('rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }),
  h('rect', { x: 14, y: 14, width: 7, height: 7, rx: 1 }),
  h('rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 })
])

/** 列表（条目视图，行式排布） */
export const ListIcon = createIcon('ListIcon', () => [
  h('line', { x1: 8, y1: 6, x2: 21, y2: 6 }),
  h('line', { x1: 8, y1: 12, x2: 21, y2: 12 }),
  h('line', { x1: 8, y1: 18, x2: 21, y2: 18 }),
  h('line', { x1: 3, y1: 6, x2: 3.01, y2: 6 }),
  h('line', { x1: 3, y1: 12, x2: 3.01, y2: 12 }),
  h('line', { x1: 3, y1: 18, x2: 3.01, y2: 18 })
])

/** MCP Server（服务器） */
export const ServerIcon = createIcon('ServerIcon', () => [
  h('rect', { x: 2, y: 3, width: 20, height: 8, rx: 2 }),
  h('rect', { x: 2, y: 13, width: 20, height: 8, rx: 2 }),
  h('line', { x1: 6, y1: 7, x2: 6.01, y2: 7 }),
  h('line', { x1: 6, y1: 17, x2: 6.01, y2: 17 })
])

/** 记忆管理（数据库） */
export const DatabaseIcon = createIcon('DatabaseIcon', () => [
  h('ellipse', { cx: 12, cy: 5, rx: 9, ry: 3 }),
  h('path', { d: 'M3 5v14a9 3 0 0 0 18 0V5' }),
  h('path', { d: 'M3 12a9 3 0 0 0 18 0' })
])

/** 导入/导出设置（上下箭头） */
export const ImportExportIcon = createIcon('ImportExportIcon', () => [
  h('path', { d: 'M17 3v18' }),
  h('path', { d: 'm21 7-4-4-4 4' }),
  h('path', { d: 'M7 21V3' }),
  h('path', { d: 'm3 17 4 4 4-4' })
])

/** 帮助与反馈（问号气泡） */
export const HelpIcon = createIcon('HelpIcon', () => [
  h('circle', { cx: 12, cy: 12, r: 10 }),
  h('path', { d: 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3' }),
  h('line', { x1: 12, y1: 17, x2: 12.01, y2: 17 })
])

/** 加号（添加） */
export const PlusIcon = createIcon('PlusIcon', () => [
  h('path', { d: 'M12 5v14' }),
  h('path', { d: 'M5 12h14' })
])

/** 垃圾桶（删除） */
export const TrashIcon = createIcon('TrashIcon', () => [
  h('path', { d: 'M3 6h18' }),
  h('path', { d: 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2' }),
  h('path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }),
  h('path', { d: 'M10 11v6' }),
  h('path', { d: 'M14 11v6' })
])

/** 勾选（选中标记） */
export const CheckIcon = createIcon('CheckIcon', () => [h('path', { d: 'M20 6 9 17l-5-5' })])

/** 眼睛（显示密钥） */
export const EyeIcon = createIcon('EyeIcon', () => [
  h('path', { d: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z' }),
  h('circle', { cx: 12, cy: 12, r: 3 })
])

/** 眼睛（隐藏密钥，带斜杠） */
export const EyeOffIcon = createIcon('EyeOffIcon', () => [
  h('path', { d: 'M9.88 9.88a3 3 0 1 0 4.24 4.24' }),
  h('path', { d: 'M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68' }),
  h('path', { d: 'M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61' }),
  h('line', { x1: 2, y1: 2, x2: 22, y2: 22 })
])

// ============ Skills 管理页图标 ============

/** 盾牌（工具权限 / 风险） */
export const ShieldIcon = createIcon('ShieldIcon', () => [
  h('path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' })
])

/** 盾牌带勾（安全策略） */
export const ShieldCheckIcon = createIcon('ShieldCheckIcon', () => [
  h('path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }),
  h('path', { d: 'm9 12 2 2 4-4' })
])

/** 活动折线（运行日志） */
export const ActivityIcon = createIcon('ActivityIcon', () => [
  h('path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' })
])

/** 搜索（放大镜） */
export const SearchIcon = createIcon('SearchIcon', () => [
  h('circle', { cx: 11, cy: 11, r: 8 }),
  h('path', { d: 'm21 21-4.3-4.3' })
])

/** 上传（云上箭头） */
export const UploadIcon = createIcon('UploadIcon', () => [
  h('path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }),
  h('path', { d: 'M17 8l-5-5-5 5' }),
  h('path', { d: 'M12 3v12' })
])

/** 播放（运行测试） */
export const PlayIcon = createIcon('PlayIcon', () => [h('path', { d: 'm5 3 14 9-14 9V3z' })], {
  filled: true
})

/** 历史（查看版本，时钟回拨） */
export const HistoryIcon = createIcon('HistoryIcon', () => [
  h('path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8' }),
  h('path', { d: 'M3 3v5h5' }),
  h('path', { d: 'M12 7v5l4 2' })
])

/** 三角警告（高风险 / 失败率） */
export const AlertTriangleIcon = createIcon('AlertTriangleIcon', () => [
  h('path', { d: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }),
  h('line', { x1: 12, y1: 9, x2: 12, y2: 13 }),
  h('line', { x1: 12, y1: 17, x2: 12.01, y2: 17 })
])

/** 柱状图（近 7 日调用） */
export const BarChartIcon = createIcon('BarChartIcon', () => [
  h('line', { x1: 12, y1: 20, x2: 12, y2: 10 }),
  h('line', { x1: 18, y1: 20, x2: 18, y2: 4 }),
  h('line', { x1: 6, y1: 20, x2: 6, y2: 16 })
])

/** 立方盒（全部 Skills 统计卡） */
export const BoxIcon = createIcon('BoxIcon', () => [
  h('path', { d: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z' }),
  h('path', { d: 'm3.27 6.96 8.73 5.04 8.73-5.04' }),
  h('path', { d: 'M12 22.08V12' })
])

/** 勾选圆（已启用统计卡） */
export const CheckCircleIcon = createIcon('CheckCircleIcon', () => [
  h('path', { d: 'M22 11.08V12a10 10 0 1 1-5.93-9.14' }),
  h('path', { d: 'm22 4-10 10.01-3-3' })
])

/** 书本（查看使用指南） */
export const BookIcon = createIcon('BookIcon', () => [
  h('path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }),
  h('path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' })
])

/** 更多（横向省略号） */
export const MoreIcon = createIcon('MoreIcon', () => [
  h('circle', { cx: 5, cy: 12, r: 1 }),
  h('circle', { cx: 12, cy: 12, r: 1 }),
  h('circle', { cx: 19, cy: 12, r: 1 })
])

/** 左尖括号（分页上一页） */
export const ChevronLeftIcon = createIcon('ChevronLeftIcon', () => [h('path', { d: 'm15 18-6-6 6-6' })])

/** 右尖括号（分页下一页） */
export const ChevronRightIcon = createIcon('ChevronRightIcon', () => [h('path', { d: 'm9 18 6-6-6-6' })])

// ============ 记忆中心页图标 ============

/** 文件夹（记忆文件列表） */
export const FolderIcon = createIcon('FolderIcon', () => [
  h('path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z' })
])

/** 时钟（最近更新 / 时间） */
export const ClockIcon = createIcon('ClockIcon', () => [
  h('circle', { cx: 12, cy: 12, r: 10 }),
  h('path', { d: 'M12 6v6l4 2' })
])

/** 靶心（命中率） */
export const TargetIcon = createIcon('TargetIcon', () => [
  h('circle', { cx: 12, cy: 12, r: 10 }),
  h('circle', { cx: 12, cy: 12, r: 6 }),
  h('circle', { cx: 12, cy: 12, r: 2 })
])

/** 链接（关联记忆） */
export const LinkIcon = createIcon('LinkIcon', () => [
  h('path', { d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71' }),
  h('path', { d: 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' })
])

/** 锁（权限设置） */
export const LockIcon = createIcon('LockIcon', () => [
  h('rect', { x: 3, y: 11, width: 18, height: 11, rx: 2 }),
  h('path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' })
])

/** 编辑笔（编辑记忆） */
export const EditIcon = createIcon('EditIcon', () => [
  h('path', { d: 'M12 20h9' }),
  h('path', { d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z' })
])

/** 闪光（模型建议） */
export const SparkIcon = createIcon('SparkIcon', () => [
  h('path', { d: 'M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8' })
])

/** 日历（日期区间 / 日志保留天数） */
export const CalendarIcon = createIcon('CalendarIcon', () => [
  h('rect', { x: 3, y: 4, width: 18, height: 18, rx: 2 }),
  h('path', { d: 'M16 2v4M8 2v4M3 10h18' })
])

/** 下载（导出日志） */
export const DownloadIcon = createIcon('DownloadIcon', () => [
  h('path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }),
  h('path', { d: 'M7 10l5 5 5-5M12 15V3' })
])

/** 饼图（成功率） */
export const PieChartIcon = createIcon('PieChartIcon', () => [
  h('path', { d: 'M21.21 15.89A10 10 0 1 1 8 2.83' }),
  h('path', { d: 'M22 12A10 10 0 0 0 12 2v10z' })
])

/** 对话气泡（对话日志） */
export const MessageIcon = createIcon('MessageIcon', () => [
  h('path', { d: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8z' })
])

/** 扳手（工具执行日志） */
export const WrenchIcon = createIcon('WrenchIcon', () => [
  h('path', { d: 'M14.7 6.3a4 4 0 0 0 5 5l-1.4 1.4L20 14.4a2 2 0 0 1-2.8 2.8l-1.7-1.7-6.6 6.6a2.1 2.1 0 0 1-3-3l6.6-6.6-1.7-1.7A2 2 0 0 1 9.6 4l1.7 1.7z' })
])

/** 铃铛（系统事件日志） */
export const BellIcon = createIcon('BellIcon', () => [
  h('path', { d: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9' }),
  h('path', { d: 'M13.73 21a2 2 0 0 1-3.46 0' })
])
