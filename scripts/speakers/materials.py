"""Material recipes for Blender 3.6, linear reflectances, units in metres."""
import bpy
import numpy as np
from math import pi

def base(name, color, rough, spec=.24, metal=0, sheen=0):
    m=bpy.data.materials.new('Studio | '+name)
    m.use_nodes=True
    b=m.node_tree.nodes.get('Principled BSDF')
    for key,value in {'Base Color':(*color,1),'Roughness':rough,'Specular':spec,
                      'Metallic':metal,'Sheen':sheen}.items():
        b.inputs[key].default_value=value
    b.location=(450,240)
    m.node_tree.nodes.get('Material Output').location=(780,240)
    return m

def node(m,kind,x,y,label=''):
    n=m.node_tree.nodes.new('ShaderNode'+kind)
    n.location=(x,y)
    n.label=label
    return n

def noise(m,coord,scale,x,y,detail=3):
    n=node(m,'TexNoise',x,y)
    n.inputs['Scale'].default_value=scale
    n.inputs['Detail'].default_value=detail
    n.inputs['Roughness'].default_value=.66
    m.node_tree.links.new(coord,n.inputs[0])
    return n.outputs[0]

def bump(m,source,weight,depth):
    n=node(m,'Bump',180,-160)
    n.inputs['Distance'].default_value=depth
    n.inputs['Strength'].default_value=weight
    m.node_tree.links.new(source,n.inputs['Height'])
    m.node_tree.links.new(n.outputs[0],m.node_tree.nodes['Principled BSDF'].inputs['Normal'])

