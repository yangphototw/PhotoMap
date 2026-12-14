const day=()=>Math.floor((Date.now()+28800000)/86400000)
function check(value,message='資料格式錯誤',status=400){
 if(!value)throw Object.assign(Error(message),{status})
}
export function setupPolicy(db){
 for(const def of [
  "authors(spot TEXT PRIMARY KEY,actor TEXT,hidden INTEGER DEFAULT 0,flag TEXT DEFAULT '')",
  'roles(actor TEXT PRIMARY KEY,until INTEGER DEFAULT 0,trusted INTEGER DEFAULT 0)',
  'quota(day INTEGER,actor TEXT,works INTEGER,photos INTEGER,events INTEGER,reports INTEGER,last INTEGER,PRIMARY KEY(day,actor))',
  'reports(spot TEXT,actor TEXT,reason TEXT,note TEXT,point TEXT,stamp INTEGER,PRIMARY KEY(spot,actor))',
  'audit(seq INTEGER PRIMARY KEY,stamp INTEGER,op TEXT,spot TEXT,admin TEXT)',
  'prints(hash TEXT,spot TEXT,media TEXT PRIMARY KEY)'
 ])db.run('CREATE TABLE IF NOT EXISTS '+def)
 db.run("CREATE INDEX IF NOT EXISTS post_links ON spots(json_extract(data,'$.post'))")
 db.run('CREATE INDEX IF NOT EXISTS by_hash ON prints(hash)')
 db.run('CREATE INDEX IF NOT EXISTS by_actor ON authors(actor)')
}
const paused=db=>!!db.one("SELECT 1 FROM config WHERE k='paused'")
export const hidden=(db,id)=>!!db.one('SELECT 1 FROM authors WHERE spot=? AND hidden=1',id)
function allowed(db,actor){
 check(!paused(db),'管理員已暫停投稿與編輯，仍可瀏覽及收藏。',403)
 const role=db.one('SELECT * FROM roles WHERE actor=?',actor)
 check(!(role?.until>Date.now()),'這個帳號或網路已暫停投稿。',403)
 return role
}
function quota(db,actor){
 db.run('DELETE FROM quota WHERE day<?',day()-1)
 db.run('INSERT OR IGNORE INTO quota VALUES(?,?,0,0,0,0,0)',day(),actor)
 return db.one('SELECT * FROM quota WHERE day=? AND actor=?',day(),actor)
}
export function admit(db,input,n){
 const {actor,item,editing,admin}=input
 if(!actor)return
 const role=allowed(db,actor)
 const q=quota(db,actor)
 const [works,photos]=role?.trusted?[100,300]:actor.startsWith('g')?[3,10]:[20,60]
 if(!admin){
  check(q.works+Number(!editing)<=works&&q.photos+n<=photos,'已達每日額度（'+works+' 筆投稿、'+photos+' 張照片），台灣時間午夜重設。',403)
  if(q.events>=2&&!editing&&Date.now()-q.last<15000&&q.events%5!==0){
   const a=Number.parseInt(actor.slice(1,5),16)%19+1,b=q.last%18+2
   check(input.answer===a+b,'短時間內連續投稿，請輸入 '+a+' + '+b+' 的答案後再送出。',428)
  }
  check(q.events<works*4+8,'今天操作過於頻繁，明天再試。',403)
  check(!(q.events&&q.events%5===0&&Date.now()-q.last<60000),'連續操作過於頻繁，請稍候一分鐘。',429)
 }
 const duplicate=item.post&&db.one("SELECT 1 FROM spots WHERE json_extract(data,'$.post')=? AND id<>?",item.post,item.id)
 input.flag=duplicate?'相同 IG 貼文':input.far?'照片定位差距大':q.events&&Date.now()-q.last<5000?'短時間連續投稿':''
 db.run('UPDATE quota SET works=works+?,photos=photos+?,events=events+1,last=? WHERE day=? AND actor=?',Number(!editing),n,Date.now(),q.day,actor)
}
export function duplicate(db,input,i){
 const hash=input.prints?.[i]
 if(!hash)return
 const hit=db.one('SELECT p.spot,m.remote,s.data FROM prints p JOIN media m ON m.id=p.media LEFT JOIN spots s ON s.id=p.spot WHERE p.hash=? ORDER BY m.published DESC LIMIT 1',hash)
 if(!hit)return
 check(hit.remote&&hit.data&&!hidden(db,hit.spot),'照片正在處理或已下架，請更換照片。',422)
 const s=JSON.parse(hit.data),t=input.item
 const rad=Math.PI/180
 const far=Math.sin((s.lat-t.lat)*rad/2)**2+Math.cos(s.lat*rad)*Math.cos(t.lat*rad)*Math.sin((s.lng-t.lng)*rad/2)**2>Math.sin(500/12742)**2
 input.flag=far?'相同照片相距超過 500 公里':'重複照片'
 return hit.remote
}
export function register(db,input,ids){
 if(!input.actor)return
 allowed(db,input.actor)
 const id=input.item.id
 check(!hidden(db,id),'投稿已下架',403)
 db.run("INSERT INTO authors(spot,actor,flag) VALUES(?,?,?) ON CONFLICT(spot) DO UPDATE SET flag=coalesce(nullif(excluded.flag,''),flag)",id,input.editing?null:input.actor,input.flag||'')
 ids.forEach((mid,i)=>db.run('INSERT OR REPLACE INTO prints VALUES(?,?,?)',input.prints[i],id,mid))
}
function point(p){
 check(p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180)
 const heading=p.heading??null
 check(heading===null||(Number.isInteger(heading)&&heading>=0&&heading<360))
 return {lat:p.lat,lng:p.lng,heading}
}
function read(db,id){
 check(typeof id==='string')
 const s=db.one('SELECT data FROM spots WHERE id=?',id)
 check(s,'找不到景點',404)
 return JSON.parse(s.data)
}
export function report(db,{id,reason,note='',suggestion},actor){
 read(db,id)
 check(!hidden(db,id),'找不到景點',404)
 check(['位置錯誤','照片不符','重複投稿','垃圾廣告','侵權','不當內容','隱私或敏感地點','其他'].includes(reason)&&typeof note==='string'&&note.length<=300)
 const q=quota(db,actor)
 check(q.reports<15,'已達今日檢舉上限',429)
 db.run('INSERT OR REPLACE INTO reports VALUES(?,?,?,?,?,?)',id,actor,reason,note,JSON.stringify(suggestion?point(suggestion):null),Date.now())
 db.run('UPDATE quota SET reports=reports+1 WHERE actor=? AND day=?',actor,q.day)
 return {ok:true}
}
function dashboard(db,b){
 const filter={reports:'n>0',hidden:'hidden=1',flags:"flag<>''",blocked:'until>?',all:'1'}[b.filter||'all']
 check(typeof filter==='string')
 const offset=Number.isSafeInteger(b.offset)&&b.offset>0?b.offset:0
 const rows=db.run(`SELECT s.id,s.data,a.hidden,a.flag,substr(a.actor,1,10) code,r.trusted,r.until,
 (SELECT count(*) FROM reports WHERE spot=s.id) n,
 (SELECT count(*) FROM reports WHERE spot=s.id AND actor LIKE 'u%') members
 FROM spots s LEFT JOIN authors a ON s.id=a.spot LEFT JOIN roles r ON r.actor=a.actor
 WHERE ${filter} ORDER BY members DESC,n DESC,(coalesce(flag,'')<>'') DESC,s.seq DESC LIMIT 21 OFFSET ?`,...filter.includes('?')?[Date.now(),offset]:[offset])
 const metrics=db.one(`SELECT (SELECT coalesce(sum(works),0) FROM quota WHERE day=?) today,
 (SELECT count(*) FROM reports) reports,(SELECT count(*) FROM authors WHERE hidden=1) hidden,
 (SELECT count(*) FROM authors WHERE flag<>'') flags,(SELECT count(*) FROM roles WHERE until>?) blocked`,day(),Date.now())
 return {paused:paused(db),...metrics,more:rows.length>20,rows:rows.slice(0,20).map(({data,...r})=>{
  const {title,author,post,photos,lat,lng,heading,version}=JSON.parse(data)
  return {...r,title,author,post,photos:(photos||[]).filter(p=>p.drive).map(p=>p.id),lat,lng,heading,version:version||0,reasons:db.run('SELECT reason,note,point FROM reports WHERE spot=? ORDER BY stamp DESC LIMIT 10',r.id)}
 }),logs:db.run('SELECT stamp,op,spot FROM audit ORDER BY seq DESC LIMIT 12')}
}
export function moderate(db,b,admin){
 const {op='list',id}=b
 if(op==='list')return dashboard(db,b)
 const updates=[]
 db.storage.transactionSync(()=>{
  const log=spot=>db.run('INSERT INTO audit(stamp,op,spot,admin) VALUES(?,?,?,?)',Date.now(),op,spot,admin)
  if(op==='pause'||op==='resume'){
   db.run(op==='pause'?"INSERT OR REPLACE INTO config VALUES('paused','1')":"DELETE FROM config WHERE k='paused'")
   log('');return
  }
  const ids=op==='hide'&&Array.isArray(b.ids)?b.ids:[id]
  check(ids.length&&ids.length<=50)
  for(const key of new Set(ids)){
   const s=read(db,key)
   db.run('INSERT OR IGNORE INTO authors(spot) VALUES(?)',key)
   const {actor}=db.one('SELECT actor FROM authors WHERE spot=?',key)
   log(key)
   if(['trust','normal','block','unblock'].includes(op)){
    check(actor&&actor!==admin&&(!['trust','normal'].includes(op)||actor.startsWith('u')),'此投稿不支援這項操作')
    db.run('INSERT OR IGNORE INTO roles(actor) VALUES(?)',actor)
    if(['trust','normal'].includes(op))db.run('UPDATE roles SET trusted=? WHERE actor=?',Number(op==='trust'),actor)
    else db.run('UPDATE roles SET until=? WHERE actor=?',op==='block'?Date.now()+604800000:0,actor)
    continue
   }
   if(op==='resolve'){
    db.run('DELETE FROM reports WHERE spot=?',key)
    db.run("UPDATE authors SET flag='' WHERE spot=?",key)
    continue
   }
   check(!db.one('SELECT 1 FROM jobs WHERE spot=?',key),'投稿正在更新，請稍後再試',409)
   if(op==='hide'||op==='restore'){
    db.run('UPDATE authors SET hidden=? WHERE spot=?',Number(op==='hide'),key)
    for(const p of s.photos||[])if(p.drive)db.run('UPDATE media SET published=? WHERE id=?',Number(op==='restore'),p.id)
   }else if(op==='correct'){
    check((s.version||0)===b.version,'作品已更新，請重新整理',409)
    check(typeof b.title==='string'&&b.title.trim()&&b.title.length<=60)
    Object.assign(s,point(b),{title:b.title.trim()})
    if(b.placeId&&b.placeId!==s.placeId){
     const root=read(db,b.placeId)
     check(b.placeId===key||(!hidden(db,b.placeId)&&(!root.placeId||root.placeId===root.id)),'請指定公開景點的主投稿編號')
     check(!db.one("SELECT 1 FROM spots WHERE json_extract(data,'$.placeId')=? AND id<>?",key,key),'請先移動此景點的其他作品')
     s.placeId=b.placeId
    }
   }else check(false)
   s.version=(s.version||0)+1;s.updated=Date.now()
   db.run('UPDATE spots SET data=? WHERE id=?',JSON.stringify(s),key)
   updates.push(s)
  }
 })
 for(const row of updates)db.notify(row)
 return {ok:true}
}
