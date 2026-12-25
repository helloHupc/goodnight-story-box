// 自定义两级分类管理（一级分区显示在阅读器顶部导航，二级分类显示在分区内横条筛选）。
import { randomUUID } from 'node:crypto'
import { check } from './library.mjs'

export const DEFAULT_CATEGORIES = [
  { id: 'classics', name: '经典故事', parentId: null, sortOrder: 10 },
  { id: 'cat-cartoon', name: '动画片故事', parentId: 'classics', sortOrder: 10 },
  { id: 'cat-fairy', name: '童话', parentId: 'classics', sortOrder: 20 },
  { id: 'cat-fable', name: '寓言', parentId: 'classics', sortOrder: 30 },
  { id: 'cat-folk', name: '民间故事', parentId: 'classics', sortOrder: 40 },
  { id: 'history', name: '中国历史', parentId: null, sortOrder: 20 },
  { id: 'dynasty-01', name: '上古与三代', parentId: 'history', sortOrder: 10 },
  { id: 'dynasty-02', name: '春秋', parentId: 'history', sortOrder: 20 },
  { id: 'dynasty-03', name: '战国', parentId: 'history', sortOrder: 30 },
  { id: 'dynasty-04', name: '秦朝', parentId: 'history', sortOrder: 40 },
  { id: 'dynasty-05', name: '西汉', parentId: 'history', sortOrder: 50 },
  { id: 'dynasty-06', name: '东汉', parentId: 'history', sortOrder: 60 },
  { id: 'dynasty-07', name: '三国', parentId: 'history', sortOrder: 70 },
  { id: 'dynasty-08', name: '两晋南北朝', parentId: 'history', sortOrder: 80 },
  { id: 'dynasty-09', name: '隋朝', parentId: 'history', sortOrder: 90 },
  { id: 'dynasty-10', name: '唐朝', parentId: 'history', sortOrder: 100 },
  { id: 'dynasty-11', name: '五代十国', parentId: 'history', sortOrder: 110 },
  { id: 'dynasty-12', name: '北宋', parentId: 'history', sortOrder: 120 },
  { id: 'dynasty-13', name: '南宋', parentId: 'history', sortOrder: 130 },
  { id: 'dynasty-14', name: '辽夏金元', parentId: 'history', sortOrder: 140 },
  { id: 'dynasty-15', name: '明朝', parentId: 'history', sortOrder: 150 },
  { id: 'dynasty-16', name: '清朝', parentId: 'history', sortOrder: 160 }
]

export const LEGACY_HISTORY_DYNASTY = {
  light: 'dynasty-05',    // 凿壁借光 -> 西汉
  pear: 'dynasty-06',     // 孔融让梨 -> 东汉
  elephant: 'dynasty-07', // 曹冲称象 -> 三国
  bowl: 'dynasty-12'      // 司马光砸缸 -> 北宋
}

export function legacyCategoryIdFor(id, type) {
  if (type === '动画片故事') return 'cat-cartoon'
  if (type === '童话') return 'cat-fairy'
  if (type === '寓言') return 'cat-fable'
  if (type === '民间故事') return 'cat-folk'
  if (type === '历史故事') return LEGACY_HISTORY_DYNASTY[id] || 'dynasty-01'
  return 'cat-fairy'
}

