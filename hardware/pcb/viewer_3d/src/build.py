#!/usr/bin/env python3
"""Builds the offline 3D viewer from a KiCad board. The KiCad files are only read.

    python build.py <board folder> <output.html>

Needs KiCad 10 (kicad-cli), Python with numpy + openpyxl, and Node.js.
Run `npm install` once in this folder. KICAD_CLI may name another kicad-cli.
"""
import sys, os, re, json, glob, gzip, base64, hashlib, shutil, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
from glb import G

SRC, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
CLI = os.environ.get('KICAD_CLI', 'kicad-cli')
WORK = os.environ.get('VIEWER_WORK') or tempfile.mkdtemp(prefix='viewer3d_')
KEEP = 'VIEWER_WORK' in os.environ          # reuse finished exports when set
BOARD = os.path.basename(glob.glob(SRC + '/*.kicad_pcb')[0])[:-len('.kicad_pcb')]
SOCKET_IC_LIFT = 3.6                        # mm, U5 sits in its DIP socket

# ---------- s-expressions ----------
TOK = re.compile(r'"((?:[^"\\]|\\.)*)"|([()])|([^\s()"]+)')
def sexp(text):
    stack = [[]]
    for m in TOK.finditer(text):
        q, p, a = m.groups()
        if p == '(': stack.append([])
        elif p == ')': x = stack.pop(); stack[-1].append(x)
        else: stack[-1].append(re.sub(r'\\(.)', r'\1', q) if q is not None else a)
    return stack[0][0]
def kids(x, k): return [c for c in x if isinstance(c, list) and c and c[0] == k]
def kid(x, k):
    r = kids(x, k); return r[0] if r else None
def val(x, k, d=None):
    r = kid(x, k); return r[1] if r and len(r) > 1 else d

pcb_text = open(f'{SRC}/{BOARD}.kicad_pcb', encoding='utf8').read()
pcb = sexp(pcb_text)
sch = sexp(open(f'{SRC}/{BOARD}.kicad_sch', encoding='utf8').read())
nets = {int(n[1]): n[2] for n in kids(pcb, 'net')}

# ---------- exports ----------
def export(name, text, *flags):
    """Each export has its own folder, TMPDIR and config, so parallel runs do not collide."""
    d = f'{WORK}/{name}'; out = d + '/out.glb'
    if KEEP and os.path.exists(out): return out
    shutil.rmtree(d, ignore_errors=True)
    for s in ('tmp', 'cfg'): os.makedirs(f'{d}/{s}')
    for p in ('*.pretty', '*.3dshapes'):
        for f in glob.glob(f'{SRC}/{p}'):
            if name == 'parts': shutil.copytree(f, f'{d}/{os.path.basename(f)}')
    open(f'{d}/board.kicad_pcb', 'w', encoding='utf8').write(text)
    env = dict(os.environ, TMPDIR=d + '/tmp', TEMP=d + '/tmp', TMP=d + '/tmp', KICAD_CONFIG_HOME=d + '/cfg')
    p = subprocess.run([CLI, 'pcb', 'export', 'glb', d + '/board.kicad_pcb', '-o', out, '--force', '--subst-models', *flags],
                       capture_output=True, text=True, env=env, cwd=d)
    log = p.stdout + p.stderr
    miss = re.findall(r'Could not add 3D model for (\S+?)\.', log)
    if miss: print(f'  {name}: missing models: {miss}')
    if not os.path.exists(out): raise SystemExit(f'{name} export failed:\n{log}')
    return out

COPPER = ['--include-tracks', '--include-pads', '--include-zones', '--include-inner-copper']
parts_text = re.sub(r'\$\{KICAD\d+_3DMODEL_DIR\}(/[^"]+)\.wrl"', r'${KICAD10_3DMODEL_DIR}\1.step"', pcb_text)
k = parts_text.find('DIP-14_W7.62mm_Socket.step"')
if k > 0:   # the board file has only the socket: add the chip that sits in it
    e = parts_text.index('\n    )', k) + 6
    parts_text = parts_text[:e] + '''
    (model "${KICAD10_3DMODEL_DIR}/Package_DIP.3dshapes/DIP-14_W7.62mm.step"
      (offset (xyz 0 0 %g)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0))
    )''' % SOCKET_IC_LIFT + parts_text[e:]
