import os
import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial as M

# Realistic PBR materials preserving original palette & adding white marble,
# polished decorative stone, painted accents, and compound materials.
COL = {
    'stone': (232, 218, 190),      # Cream stone
    'light': (242, 236, 224),      # Polished decorative stone
    'marble': (248, 246, 240),     # White marble
    'sand': (196, 138, 98),        # Sandstone
    'plinth': (170, 110, 86),      # Red/terracotta sandstone plinth
    'dark': (58, 42, 36),          # Recessed arches / jaali backing
    'gold': (218, 170, 56),        # Gold kalash & finials
    'paint': (198, 78, 42),        # Painted architectural accents
    'flag': (226, 98, 32),         # Saffron dhwaja flag
    'paving': (184, 178, 168),     # Compound stone paving
    'garden': (82, 132, 72),       # Compound garden turf
    'trunk': (102, 74, 52),        # Tree trunk
    'canopy': (62, 114, 62),       # Tree canopy
    'lamp': (255, 232, 168),       # Exterior lamp glow
}

MAT_PBR = {
    'marble': (0.04, 0.26),
    'light': (0.04, 0.42),
    'stone': (0.02, 0.78),
    'sand': (0.02, 0.82),
    'plinth': (0.02, 0.85),
    'gold': (0.82, 0.28),
    'paint': (0.05, 0.60),
    'flag': (0.0, 0.75),
    'paving': (0.02, 0.88),
    'garden': (0.0, 0.92),
    'trunk': (0.0, 0.92),
    'canopy': (0.0, 0.85),
    'lamp': (0.0, 0.20),
    'dark': (0.0, 0.90),
}


def export_scene(P, out_path):
    sc = trimesh.Scene()
    for k, ms in P.items():
        if not ms:
            continue
        for m in ms:
            if k != 'flag':
                trimesh.repair.fix_normals(m)
        m = trimesh.util.concatenate(ms)
        m.unmerge_vertices()
        met, rgh = MAT_PBR.get(k, (0.0, 0.85))
        kwargs = {
            'name': k,
            'baseColorFactor': (*COL[k], 255),
            'metallicFactor': met,
            'roughnessFactor': rgh,
        }
        if k == 'lamp':
            kwargs['emissiveFactor'] = (0.95, 0.82, 0.45)
        m.visual = trimesh.visual.TextureVisuals(material=M(**kwargs))
        sc.add_geometry(m, node_name=k, geom_name=k)
    sc.export(out_path, include_normals=True)
    return sc


