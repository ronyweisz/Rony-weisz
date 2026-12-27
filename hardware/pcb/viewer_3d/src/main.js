import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(Infinity).filter(k => k != null && k !== false)); return e;
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PICK = new THREE.Color(0, .62, 1);

// layers from top to bottom: name, swatch, distance from the core when fully apart (mm)
const LAYERS = [
  ['parts', 'רכיבים', '#c9ced4', 42], ['silkTop', 'הדפס עליון', '#ffffff', 27], ['soldTop', 'מסכת הלחמה עליונה', '#1f8a4c', 18],
  ['cuTop', 'נחושת עליונה', '#e8935c', 9], ['core', 'ליבה וציפוי קדחים', '#b9a66b', 0], ['cuBot', 'נחושת תחתונה', '#e8935c', -9],
  ['soldBot', 'מסכת הלחמה תחתונה', '#1f8a4c', -18], ['silkBot', 'הדפס תחתון', '#ffffff', -27]];
const LIFT = Object.fromEntries(LAYERS.map(l => [l[0], l[3]])), PLUG = 20;

async function read() {
  const b = Uint8Array.from(atob($('data').textContent), c => c.charCodeAt(0)); $('data').remove();
  const buf = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  return [JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), buf.slice(4 + n + (4 - (4 + n) % 4) % 4)];
}

