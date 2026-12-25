// 腾讯云 COS V5 原生签名与音频增量同步模块（零新增 npm 依赖）。
// 仅在本机部署/同步时调用，生产静态站只直接读取公开 HTTPS 音频链接。
import { createHash, createHmac } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { tracks } from './audio.mjs'
import { check, listStories } from './library.mjs'
import { loadTtsConfig } from './tts-config.mjs'

const sha1 = str => createHash('sha1').update(str).digest('hex')
const hmacSha1 = (key, str) => createHmac('sha1', key).update(str).digest('hex')

function cosEncode(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}

export function cosEndpointHost(cos) {
  if (!cos?.bucket || !cos?.region) return ''
  return `${cos.bucket}.cos.${cos.region}.myqcloud.com`
}

// 对外播放域名：优先使用配置的 domain（可绑定自定义 CDN 域名），否则回落默认 COS 域名。
export function cosPublicBase(cos = loadTtsConfig().cos) {
  const raw = (cos?.domain || cosEndpointHost(cos) || '').trim()
  if (!raw) return ''
  const host = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw
  return host.replace(/\/+$/, '')
}

export function cosObjectKey(cos, filename) {
  const prefix = (cos?.prefix || 'audio').replace(/^\/+|\/+$/g, '')
  const clean = filename.replace(/^\/+/, '')
  return prefix ? `${prefix}/${clean}` : clean
}

export function cosAudioUrl(relativeSrc, cos = loadTtsConfig().cos) {
  const base = cosPublicBase(cos)
  if (!base) return relativeSrc
  const filename = relativeSrc.replace(/^audio\//, '')
  return `${base}/${cosObjectKey(cos, filename)}`
}

// 生成腾讯云 COS XML API V5 Authorization 签名头。
export function buildCosAuth({ method, pathname, host, secretId, secretKey, now = Math.floor(Date.now() / 1000), expires = 600 }) {
  const signTime = `${now - 60};${now + expires}`
  const signKey = hmacSha1(secretKey, signTime)
  const httpMethod = method.toLowerCase()
  const uriPathname = pathname.startsWith('/') ? pathname : '/' + pathname
  const headerList = 'host'
  const httpHeaders = `host=${cosEncode(host.toLowerCase())}`
  const httpString = `${httpMethod}\n${uriPathname}\n\n${httpHeaders}\n`
  const stringToSign = `sha1\n${signTime}\n${sha1(httpString)}\n`
  const signature = hmacSha1(signKey, stringToSign)
  return `q-sign-algorithm=sha1&q-ak=${secretId}&q-sign-time=${signTime}&q-key-time=${signTime}&q-header-list=${headerList}&q-url-param-list=&q-signature=${signature}`
}

async function headCosObject(cos, objectKey) {
  const host = cosEndpointHost(cos)
  const pathname = '/' + objectKey
  const auth = buildCosAuth({
    method: 'HEAD', pathname, host, secretId: cos.secretId, secretKey: cos.secretKey
  })
  const res = await fetch(`https://${host}${pathname}`, {
    method: 'HEAD',
    headers: { Host: host, Authorization: auth },
    signal: AbortSignal.timeout(30000)
  })
  if (res.status === 404) return null
  check(res.ok, `检查 COS 对象失败（${objectKey}）：HTTP ${res.status}`, 502)
  return { size: Number(res.headers.get('content-length') || 0), etag: res.headers.get('etag') || '' }
}

async function putCosObject(cos, objectKey, bytes, contentType = 'audio/mpeg') {
  const host = cosEndpointHost(cos)
  const pathname = '/' + objectKey
  const auth = buildCosAuth({
    method: 'PUT', pathname, host, secretId: cos.secretId, secretKey: cos.secretKey
  })
  const res = await fetch(`https://${host}${pathname}`, {
    method: 'PUT',
    headers: {
      Host: host,
      Authorization: auth,
      'Content-Type': contentType,
      // trackKey 含正文内容哈希，文件不可变，适合长缓存
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Length': String(bytes.length)
    },
    body: bytes,
    signal: AbortSignal.timeout(120000)
  })
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    check(false, `上传 COS 失败（${objectKey}）：HTTP ${res.status} ${detail}`, 502)
  }
}

export function isCosUploadConfigured(cos = loadTtsConfig().cos) {
  return Boolean(cos?.bucket && cos?.region && cos?.secretId && cos?.secretKey)
}

export async function uploadAudioFile(filename, localFile, cos = loadTtsConfig().cos) {
  check(isCosUploadConfigured(cos), '请先配置 COS Bucket、Region、SecretId 和 SecretKey')
  const size = statSync(localFile).size
  const objectKey = cosObjectKey(cos, filename)
  const remote = await headCosObject(cos, objectKey)
  if (remote && remote.size === size) {
    return { uploaded: false, objectKey, url: cosAudioUrl('audio/' + filename, cos) }
  }
  const bytes = readFileSync(localFile)
  await putCosObject(cos, objectKey, bytes, 'audio/mpeg')
  return { uploaded: true, objectKey, url: cosAudioUrl('audio/' + filename, cos) }
}

export async function syncPublishedAudio(db, cos = loadTtsConfig().cos, log = console.log) {
  check(cos?.bucket && cos?.region, '请先配置 COS Bucket 和 Region（data/tts-config.json 或环境变量）')
  check(cos?.secretId && cos?.secretKey, '请先配置 COS SecretId 和 SecretKey（data/tts-config.json 或环境变量）')
  const stories = listStories(db).filter(s => s.audio)
  let uploaded = 0, skipped = 0
  for (const story of stories) {
    const filename = story.audio.src.slice(6) // 去掉 audio/
    const localFile = join(tracks, filename)
    const size = statSync(localFile).size
    const res = await uploadAudioFile(filename, localFile, cos)
    if (!res.uploaded) {
      skipped++
      log(`  [跳过] ${res.objectKey} (${(size / 1024).toFixed(0)} KB) — 《${story.title}》`)
    } else {
      uploaded++
      log(`  [上传] ${res.objectKey} (${(size / 1024).toFixed(0)} KB) — 《${story.title}》`)
    }
  }
  return { total: stories.length, uploaded, skipped, baseUrl: cosPublicBase(cos) }
}
