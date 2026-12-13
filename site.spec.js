const testPort=Number(process.env.PHOTOMAP_TEST_PORT||4196),testUrl='http://127.0.0.1:'+testPort
import {test,expect} from '@playwright/test'
test.beforeEach(async({page})=>{await page.route('**/uploads.json',r=>r.fulfill({json:{url:''}}))})
async function onlineLibrary(page){
 const url='https://photomap-uploads.test.workers.dev',headers={'Access-Control-Allow-Origin':testUrl}
 const images=new Map()
 let item
 await page.route('**/uploads.json',r=>r.fulfill({json:{url}}))
 await page.route(url+'/health',r=>r.fulfill({headers,json:{ready:true}}))
 await page.route(url+'/spots**',r=>r.fulfill({headers,json:item?[item]:[]}))
 await page.route('https://raw.githubusercontent.com/**',r=>r.fulfill({body:images.get(r.request().url().split('/').pop().slice(0,-4)),contentType:'image/jpeg'}))
 await page.route(url+'/upload',async r=>{
  const req=r.request()
  const form=await new Request(req.url(),{method:'POST',headers:req.headers(),body:req.postDataBuffer()}).formData()
  const input=JSON.parse(form.get('spot')),photos=item?.photos||[]
  for(const [i,file] of form.getAll('photo').entries()){
   const id=crypto.randomUUID()
   images.set(id,Buffer.from(await file.arrayBuffer()))
   photos.push({id,camera:input.cameras[i]})
  }
  const {createHash}=await import('node:crypto')
  item={...input,editHash:createHash('sha256').update(form.get('key')).digest('hex'),version:input.version+1,photos:input.order?.map(i=>photos[i])||photos}
  return r.fulfill({headers,json:item})
 })
 return images
}
for(const width of [1280,390])test('map and swipe '+width,async({page})=>{
 await onlineLibrary(page)
 page.on('pageerror',e=>console.error(e.message))
 await page.setViewportSize({width,height:820})
 await page.route('https://api.github.com/**',r=>r.fulfill({json:['測試點','測試乙','測試丙'].map((name,i)=>({title:'[PhotoMap] '+name,number:i+1,user:{login:'test'},body:'PhotoMap: '+(25.05+i*.075)+', '+(121.45+i*.19)+'\n測試\n![pic](https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc)'}))}))
 await page.route('https://github.com/user-attachments/**',r=>r.fulfill({body:fixtures[0].buffer,contentType:'image/jpeg'}))
 await page.addInitScript(()=>{
  window.labels=[]
  const draw=CanvasRenderingContext2D.prototype.fillText
  CanvasRenderingContext2D.prototype.fillText=function(...args){
   window.labels.push(args[0])
   return draw.apply(this,args)
  }
 })
 await page.goto('/')
 await expect(page.locator('article')).toHaveCount(3,{timeout:3500})
 await page.waitForSelector('.leaflet-tile-loaded',{timeout:9500}); await page.waitForTimeout(1100)
 await expect.poll(()=>page.evaluate(()=>window.labels.some(t=>/基隆市|新北市|宜蘭市/.test(t)))).toBeTruthy()
 await page.evaluate(()=>window.labels=[])
 await expect(page.locator('.themes [value=simple]')).toHaveAttribute('aria-pressed','true')
 const gray=await page.locator('#map canvas.leaflet-tile-loaded').evaluateAll(tiles=>tiles.length>0&&tiles.every(tile=>{
  const pixels=tile.getContext('2d').getImageData(0,0,tile.width,tile.height).data
  for(let i=0;i<pixels.length;i+=4){
   if(pixels[i]!==pixels[i+1]||pixels[i]!==pixels[i+2])return false
  }
  return true
 }))
 expect(gray).toBe(true)
 await page.screenshot({path:'test-results/map'+width+'.png'})
 await page.click('.themes [value=classic]')
 await expect(page.locator('#map')).toHaveAttribute('data-theme','classic')
 await page.waitForSelector('canvas.leaflet-tile-loaded')
 await page.waitForTimeout(900)
 await expect.poll(()=>page.evaluate(()=>window.labels.some(t=>/基隆市|新北市|宜蘭市/.test(t)))).toBeTruthy()
 await page.evaluate(()=>window.labels=[])
 await page.screenshot({path:'test-results/classic'+width+'.png'})
 await page.click('#swipeTab')
 await expect(page.locator('h1')).toHaveText('測試點')
 await page.mouse.move(width/2,300);await page.mouse.down();await page.mouse.move(width/2+120,320,{steps:6});await page.mouse.up()
 await expect(page.locator('#saved')).toContainText('1')
 await page.click('#skip')
 await expect(page.locator('h1')).toHaveText('測試丙')
 await page.click('#undo')
 await expect(page.locator('h1')).toHaveText('測試乙')
 await page.click('#saved')
 await expect(page.locator('article')).toHaveCount(1)
 await page.click('.info')
 await page.click('#modal .close')
 await page.click('#add')
 await expect(page.locator('#mini')).toHaveAttribute('data-theme','classic'); await page.setInputFiles('#modal input[type=file]',fixtures[0])
 await page.fill('[name=title]','我的照片')
 await page.fill('#place','24.1,121.3');await page.click('#find')
 await expect(page.locator('#location')).toContainText('24.10000')
 await page.click('[value=public]')
 await expect(page.locator('#modal')).not.toBeVisible()
 await page.reload();await expect(page.locator('.themes [value=classic]')).toHaveAttribute('aria-pressed','true')
 await expect(page.locator('article')).toHaveCount(4)
 await page.click('#swipeTab')
 await expect(page.locator('h1')).toHaveText('我的照片')
 await expect(page.locator('#saved')).toContainText('1')
})
import {preview} from 'vite'
let server
test.beforeAll(async()=>{server=await preview({build:{outDir:'docs'},preview:{port:testPort,host:'127.0.0.1',strictPort:true}})})
test.afterAll(async()=>{await server?.close()})



