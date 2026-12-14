import test from 'node:test'
import assert from 'node:assert/strict'
import {nearest,at} from '../src/explorar/vizinhas.mjs'
import {census,missing,offset,row,channels,readout,dateAt} from '../src/explorar/serie.mjs'
import {packet} from '../src/explorar/blocos.mjs'
import {layers} from '../src/explorar/matriz.mjs'
import {riverIndex,outletName} from '../src/explorar/rios.mjs'

test('ordena por distância, permite restringir ao município e preserva empates',()=>{
 const idx=new Uint32Array([65,64,2,63,64,65537,64,64,65538])
 const all=nearest(idx,2,2)
 assert.equal(all.get(0).distance,0)
 assert.equal(all.get(1).x,65/32)
 assert.equal(all.get(2).city,1)
 assert.equal(all.get(-1),null)
 assert.equal(all.get(3),null)
 assert.equal(nearest(idx,2,2,0).count,1)
 assert.equal(nearest(idx,2,2,2).count,0)
 assert.equal(at(idx,2).n,2)
})

test('um encontro de cursos diferentes não herda o nome do rio vizinho',()=>{
 const lines=[new Float32Array([2,0,2,4]),new Float32Array([0,3,6,3])]
 const {segments}=riverIndex([{tile:{rivers:lines},code:'1_0'}],{'1_0':[0,'Córrego A',1,'Rio B']})
 assert.equal(outletName([2,1],segments),'Córrego A')
 assert.equal(outletName([2,3],segments),'')
 assert.equal(outletName([0,1],segments),'')
 assert.equal(outletName([],segments),'')
})

test('cubo separa ausência, zero, data, suporte espacial e vizinhança',()=>{
 const a=new Int16Array(126000).fill(missing)
 a[offset(1,23,11)+12]=0
 a[offset(1,23,11)+17]=161
 a[offset(1,23,11)+24]=162
 a[offset(1,24,11)+12]=10
 assert.equal(channels.length,30)
 assert.equal(census(a,1,23,24,1).valid,1)
 assert.equal(census(a,1,23,24,3).valid,2)
 assert.equal(census(a,1,23,24,5).valid,3)
 assert.equal(census(a,0).valid,0)
 assert.equal(census(a,1).central,2)
 assert.equal(census(a,1).count,63000)
 assert.equal(row(a,1,23,11)[12],0)
 assert.equal(readout(missing,channels[0]),'—')
 assert.equal(readout(3000,channels[0]),'0,3000')
 assert.equal(dateAt({scenes:{S2:['20210502T133219_20210502T133220_T22KFV']}},'S2',0),'02/05/21')
 assert.throws(()=>packet('h','',new ArrayBuffer(10)))
 assert.throws(()=>packet('p','',new Uint16Array([42,0]).buffer))
})

test('índices respeitam denominador nulo, máscara e resolução das bandas',()=>{
 const sample={scene:'20210502T133219_20210502T133220_T22KFV',centers:[0,0,0,0,0,0],basis:[10000,0,0,10000],values:new Uint16Array(325)}
 sample.values[3*25+12]=3000
 sample.values[2*25+12]=1000
 sample.values[3*25+13]=65535
 const results=layers({},{spec:{kind:'s'}},sample)
 const ndvi=results.find(v=>v.id==='NDVI')
 assert.equal(ndvi.a[12],.5)
 assert.ok(Number.isNaN(ndvi.a[13])&&Number.isNaN(ndvi.a[0]))
 assert.equal(ndvi.grid.step,10)
 assert.equal(results.find(v=>v.id==='NDMI').grid.step,20)
})
