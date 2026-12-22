// Arguments: workspace (origin/base.glb, pass/, ref/), pre-JPEG Wall Dusk-0001.png,
// compiled scripts/r102/blocks.c. Keep every other byte range from the two-atlas GLB.
const fs = require('node:fs')
const {join} = require('node:path')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const assert = require('node:assert/strict')
const sharp = require('sharp')
const {mergeRack, verifyOther} = require('../../scripts/r102/islands.cjs')
const [root, source, blocks] = process.argv.slice(2)
const read = name => fs.readFileSync(join(root, name))
const hash = b => createHash('sha256').update(b).digest('hex')
const mask = JSON.parse(read('pass/islands.json'))
const {size, rack, other, charts, margin} = mask
const legacy = require('../152/final/islands.json')
assert.deepEqual([...rack,...other].sort(), [...legacy.rack,...legacy.other].sort())
assert.equal(rack.length, 60)
assert.equal(size, 4096)
const side = size / 8, selected = Buffer.alloc(side*side)
function parse(bytes) {
  const n = bytes.readUInt32LE(12)
  const g = JSON.parse(bytes.subarray(20,20+n))
  const data = g.bufferViews.map(v => bytes.subarray(28+n+v.byteOffset,28+n+v.byteOffset+v.byteLength))
  return {g, data}
}
function pack(g, data) {
  let offset = 0
  const buffers = []
  for (const [i,b] of data.entries()) {
    Object.assign(g.bufferViews[i], {byteOffset:offset,byteLength:b.length})
    const padding = (4-b.length%4)%4
    buffers.push(b, Buffer.alloc(padding))
    offset += b.length+padding
  }
  g.buffers[0].byteLength = offset
  const body = Buffer.from(JSON.stringify(g))
  const json = Buffer.concat([body,Buffer.alloc((4-body.length%4)%4,32)])
  const header = Buffer.alloc(20), bin = Buffer.alloc(8)
  header.write('glTF')
  header.writeUInt32LE(2,4)
  header.writeUInt32LE(28+json.length+offset,8)
  header.writeUInt32LE(json.length,12)
  header.write('JSON',16)
  bin.writeUInt32LE(offset)
  bin.write('BIN',4)
  return Buffer.concat([header,json,bin,...buffers])
}
async function raw(data) {
  const r = await sharp(data).removeAlpha().raw().toBuffer({resolveWithObject:true})
  assert.deepEqual([r.info.width,r.info.height,r.info.channels],[size,size,3])
  return r.data
}
async function main() {
  const input = read('origin/base.glb')
  assert.equal(hash(input),'a97633dafd45a4cecf216b0849e5260edd55960471db5ae1fa87b99a98e72b92')
  const {g,data} = parse(input)
  const index = g.images[0].bufferView, base = data[index]
  assert.equal(hash(base),'e1f44cbb7c036870710e900e238b07f07abdbda91aad4fcd5847ab8e9f7532c5')
  assert.equal(hash(fs.readFileSync(source)),'1766bfe5e7d6a1fd783e4784e11d8f74355da0d914414383567153e25b279514')
  const original = await raw(source), before = await raw(base)
  const ref = await raw(read('ref/Dusk-0001.png')), fresh = await raw(read('pass/Dusk-0001.png'))
  const mixed = mergeRack(before,fresh,mask)
  for(const [x,y,w,h] of rack) {
    for(let j=Math.floor(y/8);j<Math.ceil((y+h)/8);j++)
      selected.fill(1,j*side+Math.floor(x/8),j*side+Math.ceil((x+w)/8))
  }
  const wall = charts.find(([name,axis,sign]) => name==='Lime wall | continuous' && axis===1 && sign===-1)
  const [,,,rot,x0,y0,w,h] = wall
  assert.deepEqual([rot,x0,y0,w,h],[false,7,2588,3497,1501])
  // Pixel boundaries in the original UV1. Restrict edits to whole 8x8 blocks
  // inside the two physical openings. Ease to unchanged contact at the edges.
  const X = x => x0 + (x+1.88)*w/3.76
  const Y = z => y0 + (.79-z)*h/1.613
  // The floor reference predates the veneer. Match the actual wall from the
  // legacy wall pass, independently of the rest of the atlas.
  const checkpoint = await raw(require('node:path').join(require('node:path').dirname(source),'Dusk.jpg'))
  verifyOther(before,checkpoint,{size,margin:0,other:[[x0,y0,w,h]]})
  const wallRects = []
  for (const top of [.318,-.028]) {
    const left=8*Math.ceil(X(-.98)/8), right=8*Math.floor(X(.98)/8)
    const up=8*Math.ceil(Y(top)/8), down=8*Math.floor(Y(top-.318)/8)
    wallRects.push([left,up,right,down])
    for(let j=up/8;j<down/8;j++)selected.fill(1,j*side+left/8,j*side+right/8)
    for(let y=up;y<down;y++)for(let x=left;x<right;x++){
      const p=(y*size+x)*3
      const t=Math.min(1,Math.min(x-left,right-1-x,y-up,down-1-y)/17)
      const fade=t*t*(3-2*t)
      // Use only low-frequency RGB lighting ratios of the two matched bakes.
      // The wall itself comes from the original, lossless R10.2 image.
      for(let c=0;c<3;c++){
        let a=0,b=0
        for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
          const q=p+3*(j*size+i)+c
          a+=ref[q]
          b+=fresh[q]
        }
        const delta=(original[p+c]+3)*(b-a)/(a+3*81)
        mixed[p+c]=Math.max(0,Math.min(255,Math.round(original[p+c]+fade*delta)))
      }
    }
  }
  const path = name => join(root,'pass',name)
  fs.writeFileSync(path('base.jpg'),base)
  await sharp(mixed,{raw:{width:size,height:size,channels:3}})
    .jpeg({quality:97,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile(path('candidate.jpg'))
  execFileSync(blocks,[path('base.jpg'),path('candidate.jpg'),path('Dusk.jpg'),String(side)],{input:selected})
  data[index] = read('pass/Dusk.jpg')
  const after = await raw(data[index])
  const protectedUV = other.filter(([x,y])=>x!==x0 || y!==y0)
  assert.equal(protectedUV.length,484)
  verifyOther(before,after,{size,margin,other:protectedUV})
  let changed=0, wallChanged=0
  for(let p=0;p<before.length;p+=3){
    if(before[p]===after[p] && before[p+1]===after[p+1] && before[p+2]===after[p+2])continue
    const x=p/3%size,y=Math.floor(p/3/size)
    assert(selected[Math.floor(y/8)*side+Math.floor(x/8)])
    if(x>=x0-margin && x<x0+w+margin && y>=y0-margin && y<y0+h+margin){
      assert(wallRects.some(([a,b,c,d])=>x>=a&&x<c&&y>=b&&y<d))
      wallChanged++
    }
    changed++
  }
  assert(wallChanged>500000 && changed-wallChanged>500000)
  const glb = pack(g,data), out = parse(glb), old=parse(input)
  for(const [i,b] of old.data.entries())if(i!==index)assert(b.equals(out.data[i]))
  for(const k of Object.keys(old.g))if(!['buffers','bufferViews'].includes(k))assert.deepEqual(old.g[k],out.g[k])
  const invariant = hash(Buffer.concat(old.data.filter((_,i)=>i!==index)))
  const casework = createHash('sha256')
  for (const m of g.meshes) {
    const p=m.primitives[0]
    if(!p.material)for(const a of [...Object.values(p.attributes),p.indices])casework.update(data[g.accessors[a].bufferView])
  }
  casework.update(data[index])
  const report={changed,wallChanged,wallRects,protectedCharts:protectedUV.length,selectedBlocks:selected.reduce((a,b)=>a+b,0),
    invariant,casework:casework.digest('hex'),glb:hash(glb),room:hash(data[index]),towers:hash(data[g.images[1].bufferView]),
    bytes:[input.length,glb.length]}
  console.log(report)
  fs.writeFileSync(join(root,'results','Runout-Refined-Walnut.glb'),glb)
  fs.writeFileSync(path('verified.json'),JSON.stringify(report,null,2))
}
main().catch(e=>{console.error(e);process.exitCode=1})
