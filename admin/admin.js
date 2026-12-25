'use strict'
const $ = id => document.getElementById(id)
const icons = {
  sound:'M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4',
  book:'M12 6Q7 2 2 5v14q5-3 10 1 5-4 10-1V5q-5-3-10 1v14',
  star:'M12 2l3 6 6.8 1-4.9 4.8 1.2 6.8L12 17.4l-6.1 3.2 1.2-6.8L2.2 9 9 8Z',
  plus:'M5 12h14M12 5v14',back:'M15 5l-7 7 7 7',close:'M6 6l12 12M6 18 18 6',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2q0-4 8-4t8 4v2',
  exit:'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M9 12h12m-4-4 4 4-4 4',
  download:'M12 3v12m-5-5 5 5 5-5M3 16v4q0 1 2 1h14q2 0 2-1v-4',
  upload:'M12 15V3M7 8l5-5 5 5M3 16v4q0 1 2 1h14q2 0 2-1v-4',
  search:'M18 10.8a7.4 7.4 0 1 1-14.8 0 7.4 7.4 0 1 1 14.8 0ZM16 16l5 5',
  note:'M14 2H5v20h14V7Zm0 0v5h5M9 11h6m-6 5h6',
  image:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 18l5-5 4 4 5-7 4 5M10 8a1.6 1.6 0 1 1-3.2 0A1.6 1.6 0 1 1 10 8Z',
  tag:'M3 4v8l9 9 9-9-9-9H4ZM8 7a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
  spark:'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',
  copy:'M9 9h12v12H9ZM15 6V3H3v12h3',
  edit:'M14 5l5 5M4 15 16 3q1-1 2 0l3 3-13 13-5 1Z',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7'
}
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`
document.querySelectorAll('[data-icon]').forEach(i => i.innerHTML = icon(i.dataset.icon))
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const labels = {all:'全部故事',published:'已发布',draft:'草稿',trash:'回收站'}
const editor = $('editor'), fields = editor.elements, credentials = $('credentials')
const perPage = 10
let books = [], categories = [], tab = 'all', page = 1, active, changed = false, currentUser, mode, timer, pendingCover
let temporaryURL, previewVersion = 0, readingCover = false, generatingCover = false, customScene = ''
let ttsConfigCache = null, imageConfigCache = null
const activeJobs = new Map()
const jobTimers = new Map()
function show(id) {
  for (const key of ['shelf','auth','editor','ttsForm','imageForm','catView']) $(key).hidden = key !== id
  window.scrollTo(0,0)
}
function toast(text) {
  clearTimeout(timer)
  $('toast').textContent = text
  $('toast').hidden = false
  timer = setTimeout(() => $('toast').hidden = true, 3500)
}
function decide(title, body, button, danger = false) {
  $('decision').textContent = title
  $('detail').textContent = body
  $('accept').textContent = button
  $('accept').className = danger ? 'danger' : 'primary'
  const box = $('confirmBox')
  box.returnValue = ''
  box.showModal()
  return new Promise(resolve => box.onclose = () => resolve(box.returnValue === 'yes'))
}
async function api(path, method = 'GET', body) {
  const res = await fetch('/api/' + path, {
    method, headers: body ? {'Content-Type':'application/json'} : {},
    body: body ? JSON.stringify(body) : undefined
  })
  if (!res.ok) {
    const message = (await res.json()).error
    if (res.status === 401 && !['login','change'].includes(path)) {
      if (changed) throw Error('登录已过期。请在新标签页登录管理后台，然后回到这里保存。')
      await boot()
    }
    throw Error(message)
  }
  return path === 'export' ? res.blob() : res.json()
}
function accountForm(action) {
  mode = action
  const setup = action === 'setup', change = action === 'change'
  credentials.reset()
  credentials.querySelector('.error').textContent = ''
  $('authTitle').textContent = setup ? '创建管理员' : change ? '账号设置' : '管理员登录'
  $('authIntro').textContent = setup ? '首次使用，请设置管理故事库的账号和密码。' :
    change ? '保存后，其他设备需要重新登录。' : '登录后即可编辑故事、更新封面和导出网站。'
  $('passLabel').textContent = change ? '新密码' : '密码'
  $('confirmField').hidden = mode === 'login'
  $('oldField').hidden = $('cancelAccount').hidden = !change
  const f = credentials.elements
  f.username.value = currentUser || ''
  f.password.autocomplete = mode === 'login' ? 'current-password' : 'new-password'
  f.password.placeholder = mode === 'login' ? '输入密码' : '至少 10 个字符'
  f.confirm.required = mode !== 'login'
  f.oldPassword.required = change
  $('submitAccount').textContent = setup ? '创建并进入故事库' : change ? '保存账号设置' : '登录'
  show('auth')
}
async function boot() {
  const session = await api('session')
  currentUser = session.username
  $('account').hidden = $('logout').hidden = !currentUser
  $('account').querySelector('span').textContent = currentUser || ''
  $('account').setAttribute('aria-label','账号设置')
  $('account').title = '账号设置'
  if (!currentUser) {
    books = []
    $('rows').replaceChildren()
    accountForm(session.setup ? 'setup' : 'login')
  } else await shelf()
}
credentials.onsubmit = async event => {
  event.preventDefault()
  const data = Object.fromEntries(new FormData(credentials))
  $('submitAccount').disabled = true
  try {
    if (mode !== 'login' && data.confirm !== data.password) throw Error('两次输入的密码不一致')
    delete data.confirm
    await api(mode,'POST',data)
    credentials.reset()
    await boot()
  } catch (error) { credentials.querySelector('.error').textContent = error.message }
  finally { $('submitAccount').disabled = false }
}
async function leaveEditor() {
  if (changed && !await decide('放弃本次编辑？','尚未保存的内容将会丢失。','放弃编辑',true)) return false
  changed = false
  clearPreview()
  return true
}
$('account').onclick = async () => { if (await leaveEditor()) accountForm('change') }
$('cancelAccount').onclick = () => show('shelf')
$('logout').onclick = async () => {
  if (!await leaveEditor()) return
  await api('logout','POST',{})
  location.replace('/admin')
}
window.onbeforeunload = event => {
  if (changed) { event.preventDefault(); event.returnValue = true }
}
window.onpageshow = event => { if (event.persisted && !changed) boot().catch(e => toast(e.message)) }

function fillCategoryControls() {
  const prevFilter = $('section').value
  const filterOpts = ['<option value="">全部分类</option>']
  const editorOpts = []
  for (const sec of categories) {
    filterOpts.push(`<option value="sec:${escapeHTML(sec.id)}">${escapeHTML(sec.name)}</option>`)
    if (sec.children?.length) {
      for (const ch of sec.children) {
        filterOpts.push(`<option value="cat:${escapeHTML(ch.id)}">　└ ${escapeHTML(ch.name)}</option>`)
      }
      editorOpts.push(`<optgroup label="${escapeHTML(sec.name)}">` +
        sec.children.map(ch => `<option value="${escapeHTML(ch.id)}">${escapeHTML(ch.name)}</option>`).join('') +
        '</optgroup>')
    } else {
      editorOpts.push(`<option value="${escapeHTML(sec.id)}">${escapeHTML(sec.name)}</option>`)
    }
  }
  $('section').innerHTML = filterOpts.join('')
  if ([...$('section').options].some(o => o.value === prevFilter)) $('section').value = prevFilter
  fields.categoryId.innerHTML = editorOpts.join('')
}

async function shelf() {
  const [list, cats, jobs, cfg] = await Promise.all([
    api('stories'),
    api('categories'),
    api('narrations').catch(() => ({})),
    api('tts-config').catch(() => null)
  ])
  books = list
  categories = cats
  if (cfg) ttsConfigCache = cfg
  fillCategoryControls()
  activeJobs.clear()
  for (const [id, job] of Object.entries(jobs || {})) {
    activeJobs.set(id, job)
    if (job.state === 'pending' || job.state === 'running') watchJob(id)
  }
  render()
  show('shelf')
}
const coverURL = s => !s || s.cover.endsWith('.svg') ? '/art/default.svg' : '/api/covers/' + s.cover.slice(4)
function render() {
  const statusBooks = key => books.filter(s => key === 'all' ? s.status !== 'trash' : s.status === key)
  $('tabs').innerHTML = Object.entries(labels).map(([key,label]) =>
    `<button aria-pressed="${key === tab}" data-tab="${key}">${label} <span>${statusBooks(key).length}</span></button>`).join('')
  const query = $('query').value.trim().toLowerCase()
  const filterVal = $('section').value
  const matchCat = s => !filterVal || (filterVal.startsWith('sec:') ? s.sectionId === filterVal.slice(4) : s.categoryId === filterVal.slice(4))
  const result = statusBooks(tab).filter(s => matchCat(s) &&
    [s.title,s.author,s.collection,s.sectionName,s.categoryName,...s.themes].join(' ').toLowerCase().includes(query))
  const total = Math.max(1,Math.ceil(result.length / perPage))
  page = Math.min(page,total)
  const trash = tab === 'trash'
  $('rows').innerHTML = result.slice((page-1)*perPage,page*perPage).map(s => {
    const title = escapeHTML(s.title)
    const name = trash ? `<span class="title">${title}</span>` :
      `<button class="title" data-do="edit">${title}</button>`
    const action = trash ? '彻底删除' : '删除'
    const actionLabel = trash ? '恢复' : '编辑'
    const job = activeJobs.get(s.id)
    const busy = job && (job.state === 'pending' || job.state === 'running')
    const jobText = !job ? '' :
      job.state === 'pending' ? '排队中…' :
      job.state === 'running' ? `生成中 ${job.done}/${job.total} 段` :
      job.state === 'error' ? '失败：' + (job.error || '请重试') :
      job.state === 'done' && job.warning ? '已生成（响度未统一）' : ''
    const jobClass = job?.state === 'error' ? 'jobState jobError' : job?.warning ? 'jobState jobWarn' : 'jobState'
    const narrateLabel = busy ? '生成中…' : job?.state === 'error' ? '重试录音' : s.audio ? '重新生成录音' : '生成录音'
    const catLabel = s.categoryId === s.sectionId ? s.sectionName : `${s.sectionName} · ${s.categoryName}`
    return `<div class="row" data-id="${s.id}">
      <div class="story"><img loading="lazy" src="${coverURL(s)}" alt=""><div>${name}
      <div class="byline">${escapeHTML([s.collection,s.author].filter(Boolean).join(' · ') || s.themes.join(' · ') || '尚未填写作者')}</div></div></div>
      <span class="category">${escapeHTML(catLabel)}</span>
      <span class="age">${s.minAge} 岁+ · ${s.minutes} 分钟</span>
      <div class="voiceState"><span class="status ${s.status}">${labels[s.status]}</span>
      ${s.audio ? `<a href="/#story/${s.id}" aria-label="试听《${title}》" target="_blank" rel="noopener">${icon('sound')}试听</a>` :
        s.status === 'published' ? '<span class="noAudio">待配音</span>' : ''}
      ${s.status === 'published' ? `<button class="narrate" data-do="narrate" ${busy ? 'disabled' : ''}>${narrateLabel}</button><span class="${jobClass}" role="status">${escapeHTML(jobText)}</span>` : ''}</div>
      <div class="flex actions">
        <button class="edit" data-do="${trash?'restore':'edit'}" aria-label="${actionLabel}《${title}》">${trash?'':icon('edit')}${actionLabel}</button>
        <button class="remove" data-do="remove" title="${action}" aria-label="${action}《${title}》">${icon('trash')}</button>
      </div></div>`
  }).join('') || `<div class="empty"><img alt="" src="/art/logo.svg" width="52">${query||filterVal?'没有找到符合条件的故事':trash?'回收站是空的':'这里还没有故事'}</div>`
  $('count').textContent = '共 ' + result.length + ' 篇'
  const start = Math.max(1, Math.min(page - 2, total - 4))
  const pages = Array.from({length: Math.min(5,total)}, (_,i) => start + i)
  $('pager').innerHTML = total === 1 ? '' : pages.map(n =>
    `<button data-page="${n}" ${n===page?'aria-current="page"':''}>${n}</button>`).join('')
}
$('tabs').onclick = e => {
  const el = e.target.closest('[data-tab]')
  if (el) { tab = el.dataset.tab; page = 1; render() }
}
$('pager').onclick = e => {
  if (e.target.dataset.page) { page = Number(e.target.dataset.page); render(); window.scrollTo(0,0) }
}
$('query').oninput = $('section').onchange = () => { page = 1; render() }
$('rows').onclick = async event => {
  const btn = event.target.closest('button')
  if (!btn) return
  const s = books.find(book => book.id === btn.closest('.row').dataset.id)
  const action = btn.dataset.do
  if (action === 'edit') return edit(s)
  if (action === 'narrate') return narrate(s, btn)
  const purge = s.status === 'trash', restore = action === 'restore'
  if (!restore && !await decide(purge ? '彻底删除故事？' : '移到回收站？',
    '《' + s.title + '》' + (purge ? '和它的封面将被永久删除，无法撤销。' : '将从阅读页移除，可在回收站恢复为草稿。'),
    purge ? '彻底删除' : '移到回收站', true)) return
  btn.disabled = true
  try {
    await api('stories/' + s.id,restore ? 'PATCH' : 'DELETE',{ revision:s.revision, purge })
    if (restore) { tab = 'draft'; page = 1 }
    books = await api('stories')
    render()
    toast(restore ? '已恢复到草稿' : purge ? '故事已彻底删除' : '已移到回收站')
  } catch (e) { toast(e.message) }
  finally { btn.disabled = false }
}
$('export').onclick = async () => {
  try { books = await api('stories') } catch (e) { return toast(e.message) }
  render()
  const count = books.filter(s => s.status === 'published').length
  const ready = books.filter(s => s.audio).length
  const caution = ready < count ? '还有 ' + (count-ready) + ' 篇没有音频。可等配音补齐后再导出。' : ''
  if (!await decide('导出静态阅读站？','将打包 ' + count + ' 篇已发布故事，包含 ' + ready + ' 篇配音。' + caution + '原始录音素材、草稿和账号不会导出。',ready < count ? '仍然下载' : '下载 ZIP')) return
  $('export').disabled = true
  try {
    const url = URL.createObjectURL(await api('export'))
    const link = document.createElement('a')
    link.href = url
    link.download = 'goodnight-site.zip'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url),60000)
  } catch (e) { toast(e.message) }
  finally { $('export').disabled = false }
}

function paragraphs() {
  return fields.paragraphs.value.split(/\r?\n/).map(p => p.trim()).filter(Boolean)
}
function estimate() {
  const count = paragraphs().join('').length
  $('estimate').textContent = count + ' 字 · 约 ' + Math.max(1,Math.round(count/137)) + ' 分钟'
}
function edit(s) {
  active = s
  fillCategoryControls()
  editor.reset()
  editor.querySelector('.error').textContent = ''
  changed = false
  $('editorTitle').textContent = s ? '编辑故事' : '新增故事'
  const published = s?.status === 'published'
  $('publish').textContent = $('endSave').textContent = published ? '保存修改' : '发布故事'
  $('saveDraft').textContent = published ? '转为草稿' : '保存草稿'
  for (const [id,key] of [['countries','country'],['authors','author'],['collections','collection']]) {
    $(id).innerHTML = Array.from(new Set(books.filter(b => b.status !== 'trash').map(b => b[key]).filter(Boolean)),
      v => '<option value="' + escapeHTML(v) + '"></option>').join('')
  }
  if (s) {
    for (const name of ['title','country','collection','author','source','reference','categoryId','question','minAge']) {
      fields[name].value = s[name] ?? ''
    }
    fields.themes.value = s.themes.join('，')
    fields.paragraphs.value = s.paragraphs.join('\n\n')
    fields.minutes.value = s.autoMinutes ? '' : s.minutes
  }
  estimate()
  customScene = ''
  clearPreview()
  show('editor')
}
$('add').onclick = () => edit(null)
$('cancel').onclick = $('discard').onclick = async () => { if (await leaveEditor()) show('shelf') }
editor.oninput = () => { changed = true }
fields.paragraphs.oninput = estimate
editor.onsubmit = async e => {
  e.preventDefault()
  if (readingCover || generatingCover) return toast('封面处理中，请稍后再保存。')
  const status = e.submitter?.value || 'draft'
  if (status === 'draft' && active?.status === 'published' &&
     !await decide('转为草稿？','保存修改后，这篇故事会从阅读页中移除。','转为草稿')) return
  const buttons = editor.querySelectorAll('button')
  for (const b of buttons) b.disabled = true
  try {
    const data = Object.fromEntries(new FormData(editor))
    data.status = status
    data.revision = active?.revision
    data.minAge = Number(data.minAge)
    data.minutes = data.minutes ? Number(data.minutes) : null
    data.paragraphs = paragraphs()
    data.themes = [...new Set(data.themes.split(/[,，、;；\n]+/).map(t => t.trim()).filter(Boolean))]
    if (!data.reference) delete data.reference
    if (pendingCover !== undefined) data.image = pendingCover
    const result = await api(active ? 'stories/' + active.id : 'stories',active ? 'PUT' : 'POST',data)
    if (activeJobs.get(result.id)?.state === 'done') activeJobs.delete(result.id)
    changed = false
    clearPreview()
    $('section').value = $('query').value = ''
    if (tab !== 'all') tab = status
    const [list, cats] = await Promise.all([api('stories'), api('categories')])
    books = list; categories = cats; fillCategoryControls()
    const displayed = books.filter(s => tab === 'all' ? s.status !== 'trash' : s.status === tab)
    page = Math.max(1, Math.floor(displayed.findIndex(s => s.id === result.id) / perPage) + 1)
    render()
    show('shelf')
    toast(status === 'published' ? '已发布并更新阅读页' : '已保存为草稿')
  } catch (error) {
    const box = editor.querySelector('.error')
    box.textContent = error.message
    box.scrollIntoView({block:'center'})
  } finally { for (const b of buttons) b.disabled = false }
}
function setCoverGenHint(text = '', cls = '') {
  const el = $('coverGenHint')
  el.textContent = text
  el.className = cls ? 'hint ' + cls : 'hint'
}
function updateGenerateCoverLabel() {
  const hasCover = Boolean((pendingCover && pendingCover !== null) || (pendingCover === undefined && active && !active.cover.endsWith('svg')))
  $('generateCover').querySelector('span').textContent = generatingCover ? '生成封面中…' : hasCover ? '重新生成封面' : '生成封面'
}
function clearPreview() {
  previewVersion++
  readingCover = false
  pendingCover = undefined
  if (temporaryURL) URL.revokeObjectURL(temporaryURL)
  temporaryURL = null
  $('upload').value = ''
  $('cover').src = coverURL(active)
  $('choose').innerHTML = icon('upload') + (active && !active.cover.endsWith('svg') ? '更换封面' : '上传图片')
  $('revert').textContent = '使用默认图'
  $('revert').hidden = !active || active.cover.endsWith('svg')
  setCoverGenHint('')
  updateGenerateCoverLabel()
}
$('choose').onclick = () => $('upload').click()
$('upload').onchange = async () => {
  const file = $('upload').files[0]
  if (!file) return
  $('upload').value = ''
  if (file.size > 10*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(file.type)) {
    return toast('请选择 10 MB 以内的 JPG、PNG 或 WebP 图片')
  }
  readingCover = true
  const version = ++previewVersion
  const url = URL.createObjectURL(file)
  try {
    const preview = new Image()
    preview.src = url
    await preview.decode()
    if (preview.naturalWidth * preview.naturalHeight > 32_000_000) throw Error()
    const value = await new Promise((resolve,reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
    if (version !== previewVersion) return URL.revokeObjectURL(url)
    if (temporaryURL) URL.revokeObjectURL(temporaryURL)
    temporaryURL = url
    pendingCover = value
    $('cover').src = url
    $('revert').hidden = false
    $('revert').textContent = '撤销更换'
    changed = true
    setCoverGenHint('')
    updateGenerateCoverLabel()
  } catch {
    URL.revokeObjectURL(url)
    toast('无法预览，请选择有效图片且不超过 3200 万像素')
  } finally { if (version === previewVersion) readingCover = false }
}
$('revert').onclick = () => {
  if (pendingCover !== undefined || readingCover) return clearPreview()
  pendingCover = null
  $('cover').src = '/art/default.svg'
  $('revert').textContent = '撤销更换'
  changed = true
  setCoverGenHint('')
  updateGenerateCoverLabel()
}
const styleTemplate = `为《【标题】》画一张儿童睡前故事横版封面。主题是【主题】。画面中，【场景】。
与所附《晚安故事屋》插图保持一致的传统手绘绘本质感。哑光水粉厚涂叠加彩铅与油画棒短笔触，能看到细腻纸纹、浅色干刷和自然颗粒。用色块与笔触塑形，轮廓柔和。角色圆润可爱，眼睛明亮有小高光，脸颊红润，姿态自然，神情温暖。保留物种和时代服饰的特征。
选一个瞬间，主角与关键道具互动，儿童视角的中近景，主体清晰，背景稍简化。日景用蜂蜜金色阳光、草绿、湖蓝、砖红，夜景用深群青、蓝紫与暖黄灯光，明暗柔和。根据情节只选一种光线。点缀少量贴合场景的细节。
横构图 450:278，建议 1350×834 像素，满版无边框。脸和关键动作集中在中间 60% 的宽度内，四周留裁切余量，右上角避开脸部。缩小后仍能读懂。画面不要文字、标题、字母、水印、标志、拼贴或分镜。避免照片感、3D 塑料质感、扁平矢量、黑色粗描边、刺眼霓虹、恐怖表情和多余肢体。只借鉴参考图的画风，勿照搬其角色和场景。`
function buildCoverPrompt(sceneOverride) {
  const scene = (sceneOverride ?? customScene ?? paragraphs()[0]?.slice(0, 150) ?? '').trim().replace(/[。！？.!?]+$/u, '')
  const fallbackScene = fields.title.value.trim() ? `《${fields.title.value.trim()}》中的温馨睡前画面，柔和温暖的光线` : '填写主角、动作、地点和光线'
  return styleTemplate
    .replace('【标题】', () => fields.title.value.trim() || '填写故事名')
    .replace('【主题】', () => fields.themes.value.trim() || '温暖与陪伴')
    .replace('【场景】', () => scene || fallbackScene)
}
function updatePrompt() {
  customScene = $('scene').value
  $('promptText').value = buildCoverPrompt($('scene').value)
  $('copyPrompt').querySelector('span').textContent = '复制提示词'
}
async function runGenerateCover(promptOverride) {
  if (generatingCover) return
  const title = fields.title.value.trim()
  if (!title && !promptOverride) {
    toast('请先填写故事标题，再生成封面')
    fields.title.focus()
    return
  }
  const prompt = (promptOverride || buildCoverPrompt()).trim()
  generatingCover = true
  const version = ++previewVersion
  $('generateCover').disabled = true
  $('generateFromPrompt').disabled = true
  updateGenerateCoverLabel()
  $('generateFromPrompt').querySelector('span').textContent = '生成中…'
  setCoverGenHint('正在调用生图模型绘制封面，通常需要 10–30 秒，请稍候…')
  try {
    const res = await api('generate-cover', 'POST', { prompt })
    if (version !== previewVersion) return
    if (temporaryURL) { URL.revokeObjectURL(temporaryURL); temporaryURL = null }
    pendingCover = res.image
    $('cover').src = res.image
    $('revert').hidden = false
    $('revert').textContent = '撤销更换'
    changed = true
    setCoverGenHint('')
    updateGenerateCoverLabel()
    const providerName = { openai: 'OpenAI 兼容', gemini: 'Gemini', minimax: 'MiniMax' }[res.provider] || res.provider
    setCoverGenHint(`已由 ${providerName}（${res.model}）生成。不满意可点「重新生成封面」；满意后记得保存故事。`, 'ok')
    if ($('promptBox').open) $('promptBox').close()
    toast('封面已生成，请预览确认后保存')
  } catch (error) {
    setCoverGenHint(error.message, 'err')
    toast(error.message)
  } finally {
    generatingCover = false
    $('generateCover').disabled = false
    $('generateFromPrompt').disabled = false
    $('generateFromPrompt').querySelector('span').textContent = '按此提示词生成封面'
    updateGenerateCoverLabel()
  }
}
$('generateCover').onclick = () => runGenerateCover()
$('generateFromPrompt').onclick = () => runGenerateCover($('promptText').value)
$('inspire').onclick = () => {
  $('references').innerHTML = Object.entries({'red-hood':'小红帽',duckling:'丑小鸭',pigs:'三只小猪',pear:'孔融让梨',hug:'爸爸的口袋里有个抱抱',train:'开往月亮的小火车'}).map(([id,title]) =>
    `<a href="/api/reference/${id}.webp" download="${id}.webp" title="下载《${title}》参考图"><img src="/api/reference/${id}.webp" alt="${title}"></a>`).join('')
  $('scene').value = customScene || paragraphs()[0]?.slice(0,150) || ''
  updatePrompt()
  $('promptBox').showModal()
}
$('scene').oninput = updatePrompt
$('closePrompt').onclick = () => $('promptBox').close()
$('copyPrompt').onclick = async () => {
  const label = $('copyPrompt').querySelector('span')
  try {
    await navigator.clipboard.writeText($('promptText').value)
    label.textContent = '已复制'
  } catch {
    $('promptText').select()
    label.textContent = '已选中，请手动复制'
  }
}
function estimateBillingChars(s) {
  const texts = [`今天晚上要讲的故事是，${s.title}。`, ...(s.paragraphs || [])]
  let total = 0
  for (const t of texts) {
    for (const ch of t) total += ch.charCodeAt(0) > 0x7f ? 2 : 1
  }
  return total
}

function updateRowJob(storyId) {
  const row = $('rows').querySelector(`.row[data-id="${CSS.escape(storyId)}"]`)
  if (!row) return
  const btn = row.querySelector('.narrate')
  const state = row.querySelector('.jobState')
  const job = activeJobs.get(storyId)
  const story = books.find(b => b.id === storyId)
  if (!btn || !state || !job) return
  const busy = job.state === 'pending' || job.state === 'running'
  btn.disabled = busy
  btn.textContent = busy ? '生成中…' : job.state === 'error' ? '重试录音' : story?.audio ? '重新生成录音' : '生成录音'
  state.className = job.state === 'error' ? 'jobState jobError' : job.warning ? 'jobState jobWarn' : 'jobState'
  state.textContent = job.state === 'pending' ? '排队中…' :
    job.state === 'running' ? `生成中 ${job.done}/${job.total} 段` :
    job.state === 'error' ? '失败：' + (job.error || '请重试') :
    job.state === 'done' && job.warning ? '已生成（响度未统一）' : ''
}

function watchJob(storyId) {
  if (jobTimers.has(storyId)) return
  jobTimers.set(storyId, setInterval(async () => {
    try {
      const job = await api('stories/' + storyId + '/narration')
      activeJobs.set(storyId, job)
      if (job.state === 'pending' || job.state === 'running') {
        updateRowJob(storyId)
        return
      }
      clearInterval(jobTimers.get(storyId))
      jobTimers.delete(storyId)
      const story = books.find(b => b.id === storyId)
      const title = story ? '《' + story.title + '》' : ''
      if (job.state === 'done') {
        books = await api('stories')
        render()
        toast(job.warning ? `${title}录音已生成（${job.warning}）` : `${title}录音已生成`)
      } else if (job.state === 'error') {
        updateRowJob(storyId)
        toast(job.error || `${title}录音生成失败`)
      } else {
        activeJobs.delete(storyId)
        render()
      }
    } catch (e) {
      clearInterval(jobTimers.get(storyId))
      jobTimers.delete(storyId)
      toast(e.message)
    }
  }, 2500))
}

async function narrate(s, btn) {
  const existing = activeJobs.get(s.id)
  if (existing && (existing.state === 'pending' || existing.state === 'running')) return
  const chars = estimateBillingChars(s)
  const provider = ttsConfigCache?.provider || 'minimax'
  const feeNote = provider === 'minimax'
    ? `预估计费约 ${chars} 字符（MiniMax HD 约 ¥${(chars / 10000 * 3.5).toFixed(2)}）。`
    : `预估约 ${chars} 字符（当前使用豆包，费用以火山引擎计费为准）。`
  const overwriteNote = s.audio ? '这篇故事已有录音，完成后会覆盖现有版本。' : ''
  const ffmpegNote = ttsConfigCache?.ffmpeg && !ttsConfigCache.ffmpeg.available
    ? '注意：未检测到系统 ffmpeg，将使用纯 JS 拼接，响度未统一。' : ''
  const detail = `《${s.title}》共 ${s.paragraphs.length + 1} 段（含标题句），${feeNote}${overwriteNote}${ffmpegNote}`
  if (!await decide(s.audio ? '重新生成录音？' : '生成故事录音？', detail, s.audio ? '重新生成' : '开始生成')) return
  btn.disabled = true
  try {
    const job = await api('stories/' + s.id + '/narration', 'POST', {})
    activeJobs.set(s.id, job)
    updateRowJob(s.id)
    watchJob(s.id)
  } catch (e) {
    btn.disabled = false
    toast(e.message)
  }
}

const ttsForm = $('ttsForm'), ttsFields = ttsForm.elements
function keyLabel(info) {
  if (!info?.configured) return '未配置'
  return info.source === 'env' ? `来自环境变量 (${info.hint})` : `已配置 (${info.hint})`
}
function updateProviderHighlight() {
  const isMinimax = ttsFields.provider.value === 'minimax'
  $('minimaxPanel').classList.toggle('inactive', !isMinimax)
  $('doubaoPanel').classList.toggle('inactive', isMinimax)
}
function fillTts(cfg) {
  ttsConfigCache = cfg
  ttsFields.provider.value = cfg.provider
  ttsFields.minimaxKey.value = ''
  ttsFields.minimaxKey.placeholder = cfg.minimax.apiKey.configured
    ? (cfg.minimax.apiKey.source === 'env' ? '环境变量已配置 ' : '已配置 ') + cfg.minimax.apiKey.hint + '（留空不修改）'
    : '未配置'
  ttsFields.minimaxVoice.value = cfg.minimax.voiceId
  ttsFields.minimaxModel.value = cfg.minimax.model
  ttsFields.minimaxSpeed.value = cfg.minimax.speed
  ttsFields.doubaoKey.value = ''
  ttsFields.doubaoKey.placeholder = cfg.doubao.apiKey.configured
    ? (cfg.doubao.apiKey.source === 'env' ? '环境变量已配置 ' : '已配置 ') + cfg.doubao.apiKey.hint + '（留空不修改）'
    : '未配置'
  ttsFields.doubaoSpeaker.value = cfg.doubao.speakerId
  ttsFields.doubaoResource.value = cfg.doubao.resourceId
  ttsFields.doubaoSpeed.value = cfg.doubao.speed
  $('ttsStatus').textContent = '当前服务：' + (cfg.provider === 'minimax' ? 'MiniMax' : '豆包') +
    ' · MiniMax 密钥：' + keyLabel(cfg.minimax.apiKey) +
    ' · 豆包密钥：' + keyLabel(cfg.doubao.apiKey)
  const ff = cfg.ffmpeg
  if (ff?.available) {
    $('ffmpegStatus').className = 'ok'
    $('ffmpegStatus').textContent = 'ffmpeg 可用' + (ff.version ? '（' + ff.version + '）' : '') + '：将自动拼接并统一响度至 -16 LUFS（MP3 96kbps 单声道）。'
  } else {
    $('ffmpegStatus').className = 'warn'
    $('ffmpegStatus').textContent = '未检测到系统 ffmpeg：将自动降级为纯 JS 拼接 MP3 帧（不重编码，响度未统一）。'
  }
  const cos = cfg.cos
  if (cos?.bucket && cos?.region && cos?.secretId?.configured && cos?.secretKey?.configured) {
    $('cosStatus').className = 'ok'
    $('cosStatus').textContent = '腾讯云 COS 已就绪（' + (cos.domain || `${cos.bucket}.cos.${cos.region}.myqcloud.com`) + '）：生成新录音后将自动上传到 COS。'
  } else {
    $('cosStatus').className = ''
    $('cosStatus').textContent = '腾讯云 COS 未完整配置：录音仅保存在服务端本地目录。'
  }
  updateProviderHighlight()
}
ttsFields.provider.onchange = updateProviderHighlight
$('fetchVoices').onclick = async () => {
  const btn = $('fetchVoices')
  const hint = $('voiceFetchHint')
  btn.disabled = true
  hint.textContent = '正在拉取音色列表…'
  ttsForm.querySelector('.error').textContent = ''
  try {
    const data = await api('tts-voices', 'POST', {
      apiKey: ttsFields.minimaxKey.value.trim(),
      voiceType: $('voiceType').value
    })
    const select = $('minimaxVoiceSelect')
    const voices = data.voices || []
    if (!voices.length) {
      $('voiceSelectField').hidden = true
      hint.textContent = '未拉取到音色（复刻音色需先激活后才会出现在列表中；你也可以在下方手动输入音色 ID）。'
      return
    }
    const groups = [
      ['voice_cloning', '复刻音色（已激活）'],
      ['voice_generation', '生成音色'],
      ['system', '系统音色']
    ]
    let html = '<option value="">— 请选择音色 —</option>'
    for (const [type, label] of groups) {
      const items = voices.filter(v => v.type === type)
      if (!items.length) continue
      html += `<optgroup label="${label}">` + items.map(v => {
        const text = v.name && v.name !== v.id ? `${v.name} (${v.id})` : v.id
        return `<option value="${escapeHTML(v.id)}">${escapeHTML(text)}</option>`
      }).join('') + '</optgroup>'
    }
    select.innerHTML = html
    const current = ttsFields.minimaxVoice.value.trim()
    if (voices.some(v => v.id === current)) select.value = current
    else if (voices.length === 1) {
      select.value = voices[0].id
      ttsFields.minimaxVoice.value = voices[0].id
    }
    $('voiceSelectField').hidden = false
    hint.textContent = `已拉取 ${voices.length} 个音色，选中后自动填入下方音色 ID。`
  } catch (error) {
    hint.textContent = ''
    ttsForm.querySelector('.error').textContent = error.message
  } finally {
    btn.disabled = false
  }
}
$('minimaxVoiceSelect').onchange = () => {
  if ($('minimaxVoiceSelect').value) ttsFields.minimaxVoice.value = $('minimaxVoiceSelect').value
}
$('ttsSettings').onclick = async () => {
  try {
    fillTts(await api('tts-config'))
    $('voiceSelectField').hidden = true
    $('voiceFetchHint').textContent = ''
    ttsForm.querySelector('.error').textContent = ''
    show('ttsForm')
  } catch (e) { toast(e.message) }
}
$('ttsCancel').onclick = () => show('shelf')
ttsForm.onsubmit = async e => {
  e.preventDefault()
  ttsForm.querySelector('.error').textContent = ''
  try {
    const cfg = await api('tts-config', 'PUT', {
      provider: ttsFields.provider.value,
      minimax: {
        apiKey: ttsFields.minimaxKey.value,
        voiceId: ttsFields.minimaxVoice.value,
        model: ttsFields.minimaxModel.value,
        speed: Number(ttsFields.minimaxSpeed.value)
      },
      doubao: {
        apiKey: ttsFields.doubaoKey.value,
        speakerId: ttsFields.doubaoSpeaker.value,
        resourceId: ttsFields.doubaoResource.value,
        speed: Number(ttsFields.doubaoSpeed.value)
      }
    })
    fillTts(cfg)
    toast('配音设置已保存')
    show('shelf')
  } catch (error) { ttsForm.querySelector('.error').textContent = error.message }
}
boot().catch(e => toast(e.message))

const imageForm = $('imageForm'), imageFields = imageForm.elements
const imagePresets = {
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1536x1024' },
  ark: { baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seedream-3-0-t2i-250415', size: '1536x1024' },
  siliconflow: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'black-forest-labs/FLUX.1-schnell', size: '1344x768' }
}
function imageKeyLabel(info) {
  if (!info?.configured) return '未配置'
  if (info.source === 'tts') return `复用配音密钥 (${info.hint})`
  return info.source === 'env' ? `来自环境变量 (${info.hint})` : `已配置 (${info.hint})`
}
function updateImageProviderHighlight() {
  const p = imageFields.provider.value
  $('imgOpenaiPanel').classList.toggle('inactive', p !== 'openai')
  $('imgGeminiPanel').classList.toggle('inactive', p !== 'gemini')
  $('imgMinimaxPanel').classList.toggle('inactive', p !== 'minimax')
}
function fillImageConfig(cfg) {
  imageConfigCache = cfg
  imageFields.provider.value = cfg.provider
  imageFields.openaiBaseUrl.value = cfg.openai.baseUrl
  imageFields.openaiKey.value = ''
  imageFields.openaiKey.placeholder = cfg.openai.apiKey.configured
    ? (cfg.openai.apiKey.source === 'env' ? '环境变量已配置 ' : '已配置 ') + cfg.openai.apiKey.hint + '（留空不修改）'
    : '未配置'
  imageFields.openaiModel.value = cfg.openai.model
  imageFields.openaiSize.value = cfg.openai.size

  imageFields.geminiBaseUrl.value = cfg.gemini.baseUrl
  imageFields.geminiKey.value = ''
  imageFields.geminiKey.placeholder = cfg.gemini.apiKey.configured
    ? (cfg.gemini.apiKey.source === 'env' ? '环境变量已配置 ' : '已配置 ') + cfg.gemini.apiKey.hint + '（留空不修改）'
    : '未配置'
  imageFields.geminiModel.value = cfg.gemini.model
  imageFields.geminiRatio.value = cfg.gemini.aspectRatio
  imageFields.geminiUseRef.checked = cfg.gemini.useReference !== false

  imageFields.minimaxImgKey.value = ''
  imageFields.minimaxImgKey.placeholder = cfg.minimax.ownKeyConfigured
    ? '已配置独立密钥 ' + cfg.minimax.apiKey.hint + '（留空不修改）'
    : cfg.minimax.apiKey.configured ? '留空自动复用配音密钥 ' + cfg.minimax.apiKey.hint : '留空复用配音设置密钥，或填写独立 Key'
  imageFields.minimaxImgModel.value = cfg.minimax.model
  imageFields.minimaxImgRatio.value = cfg.minimax.aspectRatio
  imageFields.minimaxPromptOpt.checked = cfg.minimax.promptOptimizer !== false

  const names = { openai: 'OpenAI 兼容', gemini: 'Gemini 原生', minimax: 'MiniMax 生图' }
  const activeKey = cfg[cfg.provider]?.apiKey
  $('imageStatus').className = activeKey?.configured ? 'ok' : 'warn'
  $('imageStatus').textContent = `当前服务：${names[cfg.provider] || cfg.provider} · 密钥：${imageKeyLabel(activeKey)}`
  const detail = cfg.provider === 'openai'
    ? `模型 ${cfg.openai.model} · 尺寸 ${cfg.openai.size} · ${cfg.openai.baseUrl}`
    : cfg.provider === 'gemini'
    ? `模型 ${cfg.gemini.model} · 比例 ${cfg.gemini.aspectRatio} · ${cfg.gemini.useReference ? '附带绘本参考图' : '纯文本生成'}`
    : `模型 ${cfg.minimax.model} · 比例 ${cfg.minimax.aspectRatio}`
  $('imageDetail').textContent = detail
  updateImageProviderHighlight()
}
imageFields.provider.onchange = updateImageProviderHighlight
imageForm.querySelectorAll('[data-img-preset]').forEach(btn => {
  btn.onclick = () => {
    const p = imagePresets[btn.dataset.imgPreset]
    if (!p) return
    imageFields.provider.value = 'openai'
    imageFields.openaiBaseUrl.value = p.baseUrl
    imageFields.openaiModel.value = p.model
    imageFields.openaiSize.value = p.size
    updateImageProviderHighlight()
    toast('已填入预设，请填写 API Key 后保存')
  }
})
$('imageSettings').onclick = async () => {
  try {
    fillImageConfig(await api('image-config'))
    imageForm.querySelector('.error').textContent = ''
    show('imageForm')
  } catch (e) { toast(e.message) }
}
$('imageCancel').onclick = () => show('shelf')
imageForm.onsubmit = async e => {
  e.preventDefault()
  imageForm.querySelector('.error').textContent = ''
  try {
    const cfg = await api('image-config', 'PUT', {
      provider: imageFields.provider.value,
      openai: {
        baseUrl: imageFields.openaiBaseUrl.value,
        apiKey: imageFields.openaiKey.value,
        model: imageFields.openaiModel.value,
        size: imageFields.openaiSize.value
      },
      gemini: {
        baseUrl: imageFields.geminiBaseUrl.value,
        apiKey: imageFields.geminiKey.value,
        model: imageFields.geminiModel.value,
        aspectRatio: imageFields.geminiRatio.value,
        useReference: imageFields.geminiUseRef.checked
      },
      minimax: {
        apiKey: imageFields.minimaxImgKey.value,
        model: imageFields.minimaxImgModel.value,
        aspectRatio: imageFields.minimaxImgRatio.value,
        promptOptimizer: imageFields.minimaxPromptOpt.checked
      }
    })
    fillImageConfig(cfg)
    toast('生图模型设置已保存')
    show('shelf')
  } catch (error) { imageForm.querySelector('.error').textContent = error.message }
}

// ===== 分类管理（自定义一级分区与二级子分类） =====
function askRename(currentName) {
  const box = $('renameBox')
  const input = $('renameInput')
  input.value = currentName
  box.returnValue = ''
  box.showModal()
  input.select()
  return new Promise(resolve => {
    box.onclose = () => resolve(box.returnValue === 'yes' ? input.value.trim() : null)
  })
}
$('cancelRename').onclick = () => $('renameBox').close('cancel')

function renderCatTree() {
  $('catTree').innerHTML = categories.map((sec, sIdx) => {
    const children = sec.children || []
    const childHtml = children.length
      ? `<div class="catChildren">${children.map((ch, cIdx) => `
          <div class="catChild">
            <div class="catChildName">
              <span>${escapeHTML(ch.name)}</span>
              <span class="catCount">${ch.storyCount} 篇</span>
            </div>
            <div class="catOps">
              <button type="button" class="catBtn" data-cmove="child:${sec.id}:${cIdx}:-1" ${cIdx === 0 ? 'disabled' : ''}>上移</button>
              <button type="button" class="catBtn" data-cmove="child:${sec.id}:${cIdx}:1" ${cIdx === children.length - 1 ? 'disabled' : ''}>下移</button>
              <button type="button" class="catBtn" data-crename="${ch.id}" data-cname="${escapeHTML(ch.name)}">重命名</button>
              <button type="button" class="catBtn del" data-cdelete="${ch.id}" data-cname="${escapeHTML(ch.name)}">删除</button>
            </div>
          </div>`).join('')}</div>`
      : '<p class="catEmpty">该分区下暂无子分类，可直接放故事，或在下方添加子分类。</p>'
    return `<section class="catCard" data-sec="${sec.id}">
      <div class="catHead">
        <h3>${escapeHTML(sec.name)} <span class="catCount">共 ${sec.totalStories} 篇</span></h3>
        <div class="catOps">
          <button type="button" class="catBtn" data-cmove="top::${sIdx}:-1" ${sIdx === 0 ? 'disabled' : ''}>上移</button>
          <button type="button" class="catBtn" data-cmove="top::${sIdx}:1" ${sIdx === categories.length - 1 ? 'disabled' : ''}>下移</button>
          <button type="button" class="catBtn" data-crename="${sec.id}" data-cname="${escapeHTML(sec.name)}">重命名</button>
          <button type="button" class="catBtn del" data-cdelete="${sec.id}" data-cname="${escapeHTML(sec.name)}">删除分区</button>
        </div>
      </div>
      ${childHtml}
      <form class="catAddRow" data-add-child="${sec.id}">
        <input name="name" required maxlength="30" placeholder="在「${escapeHTML(sec.name)}」下新增子分类，如 民国 / 绘本…">
        <button type="submit" class="outline"><i data-icon="plus"></i>添加子分类</button>
      </form>
    </section>`
  }).join('')
  $('catTree').querySelectorAll('[data-icon]').forEach(i => i.innerHTML = icon(i.dataset.icon))
}

$('catSettings').onclick = async () => {
  try {
    categories = await api('categories')
    fillCategoryControls()
    renderCatTree()
    show('catView')
  } catch (e) { toast(e.message) }
}
$('catCancel').onclick = async () => {
  try {
    const [list, cats] = await Promise.all([api('stories'), api('categories')])
    books = list; categories = cats; fillCategoryControls(); render()
  } catch {}
  show('shelf')
}
$('addSectionForm').onsubmit = async e => {
  e.preventDefault()
  const input = e.target.elements.name
  const name = input.value.trim()
  if (!name) return
  try {
    const res = await api('categories', 'POST', { name, parentId: null })
    categories = res.categories
    input.value = ''
    fillCategoryControls()
    renderCatTree()
    toast('已新增一级分区「' + name + '」')
  } catch (err) { toast(err.message) }
}
$('catTree').onsubmit = async e => {
  const form = e.target.closest('[data-add-child]')
  if (!form) return
  e.preventDefault()
  const parentId = form.dataset.addChild
  const input = form.elements.name
  const name = input.value.trim()
  if (!name) return
  try {
    const res = await api('categories', 'POST', { name, parentId })
    categories = res.categories
    input.value = ''
    fillCategoryControls()
    renderCatTree()
    toast('已新增子分类「' + name + '」')
  } catch (err) { toast(err.message) }
}
$('catTree').onclick = async e => {
  const btn = e.target.closest('button')
  if (!btn) return
  try {
    if (btn.dataset.crename) {
      const next = await askRename(btn.dataset.cname || '')
      if (!next || next === btn.dataset.cname) return
      const res = await api('categories/' + btn.dataset.crename, 'PUT', { name: next })
      categories = res.categories
      fillCategoryControls()
      renderCatTree()
      toast('分类已重命名为「' + next + '」')
    } else if (btn.dataset.cdelete) {
      if (!await decide('删除分类？', `确定删除分类「${btn.dataset.cname}」吗？`, '删除', true)) return
      const res = await api('categories/' + btn.dataset.cdelete, 'DELETE', {})
      categories = res.categories
      fillCategoryControls()
      renderCatTree()
      toast('已删除分类「' + btn.dataset.cname + '」')
    } else if (btn.dataset.cmove) {
      const [kind, parentId, idxStr, deltaStr] = btn.dataset.cmove.split(':')
      const idx = Number(idxStr), delta = Number(deltaStr)
      const list = kind === 'top'
        ? categories.map(c => c.id)
        : (categories.find(c => c.id === parentId)?.children || []).map(c => c.id)
      const target = idx + delta
      if (target < 0 || target >= list.length) return
      const [moved] = list.splice(idx, 1)
      list.splice(target, 0, moved)
      const res = await api('categories/reorder', 'POST', { parentId: kind === 'top' ? null : parentId, ids: list })
      categories = res.categories
      fillCategoryControls()
      renderCatTree()
    }
  } catch (err) { toast(err.message) }
}
