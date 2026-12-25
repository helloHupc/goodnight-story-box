import { createHash } from 'node:crypto'
import { statSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../',import.meta.url))
const dir = resolve(process.env.STORY_DATA || join(root,'data'),'audio')
export const tracks = join(dir,'tracks')

// A recording belongs to one exact revision of the text. The audio file and its
// paragraph start times are produced outside this server and dropped into
// data/audio/tracks as <trackKey>.mp3 plus <trackKey>.json.
export function trackKey({id,title,paragraphs}) {
  return id + '-' + createHash('sha256').update(JSON.stringify([title,...paragraphs])).digest('hex').slice(0,20)
}

export function recording(story) {
  const name = trackKey(story)
  try {
    const { duration, starts } = JSON.parse(readFileSync(join(tracks,name+'.json'),'utf8'))
    if (Number.isFinite(duration) && duration > 0 && Array.isArray(starts) &&
        starts.length === story.paragraphs.length && starts.every(t => Number.isFinite(t) && t >= 0 && t < duration) &&
        statSync(join(tracks,name+'.mp3')).size > 0) {
      return {src:'audio/' + name + '.mp3', duration, starts, version:name.slice(-20)}
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('无法读取朗读文件',name,error.message)
  }
}
