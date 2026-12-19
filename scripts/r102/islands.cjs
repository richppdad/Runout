// All bounds are in image coordinates (top-left origin). No filtering here.
function mergeRack(before,fresh,{size,rack,other,margin}){
  if(!Number.isInteger(size)||size<1||before.length!==size*size*3||fresh.length!==before.length)
    throw Error('Inconsistent RGB dimensions')
  if(!Number.isInteger(margin)||margin<3||!rack.length||!other.length)throw Error('Invalid island map')
  const out=Buffer.from(before)
  for(const [x,y,w,h] of rack){
    if(![x,y,w,h].every(Number.isInteger)||w<=0||h<=0||x<margin||y<margin||x+w+margin>size||y+h+margin>size)
      throw Error('Invalid UV bounds')
    if(other.some(([a,b,c,d])=>a<x+w+2*margin&&b<y+h+2*margin&&x<a+c+2*margin&&y<b+d+2*margin))
      throw Error('Overlapping UV padding')
    for(let row=y-margin;row<y+h+margin;row++){
      const start=(row*size+x-margin)*3
      fresh.copy(out,start,start,start+(w+2*margin)*3)
    }
  }
  return out
}
function verifyOther(before,after,{size,other,margin}){
  for(const [x,y,w,h] of other){
    for(let row=y-margin;row<y+h+margin;row++){
      const a=(row*size+x-margin)*3,b=a+(w+2*margin)*3
      if(!before.subarray(a,b).equals(after.subarray(a,b)))throw Error('JPEG changed a protected UV island at '+x+','+row)
    }
  }
}
module.exports={mergeRack,verifyOther}
