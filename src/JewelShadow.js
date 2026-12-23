import * as THREE from 'three'
import {pivot,cdX} from './JewelGeometry.js'

const flat=`
  varying vec2 point;
  void main(){
    point=position.xy;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const rect=`
  float sdBox(vec2 p,vec2 extent){
    vec2 d=abs(p)-extent;
    return length(max(d,0.))+min(max(d.x,d.y),0.);
  }
  float shade(float dist,float width){
    return 1.-smoothstep(-width,width,dist);
  }`

// Only the detailed CD owns a foreground slot. Reuse its two masks even
// across album changes. Matrices come from this frame's resolved hinge pose.
export function jewelShadow(kit,overlay){
  const material=kit.get('jewel:cast',()=>new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{body:{value:new THREE.Matrix4()},leaf:{value:new THREE.Matrix4()}},
    vertexShader:flat,fragmentShader:`
      varying vec2 point;
      uniform mat4 body,leaf;
      ${rect}
      float footprint(vec2 p,mat4 transform,vec2 halfSize,float offset,float blur){
        vec2 dx=transform[0].xy,dy=transform[1].xy;
        vec2 vertical=normalize(dy);
        vec2 horizontal=vec2(vertical.y,-vertical.x);
        vec2 delta=p-transform[3].xy-offset*dx;
        float width=dot(dx,horizontal);
        float x=dot(delta,horizontal);
        float u=clamp(x/(abs(width)+.001),-halfSize.x,halfSize.x)*sign(width);
        float y=dot(delta-u*dx,vertical);
        float dist=sdBox(vec2(x,y),halfSize*vec2(abs(width),length(dy)));
        return .54*shade(dist,blur)+.46*shade(dist,blur*.4);
      }
      void main(){
        vec2 p=point*vec2(384.,212.)-vec2(66.,0.);
        float tray=footprint(p,body,vec2(70.,61.),0.,23.);
        float book=footprint(p,leaf,vec2(60.,60.),72.,28.);
        float shell=footprint(p,leaf,vec2(64.,62.),72.,30.);
        gl_FragColor=vec4(.014,.007,.004,.44*max(tray,.76*book+.12*shell));
      }`
  }))
  const plane=kit.plane(overlay,material,0,0,-500,1,1)
  plane.frustumCulled=false
  return plane
}

export function placeShadow(g,plane){
  const s=g.scale.x
  plane.scale.set(384*s,212*s,1)
  plane.position.set(g.position.x-63*s,g.position.y-6*s,-500)
  const {body,leaf}=plane.material.uniforms
  const lid=g.userData.lid
  body.value.makeRotationFromEuler(g.rotation)
  lid.updateMatrix()
  leaf.value.multiplyMatrices(body.value,lid.matrix)
}

// Project the book along the key light onto the tray in local mm. The
// penumbra increases with the gap. The clear perimeter blocks much less light.
export function trayShade(kit,g,lid,disc){
  const material=kit.get('jewel:tray-shadow',()=>new THREE.ShaderMaterial({
    lights:true,transparent:true,depthWrite:false,
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      hinge:{value:0},record:{value:new THREE.Vector3()}},
    vertexShader:`
      struct DirectionalLight { vec3 direction; vec3 color; };
      uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
      varying vec2 point,ray;
      void main(){
        mat3 axes=mat3(normalize(modelViewMatrix[0].xyz),
          normalize(modelViewMatrix[1].xyz),normalize(modelViewMatrix[2].xyz));
        vec3 light=directionalLights[0].direction*axes;
        ray=-light.xy/max(.4,light.z);
        point=position.xy*vec2(127.6,121.76);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 point,ray;
      uniform float hinge;
      uniform vec3 record;
      ${rect}
      void main(){
        float c=cos(hinge),s=sin(hinge);
        vec2 q=point+vec2(${cdX-pivot},0.);
        float axis=c+s*ray.x;
        float u=clamp((q.x+3.6*s-(3.6*c-1.)*ray.x)*sign(axis)/max(.01,abs(axis)),8.,136.);
        float gap=max(0.,u*s+3.6*c-1.);
        vec2 delta=q-vec2(72.*c-3.6*s,0.)-ray*vec2(72.*s+3.6*c-1.,gap);
        float soft=1.1+gap*.22;
        float paper=sdBox(delta,vec2(60.3*abs(axis),60.3));
        float edge=sdBox(delta,vec2(64.4*abs(axis),62.5));
        float mask=(.36*shade(paper,soft)+.055*shade(edge,soft))/(1.+gap*.013);
        float r=length(point);
        float seam=.18*exp(-q.x*.41+2.9);
        float rise=max(0.,record.z-.2);
        float d=length(point-record.xy-ray*rise*.31);
        float contact=shade(d-60.,1.7+rise*.28)*smoothstep(6.,10.,d);
        float hub=.28*shade(r-8.,1.35);
        float exposed=mix(smoothstep(59.6,60.,r),1.,smoothstep(.1,3.,rise));
        float seat=.45*contact/(1.+rise*.013)*exposed;
        gl_FragColor=vec4(.012,.006,.003,min(.68,mask+seam+hub+seat));
      }`
  }))
  const plane=kit.plane(g,material,cdX,0,1.52,127.6,121.76)
  plane.renderOrder=1
  plane.onBeforeRender=()=>{
    material.uniforms.hinge.value=-lid.rotation.y
    material.uniforms.record.value.copy(disc.position).x-=cdX
  }
}

export function deskShade(kit,shadow,height,spread){
  const core=shadow.children[0]
  const level=Math.round(96*(1-spread)**1.6)
  shadow.visible=level>0
  if(level)shadow.material=kit.get('jewel:desk:'+level,()=>new THREE.MeshBasicMaterial({
    transparent:true,depthWrite:false,opacity:level/100,
    map:kit.get('jewel:desk-map',()=>{
      const data=new Uint8Array(128*128*4)
      for(let i=0;i<128*128;i++){
        const x=(i%128-63.5)*1.24/128,y=(Math.floor(i/128)-63.5)*1.43/128
        const dx=Math.max(0,Math.abs(x-.016)-.475)
        const dy=Math.max(0,Math.abs(y+.025)-.475)
        data[i*4+3]=Math.round(207*Math.exp(-(dx*dx+dy*dy)/.005))
      }
      const map=new THREE.DataTexture(data,128,128)
      map.magFilter=map.minFilter=THREE.LinearFilter
      map.needsUpdate=true
      return map
    })
  }))
  kit.fade(core,'haze',.85*Math.max(0,1-height/14)**2)
}
