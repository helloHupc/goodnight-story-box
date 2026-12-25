import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tracks } from './audio.mjs'
import { zipSync } from 'fflate'
import { listStories, root } from './library.mjs'
import { listCategories } from './categories.mjs'
import { loadTtsConfig } from './tts-config.mjs'
import { cosAudioUrl, cosPublicBase } from './cos.mjs'

export const readerFiles = ['index.html','app.js','style.css','art/logo.svg','art/default.svg','art/touch.png']
export const banner = 'art/tonight.webp'
export const readAsset = name => readFileSync(join(root,'public',name))
export function catalog(stories, categories = []) {
  // Also safe when embedded in the single-file offline edition.
  const safe = value => JSON.stringify(value).replaceAll('<', '\\u003c')
  return Buffer.from('window.CATEGORIES = ' + safe(categories) + ';\nwindow.STORIES = ' + safe(stories) + ';\n')
}

export function publicFiles(db, options = {}) {
  const cos = options.cos ?? loadTtsConfig().cos
  const useCos = options.useCos !== false && Boolean(cosPublicBase(cos))
  const files = {}
  for (const name of readerFiles) files[name] = readAsset(name)
  db.exec('BEGIN')
  try {
    const stories = listStories(db)
    const categories = listCategories(db)
    const exported = useCos
      ? stories.map(s => s.audio ? { ...s, audio: { ...s.audio, src: cosAudioUrl(s.audio.src, cos) } } : s)
      : stories
    files['data/catalog.js'] = catalog(exported, categories)
    if (stories.some(s => s.id === 'pigs' && s.cover === 'art/pigs.webp')) files[banner] = readAsset(banner)
    for (const row of db.prepare("SELECT cover,image FROM stories WHERE status='published' AND cover IS NOT NULL").iterate()) {
      files[row.cover] = row.image
    }
    if (!useCos) {
      for (const story of stories) {
        if (story.audio) files[story.audio.src] = readFileSync(join(tracks,story.audio.src.slice(6)))
      }
    }
    db.exec('COMMIT')
    return files
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export const siteArchive = (db, options) => Buffer.from(zipSync(publicFiles(db, options), { level: 0 }))
