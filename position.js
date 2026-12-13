import L from 'leaflet'
import {base} from './themes.js'
import './position.css'

const degree=Math.PI/180
export function headingText(angle){
 if(!Number.isFinite(angle))return '未設定方向'
 const name=['北','東北','東','東南','南','西南','西','西北'][Math.round(angle/45)%8]
 return `朝${name} · ${angle}°`
}
export function precise(p){
 return [p.lat,p.lng].map(n=>n.toFixed(6)).join(', ')
}
export function positionIcon(angle){
 const arrow=Number.isFinite(angle)?`<span style="transform:rotate(${angle}deg)"><i></i></span>`:''
 return L.divIcon({className:'tripod',iconSize:[40,40],html:arrow+'<b></b>'})
}
function towards(start,end){
 const a=start.lat*degree,b=end.lat*degree,l=(end.lng-start.lng)*degree
 const y=Math.sin(l)*Math.cos(b)
 const x=Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(l)
 return (Math.round(Math.atan2(y,x)/degree)+360)%360
}
// Clicking or dragging a pin must not also move the camera.
export const placementOptions={zoomControl:false,inertia:false,doubleClickZoom:false,
 zoomAnimation:false,markerZoomAnimation:false,bounceAtZoomLimits:false,boxZoom:false}
export function adjust(initial,heading,apply,gps){
 const sheet=document.createElement('dialog')
 sheet.id='position'
 const editing=!!apply
 const start=L.latLng(initial).wrap()
 let point=start,angle=heading,aim=false
 sheet.innerHTML=`<div class="position-bar"><button id="cancelPos">${editing?'取消':'關閉'}</button><strong>${editing?'微調拍攝位置':'拍攝位置'}</strong>
 <button id="acceptPos">${editing?'完成':'置中'}</button></div>
 <div class="view-map"><div id="fineMap"></div>
 <div class="caption-pos" id="readout"></div></div>
 <div class="position-panel">
 <div class="position-row"><strong id="bearing"></strong><button id="centerPos">回到機位</button></div>
 ${editing?`<div class="position-tabs"><button id="setPoint">調整機位</button><button id="setAngle">拍攝方向</button></div>
 <div class="position-tools"><small id="instruction"></small>
 <div class="position-row" id="angleTools" hidden><button id="ccw" aria-label="逆時針一度">−1°</button>
 <input type="range" id="direction" min="0" max="359" step="1" aria-label="拍攝方位角">
 <button id="cw" aria-label="順時針一度">+1°</button></div></div>
 <div class="position-row reset-pos"><button id="resetPoint">還原本次調整</button>${gps?'<button id="restoreGps">照片 GPS</button>':''}<button id="clearAngle">清除方向</button></div>`:
 '<small>地圖上方為北。圓點是拍攝位置，藍色箭頭代表鏡頭朝向。</small>'}</div>`
 document.body.append(sheet)
 sheet.showModal()
 const $=sel=>sheet.querySelector(sel)
 const map=L.map($('#fineMap'),placementOptions).setView(start,19)
 base(map)
 L.control.zoom({position:'topright',zoomInTitle:'放大',zoomOutTitle:'縮小'}).addTo(map)
 const scale=L.control.scale({imperial:false,maxWidth:90}).addTo(map)
 function units(){
  const el=scale.getContainer().firstElementChild
  el.textContent=el.textContent.replace(' km',' 公里').replace(' m',' 公尺')
 }
 map.on('move',units);units()
 const marker=L.marker(point,{draggable:editing,icon:positionIcon(angle),title:'拍攝位置',autoPan:false,autoPanOnFocus:false}).addTo(map)
 let shownAngle=angle
 function center(){map.panTo(point,{animate:false})}
 function update(){
  $('#readout').textContent=precise(point)
  $('#bearing').textContent=headingText(angle)
  marker.setLatLng(point)
  if(shownAngle!==angle){marker.setIcon(positionIcon(angle));shownAngle=angle}
  if(!editing)return
  $('#direction').value=angle??0
  $('#clearAngle').disabled=angle==null
  $('#angleTools').hidden=!aim
  $('#setPoint').setAttribute('aria-pressed',!aim)
  $('#setAngle').setAttribute('aria-pressed',aim)
  $('#instruction').textContent=aim?'點選鏡頭對準的地標，或拖曳滑桿。正北為 0°。':'拖曳藍點或輕點地圖選擇機位。放大地圖可以調得更細。'
  if(aim)marker.dragging.disable()
  else marker.dragging.enable()
 }
 function move(p){point=L.latLng(p).wrap();update()}
 $('#centerPos').onclick=center
 $('#cancelPos').onclick=()=>sheet.close()
 if(!editing)$('#centerPos').hidden=true
 $('#acceptPos').onclick=()=>{
  if(!editing){center();return}
  apply(point,angle)
  sheet.close()
 }
 sheet.onclose=()=>{map.remove();sheet.remove()}
 if(editing){
  marker.on('drag',()=>{$('#readout').textContent=precise(marker.getLatLng())})
  marker.on('dragend',()=>move(marker.getLatLng()))
  map.on('click',e=>{
   if(!aim)return move(e.latlng)
   if(!point.equals(e.latlng,0)){angle=towards(point,e.latlng);update()}
  })
  $('#setPoint').onclick=()=>{aim=false;update()}
  $('#setAngle').onclick=()=>{aim=true;update()}
  $('#direction').oninput=e=>{angle=+e.target.value;update()}
  $('#ccw').onclick=()=>{angle=((angle??0)+359)%360;update()}
  $('#cw').onclick=()=>{angle=((angle??0)+1)%360;update()}
  $('#clearAngle').onclick=()=>{angle=null;update()}
  $('#resetPoint').onclick=()=>{angle=heading;move(start);center()}
  if(gps)$('#restoreGps').onclick=()=>{move(gps);center()}
 }
 update()
}
