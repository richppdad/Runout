"""Replace only the two original towers in the packed Runout Room Lighting scene."""
import bpy, os, sys
from math import cos, sin, pi
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from materials import material_set
s=bpy.context.scene
out=Path(os.environ['RESULT_DIR'])
out.mkdir(exist_ok=True,parents=True)
front=-244.5
zc=-555.86
m=material_set()
parts=[]

def local(v):
    return tuple(c*.001 for c in v)

def adopt(o,name,material,kind):
    o.name=prefix+name
    o.data.name=o.name
    if col not in list(o.users_collection):
        for c in list(o.users_collection): c.objects.unlink(o)
        col.objects.link(o)
    o.data.materials.append(m[material])
    o['chart']=kind
    parts.append(o)
    return o

def mesh(name,material,kind,v,f,loc):
    me=bpy.data.meshes.new(name)
    me.from_pydata([local(p) for p in v],[],f)
    me.update()
    o=bpy.data.objects.new(name,me)
    col.objects.link(o)
    o.location=local(loc)
    for p in me.polygons: p.use_smooth=True
    return adopt(o,name,material,kind)

def apply(o,mod):
    bpy.context.view_layer.objects.active=o
    bpy.ops.object.modifier_apply(modifier=mod.name)

def block(loc,dims,bevel,steps=5):
    bpy.ops.mesh.primitive_cube_add(size=1,location=local(loc))
    o=bpy.context.object
    o.scale=local(dims)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod=o.modifiers.new('Edge break','BEVEL')
        mod.width=bevel*.001
        mod.segments=steps
        mod.limit_method='ANGLE'
        apply(o,mod)
    return o

def cut(o,tool):
    mod=o.modifiers.new('Machined recess','BOOLEAN')
    mod.operation='DIFFERENCE'
    mod.solver='EXACT'
    mod.object=tool
    apply(o,mod)
    bpy.data.objects.remove(tool,do_unlink=True)

def cabinet():
    o=block((cx,-97.25,-443),(150,294.5,684),1.95,6)
    for z,r in [(-151,34.55),(-248,62.5)]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=r*.001,depth=.032,
            location=local((cx,front+9,z)),rotation=(pi/2,0,0))
        cut(o,bpy.context.object)
    cut(o,block((cx,front,zc),(135,14,376.2),4.4,8))
    # Keep the flat planes truly flat even at the fine recesses.
    for p in o.data.polygons:
        p.use_smooth=True
    o.data.use_auto_smooth=True
    o.data.auto_smooth_angle=.68
    mod=o.modifiers.new('Planar highlights','WEIGHTED_NORMAL')
    mod.keep_sharp=True
    apply(o,mod)
    adopt(o,'Veneer','wood','box')
    adopt(block((cx,-100,-785.75),(147,286,1.5),.48,3),'Shadow line','seal','box')
    adopt(block((cx,-100,-792.5),(151,290,12),1.34),'Foot plate','shoe','box')
    for x in (-60,60):
        for y in (-227,26):
            profile=[(0,-798.4),(9.65,-798.4),(10,-798.85),(10,-800.65),
                (9.65,-801.1),(9.18,-801.2),(9.25,-801.75),(9.85,-802.2),(10.05,-803.3),
                (10.05,-809.55),(9.91,-810.48),(9.35,-811.55),(8.7,-812),(0,-812)]
            v=[]; f=[]
            for r,z in profile:
                v.extend([(r*cos(i*pi/20),r*sin(i*pi/20),z+805) for i in range(40)] if r else [(0,0,z+805)])
            rings(v,f,profile,40)
            foot=mesh('Isolator','rubber','foot',v,f,(cx+x,y,-805))
            foot.data.materials.append(m['bezel'])
            for p in foot.data.polygons[:200]: p.material_index=1

def rings(v,f,profile,n):
    k=0
    for (r,_),(r2,_) in zip(profile,profile[1:]):
        for i in range(n):
            j=(i+1)%n
            if r==0: f.append((k,k+1+i,k+1+j))
            elif r2==0: f.append((k+i,k+n,k+j))
            else: f.append((k+i,k+n+i,k+n+j,k+j))
        k+=n if r else 1

def lathe(name,z,mat,profile,n=112,x=0):
    v=[]; f=[]
    for r,d in profile:
        v.extend([(r*cos(i*2*pi/n),-d,r*sin(i*2*pi/n)) for i in range(n)] if r else [(0,-d,0)])
    rings(v,f,profile,n)
    return mesh(name,mat,'face',v,f,(cx+x,front,z))

def bolts(z,radius,count,offset,height):
    for i in range(count):
        a=(i+offset)*2*pi/count
        x=radius*cos(a)
        z1=z+radius*sin(a)
        screw=lathe('Socket',z1,'screw',[(r,height+d) for r,d in
            [(0,-.12),(.69,-.12),(.75,.25),(.86,.37),(1.35,.36),(1.57,.23),(1.72,.02),(1.84,-.23)]],18,x)
        screw.data.materials.append(m['seal'])
        for p in screw.data.polygons[:36]: p.material_index=1
        for j in range(19,37):
            if (j-19)%3:
                v=screw.data.vertices[j]
                v.co.x*=.884
                v.co.z*=.884

