import { ApiError, submitInquiry, validateInquiry, type InquirySubmitBody } from '@dx-hub/api/public'

import { API_BASE_URL, API_MODE } from '@/lib/env'

const form = document.querySelector<HTMLFormElement>('[data-contact-form]')
const success = document.querySelector<HTMLElement>('[data-form-success]')
const formError = document.querySelector<HTMLElement>('[data-form-error]')
const submit = document.querySelector<HTMLButtonElement>('[data-submit]')

function read(): InquirySubmitBody {
  const data = new FormData(form!)
  return {
    name: String(data.get('name') ?? '').trim(),
    email: String(data.get('email') ?? '').trim(),
    project_type: String(data.get('project_type') ?? '').trim(),
    budget: String(data.get('budget') ?? '').trim(),
    message: String(data.get('message') ?? '').trim(),
    website: String(data.get('website') ?? ''),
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

function showError(msg: string) {
  if (!formError) return
  formError.textContent = msg
  formError.hidden = false
}

form?.addEventListener('submit', async (e) => {
  e.preventDefault()
  clearErrors()

  const values = read()
  const issues = validateInquiry(values)
  if (issues.length) {
    for (const issue of issues) setFieldError(String(issue.loc[issue.loc.length - 1]), issue.msg)
    return
  }

  submit!.disabled = true
  try {
    await submitInquiry(API_MODE, API_BASE_URL, values)
    form!.hidden = true
    if (success) success.hidden = false
  } catch (err) {
    if (err instanceof ApiError && err.status === 422 && err.issues.length) {
      for (const issue of err.issues) setFieldError(String(issue.loc[issue.loc.length - 1]), issue.msg)
    } else if (err instanceof ApiError && err.status === 429) {
      showError('提交太频繁了，请 1 分钟后再试，或直接发邮件联系。')
    } else {
      showError(err instanceof Error ? err.message : (form?.dataset.failed ?? '提交失败，请稍后重试或直接发邮件。'))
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