def build(lod):
    P = {k: [] for k in COL}
    seg = 16 if lod == 0 else (6 if lod == 1 else 4)

    def add(k, m):
        P[k].append(m)

    def box(k, x, y, z, w, h, d):  # x,z centre; y bottom
        m = trimesh.creation.box((w, h, d))
        m.apply_translation((x, y + h / 2, z))
        add(k, m)

    def loft(k, rings, cap=True):
        n = len(rings[0])
        v = np.vstack(rings)
        f = []
        for r in range(len(rings) - 1):
            for i in range(n):
                a = r * n + i
                b = r * n + (i + 1) % n
                c = a + n
                d = b + n
                f += [[a, c, b], [b, c, d]]
        if cap:
            for r, flip in ((0, False), (len(rings) - 1, True)):
                c = len(v)
                v = np.vstack([v, v[r * n : r * n + n].mean(0)])
                for i in range(n):
                    t = [c, r * n + i, r * n + (i + 1) % n]
                    f.append(t[::-1] if flip else t)
        add(k, trimesh.Trimesh(v, f, process=False))

    def circ(x, y, z, r, n, rib=0):
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        rr = r * (1 + rib * (np.arange(n) % 2))
        return np.c_[x + rr * np.cos(a), np.full(n, y), z + rr * np.sin(a)]

    def lathe(k, x, y, z, prof, n=None, rib=0):
        loft(k, [circ(x, y + h, z, r, n or seg, rib) for r, h in prof])

    def star(x, y, z, r, low=False):
        q = [(1, -.35), (1, .35), (.86, .35), (.86, .62), (.62, .62), (.62, .86), (.35, .86), (.35, 1)]
        if lod or low:
            q = [(1, -.45), (1, .45), (.45, 1)]
        pts = []
        for k in range(4):
            c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][k]
            pts += [(x + r * (c * u - s * v), y, z + r * (s * u + c * v)) for u, v in q]
        return np.array(pts, float)

    def finial(x, y, z, s, flag=True):
        if lod == 2:
            lathe('gold', x, y, z, [(s * 0.7, 0), (0.08, 1.8 * s)], n=4)
            return
        if lod and not flag:
            lathe('gold', x, y, z, [(s, 0), (.1, 2 * s)], n=4)
            return
        lathe('stone', x, y, z, [(.55 * s, 0), (.55 * s, .35 * s)])
        lathe('marble', x, y + .35 * s, z, [(.7 * s, 0), (1.25 * s, .25 * s), (1.25 * s, .55 * s), (.7 * s, .8 * s)], n=20 if lod == 0 else 5, rib=.12 if lod == 0 else 0)
        lathe('gold', x, y + 1.15 * s, z, [(.45 * s, 0), (.8 * s, .35 * s), (.75 * s, .7 * s), (.25 * s, 1.0 * s), (.4 * s, 1.15 * s), (.08 * s, 1.7 * s)], n=None if flag else 8)
        if flag:
            top = y + 1.15 * s + 1.7 * s
            box('gold', x, top, z, .14, 1.9 * s, .14)
            v = [(x + .07, top + 1.85 * s, z), (x + .07, top + 1.05 * s, z), (x + 2.0 * s, top + 1.45 * s, z)]
            add('flag', trimesh.Trimesh(v, [[0, 1, 2], [0, 2, 1]], process=False))

    def shikhara(x, y, z, r, h, spires=True):
        if lod == 2:
            lathe('stone', x, y, z, [(r, 0), (r * 0.85, h * 0.45), (r * 0.35, h)], n=4)
            finial(x, y + h, z, r * 0.24, flag=True)
            return
        n = 12 if lod == 0 else 4
        rings = []
        for i in range(n + 1):
            t = i / n
            rr = r * (1 - .74 * t ** 2.1)
            if lod == 0:
                rings += [star(x, y + h * t, z, rr)]
                if i < n:
                    rings += [star(x, y + h * (t + .62 / n), z, rr * 1.025), star(x, y + h * (t + .70 / n), z, rr * .94)]
            else:
                rings.append(star(x, y + h * t, z, rr))
        loft('stone', rings)
        lathe('marble', x, y + h, z, [(.3 * r, 0), (.3 * r, .5)])
        finial(x, y + h + .5, z, r * .24)
        if spires:
            for dx, dz, k, hh in [
                (1, 0, .36, .55), (-1, 0, .36, .55), (0, 1, .36, .55), (0, -1, .36, .55),
                (.78, .78, .24, .34), (-.78, .78, .24, .34), (.78, -.78, .24, .34), (-.78, -.78, .24, .34)
            ][:8 if lod == 0 else 4]:
                cx, cz, cr, ch = x + dx * r * .88, z + dz * r * .88, r * k, h * hh
                m = 5 if lod == 0 else 2
                loft('stone', [star(cx, y + ch * i / m, cz, cr * (1 - .75 * (i / m) ** 2) * (1 if i % 2 == 0 else 1.07), True) for i in range(m + 1)])
                finial(cx, y + ch, cz, cr * .34, flag=False)

    def arch(x, y, z, w, h, face=0, frame='sand'):
        if lod >= 1:
            box('dark', x, y, z, w, h, .3)
            return
        def poly(w, h, depth, off, k):
            s = h - w * .6
            o = [(-w / 2, 0), (w / 2, 0), (w / 2, s), (w * .36, s + w * .28), (w * .15, s + w * .42), (0, h), (-w * .15, s + w * .42), (-w * .36, s + w * .28), (-w / 2, s)]
            R = trimesh.transformations.rotation_matrix(face, (0, 1, 0))[:3, :3]
            rings = [np.array([(R @ np.array([u, v, d])) + (x, y, z) for u, v in o]) for d in (off, off + depth)]
            loft(k, rings)
        poly(w + .5, h + .35, .18, 0, frame)
        poly(w, h, .1, .15, 'dark')

    def chhatri(x, y, z, r):
        if lod == 2:
            lathe('marble', x, y, z, [(r, 0), (r * 0.9, r), (0.1, r * 1.4)], n=4)
            return
        for a in range(6 if lod == 0 else 4):
            t = 2 * np.pi * a / (6 if lod == 0 else 4)
            box('marble', x + r * .8 * np.cos(t), y, z + r * .8 * np.sin(t), .28, 2.2, .28)
        lathe('sand', x, y + 2.2, z, [(r * 1.25, 0), (r * 1.25, .18), (r, .3)])
        lathe('marble', x, y + 2.5, z, [(r, 0), (r * .98, r * .45), (r * .75, r * .8), (r * .35, r * 1.02), (.1, r * 1.1)])
        finial(x, y + 2.5 + r * 1.05, z, r * .22, flag=False)

    # ---- site paving & stepped plinth (origin ground centre; +Z = entrance front)
    box('paving', 0, -.3, 4, 72, .3, 68)
    box('plinth', 0, 0, 0, 54, 1.2, 42)
    box('marble', 0, 1.2, 0, 53, .25, 41)
    box('plinth', 0, 1.45, 0, 50, .95, 38)
    box('marble', 0, 2.4, 0, 49.4, .2, 37.4)
    base = 2.6

    # ---- sanctum block under three Sompura shikharas
    box('stone', 0, base, -9, 47, 9, 17)
    box('sand', 0, base, -9, 47.5, .7, 17.5)
    box('paint', 0, base + 6.4, -9, 47.8, .22, 17.8)
    for yy in (base + 6.6, base + 9):
        box('light', 0, yy, -9, 48.2, .4, 18.2)
    for x, r, h, s in [(0, 7.6, 21.0, True), (-15.6, 6.6, 16.0, True), (15.6, 6.6, 16.0, True)]:
        box('stone', x, base + 9.4, -9, r * 2.05, 1.6, r * 2.05)
        box('marble', x, base + 11, -9, r * 2.15, .35, r * 2.15)
        shikhara(x, base + 11.35, -9, r * .93, h, s)

    # ---- darshan hall (mandapa) with stepped roof and central dome
    box('stone', 0, base, 6, 30, 8, 13)
    box('light', 0, base + 6, 6, 31.4, .35, 14.4)
    box('marble', 0, base + 8, 6, 31.2, .45, 14.2)
    for i, (w, d) in enumerate([(20, 12), (17, 11), (14, 10)]):
        box('stone' if i % 2 else 'marble', 0, base + 8.45 + i * .75, 6, w, .75, d)
    lathe('marble', 0, base + 10.7, 6, [(5.6, 0), (5.6, 1.0), (5.9, 1.0), (5.9, 1.3), (5.3, 1.3), (5.05, 2.8), (4.2, 4.2), (2.8, 5.2), (1.2, 5.8), (.5, 5.9)], n=28 if lod == 0 else (8 if lod == 1 else 6))
    finial(0, base + 16.5, 6, 1.0)
    if lod < 2:
        for x in (-13, 13):
            chhatri(x, base + 8.45, 10.5, 1.7)
        for x in (-21.5, 21.5):
            chhatri(x, base + 9.4, -2.2, 1.5)

    # ---- entrance porch with carved pillar bases & capitals
    for x in (-7.5, -2.7, 2.7, 7.5):
        for z in (13.2, 16.6):
            box('sand', x, base, z, 1.0, .5, 1.0)
            lathe('marble', x, base + .5, z, [(.36, 0), (.3, 4.4), (.5, 4.7), (.55, 5.0)], n=12 if lod == 0 else 4)
    box('marble', 0, base + 5.5, 14.9, 17.6, .5, 5.6)
    box('sand', 0, base + 6, 14.9, 18.4, .25, 6.2)
    box('stone', 0, base + 6.25, 14.6, 15, 1.1, 4.6)
    for x in (-5, 0, 5):
        lathe('marble', x, base + 7.35, 14.6, [(1.9, 0), (1.8, .8), (1.2, 1.5), (.3, 1.95)])
        finial(x, base + 9.25, 14.6, .42, flag=False)

    if lod < 2:
        arch(0, base, 12.5, 3.6, 5.0)
        for x in (-5.1, 5.1):
            arch(x, base, 12.5, 2.4, 4.2)
        for x in (-12, -9, 9, 12):
            arch(x, base + 1.2, 12.5, 1.7, 3.8)
        for x in (-21, -18, 18, 21):
            arch(x, base + 1.6, -.5, 1.7, 3.8)
    if lod == 0:
        for x in np.arange(-21, 22, 3.5):
            arch(x, base + 1.6, -17.5, 1.6, 3.6, np.pi)
        for s, a in ((1, np.pi / 2), (-1, -np.pi / 2)):
            for z in (-14, -9, -4):
                arch(s * 23.5, base + 1.6, z, 1.8, 3.8, a)
            for z in (2, 6, 10):
                arch(s * 15, base + 1.2, z, 1.8, 3.8, a)
        for x in (-19.5, 19.5):  # projecting jharokha windows
            box('sand', x, base + 5.9, .0, 4.2, .35, 1.3)
            box('sand', x, base + 8.3, .0, 4.6, .28, 1.6)
            for dx in (-1.8, -.6, .6, 1.8):
                box('marble', x + dx, base + 6.25, .45, .16, 2.05, .16)
        for x in np.arange(-23.2, 23.3, 4.64):
            if abs(x) > 15.5:
                box('light', x, base + .7, -.45, .45, 8.2, .3)
        for x in np.arange(-23, 23.1, 1.15):
            for z in (-.3, -17.7):
                box('light', x, base + 9.4, z, .45, .75, .3)
        for x in np.arange(-24, 24.1, 1.6):
            if abs(x) > 10:
                box('light', x, base, 18.3, .22, 1.0, .22)
        for x in (-17, 17):
            box('sand', x, base + 1.0, 18.3, 14.6, .18, .34)

    # ---- front stairs with side blocks
    ns = 13 if lod == 0 else (4 if lod == 1 else 2)
    for i in range(ns):
        box('marble' if i % 2 else 'plinth', 0, 0, 18.9 + (ns - 1 - i) * 5.46 / ns, 16, (i + 1) * 2.6 / ns, 5.46 / ns)
    for x in (-8.7, 8.7):
        box('plinth', x, 0, 21.4, 1.4, 2.6, 5.6)
        finial(x, 2.6, 23.4, .6, flag=False)

    return P


