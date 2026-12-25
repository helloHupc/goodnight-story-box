import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

const dir = mkdtempSync(join(tmpdir(), 'story-tts-'))
process.env.STORY_DATA = dir
const { saveTtsConfig, publicTtsConfig, loadTtsConfig } = await import('../server/tts-config.mjs')
const {
  narrationJob, allNarrationJobs, startNarration, estimateBillingChars,
  fetchMinimaxVoices, ensureFfmpegStatus, _setFfmpegAvailableForTest
} = await import('../server/tts.mjs')
const { concatMp3Js, parseMp3Frames } = await import('../server/mp3-concat.mjs')
const { openLibrary, listStories, saveStory } = await import('../server/library.mjs')
const { recording, tracks } = await import('../server/audio.mjs')
const { createApp } = await import('../server/index.mjs')

const db = openLibrary()
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
after(async () => {
  _setFfmpegAvailableForTest(null)
  await new Promise(resolve => server.close(resolve))
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

// 用本机 ffmpeg 生成短测试 MP3（32kHz 单声道 128kbps，与 MiniMax 返回格式一致）
function makeToneMp3(freq, seconds, padSilence = 0) {
  const args = padSilence > 0
    ? [
        '-v', 'error',
        '-f', 'lavfi', '-t', String(padSilence), '-i', 'anullsrc=r=32000:cl=mono',
        '-f', 'lavfi', '-t', String(seconds), '-i', `sine=frequency=${freq}:sample_rate=32000`,
        '-f', 'lavfi', '-t', String(padSilence), '-i', 'anullsrc=r=32000:cl=mono',
        '-filter_complex', '[0:a][1:a][2:a]concat=n=3:v=0:a=1[out]', '-map', '[out]',
        '-c:a', 'libmp3lame', '-b:a', '128k', '-ac', '1', '-f', 'mp3', 'pipe:1'
      ]
    : [
        '-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=${freq}:sample_rate=32000:duration=${seconds}`,
        '-c:a', 'libmp3lame', '-b:a', '128k', '-ac', '1', '-f', 'mp3', 'pipe:1'
      ]
  const res = spawnSync('ffmpeg', args)
  if (res.status !== 0) throw new Error('failed to build test mp3: ' + res.stderr.toString())
  return res.stdout
}

function probeDuration(file) {
  const res = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  assert.equal(res.status, 0, res.stderr.toString())
  return Number(res.stdout.toString().trim())
}

async function waitForDone(storyId) {
  for (let i = 0; i < 200; i++) {
    const job = narrationJob(storyId)
    if (job.state === 'done' || job.state === 'error') return job
    await new Promise(r => setTimeout(r, 50))
  }
  throw new Error('job timed out')
}

test('配音配置保存到 data、权限 600、脱敏返回、环境变量优先且不回写磁盘', () => {
  const pub = saveTtsConfig({
    provider: 'minimax',
    minimax: { apiKey: 'sk-secret-1234', voiceId: 'Voice1', model: 'speech-2.8-hd', speed: 0.95 },
    doubao: { apiKey: '', speakerId: '', resourceId: 'seed-icl-2.0', speed: 0.95 }
  })
  assert.equal(pub.minimax.apiKey.configured, true)
  assert.equal(pub.minimax.apiKey.hint, '…1234')
  assert.equal(pub.minimax.apiKey.source, 'file')
  assert.ok(!JSON.stringify(pub).includes('sk-secret'))
  assert.equal(loadTtsConfig().minimax.apiKey, 'sk-secret-1234')
  assert.equal(statSync(join(dir, 'tts-config.json')).mode & 0o777, 0o600)

  // 留空不修改已保存密钥
  saveTtsConfig({ provider: 'doubao', minimax: { apiKey: '' }, doubao: { apiKey: '' } })
  assert.equal(loadTtsConfig().minimax.apiKey, 'sk-secret-1234')
  assert.equal(publicTtsConfig().provider, 'doubao')

  // 环境变量优先于文件配置，且保存其他设置时不会把 env 密钥落盘
  process.env.TTS_PROVIDER = 'minimax'
  process.env.MINIMAX_API_KEY = 'sk-env-9999'
  process.env.MINIMAX_VOICE_ID = 'DemoVoice_001'
  try {
    const cfg = loadTtsConfig()
    assert.equal(cfg.provider, 'minimax')
    assert.equal(cfg.minimax.apiKey, 'sk-env-9999')
    assert.equal(cfg.minimax.voiceId, 'DemoVoice_001')
    const masked = publicTtsConfig()
    assert.equal(masked.minimax.apiKey.hint, '…9999')
    assert.equal(masked.minimax.apiKey.source, 'env')

    saveTtsConfig({ provider: 'minimax', minimax: { apiKey: '', voiceId: 'FileVoice', speed: 0.95 } })
    const onDisk = JSON.parse(readFileSync(join(dir, 'tts-config.json'), 'utf8'))
    assert.equal(onDisk.minimax.apiKey, 'sk-secret-1234')
    assert.equal(onDisk.minimax.voiceId, 'FileVoice')
  } finally {
    delete process.env.TTS_PROVIDER
    delete process.env.MINIMAX_API_KEY
    delete process.env.MINIMAX_VOICE_ID
  }
})

test('计费字符预估与基本参数校验', () => {
  const chars = estimateBillingChars({ title: '测试', paragraphs: ['你好abc'] })
  // 「今天晚上要讲的故事是，测试。」(14个全角=28) + 「你好」(4) + 「abc」(3) = 35
  assert.equal(chars, 35)
  assert.equal(narrationJob('nope').state, 'idle')
  assert.throws(() => startNarration(db, 'nope'), /故事不存在/)
})

test('纯 JS MP3 帧解析与静音帧拼接产出合法 MP3 与精确时间轴', async () => {
  const ff = await ensureFfmpegStatus()
  if (!ff.available) return
  const seg0 = makeToneMp3(440, 0.8)
  const seg1 = makeToneMp3(520, 1.0)
  const seg2 = makeToneMp3(600, 0.9)
  assert.ok(parseMp3Frames(seg0).length > 10)

  const out = concatMp3Js([
    { audio: seg0, pauseAfter: 1.0, paragraph: null },
    { audio: seg1, pauseAfter: 0.35, paragraph: 0 },
    { audio: seg2, pauseAfter: 0.35, paragraph: 1 }
  ], 0.25)

  assert.equal(out.starts.length, 2)
  assert.ok(out.starts[0] > 1.9 && out.starts[0] < 2.3, 'first paragraph start: ' + out.starts[0])
  assert.ok(out.starts[1] > out.starts[0] + 1.2 && out.starts[1] < out.starts[0] + 1.6, 'second paragraph start: ' + out.starts[1])
  assert.ok(out.duration > out.starts[1] + 1.1, 'total duration: ' + out.duration)

  // 用 ffprobe 验证纯 JS 拼出的 MP3 可正常解码且时长吻合
  const probeFile = join(dir, 'js-concat-check.mp3')
  const { writeFileSync } = await import('node:fs')
  writeFileSync(probeFile, out.audio)
  const realDur = probeDuration(probeFile)
  assert.ok(Math.abs(realDur - out.duration) < 0.15, `ffprobe=${realDur}, js=${out.duration}`)
})

test('配音管线（ffmpeg 响度统一与无 ffmpeg 纯 JS 降级）、防重复提交、修改正文失效', async () => {
  const ff = await ensureFfmpegStatus()
  if (!ff.available) return

  // 每段自带头尾 0.35s 静音（模拟 MiniMax 输出），验证 silenceremove 裁静音后 starts 按裁剪后时长累加
  const toneA = makeToneMp3(440, 0.7, 0.35) // 裁剪后约 0.8s（0.05 + 0.7 + 0.05）
  const toneB = makeToneMp3(550, 0.8, 0.35) // 裁剪后约 0.9s（0.05 + 0.8 + 0.05）
  const toneC = makeToneMp3(660, 0.7, 0.35) // 裁剪后约 0.8s
  const samples = [toneA, toneB, toneC]

  // 创建一篇短测试故事
  const storyId = saveStory(db, null, {
    title: '小星星晚安',
    categoryId: 'cat-fairy',
    type: '童话',
    country: '中国',
    author: '睡前小故事',
    collection: '测试集',
    source: '测试用',
    question: '你喜欢星星吗？',
    themes: ['晚安'],
    paragraphs: ['天黑了，小星星亮起来。', '月亮轻轻说晚安。'],
    minAge: 3,
    status: 'published'
  })

  // 1) ffmpeg 路径
  let callIndex = 0
  const started = startNarration(db, storyId, {
    synthesize: async () => {
      await new Promise(r => setTimeout(r, 30))
      return { audio: samples[callIndex++ % samples.length], usage: 20 }
    }
  })
  assert.equal(started.state, 'pending')
  assert.equal(started.total, 3)
  // 防重复提交
  assert.throws(() => startNarration(db, storyId, { synthesize: async () => ({ audio: toneA, usage: 1 }) }), /正在生成录音/)

  const doneJob = await waitForDone(storyId)
  assert.equal(doneJob.state, 'done', doneJob.error)
  assert.equal(doneJob.done, 3)
  assert.equal(doneJob.normalized, true)
  assert.equal(doneJob.usageCharacters, 60)

  const story = listStories(db, true).find(s => s.id === storyId)
  assert.ok(story.audio, '应识别出新生成的录音')
  assert.equal(story.audio.starts.length, 2)
  // starts[0] ≈ 0.25 + 0.80 + 1.0 = 2.05s（若未裁头尾静音会是 0.25 + 1.4 + 1.0 = 2.65s）
  assert.ok(story.audio.starts[0] > 1.85 && story.audio.starts[0] < 2.25, 'trimmed starts[0]=' + story.audio.starts[0])
  // starts[1] - starts[0] ≈ 0.90 + 0.35 = 1.25s（若未裁头尾静音会超过 1.85s）
  const gap = story.audio.starts[1] - story.audio.starts[0]
  assert.ok(gap > 1.05 && gap < 1.45, 'trimmed paragraph gap=' + gap)

  // 2) 修改正文后状态回到待配音
  saveStory(db, storyId, { ...story, paragraphs: ['新的正文第一段。', '新的正文第二段。'] })
  const edited = listStories(db, true).find(s => s.id === storyId)
  assert.equal(edited.audio, undefined)
  assert.equal(recording(edited), undefined)

  // 3) 无 ffmpeg 纯 JS 降级路径
  _setFfmpegAvailableForTest(false)
  try {
    callIndex = 0
    startNarration(db, storyId, {
      synthesize: async () => ({ audio: samples[callIndex++ % samples.length], usage: 15 })
    })
    const jsJob = await waitForDone(storyId)
    assert.equal(jsJob.state, 'done', jsJob.error)
    assert.equal(jsJob.normalized, false)
    assert.match(jsJob.warning, /响度未统一/)
    const afterJs = listStories(db, true).find(s => s.id === storyId)
    assert.ok(afterJs.audio)
    assert.equal(afterJs.audio.starts.length, 2)
    const mp3File = join(tracks, afterJs.audio.src.slice(6))
    const realDur = probeDuration(mp3File)
    assert.ok(Math.abs(realDur - afterJs.audio.duration) < 0.2)
  } finally {
    _setFfmpegAvailableForTest(null)
  }

  // 4) 失败可展示原因并重试
  startNarration(db, storyId, {
    synthesize: async () => { throw new Error('模拟网络超时') }
  })
  const errJob = await waitForDone(storyId)
  assert.equal(errJob.state, 'error')
  assert.match(errJob.error, /模拟网络超时/)
  assert.equal(allNarrationJobs()[storyId].state, 'error')
})

test('HTTP 接口：配音配置、代理拉取音色（密钥不出后端）', async () => {
  const admin = { username: 'tester', password: randomBytes(16).toString('hex') }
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
  const cfgRes = await call('tts-config')
  assert.equal(cfgRes.status, 200)
  assert.equal(typeof cfgRes.json.ffmpeg.available, 'boolean')

  // 模拟 MiniMax get_voice 返回
  const origFetch = globalThis.fetch
  let seenAuth = ''
  globalThis.fetch = async (url, init) => {
    if (String(url) === 'https://api.minimax.cn/v1/get_voice') {
      seenAuth = init.headers.Authorization
      return new Response(JSON.stringify({
        base_resp: { status_code: 0, status_msg: 'success' },
        voice_cloning: [{ voice_id: 'DemoVoice_001', description: ['爸爸声音'], created_time: '2026-12-19' }],
        system_voice: []
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    return origFetch(url, init)
  }
  try {
    const vRes = await call('tts-voices', 'POST', { apiKey: 'sk-live-test-key', voiceType: 'voice_cloning' })
    assert.equal(vRes.status, 200)
    assert.equal(seenAuth, 'Bearer sk-live-test-key')
    assert.equal(vRes.json.voices.length, 1)
    assert.equal(vRes.json.voices[0].id, 'DemoVoice_001')
    assert.ok(!JSON.stringify(vRes.json).includes('sk-live-test-key'))

    // 直接调用 fetchMinimaxVoices 留空 apiKey 时使用已保存配置
    const direct = await fetchMinimaxVoices({ voiceType: 'voice_cloning' })
    assert.equal(seenAuth, 'Bearer sk-secret-1234')
    assert.equal(direct.voices[0].id, 'DemoVoice_001')
  } finally {
    globalThis.fetch = origFetch
  }
})
