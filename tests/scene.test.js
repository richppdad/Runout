import {rack} from '../src/Dimensions.js'
import {planFan} from '../src/Fan.js'
import {sample} from './fixtures.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {width,formats,fresh,sizes,pitch,layout} from '../src/collection.js'
import {albums} from '../src/albums.js'
import {Workshop} from '../src/Models.js'
import {RoomView,pose,hit,camera,rest} from '../src/Scene.js'
function kit(){return new Workshop(()=>{},()=>new THREE.Texture())}
const bounds=o=>new THREE.Box3().setFromObject(o)
for(const f of formats)test(f+' geometry and inspection',()=>{
  globalThis.document={createElement:()=>({getContext:()=>({fillText(){}})})}
  const m=kit(), item=fresh(albums[0],f)
  const model=m.media(item,true)
  const dim=bounds(model).getSize(new THREE.Vector3()).toArray()
  sizes[f].forEach((s,k)=>assert.ok(Math.abs(dim[k]-s)<1.2,f+' dimension '+k+' = '+dim[k]))
  pose(model,item,1,.35,.2)
  if(f==='LP')assert.ok(model.userData.disc.position.x>150)
  if(f==='CD')assert.ok(model.userData.lid.rotation.y<-2.5)
  if(f==='Кассета')assert.ok(model.children.length>45)
  assert.ok(Number.isFinite(bounds(model).max.x))
  m.dispose()
})
// World-space separating axes for tilted cartons. Axis-aligned bounding boxes
// overlap by design when two leaning sleeves touch along their long edge.
const corners=body=>{
 const m=body.matrixWorld
 body.updateMatrixWorld()
 return [-1,1].flatMap(y=>[-1,1].map(z=>new THREE.Vector3(0,y*157.5,z*1.5).applyMatrix4(m)))
}
function clear(a,b){
 if(Math.abs(a.position.z-b.position.z)>=315)return true
 const ca=corners(a),cb=corners(b)
 for(const pts of [ca,cb]){
   for(const q of [1,2]){
     const edge=pts[q].clone().sub(pts[0]).normalize()
     const aa=ca.map(p=>p.dot(edge)),bb=cb.map(p=>p.dot(edge))
     if(Math.max(...aa)<=Math.min(...bb)+.00001||Math.max(...bb)<=Math.min(...aa)+.00001)return true
   }
 }
 return false
}
test('shelf contact, projected hit areas and edge clearance in a 1000 LP collection',()=>{
 const m=kit(),c=camera()
 for(const [j,row] of sample(1000,'LP').entries()){
   let prev
   const slots=layout(row)
   for(const slot of slots){
     const body=m.media(slot.item)
     const {x,y,z,angle}=rest(slot)
     body.rotation.set(0,-Math.PI/2,angle,'ZXY')
     body.scale.y=slot.h/315
     body.position.set(x,y,z)
     const b=bounds(body)
     assert.ok(b.min.x>=-width/2&&b.max.x<=width/2)
     assert.ok(b.min.y>=0&&b.min.y<.04&&b.max.y<318)
     assert.ok(b.min.z>-364&&b.max.z<0)
     if(prev)assert.ok(clear(prev,body),'overlap '+slot.index)
     else assert.ok(b.min.x< -width/2+1)
     prev=body
     const pt=new THREE.Vector3(x,y-pitch*(j%3),z+slot.d/2).project(c)
     const area=hit(slot,j%3,slots)
     assert.ok(Math.abs(area.top+area.height/2-(1-pt.y)*50)<.001)
   }
 }
 m.dispose()
})
test('only one pair and its tabletop resident and cache reused on page switch',()=>{
  const m=kit(), rows=sample(1000)
  const v={removeItem:RoomView.prototype.removeItem,models:m,scene:new THREE.Scene(),items:new Map(),wake(){}}
  const n=v.scene.children.length
  for(let page=0;page<rows.length/3;page++){
    RoomView.prototype.populate.call(v,rows,page,null,null)
    const visible=rows[3*page].length+rows[3*page+1].length+Math.min(rows[3*page+2].length,30)
    assert.equal(v.items.size,visible)
    assert.equal(v.scene.children.length,n+2*visible+[...v.items.values()].filter(i=>i.face&&!i.small).length)
  }
  const size=m.cache.size
  RoomView.prototype.populate.call(v,rows,0,null,null)
  assert.equal(size,m.cache.size)
  m.dispose()
})
test('animated insertion maintains clearance from the frame and adjacent media',()=>{
  const m=kit(),scene=new THREE.Scene(),rows=sample(12)
  const v=Object.create(RoomView.prototype)
  Object.assign(v,{models:m,scene,items:new Map(),wake(){},time:0,camera:camera(),renderer:{clear(){},render(){}}})
  const item=rows[0][2], before=rows.map(r=>r.filter(i=>i!==item))
  v.populate(before,0,null,null)
  v.draw(0)
  v.populate(rows,0,null,item.uid)
  for(let ms=1;ms<800;ms+=12){
    v.draw(ms)
    const b=bounds(v.items.get(item.uid).body)
    assert.ok(b.max.y<318&&b.min.y>=0&&b.min.z>-364)
    for(const [id,n] of v.items){
      if(id!==item.uid)assert.ok(clear(n.body,v.items.get(item.uid).body))
    }
  }
  m.dispose()
})