let fixtures
test.beforeAll(async({browser})=>{
 const page=await browser.newPage()
 const data=await page.evaluate(()=>Array.from({length:6},(_,i)=>{
  const canvas=document.createElement('canvas')
  canvas.width=480;canvas.height=320
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='hsl('+i*60+',50%,55%)'
  ctx.fillRect(0,0,480,320)
  ctx.fillStyle='white'
  ctx.fillRect(40,40,60,80)
  return canvas.toDataURL('image/jpeg').split(',')[1]
 }))
 fixtures=data.map((s,i)=>({name:i+'.jpg',mimeType:'image/jpeg',buffer:Buffer.from(s,'base64')}))
 await page.close()
})
// Synthetic little-endian TIFF APP1 with two IFD pointers and rational GPS components.
test('queued upload survives reload, live conflict keeps draft and both additions',async({page})=>{
 const url='https://photomap-uploads.test.workers.dev'
 const headers={'Access-Control-Allow-Origin':testUrl}
 let socket,item,done=false,revision
 await page.routeWebSocket(url.replace('https','wss')+'/events',ws=>{socket=ws})
 await page.route('**/uploads.json',r=>r.fulfill({json:{url}}))
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.route('https://raw.githubusercontent.com/**',r=>r.fulfill({body:taggedJpeg(),contentType:'image/jpeg'}))
 await page.route(url+'/health',r=>r.fulfill({headers,json:{ready:true,queue:true}}))
 await page.route(url+'/spots**',r=>r.fulfill({headers,json:done?[item]:[]}))
 await page.route(url+'/job**',r=>r.fulfill({headers,status:done?200:202,json:done?item:{}}))
 await page.route(url+'/upload',async r=>{
  const req=r.request()
  const form=await new Request(req.url(),{method:'POST',headers:req.headers(),body:req.postDataBuffer()}).formData()
  const input=JSON.parse(form.get('spot'))
  if(!item){
   const {createHash}=await import('node:crypto')
   item={...input,editHash:createHash('sha256').update(form.get('key')).digest('hex'),version:1,photos:[{id:input.id}]}
   return r.fulfill({headers,status:202,json:{job:input.job}})
  }
  if(input.version!==item.version)return r.fulfill({headers,status:409,json:{error:'conflict'}})
  revision=input
  return r.fulfill({headers,json:{...item,title:input.title,version:3}})
 })
 await page.goto('/')
 await page.click('#add')
 const file={name:'draft.jpg',mimeType:'image/jpeg',buffer:taggedJpeg()}
 await page.setInputFiles('#modal input[type=file]',file)
 await page.fill('[name=title]','海邊')
 await page.click('[value=public]')
 await page.click('#progressPill')
 await expect(page.locator('#transfers')).toContainText('已送達')
 socket=null
 done=true
 await page.reload()
 await expect(page.locator('#progressPill')).toBeHidden({timeout:9000})
 await expect(page.locator('article')).toHaveCount(1)
 await page.click('.info')
 await page.click('#editSpot')
 await page.fill('#album [name=title]','海邊草稿')
 await page.setInputFiles('#albumFiles',file)
 await expect(page.locator('#photoCount')).toContainText('2 / 8')
 item={...item,version:2,title:'海邊更新',photos:[...item.photos,{id:crypto.randomUUID()}]}
 socket.send(JSON.stringify({id:item.id,version:2}))
 await expect(page.locator('#revision')).toContainText('已有新版')
 await page.click('#saveAlbum')
 await page.click('#progressPill')
 await page.getByText('比對最新版本').click()
 await expect(page.locator('#modal')).toContainText('海邊更新')
 await page.click('#resumeDraft')
 await expect(page.locator('#album [name=title]')).toHaveValue('海邊草稿')
 await expect(page.locator('#photoCount')).toContainText('3 / 8')
 await page.click('#saveAlbum')
 await expect.poll(()=>revision?.order).toEqual([0,2,1])
 await expect(page.locator('#progressPill')).toBeHidden()
})

for(const mode of ['quota','unavailable','no-key'])test('mobile storage fallback '+mode,async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.addInitScript(mode=>{
  if(mode==='quota')IDBObjectStore.prototype.put=()=>{throw new DOMException('Full','QuotaExceededError')}
  else IDBFactory.prototype.open=()=>{throw new DOMException('Unavailable','SecurityError')}
  if(mode==='no-key')Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}})
 },mode)
 const url='https://photomap-uploads.test.workers.dev'
 const headers={'Access-Control-Allow-Origin':testUrl}
 let sent=0,row
 await page.routeWebSocket(url.replace('https','wss')+'/events',()=>{})
 await page.route('**/uploads.json',r=>r.fulfill({json:{url}}))
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.route('https://raw.githubusercontent.com/**',r=>r.fulfill({body:taggedJpeg(),contentType:'image/jpeg'}))
 await page.route(url+'/health',r=>r.fulfill({headers,json:{ready:true,queue:true}}))
 await page.route(url+'/spots**',r=>r.fulfill({headers,json:[]}))
 await page.route(url+'/upload',async r=>{
  sent++
  const req=r.request()
  const form=await new Request(req.url(),{method:'POST',headers:req.headers(),body:req.postDataBuffer()}).formData()
  row=JSON.parse(form.get('spot'))
  return r.fulfill({headers,status:202,json:{job:row.job}})
 })
 await page.route(url+'/job**',r=>r.fulfill({headers,json:{...row,version:1,photos:[{id:row.id}]}}))
 await page.goto('/')
 await page.click('#add')
 await page.setInputFiles('#modal input[type=file]',{name:'test.jpg',mimeType:'image/jpeg',buffer:taggedJpeg()})
 await page.fill('[name=title]','宮島')
 await expect(page.locator('.submit button')).toHaveCount(1)
 await expect(page.getByText('只存此裝置')).toHaveCount(0)
 await page.press('[name=title]','Enter')
 expect(sent).toBe(0)
 await page.click('[value=public]')
 await page.click('#progressPill')
 await expect(page.locator('#transfers')).toBeVisible()
 if(mode==='no-key'){
  await expect(page.locator('#transfers')).toContainText('尚未公開')
  expect(sent).toBe(0)
  return
 }
 await expect(page.locator('#transfers')).toContainText('已送達')
 await expect(page.locator('#transfers')).toContainText('已全部完成',{timeout:9000})
 await expect(page.locator('article')).toContainText('宮島')
 expect(row.camera.iso).toBe(400)
 expect(sent).toBe(1)
})

