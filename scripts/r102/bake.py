"""Cycles UV bake of R10 static meshes. Operate on the loaded scene in memory only."""
import bpy, bmesh, argparse, sys, math, json, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from grain import apply_scale
from contract import check_camera, check_mesh, levels
from mathutils import Vector

cli=argparse.ArgumentParser()
cli.add_argument('--dir',type=Path,default=Path('build'))
cli.add_argument('--size',type=int,default=4096)
cli.add_argument('--samples',type=int,default=26)
cli.add_argument('--check',action='store_true')
cli.add_argument('--rack-only',action='store_true',help='Bake the walnut modules in their original UV1 locations')
cli.add_argument('--only-export',action='store_true')
args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
out=args.dir.resolve()
s=bpy.context.scene
assert s.get('Runout.R10') and bpy.app.background
check_camera(s)
for name in ['Writing top',*(f'Housed shelf | {level}' for level in levels)]:
    if name not in s.objects:raise ValueError('Missing support: '+name)
for obj in s.objects:
    if obj.type=='MESH' and obj.name.startswith(('Housed shelf |','Writing top','Stile | solid walnut','Lime')):
        points=[obj.matrix_world@Vector(corner) for corner in obj.bound_box]
        check_mesh(obj.name,[(p.x,p.z,-p.y) for p in points])
if args.check:
    print('Blender camera and support geometry match environment.json')
    sys.exit(0)
out.mkdir(exist_ok=True,parents=True)
for c in s.collection.children:
    if c.name.startswith('04'):c.hide_render=True
assert not any(o.type=='MESH' and o.users_collection[0].name.startswith('04') and not o.users_collection[0].hide_render for o in s.objects)
bpy.ops.object.select_all(action='DESELECT')
parts=[o for o in s.objects if o.type=='MESH' and o.users_collection[0].name[:2] in ('01','02','03','08','09')]
assert len(parts)>100
for part in parts:
    apply_scale(part)
bpy.context.view_layer.update()
# Use a separate mesh copy in memory. Trim remote ends of the floor and wall
# outside both frusta. Interpolated grain UVs keep their physical scale.
def trim(o,axis,lo,hi):
    bm=bmesh.new()
    bm.from_mesh(o.data)
    for value,sign in [(lo,-1),(hi,1)]:
        normal=Vector((0,0,0));normal[axis]=sign
        co=Vector((0,0,0));co[axis]=value-o.location[axis]
        bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
             plane_co=co,plane_no=normal,clear_outer=True,dist=1e-7)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()

for o in parts[:]:
    if o.name.startswith('Floor'):
        if abs(o.location.x)>1.84:
            bpy.data.objects.remove(o,do_unlink=True);parts.remove(o);continue
        trim(o,1,-1.56,.369)
    if o.name.startswith('Lime'):
        trim(o,0,-1.88,1.88)
        trim(o,2,-.823,.79)
bpy.context.view_layer.update()
# Density follows the views that must be supported. The six directions of
# each solid are independent UV charts. Bake on UV1, shade using original UV0.
charts=[]
for o in parts:
    m=o.data
    uv=m.uv_layers['Lightmap']
    m.uv_layers['Grain'].active_render=True
    m.uv_layers.active_index=1
    groups={}
    for f in m.polygons:
        a=max(range(3),key=lambda i:abs(f.normal[i]))
        k=(1,-1) if o.get('disc') else (a,1 if f.normal[a]>0 else -1)
        groups.setdefault(k,[]).extend(f.loop_indices)
    for (a,sign),idx in groups.items():
        axes=([1,2],[0,2],[0,1])[a]
        coords=[tuple(m.vertices[m.loops[i].vertex_index].co[k] for k in axes) for i in idx]
        origin=[min(v[k] for v in coords) for k in range(2)]
        dims=[max(v[k] for v in coords)-origin[k] for k in range(2)]
        dim=1
        if a==1 and sign<0:dim=1.39
        if a==1 and sign>0:dim=.12
        if a==2:dim=.79 if sign>0 else .26
        if a==0:dim=.73
        if o.name.startswith('Lime'):dim=1.0 if sign<0 else .04
        if o.name.startswith('Floor'):dim=.52 if a==2 and sign>0 else .07
        if o.name.startswith(('Tray','Rear','Case','Plinth')) or ' | base' in o.name:dim=.135
        if o.name.startswith('Stile') and a==0:dim=.58
        if o.name.startswith('Housed') and a!=2:dim=.14
        if o.name.startswith('Housed shelf | 346') and a==2:dim=.28
        if o.name.startswith(('Lipping','Slab |','Stile | edge')) and a!=1:dim=.94
        if o.name.startswith('Drawer') and a!=1:dim=.23
        if o.name=='Writing top' and a==2 and sign==1:dim=1.09
        if o.name.startswith('Speaker-'):
            dim=1.9 if a==1 and sign<0 else .46
            if o.get('disc'):dim=2.25
        if o.name.startswith('Baseboard'):dim=.65
        if o.name.startswith('Inset'):dim=1
        coords=[tuple((v[k]-origin[k])/max(dims[k],1e-8) for k in range(2)) for v in coords]
        charts.append((uv,idx,coords,dims[0]*dim,dims[1]*dim,o.name,a,sign))

