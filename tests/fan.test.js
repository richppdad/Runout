import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {OBB} from 'three/examples/jsm/math/OBB.js'
import {layout,span,footprint} from '../src/collection.js'
import {shelfY,rack,frame} from '../src/Dimensions.js'
import {Workshop} from '../src/Models.js'
import {RoomView,camera,rest,base,project} from '../src/Scene.js'
import {createRibbon,windowOf,spineAt,poseFan,placeLeaf,offsetOf,scrollRibbon,advanceRibbon,selectRibbon,stepRibbon} from '../src/Fan.js'
import {albums} from '../src/albums.js'

const lp=i=>({uid:'v'+i,id:albums[i%albums.length].id,format:'LP',face:false})
function row(n,faces=[]){
  return Array.from({length:n},(_,i)=>({...lp(i),face:faces.includes(i)}))
}
const capacity=Math.floor(span/footprint(lp(0)))
const midY=j=>base-shelfY(j)-157.5
const scale=1280/frame.width
const edge=rack.width/2-4
const origin=c=>project({x:c.x-c.shift/2,y:0,z:-c.inset}).x
const plan=(cells,i,s=scale,left=-edge,right=edge)=>
  createRibbon(cells,i,origin(cells[i]),left,right,s)

test('an empty row and the isolated single LP do not produce a ribbon',()=>{
  assert.equal(spineAt([],0,0,midY(0),scale),-1)
  assert.ok(!createRibbon([],0,0,-edge,edge,scale))
  const cells=layout(row(1)),x=origin(cells[0])
  for(const dx of [-10,0,10])assert.equal(spineAt(cells,0,x+dx/scale,midY(0),scale),0)
  assert.equal(spineAt(cells,1,x,midY(0),scale),-1)
  assert.ok(!plan(cells,0))
  assert.ok(!plan(layout([{...lp(0),format:'CD',face:true},{...lp(1),format:'CD',face:true}]),0))
})

test('every physical spine identifies its own UID, including the 175th of 300',()=>{
  assert.equal(capacity,613)
  for(const n of [2,3,4,5,6,10,50,100,300,capacity]){
    const cells=layout(row(n))
    for(const [i,c] of cells.entries()){
      for(const j of [0,1])assert.equal(spineAt(cells,j,origin(c),midY(j),scale),i)
      const r=plan(cells,i)
      assert.equal(r.cells,cells)
      assert.equal(r.entryUid,c.item.uid)
      assert.equal(r.position,i)
      assert.equal(r.index,i)
      const first=offsetOf(r)
      assert.ok(first>=0&&first<=i&&first+r.count>i&&first+r.count<=n)
      if(n<=10)assert.equal(r.count,n)
      else assert.ok(r.count>5&&r.count<n)
    }
  }
})

test('face-out sleeves belong to the same sequence while empty space has no target',()=>{
  const cells=layout(row(90,[3,4]))
  for(const i of [0,3,4,5,89]){
    const r=plan(cells,i)
    assert.equal(r.entryUid,cells[i].item.uid)
    assert.deepEqual(r.cells.map(c=>c.item.uid),row(90).map(c=>c.uid))
  }
  // The real cover buttons have priority over spine hit areas.
  assert.equal(spineAt(cells,0,origin(cells[3]),midY(0),scale),-1)
  for(const c of cells.slice(7))c.x+=120
  assert.equal(spineAt(cells,0,cells[6].x+60,midY(0),scale),-1)
})

test('fractional deltas accumulate, brake promptly, stop at both ends and preserve an explicit pick',()=>{
  const cells=layout(row(300))
  const r=plan(cells,174)
  for(let i=0;i<8;i++)scrollRibbon(r,.125)
  assert.equal(r.target,175)
  assert.equal(r.position,174)
  for(let i=0;i<200;i++)scrollRibbon(r,50)
  assert.ok(r.target-r.position<=r.count/2)
  advanceRibbon(r,1/15,false)
  assert.ok(r.position>174&&r.position<175)
  const far=r.position
  scrollRibbon(r,-1)
  advanceRibbon(r,1/60,false)
  assert.ok(r.position<far)
  const first=offsetOf(r)
  const pick=Math.ceil(first)+2
  selectRibbon(r,pick)
  assert.equal(r.index,pick)
  assert.ok(Math.abs(offsetOf(r)-first)<1e-8)
  for(const dir of [1,-1]){
    for(let i=0;i<cells.length+2;i++){
      const prev=r.position
      stepRibbon(r,dir)
      assert.equal(advanceRibbon(r,1/60,true),false)
      assert.equal(r.index,Math.min(cells.length-1,Math.max(0,prev+dir)))
      assert.equal(r.position,r.index)
    }
    assert.equal(r.index,dir===1?cells.length-1:0)
    assert.equal(offsetOf(r),dir===1?cells.length-r.count:0)
  }
  assert.equal(r.entryUid,cells[174].item.uid)
})

