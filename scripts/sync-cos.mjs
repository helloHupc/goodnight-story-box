// 将已发布故事的配音 MP3 增量同步到腾讯云 COS（按文件名哈希与大小判重，已有即跳过）。
import { openLibrary } from '../server/library.mjs'
import { syncPublishedAudio } from '../server/cos.mjs'

const db = openLibrary()
try {
  console.log('正在增量同步配音音频到腾讯云 COS…')
  const result = await syncPublishedAudio(db)
  console.log(`COS 同步完成：共 ${result.total} 篇音频，新上传 ${result.uploaded} 篇，跳过 ${result.skipped} 篇（${result.baseUrl}）`)
} finally {
  db.close()
}