N=args.size
margin=max(3,round(N/600))
def layout(density):
    rects=[]
    for i,(_,_,_,w,h,*_) in enumerate(charts):
        w,h=max(5,math.ceil(w*density)),max(5,math.ceil(h*density))
        rects.append((max(w,h)+2*margin,min(w,h)+2*margin,i,h>w))
    # Guillotine packing, longest edge first, with gutter on all sides.
    slots=[(0,0,N,N)]
    packed=[]
    for w,h,i,rot in sorted(rects,reverse=True):
        options=[(min(W-w,H-h),max(W-w,H-h),k) for k,(x,y,W,H) in enumerate(slots) if W>=w and H>=h]
        if not options:return None
        x,y,W,H=slots.pop(min(options)[-1])
        if W-w<H-h:slots.extend([(x+w,y,W-w,h),(x,y+h,W,H-h)])
        else:slots.extend([(x+w,y,W-w,H),(x,y+h,w,H-h)])
        packed.append((i,rot,x+margin,y+margin,w-2*margin,h-2*margin))
    return packed
lo,hi=1,N
while hi-lo>1:
    mid=(hi+lo)//2
    if layout(mid):lo=mid
    else:hi=mid
atlas=layout(lo)
print('Atlas',N,'density',lo,'charts',len(atlas),'area',round(sum(w*h for _,_,_,_,w,h in atlas)/N**2,3),flush=True)
# Keep the mask tied to the actual UV1 layout, including after repacking.
# PNG rows start at the top, Blender UVs start at the bottom.
rack=[o for o in parts if o.users_collection[0].name.startswith('01 |')]
rack_names={o.name for o in rack}
if args.rack_only:
    assert len(rack)==10 and all(o.active_material.name.startswith('Matte American Walnut') for o in rack)
ownership={'rackOnly':args.rack_only,'size':N,'margin':margin,'rack':[],'other':[]}
for i,rot,x,y,w,h in atlas:
    tex,idx,coords,_,_,name,axis,sign=charts[i]
    ownership['rack' if name in rack_names else 'other'].append([x,N-y-h,w,h])
    for li,(u,v) in zip(idx,coords):
        if rot:u,v=v,1-u
        tex.data[li].uv=((x+u*w)/N,(y+v*h)/N)
(out/'islands.json').write_text(json.dumps(ownership))
for o in parts:o.select_set(True)
bpy.context.view_layer.objects.active=s.objects['Housed shelf | 0']
# Keep unjoined per-part nodes for export. The packer groups them into batches.
bpy.ops.export_scene.gltf(filepath=str(out/'shell.glb'),export_format='GLB',use_selection=True,
    export_materials='NONE',export_texcoords=True,export_yup=True,export_cameras=False,
    export_normals=False,export_lights=False,export_extras=False)
if not args.only_export:
    towers=[o for o in parts if o.name.startswith('Speaker-')]
    if args.rack_only:
        for obj in parts:
            obj.select_set(obj in rack)
        towers=[]
    for t in towers:
        t.select_set(False)
        t.hide_render=True
    bpy.ops.object.join()
    o=bpy.context.object
    assert len(o.data.uv_layers)==2
    o.data.uv_layers.active_index=1
    im=bpy.data.images.new('Dusk | combined',width=N,height=N,alpha=False,float_buffer=True)
    im.colorspace_settings.name='Linear'
    for m in set(o.data.materials).union(m for t in towers for m in t.data.materials):
        t=m.node_tree.nodes.new('ShaderNodeTexImage')
        t.image=im
        m.node_tree.nodes.active=t
    s.cycles.samples=args.samples
    s.cycles.use_adaptive_sampling=False
    s.cycles.use_denoising=False
    s.cycles.diffuse_bounces=4
    s.cycles.glossy_bounces=3
    s.cycles.max_bounces=8
    s.render.bake.view_from='ACTIVE_CAMERA'
    s.render.bake.use_pass_transmission=False
    print('UV bake started',len(o.data.polygons),args.samples,time.time(),flush=True)
    result=bpy.ops.object.bake(type='COMBINED',target='IMAGE_TEXTURES',uv_layer='Lightmap',
        use_clear=True,margin=margin,margin_type='EXTEND')
    assert 'FINISHED' in result
    if towers:
        # Independent second pass. Turning off either speaker leaves a clean floor.
        bpy.ops.object.select_all(action='DESELECT')
        for t in towers:
            t.hide_render=False
            t.select_set(True)
        bpy.context.view_layer.objects.active=towers[0]
        bpy.ops.object.join()
        bpy.context.object.data.uv_layers.active_index=1
        result=bpy.ops.object.bake(type='COMBINED',target='IMAGE_TEXTURES',uv_layer='Lightmap',
            use_clear=False,margin=margin,margin_type='EXTEND')
        assert 'FINISHED' in result
    print('Baked',time.time(),flush=True)
    s.render.image_settings.file_format='PNG'
    s.render.image_settings.color_mode='RGB'
    s.render.image_settings.color_depth='16'
    im.save_render(str(out/'combined.png'),scene=s)
    s.render.image_settings.file_format='OPEN_EXR'
    s.render.image_settings.color_depth='16'
    s.render.image_settings.exr_codec='ZIP'
    im.save_render(str(out/'combined.exr'),scene=s)
