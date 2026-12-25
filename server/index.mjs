import { serveAudio } from './narration.mjs'
import { serveMixAudio, serveMixMeta } from './mix.mjs'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openLibrary, root, check, listStories, saveStory, removeOrRestore } from './library.mjs'
import { listCategories, createCategory, updateCategory, reorderCategories, deleteCategory } from './categories.mjs'
import { authentication } from './auth.mjs'
import { readAsset, readerFiles, banner, catalog, siteArchive } from './export.mjs'
import { decodeCover } from './images.mjs'
import { publicTtsConfig, saveTtsConfig, loadTtsConfig } from './tts-config.mjs'
import { publicImageConfig, saveImageConfig } from './image-config.mjs'
import { generateCover } from './image-gen.mjs'
import { cosAudioUrl, cosPublicBase } from './cos.mjs'
import { startNarration, narrationJob, allNarrationJobs, fetchMinimaxVoices, ensureFfmpegStatus, detectFfmpeg } from './tts.mjs'
import { authenticateWorker, pendingWorkerStories, uploadWorkerRecording } from './worker.mjs'

const mime = {
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png'
}

async function readBody(req) {
  check(req.headers['content-type']?.split(';')[0] === 'application/json', '需要 JSON 数据', 415)
  const limit = req.url.startsWith('/api/worker/upload') ? 30*1024*1024
    : req.url.startsWith('/api/stories') ? 15*1024*1024
    : req.url.startsWith('/api/generate-cover') ? 64*1024
    : 8192
  check(Number(req.headers['content-length'] || 0) <= limit, '提交内容太大', 413)
  const chunks = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    check(size <= limit, '提交内容太大', 413)
    chunks.push(chunk)
  }
  let body
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch {}
  check(body && typeof body === 'object' && !Array.isArray(body), '请检查提交的内容')
  return body
}

function parsePublicOrigin() {
  const raw = (process.env.PUBLIC_ORIGIN || '').trim()
  if (!raw) return null
  const url = new URL(raw)
  return { origin: url.origin, host: url.host }
}

function publicStories(db) {
  const stories = listStories(db)
  const useCos = process.env.USE_COS_AUDIO === '1' || Boolean(process.env.PUBLIC_ORIGIN)
  if (!useCos) return stories
  const cos = loadTtsConfig().cos
  if (!cosPublicBase(cos)) return stories
  return stories.map(s => s.audio ? { ...s, audio: { ...s.audio, src: cosAudioUrl(s.audio.src, cos) } } : s)
}

