const repo='yangphototw/PhotoMap-Photos'
const id=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
export let endpoint=''
export const owned=new Set(JSON.parse(localStorage.getItem('published')||'[]'))
export async function connect(){
 try{
  const r=await fetch('./uploads.json',{cache:'no-store'})
  const {url}=await r.json()
  if(!/^https:\/\/photomap-uploads\.[a-z0-9-]+\.workers\.dev$/.test(url))return
  const status=await fetch(url+'/health',{signal:AbortSignal.timeout(6000)})
  if((await status.json()).ready)endpoint=url
 }catch{}
}
function spot(row){
 if(!id.test(row.id))throw Error('投稿編號錯誤')
 return {...row,community:true,img:`https://raw.githubusercontent.com/${repo}/main/photos/${row.id}.jpg`}
}
export async function recent(){
 const r=await fetch(endpoint+'/spots',{signal:AbortSignal.timeout(9000)})
 if(!r.ok)throw Error()
 return (await r.json()).map(spot)
}
export async function submit(s){
 const {img,title,note,camera,lat,lng,heading,id,author}=s
 const form=new FormData()
 const photo=await (await fetch(img)).blob()
 if(photo.size>2097152)throw Error('照片超過 2 MB，請縮小後再試')
 form.append('spot',JSON.stringify({id,title,note,camera,lat,lng,heading,author:author==='我'?'':author}))
 form.append('photo',photo,'upload.jpg')
 const response=await fetch(endpoint+'/upload',{method:'POST',body:form,signal:AbortSignal.timeout(45000)})
 const data=await response.json()
 if(!response.ok)throw Error(data.error||'上傳失敗，請稍後重試')
 const published=spot(data)
 owned.add(id)
 try{localStorage.setItem('published',JSON.stringify([...owned]))}catch{}
 return {...published,img}
}
