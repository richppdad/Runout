import * as THREE from 'three'

// Millimetres, clockwise around the cut, from the bore to the bead and back.
// Order is reversed for Three's lathe. Average unit tangents so that a 95 mm
// face doesn't drown out the normal of the fraction-of-a-mm adjacent bevel.
function pressing(){
  const section=[[3.6,-.54],[3.6,.57],[3.72,.76],[4.1,.84],[49.25,.84],
    [50.1,.75],[52,.72],[146,.72],[149.6,.92],[151.12,.92],[151.72,.72],
    [152,.23],[152,-.23],[151.72,-.72],[151.12,-.92],[146,-.72]].reverse()
  const n=section.length
  const profile=section.map(([r,z])=>new THREE.Vector2(r,z))
  const edges=profile.map((v,i)=>profile[(i+1)%n].clone().sub(v).normalize())
  const slopes=edges.map((v,i)=>v.clone().add(edges[(i+n-1)%n]).normalize())
  slopes.push(slopes[0])
  const geo=new THREE.LatheGeometry([...profile,profile[0]],168).rotateX(Math.PI/2)
  const {position,normal,uv}=geo.attributes
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),r=Math.hypot(x,y)
    const slope=slopes[i%slopes.length]
    normal.setXYZ(i,x/r*slope.y,y/r*slope.y,-slope.x)
    uv.setXY(i,x/304+.5,y/304+.5)
  }
  return geo
}

// A single filtered radial cross-section shared by every pressing. These are
// representative variations in groove pitch, not track metadata. Mip levels
// integrate subpixel grooves as the projected radius changes.
function grooves(){
  const width=2048,data=new Uint8Array(width*4)
  const gaps=[[68.6,.50],[85.4,.66],[103.1,.43],[126.5,.60],[138.3,.41]]
  let phase=0
  for(let i=0;i<width;i++){
    const r=(i+.5)*152/width
    phase+=.95+.28*Math.sin(3.2*r)+.18*Math.sin(.71*r)
    const cut=Math.sin(phase)+.71*Math.sin(4.35*r+Math.sin(r))+.61*Math.sin(2.33*r+.83*Math.sin(.93*r))
    const gap=Math.max(...gaps.map(([a,w])=>Math.exp(-(((r-a)/w)**2))))
    data.set([Math.max(0,Math.min(255,128+59*cut)),255*gap,128+44*Math.sin(.83*r)+26*Math.sin(.37*r),255],4*i)
  }
  const tex=new THREE.DataTexture(data,width,1)
  tex.generateMipmaps=true
  tex.minFilter=THREE.LinearMipmapLinearFilter
  tex.magFilter=THREE.LinearFilter
  tex.needsUpdate=true
  return tex
}

// The overlay is orthographic. Transform its existing view-space lights to
// the pressing's frame once per vertex. All mesh axes are orthogonal.
const lights=`
  struct DirectionalLight { vec3 direction; vec3 color; };
  uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];`

const vertexShader=`
  ${lights}
  varying vec3 localPos,eyeDir,N;
  varying vec2 faceUV;
  varying vec3 lamp[NUM_DIR_LIGHTS];
  void main(){
    mat3 axes=mat3(normalize(modelViewMatrix[0].xyz),
                   normalize(modelViewMatrix[1].xyz),
                   normalize(modelViewMatrix[2].xyz));
    for(int i=0;i<NUM_DIR_LIGHTS;i++)lamp[i]=directionalLights[i].direction*axes;
    eyeDir=vec3(0.,0.,1.)*axes;
    N=normal;
    faceUV=uv;
    localPos=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`

