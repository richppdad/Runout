import React from 'react'

// A stable callback ref scopes both effects to the mounted surface.
export function useClearGlass(follow=false){
  const dispose=React.useRef()
  return React.useCallback(node=>{
    dispose.current?.()
    dispose.current=null
    if(!node)return
    node.setAttribute('data-clear',follow?'follow':'static')
    const removeLens=attachLens(node)
    const removeFollow=follow?attachFollow(node):null
    dispose.current=()=>{
      removeFollow?.()
      removeLens?.()
      node.removeAttribute('data-clear')
    }
  },[follow])
}

const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
// Signed distance and analytic normal for a rounded rectangle.
function bevel(x,y,w,h,r,band){
  const px=x-w/2,py=y-h/2;
  const qx=Math.abs(px)-(w/2-r),qy=Math.abs(py)-(h/2-r);
  const ax=Math.max(qx,0),ay=Math.max(qy,0),mag=Math.hypot(ax,ay);
  const dist=mag+Math.min(Math.max(qx,qy),0)-r;
  if(dist<=-band)return [128,128];
  let nx=0,ny=0;
  if(mag>1e-6){nx=Math.sign(px)*ax/mag;ny=Math.sign(py)*ay/mag;}
  else if(qx>qy)nx=Math.sign(px);else ny=Math.sign(py);
  const strength=smooth(1-Math.max(-dist,0)/band);
  return [Math.round(128-108*nx*strength),Math.round(128-108*ny*strength)];
}
function displacementMap(w,h,r,band){
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.ceil(w*.5));c.height=Math.max(1,Math.ceil(h*.5));
  const ctx=c.getContext('2d');if(!ctx)return null;
  const image=ctx.createImageData(c.width,c.height);
  for(let yy=0;yy<c.height;yy++)for(let xx=0;xx<c.width;xx++){
    const [red,green]=bevel((xx+.5)*w/c.width,(yy+.5)*h/c.height,w,h,r,band);
    const i=(yy*c.width+xx)*4;
    image.data[i]=red;image.data[i+1]=green;image.data[i+2]=128;image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  return c.toDataURL('image/png');
}

let lensId=0
function svg(tag,attrs){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [name,value] of Object.entries(attrs))node.setAttribute(name,String(value))
  return node
}

function attachLens(node){
  // Safari and Firefox can accept the CSS syntax without rendering the SVG backdrop.
  if(!/Chrom(e|ium)\//.test(navigator.userAgent)||/CriOS|EdgiOS/.test(navigator.userAgent)||
    !window.CSS?.supports('backdrop-filter','url("#clear-test")')||!window.ResizeObserver)return
  const defs=document.getElementById('clear-lenses')
  if(!defs)return
  let timer,signature,filter
  function remove(){
    filter?.remove()
    filter=null
    signature=null
    node.style.removeProperty('--cg-lens')
  }
  function update(){
    const w=node.clientWidth+2,h=node.clientHeight+2
    if(w<10||h<10)return
    const r=Math.min(parseFloat(getComputedStyle(node).borderTopLeftRadius)||0,w/2,h/2)
    const key=[w,h,Math.round(r*10)].join(':')
    if(signature===key)return
    const band=Math.min(h*.24,Math.max(5,Math.min(10,h*.14)))
    try{
      const map=displacementMap(w,h,r,band)
      if(!map)return remove()
      const id='runout-clear-lens-'+(++lensId)
      const next=svg('filter',{id,x:0,y:0,width:'100%',height:'100%',
        'color-interpolation-filters':'sRGB',filterUnits:'objectBoundingBox',primitiveUnits:'userSpaceOnUse'})
      next.append(svg('feImage',{x:0,y:0,width:w,height:h,preserveAspectRatio:'none',result:'map',href:map}),
        svg('feDisplacementMap',{in:'SourceGraphic',in2:'map',scale:h>100?8:10,xChannelSelector:'R',yChannelSelector:'G'}))
      defs.appendChild(next)
      node.style.setProperty('--cg-lens','url("#'+id+'")')
      filter?.remove()
      filter=next
      signature=key
    }catch{remove()}
  }
  const observer=new ResizeObserver(()=>{
    clearTimeout(timer)
    timer=setTimeout(update,90)
  })
  observer.observe(node)
  return ()=>{observer.disconnect();clearTimeout(timer);remove()}
}

