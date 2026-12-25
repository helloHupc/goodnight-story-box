// 多篇故事无缝连续 MP3 流（专为 iOS Safari / PWA 锁屏后台连播设计）：
// 将多篇已发布故事的纯 MPEG 帧（去除中间 ID3/Xing 头）与 1.8 秒静音帧按 HTTP Range 流式拼接为单一连续 MP3，
// 使 iOS 原生 AVFoundation 无需依赖后台 JS 切歌即可全夜连续稳定播放。
import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { tracks } from './audio.mjs'
import { listStories } from './library.mjs'

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0]
const SAMPLE_RATES = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000]
}
const MAX_MIX_TRACKS = 100
const GAP_SECONDS = 1.8

const trackMetaCache = new Map() // key -> { mtimeMs, size, info }
const silenceCache = new Map()   // sig -> { buf, duration }

function parseHeader(buf, offset) {
  if (offset + 4 > buf.length) return null
  const b0 = buf[offset], b1 = buf[offset + 1], b2 = buf[offset + 2], b3 = buf[offset + 3]
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null
  const versionBits = (b1 >> 3) & 3
  const layerBits = (b1 >> 1) & 3
  if (versionBits === 1 || layerBits !== 1) return null
  const bitrateIdx = (b2 >> 4) & 0x0f
  const srIdx = (b2 >> 2) & 3
  if (bitrateIdx === 0 || bitrateIdx === 15 || srIdx === 3) return null
  const bitrate = (versionBits === 3 ? BITRATES_V1 : BITRATES_V2)[bitrateIdx]
  const sampleRate = SAMPLE_RATES[versionBits]?.[srIdx]
  if (!bitrate || !sampleRate) return null
  const padding = (b2 >> 1) & 1
  const samplesPerFrame = versionBits === 3 ? 1152 : 576
  const frameSize = Math.floor((samplesPerFrame / 8 * bitrate * 1000) / sampleRate) + padding
  if (frameSize < 4 || offset + frameSize > buf.length) return null
  return {
    b1, b2, b3, versionBits, bitrate, sampleRate, samplesPerFrame, frameSize,
    protection: b1 & 1, channelMode: (b3 >> 6) & 3
  }
}

function isMetadataFrame(buf, offset, header) {
  const crc = header.protection === 0 ? 2 : 0
  const sideInfo = header.versionBits === 3
    ? (header.channelMode === 3 ? 17 : 32)
    : (header.channelMode === 3 ? 9 : 17)
  const tagOffset = offset + 4 + crc + sideInfo
  if (tagOffset + 4 <= offset + header.frameSize) {
    const tag = buf.subarray(tagOffset, tagOffset + 4).toString('ascii')
    if (tag === 'Xing' || tag === 'Info') return true
  }
  if (offset + 40 <= offset + header.frameSize && buf.subarray(offset + 36, offset + 40).toString('ascii') === 'VBRI') {
    return true
  }
  return false
}

function inspectMp3File(filePath, cacheKey) {
  let st
  try { st = statSync(filePath) } catch { return null }
  const cached = trackMetaCache.get(cacheKey)
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) return cached.info

  const buf = readFileSync(filePath)
  let start = 0
  let end = buf.length
  while (end - start >= 10 && buf[start] === 0x49 && buf[start + 1] === 0x44 && buf[start + 2] === 0x33) {
    const sz = ((buf[start + 6] & 0x7f) << 21) | ((buf[start + 7] & 0x7f) << 14) |
      ((buf[start + 8] & 0x7f) << 7) | (buf[start + 9] & 0x7f)
    const footer = (buf[start + 5] & 0x10) ? 10 : 0
    start += 10 + sz + footer
  }
  if (end - start >= 128 && buf[end - 128] === 0x54 && buf[end - 127] === 0x41 && buf[end - 126] === 0x47) {
    end -= 128
  }

  let offset = Math.min(start, end)
  let dataStart = -1
  let dataEnd = -1
  let duration = 0
  let firstHeader = null

  while (offset + 4 <= end) {
    const header = parseHeader(buf, offset)
    if (!header) { offset++; continue }
    const nextOffset = offset + header.frameSize
    if (nextOffset > end) break
    if (dataStart === -1 && isMetadataFrame(buf, offset, header)) {
      offset = nextOffset
      continue
    }
    if (dataStart === -1) {
      dataStart = offset
      firstHeader = header
    }
    dataEnd = nextOffset
    duration += header.samplesPerFrame / header.sampleRate
    offset = nextOffset
  }

  if (dataStart < 0 || !firstHeader) return null
  const info = {
    filePath,
    dataStart,
    byteLength: dataEnd - dataStart,
    duration: Math.round(duration * 1000) / 1000,
    header: firstHeader,
    codecSig: `${firstHeader.versionBits}:${firstHeader.sampleRate}:${firstHeader.channelMode}`
  }
  if (trackMetaCache.size > 500) trackMetaCache.clear()
  trackMetaCache.set(cacheKey, { mtimeMs: st.mtimeMs, size: st.size, info })
  return info
}

function buildSilenceGap(header, seconds = GAP_SECONDS) {
  const sig = `${header.versionBits}:${header.sampleRate}:${header.bitrate}:${header.channelMode}:${seconds}`
  const cached = silenceCache.get(sig)
  if (cached) return cached
  const b1 = header.b1 | 0x01
  const b2 = header.b2 & ~0x02
  const frameSize = Math.floor((header.samplesPerFrame / 8 * header.bitrate * 1000) / header.sampleRate)
  const frame = Buffer.alloc(frameSize)
  frame[0] = 0xff
  frame[1] = b1
  frame[2] = b2
  frame[3] = header.b3
  const frameDur = header.samplesPerFrame / header.sampleRate
  const count = Math.max(1, Math.round(seconds / frameDur))
  const buf = Buffer.concat(Array.from({ length: count }, () => frame))
  const result = { buf, duration: Math.round(count * frameDur * 1000) / 1000 }
  silenceCache.set(sig, result)
  return result
}

