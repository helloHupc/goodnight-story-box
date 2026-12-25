'use strict';
(() => {
const $ = id => document.getElementById(id)
const app=$('app'), query=$('query'), root=document.documentElement
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const drawings={
  search:'<circle cx="10.8" cy="10.8" r="7.3"/><path d="m16.2 16.2 5 5"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  moon:'<path d="M20.9 13.6A9.1 9.1 0 0 1 10.4 3.1 9.1 9.1 0 1 0 20.9 13.6Z"/><path d="m17.2 2 .9 3.1L21 6l-2.9 1-.9 3-.9-3-3-1 3-.9Z" stroke-width="1.2" fill="currentColor"/>',
  sun:'<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  book:'<path d="M12 6c-3-2-7-2.5-10-1v14c3-1.5 7-1 10 1 3-2 7-2.5 10-1V5c-3-1.5-7-1-10 1Zm0 0v14"/>',
  history:'<path d="M4 19h16M6 19V9m4 10V9m4 10V9m4 10V9M3 9l9-5 9 5Z"/>',
  spark:'<path d="M10 3c.9 6.6 2.7 8.3 9 9-6.3.9-8.1 2.6-9 9-1-6.4-2.7-8.1-8.5-9C7.3 11.3 9 9.6 10 3ZM19 2v5m-2.5-2.5h5M19 17v4m-2-2h4"/>',
  globe:'<circle cx="12" cy="12" r="9.6"/><ellipse cx="12" cy="12" rx="4.2" ry="9.4"/><path d="M2.5 12h19"/>',
  layers:'<path d="m12 2 10 5-10 5L2 7Zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
  tag:'<path d="M3 4a1 1 0 0 1 1-1h8l9 9a1.6 1.6 0 0 1 0 2.2L14.2 21a1.6 1.6 0 0 1-2.2 0l-9-9Z"/><circle cx="8" cy="8" r="1.4"/>',
  face:'<circle cx="12" cy="12" r="9.5"/><path d="M8.5 10v1m7-1v1M9 15q3 3 6 0M11 2.8q-1 4.7 3 3.4"/>',
  time:'<circle cx="12" cy="12" r="9.4"/><path d="M12 6.5V12l3.6 2.4"/>',
  down:'<path d="m6.5 9.5 5.5 5.4 5.5-5.4"/>',
  up:'<path d="m6.5 14.5 5.5-5.4 5.5 5.4"/>',
  check:'<path d="m4 12 5 5 11-11"/>',
  grid:'<g fill="currentColor" stroke="none"><rect x="3" y="3" width="7.7" height="7.7" rx="2"/><rect x="13.3" y="3" width="7.7" height="7.7" rx="2"/><rect x="3" y="13.3" width="7.7" height="7.7" rx="2"/><rect x="13.3" y="13.3" width="7.7" height="7.7" rx="2"/></g>',
  list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.4M3 12h.4M3 19h.4" stroke-width="2.4"/>',
  dice:'<g transform="rotate(-12 12 12)"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7.7 7.7h.1m4.2 4.2h.1m4.1 4.2h.1m-8.6 0h.1m8.4-8.4h.1" stroke-width="2.8"/></g>',
  star:'<path d="M12 1.8c1.4 0 2.6 5.7 3.8 6.1 1.3.5 6.9.4 7.1 1.7.3 1.3-4.4 4.5-4.7 5.5-.3 1 1.7 6.4.6 7.1-1.1.8-5.7-2.8-6.9-2.8s-5.8 3.5-6.8 2.8c-1-.8 1-6.2.7-7.1C5.5 14.1.9 11 1.1 9.6c.2-1.4 5.8-1.1 7.1-1.7C9.4 7.4 10.6 1.8 12 1.8" fill="currentColor" stroke="none"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',minus:'<path d="M5 12h14"/>',
  back:'<path d="m15 5-7 7 7 7"/>',
  reload:'<path d="M3.7 9A8.8 8.8 0 1 1 4 16M3.6 3.5V9h5.6"/>',
  play:'<path d="M7 4.8a1.3 1.3 0 0 1 2-.99l11.1 7.1a1.3 1.3 0 0 1 0 2.18L9 20.2a1.3 1.3 0 0 1-2-1.1Z" stroke="none" fill="currentColor"/>',
  pause:'<g fill="currentColor" stroke="none"><rect x="5" y="4" width="5" height="16" rx="1.3"/><rect x="14" y="4" width="5" height="16" rx="1.3"/></g>',
  sound:'<path d="M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4"/>',
  rewind:'<path d="M4 8a9 9 0 1 1-.5 7M4 3v5h5"/><path d="M8 11l1.5-.8V16m6.9-2.9a1.9 1.9 0 1 1-3.8 0 1.9 1.9 0 1 1 3.8 0Z" stroke-width="1.4"/>',
  forward:'<path d="M20 8a9 9 0 1 0 .5 7M20 3v5h-5"/><path d="M8 11l1.5-.8V16m6.9-2.9a1.9 1.9 0 1 1-3.8 0 1.9 1.9 0 1 1 3.8 0Z" stroke-width="1.4"/>',
  prev:'<path d="M6 5.5v13"/><path d="M18 5.5 9.6 12 18 18.5Z" stroke="none" fill="currentColor"/>',
  next:'<path d="M18 5.5v13"/><path d="M6 5.5 14.4 12 6 18.5Z" stroke="none" fill="currentColor"/>',
  repeat:'<path d="m17 2 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  repeat1:'<path d="m17 2 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><path d="M11 10.5 12.6 9.5V15" stroke-width="1.8"/>',
  once:'<path d="M4 12h12m-4-4 4 4-4 4M20 7v10"/>',
  queue:'<path d="M3 6h12M3 12h12M3 18h8"/><path d="M15.5 14.2 21 17.5l-5.5 3.3Z" stroke="none" fill="currentColor"/>',
  timer:'<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.5 1.8M9.5 3h5M12 3v3"/>',
  trash:'<path d="M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14"/>',
  shelf:'<g transform="rotate(-6 12 14)"><path d="M12 7C9 4 4 4 1 5v14c4-.9 8-.5 11 2Z" fill="#8593e5" stroke="#626fc2" stroke-width="1.3"/><path d="M12 7c3-3 8-3 11-2v14c-4-.9-8-.5-11 2Z" fill="#a6b4ff" stroke="#626fc2" stroke-width="1.3"/><path d="M3 3q5-.3 9 3 4-3.3 9-3v13q-5-.2-9 3-4-3.2-9-3Z" fill="#ffefc8" stroke="#5661a7" stroke-width="1.1"/><path d="M12 6v13" stroke="#bab0ac" stroke-width="1"/><path d="m16 4 2.7-.67v7l-1.5-1-1.2 1.6Z" stroke="none" fill="#ee8b58"/></g>'
}
const icon = (name,n=20)=>'<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+drawings[name]+'</svg>'
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon,19))

const all=window.STORIES||[], byId=new Map(all.map(s=>[s.id,s]))
const categories=(Array.isArray(window.CATEGORIES)&&window.CATEGORIES.length)
  ? window.CATEGORIES
  : [{id:'classics',name:'经典故事',parentId:null,sortOrder:10,children:[]}]
const sectionById=new Map(categories.map(c=>[c.id,c]))
const catOrder=new Map()
categories.forEach((sec,si)=>{
  catOrder.set(sec.id, si*1000)
  ;(sec.children||[]).forEach((ch,ci)=>catOrder.set(ch.id, si*1000+(ci+1)))
})
const sectionIcon=sec=>sec.id==='classics'?'book':sec.id==='history'?'history':'layers'

// Ordered list of all narrated stories following category & subcategory order
const narratedAll=[...all.filter(s=>s.audio)].sort((a,b)=>{
  const oa=catOrder.get(a.categoryId)??catOrder.get(a.sectionId)??999999
  const ob=catOrder.get(b.categoryId)??catOrder.get(b.sectionId)??999999
  return oa-ob
})

function parseChapters(paragraphs){
 const list=[]; let cur=null
 paragraphs.forEach((p,idx)=>{
  if(p.startsWith('## ')){
   cur={title:p.slice(3).trim(),items:[]}
   list.push(cur)
  } else {
   if(!cur){cur={title:'',items:[]};list.push(cur)}
   cur.items.push({idx,text:p})
  }
 })
 return list.filter(c=>c.title).length>=2?list:null
}
const chaptersById=new Map(all.map(s=>[s.id,parseChapters(s.paragraphs)]))
const get=(key,d)=>{try{return JSON.parse(localStorage.getItem('wanan:'+key))??d}catch{return d}}
function save(key,value){try{localStorage.setItem('wanan:'+key,JSON.stringify(value))}catch{toast('当前浏览器仅能临时保存设置')}}
let layout=get('layout','grid'), font=get('font',22)
let currentSection=categories[0].id, params=new URLSearchParams(), result=[], openId='', visible=12, returnY=0, prevHash='', activeMenu='', timer
const collapsedSubcats=new Set()
function toast(msg){
  $('toast').textContent=msg
  $('toast').classList.add('show')
  clearTimeout(timer)
  timer=setTimeout(()=>$('toast').classList.remove('show'),2200)
}
function mode(){
 const dark=root.classList.contains('night')
 document.querySelector('meta[name=theme-color]').content=dark?'#151a2d':'#fffdf8'
 $('mode').setAttribute('aria-pressed',dark)
 $('mode').innerHTML=icon(dark?'sun':'moon',20)+'<span>'+(dark?'日间模式':'睡前模式')+'</span>'
}
mode()
$('mode').onclick=()=>{save('night',root.classList.toggle('night'));mode()}

// ===== Persistent Global Audio Engine (iOS lock-screen safe continuous playback) =====
const speeds=[0.75,0.9,1,1.1,1.25,1.5,2]
const loopOrder=['list','one','off']
const loopInfo={
  list:{icon:'repeat',label:'列表循环',short:'循环'},
  one:{icon:'repeat1',label:'单篇循环',short:'单篇'},
  off:{icon:'once',label:'顺序播完',short:'不循环'}
}
const cleanPlaylist=list=>Array.isArray(list)?[...new Set(list.filter(id=>byId.get(id)?.audio))]:[]
let playlist=cleanPlaylist(get('playlist',[]))
let loopMode=loopOrder.includes(get('loopMode','list'))?get('loopMode','list'):'list'
let queueSource=get('queueSource','all')==='custom'&&playlist.length?'custom':'all'
let activeListIds=null // optional snapshot queue for current section/subcategory playback
let playbackRate=speeds.includes(get('rate',1))?get('rate',1):1

const media=document.createElement('audio')
media.id='globalVoiceTrack'
media.preload='auto'
media.setAttribute('playsinline','')
media.setAttribute('webkit-playsinline','')
media.hidden=true
document.body.appendChild(media)

const warmAudio=document.createElement('audio')
warmAudio.preload='auto'
warmAudio.hidden=true