const surface=`
  ${lights}
  varying vec3 localPos,eyeDir,N;
  varying vec3 lamp[NUM_DIR_LIGHTS];
  varying vec2 faceUV;
  uniform sampler2D artwork,grooveMap;
  uniform float alpha;
  uniform vec4 pose; // disc centre X, cos and sin of roll, inner wall Z
  float ridge(float d,float width,float px){
    float w=max(width,px*.65);
    return exp(-d*d/(w*w))*width/w;
  }
  void main(){
    vec2 p=localPos.xy;
    float r=length(p);
    vec2 radial=p/r;
    vec3 tangent=vec3(-radial.y,radial.x,0.);
    vec3 n=normalize(N);
    float px=max(length(vec2(dFdx(r),dFdy(r))),.01);
    vec3 cut=texture2D(grooveMap,vec2(r/152.,.5)).rgb;
    float band=cut.g;
    float music=smoothstep(60.,60.9,r)*(1.-smoothstep(145.3,146.1,r));
    float tracks=music*(1.-.83*band);
    float grain=clamp(1.+.52*(cut.b-.5)+2.15*(cut.r-.5),.28,1.88);
    float runoff=ridge(r-54.7,.30,px)+ridge(r-57.4-.95*radial.y,.24,px);
    float rim=ridge(r-150.6,.52,px);
    float lead=ridge(r-147.6,.33,px);
    float groove=tracks*grain;
    vec3 pvc=vec3(.0029,.00275,.0026)+.0018*groove+.0012*band+.004*runoff+.007*lead;
    vec3 diffuse=vec3(.58,.54,.49);
    // Groove walls have a wide distribution of radial slopes, and a much
    // narrower one along each groove. A soft shoulder surrounds the glint.
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      vec3 L=lamp[i];
      vec3 H=normalize(L+eyeDir);
      float incidence=max(0.,dot(n,L));
      vec3 energy=directionalLights[i].color*incidence;
      float along=dot(tangent,H);
      float across=1.-clamp(dot(n,H),0.,1.);
      float slope=along*along;
      // Light scattered across the cuts follows the incidence azimuth.
      float incident=dot(tangent,L);
      float shoulder=exp(-17.*incident*incident-9.*across);
      float glint=exp(-245.*slope-12.*across);
      float gloss=shoulder*(.004+.060*groove)+glint*(.002+.080*groove);
      // A dielectric reflects a larger fraction under grazing light.
      gloss*=1.+5.5*(1.-incidence)*(1.-incidence);
      pvc+=energy*(gloss+.0012*tracks+.025*rim+.009*lead+.036*exp(-124.*across));
      diffuse+=.19*energy;
    }
    pvc*=1.-.68*smoothstep(151.,152.,r);
    // Keep the printed focal point visible beside the bore. No specular
    // lobe on the paper. The shallow press ring is filtered in screen space.
    vec2 labelUV=((faceUV-.5)*304.-vec2(16.,0.))/88.+.5;
    vec3 paper=texture2D(artwork,clamp(labelUV,0.,1.)).rgb*diffuse+.0035;
    paper*=1.+.065*(ridge(r-42.7,.36,px)-ridge(r-43.4,.48,px));
    paper*=1.-.24*ridge(r-49.35,.5,px);
    paper=mix(paper,.24*diffuse,ridge(r-4.03,.36,px));
    paper*=smoothstep(3.56,4.15,r);
    vec3 color=mix(paper,pvc,smoothstep(49.75-px*.58,49.75+px*.58,r));

    // Project the mouth onto the current face, in the sleeve frame. The lip
    // casts a dense short shadow plus broader occlusion of diffuse light.
    vec2 axis=vec2(pose.y,-pose.z);
    float gap=max(0.,pose.x+dot(axis,p)-157.5);
    float height=max(.06,pose.w-localPos.z);
    float reach=height*max(0.,-dot(axis,lamp[0].xy))/max(.15,lamp[0].z);
    float penumbra=.77+height*4.2+px*.57;
    float contact=1.-smoothstep(reach-penumbra,reach+1.8*penumbra,gap);
    color*=1.-.72*contact-.43*exp(-gap/(3.5+7.*height));
    gl_FragColor=vec4(color,alpha);
    #include <colorspace_fragment>
  }`

function litShader(uniforms,fragmentShader,shadow=false){
  return new THREE.ShaderMaterial({
    lights:true,transparent:true,depthWrite:!shadow,
    extensions:{derivatives:true},
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),alpha:{value:1},...uniforms},
    vertexShader,
    fragmentShader
  })
}

// Start compilation once, outside the click path. No texture uploads, room
// pass or persistent proxy meshes. Use the same lights as an open record.
export function prepareVinyl(kit,renderer,camera,overlay){
  if(!renderer.compile||kit.cache.has('vinyl-surface'))return
  const proxy=kit.group()
  addVinyl(kit,proxy,null)
  vinylShadow(kit,proxy)
  renderer.compile(proxy,camera,overlay)
}

