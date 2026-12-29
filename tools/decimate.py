import bpy, sys, numpy as np
src, out = sys.argv[sys.argv.index('--') + 1:]
data, made = np.load(src), {}
for name in {k[2:] for k in data.files}:
    P, F = data['P_' + name], data['F_' + name]; me = bpy.data.meshes.new(name); me.from_pydata(P.tolist(), [], F.tolist()); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = float(data['R_' + name]) if 'R_' + name in data.files else .25
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); ev.calc_loop_triangles()
    v = np.empty(len(ev.vertices) * 3, np.float32); ev.vertices.foreach_get('co', v); f = np.empty(len(ev.loop_triangles) * 3, np.int32); ev.loop_triangles.foreach_get('vertices', f); made['P_' + name] = v.reshape(-1, 3); made['F_' + name] = f.reshape(-1, 3)
np.savez(out, **made)
