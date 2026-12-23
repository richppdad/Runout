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

// All positions are in album units, except projected shelf limits (mm).
// anchor is the slot under the entering pointer. Clamping the strip, not the
// selection, lets the cursor reach the first and last cover without wrapping.
export function createRibbon(cells,index,origin,left,right,scale){
  if(!cells[index]||cells.length<2||cells[index].small||right<=left||scale<=0)return
  const width=right-left
  const reach=Math.min(202,width*.46)
  const run=width-reach-32
  if(run<36)return
  const pitch=clamp(46/scale,100,142)
  const slots=Math.max(2,1+Math.round(run/pitch))
  const count=Math.min(cells.length,slots)
  const stride=Math.min(run/(count-1),count<slots?130:Infinity)
  const start=clamp(origin-(index+.45)*stride,left+16,right-reach-16-(count-1)*stride)
  const anchor=clamp(Math.round((origin-start)/stride-.45),0,count-1)
  return {cells,entryUid:cells[index].item.uid,index,position:index,target:index,
    left,right,start,scale,stride,count,anchor,reach}
}

export function offsetOf(r){
  // A pointer may acquire a partially folded tip outside the main slots.
  // Release the fractional overhang as that tip approaches a physical end.
  const end=r.cells.length-1-r.position
  const anchor=clamp(r.anchor,-r.position,r.count-1+end)
  return clamp(r.position-anchor,0,r.cells.length-r.count)
}

// Window boundaries also determine whether to allow time to turn a
// face-out sleeve. A displayed album outside the window never adds a pause.
export function windowOf(r){
  const offset=offsetOf(r)
  const first=Math.floor(offset),last=Math.ceil(offset)+r.count-1
  let mixed=false
  for(let i=first;i<=last;i++)if(r.cells[i].item.face){mixed=true;break}
  return {first,last,mixed}
}

export function scrollRibbon(r,delta){
  if(!Number.isFinite(delta)||!delta)return
  // A reverse stroke brakes the old motion immediately. Never build up a
  // backlog of more than half a window, even with a high-rate trackpad.
  const lead=Math.min(r.count*.5,7)
  const start=(r.target-r.position)*delta<0?r.position:r.target
  r.target=clamp(clamp(start+delta,r.position-lead,r.position+lead),0,r.cells.length-1)
  r.keyboard=false
}

export function advanceRibbon(r,dt,reduce){
  const gap=r.target-r.position
  const step=gap*(1-Math.exp(-21*dt))
  // Keep multiple covers in common between consecutive frames.
  if(reduce||Math.abs(gap)<.002)r.position=r.target
  else r.position+=clamp(step,-.94,.94)
  if(!r.keyboard)r.index=Math.round(r.position)
  return r.position!==r.target
}

export function selectRibbon(r,index){
  // Re-anchor a deliberate pointer pick without translating the strip.
  r.anchor=index-offsetOf(r)
  r.index=r.target=r.position=index
  r.keyboard=false
}
export function stepRibbon(r,direction){
  r.keyboard=true
  r.index=r.target=clamp(r.index+direction,0,r.cells.length-1)
}

// Each entering/leaving cover turns edge-on in the last few millimetres
// of the opening. Both limits are continuous functions of fractional offset.
// No scaling, transparent copies or clipping planes are involved.
export function placeLeaf(r,index,leaf){
  const q=index-offsetOf(r)
  const slot=clamp(q,0,r.count-1)
  const u=slot/(r.count-1)
  const turn=Math.min(1,Math.abs(q-slot))
  let fold=r.start+slot*r.stride
  if(q<0)fold-=11*turn
  if(q>slot)fold+=(r.reach-5)*turn
  const sweep=(.49+.12*u)*(1-turn)*Math.min(1,r.reach/202)
  const angle=sweep+Math.atan(fold/D)
  const depth=rack.front+side+34
  leaf.angle=angle
  leaf.fold=fold
  leaf.x=fold*(1-depth/D)+Math.sin(angle)*side/2
  leaf.z=depth-Math.cos(angle)*side/2
}

const ease=t=>t*t*(3-2*t)
const mix=(a,b,t)=>a+(b-a)*t
// Pull straight out until the rear corners clear the board. A face-out LP
// presents its front, while a spine presents the reverse print.
export function poseFan(body,target,progress,accent){
  const pull=ease(Math.min(1,progress/.43))
  // Turn a displayed cover within its own footprint before narrowing the
  // gap to its next neighbour. The following spine may lean into that gap.
  const face=target.cell.item.face
  const turn=ease(clamp((progress-.43)/.21,0,1))
  const start=target.mixed?.64:.43
  const spread=ease(Math.max(0,(progress-start)/(1-start)))
  const lift=spread*accent
  const z=mix(body.position.z,rack.front+side/2+24,pull)
  body.position.z=mix(z,target.z,spread)+lift*38
  body.position.x=mix(body.position.x,target.x,spread)-target.x*lift*38/D
  body.position.y+=spread*5+(face?turn*14:0)+lift*14
  body.rotation.x=mix(face?body.rotation.x*(1-turn):body.rotation.x,.085,spread)
  body.rotation.z*=1-spread
  body.rotation.y+=(face?turn*Math.PI/2:0)-spread*target.angle
}
// Keep the short original pull for a few spines and give longer throws
// and the extra turn on mixed shelves a little more travel time.
export function fanDuration(count,mixed,closing){
  const extra=clamp((count-5)*6,0,75)+(mixed?95:0)
  return closing?255+extra*.75:325+extra
}
