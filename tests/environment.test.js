import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {createHash} from 'node:crypto'
import {rack,desk,units,shelfY,glbPath,modules as parts,anchors,revision} from '../src/Dimensions.js'
import {modules} from '../src/Environment.js'
import {camera,project,tablePoint,tableSlot,rest,hit,W,H} from '../src/Scene.js'
import {layout,span,headroom,deskSize,columnX,alongDesk} from '../src/collection.js'

const bytes=readFileSync(new URL('../public/'+glbPath,import.meta.url))
const size=bytes.readUInt32LE(12)
const glb=JSON.parse(bytes.subarray(20,size+20))
const node=name=>glb.nodes.find(n=>n.name===name)
function attribute(i){
  const a=glb.accessors[i], v=glb.bufferViews[a.bufferView]
  const stride={VEC3:3,VEC2:2,SCALAR:1}[a.type]
  const array=a.componentType===5126?Float32Array:Uint16Array
  return new T.BufferAttribute(new array(bytes.buffer,bytes.byteOffset+28+size+v.byteOffset,stride*a.count),stride)
}
function mesh(name){
  const p=glb.meshes[node(name).mesh].primitives[0]
  const g=new T.BufferGeometry()
  // Scaling the shared typed array would corrupt the GLB for later checks.
  g.setAttribute('position',attribute(p.attributes.POSITION).clone())
  g.setIndex(attribute(p.indices))
  return new T.Mesh(g.scale(units.scale,units.scale,units.scale),new T.MeshBasicMaterial())
}
test('R10.2 modules share one atlas, contain no editions, retain grain and light UV sets',()=>{
  assert.equal(glb.meshes.length,modules.length)
  assert.equal(glb.images.length,1)
  assert.equal(glb.materials[0].pbrMetallicRoughness.baseColorTexture.texCoord,1)
  for(const name of modules){
    const part=node(name)
    assert.ok(part.extras.parts.length)
    for(const item of part.extras.parts)assert.doesNotMatch(item,/^(LP |Disc|Booklet|Spool|Foil|Shell|CD |Cassette|Cover)/)
    const a=glb.meshes[part.mesh].primitives[0].attributes
    for(const uv of [a.TEXCOORD_0,a.TEXCOORD_1])assert.equal(glb.accessors[uv].count,glb.accessors[a.POSITION].count)
  }
})
test('raycasts against the shipped GLB agree with both LP rows, every desk slot and the camera',()=>{
  const cam=camera()
  const support=(model,p)=>{
    const ray=new T.Raycaster(p.clone().add(new T.Vector3(0,20,0)),new T.Vector3(0,-1,0),0,26)
    assert.ok(ray.intersectObject(model)[0]?.point.distanceTo(p)<.02)
    const ndc=p.clone().project(cam)
    const pixel=project(p)
    assert.ok(Math.abs(ndc.x*W/2-pixel.x)<1e-5)
    assert.ok(Math.abs((1-ndc.y)*H/2-pixel.y)<1e-5)
    return pixel
  }
  for(const j of [0,1]){
    const shelf=mesh(parts.shelves[j])
    const anchor=node(anchors.shelves[j])
    const origin=new T.Vector3(...anchor.translation).multiplyScalar(units.scale)
    assert.ok(origin.distanceTo(new T.Vector3(0,shelfY(j),0))<.001)
    assert.equal(anchor.extras.insideHeight*units.scale,headroom)
    assert.equal(anchor.extras.insideWidth*units.scale,rack.width)
    assert.equal(anchor.extras.back*units.scale,rack.back)
    for(const x of [-span/2,0,span/2])for(const z of [rack.back+rack.sideInset,-rack.inset]){
      support(shelf,new T.Vector3(x,shelfY(j),z))
    }
    for(const face of [false,true]){
      const cell=layout([{format:'LP',face,uid:'ray'}])[0]
      const d=rest(cell), box=hit(cell,j)
      const p=project({x:d.x,y:d.y+shelfY(j),z:d.z+(face?0:cell.d/2)})
      assert.ok(Math.abs(50+100*p.x/W-box.left-box.width/2)<box.width/2)
      assert.ok(Math.abs(100*p.y/H-box.top-box.height/2)<box.height/2)
    }
  }
  const top=mesh(parts.desk)
  for(let i=0;i<deskSize;i++){
    const slot=node(anchors.slotPrefix+String(i).padStart(2,'0'))
    assert.equal(slot.extras.slot,i)
    assert.ok(Math.abs(2*Math.atan2(slot.rotation[0],slot.rotation[3])-desk.angle)<1e-8)
    const v=new T.Vector3(...slot.translation).multiplyScalar(units.scale)
    const p=tablePoint(columnX(i),alongDesk(i))
    assert.ok(v.distanceTo(new T.Vector3(p.x,p.y,p.z))<.001)
    const pixel=support(top,v)
    assert.equal(tableSlot(pixel.x,pixel.y),i)
  }
})

