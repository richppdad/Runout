import {trayShade,placeShadow,jewelShadow} from './JewelShadow.js'
import {jewelPrint} from './JewelArt.js'
import {clearResin,labelDisc,inserts} from './JewelFinish.js'
import * as THREE from 'three'
import {pivot,hingeZ,cdX,cdZ,annulus,backShell,lidShell,lightTray,lightShell,spine,tray,rosette} from './JewelGeometry.js'

function part(kit,parent,name,make,material,x=0,y=0,z=0){
  return kit.mesh(parent,kit.get('jewel:'+name,make),material,x,y,z,1,1,1)
}

// Compile the few CD programs off the interaction path. No cover fetch,
// canvas artwork, render pass or visible proxy is needed for this.
export function prepareJewel(kit,renderer,camera,overlay){
  if(!renderer.compile||kit.cache.has('jewel:metal'))return
  const proxy=kit.group()
  buildJewel(kit,proxy,null,true)
  jewelShadow(kit,proxy)
  renderer.compile(proxy,camera,overlay)
}

// Queue canvas uploads before the first moving frame instead of switching
// between texture upload and drawing for each layer during that frame.
export function uploadPrints(kit,renderer,album){
  if(!renderer.initTexture)return
  for(const side of ['spine','inside','label']){
    if(side==='label'&&album.discArtwork?.isTexture)continue
    const texture=jewelPrint(kit,album,side)
    if(texture.isCanvasTexture)renderer.initTexture(texture)
  }
}

export function buildJewel(kit,g,a,detail){
  const dark=kit.get('jewel:graphite',()=>new THREE.MeshPhongMaterial({
    color:0x353535,vertexColors:true,specular:0x30302f,shininess:54
  }))
  const plastic=clearResin(kit)
  const cover=a?kit.print(a.id,true):kit.get('jewel:front',()=>
    new THREE.MeshBasicMaterial({map:jewelPrint(kit,null)}))
  if(!detail){
    part(kit,g,'closed-deck',lightTray,dark)
    kit.plane(g,cover,6.5,0,4.16,120.5,120.5)
    part(kit,g,'closed-shell',lightShell,plastic)
    return
  }
  const lid=kit.group(g,pivot,0,hingeZ)
  g.userData.lid=lid
  const back=part(kit,g,'rear',backShell,plastic)
  const shell=part(kit,lid,'lid',lidShell,plastic)
  const deck=part(kit,g,'deck',tray,dark)
  part(kit,g,'ribs',spine,dark)
  const pin=kit.get('jewel:pin',()=>new THREE.CylinderGeometry(1.18,1.18,1.64,16))
  for(const s of [-1,1])kit.mesh(lid,pin,plastic,0,61.65*s,0,1,1,1)
  const paper=kit.paint(0xe2d7c4)
  kit.box(lid,paper,72,0,3.64,120.6,120.6,1.04)
  kit.plane(lid,cover,72,0,4.2,120.6,120.6)
  const inside=inserts(kit,g,lid,a)
  kit.box(g,paper,0,0,-4.05,139.4,121.5,.42)
  const hubFinish=kit.get('jewel:hub-satin',()=>new THREE.MeshPhongMaterial({
    color:0x444342,vertexColors:true,specular:0x57534f,shininess:35
  }))
  const hub=part(kit,g,'hub',rosette,hubFinish,cdX)
  part(kit,g,'collar',()=>annulus([[10,-1.39],[10,-.4],[8,-.4],[8,-1.39]],56),dark,cdX)
  const disc=kit.group(g,cdX,0,cdZ)
  labelDisc(kit,disc,a)
  part(kit,disc,'bore',()=>annulus([[17,.6],[7.66,.6],[7.5,.42],[7.5,-.48],[7.62,-.6],[17,-.6]],80),clearResin(kit,true))
  part(kit,disc,'rim',()=>annulus([[59.35,-.6],[59.9,-.6],[60,-.43],[60,.43],[59.9,.6],[59.35,.6]],144),plastic)
  part(kit,disc,'stack-ring',()=>annulus([[15.7,.6],[15.8,.71],[16.1,.71],[16.2,.6]],96),plastic)
  trayShade(kit,g,lid,disc)
  g.userData.jewel={back,shell,deck,disc,lid,hub,inside}
}

const limit=x=>Math.min(1,Math.max(-1,x))
const ease=x=>{
  const t=Math.max(0,Math.min(1,x))
  return t*t*(3-2*t)
}
const arc=161*Math.PI/180

export function poseJewel(g,open,x,y){
  g.userData.lid.rotation.y=-open*arc
  g.rotation.set(.026+.103*y,-.035+.136*x,-.012*x,'YXZ')
}

// Intersect the orthographic pointer ray with both physical rectangles.
// Preserve a single continuous coordinate system across the moving hinge.
export function jewelTarget(g,x,y){
  g.updateMatrix()
  const {lid}=g.userData
  lid.updateMatrix()
  const leaf=new THREE.Matrix4().multiplyMatrices(g.matrix,lid.matrix)
  function hit({elements:m},center,w,z){
    const det=m[0]*m[5]-m[4]*m[1]
    if(Math.abs(det)<.0001)return false
    const px=x-m[12]-m[8]*z,py=y-m[13]-m[9]*z
    return Math.abs((px*m[5]-py*m[4])/det-center)<=w&&
      Math.abs((py*m[0]-px*m[1])/det)<=62.5
  }
  if(!hit(g.matrix,0,71,1)&&!hit(leaf,72,64.4,4))return
  const l=leaf.elements
  const left=Math.min(g.position.x-g.matrix.elements[0]*71,l[12]+136.4*l[0]+4*l[8])
  const right=g.position.x+g.matrix.elements[0]*71
  return {x:limit(2*(x-left)/(right-left)-1),y:limit((y-g.position.y)/(62.5*g.scale.y))}
}

export function revealJewel(f,elapsed,scale,cx){
  const lift=ease(elapsed/285),open=ease((elapsed-170)/480)
  const shift=ease((elapsed-305)/345)
  f.g.scale.setScalar(scale*(.38+.62*lift))
  f.g.position.set(f.x.x*(1-lift)+cx*lift+55*scale*shift,f.y.x*(1-lift),0)
  poseJewel(f.g,open,f.tilt.x,f.up.x)
}

export function withdrawJewel(f){
  const {g,cast}=f
  const origin=g.position.clone(),scale=g.scale.x
  const open=-g.userData.lid.rotation.y/arc
  const endX=origin.x-55*scale*ease((f.t*650-305)/345)
  return t=>{
    const fold=1-ease(t/.78),retract=ease((t-.43)/.57)
    poseJewel(g,open*fold,f.tilt.x*fold,f.up.x*fold)
    g.position.set((endX+(origin.x-endX)*fold)*(1-retract)+f.x.x*retract,
      origin.y*(1-retract)+f.y.x*retract,0)
    g.scale.setScalar(scale*(1-.99*retract))
    placeShadow(g,cast)
  }
}
