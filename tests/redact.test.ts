/**
 * 脱敏工具单测（core/util/redact.ts）
 */
import { describe, it, expect } from 'vitest'
import { maskSecrets, maskStackAndPaths, redactDeep } from '../src/core/util/redact'

describe('maskSecrets', () => {
  it('遮盖 key/token/password 赋值', () => {
    expect(maskSecrets('api_key=abcdef123456')).not.toContain('abcdef123456')
    expect(maskSecrets('password: secretpwd123')).not.toContain('secretpwd123')
    expect(maskSecrets('token=abcdef123456')).toContain('••••••')
  })
  it('遮盖令牌前缀与 Bearer', () => {
    expect(maskSecrets('sk-ABCDEFGHIJKLMN')).toContain('••••••')
    expect(maskSecrets('ghp_ABCDEFGHIJKLMN')).toContain('••••••')
    expect(maskSecrets('Authorization: Bearer abcdefghij123')).toContain('••••••')
  })
  it('遮盖邮箱中间，保留首字符与域名', () => {
    const r = maskSecrets('联系 zhangsan@example.com 处理')
    expect(r).toContain('z')
    expect(r).toContain('@example.com')
    expect(r).not.toContain('zhangsan@example.com')
  })
  it('遮盖手机号中间', () => {
    const r = maskSecrets('手机 13812345678 已登记')
    expect(r).not.toContain('13812345678')
    expect(r).toMatch(/138.*78/)
  })
  it('遮盖 AWS Access Key 与私钥块', () => {
    expect(maskSecrets('AKIAIOSFODNN7EXAMPLE')).toContain('••••••')
    expect(maskSecrets('-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----')).toContain('••••••')
  })
  it('遮盖 18 位身份证号（数字结尾与 X 结尾均生效）', () => {
    const num = maskSecrets('身份证：110101199003077651 请处理')
    expect(num).not.toContain('110101199003077651')
    expect(num).toMatch(/110.*51/)
    // X 结尾（回归 HIGH：此前 17 位正则漏匹配）
    const x = maskSecrets('身份证 11010119900307765X 已登记')
    expect(x).not.toContain('11010119900307765X')
    expect(x).toMatch(/110.*5X/)
  })
  it('遮盖银行卡号，保留后 4 位', () => {
    const r = maskSecrets('卡号 6222021234567890123 到账')
    expect(r).not.toContain('6222021234567890123')
    expect(r).toContain('0123')
  })
  it('遮盖 JSON 风格带引号键的值（回归 MEDIUM）', () => {
    expect(maskSecrets('{"password":"hunter2verysecret"}')).not.toContain('hunter2verysecret')
    expect(maskSecrets('{"token": "abcdef123456"}')).not.toContain('abcdef123456')
    expect(maskSecrets('{"password":"x"}')).toContain('••••••')
  })
  it('普通文本不变', () => {
    expect(maskSecrets('这是一段正常的日志内容')).toBe('这是一段正常的日志内容')
  })
  it('空输入安全返回', () => {
    expect(maskSecrets('')).toBe('')
  })
})

describe('maskStackAndPaths', () => {
  it('遮盖 Windows 用户目录名', () => {
    const r = maskStackAndPaths('at C:\\Users\\zhangfx\\app\\index.js:10')
    expect(r).not.toContain('zhangfx')
    expect(r).toContain('C:\\Users\\')
  })
  it('遮盖 Unix home 用户名', () => {
    const r = maskStackAndPaths('at /home/alice/project/main.ts:5')
    expect(r).not.toContain('alice')
    expect(r).toContain('/home/')
  })
})

describe('redactDeep', () => {
  it('敏感 key 值整体遮盖，其余字符串走 maskSecrets', () => {
    const out = redactDeep({
      password: 'p@ssw0rd',
      note: 'token=abcdef123456',
      nested: { apiKey: 'xyz', text: '正常' },
      list: ['sk-ABCDEFGHIJKL', 'ok']
    }) as Record<string, unknown>
    expect(out.password).toBe('••••••')
    expect(String(out.note)).toContain('••••••')
    const nested = out.nested as Record<string, unknown>
    expect(nested.apiKey).toBe('••••••')
    expect(nested.text).toBe('正常')
    expect((out.list as string[])[0]).toContain('••••••')
    expect((out.list as string[])[1]).toBe('ok')
  })
  it('非对象原样返回', () => {
    expect(redactDeep(42)).toBe(42)
    expect(redactDeep(null)).toBe(null)
  })
})
