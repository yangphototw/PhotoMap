import {handle} from '../instagram.js'
import {createRemoteJWKSet,jwtVerify} from 'jose'

const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const validId=/^(?:gh[1-9]\d{0,14}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))
const error=(status)=>Response.json({error:status===401?'登入已失效，請重新登入':'同步暫時無法使用'},{status})
export function config(env){
 const id=env.GOOGLE_CLIENT_ID?.trim()
 return env.PREFERENCES&&/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(id)?id:''
}
export async function identity(req,env){
 const salt=env.ADMIN_DIGEST||env.DRIVE_OWNER
 const match=/^Bearer ([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')
 if(!req.headers.has('Authorization'))return {actor:'g'+await digest('guest:'+salt+':'+(req.headers.get('CF-Connecting-IP')||'unknown'))}
 if(!match||!env.PREFERENCES)return null
 const stub=env.PREFERENCES.get(env.PREFERENCES.idFromName(match[1]))
 const res=await stub.fetch('https://internal/',{method:'POST',body:JSON.stringify({kind:'identity',key:await digest(match[2])})})
 if(!res.ok)return null
 return {actor:'u'+await digest('member:'+salt+':'+match[1]),admin:(await res.json()).admin===true}
}
export async function photographer(req,env){
 const match=/^Bearer ([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')
 if(!match||!env.PREFERENCES)return null
 const stub=env.PREFERENCES.get(env.PREFERENCES.idFromName(match[1]))
 const res=await stub.fetch('https://internal/',{method:'POST',body:JSON.stringify({kind:'portfolio',key:await digest(match[2])})})
 return res.ok?(await res.json()).photographer:null
}
export async function preferences(req,env,path,headers){
 headers['Access-Control-Allow-Headers']='Content-Type,Authorization'
 headers['Cache-Control']='private, no-store'
 const done=res=>new Response(res.body,{status:res.status,headers:{...headers,'Content-Type':'application/json'}})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 const client=config(env)
 if(!client)return done(error(503))
 if(req.method!=='POST'||!req.headers.get('Content-Type')?.startsWith('application/json'))return done(error(400))
 if(Number(req.headers.get('Content-Length'))>65536)return done(error(413))
 if(!['/login','/preferences','/logout','/monitor','/portfolio'].includes(path))return done(error(404))
 const body=await req.json()
 let user,secret,op,admin=false
 if(path==='/login'){
  if(!(await env.LOGINS.limit({key:req.headers.get('CF-Connecting-IP')||'unknown'})).success)return done(error(429))
  if(typeof body.credential!=='string'||body.credential.length>8192)return done(error(400))
  try{
   const {payload}=await jwtVerify(body.credential,keys,{
    issuer:['accounts.google.com','https://accounts.google.com'],audience:client,
    algorithms:['RS256'],requiredClaims:['sub','exp','iat'],maxTokenAge:'5m',clockTolerance:15
   })
   if(!payload.sub||(payload.azp&&payload.azp!==client))return done(error(401))
   user=await digest('photomap:v1:'+payload.sub)
   admin=!!env.ADMIN_DIGEST&&payload.email_verified===true&&typeof payload.email==='string'&&
    await digest(payload.email.trim().toLowerCase())===env.ADMIN_DIGEST.trim()
  }catch{return done(error(401))}
  secret=hex(crypto.getRandomValues(new Uint8Array(32)))
  op={kind:'login',proof:await digest(body.credential),admin}
 }else{
  const match=/^Bearer ([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(req.headers.get('Authorization')||'')
  if(!match)return done(error(401))
  user=match[1];secret=match[2]
  op={kind:path.slice(1),changes:body.changes,ig:body.ig}
 }
 op.key=await digest(secret)
 const stub=env.PREFERENCES.get(env.PREFERENCES.idFromName(user))
 const result=await stub.fetch('https://internal/',{method:'POST',body:JSON.stringify(op)})
 if(result.ok&&op.kind==='login')return done(Response.json({session:user+'.'+secret,admin}))
 if(result.ok&&op.kind==='monitor'){
  if(!env.ADMIN_DIGEST)return done(error(403))
  return done(await env.LIBRARY.get(env.LIBRARY.idFromName('public-v1')).fetch('https://internal/monitor'))
 }
 return done(result)
}

// One SQLite-backed Durable Object per hashed Google subject. No public route to this object.
export class PrivateChoices{
 constructor(ctx){
  this.storage=ctx.storage
  this.sql=ctx.storage.sql
  this.sql.exec('CREATE TABLE IF NOT EXISTS admins (key TEXT PRIMARY KEY)')
  this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, proof TEXT UNIQUE, expires INTEGER); CREATE TABLE IF NOT EXISTS choices (id TEXT PRIMARY KEY, value INTEGER, stamp INTEGER)')
 }
 async fetch(req){
  const {kind,key,proof,changes,admin,ig}=await req.json()
  const now=Date.now(),sql=this.sql
  if(kind==='login'){
   sql.exec('DELETE FROM sessions WHERE expires<=?',now)
   sql.exec('DELETE FROM admins WHERE key NOT IN (SELECT key FROM sessions)')
   if(sql.exec('SELECT 1 FROM sessions WHERE proof=?',proof).toArray().length)return error(401)
   sql.exec('INSERT INTO sessions VALUES (?,?,?)',key,proof,now+30*86400000)
   if(admin)sql.exec('INSERT INTO admins VALUES (?)',key)
   return Response.json({ok:true})
  }
  if(!sql.exec('SELECT 1 FROM sessions WHERE key=? AND expires>?',key,now).toArray().length)return error(401)
  if(kind==='portfolio'){
   sql.exec('CREATE TABLE IF NOT EXISTS portfolio (id TEXT PRIMARY KEY)')
   let id=sql.exec('SELECT id FROM portfolio LIMIT 1').toArray()[0]?.id
   if(!id){id=crypto.randomUUID();sql.exec('INSERT INTO portfolio VALUES(?)',id)}
   return Response.json({photographer:id})
  }
  if(kind==='identity')return Response.json({admin:!!sql.exec('SELECT 1 FROM admins WHERE key=?',key).toArray().length})
  if(kind==='monitor')return sql.exec('SELECT 1 FROM admins WHERE key=?',key).toArray().length?Response.json({ok:true}):error(403)
  if(kind==='logout'){
   // Keep the proof until expiry so the same Google credential cannot be replayed.
   sql.exec('UPDATE sessions SET key=? WHERE key=?',crypto.randomUUID(),key)
   sql.exec('DELETE FROM admins WHERE key=?',key)
   return Response.json({ok:true})
  }
  if(kind!=='preferences'||!Array.isArray(changes)||changes.length>300||
   !changes.every(r=>Array.isArray(r)&&r.length===3&&typeof r[0]==='string'&&validId.test(r[0])&&
     [-1,0,1].includes(r[1])&&Number.isSafeInteger(r[2])&&r[2]>0))return error(400)
  if(ig!==undefined&&(!Array.isArray(ig)||ig.length>100||!ig.every(r=>{
   if(!Array.isArray(r)||r.length!==3||typeof r[0]!=='string'||!Number.isSafeInteger(r[2])||r[2]<=0)return false
   const [k,v]=r
   if(k==='*')return v===''||!!handle(v)&&(v===handle(v)||v==='@'+handle(v))
   return !!handle(k)&&k==='@'+handle(k)&&[0,1].includes(v)
  })))return error(400)
  if(ig)sql.exec('CREATE TABLE IF NOT EXISTS ig_settings (name TEXT PRIMARY KEY, data TEXT, stamp INTEGER)')
  if(changes.length||ig?.length)this.storage.transactionSync(()=>{
   for(const [k,v,t] of ig||[]){
    sql.exec('INSERT INTO ig_settings VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET data=excluded.data, stamp=excluded.stamp WHERE excluded.stamp>ig_settings.stamp',k,JSON.stringify(v),Math.min(t,now+60000))
   }
   for(const [id,value,stamp] of changes){
    sql.exec('INSERT INTO choices VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value, stamp=excluded.stamp WHERE excluded.stamp>choices.stamp',
     id,value,Math.min(stamp,now+60000))
   }
  })
  const rows=sql.exec('SELECT id,value,stamp FROM choices').toArray()
  const settings=ig?sql.exec('SELECT name,data,stamp FROM ig_settings').toArray().map(r=>[r.name,JSON.parse(r.data),r.stamp]):undefined
  return Response.json({rows:rows.map(r=>[r.id,r.value,r.stamp]),ig:settings})
 }
}
