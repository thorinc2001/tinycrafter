"""TinyCrafter detailed 3D parts, modelled in Blender.

Builds doors, windows, appliances, bath fixtures, furniture, trailer wheels,
propane cylinders, a porch light and the trailer tongue. Ambient occlusion is
ray-cast into the vertex colours, then everything is written to
web/js/assets.js as compact base64 meshes that the in-browser renderer places
into each generated house.

Run (from the repository root):
    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        -P tools/blender/build_assets.py -- web/js/assets.js [--preview out_dir]

Units are feet. The helpers below take TinyCrafter's local axes:
    x = right, y = up, z = toward the viewer (the front of the part).
Blender is Z-up, so a point (x, y, z) is stored in Blender as (x, -z, y).
"""
import base64
import json
import math
import os
import struct
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS else 'web/js/assets.js'
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None

# sRGB colours (0..1) used directly by the WebGL renderer.
def hx(h):
    n = int(h.lstrip('#'), 16)
    return ((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255)

COLORS = {
    'trim': hx('#f6f3ec'), 'sash': hx('#33373a'), 'jamb': hx('#ece5d6'), 'glass': (0.62, 0.82, 0.93),
    'door': hx('#7a5236'), 'doorDark': hx('#664329'), 'bronze': hx('#3d3a36'),
    'stainless': hx('#c9cfd3'), 'stainlessDark': hx('#9097a0'), 'black': hx('#1e2022'), 'charcoal': hx('#3a3d40'),
    'chrome': hx('#dfe3e6'), 'porcelain': hx('#f7f7f4'), 'quartz': hx('#eeebe5'), 'cabinet': hx('#f1ede4'),
    'wood': hx('#8d6a44'), 'woodDark': hx('#5e4630'), 'fabric': hx('#76866f'), 'fabricLight': hx('#889a80'),
    'accent': hx('#c9a46c'), 'accent2': hx('#b7c4cf'), 'linen': hx('#ece7dd'), 'sheet': hx('#f6f4ef'),
    'blanket': hx('#7d96ab'), 'bedframe': hx('#6b4f36'), 'tire': hx('#1d1d1d'), 'rim': hx('#bcc3c8'),
    'lug': hx('#d6dadd'), 'propane': hx('#eeeeea'), 'brass': hx('#b08d57'), 'lamp': hx('#232527'),
    'frame': hx('#2d3339'), 'appliance': hx('#f3f3f1'), 'panelGrey': hx('#d5d9dc'), 'darkGlass': hx('#2b333a'),
    'mirror': hx('#c6d3dc'), 'grate': hx('#2a2b2c'), 'burner': hx('#4a4c4e'), 'ring': hx('#5d6266'),
}

def B(p):
    return (p[0], -p[2], p[1])

# ---------------------------------------------------------------------------
# Primitive helpers. Each returns an object tagged with a colour name.
class Asset:
    def __init__(self, name, ref, slice_=None, context=None):
        self.name, self.ref, self.slice, self.context = name, ref, slice_ or {}, context or []
        self.parts = []

    def add(self, obj, color):
        obj['tc_color'] = color
        self.parts.append(obj)
        return obj

def mesh_obj(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([B(v) for v in verts], [], faces)
    me.validate()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj

def bevel(obj, width, segments=2):
    if width > 0:
        m = obj.modifiers.new('bevel', 'BEVEL')
        m.width, m.segments, m.limit_method = width, segments, 'ANGLE'
    return obj

def box(a, x0, y0, z0, x1, y1, z1, color, bev=0.0, seg=2):
    x0, x1 = sorted((x0, x1)); y0, y1 = sorted((y0, y1)); z0, z1 = sorted((z0, z1))
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)]
    o = mesh_obj('box', v, f)
    width = min(bev, (x1 - x0) * 0.45, (y1 - y0) * 0.45, (z1 - z0) * 0.45)
    bevel(o, width, 1 if width < 0.025 else seg)
    return a.add(o, color)

def quad(a, p0, p1, p2, p3, color):
    return a.add(mesh_obj('quad', [p0, p1, p2, p3], [(0, 1, 2, 3)]), color)

def frame_point(axis, center, r_u, r_w, h):
    cx, cy, cz = center
    if axis == 'y': return (cx + r_u, cy + h, cz + r_w)
    if axis == 'z': return (cx + r_u, cy + r_w, cz + h)
    return (cx + h, cy + r_u, cz + r_w)

def lathe(a, profile, color, axis='y', center=(0, 0, 0), seg=24, sx=1.0, sw=1.0, closed=False, bev=0.0, phase=0.0):
    """Surface of revolution. profile = [(radius, height)], swept around axis."""
    verts, faces, rings = [], [], []
    for r, h in profile:
        if r < 1e-6:
            rings.append([len(verts)]); verts.append(frame_point(axis, center, 0, 0, h)); continue
        ring = []
        for i in range(seg):
            t = phase + 2 * math.pi * i / seg
            ring.append(len(verts)); verts.append(frame_point(axis, center, math.cos(t) * r * sx, math.sin(t) * r * sw, h))
        rings.append(ring)
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if closed else [])
    for ra, rb in pairs:
        if len(ra) == 1 and len(rb) == 1: continue
        if len(ra) == 1:
            faces += [(ra[0], rb[(i + 1) % seg], rb[i]) for i in range(seg)]
        elif len(rb) == 1:
            faces += [(ra[i], ra[(i + 1) % seg], rb[0]) for i in range(seg)]
        else:
            faces += [(ra[i], ra[(i + 1) % seg], rb[(i + 1) % seg], rb[i]) for i in range(seg)]
    o = mesh_obj('lathe', verts, faces)
    bevel(o, bev)
    return a.add(o, color)

def cyl(a, axis, center, r, h0, h1, color, seg=24, bev=0.0, sx=1.0, sw=1.0):
    return lathe(a, [(0, h0), (r, h0), (r, h1), (0, h1)], color, axis, center, seg, sx, sw, bev=bev)

def torus(a, axis, center, R, r, color, seg=28, rseg=10, sx=1.0, sw=1.0, h=0.0):
    prof = [(R + r * math.cos(2 * math.pi * i / rseg), h + r * math.sin(2 * math.pi * i / rseg)) for i in range(rseg)]
    return lathe(a, prof, color, axis, center, seg, sx, sw, closed=True)

