// Coordinates in the public atlas use the local EPSG:3857 grid, 32 m per unit.
// Rank positions by great-circle distance from a fixed origin, across tile boundaries.
const radius=6371008.8
const latitude=y=>Math.atan(Math.sinh((-2221440-y*32)/6378137))
export const keyOf=(x,y)=>Math.round(x*32)*1048576+Math.round(y*32)
export function at(index,i){
 const z=index[3*i+2]
 return {x:index[3*i]/32,y:index[3*i+1]/32,n:z&65535,city:z>>>16}
}
export function nearest(index,x,y,only=-1){
 const n=index.length/3
 const k0=latitude(y),co=Math.cos(k0),fx=16/6378137
 const a=new Float64Array(n),ids=new Uint32Array(n)
 let m=0
 for(let i=0;i<n;i++){
  if(only>=0&&(index[3*i+2]>>>16)!==only)continue
  const lat=latitude(index[3*i+1]/32)
  const dx=Math.sin((index[3*i]/32-x)*fx),dy=Math.sin((lat-k0)*.5)
  a[i]=dy*dy+co*Math.cos(lat)*dx*dx
  ids[m++]=i
 }
 const order=ids.subarray(0,m).sort((u,v)=>a[u]-a[v]||u-v)
 return {
  x,y,only,count:m,
  get(i){
   if(!Number.isInteger(i)||i<0||i>=m)return null
   const pos=order[i]
   return {...at(index,pos),rank:i,distance:2*radius*Math.asin(Math.sqrt(Math.min(1,a[pos])))}
  }
 }
}