from pathlib import Path
p=Path('Runout-Beta-1.5.2.html').read_text()

# Local, disposable QA harness. Never seeds the standalone app's real storage.
fixture="""
function reviewFixture(kind){
 const rows=empty()
 const lp=(i,face=false,anchor)=>({id:albums[i%albums.length].id,uid:'v-'+i,format:'LP',face,anchor})
 if(kind==='full'||kind==='1000'||kind==='100'){
  const n=kind==='full'?Math.floor(span/footprint(lp(0)))*2:Number(kind)
  for(let i=0;i<n;i++){
    const id='qa-'+i
    const album=albums[Math.floor(seed(String(i)+'fixture')*20)]
    catalog.set(id,album)
    rows[i%2].push({...lp(i),id})
  }
 }else if(kind==='desk'){
   for(let i=0;i<36;i++){
     const id='case-'+i;catalog.set(id,albums[i%20])
     rows[2].push({...lp(i,true),format:i%2?'CD':'Кассета',id})
   }
 }else if(kind==='20'){
   for(let i=0;i<18;i++){
     const face=[7,8,9,16,17].includes(i)
     rows[i<10?0:1].push(lp(i,face,({7:-462,8:-95,9:367,16:35,17:388})[i]))
   }
   rows[2]=[18,19].map(i=>fresh(albums[i]))
 }else{
   for(let i=0;i<Math.min(albums.length,Number(kind));i++)rows[0].push(lp(i))
 }
 return {...initial(),rows,dailyCount:kind==='10'?dailyLimit:kind==='9'?dailyLimit-1:0}
}
"""

# Replace exactly one storage adapter. Refuse to create a fixture on any drift.
import re
block=r"  const storage = \{\n    getItem: [^\n]+window\.localStorage\.getItem[^\n]+\n    setItem: [^\n]+window\.localStorage\.setItem[^\n]+\n  \};"
fixture+="""
const data=JSON.stringify(reviewFixture(location.search.slice(1)))
const storage={getItem: k=>k===key?data:null,setItem:()=>{}}
"""
q,n=re.subn(block,lambda _:fixture,p)
if n!=1 or 'localStorage' in q or q.count('function reviewFixture(')!=1:
    raise RuntimeError('Storage adapter changed. Review copy was not built.')
Path('review.html').write_text(q)
