import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { backup, DatabaseSync } from 'node:sqlite'
import sharp from 'sharp'
import { unzipSync } from 'fflate'

// Use disposable data even when npm test runs in an existing installation.
const dir = mkdtempSync(join(tmpdir(),'wanan-test-'))
process.env.STORY_DATA = dir
const { createApp } = await import('../server/index.mjs')
const { openLibrary, listStories, root } = await import('../server/library.mjs')
const db = openLibrary()
const server = createApp(db).listen(0,'127.0.0.1')
await once(server,'listening')
const base = 'http://127.0.0.1:' + server.address().port
const admin = { username:'测试员', password:randomBytes(20).toString('hex') }
let cookie = ''
after(async () => {
  await new Promise(resolve => server.close(resolve))
  db.close()
  rmSync(dir, {recursive:true,force:true})
})

function request(path, method = 'GET', body, extra = {}) {
  return fetch(base + path, { method, body:body ? JSON.stringify(body) : undefined,
    headers:{ cookie, origin:base, 'content-type':'application/json', ...extra } })
}
async function call(path, method, body, status = 200, extra) {
  const r = await request('/api/' + path,method,body,extra)
  const json = await r.json()
  assert.equal(r.status,status, json.error || path)
  const token = r.headers.get('set-cookie')
  if (token) cookie = token.split(';')[0]
  return json
}
const catalogData = async () => {
  const text = await (await request('/data/catalog.js')).text()
  const lines = text.trim().split('\n')
  const categories = JSON.parse(lines[0].slice('window.CATEGORIES = '.length, -1))
  const stories = JSON.parse(lines[1].slice('window.STORIES = '.length, -1))
  return { categories, stories }
}
const library = async () => (await catalogData()).stories
const archive = async () => unzipSync(new Uint8Array(await (await request('/api/export')).arrayBuffer()))
const bytes = async path => Buffer.from(await (await request(path)).arrayBuffer())

test('原始目录、正文、封面与阅读页路径', async () => {
  const { categories, stories } = await catalogData()
  assert.equal(categories.length, 2)
  assert.equal(categories[0].id, 'classics')
  assert.equal(categories[1].id, 'history')
  assert.equal(categories[1].children.length, 16)
  assert.equal(stories.length,60)
  assert.equal(stories.filter(s => s.group === 'classics').length,28)
  assert.equal(stories.filter(s => s.group === 'history').length,32)
  assert.equal(stories[0].id, 'red-hood')
  for (const s of stories) {
    const folder = s.id.startsWith('hist-') ? 'history' : 'classics'
    const source = JSON.parse(readFileSync(join(root,'stories',folder,s.id + '.json')))
    assert.deepEqual(s.paragraphs,source.paragraphs)
    if (!s.id.startsWith('hist-')) {
      assert.deepEqual(await bytes('/' + s.cover),readFileSync(join(root,'stories',s.cover)))
    }
  }
  assert.equal((await request('/')).status,200)
  assert.equal((await request('/admin')).status,200)
  assert.equal((await request('/data/library.sqlite')).status,404)
})

test('首次设置、登录、修改密码、注销和权限校验', async () => {
  assert.equal((await call('session')).setup,true)
  await call('stories','GET',null,401)
  await call('export','GET',null,401)
  await call('setup','POST',admin,403,{origin:'http://example.org'})
  await call('setup','POST',{...admin,password:'abc'},400)
  await call('setup','POST',admin)
  assert.equal((await call('session')).username,admin.username)
  await call('setup','POST',admin,409)
  await call('change','POST',{...admin,oldPassword:'wrong'},401)
  const first = cookie
  const updated = {...admin,password:randomBytes(16).toString('hex')}
  await call('change','POST',{...updated,oldPassword:admin.password})
  await call('stories','GET',null,401,{cookie:first})
  await call('logout','POST',{})
  await call('stories','POST',{},401)
  await call('login','POST',admin,401)
  await call('login','POST',updated)
  await call('stories','POST',{},403,{origin:'https://example.org'})
  assert.equal((await call('stories')).length,60)
})

