// Each entry points to the same polyline index in the state hydrography.
// The positions along a line are used only to place the text on the map.
export function riverIndex(blocks,labels){
 const segments=[],seen=new Set(),anchors=[],totals=new Map()
 for(const {tile,code} of blocks){
  if(!tile.rivers)continue
  const entries=labels?.[code]??[]
  let at=0
  tile.rivers.forEach((line,i)=>{
   const name=entries[at]===i?entries[at+1]:''
   if(name)at+=2
   const n=line.length
   const key=[line[0],line[1],line[n-2],line[n-1],n,line[n/2],name].join(':')
   if(seen.has(key))return
   seen.add(key)
   let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,length=0
   for(let j=0;j<n;j+=2){
    x0=Math.min(line[j],x0);y0=Math.min(line[j+1],y0)
    x1=Math.max(line[j],x1);y1=Math.max(line[j+1],y1)
    if(j)length+=Math.hypot(line[j]-line[j-2],line[j+1]-line[j-1])
   }
   segments.push({line,x0,x1,y0,y1,name})
   if(!name||!length)return
   totals.set(name,length+(totals.get(name)||0))
   const step=length/Math.ceil(length/8)
   let d=0,target=step/2
   for(let j=2;j<n;j+=2){
    const u=line[j-2],v=line[j-1],dx=line[j]-u,dy=line[j+1]-v,l=Math.hypot(dx,dy)
    if(!l)continue
    while(target<d+l){
     const a=(target-d)/l
     anchors.push({x:u+a*dx,y:v+a*dy,name,dx:dx/l,dy:dy/l})
     target+=step
    }
    d+=l
   }
  })
 }
 for(const a of anchors)a.size=totals.get(a.name)
 return {anchors,segments}
}
// Avoid borrowing the name of a nearby stream. Endpoints and river vertices
// are independently rounded to 1/8 grid cell, so allow sqrt(2)/8 at most.
export function outletName(path,segments){
 if(!path?.length)return ''
 const x=path[path.length-2],y=path[path.length-1],eps=Math.SQRT2/8+1e-6
 let best=Infinity
 const hits=[]
 for(const {line,x0,x1,y0,y1,name} of segments){
  if(x<x0-eps||x>x1+eps||y<y0-eps||y>y1+eps)continue
  for(let j=2;j<line.length;j+=2){
   const u=line[j-2],v=line[j-1],dx=line[j]-u,dy=line[j+1]-v
   const t=Math.max(0,Math.min(1,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1)))
   const d=Math.hypot(x-u-dx*t,y-v-dy*t)
   if(d>eps)continue
   hits.push({name,d});best=Math.min(best,d)
  }
 }
 const choices=new Set(hits.filter(h=>h.d<=best+eps).map(h=>h.name))
 return choices.size===1?[...choices][0]:''
}

export function placeRivers(anchors,cam,screen,width,height,used,blocked,priority){
 const candidates=[],shown=new Set(),limit=width<620?3:7
 const space=Math.min(width,height)
 for(const a of anchors){
  const d=Math.hypot(a.x-cam.x,a.y-cam.y)/cam.d
  if(d>2.8)continue
  const pt=screen(a.x,a.y)
  if(!pt)continue
  const w=14+a.name.length*(width<620?6.1:6.9)
  const x=pt[0]-w/2,y=pt[1]-15
  if(x<8||x+w>width-8||y<70||y>height-57)continue
  if(blocked.some(b=>x-8<b.right&&x+w+8>b.left&&y+18>b.top&&y-13<b.bottom))continue
  if(used.some(([u,v,z])=>Math.abs(y-v)<33&&x<u+z+12&&x+w+12>u))continue
  const radial=Math.hypot(pt[0]-.5*width,pt[1]-.5*height)/space
  const score=Math.log1p(a.size)*.2-Math.abs(radial-.29)-d*.14+(a.name===priority?4:0)
  candidates.push({x,y,w,name:a.name,score,pt,a})
 }
 const result=[]
 for(const c of candidates.sort((a,b)=>b.score-a.score)){
  if(shown.has(c.name))continue
  if(result.some(b=>Math.abs(b.y-c.y)<64&&c.x<b.x+b.w+45&&b.x<c.x+c.w+45))continue
  const p=screen(c.a.x+c.a.dx,c.a.y+c.a.dy)
  const degrees=p?Math.atan((p[1]-c.pt[1])/(p[0]-c.pt[0]||.00001))*180/Math.PI:0
  c.angle=Math.min(18,Math.max(-18,degrees))
  shown.add(c.name);result.push(c)
  if(result.length>=limit)break
 }
 return result
}
