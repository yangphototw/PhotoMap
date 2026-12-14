import {sessionToken} from './preferences.js'
import {endpoint} from './community.js'
import {adjust} from './position.js'
import {postUrl} from './instagram.js'
import './moderation.css'

async function api(data,path='/admin'){
 const token=sessionToken()
 const res=await fetch(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(15000)})
 if(data.op==='preview'&&res.ok)return res.blob()
 const body=await res.json()
 if(!res.ok)throw Error(body.error||'請稍後再試')
 return body
}
function panel(title){
 const d=document.createElement('dialog')
 d.className='review'
 d.innerHTML='<header><b></b><button aria-label="關閉">×</button></header><section></section>'
 d.querySelector('b').textContent=title
 d.querySelector('button').onclick=()=>d.close()
 d.onclose=()=>d.remove()
 document.body.append(d)
 d.showModal()
 return d.querySelector('section')
}
function add(parent,tag,text,click){
 const el=document.createElement(tag)
 el.textContent=text
 if(click)el.onclick=click
 parent.append(el)
 return el
}
function location(box,s,apply){
 const label=add(box,'small','')
 add(box,'button','調整位置與拍攝方向',()=>adjust([s.lat,s.lng],s.heading,(p,heading)=>{
  label.textContent=p.lat.toFixed(6)+', '+p.lng.toFixed(6)+'　'+(heading??'—')+'°'
  apply({lat:p.lat,lng:p.lng,heading})
 }))
}
export function reportSpot(s){
 const box=panel('檢舉或建議修正')
 add(box,'h3',s.title)
 const reason=add(box,'select','')
 for(const r of ['位置錯誤','照片不符','重複投稿','垃圾廣告','侵權','不當內容','隱私或敏感地點','其他'])reason.add(new Option(r))
 const note=add(box,'textarea','')
 note.placeholder='補充說明（選填，請勿提供個資）'
 note.maxLength=300
 let suggestion
 location(box,s,p=>suggestion=p)
 add(box,'p','座標建議為選填。僅供管理員審查，不會自動下架。')
 const status=add(box,'output','')
 const send=add(box,'button','送出檢舉',async()=>{
  send.disabled=true
  try{
   await api({id:s.id,reason:reason.value,note:note.value,suggestion},'/report')
   box.replaceChildren();add(box,'p','已收到，謝謝你協助維護地圖。')
  }catch(e){status.textContent=e.message;send.disabled=false}
 })
 send.className='primary'
}
const labels={hide:'下架',restore:'恢復',block:'暫停投稿 7 天',unblock:'解除停權',trust:'設為可信攝影師',normal:'恢復一般額度',resolve:'結案並清除檢舉',correct:'儲存修正',pause:'緊急暫停投稿與編輯',resume:'重新開放投稿'}
export function dashboard(){
 const box=panel('社群管理')
 let filter='all',offset=0,busy=false
 const selected=new Set()
 async function refresh(action){
  if(busy)return
  if(action&&!confirm('確定要「'+labels[action.op]+'」'+(action.ids?' '+action.ids.length+' 筆':'')+'？'))return
  busy=true;box.inert=true
  try{
   if(action)await api(action)
   const d=await api({filter,offset})
   selected.clear()
   box.replaceChildren()
   box.closest('dialog').scrollTop=0
   add(box,'p','今日投稿 '+d.today+'　檢舉 '+d.reports+'　待查 '+d.flags+'　下架 '+d.hidden+'　停權 '+d.blocked)
   const op=d.paused?'resume':'pause'
   add(box,'button',labels[op],()=>refresh({op}))
   const nav=add(box,'div','')
   for(const [key,name] of Object.entries({all:'全部',reports:'檢舉',flags:'待查',hidden:'下架',blocked:'停權'})){
    add(nav,'button',name,()=>{filter=key;offset=0;refresh()}).disabled=filter===key
   }
   const batch=add(box,'button','下架勾選作品',()=>refresh({op:'hide',ids:[...selected]}))
   batch.disabled=true
   for(const s of d.rows){
    const row=add(box,'section',''),id=s.id
    if(!s.hidden){
     const check=add(row,'input','');check.type='checkbox'
     check.onchange=()=>{if(check.checked)selected.add(id);else selected.delete(id);batch.disabled=!selected.size}
    }
    add(row,'strong',(s.hidden?'已下架 · ':'')+s.title+' ／ '+s.author)
    add(row,'small',id+' · '+(s.code||'舊投稿')+' · '+s.lat+', '+s.lng+'　'+(s.heading??'—')+'°')
    if(s.photos?.length){
     const gallery=add(row,'div','')
     const load=add(row,'button','查看作品（'+s.photos.length+' 張）',async()=>{
      load.disabled=true
      try{
       for(const mid of s.photos){
        const blob=await api({op:'preview',id:mid})
        if(!row.isConnected)break
        const img=add(gallery,'img','')
        img.onload=img.onerror=()=>URL.revokeObjectURL(img.src)
        img.src=URL.createObjectURL(blob)
       }
       load.remove()
      }catch{gallery.replaceChildren();load.disabled=false;load.textContent='重試載入作品'}
     })
    }
    if(postUrl(s.post)){
     const a=add(row,'a','在 IG 查看 ↗');a.href=postUrl(s.post);a.target='_blank';a.rel='noopener noreferrer'
    }
    if(s.n||s.flag)add(row,'p',[s.flag,s.n+' 次檢舉（登入會員 '+s.members+'）'].filter(Boolean).join(' · '))
    const point={lat:s.lat,lng:s.lng,heading:s.heading}
    for(const r of s.reasons){
     const p=JSON.parse(r.point)
     add(row,'p',r.reason+' '+r.note+(p?'　建議 '+p.lat+', '+p.lng:''))
     if(p)add(row,'button','查看建議機位',()=>adjust([p.lat,p.lng],p.heading,null))
    }
    function action(op){add(row,'button',labels[op],()=>refresh({op,id}))}
    action(s.hidden?'restore':'hide')
    if(s.n||s.flag)action('resolve')
    const more=add(row,'details','')
    add(more,'summary','修正景點與管理投稿者')
    const title=add(more,'input','');title.value=s.title;title.maxLength=60
    const group=add(more,'input','');group.placeholder='合併至主投稿編號（留白不變）'
    location(more,s,p=>Object.assign(point,p))
    add(more,'button',labels.correct,()=>refresh({op:'correct',id,version:s.version,title:title.value,placeId:group.value.trim(),...point}))
    if(s.code){
     if(s.code.startsWith('g'))add(more,'small','訪客停權會影響共用此網路的訪客。')
     else add(more,'button',labels[s.trusted?'normal':'trust'],()=>refresh({op:s.trusted?'normal':'trust',id}))
     add(more,'button',labels[s.until>Date.now()?'unblock':'block'],()=>refresh({op:s.until>Date.now()?'unblock':'block',id}))
    }
   }
   if(offset)add(box,'button','上一頁',()=>{offset-=20;refresh()})
   if(d.more)add(box,'button','下一頁',()=>{offset+=20;refresh()})
   add(box,'h3','最近操作')
   for(const log of d.logs)add(box,'small',new Date(log.stamp).toLocaleString('zh-TW')+' '+labels[log.op]+' '+log.spot)
  }catch(e){alert(e.message)}
  finally{busy=false;box.inert=false}
 }
 add(box,'p','讀取中…')
 refresh()
}