const dock=document.createElement('div')
dock.id='audioDock'
document.body.appendChild(dock)

let currentId='', requested=null, dragging=false, lastSave=-1, focusedParagraph=-1
let readerObserver=null, drawerOpen=false, drawerTab=playlist.length?'custom':'all', sleepSheetOpen=false
let currentUsingBlob=false, retryCount=0, stallTimer=null, pendingReaderSync=false, lastAdvanceTime=-1
let mixSupported=location.protocol!=='file:', mixState=null, mixDirty=false
const blobCache=new Map() // rawSrc -> { url, at }
const inflightFetch=new Map() // rawSrc -> Promise
const PREFETCH_AHEAD=4
const canBlobFetch=typeof fetch==='function'&&typeof URL?.createObjectURL==='function'&&location.protocol!=='file:'
const sleepState={mode:'off',endsAt:0,storyId:'',tick:null,fade:null}
function ensureAudioSession(){
 try{if('audioSession' in navigator)navigator.audioSession.type='playback'}catch{}
}
ensureAudioSession()

const clockTime=t=>{
 const s=Math.max(0,Math.floor(Number.isFinite(t)?t:0))
 return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
const totalMinutes=list=>{
 const sec=list.reduce((sum,s)=>sum+(s.audio?.duration||s.minutes*60),0)
 return Math.max(1,Math.round(sec/60))
}
const currentStory=()=>byId.get(currentId)||null
function activeQueue(){
 if(queueSource==='custom'&&playlist.length){
  const custom=playlist.map(id=>byId.get(id)).filter(s=>s?.audio)
  if(custom.length)return custom
 }
 if(queueSource==='view'&&Array.isArray(activeListIds)&&activeListIds.length){
  const viewList=activeListIds.map(id=>byId.get(id)).filter(s=>s?.audio)
  if(viewList.length)return viewList
 }
 return narratedAll
}
function queuePosition(id=currentId){
 const q=activeQueue()
 return {list:q,index:q.findIndex(s=>s.id===id)}
}
function mixTrackById(id=currentId){
 return mixState?.tracks.find(t=>t.id===id)||null
}
function mixTrackAt(absTime){
 if(!mixState||!mixState.tracks.length)return null
 const t=Math.max(0,Number.isFinite(absTime)?absTime:0)
 let found=mixState.tracks[0]
 for(const tr of mixState.tracks){
  if(t>=tr.start-0.02)found=tr
  else break
 }
 return found
}
function syncMediaLoop(){
 if(mixState){
  media.loop=loopMode==='list'&&sleepState.mode!=='queue'&&sleepState.mode!=='story'
 } else {
  media.loop=loopMode==='one'&&sleepState.mode!=='story'&&sleepState.mode!=='queue'
 }
}
function currentTotal(){
 const s=currentStory()
 if(mixState)return mixTrackById(currentId)?.duration||s?.audio?.duration||0
 return Number.isFinite(media.duration)&&media.duration>0?media.duration:(s?.audio?.duration||0)
}
function currentTime(){
 if(mixState){
  const tr=mixTrackById(currentId)
  const abs=requested??media.currentTime??0
  if(tr)return Math.max(0,Math.min(abs-tr.start,tr.duration))
  return 0
 }
 return requested??media.currentTime??0
}
function savedPosition(s){
 if(!s?.audio)return 0
 const saved=get('listen:'+s.id,null)
 return saved?.version===s.audio.version&&Number(saved.time)>2&&saved.time<s.audio.duration-2?Number(saved.time):0
}
function remember(force=false){
 const s=currentStory()
 if(!s?.audio)return
 const t=media.ended?0:currentTime()
 if(!force&&Math.abs(t-lastSave)<3)return
 lastSave=t
 try{localStorage.setItem('wanan:listen:'+s.id,JSON.stringify({version:s.audio.version,time:t}))}catch{}
}
function clearParagraphHighlight(){
 if(focusedParagraph>=0){
  app.querySelector('.prose p[data-p="'+focusedParagraph+'"]')?.classList.remove('speaking')
  focusedParagraph=-1
 }
}
function updatePositionState(){
 if(!('mediaSession' in navigator)||typeof navigator.mediaSession.setPositionState!=='function')return
 const dur=currentTotal()
 if(!Number.isFinite(dur)||dur<=0)return
 try{
  const pos=Math.max(0,Math.min(currentTime(),dur))
  navigator.mediaSession.setPositionState({duration:dur,playbackRate:media.playbackRate||playbackRate||1,position:pos})
 }catch{}
}
function updateMediaSession(s=currentStory(),forcedState=null){
 if(!('mediaSession' in navigator)||!s)return
 try{
  const coverUrl=new URL(s.cover,location.href).href
  const meta=navigator.mediaSession.metadata
  const artist='晚安故事屋 · '+(s.collection||s.categoryName||s.author)
  const album=queueSource==='custom'?'今晚播单':'顺序连播'
  if(!meta||meta.title!==s.title||meta.artist!==artist||meta.album!==album){
   navigator.mediaSession.metadata=new MediaMetadata({
    title:s.title,artist,album,artwork:[{src:coverUrl}]
   })
  }
  navigator.mediaSession.playbackState=forcedState||(media.paused?'paused':'playing')
  updatePositionState()
 }catch{}
}
if('mediaSession' in navigator){
 const setHandler=(action,fn)=>{try{navigator.mediaSession.setActionHandler(action,fn)}catch{}}
 setHandler('play',()=>{if(currentStory())resumeCurrent()})
 setHandler('pause',()=>media.pause())
 setHandler('previoustrack',()=>stepTrack(-1,true))
 setHandler('nexttrack',()=>stepTrack(1,true))
 setHandler('seekbackward',()=>seekTo(currentTime()-10))
 setHandler('seekforward',()=>seekTo(currentTime()+10))
 setHandler('seekto',d=>{if(d&&typeof d.seekTime==='number')seekTo(d.seekTime)})
}

function clearStallWatch(){
 if(stallTimer){clearTimeout(stallTimer);stallTimer=null}
}
function dropCachedBlob(rawSrc){
 const entry=blobCache.get(rawSrc)
 if(!entry)return
 blobCache.delete(rawSrc)
 try{URL.revokeObjectURL(entry.url)}catch{}
}
function pruneBlobCache(keepSet){
 if(blobCache.size<=PREFETCH_AHEAD+2)return
 const activeBlobUrl=currentUsingBlob?media.src:''
 for(const [rawSrc,entry] of [...blobCache.entries()].sort((a,b)=>a[1].at-b[1].at)){
  if(blobCache.size<=PREFETCH_AHEAD+1)break
  if(keepSet.has(rawSrc)||entry.url===activeBlobUrl)continue
  blobCache.delete(rawSrc)
  try{URL.revokeObjectURL(entry.url)}catch{}
 }
}
function upcomingStories(limit=PREFETCH_AHEAD){
 const q=activeQueue()
 if(!q.length)return []
 const idx=q.findIndex(s=>s.id===currentId)
 if(idx===-1)return q.slice(0,limit)
 const out=[]
 for(let step=1;step<=Math.min(limit,q.length-1);step++){
  const pos=idx+step
  if(pos<q.length)out.push(q[pos])
  else if(loopMode==='list')out.push(q[pos%q.length])
 }
 return out
}
function prefetchOne(rawSrc){
 if(!rawSrc||blobCache.has(rawSrc))return Promise.resolve()
 if(inflightFetch.has(rawSrc))return inflightFetch.get(rawSrc)
 if(!canBlobFetch){
  try{if(warmAudio.src!==rawSrc)warmAudio.src=rawSrc}catch{}
  return Promise.resolve()
 }
 const p=fetch(rawSrc,{mode:'cors',credentials:'omit'})
  .then(res=>{if(!res.ok)throw new Error('HTTP '+res.status);return res.blob()})
  .then(blob=>{
   if(!blob||!blob.size)return
   if(!blobCache.has(rawSrc)){
    blobCache.set(rawSrc,{url:URL.createObjectURL(blob),at:Date.now()})
   }
  })
  .catch(()=>{
   try{if(warmAudio.src!==rawSrc)warmAudio.src=rawSrc}catch{}
  })
  .finally(()=>{inflightFetch.delete(rawSrc)})
 inflightFetch.set(rawSrc,p)
 return p
}
let prefetchChain=Promise.resolve()
function prefetchUpcoming(){
 if(mixState)return // 无缝连续流由 iOS/浏览器原生流式缓冲，无需重复并发预拉单首 Blob
 const list=upcomingStories(PREFETCH_AHEAD)
 const cur=currentStory()
 const keep=new Set(list.map(s=>s.audio?.src).filter(Boolean))
 if(cur?.audio?.src)keep.add(cur.audio.src)
 pruneBlobCache(keep)
 const pending=list.map(s=>s.audio?.src).filter(src=>src&&!blobCache.has(src))
 if(!pending.length)return
 prefetchChain=prefetchChain.then(async()=>{
  for(const src of pending){
   if(blobCache.has(src))continue
   await prefetchOne(src)
  }
 }).catch(()=>{})
}
function scheduleStallWatch(){
 clearStallWatch()
 const snapId=currentId
 const snapTime=media.currentTime
 stallTimer=setTimeout(()=>{
  stallTimer=null
  if(currentId!==snapId||media.paused||media.ended)return
  if(Math.abs(media.currentTime-snapTime)>=0.05)return
  if(retryCount>=2)return
  const s=currentStory()
  if(!s?.audio)return
  retryCount++
  const resumeAt=Math.max(0,snapTime)
  requested=resumeAt
  if(mixState){
   media.load()
  } else if(currentUsingBlob){
   dropCachedBlob(s.audio.src)
   currentUsingBlob=false
   media.src=s.audio.src
  } else if(blobCache.has(s.audio.src)){
   currentUsingBlob=true
   media.src=blobCache.get(s.audio.src).url
  } else {
   media.load()
  }
  media.defaultPlaybackRate=media.playbackRate=playbackRate
  media.play().catch(()=>{})
 },3500)
}
function startMixQueue(queue,startId,fromLocalTime=0){
 ensureAudioSession()
 const idx=queue.findIndex(x=>x.id===startId)
 const ordered=idx>0?[...queue.slice(idx),...queue.slice(0,idx)]:[...queue]
 const ids=ordered.map(x=>x.id)
 const key=ids.join(',')
 const gapSec=1.8
 let cursor=0
 const approxTracks=ordered.map(x=>{
  const dur=x.audio?.duration||x.minutes*60||60
  const start=Math.round(cursor*1000)/1000
  cursor+=dur
  const end=Math.round(cursor*1000)/1000
  cursor+=gapSec
  return {id:x.id,start,end,duration:dur}
 })
 mixState={ids,key,tracks:approxTracks,totalDuration:cursor,gapSec,exact:false}
 mixDirty=false
 currentUsingBlob=false
 clearStallWatch()
 lastAdvanceTime=-1
 retryCount=0
 const firstDur=approxTracks[0]?.duration||0
 const startAt=fromLocalTime>0&&fromLocalTime<firstDur-1?fromLocalTime:0
 requested=startAt
 lastSave=-1
 syncMediaLoop()
 const ver=ordered.map(x=>(x.audio?.version||'').slice(-6)).join('')
 const idParam=encodeURIComponent(key)
 media.src='/api/mix.mp3?ids='+idParam+(ver?'&v='+encodeURIComponent(ver.slice(0,24)):'')
 media.defaultPlaybackRate=media.playbackRate=playbackRate
 const p=media.play()
 if(p&&typeof p.catch==='function'){
  p.catch(err=>{
   if(!err||err.name==='AbortError')return
   if(!document.hidden)toast('暂时无法播放，请检查音频后重试')
   updateMediaSession(currentStory(),'paused')
   if(!document.hidden)syncAllAudioUI()
  })
 }
 scheduleStallWatch()
 // 后台异步获取精确帧级时间轴（不阻塞用户手势触发的同步 play()）
 fetch('/api/mix.json?ids='+idParam,{credentials:'same-origin'})
  .then(r=>{
   if(r.status===404){mixSupported=false;return null}
   if(!r.ok)return null
   return r.json()
  })
  .then(data=>{
   if(!data?.tracks?.length||!mixState||mixState.key!==key)return
   mixState.tracks=data.tracks
   mixState.totalDuration=data.totalDuration
   mixState.gapSec=data.gapSec
   mixState.exact=true
   if(!document.hidden)syncAllAudioUI()
   updatePositionState()
  })
  .catch(()=>{})
}
function syncMixTrackFromMedia(){
 if(!mixState||media.readyState<1)return
 const absTime=media.currentTime
 if(sleepState.mode==='minutes'&&sleepState.endsAt&&Date.now()>=sleepState.endsAt){
  triggerSleepStop('定时已到，已轻声暂停，晚安')
  return
 }
 const tr=mixTrackAt(absTime)
 if(!tr)return
 if(sleepState.mode==='story'&&sleepState.storyId){
  const targetTr=mixTrackById(sleepState.storyId)
  if(tr.id!==sleepState.storyId||(targetTr&&absTime>=targetTr.end-0.15)){
   triggerSleepStop('已播完当前故事，晚安')
   return
  }
 }
 if(tr.id!==currentId){
  // 上一篇已播完，清零其断点进度
  const prevStory=byId.get(currentId)
  if(prevStory?.audio){
   try{localStorage.setItem('wanan:listen:'+prevStory.id,JSON.stringify({version:prevStory.audio.version,time:0}))}catch{}
  }
  currentId=tr.id
  lastSave=-1
  const nextStory=currentStory()
  updateMediaSession(nextStory,media.paused?'paused':'playing')
  if(document.hidden){
   pendingReaderSync=true
   return
  }
  clearParagraphHighlight()
  pendingReaderSync=false
  if(openId&&openId!==tr.id&&nextStory){
   try{history.replaceState(history.state,'','#story/'+tr.id)}catch{}
   reader(nextStory)
   window.scrollTo(0,0)
  } else {
   syncAllAudioUI()
  }
 }
}
function startTrackPlayback(s,{fromTime=0,preferBlob=true}={}){
 ensureAudioSession()
 mixState=null
 const rawSrc=s.audio.src
 const cached=preferBlob?blobCache.get(rawSrc):null
 clearStallWatch()
 lastAdvanceTime=-1
 currentUsingBlob=Boolean(cached)
 requested=fromTime
 lastSave=-1
 syncMediaLoop()
 media.src=cached?cached.url:rawSrc
 media.defaultPlaybackRate=media.playbackRate=playbackRate
 const p=media.play()
 if(p&&typeof p.catch==='function'){
  p.catch(err=>{
   if(!err||err.name==='AbortError')return
   if(currentUsingBlob&&currentId===s.id){
    dropCachedBlob(rawSrc)
    if(retryCount<2){
     retryCount++
     startTrackPlayback(s,{fromTime:currentTime(),preferBlob:false})
     return
    }
   }
   if(!document.hidden)toast('暂时无法播放，请检查音频后重试')
   updateMediaSession(s,'paused')
   if(!document.hidden)syncAllAudioUI()
  })
 }
 scheduleStallWatch()
 prefetchUpcoming()
}

function cancelFade(){
 if(sleepState.fade){clearInterval(sleepState.fade);sleepState.fade=null}
 try{media.volume=1}catch{}
}
function clearSleepTimer(silent=false){
 cancelFade()
 if(sleepState.tick){clearInterval(sleepState.tick);sleepState.tick=null}
 const had=sleepState.mode!=='off'
 sleepState.mode='off'
 sleepState.endsAt=0
 sleepState.storyId=''
 syncMediaLoop()
 if(had&&!silent)toast('已关闭睡前定时')
 syncAllAudioUI()
}
function triggerSleepStop(msg){
 if(sleepState.tick){clearInterval(sleepState.tick);sleepState.tick=null}
 sleepState.mode='off'
 sleepState.endsAt=0
 sleepState.storyId=''
 syncMediaLoop()
 if(media.paused){syncAllAudioUI();return}
 cancelFade()
 let step=0
 sleepState.fade=setInterval(()=>{
  step++
  try{media.volume=Math.max(0,1-step/10)}catch{}
  if(step>=10){
   cancelFade()
   media.pause()
   if(!document.hidden)toast(msg)
   if(!document.hidden)syncAllAudioUI()
  }
 },200)
}
function setSleepTimer(modeVal,mins=0){
 cancelFade()
 if(sleepState.tick){clearInterval(sleepState.tick);sleepState.tick=null}
 sleepState.mode=modeVal
 sleepState.endsAt=modeVal==='minutes'?Date.now()+mins*60000:0
 sleepState.storyId=modeVal==='story'?currentId:''
 syncMediaLoop()
 if(modeVal==='off')toast('已关闭睡前定时')
 else if(modeVal==='story')toast('将在播完当前故事后自动停止')
 else if(modeVal==='queue')toast('将在播完当前播单后自动停止')
 else if(modeVal==='minutes'){
  toast(mins+' 分钟后将轻声暂停，晚安')
  sleepState.tick=setInterval(()=>{
   if(Date.now()>=sleepState.endsAt){
    triggerSleepStop('定时已到，已轻声暂停，晚安')
   } else syncTimerLabels()
  },1000)
 }
 sleepSheetOpen=false
 syncAllAudioUI()
}
function sleepShortLabel(){
 if(sleepState.mode==='story')return '本篇'
 if(sleepState.mode==='queue')return '本单'
 if(sleepState.mode==='minutes'){
  return clockTime(Math.max(0,Math.ceil((sleepState.endsAt-Date.now())/1000)))
 }
 return ''
}

function seekTo(t){
 const len=currentTotal()
 if(!len)return
 const clamped=Math.max(0,Math.min(t,len))
 const targetAbs=mixState?(mixTrackById(currentId)?.start||0)+clamped:clamped
 requested=targetAbs
 if(media.readyState>=1){
  media.currentTime=targetAbs
  requested=null
 }
 remember(true)
 updatePositionState()
 syncAllAudioUI()
}
function resumeCurrent(){
 ensureAudioSession()
 cancelFade()
 const s=currentStory()
 if(!s?.audio)return
 retryCount=0
 if(media.error){
  if(mixState){
   const localPos=currentTime()
   mixState=null
   startTrackPlayback(s,{fromTime:localPos,preferBlob:false})
   return
  }
  if(currentUsingBlob)dropCachedBlob(s.audio.src)
  startTrackPlayback(s,{fromTime:currentTime(),preferBlob:false})
  return
 }
 if(media.ended||(!mixState&&currentTime()>=currentTotal()-0.15))seekTo(0)
 syncMediaLoop()
 media.defaultPlaybackRate=media.playbackRate=playbackRate
 media.play().catch(err=>{if(err.name!=='AbortError'&&!document.hidden)toast('暂时无法播放，请检查音频后重试')})
 scheduleStallWatch()
 prefetchUpcoming()
}
function playStory(s,{fromStart=false,source=null,listIds=null,navigate=false}={}){
 if(!s?.audio){toast('这篇故事暂时还没有录音');return}
 ensureAudioSession()
 cancelFade()
 retryCount=0
 pendingReaderSync=false
 if(source){
  if(source==='custom'&&playlist.length){queueSource='custom';activeListIds=null}
  else if(source==='view'&&Array.isArray(listIds)&&listIds.length){queueSource='view';activeListIds=listIds}
  else {queueSource='all';activeListIds=null}
  if(queueSource!=='view')save('queueSource',queueSource)
  mixDirty=true
 } else if(queueSource==='custom'&&!playlist.includes(s.id)){
  queueSource='all';activeListIds=null
  save('queueSource','all')
  mixDirty=true
 }
 const q=activeQueue()
 const useMix=mixSupported&&loopMode!=='one'&&q.length>=2&&q.some(x=>x.id===s.id)
 const targetLocal=fromStart?0:savedPosition(s)
 if(useMix){
  const sameQueue=mixState&&!mixDirty&&mixState.ids.length===q.length&&q.every(x=>mixState.ids.includes(x.id))
  const existingTr=sameQueue?mixTrackById(s.id):null
  if(existingTr){
   const wasSame=currentId===s.id
   remember(true)
   const localPos=fromStart?0:(wasSame&&!media.ended?currentTime():targetLocal)
   currentId=s.id
   clearParagraphHighlight()
   const absTarget=existingTr.start+localPos
   requested=absTarget
   if(media.readyState>=1){media.currentTime=absTarget;requested=null}
   syncMediaLoop()
   media.defaultPlaybackRate=media.playbackRate=playbackRate
   media.play().catch(err=>{if(err.name!=='AbortError'&&!document.hidden)toast('暂时无法播放，请检查音频后重试')})
  } else {
   remember(true)
   currentId=s.id
   clearParagraphHighlight()
   startMixQueue(q,s.id,targetLocal)
  }
 } else if(currentId===s.id&&!mixState){
  if(fromStart||media.ended||currentTime()>=currentTotal()-0.15)seekTo(0)
  syncMediaLoop()
  media.defaultPlaybackRate=media.playbackRate=playbackRate
  media.play().catch(err=>{if(err.name!=='AbortError'&&!document.hidden)toast('暂时无法播放，请检查音频后重试')})
  prefetchUpcoming()
 } else {
  remember(true)
  currentId=s.id
  clearParagraphHighlight()
  startTrackPlayback(s,{fromTime:targetLocal,preferBlob:true})
 }
 if(sleepState.mode==='story')sleepState.storyId=currentId
 updateMediaSession(s,'playing')
 if(navigate&&openId!==s.id){
  if(openId){
   try{history.replaceState(history.state,'','#story/'+s.id)}catch{}
   reader(s)
   window.scrollTo(0,0)
  } else {
   location.hash='story/'+s.id
  }
 } else {
  syncAllAudioUI()
 }
}
function stepTrack(delta,manual=true){
 ensureAudioSession()
 if(mixState&&!mixDirty&&mixState.tracks.length>1){
  const curIdx=mixState.tracks.findIndex(t=>t.id===currentId)
  const target=curIdx===-1?0:curIdx+delta
  let nextTr=null
  if(target>=0&&target<mixState.tracks.length)nextTr=mixState.tracks[target]
  else if(manual||loopMode==='list')nextTr=mixState.tracks[(target+mixState.tracks.length)%mixState.tracks.length]
  if(!nextTr){
   if(!document.hidden)syncAllAudioUI()
   return
  }
  cancelFade()
  remember(true)
  retryCount=0
  currentId=nextTr.id
  if(sleepState.mode==='story')sleepState.storyId=currentId
  requested=nextTr.start
  if(media.readyState>=1){media.currentTime=nextTr.start;requested=null}
  media.defaultPlaybackRate=media.playbackRate=playbackRate
  if(media.paused)media.play().catch(()=>{})
  const nextStory=currentStory()
  updateMediaSession(nextStory,media.paused?'paused':'playing')
  if(document.hidden){pendingReaderSync=true;return}
  clearParagraphHighlight()
  pendingReaderSync=false
  if(openId&&nextStory){
   try{history.replaceState(history.state,'','#story/'+nextStory.id)}catch{}
   reader(nextStory)
   window.scrollTo(0,0)
  } else {
   syncAllAudioUI()
  }
  return
 }
 const q=activeQueue()
 if(!q.length){if(!document.hidden)toast('暂无可播放的有声故事');return}
 const idx=q.findIndex(s=>s.id===currentId)
 let next=null
 if(idx===-1){
  next=q[0]
 } else {
  const target=idx+delta
  if(target>=0&&target<q.length)next=q[target]
  else if(manual||loopMode==='list')next=q[(target+q.length)%q.length]
 }
 if(!next){
  if(!document.hidden)syncAllAudioUI()
  return
 }
 cancelFade()
 remember(true)
 retryCount=0
 currentId=next.id
 if(sleepState.mode==='story')sleepState.storyId=currentId
 if(mixSupported&&loopMode!=='one'&&q.length>=2){
  startMixQueue(q,next.id,0)
 } else {
  startTrackPlayback(next,{fromTime:0,preferBlob:true})
 }
 updateMediaSession(next,media.paused?'paused':'playing')
 if(document.hidden){
  pendingReaderSync=true
  return
 }
 clearParagraphHighlight()
 pendingReaderSync=false
 if(openId){
  try{history.replaceState(history.state,'','#story/'+next.id)}catch{}
  reader(next)
  window.scrollTo(0,0)
 } else {
  syncAllAudioUI()
 }
}
function stopPlayback(){
 cancelFade()
 clearStallWatch()
 remember(true)
 media.pause()
 media.loop=false
 media.removeAttribute('src')
 media.load()
 currentId=''
 mixState=null
 mixDirty=false
 currentUsingBlob=false
 requested=null
 pendingReaderSync=false
 clearParagraphHighlight()
 if(sleepState.mode!=='off')clearSleepTimer(true)
 syncAllAudioUI()
}

function togglePlaylist(id){
 const s=byId.get(id)
 if(!s?.audio){toast('这篇故事暂时还没有录音');return}
 const idx=playlist.indexOf(id)
 if(idx>=0){
  playlist.splice(idx,1)
  if(!playlist.length&&queueSource==='custom'){queueSource='all';save('queueSource','all')}
  toast('已移出今晚播单')
 } else {
  playlist.push(id)
  toast('已加入今晚播单（第 '+playlist.length+' 篇）')
 }
 save('playlist',playlist)
 if(queueSource==='custom')mixDirty=true
 updateQueueButtons()
 syncAllAudioUI()
}
function movePlaylist(index,delta){
 const target=index+delta
 if(target<0||target>=playlist.length)return
 const [item]=playlist.splice(index,1)
 playlist.splice(target,0,item)
 save('playlist',playlist)
 if(queueSource==='custom')mixDirty=true
 updateQueueButtons()
 syncAllAudioUI()
}
function clearPlaylist(){
 playlist=[]
 save('playlist',playlist)
 if(queueSource==='custom'){queueSource='all';save('queueSource','all');mixDirty=true}
 toast('已清空今晚播单')
 updateQueueButtons()
 syncAllAudioUI()
}
function cycleLoopMode(){
 loopMode=loopOrder[(loopOrder.indexOf(loopMode)+1)%loopOrder.length]
 save('loopMode',loopMode)
 const s=currentStory()
 if(s?.audio&&!media.paused){
  if(loopMode==='one'&&mixState){
   const localPos=currentTime()
   startTrackPlayback(s,{fromTime:localPos,preferBlob:true})
  } else if(loopMode!=='one'&&!mixState&&mixSupported&&activeQueue().length>=2){
   const localPos=currentTime()
   startMixQueue(activeQueue(),s.id,localPos)
  } else {
   syncMediaLoop()
  }
 } else {
  syncMediaLoop()
 }
 toast('播放模式：'+loopInfo[loopMode].label)
 syncAllAudioUI()
}
function startPlaySection(){
 const viewNarrated=result.filter(s=>s.audio)
 const targetList=viewNarrated.length?viewNarrated:narratedAll
 if(!targetList.length){toast('当前分类还没有可播放的配音故事');return}
 if(loopMode==='off'){loopMode='list';save('loopMode','list')}
 const useView=viewNarrated.length>0
 playStory(targetList[0],{
  fromStart:true,
  source:useView?'view':'all',
  listIds:useView?targetList.map(s=>s.id):null,
  navigate:true
 })
 toast('开始顺序循环播放 '+targetList.length+' 篇有声故事')
}

media.onloadedmetadata=()=>{
 const absMax=mixState?(Number.isFinite(media.duration)&&media.duration>0?media.duration:mixState.totalDuration):currentTotal()
 if(requested!=null){
  if(requested>0&&requested<absMax)media.currentTime=requested
  requested=null
 }
 media.defaultPlaybackRate=media.playbackRate=playbackRate
 updatePositionState()
 if(!document.hidden)syncAllAudioUI()
}
media.onplay=()=>{
 updateMediaSession(currentStory(),'playing')
 remember(true)
 if(!document.hidden)syncAllAudioUI()
}
media.onplaying=()=>{
 clearStallWatch()
 retryCount=0
 media.playbackRate=playbackRate
 syncMixTrackFromMedia()
 updateMediaSession(currentStory(),'playing')
 remember(true)
 prefetchUpcoming()
 if(!document.hidden)syncAllAudioUI()
}
media.onpause=()=>{
 clearStallWatch()
 updateMediaSession(currentStory(),'paused')
 remember(true)
 if(!document.hidden)syncAllAudioUI()
}
media.onseeked=()=>{
 syncMixTrackFromMedia()
 updatePositionState()
}
media.onratechange=()=>{
 updatePositionState()
}
media.onerror=()=>{
 clearStallWatch()
 const s=currentStory()
 if(mixState&&s?.audio){
  // 静态站点或无连续流接口时，自动无感降级到单首播放
  const localPos=currentTime()
  mixSupported=false
  mixState=null
  startTrackPlayback(s,{fromTime:localPos,preferBlob:true})
  return
 }
 if(s?.audio&&currentUsingBlob&&retryCount<2){
  dropCachedBlob(s.audio.src)
  retryCount++
  startTrackPlayback(s,{fromTime:currentTime(),preferBlob:false})
  return
 }
 updateMediaSession(s,'paused')
 remember(true)
 if(!document.hidden)syncAllAudioUI()
}
media.onwaiting=()=>{
 if(!media.paused&&!media.ended){
  scheduleStallWatch()
  if(!document.hidden&&$('voiceLabel')&&openId===currentId)$('voiceLabel').textContent='正在加载…'
 }
}
media.onstalled=()=>{
 if(!media.paused&&!media.ended)scheduleStallWatch()
}
media.ontimeupdate=()=>{
 if(media.currentTime>0.05&&Math.abs(media.currentTime-lastAdvanceTime)>=0.05){
  lastAdvanceTime=media.currentTime
  clearStallWatch()
  retryCount=0
 }
 if(mixState)syncMixTrackFromMedia()
 else if(sleepState.mode==='minutes'&&sleepState.endsAt&&Date.now()>=sleepState.endsAt){
  triggerSleepStop('定时已到，已轻声暂停，晚安')
  return
 }
 remember()
 if(!document.hidden&&!dragging)syncProgress()
}
media.onended=()=>{
 clearStallWatch()
 remember(true)
 if(mixState){
  if(sleepState.mode==='queue'){
   clearSleepTimer(true)
   if(!document.hidden)toast('本播单已全部播完，晚安')
   if(!document.hidden)syncAllAudioUI()
   return
  }
  if(loopMode==='list'){
   // 正常情况由 media.loop 原生循环，这里做兜底
   const first=mixState.tracks[0]
   if(first){
    currentId=first.id
    media.currentTime=0
    media.play().catch(()=>{})
    updateMediaSession(currentStory(),'playing')
   }
   return
  }
  if(!document.hidden)toast('本轮故事已播完')
  if(!document.hidden)syncAllAudioUI()
  return
 }
 if(sleepState.mode==='story'){
  clearSleepTimer(true)
  if(!document.hidden)toast('已播完当前故事，晚安')
  if(!document.hidden)syncAllAudioUI()
  return
 }
 const {list,index}=queuePosition()
 if(sleepState.mode==='queue'&&list.length&&index===list.length-1){
  clearSleepTimer(true)
  if(!document.hidden)toast('本播单已全部播完，晚安')
  if(!document.hidden)syncAllAudioUI()
  return
 }
 if(loopMode==='one'&&currentStory()){
  requested=0
  media.currentTime=0
  media.defaultPlaybackRate=media.playbackRate=playbackRate
  media.play().catch(()=>{})
  updateMediaSession(currentStory(),'playing')
  if(!document.hidden)syncAllAudioUI()
  return
 }
 if(loopMode==='off'&&list.length&&index===list.length-1){
  if(!document.hidden)toast('本轮故事已播完')
  if(!document.hidden)syncAllAudioUI()
  return
 }
 stepTrack(1,false)
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)return
 if(mixState)syncMixTrackFromMedia()
 const s=currentStory()
 if(pendingReaderSync&&s){
  pendingReaderSync=false
  if(openId&&openId!==s.id){
   try{history.replaceState(history.state,'','#story/'+s.id)}catch{}
   reader(s)
  }
 }
 if(s){
  if(!media.paused&&!media.ended&&media.readyState<3)scheduleStallWatch()
  prefetchUpcoming()
 }
 syncAllAudioUI()
})
const suspend=()=>remember(true)
window.addEventListener('pagehide',suspend)

