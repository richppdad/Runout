import {buildJewel} from './Jewel.js'
import {addVinyl} from './Vinyl.js'
import {buildTape} from './Cassette.js'
import * as THREE from 'three'
import {catalog,cover,material} from './collection.js'

// Mesh transforms are in millimetres. Geometry, finishes and cover maps are
// shared for the lifetime of the room, including across page changes.
export class Workshop {
  constructor(invalidate,fetchMap){
    this.cache=new Map()
    this.fetchMap=fetchMap||((url)=>new THREE.TextureLoader().load(url,invalidate,undefined,()=>console.warn('Texture unavailable',url.slice(0,50))))
  }
  get(key,make){
    if(!this.cache.has(key))this.cache.set(key,make())
    return this.cache.get(key)
  }
  texture(name){
    return this.get('tex:'+name,()=>{
      const t=this.fetchMap(catalog.has(name)?cover(catalog.get(name)):material(name))
      t.name=name
      t.colorSpace=THREE.SRGBColorSpace
      t.anisotropy=4
      return t
    })
  }
  paint(color,gloss=0,alpha=1){
    return this.get([color,gloss,alpha].join('/'),()=>new THREE.MeshPhongMaterial({
      color,shininess:30+gloss*85,specular:new THREE.Color().setScalar(.009+gloss*.35),
      opacity:alpha,transparent:alpha<1,depthWrite:alpha===1
    }))
  }
  print(name,flat=false,alpha=1){
    return this.get('map:'+name+flat+alpha,()=>{
      const opts={map:this.texture(name),transparent:alpha<1,opacity:alpha,depthWrite:alpha===1}
      return flat?new THREE.MeshBasicMaterial(opts):new THREE.MeshPhongMaterial({...opts,specular:0x181410,shininess:22})
    })
  }
  edge(a){
    return this.get('edge:'+a.id,()=>{
      const w=24,h=128,data=new Uint8Array(w*h*4)
      for(let y=0;y<h;y++){
        const k=(1-y/(h-1))*15, lo=Math.floor(k)
        const c=new THREE.Color(a.edge[lo]).lerp(new THREE.Color(a.edge[Math.min(lo+1,15)]),k-lo).convertLinearToSRGB()
        for(let x=0;x<w;x++){
          const l=Math.sin(Math.PI*x/(w-1))**.35
          const light=(.45+.53*l)*(.71+.28*Math.sin(Math.PI*(y+.05)/163)), spec=19*Math.exp(-(((x-6)/3)**2))
          data.set([c.r,c.g,c.b].map(v=>Math.min(255,v*255*light+spec)).concat(255),4*(y*w+x))
        }
      }
      const map=new THREE.DataTexture(data,w,h)
      map.colorSpace=THREE.SRGBColorSpace
      map.minFilter=map.magFilter=THREE.LinearFilter
      map.needsUpdate=true
      this.cache.set('edgeMap:'+a.id,map)
      return new THREE.MeshPhongMaterial({map,specular:0x130e0a,shininess:18})
    })
  }
  group(p,x=0,y=0,z=0){
    const g=new THREE.Group()
    p?.add(g)
    g.position.set(x,y,z)
    return g
  }
  mesh(p,g,m,x,y,z,w,h,d){
    const node=new THREE.Mesh(g,m)
    node.position.set(x,y,z)
    node.scale.set(w,h,d)
    p.add(node)
    return node
  }
  box(p,m,x,y,z,w,h,d){
    return this.mesh(p,this.get('box',()=>new THREE.BoxGeometry()),m,x,y,z,w,h,d)
  }
  plane(p,m,x,y,z,w,h){
    return this.mesh(p,this.get('plane',()=>new THREE.PlaneGeometry()),m,x,y,z,w,h,1)
  }
  ring(p,m,x,y,z,r,inner=0,steps=64){
    const g=this.get('ring'+inner+':'+steps,()=>new THREE.RingGeometry(inner,1,steps))
    return this.mesh(p,g,m,x,y,z,r,r,1)
  }
  wheel(p,m,x,y,z,r,d,steps=48){
    const g=this.get('cylinder'+steps,()=>new THREE.CylinderGeometry(1,1,1,steps).rotateX(Math.PI/2))
    return this.mesh(p,g,m,x,y,z,r,r,d)
  }
  recess(body,depth){
    const fold=body.children.find(n=>n.userData.spine)
    if(!fold)return
    const normal=fold.userData.original??=fold.material
    // Only the exposed fold sits in the shade of projecting neighbours.
    const level=Math.min(3,Math.round(depth/1.5))
    fold.material=level?this.get('ambient'+level+normal.uuid,()=>{
      const m=normal.clone()
      m.color.multiplyScalar(1-level*.13)
      return m
    }):normal
  }
  fade(plane,name,opacity){
    // Bounded, shared materials. Never mutate a neighbouring contact or speaker.
    const alpha=Math.min(.99,Math.round(opacity*100)/100)
    plane.visible=alpha>0
    if(plane.visible&&plane.material.opacity!==alpha)plane.material=this.print(name,true,alpha)
  }
  speakerShadow(parent,mount,side,scale){
    const {x,y,z,width,depth,feet}=mount
    // One mask per pair. The broad penumbra belongs to the plinth and
    // the tight lobes sit directly underneath the four rubber isolators.
    const w=width+80,h=depth+80
    const material=this.get('tower-contact',()=>{
      const pixels=new Uint8Array(w*h*4)
      for(let row=0;row<h;row++)for(let col=0;col<w;col++){
        const dx=Math.abs(col+.5-w/2)
        // Texture v=0 points towards the front of the room after rotation.
        const dz=h/2-row-.5
        const edge=Math.hypot(Math.max(0,dx-width/2+19),Math.max(0,Math.abs(dz)-depth/2+19))
        const broad=.73*Math.exp(-.5*(edge/22)**2)
        const nearest=Math.min(Math.abs(z+dz-feet.z[0]),Math.abs(z+dz-feet.z[1]))
        const distance=Math.hypot(dx-feet.x,nearest)
        const local=.93*Math.exp(-.5*(Math.max(0,distance-feet.radius)/5.5)**2)
        pixels[4*(row*w+col)+3]=Math.round(255*(1-(1-broad)*(1-local)))
      }
      const map=new THREE.DataTexture(pixels,w,h)
      map.magFilter=THREE.LinearFilter
      map.minFilter=THREE.LinearMipmapLinearFilter
      map.generateMipmaps=true
      map.needsUpdate=true
      this.cache.set('tower-contact-map',map)
      return new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false})
    })
    const shadow=this.plane(parent,material,side*x/scale,y/scale,z/scale,w/scale,h/scale)
    shadow.rotation.x=-Math.PI/2
    shadow.renderOrder=1
    return shadow
  }
  shadow(p,w,d,small=false){
    const contact=this.plane(p,this.print('occlusion',true,.99),0,.34,0,Math.max(w*1.24,w+15),small?d*1.43:Math.min(d+108,319))
    contact.rotation.x=-Math.PI/2
    if(small||w>300){
      const core=this.plane(contact,this.print('haze',true,.93),.012,-.025,.06,.93,.78)
      core.renderOrder=2
    }
    contact.renderOrder=1
    return contact
  }
  sleeve(g,a,detail){
    const board=this.paint(0xccbda0),edge=this.edge(a)
    if(detail){
      for(const s of [-1,1])this.box(g,board,0,0,s*1.27,315,315,.46)
      for(const s of [-1,1])this.box(g,board,0,157*s,0,315,1,2.2)
      addVinyl(this,g,a)
    }else{
      // Only the paper edges need a core. Each printed face owns its surface.
      for(const side of [-1,1]){
        const fold=this.plane(g,this.paint(0x877665),0,side*157.5,0,315,3)
        fold.rotation.x=-side*Math.PI/2
        fold.userData.top=side>0
      }
      this.plane(g,board,-157.5,0,0,3,315).rotation.y=-Math.PI/2
    }
    const offset=detail?1.58:1.5
    const print=this.print(a.id,true)
    const front=this.plane(g,print,0,0,offset,315,315)
    const reverse=this.plane(g,print,0,0,-offset,315,315)
    reverse.rotation.y=Math.PI
    if(!detail)g.userData.print=reverse
    // The open view needs an unobstructed mouth at +X.
    const foldSide=detail?-1:1
    const spine=this.plane(g,edge,foldSide*157.5,0,0,3,315)
    spine.rotation.y=foldSide*Math.PI/2
    spine.userData.spine=true
    if(detail){
      g.userData.front=front
      g.userData.finish=this.plane(g,this.print('finish',true,.24),0,0,1.69,315,315)
    }
  }
  cassette(g,a,detail){buildTape(this,g,a,detail)}
  media(item,detail=false){
    const a=catalog.get(item.id),g=this.group()
    if(item.format==='LP'){
      this.sleeve(g,a,detail)
      if(!detail&&item.face){
        for(const mesh of g.children)if(mesh.material.map?.name===a.id)
          mesh.material=this.get('display:'+a.id,()=>new THREE.MeshBasicMaterial({map:this.texture(a.id),color:0xf0ece5}))
      }else if(!detail){
        g.rotation.y=-Math.PI/2
        // Indirect light on the outermost side is lower than on the exposed fold.
        for(const mesh of g.children)if(mesh.material.map?.name===a.id){
          mesh.material=this.get('stored:'+a.id,()=>new THREE.MeshBasicMaterial({map:this.texture(a.id),color:0xa99786}))
        }
      }
    }
    else if(item.format==='CD')buildJewel(this,g,a,detail)
    else this.cassette(g,a,detail)
    return g
  }
  // Use the existing cover map on the same sleeve, with a soft falloff
  // from its exposed fold into the shaded gap. Shared materials stay intact.
  expose(node,open){
    if(!!node.exposed===open)return
    if(open){
      const face=node.body.userData.print
      node.exposed={face,material:face.material,geometry:face.geometry}
      face.geometry=this.get('fan paper',()=>{
        const g=new THREE.PlaneGeometry()
        const edge=new THREE.Color(0xf9e8d2),inside=new THREE.Color(0xaa9178)
        g.setAttribute('color',new THREE.Float32BufferAttribute(
          [edge,inside,edge,inside].flatMap(c=>c.toArray()),3))
        return g
      })
      const map=face.material.map
      face.material=this.get('fan:'+map.name,()=>new THREE.MeshBasicMaterial({map,vertexColors:true}))
    }else{
      const {face,material,geometry}=node.exposed
      face.material=material
      face.geometry=geometry
      node.exposed=null
    }
  }
  dispose(){
    this.cache.forEach(m=>m.dispose())
    this.cache.clear()
  }
}
