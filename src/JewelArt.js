import * as THREE from 'three'
import {palettes} from './palettes.js'

// Print directions and focal points in the existing cover images. These are
// Runout compositions, never catalogue metadata or claims about an edition.
const editions={
  'be95':['portrait','#fbfaf6','#191718',.48,.49,.43],
  '9510':['foil','#17202a','#e3ebee',.52,.58,.73],
  '6ec1':['type','#161517','#e9e8df'],
  '020b':['band','#171315','#efb83f',.28,.43,.56],
  f9ac:['bleed','#ffcf71','#342218',.51,.57,.86],
  d125:['portrait','#f2dfbf','#503432',.47,.41,.54],
  '24a2':['portrait','#3b211c','#ffdda2',.48,.52,.49],
  '9d87':['band','#063e37','#ffe099',.48,.60,.56],
  '0c61':['bleed','#f8e8db','#134d4b',.81,.36,.36],
  d0fd:['foil','#121313','#f5f5e9',.58,.44,.76],
  ca34:['portrait','#d1dfe2','#133555',.42,.36,.56],
  '7f7f':['portrait','#392e42','#ffeed1',.31,.47,.54],
  '6e20':['band','#251e1a','#efdda1',.55,.47,.7],
  '28cf':['bleed','#0c1014','#e8e3cd',.52,.50,.94],
  '4733':['band','#161613','#ea6883',.6,.47,.58],
  '04ee':['bleed','#1c2021','#fad587',.49,.57,.84],
  '1ff2':['foil','#30201d','#f0d7ae',.69,.52,.59],
  '73e6':['foil','#1a1718','#fefafa',.54,.32,.53],
  '8594':['portrait','#b70e28','#ffe3ac',.47,.47,.4],
  bfe9:['band','#10140f','#b3e159',.49,.44,.77]
}
const serif='italic bold',sans='bold'
function paint(c,a,side,image){
  const p=palettes[a.id]||{primary:'#302922',accent:'#f4ecd9'}
  const [mode,paper,ink,fx=.5,fy=.5,crop=.68]=editions[a.id]||['band',p.primary,p.accent]
  const box=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
  const type=(s,x,y,size,width,color,font=sans,align='center')=>{
    c.textAlign=align
    c.textBaseline='middle'
    c.fillStyle=color
    const face=font===serif?'Georgia, serif':'Helvetica, Arial, sans-serif'
    c.font=font+' '+size+'px '+face
    const fit=Math.min(1,width/Math.max(1,c.measureText(s).width))
    c.font=font+' '+size*fit+'px '+face
    c.fillText(s,x,y)
  }
  function photo(x,y,w,h,k=crop,u=fx,v=fy){
    if(!image)return
    const scale=k*Math.min(image.width/w,image.height/h)
    const sw=w*scale,sh=h*scale
    const left=Math.max(0,Math.min(image.width-sw,image.width*u-sw/2))
    const top=Math.max(0,Math.min(image.height-sh,image.height*v-sh/2))
    c.drawImage(image,left,top,sw,sh,x,y,w,h)
  }
  const artist=a.artist.toUpperCase(),title=a.title
  const year=String(a.year||'')
  // Use two different chord lengths on the lower half of the disc. A
  // single scaled line becomes too small for long titles at room scale.
  function caption(label,x,y,w,size,color,font=sans){
    if(label.length<=w/11||!label.includes(' '))return type(label,x,y,size,w,color,font)
    const spaces=Array.from(label.matchAll(/ /g),m=>m.index)
    const diff=i=>Math.abs(i-label.length*.54)
    const split=spaces.reduce((a,b)=>diff(a)<diff(b)?a:b)
    const upper=label.slice(0,split),lower=label.slice(split+1)
    type(upper,x,377,25,x===256?w+20:w+12,color,font)
    type(lower,x,405,25,w-18,color,font)
  }
  c.clearRect(0,0,512,512)
  box(paper,0,0,512,512)
  if(side==='spine'){
    type(artist,12,16,16,193,ink,sans,'left')
    type(title,500,16,19,272,ink,sans,'right')
  }else if(side==='inside'){
    const simple=mode==='type'
    // Quiet reverse page, using a second crop, separate from the front.
    if(a.id==='0c61')photo(0,0,512,310,.38,.81,.33)
    else if(a.id==='f9ac')photo(0,0,512,310,.38,.19,.506)
    else if(!simple)photo(0,0,512,310,mode==='portrait'?crop:.76,fx,fy)
    else type(a.artist.toUpperCase().split('').join('  '),256,158,40,389,ink,'normal')
    box(ink,34,347,444,1.3)
    type(title,34,395,52,441,ink,mode==='portrait'||mode==='bleed'?serif:sans,'left')
    type(artist,36,456,17,345,ink,sans,'left')
    type(year,478,456,17,68,ink,sans,'right')
    const edge=c.createLinearGradient(512,0,485,0)
    edge.addColorStop(0,'#21130650');edge.addColorStop(1,'#21130600')
    box(edge,485,0,27,512)
    for(const x of [69,443])for(const y of [0,512]){
      c.save()
      c.shadowBlur=3
      c.shadowColor='#27160458'
      box('#2716041a',x-24,y?y-14:y,48,14)
      c.restore()
    }
  }else if(mode==='type'){
    type(artist.split('').join('  '),256,108,38,270,ink,'normal')
    type(title.toUpperCase().split('').join(' '),256,389,28,350,ink,'normal')
    type(year,256,427,14,76,ink,'normal')
  }else if(mode==='bleed'){
    if(a.id==='28cf'){
      box('#090909',0,0,512,512)
      photo(0,-82,512,512)
    }else photo(0,0,512,512)
    const fade=c.createLinearGradient(0,314,0,466)
    fade.addColorStop(0,'#0d080200');fade.addColorStop(1,'#0d0802ee')
    box(fade,0,314,512,198)
    type(title,256,391,51,338,'#fff3d6',serif)
    type(artist,256,433,15,272,'#ffedc6')
  }else if(mode==='portrait'){
    // A portrait sits to the left of the clear hub. Never cut through a face.
    const white=a.id==='be95'
    if(white)photo(17,170,158,172)
    else if(a.id==='d125')photo(0,0,171,512,.84,fx,fy)
    else photo(0,135,171,242,crop,fx,fy)
    type(artist,white?256:299,108,24,white?333:234,ink)
    type(year,395,256,19,88,ink)
    caption(title,white?256:299,401,white?336:226,45,white?'#ae1e22':ink,serif)
  }else{
    if(mode==='foil')c.clearRect(0,0,512,512)
    photo(0,151,512,210)
    type(artist,256,105,34,318,mode==='foil'?paper:ink)
    caption(title.toUpperCase(),256,405,324,39,mode==='foil'?paper:ink)
    if(mode==='foil')box('#bf3723',238,129,36,5)
  }
}

// Lazy and bounded by the local catalogue. A cold cover may finish loading
// after construction. Its loader already wakes the room on completion.
export function jewelPrint(kit,a,side){
  if(!a)return kit.get('jewel:primer',()=>new THREE.Texture())
  return kit.get('jewel:'+side+':'+a.id,()=>{
    const canvas=typeof document!=='undefined'&&document.createElement('canvas')
    if(!canvas?.getContext)return new THREE.Texture()
    canvas.width=side==='inside'?384:512
    canvas.height=side==='spine'?32:canvas.width
    const c=canvas.getContext('2d')
    if(!c?.measureText||!c.drawImage)return new THREE.Texture()
    c.scale(canvas.width/512,canvas.width/512)
    const map=new THREE.CanvasTexture(canvas)
    map.colorSpace=THREE.SRGBColorSpace
    map.anisotropy=4
    const cover=kit.texture(a.id)
    let ready=false
    map.userData.refresh=()=>{
      if(ready||!cover.image?.width)return
      paint(c,a,side,cover.image)
      map.needsUpdate=true
      ready=true
    }
    if(side==='spine'||!cover.image?.width){
      paint(c,a,side,null)
      ready=side==='spine'
    }
    map.userData.refresh()
    return map
  })
}
