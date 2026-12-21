import {catalog,matches,pageOf} from './collection.js'

export const mineSorts=[
  ['position','По расположению'],['date','По дате добавления'],['artist','По исполнителю'],
  ['title','По названию'],['year','По году'],['rating','По оценке']
]
const collator=new Intl.Collator(['ru','en'],{numeric:true,sensitivity:'base'})
const text=(a,b)=>collator.compare(a||'',b||'')
const compareId=(a,b)=>a<b?-1:a>b?1:0
const position=(a,b)=>a.r-b.r||a.at-b.at
const numeric=(a,b,direction=1)=>{
  const x=typeof a==='number'&&Number.isFinite(a),y=typeof b==='number'&&Number.isFinite(b)
  return x&&y?(a-b)*direction:x?-1:y?1:0
}
const year=a=>a.year!=null&&String(a.year).trim()!==''&&Number(a.year)>0?Number(a.year):null

// One index per physical snapshot. Rows are already ordered by shelf position,
// real desk slot, and queue order, including old saves after migration.
export function indexLocations(rows){
  const index=new Map()
  rows.forEach((row,r)=>row.forEach((item,at)=>{
    if(!index.has(item.id))index.set(item.id,[])
    index.get(item.id).push({item,r,at})
  }))
  return index
}
export function mineResults(index,records,{page=null,sort='position',query=''}={}){
  const results=[]
  for(const [id,all] of index){
    const a=catalog.get(id),record=records.get(id)
    if(!a||!record||!matches(a,query))continue
    const entry=page===null?null:all.find(location=>pageOf(location.r)===page)
    if(page!==null&&!entry)continue
    results.push({a,record,entries:entry?[entry]:all})
  }
  const tie=(x,y)=>text(x.a.artist,y.a.artist)||text(x.a.title,y.a.title)||compareId(x.a.id,y.a.id)
  const comparisons={
    position:(x,y)=>position(x.entries[0],y.entries[0]),
    date:(x,y)=>numeric(x.record.addedAt,y.record.addedAt,-1),
    artist:(x,y)=>text(x.a.artist,y.a.artist)||text(x.a.title,y.a.title),
    title:(x,y)=>text(x.a.title,y.a.title)||text(x.a.artist,y.a.artist),
    year:(x,y)=>numeric(year(x.a),year(y.a)),
    rating:(x,y)=>numeric(x.record.rating,y.record.rating,-1)
  }
  // The global physical order is the insertion order of the index.
  if(sort==='position'&&page===null)return results
  return results.sort((x,y)=>(comparisons[sort]||comparisons.position)(x,y)||tie(x,y))
}
