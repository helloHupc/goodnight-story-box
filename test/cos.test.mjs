import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request as httpRequest } from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'story-cos-'))
process.env.STORY_DATA = dir
const { openLibrary, listStories } = await import('../server/library.mjs')
const { trackKey, tracks } = await import('../server/audio.mjs')
const { saveTtsConfig, publicTtsConfig, loadTtsConfig } = await import('../server/tts-config.mjs')
const { buildCosAuth, cosAudioUrl, syncPublishedAudio } = await import('../server/cos.mjs')
const { publicFiles } = await import('../server/export.mjs')
const { createApp } = await import('../server/index.mjs')

const db = openLibrary()
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

test('COS 配置脱敏、环境变量覆盖且不落盘 env 密钥', () => {
  const pub = saveTtsConfig({
    provider: 'minimax',
    cos: {
      bucket: 'demo-123', region: 'ap-beijing', domain: 'demo-123.cos.ap-beijing.myqcloud.com',
      prefix: '/audio/', secretId: 'AKID-file-1111', secretKey: 'SKEY-file-2222'
    }
  })
  assert.equal(pub.cos.prefix, 'audio')
  assert.equal(pub.cos.secretId.configured, true)
  assert.equal(pub.cos.secretId.hint, '…1111')
  assert.equal(pub.cos.secretKey.hint, '…2222')
  assert.ok(!JSON.stringify(pub).includes('AKID-file'))
  assert.ok(!JSON.stringify(pub).includes('SKEY-file'))

  process.env.COS_SECRET_ID = 'AKID-env-8888'
  process.env.COS_SECRET_KEY = 'SKEY-env-9999'
  try {
    assert.equal(loadTtsConfig().cos.secretId, 'AKID-env-8888')
    assert.equal(publicTtsConfig().cos.secretId.source, 'env')
    saveTtsConfig({ provider: 'minimax', cos: { domain: 'cdn.example.com' } })
    const onDisk = JSON.parse(readFileSync(join(dir, 'tts-config.json'), 'utf8'))
    assert.equal(onDisk.cos.secretId, 'AKID-file-1111')
    assert.equal(onDisk.cos.secretKey, 'SKEY-file-2222')
    assert.equal(onDisk.cos.domain, 'cdn.example.com')
  } finally {
    delete process.env.COS_SECRET_ID
    delete process.env.COS_SECRET_KEY
  }
})

test('COS V5 签名与音频外链地址拼装', () => {
  const auth = buildCosAuth({
    method: 'PUT',
    pathname: '/audio/test.mp3',
    host: 'demo-123.cos.ap-beijing.myqcloud.com',
    secretId: 'AKID_TEST',
    secretKey: 'SKEY_TEST',
    now: 1700000000,
    expires: 600
  })
  assert.match(auth, /^q-sign-algorithm=sha1&q-ak=AKID_TEST&q-sign-time=1699999940;1700000600&q-key-time=1699999940;1700000600&q-header-list=host&q-url-param-list=&q-signature=[0-9a-f]{40}$/)

  assert.equal(
    cosAudioUrl('audio/hare-1234.mp3', { bucket: 'b-1', region: 'ap-beijing', prefix: 'audio' }),
    'https://b-1.cos.ap-beijing.myqcloud.com/audio/hare-1234.mp3'
  )
  assert.equal(
    cosAudioUrl('audio/hare-1234.mp3', { domain: 'https://cdn.story.test/', prefix: 'tracks' }),
    'https://cdn.story.test/tracks/hare-1234.mp3'
  )
})

