/**
 * 翻译纯函数单测
 *
 * 覆盖 parseTarget（默认中文/各种「译成 X」措辞/纯语言指令）、
 * buildTranslatePrompt（含目标语言与只出译文约束）、
 * matchNaturalTranslate（命中/不命中/目标语言覆盖）。
 */
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_TARGET,
  parseTarget,
  buildTranslatePrompt,
  matchNaturalTranslate
} from './translate'

describe('parseTarget', () => {
  it('无语言指令 → 默认中文，正文即原文', () => {
    expect(parseTarget('Hello world')).toEqual({ target: '中文', body: 'Hello world' })
  })

  it('识别「翻译成英文」并剥离指令', () => {
    expect(parseTarget('你好 翻译成英文')).toEqual({ target: '英文', body: '你好' })
  })

  it('识别「译成日语」（正文在前）', () => {
    expect(parseTarget('今天天气不错 译成日语')).toEqual({ target: '日语', body: '今天天气不错' })
  })

  it('识别「translate into French」英文措辞', () => {
    const r = parseTarget('hello translate into French')
    expect(r.target).toBe('French')
    expect(r.body).toBe('hello')
  })

  it('纯语言指令无正文 → body 为空（由调用方回退）', () => {
    expect(parseTarget('译成英文').body).toBe('')
  })

  it('DEFAULT_TARGET 为中文', () => {
    expect(DEFAULT_TARGET).toBe('中文')
  })
})

describe('buildTranslatePrompt', () => {
  it('默认中文并含只出译文约束', () => {
    const p = buildTranslatePrompt('Hello')
    expect(p).toContain('翻译成中文')
    expect(p).toContain('只输出译文')
    expect(p).toContain('Hello')
  })

  it('按指定目标语言生成', () => {
    expect(buildTranslatePrompt('你好', '英文')).toContain('翻译成英文')
  })

  it('空目标语言回落中文', () => {
    expect(buildTranslatePrompt('你好', '  ')).toContain('翻译成中文')
  })
})

describe('matchNaturalTranslate', () => {
  it('「帮我翻译这段话：xxx」命中，默认中文', () => {
    const r = matchNaturalTranslate('帮我翻译这段话：Hello world')
    expect(r).not.toBeNull()
    expect(r?.body).toBe('Hello world')
    expect(r?.target).toBe('中文')
  })

  it('「翻译：xxx」命中', () => {
    expect(matchNaturalTranslate('翻译：Guten Tag')?.body).toBe('Guten Tag')
  })

  it('目标语言覆盖：「翻译成英文：你好」', () => {
    const r = matchNaturalTranslate('翻译成英文：你好')
    expect(r?.target).toBe('英文')
    expect(r?.body).toBe('你好')
  })

  it('无正文的句子不命中（返回 null，交回意图路由）', () => {
    expect(matchNaturalTranslate('翻译是一门学问')).toBeNull()
  })

  it('描述性句子「翻译功能：…」不命中（触发词后非连接词）', () => {
    expect(matchNaturalTranslate('翻译功能：我遇到了问题')).toBeNull()
  })

  it('不以翻译触发词开头的句子不命中', () => {
    expect(matchNaturalTranslate('你好，请问翻译：这个词')).toBeNull()
  })

  it('冒号后为空 → 不命中', () => {
    expect(matchNaturalTranslate('帮我翻译：   ')).toBeNull()
  })
})
