import {riverIndex} from './rios.mjs'
import * as THREE from 'three'
import {terrainFragment,rayVertex as ray,starVertex as star} from '../shaders.mjs'
import {read,metres} from './blocos.mjs'
import {elevation,clamp} from '../atlas.mjs'
const fragment=terrainFragment.replace('uniform vec3 sun;',`
uniform vec3 sun;
uniform sampler2D pattern, geographical;
uniform vec4 localExtent;
uniform float urban, routes, parcels, towns, localNet, quiet;
`).replace('base += streams*neon*mix(.9,.38,isState);',`
  base += streams*neon*mix(.82,.40,isState)*mix(1.,.60,localNet);
  vec4 s = texture2D(geographical,grid);
  float u = smoothstep(.003,.75,s.r)*urban;
  vec3 light = mix(vec3(.47,.245,.24),vec3(.94,.53,.35),s.r);
  base = mix(base,light*(.6+.52*sky),.64*u);
  base += vec3(.058,.19,.23)*s.g;
  vec2 cp=(grid-localExtent.xy)/localExtent.zw;
  if(cp.x>=0. && cp.y>=0. && cp.x<=1. && cp.y<=1.){
    vec3 maps=texture2D(pattern,cp).rgb;
    float bd=min(maps.r,min(maps.g,maps.b));
    vec3 mask=max(maps-bd,vec3(0.));
    base=mix(base,vec3(.85,.68,.96),clamp(mask.b*parcels*.91,0.,1.));
    base=mix(base,vec3(.62,.9,.98),.76*towns*bd);
    base+=vec3(.10,.58,.78)*streams*mask.r;
    base=mix(base,vec3(1.,.81,.035),min(1.,mask.g*routes*1.3));
    base+=vec3(.16,.105,.0)*routes*mask.g;
  }
`).replace('1.02*f*','0.78*f*')
const starVertex=star.replace('p.y += .46;','p.y += min(.38,dist*.0025);')
const rayVertex=ray.replace('p.y+=.20;','p.y+=min(.20,dist*.0013);')
 .replace('float h=rayScale*','float h=clamp(dist/80.,.004,1.24)*rayScale*')
 .replace('float w=(.85','float w=min(1.,dist/53.)*(.85')
 .replace('float weight=log2(1.+n);','float weight=log2(1.+n);')
export function flags(index){
 index.sets={}
 for(const k of ['m','l','r'])index.sets[k]=new Set(index[k])
 index.sets.u=index.sets.r
 return index
}