test('picking a partially visible tip never strands the first or last cover at an angle',()=>{
  const cells=layout(row(100))
  for(const dir of [-1,1])for(const fraction of [.25,.75])for(const wheel of [true,false]){
    const r=plan(cells,40)
    r.position=r.target=40+fraction
    const initial=offsetOf(r)
    assert.ok(!Number.isInteger(initial))
    const tip=dir<0?Math.floor(initial):Math.ceil(initial)+r.count-1
    selectRibbon(r,tip)
    assert.equal(r.index,tip)
    assert.equal(offsetOf(r),initial)
    let prev=initial
    for(let i=0;i<=cells.length;i++){
      if(wheel)scrollRibbon(r,dir*2.5)
      else stepRibbon(r,dir)
      advanceRibbon(r,1/60,true)
      assert.ok(dir*(offsetOf(r)-prev)>=0)
      prev=offsetOf(r)
    }
    assert.equal(r.index,dir<0?0:cells.length-1)
    assert.equal(offsetOf(r),dir<0?0:cells.length-r.count)
  }
})

// Reconstruct the resting pose exactly, including the different local axes
// of face-out sleeves. Test oriented solids, not projected rectangles.
function checkSolids(r,progress,selected){
  const boxes=[]
  const {first,last,mixed}=windowOf(r)
  for(let j=first;j<=last;j++){
    const cell=r.cells[j],target={cell,mixed},g=new THREE.Group(),d=rest(cell)
    placeLeaf(r,j,target)
    const yaw=cell.item.face?0:-Math.PI/2
    g.rotation.set(d.tilt,yaw,d.angle,'ZXY')
    g.position.set(d.x,d.y,d.z)
    poseFan(g,target,progress,j===selected?1:0)
    const mat=new THREE.Matrix4().makeRotationFromEuler(g.rotation)
    const box=new OBB(g.position,new THREE.Vector3(157.5,cell.h/2,1.5),new THREE.Matrix3().setFromMatrix4(mat))
    for(const [i,other] of boxes.entries())assert.ok(!box.intersectsOBB(other),
      'overlap at '+[first+i,j,'progress',progress,'entry',r.entryUid,'selected',selected,'position',r.position])
    boxes.push(box)
    const bb=new THREE.Box3(box.halfSize.clone().negate(),box.halfSize.clone()).applyMatrix4(mat)
    if(progress<=.43){
      assert.equal(g.position.x,d.x)
      assert.equal(g.rotation.y,yaw)
      assert.equal(g.position.y,d.y)
      assert.ok(g.position.y+bb.min.y>=0&&g.position.y+bb.max.y<=rack.clearance)
    }else{
      assert.ok(g.position.z+bb.min.z>rack.front)
    }
    if(progress===1){
      for(const x of [-157.5,157.5])for(const y of [-cell.h/2,cell.h/2])for(const z of [-1.5,1.5]){
        const corner=new THREE.Vector3(x,y,z).applyMatrix4(mat).add(g.position)
        const p=project(corner)
        assert.ok(p.x>=r.left&&p.x<=r.right,'out of bounds '+[r.left,r.right,p.x,j])
        assert.ok(p.y<base-shelfY(1)-rack.clearance)
        corner.y+=shelfY(1)
        assert.ok(project(corner).y>base-shelfY(0))
      }
    }
  }
}

test('all sleeves clear their neighbours and the rack before yaw, including mixed orientations',()=>{
  const cells=layout(row(capacity))
  for(const i of [0,1,3,45,301,capacity-3,capacity-1]){
    const r=plan(cells,i)
    const first=offsetOf(r)
    for(const selected of [first,i,first+r.count-1])for(let k=0;k<=100;k++)checkSolids(r,k/100,selected)
  }
  for(const faces of [[0],[3,4],[6,7,10]]){
    const mixed=layout(row(40,faces))
    for(const width of [720,1280,1920])for(const i of [5,faces[0]]){
      const r=plan(mixed,i,width/frame.width)
      for(let k=0;k<=100;k++)checkSolids(r,k/100,i)
    }
  }
  // Closing during a long sweep reverses the pull from a fractional window
  // over different sleeves, potentially with a different displayed face.
  const r=plan(layout(row(200,[3,4,160])),4)
  r.position=160.65
  for(let k=100;k>=0;k--)checkSolids(r,k/100,161)
})

