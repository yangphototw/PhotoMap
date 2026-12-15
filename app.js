import L from 'leaflet'
import {MarkerClusterGroup} from 'leaflet.markercluster'
import 'leaflet/dist/leaflet.css'
import './style.css'

import {createIcons,Aperture,Map,Layers,Plus,Images,RotateCw,Search,ArrowRight,Heart,MapPin,X,Undo2,LocateFixed,Maximize,Camera,ExternalLink,Copy,Trash2,ChevronLeft,ChevronRight,Download,Check} from 'lucide'
import {studio,createEditor} from './editor.js'
import './polish.css'
import {dashboard,reportSpot} from './moderation.js'
import {igTile,displayPost,postMarkup,sharingFields,setupSharing,related,setupPortfolio,places,placeKey} from './exhibition.js'
import {igField,setupIG,credit,rememberIG} from './credit.js'
import {profileKey,choices,selectChoice,resetChoices,initStorage,updateStorage,configureStorage} from './preferences.js'
import {adjust,positionIcon,precise,headingText,placementOptions} from './position.js'
import {editAlbum,claim} from './album.js'
import {enqueue,initQueue,inQueue} from './outbox.js'
import {connect,queueEnabled,googleClient,endpoint,owned,recent,submit,editable} from './community.js'
import {setupTime,timeField,timeLabel} from './capture.js'
import {cameraFields,issueCamera} from './camera.js'
import './layout.css'

function settings(camera){
 const fields=cameraFields(camera).map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')
 return `${camera?.model?`<small>${icon('camera')} ${safe(camera.model)}</small>`:''}<dl class="settings" aria-label="拍攝參數">${fields}</dl>`
}