export function addVinyl(kit,g,album){
  const artwork=album?kit.texture(album.id):null
  const material=kit.get('vinyl-surface',()=>litShader({
    grooveMap:{value:kit.get('grooves',grooves)},
    artwork:{value:null},pose:{value:new THREE.Vector4()}
  },surface))
  const disc=kit.mesh(g,kit.get('pressing',pressing),material,0,0,0,1,1,1)
  g.userData.disc=disc
  disc.onBeforeRender=()=>{
    material.uniforms.artwork.value=artwork
    material.uniforms.alpha.value=g.userData.fade??1
    const roll=disc.rotation.z
    material.uniforms.pose.value.set(disc.position.x,Math.cos(roll),Math.sin(roll),1.04-disc.position.z)
    material.uniformsNeedUpdate=true
  }
}

export function poseVinyl(disc,open,turn){
  disc.position.x=open*169
  disc.rotation.z=-.055*(1-open)+turn*.043
}

// Invert the actual orthographic projection of the sleeve, including roll.
// The exposed arc can be much smaller than its enclosing rectangle.
export function vinylTarget(g,x,y){
  const d=g.userData.disc
  g.updateMatrix()
  const m=g.matrix.elements,det=m[0]*m[5]-m[1]*m[4]
  if(!det)return null
  const dx=x-m[12],dy=y-m[13]
  const u=(m[5]*dx-m[4]*dy)/det,v=(m[0]*dy-m[1]*dx)/det
  const distance=Math.hypot(u-d.position.x,v)
  const onPaper=Math.max(Math.abs(u),Math.abs(v))<=157.5
  if(!onPaper&&(distance>152||distance<3.6))return null
  const half=Math.max(0,d.position.x+152-157.5)*.5
  return {x:(u-half)/(157.5+half),y:-v/157.5}
}

// During dismissal only the visible sheet needs to fade. Write its depth
// before drawing the transparent pressing, or a ghost disc shows through.
// These material copies share maps and never touch the shelf originals.
export function withdrawVinyl(kit,g){
  const {disc,front,finish}=g.userData
  const finishAlpha=finish.material.opacity
  for(const node of g.children){
    if(node===disc||node===g.userData.shade)continue
    if(node!==front&&node!==finish){node.visible=false;continue}
    const original=node.material
    node.material=kit.get('withdraw:'+original.uuid,()=>{
      const m=original.clone()
      m.transparent=true
      return m
    })
  }
  front.renderOrder=-1
  finish.renderOrder=1
  const start=disc.position.x,roll=disc.rotation.z,scale=g.scale.x
  return t=>{
    const fade=1-t*t*(3-2*t)
    g.userData.fade=fade
    front.material.opacity=fade
    finish.material.opacity=finishAlpha*fade
    const travel=start*.34*(1-fade)
    disc.position.x=start-travel
    disc.rotation.z=roll-.025*(1-fade)
    g.scale.setScalar(scale*(.92+.08*fade))
  }
}

// One local silhouette in the overlay, not a projection onto baked furniture.
// Soft union near the two cusps avoids both a seam and doubled opacity.
export function vinylShadow(kit,group){
  const disc=group.userData.disc
  const material=kit.get('pressing-shadow',()=>litShader({extension:{value:0}},`
    varying vec3 localPos;
    varying vec3 lamp[NUM_DIR_LIGHTS];
    uniform float extension,alpha;
    void main(){
      vec2 offset=-13.*lamp[0].xy/max(.45,lamp[0].z);
      vec2 at=localPos.xy*vec2(660.,466.)+vec2(82.,0.)-offset;
      vec2 d=abs(at)-157.5;
      float boxDist=length(max(d,0.))+min(max(d.x,d.y),0.);
      float circleDist=length(at-vec2(extension,0.))-152.;
      float blend=max(0.,1.-abs(boxDist-circleDist)/22.);
      float edge=min(boxDist,circleDist)-5.5*blend*blend;
      float soft=1.-smoothstep(-41.,55.,edge);
      float core=1.-smoothstep(-14.,22.,edge);
      gl_FragColor=vec4(.026,.012,.007,alpha*(.39*soft+.18*core));
    }`,true))
  const shade=kit.plane(group,material,82,0,-3,660,466)
  group.userData.shade=shade
  shade.onBeforeRender=()=>{
    material.uniforms.alpha.value=group.userData.fade??1
    material.uniforms.extension.value=disc.position.x
    material.uniformsNeedUpdate=true
  }
  return shade
}
