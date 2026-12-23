import type { PublicClient, PublicClientOptions } from './client'

export { ApiError } from './client'
export type { ApiIssue, ApiMode, PublicClient, PublicClientOptions, PublicListQuery } from './client'
export { submitInquiry, validateInquiry, type InquirySubmitBody, type InquiryValues } from './inquiry'
export { DEFAULT_SYSTEM_VARS } from '../system-vars'
export type * from '../types'

export async function createPublicClient(options: PublicClientOptions): Promise<PublicClient> {
  if (options.mode === 'mock') {
    const { createMockPublicClient } = await import('./mock')
    return createMockPublicClient()
  }
  const { createHttpPublicClient } = await import('./http')
  return createHttpPublicClient(options)
}