const $=s=>document.querySelector(s)
import {Bookmark} from 'lucide'
const icons=()=>createIcons({icons:{Bookmark,Aperture,Map,Layers,Plus,Images,RotateCw,Search,ArrowRight,Heart,MapPin,X,Undo2,LocateFixed,Maximize,Camera,ExternalLink,Copy,Trash2,ChevronLeft,ChevronRight,Download,Check}})
const icon=name=>`<i data-lucide="${name}"></i>`
const safe=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const byline=s=>s.author==='@'+s.instagram||s.author==='Instagram 貼文'?'':icon('camera')+' '+safe(s.author)
const repo='yangphototw/PhotoMap', github='https://github.com/'+repo
const modal=$('#modal'), query=$('#search input'), deck=$('#explore')
let timer
function toast(s){$('#toast').textContent=s;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',3600)}
function dialog(html){
 modal.innerHTML=`<button class="close" aria-label="關閉">${icon('x')}</button>${html}`
 $('#modal .close').onclick=()=>modal.close()
 icons()
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
modal.onclick=e=>{if(e.target===modal) {
 const b=modal.getBoundingClientRect()
 if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close()
}}
let shared=[],filter=0,historyStack=[],busy=false
let community=[],pending=new globalThis.Map(),sending=false
const all=()=>[...community,...shared]
const pos=s=>[s.lat,s.lng]
const coords=s=>pos(s).map(x=>x.toFixed(5)).join(', ')
const map=L.map('map',{zoomControl:false,zoomSnap:.25}).setView([25.1,121.65],10)
import {base} from './themes.js'
base(map,true)
L.control.zoom({position:'bottomright',zoomInTitle:'放大',zoomOutTitle:'縮小'}).addTo(map)
$('#moderate').onclick=dashboard
function pin(s,count){
 return L.divIcon({className:'pin',iconSize:[64,64],html:`${igTile(s)||`<img decoding="async" src="${s.thumb||s.img}" alt="${safe(s.title)}">`}${count?`<b>${count}</b>`:choices[s.id]===1?'<b>♥</b>':''}`})
}
const portfolio=setupPortfolio(detail,pin,toast)
const pins=new MarkerClusterGroup({maxClusterRadius:82,animate:false,iconCreateFunction:g=>pin(g.getAllChildMarkers()[0].options.spot,g.getChildCount())}).addTo(map)
const visible=()=>all().filter(s=>[true,choices[s.id]===1,choices[s.id]===-1,owned.has(s.id)][filter]&&[s.title,s.area,s.author,s.instagram?'@'+s.instagram:'',...(s.collaborators||[]).map(n=>'@'+n)].join(' ').toLowerCase().replaceAll('臺','台').includes(query.value.trim().toLowerCase().replaceAll('臺','台')))
function fit(items=visible()){if(items.length)map.fitBounds(items.map(pos),{padding:[54,78],maxZoom:14})}
const controls=L.control({position:'topright'})
controls.onAdd=()=>{
 const el=L.DomUtil.create('div','tools')
 el.innerHTML=`<button title="顯示所有景點">${icon('maximize')}</button><button title="我的位置">${icon('locate-fixed')}</button>`
 el.firstChild.onclick=()=>fit()
 el.lastChild.onclick=()=>navigator.geolocation.getCurrentPosition(({coords:c})=>map.setView([c.latitude,c.longitude],15),()=>toast('無法定位，請確認定位權限'))
 L.DomEvent.disableClickPropagation(el)
 return el
}
controls.addTo(map)
function choose(s,value){
 historyStack.push([s.id,choices[s.id]])
 selectChoice(s.id,value)
 if(!busy)render()
}
function render(){
 updateStorage()
 if(!deck.hidden){if(!busy)swipe();icons();return}
 const groups=places(visible())
 const items=groups.map(group=>group[0])
 $('#filters').innerHTML=['全部','想去','略過','我的上傳'].map((n,i)=>`<button class="${i===filter?'active':''}">${i===1?icon('heart'):''}${n}</button>`).join('')
 $('#filters').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{filter=i;query.value='';render();fit();scheduleMap()})
 $('#summary').innerHTML=`<strong>攝影景點</strong><small>${items.length} 個地點${nextPage?" · 尚有更多":""}</small>`
 $('#list').innerHTML=items.map((s,i)=>`<article>${igTile(s)||`<img loading="lazy" decoding="async" src="${s.thumb||s.img}" alt="">`}<div class="spot-text"><button class="info"><strong>${safe(s.title)}${groups[i].length>1?' · '+groups[i].length+' 組作品':''}</strong><small>${icon('map-pin')}${safe(s.area||coords(s))}</small>${byline(s)?'<small>'+byline(s)+'</small>':''}</button>${credit(s,true)}</div><button aria-label="想去" class="like ${choices[s.id]===1?'liked':''}">${icon('heart')}</button></article>`).join('')||'<p>這裡還沒有景點</p>'
 pins.clearLayers()
 const markers=items.map((s,i)=>{
  const row=$('#list').children[i]
  row.onclick=e=>{if(!e.target.closest("a"))detail(s)}
  row.lastChild.onclick=e=>{e.stopPropagation();choose(s,choices[s.id]===1?0:1)}
  return L.marker(pos(s),{spot:s,icon:pin(s,groups[i].length>1?groups[i].length:0),title:s.title}).on('click',()=>detail(s))
 })
 pins.addLayers(markers)
 if(nextPage){
  const button=document.createElement('button')
  button.className='more';button.textContent='載入更多景點'
  button.onclick=()=>refreshCommunity(true)
  $('#list').append(button)
 }
 $('#mobileList').innerHTML=`${icon('layers')} 景點列表 <span>${items.length}</span>`
 icons()
}
async function commitAlbum(s,shots,changes,previous){
 if(inQueue(s.id))throw Error('景點正在上傳中')
 if(queueEnabled){
  await enqueue(s,changes,previous)
  toast('已排隊，可在上傳進度查看狀態')
  return null
 }
 const profile=profileKey()
 const row=await submit(s,changes)
 if(row.verified)rememberIG(row.instagram,profile)
 pending.set(row.id,{row,until:Date.now()+60000})
 community=[row,...community.filter(p=>p.id!==row.id)]
 render()
 return row
}
function detail(s,selected=0){
 $('main').classList.remove('show')
 if(deck.hidden)map.panTo(pos(s))
 const pics=s.pics||[s.img]
 dialog(`<div class="hero"><img src="${s.img}" alt="${safe(s.title)}">${pics.length>1?'<button id="prev">‹</button><button id="next">›</button>':''}</div>
 <div class="pad spot-sheet"><small>社群投稿${byline(s)?' ・ '+safe(s.author):''}</small>
 <h2>${safe(s.title)}</h2>${credit(s,true)}
 <button id="viewPoint" aria-label="查看拍攝位置">${icon('map-pin')}<span>${safe(s.area)} ${precise(s)}${Number.isFinite(s.heading)?' · '+headingText(s.heading):''}</span>${icon('chevron-right')}</button>
 <div class="row spot-actions"><button class="primary" id="want">${icon('heart')}${choices[s.id]===1?'取消想去':'加入想去'}</button><a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${pos(s).join(',')}">導航 ↗</a>
 <button id="copy">${icon('copy')}分享</button></div>
 <div id="details">${timeLabel(s.shotTimes?.[0])}${s.camera?settings(s.camera):''}</div><p>${safe(s.note)}</p>
 ${inQueue(s.id)?'<p>上傳處理中</p>':editable(s)?`<div class="manage"><button id="editSpot">編輯景點</button>${pics.length<8?'<button id="appendPhotos">＋ 新增照片</button>':''}</div>`:s.community&&!s.editHash?'<button id="claim">舊投稿編輯授權</button>':''}
 <section id="related"></section><footer class="spot-footer">${s.community?`<button id="reportSpot">檢舉或建議修正</button><details><summary>投稿編號</summary><small>${safe(s.id)}</small></details>`:`<a target="_blank" rel="noopener" href="${github+'/issues/'+s.number}">留言與查看投稿 ↗</a>`}</footer></div>`)
 if($('#reportSpot'))$('#reportSpot').onclick=()=>reportSpot(s)
 related($('#related'),s,row=>detail(row),row=>upload(null,L.latLng(row.lat,row.lng),row.title,false,placeKey(row)),portfolio)
 if(s.embedOnly){
  const hero=$('.hero')
  hero.classList.add('ig-hero','preview')
  displayPost(hero,s)
 }
 $('.hero').dataset.spot=s.id
 $('.hero').dataset.version=s.version||0
 $('#viewPoint').onclick=()=>adjust(pos(s),s.heading,null)
 if($('#editSpot'))$('#editSpot').onclick=()=>editAlbum(s,dialog,detail,commitAlbum,false,null,all())
 if($('#appendPhotos'))$('#appendPhotos').onclick=()=>editAlbum(s,dialog,detail,commitAlbum,true,null,all())
 if($('#claim'))$('#claim').onclick=()=>claim(s,dialog)
 let i=selected
 const step=d=>{
  i=(i+d+pics.length)%pics.length
  $('.hero img').src=pics[i]
  if(s.community&&!navigator.connection?.saveData){
   const preload=new Image()
   preload.fetchPriority='low';preload.src=pics[(i+1)%pics.length]
  }
  const camera=s.cameras?.[i]??(i===0?s.camera:null)
  $('#details').innerHTML=timeLabel(s.shotTimes?.[i])+(camera?settings(camera):'')
  if(camera)icons()
  $('.counter').textContent=`${i+1} / ${pics.length}`
 }
 if(pics.length>1){
  $('.hero').insertAdjacentHTML('beforeend','<span class="counter"></span>')
  $('#prev').onclick=()=>step(-1);$('#next').onclick=()=>step(1)
  let x
  const img=$('.hero img')
  img.onpointerdown=e=>{swiped=false;x=e.clientX;img.setPointerCapture(e.pointerId)}
  img.onpointerup=e=>{if(Math.abs(e.clientX-x)>45){step(e.clientX<x?1:-1);swiped=true}}
  img.ondragstart=()=>false
  step(0)
 }
 let swiped=false
 if(!s.embedOnly)$('.hero img').onclick=()=>{if(!swiped)$('.hero').classList.toggle('full');swiped=false}
 $('#want').onclick=()=>{choose(s,choices[s.id]===1?0:1);modal.close()}
 $('#copy').onclick=async()=>{const url=location.href.split('#')[0].split('?')[0]+'?spot='+s.id;try{await navigator.clipboard.writeText(url);$('#copy').textContent='已複製'}catch{prompt('景點連結',url)}}
}
function page(explore){
 $('#toast').textContent=''
 if(modal.open)modal.close()
 deck.hidden=!explore;$('main').hidden=explore
 $('#mapTab').classList.toggle('selected',!explore)
 $('#swipeTab').classList.toggle('selected',explore)
 $('main').classList.remove('show')
 map.invalidateSize()
 mapSearch.close()
 render()
 if(large)refreshCommunity(false,true)
}
$('#mapTab').onclick=()=>{page(false);fit()}
$('#swipeTab').onclick=()=>page(true)
$('#mobileList').onclick=()=>$('main').classList.toggle('show')
function swipe(){
 if(!all().length){
  const count=Object.keys(choices).length
  if(count){
   deck.innerHTML='<div class="done"><h2>景點尚未載入</h2><button class="primary" id="records">查看已保留的 '+count+' 筆選擇</button></div>'
   $('#records').onclick=()=>$('#storage').click()
   return
  }
  deck.innerHTML='<div class="done"><h2>還沒有景點</h2><button class="primary" id="firstPhoto">上傳第一張照片</button></div>'
  $('#firstPhoto').onclick=()=>upload()
  return
 }
 const left=all().filter(s=>!choices[s.id]),s=left[0]
 deck.innerHTML=`<div class="progress">還有 ${left.length}${nextPage?'+':''} 個景點 <button id="saved">♥ 想去 ${Object.values(choices).filter(value=>value===1).length}</button></div>
 ${s?`<div class="stack">${left[1]?`<div class="under">${igTile(left[1])||`<img fetchpriority="low" src="${left[1].card||left[1].img}" alt="">`}<strong>${safe(left[1].title)}</strong></div>`:''}<div id="card"><img class="ambience" draggable="false" alt="" src="${s.card||s.img}"><img draggable="false" src="${s.card||s.img}" alt=""><div><h1>${safe(s.title)}</h1><small>${icon('map-pin')}${safe(s.area||coords(s))}</small>${timeLabel(s.shotTimes?.[0])}${s.camera?`<span class="card-settings">${cameraFields(s.camera).filter(([,v])=>v!=='—').map(([k,v])=>k==='ISO'?'ISO '+v:v).join(' · ')}</span>`:''}<span class="byline">${byline(s)}</span>${credit(s,true)}</div><b></b></div></div>`:'<div class="done"><h2>看完所有景點了！</h2><button class="primary" id="review">重新探索</button></div>'}
 <div class="actions"><button title="左滑略過" id="skip" ${s?'':'disabled'}>${icon('x')}</button><button title="復原" id="undo" ${historyStack.length?'':'disabled'}>${icon('undo-2')}</button><button title="右滑想去" id="yes" ${s?'':'disabled'}>${icon('heart')}</button></div><small>← 左滑略過　・　點照片看詳情　・　右滑想去 →</small>`
 $('#saved').onclick=()=>{filter=1;query.value='';page(false);fit();$('main').classList.add('show')}
 $('#undo').onclick=()=>{if(busy)return;const [id,v]=historyStack.pop();selectChoice(id,v);render()}
 if(!s&&nextPage){
  const done=deck.querySelector('.done')
  done.innerHTML='<h2>這一批看完了</h2><button class="primary" id="continueDeck">繼續探索</button>'
  $('#continueDeck').onclick=()=>refreshCommunity(true)
  return
 }
 if(!s){$('#review').onclick=()=>{if(confirm('清除目前已載入景點的想去與略過紀錄，重新開始？')){resetChoices(all().map(s=>s.id));historyStack=[];render()}};return}
 const card=$('#card')
 if(card)card.dataset.spot=s.id
 if(s.embedOnly){
  const stage=document.createElement('section')
  stage.className='ig-slide preview'
  displayPost(stage,s,true)
  card.querySelectorAll('img').forEach(img=>img.remove())
  card.prepend(stage)
 }
 const under=$('.under')
 function move(x){if(under)under.style.transform=`scale(${.946+Math.min(1,Math.abs(x)/180)*.054})`;card.style.transform=`translateX(${x}px) rotate(${x/19}deg)`;const tag=card.lastChild;tag.textContent=x>0?'想去':'略過';tag.style.opacity=Math.min(Math.abs(x)/85,1);tag.style.color=x>0?'#78ffc9':'#ff9e86'}
 function vote(v){if(busy)return;busy=true;if(under)under.style.transition='transform .24s ease-out';card.style.transition='transform .24s cubic-bezier(.32,.02,.72,.42)';move(v*innerWidth);choose(s,v);setTimeout(()=>{busy=false;render()},240)}
 $('#skip').onclick=()=>vote(-1);$('#yes').onclick=()=>vote(1)
 let start,started
 card.onpointerdown=e=>{if(busy||!e.isPrimary||e.target.closest('a,button'))return;card.setPointerCapture(e.pointerId);start=e.clientX;started=performance.now();card.style.transition='none'}
 card.onpointermove=e=>{if(start!=null&&e.isPrimary)move(e.clientX-start)}
 card.onpointercancel=()=>{start=null;card.style.transition='transform .24s';move(0)}
 card.onpointerup=e=>{if(start==null||!e.isPrimary)return;const dx=e.clientX-start;start=null;if(Math.abs(dx)>68||(Math.abs(dx)>32&&Math.abs(dx)/(performance.now()-started)>.55))vote(Math.sign(dx));else{card.style.transition='.2s';move(0);if(Math.abs(dx)<6)detail(all().find(row=>row.id===s.id)||s)}}
}
document.onkeydown=e=>{if(document.querySelector('dialog[open]')||deck.hidden||busy)return;if(e.key==='ArrowLeft')$('#skip').click();if(e.key==='ArrowRight')$('#yes').click()}


function valid(lat,lng){return Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180}
import {locationSearch} from './search.js'
let selectedPoint=false
const mapSearch=locationSearch(query,$('#search'),map,item=>{
 if(item.spot){detail(item.spot);return}
 query.value='';filter=0;selectedPoint=true
 render()
 $('main').classList.remove('show');query.blur()
 map.setView(item.point,item.approx?16:18,{animate:false})
 const content=document.createElement('div')
 const label=document.createElement('strong')
 label.textContent=item.title
 const btn=document.createElement('button')
 btn.className='primary here';btn.textContent='在這裡新增景點'
 btn.onclick=()=>{map.closePopup();upload(null,L.latLng(item.point),item.direct?'':item.title,true)}
 content.append(label,document.createElement('br'),document.createTextNode(item.approx?'附近位置，可再微調':item.detail),btn)
 L.popup({autoPanPaddingTopLeft:[20,130]}).setLatLng(item.point).setContent(content).openOn(map)
},()=>visible().slice(0,3).map(s=>({title:s.title,detail:'拾景 · '+(s.area||coords(s)),spot:s})))
query.oninput=e=>{if(!e.isComposing){render();scheduleMap()}}
$('#search').onsubmit=e=>{
 e.preventDefault()
 if(!query.value.trim()){mapSearch.close();fit();return}
 mapSearch.run()
}
function upload(files,p=map.getCenter(),suggested='',picked=false,placeId){
 dialog(`<form id="upload">
 <div class="upload-title"><h2>新增景點</h2><button type="button" id="nextStep">填寫地點 ${icon('arrow-right')}</button></div>
 ${postMarkup()}
 ${studio}
 <section class="fields">
 <h3>景點資訊</h3>
 <input name="title" required maxlength="60" placeholder="景點名稱" aria-label="景點名稱">
 <div class="row place-search"><input id="place" autocomplete="off" placeholder="地址、地標或 Google 地圖連結" aria-label="定位方式"><button type="button" id="find">搜尋</button></div>
 <div id="mini"></div><div class="location-row"><small id="location"></small><button type="button" id="refine">微調位置與方向</button></div>
 <small id="status" role="status">可用照片 GPS 定位，或點地圖選機位。</small>
 ${timeField}
 <div id="metadata" hidden></div>
 <input name="nickname" maxlength="24" placeholder="公開署名（選填，預設匿名）">
 ${igField}
 <details class="more-fields"><summary>拍攝心得與分享設定</summary>
 <input name="note" maxlength="240" placeholder="拍攝心得（選填）">
 ${sharingFields}</details>
 <small>照片、機位、拍攝時間與署名將公開。送達前請勿關頁。</small>
 <div class="row submit"><button type="button" disabled class="primary" value="public">公開上傳</button></div></section></form>`)
 const form=$('#upload'),status=$('#status'),metadata=$('#metadata')
 const showTime=setupTime(form),postShot={takenAt:''}
 showTime(postShot)
 const instagram=setupIG(form)
 const sharing=setupSharing(form,all(),{placeId,title:suggested})
 const mini=L.map('mini',{...placementOptions,scrollWheelZoom:false}).setView(p,12);base(mini)
 L.control.zoom({position:'topright',zoomInTitle:'放大',zoomOutTitle:'縮小'}).addTo(mini)
 const marker=L.marker(p,{icon:positionIcon(null),draggable:true,autoPan:false,autoPanOnFocus:false}).addTo(mini)
 const back=L.control({position:'topleft'})
 back.onAdd=()=>{
  const button=L.DomUtil.create('button','back-to-pin')
  button.type='button';button.textContent='回到機位'
  button.onclick=()=>mini.panTo(marker.getLatLng(),{animate:false})
  L.DomEvent.disableClickPropagation(button)
  return button
 }
 back.addTo(mini)
 function checkPin(){back.getContainer().hidden=mini.getBounds().contains(marker.getLatLng())}
 mini.on('moveend',checkPin)
 let heading=null,angleEdited=false,shownHeading=null
 $('#refine').onclick=()=>{
  const gps=first?.gps
  adjust(marker.getLatLng(),heading,(point,angle)=>{
   angleEdited=true;heading=angle
   set(point,mini.getBounds().contains(point)?undefined:mini.getZoom())
  },valid(gps?.latitude,gps?.longitude)?[gps.latitude,gps.longitude]:null)
 }
 let manual=false,first=null,ready=false
 function readPosition(){
  $('#location').textContent=precise(marker.getLatLng())+(heading==null?'':'\n'+headingText(heading))
 }
 function set(point,zoom,user=true){
  if(user){manual=true;status.textContent='已手動選定位置'}
  if(zoom!==undefined)mini.setView(point,zoom,{animate:false})
  marker.setLatLng(point)
  checkPin()
  if(heading!==shownHeading){marker.setIcon(positionIcon(heading));shownHeading=heading}
  readPosition()
 }
 mini.on('click',e=>set(e.latlng))
 marker.on('drag',readPosition).on('dragend',()=>set(marker.getLatLng()))
 set(p,12,false)
 const place=$('#place'),titleInput=form.elements.namedItem('title')
 titleInput.value=suggested.slice(0,60)
 if(picked){set(p,18);status.textContent='使用剛才選定的位置，可拖動標記微調。'}
 const lookup=locationSearch(place,place.parentNode,mini,item=>{
  set(item.point,item.approx?16:18)
  if(!item.direct){
   place.value=item.title
   if(!titleInput.value)titleInput.value=item.title.slice(0,60)
  }
  status.textContent=item.approx?'已移到附近，請拖動標記確認實際機位。':'已定位，可拖動標記微調機位。'
 })
 $('#find').onclick=()=>lookup.run()
 $('#nextStep').onclick=()=>form.elements.namedItem('title').scrollIntoView({behavior:'smooth',block:'start'})
 let processing=false
 const updateCover=()=>{
  const embedded=!first&&!!sharing().post
  ready=!!(first||embedded)&&!processing
  form.querySelector('[value=public]').disabled=!ready
  if(!first&&!manual)status.textContent=embedded?'IG 貼文沒有 GPS，請搜尋地點或點地圖指定機位。':'可用照片 GPS 定位，或點地圖選機位。'
 }
 form.addEventListener('coverchange',updateCover)
 const editor=createEditor(form,(shot,count,loading)=>{
  processing=loading
  metadata.hidden=!shot?.camera&&count<2
  if(!first&&shot&&postShot.takenAt)shot.takenAt=postShot.takenAt
  if(first!==shot)showTime(shot||postShot)
  if(!shot){
   if(first&&!angleEdited){heading=null;set(marker.getLatLng(),undefined,false)}
   first=null;updateCover();return
  }
  if(first!==shot&&!angleEdited){
   heading=shot.heading
   if(manual)set(marker.getLatLng(),undefined,false)
  }
  if(first!==shot&&!manual){
   const gps=shot.gps
   if(valid(gps?.latitude,gps?.longitude)){
    set([gps.latitude,gps.longitude],16,false)
    status.textContent='已依照片 GPS 定位，可拖曳標記微調。'
   }else{
    set(p,12,false)
    status.textContent='照片沒有 GPS，請搜尋地名或點選地圖確認位置。'
   }
  }
  first=shot
  updateCover()
  metadata.innerHTML=(count>1?'<small>組圖以第一張的定位與拍攝資訊為準</small>':'')+(first.camera?settings(first.camera):'')
  icons()
 })
 modal.addEventListener('close',()=>{lookup.dispose();mini.remove();editor.dispose()},{once:true})
 if(files)editor.add(files)
 form.onsubmit=e=>e.preventDefault()
 const send=form.querySelector('[value=public]')
 send.onclick=async()=>{
  if(!form.reportValidity())return
  if(!navigator.onLine||!endpoint){
   status.textContent='目前無法連線到圖庫，請保持此頁開啟，稍後再試。'
   return
  }
  const title=form.elements.namedItem('title').value.trim()
  if(!ready||!title||sending)return
  if(!first&&!manual&&!placeId){
   status.textContent='請先搜尋地點，或在地圖上點選拍攝位置。'
   $('#mini').scrollIntoView({block:'center',behavior:'smooth'})
   return
  }
  const img=first?editor.export():null
  if(first&&!img){status.textContent='無法輸出，請縮小照片或減少張數。';return}
  const {lat,lng}=marker.getLatLng().wrap()
  const s={...sharing(),id:crypto.randomUUID(),lat,lng,heading,img,title,shotTimes:[(first||postShot).takenAt||''],...instagram(),note:form.note.value.trim(),camera:first?.camera||null,author:form.nickname.disabled?'我':form.nickname.value.trim()||'我',time:Date.now()}
  try{
   const rest=editor.series()
   if(rest.length){
    s.pics=[img,...rest.map(p=>p.img)]
    s.cameras=[s.camera,...rest.map(p=>p.camera)]
    s.shotTimes.push(...rest.map(p=>p.takenAt||''))
   }
  }catch(err){status.textContent=err.message;return}
  const gps=first?.gps
  if(valid(gps?.latitude,gps?.longitude)&&map.distance([lat,lng],[gps.latitude,gps.longitude])>10000){
   s.far=true
   if(!confirm('定位和拍攝 GPS 相距超過 10 公里，仍要使用目前位置嗎？'))return
  }
  if(s.post&&community.some(row=>row.post===s.post)&&!confirm('地圖已有這則 IG 貼文，仍要投稿嗎？'))return
  const near=community.find(row=>map.distance(pos(row),[lat,lng])<100&&row.title.trim()===title)
  if(!s.placeId&&near&&confirm('附近已有「'+near.title+'」，要加入同景點並保留自己的機位嗎？取消可獨立投稿。'))s.placeId=placeKey(near)
  ready=false
  send.disabled=true
  sending=true
  status.textContent='正在送出，請勿關頁…'
  try{
   if(queueEnabled)await enqueue(s)
   else {const profile=profileKey();await published(await submit(s),{profile})}
  }catch(err){
   ready=true;send.disabled=false
   status.textContent=err.message+' 請保持此頁開啟並重試。'
   return
  }finally{sending=false}
  if(!form.isConnected||!modal.open)return
  filter=0;query.value='';page(false);map.setView(pos(s),14)
  toast(queueEnabled?'正在上傳，請等待送達確認':'已公開上傳到拾景')
 }
}
$('#add').onclick=()=>upload()
map.on('click',e=>{if(!map._popup?.isOpen())upload(null,e.latlng)})
document.ondragover=e=>e.preventDefault()
document.ondrop=e=>{e.preventDefault();if(!modal.open&&e.dataTransfer.files.length)upload(Array.from(e.dataTransfer.files))}
function parseIssue(i){
 if(i.created_at&&Date.parse(i.created_at)>=Date.parse('2026-12-14T21:08:40+08:00'))return []
 if(i.pull_request||!i.title.startsWith('[PhotoMap] ')||!i.body)return []
 const m=i.body.match(/^PhotoMap: (-?[\d.]+), (-?[\d.]+)/)
 const pics=i.body.match(/https:\/\/github\.com\/user-attachments\/assets\/[a-f0-9-]{36}\b/gi)?.slice(0,8)
 if(!m||!valid(+m[1],+m[2])||!pics)return []
 const angle=i.body.match(/^PhotoMap-Direction: (\d{1,3})\r?$/m)
 return [{id:'gh'+i.number,number:i.number,heading:angle&&+angle[1]<360?+angle[1]:null,lat:+m[1],lng:+m[2],title:i.title.slice(11,81),author:i.user.login,img:pics[0],pics,camera:issueCamera(i.body),note:i.body.split('\n')[1]?.slice(0,350)}]
}
let syncing=false,last=0
async function sync(){
 if(syncing||Date.now()-last<15000||document.hidden)return
 syncing=true;last=Date.now()
 try{
 const items=[]
 for(let page=1;page<=20;page++){
  const r=await fetch('https://api.github.com/repos/'+repo+'/issues?per_page=100&page='+page,{signal:AbortSignal.timeout(9500)})
  if(!r.ok)throw Error()
  const records=await r.json()
  items.push(...records.flatMap(parseIssue))
  if(records.length<100)break
 }
 if(JSON.stringify(items)!==JSON.stringify(shared)){
 shared=items;render()
 if(!modal.open&&deck.hidden&&!selectedPoint&&!large)fit()
 }
 $('#summary').title='已同步 GitHub'
 }catch{toast('GitHub 舊投稿暫時無法同步')}
 finally{syncing=false}
}
let large=false,nextPage='',scope='',controller,updateTimer,loading=false
function scheduleMap(){
 if(!large||!deck.hidden)return
 clearTimeout(updateTimer)
 updateTimer=setTimeout(()=>refreshCommunity(false,true),320)
}
map.on('moveend',scheduleMap)
function scopeParams(){
 if(!large||!deck.hidden)return {}
 const q=query.value.trim().slice(0,80)
 if(filter)return {ids:[...(filter===3?owned:Object.keys(choices).filter(id=>choices[id]===(filter===1?1:-1)))].filter(id=>id.length===36)}
 if(q&&!/^https?:/i.test(q))return {q}
 const area=map.getBounds().pad(.15)
 return {bounds:[area.getSouth(),area.getNorth(),area.getWest(),area.getEast()].map(n=>n.toFixed(5)).join(',')}
}
async function refreshCommunity(more=false,force=false){
 if(!endpoint||document.hidden)return
 const params=scopeParams(),key=JSON.stringify(params)
 if(more&&(!nextPage||loading||key!==scope))return
 if(large&&!force&&!more&&key===scope&&(loading||community.length>200||!deck.hidden))return
 if(force&&!more&&scope===key&&large){
  if(loading){controller?.abort();loading=false}
  return
 }
 controller?.abort()
 const current=controller=new AbortController()
 const timeout=setTimeout(()=>current.abort(),12000)
 loading=true
 try{
  let result
  if(params.ids){
   const offset=more?Number(nextPage):0,ids=params.ids.slice(offset,offset+80)
   result=ids.length?await recent({ids:ids.join(',')},current.signal):{rows:[]}
   result.next=offset+80<params.ids.length?String(offset+80):''
  }else result=await recent(more?{...params,before:nextPage}:params,current.signal)
  if(controller!==current||current.signal.aborted)return
  const firstLarge=!large&&!!result.next
  if(firstLarge)large=true
  const currentRows=new globalThis.Map(community.map(row=>[row.id,row]))
  const rows=result.rows.map(row=>currentRows.get(row.id)?.version>row.version?currentRows.get(row.id):row)
  const previous=nextPage
  scope=key;nextPage=result.next
  if(more){
   const seen=new Set(community.map(s=>s.id))
   rows.splice(0,rows.length,...community,...rows.filter(s=>!seen.has(s.id)))
  }
  for(const [key,p] of pending){
   if(rows.some(row=>row.id===key&&row.version>=p.row.version)||p.until<Date.now())pending.delete(key)
   else{
    const index=rows.findIndex(row=>row.id===key)
    if(index!==-1)rows.splice(index,1)
    rows.unshift(p.row)
   }
  }
  if(previous!==nextPage||JSON.stringify(rows)!==JSON.stringify(community)){
   if(!deck.hidden&&$('#card')){
    const order=new globalThis.Map(community.map((s,i)=>[s.id,i]))
    rows.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity))
   }
   const initial=community.length===0&&!large
   community=rows
   if(deck.hidden||!$('#card'))render()
   else updateCardCredit(rows)
   if((initial||firstLarge)&&!selectedPoint&&!modal.open&&deck.hidden&&map.getZoom()<=11)fit()
   if(firstLarge)scheduleMap()
   if(filter&&large&&force&&!more&&deck.hidden&&!modal.open)fit()
  }
 }catch{if(controller===current)toast('社群照片暫時無法更新')}
 finally{clearTimeout(timeout);if(controller===current)loading=false}
}
async function published(row,e){
 if(row.verified)rememberIG(row.instagram,e.profile)
 pending.set(row.id,{row,until:Date.now()+60000})
 mergeLive([row],true)
 toast('已公開「'+row.title+'」')
}
async function restoreDraft(e){
 const latest=(await recent({ids:e.s.id})).rows[0]
 if(!latest||!editable(latest))throw Error('無法讀取新版或缺少編輯權限。')
 const summary=s=>[s.title,s.shotTimes?.filter(Boolean).map(t=>t.replace('T',' ')).join('、'),s.author,s.instagram&&'@'+s.instagram,...(s.collaborators||[]).map(n=>'@'+n),s.post,s.note,precise(s),headingText(s.heading)].filter(Boolean).map(safe).join('<br>')
 dialog(`<div class="pad"><h2>比對景點版本</h2><h3>目前公開版本</h3><p>${summary(latest)}</p>
 <h3>你的草稿</h3><p>${summary(e.s)}</p>
 <button class="primary" id="resumeDraft">以新版為基礎編輯草稿</button></div>`)
 $('#resumeDraft').onclick=()=>editAlbum(latest,dialog,detail,(s,shots,c)=>commitAlbum(s,shots,c,e),false,e,all())
}
function updateCardCredit(rows){
 if(deck.hidden)return
 const card=$('#card')
 const current=card&&rows.find(row=>row.id===card.dataset.spot)
 if(!current)return
 const text=card.querySelector(':scope > div')
 text.querySelector('.byline').innerHTML=byline(current)
 icons()
 text.querySelector('.ig-credits')?.remove()
 text.insertAdjacentHTML('beforeend',credit(current,true))
}
function mergeLive(rows,own=false){
 let changed=false
 for(const row of rows){
  const i=community.findIndex(s=>s.id===row.id)
  if(i>=0&&community[i].version>row.version)continue
  const hero=$('#modal .hero'),form=$('#album')
  if(modal.open&&hero?.dataset.spot===row.id&&(own||Number(hero.dataset.version)<row.version)){
   if(!$('#reloadSpot'))hero.insertAdjacentHTML('afterend','<button id="reloadSpot">景點已更新，查看新版</button>')
   $('#reloadSpot').onclick=()=>detail(row)
  }
  if(modal.open&&form?.dataset.spot===row.id&&Number(form.dataset.version)<row.version){
   $('#revision').hidden=false
   $('#revision').textContent='已有新版，送出時會保留你的草稿供比對。'
  }
  if(i>=0)community[i]=row
  else{
   if(large&&!own&&deck.hidden){
    const scope=scopeParams()
    if(scope.ids&&!scope.ids.includes(row.id)||scope.bounds&&!map.getBounds().pad(.15).contains(pos(row)))continue
    if(scope.q&&![row.title,row.author,row.instagram?'@'+row.instagram:'',...(row.collaborators||[]).map(n=>'@'+n)].join(' ').replaceAll('臺','台').toLowerCase().includes(scope.q.replaceAll('臺','台').toLowerCase()))continue
   }
   if(deck.hidden)community.unshift(row)
   else community.push(row)
  }
  changed=true
 }
 if(changed&&(deck.hidden||!$('#card')))render()
 else if(changed)updateCardCredit(rows)
}
let socket,retry=0,reconnectTimer,flushTimer
const notices=new globalThis.Map()
async function flushEvents(){
 const batch=[...notices].slice(0,80)
 for(const [id] of batch)notices.delete(id)
 if(!batch.length)return
 try{
  const {rows}=await recent({ids:batch.map(x=>x[0]).join(','),rev:batch.map(x=>x[1]).join(',')})
  mergeLive(rows)
 }catch{refreshCommunity()}
 if(notices.size)scheduleFlush()
}
function scheduleFlush(){
 if(!flushTimer)flushTimer=setTimeout(()=>{flushTimer=null;flushEvents()},550+Math.random()*950)
}
function startUpdates(){
 if(socket||!endpoint||!queueEnabled||document.hidden||!navigator.onLine)return
 clearTimeout(reconnectTimer)
 const ws=socket=new WebSocket(endpoint.replace(/^http/,'ws')+'/events')
 ws.onopen=()=>{if(retry)refreshCommunity();retry=0}
 ws.onmessage=({data})=>{
  const {id,version,hidden}=JSON.parse(data)
  if(hidden){
   notices.delete(id);pending.delete(id)
   community=community.filter(row=>row.id!==id)
   if($('#modal .hero')?.dataset.spot===id)modal.close()
   if(deck.hidden||$('#card')?.dataset.spot===id)render()
   return
  }
  notices.set(id,version);scheduleFlush()
 }
 ws.onclose=()=>{
  if(ws!==socket)return
  socket=null
  reconnectTimer=setTimeout(startUpdates,Math.min(60000,1500*2**Math.min(6,retry++))+Math.random()*3000)
 }
}
function stopUpdates(){
 clearTimeout(reconnectTimer)
 socket?.close();socket=null
}
document.addEventListener('visibilitychange',()=>document.hidden?stopUpdates():startUpdates())
window.addEventListener('online',startUpdates)
window.addEventListener('pagehide',stopUpdates)
window.addEventListener('pageshow',startUpdates)
async function init(){
 initStorage(reset=>{if(reset){historyStack=[];if(modal.open)modal.close()}render()},all)
 page(false);fit()
 async function reconnect(){
  await connect()
  configureStorage(endpoint,googleClient)
  if(queueEnabled&&endpoint){await initQueue(published,restoreDraft);startUpdates()}
  await refreshCommunity()
 }
 window.addEventListener('online',()=>{last=0;sync();if(!endpoint||!googleClient)reconnect();else refreshCommunity()})
 setInterval(()=>{if(!document.hidden&&navigator.onLine&&!endpoint)reconnect()},60000)
 await Promise.all([sync(),reconnect()])
 const direct=new URLSearchParams(location.search).get('spot')
 let spot=all().find(s=>s.id===direct)
 if(!spot&&endpoint&&/^[a-f0-9-]{36}$/.test(direct)){
  try{spot=(await recent({ids:direct})).rows.find(s=>s.id===direct)}catch{}
 }
 const artist=new URLSearchParams(location.search).get('photographer')
 if(artist&&endpoint&&!modal.open)portfolio(artist)
 else if(spot&&!modal.open)detail(spot)
 setInterval(sync,120000);setInterval(()=>refreshCommunity(),60000);window.onfocus=()=>{sync();refreshCommunity()}
}
init()



