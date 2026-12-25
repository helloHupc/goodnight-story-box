// 配音生成：逐段调用 TTS provider，默认用系统原生 ffmpeg（spawn）拼接并统一响度 -16 LUFS，
// 无 ffmpeg 时自动降级为纯 JS 拼接 MP3 帧 + 静音帧（不重编码，响度未统一）。
// 产出 data/audio/tracks/<trackKey>.mp3 + .json。规范见 AGENTS.md。
// MiniMax 为主力（已实测）；豆包合成端点未实测，见 synthesizeDoubao 注释。
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { check, listStories } from './library.mjs'
import { trackKey, tracks } from './audio.mjs'
import { loadTtsConfig } from './tts-config.mjs'
import { concatMp3Js } from './mp3-concat.mjs'
import { isCosUploadConfigured, uploadAudioFile } from './cos.mjs'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const jobs = new Map() // storyId -> job
const queue = []
let draining = false
const lastCallAt = { minimax: 0, doubao: 0 }

let ffmpegInfo = { checked: false, available: false, version: '' }
let ffmpegOverride = null // 仅供测试覆盖降级路径

function spawnProcess(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const out = [], err = []
    child.stdout.on('data', chunk => out.push(chunk))
    child.stderr.on('data', chunk => err.push(chunk))
    child.on('error', reject)
    child.on('close', code => {
      const stdout = Buffer.concat(out).toString('utf8')
      const stderr = Buffer.concat(err).toString('utf8')
      if (code === 0) resolve({ stdout, stderr })
      else reject(Object.assign(new Error(`${cmd} 执行失败（退出码 ${code}）：${stderr.trim().slice(0, 200)}`), { code, stdout, stderr }))
    })
  })
}

export async function detectFfmpeg() {
  try {
    const [{ stdout }] = await Promise.all([
      spawnProcess('ffmpeg', ['-version']),
      spawnProcess('ffprobe', ['-version'])
    ])
    const firstLine = stdout.split('\n')[0]?.trim() || ''
    const match = /ffmpeg version ([^\s]+)/i.exec(firstLine)
    ffmpegInfo = { checked: true, available: true, version: match ? match[1] : firstLine }
  } catch {
    ffmpegInfo = { checked: true, available: false, version: '' }
  }
  return ffmpegStatus()
}

export function ffmpegStatus() {
  if (ffmpegOverride !== null) {
    return { checked: true, available: ffmpegOverride, version: ffmpegOverride ? 'test' : '' }
  }
  return { ...ffmpegInfo }
}

export async function ensureFfmpegStatus() {
  await ffmpegReady
  return ffmpegStatus()
}

// 仅供测试使用
export function _setFfmpegAvailableForTest(value) {
  ffmpegOverride = value
}

// 模块加载时异步检测 ffmpeg 可用性
const ffmpegReady = detectFfmpeg()

// 预估 MiniMax 计费字符数（中文/非 ASCII 计 2，ASCII 计 1），含标题句。
export function estimateBillingChars(story) {
  const texts = [`今天晚上要讲的故事是，${story.title}。`, ...(story.paragraphs || [])]
  let total = 0
  for (const t of texts) {
    for (const ch of t) total += ch.charCodeAt(0) > 0x7f ? 2 : 1
  }
  return total
}

// 长段按句切分，避免单次请求过长；段内小停顿 0.28s。
function chunks(text, limit = 600) {
  const parts = []
  let current = ''
  for (const sentence of text.split(/(?<=[。！？!?…；;])/)) {
    if (current && (current + sentence).length > limit) { parts.push(current); current = '' }
    current += sentence
    while (current.length > limit) { parts.push(current.slice(0, limit)); current = current.slice(limit) }
  }
  if (current) parts.push(current)
  return parts
}