test('front cover has no initial jump, moving edges or changing vertical position',()=>{
 const v=Object.assign(Object.create(RoomView.prototype),{models:kit(),scene:new THREE.Scene(),items:new Map(),wake(){},time:0,camera:camera(),renderer:{clear(){},render(){}}})
 const a={...fresh(albums[1]),face:true}
 v.populate([[a],[],[]],0,null,null);v.draw(1)
 const g=v.items.get(a.uid).body
 const initial=g.position.clone()
 v.highlight(a.uid)
 v.draw(5000)
 assert.ok(g.position.z-initial.z<1)
 for(let ms=5016;ms<6000;ms+=16)v.draw(ms)
 assert.equal(initial.y,g.position.y)
 assert.equal(g.position.z-initial.z,9)
 v.models.dispose()
})
test('compact spine detail stays local on hover without wire supports',()=>{
 const v=Object.assign(Object.create(RoomView.prototype),{models:kit(),scene:new THREE.Scene(),items:new Map(),wake(){},time:0,camera:camera(),renderer:{clear(){},render(){}}})
 const rows=sample(100,'LP')
 v.populate(rows,0,null,null);v.draw(0)
 const nodes=[...v.items.values()]
 const visible=n=>n.body.children.filter(p=>p.visible).length
 assert.equal(visible(nodes[50]),1)
 v.highlight(rows[0][50].uid)
 v.draw(17)
 assert.ok(visible(nodes[50])>1)
 assert.equal(visible(nodes[40]),1)
 assert.ok(nodes.every(n=>!n.end&&!n.support))
 v.models.dispose()
})
test('reduced motion seats a sleeve and its neighbours in a single frame',()=>{
  const v=Object.assign(Object.create(RoomView.prototype),{models:kit(),scene:new THREE.Scene(),items:new Map(),wake(){},time:0,camera:camera(),renderer:{clear(){},render(){}}})
  const rows=sample(10),item=rows[0][1]
  v.populate(rows.map(row=>row.filter(i=>i.uid!==item.uid)),0,null,null)
  v.reduce=true
  v.populate(rows,0,null,item.uid)
  v.highlight(item.uid)
  v.wake=()=>assert.fail('Unexpected additional animation frame')
  v.draw(16)
  for(const [id,n] of v.items){
    assert.equal(n.arrival,1)
    assert.equal(n.glide,1)
    assert.equal(n.x,n.dest.x)
    assert.equal(n.body.position.z,n.dest.z+(id===item.uid?34:0))
  }
  v.models.dispose()
})

test('all thirty desk slots round-trip through the camera and keep discs on the surface',async()=>{
  const {tableRect,tableSlot,tablePoint,W,H}=await import('../src/Scene.js')
  for(const format of ['CD','Кассета']){
    const slots=layout(sample(32,format)[2])
    assert.equal(slots.length,30)
    for(const [i,s] of slots.entries()){
      const rect=tableRect(i),dst=rest(s)
      assert.equal(tableSlot(W*((rect.left+rect.width/2)/100-.5),H*(rect.top+rect.height/2)/100),i)
      const bottom=new THREE.Vector3(0,0,-s.d/2).applyAxisAngle(new THREE.Vector3(1,0,0),dst.tilt)
      bottom.add(new THREE.Vector3(dst.x,dst.y,dst.z))
      const surface=tablePoint(s.x,s.along)
      assert.ok(Math.abs(bottom.y-surface.y)<1e-5&&Math.abs(bottom.z-surface.z)<1e-5)
      for(const other of slots.slice(i+1))assert.ok(Math.abs(s.x-other.x)>s.w||Math.abs(s.along-other.along)>s.h)
    }
  }
  assert.equal(tableSlot(0,500),-1)
})

