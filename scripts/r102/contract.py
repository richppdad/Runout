"""Read the same millimetre contract as Three.js. Never write the Blender scene."""
import json
import math
from pathlib import Path
import numpy as np

room=json.loads((Path(__file__).resolve().parents[2]/'src/environment.json').read_text())
units=room['units']
if room['schemaVersion']!=1 or units!={'glb':'m','scene':'mm','scale':1000,'angle':'rad'}:
    raise ValueError('Unsupported room contract or units')
scale=units['scale']
rack,desk,parts,anchors=(room[k] for k in ('rack','desk','modules','anchors'))
pitch=rack['clearance']+rack['board']
levels={rack['top']+pitch:parts['crown']}
levels.update({rack['top']-j*pitch:name for j,name in enumerate(parts['shelves'])})
if len(anchors['shelves'])!=len(parts['shelves']):
    raise ValueError('Missing LP anchor')

def check(label,actual,expected,tol=.01):
    if not np.allclose(actual,expected,rtol=0,atol=tol):
        raise ValueError(f'{label}: measured {actual}, expected {expected}')

def check_mesh(name,xyz):
    # World-space glTF vertices in metres, after parent transformations.
    x,y,z=(np.asarray(xyz)*scale).T
    if name.startswith('Housed shelf |'):
        level=int(name.split(' | ')[1])
        half=rack['width']/2-rack['endGap']
        check(name,[x.min(),x.max(),y.min(),y.max(),z.min(),z.max()],
              [-half,half,level-rack['board'],level,rack['back'],rack['front']])
    elif name=='Writing top':
        # Invert the desk tilt. Exclude the decorative front lip.
        c,s=math.cos(desk['angle']),math.sin(desk['angle'])
        y,z=y-desk['height'],z-rack['back']
        normal,along=y*c+z*s,-y*s+z*c
        check(name,[x.min(),x.max(),normal.min(),normal.max(),along.min(),along.max()],
              [-desk['width']/2,desk['width']/2,-desk['thickness'],0,0,desk['depth']])
    elif name.startswith('Stile | solid walnut'):
        check(name,abs(x).min(),rack['width']/2)
    elif name.startswith('Lime'):
        check(name,z.max(),rack['back'])

def check_camera(scene):
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector
    f=room['frame']
    camera=scene.camera
    if camera.data.type!='PERSP' or not scene.get('Runout.review','').startswith(room['revision']+' '):
        raise ValueError('Unexpected Blender camera or room revision')
    check('Blender metre',scene.unit_settings.scale_length,1,1e-7)
    check('Camera position',np.array(camera.matrix_world.translation)*scale,[0,-f['distance'],f['eye']])
    render=scene.render
    check('Square pixels',render.pixel_aspect_x,render.pixel_aspect_y,1e-6)
    check('Frame aspect',render.resolution_x/render.resolution_y,f['width']/f['height'],1e-6)
    for u,v in ((0,0),(1,0),(0,1),(1,1)):
        p=Vector(((u-.5)*f['width']/scale,0,(f['eye']+(.5-v)*f['height']-f['offset'])/scale))
        ndc=world_to_camera_view(scene,camera,p)
        check('Camera projection',[ndc.x,1-ndc.y],[u,v],1e-6)