async function synthesizeMinimax(text, cfg) {
  check(cfg.apiKey, '请先在配音设置里填写 MiniMax API Key')
  check(cfg.voiceId, '请先在配音设置里填写 MiniMax 音色 ID')
  const res = await fetch('https://api.minimax.cn/v1/t2a_v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
    body: JSON.stringify({
      model: cfg.model || 'speech-2.8-hd', text, stream: false, language_boost: 'Chinese',
      voice_setting: { voice_id: cfg.voiceId, speed: cfg.speed ?? 0.95, vol: 1, pitch: 0, emotion: 'calm' },
      audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 }
    }),
    signal: AbortSignal.timeout(120000)
  })
  const data = await res.json().catch(() => null)
  check(data?.base_resp?.status_code === 0 && data?.data?.audio,
    'MiniMax 合成失败：' + (data?.base_resp?.status_msg || ('HTTP ' + res.status)), 502)
  return { audio: Buffer.from(data.data.audio, 'hex'), usage: data.extra_info?.usage_characters || 0 }
}

// 后端代理拉取 MiniMax 音色列表（Key 不出后端）。
// 允许前端在保存前传入待测 apiKey，留空则使用已保存或环境变量中的 Key。
export async function fetchMinimaxVoices(input = {}) {
  const cfg = loadTtsConfig()
  const voiceType = ['voice_cloning', 'system', 'all'].includes(input.voiceType) ? input.voiceType : 'voice_cloning'
  const apiKey = typeof input.apiKey === 'string' && input.apiKey.trim() ? input.apiKey.trim() : cfg.minimax.apiKey
  check(apiKey, '请先填写或保存 MiniMax API Key')
  const res = await fetch('https://api.minimax.cn/v1/get_voice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
    body: JSON.stringify({ voice_type: voiceType }),
    signal: AbortSignal.timeout(30000)
  })
  const data = await res.json().catch(() => null)
  check(res.ok && data && (!data.base_resp || data.base_resp.status_code === 0),
    '拉取音色失败：' + (data?.base_resp?.status_msg || ('HTTP ' + res.status)), 502)

  const voices = []
  const pushGroup = (list, type) => {
    if (!Array.isArray(list)) return
    for (const item of list) {
      if (!item?.voice_id) continue
      const desc = Array.isArray(item.description) ? item.description.filter(Boolean).join('；') : (item.description || '')
      voices.push({
        id: item.voice_id,
        name: item.voice_name || item.voice_id,
        type,
        description: desc,
        createdTime: item.created_time || ''
      })
    }
  }
  pushGroup(data.voice_cloning, 'voice_cloning')
  pushGroup(data.voice_generation, 'voice_generation')
  pushGroup(data.system_voice, 'system')
  return { voiceType, voices }
}

// 未实测：豆包声音复刻 2.0 合成（unidirectional 流式 NDJSON，data 为 base64 音频分片）。
// 训练端点已实测（voice_clone，X-Api-Resource-Id 需 seed-icl-1.0）；合成用 seed-icl-2.0。
// 首次启用前请先用一篇短故事验证，并核对 speakerId 槽位已完成训练。
async function synthesizeDoubao(text, cfg) {
  check(cfg.apiKey, '请先在配音设置里填写豆包 API Key')
  check(cfg.speakerId, '请先在配音设置里填写豆包音色槽位 ID')
  const res = await fetch('https://openspeech.bytedance.com/api/v3/tts/unidirectional', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', 'X-Api-Key': cfg.apiKey,
      'X-Api-Request-Id': randomUUID(), 'X-Api-Resource-Id': cfg.resourceId || 'seed-icl-2.0'
    },
    body: JSON.stringify({
      user: { uid: 'goodnight-story-box' },
      req_params: {
        text, speaker: cfg.speakerId, model: 'seed-tts-2.0-standard',
        audio_params: { format: 'mp3', sample_rate: 24000, speech_rate: Math.round(((cfg.speed ?? 0.95) - 1) * 100) }
      }
    }),
    signal: AbortSignal.timeout(120000)
  })
  check(res.ok, '豆包合成失败：HTTP ' + res.status, 502)
  const parts = []
  for (const line of (await res.text()).split('\n')) {
    if (!line.trim()) continue
    const item = JSON.parse(line)
    if (item.code !== 0 && item.code !== 20000000) check(false, '豆包合成失败：' + (item.message || item.code), 502)
    if (item.data) parts.push(Buffer.from(item.data, 'base64'))
  }
  check(parts.length, '豆包合成失败：未返回音频', 502)
  return { audio: Buffer.concat(parts), usage: 0 }
}

