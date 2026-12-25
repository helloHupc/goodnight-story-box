import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'

const dir = mkdtempSync(join(tmpdir(),'story-audio-'))
process.env.STORY_DATA = dir
const { openLibrary, listStories, saveStory, removeOrRestore } = await import('../server/library.mjs')
const { trackKey,tracks } = await import('../server/audio.mjs')
const { createApp } = await import('../server/index.mjs')
const { siteArchive } = await import('../server/export.mjs')
const db = openLibrary()
const server = createApp(db).listen(0,'127.0.0.1')
await once(server,'listening')
const base = 'http://127.0.0.1:' + server.address().port
after(async () => {
  await new Promise(resolve => server.close(resolve))
  db.close()
  rmSync(dir,{recursive:true,force:true})
})
const request = (path, options={}) => fetch(base+'/'+path,options)
const item = () => listStories(db,true).find(s => s.id === 'pigs')
const key = trackKey(item())
const name = 'audio/' + key + '.mp3'
const content = Buffer.from('ID3TESTabcdefghijklmnopqrstuvwxyz')
const info = {duration:120,starts:item().paragraphs.map((_,idx)=>2+2*idx)}
mkdirSync(tracks,{recursive:true})
writeFileSync(join(tracks,key+'.mp3'),content)

test('缺少时间轴时不展示未完成的录音，发布后才提供音频',async () => {
  assert.equal(item().audio,undefined)
  assert.equal((await request(name)).status,404)
  writeFileSync(join(tracks,key+'.json'),JSON.stringify(info))
  assert.equal(item().audio.src,name)
  assert.equal(item().audio.duration,120)
  assert.deepEqual(item().audio.starts,info.starts)
  assert.equal((await request('my_voice/reference.wav')).status,404)
  assert.equal((await request('data/audio/tracks/' + key + '.json')).status,404)
  const zip=unzipSync(siteArchive(db))
  assert.deepEqual(Buffer.from(zip[name]),content)
  assert.ok(Object.keys(zip).every(fn=> !/my_voice|private|\.wav|\.onnx|\.sqlite|cache/.test(fn)))
})
test('播放器支持 HEAD、整段和区间请求，无效范围返回 416', async () => {
  const head = await request(name,{method:'HEAD'})
  assert.equal(head.headers.get('content-type'),'audio/mpeg')
  assert.equal(head.headers.get('accept-ranges'),'bytes')
  assert.equal(head.headers.get('content-length'),String(content.length))
  assert.equal((await head.arrayBuffer()).byteLength,0)
  assert.deepEqual(Buffer.from(await (await request(name)).arrayBuffer()),content)
  for (const [range,start,end] of [['0-1',0,2],['4-',4,content.length],['-7',content.length-7,content.length],['2-999',2,content.length]]) {
    const response = await request(name,{headers:{Range:'bytes='+range}})
    assert.equal(response.status,206)
    assert.equal(response.headers.get('content-range'),`bytes ${start}-${end-1}/${content.length}`)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),content.subarray(start,end))
  }
  for (const range of ['9-2','999-','-0','0-2,5-7']) {
    assert.equal((await request(name,{headers:{Range:'bytes='+range}})).status,416)
  }
})
test('更换封面可沿用声音，修改文章或删除后不再对外提供旧版', async () => {
  const old = item()
  saveStory(db,old.id,{...old,themes:['亲情']},null)
  assert.equal(item().audio.src,name)
  saveStory(db,old.id,{...item(),paragraphs:['新的正文']})
  assert.equal(item().audio,undefined)
  assert.equal((await request(name)).status,404)
  assert.equal(unzipSync(siteArchive(db))[name],undefined)
  saveStory(db,old.id,{...item(),paragraphs:old.paragraphs})
  assert.equal(item().audio.src,name)
  removeOrRestore(db,old.id,item().revision,'remove')
  assert.equal((await request(name)).status,404)
  assert.equal(unzipSync(siteArchive(db))[name],undefined)
})