// ===== Sync Reader Player, Mini Player, Drawer & Buttons =====
function queueButtonHtml(s,labeled=false){
 if(!s?.audio)return ''
 const idx=playlist.indexOf(s.id)
 const added=idx>=0
 if(labeled){
  return `<button type="button" class="queue-btn labeled${added?' added':''}" data-queue="${s.id}" aria-pressed="${added}" aria-label="${added?'移出':'加入'}今晚播单《${esc(s.title)}》">${icon(added?'check':'plus',18)}<span>${added?'播单 #'+String(idx+1):'加入播单'}</span></button>`
 }
 return `<button type="button" class="queue-btn${added?' added':''}" data-queue="${s.id}" aria-pressed="${added}" title="${added?'在今晚播单第 '+(idx+1)+' 位，点击移出':'加入今晚播单'}" aria-label="${added?'移出':'加入'}今晚播单《${esc(s.title)}》">${added?'<b>'+(idx+1)+'</b>':icon('plus',17)}</button>`
}
function updateQueueButtons(){
 document.querySelectorAll('[data-queue]').forEach(el=>{
  const s=byId.get(el.dataset.queue)
  if(s)el.outerHTML=queueButtonHtml(s,el.classList.contains('labeled'))
 })
 const openBtn=$('openQueue')
 if(openBtn){
  const badge=openBtn.querySelector('.q-badge')
  if(badge){badge.textContent=playlist.length;badge.hidden=!playlist.length}
 }
}
function updatePlayingCardHighlight(){
 document.querySelectorAll('.card[data-story]').forEach(el=>{
  el.classList.toggle('is-playing',el.dataset.story===currentId&&!media.paused)
 })
}
function syncTimerLabels(){
 const text=sleepShortLabel()
 document.querySelectorAll('[data-sleep-badge]').forEach(el=>{
  el.textContent=text
  el.hidden=!text
 })
 document.querySelectorAll('[data-sleep-btn]').forEach(btn=>{
  btn.classList.toggle('active',sleepState.mode!=='off')
  btn.title=text?'定时关闭：'+text:'睡前定时关闭'
 })
}
function syncProgress(overrideTime){
 const s=byId.get(openId)
 const active=s&&s.id===currentId
 const range=$('seek')
 if(range&&s?.audio){
  const length=active?currentTotal():s.audio.duration
  const t=overrideTime!==undefined?overrideTime:(active?currentTime():savedPosition(s))
  $('listenTime').textContent=clockTime(t)
  $('listenTotal').textContent=clockTime(length)
  range.max=length
  if(!dragging)range.value=t
  range.setAttribute('aria-valuetext',clockTime(t)+' / '+clockTime(length))
  range.style.setProperty('--played',Math.min(100,length?100*t/length:0)+'%')
  let next=-1
  if(active&&!media.ended&&!media.paused){
   const starts=s.audio.starts
   for(let i=0;i<starts.length&&t>=starts[i];i++)next=i
  }
  if(next!==focusedParagraph){
   app.querySelector('.prose p[data-p="'+focusedParagraph+'"]')?.classList.remove('speaking')
   app.querySelector('.prose p[data-p="'+next+'"]')?.classList.add('speaking')
   focusedParagraph=next
  }
 }
 const miniFill=$('miniProgress')
 if(miniFill&&currentStory()){
  const len=currentTotal()
  miniFill.style.width=Math.min(100,len?100*currentTime()/len:0)+'%'
 }
}
function syncReaderPlayer(){
 const s=byId.get(openId)
 const play=$('togglePlay')
 if(!play||!s?.audio)return
 const active=s.id===currentId
 const playing=active&&!media.paused
 const t=active?currentTime():savedPosition(s)
 const action=playing?'暂停朗读':active&&media.ended?'重新播放':t>0.5?'继续播放':'播放故事'
 play.innerHTML=icon(playing?'pause':'play',24)
 play.title=action
 play.setAttribute('aria-label',action)
 const {list,index}=queuePosition(s.id)
 const qTag=active&&list.length?(queueSource==='custom'?'今晚播单 ':'顺序连播 ')+(index>=0?(index+1)+'/'+list.length:''):''
 $('voiceLabel').textContent=active&&media.error?'加载失败，点播放重试':
  active&&media.ended?'播放完毕':
  qTag?qTag:(t>0.5&&!playing?'继续听故事':'故事朗读')
 const lp=loopInfo[loopMode]
 const loopBtn=$('loopBtn')
 if(loopBtn){
  loopBtn.innerHTML=icon(lp.icon,19)
  loopBtn.title='循环模式：'+lp.label
  loopBtn.setAttribute('aria-label','循环模式：'+lp.label+'，点击切换')
  loopBtn.classList.toggle('active',loopMode!=='off')
 }
 const qBtn=$('queueBtn')
 if(qBtn){
  const badge=qBtn.querySelector('em')
  const cnt=queueSource==='custom'&&playlist.length?playlist.length:list.length
  if(badge)badge.textContent=cnt
  qBtn.classList.toggle('active',queueSource==='custom'&&playlist.length>0)
 }
 const speed=$('voiceSpeed')
 if(speed)speed.value=String(playbackRate)
 syncProgress()
 syncTimerLabels()
}
function renderDock(){
 const s=currentStory()
 const showMini=Boolean(s&&!(openId===currentId&&$('listen')))
 document.body.classList.toggle('has-mini',showMini)
 const {list,index}=queuePosition()
 const playing=Boolean(s&&!media.paused)
 const sleepTag=sleepShortLabel()
 const miniHtml=showMini?`<div class="mini-player" role="region" aria-label="正在播放">
  <div class="mini-bar"><i id="miniProgress"></i></div>
  <div class="wrap mini-inner">
   <a class="mini-info" href="#story/${s.id}">
    <img src="${s.cover}" alt="">
    <div class="mini-meta">
     <strong>${esc(s.title)}</strong>
     <span>${queueSource==='custom'&&playlist.length?'今晚播单':'顺序连播'}${index>=0?' · '+(index+1)+'/'+list.length:''}${sleepTag?' · 定时 '+sleepTag:''}</span>
    </div>
   </a>
   <div class="mini-controls">
    <button type="button" class="mini-play" data-dock="toggle" aria-label="${playing?'暂停':'播放'}">${icon(playing?'pause':'play',20)}</button>
    <button type="button" data-dock="next" aria-label="下一篇" title="下一篇">${icon('next',19)}</button>
    <button type="button" data-dock="sleep" data-sleep-btn class="${sleepState.mode!=='off'?'active':''}" aria-label="睡前定时关闭" title="睡前定时关闭">${icon('timer',19)}</button>
    <button type="button" data-dock="queue" aria-label="打开播单" title="打开播单">${icon('queue',19)}</button>
    <button type="button" class="mini-close" data-dock="close" aria-label="关闭播放条" title="停止并关闭">${icon('close',18)}</button>
   </div>
  </div>
 </div>`:''

 let sheetHtml=''
 if(drawerOpen){
  const customList=playlist.map(id=>byId.get(id)).filter(x=>x?.audio)
  const items=drawerTab==='custom'?customList:narratedAll
  const lp=loopInfo[loopMode]
  const rows=items.length?items.map((item,i)=>{
   const isCur=item.id===currentId
   const inCustom=playlist.includes(item.id)
   const controls=drawerTab==='custom'
    ?`<div class="q-ops">
      <button type="button" data-qmove="${i}:-1" ${i===0?'disabled':''} aria-label="上移《${esc(item.title)}》" title="上移">${icon('up',16)}</button>
      <button type="button" data-qmove="${i}:1" ${i===items.length-1?'disabled':''} aria-label="下移《${esc(item.title)}》" title="下移">${icon('down',16)}</button>
      <button type="button" data-qremove="${item.id}" aria-label="移除《${esc(item.title)}》" title="移除">${icon('close',16)}</button>
     </div>`
    :`<div class="q-ops">
      <button type="button" class="q-add${inCustom?' added':''}" data-queue="${item.id}" aria-label="${inCustom?'移出':'加入'}今晚播单" title="${inCustom?'已在今晚播单，点击移出':'加入今晚播单'}">${icon(inCustom?'check':'plus',16)}</button>
     </div>`
   return `<div class="q-item${isCur?' current':''}">
    <button type="button" class="q-play" data-qplay="${item.id}" data-qsrc="${drawerTab}">
     <span class="q-idx">${isCur?icon('sound',15):(i+1)}</span>
     <img src="${item.cover}" alt="">
     <span class="q-text"><b>${esc(item.title)}</b><small>${esc(item.sectionName)} · ${esc(item.categoryName)} · ${clockTime(item.audio.duration)}</small></span>
    </button>
    ${controls}
   </div>`
  }).join(''):`<div class="q-empty">${icon('queue',32)}<p>${drawerTab==='custom'?'今晚播单还是空的':'暂无已配音的故事'}</p><small>${drawerTab==='custom'?'点故事卡片右上角的 ＋，把今晚想听的几篇加进来按顺序播放。':'可在管理后台为故事生成录音。'}</small></div>`

  sheetHtml=`<div class="sheet-backdrop" data-sheet-close>
   <div class="sheet" role="dialog" aria-modal="true" aria-label="播放列表">
    <div class="sheet-head">
     <h3>${icon('queue',20)}播放队列</h3>
     <div class="sheet-head-actions">
      <button type="button" class="chip-btn${loopMode!=='off'?' active':''}" data-dock="loop">${icon(lp.icon,16)}<span>${lp.label}</span></button>
      <button type="button" class="chip-btn${sleepState.mode!=='off'?' active':''}" data-dock="sleep">${icon('timer',16)}<span>${sleepTag||'定时'}</span></button>
      <button type="button" class="sheet-close" data-sheet-close aria-label="关闭">${icon('close',20)}</button>
     </div>
    </div>
    <div class="sheet-tabs" role="tablist">
     <button type="button" role="tab" aria-selected="${drawerTab==='custom'}" data-qtab="custom">今晚播单 (${customList.length})</button>
     <button type="button" role="tab" aria-selected="${drawerTab==='all'}" data-qtab="all">全部有声 (${narratedAll.length})</button>
    </div>
    <div class="sheet-bar">
     <span>${items.length?'共 '+items.length+' 篇 · 约 '+totalMinutes(items)+' 分钟':'0 篇'}</span>
     <div class="sheet-bar-ops">
      ${drawerTab==='custom'&&customList.length?'<button type="button" class="text-btn" data-dock="clearQueue">'+icon('trash',15)+'清空</button>':''}
      ${items.length?'<button type="button" class="play-chip" data-dock="playTab">'+icon('play',14)+(drawerTab==='custom'?'顺序播放播单':'从头顺序连播')+'</button>':''}
     </div>
    </div>
    <div class="q-list">${rows}</div>
   </div>
  </div>`
 } else if(sleepSheetOpen){
  const opts=[
   ['off',0,'不开启定时',''],
   ['story',0,'播完当前这篇后停止','读完这篇自动安静停下'],
   ['queue',0,'播完当前播单后停止','全部播完不再循环'],
   ['minutes',15,'15 分钟后停止','到期前轻声淡出'],
   ['minutes',30,'30 分钟后停止','到期前轻声淡出'],
   ['minutes',45,'45 分钟后停止','到期前轻声淡出']
  ]
  const curMins=sleepState.mode==='minutes'?Math.round((sleepState.endsAt-Date.now())/60000):0
  sheetHtml=`<div class="sheet-backdrop" data-sheet-close>
   <div class="sheet sleep-sheet" role="dialog" aria-modal="true" aria-label="睡前定时关闭">
    <div class="sheet-head">
     <h3>${icon('timer',20)}睡前定时关闭</h3>
     <button type="button" class="sheet-close" data-sheet-close aria-label="关闭">${icon('close',20)}</button>
    </div>
    ${sleepState.mode!=='off'?`<p class="sleep-now">当前定时：<strong>${sleepState.mode==='story'?'播完当前这篇':sleepState.mode==='queue'?'播完当前播单':'剩余 '+sleepShortLabel()}</strong></p>`:''}
    <div class="sleep-opts">${opts.map(([m,mins,label,desc])=>{
     const selected=m===sleepState.mode&&(m!=='minutes'||Math.abs(curMins-mins)<=1)
     return `<button type="button" class="sleep-opt${selected?' selected':''}" data-set-sleep="${m}:${mins}">
      <span><b>${label}</b>${desc?'<small>'+desc+'</small>':''}</span>
      ${selected?icon('check',18):''}
     </button>`
    }).join('')}</div>
   </div>
  </div>`
 }
 dock.innerHTML=miniHtml+sheetHtml
 syncProgress()
}
function syncAllAudioUI(){
 syncReaderPlayer()
 renderDock()
 updatePlayingCardHighlight()
}

