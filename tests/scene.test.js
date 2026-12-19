import {sample} from './fixtures.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {width,smallY,formats,fresh,sizes,pitch,layout} from '../src/collection.js'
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
     assert.ok(b.min.y>=0&&b.min.y<.04&&b.max.y<377)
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
  m.cabinet(v.scene)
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
    assert.ok(b.max.y<377&&b.min.y>=0&&b.min.z>-364)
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
