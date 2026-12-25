import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const file = name => new URL('../dist/' + name, import.meta.url)
const read = name => readFileSync(file(name),'utf8')
const data = path => {
  const mime = path.endsWith('.svg') ? 'svg+xml' : path.split('.').pop()
  return 'data:image/' + mime + ';base64,' + readFileSync(file(path),'base64')
}
const catalogRaw = read('data/catalog.js')
const extract = prefix => {
  const line = catalogRaw.split('\n').find(l => l.startsWith(prefix))
  return line ? JSON.parse(line.slice(prefix.length).trim().slice(0, -1)) : []
}
const categories = extract('window.CATEGORIES = ')
const stories = extract('window.STORIES = ')
for (const story of stories) {
  story.cover = data(story.cover)
  if (story.audio) story.audio.src = 'data:audio/mpeg;base64,' + readFileSync(file(story.audio.src),'base64')
}
const app = read('app.js').replace('art/tonight.webp', () => existsSync(file('art/tonight.webp')) ? data('art/tonight.webp') : '')
const script = js => '<script>' + js.replace(/<\/script/gi,'<\\/script') + '</script>'
const safe = v => JSON.stringify(v).replaceAll('<', '\\u003c')
const html = read('index.html').replace(/art\/[\w-]+\.(?:webp|png|svg)/g,data)
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + read('style.css') + '</style>')
  .replace('<script defer src="data/catalog.js"></script>','')
  .replace('<script defer src="app.js"></script>','')
  .replace('</body>', () => script('window.CATEGORIES = ' + safe(categories) + ';window.STORIES = ' + safe(stories) + ';') + script(app) + '</body>')
const out = resolve(process.argv[2] || 'Goodnight.html')
writeFileSync(out,html)
console.log(out)
