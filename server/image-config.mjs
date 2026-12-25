// 生图模型配置：读取优先级 环境变量 > data/image-config.json > 默认值。
// data/ 已被 .gitignore 覆盖，密钥绝不进版本库；对外只暴露脱敏状态，完整密钥永不回传前端。
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { dataDir, check } from './library.mjs'
import { loadTtsConfig } from './tts-config.mjs'

const file = join(dataDir, 'image-config.json')
const PROVIDERS = ['openai', 'gemini', 'minimax']

const defaults = () => ({
  provider: 'openai',
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-image-1',
    size: '1536x1024'
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKey: '',
    model: 'gemini-2.5-flash-image',
    aspectRatio: '16:9',
    useReference: true
  },
  minimax: {
    apiKey: '',
    model: 'image-01',
    aspectRatio: '16:9',
    promptOptimizer: true
  }
})

function loadFileConfig() {
  const cfg = defaults()
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (PROVIDERS.includes(raw.provider)) cfg.provider = raw.provider
    for (const name of PROVIDERS) {
      if (raw[name] && typeof raw[name] === 'object') Object.assign(cfg[name], raw[name])
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('无法读取生图配置', error.message)
  }
  return cfg
}

export function loadImageConfig() {
  const cfg = loadFileConfig()
  const env = process.env
  if (PROVIDERS.includes(env.IMAGE_PROVIDER)) cfg.provider = env.IMAGE_PROVIDER
  if (env.IMAGE_OPENAI_BASE_URL) cfg.openai.baseUrl = env.IMAGE_OPENAI_BASE_URL.trim()
  if (env.IMAGE_OPENAI_API_KEY) cfg.openai.apiKey = env.IMAGE_OPENAI_API_KEY.trim()
  if (env.IMAGE_OPENAI_MODEL) cfg.openai.model = env.IMAGE_OPENAI_MODEL.trim()
  if (env.IMAGE_OPENAI_SIZE) cfg.openai.size = env.IMAGE_OPENAI_SIZE.trim()
  if (env.IMAGE_GEMINI_BASE_URL) cfg.gemini.baseUrl = env.IMAGE_GEMINI_BASE_URL.trim()
  if (env.IMAGE_GEMINI_API_KEY) cfg.gemini.apiKey = env.IMAGE_GEMINI_API_KEY.trim()
  if (env.IMAGE_GEMINI_MODEL) cfg.gemini.model = env.IMAGE_GEMINI_MODEL.trim()
  if (env.IMAGE_GEMINI_ASPECT_RATIO) cfg.gemini.aspectRatio = env.IMAGE_GEMINI_ASPECT_RATIO.trim()
  if (env.IMAGE_GEMINI_USE_REFERENCE === '0' || env.IMAGE_GEMINI_USE_REFERENCE === 'false') cfg.gemini.useReference = false
  if (env.IMAGE_GEMINI_USE_REFERENCE === '1' || env.IMAGE_GEMINI_USE_REFERENCE === 'true') cfg.gemini.useReference = true
  if (env.IMAGE_MINIMAX_API_KEY) cfg.minimax.apiKey = env.IMAGE_MINIMAX_API_KEY.trim()
  if (env.IMAGE_MINIMAX_MODEL) cfg.minimax.model = env.IMAGE_MINIMAX_MODEL.trim()
  if (env.IMAGE_MINIMAX_ASPECT_RATIO) cfg.minimax.aspectRatio = env.IMAGE_MINIMAX_ASPECT_RATIO.trim()
  return cfg
}

function mask(key, source) {
  if (!key) return { configured: false, hint: '', source: '' }
  return { configured: true, hint: '…' + key.slice(-4), source }
}

