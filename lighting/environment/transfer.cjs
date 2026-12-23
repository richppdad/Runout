// node transfer.cjs <approved.glb> <pass dir> <blocks> <output.glb> <shelf pass dir or openings.png>
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const sharp = require('sharp')
const {mergeRack, verifyOther} = require('../../scripts/r102/islands.cjs')
const lightWall = require('./openings.cjs')

const [source, dir, blocks, dest, openings] = process.argv.slice(2)
const file = (...parts) => path.join(dir,...parts)
const sha = data => createHash('sha256').update(data).digest('hex')
const approved = fs.readFileSync(source)
assert.equal(sha(approved),'d2fbd266cef0b42feb14180acbf8dd592e540586577eabfd355ae14d812c0791')
assert.notEqual(path.resolve(dest),path.resolve(source))
const manifest = fs.readFileSync(file('islands.json'))
assert.equal(sha(manifest),'f7d1afa26983c446f815f63db5bf4c3275f79d8e970f79f79334fdf56d74e53b')
const {size,margin,charts} = JSON.parse(manifest)
const wall = charts.filter(([n,a,d])=>n==='Lime wall | continuous' && a===1 && d===-1)
const floor = charts.filter(([n,a,d])=>n.startsWith('Floor | board ') && a===2 && d===1)
assert.deepEqual(wall,[['Lime wall | continuous',1,-1,false,7,2588,3497,1501]])
assert.equal(floor.length,23)
const selected = [...wall,...floor]
const targets = selected.map(c=>c.slice(4))
const other = charts.filter(c=>!selected.includes(c)).map(c=>c.slice(4))
assert.equal(other.length,521)
const side = size/8, mask = Buffer.alloc(side*side)
for (const [x,y,w,h] of targets) {
  // Rounding out to complete DCT blocks stays within the seven-texel gutter.
  for (let j=Math.floor(y/8);j<Math.ceil((y+h)/8);j++) {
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

async function readPass(surface, expected, crop) {
  const pass = JSON.parse(fs.readFileSync(file(surface,'bake.json')))
  assert.equal(pass.surface,surface)
  assert.equal(pass.margin,margin)
  assert.deepEqual(pass.charts,expected)
  assert.deepEqual(pass.crop,crop)
  const [x0,y0,width,height] = crop
  const png = fs.readFileSync(file(surface,'Dusk-0001.png'))
  assert.equal(sha(png),pass.sha256)
  const {data,info} = await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([info.width,info.height,info.channels],[width,height,3])
  const summary = {layer:pass.layer, samples:pass.samples, lights:pass.lights.length, sha256:pass.sha256}
  return {data,x0,y0,width,height,summary}
}
async function insertPass(atlas, surface, expected, crop) {
  const {data,x0,y0,width,height,summary} = await readPass(surface,expected,crop)
  for (const [,,,,x,y,w,h] of expected) {
    assert(x-margin>=x0 && y-margin>=y0 && x+w+margin<=x0+width && y+h+margin<=y0+height)
    for (let row=y-margin;row<y+h+margin;row++) {
      const start = ((row-y0)*width+x-x0-margin)*3
      data.copy(atlas,(row*size+x-margin)*3,start,start+(w+2*margin)*3)
    }
  }
  return summary
}

function protectedHash(image) {
  const digest = createHash('sha256')
  for (const [x,y,w,h] of other) {
    for (let row=y-margin;row<y+h+margin;row++) {
      const start = (row*size+x-margin)*3
      digest.update(image.subarray(start,start+(w+2*margin)*3))
    }
  }
  return digest.digest('hex')
}

// All luminances here measure displayed sRGB bytes.
// The adjacent-texel delta is reported across the fibres of the given chart.
function measure(group, before, lossless, after) {
  const sum = [0,0,0], detail = [0,0,0]
  let count=0, pairs=0, error=0
  for (const [,,,,x,y,w,h] of group) {
    const pixels = [before,lossless,after]
    for (let j=y;j<y+h;j++) for (let i=x;i<x+w;i++) {
      const p = (j*size+i)*3
      for (let k=0;k<3;k++) {
        const raw = pixels[k]
        const value = .2126*raw[p]+.7152*raw[p+1]+.0722*raw[p+2]
        sum[k] += value
        if (group===wall ? i>x : j>y) {
          const q = p - (group===wall ? 3 : size*3)
          detail[k] += Math.abs(value - (.2126*raw[q]+.7152*raw[q+1]+.0722*raw[q+2]))
          if (!k) pairs++
        }
        if (k===2) error += Math.abs(raw[p]-lossless[p])+Math.abs(raw[p+1]-lossless[p+1])+Math.abs(raw[p+2]-lossless[p+2])
      }
      count++
    }
  }
  const round = n=>Number(n.toFixed(4))
  return {values:['approved','lossless','final'],pixels:count,mean:sum.map(v=>round(v/count)),
    crossGrain:detail.map(v=>round(v/pairs)),jpegMeanAbsoluteError:round(error/(count*3))}
}

async function main() {
  const old = parse(approved),base = old.views[56]
  assert.equal(sha(base),'a66628323a1f83f9838728f79b508d8415798513a048e1e587b66fd4eaf2c8aa')
  const before = await rgb(base), fresh = Buffer.alloc(before.length)
  const wallBake = await insertPass(fresh,'wall',wall,[0,2576,3520,1520])
  const floorBake = await insertPass(fresh,'floor',floor,[0,0,3072,1520])
  const aperture = await readPass('openings',wall,[816,3000,1880,672])
  const openingBake = aperture.summary
  assert.equal(wallBake.layer,'Environment Wall')
  assert.equal(floorBake.layer,'Environment Floor')
  assert.equal(openingBake.layer,'Approved')
  for (const pass of [wallBake,floorBake,openingBake]) assert.equal(pass.lights,23)
  const wallRects = await lightWall(fresh,openings,aperture)
  const selection = {size,margin,rack:targets,other}
  const mixed = mergeRack(before,fresh,selection)
  fs.writeFileSync(file('source.jpg'),base)
  await sharp(mixed,{raw:{width:size,height:size,channels:3}})
    .jpeg({quality:97,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile(file('candidate.jpg'))
  execFileSync(blocks,[file('source.jpg'),file('candidate.jpg'),file('Dusk.jpg'),String(side)],{input:mask})
  const jpeg = fs.readFileSync(file('Dusk.jpg')),after = await rgb(jpeg)
  verifyOther(before,after,selection)
  const protectedRGB = protectedHash(before)
  assert.equal(protectedHash(after),protectedRGB)
  let changed=0, wallChanged=0
  for (let i=0;i<before.length;i+=3) {
    if (before[i]===after[i] && before[i+1]===after[i+1] && before[i+2]===after[i+2]) continue
    const x=(i/3)%size,y=Math.floor(i/3/size)
    assert(mask[Math.floor(y/8)*side+Math.floor(x/8)])
    if (y>=2576) wallChanged++
    changed++
  }
  assert(wallChanged>3000000 && changed-wallChanged>900000)
  const wallStats = measure(wall,before,mixed,after)
  const floorStats = measure(floor,before,mixed,after)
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
  const report = {changed,wallChanged,floorChanged:changed-wallChanged,wallRects,
    blocks:mask.reduce((a,b)=>a+b,0),protectedCharts:other.length,margin,protectedRGB,
    wallBake,floorBake,openingBake,wallStats,floorStats,
    glb:sha(bytes),atlas:sha(jpeg),towers:sha(updated.views[57]),casework:room.digest('hex'),
    invariant,bytes:[approved.length,bytes.length]}
  fs.writeFileSync(file('verified.json'),JSON.stringify(report,null,2)+'\n')
  fs.writeFileSync(dest,bytes)
  console.log(report)
}
main().catch(err=>{console.error(err);process.exitCode=1})
