import type { MediaAsset } from '../../types'

export const mediaList: MediaAsset[] = [
  {
    id: 1,
    url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGNQTX5NEmIY1TCqYfhqAAB2SXMQ7mVTQgAAAABJRU5ErkJggg==',
    original_name: 'brand-mark.png',
    mime_type: 'image/png',
    size_bytes: 1240,
    storage: 'local',
    created_at: '2026-12-10T08:30:00Z',
  },
  {
    id: 2,
    url: '/uploads/sample-resume.pdf',
    original_name: 'resume-sample.pdf',
    mime_type: 'application/pdf',
    size_bytes: 248_320,
    storage: 'local',
    created_at: '2026-12-09T03:15:00Z',
  },
]
