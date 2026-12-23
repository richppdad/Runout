import {prepareJewel,uploadPrints,poseJewel,jewelTarget,revealJewel,withdrawJewel} from './Jewel.js'
import {jewelShadow,placeShadow,deskShade} from './JewelShadow.js'
import {prepareVinyl,poseVinyl,vinylShadow,vinylTarget,withdrawVinyl} from './Vinyl.js'
import * as THREE from 'three'
import {frame,rack,desk,units,modules,shelfY,speakerContact,revision} from './Dimensions.js'
import {environment,release} from './Environment.js'
import {FanLayer} from './FanLayer.js'
import {poseFan,placeLeaf,offsetOf,scrollRibbon,advanceRibbon,selectRibbon,stepRibbon,windowOf,fanDuration} from './Fan.js'
import {Workshop} from './Models.js'
import {layout,clamp,sizes,smallY,deskAngle,alongDesk,columnX,catalog} from './collection.js'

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
  const dst=rest(slot), {small,h,step}=slot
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
  const prev=cells[slot.index-1],next=cells[slot.index+1]
  const back=dst.x*frontZ/(frontZ-dst.z+slot.d/2)
  const middle=other=>(dst.x*factor+(other.x-other.shift/2)*frontZ/(frontZ+other.inset))/2
  left=prev&&!prev.item.face?middle(prev):Math.min(left-3,back)
  right=next&&!next.item.face?middle(next):Math.max(right+4,back)
  return {left:50+left*100/W,width:(right-left)*100/W,top:100*(mid-height/2)/H,height:100*height/H}
}
export function spring(s,target,dt,k=228,b=24,epsilon=.022){
  // Substeps bound the integrator even after a long pause in a hidden tab.
  let t=Math.min(dt,.055)
  while(t>0){
    const h=Math.min(t,1/120)
    s.v+=((target-s.x)*k-s.v*b)*h
    s.x+=s.v*h
    t-=h
  }
  if(Math.abs(target-s.x)<epsilon&&Math.abs(s.v)<Math.min(.09,epsilon*5)){s.x=target;s.v=0}
  return s.x
}
const axis=x=>({x,v:0})
const mix=(a,b,t)=>a+(b-a)*t
const smooth=t=>t*t*(3-2*t)

