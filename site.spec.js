import {test,expect} from '@playwright/test'
for(const width of [1280,390])test('map and swipe '+width,async({page})=>{
 page.on('pageerror',e=>console.error(e.message))
 await page.setViewportSize({width,height:820})
 await page.route('https://api.github.com/**',r=>r.fulfill({json:[{title:'[PhotoMap] 測試點',number:1,user:{login:'test'},body:'PhotoMap: 25.1, 121.65\n測試\n![pic](https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc)'}]}))
 await page.route('https://github.com/user-attachments/**',r=>r.fulfill({path:'public/photo-1788686332361-a950c53f295a.jpg'}))
 await page.addInitScript(()=>{
  window.labels=[]
  const draw=CanvasRenderingContext2D.prototype.fillText
  CanvasRenderingContext2D.prototype.fillText=function(...args){
   window.labels.push(args[0])
   return draw.apply(this,args)
  }
 })
 await page.goto('/')
 await expect(page.locator('article')).toHaveCount(7,{timeout:3500})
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
 await expect(page.locator('h1')).toHaveText('九份老街')
 await page.click('#undo')
 await expect(page.locator('h1')).toHaveText('台北 101')
 await page.click('#saved')
 await expect(page.locator('article')).toHaveCount(1)
 await page.click('.info')
 await page.click('.close')
 await page.click('#add')
 await expect(page.locator('#mini')).toHaveAttribute('data-theme','classic'); await page.setInputFiles('input[type=file]','public/photo-1788686332361-a950c53f295a.jpg')
 await page.fill('[name=title]','我的照片')
 await page.fill('#place','24.1,121.3');await page.click('#find')
 await expect(page.locator('#location')).toContainText('24.10000')
 await page.click('[value=public]')
 await expect(page.locator('dialog a.primary')).toHaveAttribute('href',/issues\/new/)
 await page.reload();await expect(page.locator('.themes [value=classic]')).toHaveAttribute('aria-pressed','true')
 await expect(page.locator('article')).toHaveCount(8)
 await page.click('#swipeTab')
 await expect(page.locator('h1')).toHaveText('我的照片')
 await expect(page.locator('#saved')).toContainText('1')
})
import {preview} from 'vite'
let server
test.beforeAll(async()=>{server=await preview({build:{outDir:'docs'},preview:{port:4196,host:'127.0.0.1',strictPort:true}})})
test.afterAll(async()=>{await server?.close()})