test('未完成的草稿和回收站不会出现在导出文件中，恢复与彻底删除可用',async () => {
  const draft = {title:'测试草稿待续',type:'童话',minAge:4,status:'draft'}
  const {id} = await call('stories','POST',draft)
  const path = 'stories/' + id
  const draftInDb = (await call('stories')).find(s => s.id === id)
  assert.equal(draftInDb.status,'draft')
  assert.equal((await library()).length,60)
  await call(path,'PUT',{...draft,revision:1,status:'published'},400)
  await call(path,'DELETE',{revision:1})
  assert.equal((await call('stories')).find(s => s.id === id).status,'trash')
  await call(path,'PATCH',{revision:2})
  assert.equal((await call('stories')).find(s => s.id === id).status,'draft')
  await call(path,'DELETE',{revision:3})
  await call(path,'DELETE',{revision:4,purge:true})
  assert.equal((await call('stories')).length,60)
})

test('新增、编辑、图片解码裁切、冲突检测、撤下、导出及恢复默认图', async () => {
  const example = (await library()).find(s => s.id === 'crow')
  const image = 'data:image/webp;base64,' + (await bytes('/art/duckling.webp')).toString('base64')
  const story = {...example,title:'星空列车测试',image,status:'published',minutes:null,paragraphs:['一'.repeat(274),'</script>']}
  await call('stories','POST',{...story,image:'data:image/webp;base64,aaaa'},400)
  await call('stories','POST',{...story,reference:'javascript:void(0)'},400)
  const { id } = await call('stories','POST',story)
  const path = 'stories/' + id
  const current = (await library())[0]
  assert.equal(current.id,id)
  assert.equal(current.group,'classics')
  assert.equal(current.minutes,2)
  assert.equal(current.paragraphs[1],'</script>')
  const info = await sharp(await bytes('/' + current.cover)).metadata()
  assert.deepEqual([info.width,info.height,info.format],[900,556,'webp'])
  const zip = await archive()
  assert.equal(Object.keys(zip).length,41)
  for (const name of Object.keys(zip)) {
    assert.match(name,/^(index\.html|style\.css|app\.js|art\/[a-z0-9-]+\.(webp|png|svg)|data\/catalog\.js)$/)
  }
  assert.ok(zip[current.cover])
  const prior = {...story,image:undefined,revision:1,title:'修改后'}
  await call(path,'PUT',prior)
  await call(path,'PUT',prior,409)
  assert.equal((await library())[0].cover,current.cover)
  await call(path,'PUT',{...prior,revision:2,status:'draft'})
  assert.equal((await request('/' + current.cover)).status,404)
  assert.equal((await request('/api/covers/' + current.cover.slice(4))).status,200)
  const draftZip = await archive()
  assert.ok(!draftZip[current.cover])
  assert.ok(!Buffer.from(draftZip['data/catalog.js']).toString().includes('修改后'))
  await call(path,'PUT',{...prior,revision:3,image:null})
  assert.equal((await library())[0].cover,'art/default.svg')
  await call(path,'DELETE',{revision:4})
  assert.equal((await library()).length,60)
})

test('备份能还原管理员、图片、草稿和回收站，重开不会再次初始化', async () => {
  const path = join(dir,'backup.sqlite')
  await backup(db,path)
  const restored = new DatabaseSync(path)
  assert.deepEqual(listStories(restored,true),listStories(db,true))
  assert.equal(restored.prepare('SELECT count(*) n FROM admin').get().n,1)
  assert.equal(restored.prepare('SELECT count(image) n FROM stories').get().n,32)
  restored.close()
  const reopened = openLibrary()
  assert.equal(listStories(reopened,true).length,61)
  reopened.close()
})