function taggedJpeg(){
 const jpg=fixtures[0].buffer
 const t=Buffer.alloc(218)
 t.write('II'); t.writeUInt16LE(42,2); t.writeUInt32LE(8,4)
 function directory(offset,rows){
  t.writeUInt16LE(rows.length,offset)
  rows.forEach(([tag,type,n,value],i)=>{
   const at=offset+2+i*12
   t.writeUInt16LE(tag,at); t.writeUInt16LE(type,at+2)
   t.writeUInt32LE(n,at+4); t.writeUInt32LE(value,at+8)
  })
 }
 directory(8,[[0x8769,4,1,38],[0x8825,4,1,92]])
 directory(38,[[0x829a,5,1,146],[0x829d,5,1,154],[0x8827,3,1,400],[0x920a,5,1,162]])
 directory(92,[[1,2,2,78],[2,5,3,170],[3,2,2,69],[4,5,3,194]])
 const data=t
 ;[1,250,28,10,35,1,25,1,6,1,0,1,121,1,39,1,0,1].forEach((n,i)=>data.writeUInt32LE(n,146+i*4))
 const header=Buffer.from('\xff\xe1\x00\x00Exif\x00\x00','latin1')
 header.writeUInt16BE(data.length+8,2)
 return Buffer.concat([jpg.subarray(0,2),header,data,jpg.subarray(2)])
}
test('GPS, exposure data and public submission round trip',async({page})=>{
 let issues=[]
 await page.route('https://api.github.com/**',r=>r.fulfill({json:issues}))
 await page.route('https://github.com/user-attachments/**',r=>r.fulfill({body:taggedJpeg(),contentType:'image/jpeg'}))
 await page.setViewportSize({width:390,height:840})
 await page.goto('/')
 await page.click('#add')
 await page.setInputFiles('#modal input[type=file]',{name:'test.jpg',mimeType:'image/jpeg',buffer:taggedJpeg()})
 const fields=['f/2.8','1/250 s','400','35 mm']
 await expect(page.locator('#metadata dd')).toHaveText(fields)
 await expect(page.locator('#location')).toContainText('25.100000, 121.650000')
 await page.fill('[name=title]','測試照片')
 await page.waitForSelector('#mini .leaflet-tile-loaded')
 await page.waitForTimeout(750)
 await page.screenshot({path:'test-results/exif.png'})
 await page.click('[value=public]')
 await expect(page.locator('#status')).toContainText('無法連線')
 issues=[{title:'[PhotoMap] 測試照片',body:'PhotoMap: 25.100000, 121.650000\n測試\nPhotoMap-EXIF: {"aperture":2.8,"seconds":0.004,"iso":400,"mm":35}\n![pic](https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc)',number:12,user:{login:'test'}}]
 await page.reload()
 await expect(page.locator('article')).toHaveCount(1)
 await page.click('#swipeTab')
 await expect(page.locator('.card-settings')).toContainText('f/2.8 · 1/250 s · ISO 400 · 35 mm')
 for(const origin of ['社群投稿']){
  await page.click('#card')
  await expect(page.locator('#modal')).toContainText(origin)
  await expect(page.locator('#details dd')).toHaveText(fields)
  await page.click('#modal .close')
  await page.click('#skip')
  await page.waitForTimeout(350)
 }
})


import worker,{jpeg,record} from './worker/index.js'
test('anonymous submission with simulated GitHub and rate limit',async({page})=>{
 const url='https://photomap-uploads.test.workers.dev'
 const allow=testUrl
 const headers={'Access-Control-Allow-Origin':allow}
 const items=[]
 let calls=0
 await page.route('**/uploads.json',r=>r.fulfill({json:{url}}))
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.route(url+'/health',r=>r.fulfill({headers,json:{ready:true}}))
 await page.route(url+'/spots',r=>r.fulfill({headers,json:items}))
 await page.route('https://raw.githubusercontent.com/**',r=>r.fulfill({body:taggedJpeg(),contentType:'image/jpeg'}))
 await page.route(url+'/upload',async r=>{
  const request=r.request()
  const body=request.postDataBuffer()
  const req=new Request(request.url(),{method:'POST',headers:{origin:'https://yangphototw.github.io',
   'content-length':String(body.length),'content-type':request.headers()['content-type']},body})
  const env={PHOTOS_TOKEN:'test',UPLOADS:{limit:()=>({success:++calls>1})},TOTAL:{limit:()=>({success:true})}}
  const orig=global.fetch
  try{
   global.fetch=async(path,opts)=>{
    if(path.endsWith('/commits/main'))return Response.json({sha:'head',commit:{tree:{sha:'base'}}})
    if(path.includes('/contents/'))return Response.json({content:Buffer.from(JSON.stringify(items)).toString('base64')})
    if(path.endsWith('/git/trees'))items.splice(0,items.length,...JSON.parse(JSON.parse(opts.body).tree.at(-1).content))
    return Response.json({sha:'abc'})
   }
   const res=await worker.fetch(req,env)
   await r.fulfill({status:res.status,headers,json:await res.json()})
  }finally{global.fetch=orig}
 })
 await page.goto('/')
 await page.waitForResponse(r=>r.url()===url+'/spots',{timeout:1000}).catch(()=>{})
 await page.click('#add')
 await page.fill('[name=nickname]','旅行者')
 await page.setInputFiles('#modal input[type=file]',{name:'test.jpg',mimeType:'image/jpeg',buffer:taggedJpeg()})
 await page.fill('[name=title]','新景點')
 await page.click('#refine')
 await dragPin(page,0,-32)
 const uploadedLat=Number((await page.innerText('#readout')).split(',')[0])
 expect(uploadedLat).toBeGreaterThan(25.1)
 await page.click('#setAngle')
 await page.locator('#direction').fill('87')
 await page.click('#cw')
 await page.click('#acceptPos')
 await page.click('[value=public]')
 await expect(page.locator('#modal')).toContainText('每分鐘最多 3 次')
 await page.click('[value=public]')
 await expect(page.locator('#modal')).not.toBeVisible()
 expect(items).toHaveLength(1)
 expect(items[0].camera.iso).toBe(400)
 expect(items[0].heading).toBe(88)
 expect(items[0].lat).toBe(uploadedLat)
 expect(()=>record({...items[0],heading:360})).toThrow()
 expect(items[0].author).toBe('旅行者')
 await page.reload()
 await expect(page.locator('article')).toHaveCount(1)
 await expect(page.locator('article').first()).toContainText('新景點')
 await page.click('.info')
 await page.click('#editSpot')
 await page.fill('#album [name=title]','更新後的景點')
 await page.fill('#album [name=note]','晚霞')
 await page.setInputFiles('#albumFiles',fixtures.slice(0,2))
 await expect(page.locator('.albumGrid img')).toHaveCount(3)
 await page.click('#cover')
 await page.click('#changeLocation')
 await dragPin(page,0,-21)
 const editedLat=Number((await page.innerText('#readout')).split(',')[0])
 expect(editedLat).toBeGreaterThan(uploadedLat)
 await page.click('#acceptPos')
 await page.click('#saveAlbum')
 await expect(page.locator('.counter')).toHaveText('1 / 3')
 expect(items.length).toBe(1)
 expect(items[0].photos.length).toBe(3)
 expect(items[0].version).toBe(2)
 expect(items[0].note).toBe('晚霞')
 expect(items[0].heading).toBe(88)
 expect(items[0].lat).toBe(editedLat)
 await page.click('#next')
 await expect(page.locator('#details')).toContainText('1/250 s')
 await page.reload()
 await expect(page.locator('article').first()).toContainText('更新後的景點')
 await page.click('.info')
 await expect(page.locator('.counter')).toHaveText('1 / 3')
 await page.click('#editSpot')
 await page.fill('#album [name=author]','攝影者')
 await page.click('#saveAlbum')
 await expect(page.locator('#editSpot')).toBeVisible()
 expect(items[0].author).toBe('攝影者')
 expect(items[0].version).toBe(3)
 const forbidden=await page.evaluate(async ({url,spot})=>{
  const form=new FormData()
  form.append('spot',JSON.stringify({...spot,edit:true,title:'非法更新'}))
  form.append('key',spot.editHash)
  return (await fetch(url+'/upload',{method:'POST',body:form})).status
 },{url,spot:items[0]})
 expect(forbidden).toBe(403)
 await page.evaluate(()=>localStorage.clear())
 await page.reload()
 await page.click('.info')
 await expect(page.locator('#editSpot')).toHaveCount(0)
 expect(()=>jpeg(new Uint8Array(12))).toThrow()
 expect(()=>jpeg(new Uint8Array(2097153))).toThrow()
 expect(()=>record({...items[0],lat:110})).toThrow()
})


