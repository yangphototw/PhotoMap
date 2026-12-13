import './search.css'
import {traditional} from './themes.js'
import {endpoint} from './community.js'
const norm=s=>s.normalize('NFKC').replaceAll('臺','台').trim()
const valid=([lat,lng])=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180
const pointLabel=p=>p.map(n=>n.toFixed(6)).join(', ')
export function parseLocation(input){
 let s=norm(input)
 try{s=decodeURIComponent(s)}catch{}
 // A Google place pin takes priority over the camera centre after @.
 const lonLat=s.match(/!2d(-?[\d.]+)!3d(-?[\d.]+)/)
 const reversed=lonLat&&[null,lonLat[2],lonLat[1]]
 const match=s.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/)||reversed||
  s.match(/(?:^|[?&](?:q|query|ll|destination)=|\/(?:place|search)\/|@)\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*|\s+|\+)(-?\d+(?:\.\d+)?)/i)
 if(!match)return null
 const p=[Number(match[1]),Number(match[2])]
 if(valid(p))return p
 if(valid(p.reverse()))return p
 return null
}
export function addressTerms(input){
 const clean=norm(input).replace(/^\d{3,6}\s*(?=[\u3400-\u9fff])/,'').replace(/^台灣(?=\s|.{2,3}[市縣])\s*/,'')
  .replace(/(\d+)段/g,(m,n)=>Number(n)<=9?'〇一二三四五六七八九'[Number(n)]+'段':m)
  .replace(/(\d+(?:[-之]\d+)?)號(?:之\d+)?(?:\s*[\d一二三四五六七八九十]+(?:樓|F).*|.*)$/i,' $1')
 const addr=clean.replace(/台(?=北市|中市|南市|東縣|灣大道)/g,'臺')
  .replace(/^(\S{2,3}?[縣市])(?=\S)/,'$1 ')
  .replace(/(^|\s)(\S{1,4}?[區鄉鎮])(?=\S)/,'$1$2 ')
  .replace(/([路街段巷弄])(?=\d)/g,'$1 ').replace(/\s+/g,' ').trim()
 const broad=addr.replace(/\s*\d+([-之]\d+)?$/,'').replace(/(?:\s*\d+[巷弄])+\s*$/,'')
 const variants=[addr,clean]
 if(/\d+號/.test(norm(input)))variants.splice(1,0,addr.replace(/(^|\s)\S{1,4}[區鄉鎮]\s/,' '),broad)
 return [...new Set(variants.map(x=>x.trim()).filter(Boolean))].slice(0,4)
}
async function search(input,map,signal,live){
 let s=norm(input)
 const short=s.match(/^https:\/\/maps\.app\.goo\.gl\/([A-Za-z0-9_-]{5,80})(?:[?#/]|$)/i)
 if(short&&endpoint){
  const r=await fetch(endpoint+'/maps-link?code='+short[1],{signal})
  if(!r.ok)throw Error('短網址無法解析，請改貼 Google 地圖的完整網址或地名。')
  s=(await r.json()).url
 }
 const point=parseLocation(s)
 if(point)return [{point,approx:s.includes('/@')&&!s.includes('!3d'),title:'指定位置',detail:pointLabel(point),direct:true}]
 if(/^https?:/i.test(s)){
  const u=new URL(s)
  const name=u.searchParams.get('query')||u.searchParams.get('q')||u.pathname.match(/\/(?:place|search)\/([^/]+)/)?.[1]
  if(!name)throw Error('這個網址沒有地點，請輸入路名或附近地標。')
  s=decodeURIComponent(name).replaceAll('+',' ')
 }
 const {lat,lng}=map.getCenter()
 const number=norm(s).match(/(\d+(?:[-之]\d+)?)號/)?.[1]
 const results=[]
 for(const q of addressTerms(s).slice(0,live?1:4)){
  const params=new URLSearchParams({lang:'default',limit:10,lat,lon:lng,q})
  const r=await fetch('https://photon.komoot.io/api/?'+params,{signal})
  if(!r.ok)throw Error('地址服務暫時忙碌，請稍後再試。')
  for(const f of (await r.json()).features||[]){
   const [x,y]=f.geometry.coordinates,p=f.properties,point=[y,x]
   if(!valid(point))continue
   const house=String(p.housenumber||'').replace(/號$/,'')
   const sameStreet=p.street&&norm(s).replace(/(\d+)段/g,(m,n)=>Number(n)<=9?'〇一二三四五六七八九'[Number(n)]+'段':m).includes(norm(p.street))
   const city=norm(s).replace(/^\d{3,6}\s*/,'').match(/^(.{2,3}?[市縣])/u)?.[1]
   const matchesCity=!city||[p.city,p.state,p.district].some(v=>v&&norm(v)===city)
   const exact=number&&house===number&&sameStreet&&matchesCity
   const street=[p.street,house?house+(p.countrycode==='TW'?'號':''):''].filter(Boolean).join('')
   const localName=value=>p.countrycode==='TW'?value:traditional(value)
   const title=localName(p.name||street||p.city||p.state||'')
   if(!title)continue
   const detail=[...new Set([p.countrycode!=='TW'?p.country:'',p.state,p.city,p.district,/^\d+$/.test(p.locality)?null:p.locality,street])].filter(v=>v&&v!==title).join(' · ')
   const approx=!matchesCity||!!number&&!exact
   const label=localName(detail)||pointLabel(point)
   if(!results.some(v=>v.title===title&&v.detail===label))results.push({title,detail:label,point,approx,exact,rank:(exact?10:0)+(sameStreet?2:0)+(exact&&!p.name?3:0)})
  }
  if(results.length&&(!number||results.some(v=>v.exact)))break
 }
 if(!results.length)throw Error('找不到地點，請加上縣市、試試附近地標或貼上 Google 地圖連結。')
 return results.sort((a,b)=>b.rank-a.rank).slice(0,6)
}
export function locationSearch(input,anchor,map,pick,local=()=>[]){
 const box=document.createElement('div')
 box.className='location-results';box.hidden=true;box.setAttribute('aria-live','polite')
 anchor.append(box)
 box.id=(input.id||anchor.id)+'-suggestions'
 box.setAttribute('role','listbox')
 box.setAttribute('aria-label','地點建議')
 input.autocomplete='off'
 input.enterKeyHint='search'
 input.setAttribute('role','combobox')
 input.setAttribute('aria-autocomplete','list')
 input.setAttribute('aria-controls',box.id)
 input.setAttribute('aria-expanded','false')
 let request,delay,composing=false,active=-1,inFlight
 const cache=new Map()
 function cancel(){
  clearTimeout(delay);request?.abort();request=null;inFlight=null
 }
 function close(){
  cancel();box.hidden=true;box.replaceChildren()
  active=-1;input.removeAttribute('aria-activedescendant')
  input.setAttribute('aria-expanded','false')
 }
 function display(items,message){
  box.replaceChildren();box.hidden=false
  input.setAttribute('aria-expanded','true')
  active=-1;input.removeAttribute('aria-activedescendant')
  box.scrollTop=0
  if(message){
   const msg=document.createElement('p');msg.textContent=message;box.append(msg)
  }
  for(const [i,item] of items.entries()){
   const button=document.createElement('button')
   button.type='button'
   button.id=box.id+'-'+i;button.tabIndex=-1
   button.setAttribute('role','option')
   button.setAttribute('aria-selected','false')
   button.onmousedown=e=>e.preventDefault()
   const name=document.createElement('strong'),label=document.createElement('small')
   name.textContent=item.title;label.textContent=(item.approx?'附近位置 · ':'')+item.detail
   button.append(name,label)
   button.onclick=()=>{close();input.blur();pick(item)}
   box.append(button)
  }
 }
 async function run(live=false){
  if(composing)return
  const text=input.value.trim()
  if(!live&&inFlight?.text===text&&!parseLocation(text)){
   inFlight.retry=true
   return
  }
  cancel()
  if(!text){display([],'請輸入地址、地標、座標或 Google 地圖連結。');return}
  const here=local()
  if(anchor.id==='search'&&text.startsWith('@')){
   display(here,here.length?'攝影師的景點':'目前找不到符合的攝影師')
   return
  }
  const center=map.getCenter()
  const key=[text,center.lat.toFixed(2),center.lng.toFixed(2)].join('|')
  const controller=request=new AbortController()
  const current=inFlight={text,retry:false}
  const timer=setTimeout(()=>controller.abort('timeout'),11000)
  if(!live)display(here,'搜尋地址與地標中…')
  try{
   const cached=cache.get(key)
   const reuse=cached&&(live||cached.some(item=>!item.approx))
   const items=reuse?cached:await search(text,map,controller.signal,live)
   if(request!==controller||controller.signal.aborted||text!==input.value.trim())return
   if(items[0].direct&&!live){close();input.blur();pick(items[0]);return}
   if(cache.size>=25)cache.delete(cache.keys().next().value)
   cache.set(key,items)
   display([...here,...items].slice(0,7),items.every(x=>x.approx)?'未確認完整地址，請核對地名並微調位置。':live?'建議地點':'選擇位置')
  }catch(e){
   if(request!==controller)return
   if(live){
    if(!here.length)display([],'試試補上縣市，或按搜尋查看更多結果。')
   }else display(here,controller.signal.aborted?'搜尋逾時，請再試一次。':e instanceof TypeError?'暫時無法連線，請稍後重試。':e.message)
  }finally{
   clearTimeout(timer)
   if(inFlight===current){
    inFlight=null
    if(live&&current.retry&&!cache.get(key)?.some(item=>!item.approx))run()
   }
  }
 }
 function suggest(e){
  close()
  const text=input.value.trim()
  if(composing||e?.isComposing||!text)return
  const here=local()
  if(here.length)display(here,'拾景景點')
  if(text.length<2||(/^https?:|^[\d\s.,，+-]+$/i.test(text)&&!parseLocation(text)))return
  delay=setTimeout(()=>run(true),360)
 }
 input.addEventListener('compositionstart',()=>{composing=true;close()})
 input.addEventListener('compositionend',()=>{composing=false;suggest()})
 input.addEventListener('input',suggest)
 input.addEventListener('keydown',e=>{
  if(composing||e.isComposing||e.keyCode===229)return
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return}
  if(e.key==='Tab'){close();return}
  const buttons=[...box.querySelectorAll('button')]
  if(e.key==='Enter'){
   e.preventDefault()
   if(buttons[active])buttons[active].click()
   else if(input.form?.id==='search')input.form.requestSubmit()
   else run()
  }
  if(buttons.length&&(e.key==='ArrowDown'||e.key==='ArrowUp')){
   e.preventDefault()
   cancel()
   active=e.key==='ArrowDown'?(active+1)%buttons.length:active<=0?buttons.length-1:active-1
   buttons.forEach((b,i)=>b.setAttribute('aria-selected',String(i===active)))
   input.setAttribute('aria-activedescendant',buttons[active].id)
   buttons[active].scrollIntoView({block:'nearest'})
  }
 })
 const outside=e=>{if(!anchor.contains(e.target))close()}
 document.addEventListener('pointerdown',outside)
 return {run,close,dispose(){close();document.removeEventListener('pointerdown',outside)}}
}
