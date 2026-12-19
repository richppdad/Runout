// Run on the original lossless atlas, never on an already compressed JPEG.
const path=require('node:path')
const fs=require('node:fs')
const {mergeRack,verifyOther}=require('./islands.cjs')
const sharp=require('sharp')

async function encode(folder,base,blocks){
  const file=name=>path.join(folder,name)
  const jpeg=rgb=>sharp(rgb,{raw:{width:size,height:size,channels:3}})
    .jpeg({quality:97,chromaSubsampling:'4:4:4',mozjpeg:true}).toBuffer()
  const read=async p=>{
    const {data,info}=await sharp(p).removeAlpha().raw().toBuffer({resolveWithObject:true})
    if(info.width!==size||info.height!==size||info.channels!==3)throw Error('Unexpected atlas dimensions')
    return data
  }
  const mask=JSON.parse(fs.readFileSync(file('islands.json'),'utf8'))
  const {size,rack,other,margin}=mask
  const fresh=await read(file('Dusk-0001.png'))
  if(mask.rackOnly && !(base && blocks))throw Error('Provide the base bake and JPEG block copier for a rack-only bake')
  if(!base){
    fs.writeFileSync(file('Dusk.jpg'),await jpeg(fresh))
    return
  }
  if(rack.length!==60||!other.length||margin<3)throw Error('Incomplete casework mask')
  const source=name=>path.join(base,name)
  if(!fs.readFileSync(file('shell.glb')).equals(fs.readFileSync(source('shell.glb'))))
    throw Error('Base and rack geometry/UV layouts differ')
  const pixels=await read(source('Dusk-0001.png'))
  // Keep the approved DCT coefficients of every unrelated module. MozJPEG
  // otherwise optimizes even distant blocks when any part of the atlas changes.
  fs.writeFileSync(file('candidate.jpg'),await jpeg(mergeRack(pixels,fresh,mask)))
  const side=size/8, selected=Buffer.alloc(side*side)
  for(const [x,y,w,h] of rack){
    for(let j=Math.floor(y/8);j<Math.ceil((y+h)/8);j++)
      selected.fill(1,j*side+Math.floor(x/8),j*side+Math.ceil((x+w)/8))
  }
  require('node:child_process').execFileSync(blocks,
    [source('Dusk.jpg'),file('candidate.jpg'),file('merged.jpg'),String(side)],{input:selected})
  const encoded=fs.readFileSync(file('merged.jpg'))
  verifyOther(await read(source('Dusk.jpg')),await read(encoded),mask)
  fs.writeFileSync(file('Dusk.jpg'),encoded)
}
encode(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1})
