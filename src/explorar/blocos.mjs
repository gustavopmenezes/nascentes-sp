// On-disk and HTTPS reader. Each packet is a compressed geographic block.
// Classic scripts allow the same package to work without a localhost server.
const tasks=new Map(), cache=new Map()
const parallel=6, pending=[]
let outstanding=0
function next(){
 while(pending.length&&outstanding<parallel){
  outstanding++
  const run=pending.shift()
  run().finally(()=>{outstanding--;next()})
 }
}
export function expand(value){
 const bin=atob(value), buf=new Uint8Array(bin.length)
 for(let i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i)
 return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
export function demGrid(coded,w){
 const heights=new Uint16Array(coded.length)
 for(let i=0,z=0;i<coded.length;i++){
  z=(i%w?z:0)+coded[i]
  if(z<0||z>6000)throw new Error('Elevação inválida')
  heights[i]=z
 }
 return heights
}
function group(buf,start){
 const a=new Uint16Array(buf,start)
 if(a.length%3)throw new Error('Amostra incompleta')
 const lights=[]
 for(let i=0;i<a.length;i+=3)lights.push({x:a[i]*.5,y:a[i+1]*.5,n:a[i+2]})
 return lights
}
function polylines(buf,start,finish,x,y,delta){
 const v=new Int16Array(buf,start,(finish-start)/2)
 const lines=[]
 for(let i=0;i<v.length;){
  const n=v[i++]&65535
  if(n<2||i+2*n>v.length)throw new Error('Linha vetorial incompleta')
  const path=new Float32Array(n*2)
  let u=x,r=y
  for(let t=0;t<path.length;t+=2){
   if(delta){u+=v[i++]/32;r+=v[i++]/32}
   else{u=x+v[i++]/8;r=y+v[i++]/8}
   path[t]=u;path[t+1]=r
  }
  lines.push(path)
 }
 return lines
}
export function packet(kind,key,buf){
 if(kind==='h'){
  if(buf.byteLength!==2*84*30*25*2)throw Error('Cubo histórico incompleto')
  return new Int16Array(buf)
 }
 if(kind==='p'){
  const bytes=new Uint16Array(buf)
  const size=bytes[0]
  if(size%2||size+2>buf.byteLength||(buf.byteLength-2-size)%676)throw Error('Matrizes incompletas')
  const scenes=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,2,size)))
  const pixels=new Map()
  const signed=new Int16Array(buf)
  for(let k=1+size/2;k<bytes.length;k+=338){
   const id=bytes[k]*16384+bytes[k+1]
   if(bytes[k]>=16384||bytes[k+1]>=16384||pixels.has(id))throw Error('Posição de pixel inválida')
   pixels.set(id,{scene:scenes[bytes[k+2]],centers:signed.subarray(k+3,k+9),basis:signed.subarray(k+9,k+13),values:bytes.subarray(k+13,k+338)})
  }
  return pixels
 }
 if(kind==='v'){
  if(buf.byteLength%12)throw new Error('Índice de distâncias incompleto')
  return new Uint32Array(buf)
 }
 if(kind==='meta'||kind==='rios'||kind==='hist'||kind==='obs')return JSON.parse(new TextDecoder().decode(buf))
 if(kind==='s'||kind==='m'){
  const w=kind==='s'?1664:512,h=kind==='s'?1120:512,n=w*h
  return {w,h,dem:demGrid(new Int16Array(buf,0,n),w),
   wet:new Uint8Array(buf,n*2,n),mask:new Uint8Array(buf,n*3,n),town:new Uint8Array(buf,n*4,n),
   lights:group(buf,n*5)}
 }
 if(kind==='u'){
  if(buf.byteLength!==512*512)throw new Error('Bloco de uso do solo inválido')
  return new Uint8Array(buf)
 }
 const [i,j]=key.split('_').map(Number),x=i*512,y=j*512
 if(kind==='l')return polylines(buf,0,buf.byteLength,x,y,true)
 if(kind!=='r')throw new Error('Camada desconhecida')
 const [side,riverN,sources,ptsN]=new Uint32Array(buf,0,4)
 const end=16+side*side*2,start=end+riverN
 if(side!==512||start+ptsN!==buf.byteLength)throw new Error('Relevo incompleto')
 const dem=demGrid(new Int16Array(buf,16,side*side),side)
 const rivers=polylines(buf,end,start,x,y,false)
 const a=new DataView(buf)
 const known=new Map()
 let at=start
 const lights=[]
 for(let i=0;i<sources;i++){
  const px=x+a.getUint16(at,true)/32,py=y+a.getUint16(at+2,true)/32
  const n=a.getUint16(at+4,true),length=a.getUint16(at+6,true)
  at+=8
  const path=new Float32Array(length*2)
  for(let t=0;t<length;t++){
   path[2*t]=x+a.getInt16(at,true)/8;path[2*t+1]=y+a.getInt16(at+2,true)/8
   at+=4
  }
  const k=px*33554432+py,prior=known.get(k)
  if(prior){prior.n+=n;if(!prior.path.length)prior.path=path}
  else {const rec={x:px,y:py,n,path};known.set(k,rec);lights.push(rec)}
 }
 if(at!==buf.byteLength)throw new Error('Registro de nascente incompleto')
 return {dem,rivers,lights}
}
function settle(id,v,err){
 const work=tasks.get(id)
 if(!work)return
 tasks.delete(id)
 if(err){work.fail(err);return}
 cache.set(id,v)
 if(cache.size>146)cache.delete(cache.keys().next().value)
 work.done(v)
}
export function register(g){
 g.terrenoSP=async(kind,key,data)=>{
  const id=kind+'/'+key
  if(!tasks.has(id))return
  tasks.get(id).arrived=true
  try{settle(id,packet(kind,key,await expand(data)))}
  catch(e){settle(id,null,e)}
 }
}
export function read(kind,key){
 const id=kind+'/'+key
 if(cache.has(id)){
  const value=cache.get(id)
  cache.delete(id);cache.set(id,value);return Promise.resolve(value)
 }
 if(tasks.has(id))return tasks.get(id).promise
 const work={}
 work.promise=new Promise((res,rej)=>{work.done=res;work.fail=rej})
 tasks.set(id,work)
 pending.push(()=>new Promise(resolve=>{
  const script=document.createElement('script')
  const path=kind==='s'?'estado.js':kind==='meta'?'limites.js':kind==='v'?'vizinhas.js':kind==='rios'?'rios.js':kind==='hist'?'historico.js':id+'.js'
  const stop=()=>{script.remove();resolve()}
  const error=()=>settle(id,null,new Error('Não foi possível carregar '+path))
  script.onload=()=>{if(!work.arrived)error();stop()}
  script.onerror=()=>{error();stop()}
  script.src=path;script.async=true;document.head.append(script)
 }))
 next()
 return work.promise
}
export const metres=y=>32/Math.cosh((-2221440-y*32)/6378137)
export const number=v=>v.toLocaleString('pt-BR')
export const lengthLabel=n=>n>=1000?(n/1000).toLocaleString('pt-BR',{maximumFractionDigits:2})+' km':number(Math.round(n))+' m'
export function pathLength(p){
 let len=0
 for(let i=2;i<p.length;i+=2)len+=Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1])*metres(p[i+1])
 return len
}
export function contains(c,x,y){
 const [x1,y1,x2,y2]=c.bounds
 if(x<x1||x>x2||y<y1||y>y2)return false
 x*=4;y*=4
 for(const ring of c.rings){
  let inside=false
  for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
   const a=ring[i+1],b=ring[j+1]
   if((a>y)!==(b>y)&&x<(ring[j]-ring[i])*(y-a)/(b-a)+ring[i])inside=!inside
  }
  if(inside)return true
 }
 return false
}
export function windowFor(x,y,d){
 if(d>2360)return {kind:'s',key:'sp',x:0,y:0,w:1664,h:1120,step:20}
 const mid=d>555, step=mid?4:1, close=d<125
 const w=close?448:1536, stride=close?144:step*512
 const cx=close?Math.round(x/stride)*stride:(Math.floor(x/stride)+.5)*stride
 const cy=close?Math.round(y/stride)*stride:(Math.floor(y/stride)+.5)*stride
 const kind=mid?'m':'r'
 return {kind,step,w,h:w,x:cx-w*step*.5,y:cy-w*step*.5,key:[kind,cx,cy,w].join('_')}
}
