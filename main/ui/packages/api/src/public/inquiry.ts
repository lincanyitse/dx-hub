import type { ApiIssue } from '../client'

export interface InquiryValues {
  name: string
  email: string
  project_type: string
  budget: string
  message: string
}

const LIMITS: Record<keyof InquiryValues, number> = {
  name: 80,
  email: 254,
  project_type: 50,
  budget: 50,
  message: 5000,
}

const LABELS: Record<keyof InquiryValues, string> = {
  name: '请填写姓名',
  email: '请填写邮箱',
  project_type: '请选择项目类型',
  budget: '请选择预算范围',
  message: '请描述需求',
}

/** Mirrors InquiryCreate in contracts/openapi.yaml. Lives outside the mock
 *  module so the contact form can validate without pulling in fixtures. */
export function validateInquiry(values: InquiryValues): ApiIssue[] {
  const issues: ApiIssue[] = []
  for (const field of Object.keys(LIMITS) as (keyof InquiryValues)[]) {
    const value = values[field].trim()
    let msg: string | null = null
    if (!value) msg = LABELS[field]
    else if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) msg = '邮箱格式不正确'
    else if (value.length > LIMITS[field]) msg = `不能超过 ${LIMITS[field]} 个字符`
    if (msg) issues.push({ loc: ['body', field], msg, type: 'value_error' })
  }
  return issues
}

export type InquirySubmitBody = InquiryValues & { website: string }

/**
 * Browser entry for the contact form. The mock branch is inlined (rather than
 * importing ./mock) so this module never pulls the fixtures into the bundle.
 */
export async function submitInquiry(mode: 'mock' | 'http', baseUrl: string, body: InquirySubmitBody): Promise<{ id: number; created_at: string }> {
  if (mode === 'http') {
    const { createHttpPublicClient } = await import('./http')
    return createHttpPublicClient({ mode: 'http', baseUrl }).submitInquiry(body)
  }
  const issues = validateInquiry(body)
  if (issues.length) {
    const { ApiError } = await import('../client')
    throw new ApiError(422, '请求校验失败', issues)
  }
  return { id: Date.now(), created_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') }
}
