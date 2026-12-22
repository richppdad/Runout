"""Blender 3.6.23: run on Refined Walnut Shelves with -- A|B|C <new.blend>."""
from pathlib import Path
from mathutils import Vector
import bpy, math, sys

stage, path = sys.argv[sys.argv.index('--')+1:]
assert stage in ('A', 'B', 'C') and Path(path).resolve() != Path(bpy.data.filepath)
s = bpy.context.scene
console = [o for o in bpy.data.collections['02 | Writing surface and four drawers'].objects if o.type=='MESH']
assert len(console) == 37
fronts = sorted([o for o in console if o.name.endswith('| inset pull')],key=lambda o:o.location.x)
assert len(fronts)==4
for l,r in zip(fronts,fronts[1:]):
    gap = r.location.x-l.location.x-(r.dimensions.x+l.dimensions.x)/2
    assert abs(gap-.00268) < .00001

def separate(objects, label):
    m = objects[0].active_material
    assert all(o.active_material == m and len(o.data.materials)==1 for o in objects)
    new = m.copy()
    new.name = 'Console | '+label
    for o in objects:
        o.data.materials[0] = new
    return new

def wood(mat, tint, gamma, spec, limits, normal, bump):
    nodes = {n.type:n for n in mat.node_tree.nodes}
    nodes['MIX_RGB'].inputs[2].default_value = (*tint,1)
    nodes['GAMMA'].inputs[1].default_value = gamma
    nodes['BSDF_PRINCIPLED'].inputs['Specular'].default_value = spec
    for e,v in zip(nodes['VALTORGB'].color_ramp.elements, limits):
        e.color = (v,v,v,1)
    nodes['NORMAL_MAP'].inputs['Strength'].default_value = normal
    nodes['BUMP'].inputs['Strength'].default_value = bump

def project(mat, axis_u, axis_v, offset):
    # One unbroken cut of veneer in world metres. A small depth component
    # carries the cut through the existing rounded transitions into the pulls.
    t = mat.node_tree
    def node(kind, x, y, name):
        n = t.nodes.new('ShaderNode'+kind)
        n.label = name
        n.location = (x,y)
        return n
    xyz = node('NewGeometry',-1780,250,'Position in metres')
    uv = node('CombineXYZ',-1280,230,'Single flitch')
    for i,axis in enumerate((axis_u,axis_v)):
        dot = node('VectorMath',-1530,315-250*i,'Long grain' if not i else 'Cross grain')
        dot.operation = 'DOT_PRODUCT'
        dot.inputs[1].default_value = axis
        t.links.new(xyz.outputs['Position'],dot.inputs[0])
        t.links.new(dot.outputs['Value'],uv.inputs[i])
    start = node('VectorMath',-1050,230,'Cut origin')
    start.operation='ADD'
    start.inputs[1].default_value=(*offset,0)
    t.links.new(uv.outputs[0],start.inputs[0])
    for n in t.nodes:
        if n.type=='TEX_IMAGE':
            assert n.extension == 'REPEAT'
            t.links.new(start.outputs[0],n.inputs['Vector'])

veneer = separate(fronts,'Sequence cut walnut')
# Across all drawers X spans [-1.01466,1.01466] with the same Y at the front.
# This maps to U=[.033,.967], so no image repeats, even across the three gaps.
project(veneer,(.46,.11,0),(0,.185,.775),(.5+.11*.2845,.638+.775*.67825+.185*.2845))

