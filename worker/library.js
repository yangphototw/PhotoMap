// One SQLite-backed catalog for the public map. Drive IDs never come from clients.
import {setup,stats,enqueue,drain,receipt,count} from './jobs.js'
import {setupPolicy,admit,duplicate,register,hidden,moderate,report} from './moderation.js'
export const CAP=1_000_000_000_000
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const api='https://www.googleapis.com/drive/v3/files'
function requireOK(ok,message='雲端照片庫暫時無法使用',status=503){
 if(!ok)throw Object.assign(new Error(message),{status})
}
export class PhotoLibrary {
 constructor(ctx,env){
  this.storage=ctx.storage
  this.ctx=ctx
  this.sql=ctx.storage.sql
  this.env=env
  this.tail=Promise.resolve()
  this.run('CREATE TABLE IF NOT EXISTS spots(seq INTEGER PRIMARY KEY, id TEXT UNIQUE, data TEXT NOT NULL)')
  this.run("CREATE INDEX IF NOT EXISTS latitude ON spots(json_extract(data,'$.lat'),json_extract(data,'$.lng'))")
  this.run('CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY, remote TEXT, size INTEGER, published INTEGER)')
  this.run('CREATE TABLE IF NOT EXISTS folders(n INTEGER PRIMARY KEY, remote TEXT)')
  this.run('CREATE TABLE IF NOT EXISTS usage(bytes INTEGER, count INTEGER)')
  this.run('INSERT INTO usage SELECT 0,0 WHERE NOT EXISTS (SELECT 1 FROM usage)')
  this.run('CREATE TABLE IF NOT EXISTS config(k TEXT PRIMARY KEY, v TEXT)')
  this.run("CREATE INDEX IF NOT EXISTS portfolio_idx ON spots(json_extract(data,'$.photographer'))")
  this.run("CREATE INDEX IF NOT EXISTS place_idx ON spots(coalesce(json_extract(data,'$.placeId'),id))")
  setup(this)
  setupPolicy(this)
 }
 run(q,...args){return this.sql.exec(q,...args).toArray()}
 one(q,...args){return this.run(q,...args)[0]}
 serial(fn){
  const result=this.tail.then(fn)
  this.tail=result.catch(()=>{})
  return result
 }
 async init(){
  if(this.one("SELECT v FROM config WHERE k='root'")?.v){
   requireOK(this.one("SELECT v FROM config WHERE k='root'").v===this.owner.root)
   return
  }
  const rows=await this.legacyRows()
  await this.storage.setAlarm(Date.now()+5000)
  this.run("INSERT OR REPLACE INTO config VALUES('migrating','1')")
  this.storage.transactionSync(()=>{
   for(const row of rows.reverse()){
    requireOK(uuid.test(row.id))
    this.run('INSERT INTO spots(id,data) VALUES(?,?)',row.id,JSON.stringify(row))
    if(!row.editHash)this.run("INSERT INTO config VALUES(?,?)",'claim:'+row.id,row.id)
   }
   this.run("INSERT INTO config VALUES('root',?)",this.owner.root)
  })
 }
 async legacyRows(){
  const r=await fetch('https://api.github.com/repos/yangphototw/PhotoMap-Photos/contents/index.json',{
   headers:{'User-Agent':'PhotoMap-Worker',Accept:'application/vnd.github.raw+json',Authorization:'Bearer '+this.env.PHOTOS_TOKEN}
  })
  requireOK(r.ok)
  const rows=await r.json()
  requireOK(Array.isArray(rows))
  return rows
 }
 async refreshClaims(){
  const pending=this.run("SELECT v FROM config WHERE k LIKE 'claim:%'")
  if(!pending.length)return
  const rows=await this.legacyRows()
  for(const {v:id} of pending){
   const hash=rows.find(r=>r.id===id)?.editHash
   if(!/^[0-9a-f]{64}$/.test(hash))continue
   const data=JSON.parse(this.one('SELECT data FROM spots WHERE id=?',id).data)
   if(!data.editHash)this.run('UPDATE spots SET data=? WHERE id=?',JSON.stringify({...data,editHash:hash}),id)
   this.run('DELETE FROM config WHERE k=?','claim:'+id)
  }
 }
 async alarm(){
  await drain(this)
  if(!this.one("SELECT v FROM config WHERE k='migrating'"))return
  // Copy the original GitHub library once. Leave source files intact for old URLs.
  await this.serial(async()=>{
   await this.init()
   const cursor=Number(this.one("SELECT v FROM config WHERE k='copied'")?.v||0)
   const entry=this.one('SELECT seq,data FROM spots WHERE seq>? ORDER BY seq LIMIT 1',cursor)
   if(!entry){this.run("DELETE FROM config WHERE k='migrating'");return}
   const row=JSON.parse(entry.data)
   const photos=row.photos||[{id:row.id,camera:row.camera,size:row.size}]
   for(const photo of photos){
    if(photo.drive)continue
    requireOK(uuid.test(photo.id))
    const r=await fetch('https://raw.githubusercontent.com/yangphototw/PhotoMap-Photos/main/photos/'+photo.id+'.jpg')
    requireOK(r.ok)
    const file=await r.blob()
    requireOK(file.type.startsWith('image/jpeg')&&file.size===photo.size)
    const id=crypto.randomUUID()
    await this.upload(id,file)
    photo.id=id
    photo.drive=true
   }
   row.photos=photos
   this.storage.transactionSync(()=>{
    for(const p of photos)this.run('UPDATE media SET published=1 WHERE id=?',p.id)
    this.run('UPDATE spots SET data=? WHERE seq=?',JSON.stringify(row),entry.seq)
    this.run("INSERT OR REPLACE INTO config VALUES('copied',?)",String(entry.seq))
   })
   await this.storage.setAlarm(Date.now()+3000)
  })
 }
 get owner(){return JSON.parse(this.env.DRIVE_OWNER)}
 async token(){
  if(Date.now()<this.until)return this.access
  if(!this.refreshing)this.refreshing=this.refreshToken().finally(()=>{this.refreshing=null})
  return this.refreshing
 }
 async refreshToken(){
  const {client_id,client_secret,refresh_token}=this.owner
  const res=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id,client_secret,refresh_token,grant_type:'refresh_token'})})
  requireOK(res.ok,'雲端硬碟連線失效，請通知管理員')
  const data=await res.json()
  requireOK(data.access_token)
  this.until=Date.now()+(data.expires_in-120)*1000
  return this.access=data.access_token
 }
 async drive(url,options={}){
  const res=await fetch(url,{signal:AbortSignal.timeout(25000),...options,headers:{...options.headers,Authorization:'Bearer '+await this.token()}})
  if(res.status===401)this.until=0
  if(res.status===409&&options.method==='POST')throw Object.assign(Error('Drive conflict'),{driveConflict:true})
  requireOK(res.ok)
  return res
 }
 async allocate(n){
  const res=await this.drive(api+'/generateIds?space=drive&count='+n)
  const {ids}=await res.json()
  requireOK(ids?.length===n)
  return ids
 }
 async folder(n){
  let folder=this.one('SELECT remote FROM folders WHERE n=?',n)?.remote
  if(!folder){
   const r=await this.drive(api+'?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    name:'Photos-'+String(n+1).padStart(4,'0'),parents:[this.owner.root],mimeType:'application/vnd.google-apps.folder'
   })})
   folder=(await r.json()).id
   requireOK(folder)
   this.run('INSERT INTO folders VALUES(?,?)',n,folder)
  }
  return folder
 }
 async upload(id,blob,reserved){
  const {bytes,count}=this.one('SELECT * FROM usage')
  requireOK(reserved||bytes+blob.size<=CAP,'拾景已達 1 TB 上限',507)
  const n=reserved?.folder??Math.floor(count/10000)
  if(!reserved)this.storage.transactionSync(()=>{
   this.run('INSERT INTO media VALUES(?,NULL,?,0)',id,blob.size)
   this.run('UPDATE usage SET bytes=bytes+?,count=count+1',blob.size)
  })
  const folder=await this.serialFolder(n)
  const boundary='pm'+crypto.randomUUID()
  const meta=JSON.stringify({id:reserved?.remote,name:id+'.jpg',parents:[folder],mimeType:'image/jpeg'})
  const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+meta+'\r\n--'+boundary+'\r\nContent-Type: image/jpeg\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n'])
  const res=await this.drive('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body}).catch(e=>{
   if(!e.driveConflict||!reserved)throw e
   return this.drive(api+'/'+encodeURIComponent(reserved.remote)+'?fields=id,size')
  })
  const remote=await res.json()
  requireOK(remote.id&&Number(remote.size)===blob.size)
  this.run('UPDATE media SET remote=? WHERE id=?',remote.id,id)
 }
 serialFolder(n){
  this.folders??=new Map()
  if(!this.folders.has(n))this.folders.set(n,this.folder(n).finally(()=>this.folders.delete(n)))
  return this.folders.get(n)
 }
 prepare(input,files){
  const {item,hash,editing,version,order,cameras}=input
  const old=JSON.parse(this.one('SELECT data FROM spots WHERE id=?',item.id)?.data||'null')
  requireOK(!hidden(this,item.id),'投稿已下架',403)
  if(editing)requireOK(old,'景點已不存在',404)
  if(old){
   requireOK(old.editHash===hash&&hash,'此瀏覽器沒有編輯權限',403)
   if(!editing)return {old}
   requireOK((old.version||0)===version,'已有更新，請重新整理後再編輯',409)
  }
  if(item.placeId&&item.placeId!==item.id&&item.placeId!==old?.placeId){
   const parent=JSON.parse(this.one('SELECT data FROM spots WHERE id=?',item.placeId)?.data||'null')
   requireOK(!hidden(this,item.placeId)&&parent&&(!parent.placeId||parent.placeId===parent.id),'這個景點已變更，請重新選擇',400)
   if(old)requireOK(!this.one("SELECT 1 FROM spots WHERE coalesce(json_extract(data,'$.placeId'),id)=? AND id<>? LIMIT 1",item.id,item.id),'已有其他作品加入此景點，無法移到另一個景點',400)
  }
  const album=old?(old.photos||[{id:old.id,camera:old.camera,size:old.size}]):[]
  const count=album.length+files.length
  requireOK(count>0||!!(item.post??old?.post),'請提供照片或 IG 貼文。',400)
  requireOK(count<=8,'每個景點最多 8 張照片',400)
  if(item.shotTimes)requireOK(item.shotTimes.length===Math.max(1,count),'拍攝時間與照片數量不符',400)
  const indices=order??Array.from({length:count},(_,i)=>i)
  requireOK(Array.isArray(indices)&&indices.length===count&&new Set(indices).size===count&&indices.every(i=>Number.isInteger(i)&&i>=0&&i<count),'照片順序無效',400)
  return {old,album,indices}
 }
 async save(input,files){
  const {item,editing,cameras}=input
  const {old,album,indices}=this.prepare(input,files)
  if(old&&!editing)return old
  const refs=files.map((_,i)=>duplicate(this,input,i))
  const added=files.reduce((sum,file,i)=>sum+(refs[i]?0:file.size),0)
  requireOK(this.one('SELECT bytes FROM usage').bytes+added<=CAP,'拾景已達 1 TB 上限',507)
  const flag=input.flag
  admit(this,input,files.length)
  if(flag)input.flag=flag
  const ids=[]
  for(const [i,file] of files.entries()){
   const id=crypto.randomUUID()
   if(refs[i])this.run('INSERT INTO media VALUES(?,?,?,0)',id,refs[i],file.size)
   else await this.upload(id,file)
   ids.push(id)
   album.push({id,size:file.size,camera:cameras[i],drive:true})
  }
  const row=this.storage.transactionSync(()=>this.commit(input,album,indices,added,ids))
  this.notify(row)
  return row
 }
 commit(input,album,indices,added,ids){
  register(this,input,ids)
  const {item,hash}=input
  const old=JSON.parse(this.one('SELECT data FROM spots WHERE id=?',item.id)?.data||'null')
  const photos=indices.map(i=>album[i])
  if(!item.shotTimes&&old?.shotTimes)item.shotTimes=indices.length?indices.map(i=>old.shotTimes[i]||''):old.shotTimes
  const row={collaborators:old?.collaborators||[],post:old?.post||'',placeId:old?.placeId||item.id,photographer:old?.photographer||'',instagram:old?.instagram||'',...item,editHash:hash,version:(old?.version||0)+1,time:old?.time??item.time,updated:Date.now(),size:(old?.size||0)+added,camera:photos[0]?.camera??null,photos}
   for(const id of ids)this.run('UPDATE media SET published=1 WHERE id=?',id)
   this.run('INSERT INTO spots(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',item.id,JSON.stringify(row))
  return row
 }
 notify(row){
  const text=JSON.stringify({id:row.id,version:row.version,...(hidden(this,row.id)?{hidden:true}:{})})
  for(const ws of this.ctx.getWebSockets?.()||[])try{ws.send(text)}catch{}
 }
 webSocketMessage(ws){ws.close(1008,'Read only')}
 webSocketClose(ws){ws.close()}
 webSocketError(ws){ws.close()}
 async fetch(req){
  try{
   const u=new URL(req.url)
   if(u.pathname==='/events'){
    const [client,server]=Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    return new Response(null,{status:101,webSocket:client})
   }
   if(u.pathname==='/access')return new Response(null,{status:this.one('SELECT 1 FROM media WHERE id=? AND published=1',u.searchParams.get('id'))?204:404})
   if(u.pathname==='/admin'||u.pathname==='/report'){
    const {body,actor}=await req.json()
    return this.serial(()=>Response.json(u.pathname==='/admin'?moderate(this,body,actor):report(this,body,actor))).catch(e=>Response.json({error:e.status?e.message:'操作失敗'},{status:e.status||503}))
   }
   if(u.pathname==='/monitor')return Response.json(stats(this,CAP))
   if(u.pathname==='/job')return receipt(this,u.searchParams.get('job'))
   if(u.pathname==='/photo'||u.pathname==='/private-photo'){
    const photo=this.one('SELECT remote FROM media WHERE id=?'+(u.pathname==='/photo'?' AND published=1':''),u.searchParams.get('id'))
    requireOK(photo?.remote,'找不到照片',404)
    const target=api+'/'+encodeURIComponent(photo.remote)
    count(this,'mediaReads')
    const view=u.searchParams.get('view')
    if(view==='thumb'||view==='card'){
     try{
      const info=await this.drive(target+'?fields=thumbnailLink')
      const link=new URL((await info.json()).thumbnailLink)
      requireOK(link.protocol==='https:'&&/^lh\d+\.googleusercontent\.com$/.test(link.hostname))
      if(/=s\d+$/.test(link.pathname))link.pathname=link.pathname.replace(/=s\d+$/,view==='card'?'=s960':'=s200')
      else requireOK(view==='thumb')
      const preview=await this.drive(link,{redirect:'manual'})
      const type=preview.headers.get('Content-Type')
      requireOK(['image/jpeg','image/webp','image/png'].includes(type))
      return new Response(preview.body,{headers:{'Content-Type':type,'Cache-Control':'public,max-age=604800','Access-Control-Allow-Origin':'*'}})
     }catch{/* Drive may still be preparing its thumbnail. */}
    }
    const res=await this.drive(target+'?alt=media')
    requireOK(res.headers.get('Content-Type')?.startsWith('image/jpeg'))
    return new Response(res.body,{headers:{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=86400','Access-Control-Allow-Origin':'*'}})
   }
   if(!this.one("SELECT v FROM config WHERE k='root'"))await this.serial(()=>this.init())
   if(u.pathname==='/spots'){
    if(Date.now()>(this.nextClaimCheck||0)){
     this.nextClaimCheck=Date.now()+30000
     this.serial(()=>this.refreshClaims()).catch(()=>{})
    }
    const cursor=Number(u.searchParams.get('before'))||Number.MAX_SAFE_INTEGER
    const filters=['seq<?','NOT EXISTS (SELECT 1 FROM authors WHERE spot=spots.id AND hidden=1)'],args=[cursor]
    for(const [param,column] of [['place',"coalesce(json_extract(data,'$.placeId'),id)"],['photographer',"json_extract(data,'$.photographer')"]]){
     if(!u.searchParams.has(param))continue
     const id=u.searchParams.get(param)
     requireOK(uuid.test(id),'查詢編號無效',400)
     filters.push(column+'=?');args.push(id)
    }
    if(u.searchParams.has('bounds')){
     const limits=u.searchParams.get('bounds').split(',').map(Number)
     requireOK(limits.length===4&&limits.every(Number.isFinite),'範圍無效',400)
     filters.push("json_extract(data,'$.lat') BETWEEN ? AND ? AND json_extract(data,'$.lng') BETWEEN ? AND ?")
     args.push(...limits)
    }
    if(u.searchParams.has('ids')){
     const ids=u.searchParams.get('ids').split(',')
     requireOK(ids.length<=80&&ids.every(id=>uuid.test(id)),'編號無效',400)
     filters.push('id IN (SELECT value FROM json_each(?))')
     args.push(JSON.stringify(ids))
    }
    const q=u.searchParams.get('q')?.trim().slice(0,80)
    if(q){
     filters.push("instr(replace(lower(json_extract(data,'$.title')||' '||json_extract(data,'$.author')||' @'||coalesce(json_extract(data,'$.instagram'),'')||' '||coalesce((SELECT group_concat('@'||value,' ') FROM json_each(data,'$.collaborators')),'')),'臺','台'),?)>0")
     args.push(q.toLowerCase().replaceAll('臺','台'))
    }
    const page=this.run('SELECT seq,data FROM spots WHERE '+filters.join(' AND ')+' ORDER BY seq DESC LIMIT 201',...args)
    const headers=page.length>200?{'X-Next':String(page[199].seq)}:{}
    return Response.json(page.slice(0,200).map(x=>JSON.parse(x.data)),{headers})
   }
   if(u.pathname==='/upload'){
    const size=Number(req.headers.get('X-Upload-Size'))||0
    this.ingress??=0
    requireOK(this.ingress+size<=32*1024*1024+65536,'投稿繁忙，請稍後再試。',429)
    this.ingress+=size
    try{
    const form=await req.formData()
    const input=JSON.parse(form.get('input')),files=form.getAll('photo')
    return await this.serial(async()=>{
     await this.init()
     if(input.job)return enqueue(this,input,files,CAP)
     requireOK(!this.one('SELECT 1 FROM jobs WHERE spot=?',input.item.id),'這個景點正在更新，請稍後重試。',409)
     return Response.json(await this.save(input,files))
    })
    }finally{this.ingress-=size}
   }
   return new Response(null,{status:404})
  }catch(e){return Response.json({error:e.status?e.message:'雲端照片庫暫時無法使用'},{status:e.status||503})}
 }
}
