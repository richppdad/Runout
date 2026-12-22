"""Run on the packed Olive Speakers scene in Blender 3.6.23 with -- <new.blend>."""
from pathlib import Path
import bpy, sys
from mathutils import Vector

target = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
assert target != Path(bpy.data.filepath).resolve()
s = bpy.context.scene
parts = bpy.data.collections['01 | Walnut casework'].objects
assert len(parts) == 10
for vertical, count, tint in [(False, 6, (.158, .117, .090)), (True, 4, (.223, .187, .139))]:
    mat = bpy.data.materials['Matte American Walnut' + (' | Uprights' if vertical else '')]
    assert sum(o.active_material == mat for o in parts) == mat.users == count
    nodes = {n.type: n for n in mat.node_tree.nodes}
    assert nodes['UVMAP'].uv_map == 'Grain'
    # Source U runs 1.08/m up the stiles and .87/m along the shelves.
    nodes['VECT_MATH'].inputs[1].default_value = (.56 * (.87/1.08 if vertical else 1), .775, 1)
    nodes['GAMMA'].inputs[1].default_value = 1.91
    nodes['MIX_RGB'].inputs[2].default_value = (*tint, 1)
    for stop, value in zip(nodes['VALTORGB'].color_ramp.elements, (.365, .56)):
        stop.color = (value, value, value, 1)
    nodes['BSDF_PRINCIPLED'].inputs['Specular'].default_value = .193
    nodes['NORMAL_MAP'].inputs['Strength'].default_value = .42

approved, local = s.view_layers
fill = bpy.data.collections.new('05c | Refined Walnut — shelf bounce')
s.collection.children.link(fill)
for layer in (approved, local):
    layer.layer_collection.children[fill.name].exclude = True
refined = s.view_layers.new('Refined Walnut')
refined.layer_collection.children['05a | Approved lights'].exclude = True
for row, top in enumerate((.318, -.028), 1):
    for side in (-1, 1):
        name = 'Walnut bounce %d %s' % (row, 'L' if side < 0 else 'R')
        src = bpy.data.lights.new(name, 'AREA')
        src.shape = 'RECTANGLE'
        src.size, src.size_y = 1.115, .30
        src.energy = 1.04 if side < 0 else 1.08
        src.color = (1, .71, .486)
        lamp = bpy.data.objects.new(name, src)
        fill.objects.link(lamp)
        lamp.location = (side * .556, -.142, top - .012)
        aim = Vector((side * .536, .364, top - .252))
        lamp.rotation_euler = (aim - lamp.location).to_track_quat('-Z','Y').to_euler()
for layer, count in zip(s.view_layers, (23, 23, 27)):
    layer.update()
    assert sum(o.type == 'LIGHT' for o in layer.objects) == count
for o in parts:
    if not o.pass_index:
        o.pass_index = 21
    assert o.pass_index in (12, 21)
# Retain the previous floor and plinth composite. The wall is a single receiver.
tree = s.node_tree
def node(kind, x, y, *inputs, **kw):
    n = tree.nodes.new('CompositorNode' + kind)
    n.location = (x, y)
    for k,v in kw.items():
        setattr(n, k, v)
    for i,v in enumerate(inputs):
        if isinstance(v, (float,int)):
            n.inputs[i].default_value = v
        else:
            tree.links.new(v, n.inputs[i])
    return n
def op(x, y, name, *sockets):
    return node('Math', x, y, *sockets, operation=name).outputs[0]
base = tree.nodes['Render Layers']
xyz = tree.nodes['Separate XYZ'].outputs
dest = tree.nodes['Composite']
old = dest.inputs[0].links[0].from_socket
ref = node('RLayers', 980, -690, layer=refined.name)
rack = node('IDMask', 0, -300, base.outputs['IndexOB'], index=21, label='Boards and lippings')
wood = op(410, -180, 'MAXIMUM', rack.outputs[0], tree.nodes['ID Mask.001'].outputs[0])
inside = op(-70, -540, 'LESS_THAN', tree.nodes['Math'].outputs[0], .98)
wall = op(-70, -760, 'LESS_THAN', op(-275,-760,'ABSOLUTE',op(-480,-760,'SUBTRACT',xyz[1],.364)),.0002)
# Pass if | |z+.014| - .173 | < .159. Two 318 mm apertures.
rows = op(330,-1020,'LESS_THAN',op(130,-1020,'ABSOLUTE',op(-70,-1020,'SUBTRACT',
          op(-275,-1020,'ABSOLUTE',op(-480,-1020,'ADD',xyz[2],.014)),.173)),.159)
mask = op(660,-480,'MULTIPLY',op(360,-545,'MULTIPLY',inside,wall),rows)
area = op(930, -135, 'MAXIMUM', wood, mask)
combined = node('MixRGB', 1280, 190, area, old, ref.outputs['Image'], label='Walnut + two openings')
dest.location = (1510, 190)
tree.links.new(combined.outputs[0], dest.inputs[0])
s['Runout.refined'] = 'Refined Walnut: 10 timber parts + incident light on the original wall in both openings. No backboard.'
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(target), compress=True)
