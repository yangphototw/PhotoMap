// Camera wall-clock time. Do not infer an offset from the viewer's device.
export function validTime(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)||value.startsWith('0000'))return false
 const d=new Date(value+':00Z')
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,16)===value
}
export function exifTime(meta){
 for(const raw of [meta?.DateTimeOriginal,meta?.CreateDate]){
  if(typeof raw!=='string')continue
  const value=raw.slice(0,16).replace(/^(\d{4}):(\d{2}):(\d{2}) /,'$1-$2-$3T')
  if(validTime(value))return value
 }
 return ''
}
export function timeLabel(value){
 return validTime(value)?'<time datetime="'+value+'">拍攝於 '+value.replaceAll('-','/').replace('T',' ')+'</time>':''
}
export const timeField=`<div class="capture"><label for="takenAt">拍攝時間</label><input id="takenAt" type="datetime-local" step="60" min="0001-01-01T00:00" max="9999-12-31T23:59"><button type="button" aria-label="清除拍攝時間" hidden>×</button></div>`
export function setupTime(form){
 const input=form.querySelector('#takenAt'),clear=form.querySelector('.capture button')
 let current
 const update=()=>{clear.hidden=!input.value}
 input.oninput=()=>{
  if(current)current.takenAt=input.value
  update()
 }
 clear.onclick=()=>{input.value='';input.oninput()}
 return shot=>{
  current=shot
  input.value=shot.takenAt||''
  update()
 }
}
