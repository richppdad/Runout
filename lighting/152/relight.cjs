const fs=require('fs'),sharp=require('sharp'),cp=require('child_process'),assert=require('assert/strict')
const {verifyOther}=require('../../scripts/r102/islands.cjs')
const {size,margin,rack,other,targets}=require('./final/islands.json')
const base='base.jpg'
const side=size/8, selected=Buffer.alloc(side*side)
const raw=source=>sharp(source).removeAlpha().raw().toBuffer()
;(async()=>{
 const a=await raw(base), original=await raw('original.png'), ref=await raw('reference/Dusk-0001.png'), fresh=await raw('final/Dusk-0001.png')
 const mixed=Buffer.from(a)
 for(const [name,x,y,w,h] of targets){
  const stile=name.startsWith('Stile'), board=name.startsWith('Floor')
  const mx=stile?12:0,my=stile?11:0
  for(let j=Math.floor((y+my)/8);j<Math.ceil((y+h-my)/8);j++)
   selected.fill(1,j*side+Math.floor((x+mx)/8),j*side+Math.ceil((x+w-mx)/8))
  for(let j=-7;j<h+7;j++)for(let i=-7;i<w+7;i++){
   const p=((y+j)*size+x+i)*3
   if(stile){
    let t=Math.max(0,Math.min(1,(Math.min(i,w-1-i)-mx)/19,(Math.min(j,h-1-j)-my)/22))
    t=t*t*(3-2*t)
    for(let c=0;c<3;c++)mixed[p+c]=Math.round(a[p+c]*(1-t)+fresh[p+c]*t)
   }else if(board){
    // Estimate only the illumination change between matched Cycles light passes.
    // Preserve the existing board grain and joints from the approved pre-JPEG bake.
    const u=Math.max(4,Math.min(i,w-5)),v=Math.max(6,Math.min(j,h-7))
    for(let c=0;c<3;c++){
     let prev=0,now=0
     for(let k=-4;k<=4;k++)for(let m=-3;m<=3;m++){
      let q=((y+v+k)*size+x+u+m)*3+c
      prev+=ref[q];now+=fresh[q]
     }
     mixed[p+c]=Math.min(255,Math.max(0,Math.round((original[p+c]+3)*(now+189)/(prev+189)-3)))
    }
   }else for(let c=0;c<3;c++)mixed[p+c]=fresh[p+c]
  }
 }
 await sharp(mixed,{raw:{width:size,height:size,channels:3}}).jpeg({quality:97,chromaSubsampling:'4:4:4',mozjpeg:true}).toFile('scratch/candidate.jpg')
 cp.execFileSync(process.env.BLOCKS||'./blocks',[base,'scratch/candidate.jpg','scratch/Dusk.jpg',String(side)],{input:selected})
 const b=await raw('scratch/Dusk.jpg')
 verifyOther(a,b,{size,margin,other})
 let changed=0
 for(let i=0;i<a.length;i+=3){
   if(a[i]===b[i]&&a[i+1]===b[i+1]&&a[i+2]===b[i+2])continue
   const xx=i/3%size,yy=Math.floor(i/3/size)
   assert(selected[Math.floor(yy/8)*side+Math.floor(xx/8)])
   changed++
 }
 console.log({changed,protected:other.length,blocks:selected.reduce((a,b)=>a+b,0)})
})().catch(err=>{console.error(err);process.exitCode=1})
