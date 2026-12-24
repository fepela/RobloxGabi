// Mundo do Gabi — jogo de cidade offline, original, feito para tablet.
import * as THREE from './lib/three.module.min.js';

// ---------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------
const SAVE_KEY = 'vilagabi-save-v1';
const defaultSave = {
  name: '',
  skin: '#f1c27d', hair: 'curto', hairColor: '#3b2414',
  shirt: '#3aa0ff', pants: '#2b3a55', job: 'cidadao',
  expr: 'feliz', shirtPattern: 'liso', shirt2: '#ffffff', accessory: 'nenhum', accColor: '#ff4a4a', shoes: '#ffffff',
  glasses: 'nenhum', glassesColor: '#ff4a4a', shoeStyle: 'tenis', shirtStyle: 'camiseta', pantsStyle: 'calca',
  home: -1, decor: {}, coins: 0, pet: 'cachorro', petColor: '#d9a066', petName: 'Bolinha',
  zombies: true, zombieLevel: 'facil', shadows: true, autoLight: true, lightLevel: 0, sound: true, rain: true, back: 'nenhum', owned: {}, missions: [], missionsDone: 0,
};
let save = { ...defaultSave };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* ignore */ }
if (save.accessory === 'oculos') { save.accessory = 'nenhum'; save.glasses = 'escuros'; }
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } };

// ---------------------------------------------------------------------------
// Renderer / scene
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = save.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
const DAY_SKY = new THREE.Color('#8fd3ff');
const DUSK_SKY = new THREE.Color('#ff9a62');
const NIGHT_SKY = new THREE.Color('#0d1633');
scene.background = DAY_SKY.clone();
scene.fog = new THREE.Fog(DAY_SKY.clone(), 120, 420);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 600);

const hemi = new THREE.HemisphereLight(0xffffff, 0x5a7a4a, 1.3);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera;
sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 200;
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight); perfWait = 3;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
  return matCache.get(key);
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const winMat = new THREE.MeshLambertMaterial({ color: '#7fc8f8', emissive: '#000000' });
const glassMat = new THREE.MeshLambertMaterial({ color: '#7fb4dc', emissive: '#000000' });
const glintMat = new THREE.MeshLambertMaterial({ color: '#dff3ff', emissive: '#000000' });
const plinthMat = new THREE.MeshLambertMaterial({ color: '#8d8880' });
const pineGeo = new THREE.ConeGeometry(1, 1, 7); pineGeo.translate(0, 0.5, 0);
const hillGeo = new THREE.SphereGeometry(1, 12, 7);
const BATCH_GEOS = new Set([boxGeo, pineGeo]);
function cone(r, h, material, x, y, z, parent = scene) {
  const m = new THREE.Mesh(pineGeo, typeof material === 'string' ? mat(material) : material);
  m.scale.set(r, h, r); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
const lampMat = new THREE.MeshLambertMaterial({ color: '#fff7c2', emissive: '#000000' });
const headMat = new THREE.MeshLambertMaterial({ color: '#fff7c2', emissive: '#000000' });
const tailMat = new THREE.MeshLambertMaterial({ color: '#ff3030', emissive: '#000000' });
function box(w, h, d, material, x, y, z, parent = scene, shadow = true) {
  const m = new THREE.Mesh(boxGeo, typeof material === 'string' ? mat(material) : material);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}
// Junta as malhas filhas que usam o mesmo material em uma só (menos chamadas de desenho)
function mergeChildren(parent, filter = () => true) {
  const byMat = new Map();
  for (const c of [...parent.children]) {
    if (!c.isMesh || c.isInstancedMesh || c.userData.keep || Array.isArray(c.material) || c.children.length || !filter(c)) continue;
    c.updateMatrix();
    if (!byMat.has(c.material)) byMat.set(c.material, []);
    byMat.get(c.material).push(c);
  }
  const made = [];
  for (const [m, list] of byMat) {
    if (list.length < 2) continue;
    const parts = list.map(c => { const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone(); g.applyMatrix4(c.matrix); return g; });
    const n = parts.reduce((s, g) => s + g.attributes.position.array.length, 0);
    const pos = new Float32Array(n), nor = new Float32Array(n);
    let o = 0;
    for (const g of parts) { pos.set(g.attributes.position.array, o); nor.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; g.dispose(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    const mesh = new THREE.Mesh(geo, m); mesh.castShadow = list.some(c => c.castShadow); mesh.receiveShadow = true;
    for (const c of list) parent.remove(c);
    parent.add(mesh); made.push(mesh);
  }
  return made;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function angLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}

// ---------------------------------------------------------------------------
// World data: colliders, buildings, places
// ---------------------------------------------------------------------------
const colliders = [];      // {minX,maxX,minZ,maxZ}
const circleColliders = []; // {x,z,r}
const buildings = [];      // {name, inner:{minX..}, roof, kind, door:{x,z}}
const places = {};         // name -> {x,z, label, icon}
const lamps = [];
const mapRects = [];       // for minimap: {x,z,w,d,color}
const WORLD = 175;
// lago com praia no sul da cidade
const LAKE = { x: 0, z: 153, rx: 64, rz: 13.5 };
const DOCK = { x: -24, z1: 135.5, z2: 150, top: 0.35 };
function inLake(x, z, m = 0) { const a = (x - LAKE.x) / (LAKE.rx + m), b = (z - LAKE.z) / (LAKE.rz + m); return a * a + b * b < 1; }
function onDock(x, z) { return Math.abs(x - DOCK.x) < 1.6 && z > DOCK.z1 && z < DOCK.z2 + 0.2; }

function addCollider(minX, maxX, minZ, maxZ) { colliders.push({ minX, maxX, minZ, maxZ }); }

// Ground
let drawGround = () => {};
{
  const specks = Array.from({ length: 90 }, () => [Math.random() * 64, Math.random() * 64, Math.random() < .5]);
  const snowSpecks = Array.from({ length: 160 }, () => [Math.random() * 64, Math.random() * 64, Math.random()]);
  const drawGrass = (g, w, h, cover = 0) => {
    g.fillStyle = '#5cbf4a'; g.fillRect(0, 0, w, h);
    for (const [x, y, a] of specks) { g.fillStyle = a ? '#55b444' : '#66c955'; g.fillRect(x, y, 3, 3); }
    if (cover > 0) {
      g.fillStyle = `rgba(238,244,252,${Math.min(0.93, cover * 1.05)})`; g.fillRect(0, 0, w, h);
      for (const [x, y, r] of snowSpecks) { g.fillStyle = r < 0.5 ? `rgba(255,255,255,${cover})` : `rgba(200,214,232,${cover * 0.8})`; g.fillRect(x, y, 2, 2); }
    }
  };
  const grassTex = canvasTex(64, 64, drawGrass);
  drawGround = cover => { drawGrass(grassTex.image.getContext('2d'), 64, 64, cover); grassTex.needsUpdate = true; };
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(90, 90);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD * 2 + 200, WORLD * 2 + 200), new THREE.MeshLambertMaterial({ map: grassTex }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(ground);
}

// Roads
const roadTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = '#4a4f57'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffd34a'; g.fillRect(w / 2 - 2, 4, 4, h / 2 - 4);
});
roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping;
const roadPlain = mat('#4a4f57');
const roadSegs = [];
const roadParts = [], walkParts = [];
const _ro = new THREE.Object3D();
function road(x1, z1, x2, z2, width = 9) {
  const horizontal = z1 === z2;
  roadSegs.push({ x1, z1, x2, z2, w: width, h: horizontal });
  const len = horizontal ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
  _ro.rotation.set(-Math.PI / 2, 0, horizontal ? Math.PI / 2 : 0);
  _ro.position.set((x1 + x2) / 2, 0.03, (z1 + z2) / 2); _ro.updateMatrix();
  const g = new THREE.PlaneGeometry(width, len);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * len / 8);
  g.applyMatrix4(_ro.matrix); roadParts.push(g);
  _ro.position.y = 0.015; _ro.updateMatrix();
  const s = new THREE.PlaneGeometry(width + 3, len); s.applyMatrix4(_ro.matrix); walkParts.push(s);
  mapRects.push({ x: (x1 + x2) / 2, z: (z1 + z2) / 2, w: horizontal ? len : width, d: horizontal ? width : len, color: '#555b63' });
}
// junta todas as ruas (e calçadas) em uma malha só
function finishRoads() {
  const join = (parts, withUv) => {
    const n = parts.reduce((s, g) => s + g.attributes.position.count, 0);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uvs = new Float32Array(n * 2), idx = [];
    let o = 0;
    for (const g of parts) {
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uvs.set(g.attributes.uv.array, o * 2);
      for (const i of g.index.array) idx.push(i + o);
      o += g.attributes.position.count; g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (withUv) geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    return geo;
  };
  const rm = new THREE.Mesh(join(roadParts, true), new THREE.MeshLambertMaterial({ map: roadTex })); rm.receiveShadow = true; scene.add(rm);
  const sm = new THREE.Mesh(join(walkParts, false), mat('#c9c4b8')); sm.receiveShadow = true; scene.add(sm);
}

// Layout (all original):
//  - Praça central em (0,0)
//  - Anel de ruas em volta da praça
//  - Avenidas Norte-Sul e Leste-Oeste
//  - Ruas paralelas em x=±72 e z=±72
road(-30, -26, 30, -26, 9); road(-30, 26, 30, 26, 9);
road(-26, -30, -26, 30, 9); road(26, -30, 26, 30, 9);
road(0, -30, 0, -128, 10); road(0, 30, 0, 132.5, 10);
road(30, 0, 155.5, 0, 10); road(-30, 0, -155.5, 0, 10);
road(-160, -72, 160, -72, 9); road(-160, 72, 160, 72, 9);
road(160, -76.5, 160, 76.5, 9); road(-160, -76.5, -160, 76.5, 9);
road(-72, -144.5, -72, 132.5, 9); road(72, -144.5, 72, 132.5, 9);
road(-164.5, 128, 164.5, 128, 9);
road(76.5, -140, 164.5, -140, 9); road(-76.5, -140, -164.5, -140, 9);
road(160, -135.5, 160, -76.5, 9); road(-160, -135.5, -160, -76.5, 9);
road(160, 76.5, 160, 123.5, 9); road(-160, 76.5, -160, 123.5, 9);
finishRoads();

// ---------------------------------------------------------------------------
// Signs / labels
// ---------------------------------------------------------------------------
function signTexture(text, bg = '#ffffff', fg = '#1d2b3a', icon = '') {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#0003'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
    const str = (icon ? icon + ' ' : '') + text; let fs = 66;
    g.font = `bold ${fs}px Trebuchet MS, sans-serif`;
    while (fs > 20 && g.measureText(str).width > w - 44) { fs -= 2; g.font = `bold ${fs}px Trebuchet MS, sans-serif`; } // diminui a letra para caber na placa
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(str, w / 2, h / 2 + 4);
  });
}
function addSign(text, x, y, z, rotY, width = 8, bg, fg, icon) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 4), new THREE.MeshBasicMaterial({ map: signTexture(text, bg, fg, icon) }));
  m.position.set(x, y, z); m.rotation.y = rotY;
  scene.add(m);
  return m;
}
// Guarda Grandão: policial de blocos bem grande (camisa cinza, cinto e botas laranja, quepe com distintivo)
function makeCop(parent, x, y, z, party = false) {
  const rb = new THREE.Group(); rb.position.set(x, y, z); parent.add(rb);
  const body = new THREE.Group(); body.scale.setScalar(1.45); rb.add(body);
  const SHIRT = '#8d949c', PANTS = '#4a5058', ORANGE = '#e8761e', SKIN = '#f0c39a';
  box(1.5, 1.5, 0.9, SHIRT, 0, 2.0, 0, body);                       // tronco
  box(1.56, 0.22, 0.96, ORANGE, 0, 1.3, 0, body, false);             // cinto laranja
  box(0.26, 0.2, 0.06, '#ffd34a', 0, 1.3, 0.49, body, false);        // fivela
  box(0.34, 0.4, 0.08, '#ffd34a', -0.42, 2.35, 0.47, body, false);   // distintivo
  box(0.06, 0.5, 0.06, '#2a2a2a', -0.42, 2.0, 0.47, body, false);
  box(0.3, 0.18, 0.06, '#c9ced6', 0.4, 2.45, 0.47, body, false);     // bolso
  box(0.24, 0.4, 0.14, '#222', 0.62, 2.35, 0.5, body, false);        // rádio
  box(0.1, 0.3, 0.06, '#ff3030', 0.62, 2.68, 0.5, body, false);
  box(0.12, 0.9, 0.12, '#1d1f24', -0.85, 1.0, 0.2, body, false);     // cassetete
  box(0.3, 0.3, 0.3, '#2a2c30', 0.82, 1.3, 0.15, body, false);       // coldre
  box(1.62, 0.3, 0.96, SHIRT, 0, 2.7, 0, body, false);               // ombros
  for (const sx of [-0.62, 0.62]) box(0.4, 0.06, 0.9, ORANGE, sx, 2.87, 0, body, false); // dragonas
  const head = new THREE.Group(); head.position.set(0, 2.85, 0); body.add(head);
  box(0.95, 0.9, 0.9, SKIN, 0, 0.45, 0, head);
  box(0.8, 0.18, 0.06, '#111', 0, 0.55, 0.46, head, false);          // óculos escuros
  box(0.5, 0.1, 0.05, '#5a3a20', 0, 0.28, 0.46, head, false);        // bigode
  box(0.3, 0.06, 0.05, '#a0503a', 0, 0.16, 0.46, head, false);       // boca séria
  box(1.08, 0.3, 1.02, '#262a33', 0, 0.98, 0, head, false);          // quepe
  box(1.0, 0.1, 0.5, '#1b1e25', 0, 0.86, 0.6, head, false);          // aba
  box(1.1, 0.08, 1.04, ORANGE, 0, 0.86, 0, head, false);             // faixa do quepe
  const siren = box(0.26, 0.24, 0.06, new THREE.MeshLambertMaterial({ color: '#ffd34a', emissive: '#000' }), 0, 1.0, 0.53, head, false); // distintivo do quepe (pisca)
  if (party) { const hat = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.75, 12), mat('#ff4fa0')); hat.position.set(0.25, 1.48, 0); hat.rotation.z = -0.25; head.add(hat); box(0.16, 0.16, 0.16, '#ffd34a', 0.42, 1.85, 0, head, false); }
  const legs = [-0.38, 0.38].map(sx => { const l = new THREE.Group(); l.position.set(sx, 1.2, 0); body.add(l); box(0.62, 1.0, 0.6, PANTS, 0, -0.5, 0, l); box(0.66, 0.28, 0.76, ORANGE, 0, -1.05, 0.06, l, false); return l; });
  const arms = [-1.0, 1.0].map(sx => { const a = new THREE.Group(); a.position.set(sx, 2.7, 0); body.add(a); box(0.5, 1.0, 0.55, SHIRT, 0, -0.45, 0, a); box(0.52, 0.12, 0.57, ORANGE, 0, -0.9, 0, a, false); box(0.44, 0.36, 0.48, SKIN, 0, -1.1, 0, a, false); return a; });
  return { g: rb, head, legs, arms, siren, body };
}
// parede de prisão: blocos de concreto pintados (metade de baixo azul-acinzentada) — textura repetida pelo tamanho da parede
let _blockTex = null;
function prisonWallMat(w, h) {
  if (!_blockTex) _blockTex = canvasTex(256, 256, (c) => {
    c.fillStyle = '#9da6b0'; c.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) for (let k = -1; k < 4; k++) {
      const x = k * 64 + (r % 2) * 32, y = r * 32, low = r >= 4;
      c.fillStyle = low ? (r === 4 ? '#3b4a63' : '#4a5d7a') : '#e4e7eb'; c.fillRect(x + 2, y + 2, 60, 28);
      c.fillStyle = low ? '#5a6f8f' : '#f1f3f5'; c.fillRect(x + 2, y + 2, 60, 5);
      c.fillStyle = low ? '#3a4a62' : '#cfd4da'; c.fillRect(x + 2, y + 26, 60, 4);
      c.fillStyle = '#00000012'; for (let q = 0; q < 5; q++) c.fillRect(x + 6 + ((r * 37 + k * 11 + q * 23) % 50), y + 8 + ((q * 7 + r) % 16), 3, 2);
    }
  });
  const t = _blockTex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, w / 4), Math.max(1, h / 4));
  return new THREE.MeshLambertMaterial({ map: t, emissive: '#1a1c20' });
}
const nearTags = []; // nomes em cima de crianças e pets: somem quando chegam muito perto na 1ª pessoa
function textSprite(text, color = '#fff', size = 1) {
  const tex = canvasTex(256, 64, (g, w, h) => {
    g.font = 'bold 40px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = '#000a'; g.strokeText(text, w / 2, h / 2);
    g.fillStyle = color; g.fillText(text, w / 2, h / 2);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(3.2 * size, 0.8 * size, 1);
  s.renderOrder = 10;
  return s;
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------
const WALL_T = 0.5;
const DOOR_W = 3.4;
const DOOR_H = 3.6;
// facing: direction door faces: 'n' (-z), 's' (+z), 'e' (+x), 'w' (-x)
function building({ name, x, z, w, d, h = 6, wall = '#ddd', trim = '#fff', roof = '#777', facing = 's', sign, signBg, signFg, icon, doorW = DOOR_W, kind = 'public', windows = true, glass = false, mapColor }) {
  const group = new THREE.Group();
  scene.add(group);
  const minX = x - w / 2, maxX = x + w / 2, minZ = z - d / 2, maxZ = z + d / 2;
  const wm = mat(wall);
  // floor
  box(w, 0.1, d, mat('#d8cfc0'), x, 0.05, z, group, false);
  // walls: build 4 walls; the facing wall has a door gap
  const sides = {
    n: { ax: 'x', c: minZ, len: w, mid: x },
    s: { ax: 'x', c: maxZ, len: w, mid: x },
    w: { ax: 'z', c: minX, len: d, mid: z },
    e: { ax: 'z', c: maxX, len: d, mid: z },
  };
  for (const [key, s] of Object.entries(sides)) {
    const segs = key === facing
      ? [[s.mid - s.len / 2, s.mid - doorW / 2], [s.mid + doorW / 2, s.mid + s.len / 2]]
      : [[s.mid - s.len / 2, s.mid + s.len / 2]];
    for (const [a, b] of segs) {
      const L = b - a, m = (a + b) / 2;
      if (s.ax === 'x') {
        box(L, h, WALL_T, wm, m, h / 2, s.c, group);
        addCollider(a, b, s.c - WALL_T / 2 - 0.05, s.c + WALL_T / 2 + 0.05);
      } else {
        box(WALL_T, h, L, wm, s.c, h / 2, m, group);
        addCollider(s.c - WALL_T / 2 - 0.05, s.c + WALL_T / 2 + 0.05, a, b);
      }
    }
    if (key === facing) {
      // lintel above the door
      const lh = h - DOOR_H;
      if (s.ax === 'x') box(doorW, lh, WALL_T, wm, s.mid, DOOR_H + lh / 2, s.c, group);
      else box(WALL_T, lh, doorW, wm, s.c, DOOR_H + lh / 2, s.mid, group);
    }
    // big glass panels (modern style)
    if (glass) {
      const n = Math.floor(s.len / 3.4);
      for (let i = 0; i < n; i++) {
        const p = s.mid - s.len / 2 + (i + 0.5) * (s.len / n);
        if (key === facing && Math.abs(p - s.mid) < doorW / 2 + 1.6) continue;
        const out = (key === 'n' || key === 'w') ? -1 : 1;
        const gh = h - 1.6, gy = 0.6 + gh / 2;
        if (s.ax === 'x') { box(2.9, gh + 0.3, 0.1, '#ffffff', p, gy, s.c + out * (WALL_T / 2 + 0.04), group, false); box(2.6, gh, 0.12, glassMat, p, gy, s.c + out * (WALL_T / 2 + 0.1), group, false); }
        else { box(0.1, gh + 0.3, 2.9, '#ffffff', s.c + out * (WALL_T / 2 + 0.04), gy, p, group, false); box(0.12, gh, 2.6, glassMat, s.c + out * (WALL_T / 2 + 0.1), gy, p, group, false); }
      }
    }
    // windows (decor, outside)
    const out = (key === 'n' || key === 'w') ? -1 : 1;
    // u = posição ao longo da parede, o = distância para fora
    const F = (u, y, o, wa, ha, da, m) => s.ax === 'x' ? box(wa, ha, da, m, u, y, s.c + out * (WALL_T / 2 + o), group, false) : box(da, ha, wa, m, s.c + out * (WALL_T / 2 + o), y, u, group, false);
    const fancyWin = (p, y, ww, wh) => {
      F(p, y, 0.03, ww + 0.34, wh + 0.34, 0.08, mat(trim)); F(p, y, 0.08, ww, wh, 0.12, winMat);
      F(p, y, 0.15, 0.09, wh, 0.05, mat(trim)); F(p, y + wh * 0.2, 0.15, ww, 0.08, 0.05, mat(trim));
      F(p - ww * 0.3, y, 0.15, ww * 0.1, wh * 0.6, 0.02, glintMat); F(p - ww * 0.12, y, 0.15, ww * 0.04, wh * 0.6, 0.02, glintMat);
      F(p, y - wh / 2 - 0.14, 0.14, ww + 0.5, 0.12, 0.32, mat(trim));
    };
    if (windows && !glass) {
      const signW = sign ? Math.min(10, Math.max(w, d) * 0.6) : 0;
      const n = Math.floor(s.len / 6);
      for (let i = 0; i < n; i++) {
        const p = s.mid - s.len / 2 + (i + 0.5) * (s.len / n);
        if (key === facing && Math.abs(p - s.mid) < Math.max(doorW, signW / 2 + 1.5)) continue;
        fancyWin(p, h * 0.62, 2, 1.6);
      }
      // janelões no térreo dos dois lados da porta
      if (key === facing) for (const sd of [-1, 1]) {
        const p = s.mid + sd * (doorW / 2 + 1.9);
        if (Math.abs(p - s.mid) + 1.6 < s.len / 2) fancyWin(p, 1.75, 2.4, 2.0);
      }
    }
    if (key === facing) {
      // moldura da porta, toldo e vasos de planta
      const tm = mat(trim);
      F(s.mid - doorW / 2 - 0.12, DOOR_H / 2, 0.05, 0.24, DOOR_H, 0.14, tm); F(s.mid + doorW / 2 + 0.12, DOOR_H / 2, 0.05, 0.24, DOOR_H, 0.14, tm);
      F(s.mid, DOOR_H + 0.12, 0.05, doorW + 0.48, 0.24, 0.14, tm);
      F(s.mid, DOOR_H + 0.3, 0.8, doorW + 1.4, 0.16, 1.6, mat(roof));
      F(s.mid, DOOR_H + 0.18, 1.55, doorW + 1.4, 0.12, 0.1, tm);
      for (const sd of [-1, 1]) {
        const p = s.mid + sd * (doorW / 2 + 0.75);
        F(p, 0.35, 0.45, 0.6, 0.7, 0.6, mat('#e8e4dc')); F(p, 1.0, 0.45, 0.62, 0.7, 0.62, mat('#3fae45')); F(p, 1.5, 0.45, 0.4, 0.4, 0.4, mat('#4cc456'));
        const cx = s.ax === 'x' ? p : s.c + out * (WALL_T / 2 + 0.45), cz = s.ax === 'x' ? s.c + out * (WALL_T / 2 + 0.45) : p;
        circleColliders.push({ x: cx, z: cz, r: 0.4 });
      }
    }
    // base de pedra
    for (const [a, b2] of key === facing ? [[s.mid - s.len / 2 - 0.05, s.mid - doorW / 2 - 0.24], [s.mid + doorW / 2 + 0.24, s.mid + s.len / 2 + 0.05]] : [[s.mid - s.len / 2 - 0.05, s.mid + s.len / 2 + 0.05]]) F((a + b2) / 2, 0.23, 0.02, b2 - a, 0.45, 0.06, plinthMat);
  }
  // trim stripe
  box(w + 0.3, 0.4, 0.4, mat(trim), x, h - 0.2, minZ, group, false);
  box(w + 0.3, 0.4, 0.4, mat(trim), x, h - 0.2, maxZ, group, false);
  box(0.4, 0.4, d + 0.3, mat(trim), minX, h - 0.2, z, group, false);
  box(0.4, 0.4, d + 0.3, mat(trim), maxX, h - 0.2, z, group, false);
  // roof (hidden when player is inside)
  const roofMesh = box(w + 0.8, 0.5, d + 0.8, mat(roof), x, h + 0.25, z, group);
  roofMesh.userData.noBatch = true;
  // door position
  const door = { x, z };
  let signRot = 0, sx = x, sz = z;
  if (facing === 's') { door.z = maxZ + 1.5; sz = maxZ + 0.32; signRot = 0; }
  if (facing === 'n') { door.z = minZ - 1.5; sz = minZ - 0.32; signRot = Math.PI; }
  if (facing === 'e') { door.x = maxX + 1.5; sx = maxX + 0.32; signRot = Math.PI / 2; }
  if (facing === 'w') { door.x = minX - 1.5; sx = minX - 0.32; signRot = -Math.PI / 2; }
  if (sign) addSign(sign, sx, Math.min(h - 1.1, DOOR_H + 1.2), sz, signRot, Math.min(10, Math.max(w, d) * 0.6), signBg, signFg, icon);
  const b = { name, kind, inner: { minX: minX + 0.3, maxX: maxX - 0.3, minZ: minZ + 0.3, maxZ: maxZ - 0.3 }, roof: roofMesh, door, group, h };
  buildings.push(b);
  mapRects.push({ x, z, w, d, color: mapColor || wall });
  return b;
}

// ---- Praça central -------------------------------------------------------
{
  const tiles = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#e8dcc4'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9c9aa'; g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2);
  });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.repeat.set(22, 22);
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(43, 43), new THREE.MeshLambertMaterial({ map: tiles }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.04; plaza.receiveShadow = true;
  scene.add(plaza);
  mapRects.push({ x: 0, z: 0, w: 43, d: 43, color: '#e8dcc4' });
  // fountain
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.4, 1, 24), mat('#b9b2a6'));
  basin.position.y = 0.5; basin.castShadow = basin.receiveShadow = true; scene.add(basin);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 0.2, 24), new THREE.MeshLambertMaterial({ color: '#4fb4ff', emissive: '#0a3a66' }));
  water.position.y = 0.95; scene.add(water);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 3, 12), mat('#b9b2a6'));
  pillar.position.y = 1.5; pillar.castShadow = true; scene.add(pillar);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.2, 0.5, 16), mat('#b9b2a6'));
  top.position.y = 3; scene.add(top);
  circleColliders.push({ x: 0, z: 0, r: 5.4 });
  places.praca = { x: 0, z: 9, label: 'Praça', icon: '⛲' };
  // benches + planters
  const benchPos = [[-12, -8], [12, -8], [-12, 8], [12, 8], [-8, -14], [8, 14], [-8, 14], [8, -14]];
  for (const [bx, bz] of benchPos) {
    const horiz = Math.abs(bz) > Math.abs(bx);
    box(horiz ? 3 : 1, 0.25, horiz ? 1 : 3, '#a0642c', bx, 0.6, bz);
    box(horiz ? 3 : 0.2, 0.8, horiz ? 0.2 : 3, '#a0642c', bx + (horiz ? 0 : Math.sign(bx) * 0.45), 1.0, bz + (horiz ? Math.sign(bz) * 0.45 : 0));
  }
  for (const [px, pz] of [[-16, -16], [16, -16], [-16, 16], [16, 16]]) {
    box(3, 0.8, 3, '#8a8378', px, 0.4, pz);
    tree(px, pz, 0.9, 0.8);
    addCollider(px - 1.5, px + 1.5, pz - 1.5, pz + 1.5);
  }
  for (const [lx, lz] of [[-20, -20], [20, -20], [-20, 20], [20, 20], [0, -20], [0, 20], [-20, 0], [20, 0]]) lamp(lx, lz);
}

// ---- Trees / lamps -------------------------------------------------------
function tree(x, z, s = 1, yOff = 0) {
  box(0.7 * s, 2.4 * s, 0.7 * s, '#7a4b25', x, yOff + 1.2 * s, z);
  box(3 * s, 2.2 * s, 3 * s, '#2f9a3a', x, yOff + 3.3 * s, z);
  box(2.2 * s, 1.4 * s, 2.2 * s, '#3fb34a', x, yOff + 4.9 * s, z);
  // side puffs for a rounder look
  box(1.3 * s, 1.3 * s, 1.3 * s, '#3fb34a', x + 1.3 * s, yOff + 3.0 * s, z + 0.6 * s);
  box(1.3 * s, 1.3 * s, 1.3 * s, '#2f9a3a', x - 1.2 * s, yOff + 3.4 * s, z - 0.7 * s);
}
function pine(x, z, s = 1, yOff = 0) {
  box(0.6 * s, 2 * s, 0.6 * s, '#6a3f20', x, yOff + 1 * s, z);
  const g = ['#1f6f34', '#2a8a3e', '#36a04a'];
  cone(2.4 * s, 3.2 * s, g[0], x, yOff + 1.6 * s, z);
  cone(1.9 * s, 3.0 * s, g[1], x, yOff + 3.4 * s, z);
  cone(1.3 * s, 2.6 * s, g[2], x, yOff + 5.0 * s, z);
}
function solidTree(x, z, s = 1) { tree(x, z, s); circleColliders.push({ x, z, r: 0.6 * s }); }
function solidPine(x, z, s = 1) { pine(x, z, s); circleColliders.push({ x, z, r: 0.5 * s }); }
function lamp(x, z) {
  box(0.25, 5, 0.25, '#333a44', x, 2.5, z);
  const bulb = new THREE.Mesh(boxGeo, lampMat);
  bulb.scale.set(0.8, 0.5, 0.8); bulb.position.set(x, 5.2, z); scene.add(bulb);
  lamps.push(bulb);
  circleColliders.push({ x, z, r: 0.3 });
}
const plazaLights = [];
for (const [x, z] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
  const l = new THREE.PointLight('#ffd98a', 0, 30, 1.2);
  l.position.set(x, 5, z); scene.add(l); plazaLights.push(l);
}

// ---- Prédios principais em volta da praça -------------------------------
// ---- Delegacia: 2 andares, recepção, celas com duto de fuga, quadra de basquete e heliponto ----
const POL = { X0: 37, X1: 66, Z0: -64, Z1: -34, H: 10, F2: 5.2, CEIL: 4.3, MX: 50.2, DUCT_X: 58.5, plats: [], cells: [], hoops: [], lights: [], score: 0 };
{
  const { X0, X1, Z0, Z1, H, F2, CEIL, MX } = POL;
  const T = 0.25; // cada parede tem duas camadas: azul por fora e clarinha por dentro
  const outM = mat('#2f4f8f'), inM = mat('#e9edf3'), trimM = mat('#ffffff'), darkM = mat('#1f2f55'), barM = mat('#5a606b');
  const glassP = new THREE.MeshLambertMaterial({ color: '#d4ecff', transparent: true, opacity: 0.22, depthWrite: false });
  const colY = (minX, maxX, minZ, maxZ, minY, maxY) => colliders.push({ minX, maxX, minZ, maxZ, minY, maxY });
  const upper = new THREE.Group(); upper.userData.noBatch = true; scene.add(upper); POL.upper = upper;
  const roofG = new THREE.Group(); roofG.userData.noBatch = true; scene.add(roofG);
  // parede com buracos: janelas de vidro de verdade (dá para ver lá fora) e portas
  function pWall(ax, c, out, a0, a1, holes) {
    const B = (u0, u1, v0, v1, m, cc, th, sh = false) => {
      if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return null;
      const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
      return ax === 'x' ? box(u1 - u0, v1 - v0, th, m, u, v, cc, scene, sh) : box(th, v1 - v0, u1 - u0, m, cc, v, u, scene, sh);
    };
    for (const [m, cc] of [[outM, c + out * T / 2], [inM, c - out * T / 2]]) {
      let cur = a0;
      const sh = m === outM;
      for (const h of holes) {
        B(cur, h.u0, 0, H, m, cc, T, sh);
        let vv = 0;
        for (const [v0, v1] of h.v) { B(h.u0, h.u1, vv, v0, m, cc, T, sh); vv = v1; }
        B(h.u0, h.u1, vv, H, m, cc, T, sh);
        cur = h.u1;
      }
      B(cur, a1, 0, H, m, cc, T, sh);
    }
    const th = 2 * T + 0.08, fr = 0.12;
    for (const h of holes) for (const [v0, v1, bars] of h.v) {
      if (h.door) continue;
      B(h.u0, h.u1, v0, v1, glassP, c, 0.06);
      B(h.u0 - 0.08, h.u1 + 0.08, v0 - 0.06, v0 + fr, trimM, c + out * 0.12, th + 0.24); // peitoril
      B(h.u0, h.u1, v1 - fr, v1, trimM, c, th);
      B(h.u0, h.u0 + fr, v0, v1, trimM, c, th); B(h.u1 - fr, h.u1, v0, v1, trimM, c, th);
      if (bars) for (let u = h.u0 + 0.26; u < h.u1 - 0.12; u += 0.26) B(u - 0.035, u + 0.035, v0, v1, barM, c - out * 0.18, 0.07);
      else if (h.u1 - h.u0 > 2) B((h.u0 + h.u1) / 2 - 0.05, (h.u0 + h.u1) / 2 + 0.05, v0, v1, trimM, c, th);
    }
  }
  const lw = [[1.2, 4.0], [6.2, 9.0]], uw = [[6.4, 8.6]], gw = [[1.2, 3.6], [6.4, 8.6]];
  // oeste (frente, com a porta principal)
  pWall('z', X0, -1, Z0, Z1, [
    { u0: -61.5, u1: -58.5, v: lw }, { u0: -56.5, u1: -53.5, v: lw }, { u0: -50.7, u1: -47.3, v: [[0, 3.6]], door: true },
    { u0: -44.5, u1: -41.5, v: lw }, { u0: -39.5, u1: -36.5, v: lw }]);
  // norte (o duto de ventilação sai por aqui)
  pWall('x', Z0, -1, X0, X1, [
    { u0: 39.5, u1: 42.5, v: lw }, { u0: 45, u1: 48, v: lw }, { u0: 52, u1: 55, v: [[1.4, 3.4], [6.4, 8.6]] },
    { u0: POL.DUCT_X - 0.45, u1: POL.DUCT_X + 0.45, v: [[4.4, 5.0]], door: true },
    { u0: 61.6, u1: 64.6, v: [[2.4, 3.6, true], [6.4, 8.6]] }]);
  // leste (janelinhas com grade nas celas)
  pWall('z', X1, 1, Z0, Z1, [
    { u0: -62.1, u1: -60.5, v: [[2.4, 3.6, true], [6.4, 8.6]] }, { u0: -57.2, u1: -55.6, v: [[2.4, 3.6, true], [6.4, 8.6]] },
    { u0: -52.3, u1: -50.7, v: [[2.4, 3.6, true], [6.4, 8.6]] }, { u0: -46, u1: -43, v: gw }, { u0: -40, u1: -37, v: gw }]);
  // sul (porta dos fundos para a quadra)
  pWall('x', Z1, 1, X0, X1, [
    { u0: 40, u1: 43, v: [[6.2, 9.0]] }, { u0: 45, u1: 48, v: [[6.2, 9.0]] }, { u0: 52, u1: 55, v: gw },
    { u0: 56.3, u1: 59.7, v: [[0, 3.6]], door: true }, { u0: 61.5, u1: 64.5, v: gw }]);
  for (const c of [[X0 - 0.25, X0 + 0.25, Z0 - 0.25, -50.7], [X0 - 0.25, X0 + 0.25, -47.3, Z1 + 0.25], [X1 - 0.25, X1 + 0.25, Z0 - 0.25, Z1 + 0.25],
    [X0 - 0.25, X1 + 0.25, Z0 - 0.25, Z0 + 0.25], [X0 - 0.25, 56.3, Z1 - 0.25, Z1 + 0.25], [59.7, X1 + 0.25, Z1 - 0.25, Z1 + 0.25]]) colY(c[0], c[1], c[2], c[3], undefined, H);
  // faixas brancas, rodapé escuro e cornija
  const W = X1 - X0, D = Z1 - Z0, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
  for (const [y, hh, m, o] of [[5.2, 0.4, trimM, 0.12], [0.22, 0.45, darkM, 0.06], [H - 0.15, 0.3, trimM, 0.18]]) {
    box(W + 0.5 + 2 * o, hh, 0.1, m, cx, y, Z0 - 0.25 - o, scene, false);
    box(0.1, hh, D + 0.5, m, X1 + 0.25 + o, y, cz, scene, false);
    if (y > 1) { box(0.1, hh, D + 0.5, m, X0 - 0.25 - o, y, cz, scene, false); box(W + 0.5 + 2 * o, hh, 0.1, m, cx, y, Z1 + 0.25 + o, scene, false); continue; }
    for (const [a, b2] of [[Z0 - 0.25, -50.9], [-47.1, Z1 + 0.25]]) box(0.1, hh, b2 - a, m, X0 - 0.25 - o, y, (a + b2) / 2, scene, false);
    for (const [a, b2] of [[X0 - 0.25, 56.1], [59.9, X1 + 0.25]]) box(b2 - a, hh, 0.1, m, (a + b2) / 2, y, Z1 + 0.25 + o, scene, false);
  }
  // pisos: lajotas no térreo
  const tiles = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#e4e7ec'; g.fillRect(0, 0, w, h); g.fillStyle = '#cfd5de'; g.fillRect(0, 0, w / 2, h / 2); g.fillRect(w / 2, h / 2, w / 2, h / 2); g.strokeStyle = '#b8c0cc'; g.strokeRect(0, 0, w, h); });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.repeat.set(14, 15);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.5, D - 0.5), new THREE.MeshLambertMaterial({ map: tiles }));
  fl.rotation.x = -Math.PI / 2; fl.position.set(cx, 0.03, cz); fl.receiveShadow = true; scene.add(fl);
  // brasão no chão da recepção
  const emb = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshLambertMaterial({ transparent: true, map: canvasTex(128, 128, (g) => {
    g.fillStyle = '#1f3f8f'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.strokeStyle = '#ffd34a'; g.lineWidth = 6; g.stroke();
    g.fillStyle = '#ffd34a'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 18 : 40; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.fillText('VILA GABI', 64, 112);
  }) }));
  emb.rotation.x = -Math.PI / 2; emb.rotation.z = -Math.PI / 2; emb.position.set(41.5, 0.04, -49); scene.add(emb);

  // ---- entrada: marquise, colunas, escadinha, bandeiras e luzes de sirene
  box(3.4, 0.3, 7.6, trimM, X0 - 1.7, 4.05, -49); box(3.5, 0.12, 7.7, darkM, X0 - 1.7, 3.85, -49, scene, false);
  for (const z of [-52.4, -45.6]) { box(0.45, 3.9, 0.45, trimM, X0 - 3.0, 1.95, z); circleColliders.push({ x: X0 - 3.0, z, r: 0.35 }); }
  box(2.4, 0.16, 7.6, '#c9ccd2', X0 - 1.2, 0.08, -49, scene, false);
  for (const [z, c] of [[-46.2, '#2a62ff'], [-51.8, '#ff3030']]) {
    const lm = new THREE.MeshLambertMaterial({ color: c, emissive: '#000' });
    const l = new THREE.Mesh(boxGeo, lm); l.scale.set(0.5, 0.3, 0.7); l.position.set(X0 - 3.0, 4.35, z); l.userData.noBatch = true; scene.add(l);
    POL.lights.push({ m: lm, c, ph: z < -49 ? 0 : 1 });
  }
  for (const [z, c1, c2] of [[-55.5, '#1f3f8f', '#ffffff'], [-42.5, '#3fb34a', '#ffd34a']]) {
    box(0.15, 7, 0.15, '#d9d9d9', 33.2, 3.5, z); box(0.06, 1.1, 1.8, c1, 33.2, 6.35, z + 0.95, scene, false); box(0.07, 0.4, 1.8, c2, 33.2, 6.35, z + 0.95, scene, false);
    circleColliders.push({ x: 33.2, z, r: 0.2 });
  }
  const sg = addSign('DELEGACIA', X0 - 0.32, 4.95, -49, -Math.PI / 2, 7, '#1f3f8f', '#fff', '🚓');

  // ---- recepção (balcão, computadores, cadeiras de espera, mural de procurados)
  box(1.0, 1.1, 8, darkM, 45, 0.55, -49); box(1.4, 0.1, 8.4, '#d9c7a5', 45, 1.15, -49);
  box(0.06, 0.5, 6.5, '#ffd34a', 44.48, 0.6, -49, scene, false);
  addCollider(44.3, 45.7, -53.2, -44.8);
  for (const z of [-51, -47]) {
    box(0.1, 0.55, 0.8, '#1d1d24', 45.35, 1.6, z); box(0.04, 0.45, 0.7, '#59b4ff', 45.42, 1.62, z, scene, false); box(0.3, 0.12, 0.3, '#333', 45.3, 1.26, z, scene, false);
    box(0.7, 0.12, 0.7, '#222', 46.6, 0.75, z); box(0.12, 0.8, 0.7, '#222', 47.0, 1.2, z); box(0.12, 0.7, 0.12, '#444', 46.6, 0.35, z, scene, false);
  }
  box(0.25, 0.12, 0.25, '#ffd34a', 44.9, 1.27, -49.8, scene, false); // campainha
  { const rs = addSign('RECEPÇÃO', 45, 3.7, -49, -Math.PI / 2, 4, '#ffffff', '#1f3f8f', '🛎️'); rs.material.side = THREE.DoubleSide; }
  for (let i = 0; i < 5; i++) {
    const x = 38.6 + i * 1.1;
    box(0.95, 0.12, 0.8, '#2a62ff', x, 0.55, -63.1); box(0.95, 0.8, 0.12, '#2a62ff', x, 1.0, -63.5); box(0.08, 0.5, 0.6, '#555', x, 0.25, -63.1, scene, false);
  }
  addCollider(38, 44.1, -63.75, -62.65);
  for (const [x, z] of [[38, -38.2], [49.3, -63], [38, -59.5 + 0.5]]) { box(0.8, 0.8, 0.8, '#e8e4dc', x, 0.4, z); box(0.9, 1.1, 0.9, '#3fae45', x, 1.35, z); box(0.6, 0.6, 0.6, '#4cc456', x, 2.1, z); circleColliders.push({ x, z, r: 0.5 }); }
  box(0.6, 1.2, 0.6, '#dfe6ee', 47.5, 0.6, -63.2); box(0.45, 0.6, 0.45, '#7fd0ff', 47.5, 1.5, -63.2); addCollider(47.2, 47.8, -63.75, -62.9); // bebedouro
  // mural "procurados" na parede da carceragem
  box(0.08, 1.6, 3, '#b98a52', 50.0, 2.3, -60.5);
  const wanted = canvasTex(128, 64, (g) => { g.fillStyle = '#f3e7c9'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#7a3b14'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.fillText('PROCURADO', 64, 15); g.fillStyle = '#5bb04a'; g.fillRect(44, 20, 40, 30); g.fillStyle = '#e33'; g.fillRect(52, 30, 8, 6); g.fillRect(68, 30, 8, 6); g.fillStyle = '#7a3b14'; g.font = '10px sans-serif'; g.fillText('ZUMBI • 10 🪙', 64, 60); });
  for (const z of [-61.4, -59.6]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), new THREE.MeshLambertMaterial({ map: wanted })); p.rotation.y = -Math.PI / 2; p.position.set(49.94, 2.4, z); scene.add(p); }

  // ---- parede da carceragem / copa (térreo, embaixo do mezanino)
  const part = (z0, z1) => { box(0.3, CEIL, z1 - z0, inM, MX, CEIL / 2, (z0 + z1) / 2); addCollider(MX - 0.15, MX + 0.15, z0, z1); };
  part(Z0 + 0.25, -57.5); part(-54.5, -44.5); part(-41.5, -37.0);
  for (const [z0, z1] of [[-57.5, -54.5], [-44.5, -41.5]]) box(0.3, CEIL - 3.4, z1 - z0, inM, MX, 3.4 + (CEIL - 3.4) / 2, (z0 + z1) / 2);
  { const cs = addSign('CELAS', MX - 0.17, 3.85, -56, -Math.PI / 2, 2.2, '#1f3f8f', '#fff', '🔒'); cs.scale.set(1, 1, 1); }
  addSign('COPA', MX - 0.17, 3.85, -43, -Math.PI / 2, 2.2, '#ff8a2a', '#fff', '☕');
  box(X1 - 0.25 - MX, CEIL, 0.25, inM, (MX + X1 - 0.25) / 2, CEIL / 2, -49.05); addCollider(MX, X1, -49.2, -48.9);

  // ---- celas: grades, portas que trancam por dentro, beliche e o duto no teto
  const cellZ = [[-63.75, -58.85], [-58.85, -53.95], [-53.95, -49.2]];
  const BX = 60.5;
  const bars = (z0, z1, par = scene, x = BX) => { for (let z = z0 + 0.15; z < z1 - 0.05; z += 0.3) box(0.08, CEIL - 0.1, 0.08, barM, x, (CEIL - 0.1) / 2, z, par, false); box(0.14, 0.14, z1 - z0, barM, x, 0.1, (z0 + z1) / 2, par, false); box(0.14, 0.14, z1 - z0, barM, x, 2.3, (z0 + z1) / 2, par, false); box(0.14, 0.14, z1 - z0, barM, x, CEIL - 0.1, (z0 + z1) / 2, par, false); };
  let prevZ = Z0 + 0.25;
  cellZ.forEach(([z0, z1], i) => {
    const zc = (z0 + z1) / 2;
    bars(prevZ, zc - 0.85); colY(BX - 0.15, BX + 0.15, prevZ, zc - 0.85, undefined, CEIL);
    prevZ = zc + 0.85;
    if (i < 2) { box(X1 - 0.25 - BX, CEIL, 0.25, inM, (BX + X1 - 0.25) / 2, CEIL / 2, z1); addCollider(BX, X1, z1 - 0.13, z1 + 0.13); }
    const door = new THREE.Group(); door.userData.noBatch = true; scene.add(door);
    bars(zc - 0.85, zc + 0.85, door, BX - 0.14);
    box(0.1, 0.5, 0.25, '#2f2f36', BX - 0.22, 1.25, zc - 0.7, door, false);
    const dc = { minX: BX - 0.25, maxX: BX + 0.15, minZ: zc - 0.85, maxZ: zc + 0.85, off: true, maxY: CEIL };
    colliders.push(dc);
    // beliche, privada e pia
    const bm = '#7a8696';
    for (const [x, zz] of [[64.35, z0 + 0.35], [65.6, z0 + 0.35], [64.35, z0 + 2.45], [65.6, z0 + 2.45]]) box(0.12, 2.6, 0.12, bm, x, 1.3, zz, scene, false);
    for (const y of [0.2, 1.78]) { box(1.4, 0.12, 2.2, bm, 64.98, y, z0 + 1.4); box(1.25, 0.16, 2.0, '#e8eef6', 64.98, y + 0.14, z0 + 1.4, scene, false); box(1.0, 0.14, 0.45, '#ffffff', 64.98, y + 0.28, z0 + 0.65, scene, false); }
    POL.plats.push({ minX: 64.25, maxX: 65.75, minZ: z0 + 0.25, maxZ: z0 + 2.55, top: 0.45 }, { minX: 64.25, maxX: 65.75, minZ: z0 + 0.25, maxZ: z0 + 2.55, top: 2.08 });
    box(0.6, 0.45, 0.65, '#ffffff', 65.3, 0.22, z1 - 0.8); box(0.25, 0.6, 0.65, '#ffffff', 65.62, 0.6, z1 - 0.8, scene, false); circleColliders.push({ x: 65.3, z: z1 - 0.8, r: 0.35 });
    box(0.5, 0.15, 0.5, '#d9dee6', 65.5, 1.0, z1 - 1.8, scene, false);
    // grade do duto no teto da cela
    const vx = 62.4, vz = zc + 0.9;
    const vent = new THREE.Group(); vent.position.set(vx, CEIL - 0.03, vz); vent.userData.noBatch = true; vent.userData.keep = true; upper.add(vent);
    box(1.1, 0.06, 1.1, '#6d757f', 0, 0, 0, vent, false); for (let k = -2; k <= 2; k++) box(1.0, 0.07, 0.07, '#2c3138', 0, -0.03, k * 0.2, vent, false);
    mergeChildren(door); mergeChildren(vent);
    POL.cells.push({ i, z0, z1, zc, door, dc, locked: false, k: 0, vx, vz, vent, x0: BX + 0.15, x1: X1 - 0.25 });
  });
  bars(prevZ, -49.2); colY(BX - 0.15, BX + 0.15, prevZ, -49.2, undefined, CEIL);
  addSign('CADEIA', BX - 0.3, 3.75, -56.4, -Math.PI / 2, 2.4, '#222', '#ffd34a', '⛓️');

  // ---- copa: mesa com rosquinhas, café, geladeira, sofá e TV
  box(2.4, 0.12, 1.3, '#d9c7a5', 56, 1.0, -42); box(0.12, 1.0, 0.12, '#666', 55, 0.5, -42, scene, false); box(0.12, 1.0, 0.12, '#666', 57, 0.5, -42, scene, false); addCollider(54.8, 57.2, -42.65, -41.35);
  box(0.9, 0.2, 0.6, '#ffffff', 55.7, 1.16, -42); for (let k = 0; k < 4; k++) box(0.22, 0.1, 0.22, ['#ff8ad0', '#c27a3a', '#ff8ad0', '#ffd34a'][k], 55.4 + (k % 2) * 0.32, 1.31, -42.15 + (k > 1 ? 0.3 : 0), scene, false);
  box(0.16, 0.2, 0.16, '#ffffff', 56.8, 1.16, -41.8, scene, false);
  for (const [x, z] of [[54.4, -42], [57.6, -42], [56, -43.2], [56, -40.8]]) { box(0.55, 0.12, 0.55, '#ff8a2a', x, 0.7, z); box(0.1, 0.7, 0.1, '#666', x, 0.35, z, scene, false); }
  POL.donut = { x: 56, z: -42 };
  box(4.6, 1.0, 0.7, '#cfd5de', 63.3, 0.5, -48.5); box(4.7, 0.08, 0.8, '#3a3f48', 63.3, 1.04, -48.5); addCollider(61, 65.75, -48.9, -48.1);
  box(0.6, 0.7, 0.5, '#2f2f36', 64.8, 1.43, -48.6); box(0.3, 0.12, 0.2, '#ff3030', 64.8, 1.6, -48.33, scene, false); box(0.8, 0.45, 0.5, '#e9edf3', 62.6, 1.3, -48.6);
  box(1.0, 2.2, 0.8, '#f4f6f8', 51.3, 1.1, -48.4); box(0.06, 1.0, 0.06, '#999', 51.75, 1.4, -47.98, scene, false); addCollider(50.8, 51.8, -48.85, -47.95);
  box(3.2, 0.5, 1.0, '#3b6bd0', 53.6, 0.45, -35.0); box(3.2, 0.8, 0.3, '#3b6bd0', 53.6, 1.0, -34.55); addCollider(52, 55.2, -35.5, -34.25);
  box(0.12, 1.0, 1.7, '#111', 65.65, 2.2, -41.5); box(0.04, 0.85, 1.55, '#2a6ad6', 65.58, 2.2, -41.5, scene, false);

  // ---- escada até o 2º andar (encostada na parede sul)
  const NST = 13, SX = 38.5, SW = (MX - SX) / NST, SZ0 = -37.0, SZ1 = Z1 - 0.25;
  for (let i = 1; i <= NST; i++) {
    const x0 = SX + (i - 1) * SW, top = F2 * i / NST;
    box(SW, top, SZ1 - SZ0, i % 2 ? '#c4cad3' : '#b5bcc6', x0 + SW / 2, top / 2, (SZ0 + SZ1) / 2);
    box(SW, 0.06, SZ1 - SZ0 + 0.04, '#ffd34a', x0 + SW / 2, top + 0.01, (SZ0 + SZ1) / 2, scene, false);
    POL.plats.push({ minX: x0, maxX: x0 + SW + 0.02, minZ: SZ0, maxZ: SZ1, top });
  }
  colY(SX + 2 * SW, MX, SZ0 - 0.12, SZ1, undefined, 0.7); // não dá para atravessar a escada por baixo
  { // corrimão inclinado
    const len = Math.hypot(MX - SX, F2), rail = box(len, 0.1, 0.1, trimM, (SX + MX) / 2, F2 / 2 + 1.0, SZ0 + 0.02, scene, false);
    rail.rotation.z = Math.atan2(F2, MX - SX);
    for (let i = 2; i <= NST; i += 2) box(0.08, 1.0, 0.08, trimM, SX + (i - 0.5) * SW, F2 * i / NST + 0.5, SZ0 + 0.02, scene, false);
  }

  // ---- 2º andar (mezanino): laje, teto da carceragem, guarda-corpo de vidro
  const ceilM = new THREE.MeshLambertMaterial({ color: '#f4f4f0', emissive: '#7a7a76' });
  box(X1 - 0.25 - MX, 0.1, D - 0.5, ceilM, (MX + X1 - 0.25) / 2, CEIL + 0.05, cz, upper, false);
  box(X1 - 0.25 - MX, 0.2, D - 0.5, '#b49a74', (MX + X1 - 0.25) / 2, F2 - 0.1, cz, upper);
  box(0.3, F2 - CEIL, D - 0.5, trimM, MX + 0.05, (F2 + CEIL) / 2, cz, upper, false);
  POL.plats.push({ minX: MX - 0.05, maxX: X1 - 0.25, minZ: Z0 + 0.25, maxZ: Z1 - 0.25, top: F2 });
  box(0.12, 0.1, -37.3 - Z0 - 0.25, trimM, MX + 0.05, F2 + 1.05, (Z0 + 0.25 - 37.3) / 2, upper, false);
  for (let z = Z0 + 0.4; z < -37.2; z += 1.6) box(0.1, 1.05, 0.1, trimM, MX + 0.05, F2 + 0.52, z, upper, false);
  box(0.05, 0.9, -37.3 - Z0 - 0.25, glassP, MX + 0.05, F2 + 0.5, (Z0 + 0.25 - 37.3) / 2, upper, false);
  colY(MX - 0.3, MX + 0.2, Z0, -37.3, 4.5, 8);
  // mesas de trabalho com computador
  const desk = (x, z, rot) => {
    box(2.0, 0.1, 1.0, '#d9c7a5', x, F2 + 0.8, z, upper); box(1.9, 0.75, 0.08, '#8a6a46', x, F2 + 0.4, z + (rot ? -0.42 : 0.42), upper, false);
    box(0.7, 0.45, 0.06, '#1d1d24', x, F2 + 1.15, z + (rot ? 0.25 : -0.25), upper); box(0.62, 0.36, 0.03, '#59b4ff', x, F2 + 1.16, z + (rot ? 0.21 : -0.21), upper, false);
    box(0.6, 0.1, 0.6, '#222', x, F2 + 0.55, z + (rot ? -0.95 : 0.95), upper); box(0.6, 0.6, 0.1, '#222', x, F2 + 0.9, z + (rot ? -1.25 : 1.25), upper, false);
    colY(x - 1.0, x + 1.0, z - 0.5, z + 0.5, 4.5, 7);
  };
  desk(53.5, -60.5, false); desk(53.5, -55.5, true); desk(57.2, -60.5, false); desk(57.2, -55.5, true);
  // mesa de reunião com mapa da cidade
  box(3.6, 0.1, 2.0, '#8a6a46', 55.5, F2 + 0.8, -45, upper); box(3.4, 0.75, 1.8, '#6a4e30', 55.5, F2 + 0.4, -45, upper, false); colY(53.7, 57.3, -46, -44, 4.5, 7);
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.6), new THREE.MeshLambertMaterial({ map: canvasTex(96, 52, (g) => { g.fillStyle = '#7cc46a'; g.fillRect(0, 0, 96, 52); g.fillStyle = '#555'; g.fillRect(0, 24, 96, 4); g.fillRect(46, 0, 4, 52); g.fillStyle = '#4fb4ff'; g.beginPath(); g.arc(20, 40, 8, 0, 7); g.fill(); g.fillStyle = '#e33'; g.fillRect(64, 8, 6, 6); }) })); m.rotation.x = -Math.PI / 2; m.position.set(55.5, F2 + 0.86, -45); upper.add(m); }
  for (const [x, z] of [[53.2, -45], [57.8, -45], [55.5, -46.5], [55.5, -43.5]]) box(0.6, 0.6, 0.6, '#2a62ff', x, F2 + 0.3, z, upper);
  // sala do chefe (com janela) e armários
  const cw = (minX, maxX, minZ, maxZ) => { box(maxX - minX, H - F2, maxZ - minZ, inM, (minX + maxX) / 2, F2 + (H - F2) / 2, (minZ + maxZ) / 2, upper); colY(minX, maxX, minZ, maxZ, 4.5, H); };
  cw(59.35, 59.65, Z0 + 0.25, -58.6); cw(59.35, 59.65, -56.6, -55); cw(59.35, X1 - 0.25, -55.15, -54.85);
  box(0.3, H - F2 - 3.4, 2, inM, 59.5, F2 + 3.4 + (H - F2 - 3.4) / 2, -57.6, upper);
  box(2.4, 0.12, 1.2, '#6a4020', 62.8, F2 + 0.85, -60, upper); box(2.3, 0.8, 1.1, '#4a2c14', 62.8, F2 + 0.42, -60, upper, false); colY(61.6, 64, -60.6, -59.4, 4.5, 7);
  box(0.6, 0.15, 0.2, '#ffd34a', 62.8, F2 + 0.98, -59.5, upper, false);
  box(0.8, 0.12, 0.8, '#7a1a1a', 62.8, F2 + 0.55, -61.3, upper); box(0.8, 1.2, 0.15, '#7a1a1a', 62.8, F2 + 1.1, -61.7, upper, false);
  box(0.1, 3, 0.1, '#ccc', 65.2, F2 + 1.5, -63.2, upper, false); box(0.04, 0.8, 1.3, '#1f3f8f', 65.2, F2 + 2.5, -62.5, upper, false);
  box(0.9, 1.1, 0.9, '#3a3f48', 60.3, F2 + 0.55, -63.2, upper); box(0.05, 0.3, 0.3, '#ffd34a', 60.3, F2 + 0.7, -62.72, upper, false); colY(59.8, 60.8, -63.75, -62.7, 4.5, 7);
  { const s = addSign('CHEFE', 59.33, F2 + 3.0, -57.6, -Math.PI / 2, 1.8, '#1f3f8f', '#ffd34a', '⭐'); upper.add(s); }
  for (let k = 0; k < 6; k++) { const x = 60.3 + k * 0.9; box(0.85, 2.0, 0.6, k % 2 ? '#5e7fb8' : '#4a6aa3', x, F2 + 1.0, -54.4, upper); box(0.06, 0.25, 0.04, '#ddd', x + 0.25, F2 + 1.1, -54.08, upper, false); }
  colY(59.8, 65.75, -54.85, -54.05, 4.5, 8);
  for (const [x, z] of [[51.2, -63], [65, -46.5]]) { box(0.8, 0.8, 0.8, '#e8e4dc', x, F2 + 0.4, z, upper); box(0.9, 1.1, 0.9, '#3fae45', x, F2 + 1.35, z, upper); colY(x - 0.5, x + 0.5, z - 0.5, z + 0.5, 4.5, 7); }
  // escada de marinheiro até o heliponto
  POL.ladder = { x: 65.0, z: -36.2 };
  for (const dz of [-0.4, 0.4]) box(0.1, H + 0.6 - F2, 0.1, '#ffd34a', 65.5, F2 + (H + 0.6 - F2) / 2, -36.2 + dz, upper, false);
  for (let y = F2 + 0.4; y < H + 0.5; y += 0.45) box(0.08, 0.06, 0.8, '#ffd34a', 65.5, y, -36.2, upper, false);
  { const s = addSign('HELIPONTO', 64.7, F2 + 4.05, -34.33, Math.PI, 1.8, '#ffd34a', '#1f3f8f', '🚁'); upper.add(s); }

  // ---- duto de ventilação (passa entre o teto da carceragem e o piso do 2º andar)
  const ductW = new THREE.MeshBasicMaterial({ color: '#9aa3ad' }), ductF = new THREE.MeshBasicMaterial({ color: '#737c87' }), ductS = new THREE.MeshBasicMaterial({ color: '#868f9a' });
  const tube = (x0, z0, x1, z1) => {
    const lx = Math.abs(x1 - x0) + 0.9, lz = Math.abs(z1 - z0) + 0.9, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    box(lx, 0.04, lz, ductF, mx, 4.42, mz, upper, false); box(lx, 0.04, lz, ductW, mx, 4.98, mz, upper, false);
    if (alongX) { box(lx, 0.6, 0.04, ductS, mx, 4.7, mz - 0.45, upper, false); box(lx, 0.6, 0.04, ductS, mx, 4.7, mz + 0.45, upper, false); }
    else { box(0.04, 0.6, lz, ductS, mx - 0.45, 4.7, mz, upper, false); box(0.04, 0.6, lz, ductS, mx + 0.45, 4.7, mz, upper, false); }
  };
  for (const c of POL.cells) tube(c.vx, c.vz, POL.DUCT_X, c.vz);
  tube(POL.DUCT_X, POL.cells[2].vz, POL.DUCT_X, Z0 - 0.4);
  const grate = new THREE.Group(); grate.userData.noBatch = true; scene.add(grate);
  box(1.0, 0.7, 0.06, '#6d757f', 0, 0, 0, grate, false); for (let k = -3; k <= 3; k++) box(0.07, 0.6, 0.08, '#2c3138', k * 0.13, 0, 0, grate, false);
  grate.position.set(POL.DUCT_X, 4.7, Z0 - 0.62); POL.grate = grate; mergeChildren(grate);
  box(1.6, 0.25, 1.6, '#3e6b3a', POL.DUCT_X, 0.12, Z0 - 2.2); // arbusto onde a gente cai
  box(1.2, 0.5, 1.2, '#4c8a46', POL.DUCT_X, 0.45, Z0 - 2.2, scene, false);

  // ---- telhado com heliponto (some quando a câmera de cima entra no prédio)
  box(W + 0.8, 0.5, D + 0.8, darkM, cx, H + 0.25, cz, roofG);
  box(W - 0.5, 0.06, D - 0.5, ceilM, cx, H - 0.03, cz, roofG, false); // forro clarinho visto de dentro
  for (const [w, d, x, z] of [[W + 0.8, 0.3, cx, Z0 - 0.25], [W + 0.8, 0.3, cx, Z1 + 0.25], [0.3, D + 0.8, X0 - 0.25, cz], [0.3, D + 0.8, X1 + 0.25, cz]]) box(w, 0.8, d, trimM, x, H + 0.9, z, roofG);
  colY(X0 - 0.4, X1 + 0.4, Z0 - 0.4, Z0 - 0.1, H, H + 3); colY(X0 - 0.4, X1 + 0.4, Z1 + 0.1, Z1 + 0.4, H, H + 3);
  colY(X0 - 0.4, X0 - 0.1, Z0 - 0.4, Z1 + 0.4, H, H + 3); colY(X1 + 0.1, X1 + 0.4, Z0 - 0.4, Z1 + 0.4, H, H + 3);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), new THREE.MeshLambertMaterial({ transparent: true, map: canvasTex(128, 128, (g) => {
    g.strokeStyle = '#ffd34a'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.stroke();
    g.fillStyle = '#ffffff'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 64, 68);
  }) }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(52.5, H + 0.52, -49); roofG.add(pad);
  for (const [x, z] of [[46.5, -55], [58.5, -55], [46.5, -43], [58.5, -43]]) box(0.3, 0.2, 0.3, '#ff3030', x, H + 0.6, z, roofG, false);
  box(1.6, 1.0, 1.2, '#c9ccd1', 40, H + 1.0, -60, roofG); box(1.6, 1.0, 1.2, '#c9ccd1', 40, H + 1.0, -57.5, roofG); colY(39.2, 40.8, -60.6, -56.9, H, H + 2);
  box(0.12, 4, 0.12, '#999', 63.5, H + 2.5, -61.5, roofG, false); box(0.3, 0.3, 0.3, '#ff3030', 63.5, H + 4.6, -61.5, roofG, false);
  box(1.4, 0.3, 1.4, '#ffd34a', 65.0, H + 0.62, -36.2, roofG); box(1.0, 0.32, 1.0, '#3a3f48', 65.0, H + 0.64, -36.2, roofG, false);
  mergeChildren(upper); mergeChildren(roofG);

  // ---- quadra de basquete no pátio
  const CX0 = 39, CX1 = 61, CZ0 = -27, CZ1 = -13, CMZ = (CZ0 + CZ1) / 2;
  POL.court = { x0: 37.5, x1: 62.5, z0: -30.5, z1: -10.5, cx: (CX0 + CX1) / 2, cz: CMZ };
  const ct = new THREE.Mesh(new THREE.PlaneGeometry(CX1 - CX0 + 2, CZ1 - CZ0 + 2), new THREE.MeshLambertMaterial({ map: canvasTex(480, 320, (g, w, h) => {
    const s = 20; g.fillStyle = '#3b7bd0'; g.fillRect(0, 0, w, h); g.fillStyle = '#e0873a'; g.fillRect(s, s, w - 2 * s, h - 2 * s);
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(s, s, w - 2 * s, h - 2 * s);
    g.beginPath(); g.moveTo(w / 2, s); g.lineTo(w / 2, h - s); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, 36, 0, 7); g.stroke();
    for (const sd of [0, 1]) {
      const x = sd ? w - s : s, dir = sd ? -1 : 1;
      g.fillStyle = '#2f62b8'; g.fillRect(sd ? x - 115 : x, h / 2 - 50, 115, 100); g.strokeRect(sd ? x - 115 : x, h / 2 - 50, 115, 100);
      g.beginPath(); g.arc(x + dir * 115, h / 2, 36, 0, 7); g.stroke();
      g.beginPath(); g.arc(x + dir * 20, h / 2, 134, sd ? Math.PI - 1.35 : -1.35, sd ? Math.PI + 1.35 : 1.35); g.stroke();
    }
  }) }));
  ct.rotation.x = -Math.PI / 2; ct.position.set(POL.court.cx, 0.03, CMZ); ct.receiveShadow = true; scene.add(ct);
  for (const sd of [-1, 1]) {
    const px = sd < 0 ? CX0 - 0.7 : CX1 + 0.7, bx = sd < 0 ? CX0 + 0.35 : CX1 - 0.35, rx = sd < 0 ? CX0 + 0.85 : CX1 - 0.85;
    box(0.25, 3.9, 0.25, '#3a3f48', px, 1.95, CMZ); circleColliders.push({ x: px, z: CMZ, r: 0.3 });
    box(Math.abs(bx - px), 0.15, 0.15, '#3a3f48', (px + bx) / 2, 3.7, CMZ, scene, false);
    box(0.1, 1.2, 1.9, '#ffffff', bx, 3.6, CMZ); box(0.11, 0.5, 0.65, '#e33', bx, 3.35, CMZ, scene, false); box(0.12, 0.42, 0.55, '#ffffff', bx, 3.37, CMZ, scene, false);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 16), mat('#ff5a1a')); rim.rotation.x = Math.PI / 2; rim.position.set(rx, 3.05, CMZ); scene.add(rim);
    const net = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.2, 0.45, 10, 1, true), new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, side: THREE.DoubleSide, wireframe: true }));
    net.position.set(rx, 2.8, CMZ); scene.add(net);
    POL.hoops.push({ x: rx, y: 3.05, z: CMZ, net });
  }
  // alambrado com portões
  const fM = new THREE.MeshLambertMaterial({ color: '#9aa3ad', transparent: true, opacity: 0.35, depthWrite: false });
  const { x0: FX0, x1: FX1, z0: FZ0, z1: FZ1 } = POL.court;
  const fence = (ax, c, a0, a1) => {
    const L = a1 - a0, m = (a0 + a1) / 2;
    if (ax === 'x') { box(L, 2.6, 0.05, fM, m, 1.3, c, scene, false); box(L, 0.1, 0.1, '#6d757f', m, 2.6, c, scene, false); addCollider(a0, a1, c - 0.12, c + 0.12); }
    else { box(0.05, 2.6, L, fM, c, 1.3, m, scene, false); box(0.1, 0.1, L, '#6d757f', c, 2.6, m, scene, false); addCollider(c - 0.12, c + 0.12, a0, a1); }
    for (let u = a0; u <= a1 + 0.01; u += L / Math.max(1, Math.round(L / 2.5))) ax === 'x' ? box(0.1, 2.7, 0.1, '#6d757f', u, 1.35, c, scene, false) : box(0.1, 2.7, 0.1, '#6d757f', c, 1.35, u, scene, false);
  };
  fence('x', FZ0, FX0, 56.5); fence('x', FZ0, 59.5, FX1); fence('x', FZ1, FX0, FX1);
  fence('z', FX0, FZ0, -21.5); fence('z', FX0, -18.5, FZ1); fence('z', FX1, FZ0, FZ1);
  box(6, 0.4, 0.8, '#a0642c', 50, 0.5, -29.6); box(6, 0.12, 0.12, '#666', 50, 0.2, -29.6, scene, false); addCollider(47, 53, -30.05, -29.15);
  { const s = addSign('QUADRA', 50, 3.3, FZ0 - 0.06, Math.PI, 3, '#e0873a', '#fff', '🏀'); s.material.side = THREE.DoubleSide; }
  // bola de basquete
  const ballTex = canvasTex(64, 32, (g) => { g.fillStyle = '#e8742a'; g.fillRect(0, 0, 64, 32); g.strokeStyle = '#3a1a08'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 16); g.lineTo(64, 16); g.moveTo(16, 0); g.lineTo(16, 32); g.moveTo(48, 0); g.lineTo(48, 32); g.stroke(); });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), new THREE.MeshLambertMaterial({ map: ballTex }));
  ball.castShadow = true; scene.add(ball);
  POL.ball = { m: ball, pos: new THREE.Vector3(POL.court.cx, 0.24, CMZ), vel: new THREE.Vector3(), held: false, flight: null };
  ball.position.copy(POL.ball.pos);

  // registra o prédio (câmera, telhado, mapa, telhados onde dá para pousar)
  const b = { name: 'Delegacia', kind: 'public', inner: { minX: X0 + 0.3, maxX: X1 - 0.3, minZ: Z0 + 0.3, maxZ: Z1 - 0.3 }, roof: roofG, door: { x: X0 - 1.5, z: -49 }, group: null, h: H, topY: H - 0.4, helipad: true, upper };
  buildings.push(b); POL.b = b;
  mapRects.push({ x: cx, z: cz, w: W, d: D, color: '#2f4f8f' });
  mapRects.push({ x: POL.court.cx, z: CMZ, w: FX1 - FX0, d: FZ1 - FZ0, color: '#e0873a' });
  places.delegacia = { x: X0 - 4, z: -49, label: 'Delegacia', icon: '🚓' };
}

const hosp = building({ name: 'Hospital', x: -50, z: -48, w: 24, d: 18, h: 7, wall: '#f4f4f4', trim: '#e33', roof: '#bbb', facing: 'e', glass: true, sign: 'HOSPITAL', signBg: '#fff', signFg: '#e33', icon: '➕' });
places.hospital = { x: hosp.door.x + 2, z: hosp.door.z, label: 'Hospital', icon: '🏥' };
for (let i = 0; i < 3; i++) { box(2, 0.8, 4, '#fff', -58, 0.6, -54 + i * 6); box(2, 0.4, 1, '#9cd', -58, 1.1, -55.6 + i * 6); }

const bank = building({ name: 'Banco', x: -50, z: 48, w: 22, d: 16, h: 6.5, wall: '#f2f2f2', trim: '#b8902f', roof: '#555', facing: 'e', glass: true, sign: 'BANCO', signBg: '#b8902f', signFg: '#fff', icon: '💰' });
places.banco = { x: bank.door.x + 2, z: bank.door.z, label: 'Banco', icon: '🏦' };
for (const zz of [44, 52]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 6, 12), mat('#fff3d0')); c.position.set(-37.6, 3, zz); c.castShadow = true; scene.add(c); }
box(6, 4, 4, '#8a8f99', -56, 2, 52); // cofre
const vaultDoor = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.3, 20), mat('#c0c4cc'));
vaultDoor.rotation.z = Math.PI / 2; vaultDoor.position.set(-52.9, 2, 52); scene.add(vaultDoor);
addCollider(-59, -53, 50, 54);
box(10, 1.2, 1, '#6b4a2b', -50, 0.6, 44);

const mkt = building({ name: 'Mercado', x: 50, z: 48, w: 24, d: 18, h: 6, wall: '#f7f1e3', trim: '#2fbf5b', roof: '#2f8f4f', facing: 'w', glass: true, sign: 'MERCADO', signBg: '#2fbf5b', signFg: '#fff', icon: '🛒' });
places.mercado = { x: mkt.door.x - 2, z: mkt.door.z, label: 'Mercado', icon: '🛒' };
for (let i = 0; i < 3; i++) {
  const sx = 46 + i * 5;
  box(1.4, 2.6, 10, '#c98a4a', sx, 1.3, 50);
  for (let j = 0; j < 6; j++) box(1.5, 0.5, 1.2, ['#ff5a5a', '#ffd34a', '#2fbf5b', '#3aa0ff', '#ff9a3a', '#b05aff'][j], sx, 2.8, 46 + j * 1.6, scene, false);
  addCollider(sx - 0.7, sx + 0.7, 45, 55);
}
box(3, 1.2, 1.2, '#444', 41, 0.6, 42); // caixa

// ---- Norte: escola e bombeiros ------------------------------------------
const school = building({ name: 'Escola', x: -36, z: -96, w: 28, d: 18, h: 7, wall: '#ffb43a', trim: '#fff', roof: '#c0602a', facing: 's', sign: 'ESCOLA', signBg: '#fff', signFg: '#e0702a', icon: '🎒' });
places.escola = { x: school.door.x, z: school.door.z + 2, label: 'Escola', icon: '🏫' };
for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { box(1.6, 1, 1.2, '#8a5a2b', -44 + c * 4, 0.5, -100 + r * 4); }
box(8, 3, 0.2, '#1f5f3a', -36, 3, -104.6); // lousa
// parquinho
for (const [x, z] of [[-14, -86], [-18, -86]]) box(0.3, 3, 0.3, '#e33', x, 1.5, z);
box(4.4, 0.3, 0.3, '#e33', -16, 3, -86);
box(3, 0.2, 6, '#ffd34a', -24, 1, -86).rotation.x = 0.4;

const fire = building({ name: 'Bombeiros', x: 36, z: -96, w: 24, d: 18, h: 7, wall: '#d63a2f', trim: '#fff', roof: '#8a2a22', facing: 's', sign: 'BOMBEIROS', signBg: '#fff', signFg: '#d63a2f', icon: '🚒', doorW: 8 });
places.bombeiros = { x: fire.door.x, z: fire.door.z + 2, label: 'Bombeiros', icon: '🚒' };
box(0.3, 7, 0.3, '#ccc', 44, 3.5, -98); // poste de descida

// ---- Sul: cinema e lanchonete -------------------------------------------
const cineScreen = {};
const cine = building({ name: 'Cinema', x: -36, z: 96, w: 26, d: 20, h: 8, wall: '#5a2a8a', trim: '#ffd34a', roof: '#2f1550', facing: 'n', sign: 'CINEMA', signBg: '#1a0a2a', signFg: '#ffd34a', icon: '🎬', windows: false });
places.cinema = { x: cine.door.x, z: cine.door.z - 2, label: 'Cinema', icon: '🎬' };
{
  const screenTex = canvasTex(256, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#3aa0ff'); gr.addColorStop(1, '#ff7ad9');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText('🎬 Em breve!', w / 2, h / 2 + 12);
  });
  cineScreen.tex = screenTex; cineScreen.idle = screenTex.image;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(16, 5.5), new THREE.MeshBasicMaterial({ map: screenTex }));
  cineScreen.mesh = scr;
  scr.position.set(-36, 4.4, 105.6); scr.rotation.y = Math.PI; scene.add(scr);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) box(1.4, 1, 1.2, '#c0303a', -42.5 + c * 2.6, 0.5, 92 + r * 3);
}

const snack = building({ name: 'Lanchonete', x: 36, z: 96, w: 20, d: 16, h: 6, wall: '#ffd0e0', trim: '#ff5a8a', roof: '#ff5a8a', facing: 'n', sign: 'LANCHONETE', signBg: '#ff5a8a', signFg: '#fff', icon: '🍔' });
places.lanchonete = { x: snack.door.x, z: snack.door.z - 2, label: 'Lanchonete', icon: '🍔' };
box(10, 1.2, 1.2, '#fff', 36, 0.6, 99);
for (const x of [30, 34, 38, 42]) { box(1.6, 1, 1.6, '#ff9a3a', x, 0.9, 92); }

// ---- Aeroporto (bem ao norte) -------------------------------------------
{
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(150, 16), mat('#3c4047'));
  rw.rotation.x = -Math.PI / 2; rw.position.set(0, 0.035, -150); rw.receiveShadow = true; scene.add(rw);
  mapRects.push({ x: 0, z: -150, w: 150, d: 16, color: '#3c4047' });
  for (let i = -70; i < 70; i += 8) box(4, 0.02, 0.6, '#fff', i, 0.05, -150, scene, false);
  const term = building({ name: 'Aeroporto', x: 0, z: -128, w: 30, d: 12, h: 7, wall: '#f4f8fb', trim: '#3aa0ff', roof: '#7a99b0', facing: 's', glass: true, sign: 'AEROPORTO', signBg: '#3aa0ff', signFg: '#fff', icon: '✈️' });
  places.aeroporto = { x: term.door.x, z: term.door.z + 2, label: 'Aeroporto', icon: '✈️' };
  // torre
  box(3, 14, 3, '#cfe6f5', 22, 7, -122); box(5, 2.5, 5, '#7fc8f8', 22, 15, -122);
  addCollider(20.5, 23.5, -123.5, -120.5);
  // heliponto
  { const pad = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 0.12, 24), mat('#555b63')); pad.position.set(46, 0.06, -118); pad.receiveShadow = true; scene.add(pad);
    box(0.8, 0.05, 4, '#ffffff', 44.8, 0.14, -118, scene, false); box(0.8, 0.05, 4, '#ffffff', 47.2, 0.14, -118, scene, false); box(1.6, 0.05, 0.7, '#ffffff', 46, 0.14, -118, scene, false);
    mapRects.push({ x: 46, z: -118, w: 10, d: 10, color: '#555b63' }); }
}
// ---- Parques -------------------------------------------------------------
{
  const pond = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 0.2, 24), new THREE.MeshLambertMaterial({ color: '#3a9be0' }));
  pond.position.set(108, 0.06, -108); scene.add(pond);
  circleColliders.push({ x: 108, z: -108, r: 9 });
  mapRects.push({ x: 108, z: -108, w: 18, d: 18, color: '#3a9be0' });
  places.parque = { x: 108, z: -82, label: 'Parque', icon: '🌳' };
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    solidTree(108 + Math.cos(a) * rand(14, 22), -108 + Math.sin(a) * rand(14, 22), rand(0.8, 1.2));
  }
}
// pines along the edge of the world
for (let i = -WORLD; i <= WORLD; i += 11) {
  for (const [x, z] of [[i, -WORLD], [i, WORLD], [-WORLD, i], [WORLD, i]]) {
    const px = Math.abs(x) === WORLD ? x + Math.sign(x) * rand(1.5, 5) : x + rand(-3, 3), pz = Math.abs(z) === WORLD ? z + Math.sign(z) * rand(1.5, 5) : z + rand(-3, 3);
    if (Math.random() < 0.7) solidPine(px, pz, rand(1.1, 1.7)); else solidTree(px, pz, rand(1, 1.4));
  }
}
// hills with pines around the town, and the sea on the horizon
{
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshLambertMaterial({ color: '#2f7fd0' }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.6; sea.userData.noBatch = true; scene.add(sea);
  const hillColors = ['#4fae44', '#46a03e', '#5bb84c'];
  // os morros ficam FORA do quadrado da cidade (antes alguns entravam nas ruas e no trilho do trem)
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + rand(-0.04, 0.04);
    const ca = Math.cos(a), sa = Math.sin(a);
    const rx = rand(45, 75), ry = rand(18, 40), rz = rand(40, 70);
    const edge = WORLD / Math.max(Math.abs(ca), Math.abs(sa));          // distância até a borda do mapa nessa direção
    const reach = Math.abs(ca) > Math.abs(sa) ? rx : rz;                  // quanto o morro avança para dentro
    const R = edge + reach * 0.98 + rand(6, 14);
    const hx = ca * R, hz = sa * R;
    const m = new THREE.Mesh(hillGeo, mat(hillColors[i % 3]));
    m.scale.set(rx, ry, rz); m.position.set(hx, -ry * 0.25, hz); m.receiveShadow = true; m.userData.noBatch = true;
    scene.add(m);
    for (let k = 0; k < 7; k++) {
      const ox = rand(-0.6, 0.6), oz = rand(-0.6, 0.6);
      const y = ry * Math.sqrt(Math.max(0, 1 - ox * ox - oz * oz)) - ry * 0.25;
      if (y > 1) pine(hx + ox * rx, hz + oz * rz, rand(1.6, 2.6), y - 0.5);
    }
  }
}

// ---- Casas modernas ------------------------------------------------------
// Junta várias caixas em uma malha só (cores por vértice): poucas chamadas de desenho no tablet.
const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const _bp = boxGeo.attributes.position.array, _bn = boxGeo.attributes.normal.array, _bi = boxGeo.index.array;
class Merger {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.v = 0; }
  add(w, h, d, color, x, y, z) {
    const col = new THREE.Color(color);
    for (let k = 0; k < 24; k++) {
      this.p.push(_bp[k * 3] * w + x, _bp[k * 3 + 1] * h + y, _bp[k * 3 + 2] * d + z);
      this.n.push(_bn[k * 3], _bn[k * 3 + 1], _bn[k * 3 + 2]);
      this.c.push(col.r, col.g, col.b);
    }
    for (const q of _bi) this.i.push(q + this.v);
    this.v += 24;
    return this;
  }
  mesh(material = vcMat, shadow = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    const m = new THREE.Mesh(g, material); m.castShadow = shadow; m.receiveShadow = true;
    return m;
  }
}
const houses = [];
const garageSpots = [];
const HOUSE_STYLES = [
  { wall: '#f4f4f2', accent: '#2b2b30', wood: '#c89a64', roof: '#2b2b30', name: 'Branca' },
  { wall: '#bfe3ff', accent: '#2a4a6a', wood: '#d8b07a', roof: '#2a3a4a', name: 'Azul' },
  { wall: '#3a3d44', accent: '#f4f4f2', wood: '#c89a64', roof: '#222226', name: 'Preta' },
  { wall: '#ffd6e4', accent: '#7a3a5a', wood: '#e0b58a', roof: '#5a2a44', name: 'Rosa' },
  { wall: '#e9e2d6', accent: '#4a4a4f', wood: '#b07a48', roof: '#3a3a3f', name: 'Bege' },
  { wall: '#c8f0d8', accent: '#2a5a44', wood: '#c89a64', roof: '#244a3a', name: 'Verde' },
  { wall: '#fff0b8', accent: '#6a5a2a', wood: '#b88a54', roof: '#4a3f24', name: 'Amarela' },
  { wall: '#e4d4ff', accent: '#4a3a7a', wood: '#d0a070', roof: '#33285a', name: 'Lilás' },
];
const BLANKETS = ['#ff8fb0', '#3aa0ff', '#2fbf5b', '#ffd34a', '#b05aff', '#ff7a3a'];
const SOFAS = ['#5a6a8a', '#8a5a4a', '#4a7a6a', '#c0c0c8', '#3a3a44', '#aa6a8a'];
function house(x, z, facing, idx) {
  const st = HOUSE_STYLES[idx % HOUSE_STYLES.length];
  const rot = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[facing];
  const c = Math.round(Math.cos(rot)), s = Math.round(Math.sin(rot));
  const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
  const aabb = (x1, x2, z1, z2) => {
    const [ax, az] = W(x1, z1), [bx, bz] = W(x2, z2);
    return { minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz) };
  };
  const col = (x1, x2, z1, z2) => { const r = aabb(x1, x2, z1, z2); addCollider(r.minX, r.maxX, r.minZ, r.maxZ); };
  const B = (w, h, d, color, lx, ly, lz, collide = false, shadow = true) => {
    const m = box(w, h, d, color, lx, ly, lz, g, shadow);
    if (collide) col(lx - w / 2 - 0.05, lx + w / 2 + 0.05, lz - d / 2 - 0.05, lz + d / 2 + 0.05);
    return m;
  };
  const H = 4.2, T = 0.35, inW = '#f3efe8';
  const wall = st.wall, acc = st.accent, wood = st.wood;
  // pisos
  B(12, 0.1, 6, '#c8a27a', -1, 0.06, 3, false, false);      // sala + cozinha
  B(7.5, 0.1, 6, '#b98b5e', -3.25, 0.06, -3, false, false);  // quarto
  B(4.5, 0.1, 6, '#dfe9ee', 2.75, 0.06, -3, false, false);   // banheiro
  B(6, 0.1, 12, '#9a9a9a', 8, 0.06, 0, false, false);       // garagem
  // paredes externas
  B(18.35, H, T, wall, 2, H / 2, -6, true);
  B(T, H, 12, wall, -7, H / 2, 0, true);
  B(T, H, 12, wall, 11, H / 2, 0, true);
  B(2.8, H, T, wall, -5.6, H / 2, 6, true);
  B(6.8, H, T, wall, 1.6, H / 2, 6, true);
  B(2.4, H - 3.4, T, wall, -3, 3.4 + (H - 3.4) / 2, 6);       // acima da porta
  B(6.35, 0.9, T, wood, 8, H - 0.45, 6);                     // acima do portão (madeira)
  B(5.6, 0.5, 0.25, '#ffffff', 8, H - 1.15, 5.7);             // portão enrolado
  // parede da garagem (com porta para a cozinha)
  B(T, H, 7, wall, 5, H / 2, -2.5, true);
  B(T, H, 3, wall, 5, H / 2, 4.5, true);
  B(T, H - 3.4, 2, inW, 5, 3.4 + (H - 3.4) / 2, 2);
  // paredes internas
  B(2, H, T, inW, -6, H / 2, 0, true);
  B(5, H, T, inW, -0.5, H / 2, 0, true);
  B(1, H, T, inW, 4.5, H / 2, 0, true);
  B(T, H, 6, inW, 0.5, H / 2, -3, true);
  // janelas (moldura escura + vidro)
  const win = (w, h, lx, ly, lz, side = false) => {
    const o = side ? (lx < 0 ? -1 : 1) : (lz < 0 ? -1 : 1);
    // u = posição ao longo da parede, out = quanto sai para fora
    const P = (u, y, out, wa, ha, da, col) => side ? B(da, ha, wa, col, lx + o * out, y, lz + u, false, false) : B(wa, ha, da, col, lx + u, y, lz + o * out, false, false);
    P(0, ly, 0, w + 0.36, h + 0.36, 0.12, acc);                       // moldura
    P(0, ly, 0.03, w, h, 0.16, glassMat);                             // vidro
    if (w > 1.4) for (let k = 1; k < Math.round(w / 1.4); k++) P(-w / 2 + k * w / Math.round(w / 1.4), ly, 0.1, 0.09, h, 0.08, acc); // divisórias
    if (h > 1.5) P(0, ly + h * 0.22, 0.1, w, 0.08, 0.08, acc);
    P(-w * 0.3, ly + h * 0.05, 0.12, Math.min(0.3, w * 0.1), h * 0.62, 0.02, glintMat);        // reflexo
    P(-w * 0.3 + Math.min(0.45, w * 0.16), ly + h * 0.05, 0.12, Math.min(0.12, w * 0.04), h * 0.62, 0.02, glintMat);
    P(0, ly - h / 2 - 0.16, 0.14, w + 0.6, 0.12, 0.38, '#f4f4f2');     // peitoril
    if (!side && o > 0 && ly - h / 2 > 1.3) {                          // floreira
      P(0, ly - h / 2 - 0.42, 0.32, w * 0.9, 0.36, 0.42, wood);
      for (let k = 0; k < Math.floor(w * 2); k++) P(-w * 0.42 + (k + 0.5) * (w * 0.84 / Math.floor(w * 2)), ly - h / 2 - 0.12, 0.32, 0.26, 0.26, 0.26, ['#ff5a8a', '#ffd34a', '#ffffff', '#b05aff', '#ff7a3a'][(k + idx) % 5]);
    }
  };
  win(2.2, 2.4, -5.6, 2.0, 6.2);
  win(5.6, 1.4, 1.8, 2.6, 6.2);
  win(3.4, 2.2, -7.2, 2.0, 3, true);
  win(3.4, 2.0, -7.2, 2.1, -3, true);
  win(2.6, 1.8, -3.5, 2.2, -6.2);
  win(1.6, 0.9, 2.8, 2.9, -6.2);
  win(2.4, 1.0, 11.2, 2.8, 0, true);
  // revestimento de madeira e porta
  B(0.9, H, 0.1, wood, -6.6, H / 2, 6.22, false, false);
  B(2.2, 3.3, 0.1, wood, -3, 1.65, 6.05, false, false); B(0.3, 0.3, 0.1, '#ffd34a', -2.3, 1.6, 6.12, false, false);
  // porta aberta (a folha fica encostada na parede de dentro)
  B(0.1, 3.2, 2.2, wood, -1.9, 1.6, 4.9, false, false);
  B(3.2, 0.18, 1.2, '#cfcfcf', -3, 0.09, 6.7, false, false); // degrau
  // moldura da porta, colunas da varanda e base de pedra
  B(0.24, 3.6, 0.24, acc, -4.25, 1.8, 6.22, false, false); B(0.24, 3.6, 0.24, acc, -1.75, 1.8, 6.22, false, false); B(2.74, 0.24, 0.24, acc, -3, 3.55, 6.22, false, false);
  B(0.18, 0.14, 0.1, '#ffffff', -3, 3.82, 6.24, false, false);
  for (const cx of [-7.05, 4.95]) { B(0.34, H, 0.34, acc, cx, H / 2, 6.62, false, true); B(0.5, 0.2, 0.5, acc, cx, 0.1, 6.62, false, false); }
  B(2.8, 0.45, 0.08, plinthMat, -5.6, 0.23, 6.2, false, false); B(6.8, 0.45, 0.08, plinthMat, 1.6, 0.23, 6.2, false, false);
  B(0.08, 0.45, 12, plinthMat, -7.2, 0.23, 0, false, false); B(0.08, 0.45, 12, plinthMat, 11.2, 0.23, 0, false, false);
  // luminárias na fachada
  B(0.25, 0.4, 0.2, '#fff7c2', -4.5, 3.0, 6.25, false, false); B(0.25, 0.4, 0.2, '#fff7c2', -1.5, 3.0, 6.25, false, false);

  // --- sala ---
  const sofa = SOFAS[idx % SOFAS.length];
  B(1.1, 0.5, 3.6, sofa, -6.2, 0.35, 3, true); B(0.35, 0.95, 3.6, sofa, -6.65, 0.7, 3);
  B(1.1, 0.75, 0.3, sofa, -6.2, 0.5, 1.1); B(1.1, 0.75, 0.3, sofa, -6.2, 0.5, 4.9);
  B(0.8, 0.25, 0.8, '#ffffff', -6.1, 0.75, 2.2, false, false); B(0.8, 0.25, 0.8, '#ffd34a', -6.1, 0.75, 3.8, false, false);
  B(3.4, 0.04, 3.6, '#e8dcc8', -4.6, 0.12, 3, false, false); // tapete
  B(1.2, 0.45, 1.8, '#6a4a2a', -4.8, 0.35, 3, true);
  B(0.3, 0.3, 0.3, '#2fbf5b', -4.8, 0.72, 3.3, false, false);
  B(0.5, 0.6, 2.4, '#3a3a40', -1.5, 0.3, 3, true);            // rack
  B(0.12, 1.3, 2.3, '#111111', -1.55, 1.35, 3, false, false); // TV
  const tv = B(0.05, 1.1, 2.1, '#2a6adf', -1.62, 1.35, 3, false, false); tv.userData.noBatch = true;
  B(0.6, 1.0, 0.6, '#c06a3a', -6.5, 0.5, 5.5, false, false); B(0.9, 1.3, 0.9, '#2f9a3a', -6.5, 1.6, 5.5, false, false); // planta
  // --- cozinha ---
  B(4, 1.0, 0.8, '#f4f4f4', 2.6, 0.5, 5.4, true); B(4.1, 0.1, 0.9, '#333333', 2.6, 1.05, 5.4, false, false);
  B(0.9, 0.04, 0.6, '#111111', 3.6, 1.12, 5.4, false, false); B(0.8, 0.06, 0.5, '#9aa4ae', 1.4, 1.11, 5.4, false, false);
  B(0.9, 2.2, 1.0, '#d8dde3', 4.4, 1.1, 4.1, true); B(0.05, 0.8, 0.1, '#888', 3.93, 1.4, 4.4, false, false);
  B(2.2, 0.12, 1.4, wood, 1.6, 0.95, 2.6, true);
  for (const [lx, lz] of [[0.6, 2.0], [0.6, 3.2], [2.6, 2.0], [2.6, 3.2]]) B(0.1, 0.9, 0.1, '#333', lx, 0.45, lz, false, false);
  for (const [lx, lz] of [[1.0, 1.5], [2.2, 1.5], [1.0, 3.7], [2.2, 3.7]]) { B(0.6, 0.1, 0.6, '#ffffff', lx, 0.55, lz, false, false); B(0.6, 0.6, 0.1, '#ffffff', lx, 0.85, lz + (lz < 2.6 ? -0.25 : 0.25), false, false); }
  B(0.5, 0.3, 0.5, '#ff4a4a', 1.6, 1.15, 2.6, false, false); // fruteira
  // --- quarto ---
  const bc = { x: -4.6, z: -3.9 };
  B(2.4, 0.5, 3.8, wood, bc.x, 0.25, bc.z, true);
  B(2.2, 0.35, 3.5, '#ffffff', bc.x, 0.65, bc.z + 0.05, false, false);
  B(2.24, 0.12, 2.3, BLANKETS[idx % BLANKETS.length], bc.x, 0.86, bc.z + 0.7, false, false);
  B(1.7, 0.25, 0.7, '#ffffff', bc.x, 0.9, bc.z - 1.25, false, false);
  B(2.4, 1.4, 0.15, wood, bc.x, 0.9, -5.75, false, false);
  B(0.7, 0.6, 0.6, wood, -6.4, 0.3, -5.4, false, false); B(0.3, 0.45, 0.3, '#fff7c2', -6.4, 0.85, -5.4, false, false);
  B(0.8, 2.6, 2.2, '#efe6d8', -0.2, 1.3, -4.6, true); B(0.05, 2.4, 0.05, '#555', -0.62, 1.3, -4.6, false, false);
  B(2.6, 0.04, 2.0, '#9ad0ff', -2.2, 0.12, -2.2, false, false);
  B(1.0, 0.7, 0.7, '#ff7a3a', -1.4, 0.35, -1.0, false, false); B(0.4, 0.4, 0.4, '#3aa0ff', -1.4, 0.9, -1.0, false, false); // caixa de brinquedos
  // --- banheiro ---
  B(3.0, 0.7, 1.4, '#ffffff', 3.2, 0.35, -5.2, true); B(2.6, 0.05, 1.0, '#7fd0ff', 3.2, 0.66, -5.2, false, false);
  B(0.6, 0.5, 0.7, '#ffffff', 4.35, 0.25, -2.6, true); B(0.25, 0.8, 0.6, '#ffffff', 4.75, 0.6, -2.6, false, false);
  B(0.6, 0.9, 1.0, '#ffffff', 0.95, 0.45, -2.5, true); B(0.4, 0.08, 0.6, '#9aa4ae', 0.95, 0.92, -2.5, false, false);
  B(0.05, 1.0, 0.9, '#bfe6ff', 0.72, 1.9, -2.5, false, false);
  B(1.2, 0.04, 0.7, '#ffd0e0', 3.0, 0.12, -3.6, false, false);
  // --- garagem ---
  B(0.6, 2.2, 3.0, '#8a8f98', 10.5, 1.1, -3.5, true);
  for (const [ly, cc] of [[0.8, '#ff4a4a'], [1.5, '#3aa0ff'], [2.2, '#ffd34a']]) B(0.4, 0.4, 0.6, cc, 10.4, ly, -3.0, false, false);
  B(0.1, 1.2, 2.4, '#5a3a2a', 10.75, 2.8, 0.5, false, false);
  // --- jardim / entrada ---
  B(6, 0.05, 5.5, '#b8b4ac', 8, 0.05, 8.75, false, false);  // garagem até a rua
  for (let k = 0; k < 4; k++) B(1.6, 0.06, 1.0, '#d8d2c4', -3, 0.06, 7.6 + k * 1.3, false, false);
  for (const [a, b] of [[-8.5, -4.2], [-1.8, 4.6]]) {
    const L = b - a, m = (a + b) / 2;
    B(L, 0.12, 0.12, acc, m, 1.1, 11.2, false, false); B(L, 0.35, 0.3, '#cfcfcf', m, 0.17, 11.2, true);
    for (let p = a; p <= b + 0.01; p += 0.6) B(0.06, 0.9, 0.06, acc, p, 0.75, 11.2, false, false);
  }
  B(1.0, 0.9, 0.9, '#2f9a3a', -7.8, 0.45, 9.5, false, true); B(1.0, 0.9, 0.9, '#2f9a3a', -7.8, 0.45, 8.0, false, true);
  for (let k = 0; k < 5; k++) B(0.4, 0.4, 0.4, ['#ff5a8a', '#ffd34a', '#b05aff', '#ff7a3a', '#ffffff'][(k + idx) % 5], -6.6 + k * 0.5, 0.25, 7.4, false, false);
  for (let k = 0; k < 5; k++) B(0.4, 0.4, 0.4, ['#ff5a8a', '#ffd34a', '#b05aff', '#ff7a3a', '#ffffff'][(k + idx + 2) % 5], 0.0 + k * 0.6, 0.25, 7.0, false, false);
  B(0.6, 0.7, 0.6, '#3a3a40', -0.8, 0.35, 6.9, false, false); B(0.7, 1.0, 0.7, '#3fae45', -0.8, 1.2, 6.9, false, false);
  B(0.15, 1.1, 0.15, '#444', 4.0, 0.55, 11.5, false, false); B(0.5, 0.5, 0.7, acc, 4.0, 1.3, 11.5, false, false); // caixa de correio
  {
    const [tx, tz] = W(-8.2, -8.5); solidTree(tx, tz, 1.1);
  }

  // --- andar de cima + telhados (some quando entra) ---
  const roof = new THREE.Group(); roof.userData.noBatch = true; g.add(roof);
  const mg = new Merger(), gl = new Merger();
  mg.add(12.7, 0.3, 13.0, acc, -1, H + 0.15, 0.35);            // laje + varanda
  mg.add(10.4, 3.0, 9.2, wall, -2, H + 1.8, -1.4);              // andar de cima
  mg.add(2.6, 3.0, 0.12, wood, 1.9, H + 1.8, 3.25);             // madeira na fachada
  mg.add(11.2, 0.35, 10.2, st.roof, -2, H + 3.45, -1.2);        // telhado plano
  mg.add(6.7, 0.3, 12.7, acc, 8, H + 0.15, 0.2);                // telhado da garagem
  mg.add(6.7, 0.25, 0.1, wood, 8, H + 0.05, 6.56);
  mg.add(10.4, 0.1, 0.1, acc, -2, H + 1.4, 6.3);                // corrimão
  for (let p = -7; p <= 3; p += 2.5) mg.add(0.1, 1.1, 0.1, acc, p, H + 0.85, 6.3);
  mg.add(0.6, 0.6, 0.6, '#c06a3a', 2.4, H + 0.6, 5.5); mg.add(0.9, 1.0, 0.9, '#2f9a3a', 2.4, H + 1.4, 5.5);
  mg.add(6.4, 2.4, 0.12, acc, -2.4, H + 1.8, 3.24);             // moldura do vidro grande
  for (let p = -5.4; p <= 0.7; p += 2) mg.add(0.1, 2.3, 0.2, acc, p, H + 1.8, 3.3);
  mg.add(2.4, 1.6, 0.12, acc, -4.2, H + 1.9, -6.04); mg.add(0.12, 1.6, 2.6, acc, -7.24, H + 1.9, -2);
  gl.add(6.2, 2.2, 0.14, 0, -2.4, H + 1.8, 3.3);
  gl.add(10.2, 0.9, 0.06, 0, -2, H + 0.85, 6.3);                // vidro da varanda
  gl.add(2.2, 1.4, 0.14, 0, -4.2, H + 1.9, -6.1); gl.add(0.14, 1.4, 2.4, 0, -7.3, H + 1.9, -2);
  roof.add(mg.mesh()); roof.add(gl.mesh(glassMat, false));

  // --- registro do mundo ---
  const mainR = aabb(-6.8, 4.8, -5.8, 5.8), garR = aabb(5.2, 10.8, -5.8, 5.8);
  const [dx, dz] = W(-3, 7.5), [gx, gz] = W(8, 7.5);
  const b = { name: `Casa ${idx + 1}`, kind: 'house', inner: mainR, roof, door: { x: dx, z: dz }, group: g, h: H };
  const gb = { name: `Garagem ${idx + 1}`, kind: 'garage', inner: garR, roof, door: { x: gx, z: gz }, group: g, h: H };
  buildings.push(b, gb);
  const all = aabb(-7.2, 11.2, -6.2, 6.2);
  mapRects.push({ x: (all.minX + all.maxX) / 2, z: (all.minZ + all.maxZ) / 2, w: all.maxX - all.minX, d: all.maxZ - all.minZ, color: wall });
  const dw = aabb(5, 11, 6, 11.5);
  mapRects.push({ x: (dw.minX + dw.maxX) / 2, z: (dw.minZ + dw.maxZ) / 2, w: dw.maxX - dw.minX, d: dw.maxZ - dw.minZ, color: '#b8b4ac' });
  const lot = aabb(-9, 11.5, -6.5, 11.6);
  b.lot = lot;
  const tag = textSprite(`Casa ${idx + 1}`, '#fff', 0.9); tag.material.depthTest = true;
  tag.position.set(dx, 9.2, dz); scene.add(tag);
  const [bx, bz] = W(bc.x, bc.z), [wx, wz] = W(bc.x + 2.1, bc.z + 0.8);
  const bed = { x: bx, z: bz, dir: [-s, -c], wake: { x: wx, z: wz } };
  const P2 = (lx, lz) => { const [a, b2] = W(lx, lz); return { x: a, z: b2 }; };
  const h = { idx, b, garage: gb, tag, color: wall, style: st.name, x, z, bed, g, W, tv, tvOn: false, spots: { tv: P2(-3, 3), bath: P2(3.2, -3.8), stove: P2(3.6, 4.4) } };
  houses.push(h);
  if (idx % 2 === 0) { const [cx, cz] = W(8, 1.2); garageSpots.push({ x: cx, z: cz, heading: rot, type: idx % 4 === 0 ? 'carro' : (idx % 8 === 2 ? 'esportivo' : 'caminhonete'), color: ['#ff4a4a', '#3aa0ff', '#ffffff', '#2b2b30', '#ffd34a', '#2fbf5b', '#b05aff'][idx % 7] }); }
  return h;
}
{
  let i = 0;
  for (const side of [1, -1]) {
    for (const ax of [88, 112, 136]) {
      const x = side * ax;
      house(x, -18, 's', i++); house(x, 18, 'n', i++);
      house(x, -54, 'n', i++); house(x, 54, 's', i++);
    }
  }
  places.casas = { x: 112, z: -8, label: 'Casas', icon: '🏘️' };
}

// ---- Sprint 3: bairros novos, lojas e diversão -----------------------------
// fachada com toldo listrado
function awning(b, facing, w, c1, c2) {
  const n = Math.max(3, Math.round(w / 1.2));
  const { x, z } = b.door;
  for (let i = 0; i < n; i++) {
    const off = -w / 2 + (i + 0.5) * (w / n), col = i % 2 ? c1 : c2;
    let m;
    if (facing === 's') m = box(w / n, 0.12, 2.2, col, x + off, 4.1, z - 0.6);
    if (facing === 'n') m = box(w / n, 0.12, 2.2, col, x + off, 4.1, z + 0.6);
    if (facing === 'e') m = box(2.2, 0.12, w / n, col, x - 0.6, 4.1, z + off);
    if (facing === 'w') m = box(2.2, 0.12, w / n, col, x + 0.6, 4.1, z + off);
    if (m) m.rotation[facing === 's' || facing === 'n' ? 'x' : 'z'] = (facing === 's' || facing === 'w' ? 1 : -1) * 0.25 * (facing === 'e' || facing === 'w' ? -1 : 1);
  }
}
function tables(x, z, n, color) {
  for (let i = 0; i < n; i++) {
    const tx = x + (i % 2) * 3.4, tz = z + Math.floor(i / 2) * 3;
    box(1.4, 0.1, 1.4, color, tx, 1.0, tz); box(0.15, 1.0, 0.15, '#555', tx, 0.5, tz);
    box(0.6, 0.6, 0.6, '#ffffff', tx - 1.1, 0.3, tz); box(0.6, 0.6, 0.6, '#ffffff', tx + 1.1, 0.3, tz);
    addCollider(tx - 0.75, tx + 0.75, tz - 0.75, tz + 0.75);
  }
}
{
  // Sorveteria
  const sv = building({ name: 'Sorveteria', x: -52, z: 114, w: 16, d: 12, h: 5.5, wall: '#bdf0ff', trim: '#ff7ad9', roof: '#ff7ad9', facing: 's', glass: true, sign: 'SORVETES', signBg: '#ff7ad9', signFg: '#fff', icon: '🍦' });
  awning(sv, 's', 6, '#ff7ad9', '#ffffff');
  box(8, 1.1, 1, '#ffffff', -52, 0.55, 112); addCollider(-56, -48, 111.5, 112.5);
  ['#ff7ad9', '#fff3c0', '#8a5a2b', '#9ad0ff', '#2fdf5b', '#ffd34a'].forEach((c, i) => box(1, 0.3, 0.8, c, -55.5 + i * 1.4, 1.2, 112, scene, false));
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3.4, 10), mat('#e0a050')); cone.rotation.x = Math.PI; cone.position.set(-52, 7.5, 114); cone.userData.noBatch = true; scene.add(cone);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1.4, 14, 10), mat('#ff9ad0')); ball.position.set(-52, 9.6, 114); scene.add(ball);
  places.sorveteria = { x: sv.door.x, z: sv.door.z + 2, label: 'Sorveteria', icon: '🍦' };
  // Pet Shop
  const ps = building({ name: 'Pet Shop', x: -18, z: 114, w: 16, d: 12, h: 5.5, wall: '#ffe0a0', trim: '#2fbf5b', roof: '#2f8f4f', facing: 's', glass: true, sign: 'PET SHOP', signBg: '#2fbf5b', signFg: '#fff', icon: '🐾' });
  awning(ps, 's', 6, '#2fbf5b', '#ffffff');
  for (let i = 0; i < 4; i++) { box(1.6, 0.3, 1.6, ['#ff7ad9', '#3aa0ff', '#ffd34a', '#b05aff'][i], -23.5 + i * 2.4, 0.2, 110); }
  box(1.2, 2.2, 6, '#c98a4a', -11.5, 1.1, 113); addCollider(-12.1, -10.9, 110, 116);
  for (let j = 0; j < 4; j++) box(1, 0.5, 1, ['#ff5a5a', '#3aa0ff', '#2fbf5b', '#ffd34a'][j], -11.5, 2.5, 110.8 + j * 1.5, scene, false);
  places.petshop = { x: ps.door.x, z: ps.door.z + 2, label: 'Pet Shop', icon: '🐾' };
  // Padaria
  const pd = building({ name: 'Padaria', x: 18, z: 114, w: 16, d: 12, h: 5.5, wall: '#f5deb3', trim: '#8a5a2b', roof: '#8a5a2b', facing: 's', glass: true, sign: 'PADARIA', signBg: '#8a5a2b', signFg: '#fff', icon: '🥐' });
  awning(pd, 's', 6, '#c0503a', '#fff3d0');
  box(8, 1.1, 1, '#ffffff', 18, 0.55, 111.5); addCollider(14, 22, 111, 112);
  for (let i = 0; i < 6; i++) box(0.9, 0.35, 0.5, '#d9a066', 14.8 + i * 1.3, 1.3, 111.5, scene, false);
  box(8, 3, 0.8, '#c98a4a', 18, 1.5, 118.5);
  places.padaria = { x: pd.door.x, z: pd.door.z + 2, label: 'Padaria', icon: '🥐' };
  // Pizzaria
  const pz = building({ name: 'Pizzaria', x: 52, z: 114, w: 16, d: 12, h: 5.5, wall: '#fff1e0', trim: '#e33', roof: '#2f8f4f', facing: 's', glass: true, sign: 'PIZZARIA', signBg: '#e33', signFg: '#fff', icon: '🍕' });
  awning(pz, 's', 6, '#e33', '#2fbf5b');
  const oven = new THREE.Mesh(new THREE.SphereGeometry(1.8, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#b0603a')); oven.position.set(56, 0.1, 118); scene.add(oven);
  box(1.2, 0.8, 0.2, '#ff7a1a', 56, 0.6, 116.3, scene, false); circleColliders.push({ x: 56, z: 118, r: 1.8 });
  tables(46, 110, 4, '#e33');
  places.pizzaria = { x: pz.door.x, z: pz.door.z + 2, label: 'Pizzaria', icon: '🍕' };
}
{
  // Posto de gasolina
  const cx = 138, cz = -108;
  box(14, 0.5, 10, '#ffffff', cx, 5.4, cz).userData.noBatch = true;
  box(14.2, 0.6, 0.3, '#e33', cx, 5.4, cz - 5); box(14.2, 0.6, 0.3, '#e33', cx, 5.4, cz + 5);
  for (const [ox, oz] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) { box(0.5, 5.2, 0.5, '#d8dde3', cx + ox, 2.6, cz + oz); circleColliders.push({ x: cx + ox, z: cz + oz, r: 0.4 }); }
  for (const ox of [-2.5, 2.5]) { box(1, 1.8, 0.8, '#e33', cx + ox, 0.9, cz); box(0.8, 0.5, 0.82, '#ffffff', cx + ox, 1.4, cz); addCollider(cx + ox - 0.5, cx + ox + 0.5, cz - 0.4, cz + 0.4); }
  box(10, 0.04, 12, '#6a6e76', cx, 0.04, cz, scene, false);
  const shop = building({ name: 'Conveniência', x: 146, z: -128, w: 12, d: 8, h: 4.5, wall: '#ffffff', trim: '#e33', roof: '#e33', facing: 'w', glass: true, sign: 'POSTO', signBg: '#e33', signFg: '#fff', icon: '⛽' });
  box(0.4, 7, 0.4, '#555', 128, 3.5, -118); box(2.6, 1.6, 0.3, '#e33', 128, 7.5, -118); circleColliders.push({ x: 128, z: -118, r: 0.4 });
  mapRects.push({ x: cx, z: cz, w: 14, d: 10, color: '#e9e9e9' });
  places.posto = { x: cx - 8, z: cz, label: 'Posto', icon: '⛽' };
}
{
  // Hotel com piscina
  const ht = building({ name: 'Hotel', x: -100, z: -100, w: 22, d: 18, h: 13, wall: '#f2e6d0', trim: '#b8902f', roof: '#6a4a2a', facing: 'e', glass: true, sign: 'HOTEL', signBg: '#6a4a2a', signFg: '#ffd34a', icon: '🏨' });
  for (let f = 1; f < 3; f++) box(22.6, 0.3, 18.6, '#b8902f', -100, f * 4.3, -100, scene, false);
  box(2, 0.5, 8, '#c0303a', -98, 0.8, -96); addCollider(-99, -97, -100, -92);
  const pool = new THREE.Mesh(new THREE.BoxGeometry(14, 0.1, 7), new THREE.MeshLambertMaterial({ color: '#3ac0ff', emissive: '#0a3050' }));
  pool.position.set(-100, 0.12, -125); scene.add(pool);
  box(15.5, 0.1, 8.5, '#e8e2d6', -100, 0.07, -125, scene, false);
  for (let i = 0; i < 4; i++) { box(0.8, 0.3, 2, ['#ff7ad9', '#ffd34a', '#3aa0ff', '#2fbf5b'][i], -106 + i * 3.6, 0.3, -119.5); }
  const umb = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.8, 8), mat('#ff5a5a')); umb.position.set(-91, 2.6, -121); scene.add(umb);
  box(0.12, 2.6, 0.12, '#ddd', -91, 1.3, -121);
  mapRects.push({ x: -100, z: -125, w: 14, d: 7, color: '#3ac0ff' });
  places.hotel = { x: ht.door.x + 2, z: ht.door.z, label: 'Hotel', icon: '🏨' };
  // Biblioteca
  const lib = building({ name: 'Biblioteca', x: -138, z: -102, w: 18, d: 16, h: 7, wall: '#c8a07a', trim: '#ffffff', roof: '#6a3a2a', facing: 'w', sign: 'BIBLIOTECA', signBg: '#ffffff', signFg: '#6a3a2a', icon: '📚' });
  for (let i = 0; i < 4; i++) { box(1, 3, 5, '#6a4a2a', -142 + i * 3, 1.5, -106); addCollider(-142.5 + i * 3, -141.5 + i * 3, -108.5, -103.5);
    for (let j = 0; j < 3; j++) box(1.05, 0.5, 4.6, ['#e33', '#3aa0ff', '#2fbf5b', '#ffd34a'][(i + j) % 4], -142 + i * 3, 0.8 + j * 0.9, -106, scene, false); }
  for (const zz of [-108, -96]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 7, 10), mat('#ffffff')); c.position.set(-148, 3.5, zz); scene.add(c); circleColliders.push({ x: -148, z: zz, r: 0.5 }); }
  places.biblioteca = { x: lib.door.x - 2, z: lib.door.z, label: 'Biblioteca', icon: '📚' };
}
{
  // Prédios de apartamentos
  for (const [ax, color, trim] of [[98, '#f4f4f2', '#2b2b30'], [134, '#ffd6c0', '#8a4a3a']]) {
    const ap = building({ name: 'Apartamentos', x: ax, z: 94, w: 18, d: 14, h: 18, wall: color, trim, roof: trim, facing: 'n', windows: false, sign: 'APARTAMENTOS', signBg: trim, signFg: '#fff', icon: '🏢' });
    for (let f = 0; f < 4; f++) {
      const y = 5.5 + f * 3.4;
      for (let k = 0; k < 4; k++) {
        const wx = ax - 6.75 + k * 4.5;
        box(2.6, 1.8, 0.12, trim, wx, y, 86.8, scene, false); box(2.3, 1.5, 0.16, glassMat, wx, y, 86.75, scene, false);
        box(2.6, 1.8, 0.12, trim, wx, y, 101.2, scene, false); box(2.3, 1.5, 0.16, glassMat, wx, y, 101.25, scene, false);
        if (f % 2 === 1) { box(3.4, 0.2, 1.2, trim, wx, y - 1.1, 86.3, scene, false); box(3.4, 0.7, 0.06, glassMat, wx, y - 0.65, 85.75, scene, false); }
      }
      for (let k = 0; k < 3; k++) for (const sx of [-9.06, 9.06]) { box(0.12, 1.8, 2.6, trim, ax + sx, y, 89 + k * 5, scene, false); box(0.16, 1.5, 2.3, glassMat, ax + sx * 1.003, y, 89 + k * 5, scene, false); }
    }
    places['ap' + ax] = { x: ap.door.x, z: ap.door.z - 2, label: 'Apartamentos', icon: '🏢' };
  }
  delete places.ap134;
  // Quadra de esportes
  const qx = 116, qz = 116;
  box(22, 0.06, 12, '#3a7adf', qx, 0.05, qz, scene, false);
  box(18, 0.07, 0.2, '#ffffff', qx, 0.07, qz - 5, scene, false); box(18, 0.07, 0.2, '#ffffff', qx, 0.07, qz + 5, scene, false);
  box(0.2, 0.07, 10, '#ffffff', qx, 0.07, qz, scene, false); box(0.2, 0.07, 10, '#ffffff', qx - 9, 0.07, qz, scene, false); box(0.2, 0.07, 10, '#ffffff', qx + 9, 0.07, qz, scene, false);
  for (const sx of [-1, 1]) {
    box(0.25, 4, 0.25, '#888', qx + sx * 10.2, 2, qz); box(0.1, 1.4, 2, '#ffffff', qx + sx * 9.9, 3.8, qz);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 6, 12), mat('#ff7a1a')); hoop.rotation.x = Math.PI / 2; hoop.position.set(qx + sx * 9.3, 3.3, qz); scene.add(hoop);
    circleColliders.push({ x: qx + sx * 10.2, z: qz, r: 0.3 });
  }
  const ballM = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), mat('#ff7a1a')); ballM.position.set(qx + 2, 0.35, qz + 1); scene.add(ballM);
  mapRects.push({ x: qx, z: qz, w: 22, d: 12, color: '#3a7adf' });
  places.quadra = { x: qx, z: qz - 8, label: 'Quadra', icon: '🏀' };
}
// Parque de diversões: roda-gigante e carrossel (dá pra andar!)
const rides = [];
{
  const wx = -112, wz = 104;
  const wheel = new THREE.Group(); wheel.position.set(wx, 14, wz); wheel.userData.noBatch = true; scene.add(wheel);
  const R = 11, N = 10, cabins = [];
  const ringM = mat('#ffffff');
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; const s = box(0.3, 1.8, 0.3, ringM, Math.cos(a) * R, Math.sin(a) * R, 0, wheel, false); s.rotation.z = a; }
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const spoke = box(0.15, R, 0.15, '#ff7ad9', Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0, wheel, false); spoke.rotation.z = a - Math.PI / 2;
    const cab = new THREE.Group(); cab.position.set(Math.cos(a) * R, Math.sin(a) * R, 0); wheel.add(cab);
    const cc = ['#ff5a5a', '#ffd34a', '#3aa0ff', '#2fbf5b', '#b05aff'][i % 5];
    box(1.8, 0.2, 1.6, cc, 0, -1.6, 0, cab); box(1.8, 0.8, 0.12, cc, 0, -1.2, 0.75, cab); box(1.8, 0.8, 0.12, cc, 0, -1.2, -0.75, cab);
    box(1.9, 0.15, 1.7, cc, 0, 0.1, 0, cab); box(0.08, 1.6, 0.08, '#ddd', 0, -0.7, 0, cab, false);
    mergeChildren(cab); cabins.push(cab);
  }
  box(1.2, 1.2, 1.2, '#888', 0, 0, 0, wheel);
  mergeChildren(wheel);
  for (const sz of [-1.2, 1.2]) for (const sx of [-1, 1]) { const leg = box(0.5, 16, 0.5, '#d8dde3', wx + sx * 3.5, 7.3, wz + sz); leg.rotation.z = sx * 0.24; }
  addCollider(wx - 5, wx + 5, wz - 1.6, wz + 1.6);
  box(14, 0.08, 6, '#d8d2c4', wx, 0.05, wz + 5, scene, false);
  rides.push({ name: 'Roda-gigante', icon: '🎡', base: { x: wx, z: wz + 4 }, spin: (t) => { wheel.rotation.z = t * 0.12; cabins.forEach(c => { c.rotation.z = -wheel.rotation.z; }); }, seats: cabins, seatOff: new THREE.Vector3(0, -1.5, 0) });
  // carrossel
  const cxr = -86, czr = 110;
  const car = new THREE.Group(); car.position.set(cxr, 0, czr); car.userData.noBatch = true; scene.add(car);
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.4, 20), mat('#ffd34a')); plat.position.y = 0.3; car.add(plat);
  const top = new THREE.Mesh(new THREE.ConeGeometry(6.6, 2.4, 16), mat('#ff5a8a')); top.position.y = 5.6; car.add(top);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 5, 10), mat('#ffffff')); pole.position.y = 2.6; car.add(pole);
  const horses = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const hg = new THREE.Group(); hg.position.set(Math.cos(a) * 4.3, 1.4, Math.sin(a) * 4.3); hg.rotation.y = -a; car.add(hg);
    const hc = ['#ffffff', '#ffb3d1', '#9ad0ff', '#fff3c0'][i % 4];
    box(0.6, 0.7, 1.6, hc, 0, 0, 0, hg); box(0.5, 0.8, 0.5, hc, 0, 0.6, 0.8, hg); box(0.1, 4.2, 0.1, '#ffd34a', 0, 1.6, 0, hg, false);
    for (const [lx, lz] of [[0.2, 0.6], [-0.2, 0.6], [0.2, -0.6], [-0.2, -0.6]]) box(0.15, 0.7, 0.15, hc, lx, -0.6, lz, hg, false);
    mergeChildren(hg); horses.push(hg);
  }
  circleColliders.push({ x: cxr, z: czr, r: 6.2 });
  rides.push({ name: 'Carrossel', icon: '🎠', group: car, base: { x: cxr + 7.5, z: czr }, spin: (t) => { car.rotation.y = t * 0.6; horses.forEach((h, i) => { h.position.y = 1.4 + Math.sin(t * 2.4 + i) * 0.35; }); }, seats: horses, seatOff: new THREE.Vector3(0, 0.05, 0) });
  // bilheteria e cerca de luzes
  box(3, 3, 3, '#b05aff', -96, 1.5, 124); box(3.4, 0.4, 3.4, '#ffd34a', -96, 3.2, 124); addCollider(-97.5, -94.5, 122.5, 125.5);
  mapRects.push({ x: -100, z: 108, w: 40, d: 26, color: '#ffd8f0' });
  places.diversoes = { x: -100, z: 120, label: 'Diversões', icon: '🎡' };
  for (let i = 0; i < 10; i++) solidTree(rand(-155, -140), rand(84, 122), rand(0.8, 1.2));
}
// Parquinho no parque: balanço (usa o sistema de brinquedos) e escorregador
{
  const sx = 90, sz = -86;
  const frame = new THREE.Group(); frame.position.set(sx, 0, sz); scene.add(frame);
  for (const px of [-4, 4]) for (const pz of [-1.2, 1.2]) { const p = box(0.22, 4.0, 0.22, '#ff7a3a', px, 1.9, pz * 0.9, frame); p.rotation.x = -pz * 0.28; }
  box(8.4, 0.25, 0.25, '#ff7a3a', 0, 3.75, 0, frame);
  circleColliders.push({ x: sx - 4, z: sz, r: 0.5 }, { x: sx + 4, z: sz, r: 0.5 });
  const seats = [], pivots = [];
  for (const [ox, col] of [[-1.8, '#3aa0ff'], [1.8, '#ff5a8a']]) {
    const pv = new THREE.Group(); pv.position.set(sx + ox, 3.7, sz); pv.userData.noBatch = true; scene.add(pv);
    box(0.04, 2.9, 0.04, '#cfd4da', -0.45, -1.45, 0, pv, false); box(0.04, 2.9, 0.04, '#cfd4da', 0.45, -1.45, 0, pv, false);
    box(1.1, 0.12, 0.55, col, 0, -2.9, 0, pv);
    const seat = new THREE.Group(); seat.position.set(0, -2.9, 0); pv.add(seat);
    mergeChildren(pv); pivots.push(pv); seats.push(seat);
  }
  rides.push({ name: 'Balanço', icon: '🪁', base: { x: sx, z: sz + 3.2 }, spin: (t) => { pivots.forEach((p, i) => { p.rotation.x = Math.sin(t * 2.2 + i * 1.7) * 0.75; }); }, seats, seatOff: new THREE.Vector3(0, -0.15, 0) });
  mapRects.push({ x: sx, z: sz, w: 9, d: 3, color: '#ff7a3a' });
}
const slide = { x: 128, z: -86 };
{
  const g = new THREE.Group(); g.position.set(slide.x, 0, slide.z); scene.add(g);
  // escada
  for (const pz of [-0.6, 0.6]) box(0.15, 3.0, 0.15, '#2fbf5b', -3.2, 1.5, pz, g);
  for (let k = 0; k < 6; k++) box(0.12, 0.1, 1.2, '#ffd34a', -3.2, 0.4 + k * 0.45, 0, g);
  // plataforma com telhadinho
  box(1.6, 0.18, 1.6, '#3aa0ff', -2.4, 2.7, 0, g);
  for (const [px, pz] of [[-3.1, -0.7], [-3.1, 0.7], [-1.7, -0.7], [-1.7, 0.7]]) box(0.12, 1.8, 0.12, '#2fbf5b', px, 3.6, pz, g);
  const roofM = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.9, 4), mat('#ff5a5a')); roofM.position.set(-2.4, 4.9, 0); roofM.rotation.y = Math.PI / 4; g.add(roofM);
  // rampa
  const len = Math.hypot(6, 2.4), ang = Math.atan2(2.4, 6);
  const ramp = box(len, 0.14, 1.2, '#ff5a8a', 1.4, 1.5, 0, g); ramp.rotation.z = -ang;
  for (const pz of [-0.62, 0.62]) { const r = box(len, 0.35, 0.08, '#ffd34a', 1.4, 1.7, pz, g); r.rotation.z = -ang; }
  box(1.2, 0.14, 1.2, '#ff5a8a', 4.9, 0.25, 0, g);
  circleColliders.push({ x: slide.x - 2.4, z: slide.z, r: 0.9 });
  mapRects.push({ x: slide.x, z: slide.z, w: 9, d: 2, color: '#ff5a8a' });
}
function startSlide() {
  player.slide = { t: 0 }; mission('slide');
}
function updateSlide(dt) {
  if (!player.slide) return false;
  const s = player.slide; s.t += dt;
  const rig = player.rig;
  let x, y;
  if (s.t < 1.2) { const k = s.t / 1.2; x = slide.x - 3.6; y = k * 2.8; rig.armL.rotation.x = rig.armR.rotation.x = -2.6 + Math.sin(s.t * 14) * 0.4; rig.legL.rotation.x = Math.sin(s.t * 14) * 0.6; rig.legR.rotation.x = -rig.legL.rotation.x; player.heading = Math.PI / 2; }
  else if (s.t < 1.6) { const k = (s.t - 1.2) / 0.4; x = slide.x - 3.6 + k * 1.4; y = 2.8; player.heading = Math.PI / 2; if (!s.whee) { s.whee = true; sfx('boing'); toast('🛝 Uhuuuu!'); } }
  else if (s.t < 2.6) { const k = (s.t - 1.6) / 1.0, e = k * k; x = slide.x - 2.2 + e * 6.6; y = 2.8 - e * 2.4; rig.legL.rotation.x = rig.legR.rotation.x = -1.4; rig.armL.rotation.x = rig.armR.rotation.x = -2.8; }
  else { player.slide = null; player.pos.set(slide.x + 6.2, 0, slide.z); player.vy = 0; return false; }
  player.pos.set(x, y, slide.z);
  rig.group.position.set(x, y + (s.t >= 1.6 ? -0.4 : 0), slide.z); rig.group.rotation.set(0, player.heading, 0);
  return true;
}
// Mobiliário urbano: postes, pontos de ônibus, hidrantes e lixeiras
{
  let k = 0;
  for (const s of roadSegs) {
    const len = s.h ? Math.abs(s.x2 - s.x1) : Math.abs(s.z2 - s.z1);
    const off = s.w / 2 + 1.1;
    for (let d = 10; d < len - 6; d += 26) {
      k++;
      const side = k % 2 ? 1 : -1;
      const x = s.h ? Math.min(s.x1, s.x2) + d : s.x1 + side * off;
      const z = s.h ? s.z1 + side * off : Math.min(s.z1, s.z2) + d;
      if (Math.hypot(x, z) < 40 || !isFreeSpot(x, z, 0.6)) continue;
      if (k % 7 === 0) {
        // ponto de ônibus
        const rx = s.h ? 0 : side, rz = s.h ? side : 0;
        const ax = s.h ? 'x' : 'z';
        const g = new THREE.Group(); g.position.set(x + rx * 0.6, 0, z + rz * 0.6); g.rotation.y = s.h ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI / 2 : -Math.PI / 2); scene.add(g);
        box(3.6, 0.15, 1.6, '#3aa0ff', 0, 2.8, 0, g); box(3.6, 2.6, 0.08, glassMat, 0, 1.4, 0.75, g, false);
        box(0.12, 2.8, 0.12, '#555', -1.7, 1.4, -0.7, g); box(0.12, 2.8, 0.12, '#555', 1.7, 1.4, -0.7, g);
        box(2.8, 0.15, 0.6, '#8a5a2b', 0, 0.6, 0.3, g); box(0.6, 0.6, 0.06, '#ffffff', 2.2, 2.3, -0.7, g, false);
        circleColliders.push({ x: g.position.x, z: g.position.z, r: 1.2 });
        void ax;
      } else if (k % 5 === 0) {
        box(0.5, 0.8, 0.5, '#e33', x, 0.4, z); box(0.7, 0.2, 0.2, '#e33', x, 0.55, z); box(0.3, 0.2, 0.3, '#ffd34a', x, 0.9, z); circleColliders.push({ x, z, r: 0.3 });
      } else if (k % 3 === 0) {
        box(0.6, 1.0, 0.6, '#2f8a4a', x, 0.5, z); box(0.7, 0.1, 0.7, '#226a3a', x, 1.05, z); circleColliders.push({ x, z, r: 0.35 });
      } else lamp(x, z);
    }
  }
}

// ---- Faixas de pedestre, semáforos, flores e arbustos ----------------------
function zebra(cx, cz, horizontal, len = 7) {
  // stripes across a road; horizontal = road runs along x
  for (let k = -3; k <= 3; k++) {
    if (horizontal) box(0.9, 0.03, len, '#f4f4f4', cx + k * 1.6, 0.05, cz, scene, false);
    else box(len, 0.03, 0.9, '#f4f4f4', cx, 0.05, cz + k * 1.6, scene, false);
  }
}
zebra(0, -26, true); zebra(0, 26, true); zebra(-26, 0, false); zebra(26, 0, false);
zebra(0, -36, false); zebra(0, 36, false); zebra(-36, 0, true); zebra(36, 0, true);
const trafficLights = [];
// dois grupos de luzes: as que olham para quem anda no eixo x e as do eixo z
const tlSet = () => ({ r: new THREE.MeshLambertMaterial({ color: '#ff3030', emissive: '#000' }), y: new THREE.MeshLambertMaterial({ color: '#ffd34a', emissive: '#000' }), g: new THREE.MeshLambertMaterial({ color: '#2fdf5b', emissive: '#000' }) });
const tlMats = { x: tlSet(), z: tlSet() };
const CROSSINGS = [[0, 72], [0, -72], [72, 72], [-72, 72], [72, -72], [-72, -72], [72, 0], [-72, 0], [0, 128], [72, 128], [-72, 128]];
const tlSpots = [[-31, -31], [31, -31], [-31, 31], [31, 31]];
for (const [X, Z] of CROSSINGS) {
  const wx = X === 0 ? 10 : 9, wz = Z === 0 ? 10 : 9; // largura da rua vertical (x=X) e horizontal (z=Z)
  zebra(X - wx / 2 - 5.5, Z, true, wz - 1); zebra(X + wx / 2 + 5.5, Z, true, wz - 1);
  zebra(X, Z - wz / 2 - 5.5, false, wx - 1);
  if (Z !== 128) zebra(X, Z + wz / 2 + 5.5, false, wx - 1); // ao sul de z=128 as ruas acabam logo
  tlSpots.push([X + wx / 2 + 1.2, Z + wz / 2 + 1.2], [X - wx / 2 - 1.2, Z - wz / 2 - 1.2]);
}
for (const [x, z] of tlSpots) {
  box(0.3, 4.2, 0.3, '#333a44', x, 2.1, z);
  box(0.8, 2.2, 0.8, '#222', x, 5.2, z);
  for (const [k, c] of [[0, 'r'], [1, 'y'], [2, 'g']]) {
    for (const [ox, oz] of [[0, 0.42], [0, -0.42], [0.42, 0], [-0.42, 0]]) {
      const m = box(ox ? 0.05 : 0.45, 0.45, oz ? 0.05 : 0.45, tlMats[ox ? 'x' : 'z'][c], x + ox, 5.9 - k * 0.65, z + oz, scene, false);
    }
  }
  circleColliders.push({ x, z, r: 0.3 });
}
function isFreeSpot(x, z, margin = 2) {
  if (Math.abs(x) < 26 + margin && Math.abs(z) < 26 + margin) return false;
  for (const r of mapRects) if (Math.abs(x - r.x) < r.w / 2 + margin && Math.abs(z - r.z) < r.d / 2 + margin) return false;
  for (const c of circleColliders) if (Math.hypot(x - c.x, z - c.z) < c.r + margin) return false;
  if (inLake(x, z, 9 + margin)) return false;
  return true;
}
{
  const flowerColors = ['#ff5a8a', '#ffd34a', '#ffffff', '#b05aff', '#ff7a3a', '#3aa0ff'];
  let placed = 0;
  for (let tries = 0; tries < 4000 && placed < 420; tries++) {
    const x = rand(-WORLD + 8, WORLD - 8), z = rand(-WORLD + 8, WORLD - 8);
    if (!isFreeSpot(x, z, 1.5)) continue;
    placed++;
    if (placed % 9 === 0) { box(rand(1.2, 2), rand(0.8, 1.3), rand(1.2, 2), placed % 2 ? '#2f9a3a' : '#3fae45', x, 0.5, z); continue; }
    box(0.35, 0.35, 0.35, flowerColors[placed % flowerColors.length], x, 0.25, z, scene, false);
    box(0.12, 0.25, 0.12, '#2f8a2a', x, 0.1, z, scene, false);
  }
  // street trees along the avenues
  for (let k = 40; k < 135; k += 14) {
    for (const [x, z] of [[7.5, k], [-7.5, k], [7.5, -k], [-7.5, -k], [k, 7.5], [k, -7.5], [-k, 7.5], [-k, -7.5]]) {
      if (isFreeSpot(x, z, 0.8)) solidTree(x, z, 0.75);
    }
  }
  // flower ring around the fountain
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2;
    box(0.4, 0.4, 0.4, flowerColors[k % flowerColors.length], Math.cos(a) * 6.2, 0.25, Math.sin(a) * 6.2, scene, false);
  }
}

// ---- Água do chafariz -----------------------------------------------------
const spray = (() => {
  const N = 160;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dot = canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
  const m = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#cfeeff', size: 0.45, map: dot, transparent: true, depthWrite: false, opacity: 0.9 }));
  m.frustumCulled = false;
  scene.add(m);
  const reset = (i) => {
    const a = Math.random() * Math.PI * 2, sp = rand(1.2, 2.4);
    pos[i * 3] = 0; pos[i * 3 + 1] = 3.3; pos[i * 3 + 2] = 0;
    vel[i * 3] = Math.cos(a) * sp; vel[i * 3 + 1] = rand(3, 5); vel[i * 3 + 2] = Math.sin(a) * sp;
  };
  for (let i = 0; i < N; i++) { reset(i); pos[i * 3 + 1] = rand(1, 4); }
  return {
    update(dt) {
      for (let i = 0; i < N; i++) {
        vel[i * 3 + 1] -= 9.8 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 1.0) reset(i);
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
})();

// ---- Céu: degradê, sol, lua, estrelas e nuvens ----------------------------
const skyUniforms = { top: { value: new THREE.Color('#3d8fe0') }, bottom: { value: new THREE.Color('#bfe6ff') } };
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), new THREE.ShaderMaterial({
  uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vDir; void main(){ float h = clamp(vDir.y * 1.6, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.7)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
}));
skyDome.renderOrder = -10; skyDome.userData.noBatch = true;
scene.add(skyDome);
function glowSprite(inner, outer, size) {
  const tex = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, inner); gr.addColorStop(0.35, inner); gr.addColorStop(0.5, outer); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true }));
  s.scale.set(size, size, 1);
  scene.add(s);
  return s;
}
const sunSprite = glowSprite('#fffbe0', 'rgba(255,220,120,0.5)', 90);
const moonSprite = glowSprite('#f4f6ff', 'rgba(180,200,255,0.25)', 50);
const stars = (() => {
  const N = 700, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, y = rand(0.08, 1);
    const r = Math.sqrt(1 - y * y);
    pos[i * 3] = Math.cos(a) * r * 450; pos[i * 3 + 1] = y * 450; pos[i * 3 + 2] = Math.sin(a) * r * 450;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  p.frustumCulled = false; p.renderOrder = -9;
  scene.add(p);
  return p;
})();
const clouds = [];
const cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#555555' });
for (let i = 0; i < 16; i++) {
  const g = new THREE.Group();
  const n = 3 + Math.floor(Math.random() * 3);
  for (let k = 0; k < n; k++) {
    const m = new THREE.Mesh(boxGeo, cloudMat);
    m.scale.set(rand(12, 22), rand(3, 5), rand(10, 16));
    m.position.set(k * rand(7, 11) - n * 4, rand(-1, 1.5), rand(-4, 4));
    g.add(m);
  }
  g.position.set(rand(-300, 300), rand(70, 95), rand(-300, 300));
  g.userData.noBatch = true;
  scene.add(g); clouds.push(g);
}
function updateSky(dt, f, a) {
  const night = 1 - f;
  const dusk = (timeOfDay > 0.68 && timeOfDay < 0.82) || (timeOfDay > 0.1 && timeOfDay < 0.22) ? 1 - Math.abs(f - 0.5) * 2 : 0;
  const top = new THREE.Color('#06102e').lerp(new THREE.Color('#3d8fe0'), f).lerp(new THREE.Color('#5a4a9a'), dusk * 0.5);
  const bottom = new THREE.Color('#1a2650').lerp(new THREE.Color('#bfe6ff'), f).lerp(new THREE.Color('#ff9a62'), dusk * 0.8);
  skyUniforms.top.value.copy(top); skyUniforms.bottom.value.copy(bottom);
  scene.background.copy(bottom); scene.fog.color.copy(bottom);
  skyDome.position.copy(camera.position);
  stars.position.copy(camera.position);
  skyDome.visible = stars.visible = sunSprite.visible = moonSprite.visible = !PARK.on; // no parque o céu é a cúpula dele
  stars.material.opacity = Math.max(0, night - 0.3) * 1.3;
  const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.35).normalize();
  sunSprite.position.copy(camera.position).addScaledVector(dir, 400);
  moonSprite.position.copy(camera.position).addScaledVector(dir, -400);
  sunSprite.visible = !PARK.on && dir.y > -0.1; moonSprite.visible = !PARK.on && -dir.y > -0.1;
  cloudMat.emissive.setScalar(0.12 + 0.3 * f);
  cloudMat.color.setScalar(0.4 + 0.6 * f);
  for (const c of clouds) {
    c.visible = !PARK.on;
    c.position.x += dt * 2.5;
    if (c.position.x - camera.position.x > 320) c.position.x -= 640;
  }
}

// ---------------------------------------------------------------------------
// Chuva de vez em quando e arco-íris depois
// ---------------------------------------------------------------------------
const weather = { state: 'sol', t: rand(150, 260), amt: 0, bow: 0 };
const RAIN_N = 700;
const rainPos = new Float32Array(RAIN_N * 6);
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#9fb8dc', transparent: true, opacity: 0.7 }));
rain.frustumCulled = false; rain.visible = false; rain.userData.noBatch = true; scene.add(rain);
const rainDrops = [];
for (let i = 0; i < RAIN_N; i++) rainDrops.push({ x: rand(-30, 30), y: rand(0, 26), z: rand(-30, 30), v: rand(26, 34) });
const snowPos = new Float32Array(RAIN_N * 3);
const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowDot = canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.35, map: snowDot, transparent: true, depthWrite: false }));
snow.frustumCulled = false; snow.visible = false; snow.userData.noBatch = true; scene.add(snow);
const rainbow = new THREE.Group(); rainbow.visible = false; rainbow.userData.noBatch = true; scene.add(rainbow);
const bowMats = [];
['#ff3b3b', '#ff9a2a', '#ffe23a', '#3ad05a', '#3a9cff', '#4a4adf', '#a24adf'].forEach((c, i) => {
  const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, fog: false, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(120 - i * 3.2, 1.7, 6, 64, Math.PI), m);
  rainbow.add(ring); bowMats.push(m);
});
const RAIN_SKY = new THREE.Color('#7d8a99'), SNOW_SKY = new THREE.Color('#c8d4e2');
function updateWeather(dt) {
  if (!save.rain && weather.state === 'chuva') { weather.state = 'sol'; weather.t = rand(150, 260); }
  weather.t -= dt;
  if (weather.t <= 0) {
    if (weather.state === 'sol') {
      if (save.rain && (!isNight() || xmasOn())) { weather.state = 'chuva'; weather.t = rand(45, 80) * (xmasOn() ? 1.6 : 1); toast(xmasOn() ? '❄️ Começou a nevar! Que lindo!' : '🌧️ Começou a chover! Que tal se abrigar?'); }
      else weather.t = rand(60, 120);
    } else {
      weather.state = 'sol'; weather.t = rand(180, 320);
      if (!isNight() && !xmasOn()) { weather.bow = 40; toast('🌈 Olha o arco-íris!'); sfx('yay'); }
    }
  }
  const want = weather.state === 'chuva' ? 1 : 0;
  weather.amt += (want - weather.amt) * Math.min(1, dt * 0.4);
  const a = weather.amt;
  // céu mais cinza e sol mais fraco com chuva
  if (a > 0.01) {
    const sk = xmasOn() ? SNOW_SKY : RAIN_SKY, kk = xmasOn() && isNight() ? 0.25 : 1;
    scene.background.lerp(sk, a * 0.7 * kk); scene.fog.color.lerp(sk, a * 0.7 * kk);
    skyUniforms.top.value.lerp(sk, a * 0.6 * kk); skyUniforms.bottom.value.lerp(sk, a * 0.6 * kk);
    sun.intensity *= 1 - a * 0.55;
  }
  const snowy = xmasOn();
  rain.visible = a > 0.05 && !snowy && !PRIS.on && !PARK.on;
  snow.visible = a > 0.05 && snowy && !PARK.on && !PRIS.on;
  if (snow.visible) {
    const n = Math.floor(RAIN_N * a * (save.lightLevel >= 2 ? 0.5 : 1));
    const cx = camera.position.x, cz = camera.position.z, cy = Math.max(0, camera.position.y - 6), tt = clock.elapsedTime;
    for (let i = 0; i < RAIN_N; i++) {
      const d = rainDrops[i], o = i * 3;
      if (i >= n) { snowPos[o + 1] = -50; continue; }
      d.y -= d.v * 0.12 * dt;
      if (d.y < 0) { d.y = 26; d.x = rand(-30, 30); d.z = rand(-30, 30); }
      snowPos[o] = cx + d.x + Math.sin(tt * 0.8 + i) * 0.6; snowPos[o + 1] = cy + d.y; snowPos[o + 2] = cz + d.z + Math.cos(tt * 0.6 + i * 1.3) * 0.6;
    }
    snowGeo.attributes.position.needsUpdate = true;
    snow.material.opacity = a;
  }
  if (rain.visible) {
    const n = Math.floor(RAIN_N * a * (save.lightLevel >= 2 ? 0.5 : 1));
    const cx = camera.position.x, cz = camera.position.z, cy = Math.max(0, camera.position.y - 6);
    for (let i = 0; i < RAIN_N; i++) {
      const d = rainDrops[i]; const o = i * 6;
      if (i >= n) { rainPos[o + 1] = rainPos[o + 4] = -50; continue; }
      d.y -= d.v * dt;
      if (d.y < 0) { d.y = 26; d.x = rand(-30, 30); d.z = rand(-30, 30); }
      const x = cx + d.x, z = cz + d.z, y = cy + d.y;
      rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z;
      rainPos[o + 3] = x + 0.08; rainPos[o + 4] = y + 0.9; rainPos[o + 5] = z;
    }
    rainGeo.attributes.position.needsUpdate = true;
    rain.material.opacity = 0.7 * a;
  }
  // arco-íris
  if (weather.bow > 0) {
    weather.bow -= dt;
    const op = Math.min(1, weather.bow / 6, (40 - weather.bow) / 4) * 0.55;
    rainbow.visible = op > 0.01;
    rainbow.position.set(camera.position.x - 120, -10, camera.position.z - 260);
    rainbow.lookAt(camera.position.x, -10, camera.position.z);
    for (const m of bowMats) m.opacity = op;
  } else rainbow.visible = false;
}

// ---------------------------------------------------------------------------
// Batching: junta objetos parados (caixas) em InstancedMesh para o tablet rodar leve
// ---------------------------------------------------------------------------
function batchStatic(only = null) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  const blocked = (o) => { for (let p = o; p; p = p.parent) if (p.userData.noBatch) return true; return false; };
  (only ? { traverse: (f) => only.forEach(f) } : scene).traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || !BATCH_GEOS.has(o.geometry) || Array.isArray(o.material) || blocked(o)) return;
    const key = o.geometry.uuid + o.material.uuid + (o.castShadow ? '|s' : '|n');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let removed = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const im = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
    list.forEach((o, i) => { im.setMatrixAt(i, o.matrixWorld); o.parent.remove(o); });
    im.castShadow = list[0].castShadow; im.receiveShadow = true;
    im.computeBoundingSphere();
    scene.add(im);
    removed += list.length;
  }
  return removed;
}
const batchedCount = batchStatic();

// ---------------------------------------------------------------------------
// Characters (blocky)
// ---------------------------------------------------------------------------
const EXPRESSIONS = [['feliz', 'Feliz', '😄'], ['sorriso', 'Sorriso', '🙂'], ['piscada', 'Piscada', '😉'], ['surpreso', 'Surpreso', '😮'], ['sapeca', 'Sapeca', '😛']];
const faceCache = new Map();
function faceTexture(skin, expr = 'feliz', zombie = false) {
  const key = skin + expr + zombie;
  if (faceCache.has(key)) return faceCache.get(key);
  const t = canvasTex(128, 128, (g) => {
    g.fillStyle = skin; g.fillRect(0, 0, 128, 128);
    if (zombie) {
      g.fillStyle = '#1a1a1a'; g.fillRect(26, 42, 26, 18); g.fillRect(76, 42, 26, 18);
      g.fillStyle = '#e33'; g.fillRect(34, 46, 10, 10); g.fillRect(84, 46, 10, 10);
      g.fillStyle = '#1a1a1a'; g.fillRect(40, 88, 48, 8);
      g.fillStyle = '#eee'; for (let i = 0; i < 4; i++) g.fillRect(44 + i * 11, 88, 6, 8);
      return;
    }
    const eye = (cx, cy, closed) => {
      if (closed) { g.strokeStyle = '#222'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy + 4, 9, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke(); return; }
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(cx, cy, 10, 13, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#222'; g.beginPath(); g.ellipse(cx + 1, cy + 2, 6, 8, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + 3.5, cy - 2, 2.8, 0, Math.PI * 2); g.fill();
    };
    eye(42, 54, expr === 'piscada'); eye(86, 54, false);
    // eyebrows
    g.strokeStyle = '#222'; g.lineWidth = 4; g.lineCap = 'round';
    const browY = expr === 'surpreso' ? 30 : 36;
    g.beginPath(); g.moveTo(32, browY + 2); g.quadraticCurveTo(42, browY - 4, 52, browY + 1); g.stroke();
    g.beginPath(); g.moveTo(76, browY + 1); g.quadraticCurveTo(86, browY - 4, 96, browY + 2); g.stroke();
    // cheeks
    g.fillStyle = 'rgba(255,110,130,0.30)';
    g.beginPath(); g.ellipse(30, 76, 9, 5, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(98, 76, 9, 5, 0, 0, Math.PI * 2); g.fill();
    // mouth
    if (expr === 'feliz' || expr === 'sapeca') {
      g.fillStyle = '#5a1a1a'; g.beginPath(); g.arc(64, 84, 18, 0.1 * Math.PI, 0.9 * Math.PI); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.fillRect(50, 86, 28, 5);
      g.fillStyle = '#ff6a8a'; g.beginPath(); g.ellipse(64, 97, 9, 6, 0, Math.PI, 0); g.fill();
      if (expr === 'sapeca') { g.fillStyle = '#ff6a8a'; g.beginPath(); g.ellipse(70, 100, 8, 9, 0, 0, Math.PI * 2); g.fill(); }
    } else if (expr === 'surpreso') {
      g.fillStyle = '#5a1a1a'; g.beginPath(); g.ellipse(64, 92, 9, 11, 0, 0, Math.PI * 2); g.fill();
    } else {
      g.strokeStyle = '#5a1a1a'; g.lineWidth = 5; g.beginPath(); g.arc(64, 80, 16, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    }
  });
  faceCache.set(key, t);
  return t;
}
const SHIRT_PATTERNS = [['liso', 'Lisa', '👕'], ['listras', 'Listras', '🦓'], ['estrela', 'Estrela', '⭐'], ['coracao', 'Coração', '❤️'], ['raio', 'Raio', '⚡'], ['bolinhas', 'Bolinhas', '🔴']];
const shirtCache = new Map();
function shirtMaterial(c1, c2, pattern) {
  const key = c1 + c2 + pattern;
  if (shirtCache.has(key)) return shirtCache.get(key);
  let m;
  if (!pattern || pattern === 'liso') m = mat(c1);
  else {
    const tex = canvasTex(128, 128, (g) => {
      g.fillStyle = c1; g.fillRect(0, 0, 128, 128);
      g.fillStyle = c2;
      if (pattern === 'listras') for (let y = 8; y < 128; y += 32) g.fillRect(0, y, 128, 16);
      if (pattern === 'bolinhas') for (let y = 16; y < 128; y += 32) for (let x = 16; x < 128; x += 32) { g.beginPath(); g.arc(x + (y % 64 ? 16 : 0), y, 7, 0, 7); g.fill(); }
      if (pattern === 'estrela') { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 14 : 34, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.closePath(); g.fill(); }
      if (pattern === 'coracao') { g.beginPath(); g.moveTo(64, 96); g.bezierCurveTo(20, 66, 30, 30, 64, 50); g.bezierCurveTo(98, 30, 108, 66, 64, 96); g.fill(); }
      if (pattern === 'raio') { g.beginPath(); g.moveTo(72, 24); g.lineTo(44, 70); g.lineTo(62, 70); g.lineTo(54, 104); g.lineTo(86, 56); g.lineTo(68, 56); g.closePath(); g.fill(); }
    });
    m = new THREE.MeshLambertMaterial({ map: tex });
  }
  shirtCache.set(key, m);
  return m;
}
const GLASSES = [['nenhum', 'Nenhum', '🚫'], ['escuros', 'Escuros', '🕶️'], ['redondos', 'Redondos', '👓'], ['coracao', 'Coração', '💖'], ['nerd', 'Quadrados', '🤓'], ['estrela', 'Estrela', '🌟']];
const SHOE_STYLES = [['tenis', 'Tênis', '👟'], ['luz', 'Tênis de luz', '✨'], ['bota', 'Bota', '🥾'], ['chinelo', 'Chinelo', '🩴'], ['patins', 'Patins', '🛼']];
const SHIRT_STYLES = [['camiseta', 'Camiseta', '👕'], ['moletom', 'Moletom', '🧥'], ['regata', 'Regata', '🎽'], ['cropped', 'Cropped', '👚']];
const PANTS_STYLES = [['calca', 'Calça', '👖'], ['shorts', 'Shorts', '🩳'], ['saia', 'Saia', '👗']];
const ACCESSORIES = [['nenhum', 'Nenhum', '🚫'], ['bone', 'Boné', '🧢'], ['cartola', 'Cartola', '🎩'], ['cowboy', 'Cowboy', '🤠'], ['festa', 'Festa', '🥳'], ['gorro', 'Gorro', '🧶'], ['bruxa', 'Mágico', '🧙'], ['palha', 'Palha', '👒'], ['laco', 'Laço', '🎀'], ['fones', 'Fones', '🎧'], ['coroa', 'Coroa', '👑'], ['tiara', 'Tiara', '✨'], ['orelhas', 'Orelhas de gato', '🐱'], ['colar', 'Colar', '📿']];
const HATS = new Set(['bone', 'cartola', 'cowboy', 'festa', 'gorro', 'bruxa', 'palha']);
const RIG_SCALE = 0.75; // bonecos menores que as casas e portas (como nos jogos de blocos)
function makeRig(look, zombie = false) {
  const g = new THREE.Group(); g.scale.setScalar(RIG_SCALE);
  const skinM = mat(look.skin);
  const shirtM = mat(look.shirt);
  const pantsM = mat(look.pants);
  const legGeo = new THREE.BoxGeometry(0.48, 1.0, 0.48); legGeo.translate(0, -0.5, 0);
  const armGeo = new THREE.BoxGeometry(0.46, 1.0, 0.46); armGeo.translate(0, -0.45, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.5), shirtM); torso.position.y = 1.5;
  const legL = new THREE.Mesh(legGeo, pantsM); legL.position.set(-0.25, 1.0, 0);
  const legR = new THREE.Mesh(legGeo, pantsM); legR.position.set(0.25, 1.0, 0);
  const armL = new THREE.Mesh(armGeo, zombie ? skinM : shirtM); armL.position.set(-0.74, 1.95, 0);
  const armR = new THREE.Mesh(armGeo, zombie ? skinM : shirtM); armR.position.set(0.74, 1.95, 0);
  // hands
  if (!zombie) {
    for (const a of [armL, armR]) { const hnd = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.3, 0.47), skinM); hnd.position.y = -0.82; a.add(hnd); }
  }
  if (!zombie) {
    for (const l of [legL, legR]) { const sh = new THREE.Group(); sh.position.set(0, -0.97, 0.07); l.add(sh); }
  }
  const faceM = new THREE.MeshLambertMaterial({ map: faceTexture(look.skin, look.expr || 'feliz', zombie) });
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.72), [skinM, skinM, skinM, skinM, faceM, skinM]);
  head.position.y = 2.38;
  for (const p of [torso, legL, legR, armL, armR, head]) { p.castShadow = true; g.add(p); }
  const rig = { group: g, torso, legL, legR, armL, armR, head, accessories: [], phase: 0, attack: 0 };
  if (!zombie) dressRig(rig, look);
  return rig;
}
const JOBS = {
  cidadao: { label: 'Cidadão', icon: '🙂', shirt: null, pants: null, hat: null },
  policial: { label: 'Policial', icon: '👮', shirt: '#1f3f8f', pants: '#14254f', hat: 'policial' },
  medico: { label: 'Médico(a)', icon: '🧑‍⚕️', shirt: '#f4f4f4', pants: '#7fb8d8', hat: 'medico' },
  bombeiro: { label: 'Bombeiro(a)', icon: '🧑‍🚒', shirt: '#d63a2f', pants: '#3a3a3a', hat: 'bombeiro' },
  cozinheiro: { label: 'Cozinheiro(a)', icon: '🧑‍🍳', shirt: '#ffffff', pants: '#333', hat: 'chef' },
  construtor: { label: 'Construtor(a)', icon: '👷', shirt: '#ff9a3a', pants: '#3a5a8a', hat: 'capacete' },
  piloto: { label: 'Piloto', icon: '🧑‍✈️', shirt: '#ffffff', pants: '#1d2b3a', hat: 'piloto' },
  professor: { label: 'Professor(a)', icon: '🧑‍🏫', shirt: '#8a5ad8', pants: '#3a3a5a', hat: null },
  motorista: { label: 'Motorista de ônibus', icon: '🚌', shirt: '#2a7a5a', pants: '#2b3a55', hat: 'motorista' },
  salvavidas: { label: 'Salva-vidas', icon: '🛟', shirt: '#ff3a3a', pants: '#ffd34a', hat: 'salvavidas' },
  carteiro: { label: 'Carteiro(a)', icon: '📮', shirt: '#ffd34a', pants: '#1f3f8f', hat: 'carteiro' },
};
function dressRig(rig, look) {
  for (const a of rig.accessories) a.parent && a.parent.remove(a);
  rig.accessories = [];
  const job = JOBS[look.job] || JOBS.cidadao;
  const shirt = job.shirt || look.shirt, pants = job.pants || look.pants;
  const pattern = job.shirt ? 'liso' : (look.shirtPattern || 'liso');
  rig.torso.material = shirtMaterial(shirt, look.shirt2 || '#ffffff', pattern);
  const armM = pattern === 'listras' ? rig.torso.material : mat(shirt);
  rig.armL.material = armM; rig.armR.material = armM;
  rig.legL.material = mat(pants); rig.legR.material = mat(pants);
  if (look.skin !== undefined && !job.shirt) {
    const skinM2 = mat(look.skin), dk = new THREE.Color(shirt).multiplyScalar(0.75).getStyle();
    const tb = (w, h, d, c, x, y, z, parent = rig.torso) => { const m = box(w, h, d, c, x, y, z, parent); rig.accessories.push(m); return m; };
    const ss = look.shirtStyle || 'camiseta';
    if (ss === 'regata') { rig.armL.material = skinM2; rig.armR.material = skinM2; }
    if (ss === 'moletom') {
      tb(0.86, 0.42, 0.22, dk, 0, 0.62, -0.32); tb(0.6, 0.3, 0.06, dk, 0, -0.22, 0.27);
      tb(0.05, 0.3, 0.05, '#ffffff', -0.12, 0.3, 0.27); tb(0.05, 0.3, 0.05, '#ffffff', 0.12, 0.3, 0.27);
      for (const a of [rig.armL, rig.armR]) { const cuff = box(0.48, 0.12, 0.48, dk, 0, -0.62, 0, a); rig.accessories.push(cuff); }
    }
    if (ss === 'cropped') tb(1.01, 0.26, 0.51, skinM2, 0, -0.38, 0);
    const ps = job.pants ? 'calca' : (look.pantsStyle || 'calca');
    if (ps === 'shorts') for (const l of [rig.legL, rig.legR]) { const m = box(0.49, 0.5, 0.49, skinM2, 0, -0.72, 0, l); rig.accessories.push(m); }
    if (ps === 'saia') { tb(1.12, 0.5, 0.62, pants, 0, -0.62, 0); for (const l of [rig.legL, rig.legR]) { const m = box(0.49, 0.62, 0.49, skinM2, 0, -0.66, 0, l); rig.accessories.push(m); } }
  }
  const shoeC = look.shoes || '#ffffff', shoeStyle = look.shoeStyle || 'tenis';
  for (const l of [rig.legL, rig.legR]) {
    const g = l.children[0]; if (!g) continue;
    while (g.children.length) g.remove(g.children[0]);
    const sb = (w, h, d, c, x, y, z) => box(w, h, d, c, x, y, z, g);
    if (shoeStyle === 'tenis') { sb(0.52, 0.12, 0.62, '#ffffff', 0, -0.05, 0); sb(0.5, 0.14, 0.6, shoeC, 0, 0.08, 0); sb(0.3, 0.06, 0.2, '#ffffff', 0, 0.17, 0.08); }
    if (shoeStyle === 'luz') { sb(0.52, 0.12, 0.62, '#ffffff', 0, -0.05, 0); sb(0.5, 0.14, 0.6, shoeC, 0, 0.08, 0); const gl = sb(0.54, 0.05, 0.64, new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: shoeC, emissiveIntensity: 1.2 }), 0, -0.1, 0); gl.userData.glow = true; }
    if (shoeStyle === 'bota') { sb(0.52, 0.12, 0.62, '#3a2a1a', 0, -0.05, 0); sb(0.5, 0.42, 0.56, shoeC, 0, 0.2, -0.02); sb(0.52, 0.06, 0.58, '#3a2a1a', 0, 0.42, -0.02); }
    if (shoeStyle === 'chinelo') { sb(0.5, 0.08, 0.62, shoeC, 0, -0.06, 0); sb(0.44, 0.05, 0.08, '#ffffff', 0, 0.0, 0.16); }
    if (shoeStyle === 'patins') { sb(0.5, 0.16, 0.6, shoeC, 0, 0.06, 0); sb(0.14, 0.14, 0.14, '#333', -0.16, -0.14, 0.18); sb(0.14, 0.14, 0.14, '#333', 0.16, -0.14, 0.18); sb(0.14, 0.14, 0.14, '#333', -0.16, -0.14, -0.18); sb(0.14, 0.14, 0.14, '#333', 0.16, -0.14, -0.18); }
  }
  const add = (w, h, d, color, x, y, z) => { const m = box(w, h, d, color, x, y, z, rig.head); rig.accessories.push(m); return m; };
  const hair = look.hairColor;
  const acc = look.accessory || 'nenhum', accC = look.accColor || '#ff4a4a';
  const hatOn = !!job.hat && job.hat !== 'medico' || HATS.has(acc);
  if (!hatOn) {
    const top = () => { add(0.82, 0.3, 0.82, hair, 0, 0.4, -0.02); add(0.84, 0.16, 0.2, hair, 0, 0.3, 0.33); };
    if (look.hair === 'curto') { top(); add(0.84, 0.5, 0.3, hair, 0, 0.12, -0.3); }
    if (look.hair === 'comprido') { top(); add(0.84, 1.0, 0.26, hair, 0, -0.14, -0.33); add(0.18, 0.9, 0.62, hair, -0.42, -0.08, -0.12); add(0.18, 0.9, 0.62, hair, 0.42, -0.08, -0.12); }
    if (look.hair === 'moicano') { add(0.2, 0.5, 0.82, hair, 0, 0.52, 0); add(0.84, 0.3, 0.3, hair, 0, 0.12, -0.3); }
    if (look.hair === 'tranca') { top(); add(0.84, 0.5, 0.3, hair, 0, 0.12, -0.3); add(0.26, 1.0, 0.26, hair, 0, -0.3, -0.5); add(0.3, 0.12, 0.3, accC, 0, -0.78, -0.5); }
    if (look.hair === 'coque') { top(); add(0.84, 0.5, 0.3, hair, 0, 0.12, -0.3); add(0.4, 0.4, 0.4, hair, 0, 0.62, -0.12); }
    if (look.hair === 'chiquinhas') { top(); add(0.84, 0.4, 0.3, hair, 0, 0.16, -0.3); add(0.26, 0.7, 0.26, hair, -0.48, -0.06, -0.12); add(0.26, 0.7, 0.26, hair, 0.48, -0.06, -0.12); add(0.3, 0.1, 0.3, accC, -0.48, 0.28, -0.12); add(0.3, 0.1, 0.3, accC, 0.48, 0.28, -0.12); }
    if (look.hair === 'cacheado') { add(0.96, 0.5, 0.96, hair, 0, 0.44, -0.02); add(0.2, 0.6, 0.8, hair, -0.46, 0.08, -0.06); add(0.2, 0.6, 0.8, hair, 0.46, 0.08, -0.06); add(0.9, 0.5, 0.24, hair, 0, 0.08, -0.4); add(0.6, 0.2, 0.2, hair, 0, 0.3, 0.33); }
    if (look.hair === 'baguncado') { top(); add(0.84, 0.5, 0.3, hair, 0, 0.12, -0.3); for (const [x, y, zz, r] of [[-0.25, 0.6, 0.15, 0.5], [0.05, 0.64, 0.22, -0.3], [0.28, 0.58, 0.1, -0.6], [-0.1, 0.62, -0.15, 0.2], [0.2, 0.6, -0.25, -0.2]]) { const t = add(0.32, 0.22, 0.32, hair, x, y, zz); t.rotation.z = r; t.rotation.x = 0.3; } add(0.5, 0.18, 0.16, hair, -0.12, 0.25, 0.36).rotation.z = 0.25; }
    if (look.hair === 'ondulado') { add(0.88, 0.32, 0.86, hair, 0, 0.42, -0.02); add(0.86, 0.16, 0.2, hair, 0.08, 0.3, 0.34); add(0.96, 0.7, 0.3, hair, 0, -0.05, -0.36); add(1.04, 0.5, 0.36, hair, 0, -0.55, -0.32); for (const sx of [-1, 1]) { add(0.22, 0.75, 0.6, hair, sx * 0.47, 0.0, -0.1); add(0.26, 0.5, 0.5, hair, sx * 0.5, -0.55, -0.05); } }
    if (look.hair === 'arcoiris') { top(); const rb = ['#ff5a8a', '#ffb43a', '#ffe14a', '#5ad06a', '#4ab0ff', '#b07aff']; rb.forEach((c, i) => { add(0.15, 1.1, 0.28, c, -0.42 + i * 0.168, -0.2, -0.34); }); for (const sx of [-1, 1]) { add(0.18, 0.95, 0.6, sx < 0 ? '#ff9ad0' : '#9ad0ff', sx * 0.43, -0.12, -0.1); } }
    if (look.hair === 'espetado') { add(0.82, 0.22, 0.82, hair, 0, 0.4, -0.02); for (const [x, zz] of [[-0.22, 0.1], [0, -0.05], [0.22, 0.12], [0.1, -0.25], [-0.12, -0.25]]) add(0.2, 0.42, 0.2, hair, x, 0.62, zz); add(0.84, 0.4, 0.3, hair, 0, 0.14, -0.3); }
  } else if (look.hair !== 'nenhum' && look.hair !== 'moicano' && look.hair !== 'espetado') {
    add(0.84, 0.4, 0.3, hair, 0, 0.1, -0.3);
    if (look.hair === 'comprido' || look.hair === 'ondulado' || look.hair === 'arcoiris') { add(0.18, 0.8, 0.62, hair, -0.42, -0.1, -0.12); add(0.18, 0.8, 0.62, hair, 0.42, -0.1, -0.12); }
  }
  if (!job.hat || job.hat === 'medico') {
    if (acc === 'bone') { add(0.84, 0.3, 0.84, accC, 0, 0.42, 0); add(0.84, 0.07, 0.44, accC, 0, 0.3, 0.6); add(0.3, 0.3, 0.06, '#ffffff', 0, 0.42, 0.44); }
    if (acc === 'cartola') { add(1.0, 0.07, 1.0, '#222', 0, 0.38, 0); add(0.7, 0.8, 0.7, '#222', 0, 0.8, 0); add(0.74, 0.14, 0.74, accC, 0, 0.5, 0); }
    if (acc === 'cowboy') { add(1.2, 0.07, 1.1, '#8a5a2b', 0, 0.38, 0); add(0.14, 0.2, 1.1, '#8a5a2b', -0.55, 0.48, 0); add(0.14, 0.2, 1.1, '#8a5a2b', 0.55, 0.48, 0); add(0.64, 0.42, 0.74, '#8a5a2b', 0, 0.6, 0); add(0.68, 0.1, 0.78, accC, 0, 0.44, 0); }
    if (acc === 'festa') { add(0.6, 0.25, 0.6, accC, 0, 0.47, 0); add(0.42, 0.25, 0.42, '#ffd34a', 0, 0.72, 0); add(0.26, 0.25, 0.26, accC, 0, 0.97, 0); add(0.18, 0.18, 0.18, '#ffffff', 0, 1.16, 0); }
    if (acc === 'gorro') { add(0.86, 0.42, 0.86, accC, 0, 0.4, 0); add(0.9, 0.16, 0.9, '#ffffff', 0, 0.22, 0); add(0.3, 0.3, 0.3, '#ffffff', 0, 0.72, 0); }
    if (acc === 'bruxa') { add(1.3, 0.07, 1.3, '#2a1a4a', 0, 0.38, 0); add(0.7, 0.4, 0.7, '#2a1a4a', 0, 0.6, 0); add(0.5, 0.4, 0.5, '#2a1a4a', 0, 1.0, 0); add(0.3, 0.4, 0.3, '#2a1a4a', 0, 1.4, 0); add(0.74, 0.12, 0.74, accC, 0, 0.46, 0); add(0.16, 0.16, 0.05, '#ffd34a', 0, 0.9, 0.26); }
    if (acc === 'palha') { add(1.3, 0.06, 1.3, '#ffe08a', 0, 0.38, 0); add(0.72, 0.36, 0.72, '#ffe08a', 0, 0.56, 0); add(0.76, 0.1, 0.76, accC, 0, 0.46, 0); }
    if (acc === 'laco') { add(0.26, 0.24, 0.2, accC, 0.24, 0.6, -0.05); add(0.26, 0.24, 0.2, accC, 0.52, 0.6, -0.05); add(0.1, 0.14, 0.22, '#ffffff', 0.38, 0.6, -0.05); }
    if (acc === 'fones') { add(0.9, 0.1, 0.32, '#333', 0, 0.44, 0); add(0.16, 0.34, 0.34, accC, -0.45, 0.04, 0); add(0.16, 0.34, 0.34, accC, 0.45, 0.04, 0); }
    if (acc === 'coroa') { add(0.84, 0.2, 0.84, '#ffd34a', 0, 0.58, 0); for (const [x, zz] of [[-0.3, 0.3], [0.3, 0.3], [-0.3, -0.3], [0.3, -0.3], [0, 0.4]]) add(0.14, 0.24, 0.14, '#ffd34a', x, 0.78, zz); add(0.12, 0.12, 0.12, accC, 0, 0.9, 0.4); }
    if (acc === 'orelhas') { for (const sx of [-1, 1]) { const e = add(0.26, 0.3, 0.12, accC, sx * 0.26, 0.5, 0); e.rotation.z = sx * -0.2; add(0.13, 0.16, 0.05, '#ffb3d1', sx * 0.26, 0.48, 0.06); } }
    if (acc === 'colar') { const ch = box(0.6, 0.05, 0.05, '#ffd34a', 0, 0.42, 0.27, rig.torso); ch.rotation.z = 0; rig.accessories.push(ch); const pe = box(0.14, 0.2, 0.06, accC, 0, 0.22, 0.28, rig.torso); rig.accessories.push(pe); const l1 = box(0.04, 0.24, 0.04, '#ffd34a', -0.16, 0.32, 0.27, rig.torso); l1.rotation.z = -0.6; rig.accessories.push(l1); const l2 = box(0.04, 0.24, 0.04, '#ffd34a', 0.16, 0.32, 0.27, rig.torso); l2.rotation.z = 0.6; rig.accessories.push(l2); }
    if (acc === 'tiara') { add(0.86, 0.1, 0.12, accC, 0, 0.46, 0.22); add(0.14, 0.2, 0.14, '#ffd34a', 0, 0.58, 0.22); }
  }
  const gl = look.glasses || 'nenhum', gc = look.glassesColor || '#ff4a4a';
  if (gl !== 'nenhum') { add(0.06, 0.06, 0.4, gl === 'escuros' ? '#ffffff' : gc, -0.38, 0.08, 0.18); add(0.06, 0.06, 0.4, gl === 'escuros' ? '#ffffff' : gc, 0.38, 0.08, 0.18); }
  if (gl === 'escuros') { add(0.8, 0.2, 0.07, '#ffffff', 0, 0.06, 0.38); add(0.3, 0.14, 0.09, '#111', -0.2, 0.06, 0.4); add(0.3, 0.14, 0.09, '#111', 0.2, 0.06, 0.4); }
  if (gl === 'redondos') { for (const x of [-0.2, 0.2]) { add(0.3, 0.3, 0.06, gc, x, 0.06, 0.38); add(0.2, 0.2, 0.09, '#cfe8ff', x, 0.06, 0.39); } add(0.12, 0.05, 0.06, gc, 0, 0.1, 0.38); }
  if (gl === 'nerd') { for (const x of [-0.2, 0.2]) { add(0.34, 0.28, 0.08, gc, x, 0.06, 0.38); add(0.24, 0.18, 0.1, '#cfe8ff', x, 0.06, 0.39); } add(0.1, 0.06, 0.08, gc, 0, 0.1, 0.38); }
  if (gl === 'coracao') { for (const x of [-0.2, 0.2]) { const d = add(0.22, 0.22, 0.08, gc, x, 0.03, 0.38); d.rotation.z = Math.PI / 4; add(0.12, 0.12, 0.08, gc, x - 0.07, 0.14, 0.38); add(0.12, 0.12, 0.08, gc, x + 0.07, 0.14, 0.38); } add(0.12, 0.05, 0.06, gc, 0, 0.08, 0.38); }
  if (gl === 'estrela') { for (const x of [-0.2, 0.2]) { add(0.26, 0.26, 0.08, gc, x, 0.06, 0.38); const d = add(0.26, 0.26, 0.08, gc, x, 0.06, 0.38); d.rotation.z = Math.PI / 4; add(0.12, 0.12, 0.1, '#cfe8ff', x, 0.06, 0.4); } add(0.12, 0.05, 0.06, gc, 0, 0.1, 0.38); }
  if (job.hat === 'policial') { add(0.8, 0.25, 0.8, '#14254f', 0, 0.45, 0); add(0.8, 0.06, 0.35, '#111', 0, 0.34, 0.5); add(0.18, 0.18, 0.05, '#ffd34a', 0, 0.48, 0.41); }
  if (job.hat === 'bombeiro') { add(0.86, 0.32, 0.86, '#ffd34a', 0, 0.46, 0); add(0.9, 0.06, 1.0, '#ffd34a', 0, 0.32, 0.05); }
  if (job.hat === 'chef') { add(0.7, 0.6, 0.7, '#fff', 0, 0.64, 0); }
  if (job.hat === 'capacete') { add(0.84, 0.3, 0.84, '#ffd34a', 0, 0.45, 0); add(0.84, 0.05, 0.3, '#ffd34a', 0, 0.33, 0.5); }
  if (job.hat === 'motorista') { add(0.8, 0.22, 0.8, '#2a7a5a', 0, 0.45, 0); add(0.8, 0.06, 0.35, '#1d2b3a', 0, 0.34, 0.5); }
  if (job.hat === 'salvavidas') { add(0.8, 0.2, 0.8, '#ff3a3a', 0, 0.44, 0); add(0.8, 0.05, 0.4, '#ff3a3a', 0, 0.34, 0.52); }
  if (job.hat === 'carteiro') { add(0.8, 0.22, 0.8, '#1f3f8f', 0, 0.45, 0); add(0.8, 0.06, 0.35, '#1f3f8f', 0, 0.34, 0.5); add(0.2, 0.14, 0.05, '#ffd34a', 0, 0.48, 0.41); }
  if (job.hat === 'piloto') { add(0.8, 0.22, 0.8, '#1d2b3a', 0, 0.45, 0); add(0.3, 0.12, 0.05, '#ffd34a', 0, 0.48, 0.41); }
  if (job.hat === 'medico') { const st = box(0.9, 0.08, 0.08, '#555', 0, -0.35, 0.3, rig.torso); rig.accessories.push(st); }
  if (look.skin !== undefined) {
    const skinM = mat(look.skin);
    rig.head.material = [skinM, skinM, skinM, skinM, new THREE.MeshLambertMaterial({ map: faceTexture(look.skin, look.expr || 'feliz') }), skinM];
    if (rig.armL.children[0]) rig.armL.children[0].material = skinM; if (rig.armR.children[0]) rig.armR.children[0].material = skinM;
  }
  const merged = mergeChildren(rig.head);
  rig.accessories = rig.accessories.filter(a => a.parent).concat(merged);
  for (const l of [rig.legL, rig.legR]) if (l.children[0]) mergeChildren(l.children[0]);
}
function animateRig(rig, speed, dt, zombie = false) {
  rig.phase += dt * speed * 1.6;
  const s = Math.sin(rig.phase) * Math.min(1, speed / 4) * 0.8;
  rig.legL.rotation.x = s; rig.legR.rotation.x = -s;
  if (zombie) { rig.armL.rotation.x = -1.5 + s * 0.2; rig.armR.rotation.x = -1.5 - s * 0.2; return; }
  rig.armL.rotation.x = -s;
  if (rig.attack > 0) { rig.attack -= dt; rig.armR.rotation.x = -2.2 * Math.sin((rig.attack / 0.3) * Math.PI); }
  else rig.armR.rotation.x = s;
}

// ---------------------------------------------------------------------------
// Player
// ---------------------------------------------------------------------------
const player = {
  rig: makeRig(save),
  pos: new THREE.Vector3(0, 0, 12), vy: 0, heading: Math.PI, onGround: true,
  hearts: 5, maxHearts: 5, invuln: 0, vehicle: null, inside: null, sleeping: 0,
};
scene.add(player.rig.group);
let nameTag = textSprite(save.name || 'Jogador');
nameTag.position.y = 3.4; player.rig.group.add(nameTag);
// ---- Itens de costas (loja): asas, capa, mochila e mochila a jato ---------
const BACKS = [
  ['nenhum', 'Nada', '🚫', 0], ['mochila', 'Mochila', '🎒', 10], ['capa', 'Capa de herói (corre mais!)', '🦸', 15],
  ['asas', 'Asas de fada (plana!)', '🧚', 25], ['anjo', 'Asas de anjo (plana!)', '👼', 25], ['jato', 'Mochila a jato (voa!)', '🚀', 60],
];
function dressBack(rig, look) {
  if (rig.backG) { rig.torso.remove(rig.backG); rig.backG = null; }
  const kind = look.back || 'nenhum';
  rig.backKind = kind;
  if (kind === 'nenhum') return;
  const g = new THREE.Group(); g.position.set(0, 0, -0.27); rig.torso.add(g); rig.backG = g;
  const b = (w, h, d, c, x, y, z, p = g) => box(w, h, d, c, x, y, z, p, false);
  rig.backParts = [];
  if (kind === 'mochila') {
    const c = look.accColor || '#ff4a4a';
    b(0.8, 0.85, 0.38, c, 0, -0.05, -0.18); b(0.82, 0.3, 0.4, new THREE.Color(c).multiplyScalar(0.75).getStyle(), 0, 0.3, -0.18); b(0.5, 0.3, 0.06, '#ffffff', 0, -0.2, -0.39);
    for (const sx of [-0.25, 0.25]) b(0.1, 0.9, 0.04, '#333', sx, 0.0, 0.54);
  }
  if (kind === 'capa') {
    // capa em 5 pedaços ligados (cada um balança um pouco depois do outro: fica fluida)
    const red = mat('#d62a3a'), red2 = mat('#b01e2c');
    b(1.0, 0.12, 0.3, red, 0, 0.5, 0.1); // gola nos ombros
    let parent = g, y0 = 0.48;
    for (let i = 0; i < 5; i++) {
      const pv = new THREE.Group(); pv.position.set(0, i === 0 ? y0 : -0.36, i === 0 ? -0.02 : 0); parent.add(pv);
      const w = 0.98 + i * 0.09; box(w, 0.38, 0.05, i % 2 ? red2 : red, 0, -0.18, 0, pv, false);
      if (i === 1) box(0.36, 0.34, 0.06, '#ffd34a', 0, -0.18, -0.03, pv, false);
      rig.backParts.push(pv); parent = pv;
    }
  }
  if (kind === 'asas' || kind === 'anjo') {
    const m1 = kind === 'asas' ? new THREE.MeshLambertMaterial({ color: '#ff9ad8', transparent: true, opacity: 0.8, emissive: '#5a2a5a' }) : mat('#ffffff');
    const m2 = kind === 'asas' ? new THREE.MeshLambertMaterial({ color: '#b08aff', transparent: true, opacity: 0.8, emissive: '#2a2a5a' }) : mat('#e8eef8');
    for (const sx of [-1, 1]) {
      const pv = new THREE.Group(); pv.position.set(sx * 0.12, 0.2, -0.05); g.add(pv);
      if (kind === 'asas') {
        const up = b(1.1, 0.9, 0.04, m1, sx * 0.6, 0.35, 0, pv); up.rotation.z = sx * 0.35;
        const lo = b(0.75, 0.65, 0.04, m2, sx * 0.45, -0.35, 0, pv); lo.rotation.z = -sx * 0.4;
      } else {
        for (let k = 0; k < 4; k++) { const f = b(1.25 - k * 0.22, 0.24, 0.08, k % 2 ? m2 : m1, sx * (0.65 - k * 0.08), 0.4 - k * 0.24, 0, pv); f.rotation.z = sx * (0.3 - k * 0.1); }
      }
      pv.userData.side = sx; rig.backParts.push(pv);
    }
  }
  if (kind === 'jato') {
    for (const sx of [-0.22, 0.22]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.85, 12), mat('#c8ced8')); t.position.set(sx, 0, -0.2); g.add(t);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ff4a4a')); cap.position.set(sx, 0.42, -0.2); g.add(cap);
      const nz = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.2, 10), mat('#444')); nz.position.set(sx, -0.52, -0.2); g.add(nz);
    }
    const fl = new THREE.Group(); fl.visible = false; g.add(fl);
    for (const sx of [-0.22, 0.22]) {
      const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.7, 8), new THREE.MeshBasicMaterial({ color: '#ffb42a' })); f1.rotation.x = Math.PI; f1.position.set(sx, -0.95, -0.2); fl.add(f1);
      const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.45, 8), new THREE.MeshBasicMaterial({ color: '#fff3a0' })); f2.rotation.x = Math.PI; f2.position.set(sx, -0.85, -0.2); fl.add(f2);
    }
    rig.backFlame = fl;
  }
  if (kind !== 'jato' && kind !== 'capa') { mergeChildren(g); for (const p of rig.backParts) mergeChildren(p); }
}
function animateBack(rig, t, speed, mode) {
  if (!rig.backG) return;
  const k = rig.backKind;
  if (k === 'capa') {
    // parado: cai reta e balança de leve; correndo: sobe para trás, estica e ondula como bandeira
    const run = Math.min(1, speed / 9) + (mode === 'air' ? 0.45 : 0), wave = 0.05 + run * 0.22, fq = 4 + run * 10;
    const target = rig.capeLift = (rig.capeLift || 0) + ((0.06 + run * 1.15) - (rig.capeLift || 0)) * 0.15; // sobe suave
    rig.backParts.forEach((pv, i) => {
      pv.rotation.x = (i === 0 ? target : run * 0.12) + Math.sin(t * fq - i * 0.9) * wave * (i === 0 ? 0.4 : 1); // positivo = para trás (as costas ficam no -z)
      pv.scale.y = 1 + run * 0.12; // estica um pouco
    });
  }
  if (k === 'asas' || k === 'anjo') {
    const fast = mode === 'glide' ? 16 : mode === 'air' ? 10 : 3;
    for (const p of rig.backParts) p.rotation.y = p.userData.side * (0.35 + Math.sin(t * fast) * (mode === 'ground' ? 0.12 : 0.45));
  }
  if (k === 'jato' && rig.backFlame) { rig.backFlame.visible = mode === 'jet'; if (mode === 'jet') rig.backFlame.scale.y = 0.8 + Math.random() * 0.5; }
}
function refreshPlayerLook() { dressRig(player.rig, save); dressBack(player.rig, save); }
const chute = new THREE.Group(); chute.visible = false; player.rig.group.add(chute);
{
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), new THREE.MeshLambertMaterial({ color: '#ff5a8a', side: THREE.DoubleSide }));
  canopy.scale.set(1, 0.6, 1); canopy.position.y = 5.2; chute.add(canopy);
  const stripe = new THREE.Mesh(new THREE.SphereGeometry(2.42, 16, 8, 0, Math.PI * 2, 0.35, 0.25), new THREE.MeshLambertMaterial({ color: '#ffd34a', side: THREE.DoubleSide }));
  stripe.scale.set(1, 0.6, 1); stripe.position.y = 5.2; chute.add(stripe);
  for (const [x, z] of [[1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]]) { const l = box(0.04, 3.2, 0.04, '#eeeeee', x / 2, 3.9, z / 2, chute, false); l.rotation.set(z * 0.22, 0, -x * 0.22); }
}
refreshPlayerLook();

// ---------------------------------------------------------------------------
// Collision
// ---------------------------------------------------------------------------
// grade espacial: cada célula guarda os obstáculos que a tocam (bem mais rápido no tablet)
const GRID = 8, gridBox = new Map(), gridCirc = new Map();
let gridN = -1, gridM = -1, gridStamp = 0;
const gkey = (i, j) => i * 1000 + j;
function gridAdd(map, o, minX, maxX, minZ, maxZ) {
  for (let i = Math.floor(minX / GRID); i <= Math.floor(maxX / GRID); i++)
    for (let j = Math.floor(minZ / GRID); j <= Math.floor(maxZ / GRID); j++) {
      const k = gkey(i, j); let a = map.get(k); if (!a) map.set(k, a = []); a.push(o);
    }
}
function gridSync() {
  if (gridN === colliders.length && gridM === circleColliders.length) return;
  gridBox.clear(); gridCirc.clear();
  for (const c of colliders) { c._s = 0; gridAdd(gridBox, c, c.minX, c.maxX, c.minZ, c.maxZ); }
  for (const c of circleColliders) { c._s = 0; gridAdd(gridCirc, c, c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r); }
  gridN = colliders.length; gridM = circleColliders.length;
}
const _near = [], _nearC = [];
function collidersNear(x, z, r) {
  gridSync(); gridStamp++; _near.length = 0; _nearC.length = 0;
  for (let i = Math.floor((x - r) / GRID); i <= Math.floor((x + r) / GRID); i++)
    for (let j = Math.floor((z - r) / GRID); j <= Math.floor((z + r) / GRID); j++) {
      const k = gkey(i, j);
      const a = gridBox.get(k); if (a) for (const c of a) if (c._s !== gridStamp) { c._s = gridStamp; _near.push(c); }
      const b = gridCirc.get(k); if (b) for (const c of b) if (c._s !== gridStamp) { c._s = gridStamp; _nearC.push(c); }
    }
  return _near;
}
// useY: só o jogador usa; paredes com minY/maxY (2º andar, telhado) e as normais só até 2,2 m de altura
function resolveCircle(p, r, useY = false) {
  let hit = false;
  collidersNear(p.x, p.z, r + 0.5);
  for (const c of _near) {
    if (c.off) continue;
    if (useY) { if (p.y > (c.maxY ?? 2.2) || p.y < (c.minY ?? -50)) continue; }
    else if (c.minY > 1) continue;
    const cx = clamp(p.x, c.minX, c.maxX), cz = clamp(p.z, c.minZ, c.maxZ);
    const dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      hit = true;
      if (d2 > 1e-6) { const d = Math.sqrt(d2), push = (r - d) / d; p.x += dx * push; p.z += dz * push; }
      else {
        // center inside box: push out on the shortest axis
        const opts = [[c.minX - r - p.x, 0], [c.maxX + r - p.x, 0], [0, c.minZ - r - p.z], [0, c.maxZ + r - p.z]];
        opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
        p.x += opts[0][0]; p.z += opts[0][1];
      }
    }
  }
  for (const c of _nearC) {
    if (useY && p.y > 2.2) continue;
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
    if (d < m && d > 1e-6) { p.x += (dx / d) * (m - d); p.z += (dz / d) * (m - d); hit = true; }
  }
  const lim = WORLD - 2;
  if (Math.abs(p.x) > lim || Math.abs(p.z) > lim) { p.x = clamp(p.x, -lim, lim); p.z = clamp(p.z, -lim, lim); hit = true; }
  return hit;
}
const roofTops = [];
function buildRoofTops() {
  roofTops.length = 0;
  for (const b of buildings) {
    const i = b.inner, e = b.kind === 'house' || b.kind === 'garage' ? 0.4 : 0.7;
    const top = b.kind === 'house' ? b.h + 3.62 : b.kind === 'garage' ? b.h + 0.3 : b.h + 0.5;
    roofTops.push({ minX: i.minX - e, maxX: i.maxX + e, minZ: i.minZ - e, maxZ: i.maxZ + e, top });
  }
}
function buildingAt(x, z) {
  for (const b of buildings) { const i = b.inner; if (x > i.minX && x < i.maxX && z > i.minZ && z < i.maxZ) return b; }
  return null;
}
const inPlaza = (x, z) => Math.abs(x) < 23 && Math.abs(z) < 23;

// ---------------------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------------------
const VEHICLES = {
  carro: { label: 'Carro', icon: '🚗', color: '#ff4a4a', len: 4.4, wid: 2.1, hgt: 1.3, speed: 22 },
  esportivo: { label: 'Esportivo', icon: '🏎️', color: '#2fdf5b', len: 4.7, wid: 2.2, hgt: 1.1, speed: 32, rim: '#ffcc33' },
  caminhonete: { label: 'Caminhonete', icon: '🛻', color: '#3a7a5a', len: 5.2, wid: 2.3, hgt: 1.6, speed: 20 },
  policia: { label: 'Viatura', icon: '🚓', color: '#ffffff', len: 4.6, wid: 2.1, hgt: 1.3, speed: 25, siren: ['#ff2a2a', '#2a5aff'], stripe: '#1f3f8f' },
  ambulancia: { label: 'Ambulância', icon: '🚑', color: '#ffffff', len: 5.6, wid: 2.4, hgt: 2.2, speed: 21, siren: ['#ff2a2a', '#ff2a2a'], stripe: '#e33' },
  bombeiro: { label: 'Caminhão de Bombeiro', icon: '🚒', color: '#d63a2f', len: 7.4, wid: 2.6, hgt: 2.4, speed: 18, siren: ['#ff2a2a', '#ffffff'], stripe: '#fff' },
  onibus: { label: 'Ônibus', icon: '🚌', color: '#ffc21a', len: 9, wid: 2.7, hgt: 2.8, speed: 16 },
  kart: { label: 'Kart', icon: '🛞', color: '#2a9aff', len: 2.6, wid: 1.6, hgt: 0.7, speed: 28 },
  aviao: { label: 'Avião', icon: '✈️', color: '#3aa0ff', len: 16, wid: 3, hgt: 3.5, speed: 58, fly: 'plane' },
  helicoptero: { label: 'Helicóptero', icon: '🚁', color: '#ff4a4a', len: 7, wid: 2.6, hgt: 3, speed: 26, fly: 'heli' },
  lancha: { label: 'Lancha', icon: '🚤', color: '#ff4a4a', len: 5.4, wid: 2.2, hgt: 1.2, speed: 20, boat: true },
  jetski: { label: 'Jet ski', icon: '🌊', color: '#ffd34a', len: 2.9, wid: 1.2, hgt: 1, speed: 24, boat: true },
  bicicleta: { label: 'Bicicleta', icon: '🚲', color: '#ff4a4a', len: 1.9, wid: 0.7, hgt: 1.2, speed: 14, rider: 'bike' },
  skate: { label: 'Skate', icon: '🛹', color: '#3aa0ff', len: 1.05, wid: 0.45, hgt: 0.3, speed: 13, rider: 'skate' },
  patinete: { label: 'Patinete', icon: '🛴', color: '#2fbf5b', len: 1.1, wid: 0.5, hgt: 1.2, speed: 11, rider: 'scooter' },
  ponei: { label: 'Pônei', icon: '🐴', color: '#f4f4f4', mane: '#ff8af0', len: 2.0, wid: 0.8, hgt: 1.7, speed: 13, rider: 'pony' },
  cisne: { label: 'Pedalinho de cisne', icon: '🦢', color: '#ffffff', len: 3.2, wid: 2.1, hgt: 1.4, speed: 8, boat: true },
};
const vehicles = [];
// Perfil lateral (comprimento u, altura v) extrudado na largura com bordas arredondadas
const carGeoCache = new Map();
function profileGeo(key, pts, width, bevel = 0.18) {
  const k = key + width;
  if (carGeoCache.has(k)) return carGeoCache.get(k);
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  const depth = Math.max(0.05, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 4 });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  carGeoCache.set(k, geo);
  return geo;
}
const tireGeo = new THREE.CylinderGeometry(1, 1, 1, 18); tireGeo.rotateZ(Math.PI / 2);
const rimGeo = new THREE.CylinderGeometry(1, 1, 1, 10); rimGeo.rotateZ(Math.PI / 2);
const glassCarMat = new THREE.MeshLambertMaterial({ color: '#28384a', emissive: '#0a1420' });
// bicicleta, skate, patinete e pônei: o personagem aparece em cima
function makeRideable(type, x, z, heading, color) {
  const def = VEHICLES[type];
  const g = new THREE.Group(); scene.add(g);
  const c = color || def.color, dark = '#24262c', wheels = [];
  const extra = {};
  const wheel = (r, t, zz, xx = 0) => {
    const w = new THREE.Mesh(new THREE.TorusGeometry(r, t, 6, 16), mat(dark)); w.rotation.y = Math.PI / 2;
    const hub = new THREE.Group(); hub.position.set(xx, r + t, zz); hub.add(w);
    if (r > 0.25) for (let k = 0; k < 3; k++) { const s = box(0.03, r * 2, 0.03, '#d8d8d8', 0, 0, 0, hub, false); s.rotation.x = k * Math.PI / 3; }
    g.add(hub); wheels.push(hub); hub.position.y = r + t; return hub;
  };
  if (type === 'bicicleta') {
    wheel(0.4, 0.06, 0.62); wheel(0.4, 0.06, -0.62);
    const tube = (len, x0, y0, z0, rx) => { const b = box(0.08, len, 0.08, c, x0, y0, z0, g); b.rotation.x = rx; return b; };
    tube(0.95, 0, 0.78, 0.18, -0.85); tube(0.75, 0, 0.75, -0.2, 0.25); tube(0.9, 0, 1.0, 0.02, Math.PI / 2 - 0.12);
    tube(0.6, 0, 0.75, 0.55, 0.3); tube(0.55, 0, 0.62, -0.42, -1.0);
    box(0.24, 0.08, 0.36, dark, 0, 1.12, -0.28, g); box(0.62, 0.06, 0.06, dark, 0, 1.25, 0.5, g); box(0.06, 0.32, 0.06, c, 0, 1.08, 0.5, g, false);
    box(0.36, 0.2, 0.26, '#ffffff', 0, 1.0, 0.72, g, false);
    const crank = new THREE.Group(); crank.position.set(0, 0.46, 0.02); g.add(crank);
    box(0.06, 0.4, 0.06, '#888', 0.14, 0, 0, crank, false).position.set(0.14, 0.15, 0); box(0.06, 0.4, 0.06, '#888', -0.14, -0.15, 0, crank, false);
    box(0.2, 0.05, 0.12, dark, 0.22, 0.33, 0, crank, false); box(0.2, 0.05, 0.12, dark, -0.22, -0.33, 0, crank, false);
    extra.crank = crank; extra.seat = 1.08;
  } else if (type === 'skate') {
    box(0.42, 0.06, 1.05, c, 0, 0.17, 0, g); box(0.42, 0.065, 0.5, '#24262c', 0, 0.175, 0, g, false);
    for (const zz of [0.35, -0.35]) { box(0.36, 0.05, 0.08, '#aaa', 0, 0.11, zz, g, false); for (const xx of [-0.17, 0.17]) { const w = box(0.08, 0.1, 0.1, '#ffd34a', xx, 0.06, zz, g, false); w.position.y = 0.06; wheels.push(w); } }
    extra.seat = 0.2;
  } else if (type === 'patinete') {
    box(0.32, 0.06, 0.95, c, 0, 0.16, -0.05, g); wheel(0.1, 0.04, 0.45); wheel(0.1, 0.04, -0.5);
    const st = box(0.07, 1.0, 0.07, '#cccccc', 0, 0.68, 0.43, g); st.rotation.x = -0.12;
    box(0.6, 0.06, 0.06, dark, 0, 1.18, 0.5, g); extra.seat = 0.19;
  } else if (type === 'ponei') {
    const body = mat(c), mane = mat(def.mane || '#ff8af0'), hoof = mat('#4a3a2a');
    box(0.75, 0.62, 1.5, body, 0, 1.05, 0, g);
    const legs = [];
    for (const [xx, zz] of [[-0.24, 0.55], [0.24, 0.55], [-0.24, -0.55], [0.24, -0.55]]) {
      const l = new THREE.Group(); l.position.set(xx, 0.8, zz); g.add(l);
      box(0.2, 0.7, 0.22, body, 0, -0.35, 0, l); box(0.22, 0.12, 0.24, hoof, 0, -0.74, 0, l, false); legs.push(l);
    }
    const neck = box(0.38, 0.75, 0.42, body, 0, 1.55, 0.72, g); neck.rotation.x = 0.45;
    const head = new THREE.Group(); head.position.set(0, 1.92, 0.98); g.add(head);
    box(0.4, 0.4, 0.62, body, 0, 0, 0.12, head); box(0.36, 0.26, 0.2, '#f4c9a8', 0, -0.07, 0.48, head, false);
    for (const sx of [-1, 1]) { box(0.05, 0.08, 0.08, '#111', sx * 0.2, 0.08, 0.25, head, false); box(0.1, 0.18, 0.08, body, sx * 0.13, 0.27, -0.08, head, false); }
    box(0.1, 0.5, 0.7, mane, 0, 1.75, 0.62, g).rotation.x = 0.45; box(0.12, 0.16, 0.3, mane, 0, 0.24, 0.05, head, false);
    const tail = new THREE.Group(); tail.position.set(0, 1.2, -0.78); g.add(tail); box(0.16, 0.7, 0.18, mane, 0, -0.3, -0.08, tail).rotation.x = 0.35;
    box(0.8, 0.12, 0.6, '#8a3a2a', 0, 1.42, -0.05, g); box(0.82, 0.3, 0.1, '#8a3a2a', 0, 1.25, -0.05, g, false);
    extra.legs = legs; extra.head = head; extra.tail = tail; extra.seat = 1.48;
  }
  const v = { type, def, group: g, pos: new THREE.Vector3(x, 0, z), heading, speed: 0, sirens: [], wheels, owned: false, radius: Math.max(def.wid, def.len) * 0.42, sirenOn: false, rider: def.rider, extra, home: { x, z, heading } };
  vehicles.push(v); return v;
}
function poseRider(v, dt) {
  const r = player.rig, e = v.extra, t = clock.elapsedTime, sp = Math.abs(v.speed);
  r.group.visible = true;
  r.group.position.set(v.pos.x, 0, v.pos.z); r.group.rotation.set(0, v.heading, 0);
  r.armL.rotation.set(0, 0, 0); r.armR.rotation.set(0, 0, 0); r.legL.rotation.set(0, 0, 0); r.legR.rotation.set(0, 0, 0);
  if (v.type === 'bicicleta') {
    v.pedal = (v.pedal || 0) + v.speed * dt * 1.6; e.crank.rotation.x = v.pedal;
    r.group.position.y = e.seat - 1.0 + 0.02; r.group.position.addScaledVector(new THREE.Vector3(Math.sin(v.heading), 0, Math.cos(v.heading)), -0.25);
    r.legL.rotation.x = -0.75 + Math.sin(v.pedal) * 0.45; r.legR.rotation.x = -0.75 - Math.sin(v.pedal) * 0.45;
    r.armL.rotation.x = -1.15; r.armR.rotation.x = -1.15; r.group.rotation.x = 0.15;
    v.group.rotation.z = -clamp(v.steer || 0, -1, 1) * 0.15 * Math.min(1, sp / 5);
  } else if (v.type === 'skate') {
    r.group.position.y = e.seat; r.group.rotation.y = v.heading - Math.PI / 2 * 0.8;
    r.legL.rotation.z = 0.18; r.legR.rotation.z = -0.18; r.legL.rotation.x = -0.15; r.legR.rotation.x = 0.15;
    r.armL.rotation.z = -1.0 + Math.sin(t * 2) * 0.1; r.armR.rotation.z = 1.0 - Math.sin(t * 2) * 0.1;
    r.group.rotation.z = (v.steer || 0) * 0.15;
  } else if (v.type === 'patinete') {
    r.group.position.y = e.seat; r.armL.rotation.x = -1.0; r.armR.rotation.x = -1.0;
    const kick = sp > 0.5 && sp < v.def.speed * 0.8 ? Math.sin(t * 6) : 0;
    r.legR.rotation.x = kick > 0 ? kick * 0.7 : 0; r.legL.rotation.x = -0.1;
  } else if (v.type === 'ponei') {
    v.gait = (v.gait || 0) + sp * dt * 1.4;
    const s = Math.sin(v.gait), bob = Math.abs(Math.cos(v.gait)) * 0.08 * Math.min(1, sp / 3);
    e.legs.forEach((l, i) => { l.rotation.x = ((i === 0 || i === 3) ? s : -s) * 0.6 * Math.min(1, sp / 2); });
    e.head.rotation.x = Math.sin(v.gait * 2) * 0.08; e.tail.rotation.z = Math.sin(t * 4) * 0.25;
    v.group.position.y = bob;
    r.group.position.y = e.seat - 1.0 + bob + 0.05;
    r.legL.rotation.set(-1.2, 0, 0.45); r.legR.rotation.set(-1.2, 0, -0.45);
    r.armL.rotation.x = -0.9; r.armR.rotation.x = -0.9;
  }
}
function makeVehicle(type, x, z, heading, color) {
  const def = VEHICLES[type];
  if (def.fly) return makeAircraft(type, x, z, heading, color);
  if (def.boat) return makeBoat(type, x, z, heading, color);
  if (def.rider) return makeRideable(type, x, z, heading, color);
  const g = new THREE.Group(); scene.add(g);
  const bodyM = mat(color || def.color);
  const L = def.len, W = def.wid, H = def.hgt, hl = L / 2;
  const part = (geo, m, y = 0, zz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(0, y, zz); o.castShadow = true; g.add(o); return o; };
  const darkM = mat('#1e1f24');
  let lightY = 0.75, cabZ = 0, topY = 1.75;
  const wheelR = type === 'onibus' || type === 'bombeiro' ? 0.6 : type === 'kart' ? 0.32 : type === 'caminhonete' ? 0.52 : 0.46;
  if (type === 'carro' || type === 'policia') {
    part(profileGeo('sedanLow', [[-hl, 0.32], [hl, 0.32], [hl, 0.78], [hl * 0.9, 0.95], [hl * 0.42, 1.06], [-hl * 0.7, 1.08], [-hl, 0.96]], W), bodyM);
    part(profileGeo('sedanCab', [[hl * 0.42, 1.0], [hl * 0.05, 1.55], [-hl * 0.42, 1.55], [-hl * 0.72, 1.0]], W - 0.18, 0.1), glassCarMat);
    part(profileGeo('sedanRoof', [[hl * 0.04, 1.52], [-hl * 0.43, 1.52], [-hl * 0.45, 1.62], [hl * 0.0, 1.62]], W - 0.22, 0.08), bodyM);
    box(0.12, 0.5, 0.14, bodyM, W / 2 - 0.08, 1.28, -hl * 0.18, g, false); box(0.12, 0.5, 0.14, bodyM, -W / 2 + 0.08, 1.28, -hl * 0.18, g, false);
    topY = 1.72; cabZ = -hl * 0.18;
  } else if (type === 'esportivo') {
    part(profileGeo('sportLow', [[-hl, 0.28], [hl, 0.28], [hl, 0.55], [hl * 0.86, 0.72], [hl * 0.35, 0.86], [-hl * 0.6, 0.92], [-hl, 0.88]], W, 0.22), bodyM);
    part(profileGeo('sportCab', [[hl * 0.4, 0.8], [-hl * 0.05, 1.22], [-hl * 0.35, 1.22], [-hl * 0.78, 0.86]], W - 0.4, 0.14), glassCarMat);
    // asa traseira
    box(W * 0.95, 0.08, 0.5, darkM, 0, 1.18, -hl + 0.3, g); box(0.1, 0.3, 0.1, darkM, W * 0.32, 1.02, -hl + 0.3, g, false); box(0.1, 0.3, 0.1, darkM, -W * 0.32, 1.02, -hl + 0.3, g, false);
    box(W * 0.6, 0.05, 0.9, darkM, 0, 0.9, hl * 0.62, g, false); // capô com entrada de ar
    for (const sx of [-1, 1]) box(0.06, 0.25, 0.9, darkM, sx * (W / 2 + 0.01), 0.55, -hl * 0.3, g, false);
    lightY = 0.58; topY = 1.4;
  } else if (type === 'caminhonete') {
    part(profileGeo('pickLow', [[-hl, 0.4], [hl, 0.4], [hl, 0.95], [hl * 0.85, 1.15], [hl * 0.35, 1.2], [-hl, 1.2]], W, 0.16), bodyM);
    part(profileGeo('pickCab', [[hl * 0.35, 1.15], [hl * 0.12, 1.85], [-hl * 0.2, 1.85], [-hl * 0.22, 1.15]], W - 0.18, 0.1), glassCarMat);
    part(profileGeo('pickRoof', [[hl * 0.12, 1.82], [-hl * 0.21, 1.82], [-hl * 0.21, 1.92], [hl * 0.1, 1.92]], W - 0.22, 0.06), bodyM);
    box(W - 0.3, 0.05, hl * 0.72, darkM, 0, 1.22, -hl * 0.6, g, false);
    box(0.12, 0.35, hl * 0.75, bodyM, W / 2 - 0.08, 1.38, -hl * 0.6, g); box(0.12, 0.35, hl * 0.75, bodyM, -W / 2 + 0.08, 1.38, -hl * 0.6, g);
    box(W - 0.1, 0.35, 0.12, bodyM, 0, 1.38, -hl + 0.06, g);
    lightY = 0.95; topY = 2.05; cabZ = 0;
  } else if (type === 'ambulancia') {
    part(profileGeo('vanBody', [[-hl, 0.35], [hl, 0.35], [hl, 1.05], [hl * 0.72, 1.55], [hl * 0.58, 2.55], [-hl, 2.55]], W, 0.2), bodyM);
    part(profileGeo('vanWind', [[hl * 0.86, 1.3], [hl * 0.66, 1.62], [hl * 0.58, 2.25], [hl * 0.5, 2.25], [hl * 0.5, 1.3]], W - 0.1, 0.08), glassCarMat);
    box(0.06, 0.9, 1.4, glassCarMat, W / 2 + 0.1, 1.95, hl * 0.25, g, false); box(0.06, 0.9, 1.4, glassCarMat, -W / 2 - 0.1, 1.95, hl * 0.25, g, false);
    box(0.06, 0.8, 0.25, '#e33', W / 2 + 0.11, 1.8, -hl * 0.4, g, false); box(0.06, 0.25, 0.8, '#e33', W / 2 + 0.11, 1.8, -hl * 0.4, g, false);
    box(0.06, 0.8, 0.25, '#e33', -W / 2 - 0.11, 1.8, -hl * 0.4, g, false); box(0.06, 0.25, 0.8, '#e33', -W / 2 - 0.11, 1.8, -hl * 0.4, g, false);
    lightY = 0.85; topY = 2.85; cabZ = hl * 0.3;
  } else if (type === 'bombeiro') {
    part(profileGeo('fireCab', [[hl * 0.45, 0.45], [hl, 0.45], [hl, 1.4], [hl * 0.92, 2.6], [hl * 0.45, 2.6]], W, 0.2), bodyM);
    part(profileGeo('fireWind', [[hl * 0.97, 1.55], [hl * 0.9, 2.4], [hl * 0.55, 2.4], [hl * 0.55, 1.55]], W + 0.06, 0.04), glassCarMat);
    part(profileGeo('fireBody', [[-hl, 0.45], [hl * 0.42, 0.45], [hl * 0.42, 2.2], [-hl, 2.2]], W, 0.14), bodyM);
    for (let i = 0; i < 3; i++) { box(0.06, 0.8, 1.2, '#b8bec8', W / 2 + 0.05, 1.3, -hl + 0.9 + i * 1.5, g, false); box(0.06, 0.8, 1.2, '#b8bec8', -W / 2 - 0.05, 1.3, -hl + 0.9 + i * 1.5, g, false); }
    box(0.7, 0.15, L * 0.62, '#d8dde3', 0, 2.4, -hl * 0.25, g);
    for (let i = 0; i < 9; i++) box(0.75, 0.06, 0.08, '#d8dde3', 0, 2.48, -hl * 0.8 + i * 0.5, g, false);
    lightY = 0.9; topY = 2.8; cabZ = hl * 0.7;
  } else if (type === 'onibus') {
    part(profileGeo('busBody', [[-hl, 0.45], [hl, 0.45], [hl, 2.7], [hl * 0.96, 2.95], [-hl * 0.97, 2.95], [-hl, 2.7]], W, 0.25), bodyM);
    box(W + 0.08, 0.9, L * 0.8, glassCarMat, 0, 2.05, -hl * 0.05, g, false);
    box(W * 0.9, 1.3, 0.08, glassCarMat, 0, 2.0, hl + 0.2, g, false);
    box(W + 0.1, 0.18, L * 0.95, '#ffffff', 0, 1.3, 0, g, false);
    lightY = 0.95; topY = 3.2;
  } else {
    part(profileGeo('kartBody', [[-hl, 0.18], [hl, 0.18], [hl * 0.95, 0.42], [hl * 0.2, 0.55], [-hl, 0.55]], W * 0.75, 0.12), bodyM);
    box(0.9, 0.7, 0.18, '#222', 0, 0.9, -0.6, g); box(0.8, 0.12, 0.6, '#333', 0, 0.62, -0.35, g, false);
    box(0.45, 0.05, 0.05, '#222', 0, 0.95, 0.35, g, false);
    lightY = 0.35; topY = 1.5;
  }
  if (def.stripe && type !== 'ambulancia') box(W + 0.06, 0.2, L * 0.9, def.stripe, 0, type === 'bombeiro' ? 1.0 : 0.72, 0, g, false);
  if (def.stripe && type === 'ambulancia') box(W + 0.06, 0.2, L * 0.92, def.stripe, 0, 1.15, 0, g, false);
  // para-choques, grade e luzes
  if (type !== 'kart') {
    box(W * 0.98, 0.25, 0.2, darkM, 0, 0.42, hl + 0.05, g, false);
    box(W * 0.98, 0.25, 0.2, darkM, 0, 0.42, -hl - 0.05, g, false);
    box(W * 0.4, 0.22, 0.06, darkM, 0, lightY, hl + 0.06, g, false);
    for (const sx of [-1, 1]) {
      box(W * 0.24, 0.16, 0.08, headMat, sx * W * 0.34, lightY, hl + 0.05, g, false);
      box(W * 0.26, 0.16, 0.08, tailMat, sx * W * 0.33, lightY + 0.05, -hl - 0.05, g, false);
      if (type === 'carro' || type === 'policia' || type === 'esportivo' || type === 'caminhonete') box(0.22, 0.14, 0.3, bodyM, sx * (W / 2 + 0.1), (type === 'esportivo' ? 0.95 : type === 'caminhonete' ? 1.3 : 1.1), hl * 0.3, g, false);
    }
  }
  const sirens = [];
  if (def.siren) {
    box(W * 0.7, 0.1, 0.4, darkM, 0, topY - 0.05, cabZ, g, false);
    for (let i = 0; i < 2; i++) {
      const s = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: def.siren[i], emissive: '#000' }));
      s.scale.set(W * 0.3, 0.22, 0.4); s.position.set((i ? 1 : -1) * W * 0.18, topY + 0.1, cabZ); g.add(s); sirens.push(s);
    }
  }
  // rodas com pneu, aro e raios
  const wheels = [];
  const wz = type === 'kart' ? hl - 0.45 : hl - Math.max(0.85, L * 0.18);
  const axles = type === 'onibus' || type === 'bombeiro' ? [wz, -wz + 0.2, -wz + 1.5] : [wz, -wz];
  const rimM = mat(def.rim || '#c8ccd4');
  for (const az of axles) for (const sx of [1, -1]) {
    const wg = new THREE.Group(); wg.position.set(sx * (W / 2 - 0.12), wheelR, az); g.add(wg);
    const t = new THREE.Mesh(tireGeo, mat('#1a1a1a')); t.scale.set(0.38, wheelR, wheelR); t.castShadow = true; wg.add(t);
    const r = new THREE.Mesh(rimGeo, rimM); r.scale.set(0.4, wheelR * 0.62, wheelR * 0.62); wg.add(r);
    box(0.42, wheelR * 1.1, 0.1, rimM, 0, 0, 0, wg, false); box(0.42, 0.1, wheelR * 1.1, rimM, 0, 0, 0, wg, false);
    wheels.push(wg);
  }
  for (const s of sirens) s.userData.keep = true;
  mergeChildren(g);
  for (const w of wheels) mergeChildren(w);
  const v = { type, def, group: g, pos: new THREE.Vector3(x, 0, z), heading, speed: 0, sirens, wheels, owned: false, radius: Math.max(W, L) * 0.42, sirenOn: !!def.siren, bodyM };
  g.position.copy(v.pos); g.rotation.y = heading;
  g.userData.noBatch = true;
  vehicles.push(v);
  return v;
}
// ---------------------------------------------------------------------------
// Aeronaves: avião e helicóptero que voam de verdade
// ---------------------------------------------------------------------------
const held = { up: false, down: false };
function makeAircraft(type, x, z, heading, color) {
  const def = VEHICLES[type];
  const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.userData.noBatch = true; scene.add(g);
  const accent = mat(color || def.color), white = mat('#f6f8fb'), dark = mat('#1e2430'), glassM = glassCarMat;
  const mesh = (geo, m, px, py, pz, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = true; parent.add(o); return o; };
  const gear = new THREE.Group(); g.add(gear);
  const wheels = [];
  const wheel = (px, pz, r) => {
    const wg = new THREE.Group(); wg.position.set(px, r, pz); gear.add(wg);
    const t = new THREE.Mesh(tireGeo, mat('#1a1a1a')); t.scale.set(0.3, r, r); wg.add(t); wheels.push(wg);
  };
  let rotor = null, tailRotor = null;
  if (type === 'aviao') {
    const fus = new THREE.CylinderGeometry(1.3, 1.3, 11, 18); fus.rotateX(Math.PI / 2);
    mesh(fus, white, 0, 2.6, 0.5);
    const nose = mesh(new THREE.SphereGeometry(1.3, 18, 12), white, 0, 2.6, 6); nose.scale.set(1, 1, 1.7);
    const tail = new THREE.CylinderGeometry(1.3, 0.35, 4.6, 18); tail.rotateX(Math.PI / 2);
    mesh(tail, white, 0, 2.95, -7.3).scale.set(1, 1, 1);
    // cabine do piloto e janelas
    const cock = mesh(new THREE.SphereGeometry(1.0, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), glassM, 0, 2.95, 6.3); cock.scale.set(1.05, 0.7, 1.3);
    for (let i = 0; i < 9; i++) for (const sx of [-1, 1]) box(0.06, 0.55, 0.45, glassM, sx * 1.29, 3.0, -4 + i * 1.0, g, false);
    for (const sx of [-1, 1]) { box(0.06, 0.22, 11, accent, sx * 1.31, 2.35, 0.3, g, false); box(0.07, 1.6, 0.9, '#d8dde3', sx * 1.3, 2.5, 4.6, g, false); }
    // asas, motores e cauda
    const wing = box(17, 0.28, 3.0, white, 0, 2.0, 0.6, g); wing.rotation.y = 0;
    box(0.25, 1.0, 1.2, accent, 8.5, 2.5, 0.2, g); box(0.25, 1.0, 1.2, accent, -8.5, 2.5, 0.2, g);
    const eng = new THREE.CylinderGeometry(0.62, 0.55, 2.4, 14); eng.rotateX(Math.PI / 2);
    for (const sx of [-1, 1]) {
      mesh(eng, white, sx * 4.4, 1.35, 1.4); mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 14).rotateX(Math.PI / 2), dark, sx * 4.4, 1.35, 2.62);
      box(0.25, 0.6, 1.4, white, sx * 4.4, 1.8, 1.0, g, false);
    }
    box(0.28, 3.4, 2.6, accent, 0, 4.7, -8.1, g);
    box(6.2, 0.22, 1.7, white, 0, 3.15, -8.5, g);
    // trem de pouso
    box(0.15, 1.2, 0.15, '#888', 0, 1.2, 4.6, gear, false); wheel(0, 4.6, 0.38);
    for (const sx of [-1, 1]) { box(0.18, 1.3, 0.18, '#888', sx * 1.6, 1.2, -0.4, gear, false); wheel(sx * 1.6, -0.4, 0.5); }
  } else {
    // helicóptero
    const cab = mesh(new THREE.SphereGeometry(1.4, 18, 12), accent, 0, 1.9, 0.4); cab.scale.set(1, 0.95, 1.45);
    const bub = mesh(new THREE.SphereGeometry(1.15, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), glassM, 0, 1.95, 1.2); bub.scale.set(0.95, 0.9, 1.1); bub.rotation.x = 0.9;
    const boom = new THREE.CylinderGeometry(0.45, 0.2, 4.6, 12); boom.rotateX(Math.PI / 2);
    mesh(boom, accent, 0, 2.2, -3.2);
    box(0.15, 1.3, 0.9, accent, 0, 2.75, -5.3, g); box(1.6, 0.12, 0.6, accent, 0, 2.2, -4.8, g);
    box(0.4, 0.5, 0.4, dark, 0, 3.2, 0.2, g);
    rotor = new THREE.Group(); rotor.position.set(0, 3.5, 0.2); g.add(rotor);
    box(9, 0.07, 0.4, dark, 0, 0, 0, rotor, false); box(0.4, 0.07, 9, dark, 0, 0, 0, rotor, false); box(0.5, 0.2, 0.5, '#888', 0, 0, 0, rotor, false);
    tailRotor = new THREE.Group(); tailRotor.position.set(0.15, 2.75, -5.4); g.add(tailRotor);
    box(0.05, 1.6, 0.2, dark, 0, 0, 0, tailRotor, false); box(0.05, 0.2, 1.6, dark, 0, 0, 0, tailRotor, false);
    for (const sx of [-1, 1]) { box(0.15, 0.12, 3.8, '#555', sx * 1.0, 0.12, 0.3, g); box(0.1, 0.6, 0.1, '#555', sx * 0.9, 0.45, 1.2, g, false); box(0.1, 0.6, 0.1, '#555', sx * 0.9, 0.45, -0.6, g, false); }
    box(0.06, 0.3, 1.6, '#ffffff', 1.36, 1.9, 0.0, g, false); box(0.06, 0.3, 1.6, '#ffffff', -1.36, 1.9, 0.0, g, false);
  }
  mergeChildren(g); mergeChildren(gear); if (rotor) { mergeChildren(rotor); mergeChildren(tailRotor); }
  const v = { type, def, group: g, pos: new THREE.Vector3(x, 0, z), heading, speed: 0, sirens: [], wheels, owned: false, radius: type === 'aviao' ? 6 : 3.2, sirenOn: false, gear, rotor, tailRotor, rotorSpin: 0, pitchV: 0, rollV: 0, vy: 0, home: { x, z, heading } };
  g.position.copy(v.pos); g.rotation.y = heading;
  vehicles.push(v);
  return v;
}
function updateFlight(dt, mx, my) {
  const v = player.vehicle, d = v.def;
  const up = held.up || keys.Space, down = held.down || keys.KeyF || keys.ShiftLeft;
  const fl = flyFloor(v);
  const air = v.pos.y > fl + 0.05;
  if (v.pos.y > fl + 6 && !v.flew) { v.flew = true; mission('fly'); }
  let vy = 0;
  if (d.fly === 'plane') {
    const throttle = -clamp(my, -1, 1);
    let target;
    if (throttle > 0.1) target = d.speed * throttle;
    else if (throttle < -0.1) target = air ? 18 : -4;
    else target = air ? Math.max(20, v.speed) : 0;
    v.speed += (target - v.speed) * Math.min(1, dt * (air ? 0.6 : 0.9));
    if (v.speed > 22) { if (up) vy = 10; else if (down) vy = -10; }
    if (v.speed > 28 && throttle > 0.5 && v.pos.y < 14 && !down) vy = Math.max(vy, 7); // decola sozinho e sobe até uma altura segura
    if (air && v.speed < 19) vy = Math.min(vy, -5);
    if (air && (v.pos.y < fl + 1.5 && down)) vy = -3; // pouso suave
    v.heading -= clamp(mx, -1, 1) * dt * (air ? 0.9 : 0.6) * clamp(v.speed / 10, -1, 1);
    v.pitchV = angLerp(v.pitchV, -vy / 10 * 0.28, Math.min(1, dt * 3));
    v.rollV = angLerp(v.rollV, air ? clamp(mx, -1, 1) * 0.55 : 0, Math.min(1, dt * 3));
  } else {
    const fwd = -clamp(my, -1, 1);
    v.speed += ((air ? fwd * d.speed : 0) - v.speed) * Math.min(1, dt * 1.5);
    if (up) vy = 8; else if (down) vy = -8;
    v.heading -= clamp(mx, -1, 1) * dt * 1.6 * (air || up ? 1 : 0);
    v.pitchV = angLerp(v.pitchV, v.speed / d.speed * 0.22, Math.min(1, dt * 3));
    v.rollV = angLerp(v.rollV, air ? clamp(mx, -1, 1) * 0.3 : 0, Math.min(1, dt * 3));
  }
  v.vy = vy;
  const prev = v.pos.clone();
  v.pos.y = clamp(v.pos.y + vy * dt, fl, 95);
  v.pos.x += Math.sin(v.heading) * v.speed * dt;
  v.pos.z += Math.cos(v.heading) * v.speed * dt;
  if (v.pos.y < 9) {
    const lim = WORLD - 2; v.pos.x = clamp(v.pos.x, -lim, lim); v.pos.z = clamp(v.pos.z, -lim, lim);
    const y = v.pos.y; if (resolveCircle(v.pos, v.radius * 0.5)) v.speed *= 0.6; v.pos.y = y;
    const bb = buildingAt(v.pos.x, v.pos.z); if (bb && v.pos.y < bb.h + 1 && bb.kind !== 'garage' && !(bb.helipad && v.pos.y >= bb.h + 0.4)) { v.pos.x = prev.x; v.pos.z = prev.z; v.speed *= -0.3; }
  } else {
    const lim = WORLD + 120; v.pos.x = clamp(v.pos.x, -lim, lim); v.pos.z = clamp(v.pos.z, -lim, lim);
  }
  player.pos.copy(v.pos);
  camYaw = angLerp(camYaw, v.heading + Math.PI, Math.min(1, dt * 1.8));
}
function updateAircraftVisual(v, dt) {
  v.group.rotation.set(v.pitchV, v.heading, v.rollV);
  const fl = flyFloor(v);
  v.gear.visible = v.pos.y < fl + 3;
  if (player.vehicle !== v && !v.netDriven && v.pos.y > fl) {
    // sem piloto: plana até o chão (ou até o heliponto)
    v.pos.y = Math.max(fl, v.pos.y - 7 * dt);
    if (v.def.fly === 'plane') { v.pos.x += Math.sin(v.heading) * v.speed * dt; v.pos.z += Math.cos(v.heading) * v.speed * dt; v.speed = Math.max(0, v.speed - dt * 2); }
    else v.speed = 0;
    v.pitchV *= 0.95; v.rollV *= 0.95;
    if (v.pos.y === fl) v.speed = 0;
  }
  if (v.rotor) {
    const want = player.vehicle === v ? (v.pos.y > fl + 0.05 || held.up || keys.Space ? 30 : 14) : (v.pos.y > fl ? 20 : 0);
    v.rotorSpin += (want - v.rotorSpin) * Math.min(1, dt * 0.8);
    v.rotor.rotation.y += v.rotorSpin * dt; v.tailRotor.rotation.x += v.rotorSpin * 1.5 * dt;
  }
}

// parked vehicles around town
makeVehicle('policia', 33.4, -60, 0);
makeVehicle('policia', 33.4, -38, Math.PI);
POL.heli = makeVehicle('helicoptero', 52.5, -49, Math.PI / 2, '#1f3f8f'); POL.heli.pos.y = POL.H + 0.5; POL.heli.home.y = POL.H + 0.5; POL.heli.group.position.copy(POL.heli.pos);
makeVehicle('ambulancia', -40, -36, -Math.PI / 2);
makeVehicle('bombeiro', 30, -84, 0);
makeVehicle('carro', 96, -6, Math.PI / 2, '#ffb43a');
makeVehicle('esportivo', -100, 6, -Math.PI / 2, '#b05aff');
makeVehicle('onibus', 8, -60, Math.PI);
makeVehicle('kart', -8, 40, 0);
makeVehicle('aviao', -40, -150, Math.PI / 2, '#3aa0ff');
makeVehicle('helicoptero', 46, -118, Math.PI, '#ff4a4a');
for (const sp of garageSpots) makeVehicle(sp.type, sp.x, sp.z, sp.heading, sp.color);
for (const v of vehicles) v.sirenOn = false;
const lateStaticMark = scene.children.length;
makeVehicle('bicicleta', 17, 24.5, 0, '#ff4a4a'); makeVehicle('skate', 19.2, 24.5, 0.3); makeVehicle('patinete', -17, 24.5, 0);
makeVehicle('ponei', 47, 142.5, 1.2); makeVehicle('ponei', 57, 142.5, 2.2, '#a0683a');

// ---------------------------------------------------------------------------
// Praia do Lago: água, areia, píer, barcos, patos, peixes e pescaria
// ---------------------------------------------------------------------------
places.lago = { x: DOCK.x + 3, z: 134, label: 'Praia do Lago', icon: '🏖️' };
const lakeG = new THREE.Group(); lakeG.userData.noBatch = true; scene.add(lakeG);
const waterTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#3fa8e8'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3;
  for (let i = 0; i < 14; i++) { const x = Math.random() * w, y = Math.random() * h, l = 10 + Math.random() * 18; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 4, x + l, y); g.stroke(); }
});
waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping; waterTex.repeat.set(10, 2.2);
{
  const disc = new THREE.CircleGeometry(1, 56); disc.rotateX(-Math.PI / 2);
  const sandTex = canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#f3dea0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) { g.fillStyle = Math.random() < .5 ? '#e8cf88' : '#fbe9b8'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  });
  sandTex.wrapS = sandTex.wrapT = THREE.RepeatWrapping; sandTex.repeat.set(24, 7);
  const sand = new THREE.Mesh(disc, new THREE.MeshLambertMaterial({ map: sandTex }));
  sand.scale.set(LAKE.rx + 8, 1, LAKE.rz + 6.5); sand.position.set(LAKE.x, 0.025, LAKE.z); sand.receiveShadow = true; lakeG.add(sand);
  const foam = new THREE.Mesh(disc, new THREE.MeshLambertMaterial({ color: '#e9f7ff' }));
  foam.scale.set(LAKE.rx + 0.9, 1, LAKE.rz + 0.9); foam.position.set(LAKE.x, 0.04, LAKE.z); lakeG.add(foam);
  const water = new THREE.Mesh(disc, new THREE.MeshLambertMaterial({ map: waterTex, color: '#ffffff', emissive: '#08304f', transparent: true, opacity: 0.9 }));
  water.scale.set(LAKE.rx, 1, LAKE.rz); water.position.set(LAKE.x, 0.06, LAKE.z); water.receiveShadow = true; lakeG.add(water);
  mapRects.push({ ellipse: true, x: LAKE.x, z: LAKE.z, w: (LAKE.rx + 8) * 2, d: (LAKE.rz + 6.5) * 2, color: '#f3dea0' });
  mapRects.push({ ellipse: true, x: LAKE.x, z: LAKE.z, w: LAKE.rx * 2, d: LAKE.rz * 2, color: '#3fa8e8' });
}
// píer de madeira
{
  const wood = mat('#a8743f'), dark = mat('#7a5230');
  const len = DOCK.z2 - DOCK.z1;
  box(3, 0.16, len, wood, DOCK.x, DOCK.top - 0.08, (DOCK.z1 + DOCK.z2) / 2, scene);
  for (let z = DOCK.z1 + 0.6; z < DOCK.z2; z += 2.4) for (const sx of [-1.35, 1.35]) box(0.26, 1.2, 0.26, dark, DOCK.x + sx, -0.2, z, scene);
  for (let z = DOCK.z1 + 0.4; z < DOCK.z2; z += 0.6) box(3.02, 0.02, 0.06, dark, DOCK.x, DOCK.top + 0.005, z, scene, false);
  for (const sx of [-1.3, 1.3]) { box(0.3, 0.5, 0.3, dark, DOCK.x + sx, DOCK.top + 0.25, DOCK.z2 - 0.3, scene); }
  const sign = textSprite('🏖️ Praia do Lago', '#fff', 1.1); sign.position.set(DOCK.x + 3.4, 3.2, 131.5); scene.add(sign);
  box(0.16, 2.6, 0.16, dark, DOCK.x + 3.4, 1.3, 131.6, scene);
}
// guarda-sóis, toalhas, castelo de areia, posto do salva-vidas e coqueiros
{
  const deco = new THREE.Group(); deco.userData.noBatch = true; scene.add(deco);
  const umbC = ['#ff5a8a', '#ffd34a', '#3aa0ff', '#2fbf5b', '#ff7a3a', '#b05aff'];
  const umb = new THREE.ConeGeometry(1.9, 0.8, 10);
  [[-56, 137], [-42, 135.5], [-6, 135.5], [12, 136], [30, 135.5], [50, 137]].forEach(([x, z], i) => {
    box(0.12, 2.6, 0.12, '#f4f4f4', x, 1.3, z);
    const c = new THREE.Mesh(umb, mat(umbC[i % umbC.length])); c.position.set(x, 2.75, z); c.castShadow = true; deco.add(c);
    box(1.1, 0.04, 2.1, umbC[(i + 2) % umbC.length], x + 1.4, 0.06, z + 0.3, scene, false);
    box(1.1, 0.045, 0.5, '#ffffff', x + 1.4, 0.07, z - 0.2, scene, false);
  });
  // castelo de areia
  const sc = '#e3c27a'; const cx = 40, cz = 139.5;
  box(2.4, 0.7, 2.4, sc, cx, 0.35, cz);
  const tw = new THREE.ConeGeometry(0.45, 0.8, 8);
  for (const [dx, dz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
    box(0.7, 1.1, 0.7, sc, cx + dx, 0.55, cz + dz);
    const t = new THREE.Mesh(tw, mat('#d9b56a')); t.position.set(cx + dx, 1.5, cz + dz); deco.add(t);
  }
  box(0.04, 0.6, 0.04, '#7a5230', cx, 1.0, cz, scene, false); box(0.5, 0.3, 0.02, '#ff4a4a', cx + 0.26, 1.15, cz, scene, false);
  // posto do salva-vidas
  const lx = 2, lz = 136.5;
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(0.18, 2.4, 0.18, '#f4f4f4', lx + dx, 1.2, lz + dz);
  box(2.6, 0.2, 2.6, '#ffffff', lx, 2.45, lz); box(2.6, 0.6, 0.1, '#ff3a3a', lx, 2.85, lz + 1.25);
  box(0.9, 0.9, 0.7, '#ff3a3a', lx, 3.0, lz - 0.4);
  const roofL = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1, 4), mat('#ff3a3a')); roofL.rotation.y = Math.PI / 4; roofL.position.set(lx, 4.7, lz); roofL.castShadow = true; deco.add(roofL);
  for (const [dx, dz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) box(0.1, 1.8, 0.1, '#f4f4f4', lx + dx, 3.4, lz + dz, scene, false);
  for (let s = 0; s < 6; s++) box(0.8, 0.08, 0.25, '#f4f4f4', lx, 0.3 + s * 0.38, lz - 1.6 - s * 0.12, scene, false);
  addCollider(lx - 1.2, lx + 1.2, lz - 1.2, lz + 1.2);
  // coqueiros
  const leafG = new THREE.BoxGeometry(0.5, 0.06, 2.6); leafG.translate(0, 0, 1.3);
  [[-66, 140], [-62, 134], [-30, 133.5], [22, 133.5], [62, 134], [67, 141], [-70, 150], [71, 152]].forEach(([x, z], i) => {
    const lean = (i % 2 ? 1 : -1) * 0.06;
    for (let k = 0; k < 6; k++) { const s = box(0.42 - k * 0.03, 0.9, 0.42 - k * 0.03, k % 2 ? '#9a6a3a' : '#8a5a2a', x + lean * k * 3, 0.45 + k * 0.85, z); s.rotation.z = -lean * 2; }
    const top = new THREE.Vector3(x + lean * 18, 5.4, z);
    for (let k = 0; k < 7; k++) {
      const l = new THREE.Mesh(leafG, mat(k % 2 ? '#2f9a3a' : '#3fbf4a')); l.position.copy(top);
      l.rotation.set(0.45, k / 7 * Math.PI * 2, 0, 'YXZ'); l.castShadow = true; deco.add(l);
    }
    for (let k = 0; k < 3; k++) box(0.32, 0.32, 0.32, '#6a4a2a', top.x + Math.cos(k * 2.1) * 0.3, 5.1, top.z + Math.sin(k * 2.1) * 0.3, scene, false);
    circleColliders.push({ x, z, r: 0.45 });
  });
  mergeChildren(deco);
}
// bola de praia (dá para chutar)
const beachBall = (() => {
  const tex = canvasTex(64, 32, (g) => { const c = ['#ff4a4a', '#ffffff', '#3aa0ff', '#ffd34a', '#ffffff', '#2fbf5b']; c.forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 64 / 6, 0, 64 / 6 + 1, 32); }); });
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), new THREE.MeshLambertMaterial({ map: tex }));
  m.castShadow = true; m.userData.noBatch = true; scene.add(m);
  return { m, pos: new THREE.Vector3(20, 0.55, 140), vel: new THREE.Vector3(), vy: 0 };
})();
// barcos
const BOAT_SEAT = { lancha: [0.55, -0.5], jetski: [0.55, -0.2], cisne: [0.4, -0.3] };
const hullCache = new Map();
function hullGeo(L, W, H) {
  const k = `${L},${W},${H}`; if (hullCache.has(k)) return hullCache.get(k);
  const s = new THREE.Shape();
  s.moveTo(-W / 2, L / 2); s.lineTo(W / 2, L / 2); s.lineTo(W / 2, -L * 0.05);
  s.quadraticCurveTo(W / 2, -L / 2, 0, -L / 2); s.quadraticCurveTo(-W / 2, -L / 2, -W / 2, -L * 0.05); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2, curveSegments: 8 });
  g.rotateX(-Math.PI / 2); g.computeVertexNormals(); hullCache.set(k, g); return g;
}
function makeBoat(type, x, z, heading, color) {
  const def = VEHICLES[type];
  const g = new THREE.Group(); scene.add(g);
  const body = mat(color || def.color), white = mat('#ffffff'), dark = mat('#2a2d35');
  const L = def.len, W = def.wid;
  const hull = new THREE.Mesh(hullGeo(L, W, 0.75), body); hull.position.y = -0.45; hull.castShadow = true; g.add(hull);
  const deck = new THREE.Mesh(hullGeo(L * 0.92, W * 0.86, 0.05), white); deck.position.set(0, 0.32, -0.05); g.add(deck);
  if (type === 'lancha') {
    box(W * 0.8, 0.5, 0.08, glassCarMat, 0, 0.62, 0.5, g, false).rotation.x = -0.5;
    box(0.7, 0.35, 0.7, '#e8e8e8', 0.45, 0.55, -0.4, g); box(0.7, 0.35, 0.7, '#e8e8e8', -0.45, 0.55, -0.4, g);
    box(0.7, 0.55, 0.12, '#e8e8e8', 0.45, 0.8, -0.78, g, false); box(0.7, 0.55, 0.12, '#e8e8e8', -0.45, 0.8, -0.78, g, false);
    box(W * 0.85, 0.3, 0.8, '#e8e8e8', 0, 0.5, -L / 2 + 0.7, g);
    box(0.5, 0.8, 0.5, dark, 0, 0.4, -L / 2 - 0.15, g); box(0.25, 0.25, 0.25, dark, 0.45, 0.85, 0.15, g, false);
    box(W * 1.01, 0.12, L * 0.55, '#ffffff', 0, 0.05, 0.2, g, false);
  } else if (type === 'jetski') {
    box(0.5, 0.3, 1.2, dark, 0, 0.5, -0.25, g);
    box(0.08, 0.5, 0.08, dark, 0, 0.7, 0.45, g, false); box(0.8, 0.08, 0.08, dark, 0, 0.95, 0.45, g, false);
    box(W * 0.7, 0.25, 0.7, body, 0, 0.45, 0.65, g);
  } else if (type === 'cisne') {
    box(W * 0.75, 0.35, 0.6, '#ffb8d0', 0, 0.5, -0.3, g); box(W * 0.75, 0.6, 0.12, '#ffb8d0', 0, 0.75, -0.62, g);
    for (const sx of [-1, 1]) { const wg = box(0.25, 0.7, L * 0.55, white, sx * (W / 2 - 0.05), 0.6, -0.25, g); wg.rotation.z = sx * -0.25; }
    let y = 0.5, zz = L / 2 - 0.5;
    for (let k = 0; k < 6; k++) { box(0.32, 0.4, 0.32, white, 0, y, zz, g); y += 0.32; zz += k < 3 ? 0.08 : -0.05; }
    box(0.42, 0.38, 0.55, white, 0, y, zz + 0.12, g); box(0.18, 0.14, 0.35, '#ff8a1a', 0, y - 0.04, zz + 0.52, g, false);
    for (const sx of [-1, 1]) box(0.06, 0.08, 0.08, '#111', sx * 0.21, y + 0.06, zz + 0.25, g, false);
  }
  mergeChildren(g);
  const v = { type, def, group: g, pos: new THREE.Vector3(x, 0, z), heading, speed: 0, sirens: [], wheels: [], owned: false, radius: Math.max(W, L) * 0.42, sirenOn: false, boat: true, home: { x, z, heading } };
  vehicles.push(v); return v;
}
makeVehicle('lancha', DOCK.x + 4.4, 146.5, 0, '#ff4a4a');
makeVehicle('jetski', DOCK.x - 3.6, 146, 0.2, '#ffd34a');
makeVehicle('cisne', DOCK.x - 8.5, 148, -0.3);
// patos
const ducks = [];
for (let i = 0; i < 6; i++) {
  const g = new THREE.Group(); g.userData.noBatch = true;
  const c = i % 3 === 0 ? '#ffffff' : '#ffd34a';
  box(0.55, 0.4, 0.8, c, 0, 0.15, 0, g, false); box(0.36, 0.36, 0.36, c, 0, 0.5, 0.35, g, false);
  box(0.2, 0.08, 0.22, '#ff8a1a', 0, 0.46, 0.6, g, false); box(0.3, 0.2, 0.25, c, 0, 0.3, -0.42, g, false);
  for (const sx of [-1, 1]) box(0.05, 0.07, 0.07, '#111', sx * 0.17, 0.56, 0.45, g, false);
  mergeChildren(g); scene.add(g);
  const cx = LAKE.x + rand(-40, 40), cz = LAKE.z + rand(-3, 3);
  ducks.push({ g, cx, cz, r: rand(3, 6), a: rand(0, 6.28), w: rand(0.15, 0.3) * (i % 2 ? 1 : -1), baby: i >= 4 });
  if (i >= 4) g.scale.setScalar(0.6);
}
// peixe que pula
const jumpFish = (() => {
  const g = new THREE.Group(); g.userData.noBatch = true;
  box(0.25, 0.4, 0.8, '#ff8a3a', 0, 0, 0, g, false); box(0.06, 0.4, 0.35, '#ff8a3a', 0, 0, -0.55, g, false); box(0.06, 0.2, 0.3, '#ffd34a', 0, 0.25, 0, g, false);
  mergeChildren(g); g.visible = false; scene.add(g); return { g, t: -1, wait: 3, x: 0, z: 0, h: 0 };
})();
// espuma atrás do barco
const wake = (() => {
  const N = 90, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3).fill(-10), life = new Float32Array(N), vel = new Float32Array(N * 2);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.5, transparent: true, opacity: 0.8, depthWrite: false }));
  m.frustumCulled = false; scene.add(m);
  let next = 0, acc = 0;
  return {
    emit(v, dt) {
      acc += dt * Math.min(40, Math.abs(v.speed) * 3);
      while (acc > 1) {
        acc -= 1; const i = next; next = (next + 1) % N;
        const bx = v.pos.x - Math.sin(v.heading) * v.def.len * 0.5, bz = v.pos.z - Math.cos(v.heading) * v.def.len * 0.5, s = (Math.random() - 0.5) * 2;
        pos[i * 3] = bx + Math.cos(v.heading) * s * 0.4; pos[i * 3 + 1] = 0.12; pos[i * 3 + 2] = bz - Math.sin(v.heading) * s * 0.4;
        vel[i * 2] = Math.cos(v.heading) * s * 1.5; vel[i * 2 + 1] = -Math.sin(v.heading) * s * 1.5; life[i] = 1.4;
      }
    },
    update(dt) {
      let any = false;
      for (let i = 0; i < N; i++) if (life[i] > 0) {
        any = true; life[i] -= dt; pos[i * 3] += vel[i * 2] * dt; pos[i * 3 + 2] += vel[i * 2 + 1] * dt;
        if (life[i] <= 0) pos[i * 3 + 1] = -10;
      }
      if (any) geo.attributes.position.needsUpdate = true;
    },
  };
})();
// pescaria
const FISH = [
  { icon: '🐟', name: 'Peixinho azul', coins: 1, w: 30 }, { icon: '🐠', name: 'Peixe-palhaço', coins: 2, w: 20 },
  { icon: '🐡', name: 'Baiacu', coins: 2, w: 14 }, { icon: '🦀', name: 'Caranguejo', coins: 1, w: 12 },
  { icon: '🦐', name: 'Camarão', coins: 1, w: 10 }, { icon: '👢', name: 'Bota velha', coins: 0, w: 7 },
  { icon: '🐢', name: 'Tartaruguinha (você soltou ela de volta!)', coins: 3, w: 4 }, { icon: '🦈', name: 'Tubarãozinho', coins: 4, w: 3 },
];
let fishing = null;
const rod = (() => {
  const g = new THREE.Group();
  const r = box(0.06, 0.06, 2.4, '#5a3a1a', 0, 0, 1.2, g, false); r.castShadow = false;
  box(0.1, 0.1, 0.1, '#222', 0, 0, 0.3, g, false);
  g.position.set(0, -1.0, 0.1); g.rotation.x = -0.9; g.visible = false; player.rig.armR.add(g);
  const bob = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat('#ff3a3a')); bob.visible = false; scene.add(bob);
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#ffffff' })); line.frustumCulled = false; line.visible = false; scene.add(line);
  return { g, bob, line };
})();
function startFishing() {
  if (player.vehicle) return;
  fishing = { t: rand(2.5, 5), phase: 'wait', show: null };
  player.heading = 0; camYaw = Math.PI; camFreeLook = 0;
  rod.g.visible = true; rod.bob.visible = true; rod.line.visible = true;
  rod.bob.position.set(player.pos.x + rand(-0.6, 0.6), 0.1, player.pos.z + 3.8);
  toast('🎣 Esperando o peixe morder...'); sfx('pop');
}
function stopFishing() {
  if (fishing && fishing.show) { scene.remove(fishing.show); fishing.show.material.map.dispose(); }
  fishing = null; rod.g.visible = false; rod.bob.visible = false; rod.line.visible = false;
}
function pickFish() { let r = Math.random() * FISH.reduce((a, f) => a + f.w, 0); for (const f of FISH) { r -= f.w; if (r <= 0) return f; } return FISH[0]; }
function updateFishing(dt, mag) {
  if (!fishing) return false;
  if (mag > 0.4 && fishing.phase !== 'show') { stopFishing(); toast('🎣 Você guardou a vara'); return false; }
  fishing.t -= dt;
  const t = clock.elapsedTime;
  player.rig.group.position.copy(player.pos); player.rig.group.rotation.set(0, player.heading, 0);
  animateRig(player.rig, 0, dt);
  player.rig.armR.rotation.x = fishing.phase === 'bite' ? -2.2 : -1.0; player.rig.armL.rotation.x = -0.9;
  if (fishing.phase === 'wait') {
    rod.bob.position.y = 0.1 + Math.sin(t * 2.5) * 0.04;
    if (fishing.t <= 0) { fishing.phase = 'bite'; fishing.t = 0.8; sfx('bubble'); poof(rod.bob.position, '#cfeeff', 6); }
  } else if (fishing.phase === 'bite') {
    rod.bob.position.y = -0.05 + Math.sin(t * 30) * 0.06;
    if (fishing.t <= 0) {
      const f = pickFish(); save.fishDex = save.fishDex || {};
      const first = !save.fishDex[f.icon]; save.fishDex[f.icon] = (save.fishDex[f.icon] || 0) + 1;
      save.coins += f.coins; persist(); updateHUD();
      toast(`${f.icon} Você pescou: ${f.name}!${f.coins ? ` +${f.coins} 🪙` : ''}${first ? ' ✨ Novo na coleção!' : ''}`);
      sfx(f.coins ? 'yay' : 'pop'); poof(rod.bob.position, '#cfeeff', 12); mission('fish');
      const s = textSprite(f.icon, '#fff', 1.6); s.position.set(player.pos.x, player.pos.y + 4, player.pos.z); scene.add(s);
      fishing.phase = 'show'; fishing.t = 1.6; fishing.show = s; rod.bob.visible = false; rod.line.visible = false;
    }
  } else if (fishing.phase === 'show') {
    fishing.show.position.y += dt * 0.6;
    if (fishing.t <= 0) stopFishing();
  }
  if (fishing && rod.line.visible) {
    const a = rod.line.geometry.attributes.position, tip = new THREE.Vector3(0, 0, 2.4);
    rod.g.localToWorld(tip); a.setXYZ(0, tip.x, tip.y, tip.z); a.setXYZ(1, rod.bob.position.x, rod.bob.position.y, rod.bob.position.z); a.needsUpdate = true;
  }
  return true;
}
let swimming = false, swimSaid = false;
function updateLake(dt, t) {
  const near = Math.hypot(player.pos.x - LAKE.x, player.pos.z - LAKE.z) < LAKE.rx + 70;
  waterTex.offset.x = t * 0.012; waterTex.offset.y = Math.sin(t * 0.4) * 0.03;
  wake.update(dt);
  if (player.vehicle && player.vehicle.boat && Math.abs(player.vehicle.speed) > 2) wake.emit(player.vehicle, dt);
  for (const d of ducks) {
    d.g.visible = near;
    if (!near) continue;
    d.a += d.w * dt; const x = d.cx + Math.cos(d.a) * d.r * 1.6, z = d.cz + Math.sin(d.a) * d.r * 0.5;
    d.g.position.set(x, 0.05 + Math.sin(t * 3 + d.cx) * 0.04, z); d.g.rotation.y = Math.atan2(-Math.sin(d.a) * d.r * 1.6 * Math.sign(d.w), Math.cos(d.a) * d.r * 0.5 * Math.sign(d.w));
  }
  // peixe pulando
  const jf = jumpFish;
  if (jf.t < 0) {
    jf.wait -= dt;
    if (jf.wait <= 0 && near) {
      const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 0.8;
      jf.x = LAKE.x + Math.cos(a) * LAKE.rx * r; jf.z = LAKE.z + Math.sin(a) * LAKE.rz * r; jf.h = rand(0, 6.28); jf.t = 0;
      jf.g.visible = true; poof(new THREE.Vector3(jf.x, 0.1, jf.z), '#cfeeff', 6);
    }
  } else {
    jf.t += dt / 1.1;
    const u = Math.min(1, jf.t);
    jf.g.position.set(jf.x + Math.sin(jf.h) * (u - 0.5) * 2.2, Math.sin(u * Math.PI) * 1.7 - 0.1, jf.z + Math.cos(jf.h) * (u - 0.5) * 2.2);
    jf.g.rotation.set((u - 0.5) * 2.4, jf.h, 0);
    if (u >= 1) { jf.t = -1; jf.wait = rand(3, 7); jf.g.visible = false; poof(new THREE.Vector3(jf.g.position.x, 0.1, jf.g.position.z), '#cfeeff', 8); }
  }
  // bola de praia
  const b = beachBall;
  if (near) {
    const dx = b.pos.x - player.pos.x, dz = b.pos.z - player.pos.z, d = Math.hypot(dx, dz);
    if (d < 1.15 && player.pos.y < 1.5 && !player.vehicle) { b.vel.set(dx / (d || 1) * 9, 0, dz / (d || 1) * 9); b.vy = 5; sfx('boing'); }
    b.vy -= 18 * dt; b.pos.y += b.vy * dt;
    const wet = inLake(b.pos.x, b.pos.z, -0.5), floor = wet ? 0.35 : 0.55;
    if (b.pos.y < floor) { b.pos.y = floor; b.vy = Math.abs(b.vy) > 2 ? -b.vy * 0.45 : 0; }
    b.pos.x += b.vel.x * dt; b.pos.z += b.vel.z * dt; b.vel.multiplyScalar(Math.max(0, 1 - dt * (wet ? 0.6 : 1.3)));
    const ex = (b.pos.x - LAKE.x) / (LAKE.rx + 7), ez = (b.pos.z - LAKE.z) / (LAKE.rz + 5.5);
    if (ex * ex + ez * ez > 1) { const k = 1 / Math.hypot(ex, ez); b.pos.x = LAKE.x + ex * k * (LAKE.rx + 7); b.pos.z = LAKE.z + ez * k * (LAKE.rz + 5.5); b.vel.multiplyScalar(-0.5); }
    b.m.position.copy(b.pos); b.m.rotation.x += b.vel.z * dt / 0.55; b.m.rotation.z -= b.vel.x * dt / 0.55;
  }
  b.m.visible = near;
}

function spawnVehicle(type) {
  const old = vehicles.find(v => v.owned);
  if (player.vehicle) exitVehicle();
  if (old) { scene.remove(old.group); vehicles.splice(vehicles.indexOf(old), 1); }
  if (VEHICLES[type].boat) {
    teleport(DOCK.x, DOCK.z2 - 1.5);
    const v = makeVehicle(type, DOCK.x + 4, 156, 0); v.owned = true; enterVehicle(v); return;
  }
  if (type === 'aviao') {
    teleport(-60, -146);
    const v = makeVehicle(type, -60, -150, Math.PI / 2); v.owned = true; enterVehicle(v); return;
  }
  const f = new THREE.Vector3(Math.sin(player.heading), 0, Math.cos(player.heading));
  const p = player.pos.clone().addScaledVector(f, type === 'helicoptero' ? 7 : 5);
  if (buildingAt(p.x, p.z) || inPlaza(p.x, p.z)) {
    // find a road spot near the plaza
    p.set(player.pos.x, 0, player.pos.z);
    if (inPlaza(p.x, p.z)) p.set(0, 0, 26);
  }
  const v = makeVehicle(type, p.x, p.z, player.heading);
  v.owned = true;
  enterVehicle(v);
}
function enterVehicle(v) {
  stopEmote();
  if (fishing) stopFishing();
  sfx('door'); mission('enter'); v.flew = false;
  player.vehicle = v; player.rig.group.visible = v.type === 'kart';
  v.sirenOn = !!v.def.siren;
  if (v.def.fly === 'plane') toast('✈️ Joystick pra frente: acelera e decola! ⬆️ sobe  ⬇️ desce');
  else if (v.def.fly === 'heli') toast('🚁 ⬆️ sobe, ⬇️ desce, joystick pra voar');
  else if (v.boat) { toast(`${v.def.icon} Navegando no lago!`); mission('boat'); }
  else if (v.rider) { toast(`${v.def.icon} ${v.rider === 'pony' ? 'Cavalgando! Upa, upa!' : 'Bora passear!'}`); mission(v.rider === 'pony' ? 'pony' : 'wheels'); }
  else toast(`${v.def.icon} Dirigindo!`);
}
function exitVehicle() {
  const v = player.vehicle; if (!v) return;
  player.vehicle = null; player.rig.group.visible = true;
  player.rig.group.rotation.set(0, player.heading, 0); for (const l of [player.rig.legL, player.rig.legR, player.rig.armL, player.rig.armR]) l.rotation.set(0, 0, 0);
  const side = new THREE.Vector3(Math.cos(v.heading), 0, -Math.sin(v.heading));
  player.pos.copy(v.pos).addScaledVector(side, v.def.wid / 2 + 1.2);
  resolveCircle(player.pos, 0.6, true);
  if (v.boat) {
    const dx = clamp(v.pos.x, DOCK.x - 1, DOCK.x + 1), dz = clamp(v.pos.z, DOCK.z1 + 0.5, DOCK.z2 - 0.3);
    if (Math.hypot(v.pos.x - dx, v.pos.z - dz) < 6.5) player.pos.set(dx, DOCK.top, dz);
    v.speed = 0;
  }
  if (v.pos.y > (v.def.fly ? flyFloor(v) : 0) + 1.5) { player.pos.y = v.pos.y - 1; player.parachute = true; player.vy = 0; player.onGround = false; toast('🪂 Paraquedas aberto!'); }
  if (!v.def.fly || v.pos.y <= flyFloor(v)) v.speed = 0;
}

// ---------------------------------------------------------------------------
// NPCs (daytime townsfolk in the plaza)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Trem da Vila: dá a volta na cidade, para nas estações e dá para andar nele
// ---------------------------------------------------------------------------
const TRK = { h: 168.5, r: 12 }; TRK.L = TRK.h - TRK.r;
const TRK_SEGS = (() => {
  const { h, r, L } = TRK, S = 2 * L, A = Math.PI * r / 2;
  return [
    { kind: 's', x0: -h, z0: -L, dx: 0, dz: 1, len: S }, { kind: 'a', cx: -L, cz: L, a0: Math.PI, a1: Math.PI / 2, len: A },
    { kind: 's', x0: -L, z0: h, dx: 1, dz: 0, len: S }, { kind: 'a', cx: L, cz: L, a0: Math.PI / 2, a1: 0, len: A },
    { kind: 's', x0: h, z0: L, dx: 0, dz: -1, len: S }, { kind: 'a', cx: L, cz: -L, a0: 0, a1: -Math.PI / 2, len: A },
    { kind: 's', x0: L, z0: -h, dx: -1, dz: 0, len: S }, { kind: 'a', cx: -L, cz: -L, a0: -Math.PI / 2, a1: -Math.PI, len: A },
  ];
})();
const TRK_LEN = TRK_SEGS.reduce((a, s) => a + s.len, 0);
function trackAt(s) {
  s = ((s % TRK_LEN) + TRK_LEN) % TRK_LEN;
  for (const g of TRK_SEGS) {
    if (s > g.len) { s -= g.len; continue; }
    if (g.kind === 's') return { x: g.x0 + g.dx * s, z: g.z0 + g.dz * s, h: Math.atan2(g.dx, g.dz) };
    const a = g.a0 + (g.a1 - g.a0) * (s / g.len), x = g.cx + Math.cos(a) * TRK.r, z = g.cz + Math.sin(a) * TRK.r;
    return { x, z, h: 0 };
  }
  return { x: TRK_SEGS[0].x0, z: TRK_SEGS[0].z0, h: 0 };
}
function trackDir(s) { const a = trackAt(s - 1.5), b = trackAt(s + 1.5); return Math.atan2(b.x - a.x, b.z - a.z); }
const STATIONS = [
  { name: 'Estação Oeste', s: TRK.L + 5, x: -TRK.h - 3.4, z: 5 },
  { name: 'Estação Leste', s: 2 * (2 * TRK.L) + 2 * (Math.PI * TRK.r / 2) + TRK.L + 5, x: TRK.h + 3.4, z: -5 },
];
const platforms = [];
platforms.push(...POL.plats);
places.estacao = { x: STATIONS[0].x, z: STATIONS[0].z, label: 'Estação de Trem', icon: '🚂' };
// trilhos e dormentes (instanciados: poucas chamadas de desenho)
{
  const n = Math.floor(TRK_LEN / 1.4);
  const sleeper = new THREE.InstancedMesh(new THREE.BoxGeometry(3.0, 0.14, 0.45), mat('#7a5230'), n);
  const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 1.45), mat('#9aa3ad'), n * 2);
  const bed = new THREE.InstancedMesh(new THREE.BoxGeometry(3.8, 0.06, 1.45), mat('#b9aa95'), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const s = i * 1.4, t = trackAt(s), h = trackDir(s);
    q.setFromAxisAngle(up, h);
    m4.compose(p.set(t.x, 0.03, t.z), q, one); bed.setMatrixAt(i, m4);
    m4.compose(p.set(t.x, 0.1, t.z), q, one); sleeper.setMatrixAt(i, m4);
    for (const sd of [-0.75, 0.75]) { m4.compose(p.set(t.x + Math.cos(h) * sd, 0.23, t.z - Math.sin(h) * sd), q, one); rail.setMatrixAt(i * 2 + (sd > 0 ? 1 : 0), m4); }
  }
  for (const im of [sleeper, rail, bed]) { im.receiveShadow = true; im.userData.noBatch = true; scene.add(im); }
  mapRects.push({ x: -TRK.h, z: 0, w: 2.5, d: TRK.h * 2, color: '#7a5230' }, { x: TRK.h, z: 0, w: 2.5, d: TRK.h * 2, color: '#7a5230' },
    { x: 0, z: -TRK.h, w: TRK.h * 2, d: 2.5, color: '#7a5230' }, { x: 0, z: TRK.h, w: TRK.h * 2, d: 2.5, color: '#7a5230' });
  // estações
  for (const st of STATIONS) {
    const sx = Math.sign(st.x), x = st.x, z = st.z;
    box(3.2, 0.45, 30, '#c9c3b8', x, 0.225, z); box(0.25, 0.47, 30, '#ffd34a', x - sx * 1.5, 0.235, z, scene, false);
    platforms.push({ minX: x - 1.6, maxX: x + 1.6, minZ: z - 15, maxZ: z + 15, top: 0.45 });
    for (const dz of [-10, 0, 10]) { box(0.2, 4.2, 0.2, '#555b63', x + sx * 1.2, 2.55, z + dz); }
    box(2.6, 0.18, 24, '#d63a2f', x + sx * 0.5, 4.7, z).rotation.z = sx * 0.12;
    box(0.6, 0.5, 2.2, '#8a5a2b', x + sx * 0.8, 0.75, z - 4); box(0.6, 0.5, 2.2, '#8a5a2b', x + sx * 0.8, 0.75, z + 4);
    const sign = textSprite(`🚂 ${st.name}`, '#fff', 1.1); sign.position.set(x + sx * 0.5, 5.8, z); scene.add(sign);
  }
}
const train = (() => {
  const cars = [];
  const wheelG = new THREE.CylinderGeometry(0.5, 0.5, 0.25, 14); wheelG.rotateZ(Math.PI / 2);
  const mkWheels = (g, zs, c = '#d63a2f') => { for (const z of zs) for (const sx of [-1.05, 1.05]) { const w = new THREE.Mesh(wheelG, mat(c)); w.position.set(sx, 0.5, z); g.add(w); } };
  // locomotiva
  {
    const g = new THREE.Group(); g.userData.noBatch = true;
    box(2.4, 0.5, 6.6, '#2a2d35', 0, 0.8, 0, g);
    mkWheels(g, [-2, -0.4, 1.4, 2.6]);
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 4, 16), mat('#d63a2f')); boiler.rotation.x = Math.PI / 2; boiler.position.set(0, 1.95, 1.2); boiler.castShadow = true; g.add(boiler);
    for (const z of [-0.2, 1.2, 2.6]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.14, 16), mat('#ffd34a')); ring.rotation.x = Math.PI / 2; ring.position.set(0, 1.95, z); g.add(ring); }
    const front = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.12, 16), mat('#2a2d35')); front.rotation.x = Math.PI / 2; front.position.set(0, 1.95, 3.25); g.add(front);
    const chim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.3, 1.3, 12), mat('#2a2d35')); chim.position.set(0, 3.3, 2.3); g.add(chim);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), mat('#ffd34a')); dome.position.set(0, 2.9, 0.9); g.add(dome);
    box(2.5, 2.3, 2.2, '#1f6fd0', 0, 2.2, -2.1, g); box(2.9, 0.22, 2.7, '#2a2d35', 0, 3.45, -2.1, g);
    box(2.52, 0.8, 1.2, '#26303d', 0, 2.55, -2.0, g, false);
    const cc = box(2.2, 0.6, 0.9, '#ffd34a', 0, 0.5, 3.6, g); cc.rotation.x = 0.6;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshLambertMaterial({ color: '#fff6b0', emissive: '#ffd34a' })); lamp.position.set(0, 2.95, 3.2); lamp.userData.keep = true; g.add(lamp);
    mergeChildren(g); scene.add(g);
    cars.push({ g, off: 0, len: 6.6, loco: true });
  }
  // vagões abertos (dá para ver quem está sentado)
  const wc = [['#2fbf5b', '#ffffff'], ['#ffc21a', '#ff5a8a'], ['#b05aff', '#ffd34a']];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group(); g.userData.noBatch = true; const [c1, c2] = wc[i];
    box(2.4, 0.4, 6, '#2a2d35', 0, 0.8, 0, g); mkWheels(g, [-1.9, 1.9], '#2a2d35');
    box(2.5, 0.8, 6, c1, 0, 1.4, 0, g); box(2.2, 0.82, 5.7, '#f3e7c9', 0, 1.45, 0, g, false);
    for (const z of [-1.6, 0.4, 2.2]) box(2.0, 0.35, 0.7, '#8a5a2b', 0, 1.55, z, g, false);
    for (const [sx, z] of [[-1.15, -2.8], [1.15, -2.8], [-1.15, 2.8], [1.15, 2.8]]) box(0.12, 2.2, 0.12, '#ffffff', sx, 2.9, z, g, false);
    for (let k = 0; k < 6; k++) box(2.7, 0.14, 1.05, k % 2 ? c2 : '#ffffff', 0, 4.05, -2.6 + k * 1.04, g);
    mergeChildren(g); scene.add(g);
    cars.push({ g, off: -7.2 - i * 6.8, len: 6, seats: [-1.6, 0.4, 2.2] });
  }
  return { cars, s: STATIONS[0].s + 7.2 + 0.1, speed: 0, max: 11, stop: 6, smoke: 0, lastSt: 0 };
})();
function trainCarPos(c) { const s = train.s + c.off, t = trackAt(s); return { x: t.x, z: t.z, h: trackDir(s) }; }
function boardTrain(c) {
  stopEmote(); if (fishing) stopFishing();
  player.train = { car: c, seat: c.seats[Math.floor(Math.random() * c.seats.length)] };
  toast('🚂 Piuí! Boa viagem! O trem dá a volta na cidade'); sfx('door'); mission('train');
}
function leaveTrain() {
  const c = player.train.car; player.train = null;
  const p = trainCarPos(c);
  const st = STATIONS.find(st => Math.hypot(st.x - p.x, st.z - p.z) < 18);
  if (st) player.pos.set(st.x, 0.45, clamp(p.z, st.z - 13, st.z + 13));
  else { const ix = -Math.sign(p.x) * (Math.abs(p.x) > TRK.L ? 1 : 0), iz = -Math.sign(p.z) * (Math.abs(p.z) > TRK.L ? 1 : 0); player.pos.set(p.x + ix * 3.6, 0, p.z + iz * 3.6); }
  player.vy = 0; player.rig.group.rotation.set(0, player.heading, 0); sfx('door');
}
function updateTrainRider(dt) {
  const r = player.train, c = r.car, p = trainCarPos(c);
  player.pos.set(p.x + Math.sin(p.h) * r.seat, 0, p.z + Math.cos(p.h) * r.seat);
  player.heading = p.h;
  player.rig.group.position.set(player.pos.x, 0.95, player.pos.z); player.rig.group.rotation.set(0, p.h, 0);
  animateRig(player.rig, 0, dt);
  player.rig.legL.rotation.x = -1.4; player.rig.legR.rotation.x = -1.4;
  const wave = train.speed > 3 && Math.sin(clock.elapsedTime * 0.7) > 0.6;
  player.rig.armR.rotation.x = wave ? -2.8 : -0.3; player.rig.armR.rotation.z = wave ? Math.sin(clock.elapsedTime * 10) * 0.4 : 0;
  if (camTouches.size === 0) camYaw = angLerp(camYaw, p.h + Math.PI - 0.7, Math.min(1, dt * 1.2));
}
function whistle(vol = 1) { tone(660, 0.45, 'square', 0.035 * vol); tone(880, 0.55, 'square', 0.03 * vol, 0.04); tone(660, 0.5, 'square', 0.03 * vol, 0.6); }
function updateTrain(dt) {
  const T = train, carS = T.s + T.cars[1].off;
  const pd = Math.hypot(player.pos.x - trackAt(T.s).x, player.pos.z - trackAt(T.s).z);
  if (T.stop > 0) {
    T.stop -= dt; T.speed = 0;
    if (T.stop <= 0) { if (pd < 90 || player.train) whistle(player.train ? 1 : clamp(1 - pd / 90, 0.2, 1)); if (player.train) toast('🚂 Piuí! Partindo!'); }
  } else {
    let target = T.max;
    for (const st of STATIONS) {
      let d = st.s - carS; d = ((d % TRK_LEN) + TRK_LEN) % TRK_LEN;
      if (d < 28) target = Math.min(target, Math.max(1.2, d * 0.45));
      if (d < 0.4 && T.lastSt !== st) { T.stop = 8; T.lastSt = st; T.speed = 0; if (player.train) toast(`🚉 ${st.name}! Aperte Descer para sair`); }
    }
    T.speed += (target - T.speed) * Math.min(1, dt * 1.2);
    T.s += T.speed * dt;
  }
  const near = Math.hypot(camera.position.x - trackAt(T.s).x, camera.position.z - trackAt(T.s).z) < 130;
  for (const c of T.cars) {
    const p = trainCarPos(c);
    c.g.visible = near || !!player.train; c.x = p.x; c.z = p.z; c.h = p.h;
    c.g.position.set(p.x, Math.abs(Math.sin(T.s * 2.1 + c.off)) * 0.03 * Math.min(1, T.speed), p.z); c.g.rotation.y = p.h;
    // empurra quem estiver no trilho e derruba zumbis
    const hit = (o) => { const dx = o.x - p.x, dz = o.z - p.z, lx = dx * Math.cos(p.h) - dz * Math.sin(p.h), lz = dx * Math.sin(p.h) + dz * Math.cos(p.h); return Math.abs(lx) < 1.7 && Math.abs(lz) < c.len / 2 + 0.4 ? lx : null; };
    if (!player.train && player.pos.y < 2.5) {
      const tgt = player.vehicle ? player.vehicle.pos : player.pos, lx = hit(tgt);
      if (lx !== null) { const push = (lx >= 0 ? 1 : -1) * (1.75 - Math.abs(lx)); tgt.x += Math.cos(p.h) * push; tgt.z -= Math.sin(p.h) * push; if (player.vehicle) player.pos.copy(tgt); }
    }
    if (T.speed > 2) for (const z of [...zombies]) if (hit(z.pos) !== null) killZombie(z);
  }
  if (near && T.speed > 1) {
    T.smoke -= dt;
    if (T.smoke <= 0) { T.smoke = 0.35; const c = T.cars[0]; poof(new THREE.Vector3(c.x + Math.sin(c.h) * 2.3, 4.1, c.z + Math.cos(c.h) * 2.3), '#e8e8e8', 3); }
  }
}

// ---------------------------------------------------------------------------
// Fogos de artifício na praça (no começo de cada noite e no botão das Configurações)
// ---------------------------------------------------------------------------
const fireworks = (() => {
  const dot = canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
  const N = 90, pool = [];
  for (let i = 0; i < 7; i++) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const m = new THREE.Points(geo, new THREE.PointsMaterial({ size: 2.4, map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffffff' }));
    m.frustumCulled = false; m.visible = false; scene.add(m);
    pool.push({ m, vel: new Float32Array(N * 3), age: 9 });
  }
  const rocketM = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff3b0' }));
  const rockets = [];
  return { pool, rockets, rocketM, show: 0, next: 0, wasNight: false, seen: false };
})();
const FW_COLORS = ['#ff4a6a', '#ffd34a', '#4ad0ff', '#7aff6a', '#ff8af0', '#ffffff', '#ff9a3a', '#b08aff'];
function startFireworks(t = 40) { fireworks.show = t; fireworks.seen = false; }
function fwVol() { return clamp(1 - Math.hypot(player.pos.x, player.pos.z) / 220, 0.08, 1); }
function updateFireworks(dt) {
  const F = fireworks, night = isNight();
  if (night && !F.wasNight) {
    startFireworks(45);
    if (Math.hypot(player.pos.x, player.pos.z) < 140) setTimeout(() => toast('🎆 Olha os fogos de artifício na praça!'), 2500);
    const k = kids.find(k => Math.hypot(k.pos.x, k.pos.z) < 40); if (k) setTimeout(() => kidSay(k, 'Uaaau! Fogos! 🎆'), 3500);
  }
  F.wasNight = night;
  const d = new Date(); if (night && ((d.getMonth() === 11 && d.getDate() === 31) || (d.getMonth() === 0 && d.getDate() === 1))) F.show = Math.max(F.show, 5);
  if (F.show > 0) {
    F.show -= dt; F.next -= dt;
    if (F.next <= 0) {
      F.next = rand(0.5, 1.4);
      const r = F.rocketM.clone(); r.position.set(rand(-14, 14), 1, rand(-14, 14)); scene.add(r);
      F.rockets.push({ m: r, t: rand(1.1, 1.6), vx: rand(-1.5, 1.5), vz: rand(-1.5, 1.5) });
      tone(500, 0.7, 'sine', 0.025 * fwVol(), 0, 800);
    }
  }
  for (const r of [...F.rockets]) {
    r.t -= dt; r.m.position.x += r.vx * dt; r.m.position.z += r.vz * dt; r.m.position.y += 19 * dt;
    if (r.t <= 0) {
      scene.remove(r.m); F.rockets.splice(F.rockets.indexOf(r), 1);
      const b = F.pool.find(b => b.age > 2) || F.pool[0];
      const pos = b.m.geometry.attributes.position.array, sp = rand(8, 13);
      for (let i = 0; i < pos.length / 3; i++) {
        const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), k = sp * (0.85 + Math.random() * 0.15);
        pos[i * 3] = r.m.position.x; pos[i * 3 + 1] = r.m.position.y; pos[i * 3 + 2] = r.m.position.z;
        b.vel[i * 3] = Math.cos(a) * s * k; b.vel[i * 3 + 1] = u * k; b.vel[i * 3 + 2] = Math.sin(a) * s * k;
      }
      b.m.material.color.set(randOf(FW_COLORS)); b.m.material.opacity = 1; b.age = 0; b.m.visible = true;
      const v = fwVol(); tone(70, 0.7, 'sine', 0.22 * v, 0, -30); for (let i = 0; i < 5; i++) tone(2000 + Math.random() * 3000, 0.03, 'square', 0.015 * v, 0.25 + i * 0.07);
      if (!F.seen && Math.hypot(player.pos.x - r.m.position.x, player.pos.z - r.m.position.z) < 90) { F.seen = true; mission('fireworks'); }
    }
  }
  for (const b of F.pool) {
    if (b.age > 2) continue;
    b.age += dt;
    const pos = b.m.geometry.attributes.position.array, damp = Math.max(0, 1 - dt * 1.2);
    for (let i = 0; i < pos.length; i += 3) { pos[i] += b.vel[i] * dt; pos[i + 1] += b.vel[i + 1] * dt; pos[i + 2] += b.vel[i + 2] * dt; b.vel[i] *= damp; b.vel[i + 1] = b.vel[i + 1] * damp - 6 * dt; b.vel[i + 2] *= damp; }
    b.m.geometry.attributes.position.needsUpdate = true;
    b.m.material.opacity = Math.max(0, 1 - b.age / 2);
    if (b.age > 2) b.m.visible = false;
  }
}

// ---------------------------------------------------------------------------
// Horta da Vila: plantar, regar e colher (cresce mesmo com o jogo fechado)
// ---------------------------------------------------------------------------
const GARDEN = { x: -138, z: 100, x1: -145, x2: -131, z1: 88, z2: 112 };
places.horta = { x: GARDEN.x2 + 1, z: GARDEN.z, label: 'Horta', icon: '🌻' };
const SEEDS = [
  { id: 'girassol', icon: '🌻', name: 'Girassol', coins: 2 },
  { id: 'morango', icon: '🍓', name: 'Morango', coins: 3 },
  { id: 'cenoura', icon: '🥕', name: 'Cenoura', coins: 2 },
  { id: 'melancia', icon: '🍉', name: 'Melancia', coins: 4 },
];
const GROW_STAGE = 75;           // segundos por fase (semente, broto, planta, pronta)
const plots = [];
{
  const { x1, x2, z1, z2 } = GARDEN, wood = mat('#b07a45'), soil = mat('#6b4426');
  // tira arbustos e árvores que já estavam onde a horta fica
  { const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const o of scene.children) if (o.isInstancedMesh) { let ch = false;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        if (v.x > x1 - 1 && v.x < x2 + 1 && v.z > z1 - 1 && v.z < z2 + 1 && v.y < 8) { o.setMatrixAt(i, zero); ch = true; } }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); } } }
  // grama mais clara e caminho de terra
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), new THREE.MeshLambertMaterial({ color: '#8fd06a' }));
  lawn.rotation.x = -Math.PI / 2; lawn.position.set(GARDEN.x, 0.02, GARDEN.z); lawn.receiveShadow = true; scene.add(lawn); GARDEN.lawn = lawn;
  box(2.2, 0.04, z2 - z1 - 1, '#d9b98a', GARDEN.x, 0.05, GARDEN.z, scene, false);
  box(x2 - GARDEN.x, 0.04, 2, '#d9b98a', (GARDEN.x + x2) / 2, 0.05, GARDEN.z, scene, false);
  box(GARDEN.x - x1, 0.04, 2, '#d9b98a', (GARDEN.x + x1) / 2, 0.05, z1 + 1.2, scene, false);
  // cerca baixa com portões a leste (perto da cidade) e ao norte
  const fence = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), hor = az === bz;
    box(hor ? len : 0.12, 0.12, hor ? 0.12 : len, wood, (ax + bx) / 2, 0.75, (az + bz) / 2);
    box(hor ? len : 0.12, 0.12, hor ? 0.12 : len, wood, (ax + bx) / 2, 0.4, (az + bz) / 2);
    const n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= n; i++) box(0.2, 1.0, 0.2, wood, ax + (bx - ax) * i / n, 0.5, az + (bz - az) * i / n);
    addCollider(Math.min(ax, bx) - 0.15, Math.max(ax, bx) + 0.15, Math.min(az, bz) - 0.15, Math.max(az, bz) + 0.15);
  };
  fence(x1, z2, x2, z2); fence(x1, z1, x1, z2);
  fence(x1, z1, GARDEN.x - 1.6, z1); fence(GARDEN.x + 1.6, z1, x2, z1);
  fence(x2, z1, x2, GARDEN.z - 1.6); fence(x2, GARDEN.z + 1.6, x2, z2);
  // placa
  const sign = textSprite('🌻 Horta', '#fff8d0', 1.3); sign.position.set(x2 + 0.6, 2.9, GARDEN.z - 2.6); scene.add(sign);
  box(0.2, 2.2, 0.2, wood, x2 + 0.6, 1.1, GARDEN.z - 2.6);
  // regador, barril de água e espantalho
  box(0.9, 1.1, 0.9, '#3a7bd5', x1 + 1.2, 0.55, z2 - 1.2); box(0.95, 0.08, 0.95, '#7fc8ff', x1 + 1.2, 1.12, z2 - 1.2, scene, false);
  { const sx = x1 + 2.2, sz = GARDEN.z;
    box(0.18, 2.6, 0.18, wood, sx, 1.3, sz); box(1.8, 0.16, 0.16, wood, sx, 1.9, sz);
    box(0.7, 0.9, 0.4, '#e05050', sx, 1.75, sz); box(0.55, 0.55, 0.55, '#f2d38a', sx, 2.5, sz);
    box(0.9, 0.12, 0.9, '#d9a640', sx, 2.82, sz); box(0.5, 0.3, 0.5, '#d9a640', sx, 2.98, sz); }
  // canteiros: 2 colunas x 3 linhas
  for (const cx of [GARDEN.x - 3.6, GARDEN.x + 3.6]) for (const cz of [GARDEN.z - 7, GARDEN.z, GARDEN.z + 7]) {
    box(3.4, 0.3, 3.4, wood, cx, 0.15, cz); box(3.0, 0.32, 3.0, soil, cx, 0.17, cz, scene, false);
    for (let r = -1; r <= 1; r++) box(2.8, 0.06, 0.25, '#5a3820', cx, 0.35, cz + r * 0.9, scene, false);
    const g = new THREE.Group(); g.position.set(cx, 0.33, cz); g.userData.noBatch = true; scene.add(g);
    plots.push({ x: cx, z: cz, g, stage: -2, tag: null });
  }
  mapRects.push({ x: GARDEN.x, z: GARDEN.z, w: x2 - x1, d: z2 - z1, color: '#7bc25a' });
}
save.garden = Array.isArray(save.garden) ? save.garden.slice(0, plots.length) : [];
while (save.garden.length < plots.length) save.garden.push(null);
function plotAge(st) { return (Date.now() - st.p) / 1000 + (st.w || 0); }
function plotStage(st) { return st ? Math.min(3, Math.floor(plotAge(st) / GROW_STAGE)) : -1; }
function thirsty(st) { return st && plotStage(st) < 3 && Date.now() - (st.lw || 0) > 25000; }
function buildPlant(g, type, stage) {
  while (g.children.length) g.remove(g.children[0]);
  if (stage < 0) return;
  const leaf = '#3fae3a', leaf2 = '#2f8f2c';
  for (const dx of [-0.9, 0, 0.9]) for (const dz of [-0.9, 0.9]) {
    const s = new THREE.Group(); s.position.set(dx, 0, dz); g.add(s);
    if (stage === 0) { box(0.35, 0.12, 0.35, '#4a2c16', 0, 0.06, 0, s, false); continue; }
    if (stage === 1) { box(0.06, 0.3, 0.06, leaf, 0, 0.15, 0, s, false); box(0.22, 0.04, 0.1, leaf, 0.08, 0.3, 0, s, false); box(0.22, 0.04, 0.1, leaf, -0.08, 0.28, 0, s, false); continue; }
    const big = stage === 3;
    if (type === 'girassol') {
      const h = big ? 1.6 : 0.8;
      box(0.08, h, 0.08, leaf2, 0, h / 2, 0, s, false); box(0.4, 0.05, 0.16, leaf, 0.15, h * 0.45, 0, s, false); box(0.4, 0.05, 0.16, leaf, -0.15, h * 0.6, 0, s, false);
      if (big) { box(0.62, 0.62, 0.08, '#ffd21f', 0, h + 0.1, 0.06, s, false); box(0.3, 0.3, 0.1, '#6b3b12', 0, h + 0.1, 0.1, s, false); }
    } else if (type === 'morango') {
      box(big ? 0.6 : 0.4, big ? 0.3 : 0.2, big ? 0.6 : 0.4, leaf, 0, 0.15, 0, s, false);
      if (big) for (const [fx, fz] of [[0.25, 0.2], [-0.22, 0.25], [0.1, -0.28]]) box(0.14, 0.16, 0.14, '#e8202a', fx, 0.12, fz, s, false);
    } else if (type === 'cenoura') {
      for (const a of [-0.25, 0, 0.25]) { const l = box(0.08, big ? 0.6 : 0.4, 0.08, leaf, Math.sin(a) * 0.1, big ? 0.38 : 0.2, 0, s, false); l.rotation.z = a; }
      if (big) box(0.26, 0.14, 0.26, '#ff8a1f', 0, 0.05, 0, s, false);
    } else {
      box(big ? 0.5 : 0.35, 0.12, big ? 0.5 : 0.35, leaf, 0, 0.08, 0, s, false);
      if (big && dz > 0) { box(0.7, 0.5, 0.5, '#2f9a3a', 0, 0.25, -0.35, s, false); box(0.72, 0.1, 0.52, '#1f6f28', 0, 0.3, -0.35, s, false); }
    }
  }
}
function refreshPlot(i) {
  const pl = plots[i], st = save.garden[i], stage = plotStage(st), dry = thirsty(st);
  const key = st ? st.t + stage + (dry ? 'd' : '') : 'x';
  if (pl.stage === key) return;
  pl.stage = key;
  buildPlant(pl.g, st && st.t, stage);
  if (pl.tag) { scene.remove(pl.tag); pl.tag = null; }
  const icon = !st ? null : stage >= 3 ? SEEDS.find(s => s.id === st.t).icon : dry ? '💧' : null;
  if (icon) { pl.tag = textSprite(icon, '#fff', 1.1); pl.tag.position.set(pl.x, 2.6, pl.z); scene.add(pl.tag); }
}
for (let i = 0; i < plots.length; i++) refreshPlot(i);
let gardenT = 0, waterDrops = null;
function updateGarden(dt) {
  if (Math.abs(player.pos.x - GARDEN.x) > 90 || Math.abs(player.pos.z - GARDEN.z) > 90) return;
  gardenT += dt;
  if (!seedMenu.classList.contains('hidden') && nearPlot() !== seedPlot) seedMenu.classList.add('hidden');
  if (gardenT > 1) { gardenT = 0; for (let i = 0; i < plots.length; i++) refreshPlot(i); }
  const t = clock.elapsedTime;
  for (const pl of plots) if (pl.tag) pl.tag.position.y = 2.6 + Math.sin(t * 3 + pl.x) * 0.15;
  if (waterDrops) {
    waterDrops.t -= dt; const a = waterDrops.m.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) { a.setY(i, a.getY(i) - dt * 4); if (a.getY(i) < 0.4) a.setY(i, 2.2); }
    a.needsUpdate = true;
    if (waterDrops.t <= 0) { scene.remove(waterDrops.m); waterDrops = null; }
  }
}
function nearPlot() {
  let best = -1, bd = 2.6;
  for (let i = 0; i < plots.length; i++) { const d = Math.hypot(player.pos.x - plots[i].x, player.pos.z - plots[i].z); if (d < bd) { bd = d; best = i; } }
  return best;
}
function gardenAction() {
  if (player.pos.x < GARDEN.x1 || player.pos.x > GARDEN.x2 || player.pos.z < GARDEN.z1 || player.pos.z > GARDEN.z2) return null;
  const i = nearPlot(); if (i < 0) return null;
  const st = save.garden[i], stage = plotStage(st);
  if (!st) return { icon: '🌱', label: 'Plantar', run: () => openSeedMenu(i) };
  if (stage >= 3) { const s = SEEDS.find(x => x.id === st.t); return { icon: s.icon, label: 'Colher', run: () => harvest(i) }; }
  if (thirsty(st)) return { icon: '💧', label: 'Regar', run: () => waterPlot(i) };
  const left = Math.max(1, Math.ceil((GROW_STAGE * 3 - plotAge(st)) / 60));
  return { icon: '⏳', label: `Crescendo (~${left} min)`, run: () => { toast(`🌱 Falta pouquinho! Volte em uns ${left} minuto(s) ou regue quando aparecer 💧`); sfx('click'); } };
}
const seedMenu = document.createElement('div'); seedMenu.id = 'seedMenu'; seedMenu.className = 'hidden';
let seedPlot = -1;
for (const s of SEEDS) {
  const b = document.createElement('button'); b.innerHTML = `${s.icon}<span>${s.name}</span>`;
  b.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); seedMenu.classList.add('hidden'); plant(seedPlot, s.id); });
  seedMenu.appendChild(b);
}
document.body.appendChild(seedMenu);
function openSeedMenu(i) { seedPlot = i; seedMenu.classList.toggle('hidden'); sfx('click'); }
function plant(i, type) {
  if (i < 0 || save.garden[i]) return;
  save.garden[i] = { t: type, p: Date.now(), w: 0, lw: Date.now() };
  persist(); refreshPlot(i); poof(new THREE.Vector3(plots[i].x, 0.6, plots[i].z), '#8a5a2b', 10); sfx('pop');
  const s = SEEDS.find(x => x.id === type);
  toast(`🌱 Você plantou ${s.name}! Regue quando aparecer 💧`); mission('plant');
}
function waterPlot(i) {
  const st = save.garden[i]; if (!st) return;
  st.w = (st.w || 0) + 40; st.lw = Date.now(); persist(); refreshPlot(i);
  if (waterDrops) scene.remove(waterDrops.m);
  const n = 40, pos = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) { pos[k * 3] = plots[i].x + rand(-1.4, 1.4); pos[k * 3 + 1] = rand(0.4, 2.2); pos[k * 3 + 2] = plots[i].z + rand(-1.4, 1.4); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#5ab8ff', size: 0.18 })); scene.add(m);
  waterDrops = { m, t: 1.6 };
  player.rig.attack = 0.4; sfx('bubble'); toast('💧 Plantinha regada! Ela cresce mais rápido'); mission('water');
}
function harvest(i) {
  const st = save.garden[i]; if (!st) return;
  const s = SEEDS.find(x => x.id === st.t);
  save.garden[i] = null; save.harvest = save.harvest || {}; save.harvest[s.id] = (save.harvest[s.id] || 0) + 1;
  save.coins += s.coins; if (player.hearts < player.maxHearts) player.hearts++;
  persist(); refreshPlot(i); updateHUD();
  poof(new THREE.Vector3(plots[i].x, 1, plots[i].z), '#ffd34a', 16); sfx('yay');
  toast(`${s.icon} Você colheu ${s.name}! +${s.coins} 🪙`); mission('harvest');
}
// ---------------------------------------------------------------------------
// Fazendinha: vaca, galinhas, ovelha e porquinho (ao lado da horta)
// ---------------------------------------------------------------------------
const FARM = { x: -116, z: 87, x1: -126, x2: -106, z1: 80, z2: 94, barn: { x1: -112, x2: -106.5, z1: 82, z2: 88 } };
places.fazenda = { x: FARM.x1 - 1, z: FARM.z, label: 'Fazendinha', icon: '🐄' };
const farmAnimals = [], eggs = [];
{
  const { x1, x2, z1, z2, barn } = FARM, wood = mat('#c9955a');
  // tira arbustos que estavam ali
  { const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const o of scene.children) if (o.isInstancedMesh) { let ch = false;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v.setFromMatrixPosition(m4);
        if (v.x > x1 - 1 && v.x < x2 + 1 && v.z > z1 - 1 && v.z < z2 + 1 && v.y < 8) { o.setMatrixAt(i, zero); ch = true; } }
      if (ch) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); } } }
  const fence = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az), hor = az === bz;
    box(hor ? len : 0.12, 0.14, hor ? 0.12 : len, wood, (ax + bx) / 2, 0.85, (az + bz) / 2);
    box(hor ? len : 0.12, 0.14, hor ? 0.12 : len, wood, (ax + bx) / 2, 0.45, (az + bz) / 2);
    const n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= n; i++) box(0.2, 1.1, 0.2, '#f4f0e8', ax + (bx - ax) * i / n, 0.55, az + (bz - az) * i / n);
    addCollider(Math.min(ax, bx) - 0.15, Math.max(ax, bx) + 0.15, Math.min(az, bz) - 0.15, Math.max(az, bz) + 0.15);
  };
  fence(x1, z1, FARM.x - 1.6, z1); fence(FARM.x + 1.6, z1, x2, z1); fence(x1, z2, x2, z2);
  fence(x1, z1, x1, FARM.z - 1.6); fence(x1, FARM.z + 1.6, x1, z2); fence(x2, z1, x2, z2);
  // celeiro vermelho
  const bx = (barn.x1 + barn.x2) / 2, bz = (barn.z1 + barn.z2) / 2, bw = barn.x2 - barn.x1, bd = barn.z2 - barn.z1;
  box(bw, 3.4, bd, '#c8323a', bx, 1.7, bz);
  for (const s of [-1, 1]) { box(0.16, 3.4, 0.16, '#ffffff', bx + s * bw / 2, 1.7, barn.z1 - 0.02); box(0.16, 3.4, 0.16, '#ffffff', bx + s * bw / 2, 1.7, barn.z2 + 0.02); }
  box(2.4, 2.4, 0.1, '#8a1f26', bx - bw / 2 - 0.02, 1.2, bz).rotation.y = Math.PI / 2;
  { const d = box(0.1, 2.4, 2.4, '#ffffff', bx - bw / 2 - 0.06, 1.2, bz); d.scale.set(0.1, 0.12, 2.4); d.rotation.x = Math.PI / 4; const d2 = box(0.1, 2.4, 2.4, '#ffffff', bx - bw / 2 - 0.06, 1.2, bz); d2.scale.set(0.1, 0.12, 2.4); d2.rotation.x = -Math.PI / 4; }
  const roofG = new THREE.Mesh(new THREE.CylinderGeometry(bd * 0.62, bd * 0.62, bw + 0.6, 3, 1), mat('#7a3a2a'));
  roofG.rotation.z = Math.PI / 2; roofG.rotation.x = Math.PI / 2; roofG.position.set(bx, 3.4 + bd * 0.3, bz); roofG.scale.set(1, 1, 0.55); roofG.castShadow = true; scene.add(roofG);
  addCollider(barn.x1, barn.x2, barn.z1, barn.z2);
  // feno, cocho e lama
  for (const [hx, hz] of [[-107.6, 90.5], [-107.6, 92.4], [-109.4, 92.4]]) { box(1.6, 1.0, 1.1, '#e8c25a', hx, 0.5, hz); box(1.62, 0.1, 1.12, '#c9a040', hx, 0.7, hz, scene, false); }
  box(3.2, 0.6, 0.9, '#8a5a2b', -121, 0.3, 92.6); box(3.0, 0.1, 0.7, '#7fc8ff', -121, 0.58, 92.6, scene, false);
  const mud = new THREE.Mesh(new THREE.CircleGeometry(2.4, 18), mat('#6b4a2a')); mud.rotation.x = -Math.PI / 2; mud.position.set(-121.5, 0.03, 83.6); mud.scale.y = 0.7; scene.add(mud);
  // ninhos das galinhas
  for (let i = 0; i < 3; i++) { box(0.9, 0.5, 0.8, '#b07a45', -113.6, 0.25, 92.8 - i * 1.0); box(0.8, 0.1, 0.7, '#e8c25a', -113.6, 0.52, 92.8 - i * 1.0, scene, false); }
  const sign = textSprite('🐄 Fazendinha', '#fff8d0', 1.3); sign.position.set(x1 - 0.7, 2.9, FARM.z - 2.6); scene.add(sign);
  box(0.2, 2.2, 0.2, wood, x1 - 0.7, 1.1, FARM.z - 2.6);
  mapRects.push({ x: FARM.x, z: FARM.z, w: x2 - x1, d: z2 - z1, color: '#a8d86a' });
  mapRects.push({ x: bx, z: bz, w: bw, d: bd, color: '#c8323a' });
}
function makeAnimal(type) {
  const g = new THREE.Group(), legs = [], body = new THREE.Group(); g.add(body); g.userData.noBatch = true; scene.add(g);
  const leg = (x, z, h, w, c) => { const l = new THREE.Group(); l.position.set(x, h, z); box(w, h, w, c, 0, -h / 2, 0, l); body.add(l); legs.push(l); };
  let head;
  if (type === 'vaca') {
    box(1.1, 0.9, 1.9, '#ffffff', 0, 1.2, 0, body);
    for (const [x, y, z, w, d] of [[0.56, 1.3, 0.3, 0.02, 0.6], [-0.56, 1.1, -0.4, 0.02, 0.7], [0.2, 1.66, -0.3, 0.5, 0.5]]) box(w || 0.5, 0.45, d, '#222', x, y, z, body, false);
    for (const [x, z] of [[-0.35, 0.7], [0.35, 0.7], [-0.35, -0.7], [0.35, -0.7]]) leg(x, z, 0.75, 0.24, '#ffffff');
    box(0.5, 0.25, 0.4, '#ffb3c8', 0, 0.68, -0.4, body, false);
    head = new THREE.Group(); head.position.set(0, 1.55, 1.05); body.add(head);
    box(0.62, 0.6, 0.62, '#ffffff', 0, 0, 0, head); box(0.5, 0.3, 0.2, '#ffb3c8', 0, -0.18, 0.36, head, false);
    for (const s of [-1, 1]) { box(0.08, 0.1, 0.05, '#111', s * 0.18, 0.1, 0.32, head, false); box(0.1, 0.24, 0.1, '#e8e0c8', s * 0.26, 0.38, 0, head, false); box(0.22, 0.1, 0.14, '#ffffff', s * 0.4, 0.15, -0.05, head, false); }
  } else if (type === 'ovelha') {
    box(1.0, 0.85, 1.3, '#f4f2ec', 0, 0.95, 0, body); box(1.1, 0.4, 1.0, '#ffffff', 0, 1.35, 0, body, false);
    for (const [x, z] of [[-0.3, 0.45], [0.3, 0.45], [-0.3, -0.45], [0.3, -0.45]]) leg(x, z, 0.55, 0.16, '#333');
    head = new THREE.Group(); head.position.set(0, 1.15, 0.8); body.add(head);
    box(0.42, 0.45, 0.45, '#333', 0, 0, 0, head); box(0.5, 0.2, 0.45, '#ffffff', 0, 0.28, -0.05, head, false);
    for (const s of [-1, 1]) { box(0.07, 0.07, 0.04, '#fff', s * 0.12, 0.05, 0.23, head, false); box(0.24, 0.1, 0.12, '#333', s * 0.3, 0.05, -0.05, head, false); }
  } else if (type === 'porco') {
    box(0.9, 0.7, 1.3, '#ffa6c0', 0, 0.75, 0, body);
    for (const [x, z] of [[-0.28, 0.42], [0.28, 0.42], [-0.28, -0.42], [0.28, -0.42]]) leg(x, z, 0.4, 0.2, '#ff94b4');
    box(0.08, 0.2, 0.08, '#ff94b4', 0, 0.95, -0.7, body, false);
    head = new THREE.Group(); head.position.set(0, 0.85, 0.78); body.add(head);
    box(0.62, 0.55, 0.4, '#ffa6c0', 0, 0, 0, head); box(0.32, 0.22, 0.12, '#ff7aa4', 0, -0.06, 0.24, head, false);
    for (const s of [-1, 1]) { box(0.06, 0.06, 0.03, '#111', s * 0.07, -0.06, 0.31, head, false); box(0.07, 0.08, 0.04, '#111', s * 0.17, 0.12, 0.21, head, false); box(0.18, 0.16, 0.06, '#ff94b4', s * 0.22, 0.3, 0.05, head, false); }
  } else {
    box(0.42, 0.42, 0.55, '#ffffff', 0, 0.45, 0, body); box(0.12, 0.3, 0.3, '#f4f0e8', 0, 0.6, -0.3, body, false);
    for (const x of [-0.1, 0.1]) leg(x, 0, 0.25, 0.06, '#ffb02a');
    head = new THREE.Group(); head.position.set(0, 0.78, 0.25); body.add(head);
    box(0.26, 0.3, 0.26, '#ffffff', 0, 0, 0, head); box(0.08, 0.14, 0.16, '#e8202a', 0, 0.2, 0, head, false);
    box(0.1, 0.07, 0.14, '#ffb02a', 0, -0.02, 0.18, head, false); box(0.06, 0.1, 0.06, '#e8202a', 0, -0.12, 0.13, head, false);
    for (const s of [-1, 1]) box(0.04, 0.05, 0.03, '#111', s * 0.1, 0.05, 0.12, head, false);
  }
  mergeChildren(body); for (const l of legs) mergeChildren(l); mergeChildren(head);
  return { g, body, legs, head };
}
const ANIMAL_INFO = {
  vaca: { name: 'Mimosa', icon: '🐄', say: ['Muuuu! 🐄', 'Muu? 💛'], speed: 1.2, r: 1.1 },
  ovelha: { name: 'Flor', icon: '🐑', say: ['Méééé! 🐑', 'Mé? ☁️'], speed: 1.4, r: 0.8 },
  porco: { name: 'Bacon', icon: '🐷', say: ['Oinc oinc! 🐷', 'Oinc! 💩'], speed: 1.5, r: 0.7 },
  galinha: { name: 'Pipoca', icon: '🐔', say: ['Có có có! 🐔', 'Cocoricó! 🥚'], speed: 1.8, r: 0.35 },
};
for (const [type, x, z] of [['vaca', -118, 86], ['ovelha', -122, 89], ['porco', -121.5, 83.6], ['galinha', -115, 91], ['galinha', -116.5, 92.5], ['galinha', -114.5, 89.8]]) {
  const m = makeAnimal(type), info = ANIMAL_INFO[type];
  const a = { type, info, ...m, pos: new THREE.Vector3(x, 0, z), heading: rand(0, 6.28), target: { x, z }, wait: rand(1, 4), cd: 0, milkCd: 0, bubble: null, bubbleT: 0 };
  a.rig = { group: a.g }; farmAnimals.push(a);
}
function farmSpot() {
  for (let i = 0; i < 30; i++) {
    const x = rand(FARM.x1 + 1.2, FARM.x2 - 1.2), z = rand(FARM.z1 + 1.2, FARM.z2 - 1.2), b = FARM.barn;
    if (x > b.x1 - 1.2 && z > b.z1 - 1.2 && z < b.z2 + 1.2) continue;
    if (x > -110.5 && z > 89.5) continue; // feno
    return { x, z };
  }
  return { x: FARM.x - 3, z: FARM.z };
}
function animalSound(type) {
  if (type === 'vaca') { tone(150, 0.7, 'sawtooth', 0.06, 0, -40); }
  else if (type === 'ovelha') { for (let i = 0; i < 4; i++) tone(420 - i * 10, 0.12, 'sawtooth', 0.05, i * 0.1); }
  else if (type === 'porco') { tone(200, 0.12, 'square', 0.06, 0, 80); tone(220, 0.12, 'square', 0.06, 0.18, 80); }
  else { tone(900, 0.06, 'square', 0.05); tone(700, 0.08, 'square', 0.05, 0.1); }
}
let eggT = 6;
function spawnEgg() {
  if (eggs.length >= 3) return;
  const k = [0, 1, 2].find(n => !eggs.some(e => e.k === n));
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mat('#fff6e0')); m.scale.y = 1.3; m.position.set(-113.6, 0.68, 92.8 - k * 1.0); scene.add(m);
  eggs.push({ m, k, x: m.position.x, z: m.position.z });
}
function farmAction() {
  if (player.vehicle) return null;
  const px = player.pos.x, pz = player.pos.z;
  if (px < FARM.x1 - 1 || px > FARM.x2 + 1 || pz < FARM.z1 - 1 || pz > FARM.z2 + 1) return null;
  for (const e of eggs) if (Math.hypot(px - e.x, pz - e.z) < 1.6) return { icon: '🥚', label: 'Pegar ovo', run: () => takeEgg(e) };
  let best = null, bd = 2.3;
  for (const a of farmAnimals) { const d = Math.hypot(px - a.pos.x, pz - a.pos.z) - a.info.r * 0.6; if (d < bd) { bd = d; best = a; } }
  if (!best) return null;
  const a = best;
  if (a.type === 'vaca' && a.milkCd <= 0) return { icon: '🥛', label: 'Tirar leite', run: () => milkCow(a) };
  return { icon: '💛', label: `Carinho ${a.info.icon}`, run: () => petAnimal(a) };
}
function takeEgg(e) {
  scene.remove(e.m); eggs.splice(eggs.indexOf(e), 1);
  save.coins += 1; save.eggs = (save.eggs || 0) + 1; persist(); updateHUD();
  poof(new THREE.Vector3(e.x, 0, e.z), '#fff6e0', 8); sfx('coin'); toast(`🥚 Ovo fresquinho! (${save.eggs} no total) +1 🪙`); mission('egg');
}
function milkCow(a) {
  a.milkCd = 60; a.wait = 4; save.coins += 2; persist(); updateHUD();
  sayOver(a, 'Muuu! 🥛', 2.6); animalSound('vaca'); poof(a.pos, '#ffffff', 10);
  holdFood('🥛', 'Leite fresquinho da Mimosa! 🥛 +❤️'); mission('milk');
}
function petAnimal(a) {
  a.wait = 2.5; a.heading = Math.atan2(player.pos.x - a.pos.x, player.pos.z - a.pos.z);
  sayOver(a, randOf(a.info.say), a.type === 'galinha' ? 1.4 : a.type === 'vaca' ? 2.8 : 2.0); animalSound(a.type);
  poof(a.pos, '#ff8ac8', 6); player.rig.attack = 0.3; mission('farmpet');
}
function updateFarm(dt) {
  if (Math.abs(player.pos.x - FARM.x) > 100 || Math.abs(player.pos.z - FARM.z) > 100) { for (const a of farmAnimals) a.g.visible = false; return; }
  const t = clock.elapsedTime;
  eggT -= dt; if (eggT <= 0) { eggT = rand(20, 35); spawnEgg(); }
  for (const a of farmAnimals) {
    a.g.visible = Math.hypot(a.pos.x - camera.position.x, a.pos.z - camera.position.z) < 90;
    a.milkCd -= dt; a.cd -= dt;
    let moving = false;
    if (a.wait > 0) a.wait -= dt;
    else {
      const dx = a.target.x - a.pos.x, dz = a.target.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.3) { a.wait = rand(2, 7); a.target = farmSpot(); }
      else { a.pos.x += dx / d * a.info.speed * dt; a.pos.z += dz / d * a.info.speed * dt; a.heading = angLerp(a.heading, Math.atan2(dx, dz), Math.min(1, dt * 4)); moving = true; }
    }
    // empurra o jogador de leve para não atravessar
    const pdx = player.pos.x - a.pos.x, pdz = player.pos.z - a.pos.z, pd = Math.hypot(pdx, pdz), m = a.info.r + 0.4;
    if (pd < m && pd > 0.01 && !player.vehicle) { player.pos.x = a.pos.x + pdx / pd * m; player.pos.z = a.pos.z + pdz / pd * m; }
    if (!a.g.visible) continue;
    a.g.position.copy(a.pos); a.g.rotation.y = a.heading;
    const sw = moving ? Math.sin(t * (a.type === 'galinha' ? 16 : 8) + a.pos.x) * 0.5 : 0;
    a.legs.forEach((l, i) => { l.rotation.x = (i % 2 ? sw : -sw) * (i > 1 ? -1 : 1); });
    a.body.position.y = moving ? Math.abs(Math.sin(t * 8)) * 0.04 : 0;
    a.head.rotation.x = !moving && a.type !== 'galinha' ? 0.35 + Math.sin(t * 1.5 + a.pos.z) * 0.15 : a.type === 'galinha' ? Math.max(0, Math.sin(t * 3 + a.pos.x)) * 0.7 : 0;
    if (a.cd <= 0 && Math.hypot(pdx, pdz) < 10 && Math.random() < dt * 0.08) { a.cd = rand(6, 12); sayOver(a, randOf(a.info.say), a.type === 'galinha' ? 1.4 : a.type === 'vaca' ? 2.8 : 2.0); if (save.sound) animalSound(a.type); }
    tickBubble(a, dt);
  }
  for (const e of eggs) e.m.rotation.y = t;
}
// ---------------------------------------------------------------------------
// Lava-rápido e pintura de carro (ao lado do posto)
// ---------------------------------------------------------------------------
const WASH = { x: 140, z1: -95, z2: -81, w: 5.4 };
const PAINT = { x: 150, z: -88 };
const washBrushes = [];
{
  const { x, z1, z2, w } = WASH, zc = (z1 + z2) / 2, len = z2 - z1;
  box(w + 2, 0.06, len + 6, '#9aa0a8', x, 0.05, zc, scene, false);
  for (let i = 0; i < 7; i++) box(0.5, 0.07, 0.5, '#3aa0ff', x, 0.07, z1 - 2 + i * ((len + 4) / 6), scene, false);
  for (const s of [-1, 1]) {
    box(0.4, 1.1, len, '#3a8ad8', x + s * (w / 2 + 0.2), 0.55, zc); addCollider(x + s * (w / 2 + 0.2) - 0.2, x + s * (w / 2 + 0.2) + 0.2, z1, z2);
    for (const zz of [z1, z2]) box(0.45, 4.4, 0.45, '#3a8ad8', x + s * (w / 2 + 0.2), 2.2, zz);
  }
  for (const zz of [z1, z2]) { box(w + 1.3, 0.8, 0.45, '#ffd34a', x, 4.4, zz); for (let i = 0; i < 6; i++) box(0.1, 1.4, 0.06, ['#ff5a8a', '#5ad0ff', '#ffffff'][i % 3], x - w / 2 + 0.5 + i * (w - 1) / 5, 3.3, zz, scene, false); }
  const t = textSprite('🫧 Lava-Rápido', '#bfe6ff', 1.6); t.position.set(x, 5.8, z1); scene.add(t);
  // escovas giratórias
  for (const [ox, oz] of [[-1.9, -4], [1.9, -4], [-1.9, 2], [1.9, 2]]) {
    const g = new THREE.Group(); g.position.set(x + ox, 0, zc + oz); g.userData.noBatch = true; scene.add(g);
    const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 3.2, 10), mat(ox < 0 ? '#ff5a8a' : '#5ad0ff')); brush.position.y = 1.9; g.add(brush);
    for (let k = 0; k < 6; k++) box(0.08, 3.0, 0.5, '#ffffff', Math.cos(k) * 0.5, 1.9, Math.sin(k) * 0.5, g, false).rotation.y = -k;
    box(0.15, 0.15, 0.15, '#666', 0, 3.6, 0, g, false);
    washBrushes.push(g);
  }
  // pátio de pintura colorido
  const cols = ['#ff4a4a', '#ff9a2a', '#ffd34a', '#2fbf5b', '#3aa0ff', '#b05aff'];
  cols.forEach((c, i) => box(6, 0.06, 1.4, c, PAINT.x, 0.06, PAINT.z - 3.5 + i * 1.4, scene, false));
  box(0.3, 3.2, 0.3, '#555', PAINT.x + 3.6, 1.6, PAINT.z - 4); box(0.3, 3.2, 0.3, '#555', PAINT.x + 3.6, 1.6, PAINT.z + 4);
  box(0.3, 0.3, 8.3, '#555', PAINT.x + 3.6, 3.2, PAINT.z);
  for (let i = 0; i < 3; i++) box(0.4, 0.6, 0.4, cols[i * 2], PAINT.x + 3.6, 2.7, PAINT.z - 2 + i * 2);
  addCollider(PAINT.x + 3.4, PAINT.x + 3.8, PAINT.z - 4.2, PAINT.z + 4.2);
  const t2 = textSprite('🎨 Pintura', '#ffe0f4', 1.4); t2.position.set(PAINT.x, 4.6, PAINT.z); scene.add(t2);
  mapRects.push({ x: WASH.x, z: zc, w: w + 2, d: len + 6, color: '#9aa0a8' }, { x: PAINT.x, z: PAINT.z, w: 6, d: 8.4, color: '#ff9a2a' });
  places.lavarapido = { x: WASH.x, z: WASH.z1 - 5, label: 'Lava-Rápido', icon: '🫧' };
}
let washing = null;
function carOk(v) { return v && !v.def.fly && !v.boat && !v.rider && v.bodyM; }
function updateWash(dt) {
  if (Math.abs(player.pos.x - WASH.x) > 80 || Math.abs(player.pos.z - WASH.z1) > 80) return;
  const v = player.vehicle, inside = carOk(v) && Math.abs(v.pos.x - WASH.x) < WASH.w / 2 && v.pos.z > WASH.z1 && v.pos.z < WASH.z2;
  const spin = washing ? 9 : 1.5;
  for (const b of washBrushes) b.rotation.y += dt * spin;
  if (inside) {
    if (!washing) { washing = { t: 0, v, dir: v.speed }; toast('🫧 Lavando o carro... siga em frente devagar!'); }
    washing.t += dt;
    if (Math.random() < dt * 14) poof(new THREE.Vector3(v.pos.x + rand(-1.5, 1.5), 0, v.pos.z + rand(-1.5, 1.5)), randOf(['#ffffff', '#bfe6ff', '#ffc8f0']), 3);
    if (Math.random() < dt * 3) tone(rand(500, 1100), 0.08, 'sine', 0.04, 0, 300);
    v.speed = clamp(v.speed, -4, 4);
  } else if (washing) {
    if (washing.t > 1.2 && washing.v === v) {
      for (let i = 0; i < 3; i++) poof(v.pos, '#ffe066', 12);
      sfx('yay'); save.coins += 1; persist(); updateHUD(); toast('✨ Carro limpinho e brilhando! +1 🪙'); mission('wash');
    }
    washing = null;
  }
}
function paintAction() {
  const v = player.vehicle;
  if (!carOk(v) || Math.abs(v.pos.x - PAINT.x) > 3.4 || Math.abs(v.pos.z - PAINT.z) > 4.2) return null;
  return { icon: '🎨', label: 'Pintar carro', run: () => paintMenu.classList.toggle('hidden') };
}
const PAINT_COLORS = [['#ff4a4a', 'Vermelho'], ['#ff9a2a', 'Laranja'], ['#ffd34a', 'Amarelo'], ['#2fbf5b', 'Verde'], ['#3aa0ff', 'Azul'], ['#b05aff', 'Roxo'], ['#ff8ac8', 'Rosa'], ['#ffffff', 'Branco'], ['#2b2b30', 'Preto'], ['#7ae8e0', 'Turquesa'], ['#c0c0c8', 'Prata'], ['#ffcf3a', 'Dourado']];
const paintMenu = document.createElement('div'); paintMenu.id = 'paintMenu'; paintMenu.className = 'hidden';
for (const [c, name] of PAINT_COLORS) {
  const b = document.createElement('button'); b.innerHTML = `<i style="display:block;width:38px;height:38px;border-radius:50%;background:${c};border:3px solid #0003"></i><span>${name}</span>`;
  b.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); paintMenu.classList.add('hidden'); paintCar(c); });
  paintMenu.appendChild(b);
}
document.body.appendChild(paintMenu);
function paintCar(c) {
  const v = player.vehicle; if (!carOk(v)) return;
  if (!v.ownPaint) {
    const own = v.bodyM.clone(), old = v.bodyM;
    v.group.traverse(o => { if (o.isMesh) { if (o.material === old) o.material = own; else if (Array.isArray(o.material)) o.material = o.material.map(m => m === old ? own : m); } });
    v.bodyM = own; v.ownPaint = true;
  }
  v.bodyM.color.set(c);
  for (let i = 0; i < 3; i++) poof(v.pos, c, 14);
  tone(300, 0.5, 'sawtooth', 0.03, 0, 200); sfx('buy'); toast('🎨 Pintura nova! Ficou lindo!'); mission('paint');
}
// ---- Fábrica de Squish (comprar, evoluir máquinas, contratar ajudantes) ------------
const SQUISH = [
  { name: 'Squish Gelatina', icon: '🍮', value: 10, color: '#ffb3d1', cost: 0, hire: 30, belt: '#8a5a32', frame: '#c08a52', label: 'Esteira de Madeira' },
  { name: 'Squish Brilhante', icon: '✨', value: 50, color: '#6fd3ff', cost: 1000, hire: 300, belt: '#3a3f48', frame: '#9aa3ad', label: 'Máquina de Brilho' },
  { name: 'Squish Arco-íris', icon: '🌈', value: 200, color: '#c78bff', cost: 5000, hire: 1500, belt: '#5a1a6a', frame: '#ff4ad8', label: 'Máquina Neon' },
  { name: 'Squish Gigante', icon: '👑', value: 1000, color: '#ffd34a', cost: 25000, hire: 7500, belt: '#5a4410', frame: '#ffcf3a', label: 'Máquina Real' },
];
const FAB = { x: -38, z: -121, w: 30, d: 24, price: 100, rows: [-127.5, -122.5, -117.5, -112.5], st: [-46, -39, -32], binX: -26.5, m: [], blobs: [] };
const FAB_STEPS = [['🥣', 'Moldar a massa'], ['🫧', 'Banho de brilho'], ['🎨', 'Pintar e decorar']];
if (!save.factory) save.factory = { own: false, m: SQUISH.map((_, i) => ({ own: i === 0, w: [0, 0, 0], turbo: 0, b1: 0, b2: 0, bin: 0 })) };
if (!save.carry) save.carry = [0, 0, 0, 0];
if (!save.squishCol) save.squishCol = [0, 0, 0, 0];
const squishGeo = new THREE.SphereGeometry(0.42, 14, 10);
function makeSquish(color, scale = 1, face = true) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(squishGeo, mat(color)); body.scale.set(1, 0.72, 1); body.position.y = 0.3; body.castShadow = true; g.add(body);
  if (face) {
    for (const s of [-1, 1]) {
      box(0.08, 0.12, 0.04, '#222', s * 0.14, 0.38, 0.39, g, false);
      box(0.1, 0.05, 0.03, '#ff8ab0', s * 0.25, 0.3, 0.37, g, false);
    }
    box(0.12, 0.04, 0.03, '#7a2b2b', 0, 0.28, 0.41, g, false);
  }
  g.scale.setScalar(scale); g.userData.noBatch = true;
  return g;
}
{
  // ---- prédio da fábrica (feito à mão: janelas de vidro de verdade, teto claro com vigas e luminárias)
  const { x, z, w, d } = FAB, H = 7.5, X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, T = 0.25;
  const outM = mat('#ff9cc8'), inM = mat('#fdeef5'), trimM = mat('#ffffff');
  const glassF = new THREE.MeshLambertMaterial({ color: '#d4ecff', transparent: true, opacity: 0.22, depthWrite: false });
  const roofG = new THREE.Group(); roofG.userData.noBatch = true; scene.add(roofG);
  // parede com buracos (u = ao longo da parede, v = altura)
  const wallH = (ax, c, out, a0, a1, holes) => {
    const B = (u0, u1, v0, v1, m, cc, th, sh = false) => {
      if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return;
      const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
      if (ax === 'x') box(u1 - u0, v1 - v0, th, m, u, v, cc, scene, sh); else box(th, v1 - v0, u1 - u0, m, cc, v, u, scene, sh);
    };
    for (const [m, cc] of [[outM, c + out * T / 2], [inM, c - out * T / 2]]) {
      let cur = a0;
      for (const h of holes) { B(cur, h[0], 0, H, m, cc, T, m === outM); B(h[0], h[1], 0, h[2], m, cc, T); B(h[0], h[1], h[3], H, m, cc, T); cur = h[1]; }
      B(cur, a1, 0, H, m, cc, T, m === outM);
    }
    for (const h of holes) {
      if (h[4] === 'door') { B(h[0] - 0.15, h[0], 0, h[3], mat('#ffd34a'), c, 2 * T + 0.1); B(h[1], h[1] + 0.15, 0, h[3], mat('#ffd34a'), c, 2 * T + 0.1); B(h[0] - 0.15, h[1] + 0.15, h[3], h[3] + 0.2, mat('#ffd34a'), c, 2 * T + 0.1); continue; }
      const th = 2 * T + 0.08;
      B(h[0], h[1], h[2], h[3], glassF, c, 0.06);
      B(h[0] - 0.08, h[1] + 0.08, h[2] - 0.08, h[2] + 0.1, trimM, c + out * 0.1, th + 0.2);
      B(h[0], h[1], h[3] - 0.1, h[3], trimM, c, th);
      B(h[0], h[0] + 0.1, h[2], h[3], trimM, c, th); B(h[1] - 0.1, h[1], h[2], h[3], trimM, c, th);
      for (let u = h[0] + 1.0; u < h[1] - 0.3; u += 1.0) B(u - 0.04, u + 0.04, h[2], h[3], trimM, c, th);
    }
  };
  const winV = [2.0, 5.2];
  wallH('x', Z0, -1, X0, X1, [[-51, -46.5, ...winV], [-40, -36, 0, 4.4, 'door'], [-29.5, -25, ...winV]]);
  wallH('x', Z1, 1, X0, X1, [[-51, -45, ...winV], [-42, -35, ...winV], [-32, -25, ...winV]]);
  wallH('z', X0, -1, Z0, Z1, [[-131, -125, ...winV], [-123, -117, ...winV], [-115, -111, ...winV]]);
  wallH('z', X1, 1, Z0, Z1, [[-131, -125, ...winV], [-123, -117, ...winV], [-115, -111, ...winV]]);
  for (const c of [[X0 - 0.25, X0 + 0.25, Z0, Z1], [X1 - 0.25, X1 + 0.25, Z0, Z1], [X0, -40, Z0 - 0.25, Z0 + 0.25], [-36, X1, Z0 - 0.25, Z0 + 0.25], [X0, X1, Z1 - 0.25, Z1 + 0.25]]) colliders.push({ minX: c[0], maxX: c[1], minZ: c[2], maxZ: c[3], maxY: H });
  // faixas brancas por fora, rodapé
  for (const [y, hh, m] of [[H - 0.15, 0.3, trimM], [0.2, 0.4, mat('#c2187a')]]) {
    box(w + 0.7, hh, 0.1, m, x, y, Z1 + 0.3, scene, false); box(0.1, hh, d + 0.7, m, X0 - 0.3, y, z, scene, false); box(0.1, hh, d + 0.7, m, X1 + 0.3, y, z, scene, false);
    if (y > 1) box(w + 0.7, hh, 0.1, m, x, y, Z0 - 0.3, scene, false);
    else { box(-40 - X0 + 0.35, hh, 0.1, m, (X0 - 0.35 - 40) / 2, y, Z0 - 0.3, scene, false); box(X1 + 0.35 + 36, hh, 0.1, m, (X1 + 0.35 - 36) / 2, y, Z0 - 0.3, scene, false); }
  }
  // telhado, forro claro, claraboias e o squish gigante em cima
  box(w + 0.8, 0.5, d + 0.8, '#ff6fae', x, H + 0.25, z, roofG);
  box(w - 0.5, 0.06, d - 0.5, new THREE.MeshLambertMaterial({ color: '#fff7fb', emissive: '#7a6a70' }), x, H - 0.03, z, roofG, false);
  for (const sx of [-45, -31]) box(5, 0.25, 4, '#bfe6ff', sx, H + 0.55, z, roofG, false);
  { const big = makeSquish('#ff8ac8', 4.5); big.position.set(x + 8, H + 0.4, z + 4); big.rotation.y = -0.6; roofG.add(big); }
  { const sil = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 9, 16), mat('#ffd0e6')); sil.position.set(X1 + 2.2, 4.5, Z1 - 3); sil.castShadow = true; scene.add(sil);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.4, 16), mat('#ff6fae')); cap.position.set(X1 + 2.2, 9.7, Z1 - 3); scene.add(cap); circleColliders.push({ x: X1 + 2.2, z: Z1 - 3, r: 1.7 }); }
  // entrada: placa grande, toldo listrado e vasos
  const signM = addSign('FÁBRICA DE SQUISH', x, 6.0, Z0 - 0.32, Math.PI, 11, '#ff4fa0', '#fff', '🧸');
  for (let k = 0; k < 6; k++) box(0.8, 0.12, 2.2, k % 2 ? '#ffffff' : '#ff4fa0', -40.4 + k * 0.8 + 0.4, 4.75, Z0 - 1.05, scene, false);
  for (const sx of [-41.2, -34.8]) { box(0.8, 0.7, 0.8, '#e8e4dc', sx, 0.35, Z0 - 0.9); box(0.9, 1.0, 0.9, '#3fae45', sx, 1.2, Z0 - 0.9); circleColliders.push({ x: sx, z: Z0 - 0.9, r: 0.45 }); }
  // piso de fábrica com linhas amarelas de segurança
  const ft = canvasTex(64, 64, (g2) => { g2.fillStyle = '#e6e9ee'; g2.fillRect(0, 0, 64, 64); g2.strokeStyle = '#d2d7de'; g2.lineWidth = 2; g2.strokeRect(0, 0, 64, 64); });
  ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(10, 8);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.5, d - 0.5), new THREE.MeshLambertMaterial({ map: ft }));
  fl.rotation.x = -Math.PI / 2; fl.position.set(x, 0.07, z); fl.receiveShadow = true; scene.add(fl);
  for (const row of FAB.rows) for (const dz of [-1.05, -2.35]) box(26, 0.02, 0.12, '#ffd34a', -37.5, 0.09, row + dz, scene, false);
  // vigas de aço e luminárias penduradas
  const lampM = new THREE.MeshLambertMaterial({ color: '#fffbe6', emissive: '#fff3c0' });
  for (let bx2 = X0 + 3; bx2 < X1 - 1; bx2 += 5) {
    box(0.3, 0.45, d - 0.6, '#9aa3ad', bx2, H - 0.45, z, roofG, false);
    for (const row of FAB.rows) { box(0.06, 1.4, 0.06, '#555', bx2, H - 1.3, row - 1.6, roofG, false); box(1.3, 0.14, 0.5, lampM, bx2, H - 2.05, row - 1.6, roofG, false); }
  }
  // paletes com caixas, relógio, cartazes e lixeiras de reciclagem
  for (const [px, pz] of [[-24.6, -130.8], [-24.6, -128.3]]) {
    box(1.6, 0.15, 1.6, '#c08a52', px, 0.1, pz); for (let k = 0; k < 4; k++) box(0.7, 0.55, 0.7, ['#d9a066', '#c98d55'][k % 2], px + (k % 2 ? 0.37 : -0.37), 0.45 + (k > 1 ? 0.56 : 0), pz + (k % 2 ? 0.2 : -0.2));
    colliders.push({ minX: px - 0.85, maxX: px + 0.85, minZ: pz - 0.85, maxZ: pz + 0.85 });
  }
  { const clk = new THREE.Mesh(new THREE.CircleGeometry(0.6, 20), new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g2) => { g2.fillStyle = '#fff'; g2.beginPath(); g2.arc(32, 32, 30, 0, 7); g2.fill(); g2.strokeStyle = '#333'; g2.lineWidth = 3; g2.stroke(); g2.beginPath(); g2.moveTo(32, 32); g2.lineTo(32, 12); g2.moveTo(32, 32); g2.lineTo(46, 36); g2.stroke(); }) }));
    clk.position.set(-31, 5.0, Z0 + 0.27); scene.add(clk); }
  const poster = canvasTex(128, 160, (g2) => {
    g2.fillStyle = '#ffe3f0'; g2.fillRect(0, 0, 128, 160); g2.fillStyle = '#ff8ac8'; g2.beginPath(); g2.ellipse(64, 80, 46, 36, 0, 0, 7); g2.fill();
    g2.fillStyle = '#222'; g2.fillRect(48, 70, 8, 12); g2.fillRect(72, 70, 8, 12); g2.fillStyle = '#ff5a8a'; g2.fillRect(38, 86, 10, 5); g2.fillRect(80, 86, 10, 5);
    g2.fillStyle = '#c2187a'; g2.font = 'bold 22px sans-serif'; g2.textAlign = 'center'; g2.fillText('SQUISH!', 64, 30); g2.font = '13px sans-serif'; g2.fillText('feito com carinho', 64, 140);
  });
  for (const pz of [-124, -116]) { const ps = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.75), new THREE.MeshLambertMaterial({ map: poster })); ps.rotation.y = Math.PI / 2; ps.position.set(X0 + 0.27, 1.2, pz); scene.add(ps); }
  // registra o prédio (câmera, telhado, mapa)
  const b = { name: 'Fábrica de Squish', kind: 'public', inner: { minX: X0 + 0.3, maxX: X1 - 0.3, minZ: Z0 + 0.3, maxZ: Z1 - 0.3 }, roof: roofG, door: { x, z: Z0 - 1.5 }, group: null, h: H };
  buildings.push(b); FAB.b = b;
  mapRects.push({ x, z, w, d, color: '#ff8ac8' });
  places.fabrica = { x: b.door.x, z: b.door.z - 2, label: 'Fábrica de Squish', icon: '🏭' };
  FAB.saleSign = textSprite('🏭 À venda: 100 🪙', '#ffe066', 1.3); FAB.saleSign.position.set(x, 3.3, Z0 - 2.2); scene.add(FAB.saleSign);
  // ---- máquinas: Fazedor de Squish com carinha, esteira com rolos, arco de bolhas, arco de pintura e caixa
  const beltTex = canvasTex(64, 16, (g2) => { g2.fillStyle = '#5a6170'; g2.fillRect(0, 0, 64, 16); g2.fillStyle = '#727a8a'; for (let i = 0; i < 64; i += 8) g2.fillRect(i, 0, 3, 16); });
  const faceTex = (c) => canvasTex(128, 96, (g2) => {
    g2.fillStyle = c; g2.fillRect(0, 0, 128, 96);
    g2.fillStyle = '#fff'; g2.beginPath(); g2.roundRect(14, 12, 100, 70, 16); g2.fill();
    g2.fillStyle = '#222'; g2.beginPath(); g2.ellipse(46, 42, 9, 12, 0, 0, 7); g2.fill(); g2.beginPath(); g2.ellipse(82, 42, 9, 12, 0, 0, 7); g2.fill();
    g2.fillStyle = '#fff'; g2.fillRect(48, 34, 4, 4); g2.fillRect(84, 34, 4, 4);
    g2.fillStyle = '#ff8ab0'; g2.beginPath(); g2.ellipse(32, 58, 9, 5, 0, 0, 7); g2.fill(); g2.beginPath(); g2.ellipse(96, 58, 9, 5, 0, 0, 7); g2.fill();
    g2.strokeStyle = '#222'; g2.lineWidth = 4; g2.beginPath(); g2.arc(64, 54, 10, 0.2, Math.PI - 0.2); g2.stroke();
  });
  const cyl = (rt, rb, hh, c, px, py, pz, par, rx = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, hh, 14), typeof c === 'string' ? mat(c) : c); m.position.set(px, py, pz); m.rotation.set(rx, 0, rz); m.castShadow = true; par.add(m); return m; };
  SQUISH.forEach((sq, i) => {
    const row = FAB.rows[i], st = FAB.st;
    const grp = new THREE.Group(); grp.userData.noBatch = true; scene.add(grp);
    const bt = beltTex.clone(); bt.needsUpdate = true; bt.wrapS = THREE.RepeatWrapping; bt.repeat.set(12, 1);
    const x0 = st[0] - 1.6, x1 = FAB.binX - 1.0, L = x1 - x0, bx = (x0 + x1) / 2;
    // esteira: lona que anda, trilhos laterais, rolos nas pontas e pernas
    const top = new THREE.Mesh(new THREE.BoxGeometry(L, 0.1, 1.3), new THREE.MeshLambertMaterial({ map: bt, color: '#ffffff' })); top.position.set(bx, 1.0, row); top.receiveShadow = true; grp.add(top);
    for (const s of [-1, 1]) box(L, 0.22, 0.12, sq.frame, bx, 1.08, row + s * 0.72, grp);
    box(L, 0.35, 1.25, '#3a3f48', bx, 0.78, row, grp, false);
    for (const ex of [x0, x1]) cyl(0.2, 0.2, 1.4, '#9aa3ad', ex, 0.95, row, grp, Math.PI / 2);
    for (let lx = x0 + 0.4; lx < x1; lx += 3) for (const s of [-1, 1]) box(0.12, 0.7, 0.12, '#555b66', lx, 0.35, row + s * 0.55, grp, false);
    // Fazedor de Squish: corpo com carinha, funil de massa e cano até o teto
    const mk = st[0] - 3.1;
    box(2.2, 2.2, 2.2, sq.frame, mk, 1.1, row, grp);
    { const f = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.25), new THREE.MeshLambertMaterial({ map: faceTex(sq.frame) })); f.position.set(mk, 1.35, row - 1.11); f.rotation.y = Math.PI; grp.add(f); }
    cyl(0.95, 0.35, 1.2, '#f4f6f8', mk, 2.8, row, grp); cyl(0.12, 0.12, 4.2 - 0.2, '#b8c0cc', mk, 5.4, row, grp);
    box(0.2, 0.2, 0.2, '#2fdf5b', mk - 0.6, 1.9, row - 1.12, grp, false); box(0.2, 0.2, 0.2, '#ff3030', mk - 0.25, 1.9, row - 1.12, grp, false);
    // etapa 1: tigela de massa com batedor
    box(1.5, 1.4, 1.4, '#e9edf3', st[0], 0.7, row + 1.4, grp); cyl(0.65, 0.45, 0.5, '#fff3d6', st[0], 1.65, row + 1.4, grp);
    const mixer = new THREE.Group(); mixer.position.set(st[0], 2.35, row + 1.4); grp.add(mixer); box(0.1, 0.9, 0.1, '#888', 0, 0, 0, mixer, false); box(0.6, 0.08, 0.1, '#888', 0, -0.4, 0, mixer, false);
    // etapa 2: arco de bolhas com caixa d'água
    for (const s of [-1, 1]) box(0.22, 2.6, 0.22, '#9aa3ad', st[1], 1.3, row + s * 0.95, grp);
    box(0.5, 0.3, 2.2, '#9aa3ad', st[1], 2.6, row, grp);
    for (const s of [-0.5, 0, 0.5]) cyl(0.08, 0.14, 0.3, '#6fd3ff', st[1], 2.35, row + s, grp);
    cyl(0.6, 0.6, 1.8, new THREE.MeshLambertMaterial({ color: '#6fd3ff', transparent: true, opacity: 0.55 }), st[1], 0.9, row + 1.65, grp);
    // etapa 3: arco de pintura com bicos coloridos e mesa de tintas
    for (const s of [-1, 1]) box(0.22, 2.6, 0.22, '#ffffff', st[2], 1.3, row + s * 0.95, grp);
    box(0.5, 0.3, 2.2, '#ffffff', st[2], 2.6, row, grp);
    ['#ff5a8a', '#3aa0ff', '#2fdf5b', '#ffd34a'].forEach((c, k) => { cyl(0.07, 0.12, 0.3, c, st[2], 2.35, row - 0.6 + k * 0.4, grp); box(0.22, 0.42, 0.22, c, st[2] - 0.5 + k * 0.33, 1.3, row + 1.5, grp, false); });
    box(1.5, 0.9, 0.9, '#e9edf3', st[2], 0.45, row + 1.5, grp);
    const brush = new THREE.Group(); brush.position.set(st[2] + 0.6, 2.1, row); grp.add(brush); box(0.1, 0.8, 0.1, '#c08a52', 0, 0, 0, brush, false); box(0.16, 0.18, 0.16, '#ff5a8a', 0, -0.45, 0, brush, false);
    // caixa de saída e caixas de papelão empilhadas
    const bxx = FAB.binX;
    box(1.8, 0.9, 1.8, '#c08a52', bxx, 0.45, row, grp); box(1.6, 0.1, 1.6, '#8a5a32', bxx, 0.86, row, grp, false);
    for (let k = 0; k < 3; k++) box(0.7, 0.55, 0.7, k % 2 ? '#d9a066' : '#c98d55', bxx + 0.2, 0.28 + k * 0.56, row + 1.6, grp);
    const pile = []; for (let k = 0; k < 5; k++) { const s = makeSquish(sq.color, 0.8, k < 2); s.position.set(bxx + rand(-0.4, 0.4), 0.8 + (k > 2 ? 0.3 : 0), row + rand(-0.4, 0.4)); s.rotation.y = rand(-0.6, 0.6); s.visible = false; grp.add(s); pile.push(s); }
    const binTag = textSprite('📦 0', '#fff', 0.9); binTag.position.set(bxx, 2.2, row); grp.add(binTag);
    const tags = FAB_STEPS.map(([ic], k) => { const t = textSprite(ic, '#fff', 0.8); t.material.depthTest = true; t.position.set(st[k], 3.3, row); grp.add(t); return t; });
    const cols = [{ minX: x0 - 0.2, maxX: x1 + 0.2, minZ: row - 0.85, maxZ: row + 0.85 }, { minX: mk - 1.15, maxX: mk + 1.15, minZ: row - 1.15, maxZ: row + 1.15 },
      { minX: st[0] - 0.8, maxX: st[0] + 0.8, minZ: row + 0.6, maxZ: row + 2.1 }, { minX: st[1] - 0.65, maxX: st[1] + 0.65, minZ: row + 1.0, maxZ: row + 2.3 },
      { minX: st[2] - 0.8, maxX: st[2] + 0.8, minZ: row + 1.0, maxZ: row + 2.0 }, { minX: bxx - 0.95, maxX: bxx + 0.95, minZ: row - 0.95, maxZ: row + 2.0 }];
    cols.forEach(c => colliders.push(c));
    mergeChildren(grp);
    // tapetes no chão: amarelo = contratar ajudante, verde = comprar máquina, azul = turbo
    const padG = new THREE.Group(); padG.userData.noBatch = true; scene.add(padG);
    const hirePads = [0, 1, 2].map(k => box(1.1, 0.06, 1.1, '#ffd34a', st[k] + 1.6, 0.1, row - 1.65, padG, false));
    const buyPad = box(1.6, 0.06, 1.6, '#2fdf5b', -36, 0.1, row - 1.65, padG, false);
    const turboPad = box(1.3, 0.06, 1.3, '#3aa0ff', -36, 0.11, row - 1.65, padG, false);
    FAB.m.push({ grp, beltT: bt, mixer, brush, pile, binTag, tags, workers: [null, null, null], lock: null, row, cols, hirePads, buyPad, turboPad });
  });
  const sell = textSprite('🧸 Leve os squishes para vender na rua!', '#fff', 0.7); sell.material.depthTest = true; sell.position.set(-38, 4.0, Z0 + 0.6); scene.add(sell); FAB.sellTip = sell;
}
// ---- Mod "Prisão dos Animadinhos": portal na cela 3 da delegacia leva para uma prisão secreta no alto ----
const PRIS = { y: 300, x0: -12, x1: 12, z0: -9, z1: 9, H: 6, on: false, bars: 0 };
{
  const { y, x0, x1, z0, z1, H } = PRIS, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
  const g = new THREE.Group(); g.userData.noBatch = true; g.visible = false; scene.add(g); PRIS.g = g;
  const roof = new THREE.Group(); roof.userData.noBatch = true; g.add(roof); PRIS.roof = roof;
  const colY = (minX, maxX, minZ, maxZ) => colliders.push({ minX, maxX, minZ, maxZ, minY: y - 3, maxY: y + H + 3 });
  // piso de tábuas
  const planks = canvasTex(64, 64, (c) => { c.fillStyle = '#b07a46'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#8a5a30'; c.lineWidth = 2; for (let i = 0; i <= 64; i += 16) { c.beginPath(); c.moveTo(0, i); c.lineTo(64, i); c.stroke(); } c.beginPath(); c.moveTo(20, 0); c.lineTo(20, 16); c.moveTo(44, 16); c.lineTo(44, 32); c.moveTo(12, 32); c.lineTo(12, 48); c.moveTo(50, 48); c.lineTo(50, 64); c.stroke(); });
  planks.wrapS = planks.wrapT = THREE.RepeatWrapping; planks.repeat.set(W / 3, D / 3);
  const fl = new THREE.Mesh(new THREE.BoxGeometry(W, 0.4, D), new THREE.MeshLambertMaterial({ map: planks })); fl.position.set(cx, y - 0.2, cz); fl.receiveShadow = true; g.add(fl);
  platforms.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: y });
  // paredes de concreto com faixa amarela, teto com luminárias
  const wallM = new THREE.MeshLambertMaterial({ color: '#dfe3e8', emissive: '#2a2c30' });
  for (const [w, d, px, pz] of [[W + 0.6, 0.4, cx, z0 - 0.2], [W + 0.6, 0.4, cx, z1 + 0.2], [0.4, D, x0 - 0.2, cz], [0.4, D, x1 + 0.2, cz]]) {
    box(w, H, d, prisonWallMat(Math.max(w, d), H), px, y + H / 2, pz, g); colY(px - w / 2, px + w / 2, pz - d / 2, pz + d / 2);
    box(w + (d > w ? 0.02 : 0), 0.5, d + (w > d ? 0.02 : 0), '#ffd34a', px, y + 1.6, pz, g, false);
  }
  box(W + 0.6, 0.3, D + 0.6, new THREE.MeshLambertMaterial({ color: '#f4f6f8', emissive: '#6a6c70' }), cx, y + H + 0.15, cz, roof, false);
  const lampM = new THREE.MeshLambertMaterial({ color: '#fffbe6', emissive: '#fff3c0' });
  for (let lx = x0 + 4; lx < x1; lx += 8) for (const lz of [-5, 4]) box(2, 0.12, 0.5, lampM, lx, y + H - 0.1, lz, roof, false);
  // cela com grades (z = -3) e porta de grade
  for (let bx = x0 + 0.3; bx < x1; bx += 0.45) if (Math.abs(bx - 0) > 0.9) box(0.1, H - 0.4, 0.1, '#6a707b', bx, y + (H - 0.4) / 2, -3, g, false);
  box(W, 0.18, 0.18, '#6a707b', cx, y + 0.1, -3, g, false); box(W, 0.18, 0.18, '#6a707b', cx, y + 2.6, -3, g, false); box(W, 0.18, 0.18, '#6a707b', cx, y + H - 0.4, -3, g, false);
  colY(x0, -0.9, -3.15, -2.85); colY(0.9, x1, -3.15, -2.85);
  const door = new THREE.Group(); g.add(door); PRIS.door = door;
  for (let k = -0.7; k <= 0.71; k += 0.35) box(0.1, H - 0.4, 0.1, '#4a505b', k, y + (H - 0.4) / 2, -3.05, door, false);
  box(1.9, 0.2, 0.14, '#4a505b', 0, y + 1.3, -3.05, door, false); box(0.3, 0.4, 0.2, '#ffd34a', 0.6, y + 1.3, -3.15, door, false);
  PRIS.doorCol = { minX: -0.9, maxX: 0.9, minZ: -3.2, maxZ: -2.8, minY: y - 3, maxY: y + H + 3 }; colliders.push(PRIS.doorCol);
  // camas e privada na cela, mesa e armário do vigia no corredor
  for (const bx of [-9, -6]) { box(2.2, 0.5, 1.1, '#8a96a6', bx, y + 0.25, -8, g); box(2.0, 0.18, 1.0, '#e8eef6', bx, y + 0.58, -8, g, false); colY(bx - 1.1, bx + 1.1, -8.6, -7.4); }
  box(0.7, 0.5, 0.7, '#ffffff', 10.5, y + 0.25, -8, g); colY(10.1, 10.9, -8.4, -7.6);
  box(2.4, 1.0, 1.2, '#6a4020', -8, y + 0.5, 7.6, g); box(0.5, 0.3, 0.4, '#222', -8.4, y + 1.15, 7.6, g, false); colY(-9.2, -6.8, 7.0, 8.2);
  box(1.2, 2.4, 0.6, '#5e7fb8', 10.6, y + 1.2, 8.4, g); colY(10, 11.2, 8.1, 8.7);
  // placa
  const sg = addSign('PRISÃO DOS ANIMADINHOS', cx, y + 4.5, z0 + 0.03, 0, 9, '#2a2c30', '#ffd34a', '🔒'); g.add(sg);
  mergeChildren(g);
  // portal de volta (no canto da cela)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.14, 8, 28), new THREE.MeshBasicMaterial({ color: '#b05aff' }));
  ring.position.set(-10.6, y + 1.5, -5.2); ring.rotation.y = Math.PI / 2; g.add(ring);
  const swirl = canvasTex(128, 128, (c) => { const gr = c.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, '#7fe0ff'); gr.addColorStop(0.7, '#b05aff'); gr.addColorStop(1, '#b05aff00'); c.fillStyle = gr; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#ffffffaa'; c.lineWidth = 5; c.beginPath(); for (let a = 0; a < 18; a += 0.2) c.lineTo(64 + Math.cos(a) * a * 3.3, 64 + Math.sin(a) * a * 3.3); c.stroke(); });
  PRIS.swirlTex = swirl;
  const disk = new THREE.Mesh(new THREE.CircleGeometry(0.95, 28), new THREE.MeshBasicMaterial({ map: swirl, transparent: true, side: THREE.DoubleSide })); disk.position.copy(ring.position); disk.rotation.y = Math.PI / 2; g.add(disk);
  PRIS.backPortal = { x: -10.6, z: -5.2, disk };
  // os Animadinhos: bonequinhos de cabeça grande e cores fortes
  const ANIM = [['#ff4a4a', '#222222', 'curto'], ['#ff7ad9', '#ffd34a', 'longo'], ['#ffd34a', '#ff7a2a', 'espetado'], ['#2fbf5b', '#2fbf5b', 'moicano'], ['#3aa0ff', '#ff4a4a', 'cacheado'], ['#b05aff', '#111111', 'longo']];
  PRIS.ANIM = ANIM; PRIS.anims = null; // criados na primeira visita
  // o Guarda Grandão do corredor
  const { g: rb, head: rhead, legs, arms, siren } = makeCop(g, 0, y, 3.5); const eye = null;
  // lanterna: cone de luz amarela no chão
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3.2, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#fff1a0', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
  beam.rotation.x = -Math.PI / 2 - 0.5; beam.position.set(0, -0.6, 1.9); rhead.add(beam);
  PRIS.robot = { g: rb, head: rhead, legs, arms, siren, eye, dir: 1, x: 0 };
  colliders.push(PRIS.robotCol = { minX: -1.1, maxX: 1.1, minZ: 2.8, maxZ: 4.2, minY: y - 3, maxY: y + H + 3 });
  // o objeto "prédio" só para a câmera (1ª pessoa / telhado escondido)
  PRIS.b = { name: 'Prisão dos Animadinhos', inner: { minX: x0, maxX: x1, minZ: z0, maxZ: z1 }, roof, door: { x: 0, z: 0 }, h: H };
}
// portal na cela 3 da delegacia
{
  const c = POL.cells[2], px = 63.7, pz = c.z1 - 1.1;
  const g = new THREE.Group(); g.userData.noBatch = true; scene.add(g);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.13, 8, 28), new THREE.MeshBasicMaterial({ color: '#b05aff' })); ring.position.set(px, 1.45, pz); ring.rotation.y = Math.PI / 2; g.add(ring);
  const disk = new THREE.Mesh(new THREE.CircleGeometry(0.9, 28), new THREE.MeshBasicMaterial({ map: PRIS.swirlTex, transparent: true, side: THREE.DoubleSide })); disk.position.copy(ring.position); disk.rotation.y = Math.PI / 2; g.add(disk);
  const tag = textSprite('🌀 Portal secreto', '#e0b0ff', 0.8); tag.material.depthTest = true; tag.position.set(px, 2.9, pz); g.add(tag);
  PRIS.portal = { x: px, z: pz, disk };
}

// ---- Prisão: duto da cela, Sala dos Pulos, duto que desce e Saguão da festa ----
{
  const Y = PRIS.y, g = PRIS.g;
  const colY = (minX, maxX, minZ, maxZ, y0 = Y - 30, y1 = Y + 20) => colliders.push({ minX, maxX, minZ, maxZ, minY: y0, maxY: y1 });
  const concrete = new THREE.MeshLambertMaterial({ color: '#8f959e', emissive: '#1c1e22' });
  const dark = new THREE.MeshLambertMaterial({ color: '#4a4f57', emissive: '#121418' });
  const glowBlue = new THREE.MeshBasicMaterial({ color: '#2fb8ff' });
  // seta amarela brilhando e grade do duto na parede da cela
  const arrow = new THREE.Group(); arrow.position.set(1.2, Y + 1.3, -8.75); g.add(arrow);
  { const am = new THREE.MeshBasicMaterial({ color: '#ffe066' }); box(1.0, 0.35, 0.05, am, -0.3, 0, 0, arrow, false); const tri = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.6, 3), am); tri.rotation.z = -Math.PI / 2; tri.position.set(0.45, 0, 0); arrow.add(tri); }
  PRIS.arrow = arrow;
  const vent = new THREE.Group(); vent.position.set(3.2, Y + 1.2, -8.78); g.add(vent);
  box(1.4, 1.2, 0.08, '#2a2c30', 0, 0, 0, vent, false); box(1.6, 0.12, 0.12, '#cfd5de', 0, 0.62, 0.02, vent, false); box(1.6, 0.12, 0.12, '#cfd5de', 0, -0.62, 0.02, vent, false);
  for (const sx of [-0.78, 0.78]) box(0.12, 1.36, 0.12, '#cfd5de', sx, 0, 0.02, vent, false);
  for (let k = -0.45; k <= 0.46; k += 0.3) box(0.07, 1.1, 0.07, '#9aa3ad', k, 0, 0.06, vent, false);
  PRIS.ventSpot = { x: 3.2, z: -8.2 };
  // túneis dos dutos (dá para ver por dentro quando a câmera passa)
  const ductM = new THREE.MeshBasicMaterial({ color: '#c9c5b3' }), ductD = new THREE.MeshBasicMaterial({ color: '#a8a492' }), ductL = new THREE.MeshBasicMaterial({ color: '#dcd8c6' });
  const tube = (ax, a0, a1, c1, c2, y) => { // ax 'x' = ao longo de x (c1 = z); 'z' = ao longo de z (c1 = x)
    const L = Math.abs(a1 - a0) + 1.2, m = (a0 + a1) / 2;
    if (ax === 'x') { box(L, 0.05, 1.2, ductD, m, y, c1, g, false); box(L, 0.05, 1.2, ductL, m, y + 1.2, c1, g, false); box(L, 1.2, 0.05, ductM, m, y + 0.6, c1 - 0.6, g, false); box(L, 1.2, 0.05, ductM, m, y + 0.6, c1 + 0.6, g, false); }
    else { box(1.2, 0.05, L, ductD, c1, y, m, g, false); box(1.2, 0.05, L, ductL, c1, y + 1.2, m, g, false); box(0.05, 1.2, L, ductM, c1 - 0.6, y + 0.6, m, g, false); box(0.05, 1.2, L, ductM, c1 + 0.6, y + 0.6, m, g, false); }
  };
  tube('z', -9.4, -11.2, 3.2, 0, Y + 0.6); tube('x', 3.2, 14.6, -11.2, 0, Y + 0.6); tube('z', -11.2, 0, 14.6, 0, Y + 0.6);
  PRIS.crawl1 = [[3.2, Y + 0.6, -8.6], [3.2, Y + 0.6, -11.2], [14.6, Y + 0.6, -11.2], [14.6, Y + 0.6, 0], [17.4, Y + 0.6, 0]];

  // ===== Sala dos Pulos (x 16..58): abismo, grades flutuantes, uma que anda, pads azuis e lata de energia
  const JX0 = 16, JX1 = 58, JZ0 = -8, JZ1 = 8, JB = Y - 14, JT = Y + 12;
  PRIS.jump = { x0: JX0, x1: JX1, z0: JZ0, z1: JZ1 };
  // fundo do abismo: chão vermelho-escuro coberto de espinhos de metal
  box(JX1 - JX0, 0.5, JZ1 - JZ0, new THREE.MeshLambertMaterial({ color: '#4a1414', emissive: '#2a0606' }), (JX0 + JX1) / 2, JB, 0, g, false);
  { const sp = new THREE.InstancedMesh(new THREE.ConeGeometry(0.42, 1.5, 4), new THREE.MeshLambertMaterial({ color: '#d8dde4', emissive: '#3a3e46' }), 600); let n = 0; const o = new THREE.Object3D();
    for (let sx = JX0 + 0.6; sx < JX1 - 0.4 && n < 600; sx += 1.1) for (let sz = JZ0 + 0.6; sz < JZ1 - 0.4 && n < 600; sz += 1.1) { o.position.set(sx + ((n * 7) % 3 - 1) * 0.12, JB + 0.95, sz); o.rotation.y = n * 0.7; o.scale.set(1, 0.8 + (n * 13 % 5) * 0.1, 1); o.updateMatrix(); sp.setMatrixAt(n++, o.matrix); }
    sp.count = n; g.add(sp);
    for (let sx = JX0 + 2; sx < JX1; sx += 6) { const gl = box(3, 0.05, JZ1 - JZ0 - 1, new THREE.MeshBasicMaterial({ color: '#ff3a2a', transparent: true, opacity: 0.25 }), sx, JB + 0.3, 0, g, false); }
  }
  // paredes industriais: chapas de metal rebitadas, canos e faixa de perigo amarela e preta
  const indTex = canvasTex(256, 256, (c) => {
    c.fillStyle = '#5d6670'; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const x = i * 128, y = j * 128; const gr = c.createLinearGradient(x, y, x + 128, y + 128); gr.addColorStop(0, '#77808b'); gr.addColorStop(1, '#565e68'); c.fillStyle = gr; c.fillRect(x + 3, y + 3, 122, 122); c.fillStyle = '#3c424a'; for (const [rx, ry] of [[10, 10], [118, 10], [10, 118], [118, 118], [64, 10], [64, 118]]) { c.beginPath(); c.arc(x + rx, y + ry, 4, 0, 7); c.fill(); } c.strokeStyle = '#4a515a'; c.lineWidth = 2; for (let k = 30; k < 110; k += 16) { c.beginPath(); c.moveTo(x + 20, y + k); c.lineTo(x + 108, y + k); c.stroke(); } }
    c.fillStyle = '#8a4a2a'; c.fillRect(0, 118, 256, 20); c.fillStyle = '#a65c34'; c.fillRect(0, 121, 256, 6); c.fillStyle = '#5a2e18'; for (let x = 20; x < 256; x += 64) c.fillRect(x, 114, 12, 28);
    c.fillStyle = '#6a7380'; c.fillRect(0, 60, 256, 10); c.fillStyle = '#8f99a5'; c.fillRect(0, 61, 256, 3);
    c.fillStyle = '#8a7a5a22'; for (let k = 0; k < 40; k++) c.fillRect((k * 97) % 256, (k * 53) % 256, 6 + k % 9, 3);
  });
  const indM = (w, h) => { const t = indTex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, w / 5), (JT - JB) / 5); return new THREE.MeshLambertMaterial({ map: t }); };
  for (const [w, d, px, pz] of [[JX1 - JX0 + 0.6, 0.4, (JX0 + JX1) / 2, JZ0 - 0.2], [JX1 - JX0 + 0.6, 0.4, (JX0 + JX1) / 2, JZ1 + 0.2], [0.4, JZ1 - JZ0, JX0 - 0.2, 0], [0.4, JZ1 - JZ0, JX1 + 0.2, 0]]) {
    box(w, JT - JB, d, indM(Math.max(w, d)), px, (JT + JB) / 2, pz, g); colY(px - w / 2, px + w / 2, pz - d / 2, pz + d / 2);
  }
  { const hz = canvasTex(128, 32, (c) => { c.fillStyle = '#ffd21a'; c.fillRect(0, 0, 128, 32); c.fillStyle = '#1a1a1a'; for (let x = -32; x < 160; x += 32) { c.beginPath(); c.moveTo(x, 32); c.lineTo(x + 16, 0); c.lineTo(x + 32, 0); c.lineTo(x + 16, 32); c.fill(); } }); hz.wrapS = THREE.RepeatWrapping; hz.repeat.set((JX1 - JX0) / 2, 1);
    const hzM = new THREE.MeshBasicMaterial({ map: hz }); for (const pz of [JZ0 + 0.02, JZ1 - 0.02]) box(JX1 - JX0, 0.6, 0.04, hzM, (JX0 + JX1) / 2, Y - 1.2, pz, g, false);
    for (const pz of [JZ0 + 0.25, JZ1 - 0.25]) for (const py of [Y - 4, Y + 9]) { const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, JX1 - JX0, 10), mat(py < Y ? '#c0492a' : '#3a8a5a')); pipe.rotation.z = Math.PI / 2; pipe.position.set((JX0 + JX1) / 2, py, pz); g.add(pipe); }
    for (let px = JX0 + 5; px < JX1 - 2; px += 8) for (const pz of [JZ0 + 0.15, JZ1 - 0.15]) { box(0.6, 0.35, 0.25, '#2a2c30', px, Y + 10.5, pz, g, false); box(0.45, 0.2, 0.2, new THREE.MeshBasicMaterial({ color: '#fff2b0' }), px, Y + 10.3, pz, g, false); }
  }
  box(JX1 - JX0 + 0.6, 0.3, JZ1 - JZ0 + 0.6, new THREE.MeshLambertMaterial({ color: '#5a6068', emissive: '#202226' }), (JX0 + JX1) / 2, JT, 0, g, false);
  // painéis de espuma (pirâmides) nas paredes
  for (let px = JX0 + 3; px < JX1 - 2; px += 4) for (const pz of [JZ0 + 0.3, JZ1 - 0.3]) { const pyr = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.6, 4), dark); pyr.rotation.x = pz < 0 ? Math.PI / 2 : -Math.PI / 2; pyr.rotation.y = Math.PI / 4; pyr.position.set(px, Y + 6, pz); g.add(pyr); }
  // ventilador industrial gigante na parede do fundo: caixa de metal, aro com faixa de perigo, hélices curvas e grade
  { const FX = JX1 - 0.15, FY = Y + 5.2, R = 2.6;
    const housing = new THREE.Group(); housing.position.set(FX, FY, 0); housing.rotation.y = -Math.PI / 2; g.add(housing);
    const hm = new THREE.MeshLambertMaterial({ color: '#4c535c' });
    box(R * 2 + 1.2, R * 2 + 1.2, 0.4, hm, 0, 0, -0.1, housing, false);                  // chapa quadrada
    for (const [bx, by] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const bo = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8), mat('#2a2e34')); bo.rotation.x = Math.PI / 2; bo.position.set(bx * (R + 0.3), by * (R + 0.3), 0.14); housing.add(bo); }
    const hole = new THREE.Mesh(new THREE.CircleGeometry(R, 40), new THREE.MeshBasicMaterial({ color: '#0c0d10' })); hole.position.z = 0.11; housing.add(hole);
    const hzTex = canvasTex(256, 16, (c) => { c.fillStyle = '#ffd21a'; c.fillRect(0, 0, 256, 16); c.fillStyle = '#151515'; for (let x = -16; x < 272; x += 16) { c.beginPath(); c.moveTo(x, 16); c.lineTo(x + 8, 0); c.lineTo(x + 16, 0); c.lineTo(x + 8, 16); c.fill(); } }); hzTex.wrapS = THREE.RepeatWrapping; hzTex.repeat.set(4, 1);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 0.1, 0.22, 10, 48), new THREE.MeshLambertMaterial({ map: hzTex })); ring.position.z = 0.15; housing.add(ring);
    const fan = new THREE.Group(); fan.position.z = 0.25; housing.add(fan);
    const bladeM = new THREE.MeshLambertMaterial({ color: '#b8c0ca', emissive: '#22262c', side: THREE.DoubleSide });
    const bs = new THREE.Shape(); bs.moveTo(0.25, -0.18); bs.quadraticCurveTo(R * 0.55, -0.75, R - 0.2, -0.45); bs.quadraticCurveTo(R - 0.05, 0, R - 0.3, 0.35); bs.quadraticCurveTo(R * 0.5, 0.35, 0.25, 0.18); bs.lineTo(0.25, -0.18);
    const bg = new THREE.ShapeGeometry(bs, 8);
    for (let k = 0; k < 5; k++) { const bl = new THREE.Mesh(bg, bladeM); bl.rotation.z = k * Math.PI * 2 / 5; bl.rotation.x = 0; const piv = new THREE.Group(); piv.rotation.z = k * Math.PI * 2 / 5; fan.add(piv); bl.rotation.z = 0; bl.rotation.x = 0.35; piv.add(bl); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.5, 20), mat('#2e333a')); hub.rotation.x = Math.PI / 2; fan.add(hub);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#ff8a2a')); cap.rotation.x = Math.PI / 2; cap.position.z = 0.25; fan.add(cap);
    // grade de proteção na frente (aros + raios)
    const gm = mat('#2a2e34'); const grille = new THREE.Group(); housing.add(grille);
    for (const rr of [0.8, 1.5, 2.2]) { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.035, 6, 40), gm); t.position.z = 0.6; grille.add(t); }
    for (let k = 0; k < 12; k++) { const piv = new THREE.Group(); piv.rotation.z = k * Math.PI / 6; grille.add(piv); box(0.05, R, 0.05, gm, 0, R / 2, 0.6, piv, false); }
    const cen = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 16), gm); cen.rotation.x = Math.PI / 2; cen.position.z = 0.6; grille.add(cen);
    // placa de aviso e luz vermelha
    const warn = addSign('CUIDADO: VENTO!', 0, R + 1.15, 0.12, 0, 3.4, '#ffd21a', '#151515', '⚠️'); scene.remove(warn); housing.add(warn);
    const lamp = box(0.35, 0.35, 0.2, new THREE.MeshBasicMaterial({ color: '#ff3a2a' }), R + 0.3, R + 0.3, 0.3, housing, false);
    PRIS.fan = fan; PRIS.fanLamp = lamp; PRIS.fanGrille = grille; PRIS.fanStop = 0;
  }
  const grateTex = canvasTex(64, 64, (c) => { c.fillStyle = '#ffc21a'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#9aa3ad'; c.fillRect(5, 5, 54, 54); c.fillStyle = '#3a3f46'; for (let i = 9; i < 56; i += 12) for (let j = 9; j < 56; j += 12) c.fillRect(i, j, 8, 8); });
  const grateM = new THREE.MeshLambertMaterial({ map: grateTex });
  const plat = (x, z, top, s = 2.5) => { const m = new THREE.Mesh(new THREE.BoxGeometry(s, 0.3, s), grateM); m.position.set(x, top - 0.15, z); m.castShadow = m.receiveShadow = true; g.add(m); const p = { minX: x - s / 2, maxX: x + s / 2, minZ: z - s / 2, maxZ: z + s / 2, top }; platforms.push(p); return { m, p }; };
  // bordas: começo e fim
  box(4.5, 0.6, 6, '#6a707b', JX0 + 2.25, Y - 0.3, 0, g); platforms.push({ minX: JX0, maxX: JX0 + 4.5, minZ: -3, maxZ: 3, top: Y });
  box(5.5, 0.6, 6, '#6a707b', JX1 - 2.75, Y + 2.2, 0, g); platforms.push({ minX: JX1 - 5.5, maxX: JX1, minZ: -3, maxZ: 3, top: Y + 2.5 });
  for (const ex of [JX0 + 4.5, JX1 - 5.5]) for (const s of [-3, 3]) box(0.12, 1.1, 0.12, '#cfd5de', ex, (ex < 30 ? Y : Y + 2.5) + 0.55, s, g, false);
  PRIS.jumpGrates = [plat(23.5, -1, Y + 0.2), plat(27, 1.5, Y + 0.7), plat(30.5, -0.5, Y + 1.2)];
  PRIS.mover = plat(34.2, 0, Y + 1.2); PRIS.mover.z0 = 0;
  const cpPlat = plat(38.4, 0, Y + 1.2, 3.2);
  PRIS.jumpGrates.push(plat(42.2, 2, Y + 1.7), plat(45.8, -1, Y + 2.2));
  PRIS.mover2 = plat(49.5, 0, Y + 2.5); PRIS.mover2.x0 = 49.5;
  // pads azuis de salvar (checkpoint)
  const pad = (x, z, top) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 18), glowBlue); m.position.set(x, top + 0.05, z); g.add(m); return { x, z, y: top, m }; };
  PRIS.cps = [pad(JX0 + 2, 0, Y), pad(38.4, 0, Y + 1.2), pad(JX1 - 2, 1.5, Y + 2.5)];
  // lata de energia (super pulo)
  const can = new THREE.Group(); can.position.set(42.2, Y + 2.5, 2); g.add(can);
  { const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 14), new THREE.MeshLambertMaterial({ color: '#4fb4ff', emissive: '#103050' })); can.add(c1); const c2 = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.08, 14), mat('#cfd5de')); c2.position.y = 0.37; can.add(c2); box(0.06, 0.4, 0.02, '#ffffff', 0, 0, 0.29, can, false); }
  PRIS.can = can;
  // a saída é pelo próprio ventilador gigante (ele para, a grade abre e você passa pelas hélices)
  PRIS.exitSpot = { x: JX1 - 1.2, z: 0 };
  // duto que desce até o Saguão (Y - 6)
  const LY = Y - 6;
  tube('x', JX1 + 0.6, JX1 + 3, 0, 0, Y + 2.8); tube('z', 0, 16, JX1 + 3, 0, Y + 2.8);
  PRIS.crawl2 = [[JX1 - 0.6, Y + 2.8, 0], [JX1 + 3, Y + 2.8, 0], [JX1 + 3, Y + 2.8, 15.5], [JX1 + 3, LY + 1.2, 17.5], [JX1 + 1, LY, 19]];

  // ===== Saguão principal (x 30..64, z 14..44, piso em Y-6) com a festa
  const SX0 = 30, SX1 = 64, SZ0 = 14, SZ1 = 44, SH = 9;
  PRIS.lobby = { x0: SX0, x1: SX1, z0: SZ0, z1: SZ1, y: LY, h: SH };
  const floorT = canvasTex(64, 64, (c) => { c.fillStyle = '#5c636d'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#6e7680'; c.fillRect(1, 1, 30, 30); c.fillRect(33, 33, 30, 30); c.fillStyle = '#656c76'; c.fillRect(33, 1, 30, 30); c.fillRect(1, 33, 30, 30); });
  floorT.wrapS = floorT.wrapT = THREE.RepeatWrapping; floorT.repeat.set((SX1 - SX0) / 3, (SZ1 - SZ0) / 3);
  const floorM = new THREE.MeshLambertMaterial({ map: floorT, emissive: '#16181c' });
  box(SX1 - SX0, 0.4, SZ1 - SZ0, floorM, (SX0 + SX1) / 2, LY - 0.2, (SZ0 + SZ1) / 2, g); platforms.push({ minX: SX0, maxX: SX1, minZ: SZ0, maxZ: SZ1, top: LY });
  const wallS = new THREE.MeshLambertMaterial({ color: '#cfd3d9', emissive: '#2a2c30' });
  for (const [w, d, px, pz] of [[SX1 - SX0 + 0.6, 0.4, (SX0 + SX1) / 2, SZ0 - 0.2], [SX1 - SX0 + 0.6, 0.4, (SX0 + SX1) / 2, SZ1 + 0.2], [0.4, SZ1 - SZ0, SX0 - 0.2, (SZ0 + SZ1) / 2], [0.4, SZ1 - SZ0, SX1 + 0.2, (SZ0 + SZ1) / 2]]) {
    box(w, SH, d, prisonWallMat(Math.max(w, d), SH), px, LY + SH / 2, pz, g); colY(px - w / 2, px + w / 2, pz - d / 2, pz + d / 2, LY - 3, LY + SH + 3);
    box(w + (d > w ? 0.04 : 0), 1.2, d + (w > d ? 0.04 : 0), '#e8b830', px, LY + 1.6, pz, g, false);
  }
  box(SX1 - SX0 + 0.6, 0.3, SZ1 - SZ0 + 0.6, new THREE.MeshLambertMaterial({ color: '#4a4f57', emissive: '#202226' }), (SX0 + SX1) / 2, LY + SH, (SZ0 + SZ1) / 2, PRIS.roof, false);
  for (let lx = SX0 + 5; lx < SX1; lx += 8) for (const lz of [20, 32]) { box(0.08, 1.2, 0.08, '#333', lx, LY + SH - 0.6, lz, g, false); const sh = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.5, 12, 1, true), mat('#555b66')); sh.position.set(lx, LY + SH - 1.4, lz); g.add(sh); box(0.5, 0.1, 0.5, new THREE.MeshBasicMaterial({ color: '#fff7d0' }), lx, LY + SH - 1.6, lz, g, false); }
  // ventilador na parede e pads azuis no chão (onde os Animadinhos ficam)
  { const vf = new THREE.Group(); vf.position.set(SX0 + 0.25, LY + 5.5, 19); g.add(vf); box(0.1, 2.4, 2.4, '#cfd5de', 0, 0, 0, vf, false); PRIS.lobbyFan = new THREE.Group(); vf.add(PRIS.lobbyFan); for (let k = 0; k < 4; k++) { const bl = box(0.06, 2.0, 0.4, '#9aa3ad', 0.1, 0, 0, PRIS.lobbyFan, false); bl.rotation.x = k * Math.PI / 2; } }
  PRIS.lobbyPads = [];
  for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 18), glowBlue); m.position.set(34 + k * 2.2, LY + 0.05, 16.5 + (k % 2) * 1.4); g.add(m); PRIS.lobbyPads.push(m); }
  // palco da festa: piso de madeira, pista de dança que muda de cor, arco-íris, DJ, bolo, presentes e balões
  const stX0 = 40, stX1 = 63.5, stZ0 = 34, stZ1 = 43.6;
  box(stX1 - stX0, 0.3, stZ1 - stZ0, '#b07a46', (stX0 + stX1) / 2, LY + 0.15, (stZ0 + stZ1) / 2, g); platforms.push({ minX: stX0, maxX: stX1, minZ: stZ0, maxZ: stZ1, top: LY + 0.3 });
  PRIS.dance = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const tm = new THREE.MeshBasicMaterial({ color: '#ffffff' }); const t = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.06, 1.45), tm); t.position.set(46 + i * 1.5, LY + 0.33, 36.5 + j * 1.5); g.add(t); PRIS.dance.push(tm); }
  // arco-íris
  ['#ff4a4a', '#ff9a3a', '#ffd34a', '#2fdf5b', '#3aa0ff', '#b05aff'].forEach((c, k) => { const r = new THREE.Mesh(new THREE.TorusGeometry(3.2 - k * 0.3, 0.15, 6, 24, Math.PI), new THREE.MeshBasicMaterial({ color: c })); r.position.set(58, LY + 3.8, SZ1 - 0.35); g.add(r); });
  for (const sx of [54.3, 61.7]) for (let k = 0; k < 3; k++) { const cl = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), mat('#ffffff')); cl.position.set(sx + (k - 1) * 0.5, LY + 3.9 + (k === 1 ? 0.25 : 0), SZ1 - 0.6); g.add(cl); }
  // cabine do DJ
  box(3.4, 1.3, 1.2, '#2a2c30', 44, LY + 0.95, 42.3, g); box(3.4, 0.5, 0.06, '#ff4fa0', 44, LY + 1.2, 41.68, g, false);
  for (const sx of [42, 46]) { box(1.0, 1.9, 0.9, '#111', sx + (sx < 44 ? -1.7 : 1.7), LY + 1.25, 42.5, g); const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 14), mat('#444')); sp.rotation.x = Math.PI / 2; sp.position.set(sx + (sx < 44 ? -1.7 : 1.7), LY + 1.5, 42.03); g.add(sp); }
  { const dj = addSign('DJ ANIMA', 44, LY + 2.1, 41.62, Math.PI, 2.6, '#ff4fa0', '#fff', '🎧'); g.add(dj); }
  colY(40.5, 49, 41.6, 43.6, LY - 3, LY + 6);
  // mesa do bolo e presentes
  box(2.6, 0.9, 1.2, '#ffffff', 52, LY + 0.75, 36, g); colY(50.7, 53.3, 35.4, 36.6, LY - 3, LY + 6);
  box(0.9, 0.5, 0.9, '#ffd0e6', 52, LY + 1.45, 36, g, false); box(0.65, 0.4, 0.65, '#ff8ac8', 52, LY + 1.9, 36, g, false);
  for (let k = 0; k < 4; k++) box(0.06, 0.25, 0.06, '#ffd34a', 51.8 + (k % 2) * 0.4, LY + 2.2, 35.8 + (k > 1 ? 0.4 : 0), g, false);
  for (const [px, pz, c, r] of [[48.5, 35.2, '#2fbf5b', '#ff4a4a'], [49.4, 35.0, '#3aa0ff', '#ffd34a'], [55.5, 35.3, '#ff4a4a', '#ffffff']]) { box(0.7, 0.6, 0.7, c, px, LY + 0.6, pz, g); box(0.74, 0.12, 0.2, r, px, LY + 0.92, pz, g, false); }
  // cartaz e portas para os próximos desafios
  { const ps = addSign('FESTA DOS ANIMADINHOS', 36, LY + 4.8, SZ1 - 0.25, Math.PI, 6, '#ffd34a', '#c2187a', '🎉'); g.add(ps); }
  for (const [px, label] of [[SX1 - 0.25, 'PRÓXIMO DESAFIO']]) { box(0.2, 3.6, 2.6, '#9aa3ad', px, LY + 1.8, 26, g); box(0.22, 0.3, 2.9, '#ffd34a', px, LY + 3.7, 26, g, false); const s2 = addSign(label, px - 0.14, LY + 4.4, 26, -Math.PI / 2, 3.2, '#2a2c30', '#ffd34a', '🚧'); g.add(s2); }
  // portal de volta para a Vila (no Saguão)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.14, 8, 28), new THREE.MeshBasicMaterial({ color: '#b05aff' })); ring.position.set(SX0 + 0.8, LY + 1.5, 38); ring.rotation.y = Math.PI / 2; g.add(ring);
  const disk = new THREE.Mesh(new THREE.CircleGeometry(0.95, 28), new THREE.MeshBasicMaterial({ map: PRIS.swirlTex, transparent: true, side: THREE.DoubleSide })); disk.position.copy(ring.position); disk.rotation.y = Math.PI / 2; g.add(disk);
  const pt = addSign('VOLTAR PARA A VILA', SX0 + 0.25, LY + 3.2, 38, Math.PI / 2, 2.6, '#b05aff', '#fff', '🌀'); g.add(pt);
  PRIS.lobbyPortal = { x: SX0 + 0.8, z: 38, disk };
  mergeChildren(g);
  // balões que balançam
  PRIS.balloons = [];
  for (let k = 0; k < 14; k++) {
    const c = ['#ff4a4a', '#ffd34a', '#3aa0ff', '#ff7ad9', '#2fdf5b', '#b05aff', '#ff9a3a'][k % 7];
    const bg = new THREE.Group(); bg.position.set(41 + Math.random() * 22, LY + 4.2 + Math.random() * 3, 34.5 + Math.random() * 9); g.add(bg);
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), mat(c)); bl.scale.set(1, 1.2, 1); bg.add(bl); box(0.02, 1.4, 0.02, '#ffffff', 0, -1.1, 0, bg, false);
    PRIS.balloons.push({ g: bg, ph: Math.random() * 6, y: bg.position.y });
  }
  // canhões de luz coloridos que giram
  PRIS.spots = [];
  for (let k = 0; k < 5; k++) {
    const c = ['#ff4fa0', '#ffd34a', '#2fb8ff', '#b05aff', '#2fdf5b'][k];
    const sg = new THREE.Group(); sg.position.set(42 + k * 5, LY + SH - 0.5, 40); g.add(sg);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.3, SH - 1, 14, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.y = -(SH - 1) / 2; sg.add(cone); PRIS.spots.push({ g: sg, ph: k });
  }
}
// ---- Saguão: escada de caixotes até a sacada com o duto de fuga, e o Guarda Grandão de festa que persegue ----
{
  const g = PRIS.g, LY = PRIS.lobby.y;
  const crateM = mat('#c08a52'), crateD = mat('#8a5a32');
  const steps = [[45, 15.4, 1.0], [42, 15.4, 2.0], [39, 15.4, 3.0], [36, 15.4, 4.0]];
  for (const [x, z, h] of steps) {
    box(1.9, h, 1.9, crateM, x, LY + h / 2, z, g); box(1.95, 0.12, 1.95, crateD, x, LY + h - 0.06, z, g, false); box(0.12, h, 1.95, crateD, x, LY + h / 2, z, g, false);
    platforms.push({ minX: x - 0.95, maxX: x + 0.95, minZ: z - 0.95, maxZ: z + 0.95, top: LY + h });
    colliders.push({ minX: x - 0.95, maxX: x + 0.95, minZ: z - 0.95, maxZ: z + 0.95, minY: LY - 3, maxY: LY + h - 0.6 });
  }
  // sacada lá no alto, com grade, e o duto de fuga
  box(3.6, 0.4, 6.2, '#9aa3ad', 31.8, LY + 4.8, 17.1, g); platforms.push({ minX: 30, maxX: 33.6, minZ: 14, maxZ: 20.2, top: LY + 5.0 });
  colliders.push({ minX: 30, maxX: 33.6, minZ: 14, maxZ: 20.2, minY: LY - 3, maxY: LY + 4.4 });
  for (let z = 14.3; z <= 20.2; z += 0.6) box(0.06, 1.0, 0.06, '#cfd5de', 33.55, LY + 5.5, z, g, false);
  box(0.08, 0.08, 6, '#cfd5de', 33.55, LY + 6.0, 17.2, g, false);
  // da sacada saem dutos de metal: é preciso se equilibrar em cima deles (com buracos para pular) até a saída de verdade
  { const ductTex = canvasTex(128, 64, (c) => { const gr = c.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#dfe4ea'); gr.addColorStop(0.5, '#b4bcc6'); gr.addColorStop(1, '#8a939e'); c.fillStyle = gr; c.fillRect(0, 0, 128, 64);
      c.fillStyle = '#6a737e'; c.fillRect(0, 0, 4, 64); c.fillRect(124, 0, 4, 64); c.fillStyle = '#4a525c'; for (const y of [8, 32, 56]) { c.fillRect(8, y, 3, 3); c.fillRect(117, y, 3, 3); } c.strokeStyle = '#ffffff40'; c.lineWidth = 2; for (let x = 20; x < 120; x += 14) { c.beginPath(); c.moveTo(x, 6); c.lineTo(x, 58); c.stroke(); } });
    ductTex.wrapS = ductTex.wrapT = THREE.RepeatWrapping;
    const top = LY + 5.6, W = 0.95, H = 0.8;
    const duct = (x0, z0, x1, z1, t = top) => { // trecho reto de duto (ao longo de x ou de z)
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      const tx = ductTex.clone(); tx.needsUpdate = true; tx.repeat.set(L / 1.6, 1);
      const m = new THREE.Mesh(new THREE.BoxGeometry(alongX ? L : W, H, alongX ? W : L), new THREE.MeshLambertMaterial({ map: tx, emissive: '#1e2226' }));
      m.position.set(mx, t - H / 2, mz); if (!alongX) m.rotation.y = 0; g.add(m);
      if (!alongX) { tx.rotation = Math.PI / 2; }
      for (let k = 0.8; k < L; k += 1.6) { const ax = alongX ? Math.min(x0, x1) + k : mx, az = alongX ? mz : Math.min(z0, z1) + k; box(alongX ? 0.1 : W + 0.08, H + 0.08, alongX ? W + 0.08 : 0.1, '#7a838e', ax, t - H / 2, az, g, false); }
      for (let k = 2; k < L; k += 4) { const ax = alongX ? Math.min(x0, x1) + k : mx, az = alongX ? mz : Math.min(z0, z1) + k; box(0.05, PRIS.lobby.h - (t - LY), 0.05, "#3a3f46", ax, (LY + PRIS.lobby.h + t) / 2, az, g, false); }
      platforms.push({ minX: Math.min(x0, x1) - (alongX ? 0 : W / 2), maxX: Math.max(x0, x1) + (alongX ? 0 : W / 2), minZ: Math.min(z0, z1) - (alongX ? W / 2 : 0), maxZ: Math.max(z0, z1) + (alongX ? W / 2 : 0), top: t });
    };
    const elbow = (x, z, t = top) => { box(1.3, H + 0.1, 1.3, '#8f98a3', x, t - H / 2 - 0.02, z, g); box(1.34, 0.08, 1.34, '#ffc21a', x, t - 0.04, z, g, false); platforms.push({ minX: x - 0.65, maxX: x + 0.65, minZ: z - 0.65, maxZ: z + 0.65, top: t }); };
    // 1) da sacada em direção ao fundo (eixo z), com um buraco
    duct(32, 20.2, 32, 24.5); duct(32, 26.2, 32, 30); elbow(32, 30.6);
    // 2) atravessa o saguão por cima da festa (eixo x), com dois buracos
    duct(32.6, 30.6, 37.5, 30.6); duct(39.3, 30.6, 44, 30.6); elbow(44.6, 30.6);
    // 3) sobe um degrau e vai para o fundo (eixo z)
    elbow(44.6, 32.4, top + 0.7); duct(44.6, 33.1, 44.6, 37.5, top + 0.7); duct(44.6, 39.2, 44.6, 41.4, top + 0.7); elbow(44.6, 42, top + 0.7);
    // 4) volta para a parede oeste (eixo x), até a grade da FUGA
    duct(43.95, 42, 38, 42, top + 0.7); duct(36.2, 42, 31.6, 42, top + 0.7);
    box(1.6, 0.3, 2.6, '#9aa3ad', 30.8, top + 0.55, 42, g); platforms.push({ minX: 30, maxX: 31.6, minZ: 40.7, maxZ: 43.3, top: top + 0.7 });
    for (let z = 40.8; z <= 43.3; z += 0.5) box(0.05, 0.9, 0.05, '#cfd5de', 31.55, top + 1.15, z, g, false);
    // setinhas amarelas mostrando o caminho
    for (const [ax, az, ry, ay] of [[32, 22, 0, top], [32, 28, 0, top], [35, 30.6, Math.PI / 2, top], [42, 30.6, Math.PI / 2, top], [44.6, 35.5, 0, top + 0.7], [41, 42, -Math.PI / 2, top + 0.7], [34, 42, -Math.PI / 2, top + 0.7]]) {
      const ar = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 3), new THREE.MeshBasicMaterial({ color: '#ffd34a' })); ar.rotation.set(Math.PI / 2, 0, -ry); ar.position.set(ax, ay + 0.03, az); ar.rotation.order = 'YXZ'; ar.rotation.y = ry; ar.rotation.x = Math.PI / 2; g.add(ar);
    }
    // a grade da FUGA na parede oeste, com luz verde
    box(0.3, 1.8, 1.8, '#cfd5de', 30.25, top + 1.6, 42, g, false); box(0.32, 1.4, 1.4, '#16181c', 30.3, top + 1.6, 42, g, false);
    for (let k = -0.55; k <= 0.56; k += 0.22) box(0.06, 1.3, 0.05, '#9aa3ad', 30.48, top + 1.6, 42 + k, g, false);
    { const s2 = addSign('FUGA', 30.45, top + 3.0, 42, Math.PI / 2, 1.8, '#2fdf5b', '#fff', '🏃'); g.add(s2); }
    box(0.2, 0.3, 0.3, new THREE.MeshBasicMaterial({ color: '#2fdf5b' }), 30.35, top + 2.65, 43.2, g, false);
    PRIS.escapeSpot = { x: 31.0, z: 42, y: top + 0.7 };
  }
  PRIS.lobbyIn = { x: 59, y: LY, z: 19 };
  // Guarda Grandão da festa (de chapéu de festa no quepe)
  const { g: rb, head, legs, arms, siren } = makeCop(g, 52, LY, 33, true);
  PRIS.guard = { g: rb, head, legs, arms, siren, home: new THREE.Vector3(52, LY, 33), pos: new THREE.Vector3(52, LY, 33), heading: 0, chase: false, alarm: 0 };
}
// ---- Banheiro: 4 portas, um buraco de fuga e monstros de papel higiênico ----
{
  const g = PRIS.g, LY = PRIS.lobby.y, BY = LY;
  const BX0 = 2, BX1 = 26, BZ0 = 16, BZ1 = 36, BH = 5;
  PRIS.bath = { x0: BX0, x1: BX1, z0: BZ0, z1: BZ1, y: BY, h: BH };
  const colY = (minX, maxX, minZ, maxZ, y0 = BY - 3, y1 = BY + BH + 3) => colliders.push({ minX, maxX, minZ, maxZ, minY: y0, maxY: y1 });
  // duto do Saguão até o banheiro
  const ductM = new THREE.MeshBasicMaterial({ color: '#c9c5b3' }), ductD = new THREE.MeshBasicMaterial({ color: '#a8a492' }), ductL = new THREE.MeshBasicMaterial({ color: '#dcd8c6' });
  const tz = (x, z0, z1, y) => { const L = Math.abs(z1 - z0) + 1.2, m = (z0 + z1) / 2; box(1.2, 0.05, L, ductD, x, y, m, g, false); box(1.2, 0.05, L, ductL, x, y + 1.2, m, g, false); box(0.05, 1.2, L, ductM, x - 0.6, y + 0.6, m, g, false); box(0.05, 1.2, L, ductM, x + 0.6, y + 0.6, m, g, false); };
  const tx = (x0, x1, z, y) => { const L = Math.abs(x1 - x0) + 1.2, m = (x0 + x1) / 2; box(L, 0.05, 1.2, ductD, m, y, z, g, false); box(L, 0.05, 1.2, ductL, m, y + 1.2, z, g, false); box(L, 1.2, 0.05, ductM, m, y + 0.6, z - 0.6, g, false); box(L, 1.2, 0.05, ductM, m, y + 0.6, z + 0.6, g, false); };
  tx(28, 30.2, 42, LY + 6.3); tz(28, 42, 26, LY + 6.3);
  PRIS.crawl3 = [[30.6, LY + 6.3, 42], [28, LY + 6.3, 42], [28, LY + 6.3, 26], [26.2, LY + 3, 26], [24.5, BY, 26]];
  // azulejos brancos
  const tiles = canvasTex(64, 64, (c) => { c.fillStyle = '#f4f6f8'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#d5dbe2'; c.lineWidth = 2; for (let i = 0; i <= 64; i += 16) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 64); c.moveTo(0, i); c.lineTo(64, i); c.stroke(); } });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
  const floorT = tiles.clone(); floorT.needsUpdate = true; floorT.repeat.set((BX1 - BX0) / 2, (BZ1 - BZ0) / 2);
  const fl = new THREE.Mesh(new THREE.BoxGeometry(BX1 - BX0, 0.4, BZ1 - BZ0), new THREE.MeshLambertMaterial({ map: floorT, emissive: '#303438' })); fl.position.set((BX0 + BX1) / 2, BY - 0.2, (BZ0 + BZ1) / 2); g.add(fl);
  platforms.push({ minX: BX0, maxX: BX1, minZ: BZ0, maxZ: BZ1, top: BY });
  const wallT = tiles.clone(); wallT.needsUpdate = true; wallT.repeat.set(10, 3);
  const wallM = new THREE.MeshLambertMaterial({ map: wallT, emissive: '#3a3e44' });
  for (const [w, d, px, pz] of [[BX1 - BX0 + 0.6, 0.4, (BX0 + BX1) / 2, BZ0 - 0.2], [BX1 - BX0 + 0.6, 0.4, (BX0 + BX1) / 2, BZ1 + 0.2], [0.4, BZ1 - BZ0, BX0 - 0.2, (BZ0 + BZ1) / 2], [0.4, BZ1 - BZ0, BX1 + 0.2, (BZ0 + BZ1) / 2]]) {
    box(w, BH, d, wallM, px, BY + BH / 2, pz, g); colY(px - w / 2, px + w / 2, pz - d / 2, pz + d / 2);
  }
  box(BX1 - BX0 + 0.6, 0.3, BZ1 - BZ0 + 0.6, new THREE.MeshLambertMaterial({ color: '#f4f6f8', emissive: '#6a6c70' }), (BX0 + BX1) / 2, BY + BH, (BZ0 + BZ1) / 2, PRIS.roof, false);
  for (let lx = BX0 + 4; lx < BX1; lx += 7) box(1.8, 0.1, 0.5, new THREE.MeshBasicMaterial({ color: '#fffbe6' }), lx, BY + BH - 0.1, 26, PRIS.roof, false);
  // pias e espelho (parede norte)
  box(9, 0.25, 1.1, '#ffffff', 13, BY + 1.0, BZ0 + 0.6, g); box(9, 0.8, 0.12, '#e8eef6', 13, BY + 0.55, BZ0 + 1.1, g); colY(8.5, 17.5, BZ0, BZ0 + 1.2);
  for (const sx of [10, 13, 16]) { box(0.8, 0.12, 0.6, '#cfd8e2', sx, BY + 1.1, BZ0 + 0.6, g, false); box(0.08, 0.35, 0.08, '#9aa3ad', sx, BY + 1.35, BZ0 + 0.25, g, false); box(0.3, 0.06, 0.08, '#9aa3ad', sx, BY + 1.5, BZ0 + 0.35, g, false); }
  box(8.4, 2.0, 0.06, new THREE.MeshLambertMaterial({ color: '#cfe6f4', emissive: '#4a5a66' }), 13, BY + 2.6, BZ0 + 0.04, g, false); box(8.7, 2.3, 0.04, '#5a606b', 13, BY + 2.6, BZ0 + 0.02, g, false);
  box(0.7, 0.9, 0.3, '#ffffff', 19.5, BY + 2.2, BZ0 + 0.17, g, false); box(0.3, 0.3, 0.2, '#ffffff', 7.2, BY + 2.0, BZ0 + 0.12, g, false);
  // cartaz (parede sul): os Animadinhos na festa
  { const pt = canvasTex(256, 160, (c) => { c.fillStyle = '#2a62ff'; c.fillRect(0, 0, 256, 160); c.fillStyle = '#ffd34a'; c.font = 'bold 22px sans-serif'; c.textAlign = 'center'; c.fillText('ANIMADINHOS', 128, 28);
      ['#ff4a4a', '#ff7ad9', '#ffd34a', '#2fbf5b', '#3aa0ff', '#b05aff'].forEach((cc, k) => { const x = 28 + k * 40, y = 100; c.fillStyle = cc; c.fillRect(x - 12, y, 24, 40); c.fillStyle = '#ffdbac'; c.beginPath(); c.arc(x, y - 14, 17, 0, 7); c.fill(); c.fillStyle = '#222'; c.fillRect(x - 7, y - 18, 4, 6); c.fillRect(x + 3, y - 18, 4, 6); c.fillStyle = '#c0392b'; c.fillRect(x - 5, y - 8, 10, 4); });
      c.fillStyle = '#c9ced6'; c.fillRect(200, 40, 40, 50); c.fillStyle = '#ffb02a'; c.fillRect(205, 50, 30, 8); });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6), new THREE.MeshLambertMaterial({ map: pt })); p.rotation.y = Math.PI; p.position.set(14, BY + 2.6, BZ1 - 0.02); g.add(p); }
  // 4 cabines na parede oeste (portas viradas para o leste)
  PRIS.stalls = [];
  const SW = 2.4, sz0 = 19.5;
  for (let i = 0; i < 4; i++) {
    const z0 = sz0 + i * SW, zc = z0 + SW / 2;
    box(3.6, 3.0, 0.1, '#e9edf3', BX0 + 1.8, BY + 1.6, z0, g); colY(BX0, BX0 + 3.6, z0 - 0.06, z0 + 0.06);
    if (i === 3) { box(3.6, 3.0, 0.1, '#e9edf3', BX0 + 1.8, BY + 1.6, z0 + SW, g); colY(BX0, BX0 + 3.6, z0 + SW - 0.06, z0 + SW + 0.06); }
    // vaso sanitário
    box(0.6, 0.45, 0.7, '#ffffff', BX0 + 0.7, BY + 0.23, zc); box(0.25, 0.7, 0.65, '#ffffff', BX0 + 0.25, BY + 0.6, zc, g, false);
    // porta (dobradiça no lado norte)
    const door = new THREE.Group(); door.position.set(BX0 + 3.6, BY, z0 + 0.05); g.add(door);
    box(0.08, 2.6, SW - 0.15, '#dfe5ec', 0, 1.5, (SW - 0.15) / 2, door, false); box(0.12, 0.08, 0.3, '#9aa3ad', 0.08, 1.4, SW - 0.45, door, false);
    const dc = { minX: BX0 + 3.5, maxX: BX0 + 3.7, minZ: z0, maxZ: z0 + SW, minY: BY - 3, maxY: BY + BH + 3 }; colliders.push(dc);
    const num = addSign(String(i + 1), BX0 + 3.66, BY + 3.0, zc, Math.PI / 2, 0.7, '#2a2c30', '#ffd34a'); g.add(num);
    // buraco no chão (só aparece na cabine certa)
    const hole = new THREE.Group(); hole.position.set(BX0 + 1.9, BY + 0.03, zc); hole.visible = false; g.add(hole);
    const hd = new THREE.Mesh(new THREE.CircleGeometry(0.75, 18), new THREE.MeshBasicMaterial({ color: '#0b0c0e' })); hd.rotation.x = -Math.PI / 2; hole.add(hd);
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; const ch = box(0.35, 0.08, 0.25, '#cfd5de', Math.cos(a) * 0.9, 0.04, Math.sin(a) * 0.9, hole, false); ch.rotation.y = a; }
    PRIS.stalls.push({ i, z0, zc, door, dc, hole, open: 0, opened: false, x: BX0 + 1.8 });
  }
  PRIS.bathIn = { x: 24, y: BY, z: 26 };
  // o monstro do banheiro: um zumbi da praça (o boneco é criado na primeira vez que aparece)
  const mg = new THREE.Group(); mg.visible = false; g.add(mg); const marms = [];
  PRIS.monster = { g: mg, arms: marms, pos: new THREE.Vector3(), on: false, t: 0, stall: null };
}
// ---- Caverna de Areia: pilares de pedra sobre areia movediça, cachoeira de areia e ponte de corda ----
{
  const g = PRIS.g, CY = PRIS.lobby.y - 12;
  const CX0 = 2, CX1 = 56, CZ0 = 42, CZ1 = 62, CB = CY - 5, CT = CY + 11;
  PRIS.cave = { x0: CX0, x1: CX1, z0: CZ0, z1: CZ1, y: CY };
  const colY = (minX, maxX, minZ, maxZ, y0 = CB - 3, y1 = CT + 3) => colliders.push({ minX, maxX, minZ, maxZ, minY: y0, maxY: y1 });
  const sand = canvasTex(64, 64, (c) => { c.fillStyle = '#d9a85a'; c.fillRect(0, 0, 64, 64); for (let i = 0; i < 160; i++) { c.fillStyle = Math.random() < 0.5 ? '#c99848' : '#e8bd72'; c.fillRect(Math.random() * 64, Math.random() * 64, 2, 2); } });
  sand.wrapS = sand.wrapT = THREE.RepeatWrapping; sand.repeat.set(3, 3);
  const rockM = new THREE.MeshLambertMaterial({ map: sand, color: '#ffffff', emissive: '#3a2a10' });
  const rockD = new THREE.MeshLambertMaterial({ map: sand, color: '#c9a070', emissive: '#2a1a08' });
  // areia movediça lá embaixo
  const qs = canvasTex(64, 64, (c) => { c.fillStyle = '#a8783a'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#8a5f2a'; c.lineWidth = 3; for (let r = 6; r < 64; r += 10) { c.beginPath(); c.arc(32, 32, r, 0, 7); c.stroke(); } });
  qs.wrapS = qs.wrapT = THREE.RepeatWrapping; qs.repeat.set(6, 3); PRIS.quickTex = qs;
  box(CX1 - CX0, 0.4, CZ1 - CZ0, new THREE.MeshLambertMaterial({ map: qs, emissive: '#2a1a08' }), (CX0 + CX1) / 2, CB, (CZ0 + CZ1) / 2, g, false);
  // paredes e teto de rocha (com pedras saltadas)
  for (const [w, d, px, pz] of [[CX1 - CX0 + 0.6, 0.6, (CX0 + CX1) / 2, CZ0 - 0.3], [CX1 - CX0 + 0.6, 0.6, (CX0 + CX1) / 2, CZ1 + 0.3], [0.6, CZ1 - CZ0, CX0 - 0.3, (CZ0 + CZ1) / 2], [0.6, CZ1 - CZ0, CX1 + 0.3, (CZ0 + CZ1) / 2]]) {
    box(w, CT - CB, d, rockM, px, (CT + CB) / 2, pz, g); colY(px - w / 2, px + w / 2, pz - d / 2, pz + d / 2);
  }
  box(CX1 - CX0 + 0.6, 0.5, CZ1 - CZ0 + 0.6, rockD, (CX0 + CX1) / 2, CT, (CZ0 + CZ1) / 2, PRIS.roof, false);
  for (let k = 0; k < 16; k++) { const r = box(rand(2, 4), rand(2, 6), rand(1, 2.5), rockD, rand(CX0 + 2, CX1 - 2), rand(CY, CT - 2), k % 2 ? CZ0 + 0.6 : CZ1 - 0.6, g, false); r.rotation.y = rand(-0.4, 0.4); }
  for (let k = 0; k < 14; k++) { const st = new THREE.Mesh(new THREE.ConeGeometry(rand(0.3, 0.7), rand(1.2, 3), 6), rockD); st.rotation.x = Math.PI; st.position.set(rand(CX0 + 3, CX1 - 3), CT - 1, rand(CZ0 + 2, CZ1 - 2)); g.add(st); }
  // borda de começo, pilares, meio e chegada
  const ledge = (x0, x1, z0, z1, top) => { box(x1 - x0, top - CB, z1 - z0, rockM, (x0 + x1) / 2, (top + CB) / 2, (z0 + z1) / 2, g); platforms.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, top }); colY(x0, x1, z0, z1, CB - 3, top - 0.6); };
  ledge(CX0, CX0 + 6, 47, 57, CY);
  const pillar = (x, z, top, r = 1.05) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.15, top - CB, 9), rockM); m.position.set(x, (top + CB) / 2, z); m.castShadow = m.receiveShadow = true; g.add(m); platforms.push({ minX: x - r * 0.9, maxX: x + r * 0.9, minZ: z - r * 0.9, maxZ: z + r * 0.9, top }); };
  pillar(11, 50, CY + 0.3); pillar(14.2, 52.8, CY + 0.8); pillar(17.6, 50.6, CY + 1.3); pillar(20.8, 53, CY + 1.3);
  ledge(23.5, 28, 49, 56, CY + 1.3);
  pillar(31, 50.5, CY + 1.9); pillar(34.2, 52.8, CY + 2.4);
  ledge(36.5, 39, 50, 54, CY + 2.4);
  ledge(46.5, CX1, 46, 58, CY + 2.4);
  // ponte de corda até a porta laranja
  PRIS.cavePads = [];
  const glowBlue = new THREE.MeshBasicMaterial({ color: '#2fb8ff' });
  const pad = (x, z, top) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 18), glowBlue); m.position.set(x, top + 0.05, z); g.add(m); PRIS.cavePads.push({ x, z, y: top, m }); };
  pad(CX0 + 2.5, 52, CY); pad(25.8, 52.5, CY + 1.3); pad(37.7, 52, CY + 2.4);
  // porta laranja no fim
  box(0.3, 3.4, 2.2, '#ff8a2a', CX1 - 0.15, CY + 2.4 + 1.7, 52, g, false); box(0.32, 0.2, 0.2, '#ffd34a', CX1 - 0.32, CY + 2.4 + 1.6, 51.3, g, false);
  { const s = addSign('SAÍDA', CX1 - 0.32, CY + 2.4 + 3.9, 52, -Math.PI / 2, 2, '#2fdf5b', '#fff', '🚪'); g.add(s); }
  PRIS.caveDoor = { x: CX1 - 1.2, z: 52, y: CY + 2.4 };
  // cachoeira de areia
  const sf = canvasTex(32, 64, (c) => { c.fillStyle = '#e8bd72'; c.fillRect(0, 0, 32, 64); c.fillStyle = '#f4d59a'; for (let i = 0; i < 40; i++) c.fillRect(Math.random() * 32, Math.random() * 64, 1, 6); });
  sf.wrapS = sf.wrapT = THREE.RepeatWrapping; PRIS.sandFallTex = sf;
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.8, CT - CB - 1), new THREE.MeshBasicMaterial({ map: sf, transparent: true, opacity: 0.85 })); fall.position.set(22, (CT + CB) / 2 - 0.5, CZ1 - 0.7); fall.rotation.y = Math.PI; g.add(fall);
  box(2.2, 0.3, 0.6, '#5a4a30', 22, CT - 1.2, CZ1 - 0.6, g, false);
  // cartazes dos Animadinhos nas paredes de rocha
  { const pt = canvasTex(128, 96, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 96); ['#ff4a4a', '#ff7ad9', '#ffd34a', '#2fbf5b'].forEach((cc, k) => { const x = 20 + k * 29; c.fillStyle = cc; c.fillRect(x - 9, 52, 18, 30); c.fillStyle = '#ffdbac'; c.beginPath(); c.arc(x, 40, 13, 0, 7); c.fill(); c.fillStyle = '#222'; c.fillRect(x - 5, 37, 3, 5); c.fillRect(x + 2, 37, 3, 5); }); c.fillStyle = '#c2187a'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.fillText('FUJA!', 64, 18); });
    for (const [px, pz, ry] of [[12, CZ0 + 0.02, 0], [36, CZ1 - 0.02, Math.PI]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.35), new THREE.MeshLambertMaterial({ map: pt })); p.position.set(px, CY + 3.2, pz); p.rotation.y = ry; g.add(p); } }
  // Múmia Dorminhoca num ressalto (só ronca)
  ledge(26.5, 30.5, CZ1 - 3.2, CZ1, CY + 4.5);
  const mm = new THREE.Group(); mm.position.set(28.5, CY + 4.5, CZ1 - 1.6); g.add(mm);
  box(0.9, 1.6, 0.6, '#f1ead8', 0, 0.8, 0, mm); box(0.75, 0.7, 0.65, '#f1ead8', 0, 1.95, 0, mm);
  for (let k = 0; k < 6; k++) box(0.95, 0.06, 0.66, '#d9cfb4', 0, 0.3 + k * 0.32, 0, mm, false);
  box(0.4, 0.06, 0.02, '#222', -0.15, 2.0, -0.34, mm, false); box(0.4, 0.06, 0.02, '#222', 0.15, 2.0, -0.34, mm, false);
  const zzz = textSprite('💤', '#fff', 0.9); zzz.material.depthTest = true; zzz.position.set(0.4, 2.8, 0); mm.add(zzz); PRIS.mummyZ = zzz;
  mm.rotation.y = Math.PI;
  mergeChildren(g);
  // ponte de corda: as tábuas quebram logo depois de pisar!
  PRIS.planks = [];
  for (let k = 0; k < 10; k++) {
    const x = 39.4 + k * 0.72, m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 1.5), mat(k % 2 ? '#8a5a32' : '#9a6a3e')); m.position.set(x, CY + 2.34, 52); m.castShadow = true; g.add(m);
    const p = { minX: x - 0.36, maxX: x + 0.36, minZ: 51.25, maxZ: 52.75, top: CY + 2.4 }; platforms.push(p);
    PRIS.planks.push({ m, p, x, t: -1, gone: false });
  }
  for (const s2 of [-0.8, 0.8]) { box(7.4, 0.05, 0.05, '#e8dcc4', 42.8, CY + 3.3, 52 + s2, g, false); for (let k = 0; k <= 10; k++) box(0.03, 0.9, 0.03, '#e8dcc4', 39.1 + k * 0.72, CY + 2.85, 52 + s2, g, false); }
  for (const [px, pz] of [[38.9, 51.1], [38.9, 52.9], [46.7, 51.1], [46.7, 52.9]]) { const ps = box(0.22, 1.5, 0.22, '#6a4020', px, CY + 3.1, pz, g, false); ps.rotation.z = px < 40 ? 0.12 : -0.12; }
  // fim da caverna: os Animadinhos esperam com bolo e velas
  box(2.0, 0.8, 2.0, '#ffffff', 51, CY + 2.8, 52); { const ck = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.5, 16), mat('#ff8ac8')); ck.position.set(51, CY + 3.45, 52); g.add(ck); const ck2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.35, 16), mat('#7fd0ff')); ck2.position.set(51, CY + 3.85, 52); g.add(ck2); }
  colliders.push({ minX: 50, maxX: 52, minZ: 51, maxZ: 53, minY: CB, maxY: CT });
  PRIS.flames = [];
  for (const [cx2, cz2] of [[50.8, 51.9], [51.2, 52.1], [55.2, 47.2], [55.2, 56.8]]) { box(0.08, 0.35, 0.08, '#fff7d0', cx2, (cx2 > 54 ? CY + 2.6 : CY + 4.2), cz2, g, false); const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffb02a' })); f.position.set(cx2, (cx2 > 54 ? CY + 2.85 : CY + 4.45), cz2); g.add(f); PRIS.flames.push(f); }
  PRIS.caveParty = { x: 51, z: 52, y: CY + 2.4 };
  PRIS.caveIn = { x: CX0 + 2.5, y: CY, z: 52 };
}

// ---- Prisão, parte 2: Boca Gigante, Corredor da Melancia, Sala da Escada, Esqueletos, Torre, Elevador, Dois Caminhos e Praia ----
{
  const g = PRIS.g, M = PRIS.cave.y; // 282
  const colY = (minX, maxX, minZ, maxZ, y0, y1) => colliders.push({ minX, maxX, minZ, maxZ, minY: y0, maxY: y1 });
  const emis = (c, e = '#2a2a2a') => new THREE.MeshLambertMaterial({ color: c, emissive: e });
  // sala fechada genérica: piso (opcional), 4 paredes e teto
  const room = (x0, x1, z0, z1, y, h, wallM, floorM, ceilM, floor = true, noZ = false, noX1 = false) => {
    if (floor) { box(x1 - x0, 0.4, z1 - z0, floorM, (x0 + x1) / 2, y - 0.2, (z0 + z1) / 2, g); platforms.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: y }); }
    const ws = [[0.4, z1 - z0, x0 - 0.2, (z0 + z1) / 2]]; if (!noX1) ws.push([0.4, z1 - z0, x1 + 0.2, (z0 + z1) / 2]);
    if (!noZ) ws.push([x1 - x0 + 0.6, 0.4, (x0 + x1) / 2, z0 - 0.2], [x1 - x0 + 0.6, 0.4, (x0 + x1) / 2, z1 + 0.2]);
    for (const [w, d, px, pz] of ws) {
      box(w, h + 12, d, wallM, px, y - 6 + h / 2 + 3, pz, g); colY(px - w / 2, px + w / 2, pz - d / 2, pz + d / 2, y - 12, y + h + 3);
    }
    box(x1 - x0 + 0.6, 0.3, z1 - z0 + 0.6, ceilM, (x0 + x1) / 2, y + h, (z0 + z1) / 2, PRIS.roof, false);
  };
  const plat = (x, z, top, w, d, m, hh = 0.6) => { box(w, hh, d, m, x, top - hh / 2, z, g); const p = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top }; platforms.push(p); return p; };
  const glowBlue = new THREE.MeshBasicMaterial({ color: '#2fb8ff' });
  PRIS.pads2 = [];
  const pad = (x, z, top, stage) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 18), glowBlue); m.position.set(x, top + 0.05, z); g.add(m); PRIS.pads2.push({ x, z, y: top, m, stage }); };
  const door = (x, y, z, rotY, color, label, icon) => { const dg = new THREE.Group(); dg.position.set(x, y, z); dg.rotation.y = rotY; g.add(dg); box(2.2, 3.4, 0.25, color, 0, 1.7, 0, dg, false); box(0.2, 0.2, 0.3, '#ffd34a', 0.7, 1.6, 0.1, dg, false); if (label) { const s = addSign(label, 0, 4.0, 0.15, 0, 2.4, '#2a2c30', '#ffd34a', icon); dg.add(s); } return { x, y, z }; };

  // ===== 🦷 Boca Gigante (x 70..112, z 40..60)
  {
    const X0 = 70, X1 = 112, Z0 = 42, Z1 = 58, Y = M;
    room(X0, X1, Z0, Z1, Y, 10, emis('#e0405a', '#4a0a14'), null, emis('#c02a44', '#3a0610'), false);
    // fundo cheio de espinhos
    box(X1 - X0, 0.4, Z1 - Z0, emis('#ff8aa0', '#3a0a14'), (X0 + X1) / 2, Y - 6, (Z0 + Z1) / 2, g, false);
    const spikeM = mat('#ffffff');
    for (let x = X0 + 1; x < X1; x += 1.6) for (let z = Z0 + 1; z < Z1; z += 1.6) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 6), spikeM); sp.position.set(x + rand(-0.2, 0.2), Y - 5.2, z + rand(-0.2, 0.2)); g.add(sp); }
    // gengivas e língua nas paredes
    for (const pz of [Z0 + 0.4, Z1 - 0.4]) for (let x = X0 + 1; x < X1; x += 2.2) { const gu = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), emis('#ff9ab0', '#4a1020')); gu.scale.set(1.2, 0.7, 0.6); gu.position.set(x, Y + 8.8, pz); g.add(gu); const t = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.3, 6), spikeM); t.rotation.x = Math.PI; t.position.set(x, Y + 7.9, pz); g.add(t); }
    const teethM = emis('#ffffff', '#4a4a4a'), rotM = emis('#e8c840', '#3a3010');
    plat(X0 + 3, 50, Y, 6, 10, teethM, 6);
    const T = [[79, 49, Y + 0.2], [83, 51.5, Y + 0.6], [87, 49.5, Y + 1.0], [91.5, 50.5, Y + 1.0], [96, 49, Y + 1.4], [100.5, 51, Y + 1.8]];
    for (const [x, z, top] of T) { plat(x, z, top, 2.6, 2.8, teethM, 6); box(2.7, 0.15, 2.9, '#ff9ab0', x, top - 5.8, z, g, false); }
    // dente podre (bravo, com espinhos): pisar nele = volta
    const rot = plat(91.5, 54.5, Y + 2.2, 2.4, 2.4, rotM, 6.6); PRIS.rotTooth = rot;
    for (const [sx, sz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9], [0, -1.05]]) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 6), spikeM); sp.position.set(91.5 + sx, Y + 2.55, 54.5 + sz); g.add(sp); }
    for (const [hx, hy] of [[-0.6, 1.5], [0.5, 0.8], [-0.2, 0.3]]) box(0.4, 0.4, 0.06, '#5a3a10', 91.5 + hx, Y - 1 + hy, 53.27, g, false);
    box(0.5, 0.12, 0.06, '#222', 91.1, Y + 1.5, 53.25, g, false).rotation.z = -0.4; box(0.5, 0.12, 0.06, '#222', 91.9, Y + 1.5, 53.25, g, false).rotation.z = 0.4;
    { const s = addSign('DENTE PODRE!', 91.5, Y + 4.0, 53.2, Math.PI, 3, '#ffd34a', '#c0392b', '⚠️'); g.add(s); }
    plat(107, 50, Y + 1.8, 9, 12, teethM, 7.8);
    pad(X0 + 2, 50, Y, 'mouth'); pad(91.5, 50.5, Y + 1.0, 'mouth');
    // escovas de dente que vão e voltam
    PRIS.brushes = [];
    for (const [x, top, ph] of [[83, Y + 0.6, 0], [96, Y + 1.4, 1.7], [100.5, Y + 1.8, 3.1]]) {
      const bg = new THREE.Group(); bg.position.set(x, top + 0.75, 50); g.add(bg);
      box(0.5, 0.35, 5.5, ph > 2 ? '#ff9a3a' : '#2fdf5b', 0, 0.2, 0, bg, false); box(0.48, 0.3, 1.0, '#ffffff', 0, 0.3, 2.2, bg, false);
      for (let k = -0.35; k <= 0.36; k += 0.14) box(0.08, 0.45, 0.9, '#e8f6ff', k, -0.2, 2.2, bg, false);
      PRIS.brushes.push({ g: bg, x, top, ph });
    }
    PRIS.mouthIn = { x: X0 + 2, y: Y, z: 50 };
    PRIS.mouthOut = door(X1 - 0.3, Y + 1.8, 50, -Math.PI / 2, '#ff4fa0', 'SAÍDA', '🚪');
    PRIS.mouthKillY = Y - 4;
  }

  // ===== 🍉 Corredor da Melancia (x 70..142, z 70..78) + Sala da Escada (x 142..152)
  {
    const X0 = 70, X1 = 142, Z0 = 70, Z1 = 78, Y = M;
    const gt = canvasTex(64, 64, (c) => { c.fillStyle = '#3fae45'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#2e8f36'; c.lineWidth = 3; for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(Math.random() * 64, Math.random() * 64, 10, 7, Math.random(), 0, 7); c.stroke(); } });
    gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(18, 2);
    const wallG = emis('#9fcf6a', '#2a3a18');
    room(X0, X1, Z0, Z1, Y, 6, wallG, new THREE.MeshLambertMaterial({ map: gt, emissive: '#183a18' }), emis('#7a7ad8', '#202060'), true, true, true); // fim aberto para a Sala da Escada
    // paredes compridas com aberturas para os nichos
    const gaps = []; for (let x = X0 + 10; x < X1 - 6; x += 11) gaps.push(x);
    for (const pz of [Z0 - 0.2, Z1 + 0.2]) { let cur = X0 - 0.3; for (const gx of [...gaps, X1 + 1.6]) { const a = cur, b2 = gx - 1.3; if (b2 > a) { box(b2 - a, 8, 0.4, wallG, (a + b2) / 2, Y + 2, pz, g); colY(a, b2, pz - 0.2, pz + 0.2, Y - 6, Y + 9); } cur = gx + 1.3; } }
    // nichos amarelos dos dois lados (esconderijos)
    PRIS.niches = [];
    for (let x = X0 + 10; x < X1 - 6; x += 11) for (const side of [-1, 1]) {
      const nz = side < 0 ? Z0 - 1.6 : Z1 + 1.6;
      box(2.6, 0.4, 3.2, '#e8d860', x, Y - 0.2, nz, g); platforms.push({ minX: x - 1.3, maxX: x + 1.3, minZ: nz - 1.6, maxZ: nz + 1.6, top: Y });
      box(2.6, 6, 0.3, emis('#f4e880', '#3a3a10'), x, Y + 3, side < 0 ? Z0 - 3.2 : Z1 + 3.2, g, false);
      for (const sx of [-1.35, 1.35]) { box(0.3, 6, 3.2, emis('#f4e880', '#3a3a10'), x + sx, Y + 3, nz, g, false); colY(x + sx - 0.15, x + sx + 0.15, Math.min(nz - 1.6, nz + 1.6), Math.max(nz - 1.6, nz + 1.6), Y - 3, Y + 8); }
      PRIS.niches.push({ x, z: nz });
    }
    // fatias de melancia nas paredes
    const sliceM = mat('#ff3a4a');
    for (let x = X0 + 4; x < X1 - 2; x += 3.5) for (const pz of [Z0 + 0.3, Z1 - 0.3]) { const sl = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 3), sliceM); sl.rotation.z = Math.PI; sl.position.set(x, Y + 3 + Math.random() * 2, pz); g.add(sl); }
    // a melancia gigante
    const mel = new THREE.Group(); g.add(mel);
    const mt = canvasTex(128, 64, (c) => { c.fillStyle = '#2f9a3a'; c.fillRect(0, 0, 128, 64); c.fillStyle = '#1d6a26'; for (let i = 0; i < 128; i += 16) c.fillRect(i, 0, 6, 64); });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(2.6, 20, 14), new THREE.MeshLambertMaterial({ map: mt, emissive: '#0a2a0a' })); mel.add(ball);
    const face = new THREE.Group(); mel.add(face);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), mat('#fff3d6')); e.position.set(-2.3, 0.8, s * 0.7); face.add(e); const pu = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat('#111')); pu.position.set(-2.72, 0.8, s * 0.7); face.add(pu); }
    const mo = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8), mat('#111')); mo.scale.set(0.4, 0.6, 1.2); mo.position.set(-2.35, -0.5, 0); face.add(mo);
    PRIS.melon = { g: mel, ball, x: X1 + 5, y: Y + 2.6, z: (Z0 + Z1) / 2, t: 0, wait: 2 };
    mel.position.set(PRIS.melon.x, PRIS.melon.y, PRIS.melon.z);
    PRIS.melonIn = { x: X0 + 2, y: Y, z: 74 };
    pad(X0 + 2, 74, Y, 'melon');
    PRIS.melonRange = { x0: X0, x1: X1 };
    // Sala da Escada: tochas e escada para cima (do lado do fim do corredor)
    const LX0 = X1, LX1 = X1 + 10;
    box(LX1 - LX0, 0.4, Z1 - Z0 + 2, emis('#b090e0', '#302050'), (LX0 + LX1) / 2, Y - 0.2, 74, g); platforms.push({ minX: LX0, maxX: LX1, minZ: Z0 - 1, maxZ: Z1 + 1, top: Y });
    box(0.4, 10, Z1 - Z0 + 2, emis('#c0a060', '#3a2a10'), LX1 + 0.2, Y + 5, 74, g); colY(LX1, LX1 + 0.4, Z0 - 1, Z1 + 1, Y - 3, Y + 12);
    for (const pz of [Z0 - 1.2, Z1 + 1.2]) { box(LX1 - LX0, 10, 0.4, emis('#c0d080', '#303a10'), (LX0 + LX1) / 2, Y + 5, pz, g); colY(LX0, LX1, pz - 0.2, pz + 0.2, Y - 3, Y + 12); }
    for (const s of [-0.5, 0.5]) box(0.15, 8, 0.15, '#5a3a20', LX1 - 0.3, Y + 4, 74 + s, g, false);
    for (let y = Y + 0.5; y < Y + 8; y += 0.6) box(0.1, 0.08, 1.0, '#8a6a46', LX1 - 0.3, y, 74, g, false);
    PRIS.torches = [];
    for (const pz of [71, 77]) { box(0.15, 0.6, 0.15, '#6a4020', LX1 - 0.3, Y + 3, pz, g, false); const f = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffb02a' })); f.position.set(LX1 - 0.3, Y + 3.45, pz); g.add(f); PRIS.torches.push(f); }
    PRIS.ladderSpot = { x: LX1 - 1.2, z: 74, y: Y };
  }

  // ===== ⚔️ Sala dos Esqueletos (x 70..104, z 90..122)
  {
    const X0 = 70, X1 = 104, Z0 = 90, Z1 = 122, Y = M;
    const wt = canvasTex(64, 64, (c) => { c.fillStyle = '#b8a0e0'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#9a80c8'; c.lineWidth = 3; for (let i = 0; i < 5; i++) { c.beginPath(); c.ellipse(Math.random() * 64, Math.random() * 64, 12, 8, 0, 0, 7); c.stroke(); } });
    wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(8, 3);
    const ft = canvasTex(64, 64, (c) => { c.fillStyle = '#8a6a46'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#6a4a2a'; c.lineWidth = 2; for (let i = 0; i <= 64; i += 12) { c.beginPath(); c.moveTo(0, i); c.lineTo(64, i); c.stroke(); } });
    ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(8, 8);
    room(X0, X1, Z0, Z1, Y, 9, new THREE.MeshLambertMaterial({ map: wt, emissive: '#2a2040' }), new THREE.MeshLambertMaterial({ map: ft, emissive: '#2a1a0a' }), emis('#2a2a6a', '#101030'));
    // pilares e arcos com grades
    for (const [px, pz] of [[78, 98], [96, 98], [78, 114], [96, 114]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 9, 12), emis('#e8d8b0', '#3a3020')); c.position.set(px, Y + 4.5, pz); g.add(c); colY(px - 0.75, px + 0.75, pz - 0.75, pz + 0.75, Y - 3, Y + 10); }
    for (const px of [76, 87, 98]) { box(3, 0.6, 0.4, '#e8d8b0', px, Y + 4.2, Z0 + 0.25, g, false); for (const sx of [-1.3, 1.3]) box(0.5, 4, 0.4, '#e8d8b0', px + sx, Y + 2, Z0 + 0.25, g, false); for (let k = -1; k <= 1; k += 0.4) box(0.08, 3.8, 0.08, '#555', px + k, Y + 1.9, Z0 + 0.35, g, false); }
    PRIS.torches2 = [];
    for (const px of [73, 82, 92, 101]) for (const pz of [Z0 + 0.3, Z1 - 0.3]) { box(0.15, 0.6, 0.15, '#6a4020', px, Y + 3.5, pz, g, false); const f = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffb02a' })); f.position.set(px, Y + 3.95, pz); g.add(f); PRIS.torches2.push(f); }
    // ossos pelo chão
    for (let k = 0; k < 10; k++) { const b = box(0.9, 0.18, 0.18, '#f4efe0', rand(X0 + 2, X1 - 2), Y + 0.1, rand(Z0 + 2, Z1 - 2), g, false); b.rotation.y = rand(0, 3); }
    // portão grande de saída (abre com a manivela)
    const gate = new THREE.Group(); gate.position.set(87, Y, Z1 - 0.3); g.add(gate);
    for (let k = -2; k <= 2.01; k += 0.5) box(0.15, 5.5, 0.15, '#444', k, 2.75, 0, gate, false);
    box(4.6, 0.3, 0.2, '#444', 0, 5.4, 0, gate, false); box(4.6, 0.3, 0.2, '#444', 0, 2.5, 0, gate, false);
    for (const sx of [-2.8, 2.8]) box(0.9, 6.5, 0.6, '#e8d8b0', 87 + sx, Y + 3.25, Z1 - 0.3, g, false);
    box(6.5, 0.8, 0.6, '#e8d8b0', 87, Y + 6.3, Z1 - 0.3, g, false);
    PRIS.gate = { g: gate, k: 0, col: { minX: 84.6, maxX: 89.4, minZ: Z1 - 0.6, maxZ: Z1 + 0.2, minY: Y - 3, maxY: Y + 10 } }; colliders.push(PRIS.gate.col);
    // manivela na parede
    const crank = new THREE.Group(); crank.position.set(X1 - 0.5, Y + 1.6, 116); g.add(crank);
    box(0.3, 1.2, 0.3, '#5a3a20', 0, -0.6, 0, crank, false); const wheel = new THREE.Group(); crank.add(wheel);
    box(0.1, 1.2, 0.12, '#8a6a46', -0.1, 0, 0, wheel, false); box(0.1, 0.12, 1.2, '#8a6a46', -0.1, 0, 0, wheel, false); box(0.3, 0.12, 0.12, '#c0392b', -0.3, 0.55, 0, wheel, false);
    for (const s of [-0.3, 0.3]) box(0.04, 4, 0.04, '#8a6a46', X1 - 0.35, Y + 3.8, 116 + s, g, false);
    PRIS.crank = { wheel, x: X1 - 1.4, z: 116, turns: 0 };
    // baú do "tesouro" (é armadilha!)
    const chest = new THREE.Group(); chest.position.set(X0 + 3, Y, 117); g.add(chest);
    box(1.6, 0.9, 1.0, '#8a4a20', 0, 0.45, 0, chest); box(1.7, 0.12, 1.1, '#ffd34a', 0, 0.9, 0, chest, false);
    const lid = new THREE.Group(); lid.position.set(0, 0.95, -0.5); chest.add(lid); box(1.6, 0.45, 1.0, '#9a5a28', 0, 0.22, 0.5, lid, false); box(0.25, 0.3, 0.06, '#ffd34a', 0, 0.1, 1.02, lid, false);
    colY(X0 + 2.1, X0 + 3.9, 116.4, 117.6, Y - 3, Y + 1);
    PRIS.chest = { g: chest, lid, x: X0 + 3, z: 117, open: 0 };
    // monstro gigante do baú
    const big = new THREE.Group(); big.visible = false; big.position.set(X0 + 5, Y, 117); g.add(big);
    const bb = new THREE.Mesh(new THREE.SphereGeometry(2.2, 14, 10), emis('#6a2aa0', '#200a30')); bb.position.y = 3; bb.scale.set(1, 1.2, 1); big.add(bb);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), mat('#ffe066')); e.position.set(s * 0.8, 4, -1.9); big.add(e); const pu = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), mat('#111')); pu.position.set(s * 0.8, 4, -2.4); big.add(pu); }
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), mat('#2a0010')); mouth.scale.set(1.4, 0.7, 0.5); mouth.position.set(0, 2.5, -1.95); big.add(mouth);
    for (let k = -2; k <= 2; k++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.4, 5), mat('#fff')); t.rotation.x = Math.PI; t.position.set(k * 0.3, 2.85, -2.2); big.add(t); }
    PRIS.bigMonster = big;
    PRIS.skelIn = { x: 87, y: Y, z: Z0 + 2.5 };
    PRIS.skelSpots = [[76, 104], [98, 104], [87, 108], [80, 112], [94, 112]];
    PRIS.skelArea = { x0: X0, x1: X1, z0: Z0, z1: Z1, y: Y };
    PRIS.skelExit = { x: 87, z: Z1 + 0.5 };
  }

  // ===== 🗼 Torre em Espiral (centro 128,106; base 282, topo 306)
  {
    const CX = 128, CZ = 106, R = 10, Y = M, TOP = Y + 24;
    const bt = canvasTex(64, 64, (c) => { c.fillStyle = '#3a5aa8'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#2e4a90'; for (let i = 4; i < 64; i += 10) for (let j = 4; j < 64; j += 10) c.fillRect(i, j, 4, 4); });
    bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.repeat.set(8, 6);
    const blueM = new THREE.MeshLambertMaterial({ map: bt, emissive: '#101a40' });
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.4, R + 0.4, TOP - Y + 8, 24, 1, true), new THREE.MeshLambertMaterial({ map: bt, emissive: '#101a40', side: THREE.BackSide })); tower.position.set(CX, (Y + TOP) / 2 + 2, CZ); g.add(tower);
    for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, x = CX + Math.cos(a) * (R + 0.6), z = CZ + Math.sin(a) * (R + 0.6); colY(x - 1.4, x + 1.4, z - 1.4, z + 1.4, Y - 3, TOP + 6); }
    box(2 * R + 1, 0.4, 2 * R + 1, emis('#8a6a46', '#2a1a0a'), CX, Y - 0.2, CZ, g); platforms.push({ minX: CX - R, maxX: CX + R, minZ: CZ - R, maxZ: CZ + R, top: Y });
    box(2 * R + 1, 0.3, 2 * R + 1, emis('#1a2a5a', '#0a1020'), CX, TOP + 6, CZ, PRIS.roof, false);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, TOP - Y + 6, 14), blueM); pillar.position.set(CX, (Y + TOP) / 2 + 3, CZ); g.add(pillar); colY(CX - 1.6, CX + 1.6, CZ - 1.6, CZ + 1.6, Y - 3, TOP + 6);
    // degraus em espiral (com vãos para pular)
    PRIS.towerSteps = [];
    const N = 26;
    for (let k = 0; k < N; k++) {
      const a = k * 0.42, r = 6.3, x = CX + Math.cos(a) * r, z = CZ + Math.sin(a) * r, top = Y + 0.9 + k * (TOP - Y - 0.9) / (N - 1);
      const s = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.5, 2.0), blueM); s.position.set(x, top - 0.25, z); s.rotation.y = -a; s.castShadow = true; g.add(s);
      platforms.push({ minX: x - 1.0, maxX: x + 1.0, minZ: z - 1.0, maxZ: z + 1.0, top });
      if (k % 7 === 6) pad(x, z, top, 'tower');
    }
    // teias e aranhas fofas
    const web = canvasTex(64, 64, (c) => { c.strokeStyle = '#ffffff'; c.lineWidth = 2; for (let a = 0; a < 8; a++) { c.beginPath(); c.moveTo(32, 32); c.lineTo(32 + Math.cos(a * Math.PI / 4) * 30, 32 + Math.sin(a * Math.PI / 4) * 30); c.stroke(); } for (let r = 6; r < 30; r += 6) { c.beginPath(); c.arc(32, 32, r, 0, 7); c.stroke(); } });
    for (let k = 0; k < 6; k++) { const a = k * 1.1, w = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: web, transparent: true, side: THREE.DoubleSide })); w.position.set(CX + Math.cos(a) * (R - 0.1), Y + 3 + k * 3.6, CZ + Math.sin(a) * (R - 0.1)); w.lookAt(CX, w.position.y, CZ); g.add(w); }
    PRIS.spiders = [];
    for (let k = 0; k < 3; k++) {
      const sp = new THREE.Group(); const a = 0.8 + k * 2.1; sp.position.set(CX + Math.cos(a) * (R - 0.6), Y + 7 + k * 6, CZ + Math.sin(a) * (R - 0.6)); g.add(sp);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), emis('#7a3ad8', '#200a40')); sp.add(body);
      for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mat('#ffe066')); e.position.set(s * 0.32, 0.25, 0.75); sp.add(e); const pu = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), mat('#111')); pu.position.set(s * 0.32, 0.25, 1.0); sp.add(pu); }
      for (let l = 0; l < 4; l++) for (const s of [-1, 1]) { const leg = box(1.2, 0.1, 0.1, '#111', s * 1.0, -0.2, -0.5 + l * 0.33, sp, false); leg.rotation.z = s * -0.5; }
      sp.lookAt(CX, sp.position.y, CZ); PRIS.spiders.push({ g: sp, y: sp.position.y, ph: k });
    }
    PRIS.towerIn = { x: CX + 6.3, y: Y, z: CZ - 3 };
    pad(CX + 6.5, CZ - 3, Y, 'tower');
    PRIS.towerTop = { x: CX + Math.cos((N - 1) * 0.42) * 6.3, z: CZ + Math.sin((N - 1) * 0.42) * 6.3, y: TOP };
    PRIS.towerKillY = Y - 2;
  }

  // ===== 🦎 Deserto + elevador (x 140..168, z 88..100, em 306)
  {
    const X0 = 140, X1 = 168, Z0 = 88, Z1 = 100, Y = M + 24;
    room(X0, X1, Z0, Z1, Y, 9, emis('#f0d890', '#3a3010'), emis('#e8c878', '#3a2a10'), emis('#a0d0ff', '#304060'));
    for (const [px, pz] of [[147, 91], [153, 97.5], [160, 91]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 3.2, 10), emis('#2fae45', '#0a3010')); c.position.set(px, Y + 1.6, pz); g.add(c); for (const s of [-1, 1]) { const arm = box(0.35, 1.2, 0.35, '#2fae45', px + s * 0.7, Y + 2.2, pz, g, false); box(0.6, 0.3, 0.35, '#2fae45', px + s * 0.4, Y + 1.7, pz, g, false); } colY(px - 0.5, px + 0.5, pz - 0.5, pz + 0.5, Y - 3, Y + 4); }
    for (let k = 0; k < 6; k++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(0.4, 0.8)), emis('#d0a050', '#3a2a10')); r.position.set(rand(X0 + 2, X1 - 6), Y + 0.3, k % 2 ? Z0 + 1 : Z1 - 1); g.add(r); }
    // o lagarto de óculos escuros (só dá tchau)
    const lz = new THREE.Group(); lz.position.set(158, Y, 98.6); g.add(lz);
    box(1.0, 1.8, 0.7, '#b8e04a', 0, 1.4, 0, lz); box(0.7, 1.4, 0.05, '#fff8d0', 0, 1.3, -0.36, lz, false);
    box(1.0, 0.9, 1.0, '#b8e04a', 0, 2.75, -0.1, lz); box(1.1, 0.3, 0.1, '#111', 0, 2.95, -0.62, lz, false);
    for (const s of [-1, 1]) box(0.3, 0.9, 0.3, '#b8e04a', s * 0.3, 0.45, 0, lz, false);
    const larm = new THREE.Group(); larm.position.set(0.65, 2.0, 0); lz.add(larm); box(0.25, 0.9, 0.25, '#b8e04a', 0, 0.4, 0, larm, false);
    box(0.3, 0.3, 1.4, '#b8e04a', 0, 0.6, 0.9, lz, false);
    lz.rotation.y = Math.PI; PRIS.lizard = { g: lz, arm: larm };
    // elevador: plataforma de madeira com correntes e alavanca
    const ev = new THREE.Group(); ev.position.set(X1 - 4, Y, 94); g.add(ev);
    box(5, 0.3, 5, '#5a3a20', 0, 0.15, 0, ev); for (const [sx, sz] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) box(0.25, 12, 0.25, '#6a6a6a', sx, 6, sz, ev, false);
    box(0.3, 1.0, 0.3, '#5a3a20', 1.8, 0.8, 0, ev, false); const lever = box(0.12, 0.7, 0.12, '#c0392b', 1.8, 1.5, 0, ev, false);
    PRIS.elevator = { g: ev, lever, x: X1 - 4, z: 94, y: Y, up: 0, on: false };
    PRIS.deserIn = { x: X0 + 2, y: Y, z: 94 };
    pad(X0 + 2, 94, Y, 'desert');
  }

  // ===== Dois caminhos (x 70..100, z 132..148, em 320) e Praia (x 104..166, z 130..150)
  {
    const Y = M + 38;
    const X0 = 70, X1 = 100, Z0 = 132, Z1 = 148;
    room(X0, X1, Z0, Z1, Y, 7, emis('#2a7ad8', '#0a2050'), emis('#9aa3ad', '#2a2c30'), emis('#1a4a8a', '#0a1a30'));
    box(X1 - X0, 0.6, 0.06, '#d8b040', (X0 + X1) / 2, Y + 1.8, Z0 + 0.25, g, false);
    { const s1 = addSign('COZINHA', 85, Y + 4.4, Z0 + 0.27, 0, 4.4, '#2a2c30', '#f0e0a0', '➡️'); g.add(s1); const s2 = addSign('PRAIA DOS ANIMADINHOS', 85, Y + 3.2, Z0 + 0.27, 0, 6.4, '#2a2c30', '#f0e0a0', '⬅️'); g.add(s2); }
    // máquina de energético
    const vm = new THREE.Group(); vm.position.set(X0 + 1.5, Y, 136); g.add(vm);
    box(1.6, 2.6, 1.2, '#f0c020', 0, 1.3, 0, vm); box(0.05, 1.5, 0.9, new THREE.MeshBasicMaterial({ color: '#ff9a2a' }), 0.82, 1.6, -0.1, vm, false); box(0.06, 0.25, 0.25, '#e33', 0.82, 1.0, 0.4, vm, false);
    { const bolt = addSign('ENERGIA', 0.85, 2.3, -0.1, Math.PI / 2, 1.1, '#ff9a2a', '#fff', '⚡'); vm.add(bolt); }
    colY(X0 + 0.7, X0 + 2.3, 135.4, 136.6, Y - 3, Y + 4);
    PRIS.vend = { x: X0 + 2.6, z: 136 };
    PRIS.hubIn = { x: 85, y: Y, z: Z1 - 2 };
    PRIS.hubAnim = { x: 85, z: Z0 + 1.6, y: Y };
    PRIS.kitchenDoor = door(X1 - 0.3, Y, 140, -Math.PI / 2, '#9aa3ad', 'COZINHA', '🚧');
    PRIS.beachDoor = { x: X0 + 0.8, z: 143 }; door(X0 + 0.3, Y, 143, Math.PI / 2, '#3aa0ff', 'PRAIA', '🏖️');
    // Praia: piscina azul lá embaixo, caixas, blocos de areia e grades
    const BX0 = 104, BX1 = 166, BZ0 = 132, BZ1 = 148;
    room(BX0, BX1, BZ0, BZ1, Y, 10, emis('#6ac8f0', '#103040'), null, emis('#8ad8ff', '#204050'), false);
    const wt = canvasTex(64, 64, (c) => { c.fillStyle = '#3ab0f0'; c.fillRect(0, 0, 64, 64); c.strokeStyle = '#8ad8ff'; c.lineWidth = 3; for (let i = 0; i < 64; i += 16) { c.beginPath(); c.moveTo(0, i + 4); c.lineTo(64, i + 4); c.stroke(); } });
    wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(12, 4); PRIS.poolTex = wt;
    box(BX1 - BX0, 0.4, BZ1 - BZ0, new THREE.MeshLambertMaterial({ map: wt, emissive: '#103a50' }), (BX0 + BX1) / 2, Y - 6, (BZ0 + BZ1) / 2, g, false);
    const sandM = emis('#e8d0a0', '#3a3020'), boxM = emis('#d9b070', '#3a2a10'), grM = new THREE.MeshLambertMaterial({ map: canvasTex(64, 64, (c) => { c.fillStyle = '#3a3f48'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#5ab8f0'; for (let i = 6; i < 64; i += 14) for (let j = 6; j < 64; j += 14) c.fillRect(i, j, 9, 9); }) });
    plat(BX0 + 3, 140, Y, 6, 10, sandM, 6.4);
    const P = [[112, 137, Y + 0.5, 3, 3, boxM], [116.5, 142, Y + 1.2, 3, 3, boxM], [121.5, 138.5, Y + 1.2, 3.4, 2.4, grM], [126.5, 141.5, Y + 1.6, 2.6, 2.6, sandM], [131.5, 137.5, Y + 2.2, 3, 3, boxM],
      [137, 141, Y + 2.2, 3.6, 2.4, grM], [142.5, 144.5, Y + 2.8, 2.6, 2.6, sandM], [148, 140.5, Y + 3.2, 3.4, 2.4, grM], [153.5, 137, Y + 3.6, 3, 3, boxM]];
    for (const [x, z, top, w, d, m] of P) plat(x, z, top, w, d, m, m === grM ? 0.3 : 4 + (top - Y));
    plat(161, 140, Y + 3.6, 10, 16, sandM, 9.6);
    pad(BX0 + 2, 140, Y, 'beach'); pad(131.5, 137.5, Y + 2.2, 'beach');
    // coqueiros, boias e bola de praia na água
    for (const [px, pz] of [[118, 146], [140, 134], [150, 146]]) { const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 7, 8), mat('#8a6a46')); tr.position.set(px, Y - 2.5, pz); g.add(tr); for (let k = 0; k < 5; k++) { const lf = box(3, 0.1, 0.7, '#2fae45', px + Math.cos(k * 1.26) * 1.4, Y + 1.2, pz + Math.sin(k * 1.26) * 1.4, g, false); lf.rotation.y = -k * 1.26; lf.rotation.z = -0.3; } }
    PRIS.floaties = [];
    for (const [px, pz, c] of [[124, 145, '#ff5a8a'], [135, 134.5, '#ffd34a'], [146, 136, '#ff5a8a']]) { const f = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.25, 8, 16), mat(c)); f.rotation.x = Math.PI / 2; f.position.set(px, Y - 5.6, pz); g.add(f); PRIS.floaties.push(f); }
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshLambertMaterial({ map: canvasTex(64, 32, (c) => { ['#ff4a4a', '#ffffff', '#3aa0ff', '#ffd34a'].forEach((cc, k) => { c.fillStyle = cc; c.fillRect(k * 16, 0, 16, 32); }); }) })); ball.position.set(129, Y - 5.4, 145); g.add(ball); PRIS.beachBall = ball;
    // escada no fim
    for (const s of [-0.5, 0.5]) box(0.15, 8, 0.15, '#5a6a7a', BX1 - 0.35, Y + 7.6, 140 + s, g, false);
    for (let y = Y + 4; y < Y + 11; y += 0.6) box(0.1, 0.08, 1.0, '#5a6a7a', BX1 - 0.35, y, 140, g, false);
    PRIS.beachLadder = { x: BX1 - 1.4, z: 140, y: Y + 3.6 };
    PRIS.beachIn = { x: BX0 + 2.5, y: Y, z: 140 };
    PRIS.beachKillY = Y - 4;
    PRIS.hubY = Y;
  }
  mergeChildren(g);
}
// ---- Prisão, parte 3: Salas dos Ventiladores e a Grande Cozinha com o Chef Panelão ----
{
  const g = PRIS.g, Y = PRIS.hubY + 8; // 328
  const colY = (minX, maxX, minZ, maxZ, y0, y1) => colliders.push({ minX, maxX, minZ, maxZ, minY: y0, maxY: y1 });
  const emis = (c, e = '#2a2a2a') => new THREE.MeshLambertMaterial({ color: c, emissive: e });
  const walls = (x0, x1, z0, z1, y, h, wallM, ceilM) => {
    for (const [w, d, px, pz] of [[x1 - x0 + 0.6, 0.4, (x0 + x1) / 2, z0 - 0.2], [x1 - x0 + 0.6, 0.4, (x0 + x1) / 2, z1 + 0.2], [0.4, z1 - z0, x0 - 0.2, (z0 + z1) / 2], [0.4, z1 - z0, x1 + 0.2, (z0 + z1) / 2]]) {
      box(w, h + 12, d, wallM, px, y - 6 + h / 2 + 3, pz, g); colY(px - w / 2, px + w / 2, pz - d / 2, pz + d / 2, y - 12, y + h + 3);
    }
    box(x1 - x0 + 0.6, 0.3, z1 - z0 + 0.6, ceilM, (x0 + x1) / 2, y + h, (z0 + z1) / 2, PRIS.roof, false);
  };
  const plat = (x, z, top, w, d, m, hh = 0.5) => { box(w, hh, d, m, x, top - hh / 2, z, g); platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top }); };
  const glowBlue = new THREE.MeshBasicMaterial({ color: '#2fb8ff' });
  const pad = (x, z, top, stage) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 18), glowBlue); m.position.set(x, top + 0.05, z); g.add(m); PRIS.pads2.push({ x, z, y: top, m, stage }); };

  // ===== 🌀 Salas dos Ventiladores (x 104..166, z 154..170)
  {
    const X0 = 104, X1 = 166, Z0 = 154, Z1 = 170;
    walls(X0, X1, Z0, Z1, Y, 10, emis('#c8d0da', '#2a2e34'), emis('#8a96a6', '#202428'));
    box(X1 - X0, 0.4, Z1 - Z0, emis('#2a2c30', '#0a0a0c'), (X0 + X1) / 2, Y - 8, (Z0 + Z1) / 2, g, false); // fundo
    const metal = emis('#9aa3ad', '#2a2c30'), yel = emis('#ffd34a', '#3a3010');
    plat(X0 + 3, 162, Y, 6, 12, metal, 4);
    // blocos maiores e mais perto (dá para uma criança passar), subindo devagar até a porta da cozinha
    const P = []; for (let i = 0; i < 12; i++) P.push([111 + i * 4, i % 2 ? 163.2 : 160.8, Y + Math.min(3.0, 0.3 + i * 0.25), 3.2]);
    for (const [x, z, top, s] of P) { plat(x, z, top, s, s, yel, 0.4); box(s, 0.06, 0.12, '#222', x, top + 0.01, z, g, false); }
    plat(162.5, 162, Y + 3.0, 7, 14, metal, 4);
    pad(X0 + 2, 162, Y, 'fans'); pad(127, 160.8, Y + 1.3, 'fans'); pad(143, 160.8, Y + 2.3, 'fans');
    // ventiladores na parede norte: o vento empurra para o sul
    PRIS.fans = [];
    for (const [x, power] of [[121, 3], [135, 3.5], [149, 4]]) {
      const fg = new THREE.Group(); fg.position.set(x, Y + 3, Z0 + 0.6); g.add(fg);
      box(4, 4, 0.5, '#5a606b', 0, 0, -0.2, fg, false); const bl = new THREE.Group(); fg.add(bl);
      for (let k = 0; k < 4; k++) { const b = box(0.4, 1.8, 0.1, '#cfd5de', 0, 0.9, 0.1, bl, false); const piv = new THREE.Group(); piv.rotation.z = k * Math.PI / 2; piv.add(b); bl.add(piv); }
      const wind = []; for (let k = 0; k < 8; k++) { const w = box(0.06, 0.06, 1.4, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 }), rand(-1.6, 1.6), rand(-1.6, 1.6) - 1.5, 2, fg, false); wind.push(w); }
      PRIS.fans.push({ x, power, bl, wind, z0: Z0, z1: Z1 });
    }
    PRIS.fanIn = { x: X0 + 2.5, y: Y, z: 162 };
    PRIS.fanExit = { x: X1 - 1.2, z: 162, y: Y + 3 };
    PRIS.fanKillY = Y - 6;
    box(0.25, 3.4, 2.2, '#c0392b', X1 - 0.2, Y + 4.7, 162, g, false);
    { const s = addSign('COZINHA', X1 - 0.35, Y + 7.0, 162, -Math.PI / 2, 2.6, '#c0392b', '#fff', '🍳'); g.add(s); }
  }

  // ===== 🍳 A Grande Cozinha (x 70..100, z 152..172) com o Chef Panelão
  {
    const X0 = 70, X1 = 100, Z0 = 152, Z1 = 172, KY = Y + 6;
    box(X1 - X0, 0.4, Z1 - Z0, emis('#c8ccd2', '#303236'), (X0 + X1) / 2, KY - 0.2, (Z0 + Z1) / 2, g); platforms.push({ minX: X0, maxX: X1, minZ: Z0, maxZ: Z1, top: KY });
    walls(X0, X1, Z0, Z1, KY, 11, emis('#e8ecf0', '#3a3c40'), emis('#d8dce2', '#3a3c40'));
    box(X1 - X0, 0.5, 0.06, '#6ab0e0', (X0 + X1) / 2, KY + 2, Z0 + 0.25, g, false); box(X1 - X0, 0.5, 0.06, '#6ab0e0', (X0 + X1) / 2, KY + 2, Z1 - 0.25, g, false);
    // balcões, fogões, panelas, geladeira, pilares e mesas
    box(10, 1.0, 1.4, '#9aa3ad', 85, KY + 0.5, Z0 + 1.2, g); colY(80, 90, Z0, Z0 + 1.9, KY - 3, KY + 1.2);
    for (const px of [81, 84, 87]) { box(1.1, 0.1, 1.1, '#222', px, KY + 1.06, Z0 + 1.2, g, false); const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.45, 0.5, 14), mat('#c0392b')); pan.position.set(px, KY + 1.35, Z0 + 1.2); g.add(pan); }
    box(1.8, 3.2, 1.4, '#f4f6f8', X1 - 1.2, KY + 1.6, Z0 + 2, g); box(0.06, 1.6, 0.08, '#9aa3ad', X1 - 2.13, KY + 1.8, Z0 + 1.6, g, false); colY(X1 - 2.1, X1, Z0 + 1.3, Z0 + 2.7, KY - 3, KY + 4);
    for (const [px, pz] of [[78, 162], [92, 162]]) { box(1.4, 11, 1.4, '#e8ecf0', px, KY + 5.5, pz, g); box(1.42, 0.6, 1.42, '#6ab0e0', px, KY + 2, pz, g, false); colY(px - 0.7, px + 0.7, pz - 0.7, pz + 0.7, KY - 3, KY + 11); }
    for (const [px, pz] of [[75, 168], [95, 168]]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.12, 18), mat('#f4f6f8')); t.position.set(px, KY + 1.0, pz); g.add(t); box(0.15, 1.0, 0.15, '#9aa3ad', px, KY + 0.5, pz, g, false); colY(px - 1.2, px + 1.2, pz - 1.2, pz + 1.2, KY - 3, KY + 1.2);
      for (let k = 0; k < 4; k++) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.1, 12), mat('#ffb02a')); st.position.set(px + Math.cos(k * 1.57) * 2, KY + 0.6, pz + Math.sin(k * 1.57) * 2); g.add(st); } }
    for (const [px, pz] of [[73, 155], [74.5, 155.4]]) { const w = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), mat('#2f9a3a')); w.scale.set(1, 0.85, 1); w.position.set(px, KY + 0.5, pz); g.add(w); }
    { const s = addSign('COZINHA DO CHEF', 85, KY + 8.5, Z0 + 0.27, 0, 6, '#c0392b', '#fff', '🍳'); g.add(s); }
    for (let lx = X0 + 4; lx < X1; lx += 7) box(2, 0.12, 0.4, new THREE.MeshBasicMaterial({ color: '#ffffff' }), lx, KY + 10.8, 162, PRIS.roof, false);
    // Comida-Zooka na parede (pegar)
    box(2.4, 1.0, 0.2, '#2a2c30', X0 + 0.35, KY + 2.2, 160, g, false);
    const zk = new THREE.Group(); zk.position.set(X0 + 0.6, KY + 2.2, 160); g.add(zk);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.6, 12), mat('#3a6a3a')); tube.rotation.x = Math.PI / 2; zk.add(tube); box(0.2, 0.35, 0.2, '#222', 0, -0.25, 0.1, zk, false);
    { const s = addSign('COMIDA-ZOOKA', X0 + 0.3, KY + 3.6, 160, Math.PI / 2, 3.2, '#2a2c30', '#ffd34a', '➡️'); g.add(s); }
    PRIS.zookaRack = { g: zk, x: X0 + 1.5, z: 160 };
    // o Chef Panelão (chefão)
    const boss = new THREE.Group(); boss.position.set(85, KY + 5, 165); g.add(boss);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 1.7, 2.6, 20), emis('#9aa3ad', '#2a2e34')); boss.add(pot);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.15, 6, 24), mat('#cfd5de')); rim.rotation.x = Math.PI / 2; rim.position.y = 1.3; boss.add(rim);
    for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.12, 6, 12), mat('#555')); h.position.set(s * 2.2, 0.6, 0); h.rotation.y = Math.PI / 2; boss.add(h); }
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.2, 1.4, 16), mat('#ffffff')); hat.position.y = 2.1; boss.add(hat); const puff = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10), mat('#ffffff')); puff.scale.set(1, 0.6, 1); puff.position.y = 3.0; boss.add(puff);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), mat('#ffffff')); e.position.set(s * 0.7, 0.5, -1.75); boss.add(e); const pu = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), mat('#111')); pu.position.set(s * 0.7, 0.45, -2.12); boss.add(pu); const brow = box(0.7, 0.15, 0.1, '#222', s * 0.7, 1.0, -1.9, boss, false); brow.rotation.z = s * 0.35; }
    const bmouth = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), mat('#5a0010')); bmouth.scale.set(1.4, 0.5, 0.4); bmouth.position.set(0, -0.4, -1.8); boss.add(bmouth);
    const fryArm = new THREE.Group(); fryArm.position.set(-2.2, 0, -0.5); boss.add(fryArm); box(0.2, 0.2, 1.8, '#333', 0, 0, -0.9, fryArm, false); const fp = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.7, 0.15, 16), mat('#222')); fp.position.set(0, 0, -2.2); fryArm.add(fp);
    const egg = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 12), mat('#fff')); egg.position.set(0, 0.1, -2.2); fryArm.add(egg);
    PRIS.boss = { g: boss, arm: fryArm, hp: 15, max: 15, t: 0, shotT: 2, x: 85, z: 165, home: new THREE.Vector3(85, KY + 5, 165), hurt: 0 };
    PRIS.kitchen = { x0: X0, x1: X1, z0: Z0, z1: Z1, y: KY };
    PRIS.kitchenIn = { x: X1 - 2, y: KY, z: 158 };
    PRIS.foods = []; // comida voando (do jogador e do chefão)
  }
  mergeChildren(g);
}
// ---- Prisão, final: o telhado com o Robozão e o helicóptero da fuga ----
{
  const g = PRIS.g, RY = PRIS.kitchen.y + 14; // telhado bem alto
  const X0 = 104, X1 = 160, Z0 = 100, Z1 = 126;
  const colY = (minX, maxX, minZ, maxZ, y0, y1) => colliders.push({ minX, maxX, minZ, maxZ, minY: y0, maxY: y1 });
  const emis = (c, e = '#2a2a2a') => new THREE.MeshLambertMaterial({ color: c, emissive: e });
  // chão vermelho com o aviso pintado
  box(X1 - X0, 0.6, Z1 - Z0, emis('#d0503a', '#3a100a'), (X0 + X1) / 2, RY - 0.3, (Z0 + Z1) / 2, g); platforms.push({ minX: X0, maxX: X1, minZ: Z0, maxZ: Z1, top: RY });
  { const tx = canvasTex(512, 96, (c) => { c.fillStyle = '#ffd34a'; c.font = 'bold 64px sans-serif'; c.textAlign = 'center'; c.fillText('ATIRE NO GUARDA GIGANTE!', 256, 70); });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), new THREE.MeshBasicMaterial({ map: tx, transparent: true })); p.rotation.x = -Math.PI / 2; p.position.set(118, RY + 0.02, 120); g.add(p); }
  // muro baixo + alambrado em volta
  const fenceM = new THREE.MeshLambertMaterial({ color: '#9aa3ad', transparent: true, opacity: 0.35, depthWrite: false });
  for (const [w, d, px, pz] of [[X1 - X0, 0.2, (X0 + X1) / 2, Z0], [X1 - X0, 0.2, (X0 + X1) / 2, Z1], [0.2, Z1 - Z0, X0, (Z0 + Z1) / 2], [0.2, Z1 - Z0, X1, (Z0 + Z1) / 2]]) {
    box(w, 0.8, d, '#8a96a6', px, RY + 0.4, pz, g); box(w, 3, d * 0.3, fenceM, px, RY + 2.3, pz, g, false); colY(px - w / 2 - 0.2, px + w / 2 + 0.2, pz - d / 2 - 0.2, pz + d / 2 + 0.2, RY - 3, RY + 8);
  }
  for (let x = X0; x <= X1; x += 4) for (const pz of [Z0, Z1]) box(0.12, 3.6, 0.12, '#6a707b', x, RY + 1.8, pz, g, false);
  for (let z = Z0; z <= Z1; z += 4) for (const px of [X0, X1]) box(0.12, 3.6, 0.12, '#6a707b', px, RY + 1.8, z, g, false);
  // torres de vigia nos cantos
  for (const [px, pz] of [[X0 + 1.5, Z0 + 1.5], [X1 - 1.5, Z0 + 1.5], [X1 - 1.5, Z1 - 1.5]]) {
    box(1.6, 7, 1.6, '#9aa3ad', px, RY + 3.5, pz, g); box(2.6, 1.6, 2.6, '#8a96a6', px, RY + 7.8, pz, g); box(2.62, 0.6, 2.62, new THREE.MeshBasicMaterial({ color: '#fff7c0' }), px, RY + 7.9, pz, g, false);
    const r = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.0, 4), mat('#6a707b')); r.rotation.y = Math.PI / 4; r.position.set(px, RY + 9.1, pz); g.add(r); colY(px - 0.8, px + 0.8, pz - 0.8, pz + 0.8, RY - 3, RY + 9);
  }
  // casinha da escada (de onde o jogador sai) com porta de enrolar
  box(10, 4.5, 5, '#8a96a6', X0 + 6, RY + 2.25, Z1 - 3, g); box(3.4, 3, 0.1, '#cfd5de', X0 + 6, RY + 1.5, Z1 - 5.55, g, false);
  for (let y = 0.3; y < 3; y += 0.35) box(3.3, 0.06, 0.12, '#9aa3ad', X0 + 6, RY + y, Z1 - 5.6, g, false);
  box(10, 0.4, 0.4, '#3aa0ff', X0 + 6, RY + 3.4, Z1 - 5.55, g, false);
  colY(X0 + 1, X0 + 11, Z1 - 5.5, Z1 - 0.5, RY - 3, RY + 5);
  PRIS.roofIn = { x: X0 + 6, y: RY, z: Z1 - 7 };
  PRIS.roofAnim = { x: X0 + 13, z: Z1 - 4, y: RY };
  // o chefão final: o Guarda Grandão GIGANTE (o mesmo vilão do começo, bem maior), com lança-geleca nas mãos
  const { g: rb, head, legs, arms, siren, body } = makeCop(g, 148, RY, 110); body.scale.setScalar(3.0);
  for (const a of arms) { const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 10), mat('#2a2c30')); gun.rotation.x = Math.PI / 2; gun.position.set(0, -1.25, 0.3); a.add(gun); box(0.12, 0.12, 0.12, new THREE.MeshBasicMaterial({ color: '#7fff5a' }), 0, -1.25, 0.68, a, false); }
  PRIS.mech = { g: rb, head, legs, arms, siren, hp: 30, max: 30, x: 148, z: 110, t: 0, shotT: 2.5, home: new THREE.Vector3(148, RY, 110), dead: false };
  // barra de vida (em cima do Robozão)
  // helicóptero da fuga (aparece depois da vitória)
  const heli = new THREE.Group(); heli.visible = false; g.add(heli);
  const cab = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 12), mat('#2a62ff')); cab.scale.set(1, 0.9, 1.5); cab.position.y = 2; heli.add(cab);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.15, 4.5, 10), mat('#2a62ff')); tail.rotation.x = Math.PI / 2; tail.position.set(0, 2.3, 4); heli.add(tail);
  const rot = new THREE.Group(); rot.position.y = 3.8; heli.add(rot); box(9, 0.08, 0.4, '#222', 0, 0, 0, rot, false); box(0.4, 0.08, 9, '#222', 0, 0, 0, rot, false);
  for (const s of [-1, 1]) box(0.15, 0.15, 3.6, '#555', s * 1.1, 0.2, 0, heli, false);
  PRIS.escHeli = { g: heli, rot, x: 132, z: 113, y: RY, t: 0 };
  PRIS.roofArea = { x0: X0, x1: X1, z0: Z0, z1: Z1, y: RY };
}

// ===========================================================================
// 🎡 PARQUE COLORIDO: um mundo lá no alto (y 420). De dia é festa com brinquedos;
// à noite as luzes apagam e os Monstrinhos Coloridos saem para brincar de pegar.
// ===========================================================================
const PARK = { y: 420, on: false, arrived: false, phase: 'off', g: null, monsters: [], bulbs: [], boxes: [], slime: [], t: 0 };
{
  // Parque grande (de -78 a 78): montanha-russa, roda-gigante, carrossel, labirinto de plantas, circo, praça de comida e barracas de brincadeira
  const Y = PARK.y, g = new THREE.Group(); g.userData.noBatch = true; g.visible = false; scene.add(g); PARK.g = g;
  const E = 78; PARK.E = E;
  const colY = (minX, maxX, minZ, maxZ, y0 = Y - 3, y1 = Y + 12) => { const c = { minX, maxX, minZ, maxZ, minY: y0, maxY: y1 }; colliders.push(c); return c; };
  const L = (c, e = '#000') => new THREE.MeshLambertMaterial({ color: c, emissive: e });
  const S = (rad, m, x, y, z, p, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(rad, 16, 12), typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); p.add(o); return o; };
  const C = (r1, r2, h, m, x, y, z, p, seg = 16) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); p.add(o); return o; };
  PARK.S = S; PARK.C = C;
  const stat = () => { const s = new THREE.Group(); g.add(s); return s; }; // peças paradas: no fim viram poucas malhas
  const fc = ['#ff4a6a', '#ffd34a', '#3aa0ff', '#2fdf5b', '#b05aff', '#ff8a2a'];
  // céu próprio
  const skyDay = canvasTex(64, 256, (c) => { const gr = c.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#5aa8ff'); gr.addColorStop(0.55, '#bfe4ff'); gr.addColorStop(1, '#ffe8c8'); c.fillStyle = gr; c.fillRect(0, 0, 64, 256); });
  const skyNight = canvasTex(2048, 1024, (c) => { const gr = c.createLinearGradient(0, 0, 0, 1024); gr.addColorStop(0, '#07051a'); gr.addColorStop(0.6, '#1d1240'); gr.addColorStop(1, '#3a1a5a'); c.fillStyle = gr; c.fillRect(0, 0, 2048, 1024); for (let i = 0; i < 500; i++) { const x = (i * 797) % 2048, y = (i * 389) % 520, r = i % 11 ? 0.8 : 1.6; c.fillStyle = i % 7 ? '#ffffffcc' : '#fff6c0'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } c.fillStyle = '#fff6d0'; c.beginPath(); c.arc(1600, 200, 40, 0, 7); c.fill(); c.fillStyle = '#150e34'; c.beginPath(); c.arc(1620, 188, 36, 0, 7); c.fill(); });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(230, 24, 16), new THREE.MeshBasicMaterial({ map: skyDay, side: THREE.BackSide, fog: false })); dome.position.set(0, Y, 0); g.add(dome);
  PARK.dome = dome; PARK.skyDay = skyDay; PARK.skyNight = skyNight;
  // chão de grama e caminhos de lajotas coloridas
  const grass = canvasTex(128, 128, (c) => { c.fillStyle = '#5cc04a'; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 300; i++) { c.fillStyle = i % 2 ? '#52b040' : '#6ad058'; c.fillRect((i * 53) % 128, (i * 97) % 128, 3, 5); } });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.repeat.set(44, 44);
  const fl = new THREE.Mesh(new THREE.BoxGeometry(176, 1, 176), new THREE.MeshLambertMaterial({ map: grass })); fl.position.set(0, Y - 0.5, 0); fl.receiveShadow = true; g.add(fl);
  platforms.push({ minX: -88, maxX: 88, minZ: -88, maxZ: 88, top: Y });
  const tiles = canvasTex(64, 64, (c) => { const cols = ['#ff6a8a', '#ffd34a', '#6ad0ff', '#b98aff']; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.fillStyle = cols[(i + j) % 4]; c.fillRect(i * 16 + 1, j * 16 + 1, 14, 14); } });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
  const path = (x, z, w, d) => { const t = tiles.clone(); t.needsUpdate = true; t.repeat.set(w / 4, d / 4); const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), new THREE.MeshLambertMaterial({ map: t })); m.position.set(x, Y + 0.03, z); g.add(m); };
  path(0, 0, 5, 156); path(0, 0, 156, 5); path(0, 0, 20, 20); path(-38, 56, 64, 6); path(40, 14, 5, 24); path(54, -20, 5, 36); path(-30, -12, 5, 20); path(28, -12, 50, 5); path(-30, 14, 5, 22);
  // cerca e portão de entrada (ao sul)
  { const s = stat();
    for (const [w, d, px, pz] of [[2 * E, 0.4, 0, -E], [2 * E, 0.4, 0, E], [0.4, 2 * E, -E, 0], [0.4, 2 * E, E, 0]]) {
      box(w, 2.4, d, '#f4f0e6', px, Y + 1.2, pz, s); colY(px - w / 2 - 0.2, px + w / 2 + 0.2, pz - d / 2 - 0.2, pz + d / 2 + 0.2);
      const n = Math.floor(Math.max(w, d) / 4); for (let i = 0; i < n; i++) { const k = -Math.max(w, d) / 2 + 2 + i * 4; box(0.3, 3.4, 0.3, fc[i % 6], w > d ? k : px, Y + 1.7, w > d ? pz : k, s, false); }
    }
    for (const sx of [-6, 6]) { box(0.8, 8, 0.8, '#ffd34a', sx, Y + 4, E - 0.6, s); S(0.9, sx < 0 ? '#ff4fa0' : '#3aa0ff', sx, Y + 8.6, E - 0.6, s); }
    mergeChildren(s);
    const sg = addSign('PARQUE COLORIDO', 0, Y + 7, E - 0.4, Math.PI, 11, '#ff4fa0', '#fff', '🎡'); g.add(sg);
  }
  // árvores, arbustos e canteiros de flor
  { const s = stat();
    const tree = (x, z, k = 1) => { box(0.6 * k, 2.4 * k, 0.6 * k, '#7a4a24', x, Y + 1.2 * k, z, s); box(3 * k, 2.2 * k, 3 * k, '#3a9a3a', x, Y + 3.2 * k, z, s); box(2 * k, 1.4 * k, 2 * k, '#4ab84a', x, Y + 4.8 * k, z, s); colY(x - 0.4, x + 0.4, z - 0.4, z + 0.4); };
    for (const [x, z] of [[-72, 72], [-60, 70], [72, 72], [60, 70], [-72, -6], [-72, 10], [72, 6], [74, 24], [-12, 72], [12, 72], [-8, -74], [8, -74], [-74, -74], [30, 70], [70, 60], [-34, 70], [16, 24], [-12, 20], [12, -20], [-74, 50], [-56, 70], [34, -74]]) tree(x, z, 0.8 + ((x * 7 + z) % 5 + 5) % 5 * 0.08);
    for (const [x, z] of [[-9, 9], [9, 9], [-9, -9], [9, -9]]) { box(5, 0.5, 1.2, '#7a4a24', x, Y + 0.25, z, s); for (let i = 0; i < 6; i++) box(0.5, 0.5, 0.5, fc[i], x - 2 + i * 0.8, Y + 0.7, z, s, false); }
    for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; S(0.9, '#46a83a', Math.cos(a) * 13, Y + 0.6, Math.sin(a) * 13, s, 1, 0.7, 1); }
    mergeChildren(s);
  }
  // bandeirinhas sobre o caminho principal
  { const flags = new THREE.InstancedMesh(new THREE.ConeGeometry(0.35, 0.8, 3), new THREE.MeshBasicMaterial(), 300); const o = new THREE.Object3D(), col = new THREE.Color(); let n = 0;
    const s = stat();
    for (const zz of [14, 28, 42, 56, 66, -14, -28, -42, -56]) { box(10, 0.04, 0.04, '#333', 0, Y + 6, zz, s, false); for (const sx of [-5, 5]) box(0.2, 6.2, 0.2, '#cfd5de', sx, Y + 3.1, zz, s, false); for (let i = 0; i < 12 && n < 300; i++) { o.position.set(-4.6 + i * 0.84, Y + 5.6, zz); o.rotation.set(Math.PI, 0, 0); o.updateMatrix(); flags.setMatrixAt(n, o.matrix); flags.setColorAt(n++, col.set(fc[i % 6])); } }
    for (const xx of [14, 28, 42, 60, -14, -28, -44, -60]) { box(0.04, 0.04, 10, '#333', xx, Y + 6, 0, s, false); for (const sz of [-5, 5]) box(0.2, 6.2, 0.2, '#cfd5de', xx, Y + 3.1, sz, s, false); for (let i = 0; i < 12 && n < 300; i++) { o.position.set(xx, Y + 5.6, -4.6 + i * 0.84); o.rotation.set(Math.PI, Math.PI / 2, 0); o.updateMatrix(); flags.setMatrixAt(n, o.matrix); flags.setColorAt(n++, col.set(fc[(i + 2) % 6])); } }
    flags.count = n; g.add(flags); mergeChildren(s);
  }
  // ====== 🎠 carrossel
  { const cx = -30, cz = 24, cg = new THREE.Group(); cg.position.set(cx, Y, cz); g.add(cg);
    C(7.2, 7.4, 0.6, '#e8e0f0', 0, 0.3, 0, cg, 32); colY(cx - 0.8, cx + 0.8, cz - 0.8, cz + 0.8);
    const spin = new THREE.Group(); cg.add(spin); C(6.8, 6.8, 0.2, '#ff7ab0', 0, 0.7, 0, spin, 32); C(0.6, 0.6, 7, '#ffd34a', 0, 3.8, 0, spin);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.8, 2.6, 16), [L('#ff4a6a'), L('#ffffff')]); roof.position.y = 8.2; spin.add(roof);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, s = box(0.9, 0.9, 0.2, i % 2 ? '#ff4a6a' : '#ffffff', Math.cos(a) * 7.6, 6.7, Math.sin(a) * 7.6, spin, false); s.rotation.y = -a + Math.PI / 2; }
    const horses = []; const hc = ['#ffffff', '#ffd34a', '#b98aff', '#6ad0ff', '#ff9ac0', '#9aff8a', '#ffb05a', '#ffffff'];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, hg = new THREE.Group(); hg.position.set(Math.cos(a) * 5, 2.2, Math.sin(a) * 5); hg.rotation.y = -a; spin.add(hg);
      C(0.07, 0.07, 6, '#e8c040', 0, 1.5, 0, hg, 8); const body = new THREE.Group(); hg.add(body);
      box(0.7, 0.7, 1.7, hc[i], 0, 0, 0, body); box(0.5, 0.9, 0.5, hc[i], 0, 0.55, 0.8, body); box(0.45, 0.4, 0.7, hc[i], 0, 0.95, 1.1, body);
      box(0.12, 0.6, 0.5, fc[i % 6], 0, 0.95, 0.7, body, false); for (const lx of [-0.25, 0.25]) for (const lz of [-0.6, 0.6]) box(0.18, 0.8, 0.18, hc[i], lx, -0.7, lz, body, false);
      box(0.72, 0.12, 0.6, '#c0392b', 0, 0.4, -0.1, body, false); horses.push({ g: hg, body, a, ph: i * 0.8 }); }
    PARK.carousel = { x: cx, z: cz, spin, horses };
    { const s = addSign('CARROSSEL', 0, 10.4, 0, 0, 5, '#ff4a6a', '#fff', '🎠'); scene.remove(s); cg.add(s); PARK.carSign = s; }
  }
  // ====== 🎡 roda-gigante (bem grande)
  { const wx = 20, wz = -32, R = 13, H = 15.5, wg = new THREE.Group(); wg.position.set(wx, Y, wz); g.add(wg);
    for (const s of [-1, 1]) for (const k of [-1, 1]) { const leg = box(0.6, H + 1.2, 0.6, '#e8e8f0', k * 3.8, H / 2, s * 1.5, wg); leg.rotation.z = -k * 0.25; }
    colY(wx - 6, wx + 6, wz - 2.3, wz + 2.3, Y - 3, Y + 4);
    box(7, 0.5, 4, '#c0c6d0', 0, 0.25, 0, wg);
    const wheel = new THREE.Group(); wheel.position.set(0, H, 0); wg.add(wheel);
    for (const s of [-0.9, 0.9]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.2, 8, 56), mat('#ff4fa0')); rim.position.z = s; wheel.add(rim); const rim2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.13, 8, 40), mat('#ffd34a')); rim2.position.z = s; wheel.add(rim2); }
    for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2, sp = box(0.12, R, 0.12, i % 2 ? '#ffffff' : '#6ad0ff', Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0, wheel, false); sp.rotation.z = a - Math.PI / 2; }
    for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; S(0.16, new THREE.MeshBasicMaterial({ color: fc[i % 6] }), Math.cos(a) * R, Math.sin(a) * R, 1.05, wheel); } // luzinhas
    C(1.0, 1.0, 2.8, '#ffd34a', 0, 0, 0, wheel).rotation.x = Math.PI / 2;
    const cabs = []; const cc = ['#ff4a6a', '#ffd34a', '#3aa0ff', '#2fdf5b', '#b05aff', '#ff8a2a', '#19d8e8', '#ff7ab0', '#ffffff', '#9aff8a'];
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, piv = new THREE.Group(); piv.position.set(Math.cos(a) * R, Math.sin(a) * R, 0); wheel.add(piv); const cab = new THREE.Group(); piv.add(cab);
      box(2.2, 0.2, 2.0, cc[i], 0, -2.2, 0, cab); box(2.2, 1.0, 0.12, cc[i], 0, -1.7, 0.95, cab, false); box(2.2, 1.0, 0.12, cc[i], 0, -1.7, -0.95, cab, false);
      for (const s of [-1, 1]) box(0.08, 2.0, 0.08, '#cfd5de', s * 1.0, -1.0, 0, cab, false); box(2.4, 0.3, 2.2, cc[i], 0, 0.05, 0, cab, false);
      cabs.push({ piv, cab, a }); }
    PARK.wheel = { x: wx, z: wz, wheel, cabs, H, R, board: { x: wx, z: wz + 3.6 } };
    { const s = addSign('RODA-GIGANTE', wx, Y + 3.6, wz + 2.4, 0, 5, '#3aa0ff', '#fff', '🎡'); g.add(s); }
  }
  // ====== 🎢 montanha-russa (no canto noroeste)
  { const P = [[-24, 2.2, -22], [-40, 2.2, -22], [-56, 2.6, -23], [-68, 7, -30], [-74, 13, -42], [-70, 16, -54], [-60, 12, -64], [-46, 4.5, -70], [-32, 9, -70], [-20, 13, -64], [-14, 8, -52], [-14, 4, -40], [-17, 3, -29]];
    const curve = new THREE.CatmullRomCurve3(P.map(q => new THREE.Vector3(q[0], Y + q[1], q[2])), true, 'catmullrom', 0.5);
    const N = 360, up = new THREE.Vector3(0, 1, 0), L1 = [], L2 = [], pts = curve.getSpacedPoints(N);
    for (let i = 0; i < N; i++) { const t = curve.getTangentAt(i / N); const side = new THREE.Vector3().crossVectors(t, up).normalize().multiplyScalar(0.7); L1.push(pts[i].clone().add(side)); L2.push(pts[i].clone().sub(side)); }
    const railM = mat('#ff3a6a');
    for (const L of [L1, L2]) { const rc = new THREE.CatmullRomCurve3(L, true); g.add(new THREE.Mesh(new THREE.TubeGeometry(rc, 400, 0.13, 6, true), railM)); }
    const s = stat(); const o = new THREE.Object3D();
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.12, 0.3), mat('#8a5a32'), N); for (let i = 0; i < N; i++) { o.position.copy(pts[i]); o.position.y -= 0.1; o.lookAt(pts[(i + 1) % N].x, pts[(i + 1) % N].y - 0.1, pts[(i + 1) % N].z); o.updateMatrix(); ties.setMatrixAt(i, o.matrix); } g.add(ties);
    for (let i = 0; i < N; i += 9) { const q = pts[i]; if (q.y - Y > 1.5) { box(0.35, q.y - Y - 0.2, 0.35, '#e8e8f0', q.x, (q.y + Y) / 2 - 0.1, q.z, s, false); box(1.6, 0.2, 0.2, '#e8e8f0', q.x, q.y - 0.25, q.z, s, false); } }
    // estação
    box(22, 1.2, 4, '#c0c6d0', -34, Y + 0.6, -18.6, s); box(22, 0.15, 4.2, '#ffd34a', -34, Y + 1.25, -18.6, s, false); for (let k = 0; k < 4; k++) box(2, 0.3, 1, '#9aa3ad', -22 + 0, Y + 0.15 + k * 0.3, -16.2 - k * 0.0, s, false);
    for (const sx of [-44, -24]) box(0.4, 5, 0.4, '#3aa0ff', sx, Y + 2.5, -16.8, s); box(22, 0.4, 5, '#3aa0ff', -34, Y + 5, -18.6, s);
    mergeChildren(s);
    platforms.push({ minX: -45, maxX: -23, minZ: -20.6, maxZ: -16.6, top: Y + 1.2 });
    const st = addSign('MONTANHA-RUSSA', -34, Y + 6.2, -16.1, 0, 6, '#ff3a6a', '#fff', '🎢'); g.add(st);
    // carrinho (3 vagões)
    const cart = new THREE.Group(); g.add(cart); const cars = [];
    for (let k = 0; k < 3; k++) { const cg = new THREE.Group(); cart.add(cg); box(1.6, 0.8, 2.0, fc[k * 2], 0, 0.5, 0, cg); box(1.7, 0.2, 2.1, '#ffd34a', 0, 0.95, 0, cg, false); box(1.4, 0.7, 0.2, fc[k * 2], 0, 1.2, -0.9, cg, false); for (const sx of [-0.6, 0.6]) for (const sz of [-0.7, 0.7]) C(0.22, 0.22, 0.2, '#222', sx * 1.25, 0.15, sz, cg, 10).rotation.z = Math.PI / 2; cars.push(cg); }
    PARK.coaster = { curve, cart, cars, len: curve.getLength(), u0: 0.03, board: { x: -34, z: -16 } };
  }
  // ====== 🌿 labirinto de plantas (canto nordeste), igual para todos (sorteio com semente)
  { const X0 = 36, Z0 = -72, CELL = 3, NC = 12, s = stat(); let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const vis = Array.from({ length: NC }, () => Array(NC).fill(false)); const wallE = Array.from({ length: NC }, () => Array(NC).fill(true)), wallS = Array.from({ length: NC }, () => Array(NC).fill(true));
    const stack = [[6, 11]]; vis[6][11] = true;
    while (stack.length) { const [cx, cz] = stack[stack.length - 1]; const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => [cx + dx, cz + dz, dx, dz]).filter(([x, z]) => x >= 0 && z >= 0 && x < NC && z < NC && !vis[x][z]);
      if (!nb.length) { stack.pop(); continue; } const [nx, nz, dx, dz] = nb[Math.floor(rnd() * nb.length)];
      if (dx === 1) wallE[cx][cz] = false; else if (dx === -1) wallE[nx][nz] = false; else if (dz === 1) wallS[cx][cz] = false; else wallS[nx][nz] = false;
      vis[nx][nz] = true; stack.push([nx, nz]); }
    const hedge = (x, z, w, d) => { box(w, 3.2, d, '#2f8a34', x, Y + 1.6, z, s); box(w + 0.1, 0.3, d + 0.1, '#3fa844', x, Y + 3.3, z, s, false); colY(x - w / 2, x + w / 2, z - d / 2, z + d / 2, Y - 3, Y + 3.4); };
    for (let i = 0; i < NC; i++) { hedge(X0 + i * CELL + CELL / 2, Z0, CELL + 0.8, 0.8); if (i !== 6) hedge(X0 + i * CELL + CELL / 2, Z0 + NC * CELL, CELL + 0.8, 0.8); hedge(X0, Z0 + i * CELL + CELL / 2, 0.8, CELL + 0.8); hedge(X0 + NC * CELL, Z0 + i * CELL + CELL / 2, 0.8, CELL + 0.8); }
    for (let x = 0; x < NC; x++) for (let z = 0; z < NC; z++) { if (wallE[x][z] && x < NC - 1) hedge(X0 + (x + 1) * CELL, Z0 + z * CELL + CELL / 2, 0.8, CELL + 0.8); if (wallS[x][z] && z < NC - 1) hedge(X0 + x * CELL + CELL / 2, Z0 + (z + 1) * CELL, CELL + 0.8, 0.8); }
    for (const sx of [-1.6, 1.6]) { box(0.6, 4.2, 0.6, '#ffd34a', X0 + 6.5 * CELL + sx, Y + 2.1, Z0 + NC * CELL + 0.6, s); S(0.5, '#ff4fa0', X0 + 6.5 * CELL + sx, Y + 4.4, Z0 + NC * CELL + 0.6, s); }
    mergeChildren(s);
    const sg = addSign('LABIRINTO', X0 + 6.5 * CELL, Y + 5, Z0 + NC * CELL + 0.7, 0, 4, '#2f8a34', '#fff', '🌿'); g.add(sg);
    // baú do tesouro no meio
    const cx = X0 + 5.5 * CELL, cz = Z0 + 5.5 * CELL, chest = new THREE.Group(); chest.position.set(cx, Y, cz); g.add(chest);
    box(1.4, 0.8, 0.9, '#8a5a32', 0, 0.4, 0, chest); const lid = new THREE.Group(); lid.position.set(0, 0.8, -0.45); chest.add(lid); box(1.45, 0.35, 0.95, '#a06a3a', 0, 0.17, 0.45, lid); box(0.25, 0.3, 0.1, '#ffd34a', 0, 0.55, 0.47, chest, false);
    PARK.maze = { x0: X0, z0: Z0, size: NC * CELL, chest: { x: cx, z: cz, lid } };
  }
  // ====== 🎪 circo com palhaço e trapezistas
  { const cx = 44, cz = 42, R = 14, cg = new THREE.Group(); cg.position.set(cx, Y, cz); g.add(cg); const s = new THREE.Group(); cg.add(s);
    const N = 24; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a + Math.PI), Math.cos(a + Math.PI))) < 0.28) continue; // porta virada para o oeste
      const w = 2 * Math.PI * R / N + 0.15, x = Math.cos(a) * R, z = Math.sin(a) * R, seg = box(w, 6, 0.5, i % 2 ? '#e8303a' : '#ffffff', x, 3, z, s); seg.rotation.y = -a + Math.PI / 2;
      colliders.push({ minX: cx + x - 1.3, maxX: cx + x + 1.3, minZ: cz + z - 1.3, maxZ: cz + z + 1.3, minY: Y - 3, maxY: Y + 7 }); }
    const stripes = canvasTex(512, 64, (c) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#e8303a' : '#ffffff'; c.fillRect(i * 32, 0, 32, 64); } });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(R + 1, 10, 32, 1, true), new THREE.MeshLambertMaterial({ map: stripes, side: THREE.DoubleSide })); roof.position.y = 11; cg.add(roof);
    C(0.25, 0.25, 4, '#ffd34a', 0, 17, 0, cg, 8); const flag = box(1.6, 0.9, 0.05, '#ffd34a', 0.8, 18.5, 0, cg, false); PARK.circusFlag = flag;
    C(0.4, 0.4, 16, '#cfd5de', 0, 8, 0, cg, 10); // mastro do meio
    // picadeiro e arquibancada
    const flo = new THREE.Mesh(new THREE.CircleGeometry(R, 32), mat('#a8743e')); flo.rotation.x = -Math.PI / 2; flo.position.y = 0.04; s.add(flo);
    const ring = new THREE.Mesh(new THREE.CircleGeometry(6, 32), mat('#e8c98a')); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; s.add(ring);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(6, 0.35, 8, 40), mat('#e8303a')); rim.rotation.x = Math.PI / 2; rim.position.y = 0.3; s.add(rim);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 14; i++) { const a = 0.6 + i / 14 * (Math.PI * 2 - 1.2); const rr = 9 + r * 1.4, b = box(2.2, 0.6 + r * 0.7, 1.2, r % 2 ? '#3aa0ff' : '#ffd34a', Math.cos(a) * rr, 0.3 + r * 0.35, Math.sin(a) * rr, s, false); b.rotation.y = -a + Math.PI / 2; }
    // torres do trapézio
    for (const sx of [-5, 5]) { box(0.4, 12, 0.4, '#cfd5de', sx, 6, 0, s); box(1.6, 0.2, 1.6, '#ffd34a', sx, 9, 0, s); }
    box(10.4, 0.15, 0.15, '#cfd5de', 0, 12, 0, s, false);
    mergeChildren(s);
    // trapezistas
    const traps = []; for (const sx of [-2.5, 2.5]) { const piv = new THREE.Group(); piv.position.set(sx, 12, 0); cg.add(piv); for (const k of [-0.5, 0.5]) box(0.04, 3.4, 0.04, '#ddd', 0, -1.7, k, piv, false); box(0.08, 0.08, 1.1, '#ff4fa0', 0, -3.4, 0, piv, false);
      const rig = makeRig({ skin: sx < 0 ? '#f0c39a' : '#8a5a3a', hair: 'longo', hairColor: sx < 0 ? '#ffd34a' : '#222', shirt: sx < 0 ? '#ff4fa0' : '#b05aff', pants: sx < 0 ? '#ff4fa0' : '#b05aff', expr: 'feliz' }); rig.group.position.set(0, -3.4 - 2.25, 0); piv.add(rig.group); rig.armL.rotation.x = rig.armR.rotation.x = Math.PI; traps.push({ piv, rig, ph: sx < 0 ? 0 : Math.PI }); }
    // palhaço
    const clown = makeRig({ skin: '#ffffff', hair: 'cacheado', hairColor: '#ff3a2a', shirt: '#ffd34a', pants: '#3aa0ff', expr: 'feliz', shirtPattern: 'listras', shirt2: '#ff4a6a' }); clown.group.position.set(0, 0, 2); cg.add(clown.group);
    S(0.16, '#ff2a2a', 0, 0.02, 0.4, clown.head); for (const sx of [-0.45, 0.45]) S(0.3, '#ff7a2a', sx, 0.25, 0, clown.head); box(0.5, 0.5, 0.5, '#2fdf5b', 0, 0.6, 0, clown.head, false);
    const balls = [0, 1, 2].map(i => S(0.18, fc[i * 2], 0, 0, 0, cg));
    PARK.circus = { x: cx, z: cz, R, traps, clown, balls, door: { x: cx - R - 1, z: cz } };
    { const sg = addSign('CIRCO', cx - R - 0.6, Y + 7.4, cz, -Math.PI / 2, 5, '#e8303a', '#ffd34a', '🎪'); g.add(sg); }
  }
  // ====== 🍿 praça de comida (ao sudoeste)
  PARK.foods = [];
  { const s = stat();
    const FOODS = [['ALGODÃO-DOCE', '🍭', '#ff9ac0', 'Algodão-doce fofinho! 🍭'], ['PIPOCA', '🍿', '#ff4a4a', 'Pipoca quentinha! 🍿'], ['SORVETE', '🍦', '#6ad0ff', 'Sorvete geladinho! 🍦'], ['CACHORRO-QUENTE', '🌭', '#ffb020', 'Cachorro-quente gostoso! 🌭'], ['PIZZA', '🍕', '#e8303a', 'Pizza de queijo! 🍕'], ['ROSQUINHA', '🍩', '#b05aff', 'Rosquinha com granulado! 🍩'], ['REFRI', '🥤', '#2fdf5b', 'Refri geladinho! 🥤']];
    FOODS.forEach(([name, icon, c1, msg], i) => { const bx = -68 + i * 9, bz = 50.5;
      box(4.6, 1.2, 2.2, '#f4f0e6', bx, Y + 0.6, bz, s); box(4.8, 0.15, 2.4, c1, bx, Y + 1.25, bz, s, false);
      for (const sx of [-1, 1]) box(0.15, 2.6, 0.15, '#ffffff', bx + sx * 2.2, Y + 2.5, bz + 0.9, s, false);
      for (let k = 0; k < 7; k++) box(0.68, 0.2, 2.9, k % 2 ? c1 : '#ffffff', bx - 2.05 + k * 0.68, Y + 3.85, bz + 0.2, s, false);
      box(4.4, 2.6, 0.2, c1, bx, Y + 1.5, bz - 1.2, s, false);
      const sg = addSign(name, bx, Y + 4.6, bz + 1.25, 0, 3.8, c1, '#fff', icon); g.add(sg);
      colY(bx - 2.4, bx + 2.4, bz - 1.3, bz + 1.2); PARK.foods.push({ x: bx, z: bz + 2.4, icon, msg }); });
    // mesinhas com guarda-sol
    for (let i = 0; i < 6; i++) { const tx = -64 + i * 10, tz = 61; C(1, 1, 0.12, '#ffffff', tx, Y + 1, tz, s); C(0.08, 0.08, 1, '#9aa3ad', tx, Y + 0.5, tz, s, 8); C(0.06, 0.06, 3, '#9aa3ad', tx, Y + 1.5, tz, s, 8);
      const um = new THREE.Mesh(new THREE.ConeGeometry(1.8, 0.8, 8), mat(fc[i])); um.position.set(tx, Y + 3.2, tz); s.add(um); for (const a of [0, 1.6, 3.2, 4.8]) box(0.5, 0.5, 0.5, '#e8e0f0', tx + Math.cos(a) * 1.5, Y + 0.25, tz + Math.sin(a) * 1.5, s, false); colY(tx - 1, tx + 1, tz - 1, tz + 1); }
    mergeChildren(s);
  }
  // ====== 🎯 barracas de brincadeira (ao lado da roda-gigante)
  PARK.games = [];
  { const s = stat();
    const GAMES = [['TIRO AO ALVO', '🎯', '#e8303a'], ['ARGOLAS', '⭕', '#3aa0ff'], ['PESCARIA', '🦆', '#2fdf5b'], ['DERRUBA LATAS', '🥫', '#ff8a2a']];
    PARK.ducks = [];
    GAMES.forEach(([name, icon, c1], i) => { const bx = 34 + i * 9, bz = -11;
      box(5, 1.1, 1.6, '#f4f0e6', bx, Y + 0.55, bz, s); box(5.2, 0.15, 1.8, c1, bx, Y + 1.15, bz, s, false);
      box(5, 3.6, 0.2, '#fff6e0', bx, Y + 1.8, bz - 2.6, s, false); for (const sx of [-1, 1]) { box(0.2, 3.8, 3, c1, bx + sx * 2.5, Y + 1.9, bz - 1.2, s, false); box(0.15, 3.2, 0.15, '#ffffff', bx + sx * 2.4, Y + 2.6, bz + 0.7, s, false); }
      for (let k = 0; k < 7; k++) box(0.74, 0.2, 3.6, k % 2 ? c1 : '#ffffff', bx - 2.2 + k * 0.74, Y + 4.2, bz - 0.9, s, false);
      // prêmios pendurados (bichinhos de pelúcia)
      for (let k = 0; k < 5; k++) { box(0.5, 0.55, 0.4, fc[(k + i) % 6], bx - 1.8 + k * 0.9, Y + 3.3, bz - 2.3, s, false); box(0.3, 0.25, 0.3, fc[(k + i + 1) % 6], bx - 1.8 + k * 0.9, Y + 3.7, bz - 2.3, s, false); }
      if (i === 0) for (let k = 0; k < 3; k++) { const t = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), mat(k % 2 ? '#ffffff' : '#e8303a')); t.position.set(bx - 1.5 + k * 1.5, Y + 2.1, bz - 2.48); s.add(t); const t2 = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), mat('#e8303a')); t2.position.set(bx - 1.5 + k * 1.5, Y + 2.1, bz - 2.47); s.add(t2); }
      if (i === 1) for (let k = 0; k < 9; k++) { C(0.08, 0.1, 0.5, '#5ab8a0', bx - 1.6 + (k % 3) * 0.6, Y + 1.5, bz - 0.4 - Math.floor(k / 3) * 0.4, s, 8); }
      if (i === 3) for (let r = 0; r < 3; r++) for (let k = 0; k < 3 - r; k++) C(0.2, 0.2, 0.45, ['#c0392b', '#ffd34a', '#3aa0ff'][r], bx - 0.4 + k * 0.42 + r * 0.21, Y + 1.45 + r * 0.46, bz - 0.4, s, 10);
      if (i === 2) { C(1.8, 1.8, 0.5, '#3aa0ff', bx, Y + 1.0, bz - 0.9, s, 24); for (let k = 0; k < 5; k++) { const d = new THREE.Group(); g.add(d); box(0.35, 0.3, 0.45, '#ffd34a', 0, 0.15, 0, d); box(0.22, 0.22, 0.22, '#ffd34a', 0, 0.4, 0.15, d); box(0.1, 0.06, 0.16, '#ff8a2a', 0, 0.4, 0.32, d, false); PARK.ducks.push({ d, a: k / 5 * Math.PI * 2, x: bx, z: bz - 0.9, y: Y + 1.25 }); } }
      const sg = addSign(name, bx, Y + 5, bz + 0.85, 0, 4.4, c1, '#fff', icon); g.add(sg);
      colY(bx - 2.6, bx + 2.6, bz - 2.8, bz + 0.8); PARK.games.push({ x: bx, z: bz + 1.8, name, icon }); });
    mergeChildren(s);
  }
  // 🟣 piscina de bolinhas
  { const px = -60, pz = 24, W = 12;
    const s = stat(); for (const [w, d, x, z] of [[W, 0.4, 0, -W / 2], [W, 0.4, 0, W / 2], [0.4, W, -W / 2, 0], [0.4, W, W / 2, 0]]) box(w, 0.9, d, '#2a62ff', px + x, Y + 0.45, pz + z, s); mergeChildren(s);
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshLambertMaterial(), 380); const o = new THREE.Object3D(), col = new THREE.Color();
    for (let i = 0; i < 380; i++) { o.position.set(px - W / 2 + 0.5 + ((i * 37) % 110) / 10, Y + 0.25 + (i % 3) * 0.28, pz - W / 2 + 0.5 + ((i * 61) % 110) / 10); o.updateMatrix(); balls.setMatrixAt(i, o.matrix); balls.setColorAt(i, col.set(fc[i % 6])); }
    g.add(balls); PARK.pit = { x: px, z: pz, h: W / 2 - 0.3 };
    { const sg = addSign('PISCINA DE BOLINHAS', px, Y + 2.6, pz + W / 2 + 0.25, Math.PI, 6, '#b05aff', '#fff', '🟣'); g.add(sg); }
  }
  // postes de luz (apagam à noite)
  PARK.lampM = new THREE.MeshLambertMaterial({ color: '#fff6c0', emissive: '#fff0a0' });
  { const s = stat(); const spots = []; for (let k = 16; k < 76; k += 14) for (const sd of [-1, 1]) { spots.push([sd * 4, k], [sd * 4, -k], [k, sd * 4], [-k, sd * 4]); }
    for (const [lx, lz] of spots) { C(0.12, 0.16, 4.2, '#3a3f46', lx, Y + 2.1, lz, s, 8); colY(lx - 0.2, lx + 0.2, lz - 0.2, lz + 0.2); }
    mergeChildren(s); for (const [lx, lz] of spots) S(0.4, PARK.lampM, lx, Y + 4.4, lz, g); }
  // ⚡ gerador no meio do parque
  { const gg = new THREE.Group(); gg.position.set(0, Y, 0); g.add(gg);
    box(4, 3, 3, '#5a606b', 0, 1.5, 0, gg); box(4.2, 0.3, 3.2, '#ffd21a', 0, 3.1, 0, gg, false); box(0.2, 1.2, 0.2, '#3a3f46', 1.4, 3.8, 0.6, gg, false);
    for (let i = 0; i < 8; i++) box(0.5, 0.25, 0.06, i % 2 ? '#ffd21a' : '#151515', -1.75 + i * 0.5, 0.3, 1.53, gg, false);
    const sockets = []; for (let i = 0; i < 6; i++) { const sx = -1.25 + (i % 3) * 1.25, sy = 2.2 - Math.floor(i / 3) * 0.9; box(0.7, 0.7, 0.1, '#2a2c30', sx, sy, 1.52, gg, false); const b = S(0.26, new THREE.MeshBasicMaterial({ color: '#4a4a3a' }), sx, sy, 1.62, gg); sockets.push(b); }
    const s = addSign('GERADOR', 0, 4.4, 1.6, 0, 3, '#2a2c30', '#ffd21a', '⚡'); scene.remove(s); gg.add(s);
    colY(-2.1, 2.1, -1.6, 1.6); PARK.gen = { x: 0, z: 0, sockets };
  }
  // 📦 caixas para se esconder
  const boxM = new THREE.MeshLambertMaterial({ map: canvasTex(64, 64, (c) => { c.fillStyle = '#c8975a'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#a87a42'; c.fillRect(0, 28, 64, 8); c.fillStyle = '#e8c890'; c.fillRect(4, 4, 18, 10); c.strokeStyle = '#7a5428'; c.lineWidth = 2; c.strokeRect(1, 1, 62, 62); }) });
  for (const [bx, bz] of [[-10, 12], [10, -8], [-12, -10], [10, 14], [-44, 6], [30, 6], [-62, -8], [62, 10], [-20, 40], [20, 62], [-48, 68], [56, 66], [-70, 40], [70, -24], [-6, -42], [8, -62], [-40, -48], [26, -54], [66, -30], [-26, -6], [16, 36], [-6, 66]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.7, 1.9), boxM); b.position.set(bx, Y + 0.85, bz); b.rotation.y = (bx * 7 % 5) * 0.2; g.add(b);
    const fl1 = box(1.9, 0.06, 0.9, '#b8874a', bx, Y + 1.75, bz - 0.5, g, false); fl1.rotation.x = -0.5;
    PARK.boxes.push({ x: bx, z: bz, m: b, col: colY(bx - 0.9, bx + 0.9, bz - 0.9, bz + 0.9) });
  }
  // 💡 lugares das lâmpadas (trocam a cada noite)
  PARK.bulbSpots = [[-70, -10], [-56, 40], [70, 20], [12, -70], [-20, -72], [68, -6], [-72, 66], [14, 74], [-44, -44], [53, -53], [0, -74], [-14, 30], [44, 42], [-62, 30], [70, 50], [-34, -60]];
  for (let i = 0; i < 6; i++) { const bg = new THREE.Group(); g.add(bg); S(0.38, new THREE.MeshBasicMaterial({ color: '#fff36a' }), 0, 0.55, 0, bg); C(0.18, 0.18, 0.3, '#9aa3ad', 0, 0.18, 0, bg, 8); const halo = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff36a', transparent: true, opacity: 0.22, depthWrite: false })); halo.position.y = 0.55; bg.add(halo); PARK.bulbs.push({ g: bg, on: false, x: 0, z: 0 }); }
  // portal de volta para a Vila (na entrada)
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.15, 8, 28), new THREE.MeshBasicMaterial({ color: '#ff7ad9' })); ring.position.set(0, Y + 1.6, E - 2.5); g.add(ring);
    const disk = new THREE.Mesh(new THREE.CircleGeometry(1.0, 28), new THREE.MeshBasicMaterial({ map: PRIS.swirlTex, transparent: true, side: THREE.DoubleSide })); disk.position.copy(ring.position); g.add(disk);
    const s = addSign('VOLTAR PARA A VILA', 0, Y + 3.4, E - 2.7, Math.PI, 3.6, '#b05aff', '#fff', '🌀'); g.add(s);
    PARK.back = { x: 0, z: E - 2.5, disk }; }
  PARK.spawn = { x: 0, z: E - 9 };
}

// 🔥 Noite 2: o incêndio — fogos, armários vermelhos com extintores e o extintor na mão
{
  const g = PARK.g, Y = PARK.y; PARK.fires = []; PARK.cabs = [];
  PARK.fireSpots = [[-62, 52.5], [-44, 52.5], [-26, 52.5], [34, -8.5], [52, -8.5], [-30, 15], [20, -27.5], [29, 42], [-34, -15.5], [-60, 17], [54, -34], [-14, 34], [10, 62]];
  const flameM = [new THREE.MeshBasicMaterial({ color: '#ff5a1a', transparent: true, opacity: 0.9 }), new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true, opacity: 0.9 }), new THREE.MeshBasicMaterial({ color: '#fff27a', transparent: true, opacity: 0.85 })];
  for (let i = 0; i < 6; i++) {
    const fg = new THREE.Group(); fg.visible = false; g.add(fg); const flames = [];
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, r = k ? 0.7 : 0; const f = new THREE.Mesh(new THREE.ConeGeometry(0.45 - (k % 3) * 0.08, 1.8, 7), flameM[k % 3]); f.position.set(Math.cos(a) * r, 0.9, Math.sin(a) * r); fg.add(f); flames.push({ m: f, ph: k * 1.3, s: k ? 0.8 : 1.3 }); }
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1.8, 16), new THREE.MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0.35, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.05; fg.add(glow);
    const smoke = []; for (let k = 0; k < 4; k++) { const sm = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: '#4a4a50', transparent: true, opacity: 0.4, depthWrite: false })); fg.add(sm); smoke.push(sm); }
    PARK.fires.push({ g: fg, flames, smoke, glow, x: 0, z: 0, hp: 0 });
  }
  // armários vermelhos com extintor
  for (const [cx, cz, ry] of [[5, -3.5, 0], [-46, 10, Math.PI / 2], [46, 16, -Math.PI / 2], [-8, 66, Math.PI], [-20, -30, Math.PI / 2], [30, -40, -Math.PI / 2]]) {
    const cg = new THREE.Group(); cg.position.set(cx, Y, cz); cg.rotation.y = ry; g.add(cg);
    box(1.3, 2.2, 0.7, '#d0201a', 0, 1.1, 0, cg); box(1.1, 1.6, 0.06, '#f4f6f8', 0, 1.3, 0.36, cg, false);
    const ex = new THREE.Group(); ex.position.set(0, 0.7, 0.42); cg.add(ex);
    PARK.C(0.22, 0.22, 0.9, '#e0201a', 0, 0.45, 0, ex, 12); PARK.C(0.1, 0.1, 0.2, '#222', 0, 1.0, 0, ex, 8); box(0.35, 0.06, 0.06, '#222', 0.15, 1.08, 0, ex, false);
    const s = addSign('EXTINTOR', 0, 2.55, 0.36, 0, 1.7, '#d0201a', '#fff', '🧯'); scene.remove(s); cg.add(s);
    colliders.push({ minX: cx - 0.8, maxX: cx + 0.8, minZ: cz - 0.8, maxZ: cz + 0.8, minY: Y - 3, maxY: Y + 4 });
    PARK.cabs.push({ x: cx, z: cz });
  }
  // extintor na mão
  const hand = new THREE.Group(); hand.visible = false; PARK.C(0.2, 0.2, 0.8, '#e0201a', 0, -0.9, 0.15, hand, 12); PARK.C(0.08, 0.08, 0.18, '#222', 0, -0.42, 0.15, hand, 8); const hose = box(0.08, 0.08, 0.55, '#222', 0, -0.4, 0.45, hand, false); hose.rotation.x = 0.3;
  PARK.extHand = hand;
  // espuma do extintor (bolinhas brancas que voam até o fogo)
  PARK.foam = []; for (let i = 0; i < 24; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 })); f.visible = false; g.add(f); PARK.foam.push({ m: f, life: 0, v: new THREE.Vector3() }); }
}
// os Monstrinhos Coloridos (desenhados pela gente, aprovados pelo Gabi)
function parkEye(p, x, y, z, s, iris) {
  const S = PARK.S; S(s, '#ffffff', x, y, z, p); S(s * 0.55, iris, x, y, z + s * 0.86, p, 1, 1, 0.35); S(s * 0.3, '#111111', x, y, z + s * 1.0, p, 1, 1, 0.3); S(s * 0.11, '#ffffff', x + s * 0.15, y + s * 0.15, z + s * 1.08, p);
}
function makeMonster(kind) {
  const S = PARK.S, C = PARK.C, g = new THREE.Group(), body = new THREE.Group(); g.add(body); const parts = {};
  const L = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || '#000' });
  if (kind === 'rubi') {
    S(1.7, '#e8303a', 0, 2.0, 0, body, 1, 0.95, 0.9);
    parts.ant = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * 0.5, 3.4, 0); body.add(a); C(0.07, 0.07, 1.4, '#b01e28', 0, 0.6, 0, a, 6).rotation.z = -s * 0.35; S(0.26, L('#fff07a', '#a08a10'), -s * 0.25, 1.25, 0, a); return a; });
    parkEye(body, -0.6, 2.75, 1.1, 0.5, '#ff9a2a'); parkEye(body, 0.6, 2.75, 1.1, 0.5, '#ff9a2a');
    S(0.75, '#4a0a14', 0, 1.55, 1.2, body, 1.4, 0.7, 0.4); box(0.4, 0.5, 0.15, '#ffffff', 0.2, 1.85, 1.45, body, false);
    parts.feet = [-1, 1].map(s => box(0.65, 0.5, 0.9, '#b01e28', s * 0.7, 0.25, 0.2, body)); for (const s of [-1, 1]) S(0.4, '#e8303a', s * 1.75, 1.7, 0.2, body, 0.8, 1.2, 0.8);
  } else if (kind === 'mola') {
    box(1.8, 1.8, 1.4, '#ffd21a', 0, 1.3, 0, body); parts.feet = [-1, 1].map(s => box(0.5, 0.6, 0.6, '#d8a800', s * 0.55, 0.15, 0, body));
    const neck = new THREE.Group(); neck.position.y = 2.3; body.add(neck); parts.neck = neck;
    for (let k = 0; k < 10; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.08, 6, 14), mat('#9aa3ad')); t.rotation.x = Math.PI / 2; t.position.set(0, 0.1 + k * 0.22, 0); neck.add(t); }
    const head = new THREE.Group(); head.position.y = 2.7; neck.add(head); parts.head = head;
    box(1.6, 1.3, 1.3, '#ffd21a', 0, 0.5, 0, head); parkEye(head, 0, 0.6, 0.5, 0.55, '#2a62ff'); box(0.9, 0.22, 0.1, '#4a3000', 0, 0.05, 0.66, head, false); for (let i = 0; i < 3; i++) box(0.2, 0.14, 0.06, '#fff', -0.3 + i * 0.3, 0.1, 0.73, head, false);
    for (const s of [-1, 1]) { const a = box(0.35, 1.3, 0.35, '#ffd21a', s * 1.1, 1.3, 0, body); a.rotation.z = s * 0.35; }
  } else if (kind === 'glub') {
    S(1.9, L('#7fe02a', '#1a3a00'), 0, 1.0, 0, body, 1.2, 0.65, 1);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; S(0.5, '#6ac81a', Math.cos(a) * 2.0, 0.25, Math.sin(a) * 1.6, body, 1.2, 0.5, 1.2); }
    for (let i = 0; i < 4; i++) S(0.22, '#a6ff5a', -1.0 + i * 0.6, 1.55 + (i % 2) * 0.25, 0.7, body);
    parkEye(body, -0.7, 1.65, 1.5, 0.42, '#c0392b'); parkEye(body, 0.55, 1.9, 1.45, 0.55, '#c0392b'); parkEye(body, 0, 2.25, 1.1, 0.28, '#c0392b');
    S(0.5, '#2a5a00', 0, 0.95, 1.85, body, 1.6, 0.5, 0.3); S(0.18, '#ff7ab0', 0.2, 0.8, 2.0, body, 1.2, 0.6, 0.6);
  } else if (kind === 'tinta') {
    S(1.35, '#ff3fa8', 0, 3.0, 0, body, 1, 1.15, 1); parkEye(body, 0, 3.15, 0.75, 0.75, '#7a2ac8');
    box(0.9, 0.16, 0.1, '#a01060', 0, 4.05, 0.95, body, false).rotation.z = 0.1; S(0.25, '#5a0a30', 0, 2.1, 1.15, body, 1.6, 0.6, 0.4);
    parts.tent = [];
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3, tg = new THREE.Group(); tg.position.set(Math.cos(a) * 0.95, 2.1, Math.sin(a) * 0.95); tg.rotation.set(Math.sin(a) * 0.85, 0, -Math.cos(a) * 0.85); body.add(tg); parts.tent.push(tg);
      for (let k = 0; k < 5; k++) S(0.3 - k * 0.04, k % 2 ? '#ff7ac4' : '#ff3fa8', 0, -k * 0.38, 0, tg); }
  } else if (kind === 'faisca') {
    const CY = L('#19d8e8', '#055a62'); const inner = new THREE.Group(); inner.rotation.y = -Math.PI / 2; body.add(inner); // de lado: a cabeça fica para a frente (+z)
    box(2.6, 1.1, 1.3, CY, 0, 1.6, 0, inner);
    parts.legs = []; for (const sx of [-0.95, 0.95]) for (const sz of [-0.45, 0.45]) { const lg = new THREE.Group(); lg.position.set(sx, 1.2, sz); inner.add(lg); box(0.38, 1.2, 0.38, CY, 0, -0.6, 0, lg); box(0.5, 0.2, 0.55, '#0aa0ae', 0.08, -1.12, 0, lg, false); parts.legs.push(lg); }
    const hd = new THREE.Group(); hd.position.set(1.6, 2.3, 0); inner.add(hd); box(1.3, 1.1, 1.2, CY, 0, 0, 0, hd);
    for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 4), L('#ffe23a', '#7a6a00')); ear.position.set(-0.1, 0.85, s * 0.35); ear.rotation.x = s * 0.4; hd.add(ear); }
    const eg = new THREE.Group(); eg.rotation.y = Math.PI / 2; eg.position.set(0.62, 0.15, 0); hd.add(eg); parkEye(eg, -0.3, 0, 0, 0.3, '#ff3a2a'); parkEye(eg, 0.3, 0, 0, 0.3, '#ff3a2a');
    box(0.1, 0.25, 0.8, '#033a40', 0.66, -0.3, 0, hd, false); for (let i = 0; i < 4; i++) box(0.06, 0.12, 0.12, '#fff', 0.72, -0.22, -0.27 + i * 0.18, hd, false);
    for (let k = 0; k < 6; k++) { const t = C(0.08, 0.08, 0.45, '#0aa0ae', -1.35 - k * 0.18, 1.9 + Math.sin(k) * 0.25 + k * 0.1, 0, inner, 6); t.rotation.z = 1.2; }
    box(0.35, 0.3, 0.25, '#ffe23a', -2.45, 2.5, 0, inner, false);
  }
  return { g, body, parts };
}
// quem é quem: velocidade andando / correndo atrás, quanto enxerga ou ouve, tamanho para pegar
const MONSTERS = [
  { kind: 'rubi', name: 'Rubi', icon: '🔴', walk: 2.2, run: 4.2, see: 6, hear: 14, catchR: 1.8, scale: 0.8 },
  { kind: 'mola', name: 'Mola', icon: '🟡', walk: 2.0, run: 3.6, see: 22, hear: 0, catchR: 1.6, scale: 0.85 },
  { kind: 'glub', name: 'Glub', icon: '🟢', walk: 1.6, run: 2.8, see: 10, hear: 0, catchR: 2.3, scale: 0.8 },
  { kind: 'tinta', name: 'Tinta', icon: '🩷', walk: 2.4, run: 4.4, see: 11, hear: 0, catchR: 1.7, scale: 0.8 },
  { kind: 'faisca', name: 'Faísca', icon: '🩵', walk: 4.5, run: 7.0, see: 10, hear: 0, catchR: 1.7, scale: 0.8 },
];
PARK.homes = [[-50, -10], [50, 14], [-10, -50], [24, 54], [0, -26]];
for (let i = 0; i < MONSTERS.length; i++) {
  const d = MONSTERS[i], m = makeMonster(d.kind); m.g.scale.setScalar(d.scale); m.g.visible = false; PARK.g.add(m.g);
  PARK.monsters.push(Object.assign({}, d, m, { pos: new THREE.Vector3(), home: PARK.homes[i], target: null, chase: false, chaseT: 0, rest: 0, heading: 0, t: Math.random() * 10, slimeT: 0, warpT: 12 }));
}
// slime do Glub (poças que deixam devagar)
for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(1.3, 14), new THREE.MeshBasicMaterial({ color: '#8aff3a', transparent: true, opacity: 0.55, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; PARK.g.add(m); PARK.slime.push({ m, life: 0 }); }

// entrada na Vila: portão colorido na ponta oeste da praia, com uma rodinha-gigante girando
{
  const gx = -136, gz = 146, gg = new THREE.Group(); gg.userData.noBatch = true; scene.add(gg);
  for (const sx of [-4, 4]) { box(0.9, 6.5, 0.9, sx < 0 ? '#ff4fa0' : '#3aa0ff', gx + sx, 3.25, gz, gg); colliders.push({ minX: gx + sx - 0.5, maxX: gx + sx + 0.5, minZ: gz - 0.5, maxZ: gz + 0.5 }); S0(gg, gx + sx, 6.9, gz, sx < 0 ? '#ffd34a' : '#2fdf5b'); }
  box(9.8, 1.4, 0.6, '#ffd34a', gx, 6.2, gz, gg, false);
  { const s = addSign('PARQUE COLORIDO', gx, 7.9, gz + 0.05, 0, 8, '#ff4fa0', '#fff', '🎡'); gg.add(s); const s2 = addSign('PARQUE COLORIDO', gx, 7.9, gz - 0.05, Math.PI, 8, '#ff4fa0', '#fff', '🎡'); gg.add(s2); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.18, 8, 28), new THREE.MeshBasicMaterial({ color: '#ff7ad9' })); ring.position.set(gx, 2.0, gz); gg.add(ring);
  const disk = new THREE.Mesh(new THREE.CircleGeometry(1.5, 28), new THREE.MeshBasicMaterial({ map: PRIS.swirlTex, transparent: true, side: THREE.DoubleSide })); disk.position.copy(ring.position); gg.add(disk);
  // rodinha-gigante de enfeite
  const wg = new THREE.Group(); wg.position.set(gx - 10, 0, gz + 1); gg.add(wg);
  for (const k of [-1, 1]) { const leg = box(0.35, 9, 0.35, '#e8e8f0', k * 2, 4.5, 0, wg, false); leg.rotation.z = -k * 0.22; }
  const wheel = new THREE.Group(); wheel.position.y = 8.6; wg.add(wheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(6, 0.14, 6, 36), mat('#ff4fa0')); wheel.add(rim);
  const cc = ['#ff4a6a', '#ffd34a', '#3aa0ff', '#2fdf5b', '#b05aff', '#ff8a2a'];
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const sp = box(0.1, 6, 0.1, '#ffffff', Math.cos(a) * 3, Math.sin(a) * 3, 0, wheel, false); sp.rotation.z = a - Math.PI / 2; box(1.1, 1.0, 1.0, cc[i], Math.cos(a) * 6, Math.sin(a) * 6 - 0.6, 0, wheel, false); }
  colliders.push({ minX: gx - 12.5, maxX: gx - 7.5, minZ: gz, maxZ: gz + 2 });
  PARK.portal = { x: gx, z: gz, disk, wheel };
  places.parque = { x: gx, z: gz - 5, label: 'Parque Colorido', icon: '🎡' };
}
function S0(p, x, y, z, c) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), mat(c)); o.position.set(x, y, z); p.add(o); return o; }

// peças paradas do lago e das estações também viram instâncias
batchStatic(scene.children.slice(lateStaticMark).filter(o => o.isMesh));
// ---------------------------------------------------------------------------
// (fim do trem)
// ---------------------------------------------------------------------------
const npcs = [];
const npcLooks = [
  { skin: '#8d5524', shirt: '#ff7a3a', pants: '#333', hair: 'curto', hairColor: '#111', job: 'cidadao' },
  { skin: '#f1c27d', shirt: '#b05aff', pants: '#2b3a55', hair: 'comprido', hairColor: '#e0b030', job: 'cidadao' },
  { skin: '#e0ac69', shirt: '#2fbf5b', pants: '#5a3a2a', hair: 'tranca', hairColor: '#3b2414', job: 'cidadao' },
  { skin: '#c68642', shirt: '#fff', pants: '#333', hair: 'curto', hairColor: '#111', job: 'cozinheiro' },
  { skin: '#ffdbac', shirt: '#1f3f8f', pants: '#14254f', hair: 'curto', hairColor: '#7a4a2a', job: 'policial' },
  { skin: '#8d5524', shirt: '#ff5a8a', pants: '#3a5a8a', hair: 'moicano', hairColor: '#222', job: 'cidadao' },
];
for (const look of npcLooks) {
  const rig = makeRig(look); scene.add(rig.group);
  const n = { rig, pos: new THREE.Vector3(rand(-18, 18), 0, rand(-18, 18)), target: new THREE.Vector3(), wait: rand(0, 3), heading: 0 };
  n.target.copy(n.pos);
  npcs.push(n);
}

// ---------------------------------------------------------------------------
// Kid NPCs — "amigos" que andam pela cidade, brincam e seguem o jogador
// (são personagens do jogo; não há pessoas reais nem chat)
// ---------------------------------------------------------------------------
const kids = [];
const SKIN_LIST = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5a3a1e'];
const SHIRT_LIST = ['#ff4a4a', '#ff9a3a', '#ffd34a', '#2fbf5b', '#3aa0ff', '#b05aff', '#ff7ad9', '#ffffff', '#1f3f8f', '#8a5a2b'];
const KID_NAMES = ['Lulu', 'Theo', 'Bia', 'Davi', 'Nina', 'Caio', 'Mel', 'Juca', 'Lara', 'Tomás'];
const RAIN_LINES = ['Tá chovendo! ☔', 'Vamos pular nas poças! 💦', 'Que chuva gostosa! 🌧️'];
const SNOW_LINES = ['Tá nevando! ❄️', 'Vamos fazer um boneco de neve! ⛄', 'Feliz Natal! 🎄', 'Achei um presente! 🎁'];
const KID_LINES = ['Oi! 👋', 'Vamos brincar? 😄', 'Me segue! 🏃', 'Que legal! ⭐', 'Corrida até a praça! 🏁', 'Olha eu pulando! 🦘', 'Você é meu amigo! 💛', 'Bora pro cinema? 🎬', 'Cuidado com os zumbis! 🧟', 'Hehe! 😆'];
const NIGHT_LINES = ['Aqui na praça é seguro! 🏮', 'Tô com medo dos zumbis! 😱', 'Fica aqui com a gente! 💛'];
function bubble(text) {
  const meas = document.createElement('canvas').getContext('2d');
  meas.font = 'bold 34px Trebuchet MS, sans-serif';
  const bw = Math.ceil(meas.measureText(text).width) + 48;
  const tex = canvasTex(bw, 80, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.strokeStyle = '#1d2b3a'; g.lineWidth = 5;
    g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 26); g.fill(); g.stroke();
    g.fillStyle = '#1d2b3a'; g.font = 'bold 34px Trebuchet MS, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(0.9 * bw / 80, 0.9, 1); s.renderOrder = 11;
  return s;
}
function kidSay(k, text) {
  if (k.bubble) { k.rig.group.remove(k.bubble); k.bubble.material.map.dispose(); }
  k.bubble = bubble(text); k.bubble.position.y = 4.4 / 0.82; k.rig.group.add(k.bubble);
  k.bubbleT = 3;
}
for (let i = 0; i < KID_NAMES.length; i++) {
  const look = {
    skin: SKIN_LIST[i % SKIN_LIST.length], shirt: SHIRT_LIST[i % SHIRT_LIST.length], pants: SHIRT_LIST[(i + 5) % SHIRT_LIST.length],
    hair: ['baguncado', 'arcoiris', 'tranca', 'espetado', 'ondulado', 'cacheado', 'coque', 'curto', 'comprido', 'moicano'][i % 10],
    hairColor: ['#111', '#3b2414', '#e0b030', '#d0502a', '#7a4a2a', '#111', '#b05aff', '#e0b030', '#3b2414', '#3aa0ff'][i % 10], job: 'cidadao',
    expr: ['feliz', 'sorriso', 'piscada', 'feliz', 'sapeca', 'surpreso', 'feliz', 'sorriso', 'feliz', 'piscada'][i % 10],
    shirtPattern: ['listras', 'liso', 'estrela', 'raio', 'coracao', 'bolinhas', 'liso', 'listras', 'estrela', 'liso'][i % 10],
    shirt2: ['#ffffff', '#ffffff', '#ffd34a', '#ffd34a', '#ff4a4a', '#ffffff', '#ffffff', '#333333', '#ffffff', '#ffffff'][i % 10],
    accessory: ['nenhum', 'cowboy', 'laco', 'bone', 'orelhas', 'fones', 'tiara', 'gorro', 'colar', 'palha'][i % 10],
    shirtStyle: ['moletom', 'camiseta', 'cropped', 'camiseta', 'moletom', 'regata', 'camiseta', 'moletom', 'camiseta', 'regata'][i % 10],
    pantsStyle: ['calca', 'calca', 'saia', 'shorts', 'calca', 'shorts', 'saia', 'calca', 'calca', 'shorts'][i % 10],
    glasses: ['escuros', 'nenhum', 'coracao', 'nenhum', 'nenhum', 'redondos', 'nenhum', 'nerd', 'nenhum', 'estrela'][i % 10],
    glassesColor: ['#ff4a4a', '#ff4a4a', '#ff7ad9', '#2fbf5b', '#ffd34a', '#3aa0ff', '#b05aff', '#333333', '#ff4a4a', '#ffd34a'][i % 10],
    shoeStyle: ['tenis', 'bota', 'tenis', 'luz', 'chinelo', 'tenis', 'patins', 'tenis', 'bota', 'luz'][i % 10],
    accColor: ['#ff4a4a', '#ff4a4a', '#ff7ad9', '#2fbf5b', '#ffd34a', '#3aa0ff', '#b05aff', '#ff4a4a', '#ff4a4a', '#ffd34a'][i % 10],
    shoes: ['#ffffff', '#ff4a4a', '#ffffff', '#333333', '#ff7ad9', '#ffffff', '#ffffff', '#3aa0ff', '#ffffff', '#ffd34a'][i % 10],
  };
  look.back = ['nenhum', 'nenhum', 'capa', 'asas', 'mochila', 'nenhum', 'anjo', 'mochila', 'nenhum', 'capa'][i % 10];
  const rig = makeRig(look); dressBack(rig, look); rig.group.scale.multiplyScalar(0.82); scene.add(rig.group);
  const tag = textSprite(KID_NAMES[i], '#bfe6ff'); tag.position.y = 3.4 / 0.82; rig.group.add(tag); nearTags.push(tag);
  const placeList = Object.values(places);
  const start = placeList[i % placeList.length];
  const k = { name: KID_NAMES[i], rig, pos: new THREE.Vector3(start.x + rand(-3, 3), 0, start.z + rand(-3, 3)), vy: 0, heading: 0,
    target: new THREE.Vector3(), wait: rand(0, 2), follow: 0, bubble: null, bubbleT: 0, chatCd: rand(2, 8), jumpCd: rand(3, 10), stuck: 0 };
  k.target.copy(k.pos);
  kids.push(k);
}
function pickKidTarget(k) {
  if (isNight() && save.zombies) { k.target.set(rand(-19, 19), 0, rand(-19, 19)); return; }
  const list = Object.values(places);
  if (Math.random() < 0.35) k.target.set(rand(-19, 19), 0, rand(-19, 19));
  else { const p = list[Math.floor(Math.random() * list.length)]; k.target.set(p.x + rand(-4, 4), 0, p.z + rand(-4, 4)); }
}
// ---- Pega-pega com as crianças -------------------------------------------
let tagGame = null, jetTime = 0, jetMission = false;
const tagHud = document.createElement('div');
tagHud.style.cssText = 'position:fixed;top:128px;left:50%;transform:translateX(-50%);background:#ff5a8ae6;color:#fff;font:bold 20px sans-serif;padding:6px 16px;border-radius:14px;z-index:6;display:none;box-shadow:0 3px 6px #0005';
document.body.appendChild(tagHud);
function startTag() {
  if (isNight() && save.zombies) { toast('🌙 De noite é melhor ficar na praça!'); return; }
  const players = kids.filter(k => k.pos.distanceTo(player.pos) < 60);
  if (!players.length) return;
  for (const k of players) { k.tag = 'run'; k.follow = 0; k.wait = 0; kidSay(k, randOf(['Não me pega! 😝', 'Tenta me pegar! 🏃', 'Hehe, sou rápido! ⚡', 'Corre! 😆'])); }
  tagGame = { t: 45, cx: player.pos.x, cz: player.pos.z, total: players.length, caught: 0 };
  toast('🏃 Pega-pega! Encoste nos amigos antes do tempo acabar!'); sfx('buy');
}
function tagKid(k) {
  k.tag = null; k.follow = 12; tagGame.caught++;
  kidSay(k, randOf(['Ah, me pegou! 😆', 'Puxa, você é rápido! ⭐', 'Peguei não, pegou! 😂']));
  save.coins += 1; persist(); updateHUD(); sfx('pop'); poof(k.pos, '#ffd34a', 10); mission('tag');
}
function updateTag(dt) {
  if (!tagGame) { tagHud.style.display = 'none'; return; }
  tagGame.t -= dt;
  tagHud.style.display = 'block';
  tagHud.textContent = `🏃 Pega-pega: ${tagGame.caught}/${tagGame.total} • ${Math.max(0, Math.ceil(tagGame.t))}s`;
  if (tagGame.t <= 0 || tagGame.caught >= tagGame.total || (isNight() && save.zombies)) {
    const all = tagGame.caught >= tagGame.total;
    for (const k of kids) if (k.tag) { k.tag = null; kidSay(k, 'Ganhei! Ninguém me pegou! 😜'); }
    if (all) { save.coins += 3; persist(); updateHUD(); sfx('yay'); toast(`🎉 Você pegou todo mundo! +3 🪙 de bônus`); }
    else toast(`⏰ Acabou! Você pegou ${tagGame.caught} de ${tagGame.total} amigos`);
    tagGame = null;
  }
}
function updateKids(dt) {
  for (const k of kids) {
    if (flyTick(k, dt)) continue;
    if (k.hurt) { k.rig.group.position.copy(k.pos); animateRig(k.rig, 0, dt); k.rig.legL.rotation.x = k.rig.legR.rotation.x = -1.2; k.rig.group.position.y = -0.5; if (k.bubbleT > 0) k.bubbleT = 3; continue; }
    const pdx = player.pos.x - k.pos.x, pdz = player.pos.z - k.pos.z, pd = Math.hypot(pdx, pdz);
    if (k.emote) {
      k.emote.t -= dt;
      if (k.emote.t <= 0) { k.emote = null; k.rig.armL.rotation.z = 0; k.rig.armR.rotation.z = 0; k.rig.group.rotation.set(0, k.heading, 0); }
      else {
        k.heading = angLerp(k.heading, Math.atan2(pdx, pdz), Math.min(1, dt * 5)); k.pos.y = 0;
        k.rig.group.position.copy(k.pos); animateRig(k.rig, 0, dt);
        emotePose(k.rig, k.emote.id, clock.elapsedTime + k.emote.ph, k.heading, 0);
        if (k.bubbleT > 0) { k.bubbleT -= dt; if (k.bubbleT <= 0 && k.bubble) { k.rig.group.remove(k.bubble); k.bubble.material.map.dispose(); k.bubble = null; } }
        continue;
      }
    }
    if (k.party && party) { updateGuest(k, dt); continue; }
    if (k.hide && hideGame && !k.hide.found) {
      if (hideGame.phase === 'count') {
        const dx = k.hide.x - k.pos.x, dz = k.hide.z - k.pos.z, d = Math.hypot(dx, dz);
        if (d > 0.3) { k.pos.x += dx / d * Math.min(d, 9 * dt); k.pos.z += dz / d * Math.min(d, 9 * dt); k.heading = Math.atan2(dx, dz); }
        k.rig.group.position.copy(k.pos); k.rig.group.rotation.set(0, k.heading, 0); animateRig(k.rig, d > 0.3 ? 9 : 0, dt);
      } else {
        k.pos.set(k.hide.x, 0, k.hide.z); k.rig.group.position.copy(k.pos); animateRig(k.rig, 0, dt);
        emotePose(k.rig, 'sentar', 0, k.heading, 0);
        k.hide.giggle -= dt;
        if (k.hide.giggle <= 0) { k.hide.giggle = rand(7, 13); kidSay(k, randOf(['hihi 🤭', 'Não me acha! 🤫', 'hehe 😆', 'Tô aqui... 🙊'])); }
        if (pd < 3.4) {
          k.hide.found = true; hideGame.found++; k.follow = 15;
          kidSay(k, randOf(['Achou! 😆', 'Ah, me achou! 🙈', 'Você é bom nisso! ⭐']));
          save.coins += 1; persist(); updateHUD(); sfx('pop'); poof(k.pos, '#ffd34a', 10); mission('hide');
        }
      }
      if (k.bubbleT > 0) { k.bubbleT -= dt; if (k.bubbleT <= 0 && k.bubble) { k.rig.group.remove(k.bubble); k.bubble.material.map.dispose(); k.bubble = null; } }
      continue;
    }
    // start following the player sometimes when close
    k.chatCd -= dt;
    if (pd < 9 && k.chatCd <= 0) {
      k.chatCd = rand(8, 16);
      if (isNight() && save.zombies) kidSay(k, NIGHT_LINES[Math.floor(Math.random() * NIGHT_LINES.length)]);
      else {
        kidSay(k, weather.state === 'chuva' && Math.random() < 0.6 ? randOf(xmasOn() ? SNOW_LINES : RAIN_LINES) : xmasOn() && Math.random() < 0.3 ? randOf(SNOW_LINES) : KID_LINES[Math.floor(Math.random() * KID_LINES.length)]);
        if (Math.random() < 0.5 && !player.vehicle) k.follow = rand(15, 30);
      }
    }
    let speed = 0;
    let tx = k.target.x, tz = k.target.z, stopAt = 0.6, run = 3.2;
    if (k.tag === 'run' && tagGame) {
      if (pd < 1.5 && !player.vehicle) tagKid(k);
      else if (pd < 14) {
        // foge do jogador, mas sem ir para longe da brincadeira
        let ax = -pdx / pd, az = -pdz / pd;
        const cx = tagGame.cx - k.pos.x, cz = tagGame.cz - k.pos.z, cd = Math.hypot(cx, cz);
        if (cd > 28) { ax += cx / cd * 1.2; az += cz / cd * 1.2; }
        if (k.stuck > 0.4) { const s = ax; ax = -az; az = s; } // encurralado: corre de lado
        tx = k.pos.x + ax * 10; tz = k.pos.z + az * 10; stopAt = 0; run = 6.3;
      } else { tx = k.pos.x; tz = k.pos.z; }
      k.wait = 0;
    } else if (k.follow > 0 && !player.vehicle && !(isNight() && save.zombies)) {
      k.follow -= dt; tx = player.pos.x; tz = player.pos.z; stopAt = 2.5; run = 7.5;
      if (pd > 40) k.follow = 0;
    }
    const dx = tx - k.pos.x, dz = tz - k.pos.z, d = Math.hypot(dx, dz);
    if (k.wait > 0 && k.follow <= 0) k.wait -= dt;
    else if (d > stopAt) {
      const prev = k.pos.clone();
      k.pos.x += dx / d * run * dt; k.pos.z += dz / d * run * dt;
      resolveCircle(k.pos, 0.5);
      if (k.pos.distanceTo(prev) < run * dt * 0.3) { k.stuck += dt; if (k.stuck > 1.5 && !k.tag) { k.stuck = 0; k.follow = 0; pickKidTarget(k); } }
      else k.stuck = 0;
      k.heading = angLerp(k.heading, Math.atan2(dx, dz), Math.min(1, dt * 8));
      speed = run;
    } else if (k.tag) k.heading = angLerp(k.heading, Math.atan2(pdx, pdz), Math.min(1, dt * 6));
    else if (k.follow <= 0) { k.wait = rand(2, 7); pickKidTarget(k); }
    else k.heading = angLerp(k.heading, Math.atan2(pdx, pdz), Math.min(1, dt * 6));
    // jumping for fun
    k.jumpCd -= dt;
    if (k.jumpCd <= 0 && k.pos.y <= 0) { k.vy = 9; k.jumpCd = rand(k.follow > 0 ? 1.5 : 4, 12); }
    k.vy -= 32 * dt; k.pos.y = Math.max(0, k.pos.y + k.vy * dt); if (k.pos.y === 0) k.vy = Math.max(0, k.vy);
    // at night, kids go to the plaza (safe zone)
    if (isNight() && save.zombies && !inPlaza(k.target.x, k.target.z)) pickKidTarget(k);
    if (k.bubbleT > 0) { k.bubbleT -= dt; if (k.bubbleT <= 0 && k.bubble) { k.rig.group.remove(k.bubble); k.bubble.material.map.dispose(); k.bubble = null; } }
    k.rig.group.position.copy(k.pos); k.rig.group.rotation.y = k.heading;
    animateRig(k.rig, k.pos.y > 0 ? 0 : speed, dt);
    animateBack(k.rig, clock.elapsedTime, speed, k.pos.y > 0 ? 'air' : 'ground');
  }
}

// ---------------------------------------------------------------------------
// Cidade viva: pedestres nas calçadas e atendentes nas lojas
// ---------------------------------------------------------------------------
const HAIR_POOL = ['curto', 'comprido', 'cacheado', 'coque', 'curto', 'tranca', 'nenhum', 'espetado', 'comprido'];
const HAIRC_POOL = ['#111111', '#3b2414', '#7a4a2a', '#e0b030', '#d0502a', '#eeeeee', '#111111'];
const PANTS_POOL = ['#2b3a55', '#333333', '#5a3a2a', '#3a5a8a', '#8a8f98', '#1f3f8f', '#6a4a2a'];
const randOf = (a) => a[Math.floor(Math.random() * a.length)];

// ---------------------------------------------------------------------------
// Sons feitos na hora (sem arquivos): moeda, pulo, boing, compra, vitória...
// ---------------------------------------------------------------------------
let actx = null;
function audioOn() {
  if (actx || !save.sound) return;
  try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
}
function tone(freq, dur, type = 'sine', vol = 0.15, when = 0, slide = 0) {
  if (!actx || !save.sound) return;
  const t0 = actx.currentTime + when;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
const SFX = {
  coin: () => { tone(988, 0.08, 'square', 0.06); tone(1319, 0.18, 'square', 0.06, 0.07); },
  jump: () => tone(300, 0.15, 'triangle', 0.08, 0, 300),
  boing: () => tone(160, 0.35, 'sine', 0.18, 0, 500),
  buy: () => { tone(660, 0.1, 'triangle', 0.1); tone(880, 0.15, 'triangle', 0.1, 0.09); },
  yum: () => { tone(500, 0.08, 'sine', 0.1); tone(420, 0.08, 'sine', 0.1, 0.1); tone(560, 0.12, 'sine', 0.1, 0.2); },
  yay: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.12, i * 0.11)),
  pop: () => tone(700, 0.12, 'square', 0.07, 0, -500),
  door: () => { tone(220, 0.08, 'square', 0.05); tone(180, 0.1, 'square', 0.05, 0.08); },
  horn: () => { tone(392, 0.35, 'sawtooth', 0.06); tone(494, 0.35, 'sawtooth', 0.05); },
  bubble: () => { for (let i = 0; i < 6; i++) tone(500 + Math.random() * 700, 0.08, 'sine', 0.06, i * 0.07, 300); },
  click: () => tone(1200, 0.04, 'square', 0.04),
};
function sfx(name) { if (save.sound && actx && SFX[name]) try { SFX[name](); } catch (e) { /* ignore */ } }

// ---------------------------------------------------------------------------
// Missões: três tarefas por vez, cada uma dá moedas
// ---------------------------------------------------------------------------
const MISSIONS = [
  { id: 'moedas', icon: '🪙', text: 'Pegue 5 moedas', ev: 'coin', goal: 5, reward: 3 },
  { id: 'sorvete', icon: '🍦', text: 'Tome um sorvete', ev: 'eat:🍦', goal: 1, reward: 3 },
  { id: 'pizza', icon: '🍕', text: 'Coma uma pizza', ev: 'eat:🍕', goal: 1, reward: 4 },
  { id: 'pao', icon: '🥐', text: 'Compre pão na padaria', ev: 'eat:🥐', goal: 1, reward: 2 },
  { id: 'pet', icon: '💛', text: 'Faça carinho no seu pet 3 vezes', ev: 'cuddle', goal: 3, reward: 2 },
  { id: 'filme', icon: '🎬', text: 'Assista a um filme no cinema', ev: 'movie', goal: 1, reward: 3 },
  { id: 'roda', icon: '🎡', text: 'Ande na roda-gigante', ev: 'ride:Roda-gigante', goal: 1, reward: 3 },
  { id: 'carrossel', icon: '🎠', text: 'Ande no carrossel', ev: 'ride:Carrossel', goal: 1, reward: 3 },
  { id: 'carros', icon: '🚗', text: 'Entre em 3 veículos', ev: 'enter', goal: 3, reward: 3 },
  { id: 'voar', icon: '✈️', text: 'Voe de avião ou helicóptero', ev: 'fly', goal: 1, reward: 5 },
  { id: 'dormir', icon: '💤', text: 'Durma numa cama', ev: 'sleep', goal: 1, reward: 2 },
  { id: 'banho', icon: '🛁', text: 'Tome um banho de espuma', ev: 'bath', goal: 1, reward: 2 },
  { id: 'cozinhar', icon: '🍳', text: 'Cozinhe no fogão de casa', ev: 'eat:🍳', goal: 1, reward: 2 },
  { id: 'tv', icon: '📺', text: 'Ligue a TV de uma casa', ev: 'tv', goal: 1, reward: 1 },
  { id: 'pulos', icon: '🦘', text: 'Pule 20 vezes', ev: 'jump', goal: 20, reward: 2 },
  { id: 'zumbis', icon: '🧟', text: 'Derrote 3 zumbis à noite', ev: 'zombie', goal: 3, reward: 5 },
  { id: 'trabalho', icon: '💼', text: 'Faça 2 trabalhos da sua profissão', ev: 'job', goal: 2, reward: 4 },
  { id: 'pega', icon: '🏃', text: 'Pegue 3 amigos no pega-pega', ev: 'tag', goal: 3, reward: 4 },
  { id: 'jato', icon: '🚀', text: 'Voe com a mochila a jato', ev: 'jet', goal: 1, reward: 3 },
  { id: 'presentes', icon: '🎁', text: 'Ache 3 presentes de Natal', ev: 'gift', goal: 3, reward: 4, xmas: true },
  { id: 'boneco', icon: '⛄', text: 'Faça um boneco de neve', ev: 'snowman', goal: 1, reward: 3, xmas: true },
  { id: 'bolaneve', icon: '❄️', text: 'Acerte 5 bolas de neve nos amigos (botão 👊)', ev: 'snowball', goal: 5, reward: 3, xmas: true },
  { id: 'escorregar', icon: '🛝', text: 'Desça no escorregador do parque', ev: 'slide', goal: 1, reward: 2 },
  { id: 'balanco', icon: '🪁', text: 'Brinque no balanço do parque', ev: 'ride:Balanço', goal: 1, reward: 2 },
  { id: 'nadar', icon: '🏊', text: 'Nade no lago', ev: 'swim', goal: 1, reward: 2 },
  { id: 'barco', icon: '🚤', text: 'Ande de barco no lago', ev: 'boat', goal: 1, reward: 3 },
  { id: 'peixe', icon: '🎣', text: 'Pesque 3 peixes no píer', ev: 'fish', goal: 3, reward: 4 },
  { id: 'danca', icon: '💃', text: 'Dance com os amigos (botão 😀)', ev: 'dance', goal: 1, reward: 2 },
  { id: 'tchau', icon: '👋', text: 'Dê tchau para os amigos 3 vezes', ev: 'wave', goal: 3, reward: 2 },
  { id: 'foto', icon: '📷', text: 'Tire uma foto da cidade', ev: 'photo', goal: 1, reward: 1 },
  { id: 'bike', icon: '🚲', text: 'Ande de bicicleta, skate ou patinete', ev: 'wheels', goal: 1, reward: 2 },
  { id: 'ponei', icon: '🐴', text: 'Passeie de pônei', ev: 'pony', goal: 1, reward: 2 },
  { id: 'quiz', icon: '🧠', text: 'Faça o Desafio na porta da Escola', ev: 'quiz', goal: 1, reward: 3 },
  { id: 'truque', icon: '🐾', text: 'Faça 3 truques com o seu pet', ev: 'trick', goal: 3, reward: 2 },
  { id: 'esconde', icon: '🙈', text: 'Ache 3 amigos no esconde-esconde', ev: 'hide', goal: 3, reward: 4 },
  { id: 'trem', icon: '🚂', text: 'Ande de trem (vá até a estação)', ev: 'train', goal: 1, reward: 3 },
  { id: 'fogos', icon: '🎆', text: 'Veja os fogos na praça à noite', ev: 'fireworks', goal: 1, reward: 2 },
  { id: 'plantar', icon: '🌱', text: 'Plante uma semente na Horta', ev: 'plant', goal: 1, reward: 2 },
  { id: 'regar', icon: '💧', text: 'Regue 3 plantinhas na Horta', ev: 'water', goal: 3, reward: 2 },
  { id: 'colher', icon: '🧺', text: 'Colha 2 plantas na Horta', ev: 'harvest', goal: 2, reward: 4 },
  { id: 'corrida', icon: '🏁', text: 'Participe de uma corrida de kart', ev: 'race', goal: 1, reward: 3 },
  { id: 'vitoria', icon: '🏆', text: 'Ganhe uma corrida de kart', ev: 'raceWin', goal: 1, reward: 6 },
  { id: 'festa', icon: '🎂', text: 'Faça uma festa na sua casa e sopre as velas', ev: 'candles', goal: 1, reward: 4 },
  { id: 'ovos', icon: '🥚', text: 'Pegue 3 ovos na Fazendinha', ev: 'egg', goal: 3, reward: 3 },
  { id: 'leite', icon: '🥛', text: 'Tire leite da vaca Mimosa', ev: 'milk', goal: 1, reward: 2 },
  { id: 'lavar', icon: '🫧', text: 'Passe de carro no Lava-Rápido', ev: 'wash', goal: 1, reward: 2 },
  { id: 'pintar', icon: '🎨', text: 'Pinte um carro de outra cor', ev: 'paint', goal: 1, reward: 2 },
  { id: 'bichos', icon: '🐑', text: 'Faça carinho em 3 bichos da Fazendinha', ev: 'farmpet', goal: 3, reward: 2 },
  { id: 'fab', icon: '🏭', text: 'Compre a Fábrica de Squish (100 🪙)', ev: 'factory', goal: 1, reward: 10 },
  { id: 'squishfaz', icon: '🧸', text: 'Faça 10 squishes na fábrica', ev: 'squish_make', goal: 10, reward: 5 },
  { id: 'squishvende', icon: '💰', text: 'Venda 10 squishes na rua', ev: 'squish_sell', goal: 10, reward: 5 },
  { id: 'fuga', icon: '🕳️', text: 'Fuja da cela da Delegacia pelo duto do teto', ev: 'escape', goal: 1, reward: 3 },
  { id: 'cesta', icon: '🏀', text: 'Faça 3 cestas na quadra da Delegacia', ev: 'hoop', goal: 3, reward: 3 },
  { id: 'heliponto', icon: '🚁', text: 'Suba a escada até o heliponto da Delegacia', ev: 'helipad', goal: 1, reward: 2 },
];
function newMission(except) {
  const busy = new Set(save.missions.map(m => m.id).concat(except || []));
  const pool = MISSIONS.filter(m => !busy.has(m.id) && (m.id !== 'zumbis' || save.zombies) && (!m.xmas || xmasOn()));
  const m = randOf(pool); return { id: m.id, n: 0 };
}
function ensureMissions() {
  save.missions = (save.missions || []).filter(m => MISSIONS.some(d => d.id === m.id));
  while (save.missions.length < 3) save.missions.push(newMission());
}
function mission(ev, amount = 1) {
  countStat(ev, amount); addXp(ev === 'coin' ? 0.5 : 1);
  let changed = false;
  for (let i = 0; i < save.missions.length; i++) {
    const m = save.missions[i], d = MISSIONS.find(x => x.id === m.id);
    if (!d || d.ev !== ev) continue;
    m.n += amount; changed = true;
    if (m.n >= d.goal) {
      save.coins += d.reward; save.missionsDone = (save.missionsDone || 0) + 1; countStat('mission', 1); addXp(5);
      save.missions[i] = newMission([m.id]);
      setTimeout(() => { toast(`🎯 Missão cumprida: ${d.text}! +${d.reward} 🪙`); sfx('yay'); poof(player.pos, '#ffd34a', 18); updateHUD(); }, 300);
    }
  }
  if (changed) { persist(); if (openPanel === 'missions') renderPanel('missions'); }
}
// ---------------------------------------------------------------------------
// Álbum de figurinhas e níveis
// ---------------------------------------------------------------------------
const STICKERS = [
  ['moeda1', '🪙', 'Primeira moeda', 'coin', 1], ['cofrinho', '🐷', 'Cofrinho cheio', 'coin', 50],
  ['peixe1', '🎣', 'Pescador', 'fish', 1], ['peixe10', '🐋', 'Mestre pescador', 'fish', 10],
  ['trem', '🚂', 'Piuí!', 'train', 1], ['barco', '⛵', 'Marinheiro', 'boat', 1], ['nadar', '🏊', 'Nadador', 'swim', 1],
  ['voar', '✈️', 'Aviador', 'fly', 1], ['jato', '🚀', 'Foguete humano', 'jet', 1], ['carros', '🚗', 'Motorista', 'enter', 10],
  ['zumbi', '🧟', 'Caça-zumbis', 'zombie', 10], ['pega', '🏃', 'Rápido demais', 'tag', 10], ['esconde', '🔎', 'Detetive', 'hide', 5],
  ['quiz', '🧠', 'Sabichão', 'quiz', 3], ['truque', '🐕', 'Adestrador', 'trick', 10], ['carinho', '💛', 'Melhor amigo', 'cuddle', 20],
  ['job5', '💼', 'Trabalhador', 'job', 5], ['job20', '🏆', 'Profissional', 'job', 20], ['danca', '💃', 'Dançarino', 'dance', 3],
  ['foto', '📸', 'Fotógrafo', 'photo', 5], ['filme', '🍿', 'Cinéfilo', 'movie', 3], ['roda', '🎡', 'Lá do alto', 'ride:Roda-gigante', 1],
  ['escorrega', '🛝', 'Escorregador', 'slide', 5], ['dormir', '😴', 'Dorminhoco', 'sleep', 3], ['fogos', '🎆', 'Noite de festa', 'fireworks', 1],
  ['sorvete', '🍦', 'Sorveteiro', 'eat:🍦', 5], ['tchau', '👋', 'Simpático', 'wave', 10], ['pulos', '🦘', 'Canguru', 'jump', 100],
  ['missao', '🎯', 'Missionário', 'mission', 10], ['natal', '🎅', 'Ajudante do Noel', 'gift', 10],
  ['horta1', '🌱', 'Jardineiro', 'harvest', 1], ['horta10', '🧑‍🌾', 'Fazendeiro', 'harvest', 10],
  ['corrida', '🏎️', 'Piloto', 'race', 1], ['campeao', '🏆', 'Campeão', 'raceWin', 3],
  ['boneco', '⛄', 'Boneco de neve', 'snowman', 1], ['bolaneve', '❄️', 'Guerra de neve', 'snowball', 20],
  ['festa', '🥳', 'Festeiro', 'candles', 1], ['festa5', '🎂', 'Rei da festa', 'candles', 5],
  ['ovos', '🥚', 'Catador de ovos', 'egg', 10], ['leite', '🥛', 'Leiteiro', 'milk', 3], ['bichos', '🐄', 'Amigo dos bichos', 'farmpet', 15],
  ['lavar', '🫧', 'Carro brilhando', 'wash', 3], ['pintar', '🎨', 'Artista', 'paint', 5],
  ['voo', '🤸', 'Voo livre (de brincadeira!)', 'fly_npc', 10], ['portal', '🌀', 'Portal secreto', 'prison', 1], ['banheiro', '🚽', 'Fugiu do banheiro', 'prison_bath', 1], ['caverna', '🏜️', 'Atravessou a caverna', 'prison_cave', 1], ['chefe', '🍳', 'Venceu o Chef Panelão', 'prison_boss', 1], ['fuga2', '🚁', 'Fugiu da Prisão dos Animadinhos', 'prison_win', 1], ['parque', '🎡', 'Visitou o Parque Colorido', 'park', 1], ['luzes', '💡', 'Salvou o Parque Colorido', 'park_win', 1], ['bombeiro', '🧯', 'Apagou o incêndio do parque', 'park_fire', 1], ['tesouro', '💰', 'Achou o tesouro do labirinto', 'park_maze', 1], ['pelucia', '🧸', 'Ganhou 5 bichinhos no parque', 'park_game', 5],
  ['fabrica', '🏭', 'Dono de fábrica', 'factory', 1], ['ajudante', '👷', 'Chefe de equipe', 'factory_hire', 3],
  ['squish100', '🧸', 'Vendedor de squish', 'squish_sell', 100], ['maquina', '✨', 'Máquina nova', 'factory_up', 1],
  ['cela', '🔒', 'Trancado na cela', 'cell', 1], ['fuga', '🕳️', 'Grande fuga', 'escape', 3],
  ['cesta', '🏀', 'Cestinha', 'hoop', 10], ['heli', '🚁', 'Heliponto', 'helipad', 1],
];
function levelNeed(l) { return 15 + l * 10; }
function addXp(n) {
  save.level = save.level || 1; save.xp = (save.xp || 0) + n;
  let up = false;
  while (save.xp >= levelNeed(save.level)) { save.xp -= levelNeed(save.level); save.level++; up = true; }
  if (up) {
    const bonus = 2 + save.level;
    save.coins += bonus;
    setTimeout(() => { toast(`⭐ Você subiu para o nível ${save.level}! +${bonus} 🪙`); sfx('yay'); poof(player.pos, '#ffd34a', 24); poof(player.pos, '#ff8af0', 14); updateHUD(); }, 900);
  }
  updateLevelHud();
}
function countStat(ev, amount) {
  save.stats = save.stats || {}; save.stickers = save.stickers || {};
  save.stats[ev] = (save.stats[ev] || 0) + amount;
  for (const [id, icon, name, sev, goal] of STICKERS) {
    if (sev !== ev || save.stickers[id] || save.stats[ev] < goal) continue;
    save.stickers[id] = Date.now();
    setTimeout(() => { toast(`🏅 Figurinha nova no álbum: ${icon} ${name}!`); sfx('buy'); }, 1600);
    addXp(5);
  }
}
const levelEl = document.createElement('div'); levelEl.id = 'level';
document.getElementById('topLeft').appendChild(levelEl);
function updateLevelHud() {
  const l = save.level || 1, pct = Math.min(100, Math.round((save.xp || 0) / levelNeed(l) * 100));
  levelEl.innerHTML = `⭐ Nível ${l}<div class="lvBar"><div style="width:${pct}%"></div></div>`;
}
updateLevelHud();
function randomLook(extra = {}) {
  return Object.assign({
    skin: randOf(SKIN_LIST), shirt: randOf(SHIRT_LIST), pants: randOf(PANTS_POOL), hair: randOf(HAIR_POOL), hairColor: randOf(HAIRC_POOL),
    job: 'cidadao', expr: randOf(['feliz', 'sorriso', 'sorriso', 'piscada']), shirtPattern: randOf(['liso', 'liso', 'listras', 'liso', 'estrela']),
    shirt2: '#ffffff', accessory: randOf(['nenhum', 'nenhum', 'nenhum', 'bone', 'gorro', 'palha']), accColor: randOf(SHIRT_LIST),
    glasses: randOf(['nenhum', 'nenhum', 'nenhum', 'redondos', 'escuros']), shirtStyle: randOf(['camiseta', 'camiseta', 'moletom', 'regata']), pantsStyle: randOf(['calca', 'calca', 'shorts', 'saia']), glassesColor: '#333333', shoeStyle: 'tenis', shoes: randOf(['#ffffff', '#333333', '#8a5a2b']),
  }, extra);
}
const peds = [];
function segPoint(s, t, side) {
  const off = s.w / 2 + 1.0;
  if (s.h) return [s.x1 + (s.x2 - s.x1) * t, s.z1 + side * off];
  return [s.x1 + side * off, s.z1 + (s.z2 - s.z1) * t];
}
function distToSeg(x, z, s) {
  if (s.h) return Math.hypot(clamp(x, Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)) - x, s.z1 - z);
  return Math.hypot(s.x1 - x, clamp(z, Math.min(s.z1, s.z2), Math.max(s.z1, s.z2)) - z);
}
function pedNextSeg(p) {
  const cands = roadSegs.filter(s => s !== p.seg && distToSeg(p.pos.x, p.pos.z, s) < s.w / 2 + 3);
  const s = cands.length ? randOf(cands) : randOf(roadSegs);
  p.seg = s;
  const side = s.h ? Math.sign(p.pos.z - s.z1) || 1 : Math.sign(p.pos.x - s.x1) || 1;
  const a = segPoint(s, 0, side), b = segPoint(s, 1, side);
  const da = Math.hypot(a[0] - p.pos.x, a[1] - p.pos.z), db = Math.hypot(b[0] - p.pos.x, b[1] - p.pos.z);
  const end = da > db ? a : b;
  p.target.set(end[0], 0, end[1]);
}
const PED_LINES = ['Bom dia! ☀️', 'Que dia lindo! 🌤️', 'Oi! 👋', 'Vou no mercado 🛒', 'Adoro essa cidade! 💛', 'Cuidado ao atravessar! 🚦', 'Olá, vizinho(a)! 😊'];
for (let i = 0; i < 16; i++) {
  const s = roadSegs[(i * 5 + 3) % roadSegs.length];
  const side = i % 2 ? 1 : -1;
  const [x, z] = segPoint(s, rand(0.1, 0.9), side);
  const rig = makeRig(randomLook(i % 6 === 0 ? { job: randOf(['policial', 'medico', 'construtor', 'bombeiro']) } : {}));
  rig.group.scale.multiplyScalar(1.1); scene.add(rig.group);
  const p = { rig, pos: new THREE.Vector3(x, 0, z), target: new THREE.Vector3(), seg: s, heading: 0, wait: 0, speed: rand(2.0, 2.8), bubble: null, bubbleT: 0, chatCd: rand(3, 10) };
  const a = segPoint(s, 0, side), b = segPoint(s, 1, side); const end = Math.random() < 0.5 ? a : b; p.target.set(end[0], 0, end[1]);
  peds.push(p);
}
function sayOver(n, text, h = 4.6) {
  if (n.bubble) { n.rig.group.remove(n.bubble); n.bubble.material.map.dispose(); }
  n.bubble = bubble(text); n.bubble.position.y = h; n.rig.group.add(n.bubble); n.bubbleT = 3;
}
function tickBubble(n, dt) {
  if (n.bubbleT > 0) { n.bubbleT -= dt; if (n.bubbleT <= 0 && n.bubble) { n.rig.group.remove(n.bubble); n.bubble.material.map.dispose(); n.bubble = null; } }
}
function updatePeds(dt) {
  const night = isNight();
  for (const p of peds) {
    p.rig.group.visible = !night && p.near !== false;
    if (night) continue;
    if (flyTick(p, dt)) continue;
    const pd = Math.hypot(player.pos.x - p.pos.x, player.pos.z - p.pos.z);
    p.chatCd -= dt;
    if (pd < 6 && p.chatCd <= 0) { p.chatCd = rand(12, 25); sayOver(p, randOf(PED_LINES)); p.wait = 1.5; }
    tickBubble(p, dt);
    let moving = 0;
    if (p.wait > 0) { p.wait -= dt; p.heading = angLerp(p.heading, Math.atan2(player.pos.x - p.pos.x, player.pos.z - p.pos.z), Math.min(1, dt * 4)); }
    else {
      const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 1) pedNextSeg(p);
      else {
        p.pos.x += dx / d * p.speed * dt; p.pos.z += dz / d * p.speed * dt; moving = p.speed;
        p.heading = angLerp(p.heading, Math.atan2(dx, dz), Math.min(1, dt * 6));
        resolveCircle(p.pos, 0.45);
      }
    }
    if (p.near === false) continue;
    p.rig.group.position.copy(p.pos); p.rig.group.rotation.y = p.heading;
    animateRig(p.rig, moving, dt);
  }
}
// atendentes
const WORKERS = [
  [42.6, 42, -Math.PI / 2, { shirt: '#2fbf5b' }, 'Bem-vindo(a) ao mercado! 🛒'],
  [36, 100.6, Math.PI, { job: 'cozinheiro' }, 'Hambúrguer saindo! 🍔'],
  [18, 110.2, 0, { job: 'cozinheiro' }, 'Pão quentinho! 🥐'],
  [-52, 110.8, 0, { shirt: '#ff7ad9' }, 'Qual sabor? 🍦'],
  [54, 116.4, 0, { job: 'cozinheiro' }, 'Pizza de queijo? 🍕'],
  [-54, -46, Math.PI / 2, { job: 'medico' }, 'Tudo bem com você? 🩺'],
  [46.6, -49, -Math.PI / 2, { job: 'policial' }, 'Bem-vindo(a) à Delegacia! 👮'],
  [-36, -102.5, 0, { job: 'professor' }, 'Hora da aula! 📚'],
  [40, -92, 0, { job: 'bombeiro' }, 'Prontos para ajudar! 🚒'],
  [-99.8, -96, Math.PI / 2, { shirt: '#6a4a2a' }, 'Bem-vindo(a) ao hotel! 🏨'],
  [-14, 111, 0, { shirt: '#2fbf5b' }, 'Que pet fofinho! 🐾'],
  [-134, -99, -Math.PI / 2, { shirt: '#8a5ad8', glasses: 'redondos' }, 'Psiu... silêncio na biblioteca 📚'],
  [134, -106, 0, { shirt: '#e33', accessory: 'bone', accColor: '#e33' }, 'Vai abastecer? ⛽'],
  [-98, 121, Math.PI / 2, { shirt: '#b05aff', accessory: 'festa', accColor: '#ffd34a' }, 'Vem brincar na roda-gigante! 🎡'],
];
const workers = WORKERS.map(([x, z, h, look, line]) => {
  const rig = makeRig(randomLook(Object.assign({ accessory: 'nenhum' }, look))); rig.group.scale.multiplyScalar(1.1);
  rig.group.position.set(x, 0, z); rig.group.rotation.y = h; scene.add(rig.group);
  return { rig, pos: new THREE.Vector3(x, 0, z), heading: h, line, bubble: null, bubbleT: 0, cd: 0, wave: 0 };
});
function updateWorkers(dt, t) {
  for (const w of workers) {
    if (w.near === false) continue;
    const pd = Math.hypot(player.pos.x - w.pos.x, player.pos.z - w.pos.z);
    w.cd -= dt;
    if (pd < 7 && w.cd <= 0) { w.cd = 14; sayOver(w, w.line); w.wave = 1.6; }
    tickBubble(w, dt);
    if (w.wave > 0) { w.wave -= dt; w.rig.armR.rotation.x = Math.PI; w.rig.armR.rotation.z = Math.sin(t * 12) * 0.3; }
    else { w.rig.armR.rotation.z = 0; w.rig.armR.rotation.x = Math.sin(t * 1.5 + w.pos.x) * 0.05; }
  }
}
// ---------------------------------------------------------------------------
// Natal na Vila (ligado sozinho em dezembro): árvore, Papai Noel, presentes e neve
// ---------------------------------------------------------------------------
let netXmas = null; // online: o Natal segue quem criou a sala
function xmasOn() { if (netXmas !== null) return netXmas; return save.xmas !== undefined ? save.xmas : new Date().getMonth() === 11; }
const xmas = new THREE.Group(); xmas.userData.noBatch = true; scene.add(xmas);
const xmasLights = [];
{
  const tx = -15.5, tz = 0;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 1.4, 8), mat('#6a4020')); trunk.position.set(tx, 0.7, tz); xmas.add(trunk);
  for (let k = 0; k < 5; k++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(3.0 - k * 0.5, 2.4, 10), mat(k % 2 ? '#1f8a3a' : '#23a046'));
    c.position.set(tx, 2.2 + k * 1.45, tz); c.castShadow = true; xmas.add(c);
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.7), new THREE.MeshBasicMaterial({ color: '#ffe04a' })); star.position.set(tx, 9.9, tz); star.userData.keep = true; xmas.add(star); xmas.userData.star = star;
  const cols = ['#ff3b3b', '#ffd34a', '#3aa0ff', '#ff7ad9', '#ffffff'];
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 46);
  const mtx = new THREE.Matrix4();
  for (let i = 0; i < 46; i++) {
    const y = 1.8 + (i / 46) * 7.4, r = 2.9 * (1 - (y - 1.4) / 9.2) + 0.15, a = i * 2.39;
    bulbs.setMatrixAt(i, mtx.makeTranslation(tx + Math.cos(a) * r, y, tz + Math.sin(a) * r)); bulbs.setColorAt(i, new THREE.Color(cols[i % 5]));
  }
  xmas.add(bulbs); xmasLights.push(bulbs);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.3, gx = tx + Math.cos(a) * 3.3, gz = tz + Math.sin(a) * 3.3, c = cols[i % 5];
    box(0.9, 0.7, 0.9, c === '#ffffff' ? '#2fbf5b' : c, gx, 0.35, gz, xmas); box(0.95, 0.15, 0.2, '#ffffff', gx, 0.45, gz, xmas); box(0.2, 0.15, 0.95, '#ffffff', gx, 0.45, gz, xmas);
  }
  mergeChildren(xmas);
  circleColliders.push({ x: tx, z: tz, r: 3.0 });
}
// Papai Noel
let santa = null;
{
  const rig = makeRig({ skin: '#f1c27d', shirt: '#d62a3a', pants: '#d62a3a', hair: 'curto', hairColor: '#ffffff', expr: 'feliz', shoes: '#222', shoeStyle: 'bota', accessory: 'gorro', accColor: '#d62a3a' });
  rig.group.scale.multiplyScalar(1.15);
  box(0.86, 0.5, 0.2, '#ffffff', 0, -0.32, 0.38, rig.head); box(0.6, 0.3, 0.18, '#ffffff', 0, -0.62, 0.36, rig.head);
  box(1.04, 0.16, 0.54, '#222', 0, -0.2, 0, rig.torso); box(0.26, 0.2, 0.06, '#ffd34a', 0, -0.2, 0.28, rig.torso);
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), mat('#8a5a2a')); sack.position.set(-0.9, -0.1, -0.5); sack.scale.y = 1.2; rig.torso.add(sack);
  rig.group.position.set(-11.2, 0, 3.5); rig.group.rotation.y = Math.PI / 2; xmas.add(rig.group);
  santa = { rig, pos: new THREE.Vector3(-11.2, 0, 3.5), heading: Math.PI / 2, line: 'Ho ho ho! Ache os presentes pela cidade! 🎁', bubble: null, bubbleT: 0, cd: 0, wave: 0 };
  workers.push(santa);
  circleColliders.push({ x: -11.2, z: 3.5, r: 0.6 });
}
// presentes
const GIFT_N = 12, gifts = [];
const giftCols = ['#ff3b3b', '#3aa0ff', '#2fbf5b', '#b05aff', '#ffd34a', '#ff7ad9'];
function placeGift(g) {
  for (let tries = 0; tries < 40; tries++) {
    const [x, z] = segPoint(randOf(roadSegs), rand(0.05, 0.95), Math.random() < 0.5 ? 1 : -1);
    const p = new THREE.Vector3(x, 0, z), q = p.clone(); resolveCircle(q, 0.7);
    if (q.distanceTo(p) < 0.01 && !buildingAt(x, z) && gifts.every(o => o === g || Math.hypot(o.group.position.x - x, o.group.position.z - z) > 25)) {
      g.group.position.set(x, 0, z); g.group.visible = xmasOn(); g.on = true; return;
    }
  }
  g.on = false; g.respawn = 10;
}
for (let i = 0; i < GIFT_N; i++) {
  const grp = new THREE.Group(); grp.userData.noBatch = true; scene.add(grp);
  const c = giftCols[i % giftCols.length];
  box(0.9, 0.8, 0.9, c, 0, 0.6, 0, grp); box(0.96, 0.18, 0.24, '#ffffff', 0, 0.62, 0, grp); box(0.24, 0.18, 0.96, '#ffffff', 0, 0.62, 0, grp);
  box(0.96, 0.82, 0.24, '#ffffff', 0, 0.6, 0, grp);
  const bow1 = box(0.3, 0.3, 0.12, '#ffffff', -0.15, 1.12, 0, grp); bow1.rotation.z = 0.6; const bow2 = box(0.3, 0.3, 0.12, '#ffffff', 0.15, 1.12, 0, grp); bow2.rotation.z = -0.6;
  mergeChildren(grp);
  const g = { group: grp, on: false, respawn: 0, ph: Math.random() * 6 };
  gifts.push(g);
}
gifts.forEach(placeGift);
function updateXmas(dt, t) {
  const on = xmasOn();
  xmas.visible = on;
  const santaNear = santa.near !== false;
  santa.rig.group.visible = on && santaNear;
  if (!on) { santa.cd = 99; for (const g of gifts) g.group.visible = false; return; }
  xmas.userData.star.rotation.y = t;
  if (Math.floor(t * 2) !== xmas.userData.tick) {
    xmas.userData.tick = Math.floor(t * 2);
    const bl = xmasLights[0], c = new THREE.Color();
    for (let i = 0; i < 46; i++) bl.setColorAt(i, c.setHSL(((i * 0.13) + xmas.userData.tick * 0.2) % 1, 0.9, 0.6));
    bl.instanceColor.needsUpdate = true;
  }
  const v = player.vehicle, pr = v ? v.radius * 0.7 : 1.6;
  for (const g of gifts) {
    if (!g.on) { g.group.visible = false; g.respawn -= dt; if (g.respawn <= 0) placeGift(g); continue; }
    g.group.visible = Math.hypot(g.group.position.x - camera.position.x, g.group.position.z - camera.position.z) < 75;
    g.group.rotation.y = t * 0.8 + g.ph; g.group.position.y = Math.sin(t * 2 + g.ph) * 0.12;
    if (Math.hypot(player.pos.x - g.group.position.x, player.pos.z - g.group.position.z) < pr && player.pos.y < 3) {
      g.on = false; g.respawn = rand(120, 200);
      const c = Math.floor(rand(2, 6)); save.coins += c; save.giftsFound = (save.giftsFound || 0) + 1; persist(); updateHUD();
      toast(`🎁 Presente! Tinha ${c} 🪙 dentro! (${save.giftsFound} achados)`); sfx('yay'); poof(g.group.position, '#ff3b3b', 8); poof(g.group.position, '#ffffff', 8);
      mission('gift');
    }
  }
}
// ---------------------------------------------------------------------------
// Natal com neve: chão branquinho, bonecos de neve e guerra de bolas de neve
// ---------------------------------------------------------------------------
let snowCover = xmasOn() ? 0.65 : 0, snowDrawn = -1;
function updateSnowCover(dt) {
  const want = !xmasOn() ? 0 : weather.state === 'chuva' ? 1 : 0.65;
  snowCover += clamp(want - snowCover, -dt / 8, dt / 40);
  if (Math.abs(snowCover - snowDrawn) > 0.04 || (snowCover === 0 && snowDrawn > 0)) { snowDrawn = snowCover; drawGround(snowCover); if (GARDEN.lawn) GARDEN.lawn.material.color.set('#8fd06a').lerp(new THREE.Color('#e6eef8'), Math.min(0.9, snowCover)); }
}
// bolas de neve
const snowballGeo = new THREE.SphereGeometry(0.22, 8, 6), snowballMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
const snowballs = [];
let snowCd = 0;
function throwSnowball(from, dir, owner, target) {
  const m = new THREE.Mesh(snowballGeo, snowballMat); m.position.set(from.x, 1.9, from.z); scene.add(m);
  let vx = dir ? dir.x * 17 : 0, vz = dir ? dir.z * 17 : 0, vy = 4.5;
  if (target) { const dx = target.x - from.x, dz = target.z - from.z, d = Math.hypot(dx, dz) || 1, tt = d / 15; vx = dx / tt; vz = dz / tt; vy = 9.8 * tt / 2 - 0.2 / tt; }
  snowballs.push({ m, v: new THREE.Vector3(vx, vy, vz), owner, life: 3 });
  if (snowballs.length > 14) { scene.remove(snowballs[0].m); snowballs.shift(); }
}
function snowballAttack() {
  if (!xmasOn() || player.vehicle || snowCd > 0 || (isNight() && save.zombies)) return false;
  snowCd = 0.35;
  throwSnowball(player.pos, { x: Math.sin(player.heading), z: Math.cos(player.heading) }, 'player');
  return true;
}
function updateSnowballs(dt) {
  snowCd -= dt;
  for (let i = snowballs.length - 1; i >= 0; i--) {
    const b = snowballs[i]; b.v.y -= 9.8 * dt; b.m.position.addScaledVector(b.v, dt); b.life -= dt;
    let hit = b.m.position.y < 0.15 || b.life <= 0;
    if (!hit && b.owner === 'player') for (const k of kids) {
      if (k.hurt || Math.hypot(k.pos.x - b.m.position.x, k.pos.z - b.m.position.z) > 1.0 || b.m.position.y > 3.2) continue;
      hit = true; kidSay(k, randOf(['Ei! 😂', 'Pegou em mim! ❄️', 'Agora é minha vez! ⛄', 'Hahaha! 🤭']));
      k.emote = { id: 'rir', t: 1.2, ph: 0 }; k.throwBack = rand(0.8, 1.6); mission('snowball'); break;
    }
    if (!hit && b.owner !== 'player' && Math.hypot(player.pos.x - b.m.position.x, player.pos.z - b.m.position.z) < 0.9 && b.m.position.y < 3.2) {
      hit = true; if (Math.random() < 0.4) toast(randOf(['❄️ Splash! Acertaram você!', '⛄ Hahaha, revide!', '❄️ Bola de neve na cabeça!'])); sfx('pop');
    }
    if (hit) { poof(b.m.position, '#ffffff', 6); scene.remove(b.m); snowballs.splice(i, 1); }
  }
  for (const k of kids) if (k.throwBack > 0) {
    k.throwBack -= dt;
    if (k.throwBack <= 0) { k.throwBack = 0; if (xmasOn() && k.pos.distanceTo(player.pos) < 22 && !player.vehicle) throwSnowball(k.pos, null, 'kid', player.pos); }
  }
}
// bonecos de neve
const snowmen = [];
function canBuildSnowman() {
  if (!xmasOn() || player.vehicle || snowCover < 0.3 || player.pos.y > 0.5) return false;
  const x = player.pos.x, z = player.pos.z;
  if (inPlaza(x, z) || buildingAt(x, z) || inLake(x, z, 2) || roadSegs.some(sg => distToSeg(x, z, sg) < sg.w / 2 + 1.5)) return false;
  return true;
}
function makeSnowman(x, z, stage) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.userData.noBatch = true; scene.add(g);
  const s = { x, z, stage: 0, g, col: { x, z, r: 0.9 } };
  circleColliders.push(s.col); snowmen.push(s);
  growSnowman(s, stage);
  return s;
}
function growSnowman(s, stage) {
  const white = snowballMat, g = s.g;
  while (s.stage < stage) {
    s.stage++;
    if (s.stage === 1) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 10), white); b.position.y = 0.75; b.castShadow = true; g.add(b); }
    if (s.stage === 2) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 10), white); b.position.y = 1.9; b.castShadow = true; g.add(b);
      for (let i = 0; i < 3; i++) box(0.12, 0.12, 0.12, '#222', 0, 1.65 + i * 0.25, 0.6 - Math.abs(i - 1) * 0.04, g, false);
      for (const sx of [-1, 1]) { const arm = box(0.07, 0.07, 1.0, '#6a4020', sx * 0.85, 2.0, 0, g, false); arm.rotation.y = Math.PI / 2; arm.rotation.z = sx * 0.4; } }
    if (s.stage === 3) { const h = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), white); h.position.y = 2.85; h.castShadow = true; g.add(h);
      for (const sx of [-1, 1]) box(0.09, 0.09, 0.06, '#111', sx * 0.15, 2.95, 0.42, g, false);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 6), mat('#ff8a1f')); nose.rotation.x = Math.PI / 2; nose.position.set(0, 2.85, 0.6); g.add(nose);
      box(0.9, 0.16, 0.9, '#d62a3a', 0, 2.45, 0, g, false); box(0.2, 0.5, 0.12, '#d62a3a', 0.25, 2.2, 0.42, g, false);
      box(0.75, 0.08, 0.75, '#222', 0, 3.22, 0, g, false); box(0.48, 0.42, 0.48, '#222', 0, 3.47, 0, g, false); box(0.5, 0.08, 0.5, '#d62a3a', 0, 3.32, 0, g, false); }
  }
}
function saveSnowmen() { save.snowmen = snowmen.map(s => [Math.round(s.x * 10) / 10, Math.round(s.z * 10) / 10, s.stage]); persist(); }
if (xmasOn() && Array.isArray(save.snowmen)) for (const [x, z, st] of save.snowmen.slice(-8)) makeSnowman(x, z, st);
function snowmanAction() {
  if (!xmasOn() || player.vehicle) return null;
  for (const s of snowmen) if (s.stage < 3 && Math.hypot(player.pos.x - s.x, player.pos.z - s.z) < 2.4) return { icon: '⛄', label: 'Continuar boneco', run: () => buildSnowman(s) };
  if (!canBuildSnowman() || snowmen.some(s => Math.hypot(player.pos.x - s.x, player.pos.z - s.z) < 5)) return null;
  if (kids.some(k => k.pos.distanceTo(player.pos) < 3) || pets.some(p => p.rig.group.visible && Math.hypot(player.pos.x - p.pos.x, player.pos.z - p.pos.z) < 1.9)) return null;
  return { icon: '⛄', label: 'Boneco de neve', run: () => buildSnowman(null) };
}
function buildSnowman(s) {
  if (!s) {
    if (snowmen.length >= 8) { const o = snowmen.shift(); scene.remove(o.g); circleColliders.splice(circleColliders.indexOf(o.col), 1); }
    const f = { x: Math.sin(player.heading), z: Math.cos(player.heading) };
    s = makeSnowman(player.pos.x + f.x * 1.8, player.pos.z + f.z * 1.8, 1);
    toast('⛄ Rolou a bola grande! Aperte de novo para continuar');
  } else {
    growSnowman(s, s.stage + 1);
    if (s.stage === 3) { save.coins += 2; updateHUD(); toast('⛄ Boneco de neve pronto! Que fofo! +2 🪙'); sfx('yay'); mission('snowman'); poof(new THREE.Vector3(s.x, 0, s.z), '#ffffff', 16); }
    else toast('⛄ Agora a cabeça! Aperte mais uma vez');
  }
  player.rig.attack = 0.35; sfx('pop'); saveSnowmen();
}
function updateSnow(dt) {
  updateSnowCover(dt); updateSnowballs(dt);
  const on = xmasOn();
  for (const s of snowmen) s.g.visible = on && Math.hypot(s.x - camera.position.x, s.z - camera.position.z) < 90;
}


// esconde o que está longe da câmera (deixa o tablet leve)
let cullTimer = 0;
function cullFar(dt) {
  cullTimer -= dt; if (cullTimer > 0) return; cullTimer = 0.25;
  const cx = camera.position.x, cz = camera.position.z;
  const K = [1, 1, 0.8, 0.6][save.lightLevel] || 1;
  const far = (o, r = 95) => Math.hypot(o.x - cx, o.z - cz) > r * K;
  for (const r of rides) if (r.group) r.group.visible = (player.ride && player.ride.ride === r) || !far(r.base, 120);
  for (const p of peds) p.near = !far(p.pos, 75);
  for (const w of workers) { w.near = !far(w.pos, 55); w.rig.group.visible = w.near; }
  for (const k of kids) k.rig.group.visible = !far(k.pos, 85);
  for (const n of npcs) n.rig.group.visible = !isNight() && !far(n.pos, 85);
  for (const p of pets) if (!p.owner) p.rig.group.visible = !isNight() && !far(p.pos, 70);
  for (const v of vehicles) v.group.visible = player.vehicle === v || !far(v.pos, v.def.fly ? 220 : 100);
  // nível de detalhe: de longe, some com sapatos, mãos e enfeites pequenos
  const lod = (rig, pos) => {
    const d = Math.hypot(pos.x - cx, pos.z - cz), low = d > 30;
    if (rig.lowDetail === low || !rig.group.visible) return;
    rig.lowDetail = low;
    for (const part of [rig.legL, rig.legR, rig.armL, rig.armR, rig.torso]) for (const c of part.children) c.visible = !low;
  };
  for (const k of kids) lod(k.rig, k.pos);
  for (const p of peds) if (p.near) lod(p.rig, p.pos);
  for (const w of workers) lod(w.rig, w.pos);
  for (const n of npcs) lod(n.rig, n.pos);
}

// ---------------------------------------------------------------------------
// Moedas pela cidade, compras nas lojas e coisas para fazer em casa
// ---------------------------------------------------------------------------
const COIN_N = 45;
const coinMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 16).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#ffd34a', emissive: '#7a5a00' }), COIN_N);
coinMesh.castShadow = true; coinMesh.frustumCulled = false; scene.add(coinMesh);
const coins = [];
const _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _cs = new THREE.Vector3(), _cp = new THREE.Vector3(), _cy = new THREE.Vector3(0, 1, 0);
function placeCoin(c) {
  for (let tries = 0; tries < 30; tries++) {
    const s = randOf(roadSegs);
    const [x, z] = segPoint(s, rand(0.05, 0.95), Math.random() < 0.5 ? 1 : -1);
    const tp = new THREE.Vector3(x + rand(-0.4, 0.4), 0, z + rand(-0.4, 0.4));
    const before = tp.clone(); resolveCircle(tp, 0.5);
    if (tp.distanceTo(before) < 0.01 && !buildingAt(tp.x, tp.z)) { c.x = tp.x; c.z = tp.z; c.on = true; return; }
  }
  c.on = false; c.respawn = 5;
}
for (let i = 0; i < COIN_N; i++) { const c = { x: 0, z: 0, on: false, respawn: 0, ph: Math.random() * 6 }; placeCoin(c); coins.push(c); }
function updateCoins(dt, t) {
  const v = player.vehicle, pr = v ? v.radius * 0.7 : 1.3;
  for (let i = 0; i < COIN_N; i++) {
    const c = coins[i];
    const mirror = NET.on && !NET.host && NET.coinsFromHost; // online: as moedas vêm de quem criou a sala
    if (!c.on) { if (!mirror) { c.respawn -= dt; if (c.respawn <= 0) { placeCoin(c); netCoinsChanged(); } } _cs.set(0, 0, 0); }
    else {
      if (Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < pr && player.pos.y < 3) {
        c.on = false; c.respawn = rand(25, 45); save.coins += 1; persist(); updateHUD(); sfx('coin'); mission('coin');
        if (mirror) netCoinGrab(i); else netCoinsChanged();
        poof({ x: c.x, z: c.z }, '#ffd34a', 6);
      }
      _cs.set(1, 1, 1);
    }
    _cq.setFromAxisAngle(_cy, t * 2.5 + c.ph); _cp.set(c.x, 1.0 + Math.sin(t * 3 + c.ph) * 0.15, c.z);
    _cm.compose(_cp, _cq, _cs); coinMesh.setMatrixAt(i, _cm);
  }
  coinMesh.instanceMatrix.needsUpdate = true;
}
// comida na mão
let heldFood = null;
function holdFood(icon, msg) {
  if (heldFood) player.rig.armR.remove(heldFood.s);
  const s = textSprite(icon, '#fff', 0.9); s.material.depthTest = true; s.position.set(0, -1.15, 0.35); player.rig.armR.add(s);
  heldFood = { s, t: 2.6, msg, icon };
}
function updateFood(dt) {
  if (!heldFood) return;
  heldFood.t -= dt;
  player.rig.armR.rotation.x = -1.2 + Math.sin(heldFood.t * 8) * 0.25;
  if (heldFood.t <= 0) {
    player.rig.armR.remove(heldFood.s); heldFood.s.material.map.dispose();
    player.hearts = Math.min(player.maxHearts, player.hearts + 1); updateHUD();
    toast(heldFood.msg); sfx('yum'); mission('eat:' + heldFood.icon); heldFood = null;
  }
}
const SHOP_ITEMS = {
  0: { icon: '🍎', label: 'Comprar maçã', cost: 1, msg: 'Crocante! 🍎 +❤️' },
  1: { icon: '🍔', label: 'Comprar lanche', cost: 3, msg: 'Que lanche gostoso! 🍔 +❤️' },
  2: { icon: '🥐', label: 'Comprar pão', cost: 1, msg: 'Quentinho! 🥐 +❤️' },
  3: { icon: '🍦', label: 'Comprar sorvete', cost: 2, msg: 'Geladinho! 🍦 +❤️' },
  4: { icon: '🍕', label: 'Comprar pizza', cost: 3, msg: 'Hmm, pizza! 🍕 +❤️' },
  5: { icon: '🩺', label: 'Ser curado', cost: 0, heal: true },
  10: { icon: '🦴', label: 'Petisco pro pet', cost: 1, pet: true },
};
function buy(item) {
  if (save.coins < item.cost) { toast(`Precisa de ${item.cost} 🪙. Pegue moedas pela cidade! ✨`); return; }
  if (item.pet && !myPet) { toast('Escolha um pet primeiro! 🐾'); return; }
  save.coins -= item.cost; persist(); updateHUD(); sfx('buy');
  if (item.heal) { player.hearts = player.maxHearts; updateHUD(); toast('💖 Pronto, novinho(a) em folha!'); return; }
  if (item.pet) { petCuddle(myPet); toast(`${myPet.name} amou o petisco! 🦴`); return; }
  holdFood(item.icon, item.msg);
}
// TV ligada: tela colorida que muda de cor
const tvOnMat = new THREE.MeshBasicMaterial({ color: '#ff7ad9' });
function updateTV(t) { tvOnMat.color.setHSL((t * 0.15) % 1, 0.8, 0.6); }
let bathFx = 0;
function takeBath(h) {
  bathFx = 2.5; toast('🛁 Banho de espuma! Que cheirinho bom ✨'); sfx('bubble'); mission('bath');
  for (let i = 0; i < 3; i++) poof({ x: h.spots.bath.x + rand(-1, 1), z: h.spots.bath.z + rand(-0.5, 0.5) }, '#ffffff', 10);
}
function houseActions() {
  for (const h of houses) {
    const s = h.spots, px = player.pos.x, pz = player.pos.z;
    if (Math.abs(px - h.x) > 14 || Math.abs(pz - h.z) > 14) continue;
    if (Math.hypot(px - s.tv.x, pz - s.tv.z) < 3.2) return { icon: '📺', label: h.tvOn ? 'Desligar TV' : 'Ver TV', run: () => { h.tvOn = !h.tvOn; h.tv.material = h.tvOn ? tvOnMat : mat('#2a6adf'); if (h.tvOn) { toast('📺 Passando desenho!'); mission('tv'); } sfx('click'); } };
    if (Math.hypot(px - s.bath.x, pz - s.bath.z) < 2.2) return { icon: '🛁', label: 'Tomar banho', run: () => takeBath(h) };
    if (Math.hypot(px - s.stove.x, pz - s.stove.z) < 2.0) return { icon: '🍳', label: 'Cozinhar', run: () => holdFood('🍳', 'Ovo frito delicioso! 🍳 +❤️') };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Pets: bichinhos que seguem o jogador
// ---------------------------------------------------------------------------
const PET_TYPES = [
  ['nenhum', 'Nenhum', '🚫'], ['cachorro', 'Cachorro', '🐶'], ['gato', 'Gato', '🐱'], ['coelho', 'Coelho', '🐰'],
  ['porquinho', 'Porquinho', '🐷'], ['pinguim', 'Pinguim', '🐧'], ['pintinho', 'Pintinho', '🐥'],
  ['dragao', 'Dragão', '🐲'], ['unicornio', 'Unicórnio', '🦄'], ['urso', 'Ursinho', '🧸'],
];
const PET_COLORS = ['#d9a066', '#8a5a2b', '#f4f4f4', '#333333', '#ff9a3a', '#ffb3d1', '#9ad0ff', '#b05aff', '#2fbf5b', '#ffd34a', '#ff6a5a', '#c0c0c8'];
const PET_DEFAULT_COLOR = { cachorro: '#d9a066', gato: '#ff9a3a', coelho: '#f4f4f4', porquinho: '#ffb3d1', pinguim: '#333333', pintinho: '#ffd34a', dragao: '#ff6a5a', unicornio: '#f4f4f4', urso: '#8a5a2b' };
const petFaceCache = new Map();
function petFace(color, type) {
  const key = color + type;
  if (petFaceCache.has(key)) return petFaceCache.get(key);
  const t = canvasTex(64, 64, (gx, w, h) => {
    gx.fillStyle = color; gx.fillRect(0, 0, w, h);
    if (type === 'pinguim') { gx.fillStyle = '#ffffff'; gx.fillRect(8, 14, 48, 50); }
    for (const ex of [19, 45]) {
      gx.fillStyle = '#1a1a2a'; gx.beginPath(); gx.ellipse(ex, 28, 8, 10, 0, 0, Math.PI * 2); gx.fill();
      gx.fillStyle = '#ffffff'; gx.beginPath(); gx.arc(ex + 3, 24, 3.4, 0, Math.PI * 2); gx.fill();
      gx.beginPath(); gx.arc(ex - 3, 32, 1.6, 0, Math.PI * 2); gx.fill();
    }
    gx.fillStyle = 'rgba(255,110,150,0.55)'; gx.beginPath(); gx.arc(10, 42, 5, 0, 7); gx.arc(54, 42, 5, 0, 7); gx.fill();
    gx.strokeStyle = '#3a2020'; gx.lineWidth = 2.5; gx.beginPath(); gx.arc(32, 41, 5, 0.2, Math.PI - 0.2); gx.stroke();
    if (type === 'cachorro' || type === 'urso' || type === 'gato' || type === 'coelho') { gx.fillStyle = '#3a2020'; gx.beginPath(); gx.ellipse(32, 38, 3.5, 2.5, 0, 0, 7); gx.fill(); }
  });
  t.magFilter = THREE.NearestFilter;
  petFaceCache.set(key, t);
  return t;
}
function makePet(type, color) {
  const g = new THREE.Group(); scene.add(g);
  const body = new THREE.Group(); g.add(body);
  const c = color, cm = mat(c);
  const light = mat(new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.45).getStyle());
  const P = (w, h, d, m, x, y, z, parent = body) => box(w, h, d, m, x, y, z, parent);
  const legs = [], extras = { wings: [], tail: null };
  const head = new THREE.Group(); body.add(head);
  const biped = type === 'pinguim' || type === 'pintinho';
  const faceM = new THREE.MeshLambertMaterial({ map: petFace(c, type) });
  const headBox = (s, x, y, z) => { const m = new THREE.Mesh(boxGeo, [cm, cm, cm, cm, faceM, cm]); m.scale.set(s, s, s); m.position.set(x, y, z); m.castShadow = true; head.add(m); return m; };
  if (biped) {
    const s = type === 'pintinho' ? 0.55 : 0.75;
    P(s, s * 1.1, s * 0.85, cm, 0, s * 0.75, 0);
    if (type === 'pinguim') P(s * 0.7, s * 0.8, 0.05, mat('#ffffff'), 0, s * 0.7, s * 0.43);
    head.position.set(0, s * 1.3 + s * 0.35, 0.02); headBox(s * 0.95, 0, 0, 0);
    P(s * 0.3, s * 0.14, s * 0.3, mat('#ff9a3a'), 0, -0.04, s * 0.55, head);
    for (const sx of [-1, 1]) {
      const f = new THREE.Group(); f.position.set(sx * s * 0.22, s * 0.22, 0); body.add(f);
      box(s * 0.3, s * 0.14, s * 0.42, mat('#ff9a3a'), 0, -s * 0.15, 0.06, f); legs.push(f);
      const wing = new THREE.Group(); wing.position.set(sx * s * 0.52, s * 1.05, 0); body.add(wing);
      box(0.08, s * 0.6, s * 0.45, cm, 0, -s * 0.25, 0, wing); extras.wings.push(wing);
    }
  } else {
    const big = type === 'unicornio' ? 1.25 : type === 'dragao' ? 1.15 : 1;
    const L = 0.95 * big, Wd = 0.62 * big, Hh = 0.5 * big, legH = 0.38 * big;
    P(Wd, Hh, L, cm, 0, legH + Hh / 2, 0);
    head.position.set(0, legH + Hh + 0.12 * big, L / 2 + 0.05);
    headBox(0.62 * big, 0, 0, 0);
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const lg = new THREE.Group(); lg.position.set(sx * Wd * 0.3, legH, sz * L * 0.33); body.add(lg);
      box(0.2 * big, legH, 0.2 * big, type === 'unicornio' ? light : cm, 0, -legH / 2, 0, lg); legs.push(lg);
    }
    const tail = new THREE.Group(); tail.position.set(0, legH + Hh * 0.8, -L / 2); body.add(tail); extras.tail = tail;
    const hs = 0.62 * big;
    if (type === 'cachorro') { for (const sx of [-1, 1]) P(0.14, 0.38, 0.26, mat(new THREE.Color(c).multiplyScalar(0.6).getStyle()), sx * hs * 0.55, -0.02, -0.05, head); P(0.32, 0.2, 0.2, light, 0, -0.17, hs * 0.55, head); box(0.12, 0.12, 0.45, cm, 0, 0.15, -0.15, tail).rotation.x = -0.6; }
    if (type === 'gato') { for (const sx of [-1, 1]) P(0.16, 0.2, 0.1, cm, sx * hs * 0.32, hs * 0.58, 0, head); box(0.1, 0.1, 0.7, cm, 0, 0.25, -0.25, tail).rotation.x = -0.9; }
    if (type === 'coelho') { for (const sx of [-1, 1]) { P(0.13, 0.55, 0.08, cm, sx * hs * 0.22, hs * 0.75, 0, head); P(0.07, 0.4, 0.03, mat('#ffb3d1'), sx * hs * 0.22, hs * 0.75, 0.05, head); } P(0.24, 0.24, 0.2, mat('#ffffff'), 0, 0, -0.05, tail); }
    if (type === 'porquinho') { P(0.3, 0.2, 0.12, mat('#ff8fb8'), 0, -0.1, hs * 0.55, head); for (const sx of [-1, 1]) P(0.16, 0.16, 0.08, cm, sx * hs * 0.32, hs * 0.55, 0, head); P(0.12, 0.12, 0.12, cm, 0, 0.05, -0.05, tail); }
    if (type === 'urso') { for (const sx of [-1, 1]) P(0.2, 0.2, 0.1, cm, sx * hs * 0.4, hs * 0.55, 0, head); P(0.28, 0.2, 0.16, light, 0, -0.14, hs * 0.52, head); P(0.18, 0.18, 0.15, cm, 0, 0, -0.05, tail); }
    if (type === 'unicornio') {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.45, 8), mat('#ffd34a')); horn.position.set(0, hs * 0.72, hs * 0.2); horn.rotation.x = 0.3; head.add(horn);
      const mane = ['#ff7ad9', '#b05aff', '#3aa0ff', '#2fdf5b', '#ffd34a'];
      mane.forEach((mc, i) => { P(0.12, 0.22, 0.16, mat(mc), 0, hs * 0.55 - i * 0.12, -hs * 0.45 - i * 0.02, head); box(0.14, 0.14, 0.2, mat(mc), 0, -i * 0.1, -0.12 - i * 0.04, tail); });
      for (const sx of [-1, 1]) P(0.12, 0.18, 0.08, cm, sx * hs * 0.3, hs * 0.58, -0.1, head);
    }
    if (type === 'dragao') {
      for (const sx of [-1, 1]) { const hn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 6), mat('#fff3c0')); hn.position.set(sx * hs * 0.28, hs * 0.62, -0.08); hn.rotation.x = -0.4; head.add(hn); }
      P(0.36, 0.22, 0.2, cm, 0, -0.12, hs * 0.55, head);
      for (let i = 0; i < 3; i++) P(0.1, 0.16, 0.12, mat('#ffd34a'), 0, legH + Hh + 0.08, 0.3 - i * 0.3);
      box(0.2, 0.2, 0.7, cm, 0, 0, -0.3, tail); box(0.1, 0.22, 0.12, mat('#ffd34a'), 0, 0.12, -0.6, tail);
      for (const sx of [-1, 1]) {
        const wing = new THREE.Group(); wing.position.set(sx * Wd * 0.45, legH + Hh, 0); body.add(wing);
        box(0.9, 0.06, 0.6, mat('#ffd34a'), sx * 0.45, 0, 0, wing); box(0.9, 0.07, 0.15, cm, sx * 0.45, 0.02, 0.25, wing);
        extras.wings.push(wing);
      }
    }
  }
  mergeChildren(body); mergeChildren(head);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group: g, body, head, legs, extras, type, biped };
}
const pets = [];
function createPet(type, color, name, owner) {
  const rig = makePet(type, color);
  const p = { rig, type, name, owner, pos: new THREE.Vector3(), heading: 0, phase: Math.random() * 6, hop: 0, vy: 0, y: 0, wait: 0, target: new THREE.Vector3(), happy: 0 };
  if (name) { p.tag = textSprite(name, owner ? '#ffd34a' : '#fff', 0.7); p.tag.position.y = 2.0; rig.group.add(p.tag); nearTags.push(p.tag); }
  pets.push(p);
  return p;
}
let myPet = null;
function refreshMyPet() {
  if (myPet) { scene.remove(myPet.rig.group); pets.splice(pets.indexOf(myPet), 1); myPet = null; }
  if (!save.pet || save.pet === 'nenhum') return;
  myPet = createPet(save.pet, save.petColor || PET_DEFAULT_COLOR[save.pet], save.petName || 'Pet', true);
  const b = tmpV.set(Math.sin(player.heading), 0, Math.cos(player.heading));
  myPet.pos.set(player.pos.x - b.x * 2, 0, player.pos.z - b.z * 2);
}
// bichinhos da cidade (passeando na praça e no parque)
const WILD_PETS = [['cachorro', '#8a5a2b', 'Totó', 0, 0], ['gato', '#333333', 'Mimi', 0, 0], ['coelho', '#f4f4f4', 'Floquinho', 108, -82], ['pintinho', '#ffd34a', 'Piu', 108, -82], ['porquinho', '#ffb3d1', 'Rosinha', 108, -82], ['cachorro', '#f4f4f4', 'Pipoca', 112, -8], ['gato', '#f4f4f4', 'Neve', -18, 104], ['coelho', '#d9a066', 'Caramelo', -18, 104], ['cachorro', '#333333', 'Pretinho', 116, 104], ['urso', '#d9a066', 'Mel', -100, 118]];
for (const [t, c, n, x, z] of WILD_PETS) { const p = createPet(t, c, n, false); p.home = { x, z }; p.pos.set(x + rand(-6, 6), 0, z + rand(-6, 6)); p.target.copy(p.pos); }
const heartFx = [];
function petHearts(p) {
  for (let i = 0; i < 4; i++) {
    const s = textSprite('❤️', '#fff', 0.8); s.position.set(p.pos.x + rand(-0.5, 0.5), 1.5 + i * 0.2, p.pos.z + rand(-0.5, 0.5)); scene.add(s);
    heartFx.push({ s, life: 1.4 + i * 0.15 });
  }
}
function petCuddle(p) {
  if (p === myPet) mission('cuddle');
  p.happy = 2; p.vy = 6; petHearts(p);
  toast(`${p.name} adorou o carinho! 💛`);
}
function updatePets(dt, t) {
  for (const p of pets) {
    const r = p.rig;
    let speed = 0;
    if (p.owner || p.follow) {
      const hidden = !!player.vehicle || player.sleeping > 0;
      r.group.visible = !hidden;
      if (hidden) { p.pos.set(player.pos.x - 2, 0, player.pos.z); continue; }
      const back = tmpV.set(Math.sin(player.heading), 0, Math.cos(player.heading));
      const tx = player.pos.x - back.x * 2.2 + back.z * 1.0, tz = player.pos.z - back.z * 2.2 - back.x * 1.0;
      const pd = Math.hypot(player.pos.x - p.pos.x, player.pos.z - p.pos.z);
      if (pd > 35) p.pos.set(tx, 0, tz);
      const dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 1.0 && pd > 2.4) {
        const run = Math.min(11, 3 + d * 1.6);
        p.pos.x += dx / d * run * dt; p.pos.z += dz / d * run * dt; speed = run;
        p.heading = angLerp(p.heading, Math.atan2(dx, dz), Math.min(1, dt * 8));
      } else p.heading = angLerp(p.heading, Math.atan2(player.pos.x - p.pos.x, player.pos.z - p.pos.z), Math.min(1, dt * 4));
    } else {
      if (isNight()) { r.group.visible = false; continue; }

      const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz);
      if (p.wait > 0) p.wait -= dt;
      else if (d < 0.5) { p.wait = rand(1, 5); p.target.set(p.home.x + rand(-12, 12), 0, p.home.z + rand(-12, 12)); }
      else { p.pos.x += dx / d * 2.6 * dt; p.pos.z += dz / d * 2.6 * dt; speed = 2.6; p.heading = angLerp(p.heading, Math.atan2(dx, dz), Math.min(1, dt * 6)); }
      if (Math.hypot(player.pos.x - p.pos.x, player.pos.z - p.pos.z) < 4 && p.wait <= 0 && Math.random() < dt * 0.3) { p.wait = 2; p.vy = 5; }
    }
    if (resolveCircle(p.pos, 0.4) && !p.owner) p.target.set(p.home.x + rand(-12, 12), 0, p.home.z + rand(-12, 12));
    // pulinhos e animação
    p.vy -= 22 * dt; p.y = Math.max(0, p.y + p.vy * dt); if (p.y === 0) p.vy = Math.max(0, p.vy);
    p.phase += dt * (speed > 0 ? speed * 2.2 : 3);
    const fly = p.type === 'dragao' ? 0.8 + Math.sin(t * 2.5) * 0.25 : 0;
    const hop = speed > 0 && !p.rig.biped ? Math.abs(Math.sin(p.phase)) * 0.18 : (p.rig.biped && speed > 0 ? Math.abs(Math.sin(p.phase)) * 0.1 : 0);
    r.group.position.set(p.pos.x, p.y + hop + fly, p.pos.z);
    r.group.rotation.y = p.heading;
    const sw = speed > 0 ? Math.sin(p.phase) * 0.7 : 0;
    r.legs.forEach((l, i) => { l.rotation.x = (i % 2 ? -sw : sw) * (fly ? 0.2 : 1); });
    if (r.extras.tail) r.extras.tail.rotation.y = Math.sin(t * (p.happy > 0 ? 18 : 7)) * 0.5;
    r.extras.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * (p.type === 'dragao' ? Math.sin(t * 9) * 0.5 : Math.sin(t * (speed > 0 ? 14 : 3)) * 0.4); });
    r.head.rotation.x = speed > 0 ? 0 : Math.sin(t * 1.3 + p.phase) * 0.08;
    if (p.happy > 0) { p.happy -= dt; r.group.rotation.y += Math.sin(p.happy * 10) * 0.4; }
    applyTrick(p, dt);
  }
  for (const h of [...heartFx]) {
    h.life -= dt; h.s.position.y += dt * 1.2; h.s.material.opacity = Math.min(1, h.life);
    if (h.life <= 0) { scene.remove(h.s); h.s.material.map.dispose(); h.s.material.dispose(); heartFx.splice(heartFx.indexOf(h), 1); }
  }
}

// ---------------------------------------------------------------------------
// Zombies
// ---------------------------------------------------------------------------
const zombies = [];
const zombieLook = { skin: '#7fbf5a', shirt: '#3a6aa0', pants: '#4a3a6a' };
const particles = [];
function poof(pos, color = '#cccccc', n = 14) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    const s = rand(0.2, 0.45); m.scale.set(s, s, s);
    m.position.set(pos.x + rand(-0.5, 0.5), rand(0.5, 2.5), pos.z + rand(-0.5, 0.5));
    scene.add(m);
    particles.push({ m, v: new THREE.Vector3(rand(-3, 3), rand(2, 6), rand(-3, 3)), life: rand(0.6, 1.0) });
  }
}
let zombieSeq = 0;
function spawnZombie(center = player.pos) {
  for (let tries = 0; tries < 10; tries++) {
    const a = Math.random() * Math.PI * 2, d = rand(30, 48);
    const x = center.x + Math.cos(a) * d, z = center.z + Math.sin(a) * d;
    if (Math.abs(x) > WORLD - 6 || Math.abs(z) > WORLD - 6 || inPlaza(x, z) || buildingAt(x, z)) continue;
    const rig = makeRig(zombieLook, true); scene.add(rig.group);
    const zz = { netId: ++zombieSeq, rig, pos: new THREE.Vector3(x, 0, z), hp: 3, heading: 0, knock: new THREE.Vector3(), flash: 0, burn: -1, groan: rand(2, 6) };
    rig.group.position.copy(zz.pos);
    zombies.push(zz);
    return;
  }
}
function killZombie(z, reward = true) {
  if (!zombies.includes(z)) return;
  if (NET.on && !NET.host && z.mirror) { netZombieHit(z, true); NET.zGone.add(z.netId); } // quem criou a sala é quem manda nos zumbis
  poof(z.pos, '#7fbf5a');
  scene.remove(z.rig.group);
  zombies.splice(zombies.indexOf(z), 1);
  if (reward) { save.coins += 1; persist(); updateHUD(); mission('zombie'); }
  sfx('pop');
}

// ---------------------------------------------------------------------------
// Day / night
// ---------------------------------------------------------------------------
const DAY_LENGTH = 360; // seconds per full cycle (dia ~4 min, noite ~2 min)
let timeOfDay = 0.3; // 0..1 ; 0.25 = morning, 0.5 = noon, 0.75 = dusk
let lastPhase = '';
function dayFactor() {
  // 1 = full day, 0 = night
  const t = timeOfDay;
  if (t >= 0.2 && t < 0.72) return 1;
  if (t >= 0.72 && t < 0.8) return 1 - (t - 0.72) / 0.08;
  if (t >= 0.12 && t < 0.2) return (t - 0.12) / 0.08;
  return 0;
}
const isNight = () => timeOfDay >= 0.8 || timeOfDay < 0.12;
function updateDayNight(dt) {
  timeOfDay = (timeOfDay + dt / DAY_LENGTH) % 1;
  const f = dayFactor();
  const a = (timeOfDay - 0.25) * Math.PI * 2; // sun angle
  sun.position.set(player.pos.x + Math.cos(a) * 60, Math.max(8, Math.sin(a) * 80 + 20), player.pos.z + 30);
  sun.target.position.copy(player.pos);
  sun.intensity = 0.25 + 2.2 * f;
  sun.color.set(f > 0.5 ? '#ffffff' : '#9fb4ff');
  hemi.intensity = 0.55 + 0.85 * f;
  updateSky(dt, f, a);
  updateWeather(dt);
  const night = 1 - f;
  lampMat.emissive.setRGB(night, night * 0.85, night * 0.4);
  winMat.emissive.setRGB(night * 0.95, night * 0.72, night * 0.3);
  glassMat.emissive.setRGB(night * 0.6, night * 0.55, night * 0.3);
  headMat.emissive.setRGB(night, night * 0.95, night * 0.7);
  tailMat.emissive.setRGB(night * 0.8, 0, 0);
  for (const l of plazaLights) l.intensity = night * 25;

  const phase = isNight() ? 'noite' : (timeOfDay >= 0.72 ? 'tarde' : 'dia');
  document.getElementById('clockIcon').textContent = phase === 'noite' ? '🌙' : (phase === 'tarde' ? '🌇' : '☀️');
  document.getElementById('clockText').textContent = phase === 'noite' ? 'Noite' : (phase === 'tarde' ? 'Entardecer' : 'Dia');
  if (phase !== lastPhase) {
    if (phase === 'tarde' && save.zombies) toast('🌇 A noite está chegando! Fique perto da praça 🏮');
    if (phase === 'noite' && save.zombies) toast('🧟 Zumbis à solta! A praça e os prédios são seguros');
    if (phase === 'dia' && lastPhase === 'noite') {
      toast('☀️ Bom dia! Os zumbis viraram fumaça');
      for (const z of zombies) z.burn = rand(0, 1.5);
    }
    lastPhase = phase;
  }
  parkLighting();
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
const input = { mx: 0, my: 0, jump: false, attack: false };
const keys = {};
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space') input.jump = true;
  if (e.code === 'KeyF') input.attack = true;
  if (e.code === 'KeyE') doAction();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

let camYaw = 0, camPitch = 0.38, camDist = 11;
let camFreeLook = 0; // seconds since the player last dragged the camera
const joyBase = document.getElementById('joyBase'), joyKnob = document.getElementById('joyKnob');
let joyId = null, joyOrigin = { x: 0, y: 0 }, joyVec = { x: 0, y: 0 }, joyLast = { x: 0, y: 0 };
const camTouches = new Map();
let pinchDist = 0;

// Toque: usamos os eventos de "touch", que sempre trazem a lista de TODOS os dedos na tela.
// Assim, se o navegador perder o "soltou" de um dedo, o joystick percebe e para o personagem.
// Mouse e caneta continuam pelos eventos de ponteiro.
const USE_TOUCH = 'ontouchstart' in window;
function joyStart(id, x, y) {
  joyId = id; joyOrigin = { x, y }; joyLast = { x, y }; joyVec = { x: 0, y: 0 };
  joyBase.style.left = x + 'px'; joyBase.style.top = y + 'px';
  joyBase.classList.remove('hidden'); joyKnob.style.transform = 'translate(-50%,-50%)';
}
function joyMove(x, y) {
  joyLast = { x, y };
  let dx = x - joyOrigin.x, dy = y - joyOrigin.y;
  const d = Math.hypot(dx, dy), max = 55;
  if (d > max) { dx *= max / d; dy *= max / d; }
  joyVec = { x: dx / max, y: dy / max };
  joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
}
function camStart(id, x, y) {
  camTouches.set(id, { x, y });
  if (camTouches.size === 2) { const [a, b] = [...camTouches.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
}
function camMove(id, x, y) {
  const prev = camTouches.get(id);
  camTouches.set(id, { x, y });
  if (camTouches.size === 2) {
    const [a, b] = [...camTouches.values()]; const nd = Math.hypot(a.x - b.x, a.y - b.y);
    camDist = clamp(camDist - (nd - pinchDist) * 0.03, 5, 22); pinchDist = nd;
    return;
  }
  camYaw -= (x - prev.x) * 0.008; camFreeLook = 0;
  camPitch = clamp(camPitch + (y - prev.y) * 0.005, 0.05, 1.3);
}
function resetJoystick() { joyId = null; joyVec = { x: 0, y: 0 }; joyBase.classList.add('hidden'); }
// confere a lista de dedos que ainda estão na tela
function syncTouches(list) {
  const ids = new Set(); for (const t of list) ids.add('t' + t.identifier);
  if (typeof joyId === 'string' && !ids.has(joyId)) resetJoystick();
  for (const id of [...camTouches.keys()]) if (typeof id === 'string' && !ids.has(id)) camTouches.delete(id);
}
canvas.addEventListener('touchstart', e => {
  syncTouches(e.touches);
  for (const t of e.changedTouches) {
    const id = 't' + t.identifier;
    if (t.clientX < window.innerWidth * 0.42 && joyId === null) joyStart(id, t.clientX, t.clientY);
    else camStart(id, t.clientX, t.clientY);
  }
}, { passive: true });
window.addEventListener('touchstart', e => syncTouches(e.touches), { capture: true, passive: true });
window.addEventListener('touchmove', e => {
  syncTouches(e.touches);
  for (const t of e.changedTouches) {
    const id = 't' + t.identifier;
    if (id === joyId) joyMove(t.clientX, t.clientY);
    else if (camTouches.has(id)) camMove(id, t.clientX, t.clientY);
  }
}, { capture: true, passive: true });
function touchEnd(e) {
  for (const t of e.changedTouches) { const id = 't' + t.identifier; if (id === joyId) resetJoystick(); camTouches.delete(id); }
  syncTouches(e.touches);
}
window.addEventListener('touchend', touchEnd, { capture: true, passive: true });
window.addEventListener('touchcancel', touchEnd, { capture: true, passive: true });
// mouse e caneta
const skipPointer = (e) => USE_TOUCH && e.pointerType === 'touch';
canvas.addEventListener('pointerdown', e => {
  if (skipPointer(e)) return;
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType !== 'mouse' && e.clientX < window.innerWidth * 0.42 && joyId === null) joyStart(e.pointerId, e.clientX, e.clientY);
  else camStart(e.pointerId, e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', e => {
  if (skipPointer(e)) return;
  if (e.pointerId === joyId) joyMove(e.clientX, e.clientY);
  else if (camTouches.has(e.pointerId)) camMove(e.pointerId, e.clientX, e.clientY);
});
function endPointer(e) {
  if (skipPointer(e)) return;
  if (e.pointerId === joyId) resetJoystick();
  camTouches.delete(e.pointerId);
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('lostpointercapture', endPointer);
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
window.addEventListener('blur', () => { resetJoystick(); camTouches.clear(); for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) { resetJoystick(); camTouches.clear(); } });
canvas.addEventListener('wheel', e => { camDist = clamp(camDist + e.deltaY * 0.01, 5, 22); }, { passive: true });

function holdButton(el, onDown) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); onDown(); });
}
holdButton(document.getElementById('btnJump'), () => { input.jump = true; });
for (const [id, k] of [['btnJump', 'up'], ['btnAttack', 'down']]) {
  const b = document.getElementById(id);
  b.addEventListener('pointerdown', () => { held[k] = true; });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => { held[k] = false; });
}
holdButton(document.getElementById('btnAttack'), () => { input.attack = true; });
holdButton(document.getElementById('btnAction'), () => doAction());

// ---------------------------------------------------------------------------
// Gestos (dançar, acenar...), musiquinha do rádio e foto
// ---------------------------------------------------------------------------
const EMOTES = [
  { id: 'danca', icon: '💃', label: 'Dançar', dur: 0 },
  { id: 'acenar', icon: '👋', label: 'Tchau', dur: 2.2 },
  { id: 'palmas', icon: '👏', label: 'Palmas', dur: 2.5 },
  { id: 'alegria', icon: '🎉', label: 'Eba!', dur: 2.6 },
  { id: 'rir', icon: '😂', label: 'Rir', dur: 2.2 },
  { id: 'sentar', icon: '🧘', label: 'Sentar', dur: 0 },
];
function emotePose(rig, id, t, heading, baseY) {
  const g = rig.group;
  g.rotation.set(0, heading, 0); g.position.y = baseY;
  rig.armL.rotation.z = 0; rig.armR.rotation.z = 0;
  if (id === 'danca') {
    const s = Math.sin(t * 6);
    g.position.y = baseY + Math.abs(s) * 0.22; g.rotation.y = heading + Math.sin(t * 3) * 0.45;
    rig.armL.rotation.x = s * 1.4 - 1.5; rig.armR.rotation.x = -s * 1.4 - 1.5;
    rig.legL.rotation.x = Math.max(0, s) * -0.6; rig.legR.rotation.x = Math.max(0, -s) * -0.6;
  } else if (id === 'acenar') {
    rig.armR.rotation.x = -2.8; rig.armR.rotation.z = Math.sin(t * 10) * 0.45;
  } else if (id === 'palmas') {
    const c = Math.abs(Math.sin(t * 7));
    rig.armL.rotation.x = -1.4; rig.armR.rotation.x = -1.4; rig.armL.rotation.z = -0.15 - c * 0.35; rig.armR.rotation.z = 0.15 + c * 0.35;
  } else if (id === 'alegria') {
    g.position.y = baseY + Math.abs(Math.sin(t * 5)) * 1.1;
    rig.armL.rotation.x = -2.9; rig.armR.rotation.x = -2.9; rig.armL.rotation.z = -0.3; rig.armR.rotation.z = 0.3;
  } else if (id === 'rir') {
    g.rotation.z = Math.sin(t * 22) * 0.07; g.rotation.x = -0.15;
    rig.armL.rotation.x = -0.7; rig.armR.rotation.x = -0.7; rig.armL.rotation.z = 0.4; rig.armR.rotation.z = -0.4;
  } else if (id === 'sentar') {
    g.position.y = baseY - 0.62; rig.legL.rotation.x = -1.5; rig.legR.rotation.x = -1.5; rig.armL.rotation.x = -0.25; rig.armR.rotation.x = -0.25;
  }
}
const DANCE_LINES = ['Eba! Vamos dançar! 💃', 'Olha meu passinho! 🕺', 'Que música boa! 🎶', 'Dança comigo! 😄'];
function startEmote(id) {
  const e = EMOTES.find(x => x.id === id); if (!e) return;
  if (player.vehicle || player.ride || player.sleeping > 0 || player.movie || player.slide || fishing || swimming) { toast('Primeiro saia daí para fazer o gesto 🙂'); return; }
  stopEmote();
  const s = textSprite(e.icon, '#fff', 1.2); s.position.y = 4.3; player.rig.group.add(s);
  player.emote = { id, t: 0, dur: e.dur, s };
  audioOn(); sfx('pop');
  if (id === 'alegria') poof(player.pos, '#ffd34a', 16);
  if (id === 'rir') sayOver(player, 'Hahaha! 😂');
  let joined = 0;
  for (const k of kids) {
    const d = Math.hypot(k.pos.x - player.pos.x, k.pos.z - player.pos.z);
    if (k.hurt || d > 14) continue;
    if (id === 'danca') { k.emote = { id: 'danca', t: rand(6, 10), ph: rand(0, 3) }; joined++; if (joined <= 2) kidSay(k, randOf(DANCE_LINES)); }
    else if (id === 'acenar' && d < 11) { k.emote = { id: 'acenar', t: 2, ph: rand(0, 3) }; if (joined++ < 1) kidSay(k, 'Tchau! 👋'); }
    else if (id === 'alegria' && d < 11) { k.emote = { id: 'alegria', t: 2.4, ph: rand(0, 3) }; }
    else if (id === 'palmas' && d < 11) { k.emote = { id: 'palmas', t: 2.4, ph: rand(0, 3) }; }
  }
  if (id === 'danca' && joined) mission('dance');
  if (id === 'acenar' && joined) mission('wave');
}
function stopEmote() {
  const e = player.emote; if (!e) return;
  player.rig.group.remove(e.s); e.s.material.map.dispose();
  player.rig.armL.rotation.z = 0; player.rig.armR.rotation.z = 0; player.rig.group.rotation.set(0, player.heading, 0);
  player.emote = null;
}
function updateEmote(dt, mag) {
  const e = player.emote; if (!e) return false;
  if (mag > 0.3 || input.jump) { stopEmote(); return false; }
  e.t += dt;
  if (e.dur && e.t > e.dur) { stopEmote(); return false; }
  e.s.position.y = 4.3 + Math.sin(e.t * 3) * 0.12;
  if (e.id === 'palmas' && Math.floor(e.t * 7 / Math.PI) !== Math.floor((e.t - dt) * 7 / Math.PI)) tone(1600 + Math.random() * 300, 0.04, 'square', 0.04);
  player.rig.group.position.copy(player.pos);
  animateRig(player.rig, 0, dt);
  emotePose(player.rig, e.id, e.t, player.heading, player.pos.y);
  camFreeLook += dt;
  return true;
}
// menu de gestos
{
  const btn = document.createElement('button'); btn.id = 'btnEmote'; btn.textContent = '😀'; btn.title = 'Gestos';
  document.getElementById('actionBtns').appendChild(btn);
  const menu = document.createElement('div'); menu.id = 'emoteMenu'; menu.className = 'hidden';
  for (const e of EMOTES) {
    const b = document.createElement('button'); b.innerHTML = `${e.icon}<span>${e.label}</span>`;
    b.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); menu.classList.add('hidden'); startEmote(e.id); });
    menu.appendChild(b);
  }
  document.body.appendChild(menu);
  btn.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); audioOn(); sfx('click'); menu.classList.toggle('hidden'); });
  window.addEventListener('keydown', ev => { const n = +ev.key; if (n >= 1 && n <= EMOTES.length && document.activeElement.tagName !== 'INPUT') startEmote(EMOTES[n - 1].id); });
}
// musiquinha alegre feita na hora (carros, barcos e dança)
const music = { next: 0, step: 0, mel: 0 };
const midiF = (m) => 440 * Math.pow(2, (m - 69) / 12);
const PROG = [0, 7, 9, 5], PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
function updateMusic() {
  const want = actx && save.sound && save.radio !== false && (player.vehicle || (player.emote && player.emote.id === 'danca') || (party && party.phase === 'fun') || (PRIS.on && PRIS.stage === 'lobby'));
  if (!want) { music.next = 0; return; }
  const now = actx.currentTime;
  if (music.next < now) music.next = now + 0.05;
  while (music.next < now + 0.35) {
    const st = music.step, when = music.next - now, root = 48 + PROG[Math.floor(st / 8) % 4];
    if (st % 4 === 0) tone(110, 0.14, 'sine', 0.11, when, -60);
    if (st % 8 === 0 || st % 8 === 3) tone(midiF(root - 12), 0.32, 'triangle', 0.08, when);
    if (st % 4 === 2) for (const iv of [12, 16, 19]) tone(midiF(root + iv - (PROG[Math.floor(st / 8) % 4] === 9 ? (iv === 16 ? 1 : 0) : 0)), 0.1, 'square', 0.018, when);
    if (st % 2 === 1) tone(9000, 0.025, 'square', 0.008, when);
    if (Math.random() < 0.55) { music.mel = clamp(music.mel + Math.floor(rand(-2, 3)), 0, PENTA.length - 1); tone(midiF(72 + PENTA[music.mel]), 0.18, 'triangle', 0.035, when); }
    music.step++; music.next += 0.24;
  }
}
// botão da câmera: 1ª pessoa (olhos do boneco) ou 3ª pessoa (câmera atrás)
const viewBtn = document.createElement('button'); viewBtn.id = 'btnView'; viewBtn.title = 'Trocar câmera: 1ª ou 3ª pessoa'; viewBtn.innerHTML = '🧍<b>3ª</b>';
document.body.appendChild(viewBtn);
viewBtn.addEventListener('pointerdown', ev => {
  ev.preventDefault(); ev.stopPropagation(); audioOn();
  save.view = fpOn ? 'tp' : 'fp'; persist(); sfx('pop');
  toast(save.view === 'fp' ? '👁️ Primeira pessoa: você vê pelos olhos do boneco' : '🧍 Terceira pessoa: a câmera fica atrás do boneco');
});
// foto
{
  const btn = document.createElement('button'); btn.id = 'btnPhoto'; btn.textContent = '📷'; btn.title = 'Tirar foto';
  document.body.appendChild(btn);
  const flash = document.createElement('div'); flash.id = 'photoFlash'; document.body.appendChild(flash);
  let shots = 0;
  btn.addEventListener('pointerdown', ev => {
    ev.preventDefault(); ev.stopPropagation(); audioOn();
    for (const k of kids) if (!k.hurt && Math.hypot(k.pos.x - player.pos.x, k.pos.z - player.pos.z) < 14) { k.emote = { id: 'alegria', t: 1.6, ph: rand(0, 3) }; }
    setTimeout(() => {
      renderer.render(scene, camera);
      canvas.toBlob(blob => {
        if (!blob) return;
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `vila-gabi-foto-${Date.now()}.png`; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }, 'image/png');
      flash.style.transition = 'none'; flash.style.opacity = '0.9';
      requestAnimationFrame(() => { flash.style.transition = 'opacity .5s'; flash.style.opacity = '0'; });
      tone(1800, 0.05, 'square', 0.05); tone(900, 0.08, 'square', 0.05, 0.06);
      shots++; toast(shots === 1 ? '📸 Xiiis! Foto salva nos Downloads' : '📸 Foto salva!'); mission('photo');
    }, 350);
  });
}

// ---------------------------------------------------------------------------
// Context action (enter car, move into house...)
// ---------------------------------------------------------------------------
let currentAction = null;
const btnAction = document.getElementById('btnAction');
// ---------------------------------------------------------------------------
// Trabalhos das profissões: cada profissão tem uma tarefa com alvo marcado
// ---------------------------------------------------------------------------
let task = null, taskCd = 3;
const beacon = new THREE.Group(); beacon.userData.noBatch = true; beacon.visible = false; scene.add(beacon);
{
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 40, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe04a', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  col.position.y = 20; beacon.add(col);
}
let beaconIcon = null;
const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.0, 4).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe04a' }));
pointer.visible = false; pointer.userData.noBatch = true; scene.add(pointer);
const jobHud = document.createElement('div');
jobHud.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:#1d2b3ae6;color:#fff;font:bold 18px sans-serif;padding:8px 16px;border-radius:14px;z-index:6;display:none;max-width:52vw;text-align:center;border:3px solid #ffe04a';
document.body.appendChild(jobHud);
const FACTS = ['Hoje a aula foi sobre dinossauros! 🦕', 'Aprendemos que as abelhas fazem mel! 🐝', 'A aula foi sobre os planetas! 🪐', 'Hoje contamos até 100! 🔢', 'Aprendemos as cores do arco-íris! 🌈', 'A aula foi sobre o fundo do mar! 🐙', 'Hoje plantamos sementes! 🌱'];
function sidewalkSpot(minD, maxD) {
  for (let i = 0; i < 40; i++) {
    const [x, z] = segPoint(randOf(roadSegs), rand(0.1, 0.9), Math.random() < 0.5 ? 1 : -1);
    const d = Math.hypot(x - player.pos.x, z - player.pos.z);
    if (d < minD || d > maxD || buildingAt(x, z)) continue;
    const p = new THREE.Vector3(x, 0, z), q = p.clone(); resolveCircle(q, 0.6);
    if (q.distanceTo(p) < 0.05) return p;
  }
  return new THREE.Vector3(player.pos.x + 20, 0, player.pos.z);
}
function setBeaconIcon(icon) {
  if (beaconIcon) { beacon.remove(beaconIcon); beaconIcon.material.map.dispose(); }
  beaconIcon = textSprite(icon, '#fff', 1.6); beaconIcon.position.y = 6; beacon.add(beaconIcon);
}
function makeFire() {
  const g = new THREE.Group(); g.userData.noBatch = true;
  const fm = [new THREE.MeshBasicMaterial({ color: '#ff5a1a' }), new THREE.MeshBasicMaterial({ color: '#ffb42a' }), new THREE.MeshBasicMaterial({ color: '#ffe45a' })];
  g.userData.flames = [];
  for (let i = 0; i < 7; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(rand(0.4, 0.7), rand(1.4, 2.4), 6), fm[i % 3]);
    f.position.set(rand(-1, 1), 1, rand(-0.6, 0.6)); g.add(f); g.userData.flames.push(f);
  }
  g.userData.smoke = [];
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: '#7a7a80', transparent: true, opacity: 0.5 })); s.position.y = 2 + i; g.add(s); g.userData.smoke.push(s); }
  scene.add(g); return g;
}
function makeWorksite() {
  const g = new THREE.Group(); g.userData.noBatch = true;
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1.0, 16), mat('#2a2622')); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.09; g.add(hole);
  for (const [x, z] of [[-1.5, 0], [1.5, 0], [0, 1.5]]) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 8), mat('#ff7a1a')); c.position.set(x, 0.4, z); g.add(c);
    box(0.5, 0.1, 0.5, '#ffffff', x, 0.45, z, g, false);
  }
  scene.add(g); return g;
}
// pontos de ônibus pela cidade (para o trabalho de motorista)
const BUS_STOPS = (() => {
  const out = [], g = new THREE.Group(); g.userData.noBatch = true; scene.add(g);
  for (const s of roadSegs) {
    const len = s.h ? Math.abs(s.x2 - s.x1) : Math.abs(s.z2 - s.z1);
    if (len < 50 || out.length >= 7) continue;
    for (const t of [0.3, 0.7]) {
      const side = (out.length % 2) ? -1 : 1, [x, z] = segPoint(s, t, side);
      if (Math.abs(x) > WORLD - 12 || Math.abs(z) > WORLD - 12 || buildingAt(x, z) || inPlaza(x, z) || inLake(x, z, 4)) continue;
      if (out.some(o => Math.hypot(o.x - x, o.z - z) < 45)) continue;
      const q = new THREE.Vector3(x, 0, z); resolveCircle(q, 0.8); if (Math.hypot(q.x - x, q.z - z) > 0.05) continue;
      const ox = s.h ? 0 : side, oz = s.h ? side : 0, ax = s.h ? 1 : 0, az = s.h ? 0 : 1;
      const bx = x + ox * 0.9, bz = z + oz * 0.9;
      const wpx = s.h ? 3.2 : 0.12, wpz = s.h ? 0.12 : 3.2;
      box(wpx, 1.8, wpz, '#9fd4ff', bx, 1.3, bz, g, false);
      box(s.h ? 3.6 : 1.6, 0.14, s.h ? 1.6 : 3.6, '#2a7a5a', x + ox * 0.4, 2.3, z + oz * 0.4, g);
      for (const k of [-1.6, 1.6]) box(0.12, 2.3, 0.12, '#555b63', bx + ax * k, 1.15, bz + az * k, g, false);
      box(s.h ? 2.6 : 0.5, 0.12, s.h ? 0.5 : 2.6, '#8a5a2b', x + ox * 0.55, 0.55, z + oz * 0.55, g, false);
      box(0.1, 2.8, 0.1, '#555b63', x - ox * 0.3 + ax * 2.3, 1.4, z - oz * 0.3 + az * 2.3, g, false);
      const sg = textSprite('🚏', '#fff', 1.1); sg.position.set(x - ox * 0.3 + ax * 2.3, 3.3, z - oz * 0.3 + az * 2.3); scene.add(sg);
      out.push({ x, z, n: out.length + 1 });
    }
  }
  mergeChildren(g);
  return out;
})();
function spawnPassengers(st, n, line) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const rig = makeRig(randomLook()); rig.group.scale.multiplyScalar(0.85); scene.add(rig.group);
    const o = { rig, bubble: null, bubbleT: 0 };
    rig.group.position.set(st.x + (i - (n - 1) / 2) * 1.1, 0, st.z); rig.group.rotation.y = Math.random() * 6;
    if (line && i === 0) sayOver(o, line, 4);
    list.push(o);
  }
  return list;
}
function removePassengers(list) { for (const o of list || []) { poof(o.rig.group.position, '#ffffff', 5); scene.remove(o.rig.group); } }
function newTask() {
  const job = save.job;
  if (save.jobTasks === false) return null;
  if (job === 'cozinheiro') return { kind: 'pizza', stage: 0, icon: '🍕', reward: 3, text: 'Pegue a pizza na Pizzaria 🍕', target: () => places.pizzaria };
  if (job === 'bombeiro') {
    const list = buildings.filter(b => b.kind !== 'garage' && b.door && Math.hypot(b.door.x - player.pos.x, b.door.z - player.pos.z) > 25);
    const b = randOf(list), fire = makeFire();
    { const i = b.inner, cx = (i.minX + i.maxX) / 2, cz = (i.minZ + i.maxZ) / 2, dx = b.door.x - cx, dz = b.door.z - cz;
      const ox = Math.abs(dx) * (i.maxZ - i.minZ) > Math.abs(dz) * (i.maxX - i.minX) ? Math.sign(dx) : 0, oz = ox ? 0 : Math.sign(dz);
      fire.position.set(b.door.x + ox * 2.2, 0, b.door.z + oz * 2.2); }
    return { kind: 'fogo', hp: 5, fire, icon: '🔥', reward: 4, text: `Fogo em ${b.name || 'uma casa'}! Corra para apagar 🚒`, target: () => fire.position };
  }
  if (job === 'medico') {
    const k = randOf(kids.filter(k => !k.tag)); k.hurt = true; k.follow = 0; kidSay(k, 'Ai, machuquei o joelho! 🤕');
    return { kind: 'dodoi', kid: k, icon: '🩹', reward: 3, text: `${k.name} se machucou! Vá cuidar 🩹`, target: () => k.pos };
  }
  if (job === 'policial') {
    const p = sidewalkSpot(40, 120), cat = createPet('gato', randOf(['#ff9a3a', '#f4f4f4', '#555555', '#d9a066']), 'Gatinho perdido', false);
    cat.home = p.clone(); cat.pos.copy(p); cat.target.copy(p); cat.lost = true;
    return { kind: 'gato', stage: 0, cat, icon: '🐱', reward: 4, text: 'Um gatinho se perdeu! Ache ele 🐱', target: () => cat.pos };
  }
  if (job === 'construtor') {
    const p = sidewalkSpot(30, 110), site = makeWorksite(); site.position.copy(p);
    return { kind: 'obra', hp: 3, site, icon: '🚧', reward: 3, text: 'Tem um buraco na calçada! Vá consertar 🔨', target: () => site.position };
  }
  if (job === 'motorista') {
    const bus = () => vehicles.find(v => v.type === 'onibus' && v.owned) || vehicles.find(v => v.type === 'onibus');
    const inBus = () => player.vehicle && player.vehicle.type === 'onibus';
    const far = BUS_STOPS.filter(s => Math.hypot(s.x - player.pos.x, s.z - player.pos.z) > 30);
    const a = randOf(far.length ? far : BUS_STOPS), b = randOf(BUS_STOPS.filter(s => s !== a && Math.hypot(s.x - a.x, s.z - a.z) > 60)) || BUS_STOPS.find(s => s !== a);
    const t = { kind: 'onibus', stage: 0, a, b, icon: '🚌', reward: 5, text: 'Entre no ônibus 🚌 e vá até o ponto 🚏', pax: spawnPassengers(a, 3, 'Ônibus, vem! 🚌') };
    t.target = () => !inBus() ? bus().pos : (t.stage === 0 ? a : b);
    t.inBus = inBus;
    return t;
  }
  if (job === 'salvavidas') {
    let p = null;
    for (let i = 0; i < 30 && !p; i++) { const an = rand(0, 6.28), r = Math.sqrt(Math.random()) * 0.75, x = LAKE.x + Math.cos(an) * LAKE.rx * r, z = LAKE.z + Math.sin(an) * LAKE.rz * r; if (Math.hypot(x - DOCK.x, z - DOCK.z2) > 8) p = new THREE.Vector3(x, 0, z); }
    const rig = makeRig(randomLook()); rig.group.scale.multiplyScalar(0.85); scene.add(rig.group);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.22, 8, 18), mat('#ff5a1a')); ring.rotation.x = Math.PI / 2; ring.position.y = 0.95; rig.group.add(ring);
    const who = { rig, bubble: null, bubbleT: 0, pos: p }; sayOver(who, 'Socorro! Me ajuda! 🛟', 4);
    return { kind: 'resgate', who, icon: '🛟', reward: 4, text: 'Alguém precisa de ajuda no lago! Nade ou vá de barco 🛟', target: () => p };
  }
  if (job === 'carteiro') {
    const hs = houses.filter(h => h.idx !== save.home).sort(() => Math.random() - 0.5).slice(0, 3);
    holdFood('✉️', ''); heldFood.t = 9999;
    const t = { kind: 'cartas', n: 0, hs, icon: '✉️', reward: 4, text: `Entregue a carta na Casa ${hs[0].idx + 1} ✉️ (1 de 3)` };
    t.target = () => t.hs[t.n].b.door;
    return t;
  }
  if (job === 'professor') return { kind: 'aula', icon: '📚', reward: 2, text: 'Hora de dar aula na Escola 🏫', target: () => places.escola };
  if (job === 'piloto') {
    const pts = [[60, 16, -150], [135, 22, -95], [110, 24, 0], [20, 22, 40]];
    const rings = pts.map(([x, y, z], i) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(6, 0.45, 8, 28), new THREE.MeshBasicMaterial({ color: i === 0 ? '#ffe04a' : '#ff7ad9' }));
      r.position.set(x, y, z); r.userData.noBatch = true; scene.add(r); return r;
    });
    rings.forEach((r, i) => { const n = rings[i + 1] || rings[i - 1]; r.lookAt(n.position.x, r.position.y, n.position.z); });
    return { kind: 'voo', ring: 0, rings, icon: '⭕', reward: 6, text: 'Voe pelos 4 anéis no céu! Pegue o avião ✈️', target: () => player.vehicle && player.vehicle.def.fly ? rings[task.ring].position : (vehicles.find(v => v.def.fly === 'plane') || { pos: places.aeroporto }).pos };
  }
  return null;
}
function clearTask() {
  if (!task) return;
  if (task.fire) scene.remove(task.fire);
  if (task.site) scene.remove(task.site);
  if (task.rings) task.rings.forEach(r => scene.remove(r));
  if (task.cat) { scene.remove(task.cat.rig.group); pets.splice(pets.indexOf(task.cat), 1); }
  if (task.kid) task.kid.hurt = false;
  if (task.pax) removePassengers(task.pax);
  if (task.who) scene.remove(task.who.rig.group);
  if (task.kind === 'cartas' && heldFood) { player.rig.armR.remove(heldFood.s); heldFood = null; }
  task = null; beacon.visible = false; pointer.visible = false; jobHud.style.display = 'none';
}
function finishTask(msg) {
  const r = task.reward;
  clearTask();
  save.coins += r; save.jobsDone = (save.jobsDone || 0) + 1; addXp(4); persist(); updateHUD();
  toast(`${msg} +${r} 🪙`); sfx('yay'); poof(player.pos, '#ffd34a', 16); mission('job');
  taskCd = 5;
}
function jobAction() {
  if (!task) return null;
  const tg = task.target(), d = Math.hypot(player.pos.x - tg.x, player.pos.z - tg.z);
  if (task.kind === 'pizza') {
    if (task.stage === 0 && d < 4) return { icon: '🍕', label: 'Pegar pizza', run: () => {
      task.stage = 1; holdFood('📦', 'Ops, era para entregar! 😋'); heldFood.t = 9999;
      const h = randOf(houses.filter(h => h.idx !== save.home)); task.house = h;
      task.text = `Entregue a pizza na Casa ${h.idx + 1} 🏠`; task.target = () => h.b.door; sfx('buy');
    } };
    if (task.stage === 1 && d < 3.5) return { icon: '📦', label: 'Entregar pizza', run: () => {
      if (heldFood) { player.rig.armR.remove(heldFood.s); heldFood = null; }
      finishTask('🍕 Pizza entregue quentinha!');
    } };
  }
  if (task.kind === 'fogo' && d < 8) return { icon: '💦', label: 'Jogar água', run: () => {
    task.hp--; player.rig.attack = 0.3;
    for (let i = 1; i <= 4; i++) poof({ x: player.pos.x + (tg.x - player.pos.x) * i / 4, z: player.pos.z + (tg.z - player.pos.z) * i / 4 }, '#7fd0ff', 5);
    sfx('bubble');
    if (task.hp <= 0) finishTask('🚒 Fogo apagado! Você é um herói!');
  } };
  if (task.kind === 'dodoi' && d < 2.8) return { icon: '🩹', label: 'Cuidar', run: () => {
    const k = task.kid; kidSay(k, 'Obrigado! Já sarou! 💖'); k.follow = 10;
    finishTask(`🩹 Você cuidou de ${k.name}!`);
  } };
  if (task.kind === 'gato') {
    if (task.stage === 0 && d < 2.5) return { icon: '🐱', label: 'Pegar gatinho', run: () => {
      task.stage = 1; task.cat.follow = true; task.text = 'Leve o gatinho para o Pet Shop 🐾'; task.target = () => places.petshop; sfx('buy');
    } };
    if (task.stage === 1 && d < 4) return { icon: '🐾', label: 'Entregar gatinho', run: () => finishTask('🐱 O gatinho voltou para casa!') };
  }
  if (task.kind === 'obra' && d < 2.8) return { icon: '🔨', label: 'Consertar', run: () => {
    task.hp--; player.rig.attack = 0.3; poof(tg, '#c8b89a', 8); sfx('click');
    if (task.hp <= 0) finishTask('🔨 Calçada consertada!');
  } };
  if (task.kind === 'resgate' && d < 2.8) return { icon: '🛟', label: 'Salvar', run: rescueSwimmer };
  if (task.kind === 'cartas' && d < 3.5) return { icon: '✉️', label: 'Entregar carta', run: () => {
    task.n++; sfx('buy'); poof(tg, '#ffffff', 8);
    if (task.n >= 3) { finishTask('📮 Todas as cartas entregues!'); return; }
    task.text = `Entregue a carta na Casa ${task.hs[task.n].idx + 1} ✉️ (${task.n + 1} de 3)`; toast('✉️ Carta entregue!');
  } };
  if (task.kind === 'aula' && d < 4) return { icon: '📚', label: 'Dar aula', run: () => {
    for (const k of kids) if (k.pos.distanceTo(player.pos) < 30) kidSay(k, 'Aprendi! 📚');
    finishTask(randOf(FACTS));
  } };
  return null;
}
function rescueSwimmer() {
  const w = task.who; task.who = null;
  w.rig.group.remove(w.rig.group.children.find(c => c.geometry && c.geometry.type === 'TorusGeometry'));
  w.rig.group.position.set(DOCK.x + 6, 0, 134.5); w.rig.group.rotation.y = Math.PI; poof(w.rig.group.position, '#cfeeff', 12);
  sayOver(w, 'Obrigado, salva-vidas! 💖', 4); setTimeout(() => scene.remove(w.rig.group), 5000);
  finishTask('🛟 Você salvou alguém no lago!');
}
const _pq = new THREE.Vector3();
function updateTask(dt, t) {
  if (!task) {
    if (save.job === 'cidadao' || save.jobTasks === false) return;
    taskCd -= dt;
    if (taskCd <= 0 && started) {
      task = newTask(); taskCd = 5;
      if (task) { setBeaconIcon(task.icon); toast(`${JOBS[save.job].icon} Novo trabalho: ${task.text}`); sfx('click'); }
    }
    return;
  }
  if (task.kind === 'onibus') {
    for (const o of task.pax) tickBubble(o, dt);
    if (task.inBus()) {
      const v = player.vehicle, st = task.stage === 0 ? task.a : task.b;
      task.text = task.stage === 0 ? `Vá até o ponto 🚏 ${task.a.n} buscar os passageiros` : `Leve os passageiros até o ponto 🚏 ${task.b.n}`;
      if (Math.hypot(v.pos.x - st.x, v.pos.z - st.z) < 8 && Math.abs(v.speed) < 7) {
        if (task.stage === 0) { removePassengers(task.pax); task.pax = []; task.stage = 1; sfx('door'); toast('👧👦 Passageiros embarcaram! Agora leve até o outro ponto 🚏'); }
        else { const left = spawnPassengers(task.b, 3, 'Obrigado, motorista! 🚌'); setTimeout(() => removePassengers(left), 4500); finishTask('🚌 Passageiros entregues!'); return; }
      }
    } else task.text = task.stage === 0 ? 'Entre no ônibus 🚌 e vá até o ponto 🚏' : 'Volte para o ônibus 🚌, os passageiros estão esperando!';
  }
  if (task.kind === 'resgate' && task.who) {
    const w = task.who; tickBubble(w, dt);
    w.rig.group.position.set(w.pos.x, -0.85 + Math.sin(t * 3) * 0.06, w.pos.z);
    w.rig.armL.rotation.x = -2.6 + Math.sin(t * 8) * 0.4; w.rig.armR.rotation.x = -2.6 - Math.sin(t * 8) * 0.4;
    if (w.bubbleT <= 0 && Math.random() < dt * 0.3) sayOver(w, randOf(['Socorro! 🛟', 'Me ajuda! 😟', 'Aqui! Aqui!']), 4);
    if (player.vehicle && player.vehicle.boat && Math.hypot(player.vehicle.pos.x - w.pos.x, player.vehicle.pos.z - w.pos.z) < 4.5) { rescueSwimmer(); return; }
  }
  // pilotos: passar pelos anéis
  if (task.kind === 'voo' && player.vehicle && player.vehicle.def.fly) {
    task.text = `Voe pelos anéis no céu! ⭕ ${task.ring}/4`;
    const r = task.rings[task.ring];
    r.rotation.z += dt;
    if (player.vehicle.pos.distanceTo(r.position) < 7.5) {
      r.visible = false; task.ring++; sfx('coin');
      if (task.ring >= 4) { finishTask('✈️ Voo perfeito pelos anéis!'); return; }
      task.rings[task.ring].material.color.set('#ffe04a');
    }
  }
  if (task.fire) {
    const s = Math.max(0.25, task.hp / 5);
    task.fire.userData.flames.forEach((f, i) => { f.scale.set(s, s * (0.8 + Math.sin(t * 12 + i * 2) * 0.25), s); });
    task.fire.userData.smoke.forEach((m, i) => { m.position.y = 2 + ((t * 1.2 + i) % 5); m.material.opacity = 0.5 * (1 - ((t * 1.2 + i) % 5) / 5) * s; });
  }
  const tg = task.target();
  const ty = task.kind === 'voo' && player.vehicle && player.vehicle.def.fly ? tg.y : 0;
  beacon.visible = true; beacon.position.set(tg.x, ty ? ty - 20 : 0, tg.z);
  if (beaconIcon) beaconIcon.position.y = (ty ? 20 : 6) + Math.sin(t * 3) * 0.4;
  const d = Math.hypot(tg.x - player.pos.x, tg.z - player.pos.z);
  pointer.visible = d > 9;
  if (pointer.visible) {
    const base = player.vehicle ? player.vehicle.pos : player.pos;
    pointer.position.set(base.x, base.y + (player.vehicle ? 5 : 4.4), base.z);
    pointer.lookAt(_pq.set(tg.x, pointer.position.y, tg.z));
  }
  jobHud.style.display = 'block';
  jobHud.textContent = `${JOBS[save.job].icon} ${task.text} • ${Math.round(d)} m`;
}

// ---- Sessão de cinema: um desenho curtinho feito na hora --------------------
const movieCanvas = document.createElement('canvas'); movieCanvas.width = 320; movieCanvas.height = 110;
const movieTex = new THREE.CanvasTexture(movieCanvas); movieTex.colorSpace = THREE.SRGBColorSpace;
function drawMovie(t) {
  const g = movieCanvas.getContext('2d'), w = 320, h = 110;
  const scene = Math.floor(t / 8) % 3, k = (t % 8) / 8;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, scene === 2 ? '#1a1850' : '#6ec8ff'); sky.addColorStop(1, scene === 2 ? '#6a3a9a' : '#c8f0ff');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  if (scene === 2) { g.fillStyle = '#fff'; for (let i = 0; i < 25; i++) g.fillRect((i * 53) % w, (i * 29) % 60, 2, 2); g.fillStyle = '#fff6c0'; g.beginPath(); g.arc(270, 22, 12, 0, 7); g.fill(); }
  else { g.fillStyle = '#ffd34a'; g.beginPath(); g.arc(40, 24, 13, 0, 7); g.fill(); g.fillStyle = '#fff'; for (const cx of [100, 210]) { const x = (cx + t * 8) % (w + 60) - 30; g.beginPath(); g.arc(x, 22, 10, 0, 7); g.arc(x + 12, 18, 12, 0, 7); g.arc(x + 25, 23, 9, 0, 7); g.fill(); } }
  g.fillStyle = scene === 2 ? '#2a5a3a' : '#5ad06a';
  g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 10) g.lineTo(x, 82 + Math.sin(x * 0.03 + t * 0.6) * 6); g.lineTo(w, h); g.fill();
  const bx = -40 + k * (w + 80), by = 76 + Math.sin(bx * 0.03 + t * 0.6) * 6;
  if (scene === 0) { // cachorrinho correndo atrás da bola
    const hop = Math.abs(Math.sin(t * 9)) * 6;
    g.fillStyle = '#ff5a5a'; g.beginPath(); g.arc(bx + 40, by - 4 - Math.abs(Math.sin(t * 6)) * 18, 5, 0, 7); g.fill();
    g.fillStyle = '#d9a066'; g.beginPath(); g.ellipse(bx, by - 8 - hop, 13, 8, 0, 0, 7); g.fill(); g.beginPath(); g.arc(bx + 12, by - 16 - hop, 7, 0, 7); g.fill();
    g.fillStyle = '#8a5a2a'; g.beginPath(); g.ellipse(bx + 9, by - 20 - hop, 3, 6, -0.4, 0, 7); g.fill();
    g.fillStyle = '#111'; g.beginPath(); g.arc(bx + 15, by - 17 - hop, 1.5, 0, 7); g.fill();
  } else if (scene === 1) { // carrinho na estrada
    g.fillStyle = '#ff3a6a'; g.fillRect(bx - 18, by - 16, 36, 10); g.fillRect(bx - 9, by - 24, 18, 9);
    g.fillStyle = '#bfe8ff'; g.fillRect(bx - 6, by - 22, 12, 6);
    g.fillStyle = '#222'; for (const o of [-10, 10]) { g.beginPath(); g.arc(bx + o, by - 5, 5, 0, 7); g.fill(); }
  } else { // foguete indo para a lua
    const rx = 40 + k * 230, ry = 90 - k * 70;
    g.save(); g.translate(rx, ry); g.rotate(-0.3); g.fillStyle = '#eee'; g.fillRect(-6, -18, 12, 26); g.fillStyle = '#ff5a5a'; g.beginPath(); g.moveTo(-6, -18); g.lineTo(0, -28); g.lineTo(6, -18); g.fill();
    g.fillStyle = '#ffb43a'; g.beginPath(); g.moveTo(-5, 8); g.lineTo(0, 18 + Math.random() * 6); g.lineTo(5, 8); g.fill(); g.restore();
  }
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, h - 16, w, 16);
  g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center';
  g.fillText(['A Bola Fujona 🐶', 'Corrida na Estrada 🚗', 'Viagem até a Lua 🚀'][scene], w / 2, h - 4);
  movieTex.needsUpdate = true;
}
let movieT = 0, movieFrame = 0;
function startMovie() {
  player.movie = { x: -35.2, z: 98 }; movieT = 0;
  cineScreen.mesh.material.map = movieTex; cineScreen.mesh.material.needsUpdate = true;
  holdFood('🍿', 'Pipoca deliciosa! 🍿 +❤️'); toast('🎬 O filme vai começar! Mexa o controle para sair.'); mission('movie');
}
function stopMovie() {
  player.movie = null; cineScreen.mesh.material.map = cineScreen.tex; cineScreen.mesh.material.needsUpdate = true;
  player.pos.set(-35.2, 0, 90); player.rig.group.rotation.set(0, 0, 0);
}
function updateMovie(dt, mag) {
  if (!player.movie) return false;
  movieT += dt; movieFrame -= dt;
  if (movieFrame <= 0) { movieFrame = 0.1; drawMovie(movieT); }
  player.pos.set(player.movie.x, 0, player.movie.z);
  player.rig.group.position.set(player.movie.x, 0.45, player.movie.z);
  player.heading = 0; player.rig.group.rotation.set(0, 0, 0);
  player.rig.legL.rotation.x = -1.4; player.rig.legR.rotation.x = -1.4; player.rig.armL.rotation.x = -0.4;
  camYaw = angLerp(camYaw, Math.PI, Math.min(1, dt * 3)); camFreeLook = 0;
  if (mag > 0.6 && movieT > 1) stopMovie();
  return true;
}


// ---- Esconde-esconde com as crianças ----------------------------------------
let hideGame = null;
const countOverlay = document.createElement('div');
countOverlay.style.cssText = 'position:fixed;inset:0;background:#000a;color:#fff;display:none;align-items:center;justify-content:center;flex-direction:column;font:bold 64px sans-serif;z-index:7;pointer-events:none;text-shadow:0 3px 8px #000';
document.body.appendChild(countOverlay);
function startHide() {
  if (isNight() && save.zombies) { toast('🌙 De noite é melhor ficar na praça!'); return; }
  const players = kids.filter(k => !k.hurt && k.pos.distanceTo(player.pos) < 60).slice(0, 5);
  if (!players.length) return;
  for (const k of players) {
    let spot = null;
    for (let i = 0; i < 40 && !spot; i++) {
      const a = rand(0, 6.28), d = rand(14, 38), x = player.pos.x + Math.cos(a) * d, z = player.pos.z + Math.sin(a) * d;
      if (Math.abs(x) > WORLD - 8 || Math.abs(z) > WORLD - 8 || inLake(x, z, 2) || buildingAt(x, z) || inPlaza(x, z)) continue;
      if (roadSegs.some(sg => distToSeg(x, z, sg) < sg.w / 2 + 2.2)) continue;
      const q = new THREE.Vector3(x, 0, z); resolveCircle(q, 0.6); if (Math.hypot(q.x - x, q.z - z) > 0.05) continue;
      if (players.some(o => o.hide && Math.hypot(o.hide.x - x, o.hide.z - z) < 8)) continue;
      spot = { x, z };
    }
    if (!spot) continue;
    k.hide = { x: spot.x, z: spot.z, found: false, giggle: rand(4, 10) }; k.tag = null; k.follow = 0; k.emote = null;
  }
  const hiders = players.filter(k => k.hide);
  if (!hiders.length) return;
  kidSay(hiders[0], 'Conta até 10! 🙈');
  hideGame = { phase: 'count', t: 6, total: hiders.length, found: 0, cx: player.pos.x, cz: player.pos.z };
  sfx('buy');
}
function endHide(msg) {
  for (const k of kids) if (k.hide) { if (!k.hide.found) kidSay(k, 'Aqui! Você não me achou! 😜'); k.hide = null; }
  hideGame = null; countOverlay.style.display = 'none'; toast(msg);
}
function updateHide(dt) {
  if (!hideGame) return;
  const H = hideGame; H.t -= dt;
  if (H.phase === 'count') {
    countOverlay.style.display = 'flex';
    countOverlay.innerHTML = `<div>🙈 ${Math.max(1, Math.ceil(H.t / 6 * 10))}</div><div style="font-size:26px;margin-top:10px">Os amigos estão se escondendo...</div>`;
    if (H.t <= 0) {
      countOverlay.style.display = 'none'; H.phase = 'seek'; H.t = 90;
      for (const k of kids) if (k.hide) k.pos.set(k.hide.x, 0, k.hide.z);
      toast('🔎 Lá vou eu! Procure os amigos escondidos (escute as risadinhas 🤭)'); sfx('click');
    }
  } else {
    tagHud.style.display = 'block';
    tagHud.textContent = `🙈 Esconde-esconde: ${H.found}/${H.total} • ${Math.max(0, Math.ceil(H.t))}s`;
    if (H.found >= H.total) { save.coins += 3; persist(); updateHUD(); sfx('yay'); endHide('🏆 Você achou todo mundo! +3 🪙'); }
    else if (H.t <= 0) endHide('⏰ Acabou o tempo! Os amigos saíram do esconderijo');
    else if (isNight() && save.zombies) endHide('🌙 Escureceu! Todo mundo para a praça');
  }
}
// ---- Menu de brincadeiras (pega-pega ou esconde-esconde) -------------------
const gameMenu = document.createElement('div'); gameMenu.id = 'gameMenu'; gameMenu.className = 'hidden';
gameMenu.style.gridTemplateColumns = 'repeat(2, 96px)';
for (const [icon, label, fn] of [['🏃', 'Pega-pega', () => startTag()], ['🙈', 'Esconde-esconde', () => startHide()]]) {
  const b = document.createElement('button'); b.style.width = '96px'; b.innerHTML = `${icon}<span>${label}</span>`;
  b.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); gameMenu.classList.add('hidden'); fn(); });
  gameMenu.appendChild(b);
}
document.body.appendChild(gameMenu);
function openGameMenu() { gameMenu.classList.toggle('hidden'); sfx('click'); }

// ---- Festa de aniversário no quintal da sua casa ---------------------------
let party = null;
function partyAction() {
  if (player.vehicle || save.home < 0) return null;
  const h = houses[save.home]; if (!h) return null;
  if (!party) {
    if (Math.hypot(player.pos.x - h.b.door.x, player.pos.z - h.b.door.z) < 3.2) return { icon: '🎉', label: 'Fazer festa', run: () => startParty(h) };
    return null;
  }
  if (party.h !== h) return null;
  const d = Math.hypot(player.pos.x - party.cake.x, player.pos.z - party.cake.z);
  if (d > 3) return null;
  if (party.phase === 'gather' || party.phase === 'sing') return { icon: '🎂', label: 'Soprar velas', run: blowCandles };
  if (party.phase === 'fun' && !party.ate) return { icon: '🍰', label: 'Comer bolo', run: () => { party.ate = true; holdFood('🍰', 'Que bolo gostoso! 🍰 +❤️'); } };
  return null;
}
function startParty(h) {
  if (isNight() && save.zombies) { toast('🌙 De noite os zumbis atrapalham! Faça a festa de dia'); return; }
  if (tagGame || hideGame || race) return;
  const g = new THREE.Group(); g.userData.noBatch = true; h.g.add(g);
  const [cx, cz] = h.W(-6.3, 8.9);
  // mesa, toalha e bolo de 3 andares
  box(2.0, 0.1, 1.3, '#ffffff', -6.3, 0.95, 8.9, g); box(2.04, 0.3, 1.34, '#ff8ac8', -6.3, 0.82, 8.9, g, false);
  for (const [lx, lz] of [[-7.15, 8.35], [-5.45, 8.35], [-7.15, 9.45], [-5.45, 9.45]]) box(0.1, 0.9, 0.1, '#b07a45', lx, 0.45, lz, g, false);
  const tier = (r, h2, y, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h2, 16), mat(c)); m.position.set(-6.3, y, 8.9); m.castShadow = true; g.add(m); };
  tier(0.55, 0.32, 1.16, '#ffd6e8'); tier(0.42, 0.28, 1.46, '#ffffff'); tier(0.3, 0.24, 1.72, '#ff8ac8');
  for (let i = 0; i < 10; i++) { const a = i * 0.63; box(0.07, 0.07, 0.07, ['#ff3b3b', '#3aa0ff', '#ffd34a'][i % 3], -6.3 + Math.cos(a) * 0.56, 1.25, 8.9 + Math.sin(a) * 0.56, g, false); }
  const flames = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.256, x = -6.3 + Math.cos(a) * 0.17, z = 8.9 + Math.sin(a) * 0.17;
    box(0.05, 0.22, 0.05, ['#3aa0ff', '#ffd34a', '#2fbf5b', '#ff5a8a', '#b05aff'][i], x, 1.95, z, g, false);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffb02a' })); f.scale.y = 1.6; f.position.set(x, 2.1, z); g.add(f); flames.push(f);
  }
  // pratinhos, presentes e balões
  for (let i = 0; i < 4; i++) box(0.28, 0.03, 0.28, '#ffffff', -7.0 + i * 0.47, 1.02, 8.45, g, false);
  for (let i = 0; i < 3; i++) { const c = ['#3aa0ff', '#ffd34a', '#2fbf5b'][i]; box(0.55, 0.5, 0.55, c, -8.2 + i * 0.1, 0.25, 7.4 + i * 0.7, g); box(0.58, 0.1, 0.15, '#ffffff', -8.2 + i * 0.1, 0.4, 7.4 + i * 0.7, g, false); }
  for (const [bx0, bz0] of [[-8.4, 10.6], [-4.0, 10.6]]) for (let k = 0; k < 5; k++) {
    const bx = bx0 + (k % 3 - 1) * 0.4, bz = bz0 + (k > 2 ? 0.35 : 0), by = 2.6 + (k % 2) * 0.55;
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat(['#ff4a6a', '#3aa0ff', '#ffd34a', '#b05aff', '#2fbf5b'][k])); bl.scale.y = 1.2; bl.position.set(bx, by, bz); g.add(bl);
    box(0.02, by - 0.3, 0.02, '#ffffff', bx, by / 2 - 0.1, bz, g, false);
  }
  const name = (save.name || 'você').slice(0, 12);
  const banner = textSprite(`🎉 Parabéns, ${name}! 🎂`, '#ffe066', 1.7); banner.position.set(cx, 4.3, cz); scene.add(banner);
  // convidados: até 5 amigos chegam e fazem roda em volta da mesa
  const guests = kids.filter(k => !k.hurt && !k.hide && !k.tag).sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos)).slice(0, 5);
  guests.forEach((k, i) => {
    const a = Math.PI * (0.15 + i * 0.32), [sx, sz] = h.W(-6.3 + Math.cos(a) * 2.4, 8.9 + Math.sin(a) * 2.0 - 0.2);
    const [fx, fz] = h.W(-6.3 + Math.cos(a) * 12, 13);
    if (k.pos.distanceTo(player.pos) > 25) k.pos.set(fx, 0, fz);
    k.party = { x: sx, z: sz }; k.follow = 0; k.emote = null;
  });
  party = { h, g, banner, flames, guests, cake: { x: cx, z: cz }, phase: 'gather', t: 0, ate: false, confT: 0 };
  sfx('yay'); toast('🎉 Festa! Os amigos estão chegando... Depois sopre as velinhas 🎂'); mission('party');
}
function blowCandles() {
  if (!party || party.phase === 'fun') return;
  party.phase = 'fun'; party.t = 0;
  for (const f of party.flames) f.visible = false;
  save.coins += 5; save.parties = (save.parties || 0) + 1; persist(); updateHUD();
  for (let i = 0; i < 4; i++) setTimeout(() => party && poof(new THREE.Vector3(party.cake.x + rand(-2, 2), 0, party.cake.z + rand(-2, 2)), randOf(['#ff4a6a', '#ffd34a', '#3aa0ff', '#2fbf5b', '#b05aff']), 16), i * 250);
  sfx('yay'); toast('🎂 Fuuuu! Velinhas apagadas! Faça um pedido ✨ +5 🪙'); mission('candles');
  for (const k of party.guests) { kidSay(k, randOf(['Ehhh! 🎉', 'Parabéns! 🎂', 'Viva! 🥳', 'Que legal! 🎈'])); }
}
function endParty(msg) {
  if (!party) return;
  party.h.g.remove(party.g); scene.remove(party.banner);
  for (const k of party.guests) { k.party = null; k.emote = null; k.rig.armL.rotation.z = 0; k.rig.armR.rotation.z = 0; }
  party = null; if (msg) toast(msg);
}
function updateParty(dt) {
  if (!party) return;
  const P = party; P.t += dt;
  const pd = Math.hypot(player.pos.x - P.cake.x, player.pos.z - P.cake.z);
  if (pd > 45) { endParty('🎈 A festa acabou. Até a próxima!'); return; }
  if (isNight() && save.zombies) { endParty('🌙 Escureceu! Os amigos foram para casa'); return; }
  for (const f of P.flames) f.scale.set(1 + Math.sin(P.t * 20 + f.position.x * 9) * 0.2, 1.6 + Math.sin(P.t * 17) * 0.3, 1);
  if (P.phase === 'gather' && P.t > 7) { P.phase = 'sing'; for (const k of P.guests) kidSay(k, '🎶 Parabéns pra você! 🎶'); }
  if (P.phase === 'sing' && Math.floor(P.t) % 6 === 0 && Math.floor(P.t - dt) % 6 !== 0) { const k = randOf(P.guests); if (k) kidSay(k, randOf(['Sopra as velinhas! 🎂', '🎶 Nesta data querida... 🎶', 'Faz um pedido! ✨'])); }
  if (P.phase === 'fun') {
    P.confT -= dt;
    if (P.confT <= 0) { P.confT = 1.2; poof(new THREE.Vector3(P.cake.x + rand(-3, 3), 0, P.cake.z + rand(-3, 3)), randOf(['#ff4a6a', '#ffd34a', '#3aa0ff', '#2fbf5b', '#b05aff']), 8); }
    if (P.t > 40) endParty('🎈 Que festa incrível! Os amigos agradeceram 💛');
  }
}
// convidados: andam até a roda e dançam (chamado em updateKids)
function updateGuest(k, dt) {
  const dx = k.party.x - k.pos.x, dz = k.party.z - k.pos.z, d = Math.hypot(dx, dz);
  if (d > 0.3) {
    k.pos.x += dx / d * Math.min(d, 6 * dt); k.pos.z += dz / d * Math.min(d, 6 * dt); k.heading = angLerp(k.heading, Math.atan2(dx, dz), Math.min(1, dt * 8));
    k.rig.group.position.copy(k.pos); k.rig.group.rotation.set(0, k.heading, 0); animateRig(k.rig, 6, dt);
  } else {
    k.heading = Math.atan2(party.cake.x - k.pos.x, party.cake.z - k.pos.z); k.pos.y = 0;
    k.rig.group.position.copy(k.pos); animateRig(k.rig, 0, dt);
    emotePose(k.rig, party.phase === 'fun' ? 'danca' : party.phase === 'sing' ? 'palmas' : 'acenar', clock.elapsedTime + k.pos.x, k.heading, 0);
  }
  if (k.bubbleT > 0) { k.bubbleT -= dt; if (k.bubbleT <= 0 && k.bubble) { k.rig.group.remove(k.bubble); k.bubble.material.map.dispose(); k.bubble = null; } }
}

// ---- Corrida de Kart: 2 voltas pelas ruas em volta do centro ----------------
const RACE_START = { x: -40, z: 72 };
const RACE_WP = [[64, 72], [72, 64], [72, -64], [64, -72], [-64, -72], [-72, -64], [-72, 64], [-64, 72], [RACE_START.x, RACE_START.z]];
const RACE_LAPS = 2;
const KART_SEAT = { y: -0.12, z: -0.3 };
function seatKart(rig, v) {
  rig.group.visible = true;
  rig.group.position.set(v.pos.x + Math.sin(v.heading) * KART_SEAT.z, KART_SEAT.y, v.pos.z + Math.cos(v.heading) * KART_SEAT.z);
  rig.group.rotation.set(0, v.heading, 0);
  rig.legL.rotation.x = -1.45; rig.legR.rotation.x = -1.45; rig.armL.rotation.x = -1.2; rig.armR.rotation.x = -1.2;
  const s = clamp(v.steer || 0, -1, 1); rig.armL.rotation.z = s * 0.2; rig.armR.rotation.z = s * 0.2;
}
// pórtico de largada com faixa xadrez
{
  const g = new THREE.Group(); scene.add(g);
  const { x, z } = RACE_START;
  for (let i = -4; i < 4; i++) for (let j = 0; j < 2; j++) box(1.1, 0.03, 0.6, (i + j) % 2 ? '#ffffff' : '#222222', x + 0.3 - j * 0.6, 0.04, z + i * 1.1 + 0.55, g, false).rotation.y = Math.PI / 2;
  for (const s of [-1, 1]) { box(0.4, 5.5, 0.4, '#e83030', x, 2.75, z + s * 5.4, g); box(0.6, 0.3, 0.6, '#ffffff', x, 0.15, z + s * 5.4, g); }
  box(0.4, 1.2, 11.2, '#e83030', x, 5.6, z, g);
  for (let i = 0; i < 10; i++) box(0.45, 0.4, 1.1, i % 2 ? '#fff' : '#222', x, 5.6, z - 5 + i * 1.1, g, false);
  mergeChildren(g); g.userData.noBatch = true;
  const t = textSprite('🏁 Corrida de Kart', '#ffd34a', 1.6); t.position.set(x, 7.1, z); scene.add(t);
}
const RIVAL_COLORS = ['#ff4a4a', '#3ad16a', '#ffb22a'];
const rivals = RIVAL_COLORS.map((c, i) => {
  const v = makeVehicle('kart', RACE_START.x - 6 - i * 3.4, RACE_START.z - 7, Math.PI / 2, c);
  v.racer = true; v.home = { x: v.pos.x, z: v.pos.z, heading: v.heading };
  const rig = makeRig(randomLook({ accessory: 'nenhum' })); rig.group.scale.multiplyScalar(0.85); scene.add(rig.group);
  return { v, rig, name: ['Lia', 'Theo', 'Nina'][i], lane: (i - 1) * 2.2, wp: 0, lap: 0, done: 0, base: [22.5, 21, 19.5][i] };
});
const raceKart = makeVehicle('kart', RACE_START.x - 6, RACE_START.z + 7, Math.PI / 2, '#b05aff');
let race = null;
function raceAction() {
  if (race) return null;
  { const na = netRaceAction(); if (na !== undefined) return na; }
  const d = Math.hypot(player.pos.x - RACE_START.x, player.pos.z - RACE_START.z);
  if (player.vehicle && player.vehicle.type === 'kart' && d < 14) return { icon: '🏁', label: 'Correr!', run: startRace };
  if (!player.vehicle && d < 7.5) return { icon: '🏁', label: 'Corrida de Kart', run: startRace };
  return null;
}
function raceProgress(lap, wp, x, z) {
  const [tx, tz] = RACE_WP[wp], [px, pz] = RACE_WP[(wp + RACE_WP.length - 1) % RACE_WP.length];
  const seg = Math.hypot(tx - px, tz - pz) || 1, left = Math.hypot(tx - x, tz - z);
  return lap * RACE_WP.length + wp + clamp(1 - left / seg, 0, 1);
}
function startRace() {
  if (isNight() && save.zombies) { toast('🌙 De noite a pista fecha! Volte de dia'); return; }
  if (!player.vehicle || player.vehicle.type !== 'kart') { if (player.vehicle) exitVehicle(); enterVehicle(raceKart); }
  const v = player.vehicle;
  v.pos.set(RACE_START.x - 4, 0, RACE_START.z); v.heading = Math.PI / 2; v.speed = 0;
  const grid = [[-4, -2.8], [-4, 2.8], [-8.5, 0]];
  rivals.forEach((r, i) => { r.v.pos.set(RACE_START.x + grid[i][0], 0, RACE_START.z + grid[i][1]); r.v.heading = Math.PI / 2; r.v.speed = 0; r.wp = 0; r.lap = 0; r.done = 0; });
  camYaw = -Math.PI / 2;
  race = { phase: 'count', t: 3.5, time: 0, wp: 0, lap: 0, finish: [], grid: v.pos.clone() };
  sfx('click');
}
function endRace(msg) {
  race = null; countOverlay.style.display = 'none'; tagHud.style.display = 'none'; if (raceArrow) raceArrow.visible = false;
  for (const r of rivals) { if (r.v.netDriven || player.vehicle === r.v) continue; r.v.speed = 0; r.v.pos.set(r.v.home.x, 0, r.v.home.z); r.v.heading = r.v.home.heading; }
  if (msg) toast(msg);
}
const raceArrow = new THREE.Group(); raceArrow.visible = false; scene.add(raceArrow);
{ const m = new THREE.MeshBasicMaterial({ color: '#ffd34a', transparent: true, opacity: 0.85 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.35, 6, 24), m); ring.position.y = 3.2; raceArrow.add(ring); raceArrow.userData.ring = ring; }
function updateRivalDrive(r, dt, go) {
  const v = r.v;
  if (r.done || !go) { v.speed *= Math.max(0, 1 - dt * 2); if (!go) v.speed = 0; }
  else {
    const [tx, tz] = RACE_WP[r.wp];
    // faixa própria (desvio lateral) para não andarem em fila
    const px = RACE_WP[(r.wp + RACE_WP.length - 1) % RACE_WP.length], sdx = tx - px[0], sdz = tz - px[1], sl = Math.hypot(sdx, sdz) || 1;
    const gx = tx + (sdz / sl) * r.lane, gz = tz - (sdx / sl) * r.lane;
    const dx = gx - v.pos.x, dz = gz - v.pos.z, d = Math.hypot(dx, dz);
    if (d < 5) { r.wp++; if (r.wp >= RACE_WP.length) { r.wp = 0; r.lap++; if (r.lap >= RACE_LAPS) { r.done = race.time; race.finish.push(r.name); } } }
    const want = Math.atan2(dx, dz), diff = Math.abs(((want - v.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    v.heading = angLerp(v.heading, want, Math.min(1, dt * 3));
    // ajuda quem está atrás e segura quem está muito na frente
    const mine = raceProgress(r.lap, r.wp, v.pos.x, v.pos.z), pl = raceProgress(race.lap, race.wp, player.pos.x, player.pos.z);
    const rubber = mine > pl + 1 ? 0.82 : mine < pl - 1 ? 1.12 : 1;
    const target = r.base * rubber * (diff > 0.6 ? 0.55 : 1);
    v.speed += (target - v.speed) * Math.min(1, dt * 1.2);
  }
  v.steer = 0;
  if (player.vehicle) { const pv = player.vehicle, d = Math.hypot(v.pos.x - pv.pos.x, v.pos.z - pv.pos.z); if (d < 1.9 && d > 0.01) { v.pos.x += (v.pos.x - pv.pos.x) / d * (1.9 - d); v.pos.z += (v.pos.z - pv.pos.z) / d * (1.9 - d); } }
  v.pos.x += Math.sin(v.heading) * v.speed * dt; v.pos.z += Math.cos(v.heading) * v.speed * dt;
}
function updateRace(dt) {
  for (const r of rivals) {
    if (r.v.group.visible && !r.v.netDriven && player.vehicle !== r.v) seatKart(r.rig, r.v); else r.rig.group.visible = false;
  }
  if (!race) return;
  const R = race, v = player.vehicle;
  if (!v || v.type !== 'kart') { endRace('🏁 Você saiu do kart. Corrida cancelada!'); return; }
  if (isNight() && save.zombies && R.phase !== 'end') { endRace('🌙 Escureceu! A corrida acabou'); return; }
  if (R.phase === 'count') {
    R.t -= dt; v.pos.copy(R.grid); v.speed = 0; v.heading = Math.PI / 2;
    const n = Math.ceil(R.t - 0.5);
    countOverlay.style.display = 'flex'; countOverlay.style.background = 'transparent';
    countOverlay.innerHTML = n > 0 ? `<div>${n}</div>` : '<div style="color:#5f5">VAI! 🏁</div>';
    if (n !== R.lastN) { R.lastN = n; if (n > 0) tone(440, 0.2, 'square', 0.08); else tone(880, 0.4, 'square', 0.08); }
    if (!R.online) for (const r of rivals) updateRivalDrive(r, dt, false);
    if (R.t <= 0) { R.phase = 'go'; countOverlay.style.display = 'none'; countOverlay.style.background = '#000a'; }
    return;
  }
  R.time += dt;
  if (!R.online) for (const r of rivals) updateRivalDrive(r, dt, true);
  if (R.phase === 'go') {
    const [tx, tz] = RACE_WP[R.wp];
    if (Math.hypot(player.pos.x - tx, player.pos.z - tz) < 9) {
      R.wp++; sfx('click');
      if (R.wp >= RACE_WP.length) {
        R.wp = 0; R.lap++;
        if (R.lap >= RACE_LAPS) {
          R.finish.push('Você'); R.phase = 'end'; R.t = 4;
          let pos = R.finish.indexOf('Você') + 1;
          if (R.online) { pos = 1 + netRaceRivals(R).filter(r => r.done).length; NET.rf = `${R.online}|${R.time.toFixed(2)}`; NET.sendT = 0; }
          const prize = [10, 6, 4, 2][pos - 1] || 2;
          save.coins += prize; persist(); updateHUD(); mission('race'); if (pos === 1) mission('raceWin');
          sfx('yay'); poof(player.pos, '#ffd34a', 30); poof(player.pos, '#ff8af0', 20);
          toast(pos === 1 ? `🏆 VOCÊ GANHOU A CORRIDA! +${prize} 🪙` : `🏁 Você chegou em ${pos}º lugar! +${prize} 🪙`);
        } else { toast('🏁 Última volta!'); sfx('buy'); }
      }
    }
    const [ax, az] = RACE_WP[R.wp]; raceArrow.visible = true; raceArrow.position.set(ax, 0, az);
    const [bx, bz] = RACE_WP[(R.wp + RACE_WP.length - 1) % RACE_WP.length]; raceArrow.rotation.y = Math.atan2(ax - bx, az - bz);
    raceArrow.userData.ring.scale.setScalar(1 + Math.sin(R.time * 5) * 0.06);
    const mine = raceProgress(R.lap, R.wp, player.pos.x, player.pos.z);
    const place = R.online ? 1 + netRaceRivals(R).filter(r => r.done || r.prog > mine).length : 1 + rivals.filter(r => r.done || raceProgress(r.lap, r.wp, r.v.pos.x, r.v.pos.z) > mine).length;
    if (R.online) { NET.rp = +mine.toFixed(2); netRaceNews(R); }
    tagHud.style.display = 'block';
    tagHud.textContent = `🏁 Volta ${Math.min(RACE_LAPS, R.lap + 1)}/${RACE_LAPS} • ${place}º lugar • ${Math.floor(R.time / 60)}:${String(Math.floor(R.time % 60)).padStart(2, '0')}`;
  } else {
    raceArrow.visible = false; R.t -= dt;
    if (R.t <= 0) endRace();
  }
}

// ---- Desafio da escola (perguntas para crianças) ----------------------------
const QUIZ_FIXED = [
  ['Qual animal faz "miau"?', '🐱', ['🐶', '🐮']], ['"Au au" é o som do...', '🐶', ['🐱', '🐷']], ['Qual animal faz "muu"?', '🐮', ['🐴', '🐔']],
  ['Quem faz "có-có-ri-có"?', '🐓', ['🦆', '🐸']], ['Qual animal pula e faz "croac"?', '🐸', ['🐰', '🐢']], ['Qual animal vive no mar?', '🐠', ['🐄', '🐒']],
  ['De que cor é a banana madura?', '💛 Amarela', ['💙 Azul', '💜 Roxa']], ['De que cor é a grama?', '💚 Verde', ['❤️ Vermelha', '🤍 Branca']],
  ['De que cor é o morango?', '❤️ Vermelho', ['💙 Azul', '💛 Amarelo']], ['De que cor é o céu num dia de sol?', '💙 Azul', ['💚 Verde', '🧡 Laranja']],
  ['Qual palavra começa com A?', 'Abacaxi', ['Banana', 'Uva']], ['Com que letra começa "Gato"?', 'G', ['P', 'M']], ['Com que letra começa "Sol"?', 'S', ['L', 'T']],
  ['Com que letra começa "Bola"?', 'B', ['D', 'V']], ['Qual palavra começa com P?', 'Pato', ['Rato', 'Gato']],
  ['Quantos lados tem um triângulo?', '3', ['4', '5']], ['Quantas patas tem um cachorro?', '4', ['2', '6']], ['Quantos dedos tem uma mão?', '5', ['4', '10']],
  ['Quantas rodas tem uma bicicleta?', '2', ['3', '4']], ['O que usamos para ver as horas?', '⏰', ['🥄', '🧦']], ['O que a gente usa quando chove?', '☂️', ['🕶️', '🧤']],
  ['Qual destes é uma fruta?', '🍎', ['🚗', '🧱']], ['Qual destes voa?', '🦋', ['🐢', '🐌']], ['O que vem depois do 7?', '8', ['6', '9']], ['O que vem antes do 5?', '4', ['6', '3']],
];
const QUIZ_EMOJI = ['🍎', '⭐', '🐟', '🎈', '🍪', '🐥', '🌸'];
function quizQuestion() {
  const r = Math.random();
  const opts = (ok, wrongs) => [ok, ...wrongs].map(String).sort(() => Math.random() - 0.5);
  const near = (n) => { const s = new Set(); while (s.size < 2) { const w = n + randOf([-3, -2, -1, 1, 2, 3]); if (w >= 0 && w !== n) s.add(w); } return [...s]; };
  if (r < 0.22) { const a = Math.floor(rand(1, 10)), b = Math.floor(rand(1, 10)); return { q: `Quanto é ${a} + ${b}?`, ok: String(a + b), a: opts(a + b, near(a + b)) }; }
  if (r < 0.36) { const a = Math.floor(rand(5, 15)), b = Math.floor(rand(1, a)); return { q: `Quanto é ${a} − ${b}?`, ok: String(a - b), a: opts(a - b, near(a - b)) }; }
  if (r < 0.52) { const n = Math.floor(rand(3, 10)), e = randOf(QUIZ_EMOJI); return { q: `Quantos ${e} tem aqui?<div style="font-size:34px;margin-top:8px;letter-spacing:2px">${e.repeat(n)}</div>`, ok: String(n), a: opts(n, near(n)) }; }
  if (r < 0.58 && save.name) { const l = save.name[0].toUpperCase(), w = 'ABCDEFGHIJLMNOPRSTUV'.split('').filter(x => x !== l).sort(() => Math.random() - 0.5).slice(0, 2); return { q: `Com que letra começa o nome "${save.name}"?`, ok: l, a: opts(l, w) }; }
  const [q, ok, w] = randOf(QUIZ_FIXED); return { q, ok, a: opts(ok, w) };
}
const quizBox = document.createElement('div'); quizBox.id = 'quizBox'; quizBox.className = 'hidden'; document.body.appendChild(quizBox);
let quiz = null;
function startQuiz() { quiz = { i: 0, score: 0, used: new Set() }; quizBox.classList.remove('hidden'); quizNext(); sfx('buy'); }
function quizNext() {
  if (quiz.i >= 5) {
    const s = quiz.score, stars = s >= 5 ? '⭐⭐⭐' : s >= 3 ? '⭐⭐' : '⭐';
    if (s >= 5) { save.coins += 3; persist(); updateHUD(); sfx('yay'); }
    mission('quiz');
    quizBox.innerHTML = `<div class="qTitle">🧠 Desafio da Escola</div><div class="qText">Você acertou ${s} de 5!<div style="font-size:48px;margin:8px 0">${stars}</div>${s >= 5 ? 'Perfeito! +3 🪙 de bônus' : 'Muito bem! Tente de novo para acertar todas!'}</div><div class="qAns"><button class="qBtn" id="qClose">👍 Fechar</button></div>`;
    quizBox.querySelector('#qClose').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); quizBox.classList.add('hidden'); quiz = null; });
    return;
  }
  let q; for (let k = 0; k < 10; k++) { q = quizQuestion(); if (!quiz.used.has(q.q)) break; } quiz.used.add(q.q);
  quizBox.innerHTML = `<div class="qTitle">🧠 Desafio da Escola • ${quiz.i + 1} de 5 • ✅ ${quiz.score}</div><div class="qText">${q.q}</div><div class="qAns"></div><button class="qX">✖</button>`;
  quizBox.querySelector('.qX').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); quizBox.classList.add('hidden'); quiz = null; });
  const box = quizBox.querySelector('.qAns');
  for (const a of q.a) {
    const b = document.createElement('button'); b.className = 'qBtn'; b.textContent = a; box.appendChild(b);
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); if (quiz.lock) return; quiz.lock = true;
      const right = a === q.ok;
      b.classList.add(right ? 'ok' : 'bad');
      if (!right) [...box.children].find(x => x.textContent === q.ok).classList.add('ok');
      if (right) { quiz.score++; save.coins += 1; persist(); updateHUD(); sfx('coin'); } else sfx('pop');
      setTimeout(() => { if (!quiz) return; quiz.lock = false; quiz.i++; quizNext(); }, 1200);
    });
  }
}

// ---- Truques do pet ---------------------------------------------------------
const TRICKS = [['carinho', 'adorou o carinho! 💛'], ['sentar', 'sentou! 🐾'], ['pular', 'deu um pulão! ⬆️'], ['girar', 'rodou, rodou! 🌀'], ['rolar', 'rolou no chão! 😆']];
function petTrick(p) {
  p.trickN = ((p.trickN || 0) + 1) % TRICKS.length;
  const [id, msg] = TRICKS[p.trickN];
  if (id === 'carinho') { petCuddle(p); return; }
  p.trick = { id, t: 0 }; if (id === 'pular') p.vy = 9;
  petHearts(p); toast(`${p.name} ${msg}`); sfx(id === 'pular' ? 'boing' : 'pop'); mission('trick');
  if (p === myPet) mission('cuddle');
}
function applyTrick(p, dt) {
  const tr = p.trick; if (!tr) return;
  tr.t += dt; const u = Math.min(1, tr.t / 1.4), g = p.rig.group;
  if (tr.id === 'sentar') { g.rotation.x = -0.45 * Math.sin(u * Math.PI); }
  if (tr.id === 'pular') { g.rotation.x = -u * Math.PI * 2; }
  if (tr.id === 'girar') { g.rotation.y = p.heading + u * Math.PI * 4; }
  if (tr.id === 'rolar') { g.rotation.z = u * Math.PI * 2; g.position.y += Math.sin(u * Math.PI) * 0.3; }
  if (u >= 1) { p.trick = null; g.rotation.x = 0; g.rotation.z = 0; }
}

// ---------------------------------------------------------------------------
// Delegacia: celas que trancam por dentro, fuga pelo duto, escada do heliponto e basquete
// ---------------------------------------------------------------------------
function policeCell() {
  const p = player.pos;
  if (p.y > 2.6) return null;
  for (const c of POL.cells) if (p.x > c.x0 && p.x < c.x1 && p.z > c.z0 && p.z < c.z1) return c;
  return null;
}
function lockCell(c, on, remote = false) {
  c.locked = on; c.dc.off = !on; sfx('door');
  if (remote) return;
  netCellEvent();
  tone(on ? 160 : 220, 0.12, 'square', 0.12); tone(on ? 110 : 300, 0.1, 'square', 0.1, 0.1);
  if (on) { toast('🔒 Cela trancada por dentro! Ninguém entra... mas tem um duto no teto 👀'); mission('cell'); }
  else toast('🔓 Cela destrancada!');
}
function inCourt(x, z) { const c = POL.court; return x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1; }
function policeAction() {
  if (player.duct || player.climb) return null;
  const p = player.pos;
  const c = policeCell();
  if (c) {
    if (Math.hypot(p.x - c.vx, p.z - c.vz) < 1.4) return { icon: '🕳️', label: 'Fugir pelo duto', run: () => startDuct(c) };
    return c.locked ? { icon: '🔓', label: 'Destrancar', run: () => lockCell(c, false) } : { icon: '🔒', label: 'Trancar a cela', run: () => lockCell(c, true) };
  }
  if (p.y < 2.6) for (const c2 of POL.cells) if (c2.locked && p.x > 58.6 && p.x < 60.4 && Math.abs(p.z - c2.zc) < 1.3) return { icon: '🔑', label: 'Abrir a cela', run: () => { lockCell(c2, false); toast('🔑 O policial emprestou a chave e abriu a cela!'); } };
  if (p.y < 2.6 && Math.hypot(p.x - POL.donut.x, p.z - POL.donut.z) < 2.3) return { icon: '🍩', label: 'Rosquinha', run: () => { holdFood('🍩', 'Rosquinha da polícia! 🍩 +❤️'); sfx('pop'); } };
  const L = POL.ladder;
  if (p.y > 4.5 && p.y < 8 && Math.hypot(p.x - L.x, p.z - L.z) < 1.8) return { icon: '🪜', label: 'Subir ao heliponto', run: () => startClimb(true) };
  if (p.y > POL.H && p.y < POL.H + 2 && Math.hypot(p.x - L.x, p.z - L.z) < 2.2) return { icon: '🪜', label: 'Descer a escada', run: () => startClimb(false) };
  const b = POL.ball;
  if (b.held) return inCourt(p.x, p.z) ? { icon: '🏀', label: 'Arremessar', run: shootBall } : null;
  const grab = () => { b.held = true; b.heldBy = null; b.flight = null; b.vel.set(0, 0, 0); sfx('pop'); ballEvent('h'); };
  if (b.heldBy) { if (p.y < 3 && Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < 2.0) return { icon: '🏀', label: `Roubar a bola`, run: () => { grab(); toast('🏀 Roubou a bola! Corre pra cesta!'); } }; return null; }
  if (!b.flight && p.y < 3 && Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < 2.3) return { icon: '🏀', label: 'Pegar a bola', run: () => { grab(); toast('🏀 Leve até a cesta e aperte Arremessar!'); } };
  return null;
}
// ---- fuga pelo duto de ventilação
function startDuct(c) {
  stopEmote();
  player.duct = { c, path: [[c.vx, c.vz], [POL.DUCT_X, c.vz], [POL.DUCT_X, POL.Z0 - 0.55]], seg: 0, s: 0, up: 0, clank: 0 };
  c.vent.rotation.x = 1.3; c.ventT = 25;
  sfx('click'); toast('🕳️ Você soltou a grade do teto... rasteje pelo duto! 🤫');
}
function updateDuct(dt) {
  const d = player.duct; if (!d) return false;
  player.vy = 0; player.onGround = true;
  if (d.up < 1) {
    d.up = Math.min(1, d.up + dt * 1.2);
    player.pos.set(d.path[0][0], 4.45 * d.up, d.path[0][1]);
    return true;
  }
  const a = d.path[d.seg], b = d.path[d.seg + 1];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  d.s += 2.7 * dt;
  if (d.s >= L) {
    d.s -= L; d.seg++;
    if (d.seg >= d.path.length - 1) { endDuct(); return true; }
    return true;
  }
  const k = d.s / L;
  player.pos.set(a[0] + (b[0] - a[0]) * k, 4.45, a[1] + (b[1] - a[1]) * k);
  camYaw = angLerp(camYaw, Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])), Math.min(1, dt * 6));
  d.clank -= dt;
  if (d.clank <= 0) { d.clank = 0.38; tone(90 + Math.random() * 40, 0.06, 'square', 0.035); }
  return true;
}
function endDuct() {
  player.duct = null;
  player.pos.set(POL.DUCT_X, 4.3, POL.Z0 - 1.2); player.vy = 3; player.onGround = false;
  player.heading = Math.PI; camYaw = 0;
  const g = POL.grate; g.position.set(POL.DUCT_X + 0.9, 0.05, POL.Z0 - 1.6); g.rotation.x = -Math.PI / 2; POL.grateT = 25;
  sfx('boing'); poof(player.pos, '#cfd5de', 12);
  toast('🏃 Fugiu da cadeia pelo duto de ventilação! 😎'); mission('escape');
}
// ---- escada de marinheiro até o heliponto
function startClimb(up) { stopEmote(); player.climb = { up, t: 0 }; sfx('click'); }
function updateClimb(dt) {
  const c = player.climb; if (!c) return false;
  c.t = Math.min(1, c.t + dt / 2.0);
  const y0 = c.up ? POL.F2 : POL.H + 0.5, y1 = c.up ? POL.H + 0.5 : POL.F2;
  const L = POL.ladder;
  player.pos.set(L.x, y0 + (y1 - y0) * c.t, L.z); player.vy = 0; player.onGround = true;
  player.heading = -Math.PI / 2 + Math.PI; // de frente para a escada (leste)
  camYaw = angLerp(camYaw, -Math.PI / 2, Math.min(1, dt * 5));
  const r = player.rig, sw = Math.sin(c.t * 22);
  r.group.position.copy(player.pos); r.group.rotation.set(0, Math.PI / 2, 0);
  r.armL.rotation.x = -2.6 + sw * 0.4; r.armR.rotation.x = -2.6 - sw * 0.4; r.legL.rotation.x = -sw * 0.5; r.legR.rotation.x = sw * 0.5;
  if (c.t >= 1) {
    player.climb = null;
    for (const l of [r.legL, r.legR, r.armL, r.armR]) l.rotation.set(0, 0, 0);
    if (c.up) { player.pos.set(L.x - 1.5, y1, L.z); camYaw = Math.PI / 2; toast('🚁 Heliponto da polícia! Entre no helicóptero e voe!'); mission('helipad'); }
    else { player.pos.set(L.x - 1.2, y1, L.z); camYaw = Math.PI / 2; }
  }
  return true;
}
// ---- basquete
function shootBall() {
  const b = POL.ball, p = player.pos;
  let hp = POL.hoops[0];
  for (const h of POL.hoops) if (Math.hypot(h.x - p.x, h.z - p.z) < Math.hypot(hp.x - p.x, hp.z - p.z)) hp = h;
  const dx = hp.x - p.x, dz = hp.z - p.z, d = Math.hypot(dx, dz);
  player.heading = Math.atan2(dx, dz); player.rig.attack = 0.3;
  const ok = Math.random() < clamp(1.08 - d * 0.075, 0.25, 0.93);
  const from = new THREE.Vector3(p.x + dx / d * 0.5, p.y + 2.3, p.z + dz / d * 0.5);
  const to = new THREE.Vector3(hp.x, hp.y + 0.12, hp.z);
  if (!ok) { const a = Math.random() * Math.PI * 2; to.x += Math.cos(a) * 0.42; to.z += Math.sin(a) * 0.42; }
  const T = 0.75 + d * 0.04, G = 18;
  b.held = false; b.pos.copy(from);
  b.vel.set((to.x - from.x) / T, (to.y - from.y) / T + 0.5 * G * T, (to.z - from.z) / T);
  b.flight = { t: 0, T, ok, hp, three: d > 6.6, mine: true };
  sfx('jump'); ballEvent('f');
}
// ---- bola compartilhada no online: cada ação (pegar, arremessar) ganha um número; a mais nova vale para todos
function ballEvent(st) {
  if (!NET.on) return;
  const b = POL.ball, f = b.flight;
  const seq = (NET.bTop ? NET.bTop.seq : 0) + 1;
  NET.bTop = { seq, id: NET.id };
  const n = (x) => +x.toFixed(2);
  NET.bb = [seq, st, n(b.pos.x), n(b.pos.y), n(b.pos.z), n(b.vel.x), n(b.vel.y), n(b.vel.z), f ? n(f.T) : 0, f && f.ok ? 1 : 0, f ? POL.hoops.indexOf(f.hp) : 0, f && f.three ? 1 : 0].join('|');
  NET.sendT = 0;
}
function netBallSync() {
  let best = null;
  for (const r of NET.remotes.values()) {
    if (!r.d || typeof r.d.bb !== 'string' || !r.d.bb) continue;
    const a = r.d.bb.split('|'), seq = +a[0];
    const top = NET.bTop || { seq: 0, id: '' };
    if (seq > top.seq || (seq === top.seq && r.id < top.id)) if (!best || seq > best.seq) best = { seq, a, r };
  }
  if (!best) return;
  NET.bTop = { seq: best.seq, id: best.r.id };
  const b = POL.ball, a = best.a, r = best.r;
  if (b.held) toast(`🏀 ${r.name} pegou a bola!`);
  b.held = false; b.heldBy = null; b.flight = null;
  if (a[1] === 'h') b.heldBy = r;
  else {
    b.pos.set(+a[2], +a[3], +a[4]); b.vel.set(+a[5], +a[6], +a[7]);
    if (a[1] === 'f') b.flight = { t: 0, T: +a[8], ok: a[9] === '1', hp: POL.hoops[+a[10]] || POL.hoops[0], three: a[11] === '1', mine: false, by: r.name };
  }
}
function updateBall(dt, t) {
  const b = POL.ball, G = 18;
  if (b.heldBy) { // a bola está na mão do amigo
    const r = b.heldBy;
    if (!NET.on || !NET.remotes.has(r.id)) { b.heldBy = null; b.pos.set(POL.court.cx, 0.24, POL.court.cz); b.vel.set(0, 0, 0); }
    else {
      const moving = (r.d && r.d.s > 0.5);
      b.pos.set(r.pos.x + Math.sin(r.heading) * 0.55 + Math.cos(r.heading) * 0.35, r.pos.y + (moving ? 0.25 + Math.abs(Math.sin(t * 7)) * 1.0 : 1.3), r.pos.z + Math.cos(r.heading) * 0.55 - Math.sin(r.heading) * 0.35);
      b.m.position.copy(b.pos); b.m.visible = true;
      return;
    }
  }
  if (b.held) {
    const p = player.pos;
    const moving = b.lastP ? Math.hypot(p.x - b.lastP.x, p.z - b.lastP.z) > dt * 1.5 : false;
    b.lastP = { x: p.x, z: p.z };
    b.pos.set(p.x + Math.sin(player.heading) * 0.55 + Math.cos(player.heading) * 0.35, p.y + (moving ? 0.25 + Math.abs(Math.sin(t * 7)) * 1.0 : 1.3), p.z + Math.cos(player.heading) * 0.55 - Math.sin(player.heading) * 0.35);
    if (!inCourt(p.x, p.z) && Math.hypot(p.x - POL.court.cx, p.z - POL.court.cz) > 18) { b.held = false; b.pos.set(POL.court.cx, 0.24, POL.court.cz); toast('🏀 A bola voltou para a quadra'); }
    b.m.position.copy(b.pos); b.m.rotation.x += dt * (moving ? 8 : 0);
    return;
  }
  const dist = Math.hypot(player.pos.x - b.pos.x, player.pos.z - b.pos.z);
  if (dist > 90) { b.m.visible = false; return; }
  b.m.visible = true;
  b.vel.y -= G * dt; b.pos.addScaledVector(b.vel, dt);
  if (b.flight) {
    b.flight.t += dt;
    if (b.flight.t >= b.flight.T) {
      const fl = b.flight, h = fl.hp; b.flight = null;
      if (fl.ok) {
        b.pos.set(h.x, h.y, h.z); b.vel.set(0, -2.5, 0);
        h.swish = 0.5;
        poof(new THREE.Vector3(h.x, h.y, h.z), '#ff8a2a', 10);
        if (!fl.mine) { if (dist < 60) { sfx('yay'); toast(fl.three ? `🏀 ${fl.by} fez uma cesta de 3 pontos!` : `🏀 Cesta do(a) ${fl.by}!`); } }
        else {
        POL.score++; save.coins += 1; persist(); updateHUD(); mission('hoop');
        sfx('yay');
        toast(fl.three ? `🏀 CESTA DE 3 PONTOS! +1 🪙 (${POL.score})` : `🏀 Cesta! +1 🪙 (${POL.score})`);
        }
      } else {
        const ax = b.pos.x - h.x, az = b.pos.z - h.z, l = Math.hypot(ax, az) || 1;
        b.vel.set(ax / l * 3.2, 3.5, az / l * 3.2); tone(180, 0.08, 'square', 0.12);
      }
    }
  }
  if (b.pos.y < 0.24) {
    b.pos.y = 0.24;
    if (Math.abs(b.vel.y) > 1.5) { b.vel.y = -b.vel.y * 0.6; if (dist < 25) tone(140, 0.05, 'sine', 0.12); } else b.vel.y = 0;
    b.vel.x *= 0.9; b.vel.z *= 0.9;
  }
  const c = POL.court;
  if (b.pos.x < c.x0 + 0.3 || b.pos.x > c.x1 - 0.3) { b.vel.x *= -0.5; b.pos.x = clamp(b.pos.x, c.x0 + 0.3, c.x1 - 0.3); }
  if (b.pos.z < c.z0 + 0.3 || b.pos.z > c.z1 - 0.3) { b.vel.z *= -0.5; b.pos.z = clamp(b.pos.z, c.z0 + 0.3, c.z1 - 0.3); }
  b.m.position.copy(b.pos);
  b.m.rotation.x += b.vel.z * dt * 3; b.m.rotation.z -= b.vel.x * dt * 3;
}
function updatePolice(dt, t) {
  for (const c of POL.cells) {
    c.k += ((c.locked ? 1 : 0) - c.k) * Math.min(1, dt * 6);
    c.door.position.z = -1.6 * (1 - c.k);
    if (c.ventT > 0) { c.ventT -= dt; if (c.ventT <= 0) c.vent.rotation.x = 0; }
  }
  if (POL.grateT > 0) { POL.grateT -= dt; if (POL.grateT <= 0) { POL.grate.position.set(POL.DUCT_X, 4.7, POL.Z0 - 0.62); POL.grate.rotation.x = 0; } }
  const near = Math.hypot(player.pos.x - 51, player.pos.z + 35) < 110;
  if (near) {
    for (const l of POL.lights) l.m.emissive.set(Math.floor(t * 2.5 + l.ph) % 2 === 0 ? l.c : '#000000');
    for (const h of POL.hoops) if (h.swish > 0) { h.swish -= dt; h.net.scale.set(1, 1 + Math.sin(h.swish * 30) * 0.15, 1); } else h.net.scale.set(1, 1, 1);
    updateBall(dt, t);
  }
}
// helicóptero pousa e decola do heliponto no telhado
function flyFloor(v) {
  const b = buildingAt(v.pos.x, v.pos.z);
  return b && b.helipad && v.pos.y >= b.h - 0.6 ? b.h + 0.5 : 0;
}
// ---------------------------------------------------------------------------
// Colisões dos veículos: com as construções, entre eles e atropelamento (sem machucar ninguém)
// ---------------------------------------------------------------------------
const _vc = new THREE.Vector3();
let bonkCd = 0;
function vehicleCircles(v) { // o veículo vira uma fileira de círculos do para-choque da frente ao de trás
  const L = v.def.len || 2, W = v.def.wid || 1.2, r = W / 2 + 0.15;
  const n = Math.max(1, Math.round(L / W)), s = Math.sin(v.heading), c = Math.cos(v.heading), out = [];
  for (let i = 0; i < n; i++) { const off = n === 1 ? 0 : -(L / 2 - r) + i * ((L - 2 * r) / (n - 1)); out.push([v.pos.x + s * off, v.pos.z + c * off]); }
  return { pts: out, r };
}
function bonk(v, hard) {
  const sp = Math.abs(v.speed);
  v.speed = hard ? -v.speed * 0.3 : v.speed * 0.6;
  if (sp > 3 && bonkCd <= 0) { bonkCd = 0.45; tone(110, 0.14, 'square', 0.09); tone(70, 0.2, 'triangle', 0.08, 0.03); }
}
function vehicleWorldHit(v, prev) {
  const { pts, r } = vehicleCircles(v);
  let px = 0, pz = 0, hit = false, inB = false;
  for (const [x, z] of pts) {
    _vc.set(x, 0, z);
    if (resolveCircle(_vc, r)) {
      hit = true;
      const dx = _vc.x - x, dz = _vc.z - z;
      if (Math.abs(dx) > Math.abs(px)) px = dx;
      if (Math.abs(dz) > Math.abs(pz)) pz = dz;
    }
    const bb = buildingAt(x, z); if (bb && bb.kind !== 'garage') inB = true;
  }
  // pontas dos para-choques: carro não entra pela porta dos prédios
  const hl = (v.def.len || 2) / 2, sx = Math.sin(v.heading) * hl, sz = Math.cos(v.heading) * hl;
  for (const k of [1, -1]) { const bb = buildingAt(v.pos.x + sx * k, v.pos.z + sz * k); if (bb && bb.kind !== 'garage') inB = true; }
  if (inB) { v.pos.copy(prev); bonk(v, true); return; }
  if (hit) {
    v.pos.x += px; v.pos.z += pz;
    const fwd = Math.sin(v.heading) * px + Math.cos(v.heading) * pz; // empurrão contra a direção = bateu de frente
    bonk(v, fwd * Math.sign(v.speed || 1) < -0.05);
  }
}
function vehicleBump(v) {
  if (v.boat || (v.def.fly && v.pos.y > 1)) return;
  const A = vehicleCircles(v);
  for (const o of vehicles) {
    if (o === v || o.boat || !o.group.visible || (o.def.fly && o.pos.y > 1) || Math.abs(o.pos.y - v.pos.y) > 2) continue;
    if (Math.abs(o.pos.x - v.pos.x) > 14 || Math.abs(o.pos.z - v.pos.z) > 14) continue;
    const B = vehicleCircles(o); let best = null;
    for (const a of A.pts) for (const b of B.pts) {
      const dx = a[0] - b[0], dz = a[1] - b[1], d = Math.hypot(dx, dz), m = A.r + B.r;
      if (d < m && d > 1e-4 && (!best || m - d > best.o)) best = { o: m - d, nx: dx / d, nz: dz / d };
    }
    if (!best) continue;
    const movable = !o.ai && !o.netDriven && !o.racer && !o.def.fly && o !== raceKart;
    const share = movable ? 0.5 : 1;
    v.pos.x += best.nx * best.o * share; v.pos.z += best.nz * best.o * share;
    if (movable) {
      o.pos.x -= best.nx * best.o * (1 - share); o.pos.z -= best.nz * best.o * (1 - share);
      const push = Math.min(6, Math.abs(v.speed) * 0.6);
      if (push > 0.5) o.slide = { x: -best.nx * push, z: -best.nz * push };
    }
    const ahead = -(Math.sin(v.heading) * best.nx + Math.cos(v.heading) * best.nz); // > 0: o outro está na frente
    if (ahead * Math.sign(v.speed || 1) > 0.3) bonk(v, true); else v.speed *= 0.9;
  }
}
// atropelamento de brincadeira: a pessoa sai voando, cai e levanta rindo; o zumbi vira fumaça
function vehicleHits(v, px, pz, pad = 0.35) {
  const dx = px - v.pos.x, dz = pz - v.pos.z, s = Math.sin(v.heading), c = Math.cos(v.heading);
  const lz = dx * s + dz * c, lx = dx * c - dz * s;
  return Math.abs(lx) < (v.def.wid || 1.2) / 2 + pad && Math.abs(lz) < (v.def.len || 2) / 2 + pad;
}
const FLY_LINES = ['Uhuuu! Voei! 🤸', 'Que voo! 😵‍💫', 'De novo! De novo! 😆', 'Eu sei voar! 🦸', 'Wiii! 🎢', 'Cuidado aí, motorista! 😜'];
function launchFly(e, v, reward = true) {
  if (e.fly) return;
  const sp = Math.max(7, Math.abs(v.speed)), dir = Math.sign(v.speed || 1);
  const fx = Math.sin(v.heading) * dir, fz = Math.cos(v.heading) * dir, side = rand(-0.5, 0.5);
  e.fly = { vx: (fx + fz * side) * sp * 0.75, vz: (fz - fx * side) * sp * 0.75, vy: 8 + sp * 0.3, y: 0, spin: rand(7, 11) * (Math.random() < 0.5 ? -1 : 1), zombie: zombies.includes(e), reward };
  sfx('boing'); poof(e.pos, '#ffffff', 5);
  if (!e.fly.zombie) mission('fly_npc');
}
function flyTick(e, dt) {
  const f = e.fly; if (!f) return false;
  f.vy -= 25 * dt; f.y += f.vy * dt;
  e.pos.x = clamp(e.pos.x + f.vx * dt, -WORLD + 2, WORLD - 2); e.pos.z = clamp(e.pos.z + f.vz * dt, -WORLD + 2, WORLD - 2);
  const g = e.rig.group; g.visible = true;
  g.position.set(e.pos.x, Math.max(0, f.y), e.pos.z);
  g.rotation.x += f.spin * dt; g.rotation.z += f.spin * 0.35 * dt;
  if (e.rig.armL) { e.rig.armL.rotation.x = -2.8; e.rig.armR.rotation.x = -2.8; }
  if (f.y <= 0 && f.vy < 0) {
    e.fly = null; e.pos.y = 0;
    g.rotation.set(0, e.heading || 0, 0); g.position.y = 0;
    poof(e.pos, '#d9c9aa', 8);
    if (f.zombie) { killZombie(e, f.reward); return true; }
    resolveCircle(e.pos, 0.5);
    if (e.rig.armL) { e.rig.armL.rotation.x = 0; e.rig.armR.rotation.x = 0; }
    const line = randOf(FLY_LINES);
    if (kids.includes(e)) kidSay(e, line); else if ('bubble' in e) sayOver(e, line);
  }
  return true;
}
function runOver(v) {
  if (Math.abs(v.speed) < 3 || v.boat || (v.def.fly && v.pos.y > 1)) return;
  if (Math.abs(v.pos.x - player.pos.x) > 120 || Math.abs(v.pos.z - player.pos.z) > 120) return;
  const drivenByMe = player.vehicle === v;
  for (const k of kids) if (!k.fly && k.rig.group.visible && vehicleHits(v, k.pos.x, k.pos.z)) launchFly(k, v);
  for (const p of peds) if (!p.fly && p.rig.group.visible && vehicleHits(v, p.pos.x, p.pos.z)) launchFly(p, v);
  for (const n of npcs) if (!n.fly && n.rig.group.visible && vehicleHits(v, n.pos.x, n.pos.z)) launchFly(n, v);
  for (const z of [...zombies]) if (!z.fly && vehicleHits(v, z.pos.x, z.pos.z)) launchFly(z, v, drivenByMe);
}
// ---------------------------------------------------------------------------
// Fábrica de Squish: produção, ajudantes, turbo, coleta e venda na rua
// ---------------------------------------------------------------------------
const FAB_WORK = 2.2; // segundos que um ajudante leva em cada etapa (turbo: metade)
const fabM = (i) => save.factory.m[i];
const hireCost = (i) => Math.round(SQUISH[i].hire * Math.pow(1.6, fabM(i).w.reduce((a, b) => a + b, 0)));
const turboCost = (i) => SQUISH[i].hire * 4;
const carryTotal = () => save.carry.reduce((a, b) => a + b, 0);
let fabSaveT = 0, fabTagDirty = true;
function fabRefresh() {
  const own = save.factory.own;
  FAB.saleSign.visible = !own;
  FAB.m.forEach((m, i) => {
    const s = fabM(i), on = own && s.own, next = own && !s.own && (i === 0 || fabM(i - 1).own);
    m.grp.visible = on || i === 0;
    m.cols.forEach(c => { c.off = !(on || i === 0); });
    const text = !own ? (i === 0 ? 'Compre a fábrica na porta' : '') : next ? `${SQUISH[i].label}: ${SQUISH[i].cost}` : '';
    if (text !== m.lockText) { if (m.lock) scene.remove(m.lock); m.lock = null; m.lockText = text; if (text) { m.lock = addSign(text, -36, 2.0, m.row - 0.9, Math.PI, 4.2, '#ffe066', '#3a2400', '🔒'); m.lock.material.side = THREE.DoubleSide; } }
    for (let k = 0; k < 3; k++) {
      if (on && s.w[k] && !m.workers[k]) {
        const rig = makeRig(randomLook({ shirt: SQUISH[i].frame, accessory: 'bone', accColor: '#ff4fa0' }));
        rig.group.position.set(FAB.st[k] + 1.3, 0, m.row + 1.5); rig.group.rotation.y = Math.PI; m.grp.add(rig.group); m.workers[k] = rig;
      }
      if (m.workers[k]) m.workers[k].group.visible = on && !!s.w[k];
    }
    m.hirePads.forEach((pd, k) => { pd.visible = on && !s.w[k]; });
    m.buyPad.visible = next;
    m.turboPad.visible = on && !s.turbo && s.w.some(Boolean);
  });
  fabTagDirty = true;
}
function fabBinTag(i) {
  const m = FAB.m[i], s = fabM(i);
  m.grp.remove(m.binTag);
  m.binTag = textSprite(`📦 ${s.bin}`, '#fff', 0.9); m.binTag.material.depthTest = true; m.binTag.position.set(FAB.binX, 2.4, m.row); m.grp.add(m.binTag);
  m.pile.forEach((p, k) => { p.visible = s.bin > k * 6; });
}
function updateSquishHud() {
  let el = document.getElementById('squishHud');
  if (!el) { el = document.createElement('div'); el.id = 'squishHud'; document.getElementById('topLeft').insertBefore(el, document.getElementById('coins').nextSibling); }
  const n = carryTotal();
  el.style.display = n ? 'block' : 'none';
  el.textContent = '🧸 ' + save.carry.map((c, i) => c ? `${SQUISH[i].icon}${c}` : '').filter(Boolean).join(' ');
}
// uma etapa da máquina i (k = 0 massa, 1 banho, 2 pintura)
function fabStep(i, k, manual) {
  const s = fabM(i), m = FAB.m[i];
  if (k === 0) { if (s.b1 >= 6) { if (manual) toast('🥣 Já tem bastante massa! Agora faça o 🫧 banho de brilho'); return false; } s.b1++; fabBlob(i, 0); }
  else if (k === 1) { if (!s.b1) { if (manual) toast('🫧 Falta massa! Faça primeiro a etapa 🥣'); return false; } if (s.b2 >= 6) { if (manual) toast('🫧 Já tem squish limpinho esperando a 🎨 pintura!'); return false; } s.b1--; s.b2++; fabBlob(i, 1); }
  else { if (!s.b2) { if (manual) toast('🎨 Falta squish limpinho! Faça a etapa 🫧'); return false; } if (s.bin >= 40) { if (manual) toast('📦 A caixa está cheia! Colete os squishes'); return false; } s.b2--; s.bin++; fabBlob(i, 2); mission('squish_make'); fabTagDirty = true; }
  if (k === 0) m.mixer.rotation.y += 1.2;
  if (k === 1) poof({ x: FAB.st[1], z: m.row }, '#cfeeff', manual ? 8 : 3);
  if (k === 2) m.brush.rotation.z = 0.8;
  if (manual) tone([330, 392, 523][k], 0.09, 'triangle', 0.08);
  return true;
}
// squishzinho andando na esteira de uma etapa para a próxima
function fabBlob(i, k) {
  const m = FAB.m[i], from = FAB.st[k], to = k < 2 ? FAB.st[k + 1] : FAB.binX;
  let b = FAB.blobs.find(q => !q.on && q.i === i);
  if (!b) { if (FAB.blobs.filter(q => q.i === i).length > 6) return; const colors = ['#f3dcb8', '#eef7ff', SQUISH[i].color]; b = { i, g: [0, 1, 2].map(c => { const s = makeSquish(colors[c], 0.75, c === 2); s.visible = false; scene.add(s); return s; }), on: false }; FAB.blobs.push(b); }
  b.on = true; b.t = 0; b.k = k; b.from = from; b.to = to; b.row = m.row;
}
function updateFactory(dt, t) {
  if (Math.abs(player.pos.x - FAB.x) > 90 || Math.abs(player.pos.z - FAB.z) > 90) return;
  if (!save.factory.own) return;
  FAB.m.forEach((m, i) => {
    const s = fabM(i); if (!s.own) return;
    let busy = false;
    m.wt = m.wt || [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      if (!s.w[k]) continue;
      m.wt[k] += dt * (s.turbo ? 2 : 1);
      if (m.wt[k] >= FAB_WORK) { m.wt[k] = 0; if (fabStep(i, k, false) && m.workers[k]) m.workers[k].pump = 0.6; }
      const r = m.workers[k]; if (!r) continue;
      if (r.pump > 0) { r.pump -= dt; r.armL.rotation.x = -1.3 + Math.sin(t * 14) * 0.5; r.armR.rotation.x = -1.3 - Math.sin(t * 14) * 0.5; busy = true; } else { r.armL.rotation.x = r.armR.rotation.x = -0.4; }
    }
    if (busy || m.manualT > 0) m.beltT.offset.x -= dt * (s.turbo ? 1.2 : 0.6);
    if (m.manualT > 0) m.manualT -= dt;
    m.mixer.rotation.y += dt * (s.w[0] ? 3 : 0.3);
    m.brush.rotation.z *= Math.max(0, 1 - dt * 4);
  });
  for (const b of FAB.blobs) {
    if (!b.on) { b.g.forEach(g => { g.visible = false; }); continue; }
    b.t += dt * 1.2;
    const k = Math.min(1, b.t), x = b.from + (b.to - b.from) * k;
    b.g.forEach((g, c) => { g.visible = c === b.k; g.position.set(x, 1.0, b.row); g.rotation.y = t * 2; });
    if (b.t >= 1) b.on = false;
  }
  if (fabTagDirty) { fabTagDirty = false; FAB.m.forEach((_, i) => fabBinTag(i)); }
  fabSaveT -= dt; if (fabSaveT <= 0) { fabSaveT = 5; persist(); }
}
// botões da fábrica (comprar, etapas, contratar, turbo, coletar) e venda na rua
function factoryAction() {
  const p = player.pos;
  if (player.vehicle || p.y > 2) return null;
  const F = save.factory, coins = save.coins;
  const near = (x, z, r = 1.3) => Math.hypot(p.x - x, p.z - z) < r;
  if (!F.own && near(FAB.b.door.x, FAB.b.door.z, 3)) return { icon: '🏭', label: `Comprar fábrica (100 🪙)`, run: () => {
    if (save.coins < FAB.price) { toast(`🪙 Você precisa de ${FAB.price} moedas. Faltam ${FAB.price - save.coins}!`); sfx('click'); return; }
    save.coins -= FAB.price; F.own = true; persist(); updateHUD(); fabRefresh(); sfx('yay'); poof(p, '#ff8ac8', 24); mission('factory');
    toast('🏭 A fábrica é sua! Entre e faça squishes na esteira 🧸');
  } };
  if (F.own && buildingAt(p.x, p.z) === FAB.b) {
    for (let i = 0; i < SQUISH.length; i++) {
      const s = fabM(i), m = FAB.m[i], aisle = m.row - 1.65, sq = SQUISH[i];
      if (!s.own) {
        if ((i === 0 || fabM(i - 1).own) && near(-36, aisle, 2.2)) return { icon: '🔓', label: `${sq.label} (${sq.cost} 🪙)`, run: () => {
          if (save.coins < sq.cost) { toast(`🪙 Junte ${sq.cost} moedas para a ${sq.label}. Faltam ${sq.cost - save.coins}!`); sfx('click'); return; }
          save.coins -= sq.cost; s.own = true; persist(); updateHUD(); fabRefresh(); sfx('yay'); poof({ x: -36, z: m.row }, sq.color, 30);
          toast(`🎉 ${sq.label} nova! Ela faz ${sq.icon} ${sq.name} que vale ${sq.value} 🪙`); mission('factory_up');
        } };
        continue;
      }
      if (near(FAB.binX, aisle, 1.6)) return s.bin ? { icon: '📦', label: `Coletar ${s.bin} ${sq.icon}`, run: () => {
        save.carry[i] += s.bin; s.bin = 0; persist(); fabTagDirty = true; updateSquishHud(); sfx('buy');
        toast(`📦 Você pegou os squishes! Leve para vender na rua 🧸 (${sq.value} 🪙 cada)`);
      } } : { icon: '📦', label: 'Caixa vazia', run: () => toast('📦 Ainda não tem squish pronto nesta máquina') };
      for (let k = 0; k < 3; k++) {
        const sx = FAB.st[k];
        if (!s.w[k] && near(sx + 1.6, aisle, 0.9)) return { icon: '👷', label: `Contratar ajudante (${hireCost(i)} 🪙)`, run: () => {
          const c = hireCost(i);
          if (save.coins < c) { toast(`🪙 O ajudante custa ${c} moedas. Faltam ${c - save.coins}!`); sfx('click'); return; }
          save.coins -= c; s.w[k] = 1; persist(); updateHUD(); fabRefresh(); sfx('yay'); mission('factory_hire');
          toast(`👷 Ajudante contratado para ${FAB_STEPS[k][0]} ${FAB_STEPS[k][1]}! Ele trabalha sozinho.`);
        } };
        if (near(sx - 0.4, aisle, 1.1)) return s.w[k] ? { icon: '👷', label: 'Ajudante trabalhando', run: () => toast('👷 Este ajudante já faz essa etapa sozinho!') }
          : { icon: FAB_STEPS[k][0], label: FAB_STEPS[k][1], run: () => { if (fabStep(i, k, true)) { m.manualT = 0.6; player.rig.attack = 0.3; } } };
      }
      if (!s.turbo && near(-36, aisle, 1.0) && s.w.some(Boolean)) return { icon: '⚡', label: `Turbo nos ajudantes (${turboCost(i)} 🪙)`, run: () => {
        const c = turboCost(i);
        if (save.coins < c) { toast(`🪙 O turbo custa ${c} moedas. Faltam ${c - save.coins}!`); sfx('click'); return; }
        save.coins -= c; s.turbo = 1; persist(); updateHUD(); sfx('yay'); toast('⚡ Turbo ligado! Os ajudantes trabalham 2x mais rápido');
      } };
    }
    return null;
  }
  // venda na rua: crianças, pessoas e gente da praça compram
  if (carryTotal() > 0 && !buildingAt(p.x, p.z)) {
    const buyers = [...kids, ...peds, ...npcs];
    for (const e of buyers) {
      if (e.fly || !e.rig.group.visible || (e.sqCd || 0) > clock.elapsedTime) continue;
      if (Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 2.4) return { icon: '🧸', label: 'Vender squish', run: () => sellSquish(e) };
    }
  }
  return null;
}
function sellSquish(e) {
  let i = 3; while (i > 0 && !save.carry[i]) i--;
  if (!save.carry[i]) return;
  const want = 1 + Math.floor(Math.random() * 3), qty = Math.min(want, save.carry[i]), sq = SQUISH[i];
  save.carry[i] -= qty; save.coins += qty * sq.value; persist(); updateHUD(); updateSquishHud();
  e.sqCd = clock.elapsedTime + 40;
  const line = randOf([`Que fofo! Comprei ${qty} ${sq.icon}`, `Amei! Quero ${qty}! ${sq.icon}`, `${sq.icon} Que lindo! Levo ${qty}!`, `Uau, ${sq.name}! 😍`]);
  if (kids.includes(e)) kidSay(e, line); else if ('bubble' in e) sayOver(e, line);
  sfx('coin'); poof(e.pos, sq.color, 8); mission('squish_sell', qty);
  toast(`🧸 Vendeu ${qty} ${sq.icon} por ${qty * sq.value} 🪙!`);
}
// ---- vender squish para amigos no online (o amigo aceita ou não)
function netSquishOffer(r) {
  let i = 3; while (i > 0 && !save.carry[i]) i--;
  if (!save.carry[i]) return;
  NET.soN = (NET.soN || 0) + 1;
  NET.so = `${NET.soN}|${r.id}|${i}`; NET.soPending = { n: NET.soN, to: r.id, i, name: r.name }; NET.sendT = 0;
  toast(`🧸 Você ofereceu um ${SQUISH[i].icon} ${SQUISH[i].name} para ${r.name} por ${SQUISH[i].value} 🪙...`);
}
let offerBox = null;
function showOffer(r, n, i) {
  if (!offerBox) {
    offerBox = document.createElement('div'); offerBox.id = 'offerBox';
    document.body.appendChild(offerBox);
  }
  const sq = SQUISH[i];
  offerBox.innerHTML = `<div class="ob">${r.name} quer te vender um<br><b>${sq.icon} ${sq.name}</b><br>por <b>${sq.value} 🪙</b></div><button id="obYes">🧸 Comprar</button><button id="obNo">Agora não</button>`;
  offerBox.style.display = 'block';
  const answer = (yes) => {
    offerBox.style.display = 'none';
    if (yes && save.coins < sq.value) { toast(`🪙 Faltam ${sq.value - save.coins} moedas para comprar esse squish`); yes = false; }
    if (yes) {
      save.coins -= sq.value; save.squishCol[i] = (save.squishCol[i] || 0) + 1; persist(); updateHUD();
      sfx('yay'); toast(`🧸 Você comprou um ${sq.icon} ${sq.name} da(o) ${r.name}! Na sua coleção: ${save.squishCol[i]}`); mission('squish_buy');
    }
    NET.sa = `${n}|${r.id}|${yes ? 1 : 0}`; NET.sendT = 0;
  };
  offerBox.querySelector('#obYes').onclick = () => answer(true);
  offerBox.querySelector('#obNo').onclick = () => answer(false);
}
function netSquishSync() {
  for (const r of NET.remotes.values()) {
    const d = r.d; if (!d) continue;
    // oferta feita para mim
    if (typeof d.so === 'string' && d.so && d.so !== r.soSeen) {
      const first = r.soSeen === undefined; r.soSeen = d.so;
      const [n, to, i] = d.so.split('|');
      if (!first && to === NET.id && SQUISH[+i]) showOffer(r, +n, +i);
    }
    // resposta à minha oferta
    if (typeof d.sa === 'string' && d.sa && d.sa !== r.saSeen) {
      const first = r.saSeen === undefined; r.saSeen = d.sa;
      const [n, seller, yes] = d.sa.split('|'), ps = NET.soPending;
      if (!first && seller === NET.id && ps && ps.n === +n && ps.to === r.id) {
        NET.soPending = null;
        if (yes === '1' && save.carry[ps.i] > 0) {
          const sq = SQUISH[ps.i]; save.carry[ps.i]--; save.coins += sq.value; persist(); updateHUD(); updateSquishHud();
          sfx('coin'); toast(`🎉 ${r.name} comprou seu ${sq.icon}! +${sq.value} 🪙`); mission('squish_sell', 1);
        } else toast(`🙂 ${r.name} não quis agora`);
      }
    }
  }
}
// ---------------------------------------------------------------------------
// Prisão dos Animadinhos: a fuga (cela → duto → Sala dos Pulos → Saguão da festa → banheiro)
// ---------------------------------------------------------------------------
function prisMakeAnims() {
  if (PRIS.anims) return;
  PRIS.anims = PRIS.ANIM.map(([c, hc, hair], i) => {
    const rig = makeRig(Object.assign({}, defaultSave, { skin: i === 4 ? '#8d5524' : '#ffdbac', shirt: c, pants: c, hairColor: hc, hair, shoes: '#222222', expr: 'feliz', accessory: 'nenhum', glasses: 'nenhum' }));
    rig.head.scale.setScalar(1.5); rig.group.scale.multiplyScalar(0.85);
    PRIS.g.add(rig.group);
    return { rig, ph: i * 1.3, pos: new THREE.Vector3(), heading: 0 };
  });
}
function prisAnimsToCell() {
  PRIS.anims.forEach((a, i) => { a.pos.set(-4 + i * 1.6, PRIS.y, -6.5 + (i % 2) * 1.4); a.rig.group.position.copy(a.pos); });
  PRIS.trail = [];
}
let prisUI = null;
function prisOverlay(title, sub, buttons) {
  if (!prisUI) { prisUI = document.createElement('div'); prisUI.id = 'prisUI'; document.body.appendChild(prisUI); }
  prisUI.innerHTML = `<div class="pt">${title}</div><div class="ps">${sub}</div>` + buttons.map((b, i) => `<button data-i="${i}" class="${b[2] || ''}">${b[0]}</button>`).join('');
  prisUI.querySelectorAll('button').forEach(el => { el.onclick = () => { prisUI.style.display = 'none'; buttons[+el.dataset.i][1](); }; });
  prisUI.style.display = 'flex';
}
function prisShowTitle() {
  prisOverlay('🔒 PRISÃO DOS<br>ANIMADINHOS', 'Os Animadinhos foram presos pelo Guarda Grandão!<br>Fuja pelos dutos e leve todo mundo com você.',
    [['▶ JOGAR', prisStart], ['🌀 Voltar para a Vila', exitPrison, 'alt']]);
}
function prisFade(fn) {
  const f = document.getElementById('fade'); f.style.opacity = 1;
  setTimeout(() => { fn(); setTimeout(() => { f.style.opacity = 0; }, 150); }, 300);
}
function enterPrison() {
  if (PRIS.on) return;
  stopEmote(); if (player.vehicle) exitVehicle(); if (player.passenger) netEndRide(true);
  PRIS.on = true; PRIS.arrived = false; sfx('boing'); tone(300, 0.6, 'sine', 0.06, 0, 900);
  prisFade(() => {
    PRIS.arrived = true; PRIS.cp = { x: -8, y: PRIS.y, z: -5 };
    prisMakeAnims(); prisAnimsToCell();
    PRIS.g.visible = true; PRIS.stage = 'cell'; PRIS.running = false;
    player.pos.set(-8, PRIS.y + 0.1, -5); player.vy = 0; player.heading = 0; camYaw = Math.PI;
    if (myPet) myPet.rig.group.visible = false;
    prisShowTitle(); mission('prison');
  });
}
function exitPrison() {
  if (!PRIS.on) return;
  prisFade(() => {
    PRIS.on = false; PRIS.arrived = false; PRIS.g.visible = false; PRIS.running = false; player.crawl = null; tagHud.style.display = 'none'; prisWeapon(null);
    if (prisUI) prisUI.style.display = 'none';
    player.pos.set(PRIS.portal.x - 2.2, 0, PRIS.portal.z); player.vy = 0; player.heading = -Math.PI / 2; camYaw = Math.PI / 2;
    if (myPet) { myPet.rig.group.visible = true; myPet.pos.set(player.pos.x - 1, 0, player.pos.z); }
    sfx('boing'); toast('🌀 Você voltou para a delegacia da Vila!');
  });
}
function prisStart() {
  PRIS.stage = 'cell'; PRIS.running = true; PRIS.time = 0; PRIS.superT = 0;
  player.pos.set(-8, PRIS.y + 0.1, -5); player.vy = 0; camYaw = Math.PI; player.crawl = null;
  PRIS.cp = { x: -8, y: PRIS.y, z: -5 };
  PRIS.hpMax = 5; PRIS.hp = 5; PRIS.inv = 0; PRIS.speedT = 0; prisWeapon(null); PRIS.foods.forEach(f => PRIS.g.remove(f.m)); PRIS.foods.length = 0;
  PRIS.can.visible = true; PRIS.guard.chase = false; PRIS.guard.pos.copy(PRIS.guard.home);
  prisAnimsToCell(); prisBathReset();
  sfx('click'); toast('🔒 Siga a seta amarela! Fuja pela grade do duto 🕳️');
}
function prisCheckpoint(x, y, z, msg) {
  if (PRIS.cp && Math.hypot(PRIS.cp.x - x, PRIS.cp.z - z) < 0.5 && Math.abs(PRIS.cp.y - y) < 0.5) return;
  PRIS.cp = { x, y, z }; sfx('buy'); if (msg) toast(msg);
}
function prisRespawn(msg) {
  const c = PRIS.cp; if (!c) return; player.pos.set(c.x, c.y + 0.1, c.z); player.vy = 0; player.onGround = true;
  poof(player.pos, '#2fb8ff', 12); sfx('boing'); toast(msg);
}
// rastejar pelo duto (caminho em 3D, câmera em 1ª pessoa)
function prisCrawl(path, onEnd) {
  stopEmote(); player.crawl = { path, seg: 0, s: 0, onEnd, clank: 0 };
  sfx('click');
}
function updateCrawl(dt) {
  const c = player.crawl; if (!c) return false;
  const a = c.path[c.seg], b = c.path[c.seg + 1];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 0.01;
  c.s += 4 * dt;
  if (c.s >= L) {
    c.s -= L; c.seg++;
    if (c.seg >= c.path.length - 1) { const e = c.path[c.path.length - 1]; player.pos.set(e[0], e[1], e[2]); player.crawl = null; player.vy = 0; c.onEnd(); return true; }
    return true;
  }
  const k = c.s / L;
  player.pos.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k); player.vy = 0; player.onGround = true;
  if (Math.hypot(b[0] - a[0], b[2] - a[2]) > 0.3) camYaw = angLerp(camYaw, Math.atan2(-(b[0] - a[0]), -(b[2] - a[2])), Math.min(1, dt * 6));
  c.clank -= dt; if (c.clank <= 0) { c.clank = 0.35; tone(90 + Math.random() * 40, 0.06, 'square', 0.035); }
  return true;
}
// botões da fuga
function prisonAction() {
  if (!PRIS.on || player.crawl) return null;
  { const a2 = prisonAction2(); if (a2) return a2; }
  const p = player.pos, near = (o, r = 1.4) => Math.hypot(p.x - o.x, p.z - o.z) < r;
  if (PRIS.stage === 'cell' && PRIS.running && near(PRIS.ventSpot, 1.6)) return { icon: '🕳️', label: 'Fugir pelo duto', run: () => prisCrawl(PRIS.crawl1, () => {
    PRIS.stage = 'jump'; prisCheckpoint(PRIS.cps[0].x, PRIS.cps[0].y, PRIS.cps[0].z); camYaw = -Math.PI / 2;
    toast('🦘 Desafio dos Pulos! Pule nas grades sem cair. Os pads azuis salvam o lugar');
  }) };
  if (PRIS.stage === 'jump' && near(PRIS.exitSpot, 1.5) && p.y > PRIS.y + 2) return { icon: '🌀', label: 'Passar pelo ventilador', run: () => { PRIS.fanStop = 6; tone(180, 0.5, 'sawtooth', 0.05); toast('🌀 O ventilador parou! Passe pelas hélices!'); setTimeout(() => prisCrawl(PRIS.crawl2, () => {
    PRIS.stage = 'lobby'; prisCheckpoint(PRIS.lobbyIn.x, PRIS.lobbyIn.y, PRIS.lobbyIn.z);
    PRIS.trail = []; PRIS.anims.forEach((a, i) => a.pos.set(PRIS.lobbyIn.x + 1 + i * 0.9, PRIS.lobbyIn.y, PRIS.lobbyIn.z - 1));
    PRIS.guard.chase = false; PRIS.guard.alarm = 3.5; PRIS.guard.pos.copy(PRIS.guard.home);
    toast('🎉 O Saguão da festa! Cuidado com o Guarda Grandão... suba nos caixotes e atravesse os dutos até a FUGA!');
  }), 700); } };
  if (PRIS.stage === 'lobby' && near(PRIS.escapeSpot, 1.6) && p.y > PRIS.escapeSpot.y - 0.5) return { icon: '🕳️', label: 'Fugir pelo duto', run: () => prisCrawl(PRIS.crawl3, () => {
    PRIS.stage = 'bath'; prisCheckpoint(PRIS.bathIn.x, PRIS.bathIn.y, PRIS.bathIn.z); prisBathReset(); camYaw = Math.PI / 2;
    PRIS.trail = []; PRIS.anims.forEach((a, i) => a.pos.set(PRIS.bathIn.x + 0.5, PRIS.bathIn.y, PRIS.bathIn.z + 1 + i * 0.8));
    toast('🚽 O banheiro! Uma das 4 portas tem o buraco da fuga... nas outras tem ZUMBI! 🧟');
  }) };
  if (PRIS.stage === 'cave' && PRIS.party && near(PRIS.caveDoor, 2.2) && p.y > PRIS.caveDoor.y - 0.5) return { icon: '🚪', label: 'Continuar a fuga', run: prisCaveEnd };
  if (PRIS.stage === 'bath') {
    for (const s of PRIS.stalls) {
      const doorSpot = { x: PRIS.bath.x0 + 4.4, z: s.zc };
      if (!s.opened && near(doorSpot, 1.3)) return { icon: '🚪', label: `Abrir a porta ${s.i + 1}`, run: () => prisOpenStall(s) };
      if (s.opened && s.i === PRIS.goodStall && near({ x: s.x, z: s.zc }, 1.5)) return { icon: '🕳️', label: 'Pular no buraco', run: prisBathDone };
    }
  }
  return null;
}
// ---- banheiro
function prisBathReset() {
  PRIS.goodStall = Math.floor(Math.random() * 4);
  for (const s of PRIS.stalls) { s.opened = false; s.dc.off = false; s.hole.visible = false; }
  PRIS.monster.on = false; PRIS.monster.g.visible = false;
}
function prisOpenStall(s) {
  s.opened = true; s.dc.off = true; sfx('door');
  if (s.i === PRIS.goodStall) { s.hole.visible = true; sfx('yay'); toast('🕳️ ACHOU! Tem um buraco no chão! Pule nele para fugir!'); return; }
  const M = PRIS.monster;
  if (!M.rig) { M.rig = makeRig(zombieLook, true); M.g.add(M.rig.group); M.arms = [M.rig.armL, M.rig.armR]; }
  M.on = true; M.t = 0; M.stall = s; M.pos.set(s.x, PRIS.bath.y, s.zc); M.g.visible = true; M.g.scale.setScalar(0.2);
  tone(140, 0.5, 'sawtooth', 0.09, 0, 60); tone(90, 0.6, 'square', 0.06, 0.1, 50);
  toast('🧟 UM ZUMBI DA PRAÇA! Corre!!!');
}
function prisBathDone() {
  sfx('boing'); tone(500, 0.8, 'sine', 0.06, 0, 120); mission('prison_bath');
  prisFade(() => {
    PRIS.stage = 'cave'; prisCaveReset(); const c = PRIS.caveIn; prisCheckpoint(c.x, c.y, c.z);
    player.pos.set(c.x, c.y + 0.1, c.z); player.vy = 0; camYaw = -Math.PI / 2;
    PRIS.anims.forEach((a, i) => { const ang = -1.2 + i * 0.5; a.pos.set(PRIS.caveParty.x + Math.cos(ang) * 1.9, PRIS.caveParty.y, PRIS.caveParty.z + Math.sin(ang) * 1.9); a.heading = -Math.PI / 2; });
    toast('🏜️ Caverna de Areia! Pule nos pilares e atravesse a ponte RÁPIDO: as tábuas quebram!');
  });
}
function prisCaveReset() {
  for (const k of PRIS.planks) { k.gone = false; k.t = -1; k.vy = 0; k.p.top = PRIS.cave.y + 2.4; k.m.visible = true; k.m.position.set(k.x, PRIS.cave.y + 2.34, 52); k.m.rotation.set(0, 0, 0); }
  PRIS.party = false;
}
function prisCaveEnd() {
  sfx('yay'); poof(player.pos, '#ffd34a', 30); poof(player.pos, '#ff8af0', 20); mission('prison_cave');
  PRIS.running = false; PRIS.stage = 'done'; tagHud.style.display = 'none';
  const tm = `${Math.floor(PRIS.time / 60)}:${String(Math.floor(PRIS.time % 60)).padStart(2, '0')}`;
  if (!save.prisBest || PRIS.time < save.prisBest) { save.prisBest = PRIS.time; persist(); }
  save.coins += 20; persist(); updateHUD();
  prisOverlay('🎉 VOCÊ PASSOU<br>DA CAVERNA!', `Tempo: <b>${tm}</b> • +20 🪙<br>A fuga continua... o próximo desafio está chegando! 🚧`,
    [['🔁 Jogar de novo', prisStart], ['🌀 Voltar para a Vila', exitPrison, 'alt']]);
}
function updatePrison(dt, t) {
  const spin = t * 1.5;
  PRIS.portal.disk.rotation.z = spin;
  if (!PRIS.on) {
    const p = player.pos, P = PRIS.portal;
    if (!player.vehicle && p.y < 2.5 && Math.abs(p.x - P.x) < 0.5 && Math.abs(p.z - P.z) < 0.85) enterPrison();
    return;
  }
  if (!PRIS.arrived) return; // ainda está na passagem do portal
  const p = player.pos;
  PRIS.backPortal.disk.rotation.z = -spin; PRIS.lobbyPortal.disk.rotation.z = spin;
  if (Math.hypot(p.x - PRIS.backPortal.x, p.z - PRIS.backPortal.z) < 0.8 && Math.abs(p.y - PRIS.y) < 2) exitPrison();
  if (Math.hypot(p.x - PRIS.lobbyPortal.x, p.z - PRIS.lobbyPortal.z) < 0.8 && Math.abs(p.y - PRIS.lobby.y) < 2) exitPrison();
  // tempo da fuga
  if (PRIS.running) {
    PRIS.time += dt;
    tagHud.style.display = 'block';
    tagHud.textContent = `⏱️ ${Math.floor(PRIS.time / 60)}:${String(Math.floor(PRIS.time % 60)).padStart(2, '0')} • ${{ cell: '🔒 Cela', jump: '🦘 Pulos', lobby: '🎉 Saguão', bath: '🚽 Banheiro', cave: '🏜️ Caverna' }[PRIS.stage] || ''}`;
  }
  // caiu no abismo da Sala dos Pulos
  if (PRIS.stage === 'jump' && p.y < PRIS.y - 6 && !player.crawl) prisRespawn('😵 Caiu! Volte para o último pad azul');
  if (PRIS.stage === 'cave' && p.y < PRIS.cave.y - 3 && !player.crawl) { prisCaveReset(); prisRespawn('😵 Caiu na areia movediça! As tábuas voltaram, tente de novo'); }
  if (p.y < PRIS.y - 30 && PRIS.stage !== 'cave') prisRespawn('😵 Ops!');
  if (PRIS.stage === 'cave') {
    for (const c of PRIS.cavePads) if (Math.hypot(p.x - c.x, p.z - c.z) < 0.9 && Math.abs(p.y - c.y) < 0.6) prisCheckpoint(c.x, c.y, c.z, '💾 Lugar salvo!');
    for (const k of PRIS.planks) {
      if (!k.gone && k.t < 0 && player.onGround && Math.abs(p.y - k.p.top) < 0.2 && p.x > k.p.minX - 0.3 && p.x < k.p.maxX + 0.3 && p.z > k.p.minZ - 0.3 && p.z < k.p.maxZ + 0.3) { k.t = 0; tone(200, 0.08, 'triangle', 0.06); }
      if (k.t >= 0 && !k.gone) { k.t += dt; if (k.t > 0.2) k.m.rotation.z = Math.sin(k.t * 45) * 0.08; if (k.t > 0.5) { k.gone = true; k.p.top = -9999; k.vy = 0; tone(120, 0.2, 'sawtooth', 0.06); } }
      if (k.gone && k.m.visible) { k.vy -= 25 * dt; k.m.position.y += k.vy * dt; k.m.rotation.x += dt * 3; if (k.m.position.y < PRIS.cave.y - 6) k.m.visible = false; }
    }
    if (!PRIS.party && p.x > 46.6 && p.y > PRIS.cave.y + 2.2) {
      PRIS.party = true; sfx('yay'); for (let k = 0; k < 4; k++) poof({ x: PRIS.caveParty.x + rand(-2, 2), z: PRIS.caveParty.z + rand(-2, 2) }, ['#ff4a4a', '#ffd34a', '#3aa0ff', '#ff7ad9'][k], 14);
      prisCheckpoint(48, PRIS.cave.y + 2.4, 52);
      toast('🎂 Os Animadinhos estavam te esperando com um bolo! Vá até a porta para continuar');
    }
    PRIS.flames.forEach((f, k) => f.scale.setScalar(1 + Math.sin(t * 20 + k) * 0.25));
    PRIS.quickTex.offset.x = t * 0.03; PRIS.sandFallTex.offset.y = t * 1.5;
    PRIS.mummyZ.position.y = 2.8 + Math.sin(t * 2) * 0.15;
  }
  // seta e pads
  PRIS.arrow.position.x = 1.2 + Math.sin(t * 5) * 0.25;
  for (const c of PRIS.cps) { c.m.scale.setScalar(1 + Math.sin(t * 4) * 0.08); if (PRIS.stage === 'jump' && Math.hypot(p.x - c.x, p.z - c.z) < 0.9 && Math.abs(p.y - c.y) < 0.6) prisCheckpoint(c.x, c.y, c.z, '💾 Lugar salvo!'); }
  if (PRIS.fanStop > 0) PRIS.fanStop -= dt; PRIS.fanGrille.visible = PRIS.fanStop <= 0; PRIS.fan.rotation.z -= dt * (PRIS.fanStop > 0 ? 0.3 : 6); if (PRIS.fanLamp) PRIS.fanLamp.material.color.set(Math.floor(t * 2) % 2 ? '#ff3a2a' : '#5a1410');
  // grades que andam (e levam o jogador junto)
  const mv = (o, axis, amp, speed) => {
    const old = o.p[axis === 'z' ? 'minZ' : 'minX'];
    const c0 = axis === 'z' ? o.z0 : o.x0, v = c0 + Math.sin(t * speed) * amp, half = (o.p.maxX - o.p.minX) / 2;
    if (axis === 'z') { o.m.position.z = v; o.p.minZ = v - half; o.p.maxZ = v + half; }
    else { o.m.position.x = v; o.p.minX = v - half; o.p.maxX = v + half; }
    const d = o.p[axis === 'z' ? 'minZ' : 'minX'] - old;
    if (player.onGround && Math.abs(p.y - o.p.top) < 0.15 && p.x > o.p.minX - 0.35 && p.x < o.p.maxX + 0.35 && p.z > o.p.minZ - 0.35 && p.z < o.p.maxZ + 0.35) { if (axis === 'z') p.z += d; else p.x += d; }
  };
  mv(PRIS.mover, 'z', 2.2, 1.1); mv(PRIS.mover2, 'x', 1.4, 0.9);
  // lata de energia: super pulo
  if (PRIS.can.visible) {
    PRIS.can.rotation.y += dt * 2.5; PRIS.can.position.y = PRIS.y + 2.5 + Math.sin(t * 3) * 0.12;
    if (Math.hypot(p.x - PRIS.can.position.x, p.z - PRIS.can.position.z) < 0.9 && Math.abs(p.y - (PRIS.y + 1.7)) < 1.4) { PRIS.can.visible = false; PRIS.superT = 12; sfx('yay'); toast('⚡ Super pulo por 12 segundos!'); }
  }
  if (PRIS.superT > 0) PRIS.superT -= dt;
  // Animadinhos: na cela pulam de alegria; depois seguem você em fila
  if (PRIS.anims) {
    { const hide = PRIS.stage === 'lobby' || PRIS.stage === 'bath'; if (PRIS.anims[0].rig.group.visible === hide) PRIS.anims.forEach(a => { a.rig.group.visible = !hide; }); }
    if (PRIS.stage === 'cave' || (PRIS.stage === 'done' && PRIS.party)) PRIS.anims.forEach((a) => {
      const r = a.rig, s2 = PRIS.party ? Math.abs(Math.sin(t * 4 + a.ph)) : 0;
      r.group.position.set(a.pos.x, a.pos.y + s2 * 0.35, a.pos.z); r.group.rotation.y = Math.atan2(p.x - a.pos.x, p.z - a.pos.z);
      r.armL.rotation.x = PRIS.party ? -2.7 + Math.sin(t * 6 + a.ph) * 0.4 : -0.3; r.armR.rotation.x = PRIS.party ? -2.7 - Math.sin(t * 6 + a.ph) * 0.4 : -0.3;
    });
    else if (PRIS.stage === 'lobby' || PRIS.stage === 'bath') PRIS.anims.forEach((a) => { a.rig.group.visible = false; }); // eles esperam escondidos e reaparecem na festa da caverna
    else if (PRIS.stage === 'done') {
      const tr = PRIS.trail; tr.unshift({ x: p.x, y: Math.max(p.y, PRIS.lobby.y), z: p.z }); if (tr.length > 80) tr.pop();
      PRIS.anims.forEach((a, i) => {
        const tp = tr[Math.min(tr.length - 1, 8 + i * 8)]; if (!tp) return;
        const dx = tp.x - a.pos.x, dz = tp.z - a.pos.z, dd = Math.hypot(dx, dz);
        const sp = dd > 0.3 ? Math.min(9, dd * 4) : 0;
        if (dd > 15) a.pos.set(tp.x, tp.y, tp.z); else if (sp) { a.pos.x += dx / dd * sp * dt; a.pos.z += dz / dd * sp * dt; a.heading = angLerp(a.heading, Math.atan2(dx, dz), Math.min(1, dt * 8)); }
        a.pos.y += (tp.y - a.pos.y) * Math.min(1, dt * 8);
        a.rig.group.position.copy(a.pos); a.rig.group.rotation.y = a.heading; animateRig(a.rig, sp, dt);
      });
    } else PRIS.anims.forEach((a) => {
      const r = a.rig, s = Math.abs(Math.sin(t * 3 + a.ph));
      r.group.position.set(a.pos.x, PRIS.y + s * 0.25, a.pos.z);
      r.armL.rotation.x = -2.6 + Math.sin(t * 5 + a.ph) * 0.4; r.armR.rotation.x = -2.6 - Math.sin(t * 5 + a.ph) * 0.4;
      r.group.rotation.y = Math.atan2(p.x - a.pos.x, p.z - a.pos.z) * 0.6;
    });
  }
  // Guarda Grandão do corredor
  const R = PRIS.robot;
  R.x += R.dir * dt * 1.6; if (Math.abs(R.x) > 9) { R.dir *= -1; R.x = Math.sign(R.x) * 9; }
  R.g.position.x = R.x; R.g.rotation.y = R.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  const w = Math.sin(t * 6);
  R.legs[0].rotation.x = w * 0.5; R.legs[1].rotation.x = -w * 0.5; R.arms[0].rotation.x = -w * 0.4; R.arms[1].rotation.x = w * 0.4;
  R.head.rotation.y = Math.sin(t * 0.8) * 0.6; R.siren.material.emissive.set(Math.floor(t * 4) % 2 ? '#ff3030' : '#000000');
  PRIS.robotCol.minX = R.x - 1.1; PRIS.robotCol.maxX = R.x + 1.1;
  // Saguão: festa, luzes, balões e o Guarda Grandão que persegue
  const LY = PRIS.lobby.y;
  PRIS.dance.forEach((m, k) => m.color.setHSL(((k * 0.13 + t * 0.4) % 1), 0.9, 0.6));
  PRIS.spots.forEach(s => { s.g.rotation.z = Math.sin(t * 1.2 + s.ph) * 0.5; s.g.rotation.x = Math.cos(t * 0.9 + s.ph) * 0.35; });
  PRIS.balloons.forEach(b => { b.g.position.y = b.y + Math.sin(t * 1.3 + b.ph) * 0.25; b.g.rotation.z = Math.sin(t + b.ph) * 0.1; });
  PRIS.lobbyFan.rotation.x += dt * 5;
  const G = PRIS.guard;
  let gsp = 0;
  if (PRIS.stage === 'lobby' && PRIS.running) {
    if (G.alarm > 0) { G.alarm -= dt; if (G.alarm <= 0) { G.chase = true; toast('🚨 O Guarda Grandão te viu! CORRE!'); tone(660, 0.25, 'square', 0.08); tone(440, 0.25, 'square', 0.08, 0.25); } }
    if (G.chase && !player.crawl) {
      const dx = p.x - G.pos.x, dz = p.z - G.pos.z, d = Math.hypot(dx, dz);
      if (p.y < LY + 1.2) { gsp = 4.6; G.pos.x += dx / d * gsp * dt; G.pos.z += dz / d * gsp * dt; }
      G.heading = Math.atan2(dx, dz);
      if (d < 1.7 && p.y < LY + 1.2) { G.pos.copy(G.home); G.chase = false; G.alarm = 3; prisRespawn('👮 O Guarda Grandão te pegou! Volte para a entrada do Saguão'); }
    }
  } else if (PRIS.stage !== 'lobby') { G.chase = false; }
  if (!G.chase) { // dança na festa
    G.pos.x += (G.home.x - G.pos.x) * Math.min(1, dt * 2); G.pos.z += (G.home.z - G.pos.z) * Math.min(1, dt * 2);
    G.heading = Math.sin(t * 2) * 0.6;
  }
  G.g.position.set(G.pos.x, LY + (G.chase ? 0 : Math.abs(Math.sin(t * 4)) * 0.15), G.pos.z); G.g.rotation.y = G.heading;
  const gw = Math.sin(t * (gsp ? 9 : 4));
  G.legs[0].rotation.x = gw * (gsp ? 0.6 : 0.2); G.legs[1].rotation.x = -gw * (gsp ? 0.6 : 0.2);
  G.arms[0].rotation.x = gsp ? -1.4 : -2.6 + gw * 0.3; G.arms[1].rotation.x = gsp ? -1.4 : -2.6 - gw * 0.3;
  G.siren.material.emissive.set(G.chase && Math.floor(t * 5) % 2 ? '#ff3030' : '#000000');
  // banheiro: portas e monstro
  for (const s of PRIS.stalls) { s.open += ((s.opened ? 1 : 0) - s.open) * Math.min(1, dt * 6); s.door.rotation.y = s.open * 1.4; }
  const M = PRIS.monster;
  if (M.on) {
    M.t += dt;
    M.g.scale.setScalar(Math.min(1.15, 0.2 + M.t * 3));
    const dx = p.x - M.pos.x, dz = p.z - M.pos.z, d = Math.hypot(dx, dz);
    if (M.t > 0.5 && M.t < 7) { M.pos.x += dx / d * 6.2 * dt; M.pos.z += dz / d * 6.2 * dt; }
    else if (M.t >= 7) { // cansou: volta para a cabine e a porta fecha
      const s = M.stall, hx = s.x - M.pos.x, hz = s.zc - M.pos.z, hd = Math.hypot(hx, hz);
      if (hd > 0.3) { M.pos.x += hx / hd * 5 * dt; M.pos.z += hz / hd * 5 * dt; } else { M.on = false; M.g.visible = false; s.opened = false; s.dc.off = false; }
    }
    M.g.position.set(M.pos.x, PRIS.bath.y + Math.abs(Math.sin(M.t * 9)) * 0.2, M.pos.z); M.g.rotation.y = Math.atan2(dx, dz);
    M.arms.forEach((a, k) => { a.rotation.x = -1.5 + Math.sin(M.t * 8 + k) * 0.2; }); if (M.rig) { const w = Math.sin(M.t * 10) * 0.6; M.rig.legL.rotation.x = w; M.rig.legR.rotation.x = -w; }
    if (d < 1.3 && M.t > 0.5 && M.t < 7) {
      M.on = false; M.g.visible = false; prisBathReset();
      PRIS.trail = []; PRIS.anims.forEach((a, i) => a.pos.set(PRIS.bathIn.x + 0.5, PRIS.bathIn.y, PRIS.bathIn.z + 1 + i * 0.8));
      prisRespawn('🧟 O zumbi te pegou! Tente outra porta...');
    }
  }
  updatePrison2(dt, t);
}
// ---------------------------------------------------------------------------
// Prisão, partes 2 e 3: as salas depois da caverna até a fuga de helicóptero
// ---------------------------------------------------------------------------
const PRIS_STAGES = {
  mouth: { name: '🦷 Boca Gigante', in: () => PRIS.mouthIn, yaw: -Math.PI / 2, msg: '🦷 Boca Gigante! Pule nos dentes, não pise no DENTE PODRE e cuidado com as escovas!' },
  melon: { name: '🍉 Melancia', in: () => PRIS.melonIn, yaw: -Math.PI / 2, msg: '🍉 Corredor da Melancia! Corra e se esconda nos cantinhos amarelos quando ela vier rolando!' },
  skel: { name: '⚔️ Esqueletos', in: () => PRIS.skelIn, yaw: Math.PI, msg: '⚔️ Você pegou uma espada! Derrote os esqueletos e gire a manivela para abrir o portão. Não abra o baú! 😬' },
  tower: { name: '🗼 Torre', in: () => PRIS.towerIn, yaw: 0, msg: '🗼 Torre em espiral! Pule os degraus até o alto' },
  desert: { name: '🦎 Deserto', in: () => PRIS.deserIn, yaw: -Math.PI / 2, msg: '🦎 Que calor! Ache o elevador e puxe a alavanca' },
  hub: { name: '🚦 Dois caminhos', in: () => PRIS.hubIn, yaw: 0, msg: '🚦 Dois caminhos! Tome um energético ⚡ e vá pela PRAIA' },
  beach: { name: '🏖️ Praia', in: () => PRIS.beachIn, yaw: -Math.PI / 2, msg: '🏖️ Praia dos Animadinhos! Pule nas caixas sem cair na piscina' },
  fans: { name: '🌀 Ventiladores', in: () => PRIS.fanIn, yaw: -Math.PI / 2, msg: '🌀 Cuidado: o vento dos ventiladores te empurra!' },
  kitchen: { name: '🍳 Cozinha', in: () => PRIS.kitchenIn, yaw: Math.PI / 2, msg: '🍳 A Grande Cozinha! Pegue a COMIDA-ZOOKA na parede e derrote o Chef Panelão!' },
  roof: { name: '👮 Telhado', in: () => PRIS.roofIn, yaw: Math.PI / 2, msg: '🌙 O telhado! Derrote o GUARDA GIGANTE para chamar o helicóptero!' },
};
function prisGoto(stage) {
  const S = PRIS_STAGES[stage];
  prisFade(() => {
    PRIS.stage = stage; const p = S.in();
    player.pos.set(p.x, p.y + 0.1, p.z); player.vy = 0; camYaw = S.yaw; player.crawl = null;
    PRIS.cp = { x: p.x, y: p.y, z: p.z }; PRIS.hp = PRIS.hpMax;
    if (stage === 'skel') prisSkelReset();
    if (stage === 'kitchen') { PRIS.boss.hp = PRIS.boss.max; PRIS.boss.dead = false; PRIS.boss.g.visible = true; PRIS.boss.g.rotation.set(0, 0, 0); }
    if (stage === 'roof') { const m = PRIS.mech; m.hp = m.max; m.dead = false; m.g.visible = true; m.g.rotation.set(0, 0, 0); m.g.position.copy(m.home); PRIS.escHeli.g.visible = false; PRIS.escHeli.t = 0;
      PRIS.anims.forEach((a, i) => { a.pos.set(PRIS.roofAnim.x + i * 1.3, PRIS.roofAnim.y, PRIS.roofAnim.z); a.heading = 0; }); }
    if (stage === 'hub') PRIS.anims.forEach((a, i) => { a.pos.set(PRIS.hubAnim.x - 4 + i * 1.6, PRIS.hubAnim.y, PRIS.hubAnim.z); a.heading = 0; });
    if (stage === 'desert') { PRIS.elevator.on = false; PRIS.elevator.up = 0; PRIS.elevator.g.position.y = PRIS.elevator.y; }
    sfx('boing'); toast(S.msg);
  });
}
function prisHurt(msg) {
  if (PRIS.inv > 0) return;
  PRIS.inv = 1.2; PRIS.hp--; sfx('boing'); poof(player.pos, '#ff5a5a', 6);
  if (PRIS.hp <= 0) {
    PRIS.hp = PRIS.hpMax;
    if (PRIS.stage === 'skel') prisSkelReset();
    prisRespawn(msg || '💫 Ops! Tente de novo');
  }
}
// ---- esqueletos fofos com espada
function prisMakeSkeleton() {
  const g = new THREE.Group(); PRIS.g.add(g);
  const bone = mat('#f4efe0');
  const head = new THREE.Group(); head.position.y = 2.6; g.add(head);
  const sk = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), bone); sk.scale.set(1, 0.95, 0.9); head.add(sk);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), mat('#111')); e.position.set(s * 0.24, 0.05, 0.47); head.add(e); const ir = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat('#3ad0ff')); ir.position.set(s * 0.24, 0.07, 0.6); head.add(ir); }
  box(0.4, 0.08, 0.05, '#333', 0, -0.32, 0.52, head, false);
  box(0.12, 1.2, 0.12, '#f4efe0', 0, 1.6, 0, g, false);
  for (let k = 0; k < 3; k++) box(0.7 - k * 0.1, 0.07, 0.3, '#f4efe0', 0, 1.95 - k * 0.22, 0, g, false);
  box(0.6, 0.2, 0.25, '#f4efe0', 0, 1.0, 0, g, false);
  const legs = [-0.18, 0.18].map(sx => { const l = new THREE.Group(); l.position.set(sx, 1.0, 0); g.add(l); box(0.1, 1.0, 0.1, '#f4efe0', 0, -0.5, 0, l, false); box(0.22, 0.08, 0.3, '#f4efe0', 0, -1.0, 0.06, l, false); return l; });
  const armL = new THREE.Group(); armL.position.set(-0.4, 2.0, 0); g.add(armL); box(0.08, 0.9, 0.08, '#f4efe0', 0, -0.45, 0, armL, false);
  const armR = new THREE.Group(); armR.position.set(0.4, 2.0, 0); g.add(armR); box(0.08, 0.9, 0.08, '#f4efe0', 0, -0.45, 0, armR, false);
  box(0.06, 1.5, 0.14, '#c9a070', 0, -1.2, 0.3, armR, false); box(0.3, 0.06, 0.06, '#8a5a32', 0, -0.85, 0.3, armR, false);
  return { g, head, legs, armL, armR };
}
function prisSkelReset() {
  if (!PRIS.skels) PRIS.skels = PRIS.skelSpots.map(() => ({ rig: prisMakeSkeleton() }));
  PRIS.skels.forEach((s, i) => {
    const [x, z] = PRIS.skelSpots[i];
    Object.assign(s, { pos: new THREE.Vector3(x, PRIS.skelArea.y, z), hp: 2, dead: false, cd: 1 + i * 0.4, swing: 0, heading: Math.PI, flash: 0 });
    s.rig.g.visible = true; s.rig.g.rotation.set(0, Math.PI, 0); s.rig.g.position.copy(s.pos);
  });
  PRIS.gate.k = 0; PRIS.gate.col.off = false; PRIS.gate.g.position.y = PRIS.skelArea.y; PRIS.crank.turns = 0;
  PRIS.chest.open = 0; PRIS.chest.trap = 0; PRIS.bigMonster.visible = false;
  prisWeapon('sword');
}
// arma na mão: espada ou Comida-Zooka
function prisWeapon(kind) {
  if (PRIS.weaponMesh) { PRIS.weaponMesh.parent && PRIS.weaponMesh.parent.remove(PRIS.weaponMesh); PRIS.weaponMesh = null; }
  PRIS.weapon = kind;
  if (!kind) return;
  const w = new THREE.Group();
  if (kind === 'sword') { box(0.1, 1.7, 0.22, '#dfe5ec', 0, -1.6, 0.35, w, false); box(0.45, 0.08, 0.1, '#8a5a32', 0, -0.75, 0.35, w, false); }
  else { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.6, 12), mat('#3a6a3a')); t.rotation.x = Math.PI / 2; t.position.set(0, -0.9, 0.5); w.add(t); }
  player.rig.armR.add(w); PRIS.weaponMesh = w;
}
// comida voando
const FOOD_COLORS = ['#e33', '#2f9a3a', '#ffd34a', '#ff8a2a'];
function prisShoot(from, to, owner, speed) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(owner === 'player' ? 0.32 : 0.45, 10, 8), mat(owner === 'mech' ? '#3aa0ff' : randOf(FOOD_COLORS)));
  m.position.copy(from); PRIS.g.add(m);
  const d = to.clone().sub(from), T = d.length() / speed;
  const v = new THREE.Vector3(d.x / T, d.y / T + 4 * T, d.z / T); // gravidade leve (8)
  PRIS.foods.push({ m, v, owner, life: 4 });
}
function prisFire() {
  const tgt = PRIS.stage === 'kitchen' ? (PRIS.boss.dead ? null : PRIS.boss.g.position) : PRIS.stage === 'roof' ? (PRIS.mech.dead ? null : new THREE.Vector3(PRIS.mech.g.position.x, PRIS.mech.g.position.y + 6, PRIS.mech.g.position.z)) : null;
  const from = new THREE.Vector3(player.pos.x + Math.sin(player.heading) * 0.8, player.pos.y + 2.0, player.pos.z + Math.cos(player.heading) * 0.8);
  const to = tgt ? tgt.clone() : from.clone().add(new THREE.Vector3(-Math.sin(camYaw) * 20, 1, -Math.cos(camYaw) * 20));
  if (tgt) player.heading = Math.atan2(tgt.x - player.pos.x, tgt.z - player.pos.z);
  prisShoot(from, to, 'player', 26); tone(220, 0.12, 'square', 0.07, 0, 120);
}
// botões das salas novas
function prisonAction2() {
  const p = player.pos, near = (o, r = 1.6) => Math.hypot(p.x - o.x, p.z - o.z) < r;
  const st = PRIS.stage;
  if (st === 'cave' && PRIS.party && near(PRIS.caveDoor, 2.2)) return { icon: '🚪', label: 'Continuar a fuga', run: () => prisGoto('mouth') };
  if (st === 'mouth' && near(PRIS.mouthOut, 2.4) && p.y > PRIS.mouthOut.y - 0.5) return { icon: '🚪', label: 'Sair da boca', run: () => prisGoto('melon') };
  if (st === 'melon' && near(PRIS.ladderSpot, 2.4)) return { icon: '🪜', label: 'Subir a escada', run: () => prisGoto('skel') };
  if (st === 'skel') {
    if (PRIS.gate.k > 0.9 && Math.abs(p.x - PRIS.skelExit.x) < 2.4 && p.z > PRIS.skelExit.z - 2.2) return { icon: '🚪', label: 'Passar pelo portão', run: () => prisGoto('tower') };
    if (PRIS.crank.turns < 3 && near(PRIS.crank, 1.8)) return { icon: '⚙️', label: `Girar a manivela (${PRIS.crank.turns}/3)`, run: () => {
      PRIS.crank.turns++; PRIS.crank.spin = 1; tone(160, 0.25, 'sawtooth', 0.06);
      if (PRIS.crank.turns >= 3) { sfx('yay'); toast('🚪 O portão está abrindo! Corra para a saída'); } else toast(`⚙️ Mais ${3 - PRIS.crank.turns}!`);
    } };
    if (!PRIS.chest.trap && near(PRIS.chest, 2.0)) return { icon: '💰', label: 'Abrir o baú', run: () => { PRIS.chest.trap = 1; sfx('buy'); } };
  }
  if (st === 'tower' && near(PRIS.towerTop, 2.2) && p.y > PRIS.towerTop.y - 0.6) return { icon: '🚪', label: 'Sair pelo alto', run: () => prisGoto('desert') };
  if (st === 'desert' && !PRIS.elevator.on && Math.abs(p.x - PRIS.elevator.x) < 2.4 && Math.abs(p.z - PRIS.elevator.z) < 2.4) return { icon: '🛗', label: 'Puxar a alavanca', run: () => { PRIS.elevator.on = true; sfx('click'); tone(110, 1.5, 'sawtooth', 0.04, 0, 160); } };
  if (st === 'hub') {
    if (near(PRIS.vend, 1.8)) return { icon: '⚡', label: 'Tomar energético', run: () => { PRIS.speedT = 30; holdFood('🥤', '⚡ Energia! Você está super rápido por 30 segundos!'); sfx('yum'); } };
    if (near(PRIS.beachDoor, 2.2)) return { icon: '🏖️', label: 'Ir para a praia', run: () => prisGoto('beach') };
    if (near(PRIS.kitchenDoor, 2.2)) return { icon: '🔒', label: 'Cozinha', run: () => toast('🔒 Trancada! Vá pela praia ⬅️') };
  }
  if (st === 'beach' && near(PRIS.beachLadder, 2.4) && p.y > PRIS.beachLadder.y - 0.5) return { icon: '🪜', label: 'Subir a escada', run: () => prisGoto('fans') };
  if (st === 'fans' && near(PRIS.fanExit, 2.4) && p.y > PRIS.fanExit.y - 0.5) return { icon: '🚪', label: 'Entrar na cozinha', run: () => prisGoto('kitchen') };
  if (st === 'kitchen') {
    if (PRIS.weapon !== 'zooka' && near(PRIS.zookaRack, 2.2)) return { icon: '🍅', label: 'Pegar a Comida-Zooka', run: () => { prisWeapon('zooka'); sfx('buy'); toast('🍅 COMIDA-ZOOKA! Aperte 👊 para atirar no Chef Panelão'); } };
    if (PRIS.boss.dead) return { icon: '🪜', label: 'Subir para o telhado', run: () => prisGoto('roof') };
  }
  if (st === 'roof' && PRIS.mech.dead && PRIS.escHeli.t > 3 && Math.hypot(p.x - PRIS.escHeli.x, p.z - PRIS.escHeli.z) < 4.5) return { icon: '🚁', label: 'Fugir de helicóptero', run: prisWin };
  return null;
}
function prisWin() {
  sfx('yay'); mission('prison_win');
  PRIS.running = false; PRIS.stage = 'won'; tagHud.style.display = 'none'; prisWeapon(null);
  const tm = `${Math.floor(PRIS.time / 60)}:${String(Math.floor(PRIS.time % 60)).padStart(2, '0')}`;
  const best = !save.prisBest || PRIS.time < save.prisBest; if (best) save.prisBest = PRIS.time;
  save.coins += 100; persist(); updateHUD();
  prisOverlay('🎉 VOCÊ FUGIU<br>DA PRISÃO!', `Você e os Animadinhos escaparam!<br>Tempo: <b>${tm}</b>${best ? ' 🏆 novo recorde!' : ''} • +100 🪙`,
    [['🚁 Voar para a Vila', prisFlyHome], ['🔁 Jogar de novo', prisStart, 'alt']]);
}
function prisFlyHome() {
  prisFade(() => {
    PRIS.on = false; PRIS.arrived = false; PRIS.g.visible = false; PRIS.running = false; player.crawl = null; tagHud.style.display = 'none';
    if (myPet) myPet.rig.group.visible = true;
    const h = POL.heli; h.pos.set(POL.b.inner.minX - 30, 40, -49); h.heading = Math.PI / 2; h.speed = 0;
    player.pos.copy(h.pos); enterVehicle(h); camYaw = h.heading + Math.PI;
    toast('🚁 Você chegou voando na Vila! Pouse onde quiser 🏙️'); startFireworks && startFireworks(12);
  });
}
function updatePrison2(dt, t) {
  const p = player.pos, st = PRIS.stage;
  if (PRIS.inv > 0) PRIS.inv -= dt;
  if (PRIS.speedT > 0) PRIS.speedT -= dt;
  // pads azuis das salas novas
  for (const c of PRIS.pads2) { if (c.stage !== st) continue; c.m.scale.setScalar(1 + Math.sin(t * 4) * 0.08); if (Math.hypot(p.x - c.x, p.z - c.z) < 0.9 && Math.abs(p.y - c.y) < 0.6) prisCheckpoint(c.x, c.y, c.z, '💾 Lugar salvo!'); }
  // quedas
  const kill = { mouth: PRIS.mouthKillY, beach: PRIS.beachKillY, fans: PRIS.fanKillY }[st];
  if (kill !== undefined && p.y < kill && !player.crawl) prisRespawn('😵 Caiu! Volte para o último pad azul');
  if (st === 'tower' && player.onGround && p.y < PRIS.towerIn.y + 0.3 && PRIS.cp.y > PRIS.towerIn.y + 0.5) prisRespawn('😵 Caiu da escada! Volte para o último pad azul');
  // 🦷 escovas e dente podre
  for (const b of PRIS.brushes) {
    const z = 50 + Math.sin(t * 1.3 + b.ph) * 3.2, vz = Math.cos(t * 1.3 + b.ph);
    b.g.position.z = z - 2.2;
    if (st === 'mouth' && Math.abs(p.x - b.x) < 1.4 && Math.abs(p.z - z) < 0.9 && p.y > b.top - 0.3 && p.y < b.top + 1.5) { p.z += Math.sign(vz) * 2.4; player.vy = 7; player.onGround = false; sfx('boing'); }
  }
  if (st === 'mouth') { const r = PRIS.rotTooth; if (player.onGround && Math.abs(p.y - r.top) < 0.2 && p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ) prisRespawn('🤢 Eca! Dente podre! Volte e pule por outro caminho'); }
  // 🍉 melancia rolando
  const Mn = PRIS.melon;
  if (st === 'melon' || st === 'skel') PRIS.torches.forEach((f, k) => f.scale.setScalar(1 + Math.sin(t * 18 + k) * 0.25));
  if (st === 'melon') {
    if (Mn.wait > 0) { Mn.wait -= dt; Mn.g.visible = false; Mn.x = PRIS.melonRange.x1 - 3; }
    else {
      Mn.g.visible = true; Mn.x -= 13 * dt; Mn.ball.rotation.z += 13 * dt / 2.6;
      if (Mn.x < PRIS.melonRange.x0 - 4) Mn.wait = 2.2;
      const inCorr = p.z > 70 && p.z < 78 && p.x < PRIS.melonRange.x1;
      if (inCorr && Math.abs(p.x - Mn.x) < 3.0 && p.y < Mn.y + 2.5) { Mn.wait = 1.5; prisRespawn('🍉 A melancia te atropelou! Esconda-se nos cantinhos amarelos'); }
    }
    Mn.g.position.set(Mn.x, Mn.y, Mn.z);
    for (const n of PRIS.niches) if (Math.abs(p.x - n.x) < 1.2 && Math.abs(p.z - n.z) < 1.4) prisCheckpoint(n.x, PRIS.melonIn.y, n.z);
  }
  // ⚔️ esqueletos, manivela, portão e baú
  if (st === 'skel' && PRIS.skels) {
    PRIS.torches2.forEach((f, k) => f.scale.setScalar(1 + Math.sin(t * 18 + k) * 0.25));
    const swing = player.rig.attack > (PRIS.prevAtk || 0) + 0.01; PRIS.prevAtk = Math.max(0, player.rig.attack);
    for (const s of PRIS.skels) {
      if (s.dead) { s.rig.g.position.y = Math.max(PRIS.skelArea.y - 1.5, s.rig.g.position.y - dt * 2); continue; }
      const dx = p.x - s.pos.x, dz = p.z - s.pos.z, d = Math.hypot(dx, dz);
      let mv = 0;
      if (d < 16 && d > 1.4) { mv = 2.3; s.pos.x += dx / d * mv * dt; s.pos.z += dz / d * mv * dt; }
      s.heading = Math.atan2(dx, dz);
      s.cd -= dt;
      if (d < 1.7 && s.cd <= 0) { s.cd = 1.5; s.swing = 0.4; if (Math.abs(p.y - s.pos.y) < 1.5) prisHurt('💀 Os esqueletos te venceram! Tente de novo'); }
      if (s.swing > 0) { s.swing -= dt; s.rig.armR.rotation.x = -2.2 * Math.sin((s.swing / 0.4) * Math.PI); } else s.rig.armR.rotation.x = -0.6 + Math.sin(t * 3) * 0.1;
      if (swing && d < 2.8 && ((-dx) * Math.sin(player.heading) + (-dz) * Math.cos(player.heading)) / (d || 1) > -0.2) { s.hp--; s.flash = 0.25; s.pos.x -= dx / d * 1.2; s.pos.z -= dz / d * 1.2; tone(520, 0.08, 'square', 0.07);
        if (s.hp <= 0) { s.dead = true; poof(s.pos, '#f4efe0', 14); sfx('pop'); mission('zombie'); s.rig.g.rotation.z = 1.4; } }
      const w = Math.sin(t * 8); s.rig.legs[0].rotation.x = mv ? w * 0.6 : 0; s.rig.legs[1].rotation.x = mv ? -w * 0.6 : 0;
      if (s.flash > 0) { s.flash -= dt; s.rig.head.visible = Math.floor(s.flash * 30) % 2 === 0; } else s.rig.head.visible = true;
      s.rig.g.position.set(s.pos.x, s.pos.y, s.pos.z); s.rig.g.rotation.y = s.heading;
    }
    const C = PRIS.crank; if (C.spin > 0) { C.spin -= dt; C.wheel.rotation.x += dt * 9; }
    const G = PRIS.gate; if (C.turns >= 3 && G.k < 1) { G.k = Math.min(1, G.k + dt * 0.5); G.g.position.y = PRIS.skelArea.y + G.k * 5.5; if (G.k >= 1) G.col.off = true; }
    const ch = PRIS.chest;
    if (ch.trap) {
      ch.trap += dt; ch.lid.rotation.x = -Math.min(1.6, ch.trap * 4);
      const bm = PRIS.bigMonster; bm.visible = true; bm.scale.setScalar(Math.min(1.3, ch.trap * 1.4)); bm.position.y = PRIS.skelArea.y + Math.sin(ch.trap * 10) * 0.1;
      if (ch.trap > 0.05 && ch.trap - dt <= 0.05) { tone(80, 1.2, 'sawtooth', 0.1, 0, 40); toast('👹 ERA UMA ARMADILHA! O monstro do baú!!!'); }
      if (ch.trap > 2.2) { bm.visible = false; ch.trap = 0; toast('😱 O monstro do baú te pegou... voltou tudo do começo!'); prisStart(); return; }
    }
  }
  // 🗼 aranhas
  if (st === 'tower') PRIS.spiders.forEach(s => { s.g.position.y = s.y + Math.sin(t * 1.2 + s.ph) * 1.2; });
  // 🦎 lagarto e elevador
  if (st === 'desert') {
    PRIS.lizard.arm.rotation.z = -2.6 + Math.sin(t * 6) * 0.4;
    const E = PRIS.elevator;
    if (E.on) { E.up = Math.min(1, E.up + dt * 0.4); E.g.position.y = E.y + E.up * 7; E.lever.rotation.z = -0.8; if (Math.abs(p.x - E.x) < 2.6 && Math.abs(p.z - E.z) < 2.6) { p.y = E.g.position.y + 0.3; player.vy = 0; player.onGround = true; } if (E.up >= 1) { E.on = false; prisGoto('hub'); } }
  }
  // Animadinhos parados (pulando) no saguão dos dois caminhos e no telhado
  if ((st === 'hub' || st === 'roof' || st === 'won') && PRIS.anims) PRIS.anims.forEach(a => { const s = Math.abs(Math.sin(t * 3 + a.ph)); a.rig.group.position.set(a.pos.x, a.pos.y + s * 0.2, a.pos.z); a.rig.group.rotation.y = Math.atan2(p.x - a.pos.x, p.z - a.pos.z); a.rig.armL.rotation.x = -2.6 + Math.sin(t * 5 + a.ph) * 0.4; a.rig.armR.rotation.x = -2.6 - Math.sin(t * 5 + a.ph) * 0.4; });
  // 🏖️ água
  if (st === 'beach') { PRIS.poolTex.offset.x = t * 0.05; PRIS.floaties.forEach((f, k) => { f.position.y = PRIS.hubY - 5.6 + Math.sin(t * 2 + k) * 0.1; }); PRIS.beachBall.rotation.y += dt; }
  // 🌀 ventiladores
  if (st === 'fans') for (const f of PRIS.fans) {
    f.bl.rotation.z += dt * 5; f.wind.forEach((w, k) => { w.position.z = 2 + ((t * 4 + k * 1.3) % 12); });
    if (Math.abs(p.x - f.x) < 2.4 && p.z > f.z0 && p.z < f.z1 && !player.onGround) p.z += f.power * dt;
    else if (Math.abs(p.x - f.x) < 2.4 && p.z > f.z0 && p.z < f.z1) p.z += f.power * 0.2 * dt;
  }
  // 🍳 Chef Panelão e 🤖 Robozão
  const zooka = PRIS.weapon === 'zooka';
  if ((st === 'kitchen' || st === 'roof') && zooka && player.rig.attack > (PRIS.prevAtk2 || 0) + 0.01) prisFire();
  PRIS.prevAtk2 = Math.max(0, player.rig.attack);
  if (st === 'kitchen') {
    const B = PRIS.boss;
    if (!B.dead) {
      B.t += dt;
      const K = PRIS.kitchen, cx = (K.x0 + K.x1) / 2, cz = (K.z0 + K.z1) / 2;
      B.g.position.set(cx + Math.cos(B.t * 0.45) * 8, K.y + 5 + Math.sin(B.t * 2) * 0.6, cz + Math.sin(B.t * 0.45) * 5);
      B.g.rotation.y = Math.atan2(p.x - B.g.position.x, p.z - B.g.position.z) + Math.PI;
      B.arm.rotation.x = Math.sin(B.t * 3) * 0.6;
      B.shotT -= dt; if (B.shotT <= 0) { B.shotT = 1.8; prisShoot(B.g.position.clone(), new THREE.Vector3(p.x, p.y + 1.2, p.z), 'boss', 11); }
      if (B.hurt > 0) { B.hurt -= dt; B.g.scale.setScalar(1 + B.hurt * 0.4); } else B.g.scale.setScalar(1);
    } else if (B.g.visible) { B.g.position.y -= dt * 3; B.g.rotation.z += dt * 2; if (B.g.position.y < PRIS.kitchen.y - 2) B.g.visible = false; }
  }
  if (st === 'roof') {
    const Mh = PRIS.mech, mg = Mh.g;
    if (!Mh.dead) {
      Mh.t += dt;
      const dx = p.x - mg.position.x, dz = p.z - mg.position.z, d = Math.hypot(dx, dz);
      if (d > 9) { mg.position.x += dx / d * 1.6 * dt; mg.position.z += dz / d * 1.6 * dt; }
      mg.rotation.y = Math.atan2(dx, dz);
      const w = Math.sin(Mh.t * 3); Mh.legs[0].rotation.x = w * 0.35; Mh.legs[1].rotation.x = -w * 0.35; Mh.arms.forEach(a => { a.rotation.x = -1.3 + Math.sin(Mh.t * 2) * 0.1; });
      Mh.siren.material.emissive.set(Math.floor(t * 4) % 2 ? '#ff3030' : '#000000');
      Mh.shotT -= dt; if (Mh.shotT <= 0) { Mh.shotT = 2.0; const a = Mh.arms[Math.floor(Mh.t) % 2], wp = new THREE.Vector3(); a.getWorldPosition(wp); wp.y -= 3; prisShoot(wp, new THREE.Vector3(p.x, p.y + 1.2, p.z), 'mech', 12); tone(300, 0.15, 'square', 0.05); }
    } else {
      if (mg.visible) { mg.rotation.z = Math.min(1.5, mg.rotation.z + dt * 1.2); if (mg.rotation.z >= 1.5) { poof(mg.position, '#9aa3ad', 30); mg.visible = false; } }
      const H = PRIS.escHeli; H.t += dt; H.g.visible = true; H.rot.rotation.y += dt * 25;
      H.g.position.set(H.x, PRIS.roofArea.y + Math.max(0, 25 - H.t * 8.5), H.z);
    }
  }
  // comida voando: acerta chefões ou o jogador
  for (const f of [...PRIS.foods]) {
    f.life -= dt; f.v.y -= 8 * dt; f.m.position.addScaledVector(f.v, dt);
    let hit = false;
    if (f.owner === 'player') {
      if (st === 'kitchen' && !PRIS.boss.dead && f.m.position.distanceTo(PRIS.boss.g.position) < 2.6) {
        hit = true; const B = PRIS.boss; B.hp--; B.hurt = 0.3; tone(180, 0.1, 'square', 0.08);
        if (B.hp <= 0) { B.dead = true; sfx('yay'); poof(B.g.position, '#ffffff', 30); toast('🎉 Você derrotou o Chef Panelão! Suba para o telhado 🪜'); mission('prison_boss'); }
      }
      if (st === 'roof' && !PRIS.mech.dead) { const mp = PRIS.mech.g.position; if (Math.hypot(f.m.position.x - mp.x, f.m.position.z - mp.z) < 3.2 && f.m.position.y < mp.y + 10) {
        hit = true; const Mh = PRIS.mech; Mh.hp--; tone(160, 0.1, 'square', 0.08); poof(f.m.position, '#ffd34a', 4);
        if (Mh.hp <= 0) { Mh.dead = true; sfx('yay'); toast('👮💥 O GUARDA GIGANTE CAIU! O helicóptero está chegando! 🚁'); for (let k = 0; k < 4; k++) poof(Mh.g.position, ['#ff4a4a', '#ffd34a', '#3aa0ff', '#ff7ad9'][k], 16); }
      } }
    } else if (f.m.position.distanceTo(new THREE.Vector3(p.x, p.y + 1.2, p.z)) < 1.1) { hit = true; prisHurt(f.owner === 'mech' ? '👮 O Guarda Gigante te pegou! Tente de novo' : '🍳 O Chef te acertou! Tente de novo'); }
    if (hit || f.life <= 0 || f.m.position.y < p.y - 15) { PRIS.g.remove(f.m); f.m.geometry.dispose(); PRIS.foods.splice(PRIS.foods.indexOf(f), 1); if (hit) poof(f.m.position, '#ff8a2a', 5); }
  }
  // HUD da fuga
  if (PRIS.running) {
    const S = PRIS_STAGES[st];
    let extra = '';
    if (st === 'skel' || st === 'kitchen' || st === 'roof') extra += ' • ' + '❤️'.repeat(Math.max(0, PRIS.hp)) + '🤍'.repeat(Math.max(0, PRIS.hpMax - PRIS.hp));
    if (st === 'kitchen' && !PRIS.boss.dead) extra += ` • 🍳 ${PRIS.boss.hp}/${PRIS.boss.max}`;
    if (st === 'roof' && !PRIS.mech.dead) extra += ` • 👮 ${PRIS.mech.hp}/${PRIS.mech.max}`;
    if (PRIS.speedT > 0) extra += ' • ⚡';
    if (S) tagHud.textContent = `⏱️ ${Math.floor(PRIS.time / 60)}:${String(Math.floor(PRIS.time % 60)).padStart(2, '0')} • ${S.name}${extra}`;
  }
}
// ---- 🎡 Parque Colorido: entrar, dia de festa, noite dos monstrinhos, lâmpadas e caixas ----
function parkWorld(y) { return y > 380 ? 2 : y > 200 ? 1 : 0; } // 0 Vila, 1 Prisão, 2 Parque
function enterPark() {
  if (PARK.on) return;
  stopEmote(); if (player.vehicle) exitVehicle(); if (player.passenger) netEndRide(true);
  PARK.on = true; PARK.arrived = false; sfx('boing'); tone(500, 0.6, 'sine', 0.06, 0, 1200);
  prisFade(() => {
    PARK.arrived = true; PARK.g.visible = true; parkSetPhase('day'); PARK.dayT = 60; PARK.mazeOpen = false; parkCart(PARK.coaster.u0); parkKidsInit();
    player.pos.set(PARK.spawn.x, PARK.y + 0.1, PARK.spawn.z); player.vy = 0; player.heading = Math.PI; camYaw = 0;
    if (myPet) myPet.rig.group.visible = false;
    prisOverlay('🎡 PARQUE<br>COLORIDO', 'De dia é festa: carrossel, roda-gigante e piscina de bolinhas!<br>Mas quando a noite chega, as luzes apagam e os <b>Monstrinhos Coloridos</b> saem para brincar de pegar...<br>Ache as 6 lâmpadas e ligue o gerador para salvar o parque!',
      [['▶ BRINCAR', () => { toast('🎠 Divirta-se! Quando quiser a aventura, vá até o ⚡ gerador no meio do parque'); }], ['🌀 Voltar para a Vila', exitPark, 'alt']]);
    mission('park');
  });
}
function exitPark() {
  if (!PARK.on) return;
  prisFade(() => {
    parkStopRide(); parkExt(false); parkSetPhase('off');
    PARK.on = false; PARK.arrived = false; PARK.g.visible = false; tagHud.style.display = 'none';
    if (prisUI) prisUI.style.display = 'none';
    player.pos.set(PARK.portal.x, 0, PARK.portal.z - 3); player.vy = 0; player.heading = Math.PI; camYaw = 0;
    if (myPet) { myPet.rig.group.visible = true; myPet.pos.set(player.pos.x - 1, 0, player.pos.z); }
    sfx('boing'); toast('🌀 Você voltou para a Praia do Lago!');
  });
}
function parkSetPhase(ph) {
  PARK.phase = ph; const night = ph === 'night';
  PARK.dome.material.map = night ? PARK.skyNight : PARK.skyDay; PARK.dome.material.needsUpdate = true;
  PARK.lampM.emissive.set(night ? '#000000' : '#fff0a0'); PARK.lampM.color.set(night ? '#5a5a50' : '#fff6c0');
  for (const m of PARK.monsters) m.g.visible = night;
  for (const b of PARK.bulbs) { b.g.visible = night && b.on && PARK.nightN !== 2; }
  for (const f of PARK.fires) f.g.visible = night && PARK.nightN === 2 && f.hp > 0;
  if (ph !== 'night') { parkExt(false); }
  if (ph !== 'night') for (const s of PARK.slime) { s.life = 0; s.m.visible = false; }
}
// escolher a noite (capítulo)
function parkChooseNight() {
  const un = save.parkNight || 1;
  prisOverlay('🌙 QUAL NOITE?', 'Escolha a aventura. Salve o parque para liberar a próxima!', [
    ['💡 Noite 1: As Luzes', () => parkStartNight(false, 1)],
    [un >= 2 ? '🔥 Noite 2: O Incêndio' : '🔒 Noite 2: O Incêndio', () => { if (un >= 2) parkStartNight(false, 2); else toast('🔒 Salve o parque na Noite 1 para liberar o Incêndio!'); }],
    ['🎠 Agora não', () => {}, 'alt']]);
}
// 🧯 extintor na mão
function parkExt(on) {
  if (on) { PARK.ext = { charge: 100 }; if (PARK.extHand.parent !== player.rig.armR) player.rig.armR.add(PARK.extHand); PARK.extHand.visible = true; }
  else { PARK.ext = null; PARK.extHand.visible = false; }
}
function parkSpray(f) {
  if (!PARK.ext || PARK.ext.charge <= 0) { toast('🧯 O extintor acabou! Recarregue no armário vermelho'); return; }
  PARK.ext.charge = Math.max(0, PARK.ext.charge - 20); PARK.sprayT = 0.9; PARK.sprayAt = f;
  player.heading = Math.atan2(f.x - player.pos.x, f.z - player.pos.z); tone(900, 0.5, 'sawtooth', 0.03, 0, 300);
  const dmg = 34; f.hp = Math.max(0, f.hp - dmg); if (PARK.mirror) netParkEvent('x' + PARK.fires.indexOf(f) + '.' + dmg);
  parkFireCheck(f);
}
function parkFireCheck(f, who) {
  if (f.hp <= 0 && f.g.visible) { f.g.visible = false; poof({ x: f.x, y: PARK.y + 1, z: f.z }, '#ffffff', 18); sfx('buy');
    const left = PARK.fires.filter(q => q.hp > 0).length;
    if (left === 0) { if (!PARK.mirror) parkWin(); } else toast(`🧯 ${who ? who + ' apagou um fogo! ' : 'Fogo apagado! '}Faltam ${left} 🔥`); }
}
function parkStartNight(mirror = false, n) {
  n = n || PARK.nightN || 1;
  if (!mirror && netParkLeader()) { netParkEvent('n' + n); toast('🌙 Chamando a noite para todo mundo...'); return; }
  PARK.nightN = n; PARK.spdK = n === 2 ? 1.15 : 1;
  parkStopRide(); parkHide(false); parkExt(false); if (prisUI) prisUI.style.display = 'none';
  if (n === 2) { const sp = PARK.fireSpots.slice().sort(() => Math.random() - 0.5); PARK.fires.forEach((f, i) => { if (!mirror) { f.x = sp[i][0]; f.z = sp[i][1]; } f.hp = 100; f.g.position.set(f.x, PARK.y, f.z); }); }
  else PARK.fires.forEach(f => { f.hp = 0; });
  parkSetPhase('night'); PARK.t = 0; PARK.carry = 0; PARK.placed = 0; PARK.placedSeen = -1; PARK.slowT = 0;
  if (!mirror) PARK.night = (PARK.night || 0) + 1;
  PARK.gen.sockets.forEach(s => s.material.color.set('#4a4a3a'));
  const spots = PARK.bulbSpots.slice().sort(() => Math.random() - 0.5);
  PARK.bulbs.forEach((b, i) => { b.on = n === 1; b.taken = false; if (!mirror) { b.x = spots[i][0]; b.z = spots[i][1]; } b.g.position.set(b.x, PARK.y, b.z); b.g.visible = n === 1; });
  PARK.monsters.forEach(m => { m.pos.set(m.home[0], PARK.y, m.home[1]); m.chase = false; m.target = null; m.rest = 2 + Math.random() * 2; m.g.position.copy(m.pos); });
  player.pos.set(PARK.spawn.x, PARK.y + 0.1, PARK.spawn.z); camYaw = 0;
  tone(220, 0.8, 'sawtooth', 0.06, 0, 80); tone(160, 1.0, 'square', 0.05, 0.3, 60);
  if (n === 2) { tone(120, 1.2, 'sawtooth', 0.06, 0, 300); toast('🔥 FOGO NO PARQUE! Pegue um 🧯 extintor no armário vermelho e apague os 6 fogos. Cuidado com os monstrinhos!'); }
  else toast('🌙 As luzes apagaram! Ache as 6 💡 lâmpadas e traga para o ⚡ gerador. Esconda-se nas 📦 caixas!');
}
function parkCaught(m) {
  parkHide(false); PARK.carry = 0; // as lâmpadas que estavam na mão voltam para os lugares
  const back = []; PARK.bulbs.forEach((b, i) => { if (b.taken) { b.taken = false; b.on = true; b.g.visible = true; back.push(i); } });
  if (back.length && PARK.mirror) netParkEvent('r' + back.join('.'));
  player.pos.set(PARK.spawn.x, PARK.y + 0.1, PARK.spawn.z); player.vy = 0;
  for (const o of PARK.monsters) { o.chase = false; o.target = null; o.pos.set(o.home[0], PARK.y, o.home[1]); o.rest = 3; }
  poof(player.pos, '#ff7ad9', 14); sfx('boing');
  toast(PARK.nightN === 2 ? `${m.icon} O ${m.name} te pegou! Volte e continue apagando o fogo!` : `${m.icon} O ${m.name} te pegou! As lâmpadas da mão voltaram para o lugar. Tente de novo!`);
}
function parkPlace(k, who) {
  for (let i = 0; i < k && PARK.placed < 6; i++) { PARK.gen.sockets[PARK.placed].material.color.set('#fff36a'); PARK.placed++; }
  sfx('buy');
  if (PARK.placed >= 6) parkWin(); else toast(`⚡ ${who ? who + ' colocou lâmpada! ' : ''}${PARK.placed} de 6 lâmpadas no gerador! Faltam ${6 - PARK.placed}`);
}
function parkWin() {
  const n = PARK.nightN || 1, prize = n === 2 ? 80 : 60;
  parkSetPhase('day'); PARK.dayT = 999; sfx('yay'); save.coins += prize; mission(n === 2 ? 'park_fire' : 'park_win');
  const unlocked = n >= (save.parkNight || 1) && n < 2; if (unlocked) save.parkNight = n + 1;
  persist(); updateHUD();
  if (typeof startFireworks === 'function') try { startFireworks(); } catch (e) {}
  const tm = `${Math.floor(PARK.t / 60)}:${String(Math.floor(PARK.t % 60)).padStart(2, '0')}`;
  const txt = n === 2 ? 'Todos os fogos apagados! Você é o bombeiro do parque 🚒' : 'As luzes voltaram e os Monstrinhos foram dormir!';
  prisOverlay(n === 2 ? '🧯 VOCÊ APAGOU<br>O INCÊNDIO!' : '💡 VOCÊ SALVOU<br>O PARQUE!', `${txt}<br>Tempo: <b>${tm}</b> • +${prize} 🪙${unlocked ? '<br>🔓 <b>Noite 2: O Incêndio</b> liberada!' : ''}`,
    [['🌙 Escolher a noite', parkChooseNight], ['🎠 Continuar brincando', () => {}], ['🌀 Voltar para a Vila', exitPark, 'alt']]);
}
// 📦 esconder na caixa
function parkHide(bx) {
  if (bx) { parkStopRide(); PARK.hide = bx; player.pos.set(bx.x, PARK.y, bx.z + 1.3); bx.m.scale.set(1.05, 0.95, 1.05); player.rig.group.visible = false; sfx('click'); toast('📦 Escondido! Os monstrinhos não te veem aqui'); }
  else if (PARK.hide) { PARK.hide.m.scale.set(1, 1, 1); PARK.hide = null; player.rig.group.visible = true; }
}

// 🧒 crianças brincando no parque (de dia): andando, nos brinquedos, no circo e comendo
const PARK_POI = [[-30, 33], [-40, 46], [-22, 60], [46, -6], [28, 42], [55.5, -33], [20, -26], [-60, 32], [0, 7], [-34, -14], [10, 30], [-10, -24], [62, 30]];
const PARK_LINES = ['Oi! 👋', 'Que legal! 🎡', 'Uhuuu! 🎉', 'Vem brincar! 😄', 'Hummm 🍭', 'Bora no carrossel! 🎠', 'O palhaço é engraçado! 🤡', 'Já foi no labirinto? 🌿'];
function parkKidsInit() {
  if (PARK.kids) return; PARK.kids = [];
  const add = (role, extra = {}) => { const rig = makeRig(randomLook({ accessory: 'nenhum' })); rig.group.scale.multiplyScalar(0.85); PARK.g.add(rig.group); const k = Object.assign({ role, rig, pos: new THREE.Vector3(), heading: 0, t: Math.random() * 5, wait: 0, target: null, sayT: 3 + Math.random() * 8 }, extra); PARK.kids.push(k); return k; };
  for (let i = 0; i < 6; i++) { const k = add('walk'); const q = PARK_POI[i * 2 % PARK_POI.length]; k.pos.set(q[0] + Math.random() * 3, PARK.y, q[1] + Math.random() * 3); }
  for (const i of [1, 4, 6]) add('carousel', { i });
  for (const i of [2, 7]) add('wheel', { i });
  for (const i of [1, 2]) add('coaster', { i });
  for (let i = 0; i < 3; i++) add('pit', { ox: (Math.random() - 0.5) * 8, oz: (Math.random() - 0.5) * 8, ph: i * 2 });
  for (const [r, i] of [[0, 3], [1, 5], [0, 9], [2, 7]]) add('circus', { r, i });
  for (let i = 0; i < 3; i++) add('eat', { i, icon: ['🍭', '🍦', '🍕'][i] });
}
function parkKidSay(k, text) {
  if (k.bubble) { k.rig.group.remove(k.bubble); k.bubble.material.map.dispose(); }
  k.bubble = bubble(text); k.bubble.position.y = 4.2; k.rig.group.add(k.bubble); k.bubbleT = 2.6;
}
function updateParkKids(dt, t) {
  if (!PARK.kids) return;
  const day = PARK.phase !== 'night', p = player.pos, Y = PARK.y, w = new THREE.Vector3();
  for (const k of PARK.kids) {
    const g = k.rig.group;
    if (!day) { g.visible = false; continue; }
    k.t += dt; const r = k.rig;
    const sit = () => { r.legL.rotation.x = r.legR.rotation.x = -1.5; };
    if (k.role === 'walk') {
      if (!k.target || (Math.hypot(k.target[0] - k.pos.x, k.target[1] - k.pos.z) < 1 && (k.wait -= dt) <= 0)) { const q = PARK_POI[Math.floor(Math.random() * PARK_POI.length)]; k.target = [q[0] + (Math.random() - 0.5) * 4, q[1] + (Math.random() - 0.5) * 4]; k.wait = 2 + Math.random() * 4; }
      const dx = k.target[0] - k.pos.x, dz = k.target[1] - k.pos.z, d = Math.hypot(dx, dz); let sp = 0;
      if (d > 1) { sp = 2.6; k.pos.x += dx / d * sp * dt; k.pos.z += dz / d * sp * dt; k.heading = angLerp(k.heading, Math.atan2(dx, dz), Math.min(1, dt * 6)); }
      g.position.set(k.pos.x, Y + (sp ? 0 : Math.abs(Math.sin(k.t * 5)) * 0.25), k.pos.z); g.rotation.y = k.heading; animateRig(r, sp, dt);
      if (!sp) { r.armL.rotation.x = r.armR.rotation.x = -2.6 + Math.sin(k.t * 8) * 0.3; }
    } else if (k.role === 'carousel') { PARK.carousel.horses[k.i].body.getWorldPosition(w); g.position.set(w.x, w.y + 0.1, w.z); g.rotation.y = PARK.carousel.spin.rotation.y + Math.PI - PARK.carousel.horses[k.i].a; sit(); r.armL.rotation.x = -1.2; r.armR.rotation.x = -2.8 + Math.sin(k.t * 4) * 0.3; }
    else if (k.role === 'wheel') { PARK.wheel.cabs[k.i].cab.getWorldPosition(w); g.position.set(w.x + 0.5, w.y - 2.1, w.z); g.rotation.y = 0; r.armL.rotation.x = r.armR.rotation.x = -0.3; }
    else if (k.role === 'coaster') { const cg = PARK.coaster.cars[k.i]; g.position.set(cg.position.x, cg.position.y + 0.45, cg.position.z); g.quaternion.copy(cg.quaternion); sit(); const moving = PARK.ride && PARK.ride.kind === 'coaster'; r.armL.rotation.x = r.armR.rotation.x = moving ? Math.PI - 0.3 : -0.4; }
    else if (k.role === 'pit') { const b = Math.abs(Math.sin(k.t * 3 + k.ph)); g.position.set(PARK.pit.x + k.ox + Math.sin(k.t * 0.5 + k.ph) * 1.5, Y - 0.05 + b * 1.3, PARK.pit.z + k.oz + Math.cos(k.t * 0.4 + k.ph) * 1.5); g.rotation.y = k.t * 0.6 + k.ph; r.armL.rotation.x = r.armR.rotation.x = -2.8 + b * 0.5; }
    else if (k.role === 'circus') { const CI = PARK.circus, a = 0.6 + k.i / 14 * (Math.PI * 2 - 1.2), rr = 9 + k.r * 1.4, top = 0.6 + k.r * 0.7; g.position.set(CI.x + Math.cos(a) * rr, Y + top - 0.55, CI.z + Math.sin(a) * rr); g.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)); sit(); const cheer = Math.sin(k.t * 1.3 + k.i) > 0.6; r.armL.rotation.x = r.armR.rotation.x = cheer ? -2.8 + Math.sin(k.t * 12) * 0.3 : -0.4; }
    else if (k.role === 'eat') { const tx = -64 + k.i * 20, tz = 61, a = 0.8 + k.i; g.position.set(tx + Math.cos(a) * 1.5, Y + 0.5 - 0.55, tz + Math.sin(a) * 1.5); g.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)); sit(); r.armR.rotation.x = -1.6 + Math.sin(k.t * 3) * 0.4; r.armL.rotation.x = -0.4;
      if (!k.food) { k.food = textSprite(k.icon, '#fff', 0.7); k.food.material.depthTest = true; k.food.position.set(0, -1.15, 0.35); r.armR.add(k.food); } }
    // quem está longe fica escondido (deixa o tablet leve)
    const far = Math.hypot(g.position.x - p.x, g.position.z - p.z) > 65; g.visible = !far;
    // falam quando você chega perto
    if (k.bubbleT > 0) { k.bubbleT -= dt; if (k.bubbleT <= 0 && k.bubble) { g.remove(k.bubble); k.bubble.material.map.dispose(); k.bubble = null; } }
    k.sayT -= dt; if (k.sayT <= 0) { k.sayT = 8 + Math.random() * 10; if (!far && Math.hypot(g.position.x - p.x, g.position.z - p.z) < 12) parkKidSay(k, k.role === 'eat' ? 'Hummm ' + k.icon : k.role === 'circus' ? 'Olha o palhaço! 🤡' : k.role === 'coaster' ? 'Vem no carrinho! 🎢' : PARK_LINES[Math.floor(Math.random() * PARK_LINES.length)]); }
  }
}
// 🎢 os 3 vagões em cima do trilho
function parkCart(u) {
  const CO = PARK.coaster;
  CO.cars.forEach((cg, k) => { const uu = (((u - k * 2.6 / CO.len) % 1) + 1) % 1, q = CO.curve.getPointAt(uu), q2 = CO.curve.getPointAt((uu + 0.002) % 1); cg.position.copy(q); cg.lookAt(q2); });
}
// 🎠 brinquedos
function parkStopRide() { if (PARK.ride) { PARK.ride = null; player.vy = 0; } }
function updateParkRide(dt) {
  if (!PARK.on) return false;
  if (PARK.hide) { player.vy = 0; if (input.jump) { parkHide(false); input.jump = false; } return true; }
  const r = PARK.ride; if (!r) return false;
  r.t += dt; const w = new THREE.Vector3();
  if (r.kind === 'coaster') {
    const CO = PARK.coaster, here = CO.curve.getPointAt(((r.u % 1) + 1) % 1);
    const v = clamp(6 + (16 - (here.y - PARK.y)) * 1.0, 6, 19); r.u += v * dt / CO.len; parkCart(r.u);
    const t = CO.curve.getTangentAt(((r.u % 1) + 1) % 1); player.pos.set(here.x, here.y + 0.45, here.z); player.heading = Math.atan2(t.x, t.z);
    player.vy = 0; player.onGround = true; player.rig.group.position.copy(player.pos); player.rig.group.rotation.y = player.heading;
    player.rig.legL.rotation.x = player.rig.legR.rotation.x = -1.5; player.rig.armL.rotation.x = player.rig.armR.rotation.x = Math.PI - 0.3 + Math.sin(r.u * 80) * 0.15; // sentado, braços para cima!
    if (r.u - CO.u0 >= 1) { PARK.ride = null; parkCart(CO.u0); player.pos.set(CO.board.x, PARK.y + 1.3, CO.board.z - 2); sfx('yay'); toast('🎢 Uhuuu! Que montanha-russa! Quer ir de novo?'); }
    input.jump = false; return true;
  }
  if (r.kind === 'carousel') { PARK.carousel.horses[r.i].body.getWorldPosition(w); player.pos.set(w.x, w.y + 0.15, w.z); player.heading = PARK.carousel.spin.rotation.y + Math.PI - PARK.carousel.horses[r.i].a; }
  else { PARK.wheel.cabs[r.i].cab.getWorldPosition(w); player.pos.set(w.x, w.y - 2.1, w.z); player.heading = 0; }
  player.vy = 0; player.onGround = true; player.rig.group.position.copy(player.pos); player.rig.group.rotation.y = player.heading;
  const end = r.kind === 'carousel' ? 20 : 26;
  if (input.jump || r.t > end) { const back = r.kind === 'carousel' ? { x: PARK.carousel.x, z: PARK.carousel.z + 9 } : PARK.wheel.board; PARK.ride = null; player.pos.set(back.x, PARK.y + 0.1, back.z); input.jump = false; }
  return true;
}
function parkAction() {
  if (!PARK.on || !PARK.arrived) return null;
  const p = player.pos;
  if (PARK.hide) return { icon: '📦', label: 'Sair da caixa', run: () => parkHide(false) };
  if (PARK.ride) return PARK.ride.kind === 'coaster' ? null : { icon: '🚪', label: 'Descer', run: () => { input.jump = true; } };
  const near = (o, r) => Math.hypot(p.x - o.x, p.z - o.z) < r;
  if (PARK.phase === 'night' && PARK.nightN === 2) {
    for (const c of PARK.cabs) if (near(c, 2.3)) return { icon: '🧯', label: PARK.ext ? 'Recarregar extintor' : 'Pegar extintor', run: () => { parkExt(true); sfx('click'); toast('🧯 Extintor cheio! Chegue perto do fogo e aperte para jogar espuma'); } };
    if (PARK.ext) { let best = null, bd = 4.8; for (const f of PARK.fires) if (f.hp > 0) { const d = Math.hypot(p.x - f.x, p.z - f.z); if (d < bd) { bd = d; best = f; } } if (best) return { icon: '🧯', label: `Apagar o fogo (${Math.ceil(PARK.ext.charge / 20)})`, run: () => parkSpray(best) }; }
  }
  if (PARK.phase === 'night') {
    for (const b of PARK.boxes) if (near(b, 2.4)) return { icon: '📦', label: 'Esconder na caixa', run: () => parkHide(b) };
    if (near(PARK.gen, 4) && PARK.carry > 0) return { icon: '💡', label: `Colocar ${PARK.carry} lâmpada${PARK.carry > 1 ? 's' : ''}`, run: () => {
      const k = PARK.carry; PARK.carry = 0; PARK.bulbs.forEach(b => { b.taken = false; });
      if (PARK.mirror) { netParkEvent('g' + k); PARK.placed = Math.min(6, PARK.placed + k); PARK.gen.sockets.forEach((so, i) => so.material.color.set(i < PARK.placed ? '#fff36a' : '#4a4a3a')); sfx('buy'); toast(`⚡ ${PARK.placed} de 6 lâmpadas no gerador!`); }
      else parkPlace(k);
    } };
    return null;
  }
  if (near(PARK.gen, 4.5)) return { icon: '🌙', label: 'Começar a noite', run: parkChooseNight };
  if (near(PARK.coaster.board, 3.5) && p.y > PARK.y + 0.5) return { icon: '🎢', label: 'Andar na montanha-russa', run: () => { PARK.ride = { kind: 'coaster', u: PARK.coaster.u0, t: 0 }; sfx('click'); toast('🎢 Segura firme! Lá vamos nós!'); } };
  for (const f of PARK.foods) if (near(f, 2.6)) return { icon: f.icon, label: `Comprar (1 🪙)`, run: () => { if (save.coins < 1) { toast('🪙 Precisa de 1 moeda'); return; } save.coins--; persist(); updateHUD(); sfx('buy'); holdFood(f.icon, f.msg); } };
  for (const gm of PARK.games) if (near(gm, 2.8)) return { icon: gm.icon, label: `Jogar (1 🪙)`, run: () => {
    if (save.coins < 1) { toast('🪙 Precisa de 1 moeda'); return; } save.coins--; sfx('click');
    if (Math.random() < 0.6) { save.coins += 3; sfx('yay'); poof({ x: gm.x, y: PARK.y + 2, z: gm.z - 2 }, '#ffd34a', 14); toast(`${gm.icon} ACERTOU! Ganhou um bichinho de pelúcia e +3 🪙`); mission('park_game'); }
    else toast(`${gm.icon} Quase! Tente de novo`);
    persist(); updateHUD(); } };
  { const ch = PARK.maze.chest; if (near(ch, 2.4)) return PARK.mazeOpen ? null : { icon: '💰', label: 'Abrir o baú', run: () => { PARK.mazeOpen = true; save.coins += 15; persist(); updateHUD(); sfx('yay'); poof({ x: ch.x, y: PARK.y + 1, z: ch.z }, '#ffd34a', 20); toast('💰 Você achou o tesouro do labirinto! +15 🪙'); mission('park_maze'); } }; }
  { const c = PARK.carousel; if (near(c, 8.5) && !near(c, 1.5)) return { icon: '🎠', label: 'Andar no carrossel', run: () => {
    let best = 0, bd = 1e9; const w = new THREE.Vector3(); c.horses.forEach((h, i) => { h.body.getWorldPosition(w); const d = Math.hypot(w.x - p.x, w.z - p.z); if (d < bd) { bd = d; best = i; } });
    PARK.ride = { kind: 'carousel', i: best, t: 0 }; sfx('click'); toast('🎠 Uhuu! Pule para descer'); } }; }
  if (near(PARK.wheel.board, 3)) return { icon: '🎡', label: 'Andar na roda-gigante', run: () => {
    let best = 0, by = 1e9; const w = new THREE.Vector3(); PARK.wheel.cabs.forEach((c, i) => { c.cab.getWorldPosition(w); if (w.y < by) { by = w.y; best = i; } });
    PARK.ride = { kind: 'wheel', i: best, t: 0 }; sfx('click'); toast('🎡 Lá vamos nós! Dá para ver o parque inteiro'); } };
  return null;
}
function updatePark(dt, t) {
  PARK.portal.disk.rotation.z = t * 1.5; PARK.portal.wheel.rotation.z = t * 0.25;
  if (!PARK.on) {
    const p = player.pos, P = PARK.portal;
    if (!player.vehicle && p.y < 2.5 && Math.abs(p.x - P.x) < 1.3 && Math.abs(p.z - P.z) < 0.6) enterPark();
    return;
  }
  if (!PARK.arrived) return;
  const p = player.pos, Y = PARK.y;
  PARK.back.disk.rotation.z = -t * 1.5;
  if (Math.hypot(p.x - PARK.back.x, p.z - PARK.back.z) < 1.0 && !PARK.ride) { exitPark(); return; }
  if (p.y < Y - 8) { player.pos.set(PARK.spawn.x, Y + 0.1, PARK.spawn.z); player.vy = 0; }
  // brinquedos girando
  const C = PARK.carousel; C.spin.rotation.y += dt * 0.6; C.horses.forEach(h => { h.body.position.y = Math.sin(t * 2.2 + h.ph) * 0.45; });
  PARK.wheel.wheel.rotation.z += dt * 0.2; PARK.wheel.cabs.forEach(c => { c.piv.rotation.z = -PARK.wheel.wheel.rotation.z; });
  updateParkKids(dt, t);
  // baú aberto, patinhos da pescaria, circo
  PARK.maze.chest.lid.rotation.x = PARK.mazeOpen ? Math.max(-1.6, PARK.maze.chest.lid.rotation.x - dt * 3) : 0;
  PARK.ducks.forEach((d, i) => { d.a += dt * 0.6; d.d.position.set(d.x + Math.cos(d.a) * 1.3, d.y + Math.sin(t * 3 + i) * 0.04, d.z + Math.sin(d.a) * 1.3); d.d.rotation.y = -d.a; });
  { const CI = PARK.circus; const dc = Math.hypot(p.x - CI.x, p.z - CI.z);
    if (dc < 40) {
      CI.traps.forEach((tr, i) => { const sw = Math.sin(t * 1.4 + tr.ph) * 0.9; tr.piv.rotation.z = sw; tr.rig.legL.rotation.x = tr.rig.legR.rotation.x = Math.sin(t * 2.8 + tr.ph) * 0.4; });
      const c = CI.clown; c.group.rotation.y = Math.sin(t * 0.5) * 0.8; c.armL.rotation.x = -1.4 + Math.sin(t * 6) * 0.4; c.armR.rotation.x = -1.4 - Math.sin(t * 6) * 0.4; c.group.position.y = Math.abs(Math.sin(t * 3)) * 0.2;
      CI.balls.forEach((b, i) => { const a = t * 4 + i * 2.1; b.position.set(c.group.position.x + Math.cos(a) * 0.6, 2.4 + Math.abs(Math.sin(a)) * 1.3, c.group.position.z + 0.6); });
      if (dc < 12 && (!PARK.honkT || PARK.honkT < t)) { PARK.honkT = t + 6; tone(520, 0.15, 'square', 0.05); tone(390, 0.2, 'square', 0.05, 0.18); toast('🤡 Fom fom! O palhaço está fazendo malabarismo!'); }
    }
    PARK.circusFlag.rotation.y = Math.sin(t * 2) * 0.3; }
  // piscina de bolinhas: anda devagar dentro
  const inPit = Math.abs(p.x - PARK.pit.x) < PARK.pit.h && Math.abs(p.z - PARK.pit.z) < PARK.pit.h && p.y < Y + 0.6;
  if (PARK.slowT > 0) PARK.slowT -= dt;
  PARK.slow = inPit || PARK.slowT > 0;
  if (PARK.phase === 'day') {
    tagHud.style.display = 'block'; tagHud.textContent = '🎡 Parque Colorido • ⚡ vá ao gerador para começar a noite';
    return;
  }
  if (PARK.phase !== 'night') return;
  PARK.t += dt;
  const clk = `${Math.floor(PARK.t / 60)}:${String(Math.floor(PARK.t % 60)).padStart(2, '0')}`;
  tagHud.style.display = 'block';
  if (PARK.nightN === 2) {
    const left = PARK.fires.filter(f => f.hp > 0).length;
    tagHud.textContent = `🔥 ${clk} • fogos: ${left} • ${PARK.ext ? `🧯 ${PARK.ext.charge}%` : '🧯 pegue um extintor!'}`;
    for (const f of PARK.fires) if (f.hp > 0) {
      const k = 0.35 + 0.65 * f.hp / 100;
      f.flames.forEach(fl => { const w = 1 + Math.sin(t * 9 + fl.ph) * 0.18; fl.m.scale.set(k * fl.s, k * fl.s * w * (1.1 + Math.sin(t * 6 + fl.ph) * 0.2), k * fl.s); fl.m.position.y = 0.9 * k * fl.s * w; });
      f.smoke.forEach((sm, i) => { const u = (t * 0.5 + i / 4) % 1; sm.position.set(Math.sin(i * 2 + t) * 0.4, 1.5 + u * 3.5 * k, Math.cos(i * 2) * 0.4); sm.scale.setScalar(0.6 + u * 1.4); sm.material.opacity = 0.45 * (1 - u); });
      f.glow.material.opacity = 0.25 + Math.sin(t * 10) * 0.08;
      const d = Math.hypot(p.x - f.x, p.z - f.z);
      if (d < 1.4 * k + 0.3 && !PARK.hide && !PARK.ride) { const dx = (p.x - f.x) / (d || 1), dz = (p.z - f.z) / (d || 1); p.x = f.x + dx * 2.4; p.z = f.z + dz * 2.4; if (!PARK.hotT || PARK.hotT < t) { PARK.hotT = t + 3; tone(300, 0.2, 'square', 0.05); toast('🔥 Ai, quente! Use o 🧯 extintor de longe'); } }
    }
    // espuma voando até o fogo
    if (PARK.sprayT > 0) { PARK.sprayT -= dt; const f = PARK.sprayAt; for (let i = 0; i < 2; i++) { const fo = PARK.foam.find(q => q.life <= 0); if (!fo || !f) break; fo.life = 0.6; fo.m.visible = true; fo.m.position.set(p.x + Math.sin(player.heading) * 0.8, PARK.y + 1.1, p.z + Math.cos(player.heading) * 0.8); fo.v.set((f.x - fo.m.position.x) / 0.6 + (Math.random() - 0.5) * 2, 0.5, (f.z - fo.m.position.z) / 0.6 + (Math.random() - 0.5) * 2); } }
    for (const fo of PARK.foam) if (fo.life > 0) { fo.life -= dt; fo.m.position.addScaledVector(fo.v, dt); fo.m.scale.setScalar(1 + (0.6 - fo.life) * 2); if (fo.life <= 0) fo.m.visible = false; }
  } else tagHud.textContent = `🌙 ${clk} • 💡 ${PARK.placed}/6 no gerador${PARK.carry ? ` • na mão: ${PARK.carry}` : ''}`;
  // lâmpadas: pega encostando
  for (const b of PARK.bulbs) if (b.on) {
    b.g.position.y = Y + Math.sin(t * 3 + b.x) * 0.15; b.g.rotation.y += dt * 2;
    if (!PARK.hide && Math.hypot(p.x - b.x, p.z - b.z) < 1.3) { b.on = false; b.taken = true; b.g.visible = false; PARK.carry++; sfx('coin'); if (PARK.mirror) netParkEvent('b' + PARK.bulbs.indexOf(b)); toast(`💡 Pegou uma lâmpada! Leve até o ⚡ gerador (${PARK.placed + PARK.carry}/6)`); }
  }
  // slime do Glub
  for (const s of PARK.slime) if (s.life > 0) { s.life -= dt; s.m.material.opacity = Math.min(0.55, s.life * 0.2); if (s.life <= 0) s.m.visible = false; else if (!PARK.hide && Math.hypot(p.x - s.m.position.x, p.z - s.m.position.z) < 1.3) PARK.slowT = 0.6; }
  // os monstrinhos
  const moving = PARK.moving && !PARK.hide && !PARK.ride;
  // todos os jogadores no parque (online também): o monstrinho vai atrás do mais perto que não está escondido
  const targets = [{ x: p.x, z: p.z, me: true, hid: !!(PARK.hide || PARK.ride), mv: moving }];
  if (NET.on) for (const r of netParkRemotes()) targets.push({ x: r.pos.x, z: r.pos.z, me: false, hid: r.d.ph === 1, mv: (r.d.s || 0) > 0.5, name: r.name });
  for (const m of PARK.monsters) {
    m.t += dt;
    const dx = p.x - m.pos.x, dz = p.z - m.pos.z, d = Math.hypot(dx, dz);
    let sp = 0, tx = m.pos.x, tz = m.pos.z;
    if (PARK.mirror) {
      if (m.tx !== undefined) { const k2 = Math.min(1, dt * 6), ox = m.pos.x, oz = m.pos.z; m.pos.x += (m.tx - m.pos.x) * k2; m.pos.z += (m.tz - m.pos.z) * k2; m.heading = angLerp(m.heading, m.th, k2); sp = Math.hypot(m.pos.x - ox, m.pos.z - oz) / Math.max(dt, 1e-3); }
    } else {
    let tg = null, td = 1e9;
    for (const q of targets) { if (q.hid) continue; const qd = Math.hypot(q.x - m.pos.x, q.z - m.pos.z); if ((qd < m.see || (m.hear && q.mv && qd < m.hear)) && qd < td) { tg = q; td = qd; } }
    if (!m.chase && tg && m.rest <= 0) { m.chase = true; m.chaseT = 0; m.prey = tg; if (tg.me) { tone(m.kind === 'faisca' ? 900 : 300, 0.25, 'square', 0.05); toast(`${m.icon} O ${m.name} te viu! CORRE ou se esconde!`); } else toast(`${m.icon} O ${m.name} está atrás de ${tg.name}!`); }
    let prey = null; if (m.chase) { let pd = 1e9; for (const q of targets) { if (q.hid) continue; const qd = Math.hypot(q.x - m.pos.x, q.z - m.pos.z); if (qd < pd) { pd = qd; prey = q; } } }
    if (m.chase) { m.chaseT += dt; const pd = prey ? Math.hypot(prey.x - m.pos.x, prey.z - m.pos.z) : 1e9; if (!prey || pd > m.see * 2.2 + 6 || (m.kind === 'faisca' && m.chaseT > 3.5)) { m.chase = false; m.rest = m.kind === 'faisca' ? 4 : 2; m.target = null; } }
    if (m.rest > 0) m.rest -= dt;
    if (m.chase && prey) { tx = prey.x; tz = prey.z; sp = m.run * (PARK.spdK || 1); }
    else {
      if (!m.target || Math.hypot(m.target[0] - m.pos.x, m.target[1] - m.pos.z) < 1.5) {
        if (m.kind === 'faisca') { const a = (m.t * 0.12) % (Math.PI * 2) + Math.PI / 3; m.target = [Math.cos(a) * 50, Math.sin(a) * 50]; }
        else m.target = [m.home[0] + (Math.random() - 0.5) * 46, m.home[1] + (Math.random() - 0.5) * 46];
        m.target[0] = clamp(m.target[0], -72, 72); m.target[1] = clamp(m.target[1], -72, 72);
      }
      tx = m.target[0]; tz = m.target[1]; sp = m.rest > 0 ? 0 : m.walk * (PARK.spdK || 1);
    }
    const ex = tx - m.pos.x, ez = tz - m.pos.z, ed = Math.hypot(ex, ez) || 1;
    if (sp > 0) { m.pos.x += ex / ed * sp * dt; m.pos.z += ez / ed * sp * dt; m.heading = angLerp(m.heading, Math.atan2(ex, ez), Math.min(1, dt * 6)); }
    m.pos.x = clamp(m.pos.x, -75, 75); m.pos.z = clamp(m.pos.z, -75, 75);
    }
    // jeito de cada um
    const k = m.kind, step = sp > 0 ? Math.sin(m.t * (sp > 3 ? 12 : 7)) : 0;
    let yy = 0;
    if (k === 'rubi') { yy = Math.abs(step) * 0.25; m.parts.ant.forEach((a, i) => { a.rotation.z = Math.sin(m.t * 6 + i) * 0.25; }); m.parts.feet[0].position.z = 0.2 + step * 0.3; m.parts.feet[1].position.z = 0.2 - step * 0.3; }
    else if (k === 'mola') { const s = m.chase ? 1.6 + Math.sin(m.t * 4) * 0.2 : 1 + Math.sin(m.t * 2) * 0.12; m.parts.neck.scale.y = s; m.parts.head.rotation.y = m.chase ? 0 : Math.sin(m.t * 0.9) * 0.9; yy = Math.abs(step) * 0.15; }
    else if (k === 'glub') { m.body.scale.set(1 + Math.sin(m.t * 5) * 0.06, 1 - Math.sin(m.t * 5) * 0.08, 1); m.slimeT -= dt; if (m.slimeT <= 0 && sp > 0) { m.slimeT = 1.2; const s = PARK.slime.find(q => q.life <= 0) || PARK.slime[0]; s.life = 9; s.m.visible = true; s.m.material.opacity = 0.55; s.m.position.set(m.pos.x, Y + 0.04, m.pos.z); } }
    else if (k === 'tinta') { yy = 0.6 + Math.sin(m.t * 2) * 0.35; m.parts.tent.forEach((tg, i) => { tg.rotation.y = Math.sin(m.t * 3 + i) * 0.3; }); m.warpT -= dt; if (m.warpT <= 0 && !m.chase && !PARK.mirror) { m.warpT = 12 + Math.random() * 6; poof(m.g.position, '#ff3fa8', 10); const b = PARK.bulbs.find(q => q.on) || { x: m.home[0], z: m.home[1] }; m.pos.set(clamp(b.x + 6, -72, 72), Y, clamp(b.z - 6, -72, 72)); poof({ x: m.pos.x, y: Y + 2, z: m.pos.z }, '#ff3fa8', 10); } }
    else if (k === 'faisca') { m.parts.legs.forEach((lg, i) => { lg.rotation.z = (i % 2 ? 1 : -1) * step * 0.7; }); yy = Math.abs(step) * 0.2; }
    m.g.position.set(m.pos.x, Y + yy, m.pos.z); m.g.rotation.y = m.heading;
    if (!PARK.hide && !PARK.ride && d < m.catchR && Math.abs(p.y - Y) < 2.5) { parkCaught(m); break; }
  }
}
// luz do parque: de dia claro, à noite bem escuro (mas dá para ver)
function parkLighting() {
  if (!PARK.on || !PARK.arrived) return;
  const night = PARK.phase === 'night';
  sun.intensity = night ? 0.1 : 2.3; sun.color.set(night ? '#8a7aff' : '#ffffff'); hemi.intensity = night ? 0.28 : 1.35;
  document.getElementById('clockIcon').textContent = night ? '🌙' : '☀️'; document.getElementById('clockText').textContent = night ? 'Noite no parque' : 'Dia no parque';
  scene.fog.color.set(night ? '#100a24' : '#bfe4ff');
}

function findAction() {
  if (player.sleeping > 0) return null;
  if (PARK.on) return parkAction();
  if (player.train) return { icon: '🚶', label: 'Descer', run: leaveTrain };
  { const pa = paintAction(); if (pa) return pa; }
  if (player.vehicle) return { icon: '🚪', label: 'Sair', run: exitVehicle };
  if (player.passenger) return { icon: '🚪', label: 'Descer do carro', run: () => netEndRide(true) };
  if (player.ride) return { icon: '🚪', label: 'Descer', run: stopRide };
  if (player.movie) return { icon: '🚪', label: 'Sair do filme', run: stopMovie };
  if (player.slide) return null;
  { const ja = jobAction(); if (ja) return ja; }
  { const pa = policeAction(); if (pa) return pa; }
  { const fa = factoryAction(); if (fa) return fa; }
  { const pr = prisonAction(); if (pr) return pr; }
  { const na = netAction(); if (na) return na; }
  { const ga = gardenAction(); if (ga) return ga; }
  { const fa = farmAction(); if (fa) return fa; }
  { const ra = raceAction(); if (ra) return ra; }
  { const pa = partyAction(); if (pa) return pa; }
  { const sa = snowmanAction(); if (sa) return sa; }
  if (!quiz && places.escola && Math.hypot(player.pos.x - places.escola.x, player.pos.z - places.escola.z) < 4) return { icon: '🧠', label: 'Desafio', run: startQuiz };
  if (!fishing && onDock(player.pos.x, player.pos.z) && player.pos.z > DOCK.z2 - 2.5) return { icon: '🎣', label: 'Pescar', run: startFishing };
  if (Math.hypot(player.pos.x - (slide.x - 4.2), player.pos.z - slide.z) < 2.2) return { icon: '🛝', label: 'Escorregar', run: startSlide };
  if (buildingAt(player.pos.x, player.pos.z) === cine) return { icon: '🍿', label: 'Ver filme', run: startMovie };
  for (const r of rides) if (Math.hypot(player.pos.x - r.base.x, player.pos.z - r.base.z) < 3.5) return { icon: r.icon, label: r.name, run: () => startRide(r) };
  for (const h of houses) {
    if (Math.hypot(player.pos.x - h.bed.x, player.pos.z - h.bed.z) < 2.8) return { icon: '💤', label: 'Dormir', run: () => sleepIn(h) };
  }
  { const ha = houseActions(); if (ha) return ha; }
  for (let i = 0; i < workers.length; i++) {
    const it = SHOP_ITEMS[i], w = workers[i];
    if (it && Math.hypot(player.pos.x - w.pos.x, player.pos.z - w.pos.z) < 3.6) return { icon: it.icon, label: it.cost ? `${it.label} (${it.cost}🪙)` : it.label, run: () => buy(it) };
  }
  for (const p of pets) {
    if (p === myPet && p.rig.group.visible && Math.hypot(player.pos.x - p.pos.x, player.pos.z - p.pos.z) < 1.9) return { icon: '🐾', label: 'Truque', run: () => petTrick(p) };
    if (p.rig.group.visible && Math.hypot(player.pos.x - p.pos.x, player.pos.z - p.pos.z) < 1.9) return { icon: '💛', label: 'Carinho', run: () => petCuddle(p) };
  }
  if (!player.vehicle && player.pos.y < 2) for (const c of train.cars) if (c.seats && c.x !== undefined && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 4.6) return { icon: '🚂', label: 'Embarcar', run: () => boardTrain(c) };
  let best = null, bd = 4.5;
  for (const v of vehicles) {
    if (v.racer || v.netDriven) continue;
    if (Math.abs(v.pos.y - player.pos.y) > 3) continue;
    const d = v.pos.distanceTo(player.pos) - v.radius * 0.6;
    if (d < bd) { bd = d; best = v; }
  }
  if (best) { const v = best; return { icon: v.def.icon, label: 'Entrar', run: () => enterVehicle(v) }; }
  for (const h of houses) {
    if (h.idx === save.home) continue;
    const dx = player.pos.x - h.b.door.x, dz = player.pos.z - h.b.door.z;
    if (dx * dx + dz * dz < 9) return { icon: '🏠', label: 'Morar', run: () => claimHouse(h.idx) };
  }
  if (!tagGame && !hideGame) for (const k of kids) if (k.pos.distanceTo(player.pos) < 3) return { icon: '🎲', label: 'Brincar', run: openGameMenu };
  return null;
}
const fadeEl = document.getElementById('fade');
let zzz = null;
function sleepIn(h) {
  mission('sleep');
  if (player.sleeping > 0) return;
  player.sleeping = 4.2; player.sleepBed = h.bed; player.sleepDone = false;
  player.rig.attack = 0;
  zzz = textSprite('💤 Zzz...', '#bfe6ff', 1.2); zzz.position.set(h.bed.x + h.bed.dir[0] * 1.2, 2.6, h.bed.z + h.bed.dir[1] * 1.2); scene.add(zzz);
  toast('💤 Boa noite!');
}
function updateSleep(dt) {
  if (player.sleeping <= 0) return false;
  player.sleeping -= dt;
  const t = player.sleeping;
  const bed = player.sleepBed;
  player.pos.set(bed.x, 0, bed.z); player.vy = 0; player.onGround = true;
  // lying on the bed, head on the pillow
  // deitado com a cabeça no travesseiro: eixo y do boneco aponta para o travesseiro, rosto para cima
  {
    const [dx, dz] = bed.dir;
    const yA = new THREE.Vector3(dx, 0, dz), zA = new THREE.Vector3(0, 1, 0), xA = new THREE.Vector3(-dz, 0, dx);
    player.rig.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, yA, zA));
    player.rig.group.position.set(bed.x - dx * 1.55, 1.08, bed.z - dz * 1.55);
  }
  player.rig.legL.rotation.x = 0; player.rig.legR.rotation.x = 0; player.rig.armL.rotation.x = 0; player.rig.armR.rotation.x = 0;
  if (zzz) { zzz.position.y = 2.6 + Math.sin(clock.elapsedTime * 3) * 0.2; zzz.visible = Math.floor(clock.elapsedTime * 2) % 2 === 0 || t > 3; }
  fadeEl.style.opacity = t > 3.2 ? ((4.2 - t) / 1.0).toFixed(2) : (t < 1.2 ? (t / 1.2).toFixed(2) : 1);
  if (t < 2.2 && !player.sleepDone) {
    player.sleepDone = true;
    timeOfDay = 0.26; player.hearts = player.maxHearts; updateHUD();
    for (const z of zombies) z.burn = rand(0, 0.5);
    toast('☀️ Bom dia! Você acordou cheio(a) de energia');
  }
  if (t <= 0) {
    player.sleeping = 0; fadeEl.style.opacity = 0;
    player.rig.group.rotation.set(0, player.heading, 0);
    if (zzz) { scene.remove(zzz); zzz = null; }
    player.pos.set(bed.wake.x, 0, bed.wake.z);
  }
  return true;
}
function startRide(r) {
  mission('ride:' + r.name);
  let best = r.seats[0], by = Infinity;
  const tmp = new THREE.Vector3();
  for (const s of r.seats) { s.getWorldPosition(tmp); const sc = r.name !== 'Roda-gigante' ? tmp.distanceTo(player.pos) : tmp.y; if (sc < by) { by = sc; best = s; } }
  player.ride = { ride: r, seat: best };
  toast(`${r.icon} Uhuu! Aperte Descer para sair`);
}
function stopRide() {
  const r = player.ride.ride; player.ride = null;
  player.pos.set(r.base.x, 0, r.base.z); player.vy = 0;
  player.rig.group.rotation.set(0, player.heading, 0);
}
function doAction() { if (currentAction) currentAction.run(); }
function updateActionButton() {
  const a = findAction();
  const key = a ? a.icon + a.label : '';
  if (key !== (currentAction ? currentAction.icon + currentAction.label : '')) {
    if (a) { btnAction.innerHTML = `${a.icon}<span>${a.label}</span>`; btnAction.classList.remove('hidden'); }
    else btnAction.classList.add('hidden');
  }
  currentAction = a;
  const flying = !!(player.vehicle && player.vehicle.def.fly);
  if (flying !== btnAttack.classList.contains('fly')) { btnAttack.classList.toggle('fly', flying); btnAttack.textContent = flying ? '⬇️' : '👊'; }
}
const btnAttack = document.getElementById('btnAttack');

// ---------------------------------------------------------------------------
// Decorar a casa: itens que aparecem só na casa onde você mora
// ---------------------------------------------------------------------------
const DECOR = [
  ['natal', '🎄', 'Árvore de Natal'], ['baloes', '🎈', 'Balões'], ['luzes', '💡', 'Luzinhas'],
  ['piscina', '🏊', 'Piscina'], ['pula', '🤸', 'Cama elástica'], ['urso', '🧸', 'Ursão'],
  ['quadros', '🖼️', 'Quadros'], ['flores', '🌻', 'Jardim florido'],
];
const lightMats = ['#ff4a4a', '#ffd34a', '#2fdf5b', '#3aa0ff'].map(c => new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.2 }));
let trampolines = [];
function buildDecor(h) {
  const root = new THREE.Group(); root.userData.noBatch = true; h.g.add(root);
  const items = {};
  const item = (key, fn) => { const g = new THREE.Group(); fn(g); mergeChildren(g); g.visible = false; root.add(g); items[key] = g; };
  item('natal', g => {
    box(0.5, 0.5, 0.5, '#7a4a2a', -6.1, 0.3, 0.9, g);
    for (let k = 0; k < 4; k++) { const cn = new THREE.Mesh(new THREE.ConeGeometry(1.15 - k * 0.24, 1.0, 8), mat('#1f8a3a')); cn.position.set(-6.1, 0.95 + k * 0.6, 0.9); cn.castShadow = true; g.add(cn); }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: '#ffe04a' })); star.position.set(-6.1, 3.3, 0.9); star.userData.keep = true; g.add(star);
    for (let k = 0; k < 10; k++) { const a = k * 2.4, y = 1 + (k % 4) * 0.55, r = 0.95 - (k % 4) * 0.22; box(0.2, 0.2, 0.2, lightMats[k % 4], -6.1 + Math.cos(a) * r, y, 0.9 + Math.sin(a) * r, g, false); }
    for (let k = 0; k < 3; k++) box(0.6, 0.45, 0.6, ['#ff5a8a', '#3aa0ff', '#ffd34a'][k], -5.2 + k * 0.1, 0.25, 0.1 + k * 0.75, g);
  });
  item('baloes', g => {
    for (let k = 0; k < 5; k++) {
      const bx = -4.9 + (k % 3) * 0.45, bz = 6.9 + Math.floor(k / 3) * 0.3, by = 2.6 + (k % 2) * 0.5;
      const bl = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat(['#ff4a6a', '#3aa0ff', '#ffd34a', '#b05aff', '#2fbf5b'][k]));
      bl.scale.y = 1.2; bl.position.set(bx, by, bz); g.add(bl);
      box(0.02, by - 1.1, 0.02, '#ffffff', bx, (by + 1.1) / 2 - 0.3, bz, g, false);
    }
  });
  item('luzes', g => {
    for (let k = 0; k < 24; k++) box(0.18, 0.22, 0.18, lightMats[k % 4], -6.9 + k * 0.75, 4.05 - Math.abs(Math.sin(k * 0.65)) * 0.25, 6.3, g, false);
  });
  item('piscina', g => {
    box(6.4, 0.4, 0.4, '#e8e4dc', -2.5, 0.2, -8.8, g); box(6.4, 0.4, 0.4, '#e8e4dc', -2.5, 0.2, -12.8, g);
    box(0.4, 0.4, 4.4, '#e8e4dc', -5.5, 0.2, -10.8, g); box(0.4, 0.4, 4.4, '#e8e4dc', 0.5, 0.2, -10.8, g);
    const w = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.1, 3.6), new THREE.MeshLambertMaterial({ color: '#3ac8ff', transparent: true, opacity: 0.85 })); w.position.set(-2.5, 0.22, -10.8); w.userData.keep = true; g.add(w);
    box(0.5, 0.6, 0.5, '#ff5a8a', -1, 0.5, -10.2, g); // boia
    box(1.8, 0.2, 0.8, '#ffffff', 2.2, 0.35, -9.6, g); box(1.8, 0.2, 0.8, '#3aa0ff', 2.2, 0.35, -11.4, g); // espreguiçadeiras
  });
  item('pula', g => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 20), mat('#222a3a')); pad.position.set(4.2, 0.75, -10.8); g.add(pad);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.12, 6, 20), mat('#3aa0ff')); rim.rotation.x = Math.PI / 2; rim.position.set(4.2, 0.8, -10.8); g.add(rim);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; box(0.1, 0.75, 0.1, '#888', 4.2 + Math.cos(a) * 1.5, 0.37, -10.8 + Math.sin(a) * 1.5, g, false); }
  });
  item('urso', g => {
    box(1.1, 1.0, 0.9, '#b8844a', -6.2, 0.6, -0.9, g); box(0.8, 0.75, 0.7, '#b8844a', -6.2, 1.45, -0.9, g);
    box(0.25, 0.25, 0.15, '#b8844a', -6.5, 1.9, -0.9, g); box(0.25, 0.25, 0.15, '#b8844a', -5.9, 1.9, -0.9, g);
    box(0.35, 0.25, 0.15, '#e8c89a', -6.2, 1.35, -0.5, g); box(0.1, 0.1, 0.05, '#111', -6.35, 1.6, -0.54, g); box(0.1, 0.1, 0.05, '#111', -6.05, 1.6, -0.54, g);
    box(0.5, 0.15, 0.2, '#ff4a6a', -6.2, 1.12, -0.46, g); // laço
  });
  item('quadros', g => {
    box(0.06, 1.0, 1.4, '#2a2a2a', -6.8, 2.3, 2.0, g, false); box(0.07, 0.8, 1.2, '#ffb43a', -6.79, 2.3, 2.0, g, false);
    box(0.07, 0.3, 0.3, '#ff5a5a', -6.77, 2.4, 1.8, g, false);
    box(0.06, 0.9, 0.9, '#2a2a2a', -6.8, 2.3, 4.0, g, false); box(0.07, 0.7, 0.7, '#5ad0ff', -6.79, 2.3, 4.0, g, false);
    box(1.2, 0.8, 0.06, '#2a2a2a', -3.5, 2.4, -0.25, g, false); box(1.0, 0.6, 0.07, '#b05aff', -3.5, 2.4, -0.24, g, false);
  });
  item('flores', g => {
    for (let k = 0; k < 14; k++) {
      const fx = -8.2 + (k % 7) * 0.65, fz = 9.3 + Math.floor(k / 7) * 0.8;
      box(0.06, 0.6, 0.06, '#2f8a3a', fx, 0.3, fz, g, false);
      box(0.32, 0.32, 0.12, ['#ffd34a', '#ff5a8a', '#ff9a3a', '#ffffff', '#b05aff'][k % 5], fx, 0.65, fz, g, false);
    }
    box(0.9, 0.5, 0.9, '#a05a3a', 0.8, 0.25, 9.5, g); box(1.1, 0.8, 1.1, '#3fae45', 0.8, 0.85, 9.5, g);
  });
  const [tx, tz] = h.W(4.2, -10.8);
  h.decor = { root, items, tramp: { x: tx, z: tz } };
}
function refreshDecor() {
  trampolines = [];
  for (const h of houses) {
    const mine = h.idx === save.home;
    if (!mine) { if (h.decor) h.decor.root.visible = false; continue; }
    if (!h.decor) buildDecor(h);
    h.decor.root.visible = true;
    for (const [k] of DECOR) h.decor.items[k].visible = !!save.decor[k];
    if (save.decor.pula) trampolines.push(h.decor.tramp);
  }
}
function updateDecor(t) {
  const night = isNight();
  for (let i = 0; i < 4; i++) lightMats[i].emissiveIntensity = (night ? 0.9 : 0.35) * (0.4 + 0.6 * ((Math.floor(t * 2) + i) % 2));
}

function claimHouse(idx) {
  save.home = idx; persist();
  for (const h of houses) {
    const label = h.idx === idx ? `🏠 Casa de ${save.name || 'Jogador'}` : `Casa ${h.idx + 1}`;
    const ns = textSprite(label, h.idx === idx ? '#ffd34a' : '#fff', 0.9); ns.material.depthTest = true;
    ns.position.copy(h.tag.position); scene.remove(h.tag); scene.add(ns); h.tag = ns;
  }
  refreshDecor();
  toast(`🏠 Agora a Casa ${idx + 1} é sua!`);
  drawMinimapStatic();
}
function teleport(x, z) {
  if (player.train) leaveTrain();
  stopEmote();
  if (fishing) stopFishing();
  if (player.vehicle) exitVehicle();
  if (player.ride) stopRide();
  if (player.movie) stopMovie();
  player.slide = null; player.duct = null; player.climb = null;
  if (PRIS.on) { PRIS.on = false; PRIS.g.visible = false; if (prisUI) prisUI.style.display = 'none'; if (myPet) myPet.rig.group.visible = true; }
  if (PARK.on) { parkStopRide(); parkHide(false); parkSetPhase('off'); PARK.on = false; PARK.arrived = false; PARK.g.visible = false; tagHud.style.display = 'none'; if (prisUI) prisUI.style.display = 'none'; if (myPet) myPet.rig.group.visible = true; }
  if (player.passenger) { player.passenger = null; player.rig.group.visible = true; }
  player.pos.set(x, 0, z); player.vy = 0;
  resolveCircle(player.pos, 0.6);
  // face the nearest building, with the camera behind the player
  let best = null, bd = 30;
  for (const b of buildings) {
    const cx = (b.inner.minX + b.inner.maxX) / 2, cz = (b.inner.minZ + b.inner.maxZ) / 2;
    const d = Math.hypot(x - cx, z - cz);
    if (d < bd) { bd = d; best = { cx, cz }; }
  }
  if (best) { camYaw = Math.atan2(x - best.cx, z - best.cz); player.heading = camYaw + Math.PI; }
  camera.position.set(x + Math.sin(camYaw) * camDist, 6, z + Math.cos(camYaw) * camDist);
  if (typeof myPet !== 'undefined' && myPet) myPet.pos.set(player.pos.x + 1.5, 0, player.pos.z + 1.5);
}
function goHome() {
  if (save.home < 0) { toast('Escolha uma casa primeiro! 🏠'); return; }
  const h = houses[save.home]; teleport(h.b.door.x, h.b.door.z);
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
const heartsEl = document.getElementById('hearts');
function updateHUD() {
  heartsEl.textContent = '❤️'.repeat(player.hearts) + '🤍'.repeat(player.maxHearts - player.hearts);
  document.getElementById('coinCount').textContent = save.coins;
}
let toastTimer = 0;
const toastEl = document.getElementById('toast');
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); toastTimer = 3.2; }

// Minimap
const mm = document.getElementById('minimap'), mctx = mm.getContext('2d');
const mmStatic = document.createElement('canvas'); mmStatic.width = mmStatic.height = 512;
const MM_SCALE = 512 / (WORLD * 2);
function drawMinimapStatic() {
  const g = mmStatic.getContext('2d');
  g.fillStyle = '#5cbf4a'; g.fillRect(0, 0, 512, 512);
  for (const r of mapRects) {
    g.fillStyle = r.color;
    if (r.ellipse) { g.beginPath(); g.ellipse((r.x + WORLD) * MM_SCALE, (r.z + WORLD) * MM_SCALE, r.w / 2 * MM_SCALE, r.d / 2 * MM_SCALE, 0, 0, 7); g.fill(); continue; }
    g.fillRect((r.x - r.w / 2 + WORLD) * MM_SCALE, (r.z - r.d / 2 + WORLD) * MM_SCALE, r.w * MM_SCALE, r.d * MM_SCALE);
  }
  g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const p of Object.values(places)) g.fillText(p.icon, (p.x + WORLD) * MM_SCALE, (p.z + WORLD) * MM_SCALE);
  if (save.home >= 0) { const h = houses[save.home]; g.fillText('⭐', (h.x + WORLD) * MM_SCALE, (h.z + WORLD) * MM_SCALE); }
}
function drawMinimap() {
  const S = mm.width, zoom = 2.2; // show ~ (512/zoom) px of static map
  const px = (player.pos.x + WORLD) * MM_SCALE, pz = (player.pos.z + WORLD) * MM_SCALE;
  const view = 512 / zoom / 1.6;
  mctx.clearRect(0, 0, S, S);
  mctx.drawImage(mmStatic, px - view / 2, pz - view / 2, view, view, 0, 0, S, S);
  const k = S / view;
  mctx.fillStyle = '#ff3a3a';
  for (const z of zombies) {
    const zx = ((z.pos.x + WORLD) * MM_SCALE - px) * k + S / 2, zy = ((z.pos.z + WORLD) * MM_SCALE - pz) * k + S / 2;
    if (zx > 0 && zx < S && zy > 0 && zy < S) { mctx.beginPath(); mctx.arc(zx, zy, 4, 0, 7); mctx.fill(); }
  }
  if (task) {
    const tg = task.target();
    let tx = ((tg.x + WORLD) * MM_SCALE - px) * k + S / 2, ty = ((tg.z + WORLD) * MM_SCALE - pz) * k + S / 2;
    const m = 8; tx = clamp(tx, m, S - m); ty = clamp(ty, m, S - m);
    mctx.fillStyle = '#ffe04a'; mctx.strokeStyle = '#1d2b3a'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.arc(tx, ty, 7, 0, 7); mctx.fill(); mctx.stroke();
  }
  // player arrow
  const h = player.vehicle ? player.vehicle.heading : player.heading;
  mctx.save(); mctx.translate(S / 2, S / 2); mctx.rotate(-h + Math.PI);
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#1d2b3a'; mctx.lineWidth = 2;
  mctx.beginPath(); mctx.moveTo(0, -10); mctx.lineTo(7, 8); mctx.lineTo(0, 4); mctx.lineTo(-7, 8); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
}

// ---------------------------------------------------------------------------
// Panels / menus
// ---------------------------------------------------------------------------
const panel = document.getElementById('panel'), panelTitle = document.getElementById('panelTitle'), panelBody = document.getElementById('panelBody');
let openPanel = null;
document.getElementById('panelClose').addEventListener('click', closePanel);
function closePanel() { panel.classList.add('hidden'); openPanel = null; document.querySelectorAll('.sideBtn').forEach(b => b.classList.remove('active')); }
document.querySelectorAll('.sideBtn').forEach(btn => btn.addEventListener('click', () => {
  const name = btn.dataset.panel;
  if (openPanel === name) { closePanel(); return; }
  document.querySelectorAll('.sideBtn').forEach(b => b.classList.toggle('active', b === btn));
  openPanel = name; renderPanel(name); panel.classList.remove('hidden');
}));
// keep panel touches from moving the camera
panel.addEventListener('pointerdown', e => e.stopPropagation());

const SKINS = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5a3a1e'];
const COLORS = ['#ff4a4a', '#ff9a3a', '#ffd34a', '#2fbf5b', '#3aa0ff', '#1f3f8f', '#b05aff', '#ff7ad9', '#ffffff', '#333333', '#8a5a2b', '#2b3a55'];
const HAIRS = [['nenhum', 'Careca', '🥚'], ['baguncado', 'Bagunçado', '💨'], ['ondulado', 'Ondulado', '🌊'], ['arcoiris', 'Arco-íris', '🌈'], ['curto', 'Curto', '💇'], ['comprido', 'Comprido', '👩'], ['cacheado', 'Cacheado', '🦱'], ['espetado', 'Espetado', '🌵'], ['tranca', 'Trança', '🎀'], ['chiquinhas', 'Chiquinhas', '👧'], ['coque', 'Coque', '🍥'], ['moicano', 'Moicano', '🦔']];
const HAIR_COLORS = ['#111111', '#3b2414', '#7a4a2a', '#e0b030', '#d0502a', '#ff7ad9', '#3aa0ff', '#eeeeee'];

function el(html) { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
function swatches(list, current, onPick) {
  const wrap = el('<div class="swatches"></div>');
  for (const c of list) {
    const s = el(`<button class="swatch${c === current ? ' sel' : ''}" style="background:${c}"></button>`);
    s.addEventListener('click', () => { onPick(c); });
    wrap.appendChild(s);
  }
  return wrap;
}
function bigButton(icon, label, selected, onClick) {
  const b = el(`<button class="big${selected ? ' sel' : ''}"><span class="ico">${icon}</span>${label}</button>`);
  b.addEventListener('click', onClick);
  return b;
}
function section(t) { return el(`<div class="section">${t}</div>`); }

function renderPanel(name) {
  panelBody.innerHTML = '';
  const rerender = () => renderPanel(name);
  if (name === 'avatar') {
    panelTitle.textContent = '👕 Avatar';
    panelBody.appendChild(section('Nome'));
    const inp = el(`<input maxlength="14" value="${(save.name || '').replace(/"/g, '')}">`);
    inp.addEventListener('change', () => { save.name = inp.value.trim() || 'Jogador'; persist(); setNameTag(); });
    panelBody.appendChild(inp);
    const pick = (field, val, resetJob = false) => { save[field] = val; if (resetJob) save.job = 'cidadao'; persist(); refreshPlayerLook(); rerender(); };
    const grid = (list, field, resetJob = false) => { const g = el('<div class="grid"></div>'); for (const [id, label, icon] of list) g.appendChild(bigButton(icon, label, save[field] === id, () => pick(field, id, resetJob))); panelBody.appendChild(g); };
    panelBody.appendChild(section(`🛍️ Loja: costas (você tem ${save.coins} 🪙)`));
    {
      const g = el('<div class="grid"></div>');
      for (const [id, label, icon, price] of BACKS) {
        const own = price === 0 || save.owned[id];
        g.appendChild(bigButton(icon, own ? label : `${label} · ${price}🪙`, save.back === id, () => {
          if (!own) {
            if (save.coins < price) { toast(`Precisa de ${price} 🪙. Faça missões e trabalhos! 💪`); return; }
            save.coins -= price; save.owned[id] = true; updateHUD(); sfx('yay'); toast(`🛍️ Você comprou: ${label}!`);
          }
          save.back = id; persist(); refreshPlayerLook(); rerender();
          if (id === 'jato') toast('🚀 Segure o botão de pular para voar!');
          if (id === 'asas' || id === 'anjo') toast('🧚 Pule e segure o botão para planar!');
        }));
      }
      panelBody.appendChild(g);
    }
    panelBody.appendChild(section('Rosto'));
    grid(EXPRESSIONS, 'expr');
    panelBody.appendChild(section('Pele'));
    panelBody.appendChild(swatches(SKINS, save.skin, c => pick('skin', c)));
    panelBody.appendChild(section('Cabelo'));
    const g = el('<div class="grid"></div>');
    for (const [id, label, icon] of HAIRS) g.appendChild(bigButton(icon, label, save.hair === id, () => { save.hair = id; persist(); refreshPlayerLook(); rerender(); }));
    panelBody.appendChild(g);
    panelBody.appendChild(section('Cor do cabelo'));
    panelBody.appendChild(swatches(HAIR_COLORS, save.hairColor, c => { save.hairColor = c; persist(); refreshPlayerLook(); rerender(); }));
    panelBody.appendChild(section('Chapéu e acessórios'));
    grid(ACCESSORIES, 'accessory');
    panelBody.appendChild(section('Cor do acessório'));
    panelBody.appendChild(swatches(COLORS, save.accColor, c => pick('accColor', c)));
    panelBody.appendChild(section('Óculos'));
    grid(GLASSES, 'glasses');
    panelBody.appendChild(section('Cor dos óculos'));
    panelBody.appendChild(swatches(COLORS, save.glassesColor, c => pick('glassesColor', c)));
    panelBody.appendChild(section('Roupa'));
    grid(SHIRT_STYLES, 'shirtStyle', true);
    panelBody.appendChild(section('Cor da roupa'));
    panelBody.appendChild(swatches(COLORS, save.shirt, c => pick('shirt', c, true)));
    panelBody.appendChild(section('Estampa'));
    grid(SHIRT_PATTERNS, 'shirtPattern', true);
    panelBody.appendChild(section('Cor da estampa'));
    panelBody.appendChild(swatches(COLORS, save.shirt2, c => pick('shirt2', c, true)));
    panelBody.appendChild(section('Calça, shorts ou saia'));
    grid(PANTS_STYLES, 'pantsStyle', true);
    panelBody.appendChild(section('Cor'));
    panelBody.appendChild(swatches(COLORS, save.pants, c => pick('pants', c, true)));
    panelBody.appendChild(section('Tênis'));
    grid(SHOE_STYLES, 'shoeStyle');
    panelBody.appendChild(section('Cor do tênis'));
    panelBody.appendChild(swatches(COLORS, save.shoes, c => pick('shoes', c)));
  }
  if (name === 'missions') {
    panelTitle.textContent = '🎯 Missões';
    ensureMissions();
    panelBody.appendChild(section('Cumpra as missões para ganhar moedas!'));
    for (const m of save.missions) {
      const d = MISSIONS.find(x => x.id === m.id), pct = Math.min(100, Math.round(m.n / d.goal * 100));
      panelBody.appendChild(el(`<div class="row" style="flex-direction:column;align-items:stretch;gap:6px"><div style="display:flex;justify-content:space-between;gap:8px"><span>${d.icon} ${d.text}</span><b>+${d.reward} 🪙</b></div><div style="height:12px;border-radius:6px;background:#dde3ea;overflow:hidden"><div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#2fbf5b,#8ae05a)"></div></div><small style="opacity:.7">${m.n} de ${d.goal}</small></div>`));
    }
    panelBody.appendChild(el(`<div class="row"><span>⭐ Missões cumpridas</span><b>${save.missionsDone || 0}</b></div>`));
    {
      const got = save.stickers || {}, st = save.stats || {}, n = STICKERS.filter(s => got[s[0]]).length;
      panelBody.appendChild(section(`🏅 Álbum de figurinhas (${n} de ${STICKERS.length})`));
      const g = el('<div class="album"></div>');
      for (const [id, icon, name, ev, goal] of STICKERS) {
        const has = !!got[id], prog = Math.min(goal, Math.floor(st[ev] || 0));
        g.appendChild(el(`<div class="stk ${has ? 'got' : ''}"><div class="si">${has ? icon : '❔'}</div><div class="sn">${name}</div>${has ? '' : `<div class="sp">${prog}/${goal}</div>`}</div>`));
      }
      panelBody.appendChild(g);
    }
    { const dex = save.fishDex || {}; panelBody.appendChild(el(`<div class="row" style="flex-direction:column;align-items:stretch;gap:4px"><span>🎣 Coleção de pesca (${Object.keys(dex).length} de ${FISH.length})</span><span style="font-size:26px;letter-spacing:4px">${FISH.map(f => dex[f.icon] ? f.icon : '❔').join(' ')}</span></div>`)); }
    { const hv = save.harvest || {}; panelBody.appendChild(el(`<div class="row" style="flex-direction:column;align-items:stretch;gap:4px"><span>🧺 Colheitas da Horta</span><span style="font-size:22px;letter-spacing:2px">${SEEDS.map(x => `${x.icon}×${hv[x.id] || 0}`).join('  ')}</span></div>`)); }
  }
  if (name === 'houses') {
    panelTitle.textContent = '🏠 Casas';
    if (save.home >= 0) {
      const r = el(`<div class="row"><span>⭐ Sua casa: Casa ${save.home + 1}</span></div>`);
      const b = el('<button class="pill green">Ir pra casa</button>'); b.addEventListener('click', () => { goHome(); closePanel(); });
      r.appendChild(b); panelBody.appendChild(r);
    }
    if (save.home >= 0) {
      panelBody.appendChild(section('🎨 Decorar sua casa'));
      const g = el('<div class="grid"></div>');
      for (const [k, icon, label] of DECOR) g.appendChild(bigButton(icon, label, !!save.decor[k], () => { save.decor[k] = !save.decor[k]; persist(); refreshDecor(); rerender(); if (save.decor[k]) toast(`${icon} ${label} na sua casa!`); }));
      panelBody.appendChild(g);
    }
    panelBody.appendChild(section('Escolha uma casa para morar'));
    for (const h of houses) {
      const mine = h.idx === save.home;
      const r = el(`<div class="row"><span><span class="houseDot" style="background:${h.color}"></span>Casa ${h.idx + 1}${mine ? ' ⭐' : ''}</span></div>`);
      const btns = el('<span style="display:flex;gap:6px"></span>');
      const visit = el('<button class="pill gray">Visitar</button>');
      visit.addEventListener('click', () => { teleport(h.b.door.x, h.b.door.z); closePanel(); });
      btns.appendChild(visit);
      if (!mine) {
        const live = el('<button class="pill green">Morar</button>');
        live.addEventListener('click', () => { claimHouse(h.idx); teleport(h.b.door.x, h.b.door.z); closePanel(); });
        btns.appendChild(live);
      }
      r.appendChild(btns); panelBody.appendChild(r);
    }
  }
  if (name === 'vehicles') {
    panelTitle.textContent = '🚗 Veículos';
    panelBody.appendChild(section('Escolha um veículo'));
    const g = el('<div class="grid"></div>');
    for (const [id, def] of Object.entries(VEHICLES)) g.appendChild(bigButton(def.icon, def.label, false, () => { spawnVehicle(id); closePanel(); }));
    panelBody.appendChild(g);
    if (player.vehicle) {
      panelBody.appendChild(section('Cor do seu veículo'));
      panelBody.appendChild(swatches(COLORS, null, c => {
        const v = player.vehicle; const type = v.type;
        const keep = { pos: v.pos.clone(), heading: v.heading };
        exitVehicle(); scene.remove(v.group); vehicles.splice(vehicles.indexOf(v), 1);
        const nv = makeVehicle(type, keep.pos.x, keep.pos.z, keep.heading, c); nv.owned = true; enterVehicle(nv);
      }));
    }
  }
  if (name === 'pets') {
    panelTitle.textContent = '🐾 Pets';
    panelBody.appendChild(section('Escolha seu bichinho'));
    const gr = el('<div class="grid"></div>');
    for (const [id, label, icon] of PET_TYPES) gr.appendChild(bigButton(icon, label, (save.pet || 'nenhum') === id, () => {
      save.pet = id; if (id !== 'nenhum') save.petColor = PET_DEFAULT_COLOR[id]; persist(); refreshMyPet(); rerender();
      if (id !== 'nenhum') toast(`${icon} ${save.petName || 'Seu pet'} chegou!`);
    }));
    panelBody.appendChild(gr);
    if (save.pet && save.pet !== 'nenhum') {
      panelBody.appendChild(section('Nome do pet'));
      const inp = el(`<input maxlength="12" value="${(save.petName || '').replace(/"/g, '')}">`);
      inp.addEventListener('change', () => { save.petName = inp.value.trim() || 'Pet'; persist(); refreshMyPet(); });
      panelBody.appendChild(inp);
      panelBody.appendChild(section('Cor'));
      panelBody.appendChild(swatches(PET_COLORS, save.petColor, c => { save.petColor = c; persist(); refreshMyPet(); rerender(); }));
      panelBody.appendChild(el('<div class="section">Chegue pertinho do pet e aperte 💛 para fazer carinho!</div>'));
    }
  }
  if (name === 'jobs') {
    panelTitle.textContent = '💼 Profissões';
    const g = el('<div class="grid"></div>');
    for (const [id, job] of Object.entries(JOBS)) g.appendChild(bigButton(job.icon, job.label, save.job === id, () => { save.job = id; persist(); refreshPlayerLook(); clearTask(); taskCd = 2; rerender(); toast(`${job.icon} Agora você é ${job.label}!`); }));
    panelBody.appendChild(g);
    if (save.job !== 'cidadao') {
      panelBody.appendChild(section('Trabalho'));
      const r = el(`<div class="row"><span>${task ? task.text : (save.jobTasks === false ? 'Trabalhos pausados' : 'Esperando o próximo trabalho...')}</span></div>`);
      const b = el(`<button class="pill ${save.jobTasks === false ? 'green' : 'gray'}">${save.jobTasks === false ? '▶️ Trabalhar' : '⏸️ Pausar'}</button>`);
      b.addEventListener('click', () => { save.jobTasks = save.jobTasks === false; persist(); if (save.jobTasks === false) clearTask(); else taskCd = 1; rerender(); });
      r.appendChild(b); panelBody.appendChild(r);
      panelBody.appendChild(el(`<div class="row"><span>⭐ Trabalhos feitos</span><b>${save.jobsDone || 0}</b></div>`));
    }
  }
  if (name === 'map') {
    panelTitle.textContent = '🗺️ Ir para...';
    const g = el('<div class="grid"></div>');
    if (save.home >= 0) g.appendChild(bigButton('⭐', 'Minha casa', false, () => { goHome(); closePanel(); }));
    for (const p of Object.values(places)) g.appendChild(bigButton(p.icon, p.label, false, () => { teleport(p.x, p.z); closePanel(); }));
    panelBody.appendChild(g);
  }
  if (name === 'settings') {
    panelTitle.textContent = '⚙️ Configurações';
    const toggle = (label, val, on) => {
      const r = el(`<div class="row"><span>${label}</span></div>`);
      const b = el(`<button class="pill ${val ? 'green' : 'gray'}">${val ? 'Ligado' : 'Desligado'}</button>`);
      b.addEventListener('click', on); r.appendChild(b); panelBody.appendChild(r);
    };
    toggle('🧟 Zumbis à noite', save.zombies, () => { save.zombies = !save.zombies; persist(); if (!save.zombies) [...zombies].forEach(z => killZombie(z, false)); rerender(); });
    {
      const r = el('<div class="row"><span>😬 Dificuldade</span></div>');
      const bs = el('<span style="display:flex;gap:6px"></span>');
      for (const [id, l] of [['facil', 'Fácil'], ['normal', 'Normal']]) {
        const b = el(`<button class="pill ${save.zombieLevel === id ? '' : 'gray'}">${l}</button>`);
        b.addEventListener('click', () => { save.zombieLevel = id; persist(); rerender(); });
        bs.appendChild(b);
      }
      r.appendChild(bs); panelBody.appendChild(r);
    }
    {
      const r = el('<div class="row"><span>🕐 Horário</span></div>');
      const bs = el('<span style="display:flex;gap:6px"></span>');
      const d = el('<button class="pill">☀️ Dia</button>'); d.addEventListener('click', () => { timeOfDay = 0.3; });
      const n = el('<button class="pill">🌙 Noite</button>'); n.addEventListener('click', () => { timeOfDay = 0.83; });
      const f = el('<button class="pill">🎆 Fogos</button>'); f.addEventListener('click', () => { audioOn(); startFireworks(30); fireworks.wasNight = isNight(); toast('🎆 Fogos na praça!'); });
      bs.append(d, n, f); r.appendChild(bs); panelBody.appendChild(r);
    }
    toggle('🌤️ Sombras (desligue se travar)', save.shadows, () => {
      save.shadows = !save.shadows; persist(); applyLight();
      rerender();
    });
    if (NET.on) {
      const r = el(`<div class="row"><span>🌐 Sala online ${NET.code}</span></div>`);
      const b = el('<button class="pill">🚪 Sair da sala</button>');
      b.addEventListener('click', () => { netLeave(); toast('Você saiu da sala. Agora está jogando sozinho.'); rerender(); });
      r.appendChild(b); panelBody.appendChild(r);
    }
    toggle('🎥 Primeira pessoa dentro dos lugares', save.fpInside !== false, () => { save.fpInside = save.fpInside === false; persist(); rerender(); });
    toggle('🎄 Natal na Vila (neve, Papai Noel e presentes)', xmasOn(), () => { save.xmas = !xmasOn(); persist(); rerender(); });
    toggle('🌧️ Chuva de vez em quando', save.rain, () => { save.rain = !save.rain; persist(); rerender(); });
    toggle('📻 Musiquinha nos carros e na dança', save.radio !== false, () => { save.radio = save.radio === false; persist(); rerender(); });
    toggle('🔊 Sons', save.sound, () => { save.sound = !save.sound; persist(); if (save.sound) { audioOn(); sfx('coin'); } rerender(); });
    toggle('⚡ Modo leve automático', save.autoLight, () => { save.autoLight = !save.autoLight; persist(); rerender(); });
    {
      const r = el(`<div class="row"><span>🎨 Qualidade: ${LIGHT_NAMES[save.lightLevel]}</span></div>`);
      const bs = el('<span style="display:flex;gap:6px"></span>');
      const dn = el('<button class="pill">➖</button>'); dn.addEventListener('click', () => { save.lightLevel = Math.min(3, save.lightLevel + 1); persist(); applyLight(); rerender(); });
      const up = el('<button class="pill">➕</button>'); up.addEventListener('click', () => { save.lightLevel = Math.max(0, save.lightLevel - 1); perfWait = 8; persist(); applyLight(); rerender(); });
      bs.append(dn, up); r.appendChild(bs); panelBody.appendChild(r);
    }
    const r = el('<div class="row"><span>🔄 Recomeçar do zero</span></div>');
    const b = el('<button class="pill red">Apagar</button>');
    b.addEventListener('click', () => { if (confirm('Apagar tudo e recomeçar?')) { localStorage.removeItem(SAVE_KEY); location.reload(); } });
    r.appendChild(b); panelBody.appendChild(r);
  }
}
function setNameTag() {
  player.rig.group.remove(nameTag);
  nameTag = textSprite(save.name || 'Jogador'); nameTag.position.y = 3.4; player.rig.group.add(nameTag);
  if (save.home >= 0) claimHouse(save.home);
}

// ---------------------------------------------------------------------------
// Game loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
let zombieTimer = 0;
let started = false;
const tmpV = new THREE.Vector3();

function updatePlayer(dt) {
  if (input.attack && player.vehicle && !player.vehicle.def.fly && !player.vehicle.boat) {
    SFX.horn(); player.hornN = (player.hornN || 0) + 1;
  }
  // input vector
  let mx = joyVec.x, my = joyVec.y;
  if (keys.KeyW || keys.ArrowUp) my -= 1;
  if (keys.KeyS || keys.ArrowDown) my += 1;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  const mag = Math.min(1, Math.hypot(mx, my));
  if (player.train) { updateTrainRider(dt); return; }

  if (player.vehicle && player.vehicle.def.fly) { updateFlight(dt, mx, my); return; }
  if (player.vehicle) {
    const v = player.vehicle;
    const throttle = -clamp(my, -1, 1);
    const target = throttle * v.def.speed * (throttle < 0 ? 0.45 : 1);
    v.speed += (target - v.speed) * Math.min(1, dt * (Math.abs(target) > Math.abs(v.speed) ? 1.4 : 2.5));
    const steer = clamp(mx, -1, 1);
    v.heading -= steer * dt * 2.0 * clamp(v.speed / 6, -1, 1);
    const prev = v.pos.clone();
    v.pos.x += Math.sin(v.heading) * v.speed * dt;
    v.pos.z += Math.cos(v.heading) * v.speed * dt;
    if (v.boat) {
      if (!inLake(v.pos.x, v.pos.z, -v.def.wid * 0.6)) { v.pos.copy(prev); v.speed = -v.speed * 0.3; }
      if (onDock(v.pos.x, v.pos.z) || Math.abs(v.pos.x - DOCK.x) < 1.5 + v.def.wid / 2 && v.pos.z < DOCK.z2 + 0.4) { v.pos.copy(prev); v.speed = -v.speed * 0.3; }
      for (const o of vehicles) if (o !== v && o.boat) { const d = Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z), m = (o.radius + v.radius) * 0.7; if (d < m && d > 0.01) { o.pos.x += (o.pos.x - v.pos.x) / d * (m - d); o.pos.z += (o.pos.z - v.pos.z) / d * (m - d); v.speed *= 0.8; } }
      player.pos.copy(v.pos);
      const sz = BOAT_SEAT[v.type] || [0.5, 0], bob = 0.05 + Math.sin(clock.elapsedTime * 2 + v.pos.x) * 0.06;
      player.rig.group.visible = true;
      player.rig.group.position.set(v.pos.x + Math.sin(v.heading) * sz[1], bob + sz[0] - 0.55, v.pos.z + Math.cos(v.heading) * sz[1]);
      player.rig.group.rotation.set(0, v.heading, 0);
      player.rig.legL.rotation.x = -1.4; player.rig.legR.rotation.x = -1.4;
      if (v.type === 'cisne') { const k = Math.sin(clock.elapsedTime * 8) * 0.5 * Math.min(1, Math.abs(v.speed) / 3); player.rig.legL.rotation.x = -1.2 + k; player.rig.legR.rotation.x = -1.2 - k; }
      player.rig.armL.rotation.x = -1.1; player.rig.armR.rotation.x = -1.1;
      camYaw = angLerp(camYaw, v.heading + Math.PI, Math.min(1, dt * (joyId !== null || mag > 0 ? 2.5 : 0.8)));
      return;
    }
    vehicleWorldHit(v, prev);
    vehicleBump(v);
    if (inLake(v.pos.x, v.pos.z, 0.5)) { v.pos.copy(prev); v.speed = -v.speed * 0.3; }
    runOver(v);
    player.pos.copy(v.pos);
    if (v.rider) { v.steer = steer; poseRider(v, dt); }
    if (v.type === 'kart') { v.steer = steer; seatKart(player.rig, v); }
    camYaw = angLerp(camYaw, v.heading + Math.PI, Math.min(1, dt * (joyId !== null || mag > 0 ? 2.5 : 0.8)));
    return;
  }

  if (player.ride) {
    const r = player.ride;
    const wp = r.seat.localToWorld(r.ride.seatOff.clone());
    player.pos.copy(wp);
    player.rig.group.position.copy(wp);
    const q = new THREE.Quaternion(); r.seat.getWorldQuaternion(q);
    player.rig.group.quaternion.copy(q);
    if (r.ride.name === 'Roda-gigante') player.rig.group.rotation.set(0, 0, 0);
    player.rig.legL.rotation.x = -1.4; player.rig.legR.rotation.x = -1.4; player.rig.armL.rotation.x = -2.6; player.rig.armR.rotation.x = -2.6;
    player.rig.group.position.y -= 0.5;
    return;
  }
  if (updateSleep(dt)) return;
  if (netRide(dt)) return;
  if (updateCrawl(dt)) return;
  if (updateParkRide(dt)) return;
  if (updateDuct(dt) || updateClimb(dt)) { if (player.duct) player.rig.group.position.copy(player.pos); return; }
  if (updateMovie(dt, mag)) return;
  if (updateSlide(dt)) return;
  if (updateFishing(dt, mag)) return;
  if (updateEmote(dt, mag)) return;
  const speed = (swimming ? 5 : save.back === 'capa' ? 10.5 : 8) * (PRIS.on && PRIS.speedT > 0 ? 1.3 : 1) * (PARK.on && PARK.slow ? 0.55 : 1);
  PARK.moving = mag > 0.05;
  if (mag > 0.05) {
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const dx = (fx * -my + rx * mx), dz = (fz * -my + rz * mx);
    const len = Math.hypot(dx, dz) || 1;
    player.pos.x += (dx / len) * speed * mag * dt;
    player.pos.z += (dz / len) * speed * mag * dt;
    player.heading = angLerp(player.heading, Math.atan2(dx, dz), Math.min(1, dt * 12));
    // camera swings around to stay behind the character (unless the player is looking around)
    if (camTouches.size === 0 && camFreeLook > 1.5 && !fpOn) {
      const fwd = Math.max(0, -my) / (mag || 1);
      camYaw = angLerp(camYaw, player.heading + Math.PI, Math.min(1, dt * (1.2 + 2.5 * fwd)));
    }
  }
  camFreeLook += dt;
  // jump & gravity
  if (input.jump && player.onGround) { player.vy = swimming ? 7 : (PRIS.on && PRIS.superT > 0 ? 15 : 11); player.onGround = false; sfx('jump'); mission('jump'); }
  player.vy -= 32 * dt;
  const holdUp = held.up || keys.Space;
  let backMode = player.onGround ? 'ground' : 'air';
  if (save.back === 'jato' && holdUp) {
    if (player.pos.y < 45) player.vy = Math.min(player.vy + 70 * dt, 8); else player.vy = Math.min(player.vy, 0);
    backMode = 'jet'; player.onGround = false; jetTime += dt;
    if (jetTime > 3 && !jetMission) { jetMission = true; mission('jet'); }
  }
  if ((save.back === 'asas' || save.back === 'anjo') && holdUp && player.vy < 0 && !player.onGround) { player.vy = Math.max(player.vy, -2.2); backMode = 'glide'; }
  if (player.parachute) player.vy = Math.max(player.vy, -3.5);
  const prevY = player.pos.y;
  player.pos.y += player.vy * dt;
  // telhados: dá para pousar em cima dos prédios e das casas
  let floor = 0;
  if (!roofTops.length) buildRoofTops();
  if (Math.max(prevY, player.pos.y) > 1.2) for (const r of roofTops) {
    if (player.pos.x > r.minX && player.pos.x < r.maxX && player.pos.z > r.minZ && player.pos.z < r.maxZ && Math.max(prevY, player.pos.y) >= r.top - 0.3) floor = Math.max(floor, r.top);
  }
  if (onDock(player.pos.x, player.pos.z) && Math.max(prevY, player.pos.y) >= DOCK.top - 0.45) floor = Math.max(floor, DOCK.top);
  const PM = 0.3; // os pés têm largura: dá para pisar na beirada
  for (const pl of platforms) if (player.pos.x > pl.minX - PM && player.pos.x < pl.maxX + PM && player.pos.z > pl.minZ - PM && player.pos.z < pl.maxZ + PM && Math.max(prevY, player.pos.y) >= pl.top - 0.5) floor = Math.max(floor, pl.top);
  if (player.pos.y <= floor) { player.pos.y = floor; player.vy = 0; player.onGround = true; player.parachute = false; }
  for (const tp of trampolines) if (player.onGround && player.pos.y < 3 && Math.hypot(player.pos.x - tp.x, player.pos.z - tp.z) < 1.4) { player.vy = 17; player.onGround = false; sfx('boing'); }
  chute.visible = !!player.parachute;
  animateBack(player.rig, clock.elapsedTime, player.onGround ? speed * mag : 6, backMode);
  resolveCircle(player.pos, 0.6, true);
  // collide with vehicles
  for (const v of vehicles) {
    const d = Math.hypot(player.pos.x - v.pos.x, player.pos.z - v.pos.z), m = v.radius * 0.75;
    if (d < m && d > 0.01 && player.pos.y < v.def.hgt) { player.pos.x = v.pos.x + (player.pos.x - v.pos.x) / d * m; player.pos.z = v.pos.z + (player.pos.z - v.pos.z) / d * m; }
  }
  // attack
  if (input.attack && player.rig.attack <= 0) {
    player.rig.attack = 0.3;
    snowballAttack();
    const f = tmpV.set(Math.sin(player.heading), 0, Math.cos(player.heading));
    for (const z of [...zombies]) {
      const dx = z.pos.x - player.pos.x, dz = z.pos.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d < 3 && (dx * f.x + dz * f.z) / (d || 1) > 0.3) {
        if (z.mirror && NET.on && !NET.host) { z.flash = 0.2; if (z.hp <= 1) killZombie(z); else { z.hp -= 1; netZombieHit(z, false); } continue; }
        z.hp -= 1; z.flash = 0.2; z.knock.set(dx / d * 14, 0, dz / d * 14);
        if (z.hp <= 0) killZombie(z);
      }
    }
  }
  player.rig.group.position.copy(player.pos);
  player.rig.group.rotation.y = player.heading;
  animateRig(player.rig, player.onGround ? speed * mag : 0, dt);
  {
    const nowSwim = player.pos.y < 0.4 && !onDock(player.pos.x, player.pos.z) && inLake(player.pos.x, player.pos.z, -0.6);
    if (nowSwim !== swimming) {
      swimming = nowSwim;
      if (swimming) { poof(player.pos, '#cfeeff', 10); sfx('pop'); mission('swim'); if (!swimSaid) { swimSaid = true; toast('🏊 Nadando! Os zumbis não sabem nadar 😄'); } }
    }
    if (swimming) {
      const t = clock.elapsedTime, s = mag > 0.05 ? 1 : 0.25;
      player.rig.group.position.y = player.pos.y - 0.95 + Math.sin(t * 3) * 0.05;
      player.rig.armL.rotation.x = Math.sin(t * 6) * 2.6 * s - 0.4; player.rig.armR.rotation.x = Math.sin(t * 6 + Math.PI) * 2.6 * s - 0.4;
    }
  }
  // blinking when hurt
  if (player.invuln > 0) { player.invuln -= dt; player.rig.group.visible = Math.floor(player.invuln * 10) % 2 === 0; }
  else player.rig.group.visible = true;
}

function hurtPlayer() {
  if (player.invuln > 0 || player.vehicle || player.train) return;
  player.hearts -= 1; player.invuln = 1.5; updateHUD();
  if (player.hearts <= 0) {
    poof(player.pos, '#ffffff');
    player.hearts = player.maxHearts; updateHUD();
    if (save.home >= 0) goHome(); else teleport(places.praca.x, places.praca.z);
    toast('💫 Ops! Você voltou para um lugar seguro');
  }
}

function updateZombies(dt) {
  if (NET.on && !NET.host && netHost()) { netZombies(dt); return; } // online: os zumbis vêm de quem criou a sala
  const targets = netZTargets();
  const want = save.zombies && isNight() && !PRIS.on && !PARK.on;
  const max = (save.zombieLevel === 'normal' ? 10 : 5) + (targets.length - 1) * 3;
  if (want) {
    zombieTimer -= dt;
    if (zombieTimer <= 0 && zombies.length < max) { spawnZombie(randOf(targets)); zombieTimer = save.zombieLevel === 'normal' ? 2.5 : 5; }
  }
  const zSpeed = save.zombieLevel === 'normal' ? 4.2 : 3.0;
  for (const z of [...zombies]) {
    if (flyTick(z, dt)) continue;
    // vai atrás do jogador mais perto (no online, pode ser o amigo)
    let target = targets[0], best = 1e9;
    for (const tg of targets) { const dd = Math.hypot(tg.x - z.pos.x, tg.z - z.pos.z); if (dd < best) { best = dd; target = tg; } }
    const playerSafe = inPlaza(target.x, target.z) || buildingAt(target.x, target.z);
    if (z.burn >= 0) {
      z.burn -= dt;
      z.rig.torso.material = mat(Math.floor(z.burn * 10) % 2 ? '#ff7a3a' : zombieLook.shirt);
      if (z.burn < 0) { killZombie(z, false); continue; }
    }
    const dx = target.x - z.pos.x, dz = target.z - z.pos.z, d = Math.hypot(dx, dz);
    let moving = 0;
    const prev = z.pos.clone();
    if (d > 60) { scene.remove(z.rig.group); zombies.splice(zombies.indexOf(z), 1); continue; }
    if (!playerSafe || d > 6) {
      if (d > 0.9) { z.pos.x += dx / d * zSpeed * dt; z.pos.z += dz / d * zSpeed * dt; moving = zSpeed; }
    }
    z.pos.addScaledVector(z.knock, dt); z.knock.multiplyScalar(Math.max(0, 1 - dt * 6));
    resolveCircle(z.pos, 0.6);
    // safe zones: plaza and buildings
    if (inPlaza(z.pos.x, z.pos.z) || buildingAt(z.pos.x, z.pos.z) || inLake(z.pos.x, z.pos.z, 0.5)) z.pos.copy(prev);
    z.heading = Math.atan2(dx, dz); z.mv = moving;
    z.rig.group.position.copy(z.pos); z.rig.group.rotation.y = z.heading;
    animateRig(z.rig, moving, dt, true);
    if (z.flash > 0) { z.flash -= dt; z.rig.head.visible = Math.floor(z.flash * 30) % 2 === 0; } else z.rig.head.visible = true;
    if (target.me && d < 1.3 && !player.vehicle && player.pos.y < 1.5) hurtPlayer();
  }
}

function updateNPCs(dt) {
  const visible = !isNight();
  for (const n of npcs) {
    if (!visible) n.rig.group.visible = false;
    if (!visible) continue;
    if (flyTick(n, dt)) continue;
    let moving = 0;
    if (n.wait > 0) n.wait -= dt;
    else {
      const dx = n.target.x - n.pos.x, dz = n.target.z - n.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.5) { n.wait = rand(1, 5); n.target.set(rand(-19, 19), 0, rand(-19, 19)); }
      else { n.pos.x += dx / d * 2.5 * dt; n.pos.z += dz / d * 2.5 * dt; n.heading = angLerp(n.heading, Math.atan2(dx, dz), dt * 6); moving = 2.5; }
      if (resolveCircle(n.pos, 0.6) && moving) n.target.set(rand(-19, 19), 0, rand(-19, 19));
    }
    n.rig.group.position.copy(n.pos); n.rig.group.rotation.y = n.heading;
    animateRig(n.rig, moving, dt);
  }
}

// ciclo de 14 s: eixo x verde 6 s, amarelo 1 s; depois eixo z verde 6 s, amarelo 1 s
const lightState = { x: 'g', z: 'r' };
function updateTrafficLights(t) {
  const c = t % 14;
  lightState.x = c < 6 ? 'g' : c < 7 ? 'y' : 'r';
  lightState.z = c < 7 ? 'r' : c < 13 ? 'g' : 'y';
  for (const ax of ['x', 'z']) for (const k of ['r', 'y', 'g']) {
    const on = lightState[ax] === k;
    tlMats[ax][k].emissive.set(on ? (k === 'r' ? '#ff3030' : k === 'y' ? '#ffd34a' : '#2fdf5b') : '#000');
  }
}
function redAhead(v, fx, fz) {
  const ax = Math.abs(fx) > Math.abs(fz) ? 'x' : 'z';
  if (lightState[ax] === 'g') return false;
  for (const [X, Z] of CROSSINGS) {
    const ox = X - v.pos.x, oz = Z - v.pos.z;
    const ahead = ox * fx + oz * fz, side = Math.abs(ox * fz - oz * fx);
    if (side < 6 && ahead > 6 && ahead < 6 + v.def.len / 2 + 4) return true;
  }
  return false;
}
// Carros que circulam sozinhos pelas ruas de fora
const rectLoop = (x1, x2, z1, z2) => [[x1, z1], [x1, z2], [x2, z2], [x2, z1]];
const TRAFFIC_LOOPS = [
  [[69.8, -69.8], [69.8, 69.8], [-69.8, 69.8], [-69.8, -69.8]],
  [[-74.2, -74.2], [-74.2, 74.2], [74.2, 74.2], [74.2, -74.2]],
  rectLoop(74.2, 157.8, -69.8, 69.8),
  rectLoop(-74.2, -157.8, 69.8, -69.8),
  rectLoop(-157.8, 157.8, 125.8, 74.2),
  rectLoop(74.2, 157.8, -137.8, -74.2),
  rectLoop(-74.2, -157.8, -74.2, -137.8),
];
const trafficColors = ['#ff4a4a', '#3aa0ff', '#ffd34a', '#2fbf5b', '#ffffff', '#b05aff', '#ff9a3a', '#2b2b30'];
const TRAFFIC_TYPES = ['carro', 'caminhonete', 'carro', 'esportivo', 'carro', 'onibus', 'carro', 'ambulancia', 'carro', 'policia'];
for (let i = 0; i < 18; i++) {
  const loop = TRAFFIC_LOOPS[i % TRAFFIC_LOOPS.length];
  const wp = Math.floor(i / TRAFFIC_LOOPS.length) * 2 % 4, next = (wp + 1) % 4;
  const [x1, z1] = loop[wp], [x2, z2] = loop[next];
  const t = 0.35 + (i % 3) * 0.15;
  const v = makeVehicle(TRAFFIC_TYPES[i % TRAFFIC_TYPES.length], x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, Math.atan2(x2 - x1, z2 - z1), trafficColors[i % trafficColors.length]);
  v.ai = { loop, idx: next }; v.aiHome = { loop, idx: next, x: v.pos.x, z: v.pos.z, heading: v.heading };
}
function updateTraffic(dt) {
  for (const v of vehicles) {
    if (!v.ai) continue;
    if (player.vehicle === v) { v.ai = null; continue; }
    if (v.netFollow && NET.on && !NET.host && NET.traffic && performance.now() - NET.trAt < 4000) continue; // segue o trânsito de quem criou a sala
    v.netFollow = false;
    const [tx, tz] = v.ai.loop[v.ai.idx];
    const dx = tx - v.pos.x, dz = tz - v.pos.z, d = Math.hypot(dx, dz);
    if (d < 2.5) { v.ai.idx = (v.ai.idx + 1) % v.ai.loop.length; continue; }
    v.heading = angLerp(v.heading, Math.atan2(dx, dz), Math.min(1, dt * 2.5));
    // stop for people ahead
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    let blocked = false;
    const check = (p) => { const ox = p.x - v.pos.x, oz = p.z - v.pos.z, ahead = ox * fx + oz * fz, side = Math.abs(ox * fz - oz * fx); if (ahead > 0 && ahead < v.def.len / 2 + 5 && side < 2.2) blocked = true; };
    if (!player.vehicle) check(player.pos); else if (player.vehicle !== v) check(player.vehicle.pos);
    for (const k of kids) check(k.pos);
    for (const pp of peds) if (pp.rig.group.visible) check(pp.pos);
    // outros carros (inclusive parados na rua). Se dois carros ficam se esperando, um passa.
    v.ai.by = null;
    if (!(v.ai.ghost > 0)) for (const o of vehicles) {
      if (o === v || o.def.fly || o.boat || o.rider || o.racer || o.pos.y > 1) continue;
      const was = blocked; blocked = false; check(o.pos);
      if (blocked) { if (o.ai && o.ai.by === v && vehicles.indexOf(v) < vehicles.indexOf(o)) blocked = false; else { v.ai.by = o; } }
      blocked = blocked || was;
      if (v.ai.by) break;
    }
    if (v.ai.ghost > 0) v.ai.ghost -= dt;
    if (v.ai.by) { v.ai.wait = (v.ai.wait || 0) + dt; if (v.ai.wait > 4) { v.ai.ghost = 2.5; v.ai.wait = 0; } } else v.ai.wait = 0;
    if (!blocked && redAhead(v, fx, fz)) blocked = true;
    const target = blocked ? 0 : 10;
    v.speed += (target - v.speed) * Math.min(1, dt * (blocked ? 5 : 1.2));
    v.pos.x += fx * v.speed * dt; v.pos.z += fz * v.speed * dt;
    if (v.speed > 5) for (const z of [...zombies]) if (!z.fly && vehicleHits(v, z.pos.x, z.pos.z)) launchFly(z, v, false);
  }
}

function updateVehicles(dt, t) {
  bonkCd -= dt;
  updateTraffic(dt);
  updateTrafficLights(t + (NET.on && !NET.host ? NET.lcOff || 0 : 0));
  spray.update(dt);
  for (const v of vehicles) {
    // veículo largado longe: depois de um tempo volta para o lugar dele (e o carro do trânsito volta a rodar)
    if (player.vehicle !== v && !v.racer && !v.owned && v.home && !NET.on && !v.netDriven) {
      const away = Math.hypot(v.pos.x - v.home.x, v.pos.z - v.home.z) > 4 || Math.abs(v.pos.y - (v.home.y || 0)) > 1;
      const farP = Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z) > 45 && Math.hypot(v.home.x - player.pos.x, v.home.z - player.pos.z) > 45;
      if (away && !v.ai && farP) v.awayT = (v.awayT || 0) + dt; else v.awayT = 0;
      if (v.awayT > 25) {
        v.awayT = 0; v.speed = 0; v.vy = 0; v.pitchV = 0; v.rollV = 0;
        v.pos.set(v.home.x, v.home.y || 0, v.home.z); v.heading = v.home.heading;
        if (v.aiHome) v.ai = { loop: v.aiHome.loop, idx: v.aiHome.idx };
      }
    }
    if (v.slide) { // carro estacionado empurrado: desliza um pouco e para
      v.pos.x += v.slide.x * dt; v.pos.z += v.slide.z * dt;
      const k = Math.max(0, 1 - dt * 3); v.slide.x *= k; v.slide.z *= k;
      const y = v.pos.y; resolveCircle(v.pos, (v.def.wid || 1.2) / 2 + 0.15); v.pos.y = y;
      if (Math.hypot(v.slide.x, v.slide.z) < 0.2) v.slide = null;
    }
    if (v.netDriven) runOver(v);
    v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
    if (v.def.fly) updateAircraftVisual(v, dt);
    if (v.boat) { v.group.position.y = 0.05 + Math.sin(t * 2 + v.pos.x) * 0.06; v.group.rotation.z = Math.sin(t * 1.6 + v.pos.z) * 0.03; v.group.rotation.x = -Math.min(0.12, Math.abs(v.speed) * 0.006); if (player.vehicle !== v) v.speed *= 0.97; }
    for (const w of v.wheels) w.rotation.x += v.speed * dt / w.position.y;
    if (v.sirens.length) {
      const on = (v.sirenOn && player.vehicle === v) || !!v.netSiren;
      const blink = Math.floor(t * 6) % 2;
      v.sirens.forEach((s, i) => s.material.emissive.set(on && (i === blink) ? s.material.color : '#000000'));
    }
  }
}

let fpOn = false, camSnap = false;
const _fpLook = new THREE.Vector3();
function updateCamera(dt) {
  const target = tmpV.copy(player.pos); target.y += player.vehicle ? 2 : 2.2 * RIG_SCALE;
  // dentro de um prédio: 1ª pessoa (ou, se desligada, câmera de cima sem o telhado)
  let inside = null, trulyIn = false;
  if (PRIS.on) { inside = PRIS.b; trulyIn = true; }
  else if (!player.vehicle) {
    const bb = buildingAt(player.pos.x, player.pos.z);
    if (bb && player.pos.y < (bb.topY || 2.2)) { inside = bb; trulyIn = true; }
    else if (player.pos.y < 2.2) for (const b of buildings) { if (Math.hypot(player.pos.x - b.door.x, player.pos.z - b.door.z) < 2.6) { inside = b; break; } }
  }
  const fp = !player.vehicle && !player.movie && !player.ride && !player.train && (!!player.duct || !!player.climb || !!player.crawl || save.view === 'fp' || (save.view !== 'tp' && trulyIn && !PRIS.on && save.fpInside !== false));
  const roofOff = fp || PRIS.on ? null : inside;
  if (roofOff !== player.roofOff) {
    const o = player.roofOff;
    if (o && o.roof) o.roof.visible = true;
    if (o && o.extraRoof) o.extraRoof.visible = true;
    if (roofOff && roofOff.roof) roofOff.roof.visible = false;
    if (roofOff && roofOff.extraRoof) roofOff.extraRoof.visible = false;
    player.roofOff = roofOff;
  }
  if (POL.upper) POL.upper.visible = !(roofOff === POL.b && player.pos.y < 4);
  if (POL.heli && roofOff === POL.b && POL.heli.pos.y > 9 && player.vehicle !== POL.heli) POL.heli.group.visible = false;
  if (inside !== player.inside) {
    for (const h of houses) h.tag.visible = !(inside && h.b === inside);
    player.inside = inside;
  }
  if (fp !== fpOn) {
    fpOn = fp; viewBtn.innerHTML = fp ? '👁️<b>1ª</b>' : '🧍<b>3ª</b>';
    camera.near = fp ? 0.05 : 0.1; camera.updateProjectionMatrix();
    if (!player.vehicle) player.rig.group.visible = !fp;
    if (!fp) { camSnap = true; for (const s of nearTags) if (s.userData.fpHid) { s.userData.fpHid = false; s.visible = true; } }
  }
  if (fp) {
    const d = player.duct;
    const eye = d ? 0.25 + 1.95 * (1 - d.up) : player.crawl ? 0.6 : 2.2 * RIG_SCALE;
    const lp = d || player.crawl ? 0.03 : player.climb ? -0.2 : camPitch < 0.38 ? (camPitch - 0.38) * 2.4 : Math.min(0.95, camPitch - 0.38);
    camera.position.set(player.pos.x, player.pos.y + eye, player.pos.z);
    _fpLook.set(player.pos.x - Math.sin(camYaw) * Math.cos(lp), player.pos.y + eye - Math.sin(lp), player.pos.z - Math.cos(camYaw) * Math.cos(lp));
    camera.lookAt(_fpLook);
    nameTag.visible = false;
    player.rig.group.visible = false;
    for (const s of nearTags) { s.getWorldPosition(_fpLook); const hid = _fpLook.distanceToSquared(camera.position) < 25; if (hid !== !!s.userData.fpHid) { s.userData.fpHid = hid; s.visible = !hid; } }
    return;
  }
  const pitch = player.movie ? 0.12 : PRIS.on ? clamp(camPitch, 0.12, 0.42) : inside ? Math.max(camPitch, 1.2) : camPitch;
  const fly = player.vehicle && player.vehicle.def.fly;
  const dist = player.movie ? 5 : PRIS.on ? Math.min(camDist, 6) : inside ? Math.min(camDist, 11) : camDist * (fly === 'plane' ? 2.4 : fly ? 1.7 : player.vehicle ? 1.25 : 1);
  if (player.movie) target.y += 1.6;
  const want = new THREE.Vector3(
    target.x + Math.sin(camYaw) * Math.cos(pitch) * dist,
    target.y + Math.sin(pitch) * dist,
    target.z + Math.cos(camYaw) * Math.cos(pitch) * dist);
  if (want.y < 0.5) want.y = 0.5;
  // teto do saguão e do banheiro: a câmera fica embaixo dele
  if (PRIS.on) { const rm = PRIS.stage === 'lobby' ? PRIS.lobby : PRIS.stage === 'bath' ? PRIS.bath : null; if (rm && want.y > rm.y + rm.h - 0.5) want.y = rm.y + rm.h - 0.5; }
  // prisão (lá no alto): a câmera chega mais perto quando uma parede fica entre ela e o jogador
  if (PRIS.on || PARK.on) {
    const steps = 20;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = target.x + (want.x - target.x) * t, py = target.y + (want.y - target.y) * t, pz = target.z + (want.z - target.z) * t;
      let blocked = false;
      for (const c of collidersNear(px, pz, 0.4)) {
        if (!c.off && c.minY !== undefined && py > c.minY && py < c.maxY && px > c.minX - 0.25 && px < c.maxX + 0.25 && pz > c.minZ - 0.25 && pz < c.maxZ + 0.25) { blocked = true; break; }
      }
      if (blocked) { const k = Math.max(0.12, (i - 1.5) / steps); want.set(target.x + (want.x - target.x) * k, target.y + (want.y - target.y) * k, target.z + (want.z - target.z) * k); break; }
    }
  }
  // camera collision: pull the camera closer when a wall is in the way
  if (!inside) {
    const steps = 24;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = target.x + (want.x - target.x) * t, py = target.y + (want.y - target.y) * t, pz = target.z + (want.z - target.z) * t;
      if (py > 7.5) break;
      let blocked = false;
      for (const c of collidersNear(px, pz, 0.4)) {
        if (!c.off && px > c.minX - 0.3 && px < c.maxX + 0.3 && pz > c.minZ - 0.3 && pz < c.maxZ + 0.3) { blocked = true; break; }
      }
      if (blocked) {
        const k = Math.max(0.3, (i - 1.5) / steps);
        want.set(target.x + (want.x - target.x) * k, target.y + (want.y - target.y) * k, target.z + (want.z - target.z) * k);
        camera.position.copy(want);
        break;
      }
    }
  }
  if (camSnap) { camera.position.copy(want); camSnap = false; } else camera.position.lerp(want, Math.min(1, dt * 10));
  camera.lookAt(target);
  nameTag.visible = camera.position.distanceTo(target) > 5.5;
}

function updateParticles(dt) {
  for (const p of [...particles]) {
    p.life -= dt;
    p.v.y -= 9 * dt; p.m.position.addScaledVector(p.v, dt);
    p.m.material.opacity = Math.max(0, p.life);
    if (p.life <= 0) { scene.remove(p.m); p.m.material.dispose(); particles.splice(particles.indexOf(p), 1); }
  }
}

let mmTimer = 0;
// ---- Modo leve automático: se o tablet ficar lento, diminui a qualidade aos poucos
const LIGHT_NAMES = ['Máxima', 'Boa', 'Leve', 'Super leve'];
function applyLight() {
  const lv = save.lightLevel;
  renderer.setPixelRatio([Math.min(window.devicePixelRatio || 1, 1.5), 1, 1, 0.75][lv]);
  renderer.setSize(window.innerWidth, window.innerHeight);
  const sh = save.shadows && lv < 2;
  if (renderer.shadowMap.enabled !== sh) {
    renderer.shadowMap.enabled = sh; sun.castShadow = sh;
    scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); });
  }
  camera.far = lv >= 3 ? 300 : 600; camera.updateProjectionMatrix();
  scene.fog.near = lv >= 3 ? 70 : 120; scene.fog.far = lv >= 3 ? 280 : 420;
}
let perfAcc = 0, perfFrames = 0, perfWait = 6;
function autoLight(raw) {
  if (!save.autoLight || save.lightLevel >= 3 || document.hidden) return;
  if (perfWait > 0) { perfWait -= raw; return; } // espera o jogo assentar
  perfAcc += Math.min(raw, 0.5); perfFrames++;
  if (perfAcc < 4) return;
  const fps = perfFrames / perfAcc; perfAcc = 0; perfFrames = 0;
  if (fps < 24) {
    save.lightLevel++; persist(); applyLight(); perfWait = 3;
    toast(`⚡ Modo leve: qualidade ${LIGHT_NAMES[save.lightLevel]} para o jogo ficar mais rápido`);
  }
}
applyLight();

function loop() {
  requestAnimationFrame(loop);
  const raw = clock.getDelta();
  const dt = Math.min(0.05, raw);
  if (started) autoLight(raw);
  const t = clock.elapsedTime;
  if (started) {
    updatePlayer(dt);
    updateZombies(dt);
    updateNPCs(dt);
    updateKids(dt);
    updateTag(dt); updateHide(dt);
    updateTask(dt, t);
    updatePets(dt, t);
    for (const r of rides) r.spin(t);
    updatePeds(dt);
    updateCoins(dt, t);
    updateFood(dt);
    updateTV(t);
    updateDecor(t);
    updateLake(dt, t);
    updateMusic(); tickBubble(player, dt);
    updateTrain(dt); updateFireworks(dt); updateGarden(dt); updateFarm(dt); updateWash(dt); updateRace(dt); updateParty(dt); updatePolice(dt, t); updateNet(dt); updateFactory(dt, t); updatePrison(dt, t); updatePark(dt, t);
    updateXmas(dt, t); updateSnow(dt);
    updateWorkers(dt, t);
    cullFar(dt);
    updateDayNight(dt);
    updateActionButton();
    mmTimer -= dt; if (mmTimer <= 0) { drawMinimap(); mmTimer = 0.1; }
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) toastEl.classList.remove('show'); }
  } else {
    camYaw += dt * 0.15;
  }
  updateVehicles(dt, t);
  updateParticles(dt);
  updateCamera(dt);
  input.jump = false; input.attack = false;
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
const nameInput = document.getElementById('nameInput');
nameInput.value = save.name || '';
// ---------------------------------------------------------------------------
// Modo online: salas com código de 4 letras, no Firebase Realtime Database (REST + eventos).
// Sem chat: cada um vê só o nome, o boneco, os veículos e os gestos do outro.
// ---------------------------------------------------------------------------
const ONLINE_DB = 'https://vilagabi-default-rtdb.firebaseio.com'; // banco do Firebase (salas online)
const LOOK_KEYS = ['skin', 'hair', 'hairColor', 'shirt', 'pants', 'job', 'expr', 'shirtPattern', 'shirt2', 'accessory', 'accColor', 'shoes', 'glasses', 'glassesColor', 'shoeStyle', 'shirtStyle', 'pantsStyle', 'back'];
const NET = {
  db: (localStorage.getItem('vilaDb') || ONLINE_DB).replace(/\/+$/, ''),
  on: false, code: null, host: false, id: Math.random().toString(36).slice(2, 10),
  es: null, state: {}, remotes: new Map(), sendT: 0, busy: false, lookStr: '', sentLookAt: 0, badge: null, todSynced: false,
};
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const netUrl = (p = '') => `${NET.db}/rooms/${NET.code}${p}.json`;
function netReady() { return /^https:\/\/[a-z0-9.-]+\.(firebaseio\.com|firebasedatabase\.app)$/.test(NET.db) || /^http:\/\/localhost:\d+$/.test(NET.db); }
async function netPeek(code) {
  const r = await fetch(`${NET.db}/rooms/${code}/players.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return (await r.json()) || {};
}
function myLook() { const l = {}; for (const k of LOOK_KEYS) l[k] = save[k]; return l; }
function netPayload() {
  const v = player.vehicle, p = player.pos;
  const o = {
    n: (save.name || 'Jogador').slice(0, 14), x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
    h: +(v ? v.heading : player.heading).toFixed(2), s: v ? +Math.abs(v.speed).toFixed(1) : (player.netSpeed || 0),
    v: v ? v.type : '', c: v && v.bodyM ? '#' + v.bodyM.color.getHexString() : '', e: player.emote ? player.emote.id : '',
    d: +timeOfDay.toFixed(3), t: { '.sv': 'timestamp' },
    vi: v && !v.owned ? vehicles.indexOf(v) : -1, it: NET.it ? 1 : 0, tg: NET.tg || 0,
    a: NET.atk || 0, sw: swimming ? 1 : 0, f: heldFood ? heldFood.icon : '', sr: v && v.sirenOn ? 1 : 0, hn: player.hornN || 0,
    so: NET.so || '', sa: NET.sa || '',
    pg: player.passenger ? player.passenger.id : '', rc: NET.rc || '', rj: NET.rj || 0, rp: race && race.online ? NET.rp || 0 : 0, rf: NET.rf || '', bb: NET.bb || '', zh: NET.zh || '', cg: NET.cg || '', cl: NET.cl || '',
    pk: netParkState(), pe: NET.pe || '', ph: PARK.on && (PARK.hide || PARK.ride) ? 1 : 0,
    pt: myPet && myPet.rig.group.visible && !v && !player.passenger ? `${save.pet}|${save.petColor || PET_DEFAULT_COLOR[save.pet]}|${(save.petName || 'Pet').slice(0, 12)}` : '',
  };
  if (NET.host) {
    if (NET.coinSent !== NET.coinVer) { NET.coinSent = NET.coinVer; o.co = NET.coinVer + '|' + coins.map(c => `${c.x.toFixed(1)},${c.z.toFixed(1)},${c.on ? 1 : 0}`).join(';'); }
    o.w = weather.state; o.x = xmasOn() ? 1 : 0; o.lc = +(clock.elapsedTime % 14).toFixed(2);
    // o trânsito de quem criou a sala é o trânsito de todo mundo
    NET.trT = (NET.trT || 0) - 1;
    if (NET.trT <= 0) {
      NET.trT = 3; const tr = [];
      vehicles.forEach((c, i) => { if (c.ai && i < NET.vBase) tr.push(i, +c.pos.x.toFixed(1), +c.pos.z.toFixed(1), +c.heading.toFixed(2), +c.speed.toFixed(1)); });
      o.tr = tr.join(',');
      o.zb = zombies.map(z => `${z.netId},${z.pos.x.toFixed(1)},${z.pos.z.toFixed(1)},${z.heading.toFixed(2)},${z.mv ? 1 : 0}`).join(';');
    }
  }
  const ls = JSON.stringify(myLook());
  if (ls !== NET.lookStr || Date.now() - NET.sentLookAt > 20000) { o.l = ls; NET.lookStr = ls; NET.sentLookAt = Date.now(); }
  o.host = NET.host ? 1 : 0;
  return o;
}
async function netSend(keepalive = false) {
  if (!NET.on || NET.busy) return;
  NET.busy = true;
  try { await fetch(netUrl('/players/' + NET.id), { method: 'PATCH', body: JSON.stringify(netPayload()), keepalive }); } catch (e) { /* sem internet: tenta de novo */ }
  NET.busy = false;
}
// aplica um evento do Firebase ({path, data}) na cópia local
function netApply(kind, msg) {
  const parts = msg.path.split('/').filter(Boolean);
  if (!parts.length) { NET.state = kind === 'put' ? (msg.data || {}) : Object.assign(NET.state, msg.data || {}); return; }
  let o = NET.state;
  for (let i = 0; i < parts.length - 1; i++) { if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {}; o = o[parts[i]]; }
  const last = parts[parts.length - 1];
  if (kind === 'put') { if (msg.data === null) delete o[last]; else o[last] = msg.data; }
  else { if (typeof o[last] !== 'object' || o[last] === null) o[last] = {}; Object.assign(o[last], msg.data || {}); for (const k in msg.data || {}) if (msg.data[k] === null) delete o[last][k]; }
  if (parts[0]) {
    const r = NET.remotes.get(parts[0]); if (r) r.seen = performance.now();
    if (parts[0] === NET.id) { const me = NET.state[NET.id]; if (me && typeof me.t === 'number') { NET.srvT = me.t; NET.srvAt = performance.now(); } }
  }
}
function netJoin(code, host) {
  NET.code = code; NET.host = host; NET.on = true; NET.state = {}; NET.todSynced = host; NET.lookStr = '';
  NET.bb = ''; NET.bTop = null; POL.ball.heldBy = null;
  NET.so = ''; NET.sa = ''; NET.soPending = null;
  NET.rc = ''; NET.rj = 0; NET.rf = ''; NET.rp = 0;
  NET.zh = ''; NET.zhN = 0; NET.zhList = []; NET.pe = ''; NET.peN = 0; NET.peList = []; NET.zGone = new Set(); NET.cg = ''; NET.cgN = 0; NET.cgList = []; NET.coinVer = 1; NET.coinSent = 0; NET.coinsFromHost = false; NET.cl = ''; NET.clTop = null;
  NET.vBase = vehicles.length; NET.it = false; NET.tg = 0; NET.tagN = 0; NET.swept = {}; NET.srvT = 0;
  netSend();
  try {
    NET.es = new EventSource(netUrl('/players'));
    for (const kind of ['put', 'patch']) NET.es.addEventListener(kind, e => { try { netApply(kind, JSON.parse(e.data)); } catch (err) { /* ignora */ } });
  } catch (e) { toast('⚠️ Não consegui conectar na sala'); }
  if (!NET.badge) {
    NET.badge = document.createElement('div'); NET.badge.id = 'netBadge';
    document.getElementById('hud').appendChild(NET.badge);
  }
  NET.badge.classList.remove('hidden');
  window.addEventListener('pagehide', netLeave);
}
function netLeave() {
  if (!NET.on) return;
  try { fetch(netUrl('/players/' + NET.id), { method: 'DELETE', keepalive: true }); } catch (e) { /* ignora */ }
  if (NET.es) NET.es.close();
  NET.on = false; NET.es = null; netXmas = null;
  if (player.passenger) { player.passenger = null; player.rig.group.visible = true; }
  for (const r of NET.remotes.values()) netDrop(r);
  NET.remotes.clear();
  if (NET.badge) NET.badge.classList.add('hidden');
}
function netDrop(r) {
  scene.remove(r.rig.group);
  const i = nearTags.indexOf(r.tag); if (i >= 0) nearTags.splice(i, 1);
  if (r.pet) { scene.remove(r.pet.rig.group); r.pet = null; }
  if (r.pgTag) scene.remove(r.pgTag);
  if (r.shared) { r.shared.netDriven = null; r.shared.netSiren = false; }
  if (r.car) scene.remove(r.car.group);
}
function netCar(r, type, color) {
  if (r.car && r.car.type === type && r.carColor === color) return;
  if (r.car) { scene.remove(r.car.group); r.car = null; }
  if (!type || !VEHICLES[type]) return;
  const v = makeVehicle(type, r.pos.x, r.pos.z, r.heading, color || undefined);
  vehicles.splice(vehicles.indexOf(v), 1); // só aparência: não entra no trânsito nem dá para pegar
  r.car = v; r.carColor = color;
}
function netRig(r, lookStr) {
  let look = {};
  try { look = JSON.parse(lookStr); } catch (e) { /* aparência padrão */ }
  look = Object.assign({}, defaultSave, look);
  const old = r.rig;
  r.rig = makeRig(look); dressBack(r.rig, look); scene.add(r.rig.group);
  r.tag = textSprite(r.name, '#ffe066'); r.tag.position.y = 3.4; r.rig.group.add(r.tag); nearTags.push(r.tag);
  if (old) { scene.remove(old.group); const i = nearTags.indexOf(old.tagS); if (i >= 0) nearTags.splice(i, 1); }
  r.rig.tagS = r.tag; r.lookStr = lookStr;
}
let netPrevPos = null;
function updateNet(dt) {
  if (!NET.on) return;
  if (player.rig.attack > (NET.prevAtk || 0) + 0.01) { NET.atk = (NET.atk || 0) + 1; NET.sendT = 0; } // começou um soco
  NET.prevAtk = Math.max(0, player.rig.attack);
  // velocidade do meu boneco (para a animação de andar lá do outro lado)
  if (netPrevPos) player.netSpeed = +Math.min(12, Math.hypot(player.pos.x - netPrevPos.x, player.pos.z - netPrevPos.z) / Math.max(dt, 1e-3)).toFixed(1);
  netPrevPos = { x: player.pos.x, z: player.pos.z };
  NET.sendT -= dt;
  if (NET.sendT <= 0) { NET.sendT = 0.15; netSend(); }
  const now = performance.now();
  const players = NET.state || {};
  // entra/sai
  for (const [id, d] of Object.entries(players)) {
    if (id === NET.id || !d || typeof d !== 'object' || d.x === undefined) continue;
    let r = NET.remotes.get(id);
    const srvNow = NET.srvT ? NET.srvT + (now - NET.srvAt) : 0;
    const age = srvNow && typeof d.t === 'number' ? srvNow - d.t : 0;
    if (!r && !NET.srvT) continue; // espera saber a hora do servidor para separar quem está jogando de quem já saiu
    if (!r && age > 15000) { // fantasma: jogador que fechou o jogo sem sair da sala
      if (age > 60000 && !NET.swept[id]) { NET.swept[id] = 1; fetch(netUrl('/players/' + id), { method: 'DELETE' }).catch(() => {}); }
      continue;
    }
    if (!r) {
      r = { id, name: String(d.n || 'Amigo').slice(0, 14), pos: new THREE.Vector3(d.x, d.y || 0, d.z), heading: d.h || 0, seen: now, car: null, emoteT: 0 };
      netRig(r, d.l || '{}');
      NET.remotes.set(id, r);
      // eventos que aconteceram antes de a gente se ver não são repetidos
      const maxSeq = (str) => typeof str === 'string' && str ? Math.max(0, ...str.split(',').map(e => +e.split(':')[0])) : 0;
      r.zhSeen = maxSeq(d.zh); r.cgSeen = maxSeq(d.cg); r.peSeen = maxSeq(d.pe);
      toast(`👋 ${r.name} entrou na Vila!`); sfx('yay');
      if (!NET.todSynced && d.host && typeof d.d === 'number') { timeOfDay = d.d; NET.todSynced = true; }
    }
    if (d.l && d.l !== r.lookStr) netRig(r, d.l);
    r.d = d;
  }
  for (const [id, r] of NET.remotes) {
    const gone = !players[id] || now - r.seen > 12000;
    if (gone) { netDrop(r); NET.remotes.delete(id); toast(`👋 ${r.name} saiu da Vila`); continue; }
    const d = r.d;
    // movimento suave: segue a posição recebida e prevê um pouquinho à frente pela velocidade
    if (d.x !== r.lx || d.z !== r.lz) {
      if (r.lx !== undefined) {
        const gap = Math.max(0.05, (now - r.lAt) / 1000);
        const jump = Math.hypot(d.x - r.lx, d.z - r.lz) > 12; // teleporte: não prevê
        r.vx = jump ? 0 : clamp((d.x - r.lx) / gap, -40, 40); r.vz = jump ? 0 : clamp((d.z - r.lz) / gap, -40, 40);
      }
      r.lx = d.x; r.lz = d.z; r.lAt = now;
    }
    const ahead = Math.min(0.3, (now - (r.lAt || now)) / 1000);
    const tx = d.x + (r.vx || 0) * ahead, tz = d.z + (r.vz || 0) * ahead;
    const k = Math.min(1, dt * 10);
    if (Math.hypot(tx - r.pos.x, tz - r.pos.z) > 25) r.pos.set(tx, d.y || 0, tz);
    r.pos.x += (tx - r.pos.x) * k; r.pos.y += ((d.y || 0) - r.pos.y) * k; r.pos.z += (tz - r.pos.z) * k;
    r.heading = angLerp(r.heading, d.h || 0, k);
    const g = r.rig.group;
    if (parkWorld(r.pos.y) !== parkWorld(player.pos.y)) { g.visible = false; if (r.pet) r.pet.rig.group.visible = false; continue; } // amigo em outro mundo (prisão ou vila)
    if (d.pg) { netShowPassenger(r); continue; }
    if (r.pgTag) r.pgTag.visible = false;
    // carro compartilhado: o mesmo veículo existe nos dois tablets (mesma ordem de criação)
    let shared = null;
    if (player.vehicle && d.vi >= 0 && vehicles[d.vi] === player.vehicle && r.id < NET.id) {
      exitVehicle(); toast(`🚗 ${r.name} entrou nesse carro primeiro!`);
    }
    if (d.vi >= 0 && d.vi < NET.vBase) { const sv = vehicles[d.vi]; if (sv && sv.type === d.v && player.vehicle !== sv) shared = sv; }
    if (r.shared && r.shared !== shared) { r.shared.netDriven = null; r.shared.speed = 0; if (r.carAt) { r.shared.pos.x = r.carAt.x; r.shared.pos.z = r.carAt.z; r.shared.heading = r.carAt.h; } }
    r.shared = shared;
    if (shared) {
      if (r.car) { scene.remove(r.car.group); r.car = null; }
      shared.netDriven = r; shared.ai = null; shared.awayT = 0; r.carAt = { x: d.x, z: d.z, h: d.h || 0 }; // onde o carro estava de verdade
      shared.pos.copy(r.pos); shared.heading = r.heading; shared.speed = d.s || 0;
      if (shared.rider || shared.type === 'kart') { g.visible = true; seatRemote(r); } else g.visible = false;
      netItMark(r);
      netExtras(r, dt);
      continue;
    }
    netCar(r, d.v, d.c);
    if (r.car) {
      r.car.pos.copy(r.pos); r.car.heading = r.heading;
      r.car.group.position.copy(r.pos); r.car.group.rotation.y = r.heading;
      if (r.car.def.fly) r.car.group.rotation.set(0, r.heading, 0);
      if (r.car.rotor) { r.car.rotor.rotation.y += dt * 25; r.car.tailRotor.rotation.x += dt * 30; }
      for (const w of r.car.wheels || []) w.rotation.x += (d.s || 0) * dt / (w.position.y || 0.4);
      if (r.car.rider) { g.visible = true; seatRemote(r); } else g.visible = false;
      r.tag.visible = true;
    } else {
      g.visible = true;
      g.position.copy(r.pos); g.rotation.set(0, r.heading, 0);
      if (d.e) emotePose(r.rig, d.e, clock.elapsedTime, r.heading, r.pos.y);
      else animateRig(r.rig, d.s || 0, dt);
    }
    netItMark(r);
    netExtras(r, dt);
  }
  netWorld(dt);
  netTag(dt);
  netSquishSync();
  netRaceTick();
  netBallSync();
  netCellSync();
  netParkTick(dt);
  if (NET.host) netHostEvents();
  NET.badge.innerHTML = `🌐 Sala <b>${NET.code}</b> · ${NET.remotes.size + 1} ${NET.remotes.size ? 'jogadores' : 'jogador'}` + (NET.it ? ' · 🏃 <b>Você é o pegador!</b>' : '');
}
// ---- mesmo céu e mesmo trânsito para todos (quem criou a sala manda)
// ---- 🎡 Parque Colorido online: quem está no parque com o menor código cuida dos monstrinhos e das lâmpadas ----
function netParkRemotes() { const a = []; if (NET.on) for (const r of NET.remotes.values()) if (r.d && parkWorld(r.pos.y) === 2) a.push(r); return a; }
function netParkLeader() { // null = eu mando; senão, o amigo que manda
  if (!NET.on || !PARK.on) return null;
  let best = null; for (const r of netParkRemotes()) if (r.id < NET.id && (!best || r.id < best.id)) best = r;
  return best;
}
function netParkEvent(item) { if (NET.on) netEventPush('peList', 'pe', 'peN', item); }
// o estado do parque que o líder manda (fase, tempo, lâmpadas e monstrinhos)
function netParkState() {
  if (!PARK.on || !PARK.arrived || netParkLeader()) return '';
  const ph = PARK.phase === 'night' ? 'n' : 'd';
  const bl = PARK.bulbs.map(b => `${b.x},${b.z},${b.on ? 1 : 0}`).join(';');
  const mo = PARK.monsters.map(m => `${m.pos.x.toFixed(1)},${m.pos.z.toFixed(1)},${m.heading.toFixed(2)},${m.chase ? 1 : 0}`).join(';');
  const fh = PARK.fires.map(f => `${f.x},${f.z},${Math.round(f.hp)}`).join(';');
  return `${ph}|${Math.floor(PARK.t)}|${PARK.placed || 0}|${PARK.night || 0}|${bl}|${mo}|${PARK.nightN || 1}|${fh}`;
}
// quem manda recebe os eventos dos amigos no parque
function netParkEvents() {
  for (const r of netParkRemotes()) {
    const d = r.d; if (typeof d.pe !== 'string' || !d.pe) continue;
    for (const a of d.pe.split(',').map(e => e.split(':'))) {
      if (!(+a[0] > (r.peSeen || 0))) continue; r.peSeen = +a[0];
      const ev = a[1] || '';
      if (ev[0] === 'n' && PARK.phase !== 'night') { parkStartNight(false, +ev.slice(1) || 1); toast(`🌙 ${r.name} começou a noite no parque!`); }
      else if (ev[0] === 'x' && PARK.phase === 'night') { const [fi, amt] = ev.slice(1).split('.').map(Number); const f = PARK.fires[fi]; if (f && f.hp > 0) { f.hp = Math.max(0, f.hp - amt); parkFireCheck(f, r.name); } }
      else if (ev[0] === 'b') { const b = PARK.bulbs[+ev.slice(1)]; if (b) { b.on = false; b.g.visible = false; } }
      else if (ev[0] === 'r') { for (const i of ev.slice(1).split('.')) { const b = PARK.bulbs[+i]; if (b && !b.taken) { b.on = true; b.g.visible = PARK.phase === 'night'; } } }
      else if (ev[0] === 'g' && PARK.phase === 'night') { parkPlace(+ev.slice(1), r.name); }
    }
  }
}
// quem não manda copia o parque do líder
function netParkMirror(dt, L) {
  const s = L.d && L.d.pk; if (typeof s !== 'string' || !s) return false;
  const [ph, tt, placed, night, bl, mo, nn, fh] = s.split('|');
  PARK.mirror = true;
  if (ph === 'n' && (PARK.phase !== 'night' || +night !== PARK.nightSeen)) { PARK.nightSeen = +night; (fh || '').split(';').forEach((e, i) => { const f = PARK.fires[i]; if (f && e) { const [x, z] = e.split(',').map(Number); f.x = x; f.z = z; } }); parkStartNight(true, +nn || 1); }
  if (ph === 'd' && PARK.phase === 'night') { if (+placed >= 6 || (PARK.nightN === 2 && (fh || '').split(';').every(e => !e || +e.split(',')[2] <= 0))) { PARK.placed = 6; PARK.gen.sockets.forEach(so => so.material.color.set('#fff36a')); parkWin(); } else parkSetPhase('day'); }
  PARK.t = +tt;
  if (PARK.phase === 'night') {
    if (+placed !== PARK.placedSeen) { PARK.placedSeen = +placed; PARK.placed = Math.max(+placed, 0); PARK.gen.sockets.forEach((so, i) => so.material.color.set(i < PARK.placed ? '#fff36a' : '#4a4a3a')); }
    (bl || '').split(';').forEach((e, i) => { const b = PARK.bulbs[i]; if (!b || !e) return; const [x, z, on] = e.split(',').map(Number); if (b.taken) return; b.x = x; b.z = z; b.on = on === 1; b.g.position.x = x; b.g.position.z = z; b.g.visible = b.on; });
    if (PARK.nightN === 2) (fh || '').split(';').forEach((e, i) => { const f = PARK.fires[i]; if (!f || !e) return; const hp = +e.split(',')[2]; if (hp < f.hp) { f.hp = hp; parkFireCheck(f); } });
    (mo || '').split(';').forEach((e, i) => { const m = PARK.monsters[i]; if (!m || !e) return; const [x, z, h, c] = e.split(',').map(Number); m.tx = x; m.tz = z; m.th = h; if (c && !m.chase && Math.hypot(player.pos.x - x, player.pos.z - z) < 14) toast(`${m.icon} O ${m.name} está correndo atrás de alguém!`); m.chase = c === 1; });
  }
  return true;
}
function netParkTick(dt) {
  if (!NET.on) return;
  // amigo escondido na caixa ou andando no brinquedo
  for (const r of netParkRemotes()) if (r.d.ph === 1 && r.rig) r.rig.group.visible = false;
  if (!PARK.on || !PARK.arrived) { PARK.mirror = false; return; }
  const L = netParkLeader();
  if (L) { if (!netParkMirror(dt, L)) PARK.mirror = false; for (const r of netParkRemotes()) if (typeof r.d.pe === 'string' && r.d.pe) r.peSeen = Math.max(r.peSeen || 0, ...r.d.pe.split(',').map(e => +e.split(':')[0])); } // quem não manda só marca os eventos como vistos
  else { if (PARK.mirror) { PARK.mirror = false; } netParkEvents(); }
}
function netHost() {
  for (const r of NET.remotes.values()) if (r.d && r.d.host) return r;
  return null;
}
function netWorld(dt) {
  let h = netHost();
  // se tiver dois "donos", fica o de menor código
  if (NET.host && h && h.id < NET.id) NET.host = false;
  // quem criou a sala saiu: depois de alguns segundos, o de menor código assume
  if (!NET.host && !h && NET.remotes.size > 0) {
    NET.noHostT = (NET.noHostT || 0) + dt;
    let lowest = true; for (const id of NET.remotes.keys()) if (id < NET.id) lowest = false;
    if (lowest && NET.noHostT > 6) { NET.host = true; NET.trT = 0; NET.noHostT = 0; }
  } else NET.noHostT = 0;
  if (NET.host || !h) { NET.traffic = null; if (NET.host) netXmas = null; return; }
  const d = h.d;
  if (typeof d.d === 'number') {
    let diff = d.d - timeOfDay; if (diff > 0.5) diff -= 1; if (diff < -0.5) diff += 1;
    if (Math.abs(diff) > 0.03) timeOfDay = (d.d + 1) % 1; else timeOfDay = (timeOfDay + diff * Math.min(1, dt * 0.8) + 1) % 1;
  }
  if (d.w && weather.state !== d.w) weather.state = d.w;
  if (typeof d.co === 'string' && d.co !== NET.coRaw) {
    NET.coRaw = d.co; NET.coinsFromHost = true;
    const list = d.co.split('|')[1].split(';'), now2 = performance.now();
    list.forEach((e, i) => { const c = coins[i]; if (!c) return; const [x, z, on] = e.split(','); c.x = +x; c.z = +z; c.on = on === '1' && !(c.grabT > now2); });
  }
  if (d.x !== undefined) netXmas = !!d.x;
  if (typeof d.lc === 'number' && d.lc !== NET.lcRaw) { NET.lcRaw = d.lc; NET.lcOff = ((d.lc + 0.3 - clock.elapsedTime % 14) % 14 + 14) % 14; }
  weather.t = 999;
  if (typeof d.tr === 'string' && d.tr !== NET.trRaw) {
    NET.trRaw = d.tr; NET.trAt = performance.now();
    const a = d.tr.split(',').map(Number), m = new Map();
    for (let i = 0; i + 4 < a.length; i += 5) m.set(a[i], [a[i + 1], a[i + 2], a[i + 3], a[i + 4]]);
    NET.traffic = m;
  }
  if (NET.traffic && performance.now() - NET.trAt < 4000) {
    const age = Math.min(1.5, (performance.now() - NET.trAt) / 1000 + 0.25);
    for (const [i, [x0, z0, hd, sp]] of NET.traffic) {
      const v = vehicles[i]; if (!v || !v.ai || v.netDriven || player.vehicle === v) continue;
      const x = x0 + Math.sin(hd) * sp * age, z = z0 + Math.cos(hd) * sp * age; // onde o carro deve estar agora
      if (Math.hypot(x - v.pos.x, z - v.pos.z) > 30) v.pos.set(x, 0, z);
      // segue a posição de quem criou a sala, um pouco à frente para não ficar para trás
      const k = Math.min(1, dt * 5); v.speed = sp;
      v.pos.x += (x - v.pos.x) * k; v.pos.z += (z - v.pos.z) * k; v.heading = angLerp(v.heading, hd, k);
      v.netFollow = true;
    }
  }
}
// ---- pega-pega online
function netItMark(r) {
  const it = !!(r.d && r.d.it);
  if (it && !r.itTag) { r.itTag = textSprite('🏃 PEGADOR', '#ff6b6b', 1.1); r.itTag.position.y = 4.4; r.rig.group.add(r.itTag); }
  if (r.itTag) r.itTag.visible = it;
  if (r.itTag && r.rig.group !== r.itTag.parent) { r.rig.group.add(r.itTag); }
}
// ---- o boneco do amigo: soco, natação, comida, sirene, buzina, cor do carro e o pet dele
function netPaint(v, c) {
  if (!v || !v.bodyM || !c || '#' + v.bodyM.color.getHexString() === c) return;
  if (!v.ownPaint) {
    const own = v.bodyM.clone(), old = v.bodyM;
    v.group.traverse(o => { if (o.isMesh && o.material === old) o.material = own; });
    v.bodyM = own; v.ownPaint = true;
  }
  v.bodyM.color.set(c);
}
function netExtras(r, dt) {
  const d = r.d, rig = r.rig, t = clock.elapsedTime;
  if (r.la === undefined) { r.la = d.a; r.lhn = d.hn; }
  if (d.a !== r.la) { r.la = d.a; rig.attack = 0.3; }
  const car = r.shared || r.car;
  // buzina e sirene
  if (d.hn !== r.lhn) {
    r.lhn = d.hn;
    const dist = Math.hypot(r.pos.x - player.pos.x, r.pos.z - player.pos.z);
    if (dist < 45) { const vol = 0.06 * (1 - dist / 45); tone(392, 0.35, 'sawtooth', vol); tone(494, 0.35, 'sawtooth', vol * 0.8); }
  }
  if (car) {
    car.netSiren = !!d.sr;
    if (r.car && r.car.sirens && r.car.sirens.length) { const blink = Math.floor(t * 6) % 2; r.car.sirens.forEach((s, i) => s.material.emissive.set(d.sr && i === blink ? s.material.color : '#000000')); }
    if (d.c) netPaint(car, d.c);
  }
  // nadando
  if (d.sw && !car) {
    rig.group.position.y = r.pos.y - 0.95 + Math.sin(t * 3) * 0.05;
    rig.armL.rotation.x = Math.sin(t * 6) * 2.6 - 0.4; rig.armR.rotation.x = Math.sin(t * 6 + Math.PI) * 2.6 - 0.4;
  }
  // comida na mão
  if ((d.f || '') !== (r.foodIcon || '')) {
    if (r.food) { rig.armR.remove(r.food); r.food = null; }
    r.foodIcon = d.f || '';
    if (d.f) { r.food = textSprite(d.f, '#fff', 0.9); r.food.material.depthTest = true; r.food.position.set(0, -1.15, 0.35); rig.armR.add(r.food); }
  }
  if (r.food && r.food.parent !== rig.armR) rig.armR.add(r.food);
  if (r.food) rig.armR.rotation.x = -1.2 + Math.sin(t * 8) * 0.25;
  // o pet do amigo
  if ((d.pt || '') !== (r.ptStr || '')) {
    if (r.pet) { scene.remove(r.pet.rig.group); const k = nearTags.indexOf(r.pet.tag); if (k >= 0) nearTags.splice(k, 1); r.pet = null; }
    r.ptStr = d.pt || '';
    const [type, color, name] = r.ptStr.split('|');
    if (type && PET_DEFAULT_COLOR[type] !== undefined) {
      const prig = makePet(type, color || PET_DEFAULT_COLOR[type]);
      const tag = textSprite(name || 'Pet', '#ffe066', 0.7); tag.position.y = 2.0; prig.group.add(tag); nearTags.push(tag);
      r.pet = { rig: prig, tag, type, pos: r.pos.clone().add(new THREE.Vector3(1.5, 0, 1.5)), heading: 0, phase: 0 };
    }
  }
  if (r.pet) {
    const pt = r.pet, pr = pt.rig;
    pr.group.visible = !car;
    const fx = Math.sin(r.heading), fz = Math.cos(r.heading);
    const tx = r.pos.x - fx * 1.6 + fz * 0.9, tz = r.pos.z - fz * 1.6 - fx * 0.9;
    const dx = tx - pt.pos.x, dz = tz - pt.pos.z, dd = Math.hypot(dx, dz);
    let speed = 0;
    if (dd > 25) pt.pos.set(tx, 0, tz);
    else if (dd > 0.4) { speed = Math.min(11, dd * 3); pt.pos.x += dx / dd * speed * dt; pt.pos.z += dz / dd * speed * dt; pt.heading = angLerp(pt.heading, Math.atan2(dx, dz), Math.min(1, dt * 8)); }
    pt.phase += dt * (speed > 0 ? speed * 2.2 : 3);
    const fly = pt.type === 'dragao' ? 0.8 + Math.sin(t * 2.5) * 0.25 : 0;
    const hop = speed > 0 ? Math.abs(Math.sin(pt.phase)) * (pr.biped ? 0.1 : 0.18) : 0;
    pr.group.position.set(pt.pos.x, (r.pos.y > 1 ? r.pos.y : 0) + hop + fly, pt.pos.z); pr.group.rotation.y = pt.heading;
    const sw = speed > 0 ? Math.sin(pt.phase) * 0.7 : 0;
    pr.legs.forEach((l, i) => { l.rotation.x = (i % 2 ? -sw : sw) * (fly ? 0.2 : 1); });
    if (pr.extras.tail) pr.extras.tail.rotation.y = Math.sin(t * 7) * 0.5;
    pr.extras.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * Math.sin(t * (speed > 0 ? 14 : 3)) * 0.4; });
  }
}
// ---- carona: vou no carro do amigo
function netStartRide(r) {
  stopEmote();
  player.passenger = { id: r.id, name: r.name };
  player.rig.group.visible = false; NET.sendT = 0;
  sfx('door'); toast(`🚗 Carona com ${r.name}! Aperte "Descer do carro" para sair.`);
}
function netEndRide(manual) {
  const ps = player.passenger; if (!ps) return;
  player.passenger = null; player.rig.group.visible = true; NET.sendT = 0;
  const r = NET.remotes.get(ps.id), car = netCarOf(r);
  if (car) {
    const side = new THREE.Vector3(Math.cos(car.heading), 0, -Math.sin(car.heading));
    player.pos.copy(car.pos).addScaledVector(side, -(car.def.wid / 2 + 1.2));
    if (car.pos.y > (car.def.fly ? flyFloor(car) : 0) + 1.5) { player.pos.y = car.pos.y - 1; player.parachute = true; player.vy = 0; player.onGround = false; toast('🪂 Paraquedas aberto!'); }
    else player.pos.y = car.pos.y;
  }
  resolveCircle(player.pos, 0.6, true);
  sfx('door'); if (!manual) toast(`🚗 ${ps.name} desceu do carro.`);
}
function netRide(dt) {
  const ps = player.passenger; if (!ps) return false;
  const r = NET.on ? NET.remotes.get(ps.id) : null, car = netCarOf(r);
  if (!car) { netEndRide(false); return false; }
  player.pos.copy(car.pos); player.vy = 0; player.onGround = true;
  player.heading = car.heading;
  player.rig.group.visible = false; player.rig.group.position.copy(car.pos);
  if (camTouches.size === 0 && camFreeLook > 1.5) camYaw = angLerp(camYaw, car.heading + Math.PI, Math.min(1, dt * 1.8));
  camFreeLook += dt;
  return true;
}
// quem está de carona aparece só com o nome em cima do carro (o boneco não cabe dentro)
function netShowPassenger(r) {
  r.rig.group.visible = false;
  let car = null;
  if (r.d.pg === NET.id && player.vehicle) car = player.vehicle;
  else car = netCarOf(NET.remotes.get(r.d.pg));
  if (!r.pgTag) { r.pgTag = textSprite(`🚗 ${r.name}`, '#bfe6ff', 0.9); scene.add(r.pgTag); }
  r.pgTag.visible = !!car;
  if (car) r.pgTag.position.set(car.pos.x, car.pos.y + (car.def.hgt || 1.6) + 1.4, car.pos.z);
  if (r.pet) r.pet.rig.group.visible = false;
}
// ---- zumbis, moedas e celas compartilhados
function netZTargets() {
  const t = [{ x: player.pos.x, z: player.pos.z, me: true }];
  if (NET.on) for (const r of NET.remotes.values()) if (!r.car && !r.shared && !(r.d && r.d.pg) && r.pos.y < 1.5) t.push({ x: r.pos.x, z: r.pos.z, me: false });
  return t;
}
function netEventPush(listKey, strKey, nKey, item) {
  NET[nKey] = (NET[nKey] || 0) + 1;
  NET[listKey].push(`${NET[nKey]}:${item}`); if (NET[listKey].length > 8) NET[listKey].shift();
  NET[strKey] = NET[listKey].join(','); NET.sendT = 0;
}
function netZombieHit(z, kill) { if (NET.on) netEventPush('zhList', 'zh', 'zhN', `${z.netId}:${kill ? 1 : 0}`); }
function netCoinGrab(i) { coins[i].grabT = performance.now() + 2500; netEventPush('cgList', 'cg', 'cgN', String(i)); }
function netCoinsChanged() { if (NET.on && NET.host) NET.coinVer++; }
// quem criou a sala recebe os golpes nos zumbis e as moedas pegas pelos outros
function netHostEvents() {
  for (const r of NET.remotes.values()) {
    const d = r.d; if (!d) continue;
    for (const [field, seenKey, fn] of [['zh', 'zhSeen', (a) => {
      const z = zombies.find(q => q.netId === +a[1]); if (!z) return;
      const dx = z.pos.x - r.pos.x, dz = z.pos.z - r.pos.z, l = Math.hypot(dx, dz) || 1;
      z.hp -= 1; z.flash = 0.2; z.knock.set(dx / l * 14, 0, dz / l * 14);
      if (a[2] === '1' || z.hp <= 0) killZombie(z, false);
    }], ['cg', 'cgSeen', (a) => { const c = coins[+a[1]]; if (c && c.on) { c.on = false; c.respawn = rand(25, 45); netCoinsChanged(); } }]]) {
      if (typeof d[field] !== 'string' || !d[field]) continue;
      const items = d[field].split(',').map(e => e.split(':'));
      for (const a of items) if (+a[0] > r[seenKey]) { r[seenKey] = +a[0]; fn(a); }
    }
  }
}
// zumbis de quem criou a sala, desenhados aqui
function netZombies(dt) {
  const h = netHost(); const d = h && h.d;
  if (d && typeof d.zb === 'string' && d.zb !== NET.zbRaw) {
    NET.zbRaw = d.zb; const seen = new Set();
    for (const e of d.zb ? d.zb.split(';') : []) {
      const [id, x, z, hd, mv] = e.split(',').map(Number); seen.add(id);
      if (NET.zGone.has(id)) continue;
      let zz = zombies.find(q => q.mirror && q.netId === id);
      if (!zz) {
        const rig = makeRig(zombieLook, true); scene.add(rig.group);
        zz = { netId: id, mirror: true, rig, pos: new THREE.Vector3(x, 0, z), hp: 3, heading: hd, knock: new THREE.Vector3(), flash: 0, burn: -1, groan: 3 };
        zombies.push(zz);
      }
      zz.tx = x; zz.tz = z; zz.th = hd; zz.mv = mv;
    }
    for (const zz of [...zombies]) if ((!seen.has(zz.netId) || !zz.mirror) && !zz.fly) { poof(zz.pos, '#7fbf5a', 6); scene.remove(zz.rig.group); zombies.splice(zombies.indexOf(zz), 1); }
  }
  const k = Math.min(1, dt * 6);
  for (const z of [...zombies]) {
    if (flyTick(z, dt)) continue;
    if (z.tx === undefined) continue;
    z.pos.x += (z.tx - z.pos.x) * k; z.pos.z += (z.tz - z.pos.z) * k; z.heading = angLerp(z.heading, z.th, k);
    z.rig.group.position.copy(z.pos); z.rig.group.rotation.y = z.heading;
    animateRig(z.rig, z.mv ? 3 : 0, dt, true);
    if (z.flash > 0) { z.flash -= dt; z.rig.head.visible = Math.floor(z.flash * 30) % 2 === 0; } else z.rig.head.visible = true;
    if (Math.hypot(player.pos.x - z.pos.x, player.pos.z - z.pos.z) < 1.3 && !player.vehicle && player.pos.y < 1.5) hurtPlayer();
  }
}
// celas trancadas iguais para todos (a ação mais nova vale)
function netCellEvent() {
  if (!NET.on) return;
  const seq = (NET.clTop ? NET.clTop.seq : 0) + 1;
  NET.clTop = { seq, id: NET.id };
  NET.cl = seq + '|' + POL.cells.map(c => c.locked ? 1 : 0).join(''); NET.sendT = 0;
}
function netCellSync() {
  let best = null;
  for (const r of NET.remotes.values()) {
    if (!r.d || typeof r.d.cl !== 'string' || !r.d.cl) continue;
    const [sq, bits] = r.d.cl.split('|'), seq = +sq, top = NET.clTop || { seq: 0, id: '' };
    if (seq > top.seq || (seq === top.seq && r.id < top.id)) if (!best || seq > best.seq) best = { seq, bits, r };
  }
  if (!best) return;
  NET.clTop = { seq: best.seq, id: best.r.id };
  POL.cells.forEach((c, i) => { const on = best.bits[i] === '1'; if (c.locked !== on) lockCell(c, on, true); });
}
// ---- corrida de kart entre amigos
const srvNow = () => NET.srvT ? NET.srvT + (performance.now() - NET.srvAt) : 0;
function netRaceInvite() { // o convite mais novo (de qualquer um)
  let best = null;
  const consider = (str, by) => {
    if (typeof str !== 'string' || !str) return;
    const [seq, at] = str.split('|').map(Number);
    if (!best || seq > best.seq) best = { seq, at, by };
  };
  consider(NET.rc, 'Você');
  for (const r of NET.remotes.values()) if (r.d) consider(r.d.rc, r.name);
  return best;
}
function netRaceAction() {
  if (!NET.on || !NET.remotes.size || !NET.srvT) return undefined; // sozinho: corrida contra o computador
  const inv = netRaceInvite(), now = srvNow();
  const d = Math.hypot(player.pos.x - RACE_START.x, player.pos.z - RACE_START.z);
  if (inv && inv.at > now) {
    const secs = Math.ceil((inv.at - now) / 1000);
    if (NET.rj === inv.seq) return null;
    if (d > 14) return { icon: '🏁', label: `Ir para a corrida (${secs}s)`, run: () => { teleport(RACE_START.x - 10, RACE_START.z + 6); } };
    return { icon: '🏁', label: `Entrar na corrida (${secs}s)`, run: () => { NET.rj = inv.seq; NET.sendT = 0; sfx('click'); toast('🏁 Você está na corrida! Espere a largada.'); } };
  }
  if (d < 7.5 || (player.vehicle && player.vehicle.type === 'kart' && d < 14)) return { icon: '🏁', label: 'Corrida com amigos', run: () => {
    if (isNight() && save.zombies) { toast('🌙 De noite a pista fecha! Volte de dia'); return; }
    const seq = (inv ? inv.seq : 0) + 1;
    NET.rc = `${seq}|${Math.round(srvNow() + 15000)}`; NET.rj = seq; NET.rf = ''; NET.sendT = 0;
    sfx('buy'); toast('🏁 Você chamou os amigos para a corrida! Começa em 15 segundos.');
  } };
  return null;
}
// quem está na corrida, em ordem: cada um ganha um kart diferente
function netRaceRacers(seq) {
  const ids = [];
  if (NET.rj === seq) ids.push(NET.id);
  for (const r of NET.remotes.values()) if (r.d && r.d.rj === seq) ids.push(r.id);
  return ids.sort().slice(0, 4);
}
function netRaceRivals(R) {
  const out = [];
  for (const r of NET.remotes.values()) {
    if (!r.d || r.d.rj !== R.online) continue;
    const f = typeof r.d.rf === 'string' && r.d.rf.startsWith(R.online + '|');
    out.push({ r, name: r.name, prog: +r.d.rp || 0, done: f, time: f ? +r.d.rf.split('|')[1] : 0 });
  }
  return out;
}
function netRaceNews(R) {
  R.told = R.told || {};
  for (const x of netRaceRivals(R)) if (x.done && !R.told[x.r.id]) { R.told[x.r.id] = 1; toast(`🏁 ${x.name} cruzou a linha de chegada!`); }
}
function netRaceTick() {
  const inv = netRaceInvite();
  if (!inv) return;
  const now = srvNow();
  if (inv.seq !== NET.raceSeenSeq) { NET.raceSeenSeq = inv.seq; if (inv.by !== 'Você' && inv.at > now) { toast(`🏁 ${inv.by} chamou todo mundo para uma corrida de kart!`); sfx('buy'); } }
  if (NET.rj !== inv.seq || race || NET.raceStarted === inv.seq) return;
  if (now < inv.at - 3500) return;
  NET.raceStarted = inv.seq;
  if (now > inv.at + 5000) return; // perdeu a largada
  const ids = netRaceRacers(inv.seq), slot = Math.max(0, ids.indexOf(NET.id));
  const karts = [raceKart, ...rivals.map(r => r.v)], kart = karts[slot];
  if (player.passenger) netEndRide(true);
  if (player.vehicle !== kart) { if (player.vehicle) exitVehicle(); enterVehicle(kart); }
  const grid = [[-4, 0], [-4, -2.8], [-4, 2.8], [-8.5, 0]][slot];
  kart.pos.set(RACE_START.x + grid[0], 0, RACE_START.z + grid[1]); kart.heading = Math.PI / 2; kart.speed = 0;
  camYaw = -Math.PI / 2;
  race = { phase: 'count', t: Math.max(0.5, (inv.at - now) / 1000), time: 0, wp: 0, lap: 0, finish: [], grid: kart.pos.clone(), online: inv.seq };
  NET.rf = ''; sfx('click');
}
function netTag(dt) {
  if (NET.itFreeze > 0) NET.itFreeze -= dt;
  for (const r of NET.remotes.values()) {
    const tg = r.d && r.d.tg;
    if (r.lastTg === undefined) { r.lastTg = tg || 0; continue; }
    if (tg && tg !== r.lastTg) {
      r.lastTg = tg;
      if (String(tg).split(':')[0] === NET.id) {
        NET.it = true; NET.itFreeze = 3;
        toast(`🏃 ${r.name} te pegou! Agora você é o pegador! Conte até 3...`); sfx('boing'); NET.sendT = 0;
      }
    }
  }
  if (!NET.it || NET.itFreeze > 0 || player.vehicle) return;
  for (const r of NET.remotes.values()) {
    if (r.car || r.shared || (r.d && r.d.it)) continue;
    if (Math.hypot(r.pos.x - player.pos.x, r.pos.z - player.pos.z) < 1.8 && Math.abs(r.pos.y - player.pos.y) < 2) {
      NET.it = false; NET.tagN++; NET.tg = r.id + ':' + NET.tagN; NET.sendT = 0;
      toast(`🙌 Você pegou ${r.name}! Agora corre!`); sfx('yay'); mission('tag');
      break;
    }
  }
}
function netCarOf(r) { return r && (r.shared || r.car); }
function netAction() {
  if (!NET.on || player.vehicle || player.passenger) return null;
  for (const r of NET.remotes.values()) {
    const car = netCarOf(r);
    if (!car || car.rider || car.type === 'kart' || (r.d && r.d.pg)) continue;
    if (Math.hypot(car.pos.x - player.pos.x, car.pos.z - player.pos.z) < car.radius + 2.2 && Math.abs(car.pos.y - player.pos.y) < 2.5) return { icon: '🚗', label: `Carona com ${r.name}`, run: () => netStartRide(r) };
  }
  if (carryTotal() > 0 && !NET.soPending) for (const r of NET.remotes.values()) {
    if (r.car || r.shared || (r.d && r.d.pg)) continue;
    if (Math.hypot(r.pos.x - player.pos.x, r.pos.z - player.pos.z) < 3.5) return { icon: '🧸', label: `Vender squish para ${r.name}`, run: () => netSquishOffer(r) };
  }
  if (NET.it) return null;
  let anyIt = false; for (const r of NET.remotes.values()) if (r.d && r.d.it) anyIt = true;
  if (anyIt) return null;
  for (const r of NET.remotes.values()) {
    if (r.car || r.shared) continue;
    if (Math.hypot(r.pos.x - player.pos.x, r.pos.z - player.pos.z) < 3.5) return { icon: '🏃', label: `Pega-pega com ${r.name}`, run: () => {
      NET.it = true; NET.itFreeze = 3; NET.sendT = 0;
      toast(`🏃 Você é o pegador! Conte até 3 e vá pegar ${r.name}!`); sfx('click');
    } };
  }
  return null;
}
function seatRemote(r) {
  const g = r.rig.group;
  g.position.copy(r.pos); g.position.y += 0.3; g.rotation.set(0, r.heading, 0);
  r.rig.legL.rotation.x = -1.3; r.rig.legR.rotation.x = -1.3;
}
// ---- tela inicial: jogar sozinho ou online
function netStartUI() {
  const box = document.getElementById('onlineBox'), msg = document.getElementById('onlineMsg');
  const show = (html) => { msg.innerHTML = html; };
  document.getElementById('onlineBtn').addEventListener('click', () => {
    box.classList.toggle('hidden');
    if (!netReady()) show('🛠️ O modo online ainda está sendo configurado. Por enquanto, jogue sozinho!');
    else show('Crie uma sala e conte o código para o seu amigo, ou digite o código da sala dele.');
  });
  const enter = (code, host) => {
    save.name = document.getElementById('nameInput').value.trim() || save.name || 'Jogador';
    netJoin(code, host);
    document.getElementById('playBtn').click();
    toast(host ? `🌐 Sala ${code} criada! Conte o código para o seu amigo.` : `🌐 Você entrou na sala ${code}!`);
  };
  document.getElementById('createRoom').addEventListener('click', async () => {
    if (!netReady()) return;
    show('⏳ Criando a sala...');
    try {
      let code = '';
      for (let tries = 0; tries < 5; tries++) {
        code = ''; for (let i = 0; i < 4; i++) code += CODE_ABC[Math.floor(Math.random() * CODE_ABC.length)];
        if (!Object.keys(await netPeek(code)).length) break; // código livre
      }
      enter(code, true);
    }
    catch (e) { show('⚠️ Sem internet ou o servidor não respondeu. Tente de novo.'); }
  });
  document.getElementById('joinRoom').addEventListener('click', async () => {
    if (!netReady()) return;
    const code = document.getElementById('roomInput').value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { show('Digite o código de 4 letras da sala 🙂'); return; }
    show('⏳ Procurando a sala...');
    try {
      const ps = await netPeek(code), n = Object.keys(ps).length;
      if (!n) { show(`😕 Não achei a sala ${code}. Confira o código com o seu amigo.`); return; }
      if (n >= 6) { show('😮 Essa sala já está cheia (6 jogadores).'); return; }
      enter(code, false);
    } catch (e) { show('⚠️ Sem internet ou o servidor não respondeu. Tente de novo.'); }
  });
}
netStartUI();

document.getElementById('playBtn').addEventListener('click', () => {
  audioOn(); ensureMissions();
  save.name = nameInput.value.trim() || save.name || 'Jogador';
  persist();
  setNameTag();
  document.getElementById('start').classList.add('hidden');
  started = true;
  if (save.home >= 0) goHome();
  updateHUD();
  toast(`Bem-vindo(a) ao Mundo do Gabi, ${save.name}! 🌎`);
  try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* ignore */ }
});
drawMinimapStatic();
updateHUD();
refreshMyPet();
fabRefresh(); updateSquishHud();
loop();
window.vg = { refreshPlayerLook, PARK, enterPark, exitPark, parkStartNight, parkAction, parkHide, parkWin, prisGoto, prisFire, PRIS_STAGES, PRIS, enterPrison, exitPrison, prisStart, prisonAction, prisOpenStall, prisBathDone, prisCaveEnd, FAB, SQUISH, fabRefresh, fabStep, factoryAction, sellSquish, get carry() { return save.carry; }, get race() { return race; }, RACE_START, RACE_LAPS, zombies, setNight() { timeOfDay = 0.85; }, lightState, get netXmas() { return netXmas; }, NET, netLeave, POL, policeAction, startDuct, lockCell, shootBall, startClimb, get fp() { return fpOn; }, places, WASH, PAINT, paintCar, get washing() { return washing; }, FARM, farmAnimals, eggs, spawnEgg, isFreeSpot, startParty, blowCandles, get party() { return party; }, canBuildSnowman, snowmanAction, xmasOn, snowmen, snowballs, get snowCover() { return snowCover; }, buildSnowman, startRace, get race() { return race; }, rivals, raceKart, RACE_WP, camera, scene, THREE, GARDEN, plots, plant, waterPlot, harvest, plotStage, refreshPlot, addXp, STICKERS, startHide, get hideGame() { return hideGame; }, startQuiz, get quiz() { return quiz; }, petTrick, get myPet() { return myPet; }, BUS_STOPS, get taskObj() { return task; }, train, boardTrain, leaveTrain, startFireworks, fireworks, trackAt, STATIONS, startEmote, get emote() { return player.emote; }, kids2: kids, get swimming() { return swimming; }, get fishing() { return fishing; }, startFishing, DOCK, LAKE, renderer, colliders, roadSegs, rides, player, houses, vehicles, teleport, enterVehicle, coins, save, workers, kids, weather, get task() { return task; }, buildingAtTest: buildingAt, roofTops, gifts, peds, workersList: workers, newTask: () => { clearTask(); task = newTask(); if (task) setBeaconIcon(task.icon); return !!task; }, get tag() { return tagGame; }, get action() { return currentAction; }, setCam(y, p, d) { camYaw = y; camPitch = p; camDist = d; camFreeLook = -999; } };
