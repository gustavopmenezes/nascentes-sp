import {unpack, lamps, pointsCSV, lonLat, formatNumber, clamp} from './atlas.mjs'
import {Valley, presets} from './viewer.mjs'

const {meta,grids}=window.atlasData
delete window.atlasData
const $=id=>document.getElementById(id)
const canvas=$('map'), flat=$('fallback')
const q=new URLSearchParams(location.search)
const places=[...document.querySelectorAll('[data-region]')]
const f=n=>formatNumber(Math.round(n))
let viewer, current, dataset, task=0, prevStatus='', scaleText=''
const cache=new Map()
const embedded=window.parent!==window
document.body.classList.toggle('embedded',embedded)
document.body.classList.toggle('clean',q.has('limpo'))
const set=(el,v)=>{if(el.textContent!==v)el.textContent=v}
const on=(id,fn)=>$(id).addEventListener('click',fn)
const pressed=(id,v)=>$(id).setAttribute('aria-pressed',String(Boolean(v)))
const extent=(m,n)=> n*m.block*m.meters
const meters=n=>n>=1000 ? (n/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' km' : f(n)+' m'
const summary=(m,group)=>'Células de ≈ '+meters(extent(m,group))+' de lado'
function orbit(on) {
  if(!viewer)return
  viewer.drift=on
  pressed('orbit',on)
  viewer.dirty=true
}
function refresh(v){
  const {pose,selected:g,meta:m}=v
  $('needle').style.transform='rotate('+pose.yaw+'deg)'
  const factor=pose.rise.toLocaleString('pt-BR',{maximumFractionDigits:2})+'×'
  scaleText=summary(m,v.groupIndex)+'    /    Relevo '+factor
  set($('scale'),scaleText)
  set($('riseText'),factor)
  $('rise').max=v.state?55:14
  $('rise').value=pose.rise
  $('amount').max=v.max
  $('amount').value=v.opts.minN
  set($('amountText'),'≥ '+v.opts.minN)
  const status=v.opts.minN+'_'+m.key+'_'+v.groupIndex+'_'+v.opts.heat
  if(prevStatus!==status){
    prevStatus=status
    const total=v.groups.reduce((s,g)=>s+(g.n>=v.opts.minN?g.n:0),0)
    set($('count'),(v.opts.minN>1?f(total)+' de ':'')+f(m.total)+(m.key==='sp'?' registros no CAR de 2021':' registros no recorte do CAR de 2021'))
  }
  pressed('top',pose.pitch>85)
  $('pin').hidden=!g
  if(!g)return
  const p=v.project(g)
  if(Math.abs(p.x)>.98||Math.abs(p.y)>.98||p.z<0||p.z>1||!v.unblocked(g)){
    $('pin').hidden=true
    return
  }
  const [lon,lat]=lonLat(m,g.u,g.v)
  const x=(1+p.x)*v.w/2, y=(1-p.y)*v.h/2
  $('pin').style.left=x+'px'
  $('pin').style.top=y+'px'
  $('pin').classList.toggle('west',x>v.w*.53)
  $('pin').classList.toggle('south',y<133)
  set($('qty'),f(g.n)+(g.n===1?' registro':' registros'))
  set($('height'),'Centro da célula a ≈ '+f(g.elev)+' m')
  set($('position'),(-lat).toFixed(3)+'° S   '+(-lon).toFixed(3)+'° O')
}

function showPlan(data){
  canvas.hidden=true;flat.hidden=false
  $('nav').hidden=$('layers').hidden=$('options').hidden=true
  const {pixels,dem,meta:m}=data
  const ctx=flat.getContext('2d')
  const w=flat.width=innerWidth*1.5, h=flat.height=innerHeight*1.5
  const img=document.createElement('canvas')
  img.width=m.w;img.height=m.h
  const c=img.getContext('2d'), dest=c.createImageData(m.w,m.h)
  for(let i=0;i<m.w*m.h;i++){
    const slope=clamp((dem[i]-(dem[i-m.w-1]??dem[i]))*1.3,-25,50)
    const water=pixels[4*i+2]/255,edge=.13+.87*pixels[4*i+3]/255
    dest.data.set(m.key==='sp'&&edge<.35?[4,18,38,255]:[(16+slope*.45+water*68)*edge,(54+slope+water*132)*edge,(90+slope+water*144)*edge,255],i*4)
  }
  c.putImageData(dest,0,0)
  const group=m.key==='sp'?5:1
  for(const g of lamps(data,group)){
    const size=m.key==='sp'?.77+.46*Math.log2(g.n+1):1.75+Math.log2(g.n)
    const x=g.u*m.w,y=g.v*m.h
    const glow=c.createRadialGradient(x,y,0,x,y,size*2.6)
    glow.addColorStop(0,'#fff');glow.addColorStop(.24,'#78f7ffff');glow.addColorStop(1,'#03c8ff00')
    c.fillStyle=glow;c.fillRect(x-size*3,y-size*3,size*6,size*6)
  }
  const k=Math.min(w/m.w,(m.key==='sp'?.66:.81)*h/m.h)
  ctx.fillStyle='#041226';ctx.fillRect(0,0,w,h)
  ctx.drawImage(img,(w-m.w*k)/2,(h-m.h*k)/2,m.w*k,m.h*k)
  set($('count'),f(m.total)+' registros do CAR de 2021')
  set($('scale'),'Vista em planta sem WebGL 2. '+summary(m,group))
  set($('how'),'Ative a aceleração gráfica para a vista 3D.')
}
function reset(){
  if(!viewer)return
  orbit(false);viewer.reset()
}
async function change(key,update=true){
  if(!Object.hasOwn(meta.regions,key))key='mantiqueira'
  const token=++task
  $('busy').hidden=false
  set($('busy'),'Lendo o relevo…')
  if(!cache.has(key))cache.set(key,unpack(meta.regions[key],grids[key]))
  try{
    const newData=await cache.get(key)
    if(token!==task)return
    current=key;dataset=newData
    set($('title'),dataset.meta.name)
    for(const el of places)el.setAttribute('aria-pressed',el.dataset.region===key)
    if(update)history.replaceState(null,'','#'+key)
    if(viewer) {
      orbit(false)
      viewer.load(dataset)
      if(q.has('fixo'))viewer.still=true
    } else showPlan(dataset)
    $('busy').hidden=true
    document.body.dataset.ready=key
  } catch(error){
    console.error(error)
    set($('busy'),'Falha ao ler a grade. Abra o HTML completo em um navegador atualizado.')
  }
}

function layers(){
  if(!viewer)return
  const c=viewer.opts
  c.heat=Number($('points').checked)
  c.rayScale=Number($('rays').checked)
  c.streams=Number($('water').checked)
  c.contours=$('lines').checked?1.1:.25
  c.mist=Number($('haze').checked)
  c.minN=Number($('amount').value)
  viewer.pose.rise=Number($('rise').value)
  $('labelPoints').hidden=!c.heat
  $('labelWater').hidden=!c.streams
  $('rays').disabled=!c.heat
  viewer.dirty=true
}
function showLayers(v){
  $('options').hidden=!v
  $('layers').setAttribute('aria-expanded',v)
}
function switchAngle(){
  if(!viewer)return
  const a=viewer.pose
  if(a.pitch<85){a.was=a.pitch;a.pitch=89.5;a.yaw=0}
  else a.pitch=a.was||presets[current].pitch
  orbit(false);viewer.dirty=true
}
function about(){
  if(!dataset)return
  orbit(false);showLayers(false)
  const m=dataset.meta
  set($('scope'),m.name+' em dados')
  const grouped=viewer?.groupIndex??(m.key==='sp'?5:1)
  set($('resolution'),f(m.total)+' registros ocupam '+f(m.cells)+' células de cerca de '+meters(extent(m,1))+' de lado. O CSV traz todas as células ocupadas do recorte, pelo centro da grade. A visualização '+(grouped>1?'agrupa blocos de '+grouped+' × '+grouped+' células neste zoom.':'usa essa mesma grade.')+' As coordenadas são aproximadas e não identificam a posição exata de uma nascente.')
  $('about').showModal()
}
on('data',about)
on('download',()=>{
  if(!dataset)return
  const csv=pointsCSV(dataset.meta,lamps(dataset))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
  a.download='nascentes-'+current+'-2021.csv';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),3000)
})
on('layers',()=>showLayers($('options').hidden))
on('hideLayers',()=>showLayers(false))
on('restore',()=>{
  for(const k of ['water','points','rays','haze'])$(k).checked=true
  $('lines').checked=false;$('amount').value=1
  layers();reset()
})
on('north',()=>{orbit(false);viewer.pose.yaw=0;viewer.dirty=true})
on('top',switchAngle)
on('plus',()=>viewer.zoom(.79));on('minus',()=>viewer.zoom(1.26))
on('reset',reset);on('orbit',()=>orbit(!viewer.drift))
on('unpin',()=>{viewer.selected=null;viewer.dirty=true})
$('options').addEventListener('input',layers)
for(const b of places)b.addEventListener('click',()=>{showLayers(false);change(b.dataset.region)})
const points=new Map()
let click=null
function midpoint(){
  const [a,b]=[...points.values()]
  return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(8, Math.hypot(b[0]-a[0],b[1]-a[1]))]
}
canvas.addEventListener('contextmenu',e=>e.preventDefault())
canvas.addEventListener('pointerdown',e=>{
  if(!viewer?.pose)return
  orbit(false)
  if(!$('options').hidden){showLayers(false);return}
  canvas.setPointerCapture(e.pointerId)
  points.set(e.pointerId,[e.clientX,e.clientY])
  click=points.size===1?[e.clientX,e.clientY]:null
})
canvas.addEventListener('pointermove',e=>{
  if(!points.has(e.pointerId))return
  const [x,y]=points.get(e.pointerId)
  const start=points.size===2?midpoint():null
  points.set(e.pointerId,[e.clientX,e.clientY])
  if(click&&Math.hypot(e.clientX-click[0],e.clientY-click[1])<4)return
  click=null
  if(start){
    const end=midpoint()
    viewer.zoom(start[2]/end[2])
    viewer.pan(end[0]-start[0],end[1]-start[1])
  }else if(e.shiftKey||e.buttons===2||e.buttons===4) viewer.pan(e.clientX-x,e.clientY-y)
  else viewer.rotate((x-e.clientX)*.21,(e.clientY-y)*.17)
})
canvas.addEventListener('pointerup',e=>{
  if(click&&points.has(e.pointerId))viewer.pick(e.clientX,e.clientY)
  points.delete(e.pointerId);click=null
})
for(const evt of ['lostpointercapture','pointercancel'])canvas.addEventListener(evt,e=>{points.delete(e.pointerId);click=null})
canvas.addEventListener('wheel',e=>{
  if(!viewer?.pose)return
  e.preventDefault();viewer.zoom(Math.exp(clamp(e.deltaY*.0013,-.35,.35)))
},{passive:false})
window.addEventListener('resize',()=>{if(viewer)viewer.resize();else if(dataset)showPlan(dataset)})
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||$('about').open)return
  if(e.key==='Escape'){
    if(!$('options').hidden)showLayers(false)
    else if(viewer?.selected){viewer.selected=null;viewer.dirty=true}
    else if(embedded)parent.postMessage('close-atlas','*')
    return
  }
  if(!viewer?.pose||e.target.tagName==='INPUT'||(e.key===' '&&e.target.tagName==='BUTTON'))return
  const key=e.key.toLowerCase()
  if(key.startsWith('arrow')){
    const x=Number(key==='arrowright')-Number(key==='arrowleft')
    const y=Number(key==='arrowup')-Number(key==='arrowdown')
    orbit(false)
    if(e.shiftKey)viewer.pan(-30*x,30*y)
    else viewer.rotate(6*x,5*y)
  }else if(key==='+'||key==='=')viewer.zoom(.84)
  else if(key==='-')viewer.zoom(1.19)
  else if(key==='v')switchAngle()
  else if(key==='r')reset()
  else if(key==='n')$('north').click()
  else if(key===' ')orbit(!viewer.drift)
  else if(key==='h')document.body.classList.toggle('clean')
  else return
  e.preventDefault()
})
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();viewer?.dispose();viewer=null;if(dataset)showPlan(dataset)
})
if(!q.has('planta')&&canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'})){
  try{ viewer=new Valley(canvas,refresh) }catch(e){console.warn('Usando mapa em planta.',e)}
}
if(q.has('inspecao'))window.viewer=viewer
change(location.hash.slice(1)||'mantiqueira',false)
window.addEventListener('hashchange',()=>change(location.hash.slice(1),false))