def tube(a, points, radius, color, res=2, caps=True):
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = '3D', radius, res, caps
    sp = cu.splines.new('POLY'); sp.points.add(len(points) - 1)
    for p, q in zip(sp.points, points): p.co = (*B(q), 1)
    o = bpy.data.objects.new('tube', cu)
    bpy.context.scene.collection.objects.link(o)
    return a.add(o, color)

def arc(c, r, a0, a1, n, plane='xy'):
    out = []
    for i in range(n + 1):
        t = a0 + (a1 - a0) * i / n
        if plane == 'xy': out.append((c[0] + math.cos(t) * r, c[1] + math.sin(t) * r, c[2]))
        else: out.append((c[0], c[1] + math.sin(t) * r, c[2] + math.cos(t) * r))  # 'zy'
    return out

def solidify(obj, thickness):
    m = obj.modifiers.new('solid', 'SOLIDIFY'); m.thickness, m.offset = thickness, 0
    return obj

# ---------------------------------------------------------------------------
# Parts
ASSETS = []

def window(name='window', c=0.36, head=0.42, cap=0.08):
    # Opening 3 x 4 ft; origin at the sill centre on the outer siding face; +z is outside.
    a = Asset(name, {'x': [-1.5, 1.5], 'y': [0, 4], 'z': [-0.42, 0.2]}, {'x': 0.3, 'y': 0.3})
    W2, H, T = 1.5, 4.0, 0.42
    # interior jamb liners
    box(a, -W2 - 0.05, 0, -T, -W2, H, -0.24, 'jamb'); box(a, W2, 0, -T, W2 + 0.05, H, -0.24, 'jamb')
    box(a, -W2, H, -T, W2, H + 0.05, -0.24, 'jamb')
    # window frame inside the opening
    f = 0.08
    box(a, -W2, 0, -0.24, -W2 + f, H, -0.02, 'sash', 0.01); box(a, W2 - f, 0, -0.24, W2, H, -0.02, 'sash', 0.01)
    box(a, -W2, H - f, -0.24, W2, H, -0.02, 'sash', 0.01); box(a, -W2, 0, -0.24, W2, f, -0.02, 'sash', 0.01)
    # sashes: lower (inner) and upper (outer), meeting at the centre
    s, iw = 0.15, W2 - f
    def sash(y0, y1, z0, z1, bottom):
        box(a, -iw, y0, z0, -iw + s, y1, z1, 'sash', 0.012); box(a, iw - s, y0, z0, iw, y1, z1, 'sash', 0.012)
        box(a, -iw + s, y0, z0, iw - s, y0 + bottom, z1, 'sash', 0.012); box(a, -iw + s, y1 - s * 0.7, z0, iw - s, y1, z1, 'sash', 0.012)
    sash(f, 2.08, -0.2, -0.12, 0.2); sash(1.92, H - f, -0.12, -0.04, 0.12)
    box(a, -iw + s, 1.92, -0.2, iw - s, 2.08, -0.04, 'sash', 0.012)  # meeting rails
    quad(a, (-iw + s, f + 0.2, -0.16), (iw - s, f + 0.2, -0.16), (iw - s, 1.94, -0.16), (-iw + s, 1.94, -0.16), 'glass')
    quad(a, (-iw + s, 2.06, -0.08), (iw - s, 2.06, -0.08), (iw - s, H - f - s * 0.7, -0.08), (-iw + s, H - f - s * 0.7, -0.08), 'glass')
    # exterior casing, head with drip cap, sloped sill and apron
    box(a, -W2 - c, -0.02, 0, -W2, H + 0.02, 0.1, 'trim', 0.015); box(a, W2, -0.02, 0, W2 + c, H + 0.02, 0.1, 'trim', 0.015)
    box(a, -W2 - c - 0.06, H, 0, W2 + c + 0.06, H + head, 0.11, 'trim', 0.015)
    if cap: box(a, -W2 - c - 0.12, H + head, 0, W2 + c + 0.12, H + head + cap, 0.17, 'trim', 0.02)
    sill = mesh_obj('sill', [(-W2 - c - 0.1, -0.14, -0.24), (W2 + c + 0.1, -0.14, -0.24), (W2 + c + 0.1, -0.14, 0.2), (-W2 - c - 0.1, -0.14, 0.2),
                             (-W2 - c - 0.1, 0.0, -0.24), (W2 + c + 0.1, 0.0, -0.24), (W2 + c + 0.1, -0.06, 0.2), (-W2 - c - 0.1, -0.06, 0.2)],
                    [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (2, 6, 7, 3), (1, 5, 6, 2), (0, 3, 7, 4)])
    a.add(bevel(sill, 0.015), 'trim')
    if c > 0.2: box(a, -W2 - c + 0.06, -0.46, 0, W2 + c - 0.06, -0.14, 0.08, 'trim', 0.012)
    box(a, -W2 - 0.12, -0.04, -0.56, W2 + 0.12, 0.03, -0.24, 'jamb', 0.01)  # interior stool
    # bake context: the wall faces around the opening
    a.context = [('wallring', -6, 6, -3, 8, 0.0), ('wallring', -6, 6, -3, 8, -T)]
    return a

