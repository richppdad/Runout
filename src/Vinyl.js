import * as THREE from 'three'

// Pressing cross-section in mm. Revolve from the spindle bore across the
// label seat and raised outer bead, then back along the underside.
function pressing(){
  const profile=[[3.6,-.72],[3.6,.68],[3.85,.84],[49,.84],[50,.76],
    [52,.72],[146,.72],[149.6,.92],[151.1,.92],[152,.36],[152,-.36],
    [151.1,-.92],[149.6,-.92],[146,-.72],[3.6,-.72]]
  return new THREE.LatheGeometry(profile.reverse().map(([r,z])=>new THREE.Vector2(r,z)),192).rotateX(Math.PI/2)
}

const vertexShader=`
  varying vec2 p;
  void main(){
    p=position.xy;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`

// Evaluate radial detail at the projected pixel footprint. Fine grooves
// merge to a satin finish at low resolution instead of forming moiré.
const surface=`
  varying vec2 p;
  uniform sampler2D artwork;
  uniform vec4 pose; // sleeve-relative centre, roll, light angle, vertical tilt
  float ridge(float d,float width,float px){
    float w=max(width,px*.65);
    return exp(-d*d/(w*w))*width/w;
  }
  void main(){
    float r=length(p);
    float px=max(length(vec2(dFdx(r),dFdy(r))),.01);
    float c=cos(pose.y),s=sin(pose.y);
    vec2 q=mat2(c,s,-s,c)*p;
    vec2 dir=q/r;
    float a=pose.z;
    float l=dot(dir,vec2(cos(a),sin(a)));
    float k=dot(dir,vec2(-sin(a),cos(a)));
    float wide=pow(abs(l),9.);
    float narrow=pow(abs(l),74.);
    float fill=pow(abs(k),16.);
    float light=(.56*wide+.44*narrow)*(.8+.2*l)+.32*fill;
    float band=0.;
    band+=ridge(r-67.3,.54,px)+ridge(r-85.8,.64,px)+ridge(r-110.5,.48,px);
    band+=ridge(r-124.4,.58,px)+ridge(r-138.2,.49,px);
    float music=smoothstep(59.,60.,r)*(1.-smoothstep(145.3,146.1,r));
    float grain=sin(r*5.1+1.5*sin(r*1.4))*(1.-smoothstep(.30,.79,px));
    grain+=.62*sin(r*3.05+sin(r*.64))*(1.-smoothstep(.53,1.14,px));
    grain+=.82*sin(2.23*r+.38*sin(r*1.18))*(1.-smoothstep(.9,1.38,px));
    float tracks=music*(1.+.075*sin(.48*r)+.07*sin(.86*r)+.28*grain);
    float runoff=ridge(r-54.7,.34,px)+ridge(r-57.4-.95*dir.y,.27,px);
    float level=.057+.012*tracks+.032*band+.027*runoff;
    level+=light*(.118+.145*tracks+.074*band)+.024*dir.y;
    level+=ridge(r-147.6,.32,px)*(.072+.09*light);
    level+=ridge(r-150.6,.52,px)*(.092+.24*max(dir.y,0.));
    level*=1.-.58*smoothstep(151.,152.,r);
    vec3 pvc=level*vec3(1.02,.98,.95)+light*vec3(.032,.013,.0);
    // The paper turns with the pressing. The reflection stays in room space.
    // Offset the print, not the hole, to keep the central artwork clear
    // of the spindle and the left half covered by the sleeve.
    vec2 labelUV=(p-vec2(16.5,0.))/100.+.5;
    vec3 paper=texture2D(artwork,clamp(labelUV,0.,1.)).rgb;
    paper=pow(paper,vec3(1./2.2))*vec3(.98,.923,.834)*(.97+.05*dir.y);
    paper+=.045*(ridge(r-42.7,.36,px)-ridge(r-43.4,.48,px));
    paper*=1.-.10*ridge(r-49.4,.58,px);
    paper=mix(paper,vec3(.52,.46,.39)+.21*dir.y,ridge(r-4.35,.54,px));
    paper*=smoothstep(3.55,4.12,r);
    vec3 color=mix(paper,pvc,smoothstep(49.8-px*.5,49.8+px*.5,r));
    // A narrow contact at the sleeve mouth plus a soft penumbra. Both
    // end at the pressing silhouette, including during partial extraction.
    float gap=max(0.,pose.x+q.x-157.5);
    float softness=6.4+1.3*pose.w+.008*(152.-q.y);
    color*=1.-.34*exp(-gap/softness)-.36*exp(-gap/1.18);
    gl_FragColor=vec4(color,1.);
  }`

export function addVinyl(kit,g,album){
  const material=kit.get('pressing:'+album.id,()=>new THREE.ShaderMaterial({
    vertexShader,fragmentShader:surface,extensions:{derivatives:true},
    uniforms:{artwork:{value:kit.texture(album.id)},pose:{value:new THREE.Vector4()}}
  }))
  const disc=kit.mesh(g,kit.get('pressing',pressing),material,0,0,0,1,1,1)
  g.userData.disc=disc
  disc.userData.light=.67
  disc.onBeforeRender=()=>{
    material.uniforms.pose.value.set(disc.position.x,disc.rotation.z,disc.userData.light,g.rotation.x)
    material.uniformsNeedUpdate=true
  }
}

export function poseVinyl(disc,t,tilt,up,turn){
  disc.position.x=t*169
  disc.rotation.z=-.46*(1-t)+.055*Math.sin(Math.PI*t)+turn*.34
  disc.userData.light=.67+tilt*.59+up*.41
}

// One shadow for the union, so the overlap never gets a double-dark seam.
// This plane follows the same orthographic projection as the actual LP.
export function vinylShadow(kit,group){
  const disc=group.userData.disc
  const material=kit.get('pressing-shadow',()=>new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,vertexShader,uniforms:{extension:{value:0}},
    fragmentShader:`
      varying vec2 p;
      uniform float extension;
      void main(){
        vec2 at=p*vec2(660.,466.)+vec2(82.,0.);
        vec2 d=abs(at)-157.5;
        float boxDist=length(max(d,0.))+min(max(d.x,d.y),0.);
        float distanceToEdge=min(boxDist,length(at-vec2(extension,0.))-152.);
        float soft=1.-smoothstep(-35.,65.,distanceToEdge);
        float core=1.-smoothstep(-10.,19.,distanceToEdge);
        gl_FragColor=vec4(.028,.013,.007,.32*soft+.24*core);
      }`
  }))
  const shade=kit.plane(group,material,88,-10,-3,660,466)
  shade.onBeforeRender=()=>{
    material.uniforms.extension.value=disc.position.x
    material.uniformsNeedUpdate=true
  }
  return shade
}