export function pose(model,item,t,tilt=0,vertical=0,turn=tilt){
  if(model.userData.disc){
    poseVinyl(model.userData.disc,t,turn)
    // Less travel on the side already facing away from the viewer.
    model.rotation.set(.055+vertical*(vertical>0 ? .075 : .13),
      -.11+tilt*(tilt<0 ? .061 : .17),-.015*tilt)
    return
  }
  if(model.userData.jewel)return poseJewel(model,t,tilt,vertical)
  model.rotation.y=-.11+tilt*.28
  model.rotation.x=.055+vertical*.3
  model.rotation.z=-.019*tilt
}
// In a closed LP model each of the six planes is axis-aligned in sleeve
// space, with its centre on its outward normal. Cull the back planes before
// submitting the draw, including the reversed axes of face-out albums.
const localEye=new THREE.Vector3(),inverse=new THREE.Quaternion()
function visiblePaper(body,camera){
  localEye.copy(camera.position).sub(body.position)
    .applyQuaternion(inverse.copy(body.quaternion).invert()).divide(body.scale)
  for(const part of body.children){
    const p=part.position
    part.visible=localEye.dot(p)>p.lengthSq()
  }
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
    this.textureEpoch=0
    this.models=new Workshop(()=>{this.textureEpoch++;this.layer?.restore();this.wake()})
    this.abort=new AbortController()
    this.ready=environment(this.renderer,this.abort.signal).then(root=>{
      if(this.disposed){release(root);return}
      this.room=root
      // The two speakers are optional modules. Their floor contacts follow
      // visibility and transforms, leaving the baked floor clean.
      for(const [index,name] of modules.speakers.entries()){
        const speaker=root.getObjectByName(name)
        this.models.speakerShadow(speaker,speakerContact,index?1:-1,units.scale)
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
    this.onMotion=()=>{this.reduce=this.motion.matches;this.restVinyl();this.restJewel();this.wake()}
    this.motion.addEventListener?.('change',this.onMotion)
    this.resize=new ResizeObserver(()=>{
      this.restVinyl()
      this.restJewel()
      this.layer?.dispose()
      this.layer=null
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
    this.ready.then(()=>{
      if(this.disposed)return
      prepareVinyl(this.models,this.renderer,this.ortho,this.overlay)
      prepareJewel(this.models,this.renderer,this.ortho,this.overlay)
    })
  }
  wake(){
    if(!this.frame&&!this.disposed)this.frame=requestAnimationFrame(t=>this.draw(t))
  }
  populate(rows,page,hold,arriving){
    if(this.fan)this.endFan(true)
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
        const left=slots[slot.index-1],right=slots[slot.index+1]
        if(slot.small)node.shadow.rotation.x=dest.tilt
        if(!item.face){
          const projection=other=>other&&!other.item.face&&other.item.uid!==hold&&Math.abs(other.x-slot.x)<4.2
            ?Math.max(0,slot.inset-other.inset):0
          this.models.recess(node.body,(projection(left)+projection(right))/2)
        }
        node.interior=!node.face&&left&&!left.item.face&&right&&!right.item.face&&
          slot.x-left.x<4.2&&right.x-slot.x<4.2&&left.item.uid!==hold&&right.item.uid!==hold
        node.neighbours=[left?.item.uid,right?.item.uid]
      }
    }
    for(const [id,n] of this.items)if(!keep.has(id)){
      this.removeItem(n)
      this.items.delete(id)
    }
    if(this.layer&&keep.size<32){
      this.layer.dispose()
      this.layer=null
    }
    const landing=this.items.get(arriving)
    if(landing){
      landing.needsRoom=!!landing.flight||[...this.items.values()].some(n=>n.row===landing.row&&n.glide<1)
    }
    this.wake()
  }
  contact(n,lift){
    const {shadow,shade,body}=n
    const {x,y,z}=body.position
    const core=shadow.children[0]
    if(n.small){
      // Resolve the case centre along the desk tangent and its normal.
      const [w,h,d]=sizes[n.format]
      const along=(z-rack.back)*cos-(y-smallY)*sin
      const height=Math.max(0,(y-smallY)*cos+(z-rack.back)*sin-d/2)
      const spread=Math.min(1,height/42)
      const p=tablePoint(x,along,.4)
      shadow.position.set(x,p.y,p.z)
      shadow.scale.set(w*1.24+spread*80,h*1.43+spread*80,1)
      if(n.format==='CD')return deskShade(this.models,shadow,height,spread)
      this.models.fade(shadow,'occlusion',.99*(1-spread)**1.6)
      this.models.fade(core,'haze',.93*Math.max(0,1-height/14)**2)
      return
    }
    if(shade){
      shade.position.x=x
      this.models.fade(shade,'haze',.68*Math.max(0,1-(z-n.dest.z)/100))
    }
    // Clip the footprint to the board before FanLayer captures the room.
    const center=n.face?z-n.h*Math.sin(n.dest.tilt)/2:z
    const depth=n.face?111:319
    const back=Math.max(rack.back,center-depth/2),front=Math.min(rack.front,center+depth/2)
    const overlap=Math.max(0,front-back)
    const strength=overlap/depth*Math.max(0,1-lift/10)
    shadow.position.set(x+(n.face?0:Math.sin(n.angle)*n.h/2),shelfY(n.row)+.33,(front+back)/2)
    shadow.scale.y=overlap
    this.models.fade(shadow,'occlusion',.99*strength)
    if(core)this.models.fade(core,'haze',.93*strength)
  }
  removeItem(n){
    this.scene.remove(n.body,n.shadow)
    if(n.shade)this.scene.remove(n.shade)
  }
  renderNow(){
    this.renderer.clear()
    if(this.layer?.room)this.layer.render(this.renderer,this.camera)
    else this.renderer.render(this.scene,this.camera)
  }
  snapshot(render=true){
    // Copy in the same task as rendering. WebGL need not preserve its buffer.
    const copy=document.createElement('canvas')
    copy.width=this.canvas.width
    copy.height=this.canvas.height
    if(render)this.renderNow()
    copy.getContext('2d').drawImage(this.canvas,0,0)
    return copy
  }
  // Render a real cabinet at rest for the moving strip. Temporary reduced
  // motion seats newly populated meshes in the capture only. Interactive
  // dynamics continue to use the user's actual motion setting.
  renderCabinet(rows,page){
    const previous=this.reduce
    this.reduce=true;this.capturing=true
    try{
      this.highlight(null);this.show(null);this.populate(rows,page)
      if(this.frame)cancelAnimationFrame(this.frame)
      this.frame=null
      this.draw(performance.now())
    }finally{this.reduce=previous;this.capturing=false}
  }
  cabinetSnapshot(rows,page){
    this.renderCabinet(rows,page)
    return this.snapshot(false)
  }
  preloadCabinets(rows,page){
    // Warm the covers just beyond the current cabinet, without creating
    // models or traversing a user's entire collection.
    for(let r=Math.max(0,(page-1)*3);r<Math.min(rows.length,(page+2)*3);r++){
      for(const item of rows[r]||[]){const a=catalog.get(item.id);if(a)this.models.texture(a.id)}
    }
  }
  primeFan(ribbon){
    const offset=offsetOf(ribbon)
    for(let i=Math.max(0,Math.floor(offset)-2);i<Math.min(ribbon.cells.length,Math.ceil(offset)+ribbon.count+2);i++)
      this.warmPrint(ribbon.cells[i])
  }
  warmPrint(cell){
    if(!cell)return
    const map=this.items.get(cell.item.uid)?.body.userData.print?.material.map
    if(map?.image)this.renderer.initTexture?.(map)
  }
  beginFan(ribbon,onChange){
    if(this.fan||!ribbon||ribbon.cells.some(({item})=>{
      const n=this.items.get(item.uid)
      return !n||n.glide<1||n.arrival<1
    }))return false
    this.hot=null
    this.fan={ribbon,onChange,members:new Map(),nodes:[],exposed:new Set(),
      progress:0,selected:ribbon.entryUid,closing:false}
    this.syncFan()
    this.wake()
    return true
  }
  syncFan(){
    const fan=this.fan,{ribbon:r,members,nodes,exposed}=fan
    const offset=offsetOf(r)
    if(offset===fan.offset)return
    const {first,last,mixed}=windowOf(r)
    if(first!==fan.first||last!==fan.last){
      // Migrate only the sleeves crossing the edges. The background never
      // contains a second image of a sleeve in the active lane.
      for(const [id,leaf] of members){
        if(leaf.index>=first&&leaf.index<=last)continue
        this.models.expose(this.items.get(id),false)
        if(this.layer?.room)this.scene.add(leaf.body)
        members.delete(id)
      }
      nodes.length=0
      exposed.clear()
      for(let index=first;index<=last;index++){
        const cell=r.cells[index],id=cell.item.uid,n=this.items.get(id)
        if(!members.has(id)){
          members.set(id,{cell,index,body:n.body,accent:axis(0)})
          if(this.layer?.room)this.layer.scene.add(n.body)
        }
        nodes.push([id,n])
        for(const uid of n.neighbours)exposed.add(uid)
      }
      if(first!==fan.first)this.warmPrint(r.cells[first-2])
      if(last!==fan.last)this.warmPrint(r.cells[last+2])
      fan.mixed=mixed
      fan.first=first
      fan.last=last
    }
    for(const leaf of members.values()){
      leaf.mixed=fan.mixed
      placeLeaf(r,leaf.index,leaf)
    }
    fan.offset=offset
  }
  selectFan(uid){
    const leaf=this.fan?.members.get(uid)
    if(!leaf||this.fan.closing)return
    selectRibbon(this.fan.ribbon,leaf.index)
    this.fan.selected=uid
    this.wake()
  }
  stepFan(direction){
    if(!this.fan||this.fan.closing)return
    const r=this.fan.ribbon
    stepRibbon(r,direction)
    this.fan.selected=r.cells[r.index].item.uid
    this.wake()
  }
  scrollFan(delta){
    if(!this.fan||this.fan.closing)return
    scrollRibbon(this.fan.ribbon,delta)
    this.wake()
  }
  endFan(immediate=false){
    if(!this.fan)return
    this.fan.closing=true
    this.fan.lastTime=null
    if(immediate){
      this.layer?.restore()
      this.fan=null
    }
    this.wake()
  }
  // Intersect only the live sleeves. Their six faces and depth determine
  // which overlapping print actually owns the pixel, including at the tips.
  fanPick(x,y){
    if(!this.fan)return
    const ray=this.picker??=new THREE.Raycaster()
    ray.ray.origin.copy(this.camera.position)
    ray.ray.direction.set(x,base-eye-y,-frontZ).normalize()
    let best=Infinity,uid
    for(const [id,{body}] of this.fan.members){
      const hit=ray.intersectObject(body,true)[0]
      if(hit&&hit.distance<best){best=hit.distance;uid=id}
    }
    return uid
  }
  fanBounds(){
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
    const p=new THREE.Vector3()
    for(const {body} of this.fan.members.values()){
      for(const x of [-157.5,157.5])for(const y of [-157.5,157.5])for(const z of [-1.5,1.5]){
        const v=project(p.set(x,y,z).applyMatrix4(body.matrixWorld))
        left=Math.min(v.x,left);right=Math.max(v.x,right)
        top=Math.min(v.y,top);bottom=Math.max(v.y,bottom)
      }
    }
    const {members,selected,ribbon}=this.fan
    const leaf=members.get(selected)
    const x=leaf?leaf.fold+.45*ribbon.stride:(left+right)/2
    return {left,right,top,bottom,x:clamp(x,left,right)}
  }
  highlight(id){this.hot=id;this.wake()}
  show(item,kind,at={x:0,y:0}){
    if(item&&this.exit)this.finishExit()
    if(this.fore)this.overlay.remove(this.fore.g,this.fore.cast)
    this.fore=null
    if(item){
      const spine=kind==='drag'&&item.format==='LP'&&!item.face
      const g=this.models.media({...item,face:!spine},kind==='view'||item.format==='Кассета')
      if(g.userData.jewel)uploadPrints(this.models,this.renderer,catalog.get(item.id))
      const cast=g.userData.jewel?jewelShadow(this.models,this.overlay):
        g.userData.disc?vinylShadow(this.models,g):this.models.plane(this.overlay,this.models.print('haze',true,.92),0,0,-500,1,1)
      cast.renderOrder=-2
      this.overlay.add(g)
      this.fore={item,kind,g,cast,spine,x:axis(at.x),y:axis(at.y),target:at,t:0,tilt:axis(0),up:axis(0),turn:axis(0)}
      if(g.userData.disc||g.userData.jewel)this.fore.target={x:0,y:0}
    }
    this.wake()
  }
  finishExit(){
    this.overlay.remove(this.exit.g)
    if(this.exit.cast)this.overlay.remove(this.exit.cast)
    this.exit=null
  }
  closeJewel(){
    const f=this.fore
    if(!f?.g.userData.jewel||this.reduce||f.mobile||!f.t)return this.show(null)
    this.exit={g:f.g,cast:f.cast,duration:320,fade:withdrawJewel(f)}
    this.fore=null
    this.wake()
  }
  restJewel(){
    const f=this.fore
    if(!f?.g.userData.jewel)return
    f.pointer=null
    if(f.target.x||f.target.y)this.point(0,0)
  }
  hoverJewel(x,y){
    const f=this.fore
    if(!f?.g.userData.jewel||this.reduce)return
    if(f.t<1){f.pointer={x,y};return}
    const target=jewelTarget(f.g,x,y)
    if(!target)return this.restJewel()
    this.point(target.x,target.y)
  }
  openJewel(f,now,dt,scale){
    f.started??=now
    const elapsed=this.reduce||f.t===1?650:clamp(now-f.started,0,650)
    f.t=elapsed/650
    if(this.reduce){
      for(const a of [f.tilt,f.up])a.x=a.v=0
      f.target.x=f.target.y=0
      f.pointer=null
    }else{
      spring(f.tilt,f.target.x,dt,245,30,.001)
      spring(f.up,f.target.y,dt,245,30,.001)
    }
    revealJewel(f,elapsed,scale,f.mobile?0:-W*.215)
    placeShadow(f.g,f.cast)
    if(f.pointer){
      const target=jewelTarget(f.g,f.pointer.x,f.pointer.y)
      f.target.x=target?.x??0
      f.target.y=target?.y??0
      if(f.t===1){f.pointer=null;this.wake()}
    }
  }
  closeVinyl(){
    const f=this.fore
    // Portrait immediately restores a differently sized and scrolled stage.
    if(!f?.g.userData.disc||this.reduce||!f.t||f.mobile)return this.show(null)
    this.exit={g:f.g,fade:withdrawVinyl(this.models,f.g)}
    this.fore=null
    this.wake()
  }
  restVinyl(){
    const f=this.fore
    if(!f?.g.userData.disc)return
    f.pointer=null
    if(f.target.x||f.target.y)this.point(0,0)
  }
  hoverVinyl(x,y){
    const f=this.fore
    if(!f?.g.userData.disc||this.reduce)return
    if(f.t<1){
      // Re-project a stationary cursor while the outline moves past it.
      f.pointer={x,y}
      return
    }
    const target=vinylTarget(f.g,x,y)
    if(!target)return this.restVinyl()
    this.point(target.x,target.y)
  }
  point(x,y){
    const f=this.fore
    if(!f)return
    if(f.g.userData.disc||f.g.userData.jewel){
      if(this.reduce)return
      f.target.x=clamp(x,-1,1)
      f.target.y=clamp(y,-1,1)
    }else f.target={x,y}
    this.wake()
  }
  reveal(f,now,dt,scale){
    // Follow elapsed time even on slow devices. Use the spring only for
    // hand motion so the extraction always finishes without a bounce.
    f.started??=now
    if(this.reduce){
      for(const a of [f.tilt,f.up,f.turn])a.x=a.v=0
      f.target.x=f.target.y=0
      f.pointer=null
    }
    const elapsed=this.reduce||f.t===1?660:clamp(now-f.started,0,660)
    f.t=elapsed/660
    const lift=smooth(Math.min(1,elapsed/302))
    const u=clamp((elapsed-160)/500,0,1)
    const open=1-(1-u)**3*(1+3*u)
    const cx=f.mobile?0:-W*.215
    f.g.scale.setScalar(scale*(.38+.62*lift))
    f.g.position.set(mix(f.x.x,cx,lift)-82*open*scale,mix(f.y.x,0,lift),0)
    if(f.pointer){
      const hit=vinylTarget(f.g,f.pointer.x,f.pointer.y)
      f.target.x=hit?.x??0
      f.target.y=hit?.y??0
      if(f.t===1)f.pointer=null
    }
    const tilt=this.reduce?0:spring(f.tilt,f.target.x,dt,290,32,.001)
    const up=this.reduce?0:spring(f.up,f.target.y,dt,290,32,.001)
    const turn=this.reduce?0:spring(f.turn,-tilt+.2*up,dt,185,26,.001)
    pose(f.g,f.item,open,tilt,up,turn)
  }
  draw(now){
    this.frame=null
    const dt=now-this.time>80?1/60:clamp((now-this.time)/1000,.001,.04)
    this.time=now
    let moving=false
    const fan=this.fan
    if(fan){
      const goal=fan.closing?0:1
      const elapsed=fan.lastTime==null?dt*1000:clamp(now-fan.lastTime,0,55)
      const duration=fanDuration(fan.ribbon.count,fan.mixed,fan.closing)
      fan.progress=this.reduce?goal:clamp(fan.progress+(fan.closing?-elapsed:elapsed)/duration,0,1)
      fan.lastTime=now
      if(fan.progress!==goal)moving=true
      if(!fan.progress)this.fan=null
      // Accumulate input during the pull, but never change the set of
      // physical models until the row is completely open.
      if(fan.progress===1&&!fan.closing){
        const r=fan.ribbon
        const scrolling=advanceRibbon(r,dt,this.reduce)
        fan.selected=r.cells[r.index].item.uid
        this.syncFan()
        fan.settled=fan.scrolling&&!scrolling
        fan.scrolling=scrolling
        if(scrolling)moving=true
      }
    }
    // Preallocate the copy pass for a busy cabinet. A small collection
    // needs the pass only if a narrow viewport requires virtualisation.
    const overflow=fan&&fan.ribbon.count<fan.ribbon.cells.length
    if(!this.capturing&&!this.layer&&this.room&&(this.items.size>=32||overflow)&&this.renderer.copyFramebufferToTexture){
      this.layer=new FanLayer(lightScene(),this.canvas.width,this.canvas.height)
      this.layer.prepare(this.renderer)
    }
    const cache=this.layer&&this.fan&&fan.progress>.43&&!this.fore
    const strip=fan?.progress===1&&overflow
    if(!cache||this.layer.strip!==strip)this.layer?.restore()
    const frozen=this.layer?.room
    let stable=true
    for(const [id,n] of frozen?fan.nodes:this.items){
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
      const worldZ=n.small?n.dest.z+pull*sin+travel*80:n.dest.z+pull+travel*(n.needsRoom?reach:63)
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
      // Dense rows hide the two 315 mm sides, but reveal them as soon as
      // a sleeve comes forward or one of its neighbours leaves.
      const leaf=this.fan?.members.get(id)
      if(leaf){
        const target=fan.selected===id?1:0
        const accent=this.reduce?target:spring(leaf.accent,target,dt,480,38)
        poseFan(n.body,leaf,fan.progress,accent)
        if(!this.reduce&&leaf.accent.v)moving=true
      }
      if(leaf||n.exposed)this.models.expose(n,!!leaf&&fan.progress>.43)
      const compact=!leaf&&!this.fan?.exposed.has(id)&&n.interior&&n.arrival===1&&n.glide===1&&!pull&&(!this.hot||!n.neighbours.includes(this.hot))
      if(leaf)visiblePaper(n.body,this.camera)
      else if(!n.small)for(const part of n.body.children)
        part.visible=!!(!compact||part.userData.spine||n.row===1&&part.userData.top)
      if(compact||n.flight||n.interior&&this.fan){
        n.shadow.visible=false
        if(n.shade)n.shade.visible=false
      }
      else this.contact(n,lift)
      if(n.glide<1||n.arrival<1||(!this.reduce&&(n.hover.x!==z||n.hover.v!==0))){
        moving=true
        stable=false
      }
    }
    const r=this.renderer
    r.clear()
    if(cache&&stable){
      if(!frozen)this.layer.freeze(r,this.scene,this.camera,fan,strip,this.items)
      this.layer.render(r,this.camera)
    }else r.render(this.scene,this.camera)
    if(fan?.progress===1&&!fan.closing&&fan.onChange&&
       (fan.reported!==fan.selected||fan.settled)&&fan.members.has(fan.selected)){
      fan.reported=fan.selected
      fan.onChange(fan.selected,this.fanBounds())
    }
    if(this.room&&!this.canvas.dataset.ready)this.canvas.dataset.ready="true"
    if(this.exit){
      const exit=this.exit
      exit.start??=now
      const progress=this.reduce?1:clamp((now-exit.start)/(exit.duration??235),0,1)
      if(progress===1)this.finishExit()
      else{
        exit.fade(progress)
        r.clearDepth()
        r.render(this.overlay,this.ortho)
        moving=true
      }
    }
    const f=this.fore
    if(f){
      const view=f.kind==='view', [w,h]=sizes[f.item.format]
      const mobile=matchMedia('(max-width:760px),(max-aspect-ratio:1/1)').matches&&!matchMedia('(max-height:500px) and (orientation:landscape)').matches
      const lp=f.item.format==='LP',cd=f.item.format==='CD'
      const scale=view?Math.min((mobile?892:805)/h,(mobile?1940:1250)/w/(lp?1.58:cd?2:1.1)):
        f.spine?1.1:Math.min(348/w,305/h)
      if(f.g.userData.disc){
        f.mobile=mobile
        this.reveal(f,now,dt,scale)
      }else if(f.g.userData.jewel){
        f.mobile=mobile
        this.openJewel(f,now,dt,scale)
      }else{
        f.t=Math.min(1,f.t+(this.reduce?1:dt)/.68)
        const t=smooth(clamp(f.t*1.45,0,1))
        const tx=view?(mobile?0:-W*.215):f.target.x,ty=view?0:f.target.y
        const x=this.reduce?tx:spring(f.x,tx,dt,view?158:330,view?22:30)
        const y=this.reduce?ty:spring(f.y,ty,dt,view?158:330,view?22:30)
        const tilt=this.reduce?0:spring(f.tilt,view?clamp(f.target.x/900,-.85,.85):clamp(-f.x.v/3800,-.38,.38),dt,228,24,.022)
        const up=this.reduce?0:spring(f.up,view?clamp(-f.target.y/800,-.6,.6):clamp(f.y.v/4000,-.25,.25),dt,228,24,.022)
        const open=view?smooth(clamp((f.t-.28)/.72,0,1)):0
        f.g.scale.setScalar(scale*(.38+t*.62))
        f.g.position.set(x+(lp?-82:cd?55:0)*scale*open,y,0)
        pose(f.g,f.item,open,tilt,up,0)
        if(f.spine){
          f.g.rotation.set(0,-Math.PI/2+.094+tilt*.055,.054+tilt*.07,'ZXY')
        }else if(!view)f.g.rotation.z+=tilt*.27
        const spread=f.g.scale.x
        const width=f.spine?42:w*(view&&cd?2.1:1.16)
        f.cast.scale.set(spread*width*1.24,spread*h*1.36,1)
        f.cast.position.set(x+11,y-19,-500)
        f.cast.rotation.z=f.g.rotation.z
        if(!view)this.models.fade(f.cast,'haze',.48-.36*t)
      }
      r.clearDepth()
      r.render(this.overlay,this.ortho)
      if(f.t<1||(!this.reduce&&[f.x,f.y,f.tilt,f.up,f.turn].some(a=>a.v!==0)))moving=true
    }
    if(moving)this.wake()
  }
  destroy(){
    this.layer?.dispose()
    if(this.fore)this.overlay.remove(this.fore.g,this.fore.cast)
    if(this.exit)this.finishExit()
    this.fore=this.exit=null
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
