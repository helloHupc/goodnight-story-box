// AI 封面生成：支持 OpenAI 兼容接口（OpenAI / 豆包方舟 / 硅基流动 / 中转站等）、
// Gemini 原生接口（可附带故事屋风格参考图）及 MiniMax 生图接口（可复用配音 Key）。
// 生成结果统一经 sharp 居中裁剪为 900×556 WebP，返回 data URL 供管理页直接预览与保存。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { check, root } from './library.mjs'
import { loadImageConfig } from './image-config.mjs'
import { loadTtsConfig } from './tts-config.mjs'

const REFERENCE_ART = ['pigs.webp', 'duckling.webp']

async function downloadImage(url) {
  check(typeof url === 'string' && /^https?:\/\//i.test(url) && URL.canParse(url), '生图接口返回的图片地址无效', 502)
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) })
  check(res.ok, '下载生成的封面图失败：HTTP ' + res.status, 502)
  const bytes = Buffer.from(await res.arrayBuffer())
  check(bytes.length > 0 && bytes.length <= 20 * 1024 * 1024, '生成的封面图体积异常', 502)
  return bytes
}

async function generateOpenAI(prompt, cfg) {
  check(cfg.apiKey, '请先在「生图设置」里填写 OpenAI 兼容 API Key')
  check(cfg.model, '请先在「生图设置」里填写生图模型名称')
  const base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const url = /\/images\/generations$/i.test(base) ? base : base + '/images/generations'
  const body = { model: cfg.model, prompt, n: 1 }
  if (cfg.size) body.size = cfg.size
  // gpt-image-* 模型原生返回 b64_json 且不支持 response_format 字段
  if (!/^gpt-image/i.test(cfg.model)) body.response_format = 'b64_json'

  const send = async payload => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120000)
    })
    const data = await res.json().catch(() => null)
    return { res, data }
  }

  let { res, data } = await send(body)
  // 若第三方兼容接口不支持 response_format 字段，自动去掉该字段重试一次
  if (!res.ok && body.response_format && /response_format/i.test(JSON.stringify(data || ''))) {
    delete body.response_format
    ;({ res, data } = await send(body))
  }
  const errMsg = data?.error?.message || data?.message || ('HTTP ' + res.status)
  check(res.ok && Array.isArray(data?.data) && data.data.length > 0, '生图失败：' + errMsg, 502)

  const item = data.data[0]
  if (item.b64_json) return Buffer.from(item.b64_json, 'base64')
  if (item.url) return await downloadImage(item.url)
  check(false, '生图接口未返回有效的图片数据', 502)
}

async function generateGemini(prompt, cfg) {
  check(cfg.apiKey, '请先在「生图设置」里填写 Gemini API Key')
  check(cfg.model, '请先在「生图设置」里填写 Gemini 生图模型')
  const base = (cfg.baseUrl || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '')
  const modelPath = cfg.model.startsWith('models/') ? cfg.model : 'models/' + cfg.model
  const url = `${base}/v1beta/${modelPath}:generateContent`

  const parts = []
  if (cfg.useReference !== false) {
    for (const file of REFERENCE_ART) {
      try {
        const bytes = readFileSync(join(root, 'stories/art', file))
        parts.push({ inline_data: { mime_type: 'image/webp', data: bytes.toString('base64') } })
      } catch {}
    }
  }
  parts.push({ text: prompt })

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio: cfg.aspectRatio || '16:9' }
      }
    }),
    signal: AbortSignal.timeout(120000)
  })
  const data = await res.json().catch(() => null)
  const errMsg = data?.error?.message || ('HTTP ' + res.status)
  check(res.ok && Array.isArray(data?.candidates), 'Gemini 生图失败：' + errMsg, 502)

  for (const cand of data.candidates) {
    for (const part of cand?.content?.parts || []) {
      const inline = part.inlineData || part.inline_data
      if (inline?.data) return Buffer.from(inline.data, 'base64')
    }
  }
  check(false, 'Gemini 未返回图片内容，请调整画面描述后重试', 502)
}

async function generateMinimax(prompt, cfg) {
  const apiKey = cfg.apiKey || loadTtsConfig().minimax.apiKey
  check(apiKey, '请先在「生图设置」或「配音设置」里填写 MiniMax API Key')
  const res = await fetch('https://api.minimax.cn/v1/image_generation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
    body: JSON.stringify({
      model: cfg.model || 'image-01',
      prompt: prompt.slice(0, 1500),
      aspect_ratio: cfg.aspectRatio || '16:9',
      response_format: 'base64',
      n: 1,
      prompt_optimizer: cfg.promptOptimizer !== false
    }),
    signal: AbortSignal.timeout(120000)
  })
  const data = await res.json().catch(() => null)
  check(res.ok && data?.base_resp?.status_code === 0,
    'MiniMax 生图失败：' + (data?.base_resp?.status_msg || ('HTTP ' + res.status)), 502)
  const b64 = data?.data?.image_base64?.[0]
  if (b64) return Buffer.from(b64, 'base64')
  const imgUrl = data?.data?.image_urls?.[0]
  if (imgUrl) return await downloadImage(imgUrl)
  check(false, 'MiniMax 生图未返回图片数据', 502)
}

async function toCoverWebp(rawBytes) {
  try {
    return await sharp(rawBytes, { limitInputPixels: 32_000_000, failOn: 'warning' })
      .rotate()
      .resize(900, 556, { fit: 'cover' })
      .flatten({ background: '#fffcf6' })
      .webp({ quality: 88 })
      .toBuffer()
  } catch {
    check(false, '模型返回的内容无法解析为有效图片', 502)
  }
}

export async function generateCover(input, cfg = loadImageConfig()) {
  check(input && typeof input === 'object', '请检查提交的内容')
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
  check(prompt.length >= 4 && prompt.length <= 4000, '请提供有效的封面提示词（4 至 4000 字）')

  let raw
  let model = ''
  if (cfg.provider === 'openai') {
    raw = await generateOpenAI(prompt, cfg.openai)
    model = cfg.openai.model
  } else if (cfg.provider === 'gemini') {
    raw = await generateGemini(prompt, cfg.gemini)
    model = cfg.gemini.model
  } else if (cfg.provider === 'minimax') {
    raw = await generateMinimax(prompt, cfg.minimax)
    model = cfg.minimax.model
  } else {
    check(false, '不支持的生图服务：' + cfg.provider)
  }

  const webp = await toCoverWebp(raw)
  return {
    image: 'data:image/webp;base64,' + webp.toString('base64'),
    provider: cfg.provider,
    model
  }
}
