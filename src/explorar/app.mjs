import {initCube} from './cubo.mjs'
import {pixelPanel} from './pixel.mjs'
import {outletName,placeRivers} from './rios.mjs'
import * as THREE from 'three'
import {Valley} from '../viewer.mjs'
import {elevation,clamp} from '../atlas.mjs'
import {register,read,contains,metres,number,lengthLabel,pathLength,windowFor} from './blocos.mjs'
import {flags,gather,layerSet} from './terreno.mjs'
import {nearest,keyOf} from './vizinhas.mjs'
register(window)
const el=id=>document.getElementById(id)
const map=el('map'), term=el('term'), matches=el('matches'), load=el('loader')
const embedded=window!==window.parent
if(embedded)document.body.classList.add('embedded')
if(embedded)window.parent.postMessage('atlas-ready','*')
const raw=Object.fromEntries(new URLSearchParams(location.search))
let world,index,V,selected=null,activeCity=null,seq=0,inflight='',queued=0,cam={x:0,y:0,d:350,pitch:36,yaw:13}
let tour=null,searchToken=0,outlet=''
let flight=null,flightId=0,loading=null,announced=false,opening=null
const calm=matchMedia('(prefers-reduced-motion:reduce)')
const near=()=>V?.data?.spec?.kind==='r'
const distanceCap=()=>Math.max(45000,42000/Math.max(.25,innerWidth/innerHeight))
const baseRise=(d,y)=>d>3200?clamp(d*.0018,10,29):clamp(1.15+.34*Math.sqrt(d),1.3,10.8)
const vertical=()=>cam.pitch>89?0:+(baseRise(cam.d,cam.y)*Number(el('rise').value)/100).toFixed(2)

