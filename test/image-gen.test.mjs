import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'

const dir = mkdtempSync(join(tmpdir(), 'story-imggen-'))
process.env.STORY_DATA = dir
const { openLibrary, listStories } = await import('../server/library.mjs')
const { saveTtsConfig } = await import('../server/tts-config.mjs')
const { saveImageConfig, publicImageConfig, loadImageConfig } = await import('../server/image-config.mjs')
const { generateCover } = await import('../server/image-gen.mjs')
const { createApp } = await import('../server/index.mjs')

const db = openLibrary()
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
after(async () => {
  await new Promise(resolve => server.close(resolve))
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const samplePng = await sharp({
  create: { width: 1200, height: 800, channels: 3, background: { r: 245, g: 210, b: 140 } }
}).png().toBuffer()

test('生图配置落盘 600、脱敏返回、环境变量优先且不回写磁盘，MiniMax 可复用配音密钥', () => {
  saveTtsConfig({
    provider: 'minimax',
    minimax: { apiKey: 'sk-tts-mm-7788', voiceId: 'Voice1', model: 'speech-2.8-hd', speed: 0.95 }
  })
  const pub = saveImageConfig({
    provider: 'openai',
    openai: { baseUrl: 'https://ark.cn-beijing.volces.com/api/v3/', apiKey: 'sk-img-1234', model: 'doubao-seedream', size: '1536x1024' },
    gemini: { baseUrl: 'https://generativelanguage.googleapis.com', apiKey: 'AIza-gem-5678', model: 'gemini-2.5-flash-image', aspectRatio: '16:9', useReference: true },
    minimax: { apiKey: '', model: 'image-01', aspectRatio: '16:9', promptOptimizer: true }
  })
  assert.equal(pub.openai.baseUrl, 'https://ark.cn-beijing.volces.com/api/v3')
  assert.equal(pub.openai.apiKey.hint, '…1234')
  assert.equal(pub.gemini.apiKey.hint, '…5678')
  assert.equal(pub.minimax.apiKey.configured, true)
  assert.equal(pub.minimax.apiKey.source, 'tts')
  assert.equal(pub.minimax.apiKey.hint, '…7788')
  assert.ok(!JSON.stringify(pub).includes('sk-img-'))
  assert.ok(!JSON.stringify(pub).includes('AIza-gem-'))
  assert.equal(statSync(join(dir, 'image-config.json')).mode & 0o777, 0o600)

  process.env.IMAGE_PROVIDER = 'gemini'
  process.env.IMAGE_GEMINI_API_KEY = 'AIza-env-9999'
  try {
    assert.equal(loadImageConfig().provider, 'gemini')
    assert.equal(publicImageConfig().gemini.apiKey.source, 'env')
    saveImageConfig({ provider: 'openai', openai: { apiKey: '' } })
    const onDisk = JSON.parse(readFileSync(join(dir, 'image-config.json'), 'utf8'))
    assert.equal(onDisk.gemini.apiKey, 'AIza-gem-5678')
    assert.equal(onDisk.openai.apiKey, 'sk-img-1234')
  } finally {
    delete process.env.IMAGE_PROVIDER
    delete process.env.IMAGE_GEMINI_API_KEY
  }
})

test('OpenAI 兼容、Gemini（附带参考图）与 MiniMax 三种生图后端均产出 900x556 WebP', async () => {
  const origFetch = globalThis.fetch
  const seen = []
  globalThis.fetch = async (url, init) => {
    const u = String(url)
    seen.push({ url: u, headers: init.headers, body: init.body ? JSON.parse(init.body) : null })
    if (u.endsWith('/images/generations')) {
      return new Response(JSON.stringify({ data: [{ b64_json: samplePng.toString('base64') }] }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      })
    }
    if (u.includes(':generateContent')) {
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: samplePng.toString('base64') } }] } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    if (u === 'https://api.minimax.cn/v1/image_generation') {
      return new Response(JSON.stringify({
        base_resp: { status_code: 0, status_msg: 'success' },
        data: { image_base64: [samplePng.toString('base64')] }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    return origFetch(url, init)
  }
  try {
    const rOpenAI = await generateCover({ prompt: '为《小熊晚安》画一张手绘睡前封面' }, {
      provider: 'openai',
      openai: { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-o', model: 'gpt-image-1', size: '1536x1024' }
    })
    assert.match(rOpenAI.image, /^data:image\/webp;base64,/)
    assert.equal(seen[0].body.response_format, undefined) // gpt-image-1 不传 response_format
    const meta1 = await sharp(Buffer.from(rOpenAI.image.split(',')[1], 'base64')).metadata()
    assert.deepEqual([meta1.width, meta1.height, meta1.format], [900, 556, 'webp'])

    const rGemini = await generateCover({ prompt: '为《小熊去露营》画一张手绘封面' }, {
      provider: 'gemini',
      gemini: { baseUrl: 'https://generativelanguage.googleapis.com', apiKey: 'sk-g', model: 'gemini-2.5-flash-image', aspectRatio: '16:9', useReference: true }
    })
    assert.match(rGemini.image, /^data:image\/webp;base64,/)
    assert.equal(seen[1].headers['x-goog-api-key'], 'sk-g')
    assert.equal(seen[1].body.contents[0].parts.length, 3) // 2 张参考图 + 1 段文本提示词

    const rMinimax = await generateCover({ prompt: '为《汪汪队》画一张温馨睡前封面' }, {
      provider: 'minimax',
      minimax: { apiKey: '', model: 'image-01', aspectRatio: '16:9', promptOptimizer: true }
    })
    assert.match(rMinimax.image, /^data:image\/webp;base64,/)
    assert.equal(seen[2].headers.Authorization, 'Bearer sk-tts-mm-7788') // 自动复用配音 Key
  } finally {
    globalThis.fetch = origFetch
  }
})

test('HTTP 接口：配置生图模型、生成封面并保存「动画片故事」（无需必填资料链接）', async () => {
  const admin = { username: 'imgadmin', password: randomBytes(16).toString('hex') }
  let cookie = ''
  const call = async (path, method = 'GET', body) => {
    const r = await fetch(base + '/api/' + path, {
      method,
      headers: { cookie, origin: base, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    })
    const token = r.headers.get('set-cookie')
    if (token) cookie = token.split(';')[0]
    return { status: r.status, json: await r.json() }
  }

  assert.equal((await call('setup', 'POST', admin)).status, 200)
  const putCfg = await call('image-config', 'PUT', {
    provider: 'minimax',
    minimax: { apiKey: '', model: 'image-01', aspectRatio: '16:9', promptOptimizer: true }
  })
  assert.equal(putCfg.status, 200)
  assert.equal(putCfg.json.provider, 'minimax')
  assert.equal(putCfg.json.minimax.apiKey.source, 'tts')

  const origFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (String(url) === 'https://api.minimax.cn/v1/image_generation') {
      return new Response(JSON.stringify({
        base_resp: { status_code: 0, status_msg: 'success' },
        data: { image_base64: [samplePng.toString('base64')] }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    return origFetch(url, init)
  }
  let generatedImage = ''
  try {
    const gen = await call('generate-cover', 'POST', { prompt: '为《小熊去露营》画一张儿童睡前封面' })
    assert.equal(gen.status, 200, gen.json.error)
    assert.match(gen.json.image, /^data:image\/webp;base64,/)
    generatedImage = gen.json.image
  } finally {
    globalThis.fetch = origFetch
  }

  // 新增「动画片故事」并直接发布（不填 reference 和 question 也允许发布，且归属 classics 经典区）
  const created = await call('stories', 'POST', {
    title: '小熊去露营',
    type: '动画片故事',
    country: '中国',
    author: '动画改编',
    collection: '森林小伙伴',
    source: '原创测试用动画故事。',
    question: '',
    themes: ['家庭', '冒险'],
    paragraphs: ['今天天气真好，熊爸爸开着小车带大家去山坡上露营。', '晚上星星亮晶晶的，小熊盖好小被子睡着了。'],
    minAge: 3,
    status: 'published',
    image: generatedImage
  })
  assert.equal(created.status, 200, created.json.error)

  const story = listStories(db).find(s => s.id === created.json.id)
  assert.equal(story.type, '动画片故事')
  assert.equal(story.group, 'classics')
  assert.equal(story.question, '')
  assert.match(story.cover, /^art\/s-.*\.webp$/)

  // 修改已发布故事时清空 question 同样允许保存
  const updated = await call('stories/' + created.json.id, 'PUT', {
    ...story,
    revision: 1,
    status: 'published',
    question: ''
  })
  assert.equal(updated.status, 200, updated.json.error)
})
