"""Repack an approved 1.6.3 environment, replacing only the speaker primitives."""
from pathlib import Path
from copy import deepcopy
import sys, struct, json, hashlib
import numpy as np

src,folder,dst=map(Path,sys.argv[1:])
raw=src.read_bytes()
assert hashlib.sha256(raw).hexdigest()=='c48b9d980c1160d6625c49930c7aead3ed8c214bd16fe0f7e6d7eafe360552b4'
n,=struct.unpack_from('<I',raw,12)
g=json.loads(raw[20:20+n])
start=28+n
payloads=[raw[start+v['byteOffset']:start+v['byteOffset']+v['byteLength']] for v in g['bufferViews']]

def update(index,data,position=False):
    a=g['accessors'][index]
    assert a['componentType']==(5126 if data.dtype==np.dtype('<f4') else 5123)
    a['count']=len(data)
    if position:
        a.update(min=data.min(axis=0).tolist(),max=data.max(axis=0).tolist())
    payloads[a['bufferView']]=data.tobytes()

for name in ('Speaker-L','Speaker-R'):
    obj=next(o for o in g['nodes'] if o['name']==name)
    prim=g['meshes'][obj['mesh']]['primitives'][0]
    a=prim['attributes']
    with np.load(folder/(name+'.npz')) as mesh:
        verts=mesh['data']
        assert np.isfinite(verts).all() and mesh['indices'].max()<len(verts)
        assert verts[:,5:].min()>=0 and verts[:,5:].max()<=1
        update(a['POSITION'],verts[:,:3],True)
        update(a['TEXCOORD_0'],verts[:,3:5])
        update(a['TEXCOORD_1'],np.rint(verts[:,5:]*65535).astype('<u2'))
        update(prim['indices'],mesh['indices'])
        obj['extras']['parts']=mesh['names'].tolist()
    prim['material']=1
mat=deepcopy(g['materials'][0])
mat['name']='Walnut towers | Cycles combined'
mat['pbrMetallicRoughness']['baseColorTexture']['index']=1
g['materials'].append(mat)
g['textures'].append(dict(source=1,sampler=0))
g['images'].append(dict(name='Towers',mimeType='image/jpeg',bufferView=len(payloads)))
g['bufferViews'].append(dict(buffer=0))
payloads.append((folder/'Towers.jpg').read_bytes())
binary=bytearray()
for view,buf in zip(g['bufferViews'],payloads):
    view.update(byteOffset=len(binary),byteLength=len(buf))
    binary.extend(buf)
    binary.extend(b'\0'*(-len(binary)%4))
g['buffers'][0]['byteLength']=len(binary)
meta=json.dumps(g,ensure_ascii=False,separators=(',',':')).encode('utf8')
meta+=b' '*(-len(meta)%4)
dst.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(binary),len(meta),b'JSON')
                +meta+struct.pack('<I4s',len(binary),b'BIN\0')+binary)
print(dst.name,dst.stat().st_size,hashlib.sha256(dst.read_bytes()).hexdigest())