export function createApp(db) {
  const auth = authentication(db)
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('X-Frame-Options','DENY')
    const send = (content, type, status=200) => {
      res.writeHead(status, { 'Content-Type': type })
      res.end(content)
    }
    const json = (value,status) => send(JSON.stringify(value),'application/json; charset=utf-8',status)
    const file = (name, bytes) => send(bytes, mime[extname(name)])
    try {
      const host = req.headers.host
      const port = req.socket.localPort
      const pub = parsePublicOrigin()
      const isLocalHost = [`127.0.0.1:${port}`, `localhost:${port}`].includes(host)
      const hasForward = 'x-forwarded-for' in req.headers || 'forwarded' in req.headers || 'x-forwarded-host' in req.headers
      if (pub) {
        check(host === pub.host || (isLocalHost && !hasForward), '拒绝来自未授权域名的访问', 403)
      } else {
        check(isLocalHost && !hasForward, '管理服务仅限本机直连', 403)
      }
      const path = req.url.split('?')[0]
      const get = req.method === 'GET' || req.method === 'HEAD'
      if (get && path === '/healthz') return json({ ok: true })
      if (path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/')) {
        res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'")
      }
      if (get) {
        const name = path === '/' ? 'index.html' : path.slice(1)
        if (path === '/api/mix.json') { serveMixMeta(db, req, res); return }
        if (path === '/api/mix.mp3') { await serveMixAudio(db, req, res); return }
        if (/^audio\/[a-z0-9-]+\.mp3$/.test(name) && serveAudio(db,req,res,name)) return
        if (readerFiles.includes(name) || name === banner) {
          res.setHeader('Cache-Control', name.startsWith('art/') ? 'public, max-age=604800' : 'no-cache')
          return file(name, readAsset(name))
        }
        if (name === 'data/catalog.js') {
          res.setHeader('Cache-Control', 'no-cache')
          return file(name, catalog(publicStories(db), listCategories(db)))
        }
        if (/^art\/[a-z0-9-]+\.webp$/.test(name)) {
          const result = db.prepare("SELECT image FROM stories WHERE cover=? AND status='published'").get(name)
          if (result) {
            res.setHeader('Cache-Control', 'public, max-age=604800')
            return file(name, result.image)
          }
        }
        if (['/admin','/admin/','/admin/index.html','/admin/admin.js','/admin/admin.css'].includes(path)) {
          const asset = extname(path) ? path.slice(7) : 'index.html'
          return file(asset,readFileSync(join(root,'admin',asset)))
        }
      }
      check(path.startsWith('/api/'), '未找到页面', 404)
      if (path.startsWith('/api/worker/')) {
        authenticateWorker(req)
        if (get && path === '/api/worker/pending') return json(pendingWorkerStories(db, req.url))
        if (req.method === 'POST' && path === '/api/worker/upload') {
          return json(await uploadWorkerRecording(db, await readBody(req)))
        }
        check(false, '未找到资源', 404)
      }
      const { setup,username } = auth.identify(req)
      if (get && path === '/api/session') return json({ setup, username })
      if (!get) {
        const expectedOrigin = pub ? pub.origin : ('http://' + host)
        check(req.headers.origin === expectedOrigin, pub ? '请从当前站点管理页提交' : '请从本机管理页提交', 403)
        const route = /^\/api\/(login|setup|logout|change)$/.exec(path)
        if (route && req.method === 'POST') {
          auth.enter(route[1],await readBody(req),req,res)
          return json({ ok: true })
        }
      }
      check(username, '请先登录管理员账号', 401)
      if (get && path === '/api/stories') return json(listStories(db,true))
      if (get && path === '/api/categories') return json(listCategories(db, true))
      if (req.method === 'POST' && path === '/api/categories') {
        const body = await readBody(req)
        check(auth.identify(req).username, '请重新登录', 401)
        return json(createCategory(db, body))
      }
      if (req.method === 'POST' && path === '/api/categories/reorder') {
        const body = await readBody(req)
        check(auth.identify(req).username, '请重新登录', 401)
        return json(reorderCategories(db, body))
      }
      const catMatch = /^\/api\/categories\/([a-z0-9-]+)$/.exec(path)
      if (catMatch && req.method === 'PUT') {
        const body = await readBody(req)
        check(auth.identify(req).username, '请重新登录', 401)
        return json(updateCategory(db, catMatch[1], body))
      }
      if (catMatch && req.method === 'DELETE') {
        await readBody(req).catch(() => ({}))
        check(auth.identify(req).username, '请重新登录', 401)
        return json(deleteCategory(db, catMatch[1]))
      }
      if (get && path === '/api/tts-config') return json({ ...publicTtsConfig(), ffmpeg: await ensureFfmpegStatus() })
      if (req.method === 'PUT' && path === '/api/tts-config') {
        const body = await readBody(req)
        check(auth.identify(req).username, '请重新登录', 401)
        return json({ ...saveTtsConfig(body), ffmpeg: await ensureFfmpegStatus() })
      }
      if (get && path === '/api/image-config') return json(publicImageConfig())
      if (req.method === 'PUT' && path === '/api/image-config') {
        const body = await readBody(req)
        check(auth.identify(req).username, '请重新登录', 401)
        return json(saveImageConfig(body))
      }
      if (req.method === 'POST' && path === '/api/generate-cover') {
        const body = await readBody(req)
        check(auth.identify(req).username, '请重新登录', 401)
        return json(await generateCover(body))
      }
      if (req.method === 'POST' && path === '/api/tts-voices') {
        const body = await readBody(req)
        check(auth.identify(req).username, '请重新登录', 401)
        return json(await fetchMinimaxVoices(body))
      }
      if (get && path === '/api/narrations') return json(allNarrationJobs())
      const narration = /^\/api\/stories\/([a-z0-9-]+)\/narration$/.exec(path)
      if (narration && get) return json(narrationJob(narration[1]))
      if (narration && req.method === 'POST') {
        await readBody(req)
        check(auth.identify(req).username, '请重新登录', 401)
        return json(startNarration(db, narration[1]), 202)
      }
      if (get && path === '/api/export') {
        const bytes = siteArchive(db)
        res.setHeader('Content-Disposition','attachment; filename="goodnight-site.zip"')
        return send(bytes,'application/zip')
      }
      if (get && /^\/api\/covers\/[a-z0-9-]+\.webp$/.test(path)) {
        const result = db.prepare('SELECT image FROM stories WHERE cover=?').get('art/' + path.slice(12))
        if (result) return file(path,result.image)
      }
      if (get && /^\/api\/reference\/(red-hood|duckling|train|hug|pear|pigs)\.webp$/.test(path)) {
        return file(path,readFileSync(join(root,'stories/art',path.split('/').pop())))
      }
      const match = /^\/api\/stories(?:\/([a-z0-9-]+))?$/.exec(path)
      if (match && !get) {
        const id = match[1]
        const body = await readBody(req)
        if (req.method === (id ? 'PUT' : 'POST')) {
          const image = await decodeCover(body.image)
          check(auth.identify(req).username, '请重新登录', 401)
          const storyId = saveStory(db, id, body, image)
          return json({ id:storyId })
        }
        if (id && ['PATCH','DELETE'].includes(req.method)) {
          check(auth.identify(req).username, '请重新登录', 401)
          removeOrRestore(db, id, body.revision, req.method === 'PATCH' ? 'restore' : body.purge === true ? 'purge' : 'remove')
          return json({ ok: true })
        }
      }
      check(false,'未找到资源',404)
    } catch (error) {
      if (!error.status) console.error(error)
      if (!res.headersSent) json({ error: error.status ? error.message : '服务器处理失败，请检查终端输出。' }, error.status || 500)
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = openLibrary()
  const port = Number(process.env.PORT || 4317)
  const bindHost = process.env.HOST || '127.0.0.1'
  const server = createApp(db)
  server.on('error', e => {
    console.error(e.code === 'EADDRINUSE' ? '端口已占用，请检查服务是否已启动，或设置 PORT 后重试。' : e)
    db.close()
    process.exitCode = 1
  })
  detectFfmpeg()
  server.listen(port, bindHost, () => {
    const pub = (process.env.PUBLIC_ORIGIN || '').trim()
    const url = pub || ('http://' + (bindHost === '0.0.0.0' ? '127.0.0.1' : bindHost) + ':' + server.address().port)
    console.log('晚安故事屋  ' + url + '/\n故事管理    ' + url + '/admin')
  })
}
