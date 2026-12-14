import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const errors=[]
const url=pathToFileURL(path.resolve('dist/index.html')).href
const ch=process.env.BROWSER_CHANNEL || 'chrome'
const browser=await chromium.launch({headless:true,channel:ch,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
 const setup=async(w,h,query)=>{
   const pg=await browser.newPage({viewport:{width:w,height:h},offline:true,acceptDownloads:true})
   pg.setDefaultTimeout(20000)
   pg.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))})
   pg.on('pageerror',e=>errors.push(e.message))
   pg.on('request',r=>{if(r.url().startsWith('http'))errors.push('Pedido de rede')})
   await pg.goto(url+query)
   await pg.waitForSelector('[data-ready="mantiqueira"]')
   return pg
 }
 const pg=await setup(1366,768,'?fixo&inspecao')
 assert.ok(await pg.evaluate(()=>!!window.viewer))
 await fs.mkdir('review',{recursive:true})
 for(const key of ['mantiqueira','sp','cantareira','serra','saocarlos']){
   await pg.locator('[data-region="'+key+'"]').click()
   await pg.waitForFunction(k=>document.body.dataset.ready===k,key)
   const res=await pg.evaluate(()=>{
     const v=window.viewer
     let target
     let delta=Infinity
     for(const g of v.groups){
       const p=v.project(g),d=p.x*p.x+p.y*p.y
       if(d<delta&&p.z>0&&p.z<1&&v.unblocked(g)){
         delta=d
         target=[v.w*(1+p.x)/2,v.h*(1-p.y)/2]
       }
     }
     return {count:v.groups.reduce((a,b)=>a+b.n,0),total:v.meta.total,target}
   })
   assert.equal(res.count,res.total)
   await pg.mouse.click(...res.target)
   await pg.waitForSelector('#pin:not([hidden]) .glass')
   if(key==='mantiqueira')await pg.screenshot({path:'review/pin.png'})
   assert.match(await pg.locator('#qty').innerText(),/registro/)
   await pg.keyboard.press('Escape')
   await pg.waitForSelector('#pin[hidden]',{state:'attached'})
   console.log(key,res.count)
 }
 await pg.mouse.move(500,300)
 await pg.mouse.down()
 await pg.mouse.move(564,346,{steps:4})
 await pg.mouse.up()
 await pg.waitForFunction(()=>window.viewer.pose.yaw!==-26)
 await pg.locator('#plus').click()
 assert.ok(await pg.evaluate(()=>window.viewer.pose.distance<128))
 await pg.locator('#top').click()
 await pg.waitForSelector('#top[aria-pressed="true"]')
 await pg.locator('#layers').click()
 for(const toggle of ['water','points','haze','lines'])await pg.locator('#'+toggle).click()
 await pg.waitForFunction(()=>window.viewer.opts.streams===0&&!window.viewer.stars.visible)
 await pg.locator('#restore').click()
 await pg.locator('#hideLayers').click()
 await pg.locator('#data').click()
 const pending=pg.waitForEvent('download')
 await pg.locator('#download').click()
 const file=await pending
 const csv=await fs.readFile(await file.path(),'utf8')
 assert.equal(csv.trim().split('\r\n').length,848)
 await pg.keyboard.press('Escape')
 await pg.setViewportSize({width:390,height:844})
 await pg.waitForFunction(()=>window.viewer.w===390&&!window.viewer.dirty)
 await pg.screenshot({path:'review/mobile.png'})
 assert.equal(await pg.evaluate(()=>document.body.scrollWidth),390)
 await pg.close()
 const flat=await setup(780,560,'?planta')
 assert.ok(await flat.locator('#fallback').isVisible())
 await flat.locator('[data-region="sp"]').click()
 await flat.waitForFunction(()=>document.body.dataset.ready==='sp')
 await flat.screenshot({path:'review/sem-webgl.png'})
 await flat.close()
 assert.deepEqual(errors,[])
 console.log('OK. WebGL, grade, CSV, gestos, tela estreita e modo sem WebGL.')
}finally { await browser.close() }
