// A posição desenhada é o centro da célula publicada, nunca um imóvel.
export function decode(meta, buf) {
  const {w, h, cols, rows} = meta
  const n = w*h
  if (buf.byteLength !== 4*n + 2*cols*rows) throw new Error('Tamanho de grade incorreto')
  const bytes = new Uint8Array(buf)
  const input = new DataView(buf)
  const pixels = new Uint8Array(n*4)
  const dem = new Uint16Array(n)
  const counts = new Uint16Array(cols*rows)
  let z = 0
  for (let i = 0; i < n; i++) {
    if (i % w === 0) z = 0
    z = (z + input.getUint16(i*2, true)) & 65535
    if (z > 6000) throw new Error('Cota fora do intervalo esperado em SP')
    dem[i] = z
    pixels[4*i] = z >> 8
    pixels[4*i+1] = z & 255
    pixels[4*i+2] = bytes[n*2+i]
    pixels[4*i+3] = bytes[n*3+i]
  }
  let sum = 0, cells = 0
  for (let i = 0; i < counts.length; i++) {
    const count = input.getUint16(4*n+2*i, true)
    sum += count
    cells += count > 0 ? 1 : 0
    counts[i] = count
  }
  if (sum !== meta.total || cells !== meta.cells) throw new Error('Contagem incompatível')
  return {meta, pixels, dem, counts}
}

export async function unpack(meta, b64) {
  const compressed = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0))
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))
  return decode(meta, await new Response(stream).arrayBuffer())
}

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const lerp = (a, b, t) => a+(b-a)*t
export const formatNumber = n => n.toLocaleString('pt-BR')
export function lonLat({x0,y0,step,w,h}, u, v) {
  const r = 6378137
  const x = (x0+u*w*step)/r, y = (y0-v*h*step)/r
  return [x*180/Math.PI, Math.atan(Math.sinh(y))*180/Math.PI]
}
export function elevation({meta,dem}, u, v) {
  const {w,h} = meta
  const x = clamp(u*w-.5,0,w-1.001), y = clamp(v*h-.5,0,h-1.001)
  const i = Math.floor(x), j = Math.floor(y), p=j*w+i
  return lerp(lerp(dem[p],dem[p+1],x-i), lerp(dem[p+w],dem[p+w+1],x-i), y-j)
}
export function lamps(data, multiple=1) {
  const {meta,counts} = data
  const {w,h,cols,rows,block} = meta
  if(!Number.isInteger(multiple) || multiple<1) throw new Error('Divisor inválido')
  const list = []
  for(let y=0;y<rows;y+=multiple) {
    for(let x=0;x<cols;x+=multiple) {
      let n=0
      for(let j=y;j<Math.min(rows,y+multiple);j++)
        for(let i=x;i<Math.min(cols,x+multiple);i++) n+=counts[j*cols+i]
      if(!n) continue
      const u=(x*block+Math.min(w,(x+multiple)*block))/(2*w)
      const v=(y*block+Math.min(h,(y+multiple)*block))/(2*h)
      list.push({u,v,n,elev:elevation(data,u,v),key:y*cols+x,size:multiple*block})
    }
  }
  return list
}
export function pointsCSV(meta, groups) {
  const lines=['ano,longitude_centro,latitude_centro,passo_mercator_m,registros']
  for(const g of groups){
    const [lon,lat] = lonLat(meta,g.u,g.v)
    lines.push([2021,lon.toFixed(5),lat.toFixed(5),g.size*meta.step,g.n].join(','))
  }
  return lines.join('\r\n')+'\r\n'
}
