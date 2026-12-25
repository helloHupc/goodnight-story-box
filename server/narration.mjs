import { createReadStream, statSync } from 'node:fs'
import { join } from 'node:path'
import { tracks } from './audio.mjs'
import { listStories } from './library.mjs'

// Serve only the current published revision. Seeking on iOS and desktop needs byte ranges.
export function serveAudio(db, req, res, name) {
  const story = listStories(db).find(s => s.audio?.src === name)
  if (!story) return false
  const file = join(tracks, name.slice(6))
  const { size } = statSync(file)
  let start = 0, end = size - 1
  const range = req.headers.range
  res.setHeader('Accept-Ranges','bytes')
  res.setHeader('Content-Type','audio/mpeg')
  res.setHeader('Cache-Control','private, no-cache')
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (match && match[1]) {
      start = Number(match[1])
      if (match[2]) end = Math.min(Number(match[2]),size-1)
    } else if (match && match[2]) {
      start = Math.max(size-Number(match[2]),0)
    } else start = size
    if (start > end || start >= size) {
      res.writeHead(416,{'Content-Range':'bytes */'+size})
      res.end()
      return true
    }
    res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`)
  }
  res.writeHead(range ? 206 : 200, {'Content-Length': end-start+1})
  if (req.method === 'HEAD') res.end()
  else {
    const body = createReadStream(file, {start,end})
    res.on('close',() => body.destroy())
    body.on('error',() => res.destroy())
    body.pipe(res)
  }
  return true
}