function attachAudio(s){
 if(readerObserver){readerObserver.disconnect();readerObserver=null}
 const host=$('listen')
 if(!host||!s.audio)return
 const lp=loopInfo[loopMode]
 host.innerHTML=`<div class="player" role="group" aria-label="故事朗读">
  <button type="button" id="togglePlay" aria-label="播放故事"></button>
  <div class="timeline">
    <div class="listenLabel"><b>${icon('sound',16)}<span id="voiceLabel">故事朗读</span></b>
    <span class="timing"><span id="listenTime"></span> / <span id="listenTotal"></span></span></div>
    <input id="seek" type="range" aria-label="朗读进度" min="0" max="${s.audio.duration}" step="0.1" value="0">
  </div>
  <div class="transport">
    <button type="button" id="prevTrack" aria-label="上一篇" title="上一篇">${icon('prev',20)}</button>
    <button type="button" id="earlier" aria-label="后退 10 秒" title="后退 10 秒">${icon('rewind',22)}</button>
    <button type="button" id="later" aria-label="快进 10 秒" title="快进 10 秒">${icon('forward',22)}</button>
    <button type="button" id="nextTrack" aria-label="下一篇" title="下一篇">${icon('next',20)}</button>
    <button type="button" id="loopBtn" aria-label="循环模式：${lp.label}" title="循环模式：${lp.label}">${icon(lp.icon,19)}</button>
    <button type="button" id="sleepBtn" data-sleep-btn aria-label="睡前定时关闭" title="睡前定时关闭">${icon('timer',19)}<em class="pill-tag" data-sleep-badge hidden></em></button>
    <button type="button" id="queueBtn" aria-label="打开播放队列" title="打开播放队列">${icon('queue',19)}<em class="pill-tag"></em></button>
    <label class="speed"><select id="voiceSpeed" aria-label="播放速度">${speeds.map(n=>'<option value="'+n+'">'+n+'×</option>').join('')}</select></label>
  </div>
 </div>`
 const resize=()=>host.style.setProperty('--toolbar',(app.querySelector('.readerbar')?.offsetHeight||70)+'px')
 readerObserver=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null
 const bar=app.querySelector('.readerbar')
 if(bar)readerObserver?.observe(bar)
 resize()
 const range=$('seek'), speed=$('voiceSpeed')
 $('togglePlay').onclick=()=>{
  if(currentId!==s.id)playStory(s)
  else if(media.paused)resumeCurrent()
  else media.pause()
 }
 $('prevTrack').onclick=()=>{
  if(currentId!==s.id)currentId=s.id
  stepTrack(-1,true)
 }
 $('nextTrack').onclick=()=>{
  if(currentId!==s.id)currentId=s.id
  stepTrack(1,true)
 }
 $('earlier').onclick=()=>{
  if(currentId!==s.id){playStory(s);return}
  seekTo(currentTime()-10)
 }
 $('later').onclick=()=>{
  if(currentId!==s.id){playStory(s);return}
  seekTo(currentTime()+10)
 }
 $('loopBtn').onclick=cycleLoopMode
 $('sleepBtn').onclick=()=>{sleepSheetOpen=true;drawerOpen=false;renderDock()}
 $('queueBtn').onclick=()=>{drawerOpen=true;sleepSheetOpen=false;drawerTab=queueSource==='custom'&&playlist.length?'custom':'all';renderDock()}
 speed.value=String(playbackRate)
 speed.onchange=()=>{
  playbackRate=Number(speed.value)
  media.defaultPlaybackRate=media.playbackRate=playbackRate
  save('rate',playbackRate)
 }
 range.oninput=()=>{dragging=true;syncProgress(Number(range.value))}
 range.onchange=()=>{
  dragging=false
  const val=Number(range.value)
  if(currentId!==s.id){
   playStory(s,{fromStart:true})
   seekTo(val)
  } else seekTo(val)
 }
 range.onpointercancel=()=>{dragging=false;syncProgress()}
 syncAllAudioUI()
}

