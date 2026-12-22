// Usage: node transfer.cjs <approved.glb> <pass directory> <blocks binary> <output.glb>
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const sharp = require('sharp')
const {mergeRack, verifyOther} = require('../../scripts/r102/islands.cjs')
const [source, dir, blocks, dest] = process.argv.slice(2)
const file = name => path.join(dir,name)
const sha = data => createHash('sha256').update(data).digest('hex')
const approved = fs.readFileSync(source)
assert.equal(sha(approved),'f1d0b76ab9b57cec2b1e14fdd9d5d6a1ed8bf5373212bb037bd356e81816f80d')
assert.notEqual(path.resolve(dest),path.resolve(source))
const manifest = fs.readFileSync(file('islands.json'))
assert.equal(sha(manifest),'f7d1afa26983c446f815f63db5bf4c3275f79d8e970f79f79334fdf56d74e53b')
const {size,margin,charts} = JSON.parse(manifest)
const selected = charts.filter(([name])=>/^(Writing top|Slab |Drawer |Tray |Inset \||Plinth |Case |Return under desk|Rear toe rail)/.test(name))
assert.deepEqual(JSON.parse(fs.readFileSync(file('console.json'))),selected)
assert.equal(selected.length,222)
const targets = selected.map(c=>c.slice(4))
const other = charts.filter(c=>!selected.includes(c)).map(c=>c.slice(4))
assert.equal(other.length,323)
const side = size/8, mask = Buffer.alloc(side*side)
for(const [x,y,w,h] of targets){
  for(let j=Math.floor(y/8);j<Math.ceil((y+h)/8);j++){
    mask.fill(1,j*side+Math.floor(x/8),j*side+Math.ceil((x+w)/8))
  }
}
function parse(bytes){
  const len = bytes.readUInt32LE(12)
  const json = JSON.parse(bytes.subarray(20,20+len))
  const bin = bytes.subarray(28+len)
  const views = json.bufferViews.map(v=>bin.subarray(v.byteOffset,v.byteOffset+v.byteLength))
  return {json,bin,views}
}
// The current GLB ends with a room JPEG and a separate tower PNG.
// Do not export meshes or touch quantized UVs, anchors, or unlit materials.
function replaceRoom(jpeg){
  const {json,bin} = parse(approved)
  assert.deepEqual(json.images.map(i=>[i.bufferView,i.mimeType]),[[56,'image/jpeg'],[57,'image/png']])
  assert.equal(json.bufferViews.length,58)
  const [room,towers] = json.bufferViews.slice(-2)
  const tail=bin.subarray(towers.byteOffset)
  const pad=Buffer.alloc((4-jpeg.length%4)%4)
  const binary=Buffer.concat([bin.subarray(0,room.byteOffset),jpeg,pad,tail])
  room.byteLength=jpeg.length
  towers.byteOffset=room.byteOffset+jpeg.length+pad.length
  json.buffers[0].byteLength=binary.length
  const body=Buffer.from(JSON.stringify(json))
  const meta=Buffer.concat([body,Buffer.alloc((4-body.length%4)%4,32)])
  const header=Buffer.from(approved.subarray(0,20)),chunk=Buffer.alloc(8)
  header.writeUInt32LE(28+meta.length+binary.length,8)
  header.writeUInt32LE(meta.length,12)
  chunk.writeUInt32LE(binary.length,0)
  chunk.write('BIN',4)
  return Buffer.concat([header,meta,chunk,binary])
}
async function rgb(input){
  const {info,data}=await sharp(input).removeAlpha().raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([info.width,info.height,info.channels],[size,size,3])
  return data
}
async function main(){
  const old=parse(approved)
  const base=old.views[56]
  assert.equal(sha(base),'56262ba66d60842dc10203fd98f952a3b8f497cc39a5f72c84287c00e778b771')
  const before=await rgb(base), fresh=await rgb(file('Dusk-0001.png'))
  // mergeRack accepts a generic set of selected rectangles and checks gutters.
  const selection={size,margin,rack:targets,other}
  const mixed=mergeRack(before,fresh,selection)
  fs.writeFileSync(file('source.jpg'),base)
  await sharp(mixed,{raw:{width:size,height:size,channels:3}})
    .jpeg({quality:97,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile(file('candidate.jpg'))
  execFileSync(blocks,[file('source.jpg'),file('candidate.jpg'),file('Dusk.jpg'),String(side)],{input:mask})
  const jpeg=fs.readFileSync(file('Dusk.jpg')), after=await rgb(jpeg)
  verifyOther(before,after,selection)
  let changed=0
  for(let i=0;i<before.length;i+=3){
    if(before[i]===after[i]&&before[i+1]===after[i+1]&&before[i+2]===after[i+2])continue
    const x=(i/3)%size, y=Math.floor(i/3/size)
    assert(mask[Math.floor(y/8)*side+Math.floor(x/8)])
    changed++
  }
  assert(changed>1500000)
  const bytes=replaceRoom(jpeg), updated=parse(bytes)
  const fixed=createHash('sha256'), room=createHash('sha256')
  for(const [i,b] of updated.views.entries()){
    if(i===56)continue
    assert(b.equals(old.views[i]))
    fixed.update(b)
  }
  const invariant=fixed.digest('hex')
  assert.equal(invariant,'68bb8744bab876deb3d010492cc7a6b08c6fac333b851d5086af17b237938f2b')
  const g=updated.json
  for(const m of g.meshes){
    const p=m.primitives[0]
    if(p.material===0)for(const a of [...Object.values(p.attributes),p.indices])room.update(updated.views[g.accessors[a].bufferView])
  }
  room.update(jpeg)
  // Only image length, following image offset and total buffer length may differ.
  const compare=JSON.parse(JSON.stringify(g))
  compare.bufferViews[56].byteLength=old.json.bufferViews[56].byteLength
  compare.bufferViews[57].byteOffset=old.json.bufferViews[57].byteOffset
  compare.buffers[0].byteLength=old.json.buffers[0].byteLength
  assert.deepEqual(old.json,compare)
  const report={changed,blocks:mask.reduce((a,b)=>a+b,0),protectedCharts:other.length,
    glb:sha(bytes),atlas:sha(jpeg),casework:room.digest('hex'),invariant,bytes:[approved.length,bytes.length]}
  fs.writeFileSync(file('verified.json'),JSON.stringify(report,null,2))
  fs.writeFileSync(dest,bytes)
  console.log(report)
}
main().catch(err=>{console.error(err);process.exitCode=1})
