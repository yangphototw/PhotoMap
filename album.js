import {timeField,setupTime} from './capture.js'
import {postMarkup,sharingFields,setupSharing} from './exhibition.js'
import {igField,setupIG} from './credit.js'
import {albumPhoto} from './editor.js'
import {adjust,precise,headingText} from './position.js'
import {deviceHash} from './community.js'
import './album.css'

export async function claim(s,dialog){
 const hash=await deviceHash(s.id)
 const cmd=`.\\worker\\claim.ps1 -Id ${s.id} -Hash ${hash}`
 dialog(`<div class="pad"><h2>舊投稿編輯權限</h2><p>這筆投稿建立時尚未發放編輯金鑰。請由照片庫管理員確認作者後，在專案的 PowerShell 執行以下指令，授權這個瀏覽器。</p>
 <code class="claim"></code><p>指令只包含投稿編號與公開驗證碼。授權後請等候同步，再重新開啟景點。</p>
 <button class="primary" id="copyCmd">複製授權指令</button></div>`)
 document.querySelector('.claim').textContent=cmd
 document.querySelector('#copyCmd').onclick=async e=>{
  const btn=e.currentTarget
  try{await navigator.clipboard.writeText(cmd);btn.textContent='已複製'}catch{prompt('複製指令',cmd)}
 }
}

