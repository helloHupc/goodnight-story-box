import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const dir = mkdtempSync(join(tmpdir(), 'story-cat-'))
process.env.STORY_DATA = dir
const dbFile = join(dir, 'library.sqlite')

// 先构造一个 v1 旧数据库，包含 AI 故事、4 篇历史故事与 1 篇动画片故事，模拟线上升级前现状
{
  const legacy = new DatabaseSync(dbFile)
  legacy.exec(`
    CREATE TABLE admin (
      id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL,
      salt TEXT NOT NULL, hash BLOB NOT NULL
    );
    CREATE TABLE stories (
      id TEXT PRIMARY KEY, body TEXT NOT NULL, status TEXT NOT NULL,
      cover TEXT UNIQUE, image BLOB, position INTEGER,
      revision INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL DEFAULT 0
    );
    PRAGMA user_version = 1;
  `)
  const ins = legacy.prepare('INSERT INTO stories(id,body,status,cover,image,position,revision,updated) VALUES(?,?,?,?,?,1,1,1000)')
  const put = (id, status, body) => ins.run(id, JSON.stringify({
    title: body.title, type: body.type, country: '中国', author: '作者', collection: '文集',
    source: '来源', reference: '', themes: ['智慧'], minAge: 3, minutes: 2, question: '',
    paragraphs: body.paragraphs
  }), status, null, null)
  put('digger', 'published', { title: '小挖机', type: 'AI生成', paragraphs: ['AI 第一段。'] })
  put('hug', 'trash', { title: '抱抱', type: 'AI生成', paragraphs: ['AI 回收站。'] })
  put('light', 'published', { title: '凿壁借光', type: '历史故事', paragraphs: ['匡衡小时候家里很穷。'] })
  put('pear', 'published', { title: '孔融让梨', type: '历史故事', paragraphs: ['孔融把大梨让给哥哥。'] })
  put('elephant', 'published', { title: '曹冲称象', type: '历史故事', paragraphs: ['曹冲想到用船称象。'] })
  put('bowl', 'trash', { title: '司马光砸缸', type: '历史故事', paragraphs: ['司马光砸破水缸。'] })
  put('cartoon-1', 'published', { title: '小熊跳水坑', type: '动画片故事', paragraphs: ['小熊喜欢踩水坑。'] })
  legacy.close()
}

const { openLibrary, listStories } = await import('../server/library.mjs')
const { trackKey, tracks } = await import('../server/audio.mjs')
const { listCategories } = await import('../server/categories.mjs')
const { createApp } = await import('../server/index.mjs')

// 预先给 light 放一份 v1 录音，验证迁移后 trackKey 不变、录音依旧有效
const lightPreKey = trackKey({ id: 'light', title: '凿壁借光', paragraphs: ['匡衡小时候家里很穷。'] })
mkdirSync(tracks, { recursive: true })
writeFileSync(join(tracks, lightPreKey + '.mp3'), Buffer.from('ID3-LEGACY-AUDIO-DATA'))
writeFileSync(join(tracks, lightPreKey + '.json'), JSON.stringify({ duration: 15, starts: [2.1] }))

const db = openLibrary()
const server = createApp(db).listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
after(async () => {
  await new Promise(resolve => server.close(resolve))
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

test('v1 -> v2 数据库自动迁移：删除 AI 故事、按朝代归类历史故事且不破坏既有录音 trackKey', () => {
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2)
  const all = listStories(db, true)
  assert.equal(all.some(s => s.id === 'digger' || s.id === 'hug'), false)
  assert.equal(all.length, 5)

  const byId = Object.fromEntries(all.map(s => [s.id, s]))
  assert.equal(byId.light.categoryId, 'dynasty-05')
  assert.equal(byId.light.categoryName, '西汉')
  assert.equal(byId.light.sectionId, 'history')
  assert.equal(trackKey(byId.light), lightPreKey)
  assert.ok(byId.light.audio, '既有录音不应因迁移失效')
  assert.equal(byId.light.audio.src, 'audio/' + lightPreKey + '.mp3')

  assert.equal(byId.pear.categoryId, 'dynasty-06')
  assert.equal(byId.elephant.categoryId, 'dynasty-07')
  assert.equal(byId.bowl.categoryId, 'dynasty-12')
  assert.equal(byId['cartoon-1'].categoryId, 'cat-cartoon')
  assert.equal(byId['cartoon-1'].sectionId, 'classics')

  const cats = listCategories(db, false)
  assert.equal(cats.length, 2)
  assert.equal(cats[1].children.length, 16)
  assert.equal(cats[1].totalStories, 3) // bowl 在回收站，不计入 published
})

test('分类管理 HTTP 接口：鉴权、增删改排序、重命名不破坏录音与删除防误删校验', async () => {
  // 未登录拒绝
  const unauth = await fetch(base + '/api/categories')
  assert.equal(unauth.status, 401)

  const admin = { username: 'catadmin', password: randomBytes(16).toString('hex') }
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

  // 1) 新建一级分区与子分类，同名返回 409
  const secRes = await call('categories', 'POST', { name: '睡前科普' })
  assert.equal(secRes.status, 200)
  const secId = secRes.json.id
  assert.equal((await call('categories', 'POST', { name: '睡前科普' })).status, 409)

  const sub1 = await call('categories', 'POST', { name: '小动物', parentId: secId })
  const sub2 = await call('categories', 'POST', { name: '星空宇宙', parentId: secId })
  assert.equal(sub1.status, 200)
  assert.equal(sub2.status, 200)
  assert.equal((await call('categories', 'POST', { name: '小动物', parentId: secId })).status, 409)

  // 2) 重排序子分类
  const reordered = await call('categories/reorder', 'POST', { parentId: secId, ids: [sub2.json.id, sub1.json.id] })
  assert.equal(reordered.status, 200)
  const newSec = reordered.json.categories.find(s => s.id === secId)
  assert.deepEqual(newSec.children.map(c => c.id), [sub2.json.id, sub1.json.id])

  // 3) 重命名已有故事的分类，故事 type/categoryName 同步更新但录音 trackKey 不变
  const renamed = await call('categories/dynasty-05', 'PUT', { name: '西汉时期' })
  assert.equal(renamed.status, 200)
  const lightAfter = listStories(db).find(s => s.id === 'light')
  assert.equal(lightAfter.categoryName, '西汉时期')
  assert.equal(lightAfter.type, '西汉时期')
  assert.equal(trackKey(lightAfter), lightPreKey)
  assert.ok(lightAfter.audio)
  await call('categories/dynasty-05', 'PUT', { name: '西汉' })

  // 4) 有故事或有子分类时不允许删除（409），清空后可以删除
  assert.equal((await call('categories/dynasty-05', 'DELETE')).status, 409)
  assert.equal((await call('categories/' + secId, 'DELETE')).status, 409)
  assert.equal((await call('categories/' + sub1.json.id, 'DELETE')).status, 200)
  assert.equal((await call('categories/' + sub2.json.id, 'DELETE')).status, 200)
  assert.equal((await call('categories/' + secId, 'DELETE')).status, 200)
})
