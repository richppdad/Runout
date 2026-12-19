import * as T from 'three'
import {palettes} from './palettes.js'

function rounded(w,h,r,y=0){
  const a=w/2,b=y+h/2,c=y-h/2,s=new T.Shape()
  s.moveTo(-a+r,b)
  s.lineTo(a-r,b);s.quadraticCurveTo(a,b,a,b-r)
  s.lineTo(a,c+r);s.quadraticCurveTo(a,c,a-r,c)
  s.lineTo(-a+r,c);s.quadraticCurveTo(-a,c,-a,c+r)
  s.lineTo(-a,b-r);s.quadraticCurveTo(-a,b,-a+r,b)
  return s
}
function circle(x,y,r){
  const p=new T.Path()
  p.absarc(x,y,r,0,2*Math.PI)
  return p
}
function face(name){
  if(name==='foot'){
    const shape=new T.Shape()
    shape.moveTo(-33.2,-30.95);shape.lineTo(-30.8,-18.8)
    shape.quadraticCurveTo(-30.6,-17.9,-29.7,-17.9);shape.lineTo(29.7,-17.9)
    shape.quadraticCurveTo(30.6,-17.9,30.8,-18.8);shape.lineTo(33.2,-30.95)
    shape.lineTo(6.8,-30.95);shape.lineTo(6.8,-26.76)
    shape.lineTo(-6.8,-26.76);shape.lineTo(-6.8,-30.95)
    shape.closePath()
    for(const sign of [-1,1]){
      shape.holes.push(circle(23.7*sign,-27.9,2.31))
      const hole=rounded(4.5,4.4,.9,-26.3)
      // Offset every control point, including the quadratic corners.
      for(const curve of hole.curves)for(const p of ['v0','v1','v2'])if(curve[p])curve[p].x+=14*sign
      shape.holes.push(hole)
    }
    return shape
  }
  if(name==='back')return rounded(99.1,62,2.45)
  if(name==='border'){
    const s=rounded(99.35,62.15,2.48)
    s.holes.push(rounded(92.4,40.8,2.9,7.05))
    return s
  }
  if(name==='panel'){
    const s=rounded(91.8,40.2,2.65,7.05)
    s.holes.push(rounded(59.9,15.9,7.94,1.6))
    return s
  }
  const s=rounded(59.3,15.3,7.64,1.6)
  if(name==='window'){
    for(const sign of [-1,1])s.holes.push(circle(sign*21.7,1.6,6.37))
    s.holes.push(rounded(29.3,13.3,.55,1.6))
  }
  return s
}

function lettering(kit,album,ink){
  return kit.get('foil:'+album.id,()=>{
    const canvas=document.createElement('canvas')
    canvas.width=2048;canvas.height=244
    const c=canvas.getContext('2d')
    c.fillStyle=ink
    c.font='100px Georgia, serif';c.fillText(album.title,10,104,1790)
    c.font='italic 81px Georgia, serif';c.fillText(album.artist,10,205,1740)
    c.font='103px Georgia, serif';c.fillText('A',1935,111)
    const t=new T.CanvasTexture(canvas)
    t.colorSpace=T.SRGBColorSpace;t.anisotropy=4
    kit.cache.set('foilMap:'+album.id,t)
    return new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false})
  })
}

