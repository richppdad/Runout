import {frame,rack,shelfY} from './Dimensions.js'
import {clamp,sizes} from './collection.js'

const [side]=sizes.LP
const D=frame.distance
const chartX=(cell,t)=>(cell.x-cell.shift*t)*D/(D+cell.inset)
const middle=(a,b)=>(a+b)/2

// Coordinates here are projected mm relative to the stage, x centred, y down.
// Only extend the ends into unclaimed space. Face-out targets take priority.
export function spineAt(cells,row,x,y,scale){
  const floor=frame.eye+frame.height/2-frame.offset-shelfY(row)
  const t=(floor-y)/side
  if(t<0||t>1||!cells.length)return -1
  let lo=0,hi=cells.length-1
  while(lo<hi){
    const m=(lo+hi)>>1
    if(x<middle(chartX(cells[m],t),chartX(cells[m+1],t)))hi=m
    else lo=m+1
  }
  const c=cells[lo]
  if(c.item.face)return -1
  const front=chartX(c,t),back=front*(D+c.inset)/(D+c.inset+side)
  const neighbour=cells[lo+Math.sign(x-front)]
  const end=!neighbour||neighbour.item.face||Math.abs(neighbour.x-c.x)>side*.05
  const margin=14/scale
  return Math.abs(front-x)<=margin||end&&x>=Math.min(front,back)-margin/2&&x<=Math.max(front,back)+margin/2?lo:-1
}

// A maximal local window, independent of cabinet size and DOM batching.
export function groupAt(cells,index,scale,available){
  const anchor=cells[index]
  if(!anchor||anchor.item.face||anchor.small)return []
  const near=c=>c&&!c.item.face&&!c.small&&Math.abs(c.x-anchor.x)<=side*.16
  function adjacent(a,b){
    return near(b)&&Math.abs(a.x-b.x)<side*.05&&
      Math.abs(chartX(a,.5)-chartX(b,.5))*scale<24
  }
  let first=index,last=index
  while(index-first<4&&adjacent(cells[first],cells[first-1]))first--
  while(last-index<4&&adjacent(cells[last],cells[last+1]))last++
  const limit=available>=188?5:available>=116?3:2
  const count=Math.min(limit,last-first+1)
  if(count<2)return []
  const start=clamp(index-Math.floor(count/2),first,last-count+1)
  return cells.slice(start,start+count)
}

// Place the front folds in projection space. Compensate for perspective at
// either end of the cabinet. The far edges diverge slightly, like a hand fan.
export function planFan(group,index,origin,left,right,scale){
  const stride=clamp(32/scale,104,148)
  const reach=side*.62
  const room=(group.length-1)*stride+reach
  const start=clamp(origin-stride*(index+.43),left,right-room)
  const depth=rack.front+side+34
  return group.map((cell,i)=>{
    const fold=start+stride*i
    const angle=.54+Math.atan(fold/D)+(i-(group.length-1)/2)*.042
    const x=fold*(1-depth/D)+Math.sin(angle)*side/2
    return {cell,angle,x,z:depth-Math.cos(angle)*side/2}
  })
}
const ease=t=>t*t*(3-2*t)
const mix=(a,b,t)=>a+(b-a)*t
// A reversible path, with all four rear corners beyond the front board
// BEFORE any yaw or sideways travel. Do not apply the accent on re-entry.
export function poseFan(body,target,progress,accent){
  const pull=ease(Math.min(1,progress/.43))
  const spread=ease(Math.max(0,(progress-.43)/.57))
  const lift=spread*accent
  const z=mix(body.position.z,rack.front+side/2+24,pull)
  body.position.z=mix(z,target.z,spread)+lift*38
  body.position.x=mix(body.position.x,target.x,spread)-target.x*lift*38/D
  body.position.y+=spread*6+lift*16
  body.rotation.x=.105*spread
  body.rotation.z*=1-spread
  body.rotation.y-=spread*target.angle
}
export const openMs=325,closeMs=255
