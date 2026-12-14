import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const target=pathToFileURL(resolve('dist/explorar/index.html')).href
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const errors=[]
try{
 const page=await browser.newPage({viewport:{width:1280,height:720},offline:true,acceptDownloads:true})
 page.on('pageerror',err=>errors.push(err.message))
 page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('requisição externa offline')})
 page.setDefaultTimeout(35000)
 await page.goto(target+'?cubo=1')
 await page.waitForFunction(()=>document.body.dataset.ready==='yes')
 await page.waitForSelector('#history')
 const at=sel=>page.locator(sel)
 assert.match(await at('#histTotal').innerText(),/46.368/)
 assert.match(await at('#valInfo').innerText(),/3516/)
 await at('#nativeView').click()
 assert.match(await at('#valInfo').innerText(),/3224/)
 const download=page.waitForEvent('download')
 await at('#cubeExport').click()
 const file=await download
 const csv=await readFile(await file.path(),'utf8')
 assert.equal(csv.trim().split(/\r?\n/).length,63001)
 await at('#countView').click()
 assert.match(await at('#obsYear tr').last().innerText(),/543\s*\/\s*307/)
 await at('#trainView').click()
 await at('#widthTrain').selectOption('1')
 assert.equal(await at('#tensorShape').innerText(),'24 × 22 × 1 × 1')
 await page.keyboard.press('Escape')
 await at('#nearby').click()
 await page.waitForSelector('#pixelHistory')
 const first=await at('#loc').innerText()
 await at('#next').click()
 await page.waitForFunction(previous=>document.querySelector('#loc').innerText!==previous,first)
 await at('#previous').click()
 await page.waitForFunction(previous=>document.querySelector('#loc').innerText===previous,first)
 await page.setViewportSize({width:390,height:844})
 await page.goto(target+'?municipio=3548906')
 await page.waitForFunction(()=>document.body.dataset.ready==='yes')
 assert.match(await at('#location').innerText(),/São Carlos/)
 assert.equal(await page.evaluate(()=>document.body.scrollWidth),390)
 assert.deepEqual(errors,[])
 console.log('OK. Atlas detalhado, duas grades, CSV, histórico, treino, vizinhança e município.')
}finally{await browser.close()}