const providers = {
  minimax: { synthesize: synthesizeMinimax, interval: 6500 }, // RPM 上限 10
  doubao: { synthesize: synthesizeDoubao, interval: 1000 }
}

async function durationOf(file) {
  const { stdout } = await spawnProcess('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  const value = Number(stdout.trim())
  check(Number.isFinite(value) && value > 0, '无法读取合成音频时长', 502)
  return value
}

const TRIM_SILENCE_FILTER = 'silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,areverse'

async function trimSegmentSilence(inputFile, outputFile) {
  await spawnProcess('ffmpeg', ['-y', '-v', 'error', '-i', inputFile, '-af', TRIM_SILENCE_FILTER, '-ar', '48000', '-ac', '1', outputFile])
  try {
    const dur = await durationOf(outputFile)
    return { file: outputFile, duration: dur }
  } catch {
    return { file: inputFile, duration: await durationOf(inputFile) }
  }
}

async function assembleWithFfmpeg(pieces, work, trackId) {
  const starts = []
  let time = 0.25
  const inputs = ['-f', 'lavfi', '-t', '0.25', '-i', 'anullsrc=r=48000:cl=mono']
  const filters = ['[0:a]aresample=48000[head]']
  const labels = ['[head]']
  for (const [i, piece] of pieces.entries()) {
    const segFile = join(work, `seg${i}.mp3`)
    const trimFile = join(work, `trim${i}.wav`)
    writeFileSync(segFile, piece.audio)
    const trimmed = await trimSegmentSilence(segFile, trimFile)
    if (piece.paragraph !== null) starts[piece.paragraph] = Math.round(time * 1000) / 1000
    time += trimmed.duration + piece.pauseAfter
    inputs.push('-i', trimmed.file)
    filters.push(`[${i + 1}:a]aresample=48000,apad=pad_dur=${piece.pauseAfter}[a${i}]`)
    labels.push(`[a${i}]`)
  }
  filters.push(`${labels.join('')}concat=n=${labels.length}:v=0:a=1[out]`)
  const raw = join(work, 'raw.wav')
  await spawnProcess('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', filters.join(';'), '-map', '[out]', raw])
  const tmpMp3 = join(work, trackId + '.mp3')
  await spawnProcess('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
    '-c:a', 'libmp3lame', '-b:a', '96k', '-ac', '1', tmpMp3])
  const duration = Math.round(await durationOf(tmpMp3) * 1000) / 1000
  return { mp3Path: tmpMp3, duration, starts, normalized: true, warning: '' }
}

async function assembleWithFallback(pieces, work, trackId) {
  const { audio, duration, starts } = concatMp3Js(pieces, 0.25)
  const tmpMp3 = join(work, trackId + '.mp3')
  writeFileSync(tmpMp3, audio)
  return {
    mp3Path: tmpMp3,
    duration,
    starts,
    normalized: false,
    warning: '未检测到系统 ffmpeg，已使用纯 JS 拼接，响度未统一'
  }
}

async function rateLimit(providerName, interval) {
  const wait = lastCallAt[providerName] + interval - Date.now()
  if (wait > 0) await sleep(wait)
  lastCallAt[providerName] = Date.now()
}