export function listCategories(db, admin = false) {
  const rows = db.prepare('SELECT id, name, parent_id, sort_order FROM categories ORDER BY parent_id IS NOT NULL, sort_order, rowid').all()
  const countRows = db.prepare(
    `SELECT category_id, count(*) AS n FROM stories ${admin ? "WHERE status!='trash'" : "WHERE status='published'"} GROUP BY category_id`
  ).all()
  const counts = new Map(countRows.map(r => [r.category_id, r.n]))
  const sections = []
  const byId = new Map()
  for (const r of rows) {
    const item = {
      id: r.id,
      name: r.name,
      parentId: r.parent_id || null,
      sortOrder: r.sort_order,
      storyCount: counts.get(r.id) || 0
    }
    byId.set(item.id, item)
  }
  for (const item of byId.values()) {
    if (!item.parentId) {
      const children = [...byId.values()]
        .filter(c => c.parentId === item.id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
      const total = item.storyCount + children.reduce((sum, c) => sum + c.storyCount, 0)
      sections.push({ ...item, totalStories: total, children })
    }
  }
  sections.sort((a, b) => a.sortOrder - b.sortOrder)
  return sections
}

export function categoryLookup(db) {
  const rows = db.prepare('SELECT id, name, parent_id, sort_order FROM categories').all()
  const map = new Map(rows.map(r => [r.id, { id: r.id, name: r.name, parentId: r.parent_id || null, sortOrder: r.sort_order }]))
  return map
}

function validName(value) {
  check(typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 30, '分类名称请填 1 至 30 个字')
  return value.trim()
}

export function createCategory(db, input) {
  check(input && typeof input === 'object', '请检查提交的内容')
  const name = validName(input.name)
  const parentId = input.parentId ? String(input.parentId).trim() : null
  if (parentId) {
    const parent = db.prepare('SELECT id, parent_id FROM categories WHERE id=?').get(parentId)
    check(parent && !parent.parent_id, '上级分区不存在或不是一级分区')
    const dup = db.prepare('SELECT id FROM categories WHERE parent_id=? AND name=?').get(parentId, name)
    check(!dup, '该分区下已有同名子分类', 409)
  } else {
    const dup = db.prepare('SELECT id FROM categories WHERE parent_id IS NULL AND name=?').get(name)
    check(!dup, '已有同名一级分区', 409)
  }
  const maxOrder = parentId
    ? (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories WHERE parent_id=?').get(parentId).m)
    : (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories WHERE parent_id IS NULL').get().m)
  const id = 'cat-' + randomUUID().slice(0, 8)
  db.prepare('INSERT INTO categories(id, name, parent_id, sort_order) VALUES(?, ?, ?, ?)')
    .run(id, name, parentId, maxOrder + 10)
  return { id, categories: listCategories(db, true) }
}

export function updateCategory(db, id, input) {
  check(input && typeof input === 'object', '请检查提交的内容')
  const existing = db.prepare('SELECT id, name, parent_id, sort_order FROM categories WHERE id=?').get(id)
  check(existing, '分类不存在', 404)
  const name = input.name !== undefined ? validName(input.name) : existing.name
  let parentId = existing.parent_id || null
  if (input.parentId !== undefined) {
    const nextParent = input.parentId ? String(input.parentId).trim() : null
    if (nextParent !== parentId) {
      check(existing.parent_id !== null, '一级分区不能降级为子分类')
      check(nextParent !== null, '子分类必须归属一个一级分区')
      const parent = db.prepare('SELECT id, parent_id FROM categories WHERE id=?').get(nextParent)
      check(parent && !parent.parent_id, '目标上级分区不存在')
      parentId = nextParent
    }
  }
  const dup = parentId
    ? db.prepare('SELECT id FROM categories WHERE parent_id=? AND name=? AND id!=?').get(parentId, name, id)
    : db.prepare('SELECT id FROM categories WHERE parent_id IS NULL AND name=? AND id!=?').get(name, id)
  check(!dup, '已有同名分类', 409)
  const sortOrder = Number.isInteger(input.sortOrder) ? input.sortOrder : existing.sort_order
  db.prepare('UPDATE categories SET name=?, parent_id=?, sort_order=? WHERE id=?').run(name, parentId, sortOrder, id)
  return { ok: true, categories: listCategories(db, true) }
}

export function reorderCategories(db, input) {
  check(input && Array.isArray(input.ids) && input.ids.length > 0, '请提供排序列表')
  const parentId = input.parentId ? String(input.parentId).trim() : null
  const siblings = parentId
    ? db.prepare('SELECT id FROM categories WHERE parent_id=?').all(parentId).map(r => r.id)
    : db.prepare('SELECT id FROM categories WHERE parent_id IS NULL').all().map(r => r.id)
  const set = new Set(siblings)
  check(input.ids.every(id => set.has(id)), '排序列表包含无效分类')
  const update = db.prepare('UPDATE categories SET sort_order=? WHERE id=?')
  db.exec('BEGIN IMMEDIATE')
  try {
    input.ids.forEach((cid, i) => update.run((i + 1) * 10, cid))
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return { ok: true, categories: listCategories(db, true) }
}

export function deleteCategory(db, id) {
  const existing = db.prepare('SELECT id, parent_id FROM categories WHERE id=?').get(id)
  check(existing, '分类不存在', 404)
  if (!existing.parent_id) {
    const topCount = db.prepare('SELECT count(*) AS n FROM categories WHERE parent_id IS NULL').get().n
    check(topCount > 1, '至少需要保留一个一级分区')
    const childCount = db.prepare('SELECT count(*) AS n FROM categories WHERE parent_id=?').get(id).n
    check(childCount === 0, '请先删除该分区下的所有子分类', 409)
  }
  const storyCount = db.prepare('SELECT count(*) AS n FROM stories WHERE category_id=?').get(id).n
  check(storyCount === 0, `该分类下还有 ${storyCount} 篇故事（含草稿或回收站），请先迁移或彻底删除这些故事后再删分类`, 409)
  db.prepare('DELETE FROM categories WHERE id=?').run(id)
  return { ok: true, categories: listCategories(db, true) }
}
