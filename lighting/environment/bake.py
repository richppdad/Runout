"""Bake one set of R10.2 receivers in memory, with albedo-guided UV denoising."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time
import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts/r102'))
from contract import check_camera, check_mesh
from grain import apply_scale

parser = argparse.ArgumentParser()
parser.add_argument('--dir', required=True, type=Path, help='Parent directory containing islands.json')
parser.add_argument('--surface', choices=['wall', 'floor', 'openings'], required=True)
parser.add_argument('--layer', help='Explicit Blender view layer for a diagnostic pass')
parser.add_argument('--samples', type=int, default=40)
parser.add_argument('--check', action='store_true', help='Validate the layout without rendering')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
openings = args.surface == 'openings'
wall = args.surface != 'floor'
folder = args.dir.resolve() / args.surface
folder.mkdir(exist_ok=True, parents=True)

scene = bpy.context.scene
assert bpy.app.background and scene.get('Runout.R10') and args.samples > 0
check_camera(scene)
for obj in scene.objects:
    if obj.type == 'MESH' and obj.name.startswith(('Housed shelf |', 'Writing top', 'Stile | solid walnut', 'Lime')):
        vertices = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
        check_mesh(obj.name, [(v.x, v.z, -v.y) for v in vertices])

# Like the original R10.2 Combined bake, keep the room, shelves and desk as
# blockers/reflectors. Movable editions and towers get their contacts at runtime.
layer = scene.view_layers[args.layer or ('Approved' if openings else 'Environment ' + args.surface.title())]
assert not openings or layer.name == 'Approved'
bpy.context.window.view_layer = layer
for other in list(scene.view_layers):
    if other != layer:
        scene.view_layers.remove(other)
scene.render.use_compositing = False
for group in scene.collection.children:
    if group.name[:2] in ('04', '08', '09'):
        group.hide_render = True
layer.update()
assert all(any(c.hide_render for c in o.users_collection) for o in scene.objects if o.name.startswith('Speaker-'))
lamps = sorted(o.name for o in layer.objects if o.type == 'LIGHT' and not o.hide_render)
assert lamps and not any(name.startswith('Walnut bounce ') for name in lamps)
bpy.ops.object.select_all(action='DESELECT')

manifest = (folder.parent / 'islands.json').read_bytes()
assert hashlib.sha256(manifest).hexdigest() == 'f7d1afa26983c446f815f63db5bf4c3275f79d8e970f79f79334fdf56d74e53b'
layout = json.loads(manifest)
assert layout['size'] == 4096 and layout['margin'] == 7
axis, sign = (1, -1) if wall else (2, 1)
prefix = 'Lime wall | continuous' if wall else 'Floor | board '
charts = [c for c in layout['charts'] if c[0].startswith(prefix) and c[1:3] == [axis, sign]]
assert len(charts) == (1 if wall else 23)
# Integer crops keep the original sample density and subpixel placement.
# The Approved pass projects the same continuous wall through a smaller
# window with 32 extra pixels on all sides for the denoiser.
left, top, width, height = {
    'wall': (0, 2576, 3520, 1520),
    'floor': (0, 0, 3072, 1520),
    'openings': (816, 3000, 1880, 672),
}[args.surface]
margin = layout['margin']


def trim(obj, dimension, limits):
    """R10.2 receiver extent. Interpolate Grain on intersections, as in scripts/r102/bake.py."""
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    for limit, direction in zip(limits, (-1, 1)):
        normal, plane = Vector(), Vector()
        normal[dimension] = direction
        plane[dimension] = limit - obj.location[dimension]
        bmesh.ops.bisect_plane(mesh, geom=list(mesh.verts) + list(mesh.edges) + list(mesh.faces),
                               plane_co=plane, plane_no=normal, clear_outer=True, dist=1e-7)
    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.update()


# Preserve separate objects, UV0 and material slots. Only faces pointing at
# the targeted chart bake into tile 1001. All other faces remain ray-visible.
images = set()
for name, a, direction, rot, x, y, w, h in charts:
    obj = layer.objects[name]
    assert obj.users_collection[0].name.startswith('03 |')
    assert not obj.hide_render
    apply_scale(obj)
    if wall:
        trim(obj, 0, (-1.88, 1.88))
        trim(obj, 2, (-.823, .79))
    else:
        trim(obj, 1, (-1.56, .369))
    mesh = obj.data
    lm = mesh.uv_layers['Lightmap']
    mesh.uv_layers['Grain'].active_render = True
    mesh.uv_layers.active_index = 1
    u_axis, v_axis = (0, 2) if wall else (0, 1)
    selected = []
    for face in mesh.polygons:
        major = max(range(3), key=lambda k: abs(face.normal[k]))
        if major == a and face.normal[major] * direction > 0:
            selected.extend(face.loop_indices)
        else:
            for i in face.loop_indices:
                lm.data[i].uv = (2.5, 2.5)
    points = [mesh.vertices[mesh.loops[i].vertex_index].co for i in selected]
    u0, v0 = min(p[u_axis] for p in points), min(p[v_axis] for p in points)
    du = max(p[u_axis] for p in points) - u0
    dv = max(p[v_axis] for p in points) - v0
    if openings:
        assert x < left and y < top and x + w > left + width and y + h > top + height
    else:
        assert x >= margin and y >= top + margin and x + w + margin <= width and y + h + margin <= top + height
    assert abs(du - (3.76 if wall else .162)) < .003 and abs(dv - (1.613 if wall else 1.924)) < .003, (name, du, dv)
    for i, p in zip(selected, points):
        u, v = (p[u_axis] - u0) / du, (p[v_axis] - v0) / dv
        if rot:
            u, v = v, 1-u
        lm.data[i].uv = ((x - left + u*w)/width, 1 - (y - top + (1-v)*h)/height)
    images.update(mesh.materials)
    obj.select_set(True)
    layer.objects.active = obj

metadata = dict(surface=args.surface, charts=charts, layer=layer.name, lights=lamps, samples=args.samples,
                crop=[left, top, width, height], margin=margin)
print('Receiver geometry and UV validated', len(charts), 'charts,', len(lamps), 'lights,', layer.name, flush=True)
if args.check:
    sys.exit(0)

scene.cycles.use_adaptive_sampling = False
scene.cycles.use_denoising = False
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 3
scene.cycles.max_bounces = 8
scene.render.bake.view_from = 'ACTIVE_CAMERA'
scene.render.bake.use_pass_transmission = False
nodes = []
for mat in images:
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    mat.node_tree.nodes.active = node
    nodes.append(node)


def bake(name, samples, **settings):
    image = bpy.data.images.new('Environment | ' + name, width, height, alpha=False, float_buffer=True)
    image.colorspace_settings.name = 'Linear'
    for target in nodes:
        target.image = image
    scene.cycles.samples = samples
    start = time.perf_counter()
    print('Begin', name, samples, 'spp', flush=True)
    result = bpy.ops.object.bake(target='IMAGE_TEXTURES', uv_layer='Lightmap', use_clear=True,
                                 margin=margin, margin_type='EXTEND', **settings)
    assert 'FINISHED' in result
    print(name, 'seconds', round(time.perf_counter() - start, 2), flush=True)
    fmt = scene.render.image_settings
    fmt.file_format, fmt.color_mode, fmt.color_depth = 'OPEN_EXR', 'RGB', '16'
    fmt.exr_codec = 'ZIP'
    image.save_render(str(folder / (name + '.exr')), scene=scene)
    bpy.data.images.remove(image)


# Guide OIDN with the shader colours to preserve fine wood fibres.
bake('combined', args.samples, type='COMBINED')
bake('albedo', 2, type='DIFFUSE', pass_filter={'COLOR'})
scene.use_nodes = True
tree = scene.node_tree
tree.nodes.clear()
denoise = tree.nodes.new('CompositorNodeDenoise')
denoise.prefilter = 'ACCURATE'
denoise.use_hdr = True
for name, socket in [('combined', 'Image'), ('albedo', 'Albedo')]:
    source = tree.nodes.new('CompositorNodeImage')
    source.image = bpy.data.images.load(str(folder / (name + '.exr')))
    source.image.colorspace_settings.name = 'Linear'
    tree.links.new(source.outputs['Image'], denoise.inputs[socket])
sink = tree.nodes.new('CompositorNodeOutputFile')
sink.base_path = str(folder)
sink.format.file_format = 'PNG'
sink.format.color_mode = 'RGB'
sink.format.color_depth = '16'
sink.file_slots[0].path = 'Dusk-'
tree.links.new(denoise.outputs[0], sink.inputs[0])
scene.render.resolution_x = scene.render.resolution_y = 4
scene.cycles.samples = 1
scene.render.use_compositing = True
bpy.ops.render.render()
png = folder / 'Dusk-0001.png'
metadata['sha256'] = hashlib.sha256(png.read_bytes()).hexdigest()
(folder / 'bake.json').write_text(json.dumps(metadata, indent=2) + '\n')
print('Albedo-guided bake complete', args.surface, metadata['sha256'], flush=True)