for(const width of [1360,390])test('studio '+width,async({page})=>{
 await onlineLibrary(page)
 await page.setViewportSize({width,height:880})
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.goto('/')
 await expect(page.locator('article')).toHaveCount(0)
 await page.click('#add')
 const photos=fixtures
 await page.setInputFiles('#files',photos.slice(0,3))
 await expect(page.locator('.strip img')).toHaveCount(3)
 await page.click('[data-mode="1"]')
 await page.click('[data-index="1"]')
 await page.click('#later')
 await page.click('#rotate')
 await page.click('#reset')
 await page.click('[data-format="4"]')
 await page.locator('#zoom').fill('2')
 const c=page.locator('#preview')
 const b=await c.boundingBox()
 await page.mouse.move(b.x+b.width*.8,b.y+b.height*.8)
 await page.mouse.down()
 await page.mouse.move(b.x+b.width*.85,b.y+b.height*.7,{steps:8})
 await page.mouse.up()
 await expect(c).toHaveAttribute('width','1080')
 await page.click('[data-format="1"]')
 await page.waitForTimeout(600)
 await page.screenshot({path:'test-results/studio'+width+'.png'})
 expect(await page.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+1)).toBe(true)
 await page.fill('[name=title]','北海岸慢旅')
 await page.click('.submit button:first-child')
 await page.click('#swipeTab')
 await expect(page.locator('#card h1')).toHaveText('北海岸慢旅')
 await page.waitForTimeout(500)
 await page.screenshot({path:'test-results/deck'+width+'.png'})
 const dimensions=await page.locator('#card img').last().evaluate(img=>[img.naturalWidth,img.naturalHeight])
 expect(dimensions).toEqual([1536,1920])
 await page.click('#card')
 await expect(page.locator('.hero img')).toBeVisible()
 await page.click('#modal .close')
 await page.click('#add')
 await page.setInputFiles('#files',photos[0])
 await page.click('[data-format="4"]')
 await page.click('#fit')
 await page.click('#paper')
 await page.click('#remove')
 await expect(page.locator('#pick')).toBeVisible()
})


test('six-photo landscape with touch gestures',async({browser})=>{
 const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:375,height:810}})
 const images=await onlineLibrary(page)
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.goto(testUrl+'/')
 await page.tap('#add')
 const photos=fixtures
 await page.setInputFiles('#files',photos)
 await expect(page.locator('.strip img')).toHaveCount(6)
 await page.tap('[data-format="4"]')
 await page.tap('[data-mode="0"]')
 const b=await page.locator('#preview').boundingBox()
 const touch=await page.context().newCDPSession(page)
 const gesture=(type,coords)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:coords.map((x,id)=>({id,x:b.x+x,y:b.y+25}))})
 await gesture('touchStart',[20,44])
 await gesture('touchMove',[10,69])
 await gesture('touchEnd',[])
 await expect.poll(async()=>Number(await page.locator('#zoom').inputValue())).toBeGreaterThan(1)
 await page.tap('#nextStep')
 await page.fill('[name=title]','六格橫幅')
 await page.tap('.submit button:first-child')
 await page.tap('#swipeTab')
 await expect(page.locator('#card h1')).toHaveText('六格橫幅')
 await page.waitForTimeout(500)
 await page.screenshot({path:'test-results/wide.png'})
 const img=page.locator('#card img').last()
 const result=await img.evaluate(im=>({w:im.naturalWidth,h:im.naturalHeight,data:im.src.split(',')[1]}))
 expect(result.w/result.h).toBeCloseTo(1.91,2)
 expect(jpeg([...images.values()][0]).size).toBeLessThanOrEqual(2097152)
 await page.close()
})