def drivers():
    lathe('Tweeter',-151,'silk',[(0,.9),(2,.82),(4,.51),(6,.02),(8,-.75),(9.6,-1.7),(10,-2.18),(10.45,-2.65)])
    lathe('Waveguide',-151,'alloy',[(10.2,-2.95),(10.44,-2.48),(10.8,-2.32),(11.26,-2.45),(11.68,-2.75),
        (12.1,-2.68),(13,-2.37),(16,-1.65),(20,-.72),(23,-.22),(26,.06),(30,.23),(32,.19),(33.28,-.03),(33.82,-.46),(34.1,-1.1),(34.28,-2.6),(34.6,-3.2)])
    bolts(-151,29.06,4,.5,.24)
    lathe('Dust cap',-248,'silk',[(0,-11.55),(2,-11.64),(4,-11.93),(6,-12.45),(8,-13.16),(10,-14.29),
        (11.25,-15.25),(11.95,-15.78),(12.22,-16.04),(12.47,-16.36),(12.74,-16.44),(13.1,-16.55)])
    lathe('Paper cone',-248,'cone',[(11.7,-16.89),(12.3,-16.52),(12.74,-16.36),(13.3,-16.13),
        (15,-15.56),(19,-14.07),(24,-12.15),(29,-10.05),(34,-7.75),(38,-5.7),(41,-4.12),(42.9,-3.14),(43.95,-2.78),(44.55,-2.72),(45.2,-2.74)],144)
    lathe('Butyl roll',-248,'rubber',[(44.40,-2.93),(44.9,-2.03),(45.34,-1.77),(45.8,-1.48),
        (46.37,-.67),(46.99,.32),(47.71,1.18),(48.48,1.65),(49.22,1.82),(49.9,1.7),(50.6,1.38),
        (51.25,.7),(51.9,-.26),(52.39,-1.21),(53,-1.86),(53.6,-2),(54.55,-1.98)],144)
    lathe('Inset basket',-248,'bezel',[(54,-2.18),(54.39,-1.81),(54.72,-.84),(55.05,-.33),(55.67,-.01),
        (56.3,.16),(58,.27),(59.8,.19),(60.8,-.02),(61.44,-.42),(61.86,-1.08),(62.08,-1.92),(62.55,-3.31)],144)
    bolts(-248,58.15,8,0,.30)

def grille():
    # Sections follow the turn of the textile over a concealed support.
    profile=[(2.75,-5.7),(2.32,-3.95),(1.98,-2.58),(1.51,-1.19),(1.02,-.34),
             (.38,.06),(-.20,.45),(-.66,1.04),(-.95,1.72),(-1.06,2.52),(-1.10,4.5),(-1.15,8),(-1.22,15),(-1.29,29),(-1.33,45)]
    v=[]; f=[]
    n=10
    count=4*(n+1)
    for d,inset in profile:
        w,h=66.32-inset,186.92-inset
        r=max(1.3,3.85-inset)
        for q,(sx,sz) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
            for i in range(n+1):
                a=(q+i/n)*pi/2
                v.append(((w-r)*sx+r*cos(a),d,(h-r)*sz+r*sin(a)))
    for j in range(len(profile)-1):
        for i in range(count):
            k=j*count+i; k1=j*count+(i+1)%count
            f.append((k,k1,k1+count,k+count))
    f.append(tuple(range(len(v)-count,len(v))))
    textile=mesh('Woven cloth','cloth','face',v,f,(cx,front,zc))
    textile.data.materials.append(m['seal'])
    for p in textile.data.polygons[:4*count]: p.material_index=1

def grain(o):
    me=o.data
    uv=me.uv_layers.new(name='Grain')
    for p in me.polygons:
        a=max(range(3),key=lambda j:abs(p.normal[j]))
        for i in p.loop_indices:
            x,y,z=me.vertices[me.loops[i].vertex_index].co
            if o['chart']=='box':
                u,v=[(z,y),(z,x),(y,x)][a]
                coord=(.54+u*1.13, .23+.29*a+v*1.14+(.146 if cx>0 else 0))
            else:
                coord=(x/.052,z/.052)
            uv.data[i].uv=coord

for side,cx in [('L',-1216),('R',1216)]:
    prefix='Speaker-'+side+' | '
    col=s.objects[prefix+'Veneer'].users_collection[0]
    for o in list(s.objects):
        if o.name.startswith(prefix): bpy.data.objects.remove(o,do_unlink=True)
    cabinet()
    drivers()
    grille()
for o in parts: grain(o)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=None
bpy.context.view_layer.update()
print('TOWERS',len(parts),'PARTS',sum(len(o.data.polygons) for o in parts),'FACES',flush=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Runout-Speakers.blend'),compress=True)