test('each matte shell uses a stable cover palette and legible foil',async()=>{
  const {palettes}=await import('../src/palettes.js')
  const luma=color=>new THREE.Vector3(...new THREE.Color(color).toArray()).dot(new THREE.Vector3(.2126,.7152,.0722))
  const colors=new Set()
  for(const a of albums){
    const {primary,accent}=palettes[a.id]
    colors.add(primary)
    const [low,high]=[primary,accent].map(luma).sort((a,b)=>a-b)
    assert.ok((high+.05)/(low+.05)>=4.5,a.title)
  }
  assert.ok(colors.size>=albums.length*.8)
})

test('both spindle bores and tape window remain clear through the molded frame',()=>{
  globalThis.document={createElement:()=>({getContext:()=>({fillText(){}})})}
  const m=kit()
  for(const detail of [true,false]){
    const body=m.media(fresh(albums[0],'Кассета'),detail)
    body.updateMatrixWorld()
    const frame=m.cache.get('mold:window:'+detail)
    const lip=body.children.find(o=>o.geometry===frame)
    assert.ok(lip)
    const solid=x=>new THREE.Raycaster(new THREE.Vector3(x,1.6,20),new THREE.Vector3(0,0,-1)).intersectObject(lip).length>0
    for(const x of [-21.7,-10,0,10,21.7])assert.equal(solid(x),false)
    for(const x of [-15,15])assert.equal(solid(x),true)
  }
  m.dispose()
})

function shadowView(){
  return Object.assign(Object.create(RoomView.prototype),{
    models:kit(),scene:new THREE.Scene(),items:new Map(),wake(){},time:0,
    camera:camera(),renderer:{clear(){},render(){}}
  })
}
for(const format of formats.slice(1))test(format+' contacts follow the desk normal in every slot without dimming neighbours',()=>{
  const v=shadowView()
  const row=Array.from({length:30},(_,slot)=>({...fresh(albums[0],format),uid:String(slot),slot}))
  v.reduce=true
  v.populate([[],[],row],0)
  v.draw(0)
  const initial=v.items.get('0').shadow.material
  for(const [id,n] of v.items){
    const rest=n.shadow.position.clone(),width=n.shadow.scale.x
    v.highlight(id)
    v.draw(16)
    const delta=n.body.position.clone().sub(n.shadow.position)
    assert.ok(n.shadow.position.distanceTo(rest)<1e-8)
    assert.ok(Math.abs(delta.length()-(sizes[format][2]/2+16-.4))<1e-8)
    assert.ok(n.shadow.scale.x>width&&n.shadow.material.opacity<initial.opacity)
    assert.equal(n.shadow.children[0].visible,false)
    assert.equal(v.items.get(id==='0'?'1':'0').shadow.material,initial)
  }
  v.highlight(null)
  v.draw(32)
  for(const n of v.items.values())assert.equal(n.shadow.material,initial)
  const shadow=v.items.get('0').shadow
  v.populate([[],[],row],0,'0')
  assert.equal(shadow.parent,null)
  v.populate([[],[],row],0)
  v.draw(48)
  assert.equal(v.items.get('0').shadow.material,initial)
  v.models.dispose()
})
test('a held neighbour stops shading a recessed fold, independent of row index',()=>{
  const v=shadowView(),row=sample(80,'LP')[0]
  v.populate([row],0)
  const fold=item=>v.items.get(item.uid).body.children.find(c=>c.userData.spine)
  const slots=layout(row)
  const i=slots.findIndex((s,j)=>j>0&&s.inset-slots[j-1].inset>3&&s.inset<=slots[j+1]?.inset)
  assert.ok(i>0)
  const edge=fold(row[i])
  assert.notEqual(edge.material,edge.userData.original)
  v.populate([row],0,row[i-1].uid)
  assert.equal(edge.material,edge.userData.original)
  v.populate([[row[i]]],0)
  assert.equal(edge.material,edge.userData.original)
  v.models.dispose()
})
test('fan contacts shrink inside the shelf before cache capture and return after cancellation',()=>{
  const v=shadowView(),row=sample(130,'LP')[0],group=layout(row).slice(-5)
  v.populate([row],0)
  v.draw(0)
  const edge=v.items.get(row.at(-1).uid),initial=edge.shadow.position.clone()
  assert.ok(v.beginFan(planFan(group,2,group[2].x,-980,980,.533),row.at(-1).uid))
  let alpha=1
  for(let t=8;t<340;t+=8){
    v.draw(t)
    const s=edge.shadow,next=s.visible?s.material.opacity:0
    assert.ok(next<=alpha&&alpha-next<.16)
    if(s.visible)assert.ok(s.position.z+s.scale.y/2<=rack.front+1e-8)
    if(v.fan.progress>=.43)for(const [,node] of v.fan.nodes)assert.ok(!node.shadow.visible)
    alpha=next
  }
  v.endFan(true)
  v.draw(350)
  assert.ok(edge.shadow.visible&&edge.shadow.position.equals(initial))
  v.models.dispose()
})
test('landing a face-out LP restores both contacts, reusing the cached materials',()=>{
  const v=shadowView(),item={...fresh(albums[0],'LP'),face:true}
  const rows=[[item]]
  let cacheSize
  for(let pass=0;pass<2;pass++){
    v.populate(rows,0,undefined,item.uid)
    const node=v.items.get(item.uid)
    v.time=0;v.draw(0)
    assert.ok(!node.shadow.visible&&node.shade.material.opacity<.3)
    for(let t=16;t<=640;t+=16)v.draw(t)
    assert.ok(node.shadow.visible&&node.shade.visible)
    v.populate(rows,0,item.uid)
    assert.ok(!node.shadow.parent&&!node.shade.parent)
    if(pass)assert.equal(v.models.cache.size,cacheSize)
    cacheSize=v.models.cache.size
  }
  v.models.dispose()
})
test('drag across cabinets detaches the old footprint and waits for touchdown',()=>{
  const v=shadowView(),item={...fresh(albums[0],'CD'),slot:29}
  const rows=[[],[],[item],[],[],[]]
  v.overlay=new THREE.Scene()
  v.populate(rows,0)
  v.draw(0)
  const prior=v.items.get(item.uid)
  v.show(item,'drag')
  v.populate(rows,0,item.uid)
  assert.equal(prior.shadow.parent,null)
  rows[5]=rows[2]
  rows[2]=[]
  v.populate(rows,1,item.uid)
  assert.equal(v.items.size,0)
  v.populate(rows,1,null,item.uid)
  v.show(null)
  assert.equal(v.overlay.children.length,0)
  const n=v.items.get(item.uid)
  for(let t=16;t<=640;t+=16){
    v.draw(t)
    if(n.flight)assert.ok(!n.shadow.visible)
  }
  assert.ok(n.shadow.visible&&n.shadow.material===prior.shadow.material)
  let disposed=0
  n.shadow.material.addEventListener('dispose',()=>disposed++)
  v.models.dispose()
  assert.equal(disposed,1)
})