async function dragPin(page,dx,dy,selector='#fineMap'){
 const pin=page.locator(selector+' .tripod')
 await pin.scrollIntoViewIfNeeded()
 const before=await pin.boundingBox()
 const x=before.x+before.width/2,y=before.y+before.height/2
 await page.mouse.move(x,y)
 await page.mouse.down()
 await page.mouse.move(x+dx,y+dy,{steps:6})
 await page.mouse.up()
 await page.waitForTimeout(250)
 const after=await pin.boundingBox()
 expect(Math.abs(after.x-before.x-dx)).toBeLessThan(2)
 expect(Math.abs(after.y-before.y-dy)).toBeLessThan(2)
}
test('refine position, aim, cancel and save',async({page})=>{
 await onlineLibrary(page)
 await page.setViewportSize({width:390,height:840})
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.goto('/')
 await page.click('#add')
 await page.setInputFiles('#files',{name:'test.jpg',mimeType:'image/jpeg',buffer:taggedJpeg()})
 await expect(page.locator('#location')).toContainText('25.100000')
 await page.click('#refine')
 await dragPin(page,42,0)
 expect(Number((await page.innerText('#readout')).split(',')[1])).toBeGreaterThan(121.65)
 await page.click('#restoreGps')
 await expect(page.locator('#readout')).toContainText('121.650000')
 await page.click('#cancelPos')
 await page.fill('#place','25.0339,121.5645')
 await page.click('#find')
 await page.click('#refine')
 await expect(page.locator('#meters,[data-nudge]')).toHaveCount(0)
 await dragPin(page,0,-23)
 const chosen=await page.innerText('#readout')
 expect(Number(chosen.split(',')[0])).toBeGreaterThan(25.0339)
 await page.waitForSelector('#fineMap .leaflet-tile-loaded')
 await page.waitForTimeout(600)
 await page.screenshot({path:'test-results/position.png'})
 await page.click('#setAngle')
 const bounds=await page.locator('#fineMap .tripod').boundingBox()
 await page.mouse.click(bounds.x+bounds.width/2+100,bounds.y+bounds.height/2)
 await expect(page.locator('#bearing')).toHaveText(/朝東 · (89|90|91)°/)
 await page.locator('#direction').fill('90')
 await page.click('#ccw')
 await page.screenshot({path:'test-results/heading.png'})
 await page.click('#acceptPos')
 await expect(page.locator('#location')).toContainText(chosen)
 await page.click('#refine')
 await dragPin(page,0,33)
 await page.click('#clearAngle')
 await page.click('#cancelPos')
 await expect(page.locator('#location')).toContainText(chosen)
 await expect(page.locator('#location')).toContainText('89°')
 await page.fill('[name=title]','臺北 101 機位')
 await page.click('[value=public]')
 await expect(page.locator('#modal')).not.toBeVisible()
 await page.reload()
 await page.click('#swipeTab')
 await page.click('#card')
 await expect(page.locator('#viewPoint')).toContainText('朝東 · 89°')
 await page.click('#viewPoint')
 await expect(page.locator('#readout')).toHaveText(chosen)
 await expect(page.locator('#fineMap .tripod span')).toBeVisible()
 await page.keyboard.press('Escape')
 await page.click('#editSpot')
 await page.click('#changeLocation')
 await dragPin(page,0,33)
 const changed=await page.innerText('#readout')
 expect(changed).not.toBe(chosen)
 await page.click('#acceptPos')
 await expect(page.locator('dialog#modal')).toContainText(changed)
})


test('no default pins or swipe cards',async({page})=>{
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.goto('/')
 await expect(page.locator('#summary')).toContainText('0 個地點')
 await expect(page.locator('.pin,article')).toHaveCount(0)
 await page.click('#swipeTab')
 await expect(page.locator('#card')).toHaveCount(0)
 await page.click('#firstPhoto')
 await expect(page.locator('#pick')).toBeVisible()
})


test('online album survives reload and retains all photos',async({page})=>{
 await onlineLibrary(page)
 await page.setViewportSize({width:390,height:840})
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.goto('/')
 await page.click('#add')
 await page.setInputFiles('#files',fixtures[0])
 await page.fill('[name=title]','我的相簿')
 await page.click('.submit button:first-child')
 await page.click('#mobileList')
 await page.click('.info')
 const pick=page.waitForEvent('filechooser')
 await page.click('#appendPhotos')
 await (await pick).setFiles(fixtures.slice(1,4))
 await expect(page.locator('.albumGrid img')).toHaveCount(4)
 await page.fill('#album [name=note]','湖畔黃昏')
 await page.screenshot({path:'test-results/album.png'})
 await page.click('#saveAlbum')
 await expect(page.locator('.counter')).toHaveText('4 / 4')
 await page.reload()
 await page.click('#mobileList')
 await page.click('.info')
 await expect(page.locator('.counter')).toHaveText('1 / 4')
 await expect(page.locator('#modal')).toContainText('湖畔黃昏')
})


test('legacy post needs explicit approval of this browser',async({page})=>{
 const url='https://photomap-uploads.test.workers.dev'
 const headers={'Access-Control-Allow-Origin':testUrl}
 const row={title:'早期景點',lat:25,lng:121,author:'舊作者',id:'12345678-1234-1234-1234-123456789abc'}
 await page.route('**/uploads.json',r=>r.fulfill({json:{url}}))
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.route(url+'/health',r=>r.fulfill({headers,json:{ready:true}}))
 await page.route(url+'/spots',r=>r.fulfill({headers,json:[row]}))
 await page.route('https://raw.githubusercontent.com/**',r=>r.fulfill({body:taggedJpeg(),contentType:'image/jpeg'}))
 await page.goto('/')
 await page.click('.info')
 await expect(page.locator('#editSpot')).toHaveCount(0)
 await page.click('#claim')
 const cmd=await page.locator('.claim').innerText()
 const hash=cmd.split(' ').at(-1)
 expect(hash).toMatch(/^[a-f0-9]{64}$/)
 row.editHash='a'.repeat(64)
 await page.reload()
 await page.click('.info')
 await expect(page.locator('#editSpot')).toHaveCount(0)
 row.editHash=hash
 await page.reload()
 await page.click('.info')
 await expect(page.locator('#editSpot')).toBeVisible()
})


