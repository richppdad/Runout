import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {createHash} from 'node:crypto'
import {rack,desk,units,shelfY,glbPath,modules as parts,anchors,revision,speakerContact} from '../src/Dimensions.js'
import {Workshop} from '../src/Models.js'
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
test('R10.2 room and towers use separate atlases, contain no editions, retain grain and light UV sets',()=>{
  assert.equal(glb.meshes.length,modules.length)
  assert.equal(glb.images.length,2)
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
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'0a4aae3e1c6f81207c10e9a84a8702f4f764c1ada8846ae1d8bbd8cf086ec4f5')
  // All 1.6.3.5 geometry, UVs, indices and the separate speaker atlas stay byte-identical.
  const fixed=createHash('sha256')
  glb.bufferViews.forEach((view,i)=>{
    if(i===glb.images[0].bufferView)return
    const start=28+size+view.byteOffset
    fixed.update(bytes.subarray(start,start+view.byteLength))
  })
  assert.equal(fixed.digest('hex'),'68bb8744bab876deb3d010492cc7a6b08c6fac333b851d5086af17b237938f2b')
  // Hash the Refined Walnut Environment room atlas and every non-speaker mesh buffer.
  const unchanged=createHash('sha256')
  function append(i){
    const v=glb.bufferViews[i],start=28+size+v.byteOffset
    unchanged.update(bytes.subarray(start,start+v.byteLength))
  }
  for(const m of glb.meshes){
    const p=m.primitives[0],tower=parts.speakers.includes(m.name)
    assert.equal(p.material,tower?1:0)
    if(!tower)for(const a of [...Object.values(p.attributes),p.indices])append(glb.accessors[a].bufferView)
  }
  append(glb.images[0].bufferView)
  assert.equal(unchanged.digest('hex'),'9b8b0ee15ca6d733b1f2e4c36f6e77a5e0383f20360917447049766e96b9630b')
  assert.equal(units.scale,1000)
  assert.equal(glb.scenes[glb.scene].name,'Runout '+revision)
  assert.deepEqual(glb.meshes.map(m=>m.name).sort(),[...modules].sort())
  assert.equal(glb.materials.length,2)
  glb.materials.forEach((mat,i)=>{
    assert.ok(mat.extensions.KHR_materials_unlit)
    const tex=mat.pbrMetallicRoughness.baseColorTexture
    assert.equal(tex.texCoord,1)
    assert.equal(glb.textures[tex.index].source,i)
  })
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

test('both towers match the original footprint and all eight floor contacts',()=>{
  const workshop=new Workshop()
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.02,String(a)+' vs '+b)
  for(const [i,name] of parts.speakers.entries()){
    const tower=mesh(name),side=i?1:-1,cx=side*1216
    const box=new T.Box3().setFromObject(tower)
    near(box.min.x,cx-75.5)
    near(box.max.x,cx+75.5)
    near(box.min.y,-812)
    near(box.max.y,-101)
    near(box.min.z,-50)
    near(box.max.z,246.32)
    const partsList=node(name).extras.parts
    assert.equal(partsList.filter(s=>s.includes('Isolator')).length,4)
    assert.equal(partsList.filter(s=>s.includes('Socket')).length,12)
    const pad=workshop.speakerShadow(tower,speakerContact,side,units.scale)
    const {width,height,data}=pad.material.map.image
    function alpha(x,z){
      return data[4*(Math.floor(height/2+pad.position.z*1000-z)*width+Math.floor(width/2+x))+3]
    }
    for(const x of [-60,60])for(const z of [-26,227]){
      const ray=new T.Raycaster(new T.Vector3(cx+x,-820,z),new T.Vector3(0,1,0),0,20)
      near(ray.intersectObject(tower,false)[0].point.y,-812)
      assert.ok(alpha(x,z)>235&&alpha(x,z)>alpha(0,z))
    }
    assert.ok(alpha(111,100)<12)
    const surface=(dx,y)=>new T.Raycaster(new T.Vector3(cx+dx,y,300),new T.Vector3(0,0,-1))
      .intersectObject(tower,false)[0].point.z
    near(surface(0,-248),244.5-11.55)
    near(surface(0,-555.86),244.5+1.33)
    near(surface(0,-351),244.5)
    near(surface(0,-757),244.5)
    assert.ok(surface(41,-248)-surface(14,-248)>10)
  }
  workshop.dispose()
})
