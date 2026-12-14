// Smoke test the real SQLite, alarm and WebSocket APIs without external requests.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const entry=`
import {PhotoLibrary} from './library.js'
export class TestLibrary extends PhotoLibrary{
 async legacyRows(){return []}
 async allocate(){return ['mock']}
 async drive(url){return Response.json({id:'mock',size:600000})}
}
export default {fetch(req,env){return env.LIBRARY.get(env.LIBRARY.idFromName('test')).fetch(req)}}
`
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:"local",
 modules:[{type:'ESModule',path:'main.js',contents:entry},...['library.js','jobs.js','moderation.js'].map(path=>({type:'ESModule',path,contents:readFileSync(new URL(path,import.meta.url),'utf8')}))],
 compatibilityDate:'2026-08-01',durableObjects:{LIBRARY:{className:'TestLibrary',useSQLite:true}},
 bindings:{DRIVE_OWNER:JSON.stringify({root:'mock'})},outboundService:()=>new Response(null,{status:403})
}]}))
try{
 const base='https://local/'
 const socket=await mf.dispatchFetch(base+'events',{headers:{Upgrade:'websocket'}})
 const {webSocket}=socket
 if(!webSocket)throw Error((await socket.text()).slice(0,600))
 webSocket.accept()
 let event
 webSocket.addEventListener('message',e=>event=JSON.parse(e.data))
 const body=new FormData(),job=crypto.randomUUID(),id=crypto.randomUUID()
 body.set('input',JSON.stringify({job,actor:'g1234',prints:['test'],item:{id,title:'Test',lat:25,lng:121},hash:'test',cameras:[]}))
 body.set('photo',new Blob([new Uint8Array(600000)]),'x.jpg')
 const encoded=new Request(base,{method:'POST',body})
 const res=await mf.dispatchFetch(base+'upload',{method:'POST',body:await encoded.arrayBuffer(),headers:{'Content-Type':encoded.headers.get('Content-Type'),'X-Upload-Size':'602000'}})
 assert.equal(res.status,202,await res.text())
 for(let i=0;i<60&&!event;i++)await new Promise(r=>setTimeout(r,150))
 assert.deepEqual(event,{id,version:1})
 const result=await (await mf.dispatchFetch(base+'job?job='+job)).json()
 assert.equal(result.photos[0].size,600000)
 const action=async body=>{
  const r=await mf.dispatchFetch(base+'admin',{method:'POST',body:JSON.stringify({body,actor:'u1234'})})
  const data=await r.json()
  assert.equal(r.status,200,JSON.stringify(data))
  return data
 }
 assert.equal((await action({})).today,1)
 const second=crypto.randomUUID()
 body.set('input',JSON.stringify({job:crypto.randomUUID(),actor:'g1234',prints:['test'],item:{id:second,title:'Second',lat:35,lng:121},hash:'test',cameras:[]}))
 const next=new Request(base,{method:'POST',body})
 const submitted=await mf.dispatchFetch(base+'upload',{method:'POST',body:await next.arrayBuffer(),headers:{'Content-Type':next.headers.get('Content-Type')}})
 assert.equal(submitted.status,202,await submitted.text())
 for(let i=0;i<60&&event?.id!==second;i++)await new Promise(r=>setTimeout(r,150))
 assert.equal(event.id,second)
 assert.equal((await action({filter:'flags'})).rows[0].flag,'相同照片相距超過 500 公里')
 assert.equal((await (await mf.dispatchFetch(base+'monitor')).json()).files,1)
 await action({op:'hide',ids:[id,second]})
 assert.equal((await mf.dispatchFetch(base+'job?job='+job)).status,403)
 assert.equal((await (await mf.dispatchFetch(base+'spots')).json()).length,0)
 await action({op:'restore',id})
 assert.equal((await (await mf.dispatchFetch(base+'spots')).json()).length,1)
 webSocket.close()
 console.log('SQLite staging, alarm, WebSocket and publication receipt passed')
}finally{await mf.dispose()}
