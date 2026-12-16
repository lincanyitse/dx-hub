/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly PUBLIC_API_MODE?: string
  readonly PUBLIC_API_BASE_URL?: string
  readonly PUBLIC_API_SSR_BASE_URL?: string
  readonly PUBLIC_SITE_URL?: string
  readonly PUBLIC_RESUME_SLUGS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
