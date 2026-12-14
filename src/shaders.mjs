const geometry = /* glsl */ `
uniform sampler2D atlas;
uniform vec2 extent, texel;
uniform float scaleY, baseline, isState;
float borderWeight(vec2 pos) {
  vec2 border=smoothstep(vec2(.0),vec2(.126),min(pos,1.-pos));
  return mix(min(border.x,border.y),1.,isState);
}
float readElevation(vec4 g) {
  return dot(g.rg, vec2(65280.,255.));
}
float heightAt(vec2 p) {
  return (readElevation(texture2D(atlas,p))-baseline)*scaleY;
}
vec3 world(vec2 p){
  return vec3((p.x-.5)*extent.x,heightAt(p),(p.y-.5)*extent.y);
}
`

export const terrainVertex = geometry + /* glsl */ `
varying vec2 grid;
varying vec3 P;
void main() {
  grid = vec2(uv.x, 1.-uv.y);
  P = world(grid);
  gl_Position = projectionMatrix * viewMatrix * vec4(P,1.);
}`

export const terrainFragment = geometry + /* glsl */ `
varying vec2 grid;
varying vec3 P;
uniform float contours, streams, mist, dist, detail;
uniform vec3 sun;
uniform vec2 screen;
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx)*.1031);
  p3 += dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
vec3 normalAt(float r){
  vec2 dx = vec2(texel.x*r,0.), dy = vec2(0.,texel.y*r);
  vec2 d = vec2(heightAt(grid-dx)-heightAt(grid+dx),heightAt(grid-dy)-heightAt(grid+dy));
  d /= (2.*texel*extent*r);
  return normalize(vec3(d.x,1.,d.y));
}
float band(float x) {
  float w = max(fwidth(x),.001);
  return (1.-smoothstep(.0,w*1.2,abs(fract(x-.5)-.5)))*(1.-smoothstep(.35,1.1,w));
}
void main(){
  vec4 g=texture2D(atlas,grid);
  vec3 V = normalize(cameraPosition-P);
  float dst = distance(P,cameraPosition);
  vec3 large = normalAt(4.7);
  vec3 n = normalize(mix(normalAt(1.2),large,.23));
  float ridge = pow(1.-clamp(dot(n,V),0.,1.),2.);
  float sky = smoothstep(-.44,.96,dot(n,sun));
  float slope = 1.-n.y;
  float illum = pow(max(dot(large,sun),0.),2.);
  float d = readElevation(g);
  float alt = clamp((d-baseline)/1300.+.4,0.,1.);
  vec3 base = mix(vec3(.013,.039,.087),vec3(.038,.164,.274),sky);
  base += vec3(.026,.11,.172)*(illum+.5*alt);
  base += vec3(.12,.36,.48)*ridge*(.28+.85*sky);
  base += vec3(.0,.025,.07)*slope;
  float gridSize = mix(40.,100.,isState);
  float line = band(d / gridSize);
  base += contours*vec3(.07,.176,.22)*line*(.28+.7*sky);
  // Leitos de água observada e drenagem calculada usam a mesma escala do terreno.
  float strength = g.b;
  vec2 dp = texel*1.9;
  float halo = texture2D(atlas,grid+vec2(dp.x,0.)).b + texture2D(atlas,grid-vec2(dp.x,0.)).b;
  halo += texture2D(atlas,grid+vec2(0.,dp.y)).b+texture2D(atlas,grid-vec2(0.,dp.y)).b;
  halo *= .25;
  float wet = smoothstep(.895,.99,strength);
  float lake = .4+.38*pow(1.-max(0.,V.y),2.)+.18*hash(floor(P.xz*vec2(9.,34.)));
  float river = mix(pow(strength, .84),lake,wet);
  float sharp = smoothstep(.23,.82,strength)*(1.-wet*.78);
  vec3 neon=river*vec3(.12,.63,.78)+sharp*vec3(.48,.35,.31)+halo*vec3(.03,.16,.23);
  base += streams*neon*mix(.9,.38,isState);
  base *= .976+.048*hash(floor(grid/texel*2.));
  vec2 edge = smoothstep(vec2(.0), vec2(.15),min(grid,1.-grid));
  float perimeter = min(edge.x,edge.y);
  float rim = 1.-smoothstep(.055,.19,abs(g.a-.5));
  if(isState>.5) {
    base *= .14+.86*smoothstep(.31,.63,g.a);
    base += vec3(.27,.78,.95)*rim*.88;
  }
  // A névoa suaviza o horizonte, sem esconder a mudança de escala vertical.
  float ground = clamp((dst/dist-.28)*.60,0.,1.);
  float lowland = exp(-max(0.,P.y+3.)*.17);
  float f = mist*ground*ground*(.64+lowland*.47);
  vec3 haze = mix(vec3(.075,.23,.39),vec3(.225,.504,.704),clamp(illum+sky*.35,0.,1.));
  float skyline = .5+.5*max(0.,dot(V,vec3(.34,.01,.78)));
  base = mix(base,haze*skyline,1.02*f*(1.-isState*.87));
  float border = mix(smoothstep(0.,.55,perimeter),1.,isState);
  float fade = isState>.5 ? smoothstep(.03,.48,g.a) : border;
  vec2 st=gl_FragCoord.xy/screen;
  vec3 horizon=vec3(.0157,.0706,.149);
  float cut = 1.-smoothstep(1.45,2.95,dst/max(dist,95.));
  base=mix(horizon,base,fade*mix(cut,1.,isState));
  gl_FragColor=vec4(base,1.);
}`

