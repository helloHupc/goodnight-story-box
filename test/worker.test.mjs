import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'story-worker-'))
process.env.STORY_DATA = dir
const { openLibrary, listStories, saveStory, removeOrRestore } = await import('../server/library.mjs')
const { trackKey } = await import('../server/audio.mjs')
const { createApp } = await import('../server/index.mjs')

const db = openLibrary()
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
after(async () => {
  delete process.env.WORKER_TOKEN
  await new Promise(resolve => server.close(resolve))
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const call = async (path, { method = 'GET', token, body } = {}) => {
  const headers = {}
  if (token) headers.Authorization = 'Bearer ' + token
  if (body) headers['Content-Type'] = 'application/json'
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, json: await r.json() }
}

const fakeMp3Base64 = Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00'), Buffer.alloc(256, 0xaa)]).toString('base64')

test('未配置 WORKER_TOKEN 时返回 503，错误 Token 返回 401', async () => {
  delete process.env.WORKER_TOKEN
  assert.equal((await call('/api/worker/pending')).status, 503)

  process.env.WORKER_TOKEN = 'secret-worker-token-test'
  assert.equal((await call('/api/worker/pending')).status, 401)
  assert.equal((await call('/api/worker/pending', { token: 'wrong-token' })).status, 401)
})

test('仅返回已发布故事（严格排除草稿与回收站），支持上传校验与自动剔除已完成项', async () => {
  process.env.WORKER_TOKEN = 'secret-worker-token-test'
  const token = process.env.WORKER_TOKEN

  // 新建 1 篇草稿、将 1 篇移入回收站
  const draftId = saveStory(db, null, {
    title: '尚未发布的草稿故事', categoryId: 'cat-fairy', minAge: 3, status: 'draft', paragraphs: ['草稿正文']
  })
  const trashStory = listStories(db, true).find(s => s.id === 'pigs')
  removeOrRestore(db, trashStory.id, trashStory.revision, 'remove')

  // 1) 待配音列表不包含草稿和回收站
  const pending = await call('/api/worker/pending', { token })
  assert.equal(pending.status, 200)
  assert.equal(pending.json.count, 59)
  assert.ok(!pending.json.stories.some(s => s.id === draftId))
  assert.ok(!pending.json.stories.some(s => s.id === 'pigs'))

  // 显式按 ids 请求草稿/回收站也必须过滤掉
  const explicitDraft = await call(`/api/worker/pending?ids=${draftId},pigs,hare`, { token })
  assert.equal(explicitDraft.status, 200)
  assert.deepEqual(explicitDraft.json.stories.map(s => s.id), ['hare'])

  // 2) 拒绝为草稿或回收站上传音频
  const draftStory = listStories(db, true).find(s => s.id === draftId)
  const upDraft = await call('/api/worker/upload', {
    method: 'POST', token,
    body: { storyId: draftId, trackKey: trackKey(draftStory), audioBase64: fakeMp3Base64, meta: { duration: 10, starts: [1] } }
  })
  assert.equal(upDraft.status, 404)

  const upTrash = await call('/api/worker/upload', {
    method: 'POST', token,
    body: { storyId: 'pigs', trackKey: trackKey(trashStory), audioBase64: fakeMp3Base64, meta: { duration: 10, starts: trashStory.paragraphs.map((_, i) => i + 1) } }
  })
  assert.equal(upTrash.status, 404)

  // 3) 校验 trackKey 不匹配、starts 长度错误、非法音频格式
  const hare = pending.json.stories.find(s => s.id === 'hare')
  const badKey = await call('/api/worker/upload', {
    method: 'POST', token,
    body: { storyId: 'hare', trackKey: 'hare-00000000000000000000', audioBase64: fakeMp3Base64, meta: { duration: 60, starts: hare.paragraphs.map((_, i) => i + 1) } }
  })
  assert.equal(badKey.status, 409)

  const badStarts = await call('/api/worker/upload', {
    method: 'POST', token,
    body: { storyId: 'hare', trackKey: hare.trackKey, audioBase64: fakeMp3Base64, meta: { duration: 60, starts: [1] } }
  })
  assert.equal(badStarts.status, 400)

  const badAudio = await call('/api/worker/upload', {
    method: 'POST', token,
    body: { storyId: 'hare', trackKey: hare.trackKey, audioBase64: Buffer.from('not-an-mp3-file-at-all'.repeat(10)).toString('base64'), meta: { duration: 60, starts: hare.paragraphs.map((_, i) => i + 1) } }
  })
  assert.equal(badAudio.status, 400)

  // 4) 合法上传：成功写入并自动从 pending 列表移除
  const ok = await call('/api/worker/upload', {
    method: 'POST', token,
    body: {
      storyId: 'hare',
      trackKey: hare.trackKey,
      audioBase64: fakeMp3Base64,
      meta: { duration: 60, starts: hare.paragraphs.map((_, i) => 2 + i * 3), provider: 'colab-cosyvoice3', model: 'Fun-CosyVoice3-0.5B-2512' }
    }
  })
  assert.equal(ok.status, 200, ok.json.error)
  assert.equal(ok.json.ok, true)
  assert.equal(ok.json.trackKey, hare.trackKey)

  const afterPending = await call('/api/worker/pending', { token })
  assert.equal(afterPending.json.count, 58)
  assert.ok(!afterPending.json.stories.some(s => s.id === 'hare'))

  // 显式传 ?ids=hare 仍可拉取（用于强制重配覆盖）
  const forceHare = await call('/api/worker/pending?ids=hare', { token })
  assert.equal(forceHare.json.count, 1)
  assert.equal(forceHare.json.stories[0].hasAudio, true)
})
