import React from 'react'

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))

// The drag-across-cabinets gesture is already paced by its edge dwell.
// Keep its existing presentation, including the live model in hand.
export function slideHeldAlbum(stage,view,direction){
  if(!view||reduced()||!stage.animate)return
  const old=view.snapshot(),width=stage.clientWidth,travel=direction*width
  const timing={duration:360,easing:'cubic-bezier(.22,.7,.25,1)'}
  old.className='outgoing'
  Object.assign(old.style,{left:stage.offsetLeft+'px',top:(stage.offsetTop+view.canvas.offsetTop)+'px',width:width+'px',height:view.canvas.clientHeight+'px',maskImage:getComputedStyle(view.canvas).maskImage})
  stage.parentElement.appendChild(old)
  const out=old.animate([{transform:'translate3d(0,0,0)'},{transform:`translate3d(${-travel}px,0,0)`}],timing)
  const incoming=stage.animate([{transform:`translate3d(${travel}px,0,0)`},{transform:'translate3d(0,0,0)'}],timing)
  out.oncancel=out.onfinish=()=>old.remove()
  incoming.addEventListener('finish',()=>old.remove(),{once:true})
  incoming.addEventListener('cancel',()=>{out.cancel();old.remove()},{once:true})
  return incoming
}

// Position is in cabinet widths, not pixels. Retargeting never resets velocity.
export function cabinetTarget(position,target,direction,count){
  const remaining=target-position
  const reversing=Math.abs(remaining)>.0001&&Math.sign(remaining)!==direction
  const next=reversing?(direction<0?Math.floor(position+1e-6):Math.ceil(position-1e-6)):target+direction
  return clamp(next,0,count-1)
}

// Critically damped motion with an analytic step and a capped travel speed.
// An ordinary one-cabinet trip settles in roughly the original 360 ms.
export function advanceCabinet(axis,seconds,count){
  const t=clamp(seconds,0,.05),k=22,max=7.5
  const delta=axis.position-axis.target,c=axis.velocity+k*delta,e=Math.exp(-k*t)
  const next=axis.target+(delta+c*t)*e
  axis.velocity=clamp((axis.velocity-k*c*t)*e,-max,max)
  axis.position=clamp(axis.position+clamp(next-axis.position,-max*t,max*t),0,count-1)
  if(axis.position===0&&axis.velocity<0||axis.position===count-1&&axis.velocity>0)axis.velocity=0
  if(Math.abs(axis.position-axis.target)<.003&&Math.abs(axis.velocity)<.08){
    axis.position=axis.target;axis.velocity=0;return true
  }
  return false
}

// A clipped strip of transient captures. Only the pages intersecting the
// stage are retained; the same WebGL room renders a missing page on demand.
// This avoids a second scene/context or an allocation proportional to target
// distance. The actual interactive stage is restored at the exact destination.
export class CabinetTrack{
  constructor(stage,view){
    this.stage=stage;this.view=view;this.tiles=new Map()
    this.running=false;this.frame=0
  }
  to(from,target,rows){
    this.rows=rows;this.count=Math.ceil(rows.length/3)
    if(this.running){this.axis.target=target;return}
    const stage=this.stage,v=stage.parentElement,canvas=this.view.canvas
    this.axis={position:from,velocity:0,target}
    this.width=stage.clientWidth
    this.height=canvas.clientHeight
    this.bufferWidth=canvas.width;this.bufferHeight=canvas.height
    this.left=Math.max(v.scrollLeft,stage.offsetLeft)
    this.clipWidth=Math.min(v.clientWidth,this.width)
    this.baseX=stage.offsetLeft-this.left
    this.top=stage.offsetTop+canvas.offsetTop
    this.mask=getComputedStyle(canvas).maskImage
    this.layer=document.createElement('div')
    this.layer.setAttribute('aria-hidden','true')
    Object.assign(this.layer.style,{position:'absolute',pointerEvents:'none',overflow:'hidden',
      left:this.left+'px',top:this.top+'px',width:this.clipWidth+'px',height:this.height+'px'})
    v.appendChild(this.layer)
    this.livePage=from
    this.previousVisibility=stage.style.visibility
    this.running=true
    try{
      this.add(from,this.view.snapshot())
      stage.style.visibility='hidden'
      this.paint()
    }catch(error){this.recover(error);return}
    this.last=performance.now()
    this.frame=requestAnimationFrame(t=>this.tick(t))
  }
  add(page,canvas){
    const previous=this.tiles.get(page)
    if(previous){previous.canvas.remove();previous.canvas.width=previous.canvas.height=0}
    canvas.className='outgoing'
    Object.assign(canvas.style,{left:'0',top:'0',width:this.width+'px',height:this.height+'px',maskImage:this.mask})
    this.layer.appendChild(canvas)
    this.tiles.set(page,{canvas,epoch:this.view.textureEpoch})
  }
  // Capture and position tiles in the same frame, then free every tile which
  // no longer intersects the clipped viewport, even on a very long jump.
  paint(){
    const x=this.axis.position
    const start=Math.max(0,Math.floor(x-this.baseX/this.width+1e-7))
    const end=Math.min(this.count-1,Math.ceil(x+(this.clipWidth-this.baseX)/this.width-1e-7)-1)
    for(const [p,tile] of this.tiles)if(p<start||p>end){tile.canvas.remove();tile.canvas.width=tile.canvas.height=0;this.tiles.delete(p)}
    for(let p=start;p<=end;p++){
      const tile=this.tiles.get(p)
      if(!tile||tile.epoch!==this.view.textureEpoch){
        this.view.preloadCabinets(this.rows,p)
        this.add(p,this.view.cabinetSnapshot(this.rows,p))
        this.livePage=p
      }
      this.tiles.get(p).canvas.style.transform='translate3d('+((p-x)*this.width+this.baseX)+'px,0,0)'
    }
  }
  tick(now){
    this.frame=0
    if(!this.running)return
    // Do not stretch stale captures if the responsive camera has been resized.
    if(reduced()||this.width!==this.stage.clientWidth||this.bufferWidth!==this.view.canvas.width||this.bufferHeight!==this.view.canvas.height){this.settle();return}
    const done=advanceCabinet(this.axis,(now-this.last)/1000,this.count)
    this.last=now
    try{this.paint()}catch(error){this.recover(error);return}
    if(done)this.settle()
    else this.frame=requestAnimationFrame(t=>this.tick(t))
  }
  recover(error){
    console.warn('Cabinet transition capture failed',error)
    this.livePage=null
    this.settle()
  }
  settle(){
    if(!this.running)return
    const p=this.axis.target
    try{
      if(this.livePage!==p)this.view.renderCabinet(this.rows,p)
      else this.view.renderNow()
      this.livePage=p
      this.axis.position=p;this.axis.velocity=0
    }finally{
      this.cancel()
      this.view.wake()
    }
  }
  // Used when the room is repopulated by a different interaction or unmounted.
  cancel(){
    if(this.frame)cancelAnimationFrame(this.frame)
    this.frame=0
    if(this.layer)this.layer.remove()
    for(const tile of this.tiles.values())tile.canvas.width=tile.canvas.height=0
    this.tiles.clear();this.layer=null
    if(this.running)this.stage.style.visibility=this.previousVisibility
    this.running=false
  }
}
let audio
export function clickSound(){
  if(!window.AudioContext||reduced())return
  try{
    const ctx=audio??=new AudioContext()
    if(ctx.state==='suspended')ctx.resume().catch(()=>{})
    const osc=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime
    osc.frequency.setValueAtTime(790,now)
    osc.frequency.exponentialRampToValueAtTime(175,now+.045)
    gain.gain.setValueAtTime(.056,now)
    gain.gain.exponentialRampToValueAtTime(.0001,now+.07)
    osc.connect(gain).connect(ctx.destination)
    osc.start(now);osc.stop(now+.08)
  }catch{/* audio is optional */}
}

