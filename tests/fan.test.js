import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {OBB} from 'three/examples/jsm/math/OBB.js'
import {layout,span,footprint} from '../src/collection.js'
import {shelfY,rack,frame} from '../src/Dimensions.js'
import {Workshop} from '../src/Models.js'
import {RoomView,camera,rest,base} from '../src/Scene.js'
import {groupAt,planFan,spineAt,poseFan} from '../src/Fan.js'
import {albums} from '../src/albums.js'

const lp=i=>({uid:'v'+i,id:albums[i%albums.length].id,format:'LP',face:false})
const row=n=>Array.from({length:n},(_,i)=>lp(i))
const capacity=Math.floor(span/footprint(lp(0)))
const midY=j=>base-shelfY(j)-155
const scale=1280/frame.width
const plan=(cells,i,s=scale)=>{
  const group=groupAt(cells,i,s,s*2000)
  const c=cells[i]
  return planFan(group,group.indexOf(c),c.x-c.shift/2,-1000,1000,s)
}
test('one LP has a generous, isolated target, never a synthetic neighbour',()=>{
  const cells=layout(row(1)),c=cells[0]
  const x=c.x-c.shift/2
  for(const dx of [-10,0,10])assert.equal(spineAt(cells,0,x+dx/scale,midY(0),scale),0)
  assert.equal(spineAt(cells,1,x,midY(0),scale),-1)
  assert.equal(groupAt(cells,0,scale,950).length,0)
})
test('group windows follow projected density, clip inward and never wrap',()=>{
  for(const n of [2,3,4,5,6,20,capacity]){
    const cells=layout(row(n))
    for(let i=0;i<n;i++){
      const group=groupAt(cells,i,scale,860)
      assert.equal(group.length,Math.min(5,n))
      assert.ok(group.includes(cells[i]))
      assert.deepEqual(group,cells.slice(group[0].index,group[0].index+group.length))
    }
    assert.equal(groupAt(cells,0,scale,100).length,2)
    assert.equal(groupAt(cells,0,scale,170).length,Math.min(n,3))
    assert.equal(groupAt(cells,0,16,2000).length,0)
  }
})
test('face-out LP and free space split groups in a mixed layout',()=>{
  const items=row(90)
  items[3].face=true
  items[4].face=true
  const cells=layout(items)
  assert.equal(groupAt(cells,2,scale,900).length,3)
  assert.equal(groupAt(cells,3,scale,900).length,0)
  assert.equal(groupAt(cells,5,scale,900)[0].index,5)
  for(const c of cells.slice(7))c.x+=120
  assert.equal(groupAt(cells,6,scale,900).length,2)
  assert.equal(spineAt(cells,0,cells[6].x+60,midY(0),scale),-1)
})
function view(rows){
 const v=Object.assign(Object.create(RoomView.prototype),{models:new Workshop(()=>{},()=>new THREE.Texture()),
   scene:new THREE.Scene(),items:new Map(),wake(){this.frames++},time:0,camera:camera(),
   frames:0,renderer:{clear(){},render(scene){scene.updateMatrixWorld()}}})
 v.populate(rows,0,null,null)
 v.draw(0)
 return v
}
test('all sleeves clear both neighbours and the rack before the yaw begins',()=>{
  const cells=layout(row(capacity))
  for(const i of [0,1,3,45,301,capacity-3,capacity-1]){
    const targets=plan(cells,i)
    for(const selected of [0,2,4])for(let k=0;k<=100;k++){
      const boxes=[]
      for(const [j,t] of targets.entries()){
        const g=new THREE.Group(),d=rest(t.cell)
        g.rotation.set(0,-Math.PI/2,d.angle,'ZXY')
        g.position.set(d.x,d.y,d.z)
        poseFan(g,t,k/100,j===selected?1:0)
        const mat=new THREE.Matrix4().makeRotationFromEuler(g.rotation)
        const box=new OBB(g.position,new THREE.Vector3(157.5,t.cell.h/2,1.5),new THREE.Matrix3().setFromMatrix4(mat))
        for(const other of boxes)assert.ok(!box.intersectsOBB(other),'overlap '+[i,j,k,selected])
        boxes.push(box)
        if(k<=43){
          assert.equal(g.position.x,d.x)
          assert.equal(g.rotation.y,-Math.PI/2)
          assert.equal(g.position.y,d.y)
        }else{
          const bb=new THREE.Box3(box.halfSize.clone().negate(),box.halfSize.clone()).applyMatrix4(mat)
          assert.ok(g.position.z+bb.min.z>rack.front)
        }
      }
    }
  }
})
test('ray picking respects occlusion with 24+ CSS pixels per visible sleeve',()=>{
 const rows=[row(capacity),row(capacity).map(c=>({...c,uid:"below"+c.uid})),[]]
 const v=view(rows)
 v.reduce=true
 let smallest=Infinity
 for(const j of [0,1])for(const i of [0,300,capacity-1])for(const width of [720,1024,1280,1600]){
   const s=width/frame.width,group=plan(layout(rows[j]),i,s)
   const ids=group.map(t=>t.cell.item.uid)
   assert.ok(v.beginFan(group,ids[2],()=>{}))
   v.draw(17)
   const {left,right}=v.fanBounds(),hits=new Map()
   for(let x=left;x<=right;x+=1/s){
     const id=v.fanPick(x,midY(j))
     if(id)hits.set(id,(hits.get(id)||0)+1)
   }
   assert.deepEqual([...hits.keys()],ids)
   smallest=Math.min(smallest,...hits.values())
   v.endFan(true);v.draw(31)
 }
 console.log('Minimum visible CSS width',smallest)
 assert.ok(smallest>=24)
 v.models.dispose()
})
test('settles without scheduling frames, restores meshes, order and transforms exactly',()=>{
 const rows=[row(20),[],[]],before=JSON.stringify(rows)
 const v=view(rows),id=rows[0][7].uid
 const original=[...v.items.values()].map(n=>[n.body,n.body.matrixWorld.clone(),n.body.userData.print.material])
 for(const reduced of [false,true]){
   v.reduce=reduced
   let opened=0
   assert.ok(v.beginFan(plan(layout(rows[0]),7),id,()=>opened++))
   for(let ms=16;ms<=700;ms+=16)v.draw(ms)
   assert.equal(opened,1)
   const frames=v.frames
   v.draw(720)
   assert.equal(v.frames,frames)
   assert.equal(v.fan.members.size,5)
   v.endFan()
   for(let ms=736;ms<=1150;ms+=16)v.draw(ms)
   assert.equal(v.fan,null)
   for(const [i,n] of [...v.items.values()].entries()){
     assert.equal(n.body,original[i][0])
     assert.ok(n.body.matrixWorld.equals(original[i][1]))
     assert.equal(n.body.userData.print.material,original[i][2])
   }
   assert.equal(JSON.stringify(rows),before)
 }
 v.models.dispose()
})
