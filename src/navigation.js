import React from 'react'

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
const easing='cubic-bezier(.22,.7,.25,1)'

// Only one WebGL context. The outgoing cabinet becomes a short-lived bitmap.
export function slide(stage,view,direction,unlock){
  if(!view||reduced()||!stage.animate)return
  const old=view.snapshot()
  const layer=stage.parentElement
  old.className='outgoing'
  const width=stage.clientWidth
  Object.assign(old.style,{left:stage.offsetLeft+'px',top:stage.offsetTop+'px',width:width+'px',height:stage.clientHeight+'px'})
  layer.appendChild(old)
  const travel=direction*width
  const out=old.animate([{transform:'translate3d(0,0,0)'},{transform:'translate3d('+(-travel)+'px,0,0)'}],{duration:360,easing})
  out.oncancel=out.onfinish=()=>old.remove()
  stage.animate([{transform:'translate3d('+travel+'px,0,0) scale('+(unlock ? .963 : 1)+')',opacity:unlock ? .3 : 1},
    {transform:'translate3d(0,0,0) scale(1)',opacity:1}],{duration:unlock?400:360,easing})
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
export function useCabinetSwipe(viewport,stage,navigate,disabled){
  const callback=React.useRef()
  callback.current=navigate
  React.useEffect(()=>{
    if(disabled)return
    const v=viewport.current
    let last=0,amount=0,turned=false,start
    function atEdge(dx){
      return dx>0?v.scrollLeft+v.clientWidth>=v.scrollWidth-1:v.scrollLeft<=1
    }
    function step(dx){
      if(!callback.current(Math.sign(dx))&&!reduced())
        stage.current.animate?.([{transform:'translateX(0)'},{transform:'translateX('+(-Math.sign(dx)*10)+'px)'},{transform:'translateX(0)'}],{duration:260})
    }
    function wheel(e){
      if(e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY))return
      const now=performance.now()
      if(now-last>165||Math.sign(e.deltaX)!==Math.sign(amount)){amount=0;turned=false}
      last=now
      if(!turned&&!atEdge(e.deltaX))return
      e.preventDefault()
      if(turned)return
      amount+=e.deltaX*(e.deltaMode===1?16:1)
      if(Math.abs(amount)>45){turned=true;step(amount)}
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
