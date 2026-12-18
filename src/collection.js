import {albums} from './albums.js'

export const catalog = new Map(albums.map(a=>[a.id,a]))
export const cover = a => './covers/'+a.id+'.jpg'
export const material = file => './materials/'+file+'.webp'
export const sizes = {LP:[315,315,3],CD:[142,125,10.4],'Кассета':[100.4,63.1,12]}
export const formats = Object.keys(sizes)
export const width=1960, span=1912, pitch=405, headroom=377, smallY=-588
export const empty=()=>[[],[],[]]
export const key='runout.collection.4'
export const smallRow=r=>r%3===2
export const pageOf=r=>Math.floor(r/3)
export const footprint = i => i.face?sizes[i.format][0]+22:sizes[i.format][2]+.115
export const used=row=>row.reduce((n,i)=>n+footprint(i),0)
export const pageCount=rows=>Math.ceil(rows.length/3)
export const clamp=(v,min,max)=>Math.min(max,Math.max(min,v))
export const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zа-я0-9]+/gi,' ').trim()
export function matches(a,query){
  const target=normalize([a.title,a.artist,a.year,a.genre].join(' '))
  return normalize(query).split(' ').every(part=>target.includes(part))
}
// Deterministic differences. Moving a sleeve does not regenerate its surface or thickness.
function seed(id){
  let n=5381
  for(const c of id)n=((n*33)^c.charCodeAt(0))>>>0
  n=Math.imul(n^(n>>>16),0x7feb352d)
  return ((n^(n>>>15))>>>0)/4294967296
}
export function layout(row){
  const small=row[0]?.format!=='LP'
  // Set the bottom edge against the board. The next spine leans until the
  // upper edge reaches its neighbour, accounting for the projected thickness.
  let x=-span/2,remaining=used(row),shift=0
  return row.map((item,index)=>{
    const [w,h,t]=sizes[item.format],step=footprint(item)
    if(item.face)x=clamp((item.anchor??-span/2)-step/2,x,span/2-remaining)
    const noise=seed(item.uid),depth=seed(item.uid+'z')
    if(item.face)shift=0
    else if(index===0)shift=x+width/2+.055
    else if(row[index-1].face)shift=10.92
    else shift+=Math.max(0,step-t/Math.sqrt(1-(shift/h)**2)-.014-.034*noise)
    const height=item.face?h:h-2.3*seed(item.uid+'h')
    const slot={item,x:x+step/2,w:item.face?w:t,h:height,d:item.face?t:w,step,index,
      small,shift:shift*height/h,inset:small?32+depth*5:36+depth*7+noise*.5}
    x+=step;remaining-=step
    return slot
  })
}
export function locate(rows,uid){
  for(let r=0;r<rows.length;r++){
    const at=rows[r].findIndex(i=>i.uid===uid)
    if(at!==-1)return {r,at,item:rows[r][at]}
  }
  return null
}
export function without(rows,uid){
  return rows.map(row=>row.filter(i=>i.uid!==uid))
}
export function place(rows,item,r,at=Infinity,allowTurn=false){
  if(!Number.isInteger(r)||r<0||r>rows.length+2||smallRow(r)!==(item.format!=='LP'))return null
  if(rows.some(row=>row.some(i=>i.id===item.id&&i.uid!==item.uid)))return null
  const next=without(rows,item.uid)
  if(next.length<=r)next.push(...empty())
  const row=next[r]
  if(smallRow(r))item={...item,face:true}
  const free=span-used(row)
  if(!smallRow(r)&&allowTurn&&footprint(item)>free)item={...item,face:false}
  if(footprint(item)>free+1e-6)return null
  const pos=clamp(at,0,row.length)
  row.splice(pos,0,item)
  return {rows:next,r,at:pos,item}
}
export function automatic(rows,item,preferred=0){
  if(rows.some(row=>row.some(i=>i.id===item.id&&i.uid!==item.uid)))return null
  for(let n=0;n<rows.length;n++){
    const r=(n+preferred*3)%rows.length
    if(smallRow(r)!==(item.format!=='LP'))continue
    const result=place(rows,item,r)
    if(result)return result
  }
  return place(rows,item,rows.length+(item.format==='LP'?0:2))
}
export function insertion(rows,item,r,x){
  const row=(rows[r]||[]).filter(i=>i.uid!==item.uid)
  const cells=layout(row), index=cells.findIndex(s=>x<s.x)
  const i=index<0?row.length:index
  const prev=cells[i-1], next=cells[i]
  const near=prev&&x-prev.x<(prev.step+footprint(item))/2+22
  const anchor=near||!item.face?undefined:Math.min(x,(next?.x??Infinity)-(next?.step??0)/2-footprint(item)/2)
  return place(rows,{...item,anchor},r,i)
}
export function load(store){
  const raw=store.getItem(key),old=raw?null:store.getItem('runout.collection.3')
  const data=JSON.parse(raw||old||store.getItem('runout.collection.2')||'null')
  if(!data)return {rows:empty(),page:0}
  let {rows,page}=data
  const ids=new Set(),uids=new Set()
  const stride=raw||old?3:2
  if(!Array.isArray(rows)||!rows.length||rows.length%stride)throw Error('Invalid shelf data')
  const next=Array.from({length:rows.length/stride},empty).flat()
  const overflow=[]
  rows.forEach((row,r)=>{
    for(const i of row){
      if(!i||typeof i.uid!=='string'||!catalog.has(i.id)||!formats.includes(i.format)||typeof i.face!=='boolean'||(i.anchor!=null&&!Number.isFinite(i.anchor)))throw Error('Invalid item')
      if(ids.has(i.id)||uids.has(i.uid))continue
      ids.add(i.id);uids.add(i.uid)
      const target=Math.floor(r/stride)*3+(i.format==='LP'?r%stride:2)
      const item=raw?i:{uid:i.uid,id:i.id,format:i.format,face:i.format!=='LP'||!!old&&i.face,...(i.face&&i.format==='LP'&&old?{anchor:i.anchor}:{})}
      if(smallRow(target)!==(item.format!=='LP')||smallRow(target)&&!item.face)throw Error('Invalid location')
      if(used(next[target])+footprint(item)>span+.0001)overflow.push(item)
      else next[target].push(item)
    }
  })
  for(const item of overflow){
    const plan=automatic(next,item)
    next.splice(0,next.length,...plan.rows)
  }
  return {rows:next,page:clamp(Number.isInteger(page)?page:0,0,pageCount(next)-1)}
}
export function save(store,state){store.setItem(key,JSON.stringify(state))}
export function fresh(a,format=a.format){
  return {uid:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),id:a.id,format,face:format!=='LP'}
}
