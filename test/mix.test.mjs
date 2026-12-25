import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'story-mix-'))
process.env.STORY_DATA = dir
const { openLibrary, listStories, removeOrRestore } = await import('../server/library.mjs')
const { trackKey, tracks } = await import('../server/audio.mjs')
const { ensureFfmpegStatus } = await import('../server/tts.mjs')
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

function makeMp3(freq, seconds) {
  const res = spawnSync('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=${freq}:sample_rate=48000:duration=${seconds}`,
    '-c:a', 'libmp3lame', '-b:a', '96k', '-ac', '1', '-ar', '48000', '-f', 'mp3', 'pipe:1'
  ])
  if (res.status !== 0) throw new Error('ffmpeg failed: ' + res.stderr.toString())
  return res.stdout
}

test('连续无缝 MP3 流接口：精确时间轴、跨段 Range 读取、忽略回收站并产出合法 MP3', async () => {
  const ff = await ensureFfmpegStatus()
  if (!ff.available) return

  mkdirSync(tracks, { recursive: true })
  const all = listStories(db)
  const s1 = all.find(s => s.id === 'crow')
  const s2 = all.find(s => s.id === 'hare')
  const s3 = all.find(s => s.id === 'pigs')

  for (const [s, freq, dur] of [[s1, 440, 2.0], [s2, 550, 2.5], [s3, 660, 1.5]]) {
    const key = trackKey(s)
    writeFileSync(join(tracks, key + '.mp3'), makeMp3(freq, dur))
    writeFileSync(join(tracks, key + '.json'), JSON.stringify({
      duration: dur,
      starts: s.paragraphs.map((_, i) => i * 0.2)
    }))
  }
  // 将 pigs 移入回收站，确认不会混入公开连续流
  const pigsFull = listStories(db, true).find(s => s.id === 'pigs')
  removeOrRestore(db, 'pigs', pigsFull.revision, 'remove')

  // 1) mix.json 元数据
  const metaRes = await fetch(`${base}/api/mix.json?ids=crow,pigs,hare`)
  assert.equal(metaRes.status, 200)
  const meta = await metaRes.json()
  assert.deepEqual(meta.tracks.map(t => t.id), ['crow', 'hare'])
  assert.equal(meta.tracks[0].start, 0)
  assert.ok(meta.tracks[1].start > meta.tracks[0].end + 1.5, '两篇之间应有 1.8s 静音间隔')
  assert.ok(meta.totalBytes > 20000)

  // 2) HEAD 请求
  const head = await fetch(base + meta.streamUrl, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.headers.get('content-type'), 'audio/mpeg')
  assert.equal(head.headers.get('accept-ranges'), 'bytes')
  assert.equal(head.headers.get('x-accel-buffering'), 'no')
  assert.equal(Number(head.headers.get('content-length')), meta.totalBytes)

  // 3) 整段拉取并用 ffprobe 验证可正常解码且时长吻合
  const fullRes = await fetch(base + meta.streamUrl)
  assert.equal(fullRes.status, 200)
  const fullBuf = Buffer.from(await fullRes.arrayBuffer())
  assert.equal(fullBuf.length, meta.totalBytes)

  const checkFile = join(dir, 'mix-out.mp3')
  writeFileSync(checkFile, fullBuf)
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', checkFile])
  assert.equal(probe.status, 0, probe.stderr.toString())
  const realDur = Number(probe.stdout.toString().trim())
  assert.ok(Math.abs(realDur - meta.totalDuration) < 0.2, `ffprobe=${realDur}, meta=${meta.totalDuration}`)

  // 4) 跨文件+静音边界 Range 206 读取与 416 越界检查
  const midStart = Math.floor(meta.totalBytes * 0.25)
  const midEnd = Math.floor(meta.totalBytes * 0.75)
  const partial = await fetch(base + meta.streamUrl, { headers: { Range: `bytes=${midStart}-${midEnd}` } })
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('content-range'), `bytes ${midStart}-${midEnd}/${meta.totalBytes}`)
  const partialBuf = Buffer.from(await partial.arrayBuffer())
  assert.deepEqual(partialBuf, fullBuf.subarray(midStart, midEnd + 1))

  const badRange = await fetch(base + meta.streamUrl, { headers: { Range: `bytes=${meta.totalBytes + 10}-` } })
  assert.equal(badRange.status, 416)
})
