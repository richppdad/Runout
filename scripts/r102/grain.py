"""Maintain physical grain density on a resized board before generating UV1."""
from mathutils import Vector, Matrix


def apply_scale(board):
    scale = board.scale.copy()
    if tuple(scale) == (1., 1., 1.):
        return
    if min(scale) <= 0:
        raise ValueError('Apply mirror modifiers before UV packing')
    mesh = board.data = board.data.copy()
    uv = mesh.uv_layers['Grain']
    transform = Matrix.Diagonal(scale)
    # Recover the two directions of the original UV projection in local
    # metres. This also handles a rotated grain and mirrored UV islands.
    # Use a common origin per island to preserve continuity on bevels.
    from bpy_extras.mesh_utils import mesh_linked_uv_islands
    mesh.calc_loop_triangles()
    tris = {}
    for tri in mesh.loop_triangles:
        tris.setdefault(tri.polygon_index, []).append(tri)
    for island in mesh_linked_uv_islands(mesh):
        basis = None
        for tri in sorted((t for i in island for t in tris.get(i, [])),key=lambda t:-t.area):
            a,b,c = [mesh.vertices[v].co for v in tri.vertices]
            origin,u,v = [uv.data[k].uv.copy() for k in tri.loops]
            jac = Matrix((u-origin,v-origin))
            if abs(jac.determinant()) < 1e-12:
                continue
            basis = jac.inverted() @ Matrix((b-a,c-a))
            if min(t.length for t in basis.row) > 1e-8:
                break
            basis = None
        if basis is None:
            continue
        ratios = Vector([(transform @ axis).length/axis.length for axis in basis.row])
        for face in island:
            for loop in mesh.polygons[face].loop_indices:
                p = uv.data[loop]
                p.uv = origin + (p.uv-origin)*ratios
    mesh.transform(transform.to_4x4())
    board.scale = (1,1,1)
    mesh.update()
