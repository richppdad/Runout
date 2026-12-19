import test from 'node:test'
import assert from 'node:assert/strict'
import atlas from '../scripts/r102/islands.cjs'
const mask={size:64,rack:[[8,12,20,8],[10,40,8,12]],other:[[40,8,12,46]],margin:4}
const rgb=n=>Buffer.alloc(mask.size**2*3,n)

test('casework bake copies exactly the chosen UV islands with their gutters',()=>{
  const base=rgb(23),fresh=rgb(97)
  const merged=atlas.mergeRack(base,fresh,mask)
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const inside=x>=4&&x<32&&y>=8&&y<24||x>=6&&x<22&&y>=36&&y<56
    for(let c=0;c<3;c++)assert.equal(merged[(64*y+x)*3+c],inside?97:23)
  }
  assert.deepEqual(base,rgb(23))
  assert.deepEqual(fresh,rgb(97))
})

test('rejects misaligned, overlapping and out-of-range casework UV layouts',()=>{
  assert.throws(()=>atlas.mergeRack(rgb(0),Buffer.alloc(0),mask),/dimensions/)
  const run=rect=>atlas.mergeRack(rgb(0),rgb(1),{...mask,rack:[rect]})
  assert.throws(()=>run([32,10,8,8]),/Overlapping/)
  assert.throws(()=>run([0,10,8,8]),/bounds/)
})

test('detects a single decoded JPEG channel change on another module',()=>{
  const base=rgb(42),merged=atlas.mergeRack(base,rgb(133),mask)
  atlas.verifyOther(base,merged,mask)
  merged[(53*64+51)*3+2]++
  assert.throws(()=>atlas.verifyOther(base,merged,mask),/protected/)
})
