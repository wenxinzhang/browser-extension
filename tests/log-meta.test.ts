/**
 * 运行日志展示元数据单测（logMeta.ts）
 */
import { describe, it, expect } from 'vitest'
import { formatDuration, hexToRgba, statusMeta, categoryLabel } from '../src/options/settings/logs/logMeta'

describe('formatDuration', () => {
  it('null/undefined → -', () => {
    expect(formatDuration(undefined)).toBe('-')
  })
  it('毫秒级（<1s）取整加 ms', () => {
    expect(formatDuration(320)).toBe('320ms')
    expect(formatDuration(0)).toBe('0ms')
  })
  it('秒级（<60s）保留两位', () => {
    expect(formatDuration(2450)).toBe('2.45s')
    expect(formatDuration(12340)).toBe('12.34s')
  })
  it('分钟级正确拆分', () => {
    expect(formatDuration(63000)).toBe('1m3s')
    expect(formatDuration(125000)).toBe('2m5s')
  })
  it('分钟边界不产生 1m60s（回归 MEDIUM）', () => {
    expect(formatDuration(119500)).toBe('2m0s')
    expect(formatDuration(119499)).toBe('1m59s')
    expect(formatDuration(59999)).toBe('60.00s') // 仍在 <60 分支，按秒显示
  })
})

describe('hexToRgba', () => {
  it('#RRGGBB 转 rgba', () => {
    expect(hexToRgba('#2563eb', 0.1)).toBe('rgba(37, 99, 235, 0.1)')
  })
  it('无 # 前缀也可解析', () => {
    expect(hexToRgba('dc2626', 0.5)).toBe('rgba(220, 38, 38, 0.5)')
  })
  it('非法输入原样返回', () => {
    expect(hexToRgba('red', 0.5)).toBe('red')
  })
})

describe('statusMeta / categoryLabel', () => {
  it('已知状态返回标签与色', () => {
    expect(statusMeta('success').label).toBe('成功')
    expect(statusMeta('failed').label).toBe('失败')
  })
  it('已知分类返回中文标签', () => {
    expect(categoryLabel('conversation')).toBe('对话')
    expect(categoryLabel('tool')).toBe('工具执行')
  })
})
