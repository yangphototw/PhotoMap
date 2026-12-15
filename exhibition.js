import L from 'leaflet'
import {MarkerClusterGroup} from 'leaflet.markercluster'
import {postUrl,postHandle,invalidPost,handle} from './instagram.js'
import {credit,selectedAuthors} from './credit.js'
import {sessionToken,myPortfolio} from './preferences.js'
import {recent,endpoint,connect} from './community.js'
import {base} from './themes.js'
import './exhibition.css'

export function igTile(s){
 const url=s.embedOnly&&postUrl(s.post)
 const focus=s.igFocus
 const attrs=Number.isInteger(focus?.x)&&Number.isInteger(focus?.y)?' data-x="'+focus.x+'" data-y="'+focus.y+'"':''
 return url?'<ig-tile data-post="'+url+'"'+attrs+' aria-hidden="true"></ig-tile>':''
}
const observe=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries){
  clearTimeout(target.timer)
  target.timer=setTimeout(()=>{
   if(!target.isConnected)return
   if(!isIntersecting){target.replaceChildren();return}
   if(target.firstChild)return
   const url=postUrl(target.dataset.post)
   if(!url)return
   const f=document.createElement('iframe')
   f.src=url+'embed/'
   f.title='Instagram 縮圖'
   f.referrerPolicy='no-referrer'
   f.tabIndex=-1
   target.append(f)
   target.resize()
   if(endpoint&&!url.includes('/reel/'))previewData(url).then(({ratio})=>{
    if(target.isConnected&&target.dataset.post===url&&validRatio(ratio)){
     target.ratio=ratio
     target.resize()
    }
   }).catch(()=>{})
  },isIntersecting?220:1200)
 }
})
const validRatio=r=>Number.isFinite(r)&&r>=.48&&r<=2
function tileBounds(url,r){
 if(url.includes('/reel/'))return {top:102,height:316}
 if(!validRatio(r))return {top:76,height:180}
 const inset=r>1.25&&r<1.5?(1.5-r)*180:0
 return {top:61+inset,height:360*r-39-inset}
}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n))
const sizes=new ResizeObserver(entries=>entries.forEach(({target})=>target.resize()))
customElements.define('ig-tile',class extends HTMLElement{
 connectedCallback(){observe.observe(this);sizes.observe(this)}
 disconnectedCallback(){clearTimeout(this.timer);observe.unobserve(this);sizes.unobserve(this)}
 resize(){
  const frame=this.firstElementChild
  if(!frame||!this.clientWidth||!this.clientHeight)return
  // The embed is cross-origin. Fit a central photo region in its 360px layout,
  // leaving room for the profile bar, scrollbar and carousel controls.
  const w=this.clientWidth,h=this.clientHeight
  const {top,height}=tileBounds(this.dataset.post,this.ratio)
  const scale=this.scale=Math.max(w/258,h/height)
  const cx=clamp(Number(this.dataset.x)||173,44+w/scale/2,302-w/scale/2)
  const yFocus=Number(this.dataset.y)||top+height/2
  const cy=validRatio(this.ratio)?clamp(yFocus,top+h/scale/2,top+height-h/scale/2):yFocus
  const x=w/2-cx*scale,y=h/2-cy*scale
  frame.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')'
 }
})
export const placeKey=s=>s.placeId||s.id
export function places(rows){
 const groups=new Map()
 for(const s of rows){
  const id=placeKey(s)
  if(!groups.has(id))groups.set(id,[])
  const group=groups.get(id)
  if(s.id===id)group.unshift(s)
  else group.push(s)
 }
 return [...groups.values()]
}
const postInput=`<div class="post-input"><label>Instagram 貼文或 Reel<input name="post" maxlength="1024" placeholder="貼上 instagram.com/p/… 或 /reel/…" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
<small>貼上公開連結，自動預覽並查詢作者。</small><div class="preview"></div></div>`
export function postMarkup(edit=false){
 return edit?postInput:`<section class="source"><div class="source-tabs"><button type="button" aria-pressed="true">上傳照片</button><button type="button" aria-pressed="false">IG 貼文</button></div>${postInput}</section>`
}
export const sharingFields=`<div class="share-options"><label>所屬景點<select name="group"></select></label><small class="place-help">同景點可收錄多位作者的作品，各自保留機位和方向。</small>
<label class="portfolio-choice"><input type="checkbox" name="inPortfolio">加入我的公開作品地圖</label>
<small class="portfolio-help"></small></div>`
// Keep the embed interactive in details. On swipe cards, gestures belong to the card.
const previews=new Map()
function previewData(url){
 const previous=previews.get(url)
 if(previous&&previous.until>Date.now())return previous.request
 const request=fetch(endpoint+'/ig-authors?v=2&post='+encodeURIComponent(url),{
  signal:AbortSignal.timeout(8500),credentials:'omit',referrerPolicy:'origin'
 }).then(r=>r.ok?r.json():{})
 if(previews.size>=100)previews.delete(previews.keys().next().value)
 previews.set(url,{until:Date.now()+300000,request})
 request.catch(()=>previews.delete(url))
 return request
}
const mediaSizes=new ResizeObserver(entries=>entries.forEach(({target})=>target.layout()))
customElements.define('ig-photo',class extends HTMLElement{
 connectedCallback(){mediaSizes.observe(this)}
 disconnectedCallback(){mediaSizes.unobserve(this)}
 layout(){
  const frame=this.querySelector('iframe')
  const w=this.clientWidth,h=this.clientHeight
  if(!frame||!w||!h)return
  const {top,height,focus,edge}=this.bounds
  const scale=Math.max(w/(540-edge*2),h/height)
  const cx=clamp(focus?.x*1.5||270,w/scale/2+edge,540-edge-w/scale/2)
  const cy=clamp(focus?54+(focus.y-54)*1.5:top+height/2,top+h/scale/2,top+height-h/scale/2)
  frame.style.transform='translate('+(w/2-cx*scale)+'px,'+(h/2-cy*scale)+'px) scale('+scale+')'
 }
})
export function displayPost(box,spot,swipe=false){
 const url=postUrl(spot.post)
 box.replaceChildren()
 if(!url)return
 const media=document.createElement('ig-photo')
 const link=document.createElement('a')
 link.className='ig-original'
 link.href=url
 link.target='_blank'
 link.rel='noopener noreferrer'
 link.textContent='IG ↗'
 link.setAttribute('aria-label','在 Instagram 查看原貼文')
 const frame=document.createElement('iframe')
 frame.title='Instagram 貼文'
 frame.src=url+'embed/'
 frame.referrerPolicy='no-referrer'
 frame.allow='fullscreen'
 frame.setAttribute('scrolling','no')
 if(swipe)frame.tabIndex=-1
 function fit(ratio){
  // The public 540px-wide layout has a 54px header. Tall carousels
  // letterbox the first slide; keep the bottom call-to-action outside the crop.
  const known=validRatio(ratio)
  const inset=known&&ratio>1.25&&ratio<1.5?(1.5-ratio)*270:0
  // In swipe mode the viewer cannot use the embedded carousel controls.
  const height=known?540*ratio-inset-5-(swipe?28:0):270
  const fallbackY=spot.igFocus?.y||(url.includes('/reel/')?260:166)
  const top=known?56+inset:54+(fallbackY-54)*1.5-height/2
  media.bounds={top,height,edge:swipe?38:1,focus:swipe?spot.igFocus:null}
  if(swipe&&known){
   media.style.width='min(100%, '+(100*464/height)+'cqh)'
   media.style.height='min(100%, '+(100*height/464)+'cqw)'
  }
  if(!swipe){
   media.style.aspectRatio='538 / '+height
   media.style.setProperty('--fit-width',86*538/height+'dvh')
  }
  media.layout()
 }
 fit()
 media.append(frame,link)
 box.append(media)
 media.layout()
 previewData(url).then(({ratio})=>{
  if(media.isConnected)fit(ratio)
 }).catch(()=>{})
}
function setupCrop(panel,initial){
 panel.classList.add('ig-crop')
 panel.innerHTML='<div class="crop-window" tabindex="0" role="group" aria-label="拖曳照片或用方向鍵調整縮圖"></div><div class="crop-caption"><span>上下拖曳照片調整縮圖</span><button type="button">重設</button><a target="_blank" rel="noopener noreferrer">在 IG 開啟 ↗</a></div>'
 const box=panel.firstElementChild
 let url='',focus,drag,ratio,manual=false
 const center=()=>{
  const {top,height}=tileBounds(url,ratio)
  return Math.round(top+height/2)
 }
 function move(y,x=focus.x){
  const min=url.includes('/reel/')?218:146
  const tile=box.firstElementChild
  const {top,height}=tileBounds(url,ratio)
  const half=box.clientHeight/(tile?.scale||1)/2
  if(validRatio(ratio)&&tile?.scale){
   y=clamp(y,top+half,top+height-half)
   x=clamp(x,44+half,302-half)
  }
  focus={x:validRatio(ratio)?clamp(Math.round(x),130,212):focus.x,y:clamp(Math.round(y),min,540)}
  manual=true
  if(tile){tile.dataset.x=focus.x;tile.dataset.y=focus.y;tile.resize()}
 }
 function reset(){
  focus={x:173,y:center()}
  manual=false
  const tile=box.firstElementChild
  if(tile){tile.dataset.x=173;tile.dataset.y=focus.y;tile.resize()}
 }
 panel.querySelector('button').onclick=reset
 box.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||!box.querySelector('iframe'))return
  box.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,left:e.clientX,start:e.clientY,x:focus.x,y:focus.y,scale:box.firstElementChild.scale}
 }
 box.onpointermove=e=>{
  if(drag?.id===e.pointerId)move(drag.y-(e.clientY-drag.start)/drag.scale,drag.x-(e.clientX-drag.left)/drag.scale)
 }
 box.onlostpointercapture=()=>{drag=null}
 box.onkeydown=e=>{
  const delta={ArrowUp:[0,-5],ArrowDown:[0,5],ArrowLeft:[-5,0],ArrowRight:[5,0]}[e.key]
  if(delta){
   e.preventDefault()
   move(focus.y+delta[1],focus.x+delta[0])
  }
 }
 return {
  change(next){
   panel.hidden=!next
   drag=null
   if(!next){box.replaceChildren();return}
   if(next!==url){
    url=next
    ratio=null
    manual=!!(url===initial.post&&initial.igFocus)
    panel.querySelector('span').textContent='拖曳調整縮圖'
    focus=url===initial.post&&initial.igFocus||{x:173,y:center()}
    panel.querySelector('a').href=url
    box.replaceChildren()
   }
   if(!box.firstChild)box.innerHTML=igTile({embedOnly:true,post:url,igFocus:focus})
  },
  orient(r){
   if(!validRatio(r)||url.includes('/reel/')||!box.firstChild)return
   ratio=r
   box.firstChild.ratio=r
   panel.querySelector('span').textContent=(r>1.02?'直幅':r<.98?'橫幅':'正方形')+' · 拖曳調整縮圖'
   if(!manual&&!drag)reset()
   else box.firstChild.resize()
  },
  value:()=>panel.hidden||!manual?null:focus
 }
}
export function setupSharing(form,library,initial={},edit=false){
 const input=form.elements.namedItem('post'),section=form.querySelector('.post-input')
 const preview=section.querySelector('.preview')
 const account=form.elements.namedItem('instagram')
 const saved=account.value
 const note=account.nextElementSibling
 const originalHint=note.textContent
 const postHelp=section.querySelector('small'),hint=postHelp.textContent
 const suggestions=document.createElement('div')
 suggestions.className='ig-switch post-authors'
 suggestions.hidden=true
 suggestions.setAttribute('role','group')
 suggestions.setAttribute('aria-label','貼文作者')
 account.closest('label').after(suggestions)
 const extra=form.elements.namedItem('collaborators')
 let manual=false,lookup,revision=0,beforeSelection
 function highlight(){
  const chosen=selectedAuthors(form)||[]
  for(const b of suggestions.children)b.setAttribute('aria-pressed',chosen.includes(b.dataset.name))
  if(!suggestions.hidden)note.textContent=chosen.length
   ?'已選 '+chosen.length+' 位，可複選或再次點選取消。'+(chosen.length>1?'下方可更換主要署名。':'')
   :'可複選，第一位為主要署名。'
 }
 function changed(){
  manual=true
  beforeSelection=null
  note.textContent=originalHint
  highlight()
 }
 account.addEventListener('input',changed)
 extra.addEventListener('input',changed)
 function toggleAuthor(name){
  const chosen=selectedAuthors(form)
  if(!chosen){note.textContent='請先修正署名欄位中的帳號。';return}
  const next=chosen.includes(name)?chosen.filter(n=>n!==name):[...chosen,name]
  if(next.length>6){note.textContent='最多可選 6 位作者，請先取消一位。';return}
  const previous=beforeSelection||{main:account.value,team:extra.value,manual}
  account.value=next.length?'@'+next[0]:''
  extra.value=next.slice(1).map(n=>'@'+n).join('、')
  account.dispatchEvent(new Event('input',{bubbles:true}))
  beforeSelection=previous
 }
 async function authors(url,version){
  if(!form.isConnected||!form.closest('dialog')?.open||version!==revision)return
  let names=[]
  try{
   if(!endpoint)await connect()
   if(version!==revision||!form.isConnected||!form.closest('dialog')?.open)return
   if(!endpoint)throw Error('offline')
   const {authors=[],ratio}=await previewData(url)
   if(version===revision)crop.orient(ratio)
   names=[...new Set(authors.map(handle).filter(Boolean))].slice(0,6)
  }catch{}
  if(version!==revision||!form.isConnected||!form.closest('dialog')?.open)return
  if(!names.length){
   if(!manual&&!account.value)note.textContent='未能讀取公開作者，請依下方預覽填入帳號。'
   return
  }
  const preserve=manual||account.dataset.fixed==='yes'||(edit&&!!saved)
  if(!preserve){
   account.value=names.length===1?'@'+names[0]:''
   account.setCustomValidity('')
   account.dispatchEvent(new Event('ig-prefill'))
  }
  if(names.length===1&&!preserve){
   note.textContent='已從公開貼文帶入作者，請確認署名。'
   return
  }
  for(const n of names){
   const b=document.createElement('button')
   b.type='button';b.dataset.name=n;b.textContent='@'+n
   b.onclick=()=>toggleAuthor(n)
   suggestions.append(b)
  }
  suggestions.hidden=false
  highlight()
 }
 if(!edit){
  form.querySelector('#pick').before(preview)
 }
 const crop=setupCrop(preview,initial)
 const check=()=>{
  clearTimeout(lookup)
  const version=++revision
  suggestions.replaceChildren()
  suggestions.hidden=true
  if(beforeSelection){
   account.value=beforeSelection.main
   extra.value=beforeSelection.team
   manual=beforeSelection.manual
   beforeSelection=null
   account.dispatchEvent(new Event('ig-prefill'))
   note.textContent=originalHint
  }
  const url=input.disabled?'':postUrl(input.value)
  crop.change(url)
  input.setCustomValidity(url===null?invalidPost:'')
  postHelp.textContent=url===null?invalidPost:hint
  postHelp.classList.toggle('bad-link',url===null)
  const name=url?postHandle(input.value):''
  if(!manual&&(!edit||!saved)){
   const pinned=account.dataset.fixed==='yes'
   account.value=name&&!pinned?'@'+name:saved
   account.dispatchEvent(new Event('ig-prefill'))
   account.setCustomValidity('')
   note.textContent=pinned?'已帶入預設帳號，可切換本篇署名。':name?'已從貼文網址帶入，請確認是你的帳號。':url?(saved?'網址未含帳號，已帶入上次的 IG，請確認。':'請依預覽輸入作者帳號。可一次貼上「@作者一 和 @作者二」再選主要署名。'):originalHint
  }
  if(url){
   if(!manual&&!account.value)note.textContent='正在讀取公開貼文的作者…'
   lookup=setTimeout(()=>authors(url,version),350)
  }
  form.dispatchEvent(new Event('postchange'))
  if(!edit){
   form.classList.toggle('ig-ready',!!url)
   form.dispatchEvent(new Event('coverchange'))
  }
 }
 input.value=initial.post||''
 input.oninput=check
 check()
 if(!edit){
  const tabs=form.querySelectorAll('.source-tabs button')
  const label=account.closest('.ig-entry'),home=document.createComment('IG')
  label.before(home)
  const mode=ig=>{
   if(ig)section.append(label)
   else home.after(label)
   tabs.forEach((button,i)=>button.setAttribute('aria-pressed',i===Number(ig)))
   section.hidden=input.disabled=!ig
   input.required=ig
   form.querySelector('#pick strong').textContent=ig?'另選封面照片（選填）':'選擇照片'
   form.querySelector('#pick span').textContent=ig?'預設使用首圖，選取多張原照可指定第幾張當封面':'可拖曳至此，最多 6 張組圖'
   if(ig)input.focus()
   check()
  }
  tabs[0].onclick=()=>mode(false)
  tabs[1].onclick=()=>mode(true)
  mode(false)
 }
 const group=form.elements.namedItem('group')
 group.add(new Option('獨立景點',''))
 const root=initial.placeId
 if(root&&root!==initial.id)group.add(new Option('同景點 · '+initial.title,root))
 for(const [s] of places(library.filter(r=>r.community))){
  const id=placeKey(s)
  if(id===initial.id||id===root)continue
  group.add(new Option(s.title+' · '+s.author,id))
 }
 group.value=root&&root!==initial.id?root:''
 const box=form.elements.namedItem('inPortfolio')
 const help=form.querySelector('.portfolio-help')
 const linked=!!initial.photographer
 box.checked=initial.portfolio??linked
 box.closest('label').hidden=!sessionToken()&&!linked
 help.textContent=linked?'取消勾選可從作品地圖移除，景點仍然公開。':sessionToken()?'勾選後，大家可從這筆投稿看到你加入地圖的其他作品。':'登入 Google 後可在編輯時加入個人作品地圖。'
 return ()=>({
  post:input.disabled?'':postUrl(input.value),
  igFocus:crop.value(),
  placeId:group.value||(edit&&linkedPlace(initial)?initial.id:undefined),
  portfolio:linked===box.checked?undefined:box.checked
 })
}
const linkedPlace=s=>s.placeId&&s.placeId!==s.id
function tile(row,open){
 const b=document.createElement('button')
 b.type='button'
 b.innerHTML='<img loading="lazy" alt=""><strong></strong><small></small>'
 if(igTile(row))b.querySelector('img').outerHTML=igTile(row)
 else b.querySelector('img').src=row.thumb||row.img
 b.querySelector('strong').textContent=row.title
 b.querySelector('small').textContent=row.author+(row.pics.length?' · '+row.pics.length+' 張':'')+(row.post?' · IG':'')
 b.onclick=()=>open(row)
 return b
}
function pages(container,params,receive){
 let next=''
 const more=document.createElement('button')
 more.className='load-works'
 container.append(more)
 async function load(){
  more.disabled=true;more.textContent='讀取作品中…'
  try{
   const data=await recent(next?{...params,before:next}:params)
   if(!container.isConnected)return
   receive(data.rows,data.next)
   next=data.next
   more.hidden=!next;more.textContent='更多作品'
  }catch{more.textContent='無法載入，點此重試'}
  finally{more.disabled=false}
 }
 more.onclick=load
 load()
}
export function related(box,s,open,join,portfolio){
 if(!s.community)return
 box.innerHTML=`<div class="preview"></div><div class="works-header"><strong>同景點作品</strong><button type="button">＋ 我也拍過</button></div><div class="work-grid"></div>`
 if(!s.embedOnly)displayPost(box.querySelector('.preview'),s)
 box.querySelector('.works-header button').onclick=()=>join(s)
 if(s.photographer){
  const link=document.createElement('button')
  link.className='open-portfolio'
  link.textContent='查看 '+s.author+' 的作品地圖 ↗'
  link.onclick=()=>portfolio(s.photographer)
  box.prepend(link)
 }
 const grid=box.querySelector('.work-grid')
 pages(box,{place:placeKey(s)},(rows,next)=>{
  for(const row of rows)if(row.id!==s.id&&placeKey(row)===placeKey(s))grid.append(tile(row,open))
  if(!grid.children.length&&!next)grid.textContent='還沒有其他作品，歡迎分享不同角度。'
 })
}
export function setupPortfolio(open,pin,toast){
 const panel=document.createElement('dialog')
 panel.id='portfolio'
 document.body.append(panel)
 let map
 panel.onclose=()=>{map?.remove();map=null}
 function show(id){
  if(!/^[0-9a-f-]{36}$/.test(id))return
  document.querySelector('#modal').close()
  document.querySelector('#account').close()
  panel.innerHTML=`<button class="close" aria-label="關閉">×</button><div class="pad"><small>公開作品地圖</small><h2>攝影足跡</h2>
  <div class="bio"></div><div class="works-header"><strong>讀取中…</strong><button id="sharePortfolio">複製地圖連結</button></div>
  <div id="portfolioMap"></div><div class="work-grid"></div></div>`
  panel.querySelector('.close').onclick=()=>panel.close()
  panel.querySelector('#sharePortfolio').onclick=async e=>{
   const btn=e.currentTarget,url=location.origin+location.pathname+'?photographer='+id
   try{await navigator.clipboard.writeText(url);btn.textContent='已複製'}catch{prompt('作品地圖網址',url)}
  }
  panel.showModal()
  panel.scrollTop=0
  const mapEl=panel.querySelector('#portfolioMap')
  map=L.map(mapEl,{scrollWheelZoom:false}).setView([23.8,121],7)
  base(map)
  const group=new MarkerClusterGroup({animate:false,maxClusterRadius:45,iconCreateFunction:g=>pin(g.getAllChildMarkers()[0].options.spot,g.getChildCount())})
  map.addLayer(group)
  const items=[]
  const select=s=>{panel.close();open(s)}
  const pad=panel.querySelector('.pad')
  pages(pad,{photographer:id},(rows,next)=>{
   if(!panel.open)return
   for(const s of rows){
    if(s.photographer!==id)continue
    items.push(s)
    group.addLayer(L.marker([s.lat,s.lng],{spot:s,title:s.title,icon:pin(s)}).on('click',()=>select(s)))
    pad.querySelector('.work-grid').append(tile(s,select))
   }
   if(!items.length){
    mapEl.hidden=true
    pad.querySelector('strong').textContent='目前沒有公開作品。投稿或編輯時勾選「加入我的公開作品地圖」即可收錄。'
    return
   }
   pad.querySelector('h2').textContent=items[0].author
   pad.querySelector('.bio').innerHTML=credit({instagram:items[0].instagram})
   pad.querySelector('strong').textContent=places(items).length+' 個景點 · '+items.length+' 組作品'+(next?'（已載入）':'')
   map.fitBounds(items.map(s=>[s.lat,s.lng]),{padding:[38,38],maxZoom:15,animate:false})
  })
 }
 document.querySelector('#myPortfolio').onclick=async()=>{
  try{show((await myPortfolio()).photographer)}catch{document.querySelector('#accountError').textContent='無法開啟作品地圖，請確認登入狀態。'}
 }
 return show
}
