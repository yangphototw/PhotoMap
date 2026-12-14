import {validTime} from '../capture.js'
import {handle,invalidIG,postUrl,invalidPost,coauthors} from '../instagram.js'
import {config,preferences,photographer,identity} from './preferences.js'
export {PrivateChoices} from './preferences.js'
export {PhotoLibrary} from './library.js'
const site='https://yangphototw.github.io'
const origin='https://api.github.com/repos/yangphototw/PhotoMap-Photos'
const idPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const MB=1024*1024
function check(ok,message,status=400){
 if(!ok)throw Object.assign(new Error(message),{status})
}
function cleanText(value,max){
 check(typeof value==='string'&&value.length<=max,'文字格式或長度不符')
 return value.replace(/[\x00-\x1f\x7f]/g,' ').trim()
}
function cleanCamera(d){
 if(!d)return null
 const result={model:cleanText(d.model||'',60)}
 for(const k of ['aperture','seconds','iso','mm']){
  const n=d[k]
  result[k]=Number.isFinite(n)&&n>0&&n<1e9?n:null
 }
 return result
}
export function record(input){
 const {lat,lng,id}=input
 check(typeof id==='string'&&idPattern.test(id),'投稿編號格式錯誤')
 check(Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lng)&&Math.abs(lng)<=180,'座標無效')
 const title=cleanText(input.title,60)
 check(title,'請填寫景點名稱')
 const heading=input.heading??null
 check(heading===null||(Number.isInteger(heading)&&heading>=0&&heading<360),'拍攝方向無效')
 const instagram=handle(input.instagram??'')
 check(instagram!==null,invalidIG)
 const collaborators=coauthors(input.collaborators??[],instagram)
 check(collaborators!==null,'共同攝影師帳號格式不符或超過 5 位')
 const post=postUrl(input.post??'')
 check(post!==null,invalidPost)
 if(input.placeId!=null)check(typeof input.placeId==='string'&&idPattern.test(input.placeId),'景點編號錯誤')
 const focus=input.igFocus
 if(focus!=null)check(post&&Number.isInteger(focus.x)&&focus.x>=130&&focus.x<=212&&Number.isInteger(focus.y)&&focus.y>=(post.includes('/reel/')?218:146)&&focus.y<=540,'縮圖位置無效')
 const times=input.shotTimes
 if(times!==undefined)check(Array.isArray(times)&&times.length>0&&times.length<=8&&times.every(t=>t===''||validTime(t)),'拍攝時間無效')
 return {id,title,heading,...(focus?{igFocus:{x:focus.x,y:focus.y}}:{}),...(times?{shotTimes:times}:{}),...(input.collaborators===undefined?{}:{collaborators}),...(input.post===undefined?{}:{post}),...(input.placeId?{placeId:input.placeId}:{}),...(input.instagram===undefined?{}:{instagram}),note:cleanText(input.note||'',240),lat:+lat.toFixed(6),lng:+lng.toFixed(6),
  author:cleanText(input.author||'',24)||'匿名攝影師',camera:cleanCamera(input.camera),time:Date.now()}
}
// Accept a single baseline JPEG scan from canvas. Strip APP and comment segments.
export function jpeg(bytes){
 const bad='請使用網站處理後的 JPEG 照片'
 check(bytes.length<=2*MB,'單張照片須小於 2 MB',413)
 check(bytes[0]===255&&bytes[1]===216,bad)
 const parts=[bytes.subarray(0,2)]
 let i=2,frame=false
 while(i<bytes.length){
  const marker=bytes[i+1],len=bytes[i+2]*256+bytes[i+3]
  check(bytes[i]===255&&len>=2&&i+len+2<=bytes.length,bad)
  if(marker===192){
   const h=bytes[i+5]*256+bytes[i+6],w=bytes[i+7]*256+bytes[i+8]
   check(!frame&&len>=11&&w>0&&h>0&&w<=1920&&h<=1920,bad)
   frame=true
  }else if(marker===218){
   check(frame&&len>=8&&bytes.at(-2)===255&&bytes.at(-1)===217,bad)
   for(let j=i+len+2;j<bytes.length-2;j++){
    if(bytes[j]===255){const code=bytes[++j];check(code===0||(code>=208&&code<=215),bad)}
   }
   parts.push(bytes.subarray(i))
   return new Blob(parts,{type:'image/jpeg'})
  }else check([196,219,221,254].includes(marker)||(marker>=224&&marker<=239),bad)
  if(marker<224)parts.push(bytes.subarray(i,i+len+2))
  i+=len+2
 }
 check(false,bad)
}
function encode(bytes){
 let s=''
 for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(s)
}
export async function store(env,item,photos,{hash,editing,version,order,cameras}){
 async function git(path,body,method=body?'POST':'GET'){
  const res=await fetch(origin+path,{method,headers:{Authorization:'Bearer '+env.PHOTOS_TOKEN,
   'User-Agent':'PhotoMap-Worker','Content-Type':'application/json',Accept:'application/vnd.github+json'},
   body:body?JSON.stringify(body):undefined})
  check(res.ok,'照片庫忙碌中，請稍後重試',res.status===422?409:503)
  return res.json()
 }
 const head=await git('/commits/main')
 const index=await git('/contents/index.json?ref='+head.sha)
 const list=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(index.content),c=>c.charCodeAt(0))))
 const old=list.find(x=>x.id===item.id)
 if(editing)check(old,'景點已不存在',404)
 if(old){
  check(hash&&old.editHash===hash,'此瀏覽器沒有編輯權限',403)
  if(!editing)return old
  check((old.version||0)===version,'已有更新，請重新整理後再編輯',409)
 }
 const prior=old?(old.photos||[{id:old.id,camera:old.camera,size:old.size}]):[]
 const count=prior.length+photos.length
 check(count>0&&count<=8,'每個景點最多 8 張照片')
 const indices=order??Array.from({length:count},(_,i)=>i)
 check(Array.isArray(indices)&&indices.length===count&&new Set(indices).size===count&&indices.every(i=>Number.isInteger(i)&&i>=0&&i<count),'照片順序無效')
 if(item.shotTimes)check(item.shotTimes.length===count,'拍攝時間與照片數量不符')
 else if(old?.shotTimes)item.shotTimes=indices.map(i=>old.shotTimes[i]||'')
 const added=photos.reduce((sum,p)=>sum+p.size,0)
 check(list.reduce((a,x)=>a+(x.photos?.length||1),0)+photos.length<=250&&list.reduce((a,x)=>a+x.size,0)+added<=300*MB,'照片庫已滿，請聯絡管理員',507)
 const treeEntries=[],album=[...prior]
 for(const [i,photo] of photos.entries()){
  const fileId=crypto.randomUUID()
  const blob=await git('/git/blobs',{encoding:'base64',content:encode(new Uint8Array(await photo.arrayBuffer()))})
  album.push({id:fileId,size:photo.size,camera:cameras?cleanCamera(cameras[i]):item.camera})
  treeEntries.push({path:'photos/'+fileId+'.jpg',mode:'100644',type:'blob',sha:blob.sha})
 }
 const sorted=indices.map(i=>album[i])
 const row={collaborators:old?.collaborators||[],post:old?.post||'',instagram:old?.instagram||'',...item,editHash:hash,version:(old?.version||0)+1,time:old?.time??item.time,
  updated:Date.now(),size:(old?.size||0)+added,camera:sorted[0].camera,photos:sorted}
 const content=JSON.stringify([row,...list.filter(x=>x.id!==item.id)])
 check(new TextEncoder().encode(content).length<950000,'景點清單已滿，請聯絡管理員',507)
 treeEntries.push({path:'index.json',mode:'100644',type:'blob',content})
 const tree=await git('/git/trees',{base_tree:head.commit.tree.sha,tree:treeEntries})
 const commit=await git('/git/commits',{message:(old?'Edit spot ':'Add spot ')+item.id,tree:tree.sha,parents:[head.sha]})
 await git('/git/refs/heads/main',{sha:commit.sha,force:false},'PATCH')
 return row
}
// Only expose public profile handles and the layout ratio, never media URLs or HTML.
async function igPreview(url){
 const res=await fetch(url+'embed/',{redirect:'manual',signal:AbortSignal.timeout(6500)})
 if(res.status!==200||!res.headers.get('content-type')?.includes('text/html'))return {authors:[]}
 let ratio=null
 const names=new Set(),avatars=new Set()
 const collect=set=>({element(el){
  const name=handle(el.getAttribute('href')||'')
  if(name&&set.size<6)set.add(name)
 }})
 const stream=new HTMLRewriter()
  .on('.Content.EmbedFrame',{element(el){
   const percent=el.getAttribute('style')?.match(/padding-bottom\s*:\s*([\d.]+)%/i)
   const value=Number(percent?.[1])/100
   if(value>=0.48&&value<=2)ratio=value
  }})
  .on('.HeaderText a.CollabUsername, .HeaderText a.Username, a.Username, a.CollabUsername',collect(names))
  .on('a.CollabAvatar, a.Avatar, .Header a[data-log-event="profileClick"]',collect(avatars))
  .transform(res).body
 let bytes=0
 for await(const chunk of stream){
  bytes+=chunk.byteLength
  if(bytes>1024*1024)break
 }
 return {authors:[...new Set([...names,...avatars])].slice(0,6),ratio}
}
export default {
 async fetch(req,env,ctx){
  const headers={'Access-Control-Allow-Origin':site,'Access-Control-Allow-Methods':'GET,POST,OPTIONS',
   'Access-Control-Allow-Headers':'Content-Type,Authorization','Cache-Control':'no-store','Vary':'Origin'}
  const reply=(object,status=200)=>Response.json(object,{headers,status})
  try{
   const path=new URL(req.url).pathname
   const library=env.LIBRARY?.get(env.LIBRARY.idFromName('public-v1'))
   if(path==='/ig-authors'&&req.method==='GET'){
    check(req.headers.get('origin')===site,'來源不符',403)
    const url=postUrl(new URL(req.url).searchParams.get('post'))
    check(url,'貼文網址無效')
    const key=new Request(new URL('/ig-authors?v=2&post='+encodeURIComponent(url),req.url))
    const hit=await caches.default.match(key)
    if(hit)return hit
    check((await env.LOGINS.limit({key:'ig:'+(req.headers.get('CF-Connecting-IP')||'unknown')})).success,'請稍後再試',429)
    const preview=await igPreview(url).catch(()=>({authors:[]}))
    const result=Response.json(preview,{headers:{...headers,'Cache-Control':'public,max-age='+(preview.authors.length?900:30)}})
    ctx.waitUntil(caches.default.put(key,result.clone()).catch(()=>{}))
    return result
   }
   if(path==='/health')return reply({ready:library?!!env.DRIVE_OWNER:!!env.PHOTOS_TOKEN,clientId:config(env),storage:library?'drive':'github',queue:!!library})
   if(library&&['/report','/admin'].includes(path)){
    check(req.headers.get('origin')===site,'來源不符',403)
    if(req.method==='OPTIONS')return new Response(null,{headers,status:204})
    check(req.method==='POST'&&req.headers.get('content-type')?.startsWith('application/json')&&Number(req.headers.get('content-length')||Infinity)<=8192,'請求無效')
    const who=await identity(req,env)
    check(who&&(path==='/report'||who.admin),'請使用授權帳號登入',401)
    if(path==='/report')check((await env.UPLOADS.limit({key:'report:'+who.actor})).success,'請稍後再試',429)
    const body=await req.json()
    check(body&&typeof body==='object','請求無效')
    if(path==='/admin'&&body.op==='preview'){
     check(typeof body.id==='string'&&idPattern.test(body.id),'照片編號無效')
     const r=await library.fetch('https://internal/private-photo?id='+body.id+'&view=card')
     return new Response(r.body,{status:r.status,headers:{...headers,'Content-Type':r.headers.get('Content-Type'),'X-Content-Type-Options':'nosniff'}})
    }
    const res=await library.fetch('https://internal'+path,{method:'POST',body:JSON.stringify({actor:who.actor,body})})
    return reply(await res.json(),res.status)
   }
   if(library&&path==='/events'){
    check(req.headers.get('origin')===site&&req.headers.get('Upgrade')?.toLowerCase()==='websocket','來源不符',403)
    return library.fetch(req)
   }
   if(library&&path==='/job'&&req.method==='GET'){
    const job=new URL(req.url).searchParams.get('job')
    check(job&&idPattern.test(job),'投稿編號無效')
    const res=await library.fetch('https://internal/job?job='+job)
    return reply(await res.json(),res.status)
   }
   if(path==='/maps-link'&&req.method==='GET'){
    check(req.headers.get('origin')===site,'來源不符',403)
    const code=new URL(req.url).searchParams.get('code')
    check(code&&/^[A-Za-z0-9_-]{5,80}$/.test(code),'網址格式不符')
    const key=new Request('https://maps.app.goo.gl/'+code)
    const cached=await caches.default.match(key)
    if(cached)return cached
    const redirect=await fetch(key,{redirect:'manual',signal:AbortSignal.timeout(5000)})
    const dest=new URL(redirect.headers.get('location')||'about:blank')
    check(dest.protocol==='https:'&&/^(?:www\.|maps\.)?google\.com(?:\.tw)?$/.test(dest.hostname)&&dest.pathname.startsWith('/maps'),'短網址無法定位')
    const response=Response.json({url:dest.href},{headers:{...headers,'Cache-Control':'public,max-age=86400'}})
    await caches.default.put(key,response.clone())
    return response
   }
   if(['/login','/logout','/preferences','/monitor','/portfolio'].includes(path)){
    check(req.headers.get('origin')===site,'來源不符',403)
    return await preferences(req,env,path,headers)
   }
   if(library&&req.method==='GET'&&path.startsWith('/photo/')){
    const id=path.slice(7)
    check(idPattern.test(id),'找不到照片',404)
    const view=new URL(req.url).searchParams.get('view')||'full'
    check(['thumb','card','full'].includes(view),'尺寸無效')
    const cacheKey=new Request(new URL(path+'?view='+view,req.url))
    const cached=await caches.default.match(cacheKey)
    if(cached){
     const access=await library.fetch('https://internal/access?id='+id)
     if(!access.ok)return reply({error:'找不到照片'},404)
     return new Response(cached.body,{headers:{...Object.fromEntries(cached.headers),'cache-control':'private,no-store'}})
    }
    const photo=await library.fetch('https://internal/photo?id='+id+'&view='+view)
    if(photo.ok)ctx.waitUntil(caches.default.put(cacheKey,photo.clone()).catch(()=>{}))
    return new Response(photo.body,{status:photo.status,headers:{...Object.fromEntries(photo.headers),'cache-control':'private,no-store'}})
   }
   if(library&&path==='/spots'&&req.method==='GET'){
    const cursor=new URL(req.url).searchParams.get('before')||''
    check(/^\d{0,15}$/.test(cursor),'分頁無效')
    const url=new URL(req.url)
    const result=await library.fetch('https://internal/spots'+url.search)
    const response=new Response(result.body,{status:result.status,headers:{...headers,'Content-Type':'application/json','Access-Control-Expose-Headers':'X-Next','X-Next':result.headers.get('X-Next')||''}})
    return response
   }
   if(path==='/spots'&&req.method==='GET'){
    const key=new Request(new URL('/spots',req.url))
    const cached=await caches.default.match(key)
    if(cached)return cached
    const res=await fetch(origin+'/contents/index.json',{
     headers:{'User-Agent':'PhotoMap-Worker',Accept:'application/vnd.github.raw+json',Authorization:'Bearer '+env.PHOTOS_TOKEN}
    })
    check(res.ok,'照片清單暫時無法讀取',503)
    const response=Response.json(await res.json(),{headers:{...headers,'Cache-Control':'public, max-age=15'}})
    await caches.default.put(key,response.clone())
    return response
   }
   check(path==='/upload','無此路徑',404)
   check(req.headers.get('origin')===site,'來源不符',403)
   if(req.method==='OPTIONS')return new Response(null,{headers,status:204})
   check(req.method==='POST','不支援此操作',405)
   check(library?env.DRIVE_OWNER:env.PHOTOS_TOKEN,'投稿服務尚未開通',503)
   const ip=req.headers.get('CF-Connecting-IP')||'unknown'
   check((await env.UPLOADS.limit({key:ip})).success,'每分鐘最多 3 次，請稍後再試',429)
   const size=Number(req.headers.get('content-length'))
   check(size>0&&size<=16*MB+32768,'照片容量超過限制',413)
   check(req.headers.get('content-type')?.startsWith('multipart/form-data'),'格式錯誤')
   const form=await req.formData()
   const files=form.getAll('photo'),meta=form.get('spot'),key=form.get('key')
   check(typeof meta==='string'&&meta.length<=8192,'缺少地點')
   const input=JSON.parse(meta)
   const editing=input.edit===true
   check((editing||files.length||(library&&postUrl(input.post)))&&files.length<=8&&files.every(f=>f instanceof File),'缺少照片或地點')
   check(typeof key==='string'&&/^[a-f0-9]{64}$/.test(key),'請重新整理網站取得新版投稿功能',400)
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
   const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
   const item=record(input)
   if(input.portfolio===true){
    item.photographer=await photographer(req,env)
    check(item.photographer,'請重新登入 Google 後再加入作品地圖',401)
   }else if(input.portfolio===false)item.photographer=''
   if(!library)check(!item.placeId&&!item.photographer,'此圖庫尚未支援作品地圖',400)
   const photos=[]
   for(const f of files)photos.push(jpeg(new Uint8Array(await f.arrayBuffer())))
   const limiter=library&&input.job&&env.QUEUED?env.QUEUED:env.TOTAL
   check((await limiter.limit({key:'all'})).success,'目前投稿人數較多，請稍後再試',429)
   if(library){
    const who=await identity(req,env)
    check(who,'請重新登入 Google',401)
    const prints=await Promise.all(photos.map(async f=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')))
    check(new Set(prints).size===prints.length,'同一次上傳包含相同照片')
    const data=new FormData()
    const cameras=photos.map((_,i)=>cleanCamera(input.cameras?.[i]===undefined?item.camera:input.cameras[i]))
    if(input.job!=null)check(typeof input.job==='string'&&idPattern.test(input.job),'排隊編號無效')
    data.set('input',JSON.stringify({...who,prints,answer:Number.isInteger(input.answer)?input.answer:null,far:input.far===true,item,hash,editing,job:input.job,version:input.version,order:input.order,cameras}))
    for(const file of photos)data.append('photo',file,'photo.jpg')
    const result=await library.fetch('https://internal/upload',{method:'POST',headers:{'X-Upload-Size':String(size)},body:data})
    return reply(await result.json(),result.status===200?(editing?200:201):result.status)
   }
   return reply(await store(env,item,photos,{hash,editing,version:input.version,order:input.order,cameras:input.cameras}),editing?200:201)
  }catch(e){return reply({error:e.status?e.message:'無法完成投稿，請檢查照片或稍後重試'},e.status||500)}
 }
}
