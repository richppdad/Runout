import * as THREE from 'three'

// Dimensions in mm. The clear ears run outside the tray, on the Y axis.
// In the closed position the lid's inner face sits at z=4.32.
export const pivot=-65.5, cdX=5.6, cdZ=.20, hingeZ=0
const tau=2*Math.PI

// Batch small, fixed mouldings by finish. Flat facet normals keep the seams
// and the injection moulded edges crisp without a draw call per rib.
function facets(build){
  const positions=[],colors=[]
  const quad=(a,b,c,d,tone=1)=>{
    for(const p of [a,b,c,a,c,d]){
      positions.push(p[0],p[1],p[2])
      const v=p[3]??tone
      colors.push(v,v,v)
    }
  }
  const strip=(a,b,tone)=>{
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      quad(a[i],a[j],b[j],b[i],tone)
    }
  }
  const box=(x,y,z,w,h,d,e=0,tone=1)=>{
    const u=w/2,v=h/2,r=Math.min(e,d*.45,u*.48,v*.48)
    function rim(t,inset){
      const a=u-inset,b=v-inset
      const corners=r?[[a-r,b],[-a+r,b],[-a,b-r],[-a,-b+r],[-a+r,-b],[a-r,-b],[a,-b+r],[a,b-r]]:
        [[a,b],[-a,b],[-a,-b],[a,-b]]
      return corners.map(([i,j])=>[x+i,y+j,z+t])
    }
    const back=rim(-d/2,r),front=rim(d/2,r)
    if(r){
      const bottom=rim(-d/2+r,0),top=rim(d/2-r,0)
      strip(back,bottom,tone);strip(bottom,top,tone);strip(top,front,tone)
    }else strip(back,front,tone)
    function cap(points){
      if(!r)quad(...points,tone)
      else for(let i=0;i<3;i++)quad(points[0],points[2*i+1],points[2*i+2],points[2*i+3],tone)
    }
    cap(front);cap(back.reverse())
  }
  build({box,quad,strip})
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  return geo
}

export const backShell=()=>facets(({box,strip})=>{
  box(0,0,-4.76,142,125,.88,.21)
  for(const side of [-1,1]){
    // Stop short of the swept corner of the arm. The pin turns in an
    // open bearing, with clearance from both the spine and the side wall.
    box(6,side*61.48,-3.34,129.8,1.02,1.96,.19)
    box(pivot,side*61.23,-2.97,4,.52,2.67,.12)
    const loop=(r,y)=>Array.from({length:20},(_,i)=>{
      const a=i*tau/20
      return [pivot+r*Math.cos(a),y,r*Math.sin(a)]
    })
    const y=side*61.23
    const bearing=[loop(1.24,y-.26),loop(1.24,y+.26),loop(1.96,y+.26),loop(1.96,y-.26)]
    for(let i=0;i<4;i++)strip(bearing[i],bearing[(i+1)%4])
    box(side*70.47,0,-1.29,1.06,122,6.05,.2)
  }
})

export const lidShell=()=>facets(({box})=>{
  box(72,0,4.76,128.8,125,.88,.17)
  for(const side of [-1,1]){
    box(68.3,side*62.03,2.12,136.1,.94,4.4,.19)
    box(3.7,side*62.03,.02,12.4,.94,4.22,.25)
    box(72+side*63.92,0,3.45,.96,123.1,1.76,.18)
    box(72,side*60.96,3.63,125,.64,1.36,.14)
    // Four retaining clips, each with a short return under the booklet.
    for(const x of [28,116]){
      box(x,side*60.94,2.72,11.8,1.7,1.26,.22)
      box(x,side*58.55,2.69,11.8,4.7,.74,.25)
    }
  }
})

export const lightShell=()=>facets(({box})=>{
  box(0,0,-4.77,142,125,.86)
  box(6.5,0,4.76,128.8,125,.88)
  for(const side of [-1,1]){
    box(side*70.45,0,-1.17,1.1,124,6.34)
    box(0,side*61.9,-2.85,141.8,1.2,3.04)
    box(3,side*61.9,2.92,135.7,1.16,2.8)
  }
})

export const lightTray=()=>facets(({box})=>{
  box(0,0,-1.05,139.6,121.8,5.85)
  box(-64.15,0,3.24,11.5,121.6,2.72,0,.64)
  for(const side of [-1,1])box(6.5,side*60.58,2.96,120.5,.54,1.96,0,1.56)
})

export const spine=()=>facets(({box})=>{
  box(-64.15,0,.2,11.45,121.5,7.95,.28,.62)
  for(let i=0;i<12;i++)box(-69.25+i*.925,0,4.37,.49,120.8,.45,.10,.93)
})

// Loft a stepped circular pocket into a rectangular deck. At the four
// diagonals the cut opens into a finger scallop and exposes the lower bed.
export function tray(){
  return facets(({strip,quad})=>{
    const angles=Array.from({length:160},(_,i)=>tau*i/160)
    for(const x of [-63.8,63.8])for(const y of [-60.88,60.88])
      angles.push((Math.atan2(y,x)+tau)%tau)
    angles.sort((a,b)=>a-b)
    const rings=Array.from({length:8},()=>[])
    for(const a of angles){
      const c=Math.cos(a),s=Math.sin(a)
      const outside=Math.min(63.8/Math.abs(c),60.88/Math.abs(s))
      const grip=Math.max(0,1-(Math.cos(2*a)/.39)**2)**2
      const r=60.24+grip*11.5
      const profile=[[.01,-1.36,.56],[55,-1.36,.70],[r-.42,-1.36,.46],[r,-.97,.36],
        [r,1.04,.73],[r+.35,1.39,1],[outside,1.39,1],[outside,-3.75,.72]]
      profile.forEach(([rad,z,k],i)=>rings[i].push([cdX+c*rad,s*rad,z,k]))
    }
    for(let j=1;j<rings.length;j++)strip(rings[j],rings[j-1])
    quad([cdX-1,-1,-1.37],[cdX+1,-1,-1.37],[cdX+1,1,-1.37],[cdX-1,1,-1.37])
  })
}

// Twelve split fingers. The neck clears the 7.5 mm bore, the lip opens
// above the label rather than intersecting the disc wall.
export function rosette(){
  return facets(({quad})=>{
    const profile=[[2.1,-1.32,.32],[2.85,.64,.68],[3.15,.97,.88],[6.85,1.32,1],
      [7.6,1.14,.92],[7.69,.94,.76],[7.32,.87,.59],[7.27,-1.34,.39]]
    for(let i=0;i<12;i++){
      const radial=t=>profile.map(([r,z,k])=>[r*Math.cos(t),r*Math.sin(t),z,k])
      const rows=[-.207,0,.207].map(d=>radial(tau*i/12+d))
      for(let j=1;j<profile.length;j++)for(let k=1;k<3;k++)
        quad(rows[k-1][j-1],rows[k-1][j],rows[k][j],rows[k][j-1])
      for(let k=0;k<3;k++){
        const j=1+2*k
        quad(rows[0][0],rows[0][j],rows[0][j+1],rows[0][j+2])
        quad(rows[2][0],rows[2][j+2],rows[2][j+1],rows[2][j])
      }
    }
  })
}

export function annulus(profile,steps=128){
  return new THREE.LatheGeometry(profile.map(([r,z])=>new THREE.Vector2(r,z)),steps).rotateX(Math.PI/2)
}
