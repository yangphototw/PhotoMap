// Offline check of real catalog and queue logic. No network or production data.
import {DatabaseSync} from 'node:sqlite'
import {PhotoLibrary} from './library.js'
import {PrivateChoices} from './preferences.js'
import assert from 'node:assert/strict'
const db=new DatabaseSync(':memory:')
const sql={exec(q,...args){
 const result=db.prepare(q).all(...args.map(a=>a instanceof ArrayBuffer?new Uint8Array(a):a))
 return {toArray:()=>result}
}}
const ctx={storage:{sql,async setAlarm(){},transactionSync(fn){
 db.exec('BEGIN')
 try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}
}}}
let active=0,peak=0,failed=false,events=0
ctx.getWebSockets=()=>[{send(){events++}}]
const env={DRIVE_OWNER:JSON.stringify({root:'mock'})}
function newInstance(){
 const lib=new PhotoLibrary(ctx,env)
 lib.allocate=async n=>Array.from({length:n},()=>crypto.randomUUID())
 lib.drive=async(url,options)=>{
  if(url.includes('uploadType')){
   active++;peak=Math.max(peak,active)
   await new Promise(r=>setTimeout(r,8))
   active--
   if(!failed){failed=true;throw Error('Mock transient error')}
   return Response.json({id:'mock',size:600000})
  }
  return Response.json({id:'folder'})
 }
 return lib
}
let lib=newInstance()
lib.run("INSERT INTO config VALUES('root','mock')")
const request=(path,init)=>lib.fetch(new Request('https://test/'+path,init))
const post=(id,job=crypto.randomUUID(),editing=false)=>{
 const body=new FormData()
 body.set('input',JSON.stringify({job,item:{id,title:'Test',lat:25,lng:121,time:Date.now()},editing,hash:'own',cameras:[],version:1}))
 if(!editing)body.set('photo',new Blob([new Uint8Array(600000)]),'x.jpg')
 return request('upload',{method:'POST',body})
}
const ids=Array.from({length:100},()=>crypto.randomUUID())
const replies=await Promise.all(ids.map(id=>post(id)))
assert.deepEqual([...new Set(replies.map(r=>r.status))],[202])
const first=(await replies[0].json()).job
assert.equal((await post(ids[0],first)).status,202)
assert.equal(lib.one('SELECT count FROM usage').count,100)
lib=newInstance()
for(let i=0;i<12;i++)await lib.alarm()
const writes=lib.alarm()
const reads=await Promise.all(Array.from({length:1000},async()=>{
 const res=await request('spots')
 assert.equal(res.status,200)
 const list=await res.json()
 assert(list.length>=47&&list.every(s=>s.photos.length===1&&s.version===1))
 return list.length
}))
await writes
for(let i=0;i<20&&lib.one('SELECT 1 FROM jobs');i++){
 lib.run('UPDATE jobs SET due=0')
 await lib.alarm()
}
assert.equal((await request('job?job='+first)).status,200)
assert.equal(lib.one('SELECT count(*) n FROM spots').n,100)
assert.equal(lib.one('SELECT count(*) n FROM chunks').n,0)
assert.equal(events,100)
assert.equal(peak,4)
const edits=await Promise.all(ids.map(()=>post(ids[0],crypto.randomUUID(),true)))
assert.equal(edits.filter(r=>r.status===409).length,99)
await lib.alarm()
assert.equal(events,101)
const metrics=await (await request('monitor')).json()
assert.equal(metrics.retries,1)
assert.equal(metrics.completed,101)
assert.equal(metrics.waiting,0)
lib.ingress=32*1024*1024
assert.equal((await request('upload',{method:'POST',headers:{'X-Upload-Size':'600000'}})).status,429)
lib.ingress=0
const broken=crypto.randomUUID()
lib.allocate=async()=>{throw Error('offline')}
assert.equal((await post(crypto.randomUUID(),broken)).status,202)
for(let i=0;i<5;i++){
 lib.run('UPDATE jobs SET due=0')
 await lib.alarm()
}
assert.equal((await request('job?job='+broken)).status,422)
assert.equal(lib.one('SELECT count(*) n FROM chunks').n,0)
assert.equal(lib.one('SELECT count(*) n FROM spots').n,100)
const link=new FormData(),linkId=crypto.randomUUID(),linkJob=crypto.randomUUID()
link.set('input',JSON.stringify({job:linkJob,item:{id:linkId,title:'IG',lat:25,lng:121,post:'https://www.instagram.com/p/Test123/'},hash:'own',cameras:[]}))
assert.equal((await request('upload',{method:'POST',body:link})).status,202)
await lib.alarm()
assert.deepEqual((await (await request('job?job='+linkJob)).json()).photos,[])
const priv=new PrivateChoices(ctx)
async function call(kind,props={}){return priv.fetch(new Request('https://test',{method:'POST',body:JSON.stringify({key:'regular',kind,...props})}))}
await call('login',{proof:'guest'})
assert.equal((await call('monitor')).status,403)
await call('login',{proof:'owner',admin:true,key:'owner'})
assert.equal((await call('monitor',{key:'owner'})).status,200)
await call('logout',{key:'owner'})
assert.equal((await call('monitor',{key:'owner'})).status,401)
console.log({reads:reads.length,posts:ids.length,peak,retries:metrics.retries,conflicts:99,events,admin:'ok'})
