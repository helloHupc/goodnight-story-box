import { backup } from 'node:sqlite'
import { mkdirSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { openLibrary, root } from '../server/library.mjs'

const db = openLibrary()
const dir = join(root, 'backups')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const path = join(dir, 'library-' + new Date().toISOString().replaceAll(':','-') + '.sqlite')
try {
  await backup(db, path)
  chmodSync(path,0o600)
  console.log('已备份故事、图片与管理员信息至 ' + path)
} finally { db.close() }