test('approved R10.2 file, metre units, module identities and unlit atlas',()=>{
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'5dc1c784fa4d0c8863c02e07a76e071a047a42279f711d8f7dd6b76b693eefd2')
  // The packed geometry, both UV sets and indices still match Beta 1.1.
  const atlas=glb.bufferViews[glb.images[0].bufferView]
  const geometry=bytes.subarray(28+size,28+size+atlas.byteOffset)
  assert.equal(createHash('sha256').update(geometry).digest('hex'),'dfdcfbf6e01d3614c9d98bd253a6b8149f97b96bddcb75e092661bc8a6974674')
  assert.equal(units.scale,1000)
  assert.equal(glb.scenes[glb.scene].name,'Runout '+revision)
  assert.deepEqual(glb.meshes.map(m=>m.name).sort(),[...modules].sort())
  assert.equal(glb.materials.length,1)
  assert.ok(glb.materials[0].extensions.KHR_materials_unlit)
  assert.equal(glb.nodes.filter(n=>n.extras?.slot!==undefined).length,deskSize)
  for(const name of modules){
    const part=node(name)
    assert.equal(glb.meshes[part.mesh].name,name)
    for(const k of ['matrix','translation','rotation','scale'])assert.equal(part[k],undefined)
  }
})

test('usable width, board thickness and clearance match actual room vertices',()=>{
  const box=name=>new T.Box3().setFromObject(mesh(name))
  const sides=mesh(parts.sides).geometry.attributes.position
  let inner=Infinity
  for(let i=0;i<sides.count;i++)inner=Math.min(inner,Math.abs(sides.getX(i)))
  assert.ok(Math.abs(inner-span/2-rack.sideInset)<.01)
  assert.ok(Math.abs(box(parts.wall).max.z-rack.back)<.01)
  let above=box(parts.crown)
  for(const name of parts.shelves){
    const b=box(name)
    assert.ok(Math.abs(b.max.x-inner+rack.endGap)<.01)
    assert.ok(Math.abs(b.min.x+inner-rack.endGap)<.01)
    assert.ok(Math.abs(b.max.y-b.min.y-rack.board)<.01)
    assert.ok(Math.abs(above.min.y-b.max.y-headroom)<.01)
    above=b
  }
  assert.ok(Math.abs(box(parts.desk).max.x-desk.width/2)<.01)
})

test('desk hit boundary includes both inside edges and rejects adjacent empty space',()=>{
  function pick(x,z){
    const p=project(tablePoint(x,z))
    return tableSlot(p.x,p.y)
  }
  const step=.01
  for(const side of [-1,1]){
    assert.equal(pick(side*(desk.halfSpan+step),desk.centre),-1)
    assert.ok(pick(side*(desk.halfSpan-step),desk.centre)>=0)
  }
  for(const z of [desk.endInset-step,desk.depth-desk.endInset+step])assert.equal(pick(0,z),-1)
  for(const z of [desk.endInset+step,desk.depth-desk.endInset-step])assert.ok(pick(0,z)>=0)
})

test('front right support corners project to the original Blender camera pixels',()=>{
  // Independent measurements from world_to_camera_view on R10.2, 2048 × 1024.
  const cam=camera()
  function check(p,x,y){
    const ndc=new T.Vector3(p.x,p.y,p.z).project(cam)
    assert.ok(Math.abs((ndc.x+1)*1024-x)<.01)
    assert.ok(Math.abs((1-ndc.y)*512-y)<.01)
    assert.ok(Math.abs(ndc.z)<1)
  }
  const x=rack.width/2-rack.endGap,z=rack.front
  check({x,y:shelfY(0),z},1692.696,353.898)
  check({x,y:shelfY(1),z},1692.696,590.000)
  check(tablePoint(desk.width/2,desk.depth),1766.320,783.551)
})