def fibres(m,scale,color,variation,strength,depth):
    l=m.node_tree.links.new
    pos=node(m,'TexCoord',-980,100).outputs['Object']
    n=noise(m,pos,scale,-660,100)
    ramp=node(m,'ValToRGB',-300,200)
    for i,e in enumerate(ramp.color_ramp.elements):
        e.position=.23+.54*i
        e.color=(*(c*(1+(2*i-1)*variation) for c in color),1)
    l(n,ramp.inputs[0])
    l(ramp.outputs[0],m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    bump(m,n,strength,depth)
    return m

def cloth_tile():
    # A periodic, two-over/two-under basket weave with slight yarn wander.
    # R = thread reflectance / interstices, G = relief, B = lint.
    N=1024
    rng=np.random.default_rng(12803)
    j,i=np.mgrid[0:N,0:N].astype('f')
    x,y=i*80/N,j*92/N
    x+=.043*np.sin(2*pi*y/23)+.030*np.sin(2*pi*(x/10+y/4))
    y+=.054*np.cos(2*pi*x/16)+.026*np.cos(2*pi*(y/4+x/10))
    ix,iy=np.floor(x).astype('i'),np.floor(y).astype('i')
    a,b=x-ix-.5,y-iy-.5
    warp=np.sqrt(np.maximum(0,1-(a/.473)**2))
    weft=np.sqrt(np.maximum(0,1-(b/.485)**2))
    top=((ix+iy)%4)<2
    depth=np.cos(.5*pi*(x+y-2.0))
    h1=warp*(.41+.27*depth+.13*top)
    h2=weft*(.41-.27*depth+.13*(~top))
    fuzz=rng.normal(0,.048,x.shape)
    relief=np.maximum(h1,h2)+.65*fuzz
    colour=np.where(h1>h2,(.91+rng.normal(0,.06,80)[ix%80])*(.93+.06*np.cos(26*a)),
                    (1.07+rng.normal(0,.045,92)[iy%92])*(.93+.06*np.cos(26*b)))
    value=(.075+np.maximum(relief,0)**.8)*colour+fuzz
    pixels=np.stack([value,relief,.5+fuzz,np.ones_like(x)],-1).clip(0,1).astype('f')
    im=bpy.data.images.new('Basket weave | 52 mm yarn repeat',width=N,height=N,alpha=False)
    im.colorspace_settings.name='Non-Color'
    im.pixels.foreach_set(pixels.ravel())
    im.update()
    im.pack()
    return im

def textile():
    m=base('Graphite umber • open weave',(.025,.020,.016),.9,.115,sheen=.16)
    l=m.node_tree.links.new
    uv=node(m,'UVMap',-1180,390)
    uv.uv_map='Grain'
    t=node(m,'TexImage',-950,390,'Woven threads • 0.65 × 0.565 mm')
    t.image=cloth_tile()
    l(uv.outputs[0],t.inputs[0])
    rgb=node(m,'SeparateRGB',-640,320)
    l(t.outputs[0],rgb.inputs[0])
    tone=node(m,'MixRGB',-430,420,'Dyed thread and open interstices')
    tone.inputs[1].default_value=(.002,.0018,.0016,1)
    tone.inputs[2].default_value=(.097,.085,.077,1)
    l(rgb.outputs[0],tone.inputs[0])
    coord=node(m,'TexCoord',-1040,-110).outputs['Object']
    variation=noise(m,coord,205,-785,-110,5)
    mix=node(m,'MixRGB',-140,420,'Slight dye variation')
    mix.blend_type='MULTIPLY'
    mix.inputs[0].default_value=.77
    l(tone.outputs[0],mix.inputs[1])
    l(variation,mix.inputs[2])
    l(mix.outputs[0],m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    bump(m,rgb.outputs[1],.61,.00022)
    return m

def walnut():
    m=bpy.data.materials['Matte American Walnut'].copy()
    m.name='Studio | Quarter-cut walnut • satin oil'
    n=m.node_tree.nodes
    n['UV Map'].uv_map='Grain'
    n['Normal Map'].uv_map='Grain'
    n['Gamma'].inputs[1].default_value=1.02
    n['Mix (Legacy)'].inputs[2].default_value=(.136,.116,.099,1)
    n['Normal Map'].inputs[0].default_value=.33
    n['Principled BSDF'].inputs['Specular'].default_value=.20
    n['Vector Math'].inputs[1].default_value=(.88,.97,1)
    for e,v in zip(n['Color Ramp'].color_ramp.elements,(.43,.57)):
        e.color=(v,v,v,1)
    # One subtle warp shared by the veneer albedo, pores and roughness.
    l=m.node_tree.links.new
    vec=n['UV Map'].outputs[0]
    grain=noise(m,vec,4.4,-1540,-700,2.4)
    offset=node(m,'CombineXYZ',-1280,-660)
    l(grain,offset.inputs[1])
    v=node(m,'VectorMath',-1060,-620)
    v.operation='SCALE'
    v.inputs['Scale'].default_value=.019
    l(offset.outputs[0],v.inputs[0])
    add=node(m,'VectorMath',-865,-502)
    add.operation='ADD'
    l(vec,add.inputs[0])
    l(v.outputs[0],add.inputs[1])
    l(add.outputs[0],n['Vector Math'].inputs[0])
    return m

def recess(m,dist,strength):
    # Short-range occlusion follows the actual seam, including at the dust cap.
    l=m.node_tree.links.new
    ao=node(m,'AmbientOcclusion',-340,500,'Recess • local occlusion')
    ao.inputs['Distance'].default_value=dist
    ao.samples=5
    base=m.node_tree.nodes['Principled BSDF'].inputs['Base Color']
    shade=node(m,'MixRGB',128,450)
    shade.blend_type='MULTIPLY'
    shade.inputs[0].default_value=strength
    if base.is_linked:
        l(base.links[0].from_socket,shade.inputs[1])
    else:
        shade.inputs[1].default_value=base.default_value
    l(ao.outputs['AO'],shade.inputs[2])
    l(shade.outputs[0],base)

def material_set():
    result=dict(wood=walnut(),cloth=textile(),
        cone=fibres(base('Ivory pulp',(.78,.64,.44),.86,.15,sheen=.06),1710,(.33716361504833037,.3662525955988395,.30946892281750854),.224,.34,.00015),
        silk=fibres(base('Silk dome',(.023,.021,.019),.49,.29,sheen=.055),5250,(.016,.014,.013),.16,.16,.000047),
        seal=base('Rebate felt',(.0042,.0037,.0032),.94,.08),
        rubber=base('Damped butyl',(.015,.014,.013),.59,.22),
        bezel=base('Brushed graphite',(.053,.050,.046),.43,.24,.54),
        alloy=base('Oxidised aluminium',(.038,.036,.033),.51,.25,.44),
        screw=base('Blackened nickel',(.235,.211,.181),.36,.33,.81),
        shoe=base('Powder coat',(.020,.019,.018),.49,.23,.28))

    recess(result['cone'],.018,.88)
    recess(result['rubber'],.004,.64)
    recess(result['silk'],.004,.57)
    return result