async function runJob(story, job, customSynthesize) {
  await ffmpegReady
  const cfg = loadTtsConfig()
  const providerName = cfg.provider
  const provider = providers[providerName]
  const synthesize = customSynthesize || provider.synthesize
  const interval = customSynthesize ? 0 : provider.interval
  job.provider = providerName
  job.state = 'running'

  const segments = [`今天晚上要讲的故事是，${story.title}。`, ...story.paragraphs]
  const pieces = [] // {audio, pauseAfter, paragraph}
  const work = join(tracks, '.tmp-' + job.trackKey + '-' + randomUUID().slice(0, 8))
  mkdirSync(work, { recursive: true })
  try {
    for (const [index, segment] of segments.entries()) {
      const parts = chunks(segment)
      for (const [partIndex, part] of parts.entries()) {
        if (interval > 0) await rateLimit(providerName, interval)
        const { audio, usage } = await synthesize(part, cfg[providerName])
        job.usageCharacters += usage || 0
        const lastPart = partIndex === parts.length - 1
        pieces.push({
          audio,
          pauseAfter: lastPart ? (index === 0 ? 1.0 : 0.35) : 0.28,
          paragraph: index > 0 && partIndex === 0 ? index - 1 : null
        })
      }
      job.done = index + 1
    }

    const useFfmpeg = ffmpegStatus().available
    const result = useFfmpeg
      ? await assembleWithFfmpeg(pieces, work, job.trackKey)
      : await assembleWithFallback(pieces, work, job.trackKey)

    job.normalized = result.normalized
    job.warning = result.warning

    mkdirSync(tracks, { recursive: true })
    // 先落 mp3，若已配置 COS 则先上传 COS，最后再落 json：
    // recording() 以 mp3+json 齐全为准，避免半成品或未上传 COS 的音频提前暴露。
    const mp3Name = job.trackKey + '.mp3'
    const finalMp3 = join(tracks, mp3Name)
    renameSync(result.mp3Path, finalMp3)
    let cosSynced = false
    if (!customSynthesize && isCosUploadConfigured(cfg.cos)) {
      await uploadAudioFile(mp3Name, finalMp3, cfg.cos)
      cosSynced = true
    }
    const tmpJson = join(work, job.trackKey + '.json')
    writeFileSync(tmpJson, JSON.stringify({
      duration: result.duration,
      starts: result.starts,
      title: story.title,
      trackKey: job.trackKey,
      provider: providerName,
      model: providerName === 'minimax' ? (cfg.minimax.model || 'speech-2.8-hd') : (cfg.doubao.resourceId || 'seed-icl-2.0'),
      voiceId: providerName === 'minimax' ? cfg.minimax.voiceId : cfg.doubao.speakerId,
      normalized: result.normalized,
      ...(cosSynced ? { cosSynced: true } : {})
    }, null, 1) + '\n')
    renameSync(tmpJson, join(tracks, job.trackKey + '.json'))
    job.state = 'done'
  } catch (error) {
    job.state = 'error'
    job.error = error.message
    console.error('配音生成失败', story.id, error)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

async function drainQueue() {
  if (draining) return
  draining = true
  try {
    while (queue.length) {
      const next = queue.shift()
      await runJob(next.story, next.job, next.customSynthesize)
    }
  } finally {
    draining = false
  }
}

export function narrationJob(storyId) {
  const job = jobs.get(storyId)
  return job ? { ...job } : { state: 'idle', done: 0, total: 0 }
}

export function allNarrationJobs() {
  const out = {}
  for (const [id, job] of jobs.entries()) out[id] = { ...job }
  return out
}

export function startNarration(db, storyId, options = {}) {
  const story = listStories(db, true).find(s => s.id === storyId)
  check(story, '故事不存在', 404)
  check(story.status === 'published', '请先发布故事，再生成录音')
  const existing = jobs.get(storyId)
  check(existing?.state !== 'pending' && existing?.state !== 'running', '这篇故事正在生成录音，请稍等', 409)

  const cfg = loadTtsConfig()
  if (!options.synthesize) {
    if (cfg.provider === 'minimax') {
      check(cfg.minimax.apiKey, '请先在配音设置里填写 MiniMax API Key')
      check(cfg.minimax.voiceId, '请先在配音设置里填写 MiniMax 音色 ID')
    } else {
      check(cfg.doubao.apiKey, '请先在配音设置里填写豆包 API Key')
      check(cfg.doubao.speakerId, '请先在配音设置里填写豆包音色槽位 ID')
    }
  }

  const job = {
    storyId,
    state: 'pending',
    done: 0,
    total: story.paragraphs.length + 1,
    error: '',
    warning: '',
    normalized: null,
    provider: cfg.provider,
    trackKey: trackKey(story),
    usageCharacters: 0,
    estimatedCharacters: estimateBillingChars(story)
  }
  jobs.set(storyId, job)
  queue.push({ story, job, customSynthesize: options.synthesize })
  queueMicrotask(() => { drainQueue() })
  return { ...job }
}
