import { recording } from './audio.mjs'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, existsSync, chmodSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_CATEGORIES, legacyCategoryIdFor, categoryLookup } from './categories.mjs'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const dataDir = resolve(process.env.STORY_DATA || join(root, 'data'))
export const databasePath = join(dataDir, 'library.sqlite')
export const featured = ['red-hood','duckling','crow','turnip','moon-monkeys','hare','thumbelina','pear','lion-mouse','pigs','bowl','puss','peach','bremen','elephant','pea','dove','bears','cinderella','hats','wind','emperor','rabbit-lion','light','nightingale','grapes','coins','stump','monkey-croc','frog-prince','aladdin','sesame']

export function check(value, message, status = 400) {
  if (!value) throw Object.assign(new Error(message), { status })
}

function resolveCategory(db, input) {
  const map = categoryLookup(db)
  if (typeof input.categoryId === 'string' && input.categoryId.trim()) {
    const found = map.get(input.categoryId.trim())
    check(found, '请选择有效的故事分类')
    return found
  }
  if (typeof input.type === 'string' && input.type.trim()) {
    const name = input.type.trim()
    for (const item of map.values()) {
      if (item.name === name) return item
    }
  }
  check(false, '请选择故事分类')
}

function validate(db, input, published) {
  const cat = resolveCategory(db, input)
  const story = { type: cat.name }
  for (const [key, label, limit] of [
    ['title','标题',100], ['country','国家或地区',60],
    ['collection','文集',120], ['author','作者',120], ['source','出处说明',3000],
    ['question','亲子问题',500], ['reference','资料链接',2048]
  ]) {
    const value = input[key] ?? ''
    check(typeof value === 'string' && value.length <= limit, label + '最多 ' + limit + ' 字')
    if (key === 'title' || (published && key !== 'reference' && key !== 'question')) {
      check(value.trim(), '请填写' + label)
    }
    if (key !== 'reference' || value.trim()) story[key] = value.trim()
  }
  if (story.reference) {
    check(/^https?:\/\//i.test(story.reference) && URL.canParse(story.reference), '资料链接必须是完整的 HTTP 或 HTTPS 地址')
  }
  for (const [key, label, count, length] of [['themes','主题',20,30], ['paragraphs','正文',2000,50000]]) {
    const list = input[key] ?? []
    check(Array.isArray(list) && list.length <= count && list.every(x => typeof x === 'string' && x.length <= length),
      label + '格式不正确或过长')
    story[key] = list.map(x => x.trim()).filter(Boolean)
    if (published) check(story[key].length, '请填写' + label)
  }
  check(story.paragraphs.join('').length <= 50000, '正文最多 50000 字')
  check(Number.isInteger(input.minAge) && input.minAge >= 1 && input.minAge <= 18, '起读年龄为 1 至 18 岁')
  story.minAge = input.minAge
  if (input.minutes != null) {
    check(Number.isInteger(input.minutes) && input.minutes > 0 && input.minutes <= 999, '讲读时长请填 1 至 999 的整数，或留空')
    story.minutes = input.minutes
  }
  return { story, categoryId: cat.id }
}

function seedDefaultCategories(db) {
  const insert = db.prepare('INSERT OR IGNORE INTO categories(id, name, parent_id, sort_order) VALUES(?, ?, ?, ?)')
  for (const cat of DEFAULT_CATEGORIES) {
    insert.run(cat.id, cat.name, cat.parentId, cat.sortOrder)
  }
}

export function openLibrary() {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(databasePath)
  chmodSync(databasePath, 0o600)
  db.exec('PRAGMA busy_timeout=5000')
  db.exec('BEGIN IMMEDIATE')
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version
    if (version === 0) {
      db.exec(`
        CREATE TABLE admin (
          id INTEGER PRIMARY KEY CHECK (id = 1), username TEXT NOT NULL,
          salt TEXT NOT NULL, hash BLOB NOT NULL
        );
        CREATE TABLE categories (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          parent_id TEXT,
          sort_order INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE stories (
          id TEXT PRIMARY KEY, body TEXT NOT NULL, status TEXT NOT NULL,
          cover TEXT UNIQUE, image BLOB, position INTEGER,
          revision INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL DEFAULT 0,
          category_id TEXT
        );
        PRAGMA user_version = 2;
      `)
      seedDefaultCategories(db)
      const insert = db.prepare("INSERT INTO stories(id,body,status,cover,image,position,category_id) VALUES (?,?,'published',?,?,?,?)")
      for (const [index, id] of featured.entries()) {
        const raw = JSON.parse(readFileSync(join(root, 'stories', 'classics', id + '.json'), 'utf8'))
        check(raw.id === id, '初始稿与文件名不符 ' + id)
        const categoryId = legacyCategoryIdFor(id, raw.type)
        const { story } = validate(db, { ...raw, categoryId }, true)
        insert.run(id, JSON.stringify(story), 'art/' + id + '.webp',
          readFileSync(join(root, 'stories/art', id + '.webp')), index, categoryId)
      }
      const historyDir = join(root, 'stories', 'history')
      if (existsSync(historyDir)) {
        const historyItems = readdirSync(historyDir)
          .filter(f => f.endsWith('.json'))
          .map(f => JSON.parse(readFileSync(join(historyDir, f), 'utf8')))
          .sort((a, b) => String(a.categoryId).localeCompare(String(b.categoryId)) || String(a.id).localeCompare(String(b.id)))
        historyItems.forEach((raw, i) => {
          const { story, categoryId } = validate(db, raw, true)
          const artFile = join(root, 'stories/art', raw.id + '.webp')
          const hasArt = existsSync(artFile)
          insert.run(raw.id, JSON.stringify(story), hasArt ? 'art/' + raw.id + '.webp' : null,
            hasArt ? readFileSync(artFile) : null, featured.length + i, categoryId)
        })
      }
    } else if (version === 1) {
      // 平滑升级至 v2：新增自定义分类表、移除旧 AI 故事、为现有故事自动归入对应分类（不修改正文，保留全部既有录音哈希）
      db.exec(`
        CREATE TABLE IF NOT EXISTS categories (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          parent_id TEXT,
          sort_order INTEGER NOT NULL DEFAULT 0
        );
      `)
      seedDefaultCategories(db)
      const cols = db.prepare('PRAGMA table_info(stories)').all()
      if (!cols.some(c => c.name === 'category_id')) {
        db.exec('ALTER TABLE stories ADD COLUMN category_id TEXT')
      }
      const rows = db.prepare('SELECT id, body, category_id FROM stories').all()
      const del = db.prepare('DELETE FROM stories WHERE id=?')
      const setCat = db.prepare('UPDATE stories SET category_id=? WHERE id=?')
      for (const row of rows) {
        let parsed = {}
        try { parsed = JSON.parse(row.body) } catch {}
        if (parsed.type === 'AI生成') {
          del.run(row.id)
          continue
        }
        if (!row.category_id) {
          setCat.run(legacyCategoryIdFor(row.id, parsed.type), row.id)
        }
      }
      db.exec('PRAGMA user_version = 2')
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    db.close()
    throw e
  }
  return db
}

export function listStories(db, admin = false) {
  const cats = categoryLookup(db)
  const fallbackSection = [...cats.values()].filter(c => !c.parentId).sort((a, b) => a.sortOrder - b.sortOrder)[0]
  const rows = db.prepare(`SELECT id,body,cover,status,revision,updated,category_id FROM stories
    ${admin ? '' : "WHERE status='published'"} ORDER BY position IS NULL DESC, position, rowid DESC`).all()
  return rows.map(({ id, body, cover, status, revision, updated, category_id }) => {
    const s = JSON.parse(body)
    const estimate = Math.max(1, Math.round(s.paragraphs.join('').length / 137))
    const cat = cats.get(category_id) || cats.get(legacyCategoryIdFor(id, s.type)) || fallbackSection
    const parent = cat?.parentId ? cats.get(cat.parentId) : cat
    const sectionId = parent?.id || 'classics'
    const sectionName = parent?.name || '经典故事'
    const categoryId = cat?.id || sectionId
    const categoryName = cat?.name || s.type || sectionName
    const audio = status === 'published' && recording({ id, ...s })
    return {
      id,
      ...s,
      type: categoryName,
      categoryId,
      categoryName,
      sectionId,
      sectionName,
      group: sectionId,
      ...(audio ? { audio } : {}),
      minutes: s.minutes ?? estimate,
      cover: cover || 'art/default.svg',
      ...(id === 'pigs' && cover !== 'art/pigs.webp' ? { customCover: true } : {}),
      ...(admin ? { status, revision, updated, autoMinutes: !s.minutes } : {})
    }
  })
}

export function saveStory(db, id, input, image) {
  const { status, revision } = input
  check(['draft','published'].includes(status), '请选择发布状态')
  const { story, categoryId } = validate(db, input, status === 'published')
  const body = JSON.stringify(story)
  const conflict = '故事已被修改或删除，请先复制未保存的文字，再刷新页面。'
  const changeCover = image !== undefined
  const storyId = id || 's-' + randomUUID()
  const cover = image ? 'art/' + storyId + '-' + createHash('sha256').update(image).digest('hex').slice(0,16) + '.webp' : null
  if (!id) {
    db.prepare('INSERT INTO stories(id,body,status,updated,cover,image,category_id) VALUES(?,?,?,?,?,?,?)')
      .run(storyId, body, status, Date.now(), cover, image ?? null, categoryId)
  } else {
    check(Number.isInteger(revision), conflict, 409)
    const sql = `UPDATE stories SET body=?, status=?, updated=?, category_id=?, revision=revision+1
      ${changeCover ? ', cover=?, image=?' : ''} WHERE id=? AND revision=? AND status!='trash'`
    const result = db.prepare(sql).run(body, status, Date.now(), categoryId, ...(changeCover ? [cover, image] : []), id, revision)
    check(result.changes, conflict, 409)
  }
  return storyId
}

export function removeOrRestore(db, id, revision, action) {
  const sql = {
    remove: "UPDATE stories SET status='trash',revision=revision+1,updated=? WHERE status!='trash'",
    restore: "UPDATE stories SET status='draft',revision=revision+1,updated=? WHERE status='trash'",
    purge: "DELETE FROM stories WHERE status='trash'"
  }[action]
  check(typeof sql === 'string' && Number.isInteger(revision), '操作无效')
  const result = db.prepare(sql + ' AND id=? AND revision=?')
    .run(...(action === 'purge' ? [] : [Date.now()]), id, revision)
  check(result.changes, '故事状态已改变，请刷新后重试。', 409)
}