import {PrivateChoices} from './worker/preferences.js'
import {DatabaseSync} from 'node:sqlite'
function storeForTest(){
 const db=new DatabaseSync(':memory:')
 const sql={exec(q,...args){
  if(!args.length&&q.startsWith('CREATE')){db.exec(q);return}
  const result=db.prepare(q).all(...args)
  return {toArray:()=>result}
 }}
 return new PrivateChoices({storage:{sql,transactionSync:fn=>fn()}})
}
async function sampleChoices(page){
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[1,2,3,4].map(i=>({title:'[PhotoMap] 測試 '+i,number:i,user:{login:'test'},body:'PhotoMap: 25.1, 121.65\n\nhttps://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc'}))}))
 await page.route('https://github.com/user-attachments/**',r=>r.fulfill({body:fixtures[0].buffer,contentType:'image/jpeg'}))
}
test('immediate persistence, migration, prompt and backup',async({page})=>{
 await sampleChoices(page)
 await page.goto('/')
 await page.evaluate(()=>{localStorage.clear();localStorage.setItem('choices',JSON.stringify({gh1:1,gh99:-1}))})
 await page.reload()
 await page.click('#swipeTab')
 await expect(page.locator('#card h1')).toHaveText('測試 2')
 await page.click('#yes')
 await page.reload()
 await expect(page.locator('.liked')).toHaveCount(2)
 await page.locator('.like').nth(2).click()
 await expect(page.locator('#reminder')).toBeVisible()
 await page.click('#reminder button:last-child')
 await page.reload()
 await expect(page.locator('#reminder')).toBeHidden()
 await page.click('#storage')
 await expect(page.locator('#missing')).toContainText('1 筆')
 const event=page.waitForEvent('download')
 await page.click('#export')
 const backup=await event
 const data=JSON.parse(readFileSync(await backup.path(),'utf8'))
 expect(data).toEqual({photomap:1,choices:{gh1:1,gh2:1,gh3:1,gh99:-1}})
 await page.evaluate(()=>localStorage.clear())
 await page.reload()
 await page.click('#storage')
 page.once('dialog',d=>d.accept())
 await page.setInputFiles('.backup input',await backup.path())
 await expect(page.locator('#recordCount')).toContainText('想去 3')
})
import {readFileSync} from 'node:fs'
test('sync between browsers, offline retry, logout and isolation',async({browser})=>{
 const store=storeForTest()
 const url='https://photomap-uploads.test.workers.dev'
 const headers={'Access-Control-Allow-Origin':testUrl,'Access-Control-Allow-Headers':'Authorization,Content-Type'}
 const send=op=>store.fetch(new Request('https://internal/',{method:'POST',body:JSON.stringify(op)}))
 async function device(key){
  const page=await browser.newPage()
  await sampleChoices(page)
  await page.route('**/uploads.json',r=>r.fulfill({json:{url}}))
  await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'application/javascript',body:"window.google={accounts:{id:{initialize(o){this.cb=o.callback},renderButton(el){el.innerHTML='<button id=signinMock>Google</button>';el.firstChild.onclick=()=>this.cb({credential:'mock'})},disableAutoSelect(){}}}}"}))
  await page.route(url+'/**',async r=>{
   const path=new URL(r.request().url()).pathname
   if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204})
   if(path==='/health')return r.fulfill({headers,json:{ready:true,clientId:'123-test.apps.googleusercontent.com'}})
   if(path==='/spots')return r.fulfill({headers,json:[]})
   if(path==='/login'){
    await send({kind:'login',proof:key,key})
    return r.fulfill({headers,json:{session:'same.'+key}})
   }
   const {changes}=r.request().postDataJSON()
   const result=await send({kind:path.slice(1),key:r.request().headers().authorization.split('.')[1],changes})
   await r.fulfill({headers,status:result.status,json:await result.json()})
  })
  await page.goto(testUrl+'/')
  await expect(page.locator('.like')).toHaveCount(4)
  return page
 }
 const a=await device('first'),b=await device('second')
 const login=async page=>{
  await page.click('#storage')
  await page.click('#account #signinMock')
  await expect(page.locator('#storage span')).toHaveText('已同步')
  await page.click('#account .close')
 }
 await a.locator('.like').first().click()
 await a.click('#googleHeader #signinMock')
 await expect(a.locator('#googleLogin')).toBeHidden()
 await expect(a.locator('#storage span')).toHaveText('已同步')
 await b.click('#swipeTab')
 await b.click('#skip')
 await expect(b.locator('#card h1')).toHaveText('測試 2')
 await b.click('#mapTab')
 await b.locator('.like').nth(1).click()
 await login(b)
 await expect(b.locator('.liked')).toHaveCount(1)
 await a.click('#storage')
 await a.click('#syncNow')
 await expect(a.locator('#recordCount')).toContainText('略過 1')
 await a.click('#account .close')
 await a.context().setOffline(true)
 await a.locator('.like').nth(2).click()
 await expect(a.locator('#storage span')).toHaveText('離線暫存')
 await a.context().setOffline(false)
 await expect(a.locator('#storage span')).toHaveText('已同步')
 await b.click('#storage')
 await b.click('#syncNow')
 await expect(b.locator('#recordCount')).toContainText('想去 2')
 b.once('dialog',d=>d.accept())
 await b.click('#signOut')
 await expect(b.locator('#googleHeader #signinMock')).toBeVisible()
 await expect(b.locator('#recordCount')).toContainText('想去 0')
 expect((await send({kind:'preferences',key:'second',changes:[]})).status).toBe(401)
 expect((await send({kind:'preferences',key:'wrong',changes:[]})).status).toBe(401)
 expect((await send({kind:'preferences',key:'first',changes:[['gh5',1,1,'extra']]})).status).toBe(400)
 await a.close();await b.close()
})

test('second GitHub page and in-app storage warning',async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{value:'Instagram'}))
 await sampleChoices(page)
 await page.route('https://api.github.com/**',r=>new URL(r.request().url()).searchParams.get('page')==='1'
  ?r.fulfill({json:Array(100).fill({title:'unrelated',body:''})}):r.fallback())
 await page.goto('/')
 await expect(page.locator('.like')).toHaveCount(4)
 await page.click('#storage')
 await expect(page.locator('#googleInfo')).toContainText('內建瀏覽器')
})
test('unavailable local storage keeps choices in memory with a warning',async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('blocked')}}))
 await sampleChoices(page)
 await page.goto('/')
 await page.locator('.like').first().click()
 await page.click('#storage')
 await expect(page.locator('#recordCount')).toContainText('想去 1')
 await expect(page.locator('#storageState')).toHaveText('無法儲存')
})