export function publicImageConfig(cfg = loadImageConfig()) {
  const ttsMinimaxKey = loadTtsConfig().minimax.apiKey
  const minimaxKey = cfg.minimax.apiKey || ttsMinimaxKey
  const minimaxSource = process.env.IMAGE_MINIMAX_API_KEY ? 'env'
    : cfg.minimax.apiKey ? 'file'
    : ttsMinimaxKey ? 'tts' : ''

  return {
    provider: cfg.provider,
    openai: {
      baseUrl: cfg.openai.baseUrl,
      apiKey: mask(cfg.openai.apiKey, process.env.IMAGE_OPENAI_API_KEY ? 'env' : 'file'),
      model: cfg.openai.model,
      size: cfg.openai.size
    },
    gemini: {
      baseUrl: cfg.gemini.baseUrl,
      apiKey: mask(cfg.gemini.apiKey, process.env.IMAGE_GEMINI_API_KEY ? 'env' : 'file'),
      model: cfg.gemini.model,
      aspectRatio: cfg.gemini.aspectRatio,
      useReference: cfg.gemini.useReference !== false
    },
    minimax: {
      apiKey: mask(minimaxKey, minimaxSource),
      ownKeyConfigured: Boolean(cfg.minimax.apiKey || process.env.IMAGE_MINIMAX_API_KEY),
      model: cfg.minimax.model,
      aspectRatio: cfg.minimax.aspectRatio,
      promptOptimizer: cfg.minimax.promptOptimizer !== false
    }
  }
}

function text(value, label, limit = 512) {
  check(typeof value === 'string' && value.length <= limit, label + '格式不正确')
  return value.trim()
}

function validBaseUrl(value, label, fallback) {
  const clean = text(value, label, 512).replace(/\/+$/, '') || fallback
  check(/^https?:\/\//i.test(clean) && URL.canParse(clean), label + '必须是有效的 HTTP 或 HTTPS 地址')
  return clean
}

// 密钥字段传空字符串表示不修改已保存密钥；传 null 表示清除。
// 仅落盘文件配置，绝不把环境变量密钥写入磁盘。
export function saveImageConfig(input) {
  check(input && typeof input === 'object', '请检查提交的内容')
  const cfg = loadFileConfig()
  check(PROVIDERS.includes(input.provider), '请选择生图服务')
  cfg.provider = input.provider
  const o = input.openai || {}, g = input.gemini || {}, m = input.minimax || {}

  if (o.baseUrl !== undefined) cfg.openai.baseUrl = validBaseUrl(o.baseUrl, 'OpenAI 兼容接口地址', 'https://api.openai.com/v1')
  if (o.apiKey === null) cfg.openai.apiKey = ''
  else if (o.apiKey) cfg.openai.apiKey = text(o.apiKey, 'OpenAI 兼容 API Key')
  if (o.model !== undefined) cfg.openai.model = text(o.model, 'OpenAI 兼容模型', 128) || 'gpt-image-1'
  if (o.size !== undefined) cfg.openai.size = text(o.size, '生图尺寸', 32) || '1536x1024'

  if (g.baseUrl !== undefined) cfg.gemini.baseUrl = validBaseUrl(g.baseUrl, 'Gemini 接口地址', 'https://generativelanguage.googleapis.com')
  if (g.apiKey === null) cfg.gemini.apiKey = ''
  else if (g.apiKey) cfg.gemini.apiKey = text(g.apiKey, 'Gemini API Key')
  if (g.model !== undefined) cfg.gemini.model = text(g.model, 'Gemini 模型', 128) || 'gemini-2.5-flash-image'
  if (g.aspectRatio !== undefined) cfg.gemini.aspectRatio = text(g.aspectRatio, 'Gemini 画幅比例', 16) || '16:9'
  if (typeof g.useReference === 'boolean') cfg.gemini.useReference = g.useReference

  if (m.apiKey === null) cfg.minimax.apiKey = ''
  else if (m.apiKey) cfg.minimax.apiKey = text(m.apiKey, 'MiniMax 生图 API Key')
  if (m.model !== undefined) cfg.minimax.model = text(m.model, 'MiniMax 生图模型', 64) || 'image-01'
  if (m.aspectRatio !== undefined) cfg.minimax.aspectRatio = text(m.aspectRatio, 'MiniMax 画幅比例', 16) || '16:9'
  if (typeof m.promptOptimizer === 'boolean') cfg.minimax.promptOptimizer = m.promptOptimizer

  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 })
  chmodSync(file, 0o600)
  return publicImageConfig()
}