export function buildMixPlan(db, rawUrl) {
  const url = new URL(rawUrl, 'http://localhost')
  const rawIds = (url.searchParams.get('ids') || '').split(',').map(s => s.trim()).filter(Boolean)
  const uniqueIds = [...new Set(rawIds)].slice(0, MAX_MIX_TRACKS)
  if (uniqueIds.length === 0) return { error: '请提供至少一篇故事 ID', status: 400 }

  const published = new Map(listStories(db).filter(s => s.audio).map(s => [s.id, s]))
  const items = []
  let expectedCodec = ''
  for (const id of uniqueIds) {
    const story = published.get(id)
    if (!story) continue
    const filename = story.audio.src.slice(6) // audio/<trackKey>.mp3
    const info = inspectMp3File(join(tracks, filename), filename)
    if (!info) continue
    if (!expectedCodec) expectedCodec = info.codecSig
    else if (info.codecSig !== expectedCodec) continue // 跳过采样率/声道不一致的轨，防止解码杂音
    items.push({ story, filename, info })
  }
  if (items.length === 0) return { error: '没有可连续播放的有声故事', status: 404 }

  const gap = buildSilenceGap(items[0].info.header, GAP_SECONDS)
  const segments = []
  const trackMap = []
  let byteCursor = 0
  let timeCursor = 0

  for (let i = 0; i < items.length; i++) {
    const { story, info } = items[i]
    const startSec = Math.round(timeCursor * 1000) / 1000
    segments.push({
      type: 'file',
      filePath: info.filePath,
      fileOffset: info.dataStart,
      length: info.byteLength,
      virtualStart: byteCursor,
      virtualEnd: byteCursor + info.byteLength - 1
    })
    byteCursor += info.byteLength
    timeCursor += info.duration
    const endSec = Math.round(timeCursor * 1000) / 1000
    trackMap.push({ id: story.id, start: startSec, end: endSec, duration: info.duration })

    // 每篇之间（包括末尾，方便 <audio loop> 循环回第一篇时有自然停顿）加 1.8s 柔和静音
    segments.push({
      type: 'silence',
      buf: gap.buf,
      length: gap.buf.length,
      virtualStart: byteCursor,
      virtualEnd: byteCursor + gap.buf.length - 1
    })
    byteCursor += gap.buf.length
    timeCursor += gap.duration
  }

  const version = createHash('sha1').update(items.map(x => x.filename).join('|')).digest('hex').slice(0, 12)
  const idParam = items.map(x => x.story.id).join(',')
  return {
    totalBytes: byteCursor,
    totalDuration: Math.round(timeCursor * 1000) / 1000,
    gapSec: gap.duration,
    version,
    tracks: trackMap,
    segments,
    streamUrl: `/api/mix.mp3?ids=${encodeURIComponent(idParam)}&v=${version}`
  }
}

export function serveMixMeta(db, req, res) {
  const plan = buildMixPlan(db, req.url)
  if (plan.error) {
    res.writeHead(plan.status, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: plan.error }))
    return
  }
  const { totalBytes, totalDuration, gapSec, version, tracks: trackMap, streamUrl } = plan
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-cache'
  })
  res.end(JSON.stringify({ totalBytes, totalDuration, gapSec, version, tracks: trackMap, streamUrl }))
}

export async function serveMixAudio(db, req, res) {
  const plan = buildMixPlan(db, req.url)
  if (plan.error) {
    res.writeHead(plan.status, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: plan.error }))
    return
  }
  const size = plan.totalBytes
  let start = 0, end = size - 1
  const range = req.headers.range
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Content-Type', 'audio/mpeg')
  res.setHeader('Cache-Control', 'private, max-age=3600')
  res.setHeader('X-Accel-Buffering', 'no')
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (match && match[1]) {
      start = Number(match[1])
      if (match[2]) end = Math.min(Number(match[2]), size - 1)
    } else if (match && match[2]) {
      start = Math.max(size - Number(match[2]), 0)
    } else {
      start = size
    }
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size })
      res.end()
      return
    }
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
  }

  res.writeHead(range ? 206 : 200, { 'Content-Length': end - start + 1 })
  if (req.method === 'HEAD') {
    res.end()
    return
  }

  let aborted = false
  res.on('close', () => { aborted = true })

  try {
    for (const seg of plan.segments) {
      if (aborted || res.destroyed) break
      if (seg.virtualEnd < start) continue
      if (seg.virtualStart > end) break
      const ovStart = Math.max(start, seg.virtualStart)
      const ovEnd = Math.min(end, seg.virtualEnd)
      const localStart = ovStart - seg.virtualStart
      const localEnd = ovEnd - seg.virtualStart

      if (seg.type === 'silence') {
        const chunk = seg.buf.subarray(localStart, localEnd + 1)
        if (!res.write(chunk)) await once(res, 'drain')
      } else {
        const stream = createReadStream(seg.filePath, {
          start: seg.fileOffset + localStart,
          end: seg.fileOffset + localEnd
        })
        try {
          for await (const chunk of stream) {
            if (aborted || res.destroyed) { stream.destroy(); break }
            if (!res.write(chunk)) await once(res, 'drain')
          }
        } catch {
          stream.destroy()
          break
        }
      }
    }
  } finally {
    if (!res.writableEnded && !res.destroyed) res.end()
  }
}
