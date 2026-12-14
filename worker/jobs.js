// Pending JPEG data is split below SQLite's per-row limit. Only committed media
// becomes visible. IDs preallocated by Drive make interrupted writes retryable.
import {admit,duplicate,hidden} from './moderation.js'
export const maxBytes=256*1024*1024
export function setup(db){
 db.run("CREATE TABLE IF NOT EXISTS jobs(job TEXT PRIMARY KEY,spot TEXT,body TEXT,bytes INTEGER,due INTEGER,tries INTEGER,created INTEGER)")
 db.run("CREATE UNIQUE INDEX IF NOT EXISTS active_spot ON jobs(spot)")
 db.run("CREATE TABLE IF NOT EXISTS chunks(job TEXT,n INTEGER,part INTEGER,bytes BLOB,PRIMARY KEY(job,n,part))")
 db.run("CREATE TABLE IF NOT EXISTS receipts(job TEXT PRIMARY KEY,spot TEXT,status INTEGER,stamp INTEGER)")
 db.run("CREATE INDEX IF NOT EXISTS expiry ON receipts(stamp)")
 db.run("CREATE TABLE IF NOT EXISTS counters(name TEXT PRIMARY KEY,value INTEGER)")
}
export function count(db,name,amount=1){
 db.run('INSERT INTO counters VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=value+excluded.value',name,amount)
}
export function stats(db,cap){
 const {bytes,count:files}=db.one('SELECT * FROM usage')
 const {waiting,staged,oldest}=db.one('SELECT count(*) waiting,coalesce(sum(bytes),0) staged,min(created) oldest FROM jobs')
 const totals=Object.fromEntries(db.run('SELECT * FROM counters').map(x=>[x.name,x.value]))
 return {cap,bytes,files,waiting,staged,oldest,active:db.active||0,viewers:db.ctx.getWebSockets?.().length||0,...totals}
}
export function receipt(db,job){
 const done=db.one('SELECT * FROM receipts WHERE job=?',job)
 if(done){
  if(hidden(db,done.spot))return Response.json({error:'投稿已下架'},{status:403})
  if(done.status!==200)return Response.json({error:'雲端儲存未完成，請從本機副本重試。'},{status:done.status})
  return Response.json(JSON.parse(db.one('SELECT data FROM spots WHERE id=?',done.spot).data))
 }
 if(db.one('SELECT 1 FROM jobs WHERE job=?',job))return Response.json({job},{status:202})
 return Response.json({error:'查無排隊紀錄，請重試。'},{status:404})
}
export async function enqueue(db,input,files,cap){
 const {job,item}=input
 const buffers=await Promise.all(files.map(f=>f.arrayBuffer()))

 // Schedule first: a process restart must not leave an accepted request orphaned.
 const wake=Date.now()+250
 if((await db.storage.getAlarm?.()??Infinity)>wake)await db.storage.setAlarm(wake)
 return db.storage.transactionSync(()=>{
  const existing=receipt(db,job)
  if(existing.status!==404)return existing
  if(db.one('SELECT 1 FROM jobs WHERE spot=?',item.id))return Response.json({error:'這個景點正在更新，請保留草稿並稍後重試。'},{status:409})
  const {old}=db.prepare(input,files)
  if(old&&!input.editing)return Response.json(old)
  const refs=buffers.map((_,i)=>duplicate(db,input,i))
  const added=buffers.reduce((a,b,i)=>a+(refs[i]?0:b.byteLength),0)
  const {waiting,staged}=db.one('SELECT count(*) waiting,coalesce(sum(bytes),0) staged FROM jobs')
  if(waiting>=120||staged+added>maxBytes)return Response.json({error:'上傳排隊中，請稍後重試。'},{status:429})
  const usage=db.one('SELECT * FROM usage')
  if(usage.bytes+added>cap)return Response.json({error:'拾景已達 1 TB 上限'},{status:507})
  const flag=input.flag
  admit(db,input,files.length)
  if(flag)input.flag=flag
  let fresh=0
  const media=buffers.map((buf,n)=>{
   const id=crypto.randomUUID()
   db.run('INSERT INTO media VALUES(?,?,?,0)',id,refs[n]||null,buf.byteLength)
   if(input.prints)db.run('INSERT INTO prints VALUES(?,?,?)',input.prints[n],item.id,id)
   if(refs[n])return {id,size:buf.byteLength,reuse:true}
   for(let offset=0;offset<buf.byteLength;offset+=524288){
    db.run('INSERT INTO chunks VALUES(?,?,?,?)',job,n,offset,buf.slice(offset,offset+524288))
   }
   return {id,size:buf.byteLength,folder:Math.floor((usage.count+fresh++)/10000)}
  })
  db.run('UPDATE usage SET bytes=bytes+?,count=count+?',added,fresh)
  db.run('INSERT INTO jobs VALUES(?,?,?,?,?,0,?)',job,item.id,JSON.stringify({input,media}),added,Date.now(),Date.now())
  count(db,'accepted')
  return Response.json({job},{status:202})
 })
}
function finish(db,row,status){
 if(status!==200)db.run('DELETE FROM prints WHERE spot=? AND media IN (SELECT id FROM media WHERE published=0)',row.spot)
 db.run('DELETE FROM chunks WHERE job=?',row.job)
 db.run('DELETE FROM jobs WHERE job=?',row.job)
 db.run('INSERT INTO receipts VALUES(?,?,?,?)',row.job,row.spot,status,Date.now())
 count(db,status===200?'completed':'failed')
}
async function processOne(db,row){
 const body=JSON.parse(row.body)
 const {input,media}=body
 db.active=(db.active||0)+1
 try{
  const fresh=media.filter(m=>!m.reuse)
  if(fresh.length&&!fresh[0].remote){
   const ids=await db.allocate(fresh.length)
   fresh.forEach((m,i)=>{m.remote=ids[i]})
   db.run('UPDATE jobs SET body=? WHERE job=?',JSON.stringify(body),row.job)
  }
  for(const [n,m] of media.entries()){
   if(db.one('SELECT remote FROM media WHERE id=?',m.id)?.remote)continue
   const file=new Blob(db.run('SELECT bytes FROM chunks WHERE job=? AND n=? ORDER BY part',row.job,n).map(x=>x.bytes),{type:'image/jpeg'})
   if(file.size!==m.size)throw Error('Incomplete file')
   await db.upload(m.id,file,m)
  }
  const result=db.storage.transactionSync(()=>{
   const {album,indices}=db.prepare(input,media)
   for(const [i,m] of media.entries())album.push({id:m.id,size:m.size,camera:input.cameras[i],drive:true})
   const saved=db.commit(input,album,indices,row.bytes,media.map(m=>m.id))
   finish(db,row,200)
   return saved
  })
  db.notify(result)
 }catch(e){
  if(row.tries<4&&![400,403,409].includes(e.status)){
   db.run('UPDATE jobs SET tries=tries+1,due=? WHERE job=?',Date.now()+5000*2**row.tries,row.job)
   count(db,'retries')
  }else{
   // A timed-out Drive write may exist even if no response arrived.
   db.storage.transactionSync(()=>finish(db,row,e.status===409?409:422))
  }
 }finally{db.active--}
}
export async function drain(db){
 const now=Date.now()
 const jobs=db.run('SELECT * FROM jobs WHERE due<=? ORDER BY due,created LIMIT 4',now)
 if(jobs.length){
  await db.storage.setAlarm(now+120000)
  await Promise.all(jobs.map(job=>processOne(db,job)))
 }
 db.run('DELETE FROM receipts WHERE stamp<?',now-7*86400000)
 const next=db.one('SELECT min(due) due FROM jobs').due
 if(next!=null)await db.storage.setAlarm(Math.max(Date.now()+150,next))
}