import {PhotoLibrary,CAP} from './worker/library.js'
test('Drive catalog supports more than 250 photos, ownership, paging, quota and private IDs',async()=>{
 const db=new DatabaseSync(':memory:')
 const sql={exec(q,...args){const result=db.prepare(q).all(...args);return {toArray:()=>result}}}
 const env={DRIVE_OWNER:JSON.stringify({root:'test'}),TOTAL:{limit:()=>({success:true})},UPLOADS:{limit:()=>({success:true})}}
 const lib=new PhotoLibrary({storage:{sql,transactionSync:fn=>fn()}},env)
 const request=(url,options)=>lib.fetch(new Request(url,options))
 env.LIBRARY={get:()=>({fetch:request}),idFromName:id=>id}
 lib.run("INSERT INTO config VALUES('root','test')")
 lib.run('UPDATE usage SET bytes=500000000,count=251')
 for(let n=0;n<201;n++)lib.run('INSERT INTO spots(id,data) VALUES(?,?)',String(n),JSON.stringify({id:n}))
 const first=await request('https://local/spots')
 expect((await first.json()).length).toBe(200)
 expect(await (await request('https://local/spots?before='+first.headers.get('X-Next'))).json()).toEqual([{id:0}])
 const jpegFile=jpeg(taggedJpeg())
 lib.drive=async(url,options)=>{
  if(url.includes('uploadType=multipart')){
   expect(options.body.size).toBeGreaterThan(jpegFile.size)
   return Response.json({id:'opaque-drive-id',size:jpegFile.size})
  }
  if(url.includes('alt=media'))return new Response(jpegFile,{headers:{'Content-Type':'image/jpeg'}})
  return Response.json({id:'folder'})
 }
 const id=crypto.randomUUID()
 const post=async(key,edit=false,spot=id)=>{
  const data=new FormData()
  data.set('key',key.repeat(64))
  data.set('spot',JSON.stringify({title:'測試',id:spot,lat:25,lng:121,edit,version:1}))
  data.set('photo',jpegFile,'photo.jpg')
  const req=new Request('https://local/upload',{method:'POST',headers:{origin:'https://yangphototw.github.io'},body:data})
  req.headers.set('Content-Length',String((await req.clone().arrayBuffer()).byteLength))
  return worker.fetch(req,env)
 }
 const res=await post('a')
 expect(res.status).toBe(201)
 const item=await res.json()
 expect(item.photos[0].drive).toBe(true)
 expect(JSON.stringify(item)).not.toContain('opaque-drive-id')
 expect((await request('https://local/photo?id=opaque-drive-id')).status).toBe(404)
 expect((await request('https://local/photo?id='+item.photos[0].id)).status).toBe(200)
 expect((await post('b',true)).status).toBe(403)
 expect((await post('a',true)).status).toBe(200)
 expect((await post('a',true)).status).toBe(409)
 expect(lib.one('SELECT count FROM usage').count).toBe(253)
 lib.run('UPDATE usage SET bytes=?',CAP-jpegFile.size)
 const results=await Promise.all([post('a',false,crypto.randomUUID()),post('a',false,crypto.randomUUID())])
 expect(results.map(r=>r.status).sort()).toEqual([201,507])
 expect(lib.one('SELECT bytes FROM usage').bytes).toBe(CAP)
})

for(const width of [390,1280])test('address lookup, multiple choices and pin from Maps '+width,async({page})=>{
 await page.setViewportSize({width,height:850})
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 const terms=[]
 await page.route('https://photon.komoot.io/**',r=>{
  terms.push(new URL(r.request().url()).searchParams.get('q'))
  return r.fulfill({json:{features:[1,2].map(n=>({geometry:{coordinates:[121.56+n/1000,25.03]},properties:{name:'選項'+n,city:terms.at(-1).includes('蓮海路')?'高雄市':'臺北市',district:terms.at(-1).includes('蓮海路')?'鼓山區':'信義區',housenumber:terms.at(-1).includes('蓮海路')?'70':'45',street:terms.at(-1).includes('蓮海路')?'蓮海路':'市府路',countrycode:'TW'}}))}})
 })
 await page.goto('/')
 await page.fill('#search input','110台北市信義區市府路４５號5樓')
 await page.press('#search input','Enter')
 await expect(page.locator('#search .location-results button')).toHaveCount(2)
 expect(terms[0]).toBe('臺北市 信義區 市府路 45')
 await page.screenshot({path:'test-results/search'+width+'.png'})
 await page.locator('#search .location-results button').last().click()
 await page.click('.here',{timeout:4000})
 await expect(page.locator('[name=title]')).toHaveValue('選項2')
 await expect(page.locator('#location')).toContainText('121.562')
 await page.fill('#place','高雄市鼓山區蓮海路70號')
 await page.click('#find')
 await page.locator('.place-search .location-results button').first().click({timeout:4000})
 expect(terms[1]).toBe('高雄市 鼓山區 蓮海路 70')
 await page.fill('#place','https://www.google.com/maps/place/Test/@24.123,120.32,17z/data=!3d25.0339!4d121.5645')
 await page.press('#place','Enter')
 await expect(page.locator('#location')).toContainText('121.5645')
 expect(terms.length).toBe(2)
})
test('paged viewport, thumbnails, cards and detail originals',async({page})=>{
 const url='https://photomap-uploads.test.workers.dev'
 const headers={'Access-Control-Allow-Origin':testUrl,'Access-Control-Expose-Headers':'X-Next'}
 const rows=[1,2].map(n=>({id:crypto.randomUUID(),title:'景點'+n,lat:25.01+n*.02,lng:121.5,photos:[{id:crypto.randomUUID(),drive:true}]}))
 const queries=[]
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.route('**/uploads.json',r=>r.fulfill({json:{url}}))
 await page.route(url+'/health',r=>r.fulfill({headers,json:{ready:true}}))
 await page.route(url+'/spots*',r=>{
  const q=new URL(r.request().url()).searchParams
  queries.push(q)
  return r.fulfill({headers:{...headers,'X-Next':q.has('before')?'':'10'},json:[rows[q.has('before')?1:0]]})
 })
 await page.route(url+'/photo/**',r=>r.fulfill({body:fixtures[0].buffer,contentType:'image/jpeg'}))
 await page.goto('/')
 await expect(page.locator('article img')).toHaveAttribute('src',/view=thumb/)
 await expect.poll(()=>queries.some(q=>q.has('bounds'))).toBeTruthy()
 expect(queries.some(q=>q.has('before'))).toBe(false)
 await page.click('#list .more')
 await expect(page.locator('article')).toHaveCount(2)
 await page.locator('.info').first().click()
 await expect(page.locator('.hero img')).toHaveAttribute('src',url+'/photo/'+rows[0].photos[0].id)
 await page.click('#modal .close')
 await page.click('#swipeTab')
 await expect(page.locator('#card img').last()).toHaveAttribute('src',/view=card/)
})
test('short link resolves map pin, and nearby fallback stays explicit',async({page})=>{
 const url='https://photomap-uploads.test.workers.dev'
 const headers={'Access-Control-Allow-Origin':testUrl}
 await page.route('**/uploads.json',r=>r.fulfill({json:{url}}))
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.route(url+'/health',r=>r.fulfill({headers,json:{ready:true}}))
 await page.route(url+'/spots',r=>r.fulfill({headers,json:[]}))
 await page.route(url+'/maps-link?code=abc123',r=>r.fulfill({headers,json:{url:'https://www.google.com/maps/place/X/@24.11,121.12,15z/data=!3d25.123456!4d121.555555'}}))
 await page.route('https://photon.komoot.io/**',r=>r.fulfill({json:{features:[{geometry:{coordinates:[121.1,25.1]},properties:{street:'測試路',countrycode:'TW'}}]}}))
 await page.goto('/')
 await expect.poll(()=>page.locator('#add').isVisible()).toBeTruthy()
 await page.click('#add')
 await page.fill('#place','測試路999號')
 await page.click('#find')
 await expect(page.locator('.location-results:visible')).toContainText('未確認完整地址')
 await page.fill('#place','https://maps.app.goo.gl/abc123?g_st=example')
 await page.click('#find')
 await expect(page.locator('#location')).toContainText('121.555555')
})