jobs = [('board', pcb_text, '--no-components', '--include-silkscreen', '--include-soldermask', '--cut-vias-in-body', *COPPER),
        ('parts', parts_text, '--no-board-body')]
jobs += [(f'net{i}', pcb_text, '--no-components', '--no-board-body', '--net-filter', n, *COPPER) for i, n in nets.items() if n]
print(f'{BOARD}: {len(jobs)} exports')
with ThreadPoolExecutor(min(4, os.cpu_count() or 1)) as ex:
    glbs = dict(zip([j[0] for j in jobs], ex.map(lambda j: export(*j), jobs)))

# ---------- geometry store ----------
blob, meshes, seen = bytearray(), [], {}
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
def add_mesh(chunks):
    """chunks: [(pos Nx3 mm, nrm Nx3, tri Mx3, mat, net)] -> mesh id. Equal geometry is stored once."""
    chunks = sorted(chunks, key=lambda c: c[3])
    P = np.vstack([c[0] for c in chunks]); lo, hi = P.min(0), P.max(0); span = np.maximum(hi - lo, 1e-6)
    V, I, groups, base, start = [], [], [], 0, 0
    for p, n, t, mat, net in chunks:
        q = np.round((p - lo) / span * 65535).astype(np.int64)
        nn = np.round(n * 127).astype(np.int64)
        V.append(np.column_stack([q, nn, np.full(len(p), net)])); I.append(t + base); base += len(p)
        if groups and groups[-1][2] == mat: groups[-1][1] += t.size
        else: groups.append([start, t.size, mat])
        start += t.size
    V, I = np.vstack(V), np.vstack(I).ravel()
    V, inv = np.unique(V, axis=0, return_inverse=True); I = inv.ravel()[I]
    # number vertices in order of use: compresses better
    _, first = np.unique(I, return_index=True); order = I[np.sort(first)]
    rank = np.empty(len(V), np.int64); rank[order] = np.arange(len(order)); V, I = V[order], rank[I]
    pos, nrm, net = V[:, :3].astype('<u2'), V[:, 3:6].astype(np.int8), V[:, 6].astype(np.uint8)
    idx = I.astype('<u4' if len(V) > 65535 else '<u2')
    key = hashlib.sha1(b''.join([np.round(np.r_[lo, hi], 2).tobytes(), (pos >> 4).tobytes(), idx.tobytes(), json.dumps(groups).encode()])).digest()
    if key in seen: return seen[key]
    m = dict(v=len(V), i=len(I), lo=lo.round(5).tolist(), hi=hi.round(5).tolist(), p=put(pos), n=put(nrm), x=put(idx), g=groups)
    if net.any(): m['e'] = put(net)
    meshes.append(m); seen[key] = len(meshes) - 1
    return seen[key]