function plastic(kit,color){
  return kit.get('shell:'+color,()=>{
    const mat=new T.MeshStandardMaterial({color,metalness:.015,roughness:.51})
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 mold, moldNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmold=position; moldNormal=normal;')
      shader.fragmentShader='varying vec3 mold, moldNormal;\n'+shader.fragmentShader.replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        vec2 p=floor(mold.xy*6.0);
        float fleck=fract(52.982*fract(dot(p,vec2(.06711,.005837))));
        diffuseColor.rgb *= (.78+.20*(fleck-.5)+.16*sin(mold.y*.080)+.048*sin(mold.x*.067)) * vec3(.99,.80,.92);
        // The lip catches the key light. Keep the recessed panel slightly shaded.
        float bevel = 1.0-abs(moldNormal.z);
        diffuseColor.rgb += vec3(.31,.225,.17)*max(normal.y,0.0)*bevel;
        float rim = length(vec2(max(abs(mold.x)-21.8,0.0),mold.y-1.6))-8.;
        diffuseColor.rgb *= 1.0-.34*exp(-abs(rim)*1.26);
      `)
    }
    return mat
  })
}

// Millimetres. The shell, window and bevels are shared, only foil and tint
// depend on the release. The tabletop version omits the small machining.
export function buildTape(kit,g,album,detail){
  const {primary,secondary,accent}=palettes[album.id]||{primary:'#343435',secondary:'#272120',accent:'#ffe3ad'}
  const shell=plastic(kit,primary)
  const lip=kit.paint(new T.Color(primary).multiplyScalar(.48).getHex(),.12)
  const dark=kit.paint(0x100d0d,.05),brass=kit.paint(0xb08a54,.48),metal=kit.paint(0x735e46,.32)
  const second=kit.paint(new T.Color(secondary).multiplyScalar(.23).getHex(),.24)
  const part=(name,m,z,depth,bevel)=>{
    const geo=kit.get('mold:'+name+':'+detail,()=>new T.ExtrudeGeometry(face(name),{
      depth,steps:1,curveSegments:detail?9:3,bevelEnabled:!!bevel,bevelSize:bevel,
      bevelThickness:bevel,bevelSegments:detail?4:1
    }))
    return kit.mesh(g,geo,m,0,0,z,1,1,1)
  }
  part('back',shell,-5.34,6.52,.6)
  part('border',shell,1.86,2.68,.47)
  part('panel',shell,1.96,2.31,.18)
  part('inlay',dark,1.89,.14,0)
  part('window',lip,2.19,1.58,.21)
  part('foot',shell,4.52,1.12,.39)
  kit.plane(g,lettering(kit,album,accent),0,19.36,4.65,82,9.77)
  const y=1.6
  for(const sign of [-1,1]){
    const x=21.7*sign
    kit.ring(g,metal,x,y,3.89,6.08,.85)
    kit.ring(g,brass,x,y,3.92,5.31,.948)
    if(!detail)continue
    kit.ring(g,second,x,y,3.22,5.12,.82)
    kit.ring(g,brass,x,y,3.91,6.18,.975)
    for(let i=0;i<6;i++){
      const tooth=kit.group(g,x,y,3.33)
      tooth.rotation.z=i*Math.PI/3+.2*sign
      kit.box(tooth,brass,0,4.72,0,1.28,1.98,.87)
      kit.box(tooth,metal,0,3.95,.47,1.28,.55,.14)
    }
    // Narrow arcs of tape seen through the recessed central slot.
    for(let i=0;i<15;i++){
      const radius=7.1+i*.31+(sign<0?1.2:0)
      const geo=kit.get('wind:'+i+':'+sign,()=>new T.RingGeometry(radius,radius+.26,32,1,(sign<0?0:Math.PI)-.55,1.1))
      kit.mesh(g,geo,i%4?kit.paint(0x241c18,.12):kit.paint(0x30251f,.24),x,y,2.18,1,1,1)
    }
    kit.box(g,dark,sign*14,-26.3,5.06,4.45,4.32,.062)
    kit.ring(g,dark,sign*23.7,-27.9,5.09,2.26)
    kit.box(g,lip,0,y+sign*6.42,3.34,29.1,.28,.56)
  }
  kit.box(g,dark,0,-29.1,5.1,13.46,4.55,.15)
  kit.box(g,kit.paint(0x493329),0,-29.1,5.22,8.1,3.89,.12)
  if(detail){
    kit.plane(g,kit.paint(0x836b55,.4,.075),0,y,3.23,29,12.55)
    kit.plane(g,kit.print('glint',true,.17),0,y,3.32,29,12.55)
    for(const [x,y,z] of [[-46.7,28,5],[46.7,28,5],[-46.7,-28,5],[46.7,-28,5],[0,-20.9,6.05]]){
      kit.ring(g,lip,x,y,z+.02,2.18)
      kit.ring(g,dark,x,y,z+.046,1.86)
      kit.wheel(g,metal,x,y,z+.08,1.39,.16,24)
      kit.ring(g,brass,x,y,z+.18,1.38,.93,24)
      for(const t of [0,Math.PI/2])kit.box(g,dark,x,y,z+.2,1.91,.38,.055).rotation.z=t+x*.035+y*.071
    }
  }
}