def door_leaf():
    # Exterior door slab, hinge edge at x = 0, swings around the y axis.
    a = Asset('door_leaf', {'x': [0, 3], 'y': [0, 6.67], 'z': [-0.075, 0.075]}, {})
    W, H, t, core = 3.0, 6.67, 0.075, 0.045
    st, br, lr, tr = 0.42, 0.75, 0.42, 0.42
    gy0, gy1 = 4.3, H - tr
    for z0, z1 in ((-t, -core), (core, t)):
        box(a, 0, 0, z0, st, H, z1, 'door', 0.012); box(a, W - st, 0, z0, W, H, z1, 'door', 0.012)
        box(a, st, 0, z0, W - st, br, z1, 'door', 0.012); box(a, st, H - tr, z0, W - st, H, z1, 'door', 0.012)
        box(a, st, gy0 - lr, z0, W - st, gy0, z1, 'door', 0.012)          # lock rail under the glass
        box(a, st, 2.7, z0, W - st, 3.0, z1, 'door', 0.012)               # intermediate rail
        box(a, W / 2 - 0.13, br, z0, W / 2 + 0.13, gy0 - lr, z1, 'door', 0.012)  # centre mullion
    # recessed raised panels
    for (x0, x1) in ((st, W / 2 - 0.13), (W / 2 + 0.13, W - st)):
        for (y0, y1) in ((br, 2.7), (3.0, gy0 - lr)):
            box(a, x0, y0, -core, x1, y1, core, 'doorDark')
            box(a, x0 + 0.1, y0 + 0.1, -core - 0.012, x1 - 0.1, y1 - 0.1, core + 0.012, 'door', 0.03)
    # glass lites with muntins and a dentil shelf
    for x0, x1 in ((st, W - st),):
        quad(a, (x0, gy0, 0), (x1, gy0, 0), (x1, gy1, 0), (x0, gy1, 0), 'glass')
    for k in (1, 2):
        x = st + (W - 2 * st) * k / 3
        box(a, x - 0.04, gy0, -0.03, x + 0.04, gy1, 0.03, 'door')
    box(a, st - 0.05, gy0 - 0.1, -t - 0.07, W - st + 0.05, gy0, t + 0.07, 'door', 0.015)
    # lever handles and deadbolt on both faces
    hx_, hy = W - 0.3, 3.05
    for sgn in (-1, 1):
        zf = sgn * t
        box(a, hx_ - 0.07, hy - 0.25, zf, hx_ + 0.07, hy + 0.25, zf + sgn * 0.03, 'bronze', 0.02)
        cyl(a, 'z', (hx_, hy, 0), 0.05, zf, zf + sgn * 0.2, 'bronze', 12)
        tube(a, [(hx_, hy, zf + sgn * 0.2), (hx_ - 0.42, hy - 0.02, zf + sgn * 0.22)], 0.032, 'bronze', 2)
        cyl(a, 'z', (hx_, hy + 0.55, 0), 0.07, zf, zf + sgn * 0.05, 'bronze', 16)
    for y in (0.7, 3.3, 5.9):
        box(a, -0.02, y, -0.04, 0.02, y + 0.35, 0.04, 'bronze')
    return a

def fridge():
    a = Asset('fridge', {'x': [-1.05, 1.05], 'y': [0, 5.35], 'z': [-1.05, 1.05]}, {}, ['floor', ('wall', -1.05)])
    W, H, D = 1.05, 5.35, 1.05
    box(a, -W, 0.3, -D, W, H, D - 0.12, 'stainless', 0.06, 3)
    box(a, -W + 0.08, 0, -D + 0.1, W - 0.08, 0.3, D - 0.1, 'black')                 # toe kick
    for i in range(7): box(a, -W + 0.3 + i * 0.22, 0.08, D - 0.1, -W + 0.42 + i * 0.22, 0.24, D - 0.08, 'charcoal')
    zf = D - 0.12
    box(a, -W + 0.02, 0.34, zf, W - 0.02, 1.95, D - 0.02, 'stainless', 0.04, 3)    # freezer drawer
    box(a, -W + 0.02, 2.0, zf, -0.01, H - 0.04, D - 0.02, 'stainless', 0.04, 3)    # french doors
    box(a, 0.01, 2.0, zf, W - 0.02, H - 0.04, D - 0.02, 'stainless', 0.04, 3)
    def handle(pts):
        for p in pts[::len(pts) - 1]:
            tube(a, [p, (p[0], p[1], p[2] + 0.14)], 0.03, 'stainlessDark', 2)
        tube(a, [(p[0], p[1], p[2] + 0.14) for p in pts], 0.035, 'stainlessDark', 2)
    handle([(-0.12, 2.6, D - 0.02), (-0.12, 4.6, D - 0.02)])
    handle([(0.12, 2.6, D - 0.02), (0.12, 4.6, D - 0.02)])
    handle([(-0.6, 1.75, D - 0.02), (0.6, 1.75, D - 0.02)])
    box(a, -0.55, 4.0, D - 0.025, -0.25, 4.5, D - 0.015, 'black', 0.01)              # water/ice display
    return a

def cooktop(kind):
    a = Asset('cooktop_' + kind, {'x': [-1, 1], 'y': [0, 0.12], 'z': [-0.75, 0.75]}, {}, [('counter', 0.0)])
    if kind == 'gas':
        box(a, -1, 0, -0.75, 1, 0.05, 0.75, 'stainless', 0.02)
        for x in (-0.48, 0.48):
            cyl(a, 'y', (x, 0, -0.08), 0.2, 0.05, 0.07, 'burner', 24, 0.01)
            cyl(a, 'y', (x, 0, -0.08), 0.12, 0.07, 0.1, 'black', 20, 0.01)
            cyl(a, 'y', (x, 0, -0.08), 0.06, 0.1, 0.12, 'burner', 16)
        # cast-iron grate
        for x in (-0.92, -0.04, 0.04, 0.92):
            box(a, x - 0.025, 0.05, -0.62, x + 0.025, 0.16, 0.46, 'grate', 0.01)
        for z in (-0.62, -0.08, 0.46):
            box(a, -0.92, 0.12, z - 0.025, 0.92, 0.16, z + 0.025, 'grate', 0.01)
        for x in (-0.48, 0.48):
            box(a, x - 0.025, 0.12, -0.6, x + 0.025, 0.16, 0.44, 'grate', 0.01)
        for x in (-0.3, 0.3):
            cyl(a, 'y', (x, 0, 0.6), 0.075, 0.05, 0.14, 'black', 16, 0.015)
    else:
        box(a, -1, 0, -0.75, 1, 0.05, 0.75, 'black', 0.02)
        box(a, -1.0, 0.0, -0.75, 1.0, 0.035, 0.75, 'charcoal', 0.01)
        for x, r in ((-0.48, 0.32), (0.48, 0.26)):
            torus(a, 'y', (x, 0, -0.1), r, 0.012, 'ring', 40, 6, h=0.05)
            torus(a, 'y', (x, 0, -0.1), r * 0.55, 0.008, 'ring', 32, 6, h=0.05)
        for i in range(5):
            cyl(a, 'y', (-0.4 + i * 0.2, 0, 0.58), 0.03, 0.05, 0.056, 'ring', 12)
    return a

