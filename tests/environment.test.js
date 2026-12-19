import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {modules} from '../src/Environment.js'
import {camera,project,tablePoint,tableSlot,rest,hit,W,H} from '../src/Scene.js'
import {layout,pitch,headroom,deskSize,columnX,alongDesk} from '../src/collection.js'

const bytes=readFileSync(new URL('../public/environment/Runout-R10.2.glb',import.meta.url))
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
  g.setAttribute('position',attribute(p.attributes.POSITION))
  g.setIndex(attribute(p.indices))
  return new T.Mesh(g.scale(1000,1000,1000),new T.MeshBasicMaterial())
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
    const shelf=mesh('Shelf-'+(j+1))
    assert.equal(node('LP-'+(j+1)).extras.insideHeight*1000,headroom)
    for(const x of [-955,0,955])support(shelf,new T.Vector3(x,-pitch*j,-185))
    for(const face of [false,true]){
      const cell=layout([{format:'LP',face,uid:'ray'}])[0]
      const d=rest(cell), box=hit(cell,j)
      const p=project({x:d.x,y:d.y-j*pitch,z:d.z+(face?0:cell.d/2)})
      assert.ok(Math.abs(50+100*p.x/W-box.left-box.width/2)<box.width/2)
      assert.ok(Math.abs(100*p.y/H-box.top-box.height/2)<box.height/2)
    }
  }
  const top=mesh('Desk')
  for(let i=0;i<deskSize;i++){
    const slot=node('Desk-'+String(i).padStart(2,'0'))
    const v=new T.Vector3(...slot.translation).multiplyScalar(1000)
    const p=tablePoint(columnX(i),alongDesk(i))
    assert.ok(v.distanceTo(new T.Vector3(p.x,p.y,p.z))<.001)
    const pixel=support(top,v)
    assert.equal(tableSlot(pixel.x,pixel.y),i)
  }
})
