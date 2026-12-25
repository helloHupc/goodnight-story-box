// 外部配音 Worker 接口（供 Google Colab 等免费算力按需拉取待配音故事并回传成品）。
// 仅面向 status='published' 的已发布故事，严格排除草稿与回收站；通过独立 WORKER_TOKEN 鉴权。
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, listStories } from './library.mjs'
import { trackKey, tracks } from './audio.mjs'
import { loadTtsConfig } from './tts-config.mjs'
import { cosAudioUrl, isCosUploadConfigured, uploadAudioFile } from './cos.mjs'

const digest = value => createHash('sha256').update(value).digest()

export function authenticateWorker(req) {
  const expected = (process.env.WORKER_TOKEN || '').trim()
  check(expected, '服务端未配置 WORKER_TOKEN，外部配音接口未启用', 503)
  const header = req.headers.authorization || ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  check(match && timingSafeEqual(digest(match[1].trim()), digest(expected)), 'Worker Token 无效', 401)
}

function looksLikeMp3(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 128) return false
  // ID3v2 标签头或 MPEG 帧同步头（0xFFE0）
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0
}

// 仅返回已发布故事（listStories(db) 严格过滤 status='published'，排除草稿和回收站）。
// 未传 ids 时只返回当前没有有效录音的故事；传 ids=a,b 时返回指定已发布故事（可用于重配覆盖）。
export function pendingWorkerStories(db, rawUrl) {
  const published = listStories(db)
  const url = new URL(rawUrl, 'http://localhost')
  const idsParam = (url.searchParams.get('ids') || '').trim()
  const filterIds = idsParam ? new Set(idsParam.split(',').map(s => s.trim()).filter(Boolean)) : null
  const selected = filterIds
    ? published.filter(s => filterIds.has(s.id))
    : published.filter(s => !s.audio)

  return {
    generatedAt: new Date().toISOString(),
    count: selected.length,
    stories: selected.map(s => ({
      id: s.id,
      title: s.title,
      type: s.type,
      trackKey: trackKey(s),
      chars: s.paragraphs.join('').length,
      hasAudio: Boolean(s.audio),
      paragraphs: s.paragraphs
    }))
  }
}

export async function uploadWorkerRecording(db, body, options = {}) {
  check(body && typeof body === 'object', '请检查提交的内容')
  check(typeof body.trackKey === 'string' && /^[a-z0-9-]+-[a-f0-9]{20}$/.test(body.trackKey), 'trackKey 格式不正确')
  check(typeof body.audioBase64 === 'string' && body.audioBase64.length > 0, '缺少 audioBase64 音频数据')
  check(body.meta && typeof body.meta === 'object', '缺少 meta 时间轴信息')

  // 严格只从已发布故事中匹配，草稿和回收站故事一律拒绝
  const published = listStories(db)
  const story = typeof body.storyId === 'string' && body.storyId
    ? published.find(s => s.id === body.storyId)
    : published.find(s => trackKey(s) === body.trackKey)
  check(story, '故事不存在或未发布（草稿与回收站故事不接收配音）', 404)

  const expectedKey = trackKey(story)
  check(body.trackKey === expectedKey, '故事标题或正文已更新，trackKey 不匹配，请重新拉取待配音列表', 409)

  const duration = Number(body.meta.duration)
  const starts = body.meta.starts
  check(Number.isFinite(duration) && duration > 0, '音频时长 duration 无效')
  check(Array.isArray(starts) && starts.length === story.paragraphs.length &&
    starts.every(t => Number.isFinite(t) && t >= 0 && t < duration),
    `时间轴 starts 数量或数值不合法（应为 ${story.paragraphs.length} 段）`)

  const audio = Buffer.from(body.audioBase64.replace(/\s+/g, ''), 'base64')
  check(looksLikeMp3(audio), '上传的音频不是有效的 MP3 文件')

  const cfg = loadTtsConfig()
  const work = join(tracks, '.tmp-worker-' + expectedKey + '-' + randomUUID().slice(0, 8))
  mkdirSync(work, { recursive: true })
  try {
    mkdirSync(tracks, { recursive: true })
    const mp3Name = expectedKey + '.mp3'
    const tmpMp3 = join(work, mp3Name)
    const finalMp3 = join(tracks, mp3Name)
    writeFileSync(tmpMp3, audio)
    renameSync(tmpMp3, finalMp3)

    let cosSynced = false
    if (!options.skipCos && isCosUploadConfigured(cfg.cos)) {
      await uploadAudioFile(mp3Name, finalMp3, cfg.cos)
      cosSynced = true
    }

    const tmpJson = join(work, expectedKey + '.json')
    writeFileSync(tmpJson, JSON.stringify({
      duration: Math.round(duration * 1000) / 1000,
      starts: starts.map(t => Math.round(t * 1000) / 1000),
      title: story.title,
      trackKey: expectedKey,
      provider: typeof body.meta.provider === 'string' && body.meta.provider.trim() ? body.meta.provider.trim().slice(0, 64) : 'colab',
      model: typeof body.meta.model === 'string' ? body.meta.model.trim().slice(0, 128) : '',
      voiceId: typeof body.meta.voiceId === 'string' ? body.meta.voiceId.trim().slice(0, 128) : '',
      normalized: body.meta.normalized !== false,
      ...(cosSynced ? { cosSynced: true } : {})
    }, null, 1) + '\n')
    renameSync(tmpJson, join(tracks, expectedKey + '.json'))

    return {
      ok: true,
      storyId: story.id,
      title: story.title,
      trackKey: expectedKey,
      duration: Math.round(duration * 1000) / 1000,
      cosSynced,
      audioUrl: cosSynced ? cosAudioUrl('audio/' + mp3Name, cfg.cos) : ('audio/' + mp3Name)
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