def sink():
    # Drop-in stainless sink; y = 0 is the counter top. Faucet at the back (-z).
    a = Asset('sink', {'x': [-0.8, 0.8], 'y': [-0.6, 1.4], 'z': [-0.65, 0.65]}, {}, [('counterhole', 0.0)])
    rim = 0.1
    # rim plate with an opening
    box(a, -0.8, 0, -0.65, 0.8, 0.03, -0.65 + rim * 2, 'stainless', 0.01)
    box(a, -0.8, 0, 0.65 - rim, 0.8, 0.03, 0.65, 'stainless', 0.01)
    box(a, -0.8, 0, -0.65 + rim * 2, -0.8 + rim, 0.03, 0.65 - rim, 'stainless', 0.01)
    box(a, 0.8 - rim, 0, -0.65 + rim * 2, 0.8, 0.03, 0.65 - rim, 'stainless', 0.01)
    # basin: open box shell
    bx0, bx1, bz0, bz1, by = -0.7, 0.7, -0.45, 0.55, -0.6
    v = [(bx0, 0, bz0), (bx1, 0, bz0), (bx1, 0, bz1), (bx0, 0, bz1),
         (bx0 + 0.04, by, bz0 + 0.04), (bx1 - 0.04, by, bz0 + 0.04), (bx1 - 0.04, by, bz1 - 0.04), (bx0 + 0.04, by, bz1 - 0.04)]
    basin = mesh_obj('basin', v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)])
    a.add(bevel(solidify(basin, 0.02), 0.01), 'stainlessDark')
    cyl(a, 'y', (0, 0, 0.05), 0.09, by + 0.005, by + 0.02, 'charcoal', 16)
    # gooseneck faucet
    fz = -0.55
    cyl(a, 'y', (0, 0, fz), 0.09, 0.03, 0.12, 'chrome', 20, 0.02)
    pts = [(0, 0.1, fz), (0, 0.9, fz)] + [(0, 0.9 + math.sin(t) * 0.3, fz + 0.3 - math.cos(t) * 0.3) for t in [i * math.pi / 8 for i in range(1, 9)]][:-1] + [(0, 0.9, fz + 0.6), (0, 0.75, fz + 0.6)]
    tube(a, pts, 0.045, 'chrome', 3)
    tube(a, [(0.06, 0.35, fz), (0.28, 0.42, fz + 0.03)], 0.025, 'chrome', 2)
    return a

def toilet():
    a = Asset('toilet', {'x': [-0.7, 0.7], 'y': [0, 2.55], 'z': [-1.1, 1.1]}, {}, ['floor', ('wall', -1.1)])
    # pedestal and bowl (elongated)
    lathe(a, [(0, 0), (0.42, 0), (0.4, 0.08), (0.33, 0.45), (0.37, 0.8), (0, 0.8)], 'porcelain', 'y', (0, 0, 0.2), 28, 1.0, 1.35, bev=0.01)
    lathe(a, [(0.0, 0.78), (0.38, 0.78), (0.55, 1.05), (0.6, 1.32), (0.58, 1.38), (0.45, 1.38), (0.32, 1.1), (0.0, 1.0)], 'porcelain', 'y', (0, 0, 0.25), 32, 1.0, 1.3)
    # seat and lid (lid up against the tank)
    torus(a, 'y', (0, 0, 0.27), 0.45, 0.07, 'porcelain', 32, 8, 1.0, 1.32, h=1.42)
    box(a, -0.5, 1.4, -0.52, 0.5, 2.25, -0.46, 'porcelain', 0.04)
    # tank
    box(a, -0.68, 1.3, -1.08, 0.68, 2.3, -0.48, 'porcelain', 0.07, 3)
    box(a, -0.71, 2.3, -1.1, 0.71, 2.42, -0.44, 'porcelain', 0.04, 3)
    box(a, -0.55, 0.78, -0.95, 0.55, 1.32, -0.55, 'porcelain', 0.05)
    tube(a, [(-0.55, 2.1, -0.45), (-0.55, 2.1, -0.4), (-0.35, 2.1, -0.4)], 0.025, 'chrome', 2)
    tube(a, [(0.45, 0.35, -1.08), (0.45, 0.35, -0.95), (0.45, 1.25, -0.95)], 0.025, 'chrome', 2)  # supply line
    return a

def vanity():
    a = Asset('vanity', {'x': [-0.75, 0.75], 'y': [0, 6.4], 'z': [-0.85, 0.85]}, {}, ['floor', ('wall', -0.8)])
    W, D = 0.75, 0.85
    box(a, -W, 0.3, -D, W, 2.8, D - 0.05, 'cabinet', 0.02)
    box(a, -W + 0.06, 0, -D + 0.06, W - 0.06, 0.3, D - 0.15, 'woodDark')
    for x0, x1 in ((-W + 0.04, -0.02), (0.02, W - 0.04)):
        box(a, x0, 0.36, D - 0.05, x1, 2.72, D, 'cabinet', 0.015)
        box(a, x0 + 0.1, 0.46, D, x1 - 0.1, 2.62, D + 0.012, 'cabinet', 0.01)
    for x in (-0.12, 0.12):
        cyl(a, 'z', (x, 2.3, 0), 0.035, D, D + 0.08, 'bronze', 12, 0.01)
    box(a, -W - 0.03, 2.8, -D, W + 0.03, 2.92, D + 0.03, 'quartz', 0.015)
    lathe(a, [(0, 2.92), (0.3, 2.92), (0.52, 3.08), (0.56, 3.3), (0.52, 3.3), (0.48, 3.12), (0.3, 3.0), (0, 3.0)], 'porcelain', 'y', (0, 0, 0.1), 32, 1.0, 0.85)
    fz = -0.62
    cyl(a, 'y', (0, 0, fz), 0.07, 2.92, 3.05, 'chrome', 16, 0.015)
    tube(a, [(0, 3.0, fz), (0, 3.55, fz), (0, 3.58, fz + 0.12), (0, 3.5, fz + 0.38)], 0.04, 'chrome', 3)
    tube(a, [(0, 3.45, fz - 0.02), (0.2, 3.52, fz - 0.05)], 0.022, 'chrome', 2)
    # mirror on the wall behind
    box(a, -0.68, 3.95, -0.8, 0.68, 6.2, -0.77, 'woodDark', 0.015)
    box(a, -0.6, 4.03, -0.77, 0.6, 6.12, -0.765, 'mirror')
    return a

