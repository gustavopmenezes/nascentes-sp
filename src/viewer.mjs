import * as THREE from 'three'
import {clamp, elevation, lamps} from './atlas.mjs'
import * as S from './shaders.mjs'

const DEG = Math.PI/180
export const presets = {
  mantiqueira: {yaw:-13, pitch:28, distance:112, rise:2.45, x:10, z:-6},
  cantareira:  {yaw:24, pitch:29, distance:132, rise:4.2, x:-7, z:1},
  saocarlos:   {yaw:-26, pitch:30, distance:128, rise:9, x:21, z:12},
  serra:       {yaw:24, pitch:29, distance:146, rise:4, x:9, z:12},
  sp:          {yaw:0, pitch:62, distance:288, rise:30, x:0, z:17},
}
function shader(v,f,uniforms,extra={}) {
  return new THREE.ShaderMaterial({vertexShader:v,fragmentShader:f,uniforms,...extra})
}
const visible = new THREE.Vector3()
const point = new THREE.Vector3()
export class Valley {
  constructor(canvas,onChange) {
    this.onChange = onChange
    this.renderer = new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:false})
    this.renderer.setClearColor(new THREE.Color(.0157,.0706,.149),1)
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(51,1,.55,1450)
    this.aspect = 1
    this.width=320
    this.opts={heat:1,streams:1,contours:.27,mist:1,minN:1,rayScale:1}
    this.postScene=new THREE.Scene()
    this.postCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1)
    this.blur=shader(S.fullscreenVertex,S.blurFragment,{image:{value:null},delta:{value:new THREE.Vector2()},first:{value:0}})
    this.combine=shader(S.fullscreenVertex,S.composeFragment,{image:{value:null},glow:{value:null},halo:{value:null},strength:{value:1}})
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(1,1),this.blur)
    this.quad.frustumCulled=false
    this.postScene.add(this.quad)
    this.targets=[1,3,3,10,10].map(down=>new THREE.WebGLRenderTarget(1,1,{depthBuffer:down===1,samples:down===1?2:0}))
    this.resize()
    this.phase=0
    this.drift=false
    this.still=matchMedia('(prefers-reduced-motion:reduce)').matches
    this.next=0
    this.last=0
    this.soft=/swiftshader|llvmpipe/i.test(this.device())
    this.dirty=true
    this.frame=this.frame.bind(this)
    this.renderer.debug.onShaderError=(gl,program,v,f)=>{
      const why=[gl.getProgramInfoLog(program),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join(' ')
      console.error(why)
      throw Error('Falha ao carregar os materiais do mapa.')
    }
  }
  device(){
    const gl=this.renderer.getContext(), dbg=gl.getExtension('WEBGL_debug_renderer_info')
    return String(gl.getParameter(dbg?dbg.UNMASKED_RENDERER_WEBGL:gl.RENDERER))
  }
  resize(){
    const cv=this.renderer.domElement
    const w=Math.max(1,cv.clientWidth),h=Math.max(1,cv.clientHeight)
    this.w=w;this.h=h
    this.aspect=this.camera.aspect=w/h
    this.dpr=Math.min(window.devicePixelRatio||1,1.6, Math.sqrt(3350000/(w*h)))
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.setSize(w,h,false)
    this.camera.updateProjectionMatrix()
    this.targets.forEach((target,i)=>{const n=[1,3,3,10,10][i];target.setSize(Math.round(w*this.dpr/n),Math.round(h*this.dpr/n))})
    this.dirty=true
  }
  clear(){
    for(const obj of this.scene.children.slice()){
      this.scene.remove(obj);obj.geometry.dispose();obj.material.dispose()
    }
    this.texture?.dispose()
    this.data?.layers?.dispose?.()
    this.groupIndex=-1
    this.selected=null
  }
  load(data){
    this.clear()
    this.data=data
    const m=this.meta=data.meta
    this.height=this.width*m.h/m.w
    this.state=m.key==='sp'
    this.texture=new THREE.DataTexture(data.pixels,m.w,m.h,THREE.RGBAFormat,THREE.UnsignedByteType)
    this.texture.magFilter=this.texture.minFilter=THREE.LinearFilter
    this.texture.generateMipmaps=false
    this.texture.needsUpdate=true
    const params={...this.opts,scaleY:1,screen:new THREE.Vector2(),pix:1,density:1,clockTime:0,dist:140,
      extent:new THREE.Vector2(this.width,this.height),texel:new THREE.Vector2(1/m.w,1/m.h),
      isState:this.state?1:0,sun:new THREE.Vector3(-.46,.62,-.81).normalize(),
      atlas:this.texture,baseline:m.median,...data.layers?.uniforms}
    this.u=Object.fromEntries(Object.entries(params).map(([k,v])=>[k,{value:v}]))
    const stride = data.stride || (this.soft?3:2)
    const mesh=new THREE.Mesh(
      new THREE.PlaneGeometry(1,1,Math.ceil(m.w/stride),Math.ceil(m.h/stride)),
      shader(S.terrainVertex,data.layers?.fragment||S.terrainFragment,this.u,{side:THREE.DoubleSide})
    )
    mesh.frustumCulled=false;this.scene.add(mesh)
    if(data.pose)this.pose=data.pose
    else this.reset()
    this.present()
    if(!this.next) this.next=requestAnimationFrame(this.frame)
  }
  reset(){
    this.pose={...presets[this.meta.key]}
    if(this.state)this.pose.distance*=Math.max(1,1.42/this.aspect)
    this.opts.minN=1
    this.selected=null;this.dirty=true
  }
  makeLights(group){
    for(const obj of [this.stars,this.rays]){
      if(!obj||obj.parent!==this.scene)continue
      this.scene.remove(obj);obj.geometry.dispose();obj.material.dispose()
    }
    this.selected=null
    this.groupIndex=group
    this.groups=this.data.groups||lamps(this.data,group)
    const coords=new Float32Array(4*this.groups.length)
    for(const [i,p] of this.groups.entries()){
      const random=Math.sin((p.key+7)*12.9898)*43758.5453
      coords.set([p.u,p.v,p.n,random-Math.floor(random)],i*4)
    }
    const add={transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}
    const pgeom=new THREE.BufferGeometry()
    pgeom.setAttribute('position',new THREE.BufferAttribute(new Float32Array(3*this.groups.length),3))
    pgeom.setAttribute('datum',new THREE.BufferAttribute(coords,4))
    this.stars=new THREE.Points(pgeom,shader(this.data.layers?.starVertex||S.starVertex,S.starFragment,this.u,add))
    const plane=new THREE.PlaneGeometry(1,1)
    const rgeom=new THREE.InstancedBufferGeometry()
    rgeom.index=plane.index;rgeom.setAttribute('position',plane.getAttribute('position'))
    rgeom.setAttribute('datum',new THREE.InstancedBufferAttribute(coords,4))
    rgeom.instanceCount=this.groups.length
    this.rays=new THREE.Mesh(rgeom,shader(this.data.layers?.rayVertex||S.rayVertex,S.rayFragment,this.u,{...add,side:THREE.DoubleSide}))
    this.rays.material.forceSinglePass=true
    this.stars.frustumCulled=this.rays.frustumCulled=false
    this.scene.add(this.rays,this.stars)
    this.max=Math.max(1,...this.groups.map(g=>g.n))
    this.opts.minN=Math.min(this.max,this.opts.minN)
  }
  rotate(yaw,pitch){
    this.pose.yaw+=yaw
    this.pose.pitch=clamp(this.pose.pitch+pitch,13,89.5);this.dirty=true
  }
  pan(dx,dy){
    const a=this.pose.yaw*DEG,k=this.pose.distance*.93/this.h
    this.pose.x=clamp(this.pose.x-k*(dx*Math.cos(a)+dy*Math.sin(a)),-143,143)
    this.pose.z=clamp(this.pose.z-k*(dy*Math.cos(a)-dx*Math.sin(a)),-this.height*.44,this.height*.44)
    this.dirty=true
  }
  zoom(mult){
    this.pose.distance=clamp(this.pose.distance*mult,this.state?36:26,this.state?Math.max(380,375/this.aspect):237)
    this.dirty=true
  }
  project(g,out=visible){
    const {width,height}=this
    return out.set((g.u-.5)*width,(g.elev-this.meta.median)*this.u.scaleY.value+(this.data.layers?Math.min(this.pose.distance*.0025,.25):.28),(g.v-.5)*height).project(this.camera)
  }
  pick(x,y){
    let best=21*21,hit=null
    if(!this.opts.heat)return null
    for(const g of this.groups){
      if(g.n<this.opts.minN)continue
      const v=this.project(g)
      if(v.z<-1||v.z>1)continue
      const d=(((1+v.x)*this.w*.5)-x)**2+(((1-v.y)*this.h*.5)-y)**2
      if(d<best && this.unblocked(g)){best=d;hit=g}
    }
    this.selected=hit;this.dirty=true
    return hit
  }
  unblocked(g){
    const eye=this.camera.position
    point.set((g.u-.5)*this.width,(g.elev-this.meta.median)*this.u.scaleY.value+.86,(g.v-.5)*this.height)
    for(let i=1;i<110;i++){
      const t=i/110
      const x=(point.x*(1-t)+eye.x*t)/this.width+.5
      const z=(point.z*(1-t)+eye.z*t)/this.height+.5
      if(x<0||x>1||z<0||z>1)break
      if((elevation(this.data,x,z)-this.meta.median)*this.u.scaleY.value>point.y*(1-t)+eye.y*t+.55)return false
    }
    return true
  }
  present(){
    if(!this.data)return
    const {x,z,distance:dist,rise,yaw,pitch}=this.pose
    const m=this.meta
    this.u.scaleY.value=rise*this.width/(m.w*m.meters)
    const a=yaw*DEG, b=pitch*DEG
    const group=this.data.groups?1:this.state?(dist>=205?9:dist>=135?6:dist>=68?4:2):1
    if(this.groupIndex!==group)this.makeLights(group)
    const y=(elevation(this.data,x/this.width+.5,z/this.height+.5)-m.median)*this.u.scaleY.value
    const bx=x+dist*Math.sin(a)*Math.cos(b),bz=z+dist*Math.cos(a)*Math.cos(b)
    const minY=(elevation(this.data,bx/this.width+.5,bz/this.height+.5)-m.median)*this.u.scaleY.value+(this.data.layers?Math.min(dist*.055,4):6)
    this.camera.position.set(bx,Math.max(minY,y+dist*Math.sin(b)),bz)
    this.camera.lookAt(x,y,z)
    this.camera.updateMatrixWorld()
    for(const [k,v] of Object.entries(this.opts))this.u[k].value=v
    this.u.dist.value=dist
    this.u.clockTime.value=this.phase
    this.u.screen.value.set(this.w*this.dpr,this.h*this.dpr)
    this.u.pix.value=this.dpr*clamp(this.h/800,.75,1.9)
    this.u.density.value=this.data.layers?this.data.layers.density:this.state?.9:clamp(130/dist,.7,1.8)
    if(this.selected&&(this.selected.n<this.opts.minN||!this.opts.heat))this.selected=null
    this.rays.visible=this.opts.heat>0 && this.opts.rayScale>0
    this.stars.visible=this.opts.heat>0
    this.draw()
    this.onChange(this)
    this.dirty=false
  }
  draw(){
    const r=this.renderer
    const [base,h1,v1,h2,v2]=this.targets
    r.setRenderTarget(base)
    r.render(this.scene,this.camera)
    this.quad.material=this.blur
    const pass=(from,to,dx,dy,first=0)=>{
      this.blur.uniforms.image.value=from.texture
      this.blur.uniforms.first.value=first
      this.blur.uniforms.delta.value.set(dx/to.width,dy/to.height)
      r.setRenderTarget(to); r.render(this.postScene,this.postCamera)
    }
    pass(base,h1,1,0,1);pass(h1,v1,0,1);pass(v1,h2,1.25,0);pass(h2,v2,0,1.25)
    this.quad.material=this.combine
    this.combine.uniforms.image.value=base.texture
    this.combine.uniforms.glow.value=v1.texture
    this.combine.uniforms.halo.value=v2.texture
    this.combine.uniforms.strength.value=this.data.layers?(this.state?.58:.83):(this.state?.63:1.28)
    r.setRenderTarget(null)
    r.render(this.postScene,this.postCamera)
  }
  frame(t){
    this.next=requestAnimationFrame(this.frame)
    if(document.hidden||!this.data||this.paused)return
    this.tick?.(t)
    const elapsed=t-this.last
    if(!this.dirty && !this.drift && (this.still || this.soft || elapsed < 70))return
    if(!this.dirty && this.drift && elapsed < 31)return
    const dt=Math.min(.2,elapsed/1000)
    if(this.drift)this.pose.yaw+=dt*2.7
    if(!this.still)this.phase+=dt
    this.last=t
    this.frames=(this.frames||0)+1
    this.present()
  }
  dispose(){
    cancelAnimationFrame(this.next);this.next=0
    this.clear();this.targets.forEach(t=>t.dispose());this.quad.geometry.dispose();this.blur.dispose();this.combine.dispose();this.renderer.dispose()
  }
}