def build_compound():
    P = {k: [] for k in COL}

    def add(k, m):
        P[k].append(m)

    def box(k, x, y, z, w, h, d):
        m = trimesh.creation.box((w, h, d))
        m.apply_translation((x, y + h / 2, z))
        add(k, m)

    # Boundary walls (92m x 88m outer compound, open at front entrance +Z)
    box('stone', 0, 0, -35, 92, 2.4, 0.7)
    box('sand', 0, 2.4, -35, 92.4, 0.3, 0.9)
    for sx in (-46, 46):
        box('stone', sx, 0, 4, 0.7, 2.4, 78)
        box('sand', sx, 2.4, 4, 0.9, 0.3, 78.4)
    for sx in (-29, 29):
        box('stone', sx, 0, 43, 34, 2.4, 0.7)
        box('sand', sx, 2.4, 43, 34.4, 0.3, 0.9)

    # Main Entrance Torana Gate (+Z at z = 43)
    for gx in (-9.5, 9.5):
        box('plinth', gx, 0, 43, 2.4, 6.2, 2.4)
        box('marble', gx, 6.2, 43, 2.8, 0.5, 2.8)
        box('gold', gx, 6.7, 43, 0.5, 1.1, 0.5)
    box('sand', 0, 5.4, 43, 21.4, 1.3, 1.8)
    box('paint', 0, 6.7, 43, 21.8, 0.35, 2.0)

    # Front walking path & flanking gardens + trees
    box('paving', 0, 0.02, 34, 15.5, 0.08, 19)
    for gx in (-22, 22):
        box('garden', gx, 0.02, 34, 22, 0.08, 14)
        for tx in (gx - 6, gx + 6):
            box('trunk', tx, 0.1, 34, 0.55, 2.8, 0.55)
            m = trimesh.creation.icosphere(subdivisions=1, radius=2.4)
            m.apply_translation((tx, 4.4, 34))
            add('canopy', m)

    # Exterior compound lamp posts
    for lx in (-10.5, 10.5):
        for lz in (26, 36):
            box('dark', lx, 0, lz, 0.25, 4.2, 0.25)
            box('lamp', lx, 4.2, lz, 0.55, 0.45, 0.55)

    # Compound parking bay markings on east side (+X)
    box('paving', 40.5, 0.02, 28, 8.5, 0.06, 20)
    for pz in (21, 25.5, 30, 34.5):
        box('marble', 40.5, 0.08, pz, 7.2, 0.03, 0.18)

    return P


out_dir = os.path.join('public', 'models', 'landmarks', 'iskcon')
os.makedirs(out_dir, exist_ok=True)
for lod in (0, 1, 2):
    P = build(lod)
    out = os.path.join(out_dir, f'iskcon_ahmedabad_lod{lod}.glb')
    export_scene(P, out)
    s = trimesh.load(out)
    print(out, sum(len(g.faces) for g in s.geometry.values()), 'tris', len(s.geometry), 'meshes', os.path.getsize(out), 'bytes')

comp_out = os.path.join(out_dir, 'iskcon_compound.glb')
export_scene(build_compound(), comp_out)
cs = trimesh.load(comp_out)
print(comp_out, sum(len(g.faces) for g in cs.geometry.values()), 'tris', len(cs.geometry), 'meshes', os.path.getsize(comp_out), 'bytes')
