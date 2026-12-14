import {read} from './blocos.mjs'
import {coord} from './matriz.mjs'
import {channels,sources,readout,missing,count,census,dateAt,offset,siteKey,row} from './serie.mjs'
const $=id=>document.getElementById(id)
const monthNames='jan fev mar abr mai jun jul ago set out nov dez'.split(' ')
const sourceIds=['S2','S1','L8','L9']
const first=[0,12,14,22],examples=[3,12,18,26],cycles=['5 dias','12 dias','16 dias','16 dias']
const getYear=k=>Math.floor(k/10000)
const formatDate=k=>{const n=String(k);return n.slice(6)+'/'+n.slice(4,6)+'/'+n.slice(2,4)}
function node(tag,text,parent){
 const e=document.createElement(tag)
 e.textContent=text
 parent?.append(e)
 return e
}
function press(id,ok){$(id).setAttribute('aria-pressed',String(ok))}
function download(lines,name){
 const link=node('a','')
 link.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(r=>r.join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
 link.download=name+'.csv'
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}
export function initCube(active){
 const win=$('cube'),surface=$('timeGrid')
 let a,meta,observations,point,time=28,band=3,mode=1,which='matrix',token=0,year=2021,channel=3
 const dates=t=>monthNames[t%12]+'/'+(2019+Math.floor(t/12))
 const unit=c=>c.unit||'reflectância × 10.000'
 const lookup=(c,t)=>dateAt(meta,c.source,t)
 function slice(){
  const c=channels[band],values=row(a,mode,time,band),dt=lookup(c,time)
  const m=mode?60:c.step
  $('prevMonth').disabled=time===0
  $('nextMonth').disabled=time===83
  $('month').value=time
  $('cubeBand').value=band
  $('sliceInfo').textContent=sources[c.source].title+' '+c.code+'  /  '+(dt||'sem cena')+'  /  '+m*5+' × '+m*5+' m'
  const target=$('patch')
  target.replaceChildren()
  const finite=values.reduce((n,v)=>n+(v!==missing?1:0),0)
  values.forEach((v,i)=>{
   const item=node('span',readout(v,c,true),target)
   item.title=readout(v,c)+(v===missing?'':c.unit?' '+c.unit:' de reflectância')
   if(i===12)item.className='origin'
  })
  $('valInfo').textContent='Centro '+readout(values[12],c,true)+'  /  '+unit(c)+'  /  '+finite+' de 25 válidos'
  const more=$('sliceSource')
  more.replaceChildren()
  const text=node('a',sources[c.source].title+' ↗',more)
  text.href=sources[c.source].url;text.target='_blank';text.rel='noopener noreferrer'
  node('span',!dt?'Sem cena selecionada para este mês.':!finite?'Janela sem valores válidos.':meta.scenes[c.source][time],more)
  if([21,29].includes(band))node('span','Banda térmica de 100 m distribuída em grade de 30 m.',more)
  $('cubeExplain').textContent=mode?
   'Grade comum de 60 m. Média das células válidas com cobertura mínima de 75%. Radar agregado em potência linear.':
   'A grade do produto varia por canal. As janelas têm de 50 a 300 m de lado e devem ser alinhadas antes do treino.'
  surface.querySelector('.on')?.classList.remove('on')
  const active=surface.children[band*12+time%12]
  active?.classList.add('on')
  surface.setAttribute('aria-label',active?.title||'Matriz temporal')
 }
 function grid(){
  const tally=census(a,mode)
  $('histTotal').textContent=count(tally.valid)+' de '+count(tally.count)+' valores válidos. '+count(tally.central)+' no centro.'
  press('nativeView',mode===0);press('uniformView',mode===1)
  const y=Math.floor(time/12)
  for(const [i,b] of [...$('years').children].entries())b.setAttribute('aria-pressed',String(i===y))
  const container=document.createDocumentFragment()
  for(const [i,c] of channels.entries()){
   for(let j=0;j<12;j++){
    const t=y*12+j
    const v=a[offset(mode,t,i)+12]
    const cell=node('button',readout(v,c,true),container)
    cell.tabIndex=-1
    const dt=lookup(c,t)
    cell.title=sources[c.source].title+' '+c.code+'  /  '+dates(t)+'  /  '+(!dt?'Sem cena':v===missing?'Sem valor válido em '+dt:dt+'  /  '+readout(v,c)+' '+(c.unit||'de reflectância'))
    if([12,14,22].includes(i))cell.className='divider'
    if(v===missing)cell.classList.add('absent')
    cell.onclick=()=>{time=t;band=i;slice();surface.focus({preventScroll:true})}
   }
  }
  surface.replaceChildren(container)
  slice()
 }
 function setDate(t,b=band){
  const prev=time
  time=Math.max(0,Math.min(83,t));band=Math.max(0,Math.min(29,b))
  if(Math.floor(time/12)!==Math.floor(prev/12))grid()
  else slice()
 }
 function showView(s){
  which=s
  for(const [key,part] of [['matrix','history'],['count','acquisitions'],['train','training']]){
   press(key+'View',key===s);$(part).hidden=key!==s
  }
  if(s==='matrix')grid()
  if(s==='count')passes()
  if(s==='train')train()
  win.scrollTop=0
 }
 async function show(p,view='matrix'){
  const key=++token
  $('cubeBusy').hidden=false;$('cubeBusy').textContent='Lendo a série histórica…'
  $('history').hidden=$('training').hidden=$('acquisitions').hidden=true
  $('cubeNav').hidden=true
  if(!win.open)win.showModal()
  try{
   meta=await read('hist','sp')
   if(key!==token)return
   const found=p&&meta.sites.find(x=>x.join('_')===siteKey(p))
   const site=found||meta.sites[meta.ref]
   point={x:site[0]/32,y:site[1]/32}
   $('cubePoint').textContent=(found?'Ourinhos - SP':'Exemplo de Ourinhos - SP')+'   /   '+coord(point)
   const [raw,daily]=await Promise.all([read('h',siteKey(point)),read('obs',siteKey(point))])
   if(key!==token||!win.open)return
   a=raw;observations=daily
   $('cubeBusy').hidden=true;$('cubeNav').hidden=false
   showView(view)
  }catch(e){if(key===token)$('cubeBusy').textContent='A série está indisponível. Reabra a ficha para tentar de novo.';console.warn(e)}
 }
 const train=()=>{
  const n=Number($('depth').value),side=Number($('widthTrain').value),end=n===84?83:23
  const stats=census(a,1,end,n,side)
  const usable=stats.totals.filter(t=>t>0).length
  const total=$('whichInputs').value==='all'?30:usable
  const needed=n*total*side*side
  $('tensorShape').textContent=[n,total,side,side].join(' × ')
  $('tensorCount').textContent=count(stats.valid)+' de '+count(needed)+' valores válidos. '+count(stats.central)+' no centro e '+count(stats.valid-stats.central)+' nos vizinhos.'
  $('tensorMissing').textContent=usable+' canais com pelo menos um valor válido. '+(n===84?'Para simular uma busca em 2021, retire as datas posteriores ao corte.':'Usar apenas medições anteriores à referência de 2021.')
  $('tensorCaption').textContent=side*60+' × '+side*60+' m'
  const g=$('tensorPreview');g.replaceChildren();g.style.setProperty('--n',side)
  for(let i=0;i<side*side;i++)node('i',i===Math.floor(side*side/2)?'x':'',g)
 }
 const byBand=(b,year=0)=>{
  const s=channels[b].source
  const idx=b-first[sourceIds.indexOf(s)]+1
  return observations[s].filter(a=>!year||getYear(a[0])===year).map(a=>[a[0],a[idx]])
 }
 function passes(){
  const host=$('obsYear')
  host.replaceChildren()
  const table=node('table','',host),heading=node('tr','',node('thead','',table))
  node('th','Ano',heading)
  examples.forEach((b,i)=>{
   const h=node('th',sources[channels[b].source].title,heading)
   node('small',channels[b].code+' / '+cycles[i],h)
  })
  const body=node('tbody','',table)
  for(let yr=2013;yr<2027;yr++){
   const y=yr===2026?0:yr
   const line=node('tr','',body)
   if(y===year)line.className='focus'
   node('th',y||'Total',line)
   for(const b of examples){
    const arr=byBand(b,y)
    const td=node('td','',line)
    const btn=node('button',arr.length?arr.length+' / '+arr.filter(e=>e[1]!==missing).length:'—',td)
    btn.title='Ver as datas de '+channels[b].source+' '+channels[b].code+' em '+(y||'toda a série')
    btn.onclick=()=>{year=y;channel=b;passes()}
   }
  }
  const c=channels[channel],results=byBand(channel,year)
  $('rawBand').value=channel;$('rawYear').value=year
  $('obsSum').textContent=results.filter(v=>v[1]!==missing).length+' de '+results.length+' válidos'
  const content=$('observations')
  content.replaceChildren()
  if(!results.length)node('p','Sem cena nesta seleção.',content)
  else{
   node('strong',c.unit||'Reflectância',content)
   for(const [d,v] of results){
    const line=node('div','',content)
    node('span',formatDate(d),line);node('span',v===missing?'Descartado':readout(v,c),line)
   }
  }
  content.scrollTop=0
 }
 for(let i=0;i<84;i++)$('month').append(new Option(dates(i),i))
 for(let i=0;i<7;i++){
  const b=node('button',2019+i,$('years'))
  b.onclick=()=>setDate(i*12+time%12)
 }
 for(const s of monthNames)node('span',s,$('monthNames'))
 $('rawYear').append(new Option('Todo o período','0'))
 for(let i=2013;i<=2025;i++)$('rawYear').append(new Option(i,i))
 channels.forEach((c,i)=>{
  const cap=c.source+' '+c.code+'  '+c.name+' ('+c.step+' m)'
  for(const select of [$('cubeBand'),$('rawBand')])select.append(new Option(cap,i))
  const label=node('button',c.source+' '+c.code,$('channelRows'))
  label.title=cap
  if([12,14,22].includes(i))label.className='divider'
  label.onclick=()=>setDate(time,i)
 })
 $('rawBand').onchange=e=>{channel=Number(e.target.value);passes()}
 $('rawYear').onchange=e=>{year=Number(e.target.value);passes()}
 $('openCube').onclick=$('pixelHistory').onclick=()=>show(active())
 $('infoCube').onclick=()=>{$('information').close();show(active())}
 $('leaveCube').onclick=()=>win.close()
 win.onclose=()=>{token++}
 $('nativeView').onclick=()=>{mode=0;grid()}
 $('uniformView').onclick=()=>{mode=1;grid()}
 $('prevMonth').onclick=()=>setDate(time-1)
 $('nextMonth').onclick=()=>setDate(time+1)
 $('month').onchange=e=>setDate(Number(e.target.value))
 $('cubeBand').onchange=e=>setDate(time,Number(e.target.value))
 surface.onkeydown=e=>{
  const {key}=e
  if(!key.startsWith('Arrow'))return
  e.preventDefault()
  setDate(time+(key==='ArrowLeft'?-1:key==='ArrowRight'?1:0),band+(key==='ArrowUp'?-1:key==='ArrowDown'?1:0))
 }
 for(const view of ['matrix','count','train'])$(view+'View').onclick=()=>showView(view)
 for(const id of ['depth','widthTrain','whichInputs'])$(id).onchange=train
 $('obsExport').onclick=()=>{
  const rows=[['data','missao','canal','valor','unidade','valido']]
  channels.forEach((c,b)=>{for(const [dt,v] of byBand(b))rows.push([dt,c.source,c.code,v===missing?'':readout(v,c),c.unit||'reflectância',Number(v!==missing)])})
  download(rows,'passagens-'+siteKey(point))
 }
 $('cubeExport').onclick=()=>{
  const rows=[['mes','cena','missao','canal','grade_m','linha','coluna','valor','unidade','valido']]
  for(let t=0;t<84;t++)channels.forEach((c,b)=>row(a,mode,t,b).forEach((v,i)=>rows.push([
   meta.time[t],meta.scenes[c.source][t],c.source,c.code,mode?60:c.step,Math.floor(i/5)+1,i%5+1,v===missing?'':readout(v,c),c.unit||'reflectância',Number(v!==missing)
  ])))
  download(rows,'cubo-'+siteKey(point)+(mode?'-60m':'-original'))
 }
 return show
}