export const starVertex=geometry+/* glsl */ `
attribute vec4 datum;
uniform float heat, clockTime, dist, pix, minN, density;
varying float gain;
varying float pulse;
void main(){
  vec3 p = world(datum.xy);
  p.y += .46;
  vec4 mv=viewMatrix*vec4(p,1.);
  float factor=clamp(dist/max(1.,-mv.z),.1,2.1);
  float phase = .83+.17*sin(clockTime*1.6+datum.w*63.);
  float size = pow(datum.z,.32);
  float value = step(minN,datum.z);
  gain = heat*phase*value*clamp(.48+.52*factor,.33,1.29);
  gain *= mix(1.28,.51,isState)*borderWeight(datum.xy);
  pulse = clamp((size-1.)*1.1+.3,.2,1.);
  gl_PointSize = pix*(23.+8.2*size)*factor*mix(1.,.30,isState)*density;
  gl_Position = projectionMatrix*mv;
}`
export const starFragment=/* glsl */ `
varying float gain;
varying float pulse;
void main(){
  vec2 d=gl_PointCoord-.5;
  float r=length(d);
  if(r>.5)discard;
  float core=exp(-r*r*710.);
  float mid=exp(-r*16.)*.68;
  float soft=pow(max(0.,1.-r*2.),2.)*.18;
  float rays=exp(-abs(d.x)*230.-abs(d.y)*10.) + exp(-abs(d.y)*255.-abs(d.x)*15.);
  vec3 tint = vec3(.03,.74,.94)*(soft+mid) + vec3(.26,1.,1.)*mid*.62;
  tint+=vec3(1.,1.,1.)*core+vec3(.52,.86,1.)*rays*pulse*.54;
  gl_FragColor=vec4(tint*gain,1.);
}`

export const rayVertex=geometry+/* glsl */ `
attribute vec4 datum;
uniform float clockTime, heat, dist, minN, rayScale, density;
varying vec2 at;
varying float opacity;
varying float lengthRatio;
void main(){
  vec3 p=world(datum.xy);
  p.y+=.20;
  float n=datum.z;
  float weight=log2(1.+n);
  float phase=.85+.15*sin(clockTime*1.6+datum.w*63.);
  float rarity=pow(datum.w,5.);
  float size=mix(.40+.47*weight+4.4*rarity,.59+weight*.24+1.25*rarity,isState);
  float h=rayScale*(.48+size*1.85)*(.97+.03*phase);
  float w=(.85+.23*size)*pow(clamp(dist/135.,.33,2.),.52)*density;
  vec4 mv=viewMatrix*vec4(p,1.);
  float nearFactor=clamp(dist/max(-mv.z,1.),.3,1.35);
  opacity=heat*step(minN,n)*phase*min(1.,.52+size*.28)*nearFactor;
  opacity*=mix(1.28,.55,isState)*borderWeight(datum.xy);
  vec3 Right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  at=vec2(position.x*2.,position.y+.5);
  p+=Right*at.x*w;
  p.y+=h*at.y;
  lengthRatio=h/max(.1,w);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
export const rayFragment=/* glsl */ `
varying vec2 at;
varying float opacity;
varying float lengthRatio;
void main(){
  float x=abs(at.x);
  float y=clamp(at.y,0.,1.);
  float mask=pow(1.-y,1.52);
  float cone=exp(-x*(5.+y*6.));
  float core=1.-smoothstep(.014,.055+max(.028,fwidth(x)*.6),x);
  float tip=exp(-length(vec2(x,(y-.69)*lengthRatio)) * 20.);
  float foot=exp(-y*14.)*exp(-x*4.);
  vec3 color=vec3(.03,.68,.98)*cone*mask*.78 + vec3(.72,1.,1.)*core*mask*.90;
  color+=vec3(.4,1.,1.)*foot*.57+vec3(.43,.85,1.)*tip*.35;
  gl_FragColor=vec4(color*opacity,1.);
}`

// Halos em duas escalas de tela. A cor dos dados permanece no primeiro passe.
export const fullscreenVertex=/* glsl */ `
varying vec2 st;
void main(){st=uv;gl_Position=vec4(position.xy*2.,0.,1.);}
`
export const blurFragment=/* glsl */ `
varying vec2 st;
uniform sampler2D image;
uniform vec2 delta;
uniform float first;
vec3 take(vec2 at){
 vec3 c=texture2D(image,at).rgb;
 return c*mix(1.,smoothstep(.28,.82,c.g),first);
}
void main(){
 vec3 b=take(st)*.227027;
 b+=(take(st+delta*1.384615)+take(st-delta*1.384615))*.316216;
 b+=(take(st+delta*3.230769)+take(st-delta*3.230769))*.070270;
 gl_FragColor=vec4(b,1.);
}
`
export const composeFragment=/* glsl */ `
varying vec2 st;
uniform sampler2D image, glow, halo;
uniform float strength;
void main(){
 vec3 base=texture2D(image,st).rgb;
 vec3 bright=texture2D(glow,st).rgb;
 vec3 haze=texture2D(halo,st).rgb;
 vec3 flare=(bright*.68+haze*.83)*vec3(.64,1.2,1.09);
 vec3 c=base+(1.-base)*flare*strength;
 c+=vec3(.035,.056,.056)*smoothstep(.16,.60,c.g);
 gl_FragColor=vec4(c,1.);
}
`
