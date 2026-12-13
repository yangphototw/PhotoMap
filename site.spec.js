const testPort=Number(process.env.PHOTOMAP_TEST_PORT||4196),testUrl='http://127.0.0.1:'+testPort
import {test,expect} from '@playwright/test'
test.beforeEach(async({page})=>{await page.route('**/uploads.json',r=>r.fulfill({json:{url:''}}))})
for(const width of [1280,390])test('map and swipe '+width,async({page})=>{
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
 await expect(page.locator('dialog a.primary')).toHaveAttribute('href',/issues\/new/)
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
 const params=new URL(await page.locator('dialog a.primary').getAttribute('href')).searchParams
 expect(params.get('body')).toContain('PhotoMap: 25.100000, 121.650000')
 issues=[{title:params.get('title'),body:params.get('body')+'![pic](https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc)',number:12,user:{login:'test'}}]
 await page.reload()
 await expect(page.locator('article')).toHaveCount(2)
 await page.click('#swipeTab')
 await expect(page.locator('.card-settings')).toContainText('f/2.8 · 1/250 s · ISO 400 · 35 mm')
 for(const origin of ['僅此裝置','社群投稿']){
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
 await page.click('[data-nudge="0"]')
 await page.click('#setAngle')
 await page.locator('#direction').fill('87')
 await page.click('#cw')
 await page.click('#acceptPos')
 await page.click('[value=public]')
 await expect(page.locator('#modal')).toContainText('每分鐘最多 3 次')
 await page.click('#retry')
 await expect(page.locator('#modal')).not.toBeVisible()
 expect(items).toHaveLength(1)
 expect(items[0].camera.iso).toBe(400)
 expect(items[0].heading).toBe(88)
 expect(items[0].lat).toBe(25.100009)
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
 await page.click('[data-nudge="0"]')
 await page.click('#acceptPos')
 await page.click('#saveAlbum')
 await expect(page.locator('.counter')).toHaveText('1 / 3')
 expect(items.length).toBe(1)
 expect(items[0].photos.length).toBe(3)
 expect(items[0].version).toBe(2)
 expect(items[0].note).toBe('晚霞')
 expect(items[0].heading).toBe(88)
 expect(items[0].lat).toBe(25.100018)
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
 await page.route('**/uploads.json',r=>r.fulfill({json:{url:''}}))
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
 expect(jpeg(Buffer.from(result.data,'base64')).size).toBeLessThanOrEqual(2097152)
 await page.close()
})


test('refine position, aim, cancel and save',async({page})=>{
 await page.setViewportSize({width:390,height:840})
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[]}))
 await page.goto('/')
 await page.click('#add')
 await page.setInputFiles('#files',{name:'test.jpg',mimeType:'image/jpeg',buffer:taggedJpeg()})
 await expect(page.locator('#location')).toContainText('25.100000')
 await page.click('#refine')
 await page.click('[data-nudge="90"]')
 await expect(page.locator('#readout')).toContainText('121.650010')
 await page.click('#restoreGps')
 await expect(page.locator('#readout')).toContainText('121.650000')
 await page.click('#cancelPos')
 await page.fill('#place','25.0339,121.5645')
 await page.click('#find')
 await page.click('#refine')
 await page.selectOption('#meters','5')
 await page.click('[data-nudge="0"]')
 await page.waitForSelector('#fineMap .leaflet-tile-loaded')
 await page.waitForTimeout(600)
 await page.screenshot({path:'test-results/position.png'})
 await page.click('#setAngle')
 const bounds=await page.locator('#fineMap').boundingBox()
 await page.mouse.click(bounds.x+bounds.width/2+100,bounds.y+bounds.height/2)
 await expect(page.locator('#bearing')).toHaveText(/朝東 · (89|90|91)°/)
 await page.locator('#direction').fill('90')
 await page.click('#ccw')
 await page.screenshot({path:'test-results/heading.png'})
 await page.click('#acceptPos')
 await expect(page.locator('#location')).toContainText('25.033945, 121.564500')
 await page.click('#refine')
 await page.click('[data-nudge="180"]')
 await page.click('#clearAngle')
 await page.click('#cancelPos')
 await expect(page.locator('#location')).toContainText('25.033945, 121.564500')
 await expect(page.locator('#location')).toContainText('89°')
 await page.fill('[name=title]','臺北 101 機位')
 await page.click('.submit button:first-child')
 await page.reload()
 await page.click('#swipeTab')
 await page.click('#card')
 await expect(page.locator('#viewPoint')).toContainText('朝東 · 89°')
 await page.click('#viewPoint')
 await expect(page.locator('#readout')).toHaveText('25.033945, 121.564500')
 await expect(page.locator('#fineMap .tripod span')).toBeVisible()
 await page.click('[data-nudge="180"]')
 await page.click('#acceptPos')
 await expect(page.locator('dialog#modal')).toContainText('25.033936')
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


test('local album survives reload and retains all photos',async({page})=>{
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
  await page.click('#signinMock')
  await expect(page.locator('#storage span')).toHaveText('已同步')
  await page.click('#account .close')
 }
 await a.locator('.like').first().click()
 await login(a)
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
