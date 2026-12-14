import {copyFile, mkdir, readdir, lstat} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
export const rootPackets=['estado.js','limites.js','vizinhas.js','rios.js','historico.js']
export const dirs=['m','l','u','r','p','h','obs']

// Only numeric geographic packets belong to a build. Never copy from a raw data tree.
export async function fileList(src){
 const list=[...rootPackets]
 for(const dir of dirs){
  const info=await lstat(join(src,dir))
  assert(info.isDirectory(),dir)
  const items=await readdir(join(src,dir),{withFileTypes:true})
  for(const item of items){
   assert(item.isFile()&&/^\d+_\d+\.js$/.test(item.name),'Arquivo inesperado em '+dir)
   list.push(dir+'/'+item.name)
  }
 }
 return list
}
export async function copyData(src,dest){
 assert.notEqual(resolve(src),resolve(dest))
 const files=await fileList(src)
 for(const dir of dirs)await mkdir(join(dest,dir),{recursive:true})
 for(let i=0;i<files.length;i+=12){
  await Promise.all(files.slice(i,i+12).map(async file=>{
   if(!file.includes('/'))assert((await lstat(join(src,file))).isFile(),file)
   await copyFile(join(src,file),join(dest,file))
  }))
 }
 console.log(files.length,'arquivos geográficos copiados')
}
