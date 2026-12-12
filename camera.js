// Keep only the fields displayed on the site. GPS is stored separately after confirmation.
function positive(value){
 const n=Number(Array.isArray(value)?value[0]:value)
 return Number.isFinite(n)&&n>0&&n<1e9?n:null
}
export function cameraData(meta){
 if(!meta)return null
 const apex=(v,scale)=>Number.isFinite(v)?positive(2**(v*scale)):null
 const data={
  model:typeof meta.Model==='string'?meta.Model.trim().slice(0,60):'',
  aperture:positive(meta.FNumber)??apex(meta.ApertureValue,.5),
  seconds:positive(meta.ExposureTime)??apex(meta.ShutterSpeedValue,-1),
  iso:positive(meta.ISO)??positive(meta.PhotographicSensitivity)??positive(meta.ISOSpeedRatings),
  mm:positive(meta.FocalLength)
 }
 return Object.values(data).some(Boolean)?data:null
}
function shutter(t){
 if(!t)return '—'
 const reciprocal=Math.round(1/t)
 if(t<=.5&&Math.abs(t*reciprocal-1)<.015)return `1/${reciprocal} s`
 return `${Number(t.toPrecision(4))} s`
}
export function cameraFields(data){
 const {aperture,seconds,iso,mm}=data||{}
 return [
  ['光圈',aperture?`f/${+aperture.toFixed(2)}`:'—'],
  ['快門',shutter(seconds)],
  ['ISO',iso?String(Math.round(iso)):'—'],
  ['焦距',mm?`${+mm.toFixed(2)} mm`:'—']
 ]
}
export function issueCamera(body){
 const row=body.match(/^PhotoMap-EXIF: (.{1,600})\r?$/m)
 if(!row)return null
 try{
  const d=JSON.parse(row[1])
  return cameraData({Model:d.model,FNumber:d.aperture,ExposureTime:d.seconds,ISO:d.iso,FocalLength:d.mm})
 }catch{return null}
}
