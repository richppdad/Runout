import * as THREE from 'three'
import {frame,rack,desk,units,modules,shelfY,speakerContact,revision} from './Dimensions.js'
import {environment,release} from './Environment.js'
import {Workshop} from './Models.js'
import {layout,clamp,sizes,smallY,deskAngle,alongDesk,columnX} from './collection.js'

export const {width:W,height:H,eye,distance:frontZ}=frame
export const base=eye+H/2-frame.offset
export const planeFactor=frontZ/(frontZ+rack.pointerInset)
export function camera(){
  const fov=360/Math.PI*Math.atan(H/(2*frontZ))
  const cam=new THREE.PerspectiveCamera(fov,W/H,frame.near,frame.far)
  cam.position.set(0,eye,frontZ)
  cam.setViewOffset(W,H,0,eye+H/2-base,W,H)
  cam.updateMatrixWorld()
  return cam
}
export function lightScene(display=false){
  const scene=new THREE.Scene()
  const keyLight=new THREE.DirectionalLight(0xffe6c7,display?2.05:1.29)
  keyLight.position.set(-3,6,8)
  const fill=new THREE.DirectionalLight(0xfff2e1,display?.62:.33)
  fill.position.set(6,0,4)
  scene.add(new THREE.HemisphereLight(0xfff5e7,0xf0c6aa,display?1.56:1.22),keyLight,fill)
  // The two broad sources shade only the dynamic media. The furniture
  // already contains the Cycles light transport in its unique UV set.
  return scene
}
// The same table plane drives geometry, ray intersection and DOM targets.
const sin=Math.sin(deskAngle),cos=Math.cos(deskAngle)
export function tablePoint(x,along,lift=0){
  return {x,y:smallY-along*sin+lift*cos,z:rack.back+along*cos+lift*sin}
}
export function project({x,y,z}){
  const k=frontZ/(frontZ-z)
  return {x:x*k,y:base-eye+(eye-y)*k}
}
export function tableRect(slot,w=182,h=140,lift=0){
  const x=columnX(slot),along=alongDesk(slot)
  const back=project(tablePoint(x,along-h/2,lift))
  const front=project(tablePoint(x,along+h/2,lift))
  const left=project(tablePoint(x-w/2,along,lift))
  const right=project(tablePoint(x+w/2,along,lift))
  return {left:50+left.x*100/W,width:(right.x-left.x)*100/W,top:back.y*100/H,height:(front.y-back.y)*100/H}
}
export function tablePolygon(slot){
  const whole=slot===undefined
  const x=whole?0:columnX(slot),z=whole?desk.depth/2:alongDesk(slot)
  const w=whole?desk.halfSpan:desk.cell/2-desk.slotInsetX
  const h=whole?desk.depth/2-desk.endInset:desk.step/2-desk.slotInsetZ
  const points=[[-w,-h],[w,-h],[w,h],[-w,h]].map(([dx,dz])=>{
    const p=project(tablePoint(x+dx,z+dz))
    return (50+100*p.x/W)+'% '+(100*p.y/H)+'%'
  })
  return 'polygon('+points.join(',')+')'
}
export function tableSlot(x,y){
  const k=(y-base+eye)/frontZ
  const along=(k*(frontZ-rack.back)-eye+smallY)/(sin+k*cos)
  const local=x*(frontZ-rack.back-along*cos)/frontZ
  if(Math.abs(local)>desk.halfSpan||along<desk.endInset||along>desk.depth-desk.endInset)return -1
  const col=clamp(Math.floor(local/desk.cell+desk.columns/2),0,desk.columns-1)
  const row=clamp(Math.round((alongDesk(0)-along)/desk.step),0,desk.rows-1)
  return row*desk.columns+col
}
export function rest(slot){
  const {item,x,shift,h,w,d,small,inset}=slot
  if(small)return {...tablePoint(x,slot.along,d/2),angle:0,tilt:deskAngle-Math.PI/2}
  const angle=Math.asin(shift/h)
  const tilt=item.face?rack.faceTilt:0
  const halfH=(h*Math.cos(angle)*Math.cos(tilt)+w*Math.sin(angle)+d*Math.abs(Math.sin(tilt)))/2
  // Face-out sleeves rest with the top edge against the back panel.
  const z=!item.face?-inset-d/2:rack.back+(d*Math.cos(tilt)-h*Math.sin(tilt))/2+rack.wallGap
  return {x:x-shift/2,y:halfH+rack.lift,z,angle,tilt}
}
export function hit(slot,j,cells=[]){
  const dst=rest(slot), {small,shift,h,step}=slot
  if(small)return tableRect(slot.item.slot??slot.index,slot.w+8,h+6,slot.d)
  if(slot.item.face){
    const edge=side=>project({x:slot.w/2,
      y:dst.y+shelfY(j)+side*h/2*Math.cos(dst.tilt)-slot.d/2*Math.sin(dst.tilt),
      z:dst.z+side*h/2*Math.sin(dst.tilt)+slot.d/2*Math.cos(dst.tilt)})
    const a=edge(1),b=edge(-1)
    const x=project(dst).x
    return {left:50+100*(x-b.x)/W,width:200*b.x/W,top:100*a.y/H,height:100*(b.y-a.y)/H}
  }
  const factor=frontZ/(frontZ-dst.z-slot.d/2)
  const mid=base-eye+(eye-shelfY(j)-dst.y)*factor
  const height=h*Math.cos(dst.angle)*factor
  let left=(dst.x-step/2)*factor,right=(dst.x+step/2)*factor
  if(!slot.item.face){
    const prev=cells[slot.index-1],next=cells[slot.index+1]
    const back=dst.x*frontZ/(frontZ-dst.z+slot.d/2)
    const middle=other=>(dst.x*factor+(other.x-other.shift/2)*frontZ/(frontZ+other.inset))/2
    left=prev&&!prev.item.face?middle(prev):Math.min(left-3,back)
    right=next&&!next.item.face?middle(next):Math.max(right+4,back)
  }
  return {left:50+left*100/W,width:(right-left)*100/W,top:100*(mid-height/2)/H,height:100*height/H}
}
export function spring(s,target,dt,k=228,b=24){
  // Substeps bound the integrator even after a long pause in a hidden tab.
  let t=Math.min(dt,.055)
  while(t>0){
    const h=Math.min(t,1/120)
    s.v+=((target-s.x)*k-s.v*b)*h
    s.x+=s.v*h
    t-=h
  }
  if(Math.abs(target-s.x)<.022&&Math.abs(s.v)<.09){s.x=target;s.v=0}
  return s.x
}
const axis=x=>({x,v:0})
const mix=(a,b,t)=>a+(b-a)*t
const smooth=t=>t*t*(3-2*t)

