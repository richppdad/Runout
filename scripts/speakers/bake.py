"""Bake only the towers. Preserve the room GLB and the original light atlas."""
import bpy, os, math, json
import numpy as np
from pathlib import Path
from collections import defaultdict
s=bpy.context.scene
out=Path(os.environ['SPEAKER_DIR'])
N=int(os.environ.get('TILE_SIZE','2048'))
margin=6
s.render.use_compositing=False
s.render.use_border=False
for layer in s.view_layers: layer.use=layer==s.view_layers[0]
parts=[o for o in s.objects if o.name.startswith(('Speaker-L | ','Speaker-R | '))]
assert len(parts)==52
charts=[]
excluded=defaultdict(set)
for o in parts:
    geo=o.data
    light=geo.uv_layers.new(name='Lightmap',do_init=False)
    geo.uv_layers['Grain'].active_render=True
    groups=defaultdict(list)
    for face in geo.polygons:
        # The unexposed backs and cut walls remain in the source and cast shadows.
        x,y,z=face.center
        if o.name.endswith('Veneer') and abs(x)<.069 and -.14720<y<-.118 and abs(z)<.338:
            excluded[o.name].add(face.index)
            continue
        axis=max(range(3),key=lambda k:abs(face.normal[k]))
        sign=1 if face.normal[axis]>0 else -1
        if o['chart']=='face': axis,sign=1,-1
        groups[axis,sign].extend(face.loop_indices)
    for (axis,sign),loops in groups.items():
        plane=[k for k in range(3) if k!=axis]
        xy=np.array([[geo.vertices[geo.loops[i].vertex_index].co[k] for k in plane] for i in loops])
        span=np.maximum(np.ptp(xy,axis=0),1e-7)
        coords=(xy-xy.min(axis=0))/span
        weight={0:.55,1:1.35 if sign<0 else .30,2:.75}[axis]
        if o['chart']=='face': weight=3.35 if o.name.endswith('Woven cloth') else 2.55
        if 'Socket' in o.name: weight=4.0
        if o['chart']=='foot': weight=1.20
        charts.append((light,loops,coords,*list(span*weight)))
def layout(scale):
    rects=[]
    for i,(_,_,_,w,h) in enumerate(charts):
        w,h=max(6,math.ceil(w*scale)),max(6,math.ceil(h*scale))
        rects.append((max(w,h)+2*margin,min(w,h)+2*margin,i,h>w))
    free=[(0,0,N,N)]
    result=[]
    for w,h,i,rotate in sorted(rects,reverse=True):
        choices=[(min(W-w,H-h),max(W-w,H-h),j) for j,(_,_,W,H) in enumerate(free) if W>=w and H>=h]
        if not choices: return None
        x,y,W,H=free.pop(min(choices)[2])
        if W-w<H-h:
            free.extend([(x+w,y,W-w,h),(x,y+h,W,H-h)])
        else:
            free.extend([(x+w,y,W-w,H),(x,y+h,w,H-h)])
        result.append((i,rotate,x+margin,y+margin,w-2*margin,h-2*margin))
    return result
lo,hi=1,N
while hi-lo>1:
    mid=(hi+lo)//2
    if layout(mid): lo=mid
    else: hi=mid
print('DENSITY',lo,'CHARTS',len(charts),'SKIP',[(k,len(v)) for k,v in excluded.items()],flush=True)
weights=np.full((N,N,4),.82,dtype=np.float32)
weights[:,:,3]=1
cone_rectangles=[]
for i,rotate,x,y,w,h in layout(lo):
    uv,loops,coords,_,_=charts[i]
    owner=uv.id_data.name
    if 'Paper cone' in owner:
        cone_rectangles.append([x-margin,N-(y+h+margin),w+2*margin,h+2*margin])
    if 'Woven cloth' in owner or 'Paper cone' in owner or 'Veneer' in owner:
        # Preserve the high frequency textile, paper fibres and wood pores.
        factor=.14 if 'Woven cloth' in owner else .57 if 'Paper cone' in owner else .68
        weights[y-margin:y+h+margin,x-margin:x+w+margin,:3]=factor
    for li,(u,v) in zip(loops,coords):
        if rotate: u,v=v,1-u
        uv.data[li].uv=((x+u*w)/N,(y+v*h)/N)

for side in ('Speaker-L','Speaker-R'):
    vertices=[]; indices=[]; lookup={}; names=[]
    for o in sorted(parts,key=lambda obj:obj.name):
        if not o.name.startswith(side):continue
        names.append(o.name)
        geo=o.data
        geo.calc_loop_triangles()
        for tri in geo.loop_triangles:
            if tri.polygon_index in excluded[o.name]: continue
            for li in tri.loops:
                x,y,z=o.matrix_world @ geo.vertices[geo.loops[li].vertex_index].co
                u,v=geo.uv_layers['Grain'].data[li].uv
                p,q=geo.uv_layers['Lightmap'].data[li].uv
                key=(x,z,-y,u,1-v,p,1-q)
                if key not in lookup:
                    lookup[key]=len(vertices)
                    vertices.append(key)
                indices.append(lookup[key])
    assert len(vertices)<65535
    print('MESH',side,len(vertices),len(indices)//3,flush=True)
    np.savez(out/(side+'.npz'),data=np.array(vertices,dtype='<f4'),indices=np.array(indices,dtype='<u2'),names=names)

bpy.ops.object.select_all(action='DESELECT')
for o in parts:o.select_set(True)
bpy.context.view_layer.objects.active=parts[0]
bpy.ops.object.join()
o=bpy.context.object
o.data.uv_layers.active_index=1
im=bpy.data.images.new('Towers | combined',width=N,height=N,alpha=False,float_buffer=True)
im.colorspace_settings.name='Linear'
for m in set(o.data.materials):
    node=m.node_tree.nodes.new('ShaderNodeTexImage')
    node.image=im
    m.node_tree.nodes.active=node
s.cycles.samples=int(os.environ.get('SAMPLES','56'))
s.cycles.use_adaptive_sampling=False
s.cycles.use_denoising=False
s.cycles.diffuse_bounces=4
s.cycles.glossy_bounces=3
s.cycles.max_bounces=8
s.render.bake.view_from='ACTIVE_CAMERA'
s.render.bake.use_pass_transmission=False
print('BAKING',s.cycles.samples,'spp',flush=True)
result=bpy.ops.object.bake(type='COMBINED',target='IMAGE_TEXTURES',uv_layer='Lightmap',
                           use_clear=True,margin=margin,margin_type='EXTEND')
assert 'FINISHED' in result
s.render.image_settings.file_format='OPEN_EXR'
s.render.image_settings.color_mode='RGB'
s.render.image_settings.color_depth='16'
im.save_render(str(out/'Towers.exr'),scene=s)
np.save(out/'weights.npy',weights)
(out/'cone-rectangles.json').write_text(json.dumps(cone_rectangles))
assert len(cone_rectangles)==2
print('DONE',flush=True)