const clamp=value=>Math.max(0,Math.min(100,value))
export function attachFollow(node){
  return trackFollow(node,false)
}

// The inspector shares the pointer tracker but never installs a glass lens.
export function attachMatteFollow(node){
  return trackFollow(node,true)
}

function trackFollow(node,matte){
  const fine=window.matchMedia('(hover:hover) and (pointer:fine)')
  const reduced=window.matchMedia('(prefers-reduced-motion:reduce)')
  const prefix=matte?'--matte-':'--lg-',unit=matte?'px':'%',inertia=matte?80:48
  let x,y,tx,ty,alpha,frame=0,previous=0
  function write(){
    node.style.setProperty(prefix+'x',x.toFixed(2)+unit)
    node.style.setProperty(prefix+'y',y.toFixed(2)+unit)
    if(matte)node.style.setProperty('--matte-alpha',alpha)
  }
  function tick(time){
    const dt=previous?Math.min(Math.max(time-previous,1),45):16
    const mix=1-Math.exp(-dt/inertia)
    x+=(tx-x)*mix
    y+=(ty-y)*mix
    if(Math.abs(tx-x)<.15)x=tx
    if(Math.abs(ty-y)<.15)y=ty
    write()
    previous=time
    frame=x!==tx||y!==ty?requestAnimationFrame(tick):0
  }
  function move(event){
    if(!fine.matches||reduced.matches||event.pointerType==='touch')return
    const rect=node.getBoundingClientRect()
    if(!rect.width||!rect.height)return
    const oldAlpha=alpha
    const dx=event.clientX-rect.left,dy=event.clientY-rect.top
    if(matte){
      tx=Math.max(0,Math.min(rect.width,dx))
      ty=Math.max(0,Math.min(rect.height,dy))
      // Once the 200 × 152 px highlight misses the ring, stop tracking its position.
      const distance=Math.min(tx/100,(rect.width-tx)/100,ty/76,(rect.height-ty)/76)
      if(distance>=1)return leave()
      alpha=smooth(1-distance).toFixed(3)
    }else{
      tx=clamp(100*dx/rect.width)
      ty=clamp(100*dy/rect.height)
    }
    if(x===undefined){x=tx;y=ty;write()}
    else if(!frame&&(x!==tx||y!==ty||alpha!==oldAlpha)){previous=0;frame=requestAnimationFrame(tick)}
  }
  function leave(){
    if(frame)cancelAnimationFrame(frame)
    frame=0
    if(matte&&x!==undefined)node.style.setProperty('--matte-alpha','0')
    x=undefined // Keep the last CSS position while the reflection fades.
  }
  function reset(){
    leave()
    node.style.removeProperty(prefix+'x')
    node.style.removeProperty(prefix+'y')
    if(matte)node.style.removeProperty('--matte-alpha')
  }
  node.addEventListener('pointerenter',move,{passive:true})
  node.addEventListener('pointermove',move,{passive:true})
  node.addEventListener('pointerleave',leave)
  if(matte)node.addEventListener('pointercancel',leave)
  for(const query of [fine,reduced])query.addEventListener?.('change',reset)
  return ()=>{
    node.removeEventListener('pointerenter',move)
    node.removeEventListener('pointermove',move)
    node.removeEventListener('pointerleave',leave)
    if(matte)node.removeEventListener('pointercancel',leave)
    for(const query of [fine,reduced])query.removeEventListener?.('change',reset)
    reset()
  }
}