export function pose(model,item,t,tilt=0,vertical=0){
  if(model.userData.disc){
    model.userData.disc.position.x=t*164
    model.userData.sheen.rotation.z=tilt*.39+vertical*.22
    model.userData.edgeShadow.position.x=136+21*t
    model.userData.edgeShadow.visible=t>.1
  }
  if(model.userData.lid)model.userData.lid.rotation.y=-t*2.75
  model.rotation.y=-.11+tilt*.28
  model.rotation.x=.055+vertical*.3
  model.rotation.z=-.019*tilt
}
export class RoomView{
  constructor(canvas,renderer,onFailure){
    this.renderer=renderer||new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'})
    this.renderer.setClearColor(0x000000,0)
    this.renderer.autoClear=false
    this.canvas=canvas
    this.camera=camera()
    this.scene=lightScene()
    this.overlay=lightScene(true)
    this.ortho=new THREE.OrthographicCamera(-W/2,W/2,H/2,-H/2,1,3000)
    this.ortho.position.z=1600
    this.models=new Workshop(()=>this.wake())
    this.abort=new AbortController()
    this.ready=environment(this.renderer,this.abort.signal).then(root=>{
      if(this.disposed){release(root);return}
      this.room=root
      // The two speakers are optional modules. Their floor contacts follow
      // visibility and transforms, leaving the baked floor clean.
      const {x,y,z,width,depth}=speakerContact
      for(const [index,name] of modules.speakers.entries()){
        const speaker=root.getObjectByName(name)
        const pad=this.models.shadow(speaker,width,depth)
        // Child transforms here are local to a metre-based speaker mesh.
        pad.scale.multiplyScalar(1/units.scale)
        pad.position.set((index?x:-x)/units.scale,y/units.scale,z/units.scale)
      }
      this.scene.add(root)
      this.wake()
    }).catch(error=>{
      if(this.disposed)return
      console.error('Runout '+revision,error)
      onFailure?.()
    })
    this.items=new Map()
    this.time=0
    this.reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
    this.motion=matchMedia('(prefers-reduced-motion: reduce)')
    this.onMotion=()=>{this.reduce=this.motion.matches;this.wake()}
    this.motion.addEventListener?.('change',this.onMotion)
    this.resize=new ResizeObserver(()=>{
      const rect=canvas.getBoundingClientRect()
      // Expand only the margins on tall screens. The 2:1 stage remains the
      // interaction coordinate system with exactly the Blender projection.
      const bleed=rect.width?Math.max(0,(W*rect.height/rect.width-H)/2):0
      this.camera.setViewOffset(W,H,0,frame.offset-bleed,W,H+2*bleed)
      this.ortho.top=H/2+bleed
      this.ortho.bottom=-this.ortho.top
      this.ortho.updateProjectionMatrix()
      const dpr=Math.min(devicePixelRatio||1,2,3200/Math.max(rect.width,1))
      this.renderer.setSize(Math.max(1,Math.round(rect.width*dpr)),Math.max(1,Math.round(rect.height*dpr)),false)
      this.wake()
    })
    this.resize.observe(canvas)
    this.wake()
  }
  wake(){
    if(!this.frame&&!this.disposed)this.frame=requestAnimationFrame(t=>this.draw(t))
  }
  populate(rows,page,hold,arriving){
    const keep=new Set()
    for(let j=0;j<3;j++){
      const slots=layout(rows[3*page+j]||[])
      for(const slot of slots){
        const {item,w,d,h}=slot, id=item.uid
        if(id===hold)continue
        keep.add(id)
        const dest=rest(slot)
        if(!slot.small)dest.y+=shelfY(j)
        let node=this.items.get(id)
        if(node&&(node.row!==j||node.face!==item.face||node.format!==item.format)){
          this.removeItem(node)
          node=null
        }
        if(!node){
          const body=this.models.media(item)
          const shadow=this.models.shadow(this.scene,w,slot.small?h:d,slot.small)
          this.scene.add(body)
          const shade=item.face&&!slot.small?this.models.plane(this.scene,this.models.print('haze',true,.68),dest.x,dest.y,rack.back+1.8,w*1.27,h*1.24):null

          node={body,shadow,shade,small:slot.small,format:item.format,row:j,face:item.face,start:dest.x,x:dest.x,dest,glide:1,
            hover:axis(0),arrival:arriving===id&&!this.reduce?0:1,h}
          // Complete the drop from the position of the model in hand.
          // Keep it in front of the cabinet until the neighbours have settled.
          if(node.arrival===0&&this.fore?.item.uid===id){
            const f=this.fore
            node.flight={x:f.x.x+clamp(f.x.v*.035,-64,64),y:f.y.x+clamp(f.y.v*.035,-55,55),
              angle:f.g.rotation.y,scale:f.g.scale.x}
          }
          this.items.set(id,node)
        }
        if(node.dest.x!==dest.x||node.dest.angle!==dest.angle){node.start=node.x;node.startAngle=node.angle??node.dest.angle;node.glide=0}
        node.dest=dest
        if(slot.small){
          const p=tablePoint(slot.x,slot.along,.4)
          node.shadow.position.set(p.x,p.y,p.z)
          node.shadow.rotation.x=dest.tilt
        }
        if(!item.face)this.models.recess(node.body,slot.index)
        const left=slots[slot.index-1],right=slots[slot.index+1]
        node.interior=!node.face&&left&&!left.item.face&&right&&!right.item.face&&
          slot.x-left.x<4.2&&right.x-slot.x<4.2&&left.item.uid!==hold&&right.item.uid!==hold
        node.neighbours=[left?.item.uid,right?.item.uid]
      }
    }
    for(const [id,n] of this.items)if(!keep.has(id)){
      this.removeItem(n)
      this.items.delete(id)
    }
    const landing=this.items.get(arriving)
    if(landing){
      landing.needsRoom=!!landing.flight||[...this.items.values()].some(n=>n.row===landing.row&&n.glide<1)
    }
    this.wake()
  }
  removeItem(n){
    this.scene.remove(n.body,n.shadow)
    if(n.shade)this.scene.remove(n.shade)
  }
  renderNow(){
    this.renderer.clear()
    this.renderer.render(this.scene,this.camera)
  }
  snapshot(){
    // Copy in the same task as rendering. WebGL need not preserve its buffer.
    const copy=document.createElement('canvas')
    copy.width=this.canvas.width
    copy.height=this.canvas.height
    this.renderNow()
    copy.getContext('2d').drawImage(this.canvas,0,0)
    return copy
  }
  highlight(id){this.hot=id;this.wake()}
  show(item,kind,at={x:0,y:0}){
    if(this.fore)this.overlay.remove(this.fore.g)
    if(this.fore)this.overlay.remove(this.fore.cast)
    this.fore=null
    if(item){
      const spine=kind==='drag'&&item.format==='LP'&&!item.face
      const g=this.models.media({...item,face:!spine},kind==='view'||item.format==='Кассета')
      const cast=this.models.plane(this.overlay,this.models.print('haze',true,.92),0,0,-500,1,1)
      cast.renderOrder=-2
      this.overlay.add(g)
      this.fore={item,kind,g,cast,spine,x:axis(at.x),y:axis(at.y),target:at,t:0,tilt:axis(0),up:axis(0)}
    }
    this.wake()
  }
  point(x,y){
    if(this.fore){this.fore.target={x,y};this.wake()}
  }
  draw(now){
    this.frame=null
    const dt=now-this.time>80?1/60:clamp((now-this.time)/1000,.001,.04)
    this.time=now
    let moving=false
    for(const [id,n] of this.items){
      const z=this.hot===id?(n.small?16:n.face?9:34):0
      const pull=this.reduce?z:Math.max(0,spring(n.hover,z,dt))
      n.glide=this.reduce?1:Math.min(1,n.glide+dt/.255)
      n.arrival=this.reduce?1:Math.min(1,n.arrival+dt/.6)
      n.x=mix(n.start,n.dest.x,smooth(n.glide))
      const travel=1-smooth(clamp((n.arrival-.47)/.53,0,1))
      const fly=n.flight?1-smooth(clamp(n.arrival/.47,0,1)):0
      const angle=n.dest.tilt
      const rocking=Math.sin(n.arrival*Math.PI*3)*(1-n.arrival)**2
      n.angle=mix(n.startAngle??n.dest.angle,n.dest.angle,smooth(n.glide))
      // Swing in front of the row. Once seated, only slide along the free depth axis.
      const roll=n.angle+rocking*.044*fly
      n.body.rotation.set(angle,n.face?0:-Math.PI/2,roll,'ZXY')
      const reach=n.face&&!n.small?682:531
      const worldZ=n.small?n.dest.z+pull*sin+travel*80:n.dest.z+pull+travel*(n.needsRoom?reach:Math.min(63,reach))
      // Seating is a translation along the sleeve depth. Finish the lift
      // before touching the inclined neighbours, including in reduced motion.
      const lift=n.small?pull*cos+travel*52:n.face?travel*12:n.needsRoom?2*smooth(clamp((travel-.77)/.23,0,1)):0
      const floorY=n.small?smallY:shelfY(n.row)
      const seat=floorY+(n.h*Math.cos(n.angle)+sizes.LP[2]*Math.sin(n.angle))/2+rack.lift
      n.body.position.set(n.x,(n.face?n.dest.y:seat)+lift,worldZ)
      if(n.flight){
        const sc=(frontZ-worldZ)/frontZ
        const initialY=eye+(n.flight.y+base-eye-H/2)*sc
        n.body.position.x=mix(n.x,n.flight.x*sc,fly)
        n.body.position.y=mix(n.body.position.y,initialY,fly)
        n.body.rotation.y=mix(n.face?0:-Math.PI/2,n.flight.angle,fly)
        n.body.rotation.x=mix(angle,0,fly)
        n.body.scale.setScalar(mix(1,n.flight.scale*sc,fly))
        if(!fly)n.flight=null
      }
      if(!n.face)n.body.scale.y=n.body.scale.x*n.h/sizes.LP[1]
      if(n.shade){
        n.shade.position.x=n.x
        n.shade.visible=n.arrival>.6
      }
      const gap=n.face?0:Math.sin(n.angle)*n.h/2
      if(!n.small)n.shadow.position.set(n.x+gap,.33+floorY,n.dest.z+pull*.35+(n.face?-n.h*Math.sin(n.dest.tilt)/2:0))
      // Dense rows hide the two 315 mm sides, but reveal them as soon as
      // a sleeve comes forward or one of its neighbours leaves.
      const compact=n.interior&&n.arrival===1&&n.glide===1&&!pull&&(!this.hot||!n.neighbours.includes(this.hot))
      if(!n.face)for(const part of n.body.children)part.visible=!!(!compact||part.userData.spine||n.row===1&&part.userData.top)
      n.shadow.visible=n.arrival>.7&&!compact
      if(n.glide<1||n.arrival<1||(!this.reduce&&(n.hover.x!==z||n.hover.v!==0)))moving=true
    }
    const r=this.renderer
    r.clear()
    r.render(this.scene,this.camera)
    if(this.room&&!this.canvas.dataset.ready)this.canvas.dataset.ready="true"
    const f=this.fore
    if(f){
      const view=f.kind==='view', [w,h]=sizes[f.item.format]
      const dt2=this.reduce?1:dt
      f.t=Math.min(1,f.t+dt2/.68)
      const t=smooth(clamp(f.t*1.45,0,1))
      const mobile=matchMedia('(max-width:760px),(max-aspect-ratio:1/1)').matches&&!matchMedia('(max-height:500px) and (orientation:landscape)').matches
      const tx=view?(mobile?0:-W*.215):f.target.x,ty=view?0:f.target.y
      const x=this.reduce?tx:spring(f.x,tx,dt,view?158:330,view?22:30)
      const y=this.reduce?ty:spring(f.y,ty,dt,view?158:330,view?22:30)
      const tilt=this.reduce?0:spring(f.tilt,view?clamp(f.target.x/900,-.85,.85):clamp(-f.x.v/3800,-.38,.38),dt)
      const up=this.reduce?0:spring(f.up,view?clamp(-f.target.y/800,-.6,.6):clamp(f.y.v/4000,-.25,.25),dt)
      const lp=f.item.format==='LP',cd=f.item.format==='CD'
      const scale=view?Math.min((mobile?892:805)/h,(mobile?1940:1250)/w/(lp?1.58:cd?2:1.1)):
        f.spine?1.1:Math.min(348/w,305/h)
      const open=view?smooth(clamp((f.t-.28)/.72,0,1)):0
      f.g.scale.setScalar(scale*(.38+t*.62))
      f.g.position.set(x+(lp?-82:cd?55:0)*scale*open,y,0)
      pose(f.g,f.item,open,tilt,up)
      if(f.spine){
        f.g.rotation.set(0,-Math.PI/2+.094+tilt*.055,.054+tilt*.07,'ZXY')
      }else if(!view)f.g.rotation.z+=tilt*.27
      const spread=f.g.scale.x
      const width=f.spine?42:w*(view&&lp?1.66:view&&cd?2.1:1.16)
      f.cast.scale.set(spread*width*1.24,spread*h*1.36,1)
      f.cast.position.set(x+11,y-19,-500)
      f.cast.rotation.z=f.g.rotation.z
      r.clearDepth()
      r.render(this.overlay,this.ortho)
      if(f.t<1||(!this.reduce&&[f.x,f.y,f.tilt,f.up].some(a=>a.v!==0)))moving=true
    }
    if(moving)this.wake()
  }
  destroy(){
    this.disposed=true
    this.motion.removeEventListener?.('change',this.onMotion)
    this.resize.disconnect()
    delete this.canvas.dataset.ready
    if(this.frame)cancelAnimationFrame(this.frame)
    this.abort.abort()
    if(this.room)release(this.room)
    this.models.dispose()
    this.renderer.dispose()
  }
}