// WheelEvent exposes deltas and timestamps, but no native trackpad gesture
// phase. Keep a latch for the active stroke, including its momentum tail.
// Only a quiet interval, a fresh impulse after decay, or a committed
// reversal may release it. A few opposite-sign jitter packets cannot.
export function cabinetWheel(){
  let last=null,previous=0,decay=0,locked=0,amount=0
  return (dx,now,edge)=>{
    const sign=Math.sign(dx),speed=Math.abs(dx)
    const gap=last===null?Infinity:now-last
    const tail=sign===locked&&(speed<=5||decay>=3&&speed<=previous)
    const quiet=gap>=95&&speed>=8&&!tail
    const idle=gap>165&&(gap>=500||!tail||!locked)
    const renewed=gap>=55&&decay>=3&&previous<=5&&speed>=12&&speed>=previous*3
    if(idle||quiet||renewed){locked=0;amount=0;decay=0}
    else if(sign===locked&&speed<=previous&&previous>0)decay++
    else decay=0
    last=now;previous=speed

    if(sign===locked){amount=0;return {consume:true}}
    if(!edge){amount=0;return {consume:false}}
    if(Math.sign(amount)!==sign)amount=0
    amount+=dx
    if(Math.abs(amount)<=45)return {consume:true}
    locked=sign;amount=0;decay=0
    return {consume:true,direction:sign}
  }
}
export function useCabinetSwipe(viewport,stage,navigate,disabled,travelling=()=>false){
  const callback=React.useRef(),motion=React.useRef()
  callback.current=navigate
  motion.current=travelling
  React.useEffect(()=>{
    if(disabled)return
    const v=viewport.current
    const gesture=cabinetWheel()
    let start
    function atEdge(dx){
      // CSS transforms transiently enlarge scrollWidth during slide().
      // When the resting stage fits, that overflow is not room to pan.
      if(motion.current()||stage.current.clientWidth<=v.clientWidth+1)return true
      return dx>0?v.scrollLeft+v.clientWidth>=v.scrollWidth-1:v.scrollLeft<=1
    }
    function step(dx){
      if(!callback.current(Math.sign(dx))&&!reduced())
        stage.current.animate?.([{transform:'translateX(0)'},{transform:'translateX('+(-Math.sign(dx)*10)+'px)'},{transform:'translateX(0)'}],{duration:260})
    }
    function wheel(e){
      if(e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY))return
      const dx=e.deltaX*(e.deltaMode===1?16:e.deltaMode===2?v.clientWidth:1)
      const result=gesture(dx,e.timeStamp,atEdge(dx))
      if(result.consume)e.preventDefault()
      if(result.direction)step(result.direction)
    }
    function down(e){start=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY,left:atEdge(-1),right:atEdge(1)}:null}
    function up(e){
      if(!start)return
      const dx=start.x-e.changedTouches[0].clientX,dy=start.y-e.changedTouches[0].clientY
      if(Math.abs(dx)>Math.max(50,Math.abs(dy)*1.4)&&(dx>0?start.right:start.left))step(dx)
      start=null
    }
    v.addEventListener('wheel',wheel,{passive:false})
    v.addEventListener('touchstart',down,{passive:true})
    v.addEventListener('touchend',up)
    return ()=>{
      v.removeEventListener('wheel',wheel)
      v.removeEventListener('touchstart',down)
      v.removeEventListener('touchend',up)
    }
  },[disabled])
}
