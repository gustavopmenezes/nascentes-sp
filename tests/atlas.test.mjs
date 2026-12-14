import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {decode,lamps,lonLat,elevation,pointsCSV} from '../src/atlas.mjs'

const atlas=JSON.parse(fs.readFileSync('data/atlas.json','utf8'))
test('a edição estadual preserva registros e não soma recortes',()=>{
  assert.equal(atlas.year,2021)
  assert.equal(atlas.records,270637)
  assert.equal(atlas.unique,267852)
  assert.equal(atlas.regions.sp.total,atlas.records)
  assert.equal(atlas.regions.sp.cells,91744)
})
for(const m of Object.values(atlas.regions)) {
 test(m.name+' | integridade, contagens e células',()=>{
  const blob=fs.readFileSync('data/'+m.key+'.grid.gz')
  assert.equal(createHash('sha256').update(blob).digest('hex'),m.sha256)
  const unpacked=gunzipSync(blob)
  const buf=unpacked.buffer.slice(unpacked.byteOffset,unpacked.byteOffset+unpacked.byteLength)
  const data=decode(m,buf)
  assert.throws(()=>decode(m,buf.slice(1)))
  const [x,y]=lonLat(m,.5,.5)
  assert.ok(x<-44&&x>-54&&y<-19&&y>-26)
  assert.ok(elevation(data,.5,.5)>0)
  for(let j=0;j<data.dem.length;j+=2833){
     assert.equal(data.dem[j],data.pixels[4*j]*256+data.pixels[4*j+1])
     assert.ok(data.dem[j]<3000)
  }
  const all=lamps(data)
  assert.equal(all.length,m.cells)
  for(const mult of [1,2,4,6,9]){
    const groups=mult===1?all:lamps(data,mult)
    assert.equal(groups.reduce((a,b)=>a+b.n,0),m.total)
    assert.ok(groups.every(g=>g.n>0&&g.u>=0&&g.u<1&&g.v<1&&g.v>=0&&Number.isFinite(g.elev)))
  }
  assert.throws(()=>lamps(data,0))
  const csv=pointsCSV(m,all).trim().split('\r\n')
  assert.equal(csv.length,m.cells+1)
  assert.equal(csv.slice(1).reduce((n,line)=>n+Number(line.split(',')[4]),0),m.total)
 })
}