// ===== Dynamic Sections, Subcategories, Filters & Reader =====
window.addEventListener('storage',e=>{
 if(e.key==='wanan:playlist'){
  playlist=cleanPlaylist(get('playlist',[]))
  updateQueueButtons();syncAllAudioUI()
 }
})
const starTrail='<svg class="trail" width="62" height="20" viewBox="0 0 62 20" fill="none" aria-hidden="true"><path d="M2 11q15 8 22 0q7-9-2-8c-8 1 2 17 22 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="2 4"/><path d="M52 2q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7" fill="currentColor"/></svg>'
function feature(){
 const list=all.filter(s=>s.sectionId===categories[0].id&&s.minAge<=3)
 if(!list.length)return ''
 const today=new Date().toDateString()
 let rec=get('pick',null)
 if(!rec||!list.some(s=>s.id===rec.id))rec={date:today,id:(list.find(s=>s.id==='pigs')??list[0]).id}
 else if(rec.date!==today)rec={date:today,id:list[(list.findIndex(s=>s.id===rec.id)+1)%list.length].id}
 save('pick',rec)
 const s=byId.get(rec.id),main=s.id==='pigs'&&!s.customCover
 return `<section class="feature ${main?'':'other'}" aria-label="今晚推荐">
 <img class="scene" src="${main?'art/tonight.webp':s.cover}" alt="" fetchpriority="high">
 <div class="intro">
  <div class="pick">${icon('star',21)}今晚推荐${starTrail}</div>
  <h1 class="${s.title.length>6?'long':''}"><a href="#story/${s.id}">${esc(s.title)}</a></h1>
  <div class="summary"><span>${esc(s.collection||s.categoryName)}</span><i></i><span>${icon('face',18)}${s.minAge} 岁+</span><i></i><span>${icon('time',17)}${s.minutes} 分钟</span></div>
  <div class="actions"><a class="read" href="#story/${s.id}">${icon('book',21)}开始阅读</a></div>
 </div></section>`
}
const allFields=[
 ['country','国家/地区','globe','#637ed9'],
 ['collection','文集/作者','book','#a07bdd'],
 ['theme','故事主题','tag','#38a18e'],
 ['age','适读年龄','face','#ed8192'],
 ['time','讲读时长','time','#668ddc']
]
const unique=a=>[...new Set(a)]
function sectionStories(){
 return all.filter(s=>s.sectionId===currentSection).sort((a,b)=>{
  if(currentSection==='history'){
   const oa=catOrder.get(a.categoryId)??999999
   const ob=catOrder.get(b.categoryId)??999999
   if(oa!==ob)return oa-ob
  }
  return 0
 })
}
function activeFields(){
 const countries=unique(sectionStories().map(s=>s.country).filter(Boolean))
 return countries.length>1?allFields:allFields.filter(([k])=>k!=='country')
}
function opt(key){
 const stories=sectionStories()
 const by=k=>unique(stories.map(s=>s[k]).filter(Boolean))
 if(key==='country')return unique(['中国','德国','丹麦','法国','希腊','俄罗斯','英国','日本','印度','阿拉伯地区',...by(key)]).filter(x=>by(key).includes(x))
 if(key==='collection')return unique([...by(key),...by('author').filter(x=>x!=='民间流传')])
 if(key==='theme')return unique(stories.flatMap(s=>s.themes))
 if(key==='age')return Array.from({length:Math.max(6,...by('minAge'))-Math.min(2,...by('minAge'))+1},(_,i)=>i+Math.min(2,...by('minAge'))+' 岁')
 return ['5 分钟以内','5–15 分钟','15–30 分钟','30 分钟以上']
}
function matches(s,k,v){
 if(!v)return true
 if(k==='age')return s.minAge<=parseInt(v)
 if(k==='time')return v.startsWith('5 分钟')?s.minutes<=5:v.startsWith('5–15')?(s.minutes>5&&s.minutes<=15):v.startsWith('15–30')?(s.minutes>15&&s.minutes<=30):s.minutes>30
 if(k==='theme')return s.themes.includes(v)
 if(k==='collection')return s.collection===v||s.author===v
 return s[k]===v
}
const norm=s=>String(s||'').toLowerCase().replace(/[\s《》·，。、！？“”]/g,'')
const index=new Map(all.map(s=>[s.id,norm([s.title,s.collection,s.author,s.country,s.sectionName,s.categoryName,...s.themes,s.source,...s.paragraphs].join('|'))]))
function selectedCats(){
 const raw=params.get('cat')||''
 if(!raw)return []
 const sec=sectionById.get(currentSection)
 const valid=new Set((sec?.children||[]).map(c=>c.id))
 return unique(raw.split(',').map(s=>s.trim()).filter(id=>id&&valid.has(id)))
}
function filter(){
 const words=(params.get('q')||'').trim().split(/\s+/).map(norm)
 const cats=selectedCats()
 const fs=activeFields()
 result=sectionStories().filter(s=>
  (!cats.length||cats.includes(s.categoryId))&&
  words.every(word=>index.get(s.id).includes(word))&&
  fs.every(([k])=>matches(s,k,params.get(k)))
 )
}
function subcatBar(sec){
 const kids=sec.children||[]
 if(!kids.length)return ''
 const stories=sectionStories()
 const selected=selectedCats()
 const selSet=new Set(selected)
 const countOf=id=>stories.filter(s=>s.categoryId===id).length
 const many=kids.length>6
 const pills=`<button type="button" aria-pressed="${!selected.length}" data-subcat="">全部 <span>${stories.length}</span></button>`+
  kids.map(ch=>{
   const cnt=countOf(ch.id)
   return `<button type="button" class="${cnt?'has-items':'empty-cat'}" aria-pressed="${selSet.has(ch.id)}" data-subcat="${esc(ch.id)}">${esc(ch.name)} <span>${cnt}</span></button>`
  }).join('')
 if(!many){
  return `<div class="subcats" role="group" aria-label="${esc(sec.name)}子分类（可多选）">${pills}</div>`
 }
 const collapsed=collapsedSubcats.has(sec.id)
 const picked=kids.filter(c=>selSet.has(c.id))
 const pickedTotal=picked.reduce((sum,c)=>sum+countOf(c.id),0)
 const heading=sec.id==='history'?'按朝代浏览':'按分类浏览'
 let badge=''
 if(collapsed){
  if(!picked.length)badge=`<b>全部 · ${stories.length}</b>`
  else if(picked.length===1)badge=`<b>${esc(picked[0].name)} · ${pickedTotal}</b>`
  else badge=`<b>${esc(picked.slice(0,2).map(c=>c.name).join('、'))}${picked.length>2?' 等 '+picked.length+' 项':''} · ${pickedTotal}</b>`
 } else if(picked.length){
  badge=`<b>已选 ${picked.length} 项</b>`
 } else {
  badge=`<small>可多选</small>`
 }
 return `<div class="subcat-panel${collapsed?' is-collapsed':''}">
  <div class="subcat-head">
   <span class="subcat-title">${heading}${badge}</span>
   <button type="button" class="subcat-toggle" data-subcat-toggle aria-expanded="${!collapsed}"><span>${collapsed?'展开全部 '+kids.length+' 项':'收起'}</span>${icon('down',15)}</button>
  </div>
  <div class="subcats is-multi" role="group" aria-label="${esc(sec.name)}子分类（可多选）" ${collapsed?'hidden':''}>${pills}</div>
 </div>`
}
function filters(){
 return activeFields().map(([k,name,ic,col])=>{
  const val=params.get(k)
  return `<div class="filter"><button class="selector ${val?'chosen':''}" data-filter="${k}" aria-expanded="false" aria-label="${name}，${esc(val||'全部')}"><b style="color:${col}">${icon(ic,19)}</b><span>${esc(val||name)}</span>${icon('down',17)}</button></div>`
 }).join('')
}
function closeMenu(){
 if(!activeMenu)return
 const btn=document.querySelector('[data-filter="'+activeMenu+'"]')
 btn?.setAttribute('aria-expanded','false')
 $('options')?.remove()
 activeMenu=''
}
function menu(btn,k){
 const same=activeMenu===k
 closeMenu()
 if(same)return
 activeMenu=k
 const current=params.get(k)||''
 btn.setAttribute('aria-expanded','true')
 const choices=['',...opt(k)]
 btn.insertAdjacentHTML('afterend','<div id="options">'+choices.map(v=>`<button data-choice="${esc(v)}" class="${current===v?'selected':''}">${esc(v||'全部')}${current===v?icon('check',16):''}</button>`).join('')+'</div>')
 const box=$('options'),r=box.getBoundingClientRect()
 if(r.right>innerWidth-10)box.style.right='0',box.style.left='auto'
 if(innerHeight-r.top<200 && r.top>330){box.style.bottom='calc(100% + 7px)';box.style.top='auto'}
 if(box.querySelector('.selected'))box.scrollTop=Math.max(0,box.querySelector('.selected').offsetTop-80)
}
function switchLayout(){
 return '<div class="views" aria-label="展示方式">'+['grid','list'].map((x,i)=>`<button aria-pressed="${layout===x}" data-view="${x}" aria-label="${i?'列表':'网格'}视图">${icon(x,19)}</button>`).join('')+'</div>'
}
function label(s){
 if(s.sectionId==='history')return [s.categoryName,s.collection].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ')
 return s.collection.startsWith(s.country)?s.collection:[s.country,s.collection].filter(Boolean).join(' · ')
}
function card(s,i){
 const chs=chaptersById.get(s.id)
 const badge=chs?`<span class="serial-tag">连载 · ${chs.length} 章</span>`:
  (s.categoryId!==s.sectionId&&selectedCats().length!==1?`<span class="cat-tag">${esc(s.categoryName)}</span>`:'')
 const playing=s.id===currentId&&!media.paused
 const qBtn=queueButtonHtml(s)
 return `<article class="card${playing?' is-playing':''}" data-story="${s.id}"><a href="#story/${s.id}" aria-label="阅读《${esc(s.title)}》">
 <div class="picture"><img src="${s.cover}" alt="" ${i<4?'':'loading="lazy"'}>${badge}</div>
 <div class="caption"><h3>${esc(s.title)}</h3>
 <div class="byline">${esc(label(s))}</div>
 <div class="spec"><span>${icon('face',16)}${s.minAge} 岁+</span><span>${icon('time',15)}${s.minutes} 分钟</span>${s.audio?'<span class="audio-pill">'+icon('sound',14)+'有声</span>':''}${s.themes[0]?'<span class="tag">'+esc(s.themes[0])+'</span>':''}</div></div></a>
 ${qBtn?`<div class="card-actions">${qBtn}</div>`:''}</article>`
}
function results(){
 const active=activeFields().some(([k])=>params.has(k))||params.has('q')||params.has('cat')
 $('tally').textContent='共 '+result.length+' 篇'
 $('reset').hidden=!active
 $('surprise').disabled=!result.length
 $('clear').hidden=!query.value
 $('catalog').className=layout
 const cats=selectedCats(), hasSub=cats.length>0
 $('catalog').innerHTML=result.length?result.slice(0,visible).map(card).join(''):`<div class="empty">${icon(hasSub?'book':'search',32)}<h3>${hasSub?(cats.length>1?'所选分类下还没有故事':'这个分类下还没有故事'):'没有找到符合条件的故事'}</h3>${hasSub?'<p>你可以在后台新增或调整故事到这些分类。</p><button data-reset>查看本区全部故事</button>':'<button data-reset>清空搜索和筛选</button>'}</div>`
 $('more').hidden=result.length<=visible
}
function library(){
 if(readerObserver){readerObserver.disconnect();readerObserver=null}
 openId='';closeMenu();focusedParagraph=-1
 const sec=sectionById.get(currentSection)||categories[0]
 currentSection=sec.id
 document.title=sec.name+' · 晚安故事屋'
 root.classList.remove('reading')
 query.value=params.get('q')||''
 query.placeholder='搜索'+sec.name+'、作者、主题…'
 filter()
 const showFeature=sec.id===categories[0].id&&!params.get('q')&&!selectedCats().length
 const fs=activeFields()
 app.innerHTML=`${showFeature?feature():''}
 <section class="library">
 <div class="section-head">
 <div class="heading">${icon(sec.id==='classics'?'shelf':sectionIcon(sec),30)}<h2>${esc(sec.name)}</h2><span id="tally" role="status"></span></div>
 <div class="extra"><button id="reset" data-reset hidden>${icon('reload',16)}重置</button>
 ${narratedAll.length?`<button id="playAll" class="play-all" title="顺序循环播放当前分类有声故事">${icon('play',15)}<span>顺序连播</span></button>`:''}
 ${narratedAll.length?`<button id="openQueue" class="queue-pill" title="管理今晚播单与有声队列">${icon('queue',17)}<span>播单</span><em class="q-badge" ${playlist.length?'':'hidden'}>${playlist.length}</em></button>`:''}
 <button id="surprise">${icon('dice',19)}随机<span>选一篇</span></button>${switchLayout()}</div></div>
 ${subcatBar(sec)}
 <div class="filters cols-${fs.length}">${filters()}</div><div id="catalog"></div>
 <button id="more" hidden>加载更多故事 ${icon('down',18)}</button>
 </section>`
 results()
 $('more').onclick=()=>{visible+=12;results()}
 $('surprise').onclick=()=>{if(result.length)location.hash='story/'+result[Math.floor(Math.random()*result.length)].id}
 if($('playAll'))$('playAll').onclick=startPlaySection
 if($('openQueue'))$('openQueue').onclick=()=>{drawerOpen=true;sleepSheetOpen=false;drawerTab=playlist.length?'custom':'all';renderDock()}
 syncAllAudioUI()
}
function styleText(){
 root.style.setProperty('--size',font+'px')
 $('fontSize').textContent=font
 $('smaller').disabled=font<=18
 $('bigger').disabled=font>=34
}
function reader(s,chArg=''){
 if(readerObserver){readerObserver.disconnect();readerObserver=null}
 openId=s.id;focusedParagraph=-1
 root.classList.add('reading')
 const chs=chaptersById.get(s.id)
 let chMode='all', chIdx=0
 if(chs){
  const raw=chArg || String(get('ch:'+s.id,1))
  if(raw==='all'){chMode='all'}
  else{
   const n=parseInt(raw,10)
   chIdx=Number.isFinite(n)&&n>=1&&n<=chs.length?n-1:0
   chMode='single'
  }
  save('ch:'+s.id,chMode==='all'?'all':chIdx+1)
 }
 document.title=(chs&&chMode==='single'?s.title+'（第'+(chIdx+1)+'章）':s.title)+' · 晚安故事屋'
 const chapterBar=chs?`<div class="chapters" role="navigation" aria-label="章节连载"><div class="chapter-head"><b>${icon('layers',17)}章节连载 · 共 ${chs.length} 章</b><button type="button" class="chapter-all" data-ch="all" aria-pressed="${chMode==='all'}">全文连读</button></div><div class="chapter-tabs">${chs.map((c,i)=>`<button type="button" data-ch="${i+1}" aria-current="${chMode==='single'&&i===chIdx?'true':'false'}">${esc(c.title||'第 '+(i+1)+' 章')}</button>`).join('')}</div></div>`:''
 const proseHtml=chs
  ?(chMode==='all'
    ?chs.map(c=>(c.title?`<h2 class="chapter-title">${esc(c.title)}</h2>`:'')+c.items.map(it=>`<p data-p="${it.idx}">${esc(it.text)}</p>`).join('')).join('')
    :(chs[chIdx].title?`<h2 class="chapter-title">${esc(chs[chIdx].title)}</h2>`:'')+chs[chIdx].items.map(it=>`<p data-p="${it.idx}">${esc(it.text)}</p>`).join(''))
  :s.paragraphs.map((p,i)=>`<p data-p="${i}">${esc(p)}</p>`).join('')
 const chapterNav=chs&&chMode==='single'?`<div class="chapter-nav">${chIdx>0?`<button type="button" class="soft" data-ch="${chIdx}">← 上一章</button>`:'<span></span>'}${chIdx<chs.length-1?`<button type="button" class="read" data-ch="${chIdx+2}">下一章：${esc(chs[chIdx+1].title||'第 '+(chIdx+2)+' 章')} →</button>`:'<span class="chapter-end">全篇完</span>'}</div>`:''
 const catBadge=s.categoryId===s.sectionId?s.sectionName:`${s.sectionName} · ${s.categoryName}`
 app.innerHTML=`<div class="readerbar">
 <button class="leave" data-back>${icon('back')}<span>返回</span></button>
 <div class="font"><button id="smaller" aria-label="减小字号">${icon('minus',18)}</button><span id="fontSize" aria-live="polite"></span><button id="bigger" aria-label="增大字号">${icon('plus',18)}</button></div>
 ${queueButtonHtml(s,true)}
 <button class="readmode" aria-label="切换睡前模式"></button>
 </div>
 <article class="reader"><div class="bookhead">
 <img src="${s.cover}" alt="" class="bookcover">
 <div><div class="version">${esc(chs?catBadge+' · 连载 '+chs.length+' 章':catBadge)}</div><h1>${esc(s.title)}</h1>
 <div class="origin">${esc(label(s))}</div>
 <div class="spec"><span>${icon('face',17)}${s.minAge} 岁+</span><span>${icon('time',16)}约 ${s.minutes} 分钟</span>${s.themes.map(t=>'<span class="tag">'+esc(t)+'</span>').join('')}</div></div></div>
 ${s.audio?'<div id="listen"></div>':''}
 ${chapterBar}
 <section class="prose">${proseHtml}</section>
 ${chapterNav}
 <div class="ending">${icon('star',14)}${icon('moon',24)}${icon('star',14)}</div>
 ${s.question?`<aside class="question"><h3>${icon('spark',19)}和孩子聊一聊</h3><p>${esc(s.question)}</p></aside>`:''}
 <section class="credits"><h3>故事出处</h3>
 <div>${esc([s.author,s.collection].filter(Boolean).join(' · '))}</div><p>${esc(s.source)}</p>
 ${s.reference?'<a href="'+esc(s.reference)+'" target="_blank" rel="noopener noreferrer">查阅出处资料</a>':''}</section>
 <div class="end-buttons"><button class="soft" data-back>返回故事库</button><button class="read" id="next">${icon('dice')}再讲一篇</button></div></article>`
 styleText()
 attachAudio(s)
 if(!s.audio)syncAllAudioUI()
 app.querySelectorAll('[data-ch]').forEach(btn=>{
  btn.onclick=()=>{
   const target=btn.dataset.ch
   try{history.replaceState(history.state,'','#story/'+s.id+'/'+target)}catch{}
   reader(s,target)
   window.scrollTo(0,0)
  }
 })
 const btn=app.querySelector('.readmode')
 function showMode(){btn.innerHTML=$('mode').innerHTML;btn.setAttribute('aria-pressed',$('mode').getAttribute('aria-pressed'))}
 showMode()
 btn.onclick=()=>{$('mode').click();showMode()}
 function change(n){font=Math.max(18,Math.min(34,font+n));save('font',font);styleText()}
 $('smaller').onclick=()=>change(-2)
 $('bigger').onclick=()=>change(2)
 let choices=(prevHash&&currentSection===s.sectionId?result:all.filter(x=>x.sectionId===s.sectionId&&x.minAge<=s.minAge)).filter(x=>x.id!==s.id)
 $('next').hidden=!choices.length
 $('next').onclick=()=>{
   const chosen=choices[Math.floor(Math.random()*choices.length)]
   history.replaceState(history.state,'','#story/'+chosen.id)
   reader(chosen)
   window.scrollTo(0,0)
 }
}
function updateNav(){
 $('nav').innerHTML=categories.map(sec=>`<a href="#${esc(sec.id)}" ${currentSection===sec.id?'aria-current="page"':''}>${icon(sectionIcon(sec),19)}${esc(sec.name)}</a>`).join('')
}
function updateHash(){
 const q=params.toString()
 try{history.replaceState(null,'','#'+currentSection+(q?'?'+q:''))}catch{ /* Some local file viewers restrict History API. */ }
}
function choose(k,val){
 closeMenu()
 const hadFeature=Boolean(app.querySelector('.feature'))
 if(val)params.set(k,val);else params.delete(k)
 visible=12
 updateHash()
 if(k==='q'){library();return}
 if(k==='cat'){
  const willFeature=currentSection===categories[0].id&&!params.get('q')&&!selectedCats().length
  if(hadFeature!==willFeature){library();return}
  const sec=sectionById.get(currentSection)
  const host=app.querySelector('.subcat-panel')||app.querySelector('.subcats')
  if(host&&sec)host.outerHTML=subcatBar(sec)
  filter()
  results()
  return
 }
 filter()
 document.querySelector('.filters').innerHTML=filters()
 results()
}
function reset(){
 params=new URLSearchParams()
 visible=12;updateHash();library()
}
function route(e){
 closeMenu()
 const [path,search='']=location.hash.slice(1).split('?')
 const storySegs=path.startsWith('story/')?path.slice(6).split('/'):[]
 const item=storySegs.length?byId.get(storySegs[0]):null
 $('top').classList.remove('searching')
 if(item){
  if(e&&!openId){prevHash=new URL(e.oldURL).hash||'#';returnY=window.scrollY}
  reader(item,storySegs[1]||'');window.scrollTo(0,0);return
 }
 const returning=!!openId&&prevHash===(location.hash||'#')
 if(!returning)visible=12
 currentSection=sectionById.has(path)?path:categories[0].id
 params=new URLSearchParams(search)
 updateNav(); library()
 if(query.value)$('top').classList.add('searching')
 window.scrollTo(0,returning?returnY:0)
 prevHash=''
}
if('scrollRestoration' in history)history.scrollRestoration='manual'
window.addEventListener('hashchange',route)
query.oninput=()=>{choose('q',query.value);window.scrollTo(0,0)}
$('searchForm').onsubmit=e=>{e.preventDefault();query.blur()}
$('clear').onclick=()=>{choose('q','');query.focus()}
$('searchForm').insertAdjacentHTML('beforebegin','<button id="searchMobile" aria-label="搜索故事">'+icon('search',22)+'</button>')
$('searchForm').insertAdjacentHTML('afterend','<button id="cancelSearch">取消</button>')
$('searchMobile').onclick=()=>{$('top').classList.add('searching');query.focus()}
$('cancelSearch').onclick=()=>{$('top').classList.remove('searching');choose('q','')}