test('增量同步 COS（HEAD 判重、PUT 上传）与导出改写 audio.src', async () => {
  const story = listStories(db).find(s => s.id === 'hare')
  const key = trackKey(story)
  const mp3Bytes = Buffer.from('ID3-DEMO-AUDIO-BYTES-1234567890')
  mkdirSync(tracks, { recursive: true })
  writeFileSync(join(tracks, key + '.mp3'), mp3Bytes)
  writeFileSync(join(tracks, key + '.json'), JSON.stringify({
    duration: 30,
    starts: story.paragraphs.map((_, i) => 1 + i)
  }))

  const cos = {
    bucket: 'demo-story-123456',
    region: 'ap-beijing',
    domain: 'demo-story-123456.cos.ap-beijing.myqcloud.com',
    prefix: 'audio',
    secretId: 'TEST_SECRET_ID',
    secretKey: 'TEST_SECRET_KEY'
  }

  // 1) 导出：启用 COS 时改写 catalog.js 的 audio.src 且不打包 mp3；禁用 COS 时内嵌 mp3
  const filesCos = publicFiles(db, { useCos: true, cos })
  assert.equal(filesCos['audio/' + key + '.mp3'], undefined)
  const storiesLine = filesCos['data/catalog.js'].toString('utf8').trim().split('\n').find(l => l.startsWith('window.STORIES = '))
  const exportedCos = JSON.parse(storiesLine.slice('window.STORIES = '.length, -1))
  assert.equal(
    exportedCos.find(s => s.id === 'hare').audio.src,
    `https://demo-story-123456.cos.ap-beijing.myqcloud.com/audio/${key}.mp3`
  )

  const filesLocal = publicFiles(db, { useCos: false, cos })
  assert.deepEqual(filesLocal['audio/' + key + '.mp3'], mp3Bytes)

  // 2) 增量同步：首次 404 -> PUT；二次 200 同长度 -> 跳过
  const remoteStore = new Map()
  const calls = []
  const origFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ method: init.method, url: String(url), headers: init.headers })
    if (init.method === 'HEAD') {
      const existing = remoteStore.get(String(url))
      if (!existing) return new Response(null, { status: 404 })
      return new Response(null, { status: 200, headers: { 'content-length': String(existing.length) } })
    }
    if (init.method === 'PUT') {
      assert.match(init.headers.Authorization, /^q-sign-algorithm=sha1&q-ak=TEST_SECRET_ID/)
      assert.equal(init.headers['Content-Type'], 'audio/mpeg')
      assert.match(init.headers['Cache-Control'], /immutable/)
      remoteStore.set(String(url), Buffer.from(init.body))
      return new Response(null, { status: 200 })
    }
    return origFetch(url, init)
  }
  try {
    const r1 = await syncPublishedAudio(db, cos, () => {})
    assert.deepEqual({ total: r1.total, uploaded: r1.uploaded, skipped: r1.skipped }, { total: 1, uploaded: 1, skipped: 0 })
    const r2 = await syncPublishedAudio(db, cos, () => {})
    assert.deepEqual({ total: r2.total, uploaded: r2.uploaded, skipped: r2.skipped }, { total: 1, uploaded: 0, skipped: 1 })
    assert.deepEqual(calls.map(c => c.method), ['HEAD', 'PUT', 'HEAD'])
  } finally {
    globalThis.fetch = origFetch
  }
})

function rawHttp(port, { path, method = 'GET', headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method, headers }, res => {
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    if (body) req.write(body)
    req.end()
  })
}

test('线上反代模式（PUBLIC_ORIGIN）：Host/Origin 校验、Secure Cookie、healthz 与 COS 目录地址', async () => {
  const srv = createApp(db).listen(0, '127.0.0.1')
  await once(srv, 'listening')
  const port = srv.address().port
  process.env.PUBLIC_ORIGIN = 'https://story.example.com'
  process.env.USE_COS_AUDIO = '1'
  try {
    saveTtsConfig({
      provider: 'minimax',
      cos: { bucket: 'demo-story-123456', region: 'ap-beijing', domain: 'demo-story-123456.cos.ap-beijing.myqcloud.com', prefix: 'audio' }
    })

    // 容器内 healthz 可直连
    const hz = await rawHttp(port, { path: '/healthz', headers: { Host: `127.0.0.1:${port}` } })
    assert.equal(hz.status, 200)

    // 未授权 Host 拒绝
    const badHost = await rawHttp(port, { path: '/', headers: { Host: 'evil.example.com' } })
    assert.equal(badHost.status, 403)

    // 允许的线上 Host（带反代头）返回 COS 改写后的 catalog.js
    const cat = await rawHttp(port, {
      path: '/data/catalog.js',
      headers: { Host: 'story.example.com', 'X-Forwarded-For': '1.2.3.4', 'X-Forwarded-Proto': 'https' }
    })
    assert.equal(cat.status, 200)
    assert.match(cat.text, /https:\/\/demo-story-123456\.cos\.ap-beijing\.myqcloud\.com\/audio\/hare-/)

    // 错误 Origin 拒绝，正确 HTTPS Origin 登录并下发 Secure Cookie
    const payload = JSON.stringify({ username: 'onlineadmin', password: randomBytes(16).toString('hex') })
    const badOrigin = await rawHttp(port, {
      path: '/api/setup', method: 'POST',
      headers: { Host: 'story.example.com', Origin: 'https://evil.example.com', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      body: payload
    })
    assert.equal(badOrigin.status, 403)

    const okSetup = await rawHttp(port, {
      path: '/api/setup', method: 'POST',
      headers: { Host: 'story.example.com', Origin: 'https://story.example.com', 'X-Forwarded-Proto': 'https', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      body: payload
    })
    assert.equal(okSetup.status, 200)
    const setCookie = String(okSetup.headers['set-cookie'] || '')
    assert.match(setCookie, /HttpOnly/)
    assert.match(setCookie, /SameSite=Strict/)
    assert.match(setCookie, /Secure/)
  } finally {
    delete process.env.PUBLIC_ORIGIN
    delete process.env.USE_COS_AUDIO
    await new Promise(resolve => srv.close(resolve))
  }
})
