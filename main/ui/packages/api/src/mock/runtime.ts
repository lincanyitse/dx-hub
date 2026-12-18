export const MOCK_SITE_SETTINGS = {
  site_enabled: false,
  schedule_enabled: false,
  interval_minutes: 10,
  skip_unchanged: true,
  max_retries: 1,
  build_timeout_minutes: 10,
  schedule_days: [] as number[],
  schedule_start: '00:00',
  schedule_end: '23:59',
  timezone: 'Asia/Shanghai',
  next_scheduled_at: null,
  updated_at: null,
}

export const MOCK_BRAND: Record<string, string> = {}