def shower_set():
    a = Asset('shower_set', {'x': [-0.4, 0.4], 'y': [0, 6.5], 'z': [0, 1.0]}, {}, [('wall', 0.0)])
    cyl(a, 'z', (0, 3.8, 0), 0.22, 0, 0.03, 'chrome', 24, 0.01)
    tube(a, [(0, 3.8, 0.03), (0, 3.8, 0.12), (0, 3.68, 0.2)], 0.04, 'chrome', 2)
    tube(a, [(0, 6.25, 0), (0, 6.25, 0.6), (0, 6.15, 0.72)], 0.035, 'chrome', 2)
    lathe(a, [(0.04, 6.17), (0.25, 6.07), (0.27, 6.04), (0.0, 6.04)], 'chrome', 'y', (0, 0, 0.75), 28)
    return a

def sofa():
    a = Asset('sofa', {'x': [-3, 3], 'y': [0, 2.7], 'z': [-1.3, 1.3]}, {'x': 1.0}, ['floor'])
    W, D = 3.0, 1.3
    box(a, -W + 0.45, 0.35, -D + 0.1, W - 0.45, 1.05, D - 0.1, 'fabric', 0.08, 3)        # seat base
    box(a, -W + 0.1, 0.35, -D, W - 0.1, 2.35, -D + 0.55, 'fabric', 0.15, 4)                # back
    for s in (-1, 1):
        x0, x1 = s * (W - 0.55), s * W
        box(a, x0, 0.35, -D, x1, 1.9, D, 'fabric', 0.17, 4)                                # arms
    for s in (-1, 1):
        x0, x1 = s * 0.03, s * (W - 0.58)
        box(a, x0, 1.0, -D + 0.5, x1, 1.45, D - 0.02, 'fabricLight', 0.14, 4)              # seat cushions
        box(a, x0, 1.35, -D + 0.38, x1, 2.6, -D + 0.92, 'fabricLight', 0.2, 4)             # back cushions
        box(a, s * (W - 1.35), 1.4, -D + 0.75, s * (W - 0.65), 2.25, -D + 1.1, 'accent' if s < 0 else 'accent2', 0.18, 4)
    for x in (-W + 0.25, W - 0.25):
        for z in (-D + 0.2, D - 0.2):
            lathe(a, [(0, 0), (0.05, 0), (0.08, 0.35), (0, 0.35)], 'woodDark', 'y', (x, 0, z), 12)
    return a

def coffee_table():
    a = Asset('coffee_table', {'x': [-1.2, 1.2], 'y': [0, 1.3], 'z': [-0.6, 0.6]}, {}, ['floor'])
    box(a, -1.2, 1.17, -0.6, 1.2, 1.3, 0.6, 'wood', 0.03)
    box(a, -1.0, 0.35, -0.45, 1.0, 0.42, 0.45, 'wood', 0.015)
    for x in (-1.05, 1.05):
        for z in (-0.47, 0.47):
            box(a, x - 0.07, 0, z - 0.07, x + 0.07, 1.17, z + 0.07, 'woodDark', 0.015)
    box(a, -0.55, 1.3, -0.25, -0.05, 1.38, 0.15, 'accent2', 0.02)       # books
    box(a, -0.5, 1.38, -0.22, -0.1, 1.44, 0.1, 'accent', 0.015)
    lathe(a, [(0, 1.3), (0.12, 1.3), (0.14, 1.42), (0.1, 1.62), (0.06, 1.66), (0, 1.66)], 'porcelain', 'y', (0.6, 0, 0), 18)
    return a

def bed(loft=False):
    if loft:
        a = Asset('loft_bed', {'x': [-2.5, 2.5], 'y': [0, 0.8], 'z': [-3.25, 3.25]}, {'x': 0.6, 'z': 1.0}, ['floor'])
        W, L, top = 2.5, 3.25, 0.55
        box(a, -W, 0, -L, W, top, L, 'sheet', 0.12, 3)
    else:
        a = Asset('bed', {'x': [-2.5, 2.5], 'y': [0, 3.8], 'z': [-3.33, 3.33]}, {'x': 0.6, 'z': 1.0}, ['floor', ('wall', -3.4)])
        W, L = 2.5, 3.33
        box(a, -W - 0.1, 0.25, -L, W + 0.1, 0.72, L + 0.05, 'bedframe', 0.03)               # platform
        for x in (-W, W - 0.2):
            for z in (-L + 0.1, L - 0.25):
                box(a, x, 0, z, x + 0.2, 0.3, z + 0.15, 'woodDark')
        box(a, -W - 0.2, 0.25, -L - 0.25, W + 0.2, 3.75, -L, 'bedframe', 0.04)              # headboard
        for i in range(-2, 3):
            box(a, i * (W / 2.5) - 0.34, 1.6, -L, i * (W / 2.5) + 0.34, 3.45, -L + 0.04, 'woodDark', 0.02)
        top = 1.45
        box(a, -W + 0.05, 0.72, -L + 0.02, W - 0.05, 1.25, L - 0.05, 'sheet', 0.1, 3)        # mattress
        box(a, -W, 1.0, -L + 1.4, W, top, L, 'linen', 0.14, 3)                               # duvet
        box(a, -W - 0.03, 0.92, L - 1.7, W + 0.03, top + 0.04, L - 0.4, 'blanket', 0.1, 3)  # throw
        box(a, -W, 1.0, -L + 1.25, W, top + 0.08, -L + 1.75, 'linen', 0.15, 4)               # turned-down fold
        for s in (-1, 1):
            box(a, s * 0.1, top - 0.05, -L + 0.15, s * (W - 0.15), top + 0.4, -L + 1.1, 'sheet', 0.17, 4)
            box(a, s * 0.35, top + 0.05, -L + 0.85, s * (W - 0.55), top + 0.45, -L + 1.35, 'accent2', 0.15, 4)
        return a
    box(a, -W + 0.05, top - 0.25, -L + 1.3, W - 0.05, top + 0.08, L - 0.05, 'linen', 0.12, 3)
    box(a, -W + 0.08, top - 0.15, L - 1.6, W - 0.08, top + 0.12, L - 0.4, 'blanket', 0.1, 3)
    for s in (-1, 1):
        box(a, s * 0.1, top - 0.05, -L + 0.15, s * (W - 0.2), top + 0.25, -L + 1.05, 'sheet', 0.12, 3)
    return a

