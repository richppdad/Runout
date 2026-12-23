"""Author the two architecture materials and local light passes in the approved Console scene."""
import argparse
from pathlib import Path
import sys
import bpy

parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('--materials-only', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
s = bpy.context.scene
wall = s.objects['Lime wall | continuous']
boards = [o for o in s.objects if o.name.startswith('Floor | board ')]
assert len(boards) == 23 and len(s.view_layers) == 4 and wall.active_material.users == 1
floor = boards[0].active_material
assert floor.users == 23 and all(o.active_material == floor for o in boards)
scans = [floor.node_tree.nodes['Image Texture' + suffix].image for suffix in ('', '.001', '.002')]
assert all(i.packed_file and tuple(i.size) == (4096, 4096) for i in scans)
assert [i.colorspace_settings.name for i in scans] == ['sRGB', 'Non-Color', 'Non-Color']


class Grain:
    def __init__(self, material, label, offset):
        self.tree = material.node_tree
        self.frame = self.tree.nodes.new('NodeFrame')
        self.frame.label, self.frame.location = label, offset

    def node(self, kind, x, y, label, params=None, **kwargs):
        n = self.tree.nodes.new('ShaderNode' + kind)
        n.parent = self.frame
        n.location, n.label = (x, y), label
        for key, value in kwargs.items():
            setattr(n, key, value)
        for key, value in (params or {}).items():
            self.feed(n, key, value)
        return n

    def feed(self, n, key, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, n.inputs[key])
        else:
            n.inputs[key].default_value = value

    def scan(self, uv):
        return [self.node('TexImage', 500, -360*i, name, {0: uv}, image=image).outputs[0]
                for i, (image, name) in enumerate(zip(scans, ('Walnut | sRGB', 'Satin pores | linear', 'OpenGL | linear')))]

    def scale(self, x, y, name, src, low, high, a, b):
        return self.node('MapRange', x, y, name, {0: src, 1: low, 2: high, 3: a, 4: b}, clamp=True).outputs[0]


def wall_material():
    g = Grain(wall.active_material, 'Environment   /   Vertical veneer   •   2.25 m continuous grain', (-1450, -1730))
    n = g.tree.nodes
    surface = n['Principled BSDF.001']
    # Retain the original colour mapping, low frequencies and indirect branch.
    # Use the same sampling across the entire wall. The signed quarter-turn also
    # applies to the tangent basis of the normal map.
    uv = g.node('UVMap', -1460, 0, 'Original UV0', uv_map='Grain').outputs[0]
    coord = g.node('Mapping', -1250, 0, 'Long axis upwards', {0: uv, 1: (.26, .655, 0),
                   2: (0, 0, -1.570796327), 3: (.513, .513, 1)}).outputs[0]
    # A slow, sub-centimetre wander breaks repetition across the wall.
    # Offset the three maps together without changing the Grain UVs.
    flow = g.node('TexNoise', -1000, -275, 'Fibre drift', {0: coord, 'Scale': 3.4,
                  'Detail': 1.45, 'Roughness': .42}).outputs['Color']
    drift = g.node('VectorMath', -740, -275, 'Centre variation', {0: flow, 1: (.5, .5, .5)},
                   operation='SUBTRACT').outputs[0]
    coord = g.node('VectorMath', -410, 0, 'Continuous sample', {0: drift, 1: (.091, .011, 0), 2: coord},
                   operation='MULTIPLY_ADD').outputs[0]
    wood, rough, normal = g.scan(coord)
    lum = g.node('RGBToBW', 820, 0, 'Pigment only', {0: wood}).outputs[0]
    density = g.scale(1030, 0, 'Limit dark pores', lum, .195, .410, .706, 1.220)
    n['Mix (Legacy).004'].inputs[0].default_value = .21
    color = g.node('MixRGB', 1300, 0, 'Keep warm veneer', {0: 1, 1: n['Mix (Legacy).004'].outputs[0],
                   2: density}, blend_type='MULTIPLY').outputs[0]
    g.feed(surface, 'Base Color', color)
    satin = g.scale(835, -350, 'Open pores', rough, .48, .77, .535, .728)
    finish = g.node('MixRGB', 1300, -350, 'Matte finish', {0: .53, 1: n['Color Ramp.004'].outputs[0],
                    2: satin}).outputs[0]
    g.feed(surface, 'Roughness', finish)
    # Image U points along +V and image V along -U in the original tangent frame.
    r, green, b = g.node('SeparateXYZ', 810, -720, 'Tangent RGB', {0: normal}).outputs
    inv = g.node('Math', 1010, -790, '1 - G', {0: 1, 1: green}, operation='SUBTRACT').outputs[0]
    basis = g.node('CombineXYZ', 1210, -720, 'Rotated basis', {0: inv, 1: r, 2: b}).outputs[0]
    detail = g.node('NormalMap', 1420, -720, 'Pore normals', {0: .86, 1: basis}, uv_map='Grain').outputs[0]
    relief = n['Bump.003']
    relief.parent, relief.location = g.frame, (1650, -490)
    g.feed(relief, 'Height', density)
    g.feed(relief, 'Normal', detail)
    g.feed(relief, 'Strength', .24)
    g.feed(relief, 'Distance', .00012)
    surface.parent, surface.location = g.frame, (1870, 0)


def floor_material():
    g = Grain(floor, 'Environment   /   Oiled boards   •   original UV offsets, grain along length', (-1450, -1620))
    uv = g.node('UVMap', 0, 0, 'Individual board UV0', uv_map='Grain').outputs[0]
    coord = g.node('VectorMath', 220, 0, '2.6 m leaf', {0: uv, 1: (.59, .59, 1)}, operation='MULTIPLY').outputs[0]
    wood, rough, normal = g.scan(coord)
    # Position of each board origin is constant along its full length, including bevels.
    origin = g.node('ObjectInfo', 0, 510, 'Board origin').outputs['Location']
    phase = g.node('VectorMath', 220, 510, 'Board phase', {0: origin, 1: (14.45, 0, 0)}, operation='DOT_PRODUCT').outputs['Value']
    wave = g.node('Math', 440, 510, 'Cut variation', {0: phase}, operation='SINE').outputs[0]
    variation = g.scale(670, 510, 'Subtle oil uptake', wave, -1, 1, .925, 1.075)
    pigment = g.node('Gamma', 820, 0, 'Original smoke', {0: wood, 1: 1.73}).outputs[0]
    tint = g.node('MixRGB', 1070, 0, 'Original tint', {0: 1, 1: pigment,
                  2: g.tree.nodes['Mix (Legacy)'].inputs[2].default_value[:]}, blend_type='MULTIPLY').outputs[0]
    albedo = g.node('MixRGB', 1320, 0, 'Board absorption', {0: 1, 1: tint, 2: variation}, blend_type='MULTIPLY').outputs[0]
    satin = g.scale(1070, -340, 'Satin oil', rough, .46, .76, .431, .638)
    detail = g.node('NormalMap', 820, -720, 'Open grain', {0: 1.22, 1: normal}, uv_map='Grain').outputs[0]
    relief = g.node('Bump', 1080, -720, 'Fine vessels', {'Strength': .27, 'Distance': .00016,
                    'Height': wood, 'Normal': detail}).outputs[0]
    surface = g.node('BsdfPrincipled', 1600, 0, 'Oiled floor', {'Base Color': albedo,
                     'Normal': relief, 'Roughness': satin, 'Specular': .245})
    # Preserve the approved indirect return onto the furniture in the editable scene.
    primary = g.node('LightPath', 1930, 420, 'Surface only').outputs['Is Camera Ray']
    shader = g.node('MixShader', 2190, 0, 'Preserve approved bounce',
                    {0: primary, 1: g.tree.nodes['Principled BSDF'].outputs[0], 2: surface.outputs[0]})
    output = g.tree.nodes['Material Output']
    output.location = (1180, -1630)
    g.feed(output, 0, shader.outputs[0])




def light_layer(title, prefix, source, changes):
    """Share sources except for the emitters explicitly softened on this receiver."""
    original = s.view_layers[source]
    original.update()
    rig = [o for o in original.objects if o.type == 'LIGHT']
    assert len(rig) == 23 and set(changes) <= {o.name for o in rig}
    group = bpy.data.collections.new(prefix + ' | ' + title)
    s.collection.children.link(group)
    for layer in s.view_layers:
        layer.layer_collection.children[group.name].exclude = True
    for lamp in rig:
        if lamp.name in changes:
            width, height, energy = changes[lamp.name]
            instance = lamp.copy()
            instance.data = lamp.data.copy()
            instance.name = instance.data.name = title + ' | ' + lamp.name
            instance.data.size, instance.data.size_y, instance.data.energy = width, height, energy
        else:
            instance = lamp
        group.objects.link(instance)
    layer = s.view_layers.new(title)
    for child in layer.layer_collection.children:
        if child.name.startswith('05') and child.name != group.name:
            child.exclude = True
    layer.update()
    return layer


def lights():
    old = {layer.name: {o.name for o in layer.objects if o.type == 'LIGHT'} for layer in s.view_layers}
    wall_layer = light_layer('Environment Wall', '05f', 'Approved', {
        'Wall wash': (1.30, .91, 2.32), 'Wall wash.001': (1.30, .91, 2.29),
        'Torchiere': (.68, .52, .96), 'Torchiere.001': (.68, .52, .97),
        'Skim': (.38, .22, .78), 'Skim.001': (.38, .22, .78),
    })
    floor_layer = light_layer('Environment Floor', '05g', 'Local lighting', {
        'Floor grazing.002': (.91, .67, 1.49), 'Floor grazing.003': (.91, .67, 1.47),
        'A | Apron.001': (2.12, .34, 7.05),
        'Console | broad fill.001': (2.46, 1.33, 13.65),
    })
    for layer in s.view_layers:
        layer.update()
        active = {o.name for o in layer.objects if o.type == 'LIGHT'}
        if layer.name in old:
            assert old[layer.name] == active
        else:
            assert len(active) == 23
    assert {o for o in s.objects if o.pass_index == 11} == set(boards)
    assert wall.pass_index == 0 and not any(o.pass_index == 23 for o in s.objects)
    wall.pass_index = 23
    tree = s.node_tree
    dest = tree.nodes['Composite']
    prev = dest.inputs[0].links[0].from_socket
    indices = tree.nodes['Render Layers'].outputs['IndexOB']
    openings = tree.nodes['Math.015']
    assert openings.operation == 'MULTIPLY' and tuple(openings.location) == (660, -480)

    def node(kind, x, y, label, *values, **kwargs):
        n = tree.nodes.new('CompositorNode' + kind)
        n.location, n.label = (x, y), label
        for key, value in kwargs.items():
            setattr(n, key, value)
        for i, socket in enumerate(values):
            if isinstance(socket, bpy.types.NodeSocket):
                tree.links.new(socket, n.inputs[i])
            else:
                n.inputs[i].default_value = socket
        return n.outputs[0]

    outer = node('Math', 1910, -195, 'Preserve shelf light', 1, openings.outputs[0], operation='SUBTRACT')
    walls = node('IDMask', 1910, -515, 'Single wall', indices, index=23)
    mask = node('Math', 2140, -160, 'Outside openings', outer, walls, operation='MULTIPLY')
    wash = node('RLayers', 2140, -545, 'Wall wash', layer=wall_layer.name)
    mixed = node('MixRGB', 2390, 190, 'Wall only', mask, prev, wash)
    floor_mask = node('IDMask', 2580, -160, 'Floor boards', indices, index=11)
    grazing = node('RLayers', 2580, -545, 'Floor grazing', layer=floor_layer.name)
    result = node('MixRGB', 2820, 190, 'Floor only', floor_mask, mixed, grazing)
    dest.location = (3070, 190)
    tree.links.new(result, dest.inputs[0])
    s['Runout.environment'] = 'One wall. Index 23 outside shelf openings. Index 11 floor. Original indirect returns.'


wall_material()
floor_material()
if not args.materials_only:
    lights()
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(args.output.resolve()), compress=True, relative_remap=False)
