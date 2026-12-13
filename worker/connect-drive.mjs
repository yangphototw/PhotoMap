// Run locally with Node 22+ on Windows. Secrets stay in memory and Wrangler stdin.
import {createServer} from 'node:http'
import {randomBytes,createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
const folder=join(homedir(),'Downloads')
const client='355311452969-4s20nkkhehkttlbhsm1u5d1go7h0g6ps.apps.googleusercontent.com'
const file=readdirSync(folder).find(f=>f.includes(client)&&f.endsWith('.json'))
if(!file)throw Error('Download the PhotoMap Drive Owner desktop JSON first')
const {client_id,client_secret}=JSON.parse(readFileSync(join(folder,file),'utf8')).installed
if(client_id!==client||!client_secret)throw Error('Client mismatch')
const secret=()=>randomBytes(32).toString('base64url')
const state=secret(),verifier=secret(),scope='https://www.googleapis.com/auth/drive.file'
const base='http://127.0.0.1:45931',redirect_uri=base+'/callback'
const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth')
auth.search=new URLSearchParams({client_id,redirect_uri,scope,state,response_type:'code',access_type:'offline',prompt:'consent',code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
let busy=false
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Type','text/plain; charset=utf-8')
 res.setHeader('Referrer-Policy','no-referrer')
 const u=new URL(req.url,base)
 if(req.headers.host!==new URL(base).host||req.method!=='GET'||busy)return res.writeHead(403).end()
 if(u.pathname==='/start')return res.writeHead(302,{Location:auth.href}).end()
 if(u.pathname!=='/callback'||u.searchParams.get('state')!==state||!u.searchParams.has('code'))return res.writeHead(400).end('授權未完成')
 busy=true
 try{
  const result=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id,client_secret,redirect_uri,code:u.searchParams.get('code'),code_verifier:verifier,grant_type:'authorization_code'})})
  const {refresh_token,access_token,scope:grants}=await result.json()
  if(!refresh_token||grants!==scope)throw Error('No drive.file grant')
  const api=async(path,options={})=>{
   const r=await fetch('https://www.googleapis.com/drive/v3/'+path,{...options,headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json'}})
   if(!r.ok)throw Error('Drive API '+r.status)
   return r.json()
  }
  const {user,storageQuota}=await api('about?fields=user(emailAddress),storageQuota')
  if(user.emailAddress.toLowerCase()!==process.env.PHOTOMAP_OWNER?.toLowerCase())throw Error('Wrong owner account')
  if(Number(storageQuota.limit)-Number(storageQuota.usage)<1e12)throw Error('Less than 1 TB free')
  const q="trashed=false and mimeType='application/vnd.google-apps.folder' and appProperties has { key='photomap' and value='photos-v1' }"
  const found=await api('files?q='+encodeURIComponent(q)+'&fields=files(id,shared)')
  if(found.files.length>1||found.files[0]?.shared)throw Error('Unexpected folder configuration')
  const root=found.files[0]||await api('files?fields=id',{method:'POST',body:JSON.stringify({name:'拾景 PhotoMap',mimeType:'application/vnd.google-apps.folder',appProperties:{photomap:'photos-v1'}})})
  if(!root.id)throw Error('Cannot create folder')
  const input=JSON.stringify({client_id,client_secret,refresh_token,root:root.id})
  const put=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','secret','put','DRIVE_OWNER','--name','photomap-uploads'],{input,stdio:['pipe','ignore','ignore'],windowsHide:true,timeout:90000})
  if(put.status!==0)throw Error('Wrangler secret put failed')
  console.log('Owner verified. Private folder and Worker secret ready.')
  res.end('拾景已連接 Google Drive，您可以關閉這個分頁。')
  clearTimeout(stop);server.close()
 }catch(e){
  console.error('Setup failed:',/^(Wrong owner|No drive|Less than|Unexpected folder|Cannot create|Drive API|Wrangler)/.test(e.message)?e.message:'Check connection')
  res.writeHead(500).end('連接失敗，請回到拾景檢查設定。');busy=false
 }
})
server.listen(45931,'127.0.0.1',()=>console.log(base+'/start'))
const stop=setTimeout(()=>server.close(),15*60*1000)
