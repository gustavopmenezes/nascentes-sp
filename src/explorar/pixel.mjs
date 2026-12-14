import {coord,latlon,layers,spectrum,footprint,photoURL,classes} from './matriz.mjs'
const $=id=>document.getElementById(id)
const svg=(tag,attrs)=>{
 const n=document.createElementNS('http://www.w3.org/2000/svg',tag)
 for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v)
 return n
}
const fmt=(v,n=0)=>Number.isFinite(v)?v.toFixed(n).replace('.',','):'—'
const tint=(q,base=194)=>'hsl('+base+' 66% '+(15+q*26)+'%)'
const note=(a,i)=>a.id==='SCL'?classes[a.a[i]]||'Sem dados':a.units
const stepText=grid=>grid.step>28&&grid.step<32?'≈ '+fmt(grid.step,1)+' m':grid.step+' m'
export function pixelPanel(refresh){
 const box=$('pixel'),band=$('param'),photo=$('orthoframe'),matrix=$('matrix'),cells=$('cells')
 let gen=0,choice='B08',point,sample,list=[],current,hover=12,zoom=false,table=false
 let imageKey='',timer,photoSeq=0,copyTimer
 function resetImage(){
  clearTimeout(timer)
  imageKey='';photoSeq++
  photo.removeAttribute('src')
  photo.hidden=$('photoCredit').hidden=true
  $('pOffline').hidden=false
  $('pOffline').textContent='Vista de cima'
 }
 function image(bbox){
  const url=photoURL(bbox)
  if(url===imageKey||table||$('pContent').hidden)return
  resetImage()
  if(!navigator.onLine){$('pOffline').textContent='Grade sem ortofoto';return}
  imageKey=url
  const token=photoSeq
  $('pOffline').textContent='Buscando ortofoto…'
  timer=setTimeout(()=>{
   const item=new Image()
   item.referrerPolicy='no-referrer'
   item.onload=()=>{
    if(token!==photoSeq)return
    photo.src=item.src
    photo.hidden=$('photoCredit').hidden=false
    $('pOffline').hidden=true
   }
   item.onerror=()=>{
    if(token!==photoSeq)return
    $('pOffline').textContent='Ortofoto indisponível'
    imageKey=''
   }
   item.src=url
  },185)
 }
 function mark(i){
  hover=i
  for(let k=0;k<25;k++){
   cells.children[k]?.classList.toggle('over',k===i)
   matrix.children[k]?.classList.toggle('over',k===i)
  }
  $('pUnits').textContent=note(current,i)
  $('pValue').textContent=(i===12?'Centro':'L'+(1+Math.floor(i/5))+' C'+(1+i%5))+'  '+fmt(current.a[i],current.decimals)
 }
 function showCells(){
  const {a,grid}=current
  const {point:pos,polygons,bbox}=footprint(point,grid)
  const valid=a.filter(Number.isFinite),lo=Math.min(...valid),hi=Math.max(...valid)
  $('pStep').textContent=stepText(grid)
  $('pDate').textContent=current.source
  matrix.replaceChildren();cells.replaceChildren()
  const base=current.id==='NDVI'?155:current.id==='DECL'?24:194
  for(let i=0;i<25;i++){
   const pct=hi===lo?.4:(a[i]-lo)/(hi-lo)
   const color=Number.isFinite(a[i])?tint(pct,base):'#304152'
   const title='Linha '+(1+Math.floor(i/5))+', coluna '+(1+i%5)+', '+fmt(a[i],current.decimals)+'. '+note(current,i)
   const cell=svg('polygon',{points:polygons[i].map(p=>p.join(',')).join(' '),fill:color})
   const btn=document.createElement('button')
   btn.type='button'
   btn.textContent=fmt(a[i],current.decimals)
   btn.setAttribute('aria-label',title)
   if(i===12){cell.classList.add('middle');btn.classList.add('middle')}
   cell.onpointerenter=btn.onpointerenter=btn.onfocus=()=>mark(i)
   cell.onclick=btn.onclick=()=>mark(i)
   cells.append(cell);matrix.append(btn)
  }
  cells.append(svg('circle',{cx:pos[0],cy:pos[1],r:9,fill:'#ffdf64',stroke:'#102339','stroke-width':4,'pointer-events':'none'}))
  image(bbox)
  mark(12)
 }
 function render(){
  if(!point||!list.length)return
  current=list.find(l=>l.id===choice)||list[0]
  band.value=current.id
  $('pTable').hidden=!table
  $('pViews').hidden=table
  $('pFoot').hidden=table
  $('pExtra').hidden=!zoom&&!table
  $('matrixList').setAttribute('aria-pressed',String(table))
  $('matrixList').textContent=table?'Matriz':'Valores'
  $('matrixList').title=table?'Voltar à matriz':'Consultar valores de todas as bandas no pixel da nascente'
  $('pScene').textContent=sample?.scene?'Sentinel-2 L2A  '+sample.scene:'Relevo e cobertura do solo'
  const scl=list.find(l=>l.id==='SCL')?.a[12]
  const warning=sample?.scene?(![4,5,6].includes(scl)?'SCL no centro — '+(classes[scl]||'sem dado')+'. Interprete com cautela.':''):'Bandas indisponíveis. Exibindo os dados do terreno.'
  $('pWarning').hidden=!warning
  $('pWarning').textContent=warning
  if(table){
   const div=$('pTable')
   div.replaceChildren()
   $('pStep').textContent='Centro'
   for(const layer of list){
    const row=document.createElement('button')
    row.type='button'
    for(const t of [layer.id,layer.name,stepText(layer.grid),fmt(layer.a[12],layer.decimals)]){
     const span=document.createElement('span');span.textContent=t;row.append(span)
    }
    row.title=note(layer,12)+' — '+layer.source
    row.onclick=()=>{choice=layer.id;table=false;render();band.focus()}
    div.append(row)
   }
  }else showCells()
  refresh()
 }
 function sizes(large){
  zoom=large
  box.classList.toggle('large',large)
  $('enlarge').textContent=large?'Reduzir ↙':'Ampliar ↗'
  $('enlarge').setAttribute('aria-label',large?'Reduzir a ficha do pixel':'Ampliar pixel e bandas')
  $('pContent').hidden=false
  $('minipixel').setAttribute('aria-expanded','true')
  if(large)box.scrollTop=0
  render()
 }
 function hide(){
  ++gen;resetImage();box.hidden=true
  clearTimeout(copyTimer)
  list=[];point=null;sample=undefined
 }
 async function open(p,data){
  const g=++gen
  point=p
  $('loc').textContent=coord(p)
  $('pixelHistory').hidden=$('tag').textContent!=='Ourinhos - SP'
  $('copy').textContent='Copiar'
  let result
  try{result=await spectrum(p)}catch{}
  if(gen!==g)return
  sample=result
  list=layers(p,data,result)
  if(!list.length)return
  band.replaceChildren()
  const sections=new Map()
  for(const l of list){
   if(!sections.has(l.group)){
    const grp=document.createElement('optgroup')
    grp.label=l.group;sections.set(l.group,grp);band.append(grp)
   }
   sections.get(l.group).append(new Option(l.id+'  '+l.name+'  ('+stepText(l.grid)+')',l.id))
  }
  box.hidden=false
  render()
 }
 band.onchange=()=>{choice=band.value;table=false;render()}
 $('matrixList').onclick=()=>{table=!table;render()}
 $('enlarge').onclick=()=>sizes(!zoom)
 $('minipixel').onclick=()=>{
  if(zoom){sizes(false);return}
  $('pContent').hidden=!$('pContent').hidden
  $('minipixel').setAttribute('aria-expanded',String(!$('pContent').hidden))
  render()
 }
 matrix.onpointerleave=cells.onpointerleave=()=>mark(12)
 $('coordinates').onclick=async()=>{
  if(!point)return
  const original=point
  try{
   await navigator.clipboard.writeText(coord(point))
   if(original===point)$('copy').textContent='Copiado'
  }catch{
   const s=getSelection();s.removeAllRanges();s.selectAllChildren($('loc'));$('copy').textContent='Ctrl+C'
  }
  clearTimeout(copyTimer)
  copyTimer=setTimeout(()=>{$('copy').textContent='Copiar'},1650)
 }
 $('download').onclick=()=>{
  if(!point)return
  const [lat,lon]=latlon(point)
  const lines=['latitude_wgs84;longitude_wgs84;fonte;cena;variavel;parametro;resolucao_m;linha;coluna;valor;unidade']
  for(const l of list)l.a.forEach((v,k)=>{
   const record=[fmt(lat,5),fmt(lon,5),l.source,l.source.startsWith('Sentinel-2')?sample?.scene:'',l.id,l.name,fmt(l.grid.step,2),
    Math.floor(k/5)+1,k%5+1,Number.isFinite(v)?fmt(v,l.decimals?5:0):'',l.units]
   lines.push(record.join(';'))
  })
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}))
  a.download='nascentes-sp-'+lat.toFixed(5)+'_'+lon.toFixed(5)+'.csv';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }
 window.addEventListener('online',()=>{if(!box.hidden)render()})
 return {open,hide,shrink(){
  if(!box.hidden&&zoom){sizes(false);return true}
  if(!box.hidden&&table){table=false;render();return true}
  return false
 },reset(){zoom=false;table=false;sizes(false)}}
}
