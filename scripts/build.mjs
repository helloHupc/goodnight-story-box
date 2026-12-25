import { mkdirSync, writeFileSync, rmSync, renameSync, mkdtempSync, chmodSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { openLibrary, root, listStories } from '../server/library.mjs'
import { publicFiles } from '../server/export.mjs'
import { loadTtsConfig } from '../server/tts-config.mjs'
import { cosPublicBase } from '../server/cos.mjs'

const localAudio = process.env.LOCAL_AUDIO === '1' || process.argv.includes('--local-audio')
const db = openLibrary()
const output = join(root, 'dist')
const next = mkdtempSync(join(root, '.build-'))
try {
  const cos = loadTtsConfig().cos
  const useCos = !localAudio && Boolean(cosPublicBase(cos))
  const files = publicFiles(db, { useCos, cos })
  for (const [name, bytes] of Object.entries(files)) {
    const path = join(next, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, bytes)
  }
  chmodSync(next, 0o755)
  rmSync(output, { recursive: true, force: true })
  renameSync(next, output)
  const stories = listStories(db)
  const withAudio = stories.filter(s => s.audio).length
  const mode = useCos ? `音频外链 COS（${cosPublicBase(cos)}）` : '音频打入本地 dist/audio/'
  console.log(`静态阅读站已生成：共 ${stories.length} 篇故事（含 ${withAudio} 篇配音），${mode}\n${output}`)
} finally {
  rmSync(next, { recursive: true, force: true })
  db.close()
}
