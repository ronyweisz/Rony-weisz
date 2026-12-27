#!/usr/bin/env python3
"""Prepares the 3D data of the leg demonstration: body, controller board and IMU enclosure.
    python prep.py <makehuman folder> <tens_board_3d.html> <imu_enclosure folder> <out.bin.gz>
Body: MakeHuman base mesh, CC0. Board: the data inside the board viewer page."""
import sys, re, json, gzip, base64
import numpy as np
MH, VIEW, IMU, OUT = sys.argv[1:5]
blob, meshes = bytearray(), {}
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
def store(name, P, N, I, extra=None, **meta):
    lo, hi = P.min(0), P.max(0); sp = np.maximum(hi - lo, 1e-6)
    q = np.round((P - lo) / sp * 65535).astype('<u2'); I = np.asarray(I).ravel()
    m = dict(v=len(P), i=len(I), lo=lo.round(4).tolist(), hi=hi.round(4).tolist(), p=put(q), n=put(np.round(N * 127).astype(np.int8)),
             x=put(I.astype('<u4' if len(P) > 65535 else '<u2')), **meta)
    if extra is not None: m['w'] = put(np.round(extra * 255).astype(np.uint8)); m['wn'] = extra.shape[1]
    meshes[name] = m
def normals(P, T):
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); n = np.zeros_like(P)
    for k in range(3): np.add.at(n, T[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

# ---------- body ----------
D = MH + '/makehuman/data/'
V, F, cur = [], [], None
for l in open(D + '3dobjs/base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): cur = l[2:].strip()
    elif l.startswith('f ') and cur == 'body': F.append([int(x.split('/')[0]) - 1 for x in l.split()[1:]])
V = np.array(V); F = np.array([f if len(f) == 4 else f + [f[-1]] for f in F])
for t in ('caucasian-male-young', 'universal-male-young-averagemuscle-averageweight'):
    for l in open(f'{D}targets/macrodetails/{t}.target'):
        s = l.split()
        if s and s[0][0] != '#': V[int(s[0])] += [float(x) for x in s[1:4]]
sk = json.load(open(D + 'rigs/default.mhskel')); W0 = json.load(open(D + 'rigs/default_weights.mhw'))['weights']
joint = lambda n: V[sk['joints'][n]].mean(0)
body_h = V[F].reshape(-1, 3)[:, 1].max() - V[F].reshape(-1, 3)[:, 1].min(); S = 1750 / body_h     # a 1.75 m person, mm
J = {}
for side in 'RL':
    J['hip' + side] = joint(sk['bones']['upperleg01.' + side]['head']); J['knee' + side] = joint(sk['bones']['lowerleg01.' + side]['head'])
    J['ankle' + side] = joint(sk['bones']['foot.' + side]['head'])
def group(b):
    if re.match(r'upperleg', b): return {'R': 1, 'L': 4}[b[-1]]
    if re.match(r'lowerleg', b): return {'R': 2, 'L': 5}[b[-1]]
    if re.match(r'(foot|toe)', b): return {'R': 3, 'L': 6}[b[-1]]
    if re.match(r'(clavicle|shoulder|upperarm|lowerarm|wrist|metacarpal|finger)', b): return 7
    return 0
W = np.zeros((len(V), 8))
for b, l in W0.items():
    for i, w in l: W[i, group(b)] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
top = J['hipR'][1] + 3.6
F = F[(V[F][:, :, 1].min(1) < top) & (W[F][:, :, 7].max(1) < .3)]
W = W[:, :7]; W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
def compact(P, W, F):
    u, inv = np.unique(F, return_inverse=True); return P[u], W[u], inv.reshape(-1, 4)
V, W, F = compact(V, W, F)
def catmull(P, W, F):
    A = np.hstack([P, W]); n = len(A); fp = A[F].mean(1)
    E = np.stack([F, np.roll(F, -1, 1)], -1).reshape(-1, 2); face = np.repeat(np.arange(len(F)), 4)
    ue, inv, cnt = np.unique(np.sort(E, 1), axis=0, return_inverse=True, return_counts=True); inv = inv.ravel()
    fs = np.zeros((len(ue), A.shape[1])); np.add.at(fs, inv, fp[face]); mid = A[ue].mean(1)
    ep = np.where(cnt[:, None] == 2, (mid * 2 + fs) / 4, mid)
    val = np.zeros(n); np.add.at(val, ue.ravel(), 1); R = np.zeros_like(A)
    np.add.at(R, ue[:, 0], mid); np.add.at(R, ue[:, 1], mid); R /= val[:, None]
    Q = np.zeros_like(A); c = np.zeros(n); np.add.at(Q, F.ravel(), np.repeat(fp, 4, 0)); np.add.at(c, F.ravel(), 1); Q /= c[:, None]
    vp = (Q + 2 * R + (val[:, None] - 3) * A) / val[:, None]
    bd = np.unique(ue[cnt == 1]); vp[bd] = A[bd]
    e = n + inv.reshape(-1, 4); f = n + len(ue) + np.arange(len(F))
    NF = np.stack([np.stack([F[:, k], e[:, k], f, e[:, k - 1]], 1) for k in range(4)], 1).reshape(-1, 4)
    B = np.vstack([vp, ep, fp]); return B[:, :3], B[:, 3:], NF
V, W, F = catmull(V, W, F)
floor = V[:, 1].min(); fix = lambda p: (np.asarray(p) - [0, floor, 0]) * S
V = fix(V); J = {k: fix(p).round(2).tolist() for k, p in J.items()}
T = np.vstack([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]); N = normals(V, T)
store('body', V, N, T, np.clip(W, 0, 1))
print('body', len(V), len(T), {k: np.round(p) for k, p in J.items()})

# ---------- board ----------
b = gzip.decompress(base64.b64decode(re.search(r'<script id="data"[^>]*>([^<]+)<', open(VIEW, encoding='utf8').read())[1]))
n = int.from_bytes(b[:4], 'little'); B = json.loads(b[4:4 + n]); raw = b[4 + n + (-(4 + n) % 4):]
def load(m):
    m = B['meshes'][m]; lo, hi = np.array(m['lo']), np.array(m['hi'])
    P = lo + np.frombuffer(raw, '<u2', m['v'] * 3, m['p']).reshape(-1, 3) / 65535 * (hi - lo)
    N = np.frombuffer(raw, np.int8, m['v'] * 3, m['n']).reshape(-1, 3) / 127
    return P, N, np.frombuffer(raw, '<u4' if m['v'] > 65535 else '<u2', m['i'], m['x']).astype(int), m['g']
c = (np.array(B['size'][0]) + np.array(B['size'][1])) / 2; c[1] = 0
by = {}
def add(key, P, N, I, mat): by.setdefault(key, [[], [], [], mat, 0]); g = by[key]; u, inv = np.unique(I, return_inverse=True); g[0].append(P[u]); g[1].append(N[u]); g[2].append(inv + g[4]); g[4] += len(u)
for k, mat in (('core', 'core'), ('soldTop', 'mask'), ('silkTop', 'silk')):
    P, N, I, _ = load(B['layers'][k]); add('board_' + k, P - c + [0, {'soldTop': .02, 'silkTop': .05}.get(k, 0), 0], N, I, mat)
for p in B['parts']:
    if p['dnp']: continue
    for mesh, mat4, _ in p['nodes']:
        M = np.array(mat4).reshape(4, 4).T; P, N, I, G = load(mesh); P = P @ M[:3, :3].T + M[:3, 3] - c; N = N @ M[:3, :3].T
        for s, cnt, m in G:
            lens = B['mats'][m][0] == 'lens'
            add(f'board_led_{p["ref"]}' if lens else f'board_m{m}', P, N, I[s:s + cnt], p['lens'] if lens else m)
for k, (P, N, I, mat, _) in by.items(): store(k, np.vstack(P), np.vstack(N), np.concatenate(I), mat=mat)
at = {p['ref']: [round(p['x'] - c[0], 2), round(p['y'] - c[2], 2)] for p in B['parts']}

# ---------- IMU enclosure ----------
import fast_simplification
def stl(f):
    v = np.array([l.split()[1:4] for l in open(f) if l.lstrip().startswith('vertex')], float)
    u, inv = np.unique(v.round(4), axis=0, return_inverse=True); return u, inv.reshape(-1, 3)
for name, target in (('imu_base_leg', 5000), ('imu_lid', 9000)):
    P, T = stl(f'{IMU}/{name}.stl'); P, T = fast_simplification.simplify(P.astype(np.float32), T.astype(np.int32), target_count=target); P = np.array(P, float)
    Q = P[T].reshape(-1, 3); f = np.cross(Q[1::3] - Q[::3], Q[2::3] - Q[::3]); f /= np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-9)
    print(name, len(T), P.min(0).round(1), P.max(0).round(1)); store(name, Q, np.repeat(f, 3, 0), np.arange(len(Q)))
head = json.dumps(dict(meshes=meshes, mats=B['mats'], joints=J, at=at), separators=(',', ':')).encode()
out = len(head).to_bytes(4, 'little') + head; out += b' ' * (-len(out) % 4) + bytes(blob)
z = gzip.compress(out, 9, mtime=0); open(OUT, 'wb').write(z); print(OUT, f'{len(z)/1e6:.2f} MB')