// Generate an unclipped window in the global Mercator grid, with no gaps at data tile joins.
export async function gather(spec,world,index){
 const {x,y,w,h,step,kind}=spec
 const W=w*step,H=h*step,size=512*step
 const meta={key:kind==='s'?'sp':'livre',w,h,step:32*step,meters:metres(y+H/2)*step,x0:-5948160+x*32,y0:-2221440-y*32,median:541}
 const data={meta,spec,dem:new Uint16Array(w*h),pixels:new Uint8Array(w*h*4),urban:new Uint8Array(w*h*2),lights:[],rivers:[],plots:[],groups:[]}
 const pending=[]
 if(kind==='s')pending.push(Promise.resolve({tile:world,x0:0,y0:0}))
 else{
  for(let j=Math.floor(y/size);j<Math.ceil((y+H)/size);j++){
   for(let i=Math.floor(x/size);i<Math.ceil((x+W)/size);i++){
    const name=i+'_'+j
    if(!index.sets[kind].has(name))continue
    pending.push((async()=>{
     const [tile,urban,plots]=await Promise.all([read(kind,name),
      kind==='r'?read('u',name):null,
      kind==='r'&&index.sets.l.has(name)?read('l',name):null])
     return {tile,urban,plots,code:name,x0:(i*size-x)/step,y0:(j*size-y)/step}
    })())
   }
  }
 }
 const [blocks,labels]=await Promise.all([Promise.all(pending),kind==='r'?read('rios','sp').catch(()=>null):null])
 if(kind==='r')data.hydro=riverIndex(blocks,labels)
 // A low resolution fallback around the outside of the SP mask.
 if(kind!=='s'){
  const coarse=world.dem
  for(let row=0;row<h;row++){
   const j=clamp(Math.floor((y+row*step)/20),0,1119)
   for(let col=0;col<w;col++){
    const i=clamp(Math.floor((x+col*step)/20),0,1663)
    const f=j*1664+i,t=row*w+col
    data.dem[t]=coarse[f]
    data.pixels[4*t+3]=world.mask[f]
   }
  }
 }
 for(const {tile,urban,plots,x0,y0} of blocks){
  const tw=tile.w||512,th=tile.h||512
  const x1=Math.max(0,-x0),y1=Math.max(0,-y0),x2=Math.min(tw,w-x0),y2=Math.min(th,h-y0)
  for(let j=y1;j<y2;j++){
   let p=j*tw+x1,v=(j+y0)*w+x0+x1
   for(let i=x1;i<x2;i++,p++,v++){
    data.dem[v]=tile.dem[p]
    if(urban){
     const a=urban[p]
     data.urban[2*v]=(a&15)*17
     data.urban[2*v+1]=(a&16)?255:0
     data.pixels[v*4+2]=(a&16)?253:0
     data.pixels[v*4+3]=255
    }else{
     data.urban[2*v]=tile.town[p]
     data.pixels[v*4+2]=tile.wet[p]
     data.pixels[v*4+3]=tile.mask[p]
    }
   }
  }
  if(plots)data.plots.push(...plots)
  if(tile.rivers)data.rivers.push(...tile.rivers)
  for(const light of tile.lights){
   const u=(light.x-x)/W,v=(light.y-y)/H
   if(u<0||v<0||u>=1||v>=1)continue
   data.lights.push({...light,u,v,key:Math.round(light.x*32)*1048576+Math.round(light.y*32)})
  }
 }
 for(let i=0;i<w*h;i++){
  const d=data.dem[i]
  data.pixels[i*4]=d>>8
  data.pixels[i*4+1]=d&255
 }
 for(const g of data.lights)g.elev=elevation(data,g.u,g.v)
 data.groups=data.lights
 return data
}
function makeCanvas(n){
 const c=document.createElement('canvas')
 c.width=c.height=n
 return c
}
// Independent vector texture close to the camera, red = hydrography,
// green = inferred paths, blue = CAR outlines, white = municipal boundaries.
export function layerSet(data,index,soft){
 const spec=data.spec, kind=spec.kind
 const w=spec.w*spec.step,h=spec.h*spec.step
 const town=new THREE.DataTexture(data.urban,spec.w,spec.h,THREE.RGFormat)
 town.magFilter=town.minFilter=THREE.LinearFilter;town.needsUpdate=true
 const n=soft?1792:2560,cv=makeCanvas(n),ctx=cv.getContext('2d',{alpha:false})
 const lines=new THREE.CanvasTexture(cv);lines.flipY=false
 lines.colorSpace=THREE.NoColorSpace
 lines.minFilter=THREE.LinearMipmapLinearFilter;lines.magFilter=THREE.LinearFilter
 const localExtent=new THREE.Vector4(0,0,1,1)
 let key=''
 const params={geographical:town,pattern:lines,localExtent,urban:1,parcels:0,towns:1,routes:1,localNet:Number(kind==='r')}
 function draw({x,y,d,yaw},chosen){
  const side=kind==='s'?Math.min(w,Math.max(6000,Math.pow(1.6,Math.ceil(Math.log(d)/Math.log(1.6)))*2.7)):Math.min(w,Math.pow(1.5,Math.ceil(Math.log(d)/Math.log(1.5)))*3.2)
  const shift=side*.125
  const left=side>=w?spec.x:Math.round(x/shift)*shift-side*.5
  const top=side>=h?spec.y:Math.round(y/shift)*shift-side*.5
  const id=[side,left,top,chosen?.key].join('/')
  if(id===key)return
  key=id
  const scale=n/side

  localExtent.set((left-spec.x)/w,(top-spec.y)/h,side/w,side/h)
  ctx.globalCompositeOperation='source-over'
  ctx.fillStyle='black';ctx.fillRect(0,0,n,n)
  ctx.globalCompositeOperation='lighter'
  ctx.lineCap='round';ctx.lineJoin='round'
  function batch(color,size,lines,divisor=1){
   if(!lines.length)return
   ctx.strokeStyle=color;ctx.lineWidth=size
   ctx.beginPath()
   for(let k=0;k<lines.length;k++){
    const p=lines[k]
    if(p.length<4)continue
    ctx.moveTo((p[0]/divisor-left)*scale,(p[1]/divisor-top)*scale)
    for(let j=2;j<p.length;j+=2)ctx.lineTo((p[j]/divisor-left)*scale,(p[j+1]/divisor-top)*scale)
    if(k%420===419){ctx.stroke();ctx.beginPath()}
   }
   ctx.stroke()
  }
  const borders=[]
  for(const city of index.city){
   const [x1,y1,x2,y2]=city.bounds
   if(x1>left+side||x2<left||y1>top+side||y2<top)continue
   for(const ring of city.rings)borders.push(ring)
  }
  batch(kind==='s'?'#6a6a6a':'#b9b9b9',kind==='s'?1.25:2.6,borders,4)
  if(kind==='r'){
   const px=clamp(n*d/(side*660),.6,1.28)
   batch('#0000d9',Math.max(.96,1.4*px),data.plots)
   batch('#ff0000',3.3*px,data.rivers)
   const paths=data.lights.filter(v=>v.path?.length).map(v=>v.path)
   batch('#00fc00',3.2*px,paths)
   if(chosen?.path?.length)batch('#00ff00',5*px,[chosen.path])
  }
  lines.needsUpdate=true
 }
 return {fragment,starVertex,rayVertex,draw,density:kind==='s'?.72:kind==='m'?.61:.8,uniforms:params,
  dispose(){town.dispose();lines.dispose();cv.width=cv.height=1}}
}