test('all corners stay in the available shelf projection during fractional scrolling',()=>{
  const cells=layout(row(capacity))
  const full=plan(cells,305)
  assert.ok(full.count>plan(cells,305,720/frame.width).count)
  for(const [left,right] of [[-edge,edge],[-400,400],[-190,190],[-edge,-310],[310,edge]]){
    const i=left>0?502:right<0?106:305
    const r=plan(cells,i,scale,left,right)
    if(left!==-edge||right!==edge)assert.ok(r.count<full.count)
    for(let k=0;k<=100;k++){
      r.position=i+k/100
      checkSolids(r,1,Math.round(r.position))
    }
  }
})

function view(rows){
  const v=Object.assign(Object.create(RoomView.prototype),{models:new Workshop(()=>{},()=>new THREE.Texture()),
    scene:new THREE.Scene(),items:new Map(),wake(){this.frames++},time:0,camera:camera(),
    frames:0,renderer:{clear(){},render(scene){scene.updateMatrixWorld()}}})
  v.populate(rows,0)
  v.draw(0)
  return v
}
function tick(v,count=1){
  for(let i=0;i<count;i++)v.draw(v.time+16)
}
function hitsAt(v,j,s){
  const {left,right}=v.fanBounds(),hits=new Map()
  for(let x=left;x<=right;x+=1/s){
    const id=v.fanPick(x,midY(j))
    if(id)hits.set(id,(hits.get(id)||0)+1)
  }
  return hits
}

test('ray picking respects occlusion and order with 24+ CSS pixels per visible sleeve',()=>{
  const rows=[row(capacity),row(capacity).map(c=>({...c,uid:'below'+c.uid})),[]]
  const v=view(rows)
  v.reduce=true
  for(const j of [0,1])for(const i of [0,300,capacity-1])for(const width of [720,1024,1280,1600]){
    const s=width/frame.width,r=plan(layout(rows[j]),i,s)
    const first=offsetOf(r),ids=rows[j].slice(first,first+r.count).map(c=>c.uid)
    assert.ok(v.beginFan(r,()=>{}))
    tick(v)
    assert.equal(v.fan.selected,rows[j][i].uid)
    const hits=hitsAt(v,j,s)
    assert.deepEqual([...hits.keys()],ids)
    assert.ok(Math.min(...hits.values())>=24)
    v.endFan(true);tick(v)
  }
  v.models.dispose()
})

test('settles without scheduling frames and restores mesh identities, materials, shadows and poses',()=>{
  const rows=[row(20,[2,5]),[],[]],before=JSON.stringify(rows)
  const v=view(rows)
  const snapshot=()=>[...v.items.values()].flatMap(n=>[n.body,n.shadow,n.shade].filter(Boolean).flatMap(root=>
    [root,...root.children].map(o=>({object:o,visible:o.visible,world:o.matrixWorld.clone(),material:o.material}))))
  const original=snapshot()
  for(const reduced of [false,true]){
    v.reduce=reduced
    const r=plan(layout(rows[0]),7),changes=[]
    assert.ok(v.beginFan(r,id=>changes.push(id)))
    tick(v,50)
    const frames=v.frames
    tick(v,2)
    assert.equal(v.frames,frames)
    assert.deepEqual(changes,[rows[0][7].uid])
    assert.equal(v.fan.members.size,r.count)
    v.endFan()
    tick(v,30)
    assert.equal(v.fan,null)
    const after=snapshot()
    assert.equal(after.length,original.length)
    for(const [i,n] of after.entries()){
      const old=original[i]
      assert.equal(n.object,old.object)
      assert.ok(n.world.equals(old.world))
      assert.equal(n.visible,old.visible)
      assert.equal(n.material,old.material)
    }
    assert.equal(JSON.stringify(rows),before)
  }
  v.models.dispose()
})

// Exercise the actual FanLayer and RoomView logic. Only the WebGL calls
// are stubbed. In particular the room and the dynamic layer are distinct.
function cachedView(rows){
  const v=view(rows)
  v.room=new THREE.Group()
  v.canvas={width:1280,height:720,dataset:{}}
  v.captures=0
  Object.assign(v.renderer,{initTexture(){},clearDepth(){},copyFramebufferToTexture(){v.captures++}})
  tick(v)
  return v
}

