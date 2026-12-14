import {fileURLToPath} from 'node:url'
import {copyFile,writeFile,readdir} from 'node:fs/promises'
import {copyData,fileList,dirs,rootPackets} from './dados.mjs'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const from='dist/explorar'
const allow=new Set([...dirs,...rootPackets,'index.html','classico.html','.nojekyll','atlas.jpg'])
for(const name of await readdir('docs'))assert(allow.has(name),'Arquivo inesperado em docs/'+name)
await copyData(from,'docs')
assert.deepEqual((await fileList('docs')).sort(),(await fileList(from)).sort())
await copyFile(from+'/classico.html','docs/classico.html')
await copyFile(from+'/index.html','docs/index.html')
await writeFile('docs/.nojekyll','')
console.log('OK docs/index.html e docs/classico.html')
