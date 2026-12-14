import {metres,read} from './blocos.mjs'
const earth=6378137
const merc=p=>[-5948160+p.x*32,-2221440-p.y*32]
export function latlon(p){
 const [x,y]=merc(p)
 return [Math.atan(Math.sinh(y/earth))*180/Math.PI,x*180/(Math.PI*earth)]
}
export function coord(p){return latlon(p).map(q=>q.toFixed(5)).join(', ')}
export async function spectrum(p){
 const key=Math.floor(p.x/512)+'_'+Math.floor(p.y/512)
 const id=(Math.round(p.x*32)%16384)*16384+Math.round(p.y*32)%16384
 const data=await read('p',key)
 return data.get(id)
}
const sizes=[10,20,60]
const bands=[
 ['B02','Azul',0],['B03','Verde',0],['B04','Vermelho',0],['B08','Infravermelho próximo',0],
 ['B05','Borda vermelha 1',1],['B06','Borda vermelha 2',1],['B07','Borda vermelha 3',1],['B8A','Infravermelho estreito',1],
 ['B11','Infravermelho de ondas curtas 1',1],['B12','Infravermelho de ondas curtas 2',1],
 ['B01','Aerossóis costeiros',2],['B09','Vapor de água',2],['SCL','Classificação da cena',1]]
export const classes=['Sem dados','Saturado ou com defeito','Área escura','Sombra de nuvem','Vegetação','Solo ou superfície sem vegetação','Água','Sem classificação','Nuvem provável','Nuvem muito provável','Cirrus','Neve ou gelo']
const matrix=f=>Array.from({length:25},(_,i)=>f(i%5-2,Math.floor(i/5)-2,i))
const relative=(a,b)=>Number.isFinite(a+b)&&a+b!==0?(a-b)/(a+b):NaN
export function layers(point,data,sample){
 const list=[]
 if(sample?.scene){
  const {scene,values,centers,basis}=sample
  const date=scene.slice(6,8)+'/'+scene.slice(4,6)+'/'+scene.slice(2,4)
  const source='Sentinel-2  '+date
  const grids=sizes.map((step,i)=>({step,offset:[centers[i*2]/100,centers[i*2+1]/100],axes:Array.from(basis,z=>z*step/10000)}))
  bands.forEach(([id,name,res],i)=>{
   const a=Array.from(values.subarray(i*25,(i+1)*25),v=>v===65535?NaN:v)
   list.push({id,name,group:id==='SCL'?'Qualidade':'Bandas do Sentinel-2',source,grid:grids[res],a,
    units:id==='SCL'?'Classe da cena':'Reflectância × 10.000',decimals:0})
  })
  const index=(id,name,x,y)=>{
   const u=list[x],v=list[y]
   if(u.grid!==v.grid)throw Error('Grades incompatíveis')
   list.push({id,name,group:'Índices',source,grid:u.grid,units:'('+u.id+' − '+v.id+') / ('+u.id+' + '+v.id+')',
    decimals:2,a:u.a.map((val,i)=>relative(val,v.a[i]))})
  }
  index('NDVI','Vegetação',3,2)
  index('NDWI','Água superficial',1,3)
  index('NDMI','Umidade da vegetação',7,8)
 }
 const {spec,dem,urban}=data
 if(spec.kind!=='r')return list
 const px=Math.floor(point.x),py=Math.floor(point.y),x=px-spec.x,y=py-spec.y
 const grid={step:metres(py+.5),offset:[(px+.5-point.x)*32,(py+.5-point.y)*32],axes:[32,0,0,32]}
 const cell=(u,v)=>x+u<0||y+v<0||x+u>=spec.w||y+v>=spec.h?-1:x+u+(y+v)*spec.w
 const z=(u,v)=>dem[cell(u,v)]??NaN
 const group='Terreno e ocupação'
 list.push({id:'MDE',name:'Elevação',group,source:'SRTM  2000',grid,a:matrix(z),units:'Altitude (m)',decimals:0})
 list.push({id:'DECL',name:'Declividade',group,source:'SRTM  2000',grid,a:matrix((u,v)=>
  50*Math.hypot(z(u+1,v)-z(u-1,v),z(u,v+1)-z(u,v-1))/grid.step),units:'Inclinação (%)',decimals:1})
 list.push({id:'URB',name:'Área construída',group,source:'ESA WorldCover  2021',grid,
  a:matrix((u,v)=>urban[2*cell(u,v)]*100/255),units:'Fração construída (%)',decimals:0})
 return list
}
// Convert cell corners from the original satellite grid to a north-up
// EPSG:3857 orthophoto. EAST and SOUTH in UTM are not parallel to web axes.
export function footprint(point,grid){
 const [x,y]=merc(point),[dx,dy]=grid.offset,[u,v,s,t]=grid.axes
 const cx=x+dx,cy=y-dy
 const extent=2.78*Math.max(Math.abs(u)+Math.abs(s),Math.abs(v)+Math.abs(t))
 const ratio=250/extent
 const pt=(a,b)=>[250+ratio*(a*u+b*s),250+ratio*(a*v+b*t)]
 const polygons=matrix((a,b)=>[pt(a-.5,b-.5),pt(a+.5,b-.5),pt(a+.5,b+.5),pt(a-.5,b+.5)])
 return {point:[250-dx*ratio,250-dy*ratio],polygons,bbox:[cx-extent,cy-extent,cx+extent,cy+extent]}
}
export function photoURL(bbox){
 const url=new URL('https://datageo.ambiente.sp.gov.br/geoimage/datageoimg/ows')
 url.search=new URLSearchParams({SERVICE:'WMS',REQUEST:'GetMap',VERSION:'1.1.1',LAYERS:'ORTOFOTOS_SP_2023_2024',
  STYLES:'',SRS:'EPSG:3857',FORMAT:'image/jpeg',WIDTH:640,HEIGHT:640,BBOX:bbox.map(v=>v.toFixed(3)).join(',')})
 return url.href
}