def washer():
    a = Asset('washer', {'x': [-1.1, 1.1], 'y': [0, 2.8], 'z': [-1.1, 1.1]}, {}, ['floor', ('wall', -1.1)])
    box(a, -1.1, 0, -1.1, 1.1, 2.8, 1.05, 'appliance', 0.06, 3)
    box(a, -1.06, 2.35, 1.05, 1.06, 2.74, 1.1, 'panelGrey', 0.02)
    box(a, -0.95, 2.45, 1.1, -0.45, 2.65, 1.115, 'darkGlass', 0.01)
    cyl(a, 'z', (0.6, 2.55, 0), 0.13, 1.1, 1.2, 'chrome', 24, 0.02)
    torus(a, 'z', (0, 1.25, 0), 0.62, 0.08, 'chrome', 40, 10, h=1.12)
    cyl(a, 'z', (0, 1.25, 0), 0.6, 1.05, 1.12, 'darkGlass', 40)
    box(a, -1.0, 0.04, 1.05, 1.0, 0.25, 1.08, 'panelGrey', 0.01)
    return a

def wheel():
    # Axis along z, centre at the origin, outer face toward +z.
    a = Asset('wheel', {'x': [-1.05, 1.05], 'y': [-1.05, 1.05], 'z': [-0.45, 0.45]}, {})
    R, w = 1.05, 0.45
    prof = [(0.66, -w + 0.04), (0.8, -w), (R - 0.1, -w + 0.01), (R - 0.02, -w + 0.1), (R, -0.25), (R - 0.03, -0.18), (R, -0.1),
            (R - 0.03, 0.0), (R, 0.1), (R - 0.03, 0.18), (R, 0.25), (R - 0.02, w - 0.1), (R - 0.1, w - 0.01), (0.8, w), (0.66, w - 0.04)]
    lathe(a, prof, 'tire', 'z', (0, 0, 0), 48)
    for i in range(30):  # tread blocks
        t = 2 * math.pi * i / 30
        box_obj = box(a, -0.05, R - 0.03, -0.28, 0.05, R + 0.012, 0.28, 'tire')
        box_obj.matrix_world = Matrix.Rotation(t, 4, 'Y')  # around Blender Y == our -z axis
    lathe(a, [(0.0, w - 0.12), (0.2, w - 0.12), (0.45, w - 0.06), (0.64, w - 0.04), (0.67, w - 0.08), (0.67, -w + 0.08), (0.0, -w + 0.08)], 'rim', 'z', (0, 0, 0), 40)
    cyl(a, 'z', (0, 0, 0), 0.17, w - 0.12, w - 0.02, 'lug', 24, 0.02)
    for i in range(5):  # 5-lug trailer hub
        t = math.pi / 2 + 2 * math.pi * i / 5
        cyl(a, 'z', (math.cos(t) * 0.33, math.sin(t) * 0.33, 0), 0.05, w - 0.1, w - 0.05, 'lug', 6)
        cyl(a, 'z', (math.cos(t + math.pi / 5) * 0.52, math.sin(t + math.pi / 5) * 0.52, 0), 0.06, w - 0.07, w - 0.045, 'charcoal', 12)
    return a

def propane():
    a = Asset('propane', {'x': [-0.45, 0.45], 'y': [0, 2.05], 'z': [-0.45, 0.45]}, {}, ['floor'])
    lathe(a, [(0.0, 0.0), (0.4, 0.0), (0.4, 0.15), (0.36, 0.18), (0.42, 0.25), (0.45, 0.4), (0.45, 1.3), (0.42, 1.48), (0.3, 1.6), (0.12, 1.65), (0, 1.65)], 'propane', 'y', (0, 0, 0), 32)
    collar = lathe(a, [(0.36, 1.55), (0.38, 1.55), (0.38, 2.0), (0.36, 2.0)], 'propane', 'y', (0, 0, 0), 32, closed=True)
    cyl(a, 'y', (0, 0, 0), 0.07, 1.64, 1.8, 'brass', 12)
    cyl(a, 'y', (0, 0, 0), 0.12, 1.8, 1.86, 'charcoal', 16, 0.01)
    tube(a, [(0, 1.73, 0), (0.15, 1.73, 0)], 0.035, 'brass', 2)
    return a

def wall_light():
    a = Asset('wall_light', {'x': [-0.3, 0.3], 'y': [-0.6, 0.6], 'z': [0, 0.8]}, {}, [('wall', 0.0)])
    box(a, -0.17, -0.3, 0, 0.17, 0.35, 0.05, 'lamp', 0.02)
    tube(a, [(0, 0.15, 0.05), (0, 0.18, 0.4), (0, 0.42, 0.5)], 0.03, 'lamp', 2)
    lathe(a, [(0.0, 0.55), (0.3, 0.42), (0.33, 0.38), (0.0, 0.38)], 'lamp', 'y', (0, 0, 0.5), 24)
    lathe(a, [(0.0, 0.38), (0.16, 0.38), (0.13, -0.05), (0.0, -0.05)], 'glass', 'y', (0, 0, 0.5), 16)
    cyl(a, 'y', (0, 0, 0.5), 0.17, -0.1, -0.04, 'lamp', 16, 0.01)
    return a

