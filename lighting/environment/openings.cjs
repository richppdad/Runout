// Retain the *measured* local light difference from Refined Walnut Shelves.
// Only the two UV apertures and the four-texel border for the 9x9 kernel
// are needed. An optional compact lossless copy makes later bakes portable.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const sharp = require('sharp')
const sha = data => createHash('sha256').update(data).digest('hex')
const wallRects = [[848,3032,2664,3320],[848,3352,2664,3640]]
const pad = 4, width = 1816 + 2*pad, height = 288 + 2*pad
const stride = width*3, area = stride*height
const sources = [
  ['ref', '44e6b5ecb5a9826e2d26f5590626010b40f111505a350c38d270fe94407ce9be'],
  ['pass','a299da7669c44a003a2e1ad21a9f77a37b648bc7b36331f3a2c325cf48a0d41c']
]

async function load(source) {
  let map
  if (fs.statSync(source).isDirectory()) {
    map = Buffer.alloc(area*4)
    for (const [k,[folder,hash]] of sources.entries()) {
      const png = fs.readFileSync(path.join(source,folder,'Dusk-0001.png'))
      assert.equal(sha(png),hash)
      const pixels = await sharp(png).removeAlpha().raw().toBuffer()
      assert.equal(pixels.length,4096*4096*3)
      for (const [row,[x,y]] of wallRects.entries()) {
        for (let j=0;j<height;j++) {
          const start = ((y+j-pad)*4096+x-pad)*3
          pixels.copy(map,(2*k+row)*area+j*stride,start,start+stride)
        }
      }
    }
  } else {
    const {data,info} = await sharp(source).removeAlpha().raw().toBuffer({resolveWithObject:true})
    assert.deepEqual([info.width,info.height,info.channels],[width,height*4,3])
    map = data
  }
  assert.equal(sha(map),'4982345c4230945e0e69fea8e5df547a79a605d8b99c2b811ffe9e5631472dea')
  return map
}

async function lightWall(pixels, source, {data,x0:left,y0:top,width:w,height:h}) {
  const map = await load(source)
  // Same two physical openings, sampling radius, attenuation and dark-region
  // stabilizer as lighting/refined/transfer.cjs. No division of JPEG values.
  for (const [row,[x0,y0,x1,y1]] of wallRects.entries()) {
    assert(x0>=left && x1<=left+w && y0>=top && y1<=top+h)
    for (let y=y0;y<y1;y++) for (let x=x0;x<x1;x++) {
      const t = Math.min(1,Math.min(x-x0,x1-1-x,y-y0,y1-1-y)/17)
      const fade = t*t*(3-2*t)
      const p = (y*4096+x)*3
      const approved = ((y-top)*w+x-left)*3
      const offset = row*area + (y-y0)*stride + (x-x0)*3
      for (let c=0;c<3;c++) {
        let a=0,b=0
        for (let j=0;j<9;j++) for (let i=0;i<9;i++) {
          const q = offset + j*stride + i*3 + c
          a += map[q]
          b += map[q+2*area]
        }
        // Use the new veneer under Approved light inside the openings.
        // The Environment Wall wash contributes only at the contact edge.
        const base = data[approved+c]
        const lit = base + (base+3)*(b-a)/(a+3*81)
        const value = pixels[p+c]+fade*(lit-pixels[p+c])
        pixels[p+c] = Math.max(0,Math.min(255,Math.round(value)))
      }
    }
  }
  return wallRects
}
module.exports = lightWall

if (require.main===module) {
  const [source,output] = process.argv.slice(2)
  load(source).then(rgb=>sharp(rgb,{raw:{width,height:height*4,channels:3}})
    .png({compressionLevel:9,adaptiveFiltering:true}).toFile(output))
    .then(()=>load(output)).then(bytes=>console.log('Verified aperture samples',sha(bytes)))
    .catch(err=>{ console.error(err); process.exitCode=1 })
}
