import fs from 'node:fs/promises'
import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const read = path => fs.readFile(path,'utf8')
const meta = JSON.parse(await read('data/atlas.json'))
const grids = {}
for (const [key, region] of Object.entries(meta.regions)){
  const blob = await fs.readFile('data/'+key+'.grid.gz')
  if (createHash('sha256').update(blob).digest('hex') !== region.sha256) throw Error('Falha na verificação de '+key)
  grids[key] = blob.toString('base64')
}
const app = await build({
  entryPoints:['src/main.mjs'], bundle:true, write:false, minify:true, charset:'utf8',
  format:'iife',platform:'browser',target:'es2020',legalComments:'inline'
})
const license = await read('node_modules/three/LICENSE')
const fsafe = await read('src/theme.css')
const page = (await read('src/page.html'))
  .replace('/* css */',()=>fsafe)
  .replace('<!-- three-license -->',()=> '<!-- '+license.replaceAll('--','—')+' -->')
  .replace('/* atlas */',()=> 'window.atlasData='+JSON.stringify({meta,grids})+';')
  .replace('/* viewer */',()=>app.outputFiles[0].text.replace(/<\/script/ig,'<\\/script'))
await fs.mkdir('dist',{recursive:true})
await fs.writeFile('dist/index.html',page)
console.log('dist/index.html  '+(Buffer.byteLength(page)/1048576).toFixed(2)+' MiB  '+Object.keys(grids).length+' recortes')