def tongue():
    # Trailer A-frame tongue. z = 0 at the house end, coupler at +4.5.
    a = Asset('tongue', {'x': [-3.6, 3.6], 'y': [-0.35, 0.1], 'z': [0, 4.6]}, {}, [])
    for s in (-1, 1):
        p0, p1 = (s * 3.3, 0, 0.0), (s * 0.18, 0, 4.0)
        dx, dz = p1[0] - p0[0], p1[2] - p0[2]
        ln = math.hypot(dx, dz); ang = math.atan2(dx, dz)
        o = box(a, -0.13, -0.3, 0, 0.13, 0.02, ln, 'frame', 0.01)
        o.matrix_world = Matrix.Translation(B(p0)) @ Matrix.Rotation(ang, 4, 'Z')
    box(a, -0.25, -0.3, 3.9, 0.25, 0.02, 4.25, 'frame', 0.01)
    box(a, -0.18, -0.28, 4.25, 0.18, 0.0, 4.55, 'frame', 0.03)                 # coupler
    lathe(a, [(0, -0.05), (0.15, -0.05), (0.15, 0.04), (0, 0.06)], 'frame', 'y', (0, 0, 4.48), 16)
    # safety chains
    for s in (-1, 1):
        pts = [(s * 0.3, -0.2, 3.95)] + [(s * (0.3 - 0.12 * math.sin(t)), -0.2 - 0.5 * math.sin(t), 3.95 + 0.4 * t / math.pi) for t in [i * math.pi / 8 for i in range(1, 9)]]
        tube(a, pts, 0.022, 'stainlessDark', 1)
    return a

def jack():
    # Tongue jack; foot at y = 0, top at the frame. Stretched in y to the trailer deck height.
    a = Asset('jack', {'x': [-0.3, 0.3], 'y': [0, 2.4], 'z': [-0.3, 0.3]}, {}, ['floor'])
    cyl(a, 'y', (0, 0, 0), 0.1, 0.6, 2.4, 'frame', 16)
    cyl(a, 'y', (0, 0, 0), 0.075, 0.05, 0.65, 'stainlessDark', 16)
    box(a, -0.3, 0, -0.3, 0.3, 0.06, 0.3, 'frame', 0.01)
    box(a, -0.14, 1.9, -0.14, 0.14, 2.2, 0.14, 'frame', 0.02)
    tube(a, [(0, 2.05, 0.14), (0, 2.05, 0.3), (0.35, 2.05, 0.3), (0.35, 2.2, 0.3)], 0.025, 'stainlessDark', 2)
    return a

ASSETS = [window(), window('window_slim', 0.12, 0.12, 0), door_leaf(), fridge(), cooktop('gas'), cooktop('induction'), sink(), toilet(), vanity(), shower_set(),
          sofa(), coffee_table(), bed(), bed(loft=True), washer(), wheel(), propane(), wall_light(), tongue(), jack()]

# ---------------------------------------------------------------------------
# Merge each asset into one mesh, subdivide long edges for AO detail, bake AO.
dg = bpy.context.evaluated_depsgraph_get()
color_names = list(COLORS)

def merged(asset, glass):
    bm = bmesh.new()
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for obj in asset.parts:
        if (obj['tc_color'] == 'glass') != glass: continue
        ev = obj.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(ev)
        me.transform(obj.matrix_world)
        part = bmesh.new(); part.from_mesh(me)
        bmesh.ops.recalc_face_normals(part, faces=part.faces)
        for f in part.faces: f.material_index = color_names.index(obj['tc_color'])
        part.to_mesh(me); part.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    if not bm.faces: bm.free(); return None
    if not glass:
        for _ in range(2):
            long_edges = [e for e in bm.edges if e.calc_length() > 1.1]
            if not long_edges: break
            bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    me = bpy.data.meshes.new(asset.name + ('_glass' if glass else ''))
    bm.to_mesh(me); bm.free()
    for c in color_names: me.materials.append(bpy.data.materials.get(c) or bpy.data.materials.new(c))
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(40))
    obj = bpy.data.objects.new(me.name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj

def context_quads(asset):
    """Surroundings the part sits against (floor, wall, counter), as quads in our coords.
    They only darken the part where it meets them; they are not exported."""
    quads, r = [], asset.ref
    hplane = lambda x0, x1, z0, z1, y: quads.append([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)])
    vplane = lambda x0, x1, y0, y1, z: quads.append([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)])
    for c in asset.context:
        if c == 'floor': hplane(-8, 8, -8, 8, r['y'][0])
        elif c[0] == 'wall': vplane(-8, 8, -3, 9, c[1])
        elif c[0] == 'counter': hplane(-3, 3, -3, 3, c[1])
        elif c[0] == 'counterhole':
            for x0, x1, z0, z1 in ((-3, 3, -3, -0.45), (-3, 3, 0.55, 3), (-3, -0.7, -0.45, 0.55), (0.7, 3, -0.45, 0.55)):
                hplane(x0, x1, z0, z1, c[1])
        elif c[0] == 'wallring':
            _, x0, x1, y0, y1, z = c
            for a0, a1, b0, b1 in ((x0, -1.5, y0, y1), (1.5, x1, y0, y1), (-1.5, 1.5, y0, 0), (-1.5, 1.5, 4, y1)):
                vplane(a0, a1, b0, b1, z)
    return quads

# Ambient occlusion by ray casting: for every vertex+normal, cast cosine-weighted rays over the
# hemisphere and darken by how much nearby geometry they hit (closer hits darken more).
from mathutils.bvhtree import BVHTree
RAYS = []
_golden = math.pi * (3 - math.sqrt(5))
for i in range(64):
    r = math.sqrt((i + 0.5) / 64); t = i * _golden
    RAYS.append((r * math.cos(t), r * math.sin(t), math.sqrt(max(0.0, 1 - r * r))))

# How far occlusion reaches, per part (feet): short for flat trim on walls, longer for furniture.
AO_DISTANCE = {'window': 0.3, 'window_slim': 0.3, 'door_leaf': 0.3, 'wall_light': 0.3, 'cooktop_gas': 0.3, 'cooktop_induction': 0.2, 'wheel': 0.45}

