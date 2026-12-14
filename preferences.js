import './preferences.css'
import {handle} from './instagram.js'
import {accountSettings} from './ig-settings.js'

const storageKey='photomap.preferences.v1'
const idPattern=/^(?:gh[1-9]\d{0,14}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/
const inApp=/Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent)
const status=document.querySelector('#storage')
const badge=document.querySelector('#storage span')
const loginGroup=document.querySelector('#googleLogin')
const headerTarget=document.querySelector('#googleHeader')
const fallback=document.querySelector('#loginFallback')
const panel=document.querySelector('#account')
const banner=document.querySelector('#reminder')
const $=s=>panel.querySelector(s)
function hideMonitor(){
 $('#monitorStats').hidden=true
 $('#monitorStats').textContent=''
}
panel.addEventListener('close',hideMonitor)
$('#monitor').onclick=async()=>{
 const session=state.session,box=$('#monitorStats')
 box.hidden=false;box.textContent='讀取中…'
 try{
  const m=await request('/monitor',{},session)
  if(session!==state.session||box.hidden)return
  const {completed=0,failed=0,retries=0,mediaReads=0}=m
  const rate=failed?100*failed/(completed+failed):0
  box.textContent=[
   '容量（含預留） '+(m.bytes/1e9).toFixed(3)+' / '+m.cap/1e9+' GB · '+m.files+' 張',
   '即時連線 '+m.viewers+' · 圖片回源 '+mediaReads+' 次',
   '排隊中 '+Math.max(0,m.waiting-m.active)+' · 處理中 '+m.active+' · 暫存 '+(m.staged/1e6).toFixed(1)+' MB',
   '累計完成 '+completed+' · 重試 '+retries+' · 失敗 '+failed+'（'+rate.toFixed(1)+'%）',
   new Date().toLocaleTimeString('zh-TW')+' 更新 · 再點一次重新整理'
  ].join('\n')
 }catch{box.textContent='無法取得監控資料，請確認管理員登入狀態。'}
}
const empty=()=>({rows:{},session:'',expired:false,prompted:false})
let durable=true,working=false,problem=false,url='',client='',changed=()=>{},known=()=>[],timer
function load(){
 try{
  const state=JSON.parse(localStorage.getItem(storageKey)||'null')
  if(state?.rows)return state
  const initial=empty()
  for(const [id,v] of Object.entries(JSON.parse(localStorage.getItem('choices')||'{}')||{})){
   if(idPattern.test(id)&&[1,-1].includes(v))initial.rows[id]=[v,1,true]
  }
  return initial
 }catch{durable=false;return empty()}
}
let state=load()
export const sessionToken=()=>state.expired?'':state.session
export const myPortfolio=()=>request('/portfolio',{},sessionToken())
export const profileKey=()=> 'photomap.instagram.'+(state.session?.split('.')[0]||'guest')
function migrateAccount(){
 state.ig??={}
 try{
  const old=handle(localStorage.getItem(profileKey()))
  if(old&&!state.ig['*'])state.ig['*']=[old,1,true]
 }catch{}
}
migrateAccount()
const pendingIG=()=>Object.values(state.ig||{}).some(r=>r[2])
export function accounts(){
 const data=state.ig||{}
 const names=Object.keys(data).filter(k=>k.startsWith('@')&&data[k][0]===1&&handle(k)).map(k=>handle(k)).sort()
 const value=data['*']?.[0]||''
 const preferred=handle(value)&&(!value.startsWith('@')||names.includes(handle(value)))?value:''
 return {names,preferred}
}
export function changeIG(changes){
 state.ig??={}
 for(const [k,v] of Object.entries(changes))state.ig[k]=[v,Math.max(Date.now(),(state.ig[k]?.[1]||0)+1),true]
 persist();updateStorage();schedule()
}
const renderAccounts=accountSettings(accounts,changeIG)
export const choices={}
function rebuild(){
 for(const id of Object.keys(choices))delete choices[id]
 for(const [id,[v]] of Object.entries(state.rows))if(v)choices[id]=v
}
rebuild()
function persist(){
 try{
  localStorage.setItem(storageKey,JSON.stringify(state))
  localStorage.removeItem('choices')
  if(state.ig?.['*'])localStorage.removeItem(profileKey())
  durable=true
 }catch{durable=false}
}
persist()
function message(){
 if(!durable)return '無法儲存'
 if(state.expired)return '請重新登入'
 if(!state.session)return '本機保存'
 if(!navigator.onLine)return '離線暫存'
 if(problem||!client||!url)return '等待同步'
 if(working||pendingIG()||Object.values(state.rows).some(r=>r[2]))return '同步中'
 return '已同步'
}
export function updateStorage(){
 document.querySelector('#modal[open] .ig-entry')?.dispatchEvent(new Event('accounts-changed'))
 const msg=message()
 loginGroup.hidden=!!state.session&&!state.expired
 status.title=msg+' · 管理紀錄'
 status.setAttribute('aria-label',status.title)
 badge.textContent=msg
 status.dataset.state=msg==='已同步'?'ok':['無法儲存','請重新登入','等待同步'].includes(msg)?'alert':'local'
 if(!panel.open)return
 renderAccounts()
 const ids=new Set(known().map(x=>x.id))
 const entries=Object.entries(choices)
 const missing=entries.filter(([id])=>!ids.has(id)).length
 $('#recordCount').textContent=`想去 ${entries.filter(([,v])=>v===1).length}　略過 ${entries.filter(([,v])=>v===-1).length}`
 $('#missing').textContent=missing?`有 ${missing} 筆景點尚未載入、已下架或僅存在其他裝置。選擇仍保留。`:''
 $('#storageState').textContent=msg
 $('#saveInfo').textContent=!durable?'瀏覽器拒絕儲存或空間不足，關閉頁面後可能遺失。':
 state.session?state.expired?'登入已到期，請用相同帳號登入以補傳紀錄。':msg==='已同步'?'想去、略過和 IG 帳號設定已私密同步，照片不會重傳。':'變更已留在這台裝置，連線恢復後會自動重試。':
 '這些紀錄保存在目前瀏覽器。換裝置、使用無痕模式或清除網站資料後，可能看不到。'
 $('#googleInfo').textContent=inApp?'內建瀏覽器的紀錄與 Safari、Chrome 分開。請在系統瀏覽器開啟，原有紀錄不會自動移轉。':
 !client?'Google 同步尚未啟用或暫時無法連線，仍可在本機使用。':
 '登入後合併本機收藏和 IG 帳號設定，衝突時保留較新的選擇。照片與編輯權限不會移轉。'
 $('#signIn').hidden=!!state.session&&!state.expired
 $('#syncNow').hidden=!state.session||state.expired
 $('#signOut').hidden=!state.session
 $('#myPortfolio').hidden=!sessionToken()
 $('#monitor').hidden=!state.session||!state.admin||state.expired
 $('#moderate').hidden=$('#monitor').hidden
 if($('#monitor').hidden)hideMonitor()
 $('#syncNow').disabled=working
 $('#signOut').disabled=working
 $('#export').disabled=!entries.length
}
function showPrompt(){
 if(state.prompted||state.session||Object.values(choices).filter(v=>v===1).length!==3)return
 state.prompted=true
 banner.hidden=false
 banner.querySelector('p').textContent=!durable?'此瀏覽器無法保存，關閉前請確認儲存設定。':
 inApp?'內建瀏覽器的紀錄與其他瀏覽器分開。':
 client?'用 Google 登入即可在其他裝置接續收藏。':'想去和略過已存於此瀏覽器。清除網站資料會移除紀錄。'
 banner.querySelector('button').textContent=client&&!inApp?'Google 登入':'儲存說明'
}
function write(id,value){
 if(!idPattern.test(id))return
 const stamp=Math.max(Date.now(),(state.rows[id]?.[1]||0)+1)
 state.rows[id]=[value||0,stamp,true]
 if(value)choices[id]=value
 else delete choices[id]
}
export function selectChoice(id,value){
 write(id,value)
 if(value===1)showPrompt()
 persist();updateStorage();schedule()
}
export function resetChoices(ids){
 for(const id of ids)if(choices[id])write(id,0)
 persist();updateStorage();schedule()
}
function schedule(){
 clearTimeout(timer)
 if(state.session&&!state.expired)timer=setTimeout(sync,250)
}
async function request(path,body,session=''){
 const res=await fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',
  ...(session?{Authorization:'Bearer '+session}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Object.assign(Error('無法同步'),{status:res.status})
 return res.json()
}
async function sync(){
 if(working||!state.session||state.expired||!navigator.onLine||!url||!client){updateStorage();return}
 const session=state.session
 working=true;problem=false;updateStorage()
 const batch=Object.entries(state.rows).filter(([,r])=>r[2]).slice(0,300).map(([id,[v,t]])=>[id,v,t])
 try{
  const ig=Object.entries(state.ig||{}).filter(([,v])=>v[2]).slice(0,100).map(([k,[v,t]])=>[k,v,t])
  const {rows,ig:remote}=await request('/preferences',{changes:batch,ig},session)
  if(session!==state.session)return
  if(remote){
   const sentIG=new Map(ig.map(([k,,t])=>[k,t]))
   state.ig??={}
   for(const [k,v,t] of remote){
    const current=state.ig[k]
    if(current?.[2]&&current[1]!==sentIG.get(k))continue
    state.ig[k]=[v,t,false]
   }
  }else if(ig.length)problem=true
  const sent=new Map(batch.map(([id,,t])=>[id,t]))
  let redraw=false
  for(const [id,v,t] of rows){
   const local=state.rows[id]
   if(local?.[2]&&local[1]!==sent.get(id))continue
   if((local?.[0]||0)!==v)redraw=true
   state.rows[id]=[v,t,false]
  }
  persist()
  if(redraw){rebuild();changed(false)}
 }catch(err){
  if(session!==state.session)return
  problem=true
  if(err.status===401){state.expired=true;persist();updateStorage();googleButton()}
 }finally{
  working=false;updateStorage()
  if(!problem&&(pendingIG()||Object.values(state.rows).some(r=>r[2])))schedule()
 }
}
async function login({credential}){
 function failed(message){
  if(!panel.open){panel.showModal();updateStorage();googleButton()}
  $('#accountError').textContent=message
 }
 $('#accountError').textContent=''
 try{
  const {session,admin=false}=await request('/login',{credential})
  if(state.session&&state.session.split('.')[0]!==session.split('.')[0]){
   await request('/logout',{},session).catch(()=>{})
   failed('請使用原帳號，或先登出並清除此裝置的同步紀錄。')
   return
  }
  if(!state.session)try{localStorage.removeItem(profileKey())}catch{}
  state.admin=admin;state.session=session;state.expired=false;state.prompted=true
  migrateAccount()
  $('#addIG input').value=''
  banner.hidden=true;persist();changed(true);await sync()
 }catch{failed('登入未完成，請重試。本機選擇仍會保留。')}
}
let loadingGoogle=false,initialized=''
function googleButton(){
 const target=$('#googleButton')
 if(!client||inApp||loginGroup.hidden||loadingGoogle)return
 const render=()=>{
  loadingGoogle=false
  if(loginGroup.hidden)return
  const google=window.google?.accounts?.id
  if(!google)return
  if(initialized!==client){
   google.initialize({client_id:client,callback:login,auto_select:false})
   initialized=client
   headerTarget.replaceChildren()
   target.replaceChildren()
  }
  const options={theme:'outline',size:'large',shape:'pill',locale:'zh_TW'}
  if(!headerTarget.childElementCount){
   google.renderButton(headerTarget,{...options,text:'signin',width:100})
   fallback.hidden=!!headerTarget.childElementCount
  }
  if(panel.open&&!target.childElementCount)google.renderButton(target,options)
 }
 if(window.google?.accounts?.id)return render()
 loadingGoogle=true
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 script.onload=render
 script.onerror=()=>{loadingGoogle=false;$('#accountError').textContent='無法載入 Google 登入，請確認網路或改用系統瀏覽器。'}
 document.head.append(script)
}
fallback.onclick=()=>status.click()
status.onclick=()=>{
 banner.hidden=true
 $('#accountError').textContent=''
 panel.showModal();updateStorage();googleButton()
}
panel.querySelector('.close').onclick=()=>panel.close()
$('#syncNow').onclick=sync
$('#signOut').onclick=async()=>{
 if(working)return
 const pending=pendingIG()||Object.values(state.rows).some(r=>r[2])
 if(!confirm(pending?'尚有未同步的變更。登出會捨棄未同步的紀錄，確定嗎？':'登出會移除此裝置的同步紀錄，雲端紀錄仍保留。確定嗎？'))return
 const session=state.session
 state={...empty(),prompted:true}
 $('#addIG input').value=''
 $('#igSettings').open=false
 persist();rebuild();changed(true);updateStorage();googleButton()
 window.google?.accounts?.id.disableAutoSelect()
 await request('/logout',{},session).catch(()=>{})
}
banner.querySelector('button').onclick=()=>status.click()
banner.querySelector('button:last-child').onclick=()=>{banner.hidden=true}
export function initStorage(onChange,items){
 changed=onChange;known=items
 updateStorage()
 window.addEventListener('storage',e=>{
  if(e.key!==storageKey&&e.key!==null)return
  const next=load(),different=next.session!==state.session
  state=next;if(different)$('#addIG input').value='';rebuild();updateStorage();changed(different)
  if(different)googleButton()
 })
 window.addEventListener('online',sync)
 window.addEventListener('offline',updateStorage)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
 setInterval(()=>{if(!document.hidden)sync()},60000)
}
export function configureStorage(base,googleId){
 url=base;client=googleId||''
 if(state.session&&!client)problem=true
 updateStorage()
 googleButton()
 sync()
}

const backup=document.createElement('div')
backup.className='row backup'
backup.innerHTML='<button id="export">匯出紀錄</button><button id="import">匯入紀錄</button><input type="file" accept=".json,application/json" hidden><small>備份僅含景點編號和選擇，不含照片或登入資訊。請妥善保管。</small>'
$('#accountError').before(backup)
$('#export').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify({photomap:1,choices})],{type:'application/json'}))
 a.download='PhotoMap-'+new Date().toISOString().slice(0,10)+'.json'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('#import').onclick=()=>backup.querySelector('input').click()
backup.querySelector('input').onchange=async e=>{
 const file=e.target.files[0]
 e.target.value=''
 if(!file)return
 try{
  if(file.size>1000000)throw Error()
  const data=JSON.parse(await file.text())
  const records=Object.entries(data.choices)
  if(data.photomap!==1||records.length>5000||!records.every(([id,v])=>idPattern.test(id)&&[1,-1].includes(v)))throw Error()
  const additions=records.filter(([id])=>!choices[id])
  if(!additions.length){$('#accountError').textContent='沒有需要匯入的新紀錄。';return}
  if(!confirm('匯入 '+additions.length+' 筆選擇？已經選過的景點會保留原設定。'+(state.session?'匯入後將同步到目前帳號。':'')))return
  for(const [id,v] of additions)write(id,v)
  persist();updateStorage();changed(true);schedule()
  $('#accountError').textContent='已匯入 '+additions.length+' 筆。'
 }catch{$('#accountError').textContent='無法讀取，請選擇 PhotoMap 匯出的 JSON 檔。'}
}