test('a full shelf scrolls end to end and back with one bounded window of original meshes',()=>{
  const rows=[row(capacity),[],[]]
  const v=cachedView(rows),r=plan(layout(rows[0]),0)
  const poses=new Map([...v.items].map(([id,n])=>[id,n.body.matrixWorld.clone()]))
  const seen=[]
  assert.ok(v.beginFan(r,id=>{if(seen.at(-1)!==id)seen.push(id)}))
  tick(v,40)
  const captures=v.captures
  assert.ok(captures>0)
  for(const direction of [1,-1]){
    const end=direction>0?capacity-1:0
    for(let frameNo=0;frameNo<capacity*2&&r.position!==end;frameNo++){
      const before=new Map(v.fan.members)
      v.scrollFan(direction*10)
      tick(v)
      const {members,nodes,progress,selected}=v.fan
      assert.equal(progress,1)
      assert.equal(r.entryUid,rows[0][0].uid)
      assert.equal(selected,rows[0][Math.round(r.position)].uid)
      assert.ok(members.has(selected))
      assert.ok(members.size>=r.count&&members.size<=r.count+1)
      const first=Math.floor(offsetOf(r))
      assert.deepEqual(nodes.map(([id])=>id),rows[0].slice(first,first+members.size).map(c=>c.uid))
      assert.equal(v.layer.scene.children.filter(o=>!o.isLight).length,members.size)
      let retained=0
      for(const [id,leaf] of members){
        assert.equal(leaf.body,v.items.get(id).body)
        assert.equal(leaf.body.parent,v.layer.scene)
        if(before.has(id)){
          assert.equal(leaf,before.get(id))
          retained++
        }
      }
      assert.ok(retained>=r.count-1)
    }
    assert.equal(r.position,end)
    assert.equal(v.captures,captures)
    tick(v,40)
    const frames=v.frames
    tick(v,2)
    assert.equal(v.frames,frames)
    const first=offsetOf(r)
    assert.deepEqual([...hitsAt(v,0,scale).keys()],rows[0].slice(first,first+r.count).map(c=>c.uid))
  }
  const ids=rows[0].map(c=>c.uid)
  assert.deepEqual(seen,ids.concat(ids.slice(0,-1).reverse()))
  v.endFan()
  tick(v,30)
  assert.equal(v.fan,null)
  assert.equal(v.layer.room,null)
  for(const [id,n] of v.items){
    assert.equal(n.body.parent,v.scene)
    assert.ok(n.body.matrixWorld.equals(poses.get(id)))
  }
  v.layer.dispose()
  v.models.dispose()
})

test('interrupting the pull, switching rows and changing cabinets leave no stale selection or meshes',()=>{
  const below=row(80,[31]).map(c=>({...c,uid:'below'+c.uid}))
  const next=row(4).map(c=>({...c,uid:'next'+c.uid}))
  const rows=[row(60),below,[],next,[],[]],v=cachedView(rows)
  const top=plan(layout(rows[0]),10),bottom=plan(layout(below),31)
  const changes=[]
  assert.ok(v.beginFan(top,id=>changes.push(id)))
  tick(v,12)
  assert.ok(v.fan.progress>0&&v.fan.progress<1)
  assert.equal(v.beginFan(bottom,()=>{}),false)
  v.endFan()
  v.scrollFan(5)
  v.stepFan(1)
  tick(v,30)
  assert.deepEqual(changes,[])
  assert.equal(v.fan,null)
  assert.ok(v.beginFan(bottom,id=>changes.push(id)))
  tick(v,35)
  assert.deepEqual(changes,[below[31].uid])
  v.selectFan(rows[0][10].uid)
  assert.equal(v.fan.selected,below[31].uid)
  v.selectFan(below[32].uid)
  tick(v)
  assert.equal(changes.at(-1),below[32].uid)
  v.stepFan(1)
  tick(v)
  assert.equal(changes.at(-1),below[33].uid)
  v.scrollFan(4)
  tick(v,2)
  const previous=[...v.items.values()]
  const count=changes.length
  v.populate(rows,1)
  tick(v,35)
  assert.equal(changes.length,count)
  assert.equal(v.fan,null)
  assert.equal(v.layer,null)
  assert.deepEqual([...v.items.keys()],next.map(c=>c.uid))
  for(const {body,shadow,shade} of previous){
    for(const part of [body,shadow,shade])if(part)assert.equal(part.parent,null)
  }
  assert.equal(v.beginFan(bottom,()=>{}),false)
  v.models.dispose()
})
