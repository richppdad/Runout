"""Batch static casework. Keep drawers separate, positions in metres, UV1 as UNORM16."""
from pathlib import Path
import json, math, struct, sys
import numpy as np
from contract import room, scale, rack, desk, parts, anchors, levels, pitch, check_mesh
src=Path(sys.argv[1])
out=Path(sys.argv[2])
check_only=sys.argv[2]=='--check'
raw=(src/'shell.glb').read_bytes()
size=struct.unpack_from('<I',raw,12)[0]
model=json.loads(raw[20:20+size])
def read(index):
    a=model['accessors'][index]
    v=model['bufferViews'][a['bufferView']]
    assert not v.get('byteStride')
    k={'SCALAR':1,'VEC3':3,'VEC2':2}[a['type']]
    dtype={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']]
    start=size+28+v.get('byteOffset',0)+a.get('byteOffset',0)
    return np.frombuffer(raw,dtype,count=k*a['count'],offset=start).reshape(-1,k)
buf=bytearray()
views=[]
accessors=[]
def add_blob(data,target=None):
    i=len(views)
    desc={'buffer':0,'byteLength':len(data),'byteOffset':len(buf)}
    if target:desc['target']=target
    views.append(desc)
    buf.extend(data)
    buf.extend(bytes(-len(buf)%4))
    return i
def add_array(array,uv=False):
    n=len(array)
    code={1:'SCALAR',2:'VEC2',3:'VEC3'}[array.shape[1]]
    is_index=code=='SCALAR'
    if is_index:assert array.max()<65535 and array.min()>=0
    if uv:
        assert array.min()>=0 and array.max()<=1
        array=np.rint(array*65535)
    data=array.astype('<u2' if is_index or uv else '<f4')
    a={'bufferView':add_blob(data.tobytes(),34963 if is_index else 34962),'componentType':5123 if is_index or uv else 5126,'count':n,'type':code}
    if code=='VEC3':
        a.update(min=data.min(axis=0).tolist(),max=data.max(axis=0).tolist())
    if uv:a['normalized']=True
    accessors.append(a)
    return len(accessors)-1
names=[name for group in parts.values() for name in (group if isinstance(group,list) else [group])]
batches={name:[] for name in names}
if len(batches)!=len(names):
    raise ValueError('Duplicate module name')
for node in model['nodes']:
    assert 'children' not in node and 'scale' not in node
    name=node['name']
    q=node.get('rotation',[0,0,0,1])
    offset=node.get('translation',[0,0,0])
    group=parts['floor']
    if name.startswith(('Drawer ','Tray ','Inset |')):
        drawers=parts['drawers']
        index=math.floor(offset[0]*scale/desk['drawerPitch']+len(drawers)/2)
        if not 0<=index<len(drawers):raise ValueError('Outside cabinet: '+name)
        group=drawers[index]
    elif name.startswith('Speaker-'):
        group=next(side for side in parts['speakers'] if name.startswith(side))
    elif name.startswith('Stile'):group=parts['sides']
    elif name.startswith(('Housed shelf','Lipping')):group=levels[int(name.split(' | ')[1])]
    elif name.startswith(('Writing top','Slab')):group=parts['desk']
    elif name.startswith(('Plinth','Case','Return','Rear toe')):group=parts['cabinet']
    elif name.startswith('Lime'):group=parts['wall']
    for p in model['meshes'][node['mesh']]['primitives']:
        att=p['attributes']
        pos=read(att['POSITION']).astype(float)
        v=np.array(q[:3])
        pos+=2*np.cross(v,np.cross(v,pos)+q[3]*pos)+np.array(offset)
        check_mesh(name,pos)
        batches[group].append((pos,read(att['TEXCOORD_0']),read(att['TEXCOORD_1']),read(p['indices']).astype(int),name))
meshes=[]
nodes=[]
for idx,(name,b) in enumerate(batches.items()):
    if not b:raise ValueError('Missing module: '+name)
    if name in levels.values() and not any(x[-1].startswith('Housed shelf |') for x in b):
        raise ValueError('Missing shelf support: '+name)
    if name==parts['desk'] and not any(x[-1]=='Writing top' for x in b):
        raise ValueError('Missing writing top')
    indices=[]
    count=0
    for pos,grain,light,tris,part in b:
        indices.append(tris+count)
        count+=len(pos)
    pos,grain,light=[np.vstack([x[k] for x in b]) for k in range(3)]
    attr={'POSITION':add_array(pos),'TEXCOORD_0':add_array(grain),'TEXCOORD_1':add_array(light,True)}
    prim={'attributes':attr,'indices':add_array(np.vstack(indices)),'material':0}
    meshes.append(dict(name=name,primitives=[prim]))
    nodes.append(dict(name=name,mesh=idx,extras={'parts':[x[-1] for x in b]}))
for j,name in enumerate(anchors['shelves']):
    y=-(pitch/scale*j-rack['top']/scale)  # Preserve the original GLB's signed zero.
    nodes.append({'name':name,'translation':[0,y,0],'extras':{
        'insideWidth':rack['width']/scale,'insideHeight':rack['clearance']/scale,'back':rack['back']/scale}})
cols,rows=desk['columns'],desk['rows']
a=desk['angle']
for i in range(cols*rows):
    t=desk['centre']/scale+((rows-1)/2-i//cols)*(desk['step']/scale)
    x=(i%cols-(cols-1)/2)*(desk['cell']/scale)
    nodes.append({'name':anchors['slotPrefix']+'%02d'%i,
                  'translation':[x,desk['height']/scale-t*math.sin(a),rack['back']/scale+t*math.cos(a)],
                  'rotation':[math.sin(a/2),0,0,math.cos(a/2)],'extras':{'slot':i}})
jpeg=(src/'Dusk.jpg').read_bytes()
assert jpeg.startswith(b'\xff\xd8')
image=add_blob(jpeg)
gltf={'asset':{'version':'2.0','generator':'Runout '+room['revision']+' / Cycles','copyright':'Black Walnut Veneer 01, Jenelle van Heerden / Poly Haven CC0'},
    'extensionsUsed':['KHR_materials_unlit'],'extensionsRequired':['KHR_materials_unlit'],
    'scene':0,'scenes':[{'name':'Runout '+room['revision'],'nodes':list(range(len(nodes)))}],
    'nodes':nodes,'meshes':meshes,'accessors':accessors,'bufferViews':views,
    'materials':[{'name':'Dusk | Cycles combined','extensions':{'KHR_materials_unlit':{}},'pbrMetallicRoughness':{'baseColorTexture':{'index':0,'texCoord':1},'metallicFactor':0,'roughnessFactor':1}}],
    'textures':[{'source':0,'sampler':0}],'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],
    'images':[{'name':'Dusk','mimeType':'image/jpeg','bufferView':image}],'buffers':[{'byteLength':len(buf)}]}
doc=json.dumps(gltf,separators=(',',':')).encode()
doc+=b' '*(-len(doc)%4)
payload=struct.pack('<4sIII4s',b'glTF',2,len(doc)+len(buf)+28,len(doc),b'JSON')+doc+struct.pack('<I4s',len(buf),b'BIN\0')+buf
if check_only:
    approved=Path(__file__).resolve().parents[2]/'public/environment'/('Runout-'+room['revision']+'.glb')
    if payload!=approved.read_bytes():
        raise ValueError('Export differs from '+approved.name)
    print('Geometry, anchors, UV and atlas match',approved.name)
else:
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_bytes(payload)
print('Batches',len(meshes),'triangles',sum(a['count'] for a in accessors if a['type']=='SCALAR')//3,'vertices',sum(a['count'] for a in accessors if a['type']=='VEC3'),'JPEG',len(jpeg),'GLB',len(payload))
