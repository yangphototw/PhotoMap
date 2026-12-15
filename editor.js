import {exifTime} from './capture.js'
import exifr from 'exifr'
import {cameraData} from './camera.js'

const formats=[['原圖',0],['4:5',4/5],['3:4',3/4],['1:1',1],['1.91:1',1.91],['9:16',9/16]]
const modes=['均分','左主圖','上主圖','橫排','直排']
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
function cells(n,mode,ratio){
 const grid=(cols,rows,x=0,y=0,w=1,h=1)=>Array.from({length:cols*rows},(_,i)=>[x+w*(i%cols)/cols,y+h*Math.floor(i/cols)/rows,w/cols,h/rows])
 if(n===1)return grid(1,1)
 if(mode===3)return grid(n,1)
 if(mode===4)return grid(1,n)
 if(mode===1||mode===2){
  const others=n===5?grid(2,2,.57,0,.43,1):grid(1,n-1,.57,0,.43,1)
  const boxes=[[0,0,.57,1],...others]
  return mode===1?boxes:boxes.map(([x,y,w,h])=>[y,x,h,w])
 }
 const rows=n===2?(ratio<1?2:1):n===6&&ratio<1?3:2
 return Array.from({length:rows},(_,i)=>grid(Math.floor(n/rows)+(i<n%rows?1:0),1,0,i/rows,1,1/rows)).flat()
}
function diagram(boxes){
 return `<svg width="30" height="24" viewBox="0 0 32 26" fill="currentColor" aria-hidden="true">${boxes.map(([x,y,w,h])=>`<rect x="${32*x+1}" y="${26*y+1}" width="${32*w-2}" height="${26*h-2}" rx="1.6"/>`).join('')}</svg>`
}
export const studio=`<section class="studio">
 <input type="file" id="files" accept="image/*" hidden multiple>
 <button type="button" id="pick"><i data-lucide="images"></i><strong>選擇照片</strong><span>可拖曳至此，最多 6 張組圖</span></button>
 <div id="workspace" hidden>
  <div class="stage"><canvas id="preview" aria-label="作品預覽，可拖曳調整構圖"></canvas><span id="frame"></span></div>
  <div class="strip"></div>
  <div class="cover-choice">
   <label>封面<select id="coverIndex" aria-label="封面照片"></select></label>
   <span id="orientation" aria-live="polite"></span>
   <label id="includeSeries" hidden><input type="checkbox" id="series">其餘照片以原比例一併公開</label>
  </div>
  <div class="editrow">
   <button type="button" id="earlier" title="往前移"><i data-lucide="chevron-left"></i></button>
   <button type="button" id="later" title="往後移"><i data-lucide="chevron-right"></i></button>
   <button type="button" id="rotate" title="向右旋轉"><i data-lucide="rotate-cw"></i></button>
   <input type="range" aria-label="縮放選取照片" id="zoom" min="1" max="4" step=".01" value="1">
   <button type="button" id="reset" title="重設構圖"><i data-lucide="undo-2"></i></button>
   <button type="button" id="remove" title="移除照片"><i data-lucide="trash-2"></i></button>
  </div>
  <div class="editrow formats">${formats.map(([label,r],i)=>`<button type="button" data-format="${i}">${label}</button>`).join('')}</div>
  <div class="editrow" id="layouts"></div>
  <div class="editrow finishing"><button type="button" id="fit">完整顯示</button><label>留白<input type="range" id="gap" min="0" max="4" step=".25" value="0"></label><button type="button" id="paper" aria-label="切換黑白背景"></button></div>
  <small id="hint">拖曳調整位置，雙指縮放。選取縮圖可個別編輯。</small>
 </div>
 <output id="editorStatus" aria-live="polite"></output>
</section>`

async function decode(file){
 const [meta,gps]=await Promise.all([exifr.parse(file,{reviveValues:false}).catch(()=>null),exifr.gps(file).catch(()=>null)])
 const source=await createImageBitmap(file)
 const img=document.createElement('canvas')
 const scale=Math.min(1,1920/Math.max(source.width,source.height))
 img.width=Math.max(1,Math.round(source.width*scale))
 img.height=Math.max(1,Math.round(source.height*scale))
 img.getContext('2d').drawImage(source,0,0,img.width,img.height)
 source.close()
 const thumb=document.createElement('canvas')
 thumb.width=100;thumb.height=100
 const edge=Math.min(img.width,img.height)
 thumb.getContext('2d').drawImage(img,(img.width-edge)/2,(img.height-edge)/2,edge,edge,0,0,100,100)
 const direction=meta?.GPSImgDirection
 const heading=Number.isFinite(direction)&&meta.GPSImgDirectionRef==='T'?Math.round(direction)%360:null
 return {img,heading,takenAt:exifTime(meta),thumb:thumb.toDataURL('image/jpeg',.8),gps,camera:cameraData(meta),rot:0,x:0,y:0,zoom:1,fit:false}
}