test('live place suggestions wait for IME, cancel stale input and pick by touch or keyboard',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 const calls=[]
 await page.route('https://photon.komoot.io/**',async route=>{
  const q=new URL(route.request().url()).searchParams.get('q')
  calls.push(q)
  if(q==='舊地點')await new Promise(r=>setTimeout(r,950))
  await route.fulfill({json:{features:[1,2].map(i=>({geometry:{coordinates:[121.5+i/100,25.1]},properties:{name:q+i,countrycode:'TW',city:'臺北市'}}))}})
 })
 await page.goto('/')
 const input=page.locator('#search input')
 const options=page.locator('#search [role=option]')
 await input.dispatchEvent('compositionstart')
 await input.fill('正在選字')
 await page.waitForTimeout(450)
 expect(calls).toEqual([])
 await input.dispatchEvent('compositionend')
 await input.fill('舊地點')
 await expect.poll(()=>calls.length).toBe(1)
 await input.fill('台北')
 await input.fill('台北101')
 await expect(options.first()).toContainText('台北1011')
 await page.waitForTimeout(700)
 await expect(options.first()).toContainText('台北1011')
 expect(calls).toEqual(['舊地點','台北101'])
 await options.last().click()
 await expect(page.locator('.leaflet-popup-content strong')).toHaveText('台北1012')
 await page.click('.here')
 const place=page.locator('#place')
 await place.fill('高雄')
 await expect(page.locator('.place-search [role=option]')).toHaveCount(2)
 await place.press('ArrowDown')
 await place.press('ArrowDown')
 await place.press('Enter')
 await expect(place).toHaveValue('高雄2')
 await expect(page.locator('#location')).toContainText('121.520')
 await place.fill('關閉建議')
 await place.press('Escape')
 await page.waitForTimeout(450)
 await expect(place).toHaveAttribute('aria-expanded','false')
 expect(calls).not.toContain('關閉建議')
 await place.fill('清空搜尋')
 await place.clear()
 await page.waitForTimeout(450)
 expect(calls).not.toContain('清空搜尋')
 await place.fill('25.123,121.333')
 await expect(page.locator('.place-search [role=option]')).toContainText('指定位置')
 await expect(page.locator('#location')).toContainText('121.520')
})

test('hover keeps map pin fixed and mini map does not recenter after input',async({page})=>{
 await sampleChoices(page)
 await page.goto('/')
 const pin=page.locator('#map .pin').first()
 await expect(pin).toBeVisible()
 // Wait for the initial Leaflet fitBounds zoom before measuring hover alone.
 await page.waitForTimeout(650)
 await expect(pin).toBeVisible()
 const start=await pin.boundingBox()
 for(const x of [start.width/2,4]){
  await page.mouse.move(start.x+x,start.y+start.height/2)
  for(let i=0;i<5;i++){
   await page.waitForTimeout(65)
   expect(await pin.boundingBox()).toEqual(start)
  }
  await page.mouse.move(10,10)
 }
 await page.click('#add')
 await page.fill('#place','25.0339,121.5645')
 await page.click('#find')
 await dragPin(page,56,-12,'#mini')
 const mini=page.locator('#mini')
 const box=await mini.boundingBox()
 const target={x:box.x+box.width/2-55,y:box.y+box.height/2+24}
 await page.mouse.click(target.x,target.y)
 await page.waitForTimeout(350)
 const after=await mini.locator('.tripod').boundingBox()
 expect(Math.abs(after.x+20-target.x)).toBeLessThan(2)
 expect(Math.abs(after.y+20-target.y)).toBeLessThan(2)
 await page.click('#refine')
 await page.click('#fineMap .leaflet-control-zoom-in')
 await page.click('#fineMap .leaflet-control-zoom-in')
 await expect(page.locator('#fineMap .leaflet-control-zoom-in')).toHaveAttribute('aria-disabled','true')
 await expect(page.locator('#fineMap .leaflet-tile-loaded').first()).toBeAttached()
 const lat=async()=>Number((await page.innerText('#readout')).split(',')[0])
 const old=await lat()
 await dragPin(page,0,-5)
 const delta=await lat()-old
 expect(delta).toBeGreaterThan(0)
 expect(delta).toBeLessThan(0.000009)
 const fixed=await page.locator('#fineMap .tripod').boundingBox()
 await page.click('#setAngle')
 expect(await page.locator('#fineMap .tripod').boundingBox()).toEqual(fixed)
})
test('mobile drag and pan stop on release, including near the edge',async({browser})=>{
 const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
 await page.route('**/uploads.json',r=>r.fulfill({json:{url:''}}))
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.goto(testUrl+'/')
 await page.tap('#add')
 await page.tap('#nextStep')
 const touch=await page.context().newCDPSession(page)
 async function drag(x,y,dx,dy){
  const move=(type,f)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{id:0,x:x+dx*f,y:y+dy*f}]})
  await move('touchStart',0)
  for(let i=1;i<=6;i++)await move('touchMove',i/6)
  await move('touchEnd',1)
 }
 for(const selector of ['#mini','#fineMap']){
  if(selector==='#fineMap')await page.tap('#refine')
  const map=page.locator(selector)
  await map.scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  const b=await map.boundingBox()
  const marker=map.locator('.tripod')
  const before=await marker.boundingBox()
  const x=before.x+20,y=before.y+20,dx=b.x+28-x
  await drag(x,y,dx,14)
  await page.waitForTimeout(450)
  const atEdge=await marker.boundingBox()
  expect(Math.abs(atEdge.x-before.x-dx)).toBeLessThan(3)
  expect(Math.abs(atEdge.y-before.y-14)).toBeLessThan(3)
  const readout=page.locator(selector==='#mini'?'#location':'#readout')
  const selected=await readout.innerText()
  await drag(b.x+b.width/2,b.y+b.height/2,62,0)
  await page.waitForTimeout(400)
  const panned=await marker.boundingBox()
  expect(Math.abs(panned.x-atEdge.x-62)).toBeLessThan(3)
  expect(await readout.innerText()).toBe(selected)
 }
 await page.close()
})