def facet(p, n, t):
    if n is not None: return n
    n = np.zeros_like(p); a = p[t]; f = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])
    for k in range(3): np.add.at(n, t[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def pick(p, n, t, keep):
    t = t[keep]; u, inv = np.unique(t, return_inverse=True)
    return p[u], n[u], inv.reshape(-1, 3)
def area(p, t):
    a = p[t]; return np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1).sum() / 2

# ---------- board layers ----------
def board_nodes(path):
    g = G(path)
    for r in g.j['nodes'][0]['children']:
        node = g.j['nodes'][r]
        if '=>' in node['name']:
            yield g.j['meshes'][node['mesh']]['name'].rsplit('_', 1)[1], [(p, facet(p, n, t), t) for p, n, t, _ in g.mesh(node['mesh'])]
layers, full_area, net_area = {}, 0, 0
top = None
for kind, pr in board_nodes(glbs['board']):
    if kind == 'PCB':
        layers['core'] = add_mesh([(p, n, t, 0, 0) for p, n, t in pr]); top = max(p[:, 1].max() for p, _, _ in pr)
        allp = np.vstack([p for p, _, _ in pr]); size = [allp.min(0).tolist(), allp.max(0).tolist()]
    elif kind in ('silkscreen', 'soldermask'):
        y = pr[0][0][:, 1].mean(); side = 'Top' if y > .5 else 'Bot'
        layers[kind[:4] + side] = add_mesh([(p, np.tile([0, 1. if side == 'Top' else -1., 0], (len(p), 1)), t, 0, 0) for p, n, t in pr])
    else: full_area += sum(area(p, t) for p, _, t in pr)
cu = {'cuTop': [], 'cuBot': [], 'plate': []}
for i, name in nets.items():
    if not name: continue
    for kind, pr in board_nodes(glbs[f'net{i}']):
        for p, n, t in pr:
            net_area += area(p, t); a = p[t]; lo, hi = a[..., 1].min(1), a[..., 1].max(1)
            barrel = (hi - lo > .5) if kind != 'via' else np.ones(len(t), bool)
            # faces glued to the board core are never seen
            glued = (hi - lo < 1e-3) & ((abs(lo - top) < 2e-3) | (abs(lo) < 2e-3))
            for key, keep in (('plate', barrel), ('cuTop', ~barrel & ~glued & (lo > .5)), ('cuBot', ~barrel & ~glued & (hi < .5))):
                if keep.any(): cu[key].append((*pick(p, n, t, keep), 0, i))
for k_, c in cu.items(): layers[k_] = add_mesh(c)
print(f'  copper area: whole board {full_area:.1f} mm2, sum of nets {net_area:.1f} mm2')

# ---------- part materials ----------
MATS, mat_ids = [], {}
def mat(name, rgb, metal, rough):
    k = (name, *[round(float(c), 3) for c in rgb])
    if k not in mat_ids: mat_ids[k] = len(MATS); MATS.append([name, *k[1:], metal, rough])
    return mat_ids[k]
def material(ref, node, c, ymax):
    """STEP files carry only colours, so the material is chosen by colour, then fixed per part."""
    c = tuple(round(float(x), 2) for x in c[:3])
    if re.match(r'D\d', ref) and c == (.78, .77, .63): return mat('lens', (1, 1, 1), 0, .25) if ymax > .6 else mat('ceramic', (.75, .74, .68), 0, .7)
    if ref == 'C2' and c == (.65, .64, .57): return mat('can', (.75, .75, .74), 1, .38)
    if ref == 'A1' and node.startswith('m~256'): return mat('glass', (.006, .007, .012), 0, .12)
    if ref == 'A1' and node.startswith('m~250'): return mat('tin', (.72, .72, .72), 1, .35)
    if c in ((.65, .64, .57), (.64, .6, .48), (.6, .6, .6)): return mat('tin', (.78, .77, .73), 1, .32)
    if c in ((.69, .69, .73), (.6, .6, .64)): return mat('steel', (.72, .72, .74), 1, .25)
    if c in ((.71, .5, .21), (.69, .52, .17), (.69, .45, .07)): return mat('gold', (.86, .58, .2), 1, .28)
    if c == (.78, .77, .63): return mat('ceramic', (.82, .81, .76), 0, .6)
    if c == (.12, .06, .04): return mat('ceramic', (.27, .16, .09), 0, .55)
    if max(c) <= .06: return mat('black', (.018, .018, .02), 0, .55)
    return mat('plastic', c, 0, .5)

# ---------- parts ----------
def sch_fields():
    lib = {}
    for s in kids(kid(sch, 'lib_symbols'), 'symbol'):
        pins = {}
        def walk(x):
            for c in x:
                if isinstance(c, list):
                    if c and c[0] == 'pin' and kid(c, 'number'): pins[kid(c, 'number')[1]] = kid(c, 'name')[1]
                    else: walk(c)
        walk(s); lib[s[1]] = pins
    out = {}
    for s in kids(sch, 'symbol'):
        f = {p[1]: p[2] for p in kids(s, 'property')}
        out[f['Reference']] = dict(f, pins=lib.get(val(s, 'lib_id'), {}))
    return out
fields = sch_fields()

priced = None
def order_rows():
    global priced
    import openpyxl
    board, cable, side = {}, {}, None
    f = f'{SRC}/production/order_list.xlsx'
    if not os.path.exists(f): return board, cable
    ws = openpyxl.load_workbook(f).active
    m = re.search(r'\d+\.\d+\.\d{4}', str(ws['A2'].value)); priced = m and m[0]
    for r in ws.iter_rows(min_row=5):
        v = [c.value for c in r]; link = [c.hyperlink.target if c.hyperlink else None for c in r]
        if not v[0]: continue
        if v[1] is None: side = cable if 'כבל' in v[0] else board; continue
        m = re.match(r'(\D+)(\d+) עד \D+(\d+)', v[0])
        refs = [f'{m[1]}{n}' for n in range(int(m[2]), int(m[3]) + 1)] if m else v[0].split()
        for ref in refs:
            if re.fullmatch(r'[A-Z]+\d+', ref):
                side.setdefault(ref, []).append(dict(d=v[1], mf=v[2], pn=v[3], usd=v[8], buy=link[10], ds=link[11], note=v[12]))
    return board, cable
order, cable = order_rows()
readme = open(f'{SRC}/README.md', encoding='utf8').read() if os.path.exists(f'{SRC}/README.md') else ''
expect = {}
for refs, what, v in re.findall(r'^\| (TP\d+(?:, TP\d+)*) \| ([^|]+?) \| ([^|]+?) \|', readme, re.M):
    for ref in refs.split(', '): expect[ref] = [what, v]

info, stats = {}, {i: dict(len=0., w=[], via=0, zone=[]) for i in nets}
for f in kids(pcb, 'footprint'):
    texts = {t[1]: t[2] for t in kids(f, 'fp_text')}; ref = texts['reference']
    x0, y0, *r = map(float, kid(f, 'at')[1:]); a = np.radians(r[0] if r else 0); c, s = np.cos(a), np.sin(a)
    pads = []
    for p in kids(f, 'pad'):
        px, py = map(float, kid(p, 'at')[1:3]); net = kid(p, 'net')
        if net: pads.append([p[1], int(net[1]), round(x0 + px * c + py * s, 3), round(y0 - px * s + py * c, 3), int(p[2] == 'thru_hole')])
    if not pads: continue
    sf = fields.get(ref, {}); names = sf.get('pins', {})
    for p in pads:
        nm = names.get(p[0], ''); p.append('' if nm in ('~', p[0]) or re.fullmatch(r'Pin_\d+', nm) else nm)
    info[ref] = dict(ref=ref, val=texts['value'], fp=f[1].split(':')[-1], x=x0, y=y0, pads=pads, dnp=int('DNP' in texts['value']),
                     mpn=sf.get('MPN', ''), mf=sf.get('Manufacturer', ''), ds=sf.get('Datasheet', '').replace('~', ''),
                     buy=order.get(ref, []), cable=cable.get(ref, []), tp=expect.get(ref), nodes=[])
for sgm in kids(pcb, 'segment'):
    st = stats[int(val(sgm, 'net'))]; p, q = (np.array(list(map(float, kid(sgm, k)[1:3]))) for k in ('start', 'end'))
    st['len'] += float(np.linalg.norm(p - q)); st['w'].append(float(val(sgm, 'width')))
vias = []
for v in kids(pcb, 'via'):
    n = int(val(v, 'net')); stats[n]['via'] += 1; vias.append([*map(float, kid(v, 'at')[1:3]), n])
for z in kids(pcb, 'zone'):
    for fpoly in kids(z, 'filled_polygon'):
        l = val(fpoly, 'layer'); st = stats[int(val(z, 'net'))]
        if l not in st['zone']: st['zone'].append(l)

g = G(glbs['parts']); colors = [m['pbrMetallicRoughness'].get('baseColorFactor', [1, 1, 1, 1]) for m in g.j['materials']]
count = {}
for r in g.j['nodes'][0]['children']:
    ref = g.j['nodes'][r]['name']; inst = count[ref] = count.get(ref, 0) + 1
    if ref not in info: print('  model without pads:', ref); continue
    for i, m, M in g.walk(r):
        name = g.j['nodes'][i].get('name', '')
        mid = add_mesh([(p, facet(p, n, t), t, material(ref, name, colors[mt], p[:, 1].max()), 0) for p, n, t, mt in g.mesh(m)])
        # what plugs into a socket separates one step further
        plug = int((ref == 'A1' and inst == 3) or (ref == 'U5' and inst == 2))
        info[ref]['nodes'].append([mid, M.T.ravel().round(6).tolist(), plug])
print('  parts:', len(info), ' without a model:', [r for r, p in info.items() if not p['nodes']])

LENS = {'GREEN': [.1, .85, .25], 'RED': [1, .08, .05], 'YELLOW': [1, .72, .05]}
for p in info.values():
    c = p['val'].split()[0]
    if c in LENS: p['lens'] = LENS[c]
tb = kid(pcb, 'title_block')
data = dict(title=val(tb, 'title'), rev=val(tb, 'rev'), date=val(tb, 'date'), priced=priced, size=size, layers=layers, meshes=meshes, mats=MATS, vias=vias,
            nets=[dict(id=i, name=n, len=round(stats[i]['len'], 1), w=[min(stats[i]['w']), max(stats[i]['w'])] if stats[i]['w'] else None,
                       via=stats[i]['via'], zone=stats[i]['zone']) for i, n in nets.items()],
            parts=sorted(info.values(), key=lambda p: (re.sub(r'\d', '', p['ref']), int(re.sub(r'\D', '', p['ref'])))))
head = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
raw = len(head).to_bytes(4, 'little') + head; raw += b' ' * (-len(raw) % 4) + bytes(blob)
packed = base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode()
print(f'  meshes {len(meshes)}, triangles stored {sum(m["i"] for m in meshes)//3}, data {len(raw)/1e6:.1f} MB -> {len(packed)/1e6:.1f} MB')

# ---------- page ----------
js = subprocess.run(['node', '-e', "process.stdout.write(require('esbuild').buildSync({entryPoints:['main.js'],bundle:true,minify:true,write:false,"
                     "format:'iife',charset:'utf8',legalComments:'none'}).outputFiles[0].text)"], capture_output=True, text=True, encoding='utf8', cwd=HERE)
if js.returncode: raise SystemExit(js.stderr)
def font(fam, pkg, sub, w, rng):
    b = base64.b64encode(open(f'{HERE}/node_modules/@fontsource/{pkg}/files/{pkg}-{sub}-{w}-normal.woff2', 'rb').read()).decode()
    return f'@font-face{{font-family:"{fam}";font-weight:{w};unicode-range:{rng};src:url(data:font/woff2;base64,{b}) format("woff2")}}'
LAT, HEB = 'U+0-2FF,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212', 'U+590-5FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F'
fonts = ''.join([font('Plex', 'ibm-plex-sans-hebrew', s, w, r) for w in (400, 600) for s, r in (('latin', LAT), ('hebrew', HEB))]
                + [font('PlexMono', 'ibm-plex-mono', 'latin', 500, LAT)])
html = open(f'{HERE}/page.html', encoding='utf8').read()
for a_, b_ in (('/*FONTS*/', fonts), ('/*CSS*/', open(f'{HERE}/style.css', encoding='utf8').read()), ('@@DATA@@', packed),
               ('/*JS*/', js.stdout.replace('</script', '<\\/script'))): html = html.replace(a_, b_, 1)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
open(OUT, 'w', encoding='utf8').write(html)
print(f'{OUT}: {os.path.getsize(OUT)/1e6:.1f} MB')
if not KEEP: shutil.rmtree(WORK, ignore_errors=True)
