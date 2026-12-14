import {build} from 'esbuild'
import {readFile,writeFile,mkdir,copyFile,access} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const dir='src/explorar/',dest='dist/explorar/'
const [template,css,app]=await Promise.all([
 readFile(dir+'index.html','utf8'),
 readFile(dir+'estilo.css','utf8'),
 build({entryPoints:[dir+'app.mjs'],bundle:true,write:false,platform:'browser',format:'iife',target:'es2021',legalComments:'inline',minify:true})])
const license=await readFile('node_modules/three/LICENSE','utf8')
const html=template.replace('</head>',()=>'<!-- '+license.replaceAll('--','—')+' -->\n</head>').replace('/*STYLES*/',()=>css).replace('/*APP*/',()=>app.outputFiles[0].text.replaceAll('</script','<\\/script'))
await mkdir(dest,{recursive:true})
await writeFile(dest+'index.html',html)
await copyFile('dist/index.html',dest+'classico.html')
// A fresh clone already contains all of the public data in docs/.
try{await access(dest+'limites.js')}catch{
 const {copyData}=await import('./dados.mjs')
 await copyData('docs',dest)
}
console.log('OK',dest+'index.html',Buffer.byteLength(html))