// 2 supports (product grid, common grid) × 84 months × 30 channels × 25 cells.
// Missing is independent from zero, which is a legitimate measurement.
export const missing=-32768
export const sources={
 S2:{title:'Sentinel-2',url:'https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S2_SR_HARMONIZED'},
 S1:{title:'Sentinel-1',url:'https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S1_GRD'},
 L8:{title:'Landsat 8',url:'https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC08_C02_T1_L2'},
 L9:{title:'Landsat 9',url:'https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC09_C02_T1_L2'}
}
const optical=['Costeira','Azul','Verde','Vermelho','Infravermelho próximo','Infravermelho de ondas curtas 1','Infravermelho de ondas curtas 2','Temperatura de superfície']
const names=['Azul','Verde','Vermelho','Infravermelho próximo','Borda vermelha 1','Borda vermelha 2','Borda vermelha 3','Infravermelho estreito','Infravermelho de ondas curtas 1','Infravermelho de ondas curtas 2','Aerossóis costeiros','Vapor de água']
export const channels=[
 ...['02','03','04','08','05','06','07','8A','11','12','01','09'].map((n,i)=>({code:'B'+n,name:names[i],step:i<4?10:i<10?20:60,source:'S2'})),
 ...['VV','VH'].map((code,i)=>({code,name:i?'Polarização cruzada':'Polarização paralela',step:10,source:'S1',unit:'dB'})),
 ...['L8','L9'].flatMap(source=>optical.map((name,i)=>({code:i===7?'ST10':'B0'+(i+1),source,name,step:30,unit:i===7?'°C':''})))
]
export const count=n=>n.toLocaleString('pt-BR')
export const offset=(mode,t,b)=>((mode*84+t)*30+b)*25
export const siteKey=p=>Math.round(p.x*32)+'_'+Math.round(p.y*32)
export const row=(a,mode,t,b)=>a.subarray(offset(mode,t,b),offset(mode,t,b)+25)
export function readout(value,channel,short=false){
 if(value===missing)return '—'
 if(!channel.unit)return short?String(value):(value/10000).toFixed(4).replace('.',',')
 return (value/100).toFixed(short?1:2).replace('.',',')
}
export function dateAt(meta,source,t){
 const id=meta.scenes[source][t]
 const stamp=id?.match(/(?:^|_)(20\d{6})(?:T|$)/)?.[1]
 if(stamp)return stamp.slice(-2)+'/'+stamp.slice(4,6)+'/'+stamp.slice(2,4)
 return ''
}
export function census(a,mode,end=83,n=84,side=5){
 const start=Math.max(0,end-n+1)
 let valid=0,central=0
 const use=Array.from({length:25},(_,i)=>i).filter(i=>Math.max(Math.abs(i%5-2),Math.abs(Math.floor(i/5)-2))<=side/2)
 const totals=Array(30).fill(0)
 for(let t=start;t<=end;t++)for(let b=0;b<channels.length;b++){
  const at=offset(mode,t,b)
  for(const i of use)if(a[at+i]!==missing){valid++;totals[b]++;if(i===12)central++}
 }
 return {count:(end-start+1)*channels.length*use.length,valid,central,totals,start,end}
}
export function range(a,mode,band){
 let lo=Infinity,hi=-Infinity
 for(let t=0;t<84;t++){
  for(const v of row(a,mode,t,band))if(v!==missing){lo=Math.min(lo,v);hi=Math.max(hi,v)}
 }
 return {lo,hi}
}
export function level(v,limits){
 return v===missing?0:1+Math.round(8*(v-limits.lo)/(limits.hi-limits.lo||1))
}