export function createEditor(form,change){
 const $=s=>form.querySelector(s), canvas=$('#preview'),stage=$('.stage')
 const shots=[]
 let active=0,mode=0,format=0,gap=0,dark=false,loading=false,raf=0
 let single=false
 const current=()=>shots[active]
 const cover=()=>single?current():shots[0]
 const visible=()=>single?[current()]:shots
 const direction=r=>r>1.02?'橫幅':r<.98?'直幅':'正方形'
 const ratio=()=>formats[format][1]||(cover().rot%2?cover().img.height/cover().img.width:cover().img.width/cover().img.height)
 const boxes=()=>cells(visible().length,mode,ratio())
 function draw(target,size){
  const r=ratio()
  const w=Math.max(1,Math.round(size*Math.min(1,r))),h=Math.max(1,Math.round(size*Math.min(1,1/r)))
  if(target.width!==w)target.width=w
  if(target.height!==h)target.height=h
  const ctx=target.getContext('2d')
  ctx.fillStyle=dark?'#111':'#fff'
  ctx.fillRect(0,0,w,h)
  ctx.imageSmoothingQuality=target===canvas?'medium':'high'
  const g=Math.min(w,h)*gap/100
  boxes().forEach(([x,y,cw,ch],i)=>{
   const s=visible()[i],img=s.img
   const X=x*(w-g)+g,Y=y*(h-g)+g,W=cw*(w-g)-g,H=ch*(h-g)-g
   const iw=s.rot%2?img.height:img.width,ih=s.rot%2?img.width:img.height
   const scale=(s.fit?Math.min:Math.max)(W/iw,H/ih)*s.zoom
   const dx=Math.abs(iw*scale-W)/2,dy=Math.abs(ih*scale-H)/2
   if(target===canvas)s.bounds={dx:dx/w,dy:dy/h}
   ctx.save()
   ctx.beginPath();ctx.rect(Math.round(X),Math.round(Y),Math.round(X+W)-Math.round(X),Math.round(Y+H)-Math.round(Y));ctx.clip()
   ctx.translate(X+W/2+s.x*dx,Y+H/2+s.y*dy)
   ctx.rotate(s.rot*Math.PI/2)
   ctx.drawImage(img,-img.width*scale/2,-img.height*scale/2,img.width*scale,img.height*scale)
   ctx.restore()
  })
 }
 function frame(){
  if(!shots.length)return
  const [x,y,w,h]=boxes()[single?0:active]
  const rect=canvas.getBoundingClientRect(),base=stage.getBoundingClientRect()
  Object.assign($('#frame').style,{left:rect.left-base.left+x*rect.width+'px',top:rect.top-base.top+y*rect.height+'px',width:w*rect.width+'px',height:h*rect.height+'px'})
 }
 const observer=new ResizeObserver(frame)
 observer.observe(canvas)
 function paint(){
  cancelAnimationFrame(raf)
  raf=requestAnimationFrame(()=>{if(shots.length)draw(canvas,1080)})
 }
 function select(i){
  active=i
  const s=current()
  $('#zoom').value=s.zoom
  $('#fit').setAttribute('aria-pressed',s.fit)
  $('#earlier').disabled=i===0
  $('#later').disabled=i===shots.length-1
  $('.strip').querySelectorAll('[data-index]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.index===i))
  frame()
 }
 function refresh(){
  const n=shots.length
  $('#workspace').hidden=!n
  $('#pick').hidden=!!n
  change(cover(),single?1:n,loading)
  $('#coverIndex').replaceChildren(new Option('組圖','all'),...shots.map((_,i)=>new Option('第 '+(i+1)+' 張',i)))
  $('#coverIndex').value=single?String(active):'all'
  $('#coverIndex').parentElement.hidden=n<2
  $('#includeSeries').hidden=!single||n<2
  $('#orientation').textContent=n?(format?'':'原圖 · ')+direction(ratio()):''
  if(!n)return
  $('.strip').innerHTML=shots.map((s,i)=>`<button type="button" data-index="${i}" aria-label="選取第 ${i+1} 張"><img draggable="false" src="${s.thumb}" alt=""></button>`).join('')+(n<6?'<button type="button" id="more" aria-label="加入照片">+</button>':'')
  $('.strip').onclick=e=>{
   const b=e.target.closest('button')
   if(b?.id==='more')$('#files').click()
   else if(b){
    if(single)choose(+b.dataset.index)
    else select(+b.dataset.index)
   }
  }
  $('.formats').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',format===i))
  $('#layouts').hidden=n===1||single
  $('#layouts').innerHTML=modes.map((label,i)=>`<button type="button" aria-label="${label}" title="${label}" data-mode="${i}" aria-pressed="${i===mode}">${diagram(cells(n,i,ratio()))}</button>`).join('')
  $('#gap').value=gap
  draw(canvas,1080)
  select(active)
 }
 function choose(index){
  single=index!=='all'
  if(single)active=Number(index)
  format=single?0:1
  gap=single?0:.75
  refresh()
 }
 $('#coverIndex').onchange=e=>choose(e.target.value)
 async function add(files){
  if(loading||!files?.length)return
  loading=true
  const status=$('#editorStatus'),old=shots.length
  const batch=Array.from(files).slice(0,6-old)
  change(cover(),old,true)
  let failed=0
  for(const file of batch){
   status.textContent=`讀取照片中　${shots.length-old+failed+1} / ${batch.length}`
   try{
    const shot=await decode(file)
    if(!form.isConnected)return
    shots.push(shot)
   }catch{failed++}
  }
  loading=false
  status.textContent=failed?'部分照片無法讀取，請改用 JPEG、PNG 或 WebP。':files.length>batch.length?'組圖最多 6 張。':''
  if(old<2&&shots.length>1){
   single=form.classList.contains('ig-ready')
   if(!single){if(!format)format=1;gap=.75}
  }
  refresh()
 }
 $('#files').onchange=e=>{add(Array.from(e.target.files));e.target.value=''}
 $('#pick').onclick=()=>$('#files').click()
 form.ondrop=e=>{e.preventDefault();add(e.dataTransfer.files)}
 $('.formats').onclick=e=>{if(e.target.dataset.format!=null){format=+e.target.dataset.format;refresh()}}
 $('#layouts').onclick=e=>{const b=e.target.closest('button');if(b){mode=+b.dataset.mode;refresh()}}
 $('#zoom').oninput=e=>{current().zoom=+e.target.value;paint()}
 $('#gap').oninput=e=>{gap=+e.target.value;paint()}
 $('#paper').onclick=e=>{dark=!dark;e.currentTarget.classList.toggle('black',dark);if(!gap)gap=1;$('#gap').value=gap;paint()}
 function reset(){Object.assign(current(),{x:0,y:0,zoom:1});select(active);paint()}
 $('#fit').onclick=()=>{current().fit=!current().fit;reset()}
 $('#reset').onclick=()=>{Object.assign(current(),{fit:false,rot:0});reset();refresh()}
 $('#rotate').onclick=()=>{current().rot=(current().rot+1)%4;reset();refresh()}
 function swap(i){[shots[i],shots[active]]=[shots[active],shots[i]];active=i;refresh()}
 $('#earlier').onclick=()=>swap(active-1)
 $('#later').onclick=()=>swap(active+1)
 $('#remove').onclick=()=>{
  const [s]=shots.splice(active,1);s.img.width=0
  active=Math.max(0,Math.min(active,shots.length-1))
  if(shots.length<=1){single=false;$('#series').checked=false;mode=0;gap=0;format=0}
  refresh()
 }
 const pointers=new Map()
 const distance=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)}
 canvas.onpointerdown=e=>{
  const r=canvas.getBoundingClientRect()
  const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height
  if(!pointers.size&&!single)select(Math.max(0,boxes().findIndex(([a,b,w,h])=>x>=a&&x<=a+w&&y>=b&&y<=b+h)))
  canvas.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId,e)
  stage.classList.add('moving')
 }
 canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return
  const s=current(),old=pointers.get(e.pointerId)
  const prev=pointers.size===2?distance():0
  pointers.set(e.pointerId,e)
  if(prev){
   s.zoom=clamp(s.zoom*distance()/prev,1,4)
   $('#zoom').value=s.zoom
  }else{
   const {dx,dy}=s.bounds
   if(dx>.0001)s.x=clamp(s.x+(e.clientX-old.clientX)/canvas.clientWidth/dx,-1,1)
   if(dy>.0001)s.y=clamp(s.y+(e.clientY-old.clientY)/canvas.clientHeight/dy,-1,1)
  }
  paint()
 }
 canvas.onlostpointercapture=e=>{pointers.delete(e.pointerId);if(!pointers.size)stage.classList.remove('moving')}
 return {add,dispose(){observer.disconnect();cancelAnimationFrame(raf);for(const s of shots)s.img.width=0;shots.length=0},
 series(){
  if(!single||!$('#series').checked)return []
  return shots.filter(s=>s!==current()).map(encodeShot)
 },
 export(){
  if(!shots.length||loading)return null
  const output=document.createElement('canvas')
  for(const size of [1920,1600,1280]){
   draw(output,size)
   for(const quality of [.91,.82,.7]){
    const result=output.toDataURL('image/jpeg',quality)
    if(result.startsWith('data:image/jpeg')&&result.length<2796200)return result
   }
  }
  return null
 }}
}

function encodeShot(shot){
  for(const quality of [.91,.82,.7,.55]){
   const img=shot.img.toDataURL('image/jpeg',quality)
   if(img.startsWith('data:image/jpeg')&&img.length<2796200)return {img,camera:shot.camera,takenAt:shot.takenAt}
  }
  throw Error('照片超過 2 MB')
}

export async function albumPhoto(file){
 const shot=await decode(file)
 try{return encodeShot(shot)}finally{shot.img.width=0}
}
