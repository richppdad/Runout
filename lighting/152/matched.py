import bpy,os,sys
from pathlib import Path
d=Path(__file__).resolve().parent
sys.path.insert(0,str(d))
from adjust import adjust
src=d.parents[1]/'scripts/r102/bake.py'
code=src.read_text()
code=code.replace("for i,rot,x,y,w,h in atlas:", """ownership['targets']=[]
for i,rot,x,y,w,h in atlas:""")
code=code.replace("    ownership['rack' if name in rack_names else 'other'].append([x,N-y-h,w,h])","""    target=(name.startswith("Plinth") and axis==1 and sign==-1) or (name.startswith("Floor | board") and axis==2 and sign==1) or (name.startswith("Stile | solid walnut") and axis==0 and sign*s.objects[name].location.x<0)
    if target:ownership['targets'].append([name,x,N-y-h,w,h])
    ownership['rack' if target else 'other'].append([x,N-y-h,w,h])""")
code=code[:code.index("    bpy.ops.object.join()")]+"""    towers=[]
    names={r[0] for r in ownership['targets']}
    assert len(names)==26
    for obj in parts:obj.select_set(obj.name in names)
    bpy.context.view_layer.objects.active=s.objects['Floor | board 12']
    if out.name!='reference':adjust(s)
"""+code[code.index("    bpy.ops.object.join()"):]
globals()['__file__']=str(src)
exec(compile(code,str(src),'exec'))
