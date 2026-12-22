// Change only the two paper-cone rectangles, keeping every other atlas pixel exact.
const fs=require('node:fs'),assert=require('node:assert/strict'),sharp=require('sharp')
const [original,fresh,rects,destination]=process.argv.slice(2)
;(async()=>{
 const bytes=fs.readFileSync(original), n=bytes.readUInt32LE(12)
 const g=JSON.parse(bytes.subarray(20,20+n)),start=28+n
 const image=g.images[1],v=g.bufferViews[image.bufferView]
 assert.equal(image.mimeType,'image/jpeg')
 const current=await sharp(bytes.subarray(start+v.byteOffset,start+v.byteOffset+v.byteLength)).removeAlpha().raw().toBuffer({resolveWithObject:true})
 const updated=await sharp(fresh).removeAlpha().raw().toBuffer({resolveWithObject:true})
 assert.deepEqual(current.info,updated.info)
 const {width,height,channels}=current.info
 assert.equal(width,2048);assert.equal(height,2048);assert.equal(channels,3)
 let pixelCount=0
 for(const [x,y,w,h] of JSON.parse(fs.readFileSync(rects))){
  assert(x>=0&&y>=0&&x+w<=width&&y+h<=height)
  for(let j=y;j<y+h;j++){
   const a=(j*width+x)*3,b=a+w*3
   updated.data.copy(current.data,a,a,b)
  }
  pixelCount+=w*h
 }
 const png=await sharp(current.data,{raw:{width,height,channels}}).png({compressionLevel:9}).toBuffer()
 const readback=await sharp(png).raw().toBuffer()
 assert(readback.equals(current.data))
 image.mimeType='image/png'
 const chunks=[];let offset=0
 for(const [i,view] of g.bufferViews.entries()){
  const chunk=i===image.bufferView?png:bytes.subarray(start+view.byteOffset,start+view.byteOffset+view.byteLength)
  view.byteOffset=offset;view.byteLength=chunk.length
  chunks.push(chunk);offset+=chunk.length
  const pad=(4-offset%4)%4;chunks.push(Buffer.alloc(pad));offset+=pad
 }
 g.buffers[0].byteLength=offset
 let json=Buffer.from(JSON.stringify(g))
 const padding=(4-json.length%4)%4
 json=Buffer.concat([json,Buffer.alloc(padding,32)])
 const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+json.length+offset,8);header.writeUInt32LE(json.length,12);header.write('JSON',16)
 const bh=Buffer.alloc(8);bh.writeUInt32LE(offset);bh.write('BIN\0',4)
 fs.writeFileSync(destination,Buffer.concat([header,json,bh,...chunks]))
 console.log('Updated cone rectangles',pixelCount,'of',width*height,'atlas pixels. Other decoded pixels preserved exactly.')
})().catch(e=>{console.error(e);process.exitCode=1})
