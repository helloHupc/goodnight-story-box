// 配音与对象存储配置：读取优先级 环境变量 > data/tts-config.json > 默认值。
// data/ 已被 .gitignore 覆盖，密钥绝不进版本库；对外只暴露脱敏状态，完整密钥永不回传前端。
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir, check } from './library.mjs'

const file = join(dataDir, 'tts-config.json')

const defaults = () => ({
  provider: 'minimax',
  minimax: { apiKey: '', voiceId: '', model: 'speech-2.8-hd', speed: 0.95 },
  doubao: { apiKey: '', speakerId: '', resourceId: 'seed-icl-2.0', speed: 0.95 },
  cos: { bucket: '', region: '', domain: '', prefix: 'audio', secretId: '', secretKey: '' }
})

function loadFileConfig() {
  const cfg = defaults()
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (raw.provider === 'minimax' || raw.provider === 'doubao') cfg.provider = raw.provider
    for (const name of ['minimax', 'doubao', 'cos']) {
      if (raw[name] && typeof raw[name] === 'object') Object.assign(cfg[name], raw[name])
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('无法读取配音配置', error.message)
  }
  return cfg
}

function envSpeed(name) {
  const raw = process.env[name]
  if (raw == null || raw === '') return undefined
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0.5 && n <= 2 ? n : undefined
}

export function loadTtsConfig() {
  const cfg = loadFileConfig()
  const env = process.env
  if (env.TTS_PROVIDER === 'minimax' || env.TTS_PROVIDER === 'doubao') cfg.provider = env.TTS_PROVIDER
  if (env.MINIMAX_API_KEY) cfg.minimax.apiKey = env.MINIMAX_API_KEY.trim()
  if (env.MINIMAX_VOICE_ID) cfg.minimax.voiceId = env.MINIMAX_VOICE_ID.trim()
  if (env.MINIMAX_MODEL) cfg.minimax.model = env.MINIMAX_MODEL.trim()
  const mSpeed = envSpeed('MINIMAX_SPEED')
  if (mSpeed !== undefined) cfg.minimax.speed = mSpeed
  if (env.DOUBAO_API_KEY) cfg.doubao.apiKey = env.DOUBAO_API_KEY.trim()
  if (env.DOUBAO_SPEAKER_ID) cfg.doubao.speakerId = env.DOUBAO_SPEAKER_ID.trim()
  if (env.DOUBAO_RESOURCE_ID) cfg.doubao.resourceId = env.DOUBAO_RESOURCE_ID.trim()
  const dSpeed = envSpeed('DOUBAO_SPEED')
  if (dSpeed !== undefined) cfg.doubao.speed = dSpeed
  if (env.COS_BUCKET) cfg.cos.bucket = env.COS_BUCKET.trim()
  if (env.COS_REGION) cfg.cos.region = env.COS_REGION.trim()
  if (env.COS_DOMAIN) cfg.cos.domain = env.COS_DOMAIN.trim()
  if (env.COS_PREFIX) cfg.cos.prefix = env.COS_PREFIX.trim()
  if (env.COS_SECRET_ID) cfg.cos.secretId = env.COS_SECRET_ID.trim()
  if (env.COS_SECRET_KEY) cfg.cos.secretKey = env.COS_SECRET_KEY.trim()
  return cfg
}

function mask(key, fromEnv) {
  if (!key) return { configured: false, hint: '', source: '' }
  return { configured: true, hint: '…' + key.slice(-4), source: fromEnv ? 'env' : 'file' }
}

export function publicTtsConfig(cfg = loadTtsConfig()) {
  return {
    provider: cfg.provider,
    minimax: {
      apiKey: mask(cfg.minimax.apiKey, Boolean(process.env.MINIMAX_API_KEY)),
      voiceId: cfg.minimax.voiceId,
      model: cfg.minimax.model,
      speed: cfg.minimax.speed
    },
    doubao: {
      apiKey: mask(cfg.doubao.apiKey, Boolean(process.env.DOUBAO_API_KEY)),
      speakerId: cfg.doubao.speakerId,
      resourceId: cfg.doubao.resourceId,
      speed: cfg.doubao.speed
    },
    cos: {
      bucket: cfg.cos.bucket,
      region: cfg.cos.region,
      domain: cfg.cos.domain,
      prefix: cfg.cos.prefix || 'audio',
      secretId: mask(cfg.cos.secretId, Boolean(process.env.COS_SECRET_ID)),
      secretKey: mask(cfg.cos.secretKey, Boolean(process.env.COS_SECRET_KEY))
    }
  }
}

function text(value, label, limit = 512) {
  check(typeof value === 'string' && value.length <= limit, label + '格式不正确')
  return value.trim()
}
function speed(value) {
  check(Number.isFinite(value) && value >= 0.5 && value <= 2, '语速请填 0.5 至 2')
  return value
}

// 密钥字段传空字符串表示不修改已保存的密钥；传 null 表示清除。
// 仅修改并落盘文件配置，不把环境变量中的密钥写入磁盘。
export function saveTtsConfig(input) {
  check(input && typeof input === 'object', '请检查提交的内容')
  const cfg = loadFileConfig()
  check(['minimax', 'doubao'].includes(input.provider), '请选择配音服务')
  cfg.provider = input.provider
  const m = input.minimax || {}, d = input.doubao || {}, c = input.cos || {}
  if (m.apiKey === null) cfg.minimax.apiKey = ''
  else if (m.apiKey) cfg.minimax.apiKey = text(m.apiKey, 'MiniMax API Key')
  if (m.voiceId !== undefined) cfg.minimax.voiceId = text(m.voiceId, 'MiniMax 音色 ID', 128)
  if (m.model !== undefined) cfg.minimax.model = text(m.model, 'MiniMax 模型', 64) || 'speech-2.8-hd'
  if (m.speed !== undefined) cfg.minimax.speed = speed(m.speed)
  if (d.apiKey === null) cfg.doubao.apiKey = ''
  else if (d.apiKey) cfg.doubao.apiKey = text(d.apiKey, '豆包 API Key')
  if (d.speakerId !== undefined) cfg.doubao.speakerId = text(d.speakerId, '豆包音色槽位 ID', 128)
  if (d.resourceId !== undefined) cfg.doubao.resourceId = text(d.resourceId, '豆包 Resource ID', 64) || 'seed-icl-2.0'
  if (d.speed !== undefined) cfg.doubao.speed = speed(d.speed)
  if (c.bucket !== undefined) cfg.cos.bucket = text(c.bucket, 'COS Bucket', 128)
  if (c.region !== undefined) cfg.cos.region = text(c.region, 'COS Region', 64)
  if (c.domain !== undefined) cfg.cos.domain = text(c.domain, 'COS 域名', 256)
  if (c.prefix !== undefined) cfg.cos.prefix = text(c.prefix, 'COS 路径前缀', 128).replace(/^\/+|\/+$/g, '') || 'audio'
  if (c.secretId === null) cfg.cos.secretId = ''
  else if (c.secretId) cfg.cos.secretId = text(c.secretId, 'COS SecretId')
  if (c.secretKey === null) cfg.cos.secretKey = ''
  else if (c.secretKey) cfg.cos.secretKey = text(c.secretKey, 'COS SecretKey')
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 })
  chmodSync(file, 0o600)
  return publicTtsConfig()
}
