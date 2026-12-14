import {readFileSync,readdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {packet,contains} from '../src/explorar/blocos.mjs'
import {at,nearest,keyOf} from '../src/explorar/vizinhas.mjs'
import {channels,siteKey,census,row,missing} from '../src/explorar/serie.mjs'
import {fileList} from '../dados.mjs'
const dir=resolve(process.argv[2]||'docs')
function load(f,k,id){
 const data=readFileSync(resolve(dir,f),'ascii')
 const prefix='window.terrenoSP("'+k+'","'+id+'","'
 assert.ok(data.startsWith(prefix)&&data.endsWith('");'),f)
 const body=data.slice(prefix.length,-3)
 assert.ok(!/[^A-Za-z0-9+/=]/.test(body),f)
 const z=gunzipSync(Buffer.from(body,'base64'))
 return packet(k,id,z.buffer.slice(z.byteOffset,z.byteOffset+z.byteLength))
}
const db=load('limites.js','meta','sp')
const v=load('vizinhas.js','v','sp')
const state=load('estado.js','s','sp')
assert.equal(state.lights.length,6000)
assert.equal(db.city.length,645)
assert.deepEqual(Object.keys(db).sort(),['city','focus','l','m','r','stats'].sort())
assert.deepEqual(Object.keys(db.stats).sort(),['n','points','included','unmatched','outsidePoints'].sort())
assert.equal(v.length/3,267722)
const pathsDocs=await fileList(dir)
const hyd=load('rios.js','rios','sp')
const historic=load('historico.js','hist','sp')
const samples=new Set(),sites=new Set(),names=new Set()
const sampleTiles=new Set()
let named=0
const totals=new Map()
const count=new Uint32Array(65536),places=new Uint32Array(65536)
for(let i=0;i<v.length/3;i++){
 const a=at(v,i)
 assert.ok(a.city<645||a.city===65535)
 assert.ok(a.x>=0&&a.x<33280&&a.y>=0&&a.y<22400&&a.n>=1&&a.n<=16)
 const id=keyOf(a.x,a.y)
 assert.ok(!totals.has(id))
 totals.set(id,a.n);samples.add(id)
 if(db.city[a.city]?.name==='Ourinhos')sites.add(siteKey(a))
 count[a.city]+=a.n;places[a.city]++
}
assert.equal(count[65535],105)
assert.equal(count.reduce((x,y)=>x+y,0),270637)
const ctx=new Set(db.r)
let noTown=0,missingCenters=0
for(const [i,c] of db.city.entries()){
 assert.deepEqual(Object.keys(c).sort(),['id','name','at','bounds','rings','n','points'].sort())
 assert.ok(Number.isInteger(c.id)&&c.id>=3500000&&c.id<3600000&&typeof c.name==='string')
 assert.ok(c.rings.length>0&&c.rings.every(a=>a.length>=8&&a.every(Number.isInteger)))
 assert.equal(c.n,count[i]);assert.equal(c.points,places[i])
 const [x,y]=c.at
 if(!contains(c,x,y))noTown++
 if(!ctx.has(Math.floor(x/512)+'_'+Math.floor(y/512)))missingCenters++
}
assert.equal(missingCenters,0)
for(const [name,n,m] of [['Ourinhos',142,140],['São Carlos',620,619],['São Paulo',499,490],['Santos',87,87]]){
 const id=db.city.findIndex(c=>c.name===name),c=db.city[id]
 assert.deepEqual([c.n,c.points],[n,m])
 const results=nearest(v,...c.at,id)
 assert.equal(results.count,m)
 const keys=new Set()
 let last=-1
 for(let k=0;k<m;k++){
  const g=results.get(k)
  assert.ok(g.distance>=last)
  assert.ok(g.city===id)
  last=g.distance;keys.add(keyOf(g.x,g.y))
 }
 assert.equal(keys.size,m)
}
console.log('Sedes',db.city.length,'sem interseção na malha simplificada',noTown)
const all=nearest(v,...db.focus)
assert.ok(all.get(0).distance<4)
assert.ok(all.get(1).distance>=all.get(0).distance)
assert.ok(!all.get(all.count))
let n=0,paths=0,rivers=0,limits=0,localLights=0,outlines=0
const files=kind=>readdirSync(resolve(dir,kind)).filter(a=>a.endsWith('.js')).sort()
for(const type of ['m','l','u','r']){
 const expected=db[type==='u'?'r':type].map(x=>x+'.js').sort()
 assert.deepEqual(files(type),expected)
 for(const file of expected){
  const obj=load(type+'/'+file,type,file.slice(0,-3))
  if(type==='r'){
   for(const p of obj.lights){
    const k=keyOf(p.x,p.y)
    assert.equal(p.n,totals.get(k),'inconsistência entre posição e índice em '+file)
    totals.delete(k);n+=p.n;localLights++
    if(p.path.length){
     paths++
     assert.ok(Math.hypot(p.path[0]-p.x,p.path[1]-p.y)<.15)
     assert.ok(p.path.length%2===0)
    }
   }
   const key=file.slice(0,-3)
   if(obj.lights.length)sampleTiles.add(file)
   const labels=hyd[key]||[]
   assert.equal(labels.length%2,0)
   for(let i=0;i<labels.length;i+=2){
    assert.ok(Number.isInteger(labels[i])&&labels[i]>=0&&labels[i]<obj.rivers.length)
    if(i)assert.ok(labels[i]>labels[i-2])
    assert.ok(typeof labels[i+1]==='string'&&labels[i+1].length>0&&!/[<>@]/.test(labels[i+1]))
    names.add(labels[i+1]);named++
   }
   delete hyd[key]
   rivers+=obj.rivers.length
  }else if(type==='l'){
   // Each declared boundary consists solely of projected XY coordinate pairs.
   const [i,j]=file.slice(0,-3).split('_').map(Number)
   for(const line of obj){
    assert.ok(line.length%2===0&&line.length>=4)
    for(let t=0;t<line.length;t+=2){
     assert.ok(line[t]>=512*i&&line[t]<=512*(i+1)&&line[t+1]>=512*j&&line[t+1]<=512*(j+1))
    }
   }
   outlines+=obj.length
  }else if(type==='u'){
   for(const a of obj)if(a>31)throw Error('Valor fora da máscara de cobertura')
  }else{assert.equal(obj.dem.length,512*512)}
 }
 console.log(type,expected.length,'blocos')
}
assert.equal(totals.size,0);assert.equal(n,270637)
console.log({n,localLights,paths,rivers,outlines})

assert.equal(Object.keys(hyd).length,0)
assert.equal(names.size,5833)
assert.equal(named,159998)
assert.equal(outlines,548689)
assert.deepEqual(files('p'),[...sampleTiles].sort())
let matrices=0,flagged=0
const granules=new Set()
for(const name of sampleTiles){
 const key=name.slice(0,-3)
 const [x,y]=key.split('_').map(Number)
 const m=load('p/'+name,'p',key)
 for(const [id,s] of m){
  const px=x*512+Math.floor(id/16384)/32,py=y*512+(id%16384)/32
  assert.ok(samples.delete(keyOf(px,py)),'Amostra sem posição declarada em '+name)
  assert.match(s.scene,/^2021\d{4}T\d{6}_\d{8}T\d{6}_T\d{2}[A-Z]{3}$/)
  assert.equal(s.values.length,325)
  assert.ok(s.values[312]<=11)
  if(![4,5,6].includes(s.values[312]))flagged++
  granules.add(s.scene)
  matrices++
 }
}
assert.equal(samples.size,0)
assert.equal(matrices,267722)
assert.equal(flagged,126)
assert.equal(granules.size,145)
console.log({matrices,flagged,granules:granules.size,named,uniqueNames:names.size})
assert.deepEqual(Object.keys(historic).sort(),['ref','scenes','sites','time'])
assert.equal(historic.time.length,84)
assert.equal(historic.sites.length,140)
assert.deepEqual(new Set(historic.sites.map(a=>a.join('_'))),sites)
assert.equal(historic.sites[historic.ref].join('_'),'400745_409537')
const dim={S2:12,S1:2,L8:8,L9:8}
assert.equal(channels.length,30)
for(const [k,expected] of Object.entries({S2:84,S1:45,L8:80,L9:48})){
 const a=historic.scenes[k]
 assert.equal(a.length,84)
 assert.equal(a.filter(Boolean).length,expected)
 assert.ok(a.every(v=>!v||/^[A-Z0-9_]+$/.test(v)))
}
for(const type of ['h','obs'])assert.deepEqual(files(type),Array.from(sites,s=>s+'.js').sort())
let common=0
for(const id of sites){
 const cube=load('h/'+id+'.js','h',id)
 const obs=load('obs/'+id+'.js','obs',id)
 assert.deepEqual(Object.keys(obs).sort(),Object.keys(dim).sort())
 for(const [k,rows] of Object.entries(obs)){
  let previous=0
  for(const values of rows){
   assert.equal(values.length,dim[k]+1)
   assert.ok(values[0]>previous&&values[0]>=20130101&&values[0]<=20251231)
   previous=values[0]
   assert.ok(values.every(Number.isInteger))
  }
 }
 common+=census(cube,1).valid
 if(id==='400745_409537'){
  assert.equal(row(cube,0,28,3)[12],3224)
  assert.equal(row(cube,1,28,3)[12],3516)
  assert.equal(census(cube,1).valid,46368)
  assert.equal(census(cube,0).valid,46942)
  assert.equal(obs.S2.length,543)
  assert.equal(obs.S2.filter(a=>a[4]!==missing).length,307)
 }
}
assert.equal(common,6503663)
console.log('Verificados',pathsDocs.length,'arquivos geográficos e',common,'valores na grade comum')