document.addEventListener('click',e=>{
 if(e.target.hasAttribute('data-sheet-close')||e.target.closest('[data-sheet-close]')){
  if(e.target.classList.contains('sheet-backdrop')||e.target.closest('.sheet-close')){
   drawerOpen=false;sleepSheetOpen=false;renderDock();return
  }
 }
 const b=e.target.closest('button')
 if(!e.target.closest('.filter'))closeMenu()
 if(!b)return
 const {queue:qid,subcat,subcatToggle,filter:key,choice,view,reset:clear,back,dock:dockAct,qtab,qplay,qsrc,qmove,qremove,setSleep}=b.dataset
 if(qid)togglePlaylist(qid)
 else if(subcatToggle!==undefined){
  if(collapsedSubcats.has(currentSection))collapsedSubcats.delete(currentSection)
  else collapsedSubcats.add(currentSection)
  const panel=b.closest('.subcat-panel'),sec=sectionById.get(currentSection)
  if(panel&&sec)panel.outerHTML=subcatBar(sec)
 }
 else if(subcat!==undefined){
  if(!subcat)choose('cat','')
  else{
   const cur=selectedCats()
   const next=cur.includes(subcat)?cur.filter(x=>x!==subcat):[...cur,subcat]
   choose('cat',next.join(','))
  }
 }
 else if(key)menu(b,key)
 else if(choice!==undefined)choose(activeMenu,choice)
 else if(view){layout=view;save('layout',view);b.parentNode.outerHTML=switchLayout();results()}
 else if(clear!==undefined)reset()
 else if(back!==undefined){
   if(prevHash)history.back()
   else location.hash=byId.get(openId)?.sectionId||categories[0].id
 } else if(qtab){
   drawerTab=qtab;renderDock()
 } else if(qplay){
   const s=byId.get(qplay)
   drawerOpen=false
   if(s)playStory(s,{fromStart:true,source:qsrc==='custom'?'custom':'all',navigate:Boolean(openId)})
 } else if(qmove){
   const [idx,delta]=qmove.split(':').map(Number)
   movePlaylist(idx,delta)
 } else if(qremove){
   togglePlaylist(qremove)
 } else if(setSleep){
   const [m,mins]=setSleep.split(':')
   setSleepTimer(m,Number(mins))
 } else if(dockAct){
   if(dockAct==='toggle')media.paused?resumeCurrent():media.pause()
   else if(dockAct==='next')stepTrack(1,true)
   else if(dockAct==='close')stopPlayback()
   else if(dockAct==='loop')cycleLoopMode()
   else if(dockAct==='sleep'){sleepSheetOpen=true;drawerOpen=false;renderDock()}
   else if(dockAct==='queue'){drawerOpen=true;sleepSheetOpen=false;drawerTab=queueSource==='custom'&&playlist.length?'custom':'all';renderDock()}
   else if(dockAct==='clearQueue')clearPlaylist()
   else if(dockAct==='playTab'){
    const list=drawerTab==='custom'?playlist.map(x=>byId.get(x)).filter(x=>x?.audio):narratedAll
    if(!list.length)return toast('当前列表没有可播放的录音')
    if(loopMode==='off'&&drawerTab==='all'){loopMode='list';save('loopMode','list')}
    drawerOpen=false
    playStory(list[0],{fromStart:true,source:drawerTab,navigate:Boolean(openId)})
    toast(drawerTab==='custom'?'开始顺序播放今晚播单（'+list.length+' 篇）':'开始顺序循环播放全站 '+list.length+' 篇故事')
   }
 }
})
document.addEventListener('focusin',e=>{if(!e.target.closest('.filter'))closeMenu()})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){
  if(drawerOpen||sleepSheetOpen){drawerOpen=false;sleepSheetOpen=false;renderDock()}
  else if(activeMenu){const btn=document.querySelector('[data-filter="'+activeMenu+'"]');closeMenu();btn?.focus()}
  else if(openId)app.querySelector('[data-back]').click()
  else if(document.activeElement===query){choose('q','');query.blur();$('top').classList.remove('searching')}
 }
 if(!activeMenu||!['ArrowUp','ArrowDown'].includes(e.key))return
 e.preventDefault()
 const items=[...$('options').children]
 const i=items.indexOf(document.activeElement)
 items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
})
route()
})()