def save():
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=path,compress=True,relative_remap=False)
if stage in ('B','C'):
    # Avoid loading the original deep relief twice on a projected sheet.
    wood(veneer,(.202,.156,.131),1.65,.239,(.367,.536),1.16,.205)
    top = separate([s.objects['Writing top']], 'Satin worktop')
    wood(top,(.186,.154,.132),1.71,.266,(.352,.519),1.49,.246)
    # Follow the actual incline of the writing surface and wrap the top cut
    # onto the edge. U runs from .0216 to .9784 across the entire top.
    angle = s.objects['Writing top'].matrix_world.to_euler().x
    assert abs(angle-.173)<.0001
    c,sn=math.cos(angle),math.sin(angle)
    across=(0,.79*c,.79*sn)
    origin=.272+.79*sn*.482
    project(top,(.46,0,0),across,(.5,origin))

    def collection(name):
        group=bpy.data.collections.new(name)
        s.collection.children.link(group)
        return group
    main = collection('05d | Original desk sources')
    bounce = collection('05e | Console softboxes')
    # All old layers retain their own sources. Console uses the existing
    # local floor/shelf rig with a dedicated copy of each console emitter.
    for layer in s.view_layers:
        layer.layer_collection.children[bounce.name].exclude=True
    for name in ['A | Work light','A | Rear wash']:
        obj=s.objects[name]
        main.objects.link(obj)
        bpy.data.collections['05 | Late evening light'].objects.unlink(obj)
    for o in list(bpy.data.collections['05b | Floor and inner stiles'].objects):
        if o.name.startswith(('Floor grazing','A | Hidden shelf')):
            bounce.objects.link(o)
    def softbox(src, title, loc, rot, watts, size, spread, color):
        orig=s.objects[src]
        obj=orig.copy()
        obj.data=orig.data.copy()
        bounce.objects.link(obj)
        obj.name='Console | '+title
        obj.location=loc
        obj.rotation_euler=rot
        obj.data.energy=watts
        obj.data.size,obj.data.size_y=size
        obj.data.spread=math.radians(spread)
        obj.data.color=color
        return obj
    softbox('A | Work light','Back bounce',(.012,.048,-.411),(-.222,0,-.013),
            8.28,(1.978,.288),155,(1,.605,.354))
    softbox('A | Rear wash','Wall return',(-.012,.083,-.421),(.859,0,.012),
            1.94,(1.972,.106),122,(1,.54,.28))
    softbox('A | Apron.001','Apron',(-.014,-.319,-.399),(.548,0,.012),
            11.58,(2.04,.257),148,(1,.57,.33))
    softbox('Console | broad fill.001','Low return',(.014,-1.13,-.319),(1.053,0,-.02),
            12.85,(2.29,.942),162,(1,.666,.467))

    layer=s.view_layers.new('Console')
    for name in ('05a | Approved lights','05b | Floor and inner stiles',
                 '05c | Refined Walnut — shelf bounce',main.name):
        layer.layer_collection.children[name].exclude=True
    for l,n in zip(s.view_layers,(23,23,27,23)):
        l.update()
        assert sum(o.type=='LIGHT' for o in l.objects)==n
    for obj in console:
        assert obj.pass_index in (0,11)
        obj.pass_index=22
    tree=s.node_tree
    dest=tree.nodes['Composite']
    prev=dest.inputs[0].links[0].from_socket
    def node(kind,xy,label):
        n=tree.nodes.new('CompositorNode'+kind)
        n.location=xy
        n.label=label
        return n
    light=node('RLayers',(1550,-420),'Refined Walnut Console')
    light.layer=layer.name
    mask=node('IDMask',(1530,-75),'Desk, case and four drawers')
    mask.index=22
    tree.links.new(tree.nodes['Render Layers'].outputs['IndexOB'],mask.inputs[0])
    mix=node('MixRGB',(1840,190),'Console only')
    dest.location=(2090,190)
    for k,socket in enumerate((mask.outputs[0],prev,light.outputs['Image'])):
        tree.links.new(socket,mix.inputs[k])
    tree.links.new(mix.outputs[0],dest.inputs[0])
    s['Runout.console']='Console layer, index 22. Projected horizontal walnut. All Grain and Lightmap UVs retained.'

if stage=='C':
    edge = separate([s.objects['Slab | eased front edge']], 'Soft front arris')
    wood(edge,(.152,.119,.097),1.71,.277,(.316,.485),1.28,.188)
    # Fold the same sheet around the upper front corner.
    board=s.objects['Writing top']
    top_corner=board.matrix_world @ Vector((0,-.335,.0135))
    along=(0,-.79*sn,.79*c)
    fold=origin+top_corner.dot(Vector(across))-top_corner.dot(Vector(along))
    project(edge,(.46,0,0),along,(.5,fold))
    plinth=separate([s.objects['Plinth | shadow gap']], 'Inset base')
    wood(plinth,(.216,.185,.164),1.58,.218,(.414,.569),1.04,.165)
    project(plinth,(.46,0,0),(0,.15,.77),(.536,.91))
    side=separate([o for o in console if o.name.startswith('Return under desk')],'Side returns')
    wood(side,(.191,.153,.127),1.696,.242,(.365,.532),1.26,.215)
    recess=separate([o for o in console if o.name.startswith('Inset | shadow')],'Recess')
    lip=separate([o for o in console if o.name.startswith('Inset | rubbed brass')],'Muted brass')
    for m,col,metal,rough in ((recess,(.014,.0088,.0059),0,.66),
                              (lip,(.323,.192,.083),.76,.465)):
        bsdf=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        bsdf.inputs['Base Color'].default_value=(*col,1)
        bsdf.inputs['Metallic'].default_value=metal
        bsdf.inputs['Roughness'].default_value=rough
save()
