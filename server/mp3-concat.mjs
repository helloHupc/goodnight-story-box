// 纯 JS MP3 帧解析与静音帧拼接（无系统 ffmpeg 时的降级方案，不重编码）。
// 仅依赖 Node 原生 Buffer，产出标准 MP3 与精确的 duration / starts 时间轴。
import { check } from './library.mjs'

const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0]
const SAMPLE_RATES = {
  3: [44100, 48000, 32000], // MPEG 1
  2: [22050, 24000, 16000], // MPEG 2
  0: [11025, 12000, 8000]   // MPEG 2.5
}

function stripId3(buf) {
  let start = 0
  let end = buf.length
  while (end - start >= 10 && buf[start] === 0x49 && buf[start + 1] === 0x44 && buf[start + 2] === 0x33) {
    const size = ((buf[start + 6] & 0x7f) << 21) | ((buf[start + 7] & 0x7f) << 14) |
      ((buf[start + 8] & 0x7f) << 7) | (buf[start + 9] & 0x7f)
    const footer = (buf[start + 5] & 0x10) ? 10 : 0
    start += 10 + size + footer
  }
  if (end - start >= 128 && buf[end - 128] === 0x54 && buf[end - 127] === 0x41 && buf[end - 126] === 0x47) {
    end -= 128
  }
  return buf.subarray(Math.min(start, end), end)
}

function parseHeader(buf, offset) {
  if (offset + 4 > buf.length) return null
  const b0 = buf[offset], b1 = buf[offset + 1], b2 = buf[offset + 2], b3 = buf[offset + 3]
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null
  const versionBits = (b1 >> 3) & 3
  const layerBits = (b1 >> 1) & 3
  if (versionBits === 1 || layerBits !== 1) return null // 仅支持 MPEG Layer 3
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
  return { b1, b2, b3, versionBits, bitrate, sampleRate, samplesPerFrame, frameSize, protection: b1 & 1, channelMode: (b3 >> 6) & 3 }
}

function isMetadataFrame(frameBuf, header) {
  const crc = header.protection === 0 ? 2 : 0
  const sideInfo = header.versionBits === 3
    ? (header.channelMode === 3 ? 17 : 32)
    : (header.channelMode === 3 ? 9 : 17)
  const tagOffset = 4 + crc + sideInfo
  if (tagOffset + 4 <= frameBuf.length) {
    const tag = frameBuf.subarray(tagOffset, tagOffset + 4).toString('ascii')
    if (tag === 'Xing' || tag === 'Info') return true
  }
  if (40 <= frameBuf.length && frameBuf.subarray(36, 40).toString('ascii') === 'VBRI') return true
  return false
}

export function parseMp3Frames(rawBuffer) {
  const data = stripId3(rawBuffer)
  const frames = []
  let offset = 0
  while (offset + 4 <= data.length) {
    const header = parseHeader(data, offset)
    if (!header) { offset++; continue }
    const frameBuf = data.subarray(offset, offset + header.frameSize)
    offset += header.frameSize
    if (frames.length === 0 && isMetadataFrame(frameBuf, header)) continue
    frames.push({
      buf: frameBuf,
      duration: header.samplesPerFrame / header.sampleRate,
      header
    })
  }
  return frames
}

function makeSilenceFrame(header) {
  const b1 = header.b1 | 0x01 // 无 CRC
  const b2 = header.b2 & ~0x02 // padding = 0
  const size = Math.floor((header.samplesPerFrame / 8 * header.bitrate * 1000) / header.sampleRate)
  const buf = Buffer.alloc(size)
  buf[0] = 0xff
  buf[1] = b1
  buf[2] = b2
  buf[3] = header.b3
  return { buf, duration: header.samplesPerFrame / header.sampleRate }
}

export function concatMp3Js(pieces, headSilence = 0.25) {
  const parsed = pieces.map(piece => {
    const frames = parseMp3Frames(piece.audio)
    check(frames.length > 0, '合成音频不是有效的 MP3 帧流', 502)
    return { ...piece, frames }
  })
  check(parsed.length > 0, '没有可拼接的音频片段', 502)
  const silence = makeSilenceFrame(parsed[0].frames[0].header)
  const buffers = []
  let time = 0

  const appendSilence = seconds => {
    const count = Math.max(0, Math.round(seconds / silence.duration))
    for (let i = 0; i < count; i++) buffers.push(silence.buf)
    time += count * silence.duration
  }

  appendSilence(headSilence)
  const starts = []
  for (const piece of parsed) {
    if (piece.paragraph !== null) starts[piece.paragraph] = Math.round(time * 1000) / 1000
    for (const frame of piece.frames) {
      buffers.push(frame.buf)
      time += frame.duration
    }
    appendSilence(piece.pauseAfter)
  }
  return {
    audio: Buffer.concat(buffers),
    duration: Math.round(time * 1000) / 1000,
    starts
  }
}
