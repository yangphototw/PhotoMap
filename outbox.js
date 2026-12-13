import {profileKey} from './preferences.js'
import {submit,checkJob,endpoint} from './community.js'
import './outbox.css'

const entries=new Map(),active=new Set()
let onPublished,onDraft,opened=false
const pill=document.createElement('button')
pill.id='progressPill';pill.hidden=true
const panel=document.createElement('dialog')
panel.id='transfers'
panel.innerHTML='<div class="pad"><button class="close" aria-label="關閉">×</button><h2>上傳進度</h2><small>請等到顯示「已送達」再關頁。</small><section></section></div>'
document.body.append(pill,panel)
pill.onclick=()=>{panel.showModal();draw()}
panel.querySelector('.close').onclick=()=>panel.close()
export const inQueue=id=>[...entries.values()].some(e=>e.s.id===id&&!e.failed)
function draw(){
 const errors=[...entries.values()].filter(e=>e.failed).length
 pill.hidden=!entries.size
 const sending=[...entries.values()].some(e=>!e.accepted&&!e.failed)
 pill.textContent=sending?'上傳中 · 請勿關頁':errors?'待處理 '+errors+' 筆':'上傳進度 · '+entries.size
 if(!panel.open)return
 const section=panel.querySelector('section')
 section.replaceChildren()
 if(!entries.size)section.textContent='已全部完成'
 for(const e of entries.values()){
  const row=document.createElement('div')
  const title=document.createElement('strong'),state=document.createElement('p')
  title.textContent=e.s.title
  state.textContent=e.error||(e.accepted?'已送達，伺服器處理中，可關頁':navigator.onLine?'正在送出':'離線，正在等待連線')
  if(!e.accepted&&!e.failed)state.textContent+=' · 送達前請勿關頁'
  row.append(title,state)
  function button(label,action){
   const b=document.createElement('button')
   b.textContent=label;b.onclick=action;row.append(b)
  }
  if(e.failed){
   if(e.changes)button('比對最新版本',async()=>{
    try{await onDraft(e);panel.close()}catch(err){state.textContent=err.message}
   })
   else button('重新投稿',async()=>{
    try{await enqueue(e.s,undefined,e)}catch(err){state.textContent=err.message}
   })
   button('移除草稿',()=>{if(confirm('移除此頁的草稿？已送達的投稿不會撤回。'))forget(e)})
  }
  section.append(row)
 }
}
async function forget(e){
 entries.delete(e.job);draw()
}
export async function enqueue(s,changes,previous){
 if(inQueue(s.id))throw Error('這個景點已經在排隊。')
 const e={profile:previous?.profile||profileKey(),job:crypto.randomUUID(),s,changes,attempts:0}
 if(!navigator.onLine)throw Error('目前離線，請保持此頁開啟，連線後再送出。')
 entries.set(e.job,e)
 if(previous)await forget(previous)
 draw()
 pump()
}
let timer
function pump(){
 clearTimeout(timer)
 if(!endpoint||!navigator.onLine)return
 let uploads=0,checks=[...active].filter(k=>entries.get(k)?.accepted).length
 for(const e of entries.values()){
  if(e.failed||active.has(e.job)||e.due>Date.now())continue
  if(e.accepted?++checks>4:++uploads>1)continue
  if(!e.accepted&&[...active].some(k=>entries.get(k)&&!entries.get(k).accepted))continue
  active.add(e.job);processEntry(e)
 }
 if([...entries.values()].some(e=>!e.failed))timer=setTimeout(pump,1500)
}
async function processEntry(e){
 try{
  const row=e.accepted?await checkJob(e.job,e.s.id):await submit(e.s,e.changes,e.job,e.profile)
  if(row){
   await onPublished(row,e)
   await forget(e)
   return
  }
  if(!e.accepted){
   e.accepted=true;e.attempts=0;e.error=''
  }
  e.error='';e.due=Date.now()+3000
 }catch(err){
  const code=err.status
  e.attempts++
  if(code===401||code===409||code===403||code===400||code===404||code===507||code===413||code===422||e.attempts>=6&&!e.accepted){
   e.failed=true
   e.error=(code===409?'已有不同版本，未覆蓋其他人的修改。':err.message)+' 草稿僅保留在此頁。'
  }else{
   const delay=(code===429?65000:Math.min(60000,2000*2**Math.min(5,e.attempts)))+Math.random()*2000
   e.due=Date.now()+delay
   e.error=e.accepted?'等待伺服器回覆，將自動確認。':'尚未送達，將自動重試。'
  }
 }finally{active.delete(e.job);draw()}
}
export async function initQueue(published,draft){
 onPublished=published;onDraft=draft
 if(!opened){
  opened=true
  window.addEventListener('online',pump)
 }
 draw();pump()
}
