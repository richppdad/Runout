"""R10.2 UV bake adapter. Use the same islands.json in both output directories."""
from pathlib import Path
import bpy, json, hashlib, sys
from mathutils import Vector
src = Path(__file__).resolve().parents[2]/'scripts/r102/bake.py'
s = bpy.context.scene
fresh = 'Refined Walnut' in s.view_layers
layer = s.view_layers['Refined Walnut' if fresh else 'Approved']
bpy.context.window.view_layer = layer
for old in list(s.view_layers):
    if old != layer:
        s.view_layers.remove(old)
s.render.use_compositing = False
for coll in s.collection.children:
    if coll.name[:2] in ('08', '09'):
        coll.hide_render = True
print('BAKE', layer.name, [o.name for o in layer.objects if o.type == 'LIGHT'], flush=True)
assert sum(o.type=='LIGHT' for o in layer.objects) == (27 if fresh else 23)
# Keep upstream UV projection, materials, camera, selection-independent Cycles settings.
raw = src.read_text()
head = raw[:raw.index('def layout(')]
head = head.replace("('01','02','03','08','09')", "('01','02','03')").replace('len(parts)>100','len(parts)>60, len(parts)')
__file__ = str(src)
exec(compile(head,str(src),'exec'))
manifest = (out/'islands.json').read_bytes()
assert hashlib.sha256(manifest).hexdigest() == 'f7d1afa26983c446f815f63db5bf4c3275f79d8e970f79f79334fdf56d74e53b'
mapping = json.loads(manifest)
assert N == mapping['size'] and margin == mapping['margin']
rects = {(name,axis,sign): (rot,x,y,w,h) for name,axis,sign,rot,x,y,w,h in mapping['charts']}
wall = s.objects['Lime wall | continuous']
rack = list(bpy.data.collections['01 | Walnut casework'].objects)
assert len(rack) == 10 and wall.active_material.name == 'Warm Walnut Wall Veneer'
active = [wall] + (rack if fresh else [])
count = 0
for tex,idx,coords,_,_,name,axis,sign in charts:
    if s.objects[name] not in active:
        continue
    rot,x,y,w,h = rects[name,axis,sign]
    for li,(u,v) in zip(idx,coords):
        if rot: u,v = v,1-u
        tex.data[li].uv = ((x+u*w)/N, 1-(y+(1-v)*h)/N)
    count += 1
assert count == (62 if fresh else 2)
# Subdivide only the temporary bake receiver and move remote faces out of tile
# 1001. Keep all surfaces for indirect illumination, including outside both bays.
bm = bmesh.new()
bm.from_mesh(wall.data)
for axis,plane in [(0,-1.04),(0,1.04),(2,-.41),(2,.39)]:
    normal = Vector((0,0,0))
    normal[axis] = 1
    point = normal * (plane-wall.location[axis])
    bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
                           plane_co=point,plane_no=normal,dist=1e-7)
lm = bm.loops.layers.uv['Lightmap']
for face in bm.faces:
    p = wall.matrix_world @ face.calc_center_median()
    if abs(p.x)>1.04 or p.z<-.41 or p.z>.39 or face.normal.y>0:
        for loop in face.loops:
            loop[lm].uv.x += 2
bm.to_mesh(wall.data)
bm.free()
wall.data.update()
for o in active:
    o.select_set(True)
bpy.context.view_layer.objects.active = active[-1]
towers = []
tail = raw[raw.index('    bpy.ops.object.join()'):]
if not fresh:
    tail = tail.replace('    bpy.ops.object.join()', '', 1)
exec(compile('if True:\n'+tail,str(src),'exec'))
