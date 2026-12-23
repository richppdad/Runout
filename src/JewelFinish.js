import * as THREE from 'three'
import {jewelPrint} from './JewelArt.js'

const lighting=`
  struct DirectionalLight { vec3 direction; vec3 color; };
  uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
`
function finish(uniforms,vertexShader,fragmentShader,options={}){
  return new THREE.ShaderMaterial({
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),...uniforms},
    lights:true,vertexShader:lighting+vertexShader,fragmentShader:lighting+fragmentShader,...options
  })
}

export function clearResin(kit,centre=false){
  return kit.get(centre?'jewel:hub-glass':'jewel:clear',()=>finish({bore:{value:centre?1:0}},`
    varying vec3 n,eye,local;
    varying float broad;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      n=normalize(normalMatrix*normal);
      local=position;
      broad=isOrthographic?0.:abs(normal.z);
      eye=isOrthographic?vec3(0.,0.,1.):normalize(-p.xyz);
      gl_Position=projectionMatrix*p;
    }`,`
    varying vec3 n,eye,local;
    varying float broad;
    uniform float bore;
    void main(){
      vec3 N=normalize(n);
      float edge=1.-abs(dot(N,normalize(eye)));
      float shine=0.;
      for(int i=0;i<NUM_DIR_LIGHTS;i++){
        vec3 h=normalize(directionalLights[i].direction+eye);
        shine+=pow(max(0.,dot(N,h)),68.)*directionalLights[i].color.r;
      }
      float f=edge*edge;
      vec3 tint=vec3(.49,.51,.52)*(.9-.59*f)+vec3(.51,.47,.4)*min(shine,1.);
      float a=.012+.65*f+.32*edge+min(.45,shine*.28);
      // A narrow softbox reflection moves along polished lips and clips.
      float lobe=local.x*.009+local.y*.003-1.7*N.x+.7*N.y;
      float streak=exp(-10.*lobe*lobe);
      a+=.034*streak+.14*edge*streak;
      tint+=vec3(.38,.33,.26)*edge*streak;
      a*=1.-.65*broad;
      float r=length(local.xy);
      float rim=exp(-7.*pow(abs(r-15.7),2.))+exp(-3.*pow(abs(r-8.4),2.));
      a+=bore*(.042+.115*rim+.052*max(0.,local.y/17.+N.x));
      gl_FragColor=vec4(tint,min(.88,a));
      #include <colorspace_fragment>
    }`,{transparent:true,depthWrite:false}))
}

const foilVertex=`
  varying vec2 q;
  varying vec3 lightAxis[NUM_DIR_LIGHTS];
  void main(){
    q=position.xy;
    mat3 axes=mat3(normalize(modelViewMatrix[0].xyz),
                   normalize(modelViewMatrix[1].xyz),normalize(modelViewMatrix[2].xyz));
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      lightAxis[i]=(directionalLights[i].direction+vec3(0.,0.,1.))*axes;
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const foilFragment=`
  varying vec2 q;
  varying vec3 lightAxis[NUM_DIR_LIGHTS];
  #ifdef PRINT
    uniform sampler2D artwork;
  #endif
  void main(){
    float r=length(q);
    vec2 radial=q/r;
    float mm=r*59.35;
    float data=smoothstep(23.8,24.1,mm)*(1.-smoothstep(58.,58.2,mm));
    vec3 silver=vec3(.25,.25,.245)+.12*radial.y;
    #ifdef PRINT
      const float spectral=.46;
    #else
      const float spectral=.92;
    #endif
    vec3 gloss=vec3(0.);
    float light=0.;
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      vec3 h=lightAxis[i];
      vec3 lamp=directionalLights[i].color;
      float strength=clamp(h.z-1.,0.,1.);
      light+=strength*lamp.r;
      gloss+=lamp*pow(max(0.,normalize(h).z),42.);
      // Concentric tracks disperse light across the radius. Only the
      // first-order lobe contributes colour, and only on exposed tracks.
      float tangent=dot(h.xy,vec2(-radial.y,radial.x));
      float pitch=abs(dot(h.xy,radial));
      vec3 wave=(pitch-vec3(.565,.468,.388))/.089;
      vec3 spectrum=exp(-wave*wave);
      float beam=exp(-28.*tangent*tangent);
      float band=exp(-9.*tangent*tangent);
      float lines=1.+.013*sin(mm*6.8);
      silver+=lamp*strength*(.122*band+.09*beam*beam+.04*radial.x+
        spectral*beam*data*spectrum*lines);
    }
    vec3 color=silver*(.7+.16*light)+.25*gloss;
    color*=1.-.19*exp(-3.*abs(mm-23.65))-.11*exp(-5.*abs(mm-58.1));
    #ifdef PRINT
      vec4 dye=texture2D(artwork,q*.5+.5);
      vec3 printColor=dye.rgb*(.72+.115*light)+gloss*.042;
      color=mix(color,printColor,dye.a*smoothstep(18.2,18.45,mm)*(1.-smoothstep(58.55,58.7,mm)));
    #endif
    color*=.63+.37*smoothstep(17.,17.55,mm);
    color*=1.-.25*smoothstep(59.,59.35,mm);
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }`

export function labelDisc(kit,disc,a){
  // Optional verified edition image, already decoded and owned by the caller.
  const map=a?.discArtwork?.isTexture?a.discArtwork:jewelPrint(kit,a,'label')
  const front=kit.get('jewel:ink:'+map.uuid,()=>finish({artwork:{value:map}},foilVertex,foilFragment,{defines:{PRINT:1}}))
  const rear=kit.get('jewel:metal',()=>finish({},foilVertex,foilFragment))
  const face=kit.ring(disc,front,0,0,.6,59.35,17/59.35,144)
  if(map.userData.refresh)face.onBeforeRender=map.userData.refresh
  kit.ring(disc,rear,0,0,-.6,59.35,17/59.35,144).rotation.y=Math.PI
}

export function inserts(kit,g,lid,a){
  const page=jewelPrint(kit,a,'inside')
  const paper=kit.get('jewel:matte:'+a?.id,()=>new THREE.MeshLambertMaterial({map:page}))
  const inside=kit.plane(lid,paper,72,0,3.08,120.6,120.6)
  inside.rotation.y=Math.PI
  if(page.userData.refresh)inside.onBeforeRender=page.userData.refresh
  kit.plane(g,paper,0,0,-4.29,139,121.4).rotation.y=Math.PI
  const text=kit.get('jewel:edge:'+a?.id,()=>new THREE.MeshBasicMaterial({map:jewelPrint(kit,a,'spine')}))
  for(const sign of [-1,1]){
    const edge=kit.plane(g,text,sign*69.91,0,-1.27,121.4,5.97)
    edge.rotation.set(0,sign*Math.PI/2,sign*Math.PI/2,'YXZ')
    kit.box(lid,kit.paint(0xb9af9e),72,0,3.64+sign*.18,120.68,120.68,.06)
  }
  return inside
}
