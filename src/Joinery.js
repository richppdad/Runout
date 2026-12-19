import * as THREE from 'three'
import {width,pitch,headroom,smallY,deskDepth,deskAngle} from './collection.js'

// Sample unlit veneer relief independently of the diffuse maps' baked falloff.
// Each bookmatched leaf has its own origin, with grain running up the niche.
function veneer(kit,kind,seed=0){
  return kit.get('veneer:'+kind+seed,()=>new THREE.ShaderMaterial({
    uniforms:{fibres:{value:kit.walnut('post',true).roughnessMap},offset:{value:seed}},
    defines:{[kind]:1},
    vertexShader:'varying vec2 p; void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`
      varying vec2 p;
      uniform sampler2D fibres;
      uniform float offset;
      float sq(float x){return x*x;}
      float pool(float x,float y){return exp(-sq(x/(.096+.13*y))-y*2.26);}
      void main(){
        float x=p.x,y=1.-p.y,side=min(x,1.-x);
        float panel=x*8.;
        float k=floor(panel);
        float u=mix(fract(panel),1.-fract(panel),mod(k,2.));
        vec2 st=vec2(y*.26+offset*.17,.09*u+k*.113+offset*.14);
        st.y+=.0018*sin(29.*x+3.*y)+.0007*cos(y*5.+k);
        #ifdef DESK
          st=vec2(x*.91,.37+y*.23+.003*cos(7.*x));
        #endif
        float grain=texture2D(fibres,st).g-.783;
        float whorls=texture2D(fibres,st*.34+.32).g-.783;
        float wood=clamp(1.+1.28*grain+1.47*whorls,.76,1.22);
        vec3 col;
        #ifdef WALL
          float warm=.93*pool(x-.175,y)+pool(x-.5,y)+.84*pool(x-.825,y);
          float bounce=exp(-y*3.2)*(.94+.08*sin(7.*x+offset));
          col=vec3(.238,.119,.061)+vec3(.266,.163,.075)*bounce+vec3(.465,.371,.236)*warm;
          col*=1.-.62*exp(-side*34.)-.13*exp(-side*8.);
          col*=1.-.37*exp(-y*60.);
          col*=1.-.78*exp(-(1.-y)*13.);
          col+=vec3(.063,.032,.013)*exp(-abs(y-.062)*18.);
          col*=.965+.044*sin(11.*k+offset);
          float seam=min(fract(panel),1.-fract(panel));
          col*=1.-.15*exp(-seam*185.);
        #endif
        #ifdef DESK
          float sheen=exp(-sq((x-.27)/.41)-sq((y-.7)/.61));
          col=vec3(.32,.164,.087)+vec3(.17,.14,.102)*sheen+vec3(.062,.03,.019)*y;
          col*=1.-.59*exp(-y*6.);
          col*=1.-.24*exp(-side*32.);
          col+=vec3(.17,.115,.064)*exp(-side*8.)*y;
        #endif
        #ifdef BASE
          col=vec3(.29,.155,.093)*(.69+.3*sin(3.14*x)+.06*cos(13.*k));
          col*=1.-.63*exp(-y*6.)-.29*exp(-(1.-y)*9.);
          col+=vec3(.04,.024,.015)*exp(-side*10.);
        #endif
        gl_FragColor=vec4(col*wood,1.);
      }`
  }))
}

export function fitRoom(kit,scene){
  const rail=kit.walnut('rail'),post=kit.walnut('post',true)
  const black=kit.paint(0x180e0b),bronze=kit.paint(0x98663c,.26)
  // Three concealed pools per shelf. The narrow return hides the light source.
  for(let j=0;j<2;j++){
    const y=-pitch*j
    kit.plane(scene,veneer(kit,'WALL',j),0,y+headroom/2,-364,width,headroom)
    kit.box(scene,black,0,y+headroom-3,-100,width,6,24)
    for(const x of [-630,0,630]){
      const glow=kit.get('reflector',()=>new THREE.MeshBasicMaterial({color:0xffdda1}))
      kit.box(scene,glow,x,y+headroom-6,-137,136,1.4,12)
    }
  }
  // Mortised return and solid cheek pieces connect casework and writing surface.
  kit.box(scene,black,0,-463,-359,width,68,18)
  for(const s of [-1,1]){
    kit.box(scene,post,s*993,-462,-178,26,59,372)
    kit.box(scene,rail,s*993,-515,0,26,50,17)
  }
  const desk=kit.group(scene,0,smallY,-364)
  desk.rotation.x=deskAngle
  const d=deskDepth
  kit.box(desk,black,0,-17,d/2,1990,34,d)
  kit.plane(desk,veneer(kit,'DESK'),0,.04,d/2,1990,d).rotation.x=-Math.PI/2
  kit.plane(desk,rail,0,-17,d+.2,1990,33.7)
  kit.box(desk,kit.paint(0xcc9664,.08),0,-1.2,d,1989,2.4,1.4)
  kit.box(desk,bronze,0,-3,d,1989,1.6,1.1)
  kit.box(desk,black,0,-33,d,1989,2,1)
  kit.box(scene,black,0,-674,-150,1976,127,402)
  kit.plane(scene,veneer(kit,'BASE'),0,-670,52,1971,115)
  const foot=kit.paint(0x150f0c)
  kit.box(scene,foot,0,-740,-149,1896,27,366)
  kit.box(scene,bronze,0,-727,53,1970,1.2,1.6)
  for(const x of [-495,0,495]){
    kit.box(scene,black,x,-670,53,4.8,114,2)
    kit.box(scene,bronze,x+3,-670,53,1.1,111,1.3)
  }
  for(const x of [-744,-248,248,744]){
    kit.box(scene,black,x,-656,54,90,8,6)
    kit.box(scene,bronze,x,-654,58,86,3.4,4)
  }
}
