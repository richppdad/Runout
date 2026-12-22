"""In-memory Cycles pass. Reuse the R10.2 chart projection and combined bake."""
from pathlib import Path
import bpy, hashlib, json

src = Path(__file__).resolve().parents[2]/'scripts/r102/bake.py'
s = bpy.context.scene
layer = s.view_layers['Console']
bpy.context.window.view_layer = layer
for other in list(s.view_layers):
    if other != layer:
        s.view_layers.remove(other)
s.render.use_compositing = False
layer.update()
lights = [o for o in layer.objects if o.type=='LIGHT']
assert len(lights)==23 and sum('05e | Console softboxes' in [c.name for c in o.users_collection] for o in lights)==8
# Keep the entire room as bounce geometry. Only console faces get texels.
raw = src.read_text()
__file__ = str(src)
pre = raw[:raw.index('parts=[o for o in')]
projection = raw[raw.index('charts=[]'):raw.index('def layout(')]
exec(compile(pre,str(src),'exec'))
parts = [o for o in s.objects if o.type=='MESH' and o.pass_index==22]
assert len(parts)==37 and all(o.users_collection[0].name.startswith('02 |') for o in parts)
assert all(o.name.startswith(('Writing top','Slab','Drawer ','Tray ','Inset |','Plinth','Case','Return','Rear toe')) for o in parts)
for part in parts:
    apply_scale(part)
    part.select_set(True)
bpy.context.view_layer.update()
exec(compile(projection,str(src),'exec'))
layout_data = (out/'islands.json').read_bytes()
assert hashlib.sha256(layout_data).hexdigest()=='f7d1afa26983c446f815f63db5bf4c3275f79d8e970f79f79334fdf56d74e53b'
source = json.loads(layout_data)
assert source['size']==N==4096 and source['margin']==margin==7
rects={(n,a,d):(rot,x,y,w,h) for n,a,d,rot,x,y,w,h in source['charts']}
keys=set()
for tex,idx,coords,_,_,name,axis,sign in charts:
    key=(name,axis,sign)
    assert key not in keys
    keys.add(key)
    rot,x,y,w,h = rects[key]
    for li,(u,v) in zip(idx,coords):
        if rot: u,v = v,1-u
        tex.data[li].uv = ((x+u*w)/N,1-(y+(1-v)*h)/N)
assert len(keys)==222
sel=[row for row in source['charts'] if tuple(row[:3]) in keys]
assert len(sel)==222
(out/'console.json').write_text(json.dumps(sel))
bpy.context.view_layer.objects.active=s.objects['Drawer 1 | inset pull']
towers=[]
tail=raw[raw.index('    bpy.ops.object.join()'):]
exec(compile('if True:\n'+tail,str(src),'exec'))