export function editAlbum(s,dialog,show,commit,addNow,draft,library=[]){
 const shots=(s.pics||[s.img]).map((img,i)=>({img,original:i,takenAt:s.shotTimes?.[i]||'',camera:s.cameras?.[i]??(i===0?s.camera:null)}))
 const prior=shots.length
 const fields=draft?.s||s
 if(draft){
  const {order,files,cameras}=draft.changes
  const before=fields.photos||[{id:s.id}]
  const current=s.photos||[{id:s.id}]
  const restored=order.map(i=>i<before.length?shots[current.findIndex(photo=>photo.id===before[i].id)]:{img:files[i-before.length],camera:cameras[i-before.length]}).filter(Boolean)
  restored.forEach((shot,i)=>{if(fields.shotTimes)shot.takenAt=fields.shotTimes[i]||''})
  shots.splice(0,prior,...restored,...shots.filter(x=>!restored.includes(x)))
 }
 let selected=0,point={lat:fields.lat,lng:fields.lng},heading=fields.heading,busy=false
 dialog(`<form id="album" class="pad">
 <h2>編輯景點</h2><p id="revision" hidden></p>
 <div class="row"><strong id="photoCount"></strong><button type="button" id="addPictures">＋ 新增照片</button></div>
 <input type="file" accept="image/*" multiple hidden id="albumFiles">
 <div class="albumGrid"></div>
 <label class="album-cover">封面<select id="albumCover" aria-label="更換封面照片"></select></label>
 <div class="albumActions"><button type="button" id="cover">設為封面</button><button type="button" id="left">往前移</button><button type="button" id="right">往後移</button><button type="button" id="unadd">取消加入</button></div>
 <label>景點名稱<input name="title" required maxlength="60"></label>
 ${timeField}
 <label>署名<input name="author" maxlength="24" placeholder="匿名攝影師"></label>
 ${igField}
 <details class="more-fields" ${fields.post?'open':''}><summary>IG 貼文與分享設定</summary>${postMarkup(true)}${sharingFields}</details>
 <label>拍攝心得<textarea name="note" rows="3" maxlength="240"></textarea></label>
 <button type="button" id="changeLocation">微調位置與方向</button><small id="pointSummary"></small>
 <small>拍攝時間將公開，可清除。送達前請勿關頁。</small>
 <output role="status"></output>
 <div class="row"><button id="discard" type="button">取消</button><button class="primary" id="saveAlbum">儲存變更</button></div>
 </form>`)
 const form=document.querySelector('#album'),$=sel=>form.querySelector(sel)
 const input=$('#albumFiles'),status=$('output'),save=$('#saveAlbum')
 form.dataset.spot=s.id
 form.dataset.version=s.version||0
 if(draft){
  $('#revision').hidden=false
  $('#revision').textContent='已帶入草稿並保留新版照片。請確認文字、位置及排序。超過 8 張時，請先取消部分新增照片。'
 }
 form.elements.namedItem('author').value=draft?(['我','匿名攝影師'].includes(fields.author)?'':fields.author):fields.alias||''
 const instagram=setupIG(form,fields.instagram||'',fields.collaborators)
 const sharing=setupSharing(form,library,fields,true)
 form.elements.namedItem('title').value=fields.title
 form.elements.namedItem('note').value=fields.note||''
 const showTime=setupTime(form),postShot={takenAt:fields.shotTimes?.[0]||''}
 function refresh(){
  form.classList.toggle('has-cover',!!shots.length)
  showTime(shots[selected]||postShot)
  $('#pointSummary').textContent=precise(point)+'　'+headingText(heading)
  $('#photoCount').textContent=`照片　${shots.length} / 8`
  $('#addPictures').disabled=shots.length>=8||busy
  const grid=$('.albumGrid')
  grid.replaceChildren()
  shots.forEach((shot,i)=>{
   const b=document.createElement('button'),img=new Image()
   b.type='button'
   b.setAttribute('aria-label','第 '+(i+1)+' 張照片')
   b.setAttribute('aria-pressed',selected===i)
   img.src=shot.img
   b.append(img)
   if(i===0||shot.original==null){
    const label=document.createElement('small')
    label.textContent=i===0?'封面':'新增'
    b.append(label)
   }
   b.onclick=()=>{selected=i;refresh()}
   grid.append(b)
  })
  const cover=$('#albumCover')
  cover.parentElement.hidden=shots.length<2
  cover.replaceChildren(...shots.map((_,i)=>new Option('第 '+(i+1)+' 張'+(i===0?'（目前封面）':''),i)))
  cover.disabled=busy
  cover.onchange=()=>{selected=Number(cover.value);move(0)}
  $('#cover').disabled=$('#left').disabled=!selected||busy
  $('.albumActions').hidden=!shots.length
  $('#right').disabled=selected>=shots.length-1||busy
  $('#unadd').hidden=!shots.length||shots[selected].original!=null
  $('#unadd').disabled=busy
  save.disabled=busy||shots.length>8
 }
 function move(to){
  const [item]=shots.splice(selected,1)
  shots.splice(to,0,item);selected=to;refresh()
 }
 $('#cover').onclick=()=>move(0)
 $('#left').onclick=()=>move(selected-1)
 $('#right').onclick=()=>move(selected+1)
 $('#unadd').onclick=()=>{shots.splice(selected,1);selected=Math.max(0,selected-1);refresh()}
 $('#changeLocation').onclick=()=>adjust(point,heading,(p,h)=>{point=p;heading=h;refresh()})
 $('#discard').onclick=()=>show(s)
 $('#addPictures').onclick=()=>input.click()
 input.onchange=async()=>{
  const files=Array.from(input.files)
  input.value=''
  if(!files.length||busy)return
  if(files.length+shots.length>8){status.textContent=`還能新增 ${8-shots.length} 張照片，請重新選取。`;return}
  busy=true;refresh()
  let failed=0
  for(const [i,f] of files.entries()){
   status.textContent=`處理照片 ${i+1} / ${files.length}…`
   try{
    const shot=await albumPhoto(f)
    if(!shots.length&&postShot.takenAt)shot.takenAt=postShot.takenAt
    shots.push(shot);selected=shots.length-1
   }catch{failed++}
   if(!form.isConnected)return
  }
  status.textContent=failed?`${failed} 張讀取失敗，請改用 JPEG、PNG 或 WebP。`:''
  busy=false;refresh()
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  if(busy||shots.length>8)return
  const title=form.elements.namedItem('title').value.trim()
  if(!title){status.textContent='請輸入景點名稱';return}
  const alias=form.elements.namedItem('author')
  const author=alias.disabled?'匿名攝影師':alias.value.trim()||'匿名攝影師'
  const updated={...s,...sharing(),title,author,shotTimes:(shots.length?shots:[postShot]).map(x=>x.takenAt||''),...instagram(),note:form.elements.namedItem('note').value.trim(),heading,lat:point.lat,lng:point.lng}
  if(!shots.length&&!updated.post){status.textContent='請保留 IG 貼文或加入照片。';return}
  const added=shots.filter(x=>x.original==null)
  const order=shots.map(x=>x.original??prior+added.indexOf(x))
  busy=true
  for(const el of form.elements)el.disabled=true
  status.textContent='正在儲存…'
  try{
   const row=await commit(updated,shots,{files:added.map(x=>x.img),cameras:added.map(x=>x.camera),order})
   if(form.isConnected&&form.closest('dialog').open){
    if(row)show(row,selected)
    else form.closest('dialog').close()
   }
  }catch(err){
   busy=false
   for(const el of form.elements)el.disabled=false
   form.dispatchEvent(new Event('postchange'))
   status.textContent=err.message||'儲存失敗，請稍後重試'
   refresh()
  }
 }
 refresh()
 if(addNow)input.click()
}
