import * as THREE from 'three'
import {catalog,cover,material,width,headroom,pitch,smallY,deskDepth,deskAngle} from './collection.js'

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
  walnut(name,vertical=false){
    return this.get('walnut:'+name,()=>{
      const detail=(type)=>this.get(type+String(vertical),()=>{
        const t=this.fetchMap(material(type))
        t.wrapS=t.wrapT=THREE.RepeatWrapping
        t.anisotropy=4
        t.repeat.set(2.08,.4)
        if(vertical)t.rotation=Math.PI/2
        return t
      })
      return new THREE.MeshPhysicalMaterial({map:this.texture(name),specularIntensity:.22,
        normalMap:detail('grainnormal'),normalScale:new THREE.Vector2(.27,.27),
        roughnessMap:detail('grainrough'),roughness:.99,metalness:0})
    })
  }
  cabinet(scene){
    const trim=this.walnut('rail'), side=this.walnut('side',true), post=this.walnut('post',true)
    const shade=this.paint(0x20140f), accent=this.paint(0x956341,.02)
    const vertical=(parent,h,y)=>{
      for(const s of [-1,1]){
        this.box(parent,post,s*(width/2+13),y,-178,26,h,372)
        const wall=this.plane(parent,side,s*(width/2-.12),y,-178,372,h)
        wall.rotation.y=-s*Math.PI/2
        if(s<0)wall.scale.x*=-1
        this.box(parent,accent,s*(width/2+1),y,8.45,1.65,h,.8)
        this.box(parent,shade,s*(width/2+25),y,8,1.6,h,.8)
      }
    }
    const board=(parent,y,top)=>{
      this.box(parent,shade,0,y-14,-178,width,28,372)
      this.plane(parent,trim,0,y-14,8.3,width,27.6)
      this.box(parent,this.paint(0xad7850,.06),0,y-.52,8.15,width,.8,.84)
      this.box(parent,accent,0,y-1.3,8.55,width,1.6,1.2)
      this.box(parent,this.paint(0x170f0d),0,y-26.7,8.65,width,2.1,1.4)
      if(!top)this.plane(parent,this.walnut('floor'),0,y+.01,-178,width,372).rotation.x=-Math.PI/2
      this.plane(parent,this.walnut('soffit'),0,y-28.1,-178,width,372).rotation.x=Math.PI/2
    }
    vertical(scene,pitch*2+28,-14)
    board(scene,pitch,true)
    for(let j=0;j<2;j++){
      const y=-pitch*j
      board(scene,y,false)
      this.plane(scene,this.walnut(j?'lower':'back'),0,y+headroom/2,-364,width,headroom)
    }
    // Soft occlusion across the niche joins. Wide shadow falloff hides the seam.
    const joint=this.get('join',()=>new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:'varying vec2 q; void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 q; void main(){float side=exp(-min(q.x,1.-q.x)*41.); float floorShade=exp(-q.y*13.); float top=exp((q.y-1.)*45.);gl_FragColor=vec4(.066,.029,.014,.45*side+.49*floorShade+.32*top);}'
    }))
    for(let j=0;j<2;j++)this.plane(scene,joint,0,headroom/2-j*pitch,-363.6,width,headroom)
    const desk=this.group(scene,0,smallY,-364)
    desk.rotation.x=deskAngle
    const depth=deskDepth
    this.box(desk,shade,0,-17,depth/2,1990,34,depth)
    this.plane(desk,this.walnut('floor'),0,.04,depth/2,1990,depth).rotation.x=-Math.PI/2
    this.plane(desk,trim,0,-17,depth+.2,1990,33.7)
    this.box(desk,this.paint(0xae8058,.08),0,-1.2,depth,1989,2.4,1.4)
    this.box(desk,accent,0,-3,depth,1989,1.6,1.1)
    this.box(desk,shade,0,-33,depth,1989,2,1)
    // Freestanding trestles below the overhanging top, independent of the cabinet.
    for(const sign of [-1,1]){
      for(const z of [-280,25]){
        const top=smallY-(z+364)*Math.tan(deskAngle)-20
        const length=top+742
        this.box(scene,post,sign*887,top-length/2,z,71,length,76)
        this.box(scene,accent,sign*854,top-length/2,z+38,2,length,1)
        this.plane(scene,this.print('haze',true,.79),sign*887,-741,z+6,235,272).rotation.x=-Math.PI/2
        this.plane(scene,this.print('occlusion',true,.95),sign*887,-740,z,124,130).rotation.x=-Math.PI/2
      }
    }
    this.box(scene,trim,0,smallY-146,17,1710,60,56)
    this.box(scene,this.paint(0x150c08,0,.48),0,smallY-146,46,1710,60,1)
  }
  recess(body,index){
    const fold=body.children.find(n=>n.userData.spine)
    if(!fold)return
    const normal=fold.userData.original??=fold.material
    fold.material=index%13===9||index%23===4?this.get('ambient'+normal.uuid,()=>{
      const m=normal.clone()
      m.color.setHex(0xc8b7a8)
      return m
    }):normal
  }
  shadow(p,w,d,small=false){
    const contact=this.plane(p,this.print('occlusion',true,.99),0,.34,0,Math.max(w*1.24,w+15),small?d*1.32:Math.min(d+87,319))
    contact.rotation.x=-Math.PI/2
    contact.renderOrder=1
    return contact
  }
  sleeve(g,a,detail){
    const board=this.paint(0xccbda0),edge=this.edge(a)
    if(detail){
      for(const s of [-1,1])this.box(g,board,0,0,s*1.27,315,315,.46)
      for(const s of [-1,1])this.box(g,board,0,157*s,0,315,1,2.2)
      const disc=this.group(g)
      this.wheel(disc,this.paint(0x0a0908,.2),0,0,0,151.8,1.55,128)
      this.ring(disc,this.print('vinyl'),0,0,.8,152,.021,160)
      this.ring(disc,this.print(a.id),0,0,.87,50,.072,96)
      this.ring(disc,this.paint(0x2c1912),0,0,.95,4,0)
      this.ring(disc,this.paint(0xeee2cc,.3,.4),0,0,.98,44,.99)
      // A grazing highlight rotates independently of the printed centre.
      const glint=this.get('grooves',()=>new THREE.ShaderMaterial({
        transparent:true,depthWrite:false,
        vertexShader:'varying vec2 p; void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'varying vec2 p; void main(){float glow=pow(abs(dot(normalize(p),vec2(.56,.82849))),28.);gl_FragColor=vec4(.91,.84,.73,.16*glow);}'
      }))
      g.userData.sheen=this.ring(disc,glint,0,0,.859,151,.34,160)
      g.userData.edgeShadow=this.plane(g,this.print('haze',true,.68),136,0,1.01,43,295)
      g.userData.disc=disc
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
    this.plane(g,print,0,0,offset,315,315)
    this.plane(g,print,0,0,-offset,315,315).rotation.y=Math.PI
    const spine=this.plane(g,edge,157.5,0,0,3,315)
    spine.rotation.y=Math.PI/2
    spine.userData.spine=true
    if(detail)this.plane(g,this.print('finish',true,.24),0,0,1.69,315,315)
  }
  jewel(g,a,detail){
    const clear=this.paint(0xc2d2db,.75,.083), rim=this.paint(0xdadfe1,.56,.44)
    const base=this.paint(0x201e1e,.22)
    this.box(g,base,0,0,-2.7,141,124,4.8)
    this.box(g,clear,0,0,-4.8,142,125,.8)
    for(const s of [-1,1]){
      this.box(g,rim,70.3*s,0,0,1.4,125,10.4)
      this.box(g,rim,0,61.9*s,0,141,1.2,10.4)
    }
    this.box(g,base,-64.4,0,1.9,11.7,122,5.8)
    for(let i=0;i<8;i++)this.box(g,this.paint(0x4d4843,.4),-69+i*1.31,0,4.86,.37,122,.24)
    if(detail){
      this.wheel(g,this.paint(0x807e7b,.8),5.5,0,.44,60,1.2,100)
      this.ring(g,this.print('cd'),5.5,0,1.08,60,.12,128)
      this.ring(g,this.paint(0xc4c1bb,.51,.27),5.5,0,1.115,60,.12,128)
      this.ring(g,this.print('glint',true,.15),5.5,0,1.14,59,.32,128)
      for(const r of [59,57,23,17,13,8])this.ring(g,rim,5.5,0,1.16,r,1-.5/r,96)
      this.ring(g,this.paint(0x333333,.6),5.5,0,1.27,8,0)
      for(let i=0;i<14;i++){
        const mount=this.group(g,5.5,0,1.4)
        mount.rotation.z=i*Math.PI/7
        this.box(mount,base,0,6,.25,1.6,4,1.1)
      }
    }
    const lid=this.group(g,-58.2,0,4.55)
    this.box(lid,clear,64.4,0,.15,128.8,124,.85)
    this.plane(lid,this.print(a.id),64,0,-.57,121,121)
    this.plane(lid,this.print('glint',true,.4),64,0,.63,128,124)
    this.plane(lid,this.print('glint',true,.68),64,0,-.89,128,124).rotation.y=Math.PI
    this.plane(lid,this.print(a.id),64,0,-.68,121,121).rotation.y=Math.PI
    for(const s of [-1,1]){
      this.box(lid,rim,64,61*s,0,128,1,1)
      this.box(lid,rim,64+s*63.5,0,0,1,123,1)
      if(detail){
        this.box(lid,rim,64,59.6*s,.26,125,.33,.63)
        this.box(lid,rim,64+s*62,0,.26,.38,119,.63)
      }
      for(const x of [18,109])this.box(lid,rim,x,59*s,-.86,12,3,.7)
    }
    g.userData.lid=lid
  }
  cassette(g,a,detail){
    const resin=this.paint(0x282a2c,.28,.64), black=this.paint(0x141312,.17)
    const label=this.paint(0xdacdb6), hub=this.paint(0xd7c8aa,.18)
    this.box(g,black,0,0,-1,100.4,63.1,8)
    this.box(g,resin,0,0,3.5,100,62,2.6)
    for(const s of [-1,1]){
      this.box(g,resin,49.4*s,0,0,1.6,61,10.5)
      this.box(g,resin,0,s*30.7,0,98,1.5,10)
    }
    this.box(g,label,0,15.4,4.92,92,23,.3)
    for(const x of [-41,41])this.box(g,label,x,0,4.92,10,9,.3)
    this.box(g,label,0,-11.6,4.92,92,9,.3)
    this.box(g,black,0,1.35,5,72,19,.38)
    this.box(g,this.paint(0xa14524),0,12.7,5.2,92,2,.17)
    this.plane(g,this.print(a.id),-35,18.4,5.46,16,16)
    this.box(g,this.paint(0x25221f),0,-25,0,60,12,12)
    for(const x of [-22,-12,12,22])this.ring(g,black,x,-25,6.04,2.15)
    for(const s of [-1,1]){
      const reel=this.group(g,21.25*s,1.3,5.2)
      this.ring(reel,hub,0,0,.09,7.5,.625)
      for(let k=0;k<6;k++){
        const tooth=this.group(reel)
        tooth.rotation.z=k*Math.PI/3
        this.box(tooth,hub,0,4.45,.26,1.52,2.64,.55)
      }
      if(detail){
        for(const y of [-27,27]){
          this.wheel(g,this.paint(0x706960,.22),46*s,y,5.03,1.5,.5,16)
          this.box(g,black,46*s,y,5.34,1.8,.26,.08)
          this.box(g,black,46*s,y,5.34,.26,1.8,.08)
        }
        this.ring(g,resin,21.25*s,1.3,5.62,8,.935)
      }
    }
    this.box(g,this.paint(0xb7b4a1,.7,.31),0,1.3,5.27,23,12,.13)
    this.plane(g,this.print('glint',true,.38),0,0,6.25,99,62)
    for(const x of [-1,1])this.box(g,this.paint(0x29180f),x*9,1.3,5.22,5,11,.05)
    if(detail){
      this.plane(g,this.print('finish',true,.18),0,19.2,5.5,92,15)
      for(const s of [-1,1]){
        this.box(g,this.paint(0x635d50,.3),0,1.3+9.3*s,5.42,72,.36,.31)
        this.box(g,this.paint(0x3a3129,.13),35.8*s,1.3,5.39,.52,18,.27)
        this.ring(g,this.paint(0x403633),21.25*s,1.3,5.32,8.9,.89)
      }
      for(let i=-5;i<=5;i++)this.box(g,hub,i*2,4,5.42,.18,i%5?1:2,.13)
      for(let i=-17;i<=17;i++)this.box(g,resin,i*1.68,-19.8,6.08,.31,1.2,.15)
      const m=this.get('name'+a.id,()=>{
        const canvas=document.createElement('canvas')
        canvas.width=1024
        canvas.height=156
        const c=canvas.getContext('2d')
        c.fillStyle='#2b1c13'
        c.font='bold 62px Arial'
        c.fillText(a.title,10,64,923)
        c.font='47px Arial'
        c.fillText(a.artist,10,129,877)
        c.fillText('A',962,128)
        const map=new THREE.CanvasTexture(canvas)
        map.colorSpace=THREE.SRGBColorSpace
        this.cache.set('sticker'+a.id,map)
        return new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false})
      })
      this.plane(g,m,9,20.25,5.6,65,10)
    }
  }
  media(item,detail=false){
    const a=catalog.get(item.id),g=this.group()
    if(item.format==='LP'){
      this.sleeve(g,a,detail)
      if(!detail&&!item.face){
        g.rotation.y=-Math.PI/2
        // Indirect light on the outermost side is lower than on the exposed fold.
        for(const mesh of g.children)if(mesh.material.map?.name===a.id){
          mesh.material=this.get('stored:'+a.id,()=>new THREE.MeshBasicMaterial({map:this.texture(a.id),color:0xa99786}))
        }
      }
    }
    else if(item.format==='CD')this.jewel(g,a,detail)
    else this.cassette(g,a,detail)
    return g
  }
  dispose(){
    this.cache.forEach(m=>m.dispose())
    this.cache.clear()
  }
}
