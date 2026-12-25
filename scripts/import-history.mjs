// 幂等批量导入历史/自定义分类故事到 SQLite（已存在同 id 跳过，绝不覆盖现有故事与录音）。
// 用法：node scripts/import-history.mjs <stories.json> [--publish]
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { openLibrary, saveStory } from '../server/library.mjs'

const args = process.argv.slice(2)
const filePath = args.find(a => !a.startsWith('--'))
const publish = args.includes('--publish')
if (!filePath) {
  console.error('用法：node scripts/import-history.mjs <stories.json> [--publish]')
  process.exit(1)
}

const items = JSON.parse(readFileSync(resolve(filePath), 'utf8'))
if (!Array.isArray(items)) throw new Error('JSON 必须是故事数组')

const db = openLibrary()
let inserted = 0, skipped = 0
try {
  const existsStmt = db.prepare('SELECT id FROM stories WHERE id=?')
  for (const item of items) {
    if (item.id && existsStmt.get(item.id)) {
      skipped++
      console.log(`  [跳过已存在] ${item.id} 《${item.title}》`)
      continue
    }
    const id = saveStory(db, null, {
      ...item,
      status: publish ? 'published' : (item.status || 'draft')
    })
    inserted++
    console.log(`  [已导入] ${id} 《${item.title}》 (${item.categoryId || item.type})`)
  }
  console.log(`导入完成：新增 ${inserted} 篇，跳过 ${skipped} 篇`)
} finally {
  db.close()
}