async function start() {
  const [D, blob] = await read();
  const nets = new Map(D.nets.map(n => [n.id, n])), parts = new Map(D.parts.map(p => [p.ref, p]));
  const nc = n => n.name.startsWith('unconnected-');
  const netName = n => nc(n) ? 'לא מחובר' : n.name.replace(/^\//, '');
  const onNet = new Map(D.nets.map(n => [n.id, []]));
  for (const p of D.parts) for (const pad of p.pads) onNet.get(pad[1]).push([p, pad]);

  // ---------- scene ----------
  const canvas = $('view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 5, 1500);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .03).texture; pm.dispose();
  scene.environmentIntensity = .42;
  const sun = new THREE.DirectionalLight(0xfff4e6, 1.15); sun.position.set(-60, 140, 70); scene.add(sun);
  const under = new THREE.DirectionalLight(0xffffff, .7); under.position.set(50, -120, 40); scene.add(under);
  const [lo, hi] = D.size, board = new THREE.Group(); board.position.set(-(lo[0] + hi[0]) / 2, 0, -(lo[2] + hi[2]) / 2); scene.add(board);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !calm; controls.dampingFactor = .12; controls.minDistance = 18; controls.maxDistance = 600;

  const geos = D.meshes.map(m => {
    const g = new THREE.BufferGeometry(), q = new Uint16Array(blob, m.p, m.v * 3), pos = new Float32Array(m.v * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = m.lo[i % 3] + q[i] / 65535 * (m.hi[i % 3] - m.lo[i % 3]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(blob, m.n, m.v * 3), 3, true));
    g.setIndex(new THREE.BufferAttribute(m.v > 65535 ? new Uint32Array(blob, m.x, m.i) : new Uint16Array(blob, m.x, m.i), 1));
    if (m.e != null) g.setAttribute('net', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(blob, m.e, m.v)), 1));
    m.g.forEach(([s, c], k) => g.addGroup(s, c, k)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  });

  // copper: one mesh per layer, the lit net is chosen in the shader
  const uNet = { value: 0 };
  const copper = new THREE.MeshStandardMaterial({ color: new THREE.Color(.72, .27, .09), metalness: .6, roughness: .42, side: THREE.DoubleSide });
  copper.onBeforeCompile = s => {
    s.uniforms.uNet = uNet; s.uniforms.uPick = { value: PICK };
    s.vertexShader = 'attribute float net;varying float vNet;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvNet=net;');
    s.fragmentShader = 'uniform float uNet;uniform vec3 uPick;varying float vNet;\n' + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\nbool lit=uNet>.5&&abs(vNet-uNet)<.5;if(uNet>.5&&!lit)diffuseColor.rgb*=.22;if(lit)diffuseColor.rgb=uPick;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(lit)totalEmissiveRadiance+=uPick*.42;');
  };
  const flat = o => new THREE.MeshStandardMaterial({ metalness: 0, side: THREE.DoubleSide, ...o });
  const mask = flat({ color: new THREE.Color(.004, .1, .04), roughness: .38, transparent: true, opacity: .8 });
  const look = { core: flat({ color: new THREE.Color(.3, .235, .09), roughness: .75, side: THREE.FrontSide }), cuTop: copper, cuBot: copper, plate: copper,
    soldTop: mask, soldBot: mask, silkTop: flat({ color: 0xf4f4ee, roughness: .8 }), silkBot: flat({ color: 0xf4f4ee, roughness: .8 }) };
  const group = {}, nudge = { soldTop: .01, silkTop: .02, soldBot: -.01, silkBot: -.02 };
  for (const [k] of LAYERS) board.add(group[k] = new THREE.Group());
  const solid = [];
  for (const [k, m] of Object.entries(D.layers)) {
    const o = new THREE.Mesh(geos[m], look[k]); o.renderOrder = k.startsWith('sold') ? 1 : 0;
    group[k === 'plate' ? 'core' : k].add(o);
    if (!/^s/.test(k)) { o.userData.copper = k !== 'core'; solid.push(o); }
  }

  // parts: normal, picked and faded versions of each material
  const cache = new Map();
  const material = (i, mode, lens) => {
    const key = [i, mode, lens].join(); if (cache.has(key)) return cache.get(key);
    const [name, r, g, b, metal, rough] = D.mats[i], m = new THREE.MeshStandardMaterial({ color: new THREE.Color(r, g, b), metalness: metal, roughness: rough });
    if (name === 'lens' && lens) { m.color.setRGB(...lens).multiplyScalar(.7); m.emissive.setRGB(...lens); m.emissiveIntensity = .08; }
    if (mode === 'pick') { m.color.lerp(PICK, .45); m.emissive.copy(PICK); m.emissiveIntensity = .28; }
    if (mode === 'faded' || mode === 'dnp') { m.transparent = true; m.opacity = mode === 'dnp' ? .38 : .1; m.depthWrite = false; }
    cache.set(key, m); return m;
  };
  const plugs = new THREE.Group(); group.parts.add(plugs);
  const M4 = new THREE.Matrix4();
  for (const p of D.parts) {
    p.box = new THREE.Box3();
    p.obj = p.nodes.map(([mesh, mat, plug]) => {
      const o = new THREE.Mesh(geos[mesh], []); o.matrixAutoUpdate = false; o.matrix.fromArray(mat); o.userData = { p, mesh };
      p.box.union(geos[mesh].boundingBox.clone().applyMatrix4(M4.fromArray(mat)));
      (plug ? plugs : group.parts).add(o); return o;
    });
    dress(p, p.dnp ? 'dnp' : 'normal');
  }
  function dress(p, mode) {
    if (p.mode === mode) return; p.mode = mode;
    for (const o of p.obj) o.material = D.meshes[o.userData.mesh].g.map(g => material(g[2], mode, p.lens));
  }
  // drop lines join a net or a part across the separated layers
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: PICK, transparent: true, opacity: .75 }));
  lines.frustumCulled = false; board.add(lines);

  // ---------- state ----------
  let amount = 0, sel = null, dirty = true, anim = null;
  const touch = () => { dirty = true; };
  function apart(v) {
    amount = Math.min(1, Math.max(0, v));
    for (const [k, , , d] of LAYERS) group[k].position.y = d * amount + (nudge[k] || 0);
    plugs.position.y = PLUG * amount;
    $('amount').value = Math.round(amount * 1000); $('pct').textContent = Math.round(amount * 100) + '%';
    $('toggle').textContent = goal() > .5 ? 'הרכב' : 'פרק';
    drop(); touch();
  }
  const goal = () => anim && anim.to != null ? anim.to : amount;
  function drop() {
    const v = [], add = (x, z, a, b) => v.push(x, a, z, x, b, z), y = k => group[k].position.y;
    const up = pad => add(pad[2], pad[3], y('cuTop') + 1.56, y('parts') + 1.6);
    const thru = (x, z) => add(x, z, y('cuBot') - .04, y('cuTop') + 1.56);
    if (sel && amount > .01) {
      const list = sel.net ? onNet.get(sel.net.id).map(e => e[1]) : sel.part.pads;
      for (const pad of list) { up(pad); if (pad[4]) thru(pad[2], pad[3]); }
      if (sel.net) for (const [x, z, n] of D.vias) if (n === sel.net.id) thru(x, z);
    }
    lines.geometry.dispose(); lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    lines.visible = v.length > 0;
  }
  const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
  function run(ms, step, to) {
    if (calm) { anim = null; step(1); return; }
    anim = { t0: performance.now(), ms, step, to }; touch();
  }
  function explode(to) { const from = amount; run(1100, t => apart(from + (to - from) * t), to); }

  // ---------- camera ----------
  let shift = 0;   // px kept clear for the slider
  const DIR = { iso: [-.62, .62, .9], top: [0, 1, .001], side: [0, .06, 1], bottom: [0, -.95, -.3] };
  function fit(dir) {
    const v = new THREE.Vector3(...dir).normalize(), a = goal();
    const pts = [], c = new THREE.Vector3(0, 6 + 5 * a, 0), W = (hi[0] - lo[0]) / 2, H = (hi[2] - lo[2]) / 2;
    for (const x of [-W, W]) for (const z of [-H, H]) for (const y of [-28 * a, 19 + (LIFT.parts + 14) * a]) pts.push(new THREE.Vector3(x, y, z));
    c.y = (19 + (LIFT.parts - 14) * a) / 2;
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), v).normalize(), up = new THREE.Vector3().crossVectors(v, right);
    const ty = Math.tan(camera.fov * Math.PI / 360), tx = ty * camera.aspect * (1 - 2 * shift / $('stage').clientWidth); let d = 0;
    for (const p of pts) { p.sub(c); d = Math.max(d, p.dot(v) + Math.abs(p.dot(right)) / tx, p.dot(v) + Math.abs(p.dot(up)) / ty); }
    return [c.clone().addScaledVector(v, d * 1.05), c];
  }
  function fly(pos, target, ms = 800, extra) {
    const p0 = camera.position.clone(), t0 = controls.target.clone(), s0 = new THREE.Spherical().setFromVector3(p0.clone().sub(t0)), s1 = new THREE.Spherical().setFromVector3(pos.clone().sub(target));
    let turn = s1.theta - s0.theta; turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    run(ms, t => {
      controls.target.lerpVectors(t0, target, t);
      const s = new THREE.Spherical(s0.radius + (s1.radius - s0.radius) * t, s0.phi + (s1.phi - s0.phi) * t, s0.theta + turn * t).makeSafe();
      camera.position.setFromSpherical(s).add(controls.target); if (extra) extra(t);
    }, amount);
  }
  const zoomTo = p => {
    const box = p.box.clone().translate(board.position); box.min.y += group.parts.position.y; box.max.y += group.parts.position.y;
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(9, box.getSize(new THREE.Vector3()).length());
    const v = camera.position.clone().sub(controls.target).normalize(); if (v.y < .72) v.set(-.22, .88, .42).normalize();
    fly(c.clone().addScaledVector(v, r * 4.2), c);
  };

  // ---------- selection ----------
  function select(next, from) {
    sel = next; const net = next && next.net, part = next && next.part;
    uNet.value = net ? net.id : 0; mask.opacity = net ? .3 : .8;
    const linked = net && new Set(onNet.get(net.id).map(e => e[0]));
    for (const p of D.parts) {
      let m = p.dnp ? 'dnp' : 'normal';
      if (net) m = linked.has(p) ? m : 'faded';
      else if (p === part) m = 'pick';
      // whatever covers the chosen part turns to glass
      else if (part && p.box.max.y > part.box.max.y && p.box.min.x < part.x && p.box.max.x > part.x && p.box.min.z < part.y && p.box.max.z > part.y) m = 'faded';
      dress(p, m);
    }
    drop(); show(); touch();
    if (part && from === 'search') zoomTo(part);
  }

  // ---------- panel ----------
  const code = (t, c = '') => h('span', { className: 'code ' + c }, t);
  const netChip = n => nc(n) ? h('span', { className: 'hint' }, 'לא מחובר') : h('button', { type: 'button', className: 'chip code', onclick: () => select({ net: n }) }, netName(n));
  const partChip = p => h('button', { type: 'button', className: 'chip code', title: p.val, onclick: () => select({ part: p }, 'search') }, p.ref);
  const link = (href, t) => /^https:/.test(href || '') && h('a', { href, target: '_blank', rel: 'noopener' }, t);
  const row = (k, v) => v ? [h('dt', {}, k), h('dd', {}, v)] : [];
  const on = Object.fromEntries(LAYERS.map(l => [l[0], true]));
  const KINDS = [['A', 'בקר'], ['U', 'מעגלים משולבים'], ['Q', 'טרנזיסטורים'], ['D', 'דיודות ונורות'], ['R', 'נגדים'], ['C', 'קבלים'], ['F', 'נתיכים'], ['SW', 'מתג'], ['J', 'מחברים'], ['JP', 'גאמפרים'], ['TP', 'נקודות בדיקה']];
  const kind = p => p.ref.replace(/\d+/, '');
  function home() {
    const main = ['+9V', '+5V', '+3V3', '/TENS_9V', 'GND', '/TENS_EN', '/I2C_SDA', '/I2C_SCL', '/OPTO_UP', '/OPTO_DOWN', '/POT_SCK', '/POT_SDI', '/POT_CS'].map(n => D.nets.find(x => x.name === n)).filter(Boolean);
    return [h('h2', {}, 'שכבות'),
      h('ul', { className: 'layers' }, LAYERS.map(([k, name, c]) => h('li', {}, h('label', {},
        h('input', { type: 'checkbox', checked: on[k], onchange: e => { on[k] = group[k].visible = e.target.checked; touch(); } }), h('i', { style: 'background:' + c }), name)))),
      h('h2', {}, 'רשתות עיקריות'), h('div', { className: 'chips' }, main.map(netChip)),
      h('h2', {}, `כל הרכיבים (${D.parts.length})`),
      KINDS.map(([k, name]) => { const l = D.parts.filter(p => kind(p) === k); return l.length && h('div', { className: 'group' }, h('span', {}, name), h('div', { className: 'chips' }, l.map(partChip))); }).filter(Boolean)];
  }
  const top = p => h('div', { className: 'top' }, h('button', { type: 'button', className: 'act', onclick: () => select(null) }, 'חזרה לכרטיס'),
    p && h('button', { type: 'button', className: 'act', onclick: () => zoomTo(p) }, 'התקרבות'));
  function partView(p) {
    const b = p.buy[0] || {}, usd = v => code('$' + v.toFixed(2));
    return [top(p), h('p', { className: 'name code' }, p.ref), h('p', { className: 'desc' }, b.d || h('bdi', {}, p.val)),
      h('dl', {}, row('ערך', h('bdi', {}, p.val)), row('יצרן', p.mf || b.mf), row('מק״ט', (p.mpn || b.pn) && code(p.mpn || b.pn)), row('מארז', code(p.fp.replace(/_Pad.*|_HandSolder.*/, ''))),
        row('מחיר יחידה', b.usd != null && h('span', {}, usd(b.usd), D.priced && h('span', { className: 'hint' }, ` (נכון ל-${D.priced})`)))),
      h('p', { className: 'links' }, link(p.ds || b.ds, 'דף נתונים'), link(b.buy, 'דף הזמנה')),
      p.dnp ? h('p', { className: 'note' }, 'לא מרכיבים את הרכיב הזה. המקום שמור לקבל נגד צלצולים בכבל ארוך, ולכן הוא מוצג שקוף.') : null,
      p.tp && h('p', { className: 'note' }, h('strong', {}, 'מה צריך למדוד: '), p.tp[1], h('br'), h('span', { className: 'hint' }, p.tp[0] + (/^TP1[45]$/.test(p.ref) ? '' : ', מול TP14 או TP15'))),
      b.note && h('p', { className: 'note' }, b.note),
      h('h2', {}, `פינים (${p.pads.length})`),
      h('table', {}, h('tr', {}, h('th', {}, 'פין'), p.pads.some(x => x[5]) && h('th', {}, 'שם'), h('th', {}, 'רשת')),
        p.pads.map(x => h('tr', {}, h('td', {}, code(x[0])), p.pads.some(y => y[5]) && h('td', {}, code(x[5])), h('td', {}, netChip(nets.get(x[1])))))),
      p.buy.length > 1 || p.cable.length ? [h('h2', {}, 'חלקים נלווים'), [...p.buy.slice(1), ...p.cable].map(r => h('div', { className: 'group' }, code(r.pn), h('span', {}, r.d, ' ', link(r.buy, 'הזמנה'))))] : null,
    ].flat();
  }
  function netView(n) {
    const by = new Map(); for (const [p, pad] of onNet.get(n.id)) by.set(p, [...(by.get(p) || []), pad]);
    const nm = netName(n), z = n.zone.map(l => l === 'F.Cu' ? 'עליונה' : 'תחתונה').join(' ו');
    return [top(), h('p', { className: 'name code' + (nm.length > 12 ? ' long' : '') }, nm), h('p', { className: 'desc' }, `רשת שמחברת ${by.size} רכיבים`),
      h('dl', {}, row('אורך מסלולים', n.len ? h('span', {}, `${n.len} מ״מ`) : null), row('רוחב מסלול', n.w && h('span', {}, n.w[0] === n.w[1] ? `${n.w[0]} מ״מ` : `${n.w[0]} עד ${n.w[1]} מ״מ`)),
        row('מעברים בין שכבות', n.via ? String(n.via) : null), row('משטח נחושת', z && `בשכבה ה${z}`)),
      h('h2', {}, `חיבורים (${onNet.get(n.id).length})`),
      h('table', {}, h('tr', {}, h('th', {}, 'רכיב'), h('th', {}, 'ערך'), h('th', {}, 'פין')),
        [...by].map(([p, pads]) => h('tr', {}, h('td', {}, partChip(p)), h('td', {}, h('bdi', {}, p.val)), h('td', {}, code(pads.map(x => x[5] ? `${x[0]} ${x[5]}` : x[0]).join(', '))))))].flat();
  }
  function show() { $('body').replaceChildren(...(!sel ? home() : sel.part ? partView(sel.part) : netView(sel.net)).flat(Infinity).filter(Boolean)); $('body').scrollTop = 0; }

  // ---------- search ----------
  const q = $('q'), hits = $('hits'); let found = [], cur = 0;
  const index = [...D.parts.map(p => ({ part: p, t: p.ref, s: p.buy[0] ? p.buy[0].d : p.val, all: [p.ref, p.val, p.mpn, p.mf, p.fp, ...p.buy.flatMap(b => [b.d, b.pn])].join(' ').toLowerCase() })),
    ...D.nets.filter(n => n.id && !nc(n)).map(n => ({ net: n, t: netName(n), s: `רשת, ${onNet.get(n.id).length} חיבורים`, all: (n.name + ' רשת').toLowerCase() }))];
  function search() {
    const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean), w = words.join(' ');
    const score = e => { const t = e.t.toLowerCase(); return t === w ? 0 : t.startsWith(w) ? 1 : t.includes(w) ? 2 : 3; };
    found = words.length ? index.filter(e => words.every(x => e.all.includes(x))).map((e, i) => [score(e), i, e]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 40).map(e => e[2]) : [];
    cur = 0; hits.hidden = !words.length; q.setAttribute('aria-expanded', String(!hits.hidden));
    hits.replaceChildren(...(found.length ? found.map((e, i) => h('li', { role: 'option', id: 'hit' + i, onpointerdown: v => { v.preventDefault(); take(i); } }, h('b', { className: 'code' }, e.t), h('span', { dir: 'auto' }, e.s)))
      : [h('li', { className: 'none' }, 'לא נמצא רכיב או רשת. אפשר לחפש למשל U5, ‏10k או GND.')])); mark();
  }
  function mark() { [...hits.children].forEach((l, i) => l.setAttribute('aria-selected', String(found.length > 0 && i === cur))); if (found.length) { q.setAttribute('aria-activedescendant', 'hit' + cur); hits.children[cur].scrollIntoView({ block: 'nearest' }); } }
  function close() { hits.hidden = true; q.setAttribute('aria-expanded', 'false'); }
  function take(i) { const e = found[i]; if (!e) return; q.value = ''; close(); q.blur(); select(e.part ? { part: e.part } : { net: e.net }, 'search'); }
  q.addEventListener('input', search); q.addEventListener('focus', () => q.value && search()); q.addEventListener('blur', close);
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (found.length) { cur = (cur + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length; mark(); } }
    else if (e.key === 'Enter') take(cur); else if (e.key === 'Escape') { e.stopPropagation(); q.value = ''; close(); q.blur(); }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && sel) select(null); else if (e.key === '/' && document.activeElement !== q) { e.preventDefault(); q.focus(); } });

  // ---------- pointer ----------
  const ray = new THREE.Raycaster(), at = new THREE.Vector2(), tip = $('tip'); let down = null, lastHover = 0;
  function under_(e) {
    const r = canvas.getBoundingClientRect(); at.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(at, camera);
    const list = solid.filter(o => o.parent.visible);
    if (group.parts.visible) for (const p of D.parts) if (p.mode !== 'faded') list.push(...p.obj);
    const hit = ray.intersectObjects(list, false)[0]; if (!hit) return null;
    if (hit.object.userData.p) return { part: hit.object.userData.p };
    if (hit.object.userData.copper) { const n = nets.get(hit.object.geometry.attributes.net.getX(hit.face.a)); return n && !nc(n) ? { net: n } : null; }
    return null;
  }
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; tip.hidden = true; canvas.classList.add('drag'); if (anim && anim.to === amount) anim = null; });
  addEventListener('pointerup', e => {
    canvas.classList.remove('drag');
    if (down && e.target === canvas && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) { const u = under_(e); if (u || sel) select(u); }
    down = null;
  });
  canvas.addEventListener('pointermove', e => {
    if (down || e.pointerType === 'touch' || performance.now() - lastHover < 50) return; lastHover = performance.now();
    const u = under_(e), r = canvas.getBoundingClientRect(); canvas.classList.toggle('hit', !!u); tip.hidden = !u; if (!u) return;
    tip.replaceChildren(...(u.part ? [code(u.part.ref), ' ', h('bdi', {}, u.part.val)] : ['רשת ', code(netName(u.net))]));
    const x = e.clientX - r.left, y = e.clientY - r.top; tip.style.transform = `translate(${Math.min(x + 14, r.width - tip.offsetWidth - 8)}px,${Math.max(4, y - 34)}px)`;
  });
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; });
  $('amount').addEventListener('input', e => { anim = null; apart(e.target.value / 1000); });
  $('toggle').addEventListener('click', () => { explode(goal() > .5 ? 0 : 1); apart(amount); });
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { if (anim && anim.to !== amount) { const t = anim.to; anim = null; apart(t); } fly(...fit(DIR[b.dataset.view])); }));

  // ---------- layer names beside the board ----------
  const tags = LAYERS.map(([k, name]) => { const e = h('span', {}, name); $('labels').append(e); return [k, e]; });
  const V = new THREE.Vector3(), edge = [[lo[0], 0], [hi[0], 0], [0, lo[2]], [0, hi[2]]].map(([x, z]) => [x || (lo[0] + hi[0]) / 2, z || (lo[2] + hi[2]) / 2])
    .concat([[lo[0], lo[2]], [lo[0], hi[2]], [hi[0], lo[2]], [hi[0], hi[2]]]);
  function tagsUpdate(w, ht) {
    let last = -99; const list = [];
    for (const [k, e] of tags) {
      const y = group[k].position.y + (k === 'parts' ? 5 : LIFT[k] > 0 ? 1.5 : 0); let best = null;
      for (const [x, z] of edge) { V.set(x + board.position.x, y, z + board.position.z).project(camera); if (!best || V.x < best[0]) best = [V.x, V.y]; }
      list.push([e, (best[0] + 1) / 2 * w, (1 - best[1]) / 2 * ht, group[k].visible]);
    }
    list.sort((a, b) => a[2] - b[2]);
    const room = list.length > 1 && list.every((l, i) => !i || l[2] - list[i - 1][2] > 21);
    for (const [e, x, y, vis] of list) { e.hidden = !(vis && room); if (!e.hidden) e.style.transform = `translate(${Math.max(108, x - e.offsetWidth - 10)}px,${y - 11}px)`; }
  }

  // ---------- frame ----------
  function resize() {
    const s = $('stage'), w = s.clientWidth, ht = s.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, ht, false); camera.aspect = w / ht; shift = w > 760 ? 60 : 30; camera.setViewOffset(w, ht, -shift, 0, w, ht); touch();
  }
  new ResizeObserver(resize).observe($('stage')); resize();
  controls.addEventListener('change', touch);
  function frame(now) {
    requestAnimationFrame(frame);
    if (anim) { const a = anim, t = Math.min(1, Math.max(0, (now - a.t0) / a.ms)); if (t >= 1) anim = null; a.step(ease(t)); touch(); }
    controls.update(); if (!dirty) return; dirty = false;
    renderer.render(scene, camera); tagsUpdate($('stage').clientWidth, $('stage').clientHeight);
  }
  $('sub').textContent = `גרסה ${D.rev}, ${Math.round(hi[0] - lo[0])}×${Math.round(hi[2] - lo[2])} מ״מ, ${D.parts.length} רכיבים`;
  show(); apart(0); { const [p, t] = fit(DIR.iso); camera.position.copy(p); controls.target.copy(t); }
  $('load').remove(); requestAnimationFrame(frame);
  // opening move: the board comes apart once
  { const save = amount; amount = 1; const [p, t] = fit(DIR.iso); amount = save; fly(p, t, 1700, k => apart(k)); if (anim) anim.to = 1; $('toggle').textContent = 'הרכב'; }
  window.viewer = { select: r => select(parts.has(r) ? { part: parts.get(r) } : { net: D.nets.find(n => n.name === r) }, 'search'), apart, get state() { return { amount, sel: sel && (sel.part ? sel.part.ref : sel.net.name), busy: !!anim }; }, at: ref => { const p = parts.get(ref), c = p.box.getCenter(V); c.y = p.box.max.y; return project(c.x, c.y + group.parts.position.y, c.z); }, project };
  function project(x, y, z) { V.set(x, y, z).add(board.position).project(camera); const r = canvas.getBoundingClientRect(); return [r.left + (V.x + 1) / 2 * r.width, r.top + (1 - V.y) / 2 * r.height]; }
}
start().catch(e => { console.error(e); const l = $('load') || document.body.appendChild(h('p', { id: 'load' })); l.textContent = 'אי אפשר להציג את הכרטיס בדפדפן הזה. צריך גרסה עדכנית של Chrome, Edge או Firefox עם האצת גרפיקה (WebGL) פעילה.'; });
