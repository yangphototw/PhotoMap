import {sessionToken,profileKey} from './preferences.js'
const repo='yangphototw/PhotoMap-Photos'
const id=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
export let endpoint='',googleClient='',queueEnabled=false
export const owned=new Set()
try{for(const id of JSON.parse(localStorage.getItem('published')||'[]'))owned.add(id)}catch{}
let connecting
export function connect(){
 if(!connecting)connecting=openLibrary().finally(()=>{connecting=null})
 return connecting
}
async function openLibrary(){
 try{
  const r=await fetch('./uploads.json',{cache:'no-store'})
  const {url}=await r.json()
  if(!/^https:\/\/photomap-uploads\.[a-z0-9-]+\.workers\.dev$/.test(url))return
  const status=await fetch(url+'/health',{signal:AbortSignal.timeout(6000)})
  const data=await status.json()
  if(data.ready)endpoint=url
  queueEnabled=!!data.queue
  googleClient=data.clientId||''
 }catch{}
}
const photoUrl=(fileId,drive=false)=>{
 if(!id.test(fileId))throw Error('照片編號錯誤')
 if(drive)return endpoint+'/photo/'+fileId
 return `https://raw.githubusercontent.com/${repo}/main/photos/${fileId}.jpg`
}
function spot(row){
 const alias=['我','匿名攝影師'].includes(row.author)?'':row.author||''
 const account=row.instagram||row.collaborators?.[0]
 row={...row,alias,author:alias||(account?'@'+account:row.post?'Instagram 貼文':'匿名攝影師')}
 if(!id.test(row.id))throw Error('投稿編號錯誤')
 const pics=row.photos?.map(p=>photoUrl(p.id,p.drive))||[photoUrl(row.id)]
 if(!pics.length&&row.post)return {...row,community:true,embedOnly:true,img:'./ig-cover.svg',thumb:'./ig-cover.svg',pics:[],cameras:[]}
 const drive=row.photos?.[0]?.drive
 return {...row,thumb:drive?pics[0]+'?view=thumb':pics[0],card:drive?pics[0]+'?view=card':pics[0],community:true,img:pics[0],pics,cameras:row.photos?.map(p=>p.camera)||[row.camera]}
}
function keyFor(spotId,create=false){
 const name='edit:'+spotId
 let key
 try{key=localStorage.getItem(name)}catch{if(create)throw Object.assign(Error('請允許網站儲存資料以保留編輯權限，尚未公開。'),{status:400})}
 if(!key&&create){
  key=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
  try{localStorage.setItem(name,key)}catch{
   throw Object.assign(Error('瀏覽器無法保存編輯金鑰，尚未公開。請允許網站儲存資料後重試。'),{status:400})
  }
 }
 return key
}
export async function deviceHash(spotId){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(keyFor(spotId,true)))
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
}
export const editable=s=>(s.community&&s.verified&&!!keyFor(s.id))
export async function recent(params={},signal){
 const query=new URLSearchParams(params).toString()
 const r=await fetch(endpoint+'/spots'+(query?'?'+query:''),{signal:signal||AbortSignal.timeout(9000)})
 if(!r.ok)throw Error()
 const rows=(await r.json()).map(spot)
 const next=r.headers.get('X-Next')||''
 if(next&&(!/^\d+$/.test(next)||(params.before&&Number(next)>=Number(params.before))))throw Error()
 await Promise.all(rows.map(async row=>{
  row.verified=!!(row.editHash&&keyFor(row.id)&&row.editHash===await deviceHash(row.id))
  if(row.verified)owned.add(row.id)
 }))
 return {rows,next}
}
export async function submit(s,changes,job,owner=profileKey()){
 const token=owner===profileKey()?sessionToken():''
 if(s.portfolio===true&&!token)throw Object.assign(Error('請用原帳號登入後重試。'),{status:401})
 const {title,note,camera,lat,lng,heading,id,author}=s
 const editing=!!changes
 const files=editing?changes.files:(s.pics||(s.img?[s.img]:[]))
 const cameras=editing?changes.cameras:(s.cameras||[camera])
 const form=new FormData()
 const key=keyFor(id,!editing)
 if(!key)throw Error('此裝置沒有編輯權限')
 form.append('key',key)
 form.append('spot',JSON.stringify({id,title,note,camera,lat,lng,heading,shotTimes:s.shotTimes,igFocus:s.igFocus,post:s.post,placeId:s.placeId,portfolio:s.portfolio,instagram:s.instagram,collaborators:s.collaborators,author:author==='我'?'':author,
  answer:s.answer,far:s.far,edit:editing,version:s.version||0,cameras,order:changes?.order,job}))
 for(const img of files){
  const photo=await (await fetch(img)).blob()
  if(photo.size>2097152)throw Error('照片超過 2 MB，請縮小後再試')
  form.append('photo',photo,'upload.jpg')
 }
 const response=await fetch(endpoint+'/upload',{method:'POST',headers:token?{Authorization:'Bearer '+token}:{},body:form,signal:AbortSignal.timeout(90000)})
 if(response.status===428){
  const answer=prompt((await response.json()).error)
  if(!answer||!/^\d{1,2}$/.test(answer.trim())||s.answer!==undefined){
   delete s.answer
   throw Object.assign(Error('未完成確認，請稍後重試。'),{status:400})
  }
  s.answer=Number(answer)
  try{return await submit(s,changes,job,owner)}finally{delete s.answer}
 }
 return publication(response,id)
}
export async function checkJob(job,id){
 return publication(await fetch(endpoint+'/job?job='+job,{cache:'no-store',signal:AbortSignal.timeout(10000)}),id)
}
async function publication(response,id){
 const data=await response.json()
 if(!response.ok)throw Object.assign(Error(data.error||'上傳失敗，請稍後重試'),{status:response.status})
 if(response.status===202)return null
 if(data.id!==id)throw Error('景點編號不符')
 const published=spot(data)
 published.verified=published.editHash===await deviceHash(id)
 owned.add(id)
 try{localStorage.setItem('published',JSON.stringify([...owned]))}catch{}
 return published
}