function framePose(data){
 const {x,y,step,w,h}=data.spec,scale=320/(step*w)
 return {x:(cam.x-x-step*w/2)*scale,z:(cam.y-y-step*h/2)*scale,
  yaw:cam.yaw,pitch:cam.pitch,distance:cam.d*scale,rise:vertical()}
}
function cityAt(x,y){
 return index.city.find(c=>contains(c,x,y))
}
function readable(city){return city.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')}
function setCity(c){
 activeCity=c
 const large=cam.d>9500
 if(large)el('location').textContent='Estado de São Paulo'
 else el('location').textContent=c?.name||'São Paulo'
}
let lastLabel=''
function sync(){
 const data=V?.data
 if(!data)return
 const {kind}=data.spec
 V.pose=framePose(data)
 const coarse=kind!=='r'
 const checked=s=>Number(el(s).checked)
 const factor=V.pose.rise
 el('rise').disabled=cam.pitch>89
 el('factor').textContent=factor.toLocaleString('pt-BR',{maximumFractionDigits:1})+'×'
 V.opts.heat=checked('lights')*(kind==='s'?1.65:kind==='m'?.79:1.09)
 V.opts.streams=checked('streams')
 V.opts.rayScale=cam.pitch>76?.09:cam.d>2360?.58:cam.d<35?.39:1.14
 V.opts.mist=cam.pitch>69?.14:.93
 V.opts.contours=kind==='s'?.15:.2
 for(const name of ['parcels','routes','urban','towns'])V.u[name].value=checked(name)
 V.u.parcels.value*=clamp(1.25-cam.d*.0015,.44,1)
 data.layers.density=kind==='s'?.87:kind==='m'?.50:clamp(1.5-cam.d/350,.51,1.30)
 if(!flight)data.layers.draw(cam,selected)
 V.dirty=true
 const city=cam.d>9500?null:(tour?.point&&cam.x===tour.point.x&&cam.y===tour.point.y?index.city[tour.point.city]:cityAt(cam.x,cam.y))
 const mode=[kind,city?.id,cam.d>9500,checked('lights'),!!tour].join('/')
 if(lastLabel!==mode){
  lastLabel=mode
  setCity(city)
  document.body.classList.toggle('coarse',coarse)
  const counts=city||index.stats
  el('caption').innerHTML='<strong>'+number(counts.n)+'</strong> '+(counts.n===1?'declaração':'declarações')+' em <strong>'+number(counts.points)+'</strong> '+(counts.points===1?'posição':'posições')+(city?' no município':' em SP')+' em 2021'
  el('nearby').querySelector('span').textContent=tour?'Recomeçar do centro':'Nascentes próximas'
  el('explain').textContent=coarse?'Aproxime para ver posições individuais, trajetos e perímetros.':''
 }
 el('dial').style.transform='rotate('+(-cam.yaw)+'deg)'
 el('flat').textContent=cam.pitch>78?'3D':'2D'
 const mpp=cam.d*metres(cam.y)*2*Math.tan(51*Math.PI/360)/V.h
 const max=(innerWidth<680?75:125)*mpp
 let step=10**Math.floor(Math.log10(max))
 if(max>=5*step)step*=5;else if(max>=2*step)step*=2
 el('dist').textContent='≈ '+lengthLabel(step)
 el('ruler').style.width=step/mpp+'px'
}
function setStatus(str,show=true){
 load.textContent=str
 load.hidden=!show
 const failed=show&&str&&!str.startsWith('Carregando')
 load.style.pointerEvents=failed?'auto':'none'
 if(failed){
  const link=document.createElement('a')
  link.href='classico.html'
  link.textContent='Abrir versão compacta'
  link.style.cssText='display:block;color:#83ecff;margin-top:7px'
  load.append(link)
 }
}
const pxCard=pixelPanel(()=>{drawn='';if(V)V.dirty=true})
function stopPick(cancel=true){
 pxCard.hide()
 if(cancel)pxCard.reset()
 if(cancel){
  halt()
  tour=null;searchToken++
  document.body.classList.remove('touring')
  el('nearby').disabled=false
 }
 selected=null;outlet=''
 delete document.body.dataset.foco
 if(V)V.selected=null
 el('pin').hidden=el('inspect').hidden=true
}
// Durante um percurso, a janela larga fica carregada: ir de uma nascente a outra não espera relevo novo.
function wanted(){
 const spec=windowFor(cam.x,cam.y,cam.d)
 if(!tour||spec.kind!=='r'||cam.d<14)return spec
 const now=V?.data?.spec
 if(now?.kind==='r'&&now.w===1536&&Math.abs(cam.x-now.x-768)<=500&&Math.abs(cam.y-now.y-768)<=500)return now
 return windowFor(cam.x,cam.y,300)
}
// Lê e instala uma janela de relevo. `still` confirma, depois da leitura, que ela continua sendo a desejada.
function bring(spec,still){
 if(inflight===spec.key&&loading)return loading
 inflight=spec.key
 const n=++seq
 const waiting=setTimeout(()=>{if(n===seq)setStatus('Carregando relevo…')},350)
 loading=(async()=>{
  try{
   const data=await gather(spec,world,index)
   if(seq!==n||!still())return false
   data.pose=framePose(data)
   data.layers=layerSet(data,index,V.soft)
   data.layers.draw(cam)
   if(spec.w<512)data.stride=1
   data.layers.density=spec.kind==='r'?.75:.59
   V.load(data)
   stopPick(false)
   if(tour&&!flight)attach()
   sync()
   setStatus('',false)
   document.body.dataset.window=spec.key
   document.body.dataset.ready='yes'
   if(embedded&&!announced){announced=true;window.parent.postMessage('atlas-loaded','*')}
   return true
  }catch(e){
   if(seq===n){console.error(e);setStatus(e.message||'Falha ao ler o terreno.')}
   return false
  }finally{clearTimeout(waiting);if(n===seq)inflight=''}
 })()
 return loading
}
async function change(){
 queued=0
 if(!index||flight)return
 const spec=wanted()
 if(V.data?.spec.key===spec.key){
  if(inflight){++seq;inflight='';setStatus('',false)}
  sync()
  return
 }
 return bring(spec,()=>!flight&&wanted().key===spec.key)
}
function redraw(delay=false){
 cam.x=clamp(cam.x,0,33280);cam.y=clamp(cam.y,0,22400)
 cam.d=clamp(cam.d,1.8,distanceCap());cam.pitch=clamp(cam.pitch,19,89.5)
 if(flight){sync();return}
 const spec=wanted()
 if(V?.data){
  if(spec.key!==V.data.spec.key&&selected)stopPick(Math.abs(cam.x-selected.x)>cam.d||Math.abs(cam.y-selected.y)>cam.d||spec.kind!=='r')
  if(Math.abs(cam.x-V.data.spec.x-V.data.spec.w*V.data.spec.step/2)<V.data.spec.w*V.data.spec.step*.55&&
   Math.abs(cam.y-V.data.spec.y-V.data.spec.h*V.data.spec.step/2)<V.data.spec.h*V.data.spec.step*.55&&cam.d<4*V.data.spec.w*V.data.spec.step)sync()
 }
 clearTimeout(queued)
 if(delay)queued=setTimeout(change,88)
 else change()
}
function jump(x,y,d,pitch=33,yaw=-24){
 stopPick();hideList()
 if(innerWidth<660)panels(false)
 fly({x,y,d,pitch,yaw})
}
// Voo de câmera no estilo flyTo: afasta, desloca e aproxima numa curva só (van Wijk e Nuij, 2003).
function route(a,b){
 const rho=1.42,r2=rho*rho,wide=1.3,w0=a.d*wide,w1=b.d*wide,u1=Math.hypot(b.x-a.x,b.y-a.y)
 const b0=(w1*w1-w0*w0+r2*r2*u1*u1)/(2*w0*r2*u1),b1=(w1*w1-w0*w0-r2*r2*u1*u1)/(2*w1*r2*u1)
 const r0=Math.log(Math.sqrt(b0*b0+1)-b0),r1=Math.log(Math.sqrt(b1*b1+1)-b1),S=(r1-r0)/rho
 if(u1<w0*.002||!Number.isFinite(S)||S<=0){
  // só aproxima, afasta ou gira
  const Z=Math.abs(Math.log(w1/w0))/rho,sign=w1<w0?-1:1
  return {S:Z,peak:Math.max(a.d,b.d),d:s=>a.d*Math.exp(sign*rho*s),u:s=>Z?s/Z:1}
 }
 const c0=Math.cosh(r0)
 return {S,peak:(r0<0&&r1>0?w0*c0:Math.max(w0,w1))/wide,
  d:s=>w0*c0/Math.cosh(r0+rho*s)/wide,
  u:s=>w0*((c0*Math.tanh(r0+rho*s)-Math.sinh(r0))/r2)/u1}
}
// A janela carregada precisa conter a partida, a chegada e o que se vê em volta no ponto mais alto do voo.
function holds(spec,a,b,peak){
 if(windowFor(a.x,a.y,a.d).kind!==spec.kind||windowFor(b.x,b.y,Math.max(b.d,peak)).kind!==spec.kind)return false
 const hx=spec.w*spec.step/2,hy=spec.h*spec.step/2,m=Math.max(110,1.2*peak)
 return [a,b].every(p=>Math.abs(p.x-spec.x-hx)<=hx-m&&Math.abs(p.y-spec.y-hy)<=hy-m)
}
function halt(){
 flightId++
 if(!flight)return
 flight=null
 delete document.body.dataset.voo
}
async function fly(b,done,least=900){
 halt()
 const id=flightId
 b={x:clamp(b.x,0,33280),y:clamp(b.y,0,22400),d:clamp(b.d,1.8,distanceCap()),pitch:clamp(b.pitch,19,89.5),yaw:b.yaw}
 const cut=()=>{cam=b;done?.();redraw()}
 if(calm.matches||!V){cut();return}
 // na abertura, espera o primeiro relevo para o voo ter de onde partir
 if(!V.data&&loading)await loading
 if(id!==flightId)return
 if(!V.data){cut();return}
 const a={...cam},p=route(a,b)
 if(!holds(V.data.spec,a,b,p.peak)){
  const spec={kind:'r',step:1,w:1536,h:1536,x:Math.round((a.x+b.x)/2)-768,y:Math.round((a.y+b.y)/2)-768}
  spec.key=['r','voo',spec.x,spec.y].join('_')
  if(!holds(spec,a,b,p.peak)||!await bring(spec,()=>id===flightId)||id!==flightId){
   if(id===flightId)cut()
   return
  }
 }else if(inflight){++seq;inflight='';setStatus('',false)}
 // o desenho vetorial cobre o trajeto inteiro; o do destino é preparado na largada e entra quando a câmera chega perto
 const reach=Math.max(Math.abs(b.x-a.x),Math.abs(b.y-a.y))+2.6*p.peak
 V.data.layers.draw({x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(a.d,b.d,p.peak,reach/3.2),yaw:0},selected)
 flight={a,b,p,done,t:0,last:0,n:0,ms:clamp(1250*p.S,least,2800),turn:((b.yaw-a.yaw)%360+540)%360-180}
 document.body.dataset.voo='1'
 sync()
}
function advance(now){
 const f=flight
 if(!f)return
 // os dois primeiros quadros levam desenho vetorial à placa e demoram mais: o relógio do voo não conta essa espera
 if(f.last)f.t+=Math.min(f.n<3?17:100,now-f.last)
 f.last=now;f.n++
 const layers=V.data.layers
 if(f.n===2)layers.ahead({...f.b},selected,V.renderer)
 const k=Math.min(1,f.t/f.ms)
 if(k>=1){
  flight=null
  cam={...f.b}
  delete document.body.dataset.voo
  if(f.n>=2&&!f.sharp)layers.flip(V.u)
  f.done?.()
  redraw()
  return
 }
 const e=k<.5?4*k*k*k:1-Math.pow(2-2*k,3)/2,s=e*f.p.S,u=f.p.u(s)
 cam.x=f.a.x+(f.b.x-f.a.x)*u;cam.y=f.a.y+(f.b.y-f.a.y)*u;cam.d=f.p.d(s)
 cam.pitch=f.a.pitch+(f.b.pitch-f.a.pitch)*e;cam.yaw=f.a.yaw+f.turn*e
 if(f.n>2&&!f.sharp&&layers.fits(cam)){f.sharp=true;layers.flip(V.u)}
 sync()
}
function locate(city){
 term.value=city.name
 const [x,y]=city.at
 jump(x,y,innerWidth<650?510:365,39,-25)
 term.blur()
}
// Abertura: enquadra Ourinhos e voa até a nascente de referência, já com a ficha aberta.
function intro(){
 const [x,y]=index.focus
 term.value=''
 stopPick();hideList()
 cam={x:x-23,y:y+1,d:305,pitch:36,yaw:-22}
 redraw()
 startTour(x,y,'nascente inicial',true,false,1700)
}
const showState=()=>{term.value='';panels(false);jump(16640,11800,Math.max(29500,36000/(innerWidth/innerHeight)),66,0)}
const shortcuts={
 ourinhos:()=>{term.value='';const [x,y]=index.focus;jump(x-23,y+1,305,36,-22)},
 'sao-carlos':()=>locate(index.city.find(c=>c.id===3548906)),
 santos:()=>locate(index.city.find(c=>c.id===3548500)),
 serra:()=>{term.value='';jump(27319,12264,310,29,-13)}
}
const pt=new THREE.Vector3()
function screenXY(x,y,z){
 const {spec}=V.data
 const u=(x-spec.x)/(spec.w*spec.step),v=(y-spec.y)/(spec.h*spec.step)
 if(u<=0||v<=0||u>=1||v>=1)return
 const alt=z??elevation(V.data,u,v)
 pt.set((u-.5)*V.width,(alt-V.meta.median)*V.u.scaleY.value+.001,(v-.5)*V.height).project(V.camera)
 if(pt.z>=1||pt.z<=-1)return
 return [(pt.x+1)*.5*V.w,(1-pt.y)*.5*V.h]
}
const names=el('names'),labelPool=[]
let drawn=''
function labels(){
 const key=[V.meta.key,cam.x,cam.y,cam.yaw,cam.pitch,cam.d,V.w,V.h,vertical(),Number(el('towns').checked),Number(el('streams').checked),el('layers').hidden,selected?.key,V.data.spec.key].join(',')
 if(drawn===key)return
 drawn=key
 if(selected){
  const p=screenXY(selected.x,selected.y,selected.elev)
  el('pin').hidden=!p
  if(p)el('pin').style.transform='translate('+(p[0]-14)+'px,'+(p[1]-14)+'px)'
 }
 const used=[]
 if(el('towns').checked&&index){
  const major=new Set(['São Paulo','São Carlos','Ourinhos','Ribeirão Preto','Araçatuba','Sorocaba','São José do Rio Preto','Santos','Presidente Prudente','Bauru','Campinas','São José dos Campos','Marília','Registro','Barretos'])
  const sorted=index.city.filter(c=>cam.d<5500||major.has(c.name)).sort((a,b)=>Number(b===activeCity)-Number(a===activeCity)||Number(major.has(b.name))-Number(major.has(a.name)))
  for(const c of sorted){
   if(used.length>20)break
   const p=screenXY(...c.at)
   if(!p)continue
   const [x,y]=p,width=18+c.name.length*7.6
   if(x<6||x+width>V.w-5||y<78||y>V.h-65)continue
   if(used.some(([u,v,w])=>Math.abs(v-y)<36&&x<u+w+20&&u<x+width+20))continue
   const i=used.length
   let box=labelPool[i]
   if(!box){
    box=document.createElement('span');names.append(box);labelPool.push(box)
   }
   box.hidden=false
   if(box.textContent!==c.name)box.textContent=c.name
   box.className=c===activeCity?'major':''
   box.style.transform='translate('+Math.round(x-3)+'px,'+Math.round(y-14)+'px)'
   used.push([x,y,width])
  }
 }
 let count=used.length
 if(el('streams').checked&&V.data.hydro){
  const blocked=Array.from(document.querySelectorAll('#layers,#inspect,#pin,.controls,#lead,#pixel')).filter(e=>!e.hidden).map(e=>e.getBoundingClientRect())
  for(const c of placeRivers(V.data.hydro.anchors,cam,screenXY,V.w,V.h,used,blocked,outlet)){
   let box=labelPool[count++]
   if(!box){box=document.createElement('span');names.append(box);labelPool.push(box)}
   box.hidden=false
   box.className='river'+(outlet===c.name?' outlet':'')
   if(c.name!==box.textContent)box.textContent=c.name
   box.style.transform='translate('+Math.round(c.x)+'px,'+Math.round(c.y-7)+'px) rotate('+c.angle.toFixed(1)+'deg)'
  }
 }
 for(let i=count;i<labelPool.length;i++)labelPool[i].hidden=true
}
// Ray through the cursor intersected iteratively with the local elevation surface.
const ray=new THREE.Vector3()
function ground(px,py){
 if(!V?.data)return [cam.x,cam.y]
 const m=V.data.spec,e=V.camera.position
 ray.set(2*px/V.w-1,1-2*py/V.h,.5).unproject(V.camera).sub(e).normalize()
 if(ray.y>=-.055)return [cam.x,cam.y]
 let Y=(elevation(V.data,V.pose.x/V.width+.5,V.pose.z/V.height+.5)-V.meta.median)*V.u.scaleY.value
 let u,v
 for(let k=0;k<8;k++){
  const t=(Y-e.y)/ray.y
  u=(e.x+t*ray.x)/V.width+.5
  v=(e.z+t*ray.z)/V.height+.5
  const y=(elevation(V.data,u,v)-V.meta.median)*V.u.scaleY.value
  Y=(Y+y)*.5
 }
 return [m.x+u*m.w*m.step,m.y+v*m.h*m.step]
}
function pick(px,py){
 if(!V?.data)return
 const g=V.pick(px,py)
 if(!g){stopPick();sync();return}
 startTour(g.x,g.y,'nascente inicial',!near())
}
async function startTour(x,y,source,travel=true,only=false,least=900){
 const token=++searchToken
 el('nearby').disabled=true
 try{
  const positions=await read('v','sp')
  if(token!==searchToken)return
  const initial=cam.d<9500?cityAt(x,y):null
  const limit=only&&initial?.points?index.city.indexOf(initial):-1
  const list=nearest(positions,x,y,limit)
  if(!list.count)throw Error('Não há registros no recorte selecionado.')
  tour={list,initial,source,point:null}
  el('only').checked=limit>=0
  el('onlyWrap').hidden=!initial?.points
  el('onlyLabel').textContent=initial?'Só em '+initial.name:''
  el('lights').checked=true
  document.body.classList.add('touring')
  panels(false)
  visit(0,travel,least)
 }catch(e){setStatus('A lista de nascentes não pôde ser aberta. '+e.message);console.error(e)}
 finally{if(token===searchToken)el('nearby').disabled=false}
}
function visit(position,travel=true,least=900){
 if(!tour)return
 const point=tour.list.get(position)
 if(!point)return
 tour.point=point
 stopPick(false)
 if(!travel){
  if(V.data?.lights.some(t=>keyOf(t.x,t.y)===keyOf(point.x,point.y)))attach()
  redraw()
  return
 }
 // a ficha e o destaque já mudam para o destino quando ele está no relevo carregado
 // o painel do pixel abre na chegada, para não pesar no meio do voo
 if(V.data?.lights.some(t=>keyOf(t.x,t.y)===keyOf(point.x,point.y)))attach(false)
 fly({x:point.x,y:point.y,d:clamp(cam.d,16,95),pitch:cam.pitch<34?39:cam.pitch,yaw:cam.yaw},
  ()=>{if(tour?.point===point&&V.data?.lights.some(t=>keyOf(t.x,t.y)===keyOf(point.x,point.y)))attach()},least)
}
function attach(card=true){
 const p=tour?.point
 if(!p)return
 const g=V.data.lights.find(t=>keyOf(t.x,t.y)===keyOf(p.x,p.y))
 if(!g){stopPick();return}
 selected=g;V.selected=g
 outlet=outletName(g.path,V.data.hydro?.segments||[])
 const city=index.city[p.city]
 el('tag').textContent=city?city.name+' - SP':'Fora da malha municipal'
 el('object').textContent=p.n===1?'1 declaração no CAR':number(p.n)+' declarações no mesmo ponto'
 el('detail').textContent='Cota estimada de '+number(Math.round(g.elev))+' m. '+(g.path?.length?'Traçado hipotético de '+lengthLabel(pathLength(g.path))+(outlet?' até o trecho mapeado como '+outlet+'.':' até a drenagem.'):'Sem traçado proposto para esta posição.')
 el('origin').textContent=p.distance<2?'Origem da busca.':lengthLabel(p.distance)+(tour.source==='centro'?' do centro inicial do mapa.':' da nascente inicial.')
 el('rank').textContent=number(p.rank+1)+' / '+number(tour.list.count)
 el('previous').disabled=p.rank<=0
 el('next').disabled=p.rank>=tour.list.count-1
 el('inspect').hidden=false
 document.body.dataset.foco=String(p.rank)
 if(card)pxCard.open(p,V.data)
}
function stepTour(amount){
 if(tour?.point)visit(tour.point.rank+amount)
}
function zoom(mult,px=V.w/2,py=V.h/2){
 halt()
 const d=clamp(cam.d*mult,1.8,distanceCap()),ratio=d/cam.d
 const [x,y]=ground(px,py)
 cam.x+=(x-cam.x)*(1-ratio)
 cam.y+=(y-cam.y)*(1-ratio)
 cam.d=d
 redraw(true)
}
function drag(dx,dy,angle=false){
 halt()
 if(angle){cam.yaw-=dx*.25;cam.pitch=clamp(cam.pitch+dy*.22,19,89.5)}
 else {
  const r=cam.yaw*Math.PI/180,k=.954*cam.d/V.h
  const b=dy/Math.max(.5,Math.sin(cam.pitch*Math.PI/180))
  cam.x-=k*(dx*Math.cos(r)+b*Math.sin(r))
  cam.y-=k*(b*Math.cos(r)-dx*Math.sin(r))
 }
 redraw(true)
}
function panels(on){
 el('layers').hidden=!on
 if(V)V.dirty=true
 el('toggle').setAttribute('aria-expanded',String(on))
}
let options=[],current=0
function hideList(){matches.hidden=true;term.setAttribute('aria-expanded','false');term.removeAttribute('aria-activedescendant')}
function highlight(){
 Array.from(matches.children).forEach((b,i)=>b.setAttribute('aria-selected',String(current===i)))
 const choice=matches.children[current]
 if(choice){term.setAttribute('aria-activedescendant',choice.id);choice.scrollIntoView({block:'nearest'})}
}
function filterCities(){
 if(!index)return
 const needle=readable({name:term.value})
 options=index.city.filter(c=>c.slug.includes(needle)||String(c.id).startsWith(needle))
 .sort((a,b)=>Number(b.slug.startsWith(needle))-Number(a.slug.startsWith(needle))||a.name.localeCompare(b.name,'pt-BR'))
 current=0;matches.replaceChildren()
 for(const c of options.slice(0,50)){
  const b=document.createElement('button');b.type='button';b.id='m'+c.id;b.setAttribute('role','option');b.textContent=c.name
  const id=document.createElement('small');id.textContent=c.id;b.append(id)
  b.onclick=()=>locate(c);matches.append(b)
 }
 if(!options.length){const empty=document.createElement('span');empty.className='empty';empty.textContent='Nenhum município com esse nome em SP.';matches.append(empty)}
 matches.hidden=false;term.setAttribute('aria-expanded','true')
 highlight()
}
function events(){
 const pointers=new Map()
 let start=null,pair=null
 map.oncontextmenu=e=>e.preventDefault()
 map.onpointerdown=e=>{
  map.focus({preventScroll:true})
  halt()
  pointers.set(e.pointerId,[e.clientX,e.clientY])
  map.setPointerCapture(e.pointerId)
  start=[e.clientX,e.clientY,e.button,pointers.size>1]
 }
 map.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return
  const [u,v]=pointers.get(e.pointerId),x=e.clientX,y=e.clientY
  pointers.set(e.pointerId,[x,y])
  if(pointers.size>1){
   const [[x1,y1],[x2,y2]]=pointers.values()
   const span=Math.hypot(x1-x2,y1-y2),ang=Math.atan2(y2-y1,x2-x1),mid=(y1+y2)*.5
   if(pair&&span>12&&pair.span>12){
    cam.d*=pair.span/span;cam.yaw+=(ang-pair.ang)*180/Math.PI;cam.pitch+=(mid-pair.mid)*.26;redraw(true)
   }
   pair={span,ang,mid};return
  }
  if(!start)return
  if(Math.hypot(x-start[0],y-start[1])>3)start[3]=true
  if(start[3])drag(x-u,y-v,e.shiftKey||e.ctrlKey||start[2]===2)
 }
 function end(e){
  if(e.type==='pointerup'&&start&&!start[3]&&start[2]===0)pick(e.clientX,e.clientY)
  pointers.delete(e.pointerId)
  if(!pointers.size)start=null
  pair=null
 }
 map.onpointerup=map.onpointercancel=end
 map.onwheel=e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY*(e.deltaMode===1?.034:.00165),-.65,.65)),e.clientX,e.clientY)}
 map.ondblclick=e=>{const [x,y]=ground(e.clientX,e.clientY);jump(x,y,cam.d*.45,cam.pitch,cam.yaw)}
 el('plus').onclick=()=>zoom(.63)
 el('minus').onclick=()=>zoom(1/.63)
 el('north').onclick=()=>fly({...cam,yaw:0})
 el('flat').onclick=()=>fly({...cam,pitch:cam.pitch>78?34:89.5})
 el('toggle').onclick=()=>panels(el('layers').hidden)
 el('state').onclick=showState
 el('dismiss').onclick=()=>{stopPick();sync()}
 el('near').onclick=()=>{
  if(!selected)return
  fly({x:selected.x,y:selected.y,d:Math.max(2.2,Math.min(88,cam.d*.44)),pitch:Math.max(cam.pitch,43),yaw:cam.yaw})
 }
 el('nearby').onclick=()=>startTour(cam.x,cam.y,'centro')
 el('previous').onclick=()=>stepTour(-1)
 el('next').onclick=()=>stepTour(1)
 el('restart').onclick=()=>{if(selected)startTour(selected.x,selected.y,'nascente inicial',true,el('only').checked)}
 el('only').onchange=()=>{if(tour)startTour(tour.list.x,tour.list.y,tour.source,true,el('only').checked)}
 el('help').onclick=el('source').onclick=()=>el('information').showModal()
 for(const item of document.querySelectorAll('[data-go]'))item.onclick=shortcuts[item.dataset.go]
 for(const item of document.querySelectorAll('#layers input'))item.oninput=()=>{
  if(item.id==='lights'&&!item.checked)stopPick()
  if((item.id==='parcels'||item.id==='routes')&&item.checked&&!near())jump(cam.x,cam.y,325,41,cam.yaw)
  sync()
 }
 if(innerWidth<850||innerHeight<630)panels(false)
 term.onfocus=()=>{term.select();filterCities()}
 term.oninput=filterCities
 term.onkeydown=e=>{
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){
   e.preventDefault()
   if(matches.hidden)filterCities()
   else if(options.length){current=clamp(current+(e.key==='ArrowUp'?-1:1),0,Math.min(49,options.length-1));highlight()}
  }
 }
 document.addEventListener('pointerdown',e=>{if(!el('searchbox').contains(e.target))hideList()})
 el('searchbox').onsubmit=e=>{
  e.preventDefault()
  if(matches.hidden)filterCities()
  if(options[current])locate(options[current])
 }
 window.addEventListener('resize',()=>{V.resize();redraw()})
 window.addEventListener('keydown',e=>{
  if(el('information').open||el('cube').open)return
  if(e.key==='Escape'){
   if(pxCard.shrink())return
   if(!matches.hidden){hideList();term.blur()}
   // numa apresentação o percurso está sempre aberto, então Esc fecha o mapa
   else if(embedded)window.parent.postMessage('close-atlas','*')
   else if(selected||tour){stopPick();sync()}
   return
  }
  if(e.target.matches('select,option'))return
  if(tour&&e.target!==term&&!e.target.matches('[type=range]')&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();stepTour(e.key==='ArrowLeft'?-1:1);return}
  if(e.target.matches('input,button')||e.ctrlKey||e.metaKey||e.altKey)return
  if(e.key==='+'||e.key==='=')zoom(.62)
  else if(e.key==='-')zoom(1.6)
  else if(e.key==='0')showState()
  else if(e.key==='/'){term.focus();e.preventDefault()}
  else if(e.key.startsWith('Arrow')){
   e.preventDefault()
   drag(({ArrowLeft:65,ArrowRight:-65})[e.key]||0,({ArrowUp:65,ArrowDown:-65})[e.key]||0,e.shiftKey)
  }
 })
}
async function main(){
 const [info,state]=await Promise.all([read('meta','sp'),read('s','sp')])
 index=flags(info)
 for(const city of index.city)city.slug=readable(city)
 V=new Valley(map,labels)
 V.tick=advance
 // mesma convenção da versão compacta: ?inspecao expõe o estado da câmera para os testes
 if('inspecao' in raw)window.atlas={get cam(){return {...cam}},get flying(){return !!flight},get window(){return V.data?.spec.key},get soft(){return V.soft},get device(){return V.device()},get paused(){return !!V.paused},get frames(){return V.frames}}
 V.camera.near=.005;V.camera.far=3200;V.camera.updateProjectionMatrix()
 if(V.soft){V.targets[0].samples=0}
 events()
 const cube=initCube(()=>selected)
 world=state
 const c=index.city.find(c=>c.id===Number(raw.municipio)||c.slug===readable({name:raw.municipio||''}))
 if(c)locate(c)
 else if(raw.vista==='sp')showState()
 else if(raw.vista==='mantiqueira')shortcuts.serra()
 else{
  intro()
  opening=intro
 }
 // A apresentação carrega o mapa antes de mostrá-lo. Escondido, ele para de desenhar. Mostrado, refaz a abertura.
 if(embedded)window.addEventListener('message',e=>{
  if(e.source!==window.parent)return
  if(e.data==='atlas-hide')V.paused=true
  if(e.data==='atlas-show'){V.paused=false;V.dirty=true;opening?.()}
 })
 if(raw.cubo==='1')cube(null)
 else if(raw.cubo==='treino')cube(null,'train')
 else if(raw.cubo==='passagens')cube(null,'count')
}
main().catch(e=>{
 console.error(e)
 setStatus('Não foi possível iniciar o atlas. '+(e.message||'Verifique o suporte a WebGL 2.'))
})