test('LP inspection keeps one moving silhouette and settles after a cursor sweep',t=>{
  const v=shadowView(),lp=fresh(albums[1],'LP')
  v.overlay=new THREE.Scene()
  v.renderer.clearDepth=()=>{}
  const original=globalThis.matchMedia
  globalThis.matchMedia=()=>({matches:false})
  t.after(()=>{v.models.dispose();if(original)globalThis.matchMedia=original;else delete globalThis.matchMedia})
  v.show(lp,'view')
  const {g,cast,turn}=v.fore,{disc}=g.userData
  assert.equal(cast.parent,g)
  const ray=x=>new THREE.Raycaster(new THREE.Vector3(x,0,5),new THREE.Vector3(0,0,-1)).intersectObject(disc)
  assert.equal(ray(0).length,0)
  assert.ok(ray(60)[0].point.z>0)
  for(let time=0;time<=1200;time+=16){
    v.draw(time)
    cast.onBeforeRender()
    disc.onBeforeRender()
    assert.equal(cast.material.uniforms.extension.value,disc.position.x)
    assert.equal(disc.material.uniforms.pose.value.x,disc.position.x)
  }
  assert.equal(disc.position.x,169)
  v.point(530,180)
  v.draw(1216)
  const first=disc.rotation.z
  for(let time=1232;time<3200;time+=16)v.draw(time)
  assert.ok(Math.abs(disc.rotation.z)>Math.abs(first)+.1)
  assert.equal(turn.v,0)
  v.show(null)
  assert.equal(v.overlay.children.length,0)
  v.reduce=true
  v.show(lp,'view')
  v.point(500,300)
  v.draw(3200)
  assert.equal(v.fore.g.userData.disc.position.x,169)
  assert.ok(Math.abs(v.fore.g.userData.disc.rotation.z)<1e-8)
  assert.equal(v.fore.g.userData.disc.geometry,disc.geometry)
  v.show(lp,'drag')
  assert.equal(v.fore.g.userData.disc,undefined)
})
