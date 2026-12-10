import { ApiError, type InquiryCreate } from '@dx-hub/api/public'

import { publicClient } from '@/lib/client'

// Mirrors InquiryCreate constraints from contracts/openapi.yaml.
const RULES: Record<keyof InquiryCreate, { label: string; max: number; email?: boolean }> = {
  name: { label: '请填写姓名', max: 80 },
  email: { label: '请填写邮箱', max: 254, email: true },
  project_type: { label: '请选择项目类型', max: 50 },
  budget: { label: '请选择预算范围', max: 50 },
  message: { label: '请描述需求', max: 5000 },
}

type Field = keyof InquiryCreate

const form = document.querySelector<HTMLFormElement>('[data-contact-form]')
const success = document.querySelector<HTMLElement>('[data-form-success]')
const formError = document.querySelector<HTMLElement>('[data-form-error]')
const submit = document.querySelector<HTMLButtonElement>('[data-submit]')

function read(): InquiryCreate {
  const data = new FormData(form!)
  return {
    name: String(data.get('name') ?? '').trim(),
    email: String(data.get('email') ?? '').trim(),
    project_type: String(data.get('project_type') ?? '').trim(),
    budget: String(data.get('budget') ?? '').trim(),
    message: String(data.get('message') ?? '').trim(),
  }
}

function setFieldError(field: string, msg: string | null) {
  const el = document.querySelector<HTMLElement>(`[data-error-for="${field}"]`)
  const input = document.querySelector<HTMLElement>(`[name="${field}"]`)
  if (el) {
    el.textContent = msg ?? ''
    el.hidden = !msg
  }
  input?.toggleAttribute('aria-invalid', Boolean(msg))
}

function clearErrors() {
  document.querySelectorAll<HTMLElement>('[data-error-for]').forEach((el) => {
    el.hidden = true
    el.textContent = ''
  })
  document.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'))
  if (formError) formError.hidden = true
}

function validate(values: InquiryCreate): boolean {
  let ok = true
  for (const [field, rule] of Object.entries(RULES) as [Field, (typeof RULES)[Field]][]) {
    const value = values[field]
    let msg: string | null = null
    if (!value) msg = rule.label
    else if (rule.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) msg = '邮箱格式不正确'
    else if (value.length > rule.max) msg = `不能超过 ${rule.max} 个字符`
    if (msg) {
      setFieldError(field, msg)
      ok = false
    }
  }
  return ok
}

function showError(msg: string) {
  if (!formError) return
  formError.textContent = msg
  formError.hidden = false
}

form?.addEventListener('submit', async (e) => {
  e.preventDefault()
  clearErrors()

  const values = read()
  if (!validate(values)) return

  submit!.disabled = true
  try {
    await (await publicClient()).submitInquiry(values)
    form!.hidden = true
    if (success) success.hidden = false
  } catch (err) {
    if (err instanceof ApiError && err.status === 422) {
      if (err.issues.length) {
        for (const issue of err.issues) {
          const field = issue.loc[issue.loc.length - 1]
          if (field) setFieldError(String(field), issue.msg)
        }
      } else {
        showError(err.detail)
      }
    } else {
      showError(err instanceof Error ? err.message : '提交失败，请稍后重试或直接发邮件。')
    }
    submit!.disabled = false
  }
})

form?.querySelectorAll<HTMLElement>('[data-field]').forEach((input) => {
  input.addEventListener('input', () => {
    const name = (input as HTMLInputElement).name
    if (name) setFieldError(name, null)
  })
})