def bake_ao(asset, solid):
    me = solid.data
    verts = [v.co.copy() for v in me.vertices]
    polys = [list(p.vertices) for p in me.polygons]
    for q in context_quads(asset):
        base = len(verts); verts += [Vector(B(v)) for v in q]; polys.append([base, base + 1, base + 2, base + 3])
    bvh = BVHTree.FromPolygons(verts, polys, epsilon=0.0)
    dist = AO_DISTANCE.get(asset.name, 0.6)
    normals = me.corner_normals
    attr = me.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER')
    cache = {}
    for loop in me.loops:
        n = normals[loop.index].vector.normalized()
        key = (loop.vertex_index, tuple(round(x, 2) for x in n))
        if key not in cache:
            origin = me.vertices[loop.vertex_index].co + n * 0.004
            t = n.orthogonal().normalized(); b = n.cross(t)
            occ = 0.0
            for rx, ry, rz in RAYS:
                d = (t * rx + b * ry + n * rz)
                hit = bvh.ray_cast(origin, d, dist)
                if hit[0] is not None: occ += 1.0 - (hit[3] / dist) ** 0.7
            cache[key] = 1.0 - occ / len(RAYS)
        ao = cache[key]
        attr.data[loop.index].color = (ao, ao, ao, 1)

scene = bpy.context.scene
baked = []
for i, asset in enumerate(ASSETS):
    solid, glass = merged(asset, False), merged(asset, True)
    for p in asset.parts: bpy.data.objects.remove(p, do_unlink=True)
    bake_ao(asset, solid)
    solid.location = Vector((i * 60.0, 0, 0))
    solid.hide_render = True
    if glass: glass.hide_render = True
    baked.append((asset, solid, glass))
    print(f'baked {asset.name}: {len(solid.data.polygons)} tris', flush=True)

# ---------------------------------------------------------------------------
# Export
def pack(obj, ao=True):
    me = obj.data
    me.calc_loop_triangles()
    normals = me.corner_normals
    attr = me.color_attributes.get('AO') if ao else None
    verts, index, lookup = [], [], {}
    corner_key = lambda li: (me.loops[li].vertex_index, tuple(round(x, 2) for x in normals[li].vector))
    vert_ao = None
    if attr is not None:
        # Average the baked corners that share a vertex and a normal: smooth surfaces then share
        # vertices, while a face never picks up the occlusion of a hidden face across a sharp edge.
        sums = {}
        for loop in me.loops:
            s = sums.setdefault(corner_key(loop.index), [0.0, 0]); s[0] += attr.data[loop.index].color[0]; s[1] += 1
        vert_ao = {k: s[0] / s[1] for k, s in sums.items()}
    for lt in me.loop_triangles:
        base = COLORS[color_names[lt.material_index]]
        for li in lt.loops:
            co = me.vertices[me.loops[li].vertex_index].co
            p = (co.x, co.z, -co.y)
            nb = normals[li].vector
            n = (nb.x, nb.z, -nb.y)
            k = 1.0
            if vert_ao is not None:
                occ = max(0.0, min(1.0, vert_ao[corner_key(li)]))
                k = 0.42 + 0.58 * occ
            c = tuple(max(0, min(255, round(ch * k * 255))) for ch in base)
            key = (tuple(round(x, 4) for x in p), tuple(round(x * 127) for x in n), c)
            if key not in lookup:
                lookup[key] = len(verts); verts.append(key)
            index.append(lookup[key])
    lo = [min(v[0][i] for v in verts) for i in range(3)]
    hi = [max(v[0][i] for v in verts) for i in range(3)]
    span = [max(hi[i] - lo[i], 1e-6) for i in range(3)]
    pos = b''.join(struct.pack('<3H', *(round((v[0][i] - lo[i]) / span[i] * 65535) for i in range(3))) for v in verts)
    nrm = b''.join(struct.pack('<3b', *(max(-127, min(127, x)) for x in v[1])) for v in verts)
    col = b''.join(struct.pack('<3B', *v[2]) for v in verts)
    fmt = '<%dH' % len(index) if len(verts) < 65536 else '<%dI' % len(index)
    idx = struct.pack(fmt, *index)
    b64 = lambda b: base64.b64encode(b).decode()
    return {'lo': [round(x, 5) for x in lo], 'hi': [round(x, 5) for x in hi], 'p': b64(pos), 'n': b64(nrm), 'c': b64(col),
            'i': b64(idx), 'i32': len(verts) >= 65536, 'tris': len(index) // 3}

out = {}
for asset, solid, glass in baked:
    entry = {'ref': asset.ref, 'slice': asset.slice, 'mesh': pack(solid)}
    if glass: entry['glass'] = pack(glass, ao=False)
    out[asset.name] = entry
    print(f"{asset.name}: {entry['mesh']['tris']} tris" + (f", glass {entry['glass']['tris']}" if glass else ''))

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
with open(OUT, 'w') as fh:
    fh.write('// Generated by tools/blender/build_assets.py in Blender. Do not edit by hand.\n')
    fh.write('// Detailed parts (doors, windows, fixtures, furniture, wheels) with baked ambient occlusion.\n')
    fh.write('export const ASSET_DATA = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('wrote', OUT, os.path.getsize(OUT), 'bytes')

# Optional preview renders of each part (Eevee), for checking the models.
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 640, 480
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get('Background')
    if bg: bg.inputs[0].default_value = (0.8, 0.85, 0.9, 1); bg.inputs[1].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(30)); sun.data.energy = 3
    for o in scene.objects: o.hide_render = True
    sun.hide_render = False
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
    for mat_name, colr in COLORS.items():
        m = bpy.data.materials.get(mat_name)
        if m is None: continue
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get('Principled BSDF')
        attr_node = m.node_tree.nodes.new('ShaderNodeAttribute'); attr_node.attribute_name = 'AO'
        mix = m.node_tree.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 0.85
        mix.inputs['A'].default_value = (*[c ** 2.2 for c in colr], 1)
        m.node_tree.links.new(attr_node.outputs['Color'], mix.inputs['B'])
        m.node_tree.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    for asset, solid, glass in baked:
        for o in (solid, glass):
            if o: o.hide_render = False
        lo, hi = Vector(out[asset.name]['mesh']['lo']), Vector(out[asset.name]['mesh']['hi'])
        centre_l = (lo + hi) / 2; size = (hi - lo).length
        centre = solid.location + Vector(B(centre_l))
        d = Vector((0.55, -1.0, 0.45)).normalized() * size * 1.35
        cam.location = centre + d
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        if glass: glass.location = solid.location
        scene.render.filepath = os.path.join(PREVIEW, asset.name + '.png')
        bpy.ops.render.render(write_still=True)
        for o in (solid, glass):
            if o: o.hide_render = True
