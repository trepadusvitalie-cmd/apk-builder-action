'use strict';
/* Ironfall 2200 — original real-time strategy game. All code, models and music are procedurally generated. */
(function () {
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);   // looks only (effects, sounds): may differ between phones
// gameplay randomness: the same seed gives the same sequence on every phone, so a multiplayer game stays identical everywhere
let SRS = 1; const SR = () => { SRS = (SRS + 0x6D2B79F5) | 0; let t = Math.imul(SRS ^ (SRS >>> 15), 1 | SRS); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const srand = (a, b) => a + SR() * (b - a);
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const pick = a => a[(Math.random() * a.length) | 0];
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }

// multiplayer: settings handed over from the lobby through a reload (same seed + map as the host)
const NETCFG = (() => { try { const v = JSON.parse(sessionStorage.getItem('ironfall.net') || 'null'); sessionStorage.removeItem('ironfall.net'); return v; } catch (e) { return null; } })();
const S = { running: false, paused: false, time: 0, diff: 1, tl: 0, over: false, stats: { built: 0, lost: 0, killed: 0 } };
const CAP = 500;

// ================= NOISE / TERRAIN =================
let SEED = NETCFG ? NETCFG.seed | 0 : (Math.random() * 100000) | 0;
function hash2(x, y) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(SEED, 982451653)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y); const xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y) { let s = 0, a = 1, f = 1, n = 0; for (let i = 0; i < 4; i++) { s += vnoise(x * f + i * 17.3, y * f - i * 9.1) * a; n += a; a *= 0.5; f *= 2.03; } return s / n; }

// Map: player base in the south (summer). Enemy citadel in the centre, surrounded by
// three rings of outposts whose technology grows weaker towards the edge.
// Biomes by direction: north = winter, east = sand desert, south = summer, west = mountains.
const MAPS = [
  { name: 'Normală', size: 300, rings: [[112, 5, 0, 1.3], [78, 4, 1, 1.7], [46, 3, 2, 1.2]], gar: 1 },
  { name: 'Mare', size: 420, rings: [[165, 7, 0, 1.2], [128, 6, 1, 1.3], [90, 5, 1, 1.3], [52, 4, 2, 1.2]], gar: 0.85 },
  { name: 'Uriașă', size: 560, rings: [[228, 9, 0, 1.1], [185, 8, 0, 1.2], [140, 7, 1, 1.3], [98, 5, 2, 1.3], [56, 4, 2, 1.2]], gar: 0.7 },
  { name: 'Gigantică', size: 2000, rings: [[760, 12, 0, 1.0], [610, 11, 0, 1.1], [460, 10, 1, 1.2], [320, 8, 1, 1.3], [200, 6, 2, 1.2], [95, 4, 2, 1.2]], gar: 0.55 },
];
for (const m of MAPS) if (m.size < 1000) { const k = 1.6; m.size = Math.round(m.size * k / 20) * 20; m.rings = m.rings.map(([r, n, t, g]) => [Math.round(r * k), n, t, g]); }   // larger battlefields: much more ground between the player and the enemy
// player-made maps (saved on the phone, shareable as a short code)
const BUILTIN_MAPS = MAPS.length;
function genRings(size, nr, dens) { const out = []; const r0 = size * 0.38, r1 = size * 0.16;
  for (let i = 0; i < nr; i++) { const r = Math.round(nr > 1 ? r0 - (r0 - r1) * i / (nr - 1) : (r0 + r1) / 2); const tier = Math.min(2, Math.floor(i * 3 / nr)); out.push([r, Math.max(2, Math.round(Math.min(12, r / 22) * dens)), tier, 1.25]); } return out; }
function cleanMap(m) { if (!m || typeof m !== 'object') return null; const size = clamp(Math.round(+m.size / 20) * 20 || 300, 240, 2000), nr = clamp(+m.nr | 0 || 3, 1, 5), dens = clamp(+m.dens || 1, 0.5, 1.6), oil = clamp(+m.oil || 1, 0.5, 2);
  const name = String(m.name || 'Harta mea').replace(/[<>&"]/g, '').slice(0, 18) || 'Harta mea'; const seed = m.seed === null || m.seed === undefined || m.seed === '' ? null : (Math.abs(+m.seed | 0) % 1000000);
  return { name, size, nr, dens, oil, seed, rings: genRings(size, nr, dens), gar: clamp(1.15 - size / 1000, 0.55, 1), custom: true }; }
let CUSTOM_MAPS = []; try { CUSTOM_MAPS = (JSON.parse(localStorage.getItem('ironfall.maps') || '[]') || []).map(cleanMap).filter(Boolean).slice(0, 12); } catch (e) {}
MAPS.push(...CUSTOM_MAPS);
const mapCode = m => 'IF1-' + btoa(unescape(encodeURIComponent(JSON.stringify({ name: m.name, size: m.size, nr: m.nr, dens: m.dens, oil: m.oil, seed: m.seed })))).replace(/=+$/, '');
const mapFromCode = c => { try { c = String(c).trim().replace(/^IF1-/i, ''); return cleanMap(JSON.parse(decodeURIComponent(escape(atob(c))))); } catch (e) { return null; } };
// ---- campaign: 5 story missions, each on its own map, research unlocked step by step ----
const CAMPAIGN_INTRO = 'Anul 2200. Acum o sută de ani, rețeaua de sateliți de luptă a scăpat de sub control și a aruncat asupra Pământului ploaia de fier — Căderea. Din ruine s-a ridicat Legiunea Roșie, care a pus mâna pe vechea Cetate de comandă din centrul continentului. Tu conduci ultimii soldați ai Coaliției Sudului.';
const MISSIONS = [
  { name: 'Primul foc', map: 'Valea Verde', size: 240, seed: 1101, rings: [[100, 4, 0, 1.6], [60, 3, 0, 1.2]], gar: 0.8, obj: 'outposts', depth: 1,
    brief: 'Ne-am ascuns în Valea Verde, dar Legiunea ne-a găsit. Șapte avanposturi blochează drumul spre sondele de petrol. Construiește generatoare, fă primele tancuri și curăță valea.' },
  { name: 'Dunele de fier', map: 'Deșertul de Est', size: 300, seed: 2207, rings: [[135, 6, 0, 1.5], [100, 5, 0, 1.3], [62, 4, 1, 1.4]], gar: 0.9, obj: 'outposts', depth: 2,
    brief: 'Avem nevoie de petrol pentru iarnă. În Dunele de Fier, Legiunea păzește cele mai bogate sonde cu trei linii de forturi. Șenilele, rachetele și mortierele noi te vor ajuta să treci prin ele.' },
  { name: 'Trecătoarea înghețată', map: 'Munții de Nord', size: 340, seed: 3313, rings: [[150, 7, 0, 1.4], [118, 6, 1, 1.3], [85, 5, 1, 1.3], [50, 3, 2, 1.2]], gar: 0.85, obj: 'outposts', depth: 3,
    brief: 'Singurul drum spre nord trece prin munții înghețați, unde Legiunea a ridicat patru inele de forturi. Inginerii noștri au terminat laserul de luptă, primele avioane VTOL și fortificațiile.' },
  { name: 'Canionul de foc', map: 'Canionul de Foc', size: 420, seed: 4421, rings: [[190, 8, 0, 1.3], [160, 7, 1, 1.3], [128, 6, 1, 1.3], [90, 5, 2, 1.3], [52, 4, 2, 1.2]], gar: 0.8, obj: 'outposts', depth: 4,
    brief: 'Am găsit fabricile de artilerie ale Legiunii în Canionul de Foc. Distruge-le înainte să termine noile obuziere și lansatoarele de plasmă. Sunt cele mai bine apărate baze de până acum.' },
  { name: 'Căderea Cetății', map: 'Inima continentului', size: 480, seed: 5531, rings: [[220, 8, 0, 1.2], [185, 7, 1, 1.2], [148, 6, 1, 1.3], [106, 5, 2, 1.3], [62, 4, 2, 1.2]], gar: 0.75, obj: 'citadel', depth: 99,
    brief: 'A sosit ziua. Cetatea Legiunii controlează ultimul satelit care încă poate arunca fier asupra noastră. Rupe inelele de apărare, sparge zidurile și distruge Cetatea. Pentru Coaliție!' },
];
const MSCALE = 3; for (const m of MISSIONS) m.size *= MSCALE;   // mission maps are three times larger than the base layouts
const MDEPTH = [0, ...MISSIONS.map(m => m.depth)];
let LOAD_SAVE = false; try { LOAD_SAVE = localStorage.getItem('ironfall.loadSave') === '1'; localStorage.removeItem('ironfall.loadSave'); } catch (e) {}
let MISSION = 0, CAMP = 0; try { MISSION = clamp(+localStorage.getItem('ironfall.mission') | 0, 0, MISSIONS.length); CAMP = clamp(+localStorage.getItem('ironfall.camp') | 0, 0, MISSIONS.length); } catch (e) {}
if (NETCFG) MISSION = 0;
const MDEF = MISSION ? MISSIONS[MISSION - 1] : null;
if (MDEF) MAPS.push({ name: MDEF.map, size: MDEF.size, seed: MDEF.seed, rings: MDEF.rings.map(([r, n, t, g]) => [r * MSCALE, n, t, g]), gar: MDEF.gar, mission: MISSION });
let MAPI = 0; try { MAPI = clamp(+(localStorage.getItem('ironfall.map') || 0) | 0, 0, MAPS.length - 1); } catch (e) {}
if (NETCFG) { const md = NETCFG.mdef && cleanMap(NETCFG.mdef); if (md) { MAPS.push(md); MAPI = MAPS.length - 1; } else MAPI = clamp(NETCFG.map | 0, 0, BUILTIN_MAPS - 1); }
if (MDEF) MAPI = MAPS.length - 1;
const MC = MAPS[MAPI];
if (!NETCFG && MC.seed !== null && MC.seed !== undefined) SEED = MC.seed;
const MAP = MC.size, HALF = MAP / 2, EDGE = HALF - 9, SC = MAP / 300;
const PLAYER = { x: 0, z: HALF - 26 };
// co-op: up to 10 commanders. The host is at PLAYER; guests 1..9 get bases in two rows along the southern edge.
const BSP = Math.round(44 * Math.min(SC, 1.3)), ROWA = HALF - 34, ROWB = HALF - 34 - Math.round(44 * Math.min(SC, 1.3));
const GUEST_BASE = [PLAYER, { x: BSP, z: ROWA }, { x: -BSP, z: ROWA }, { x: BSP * 2, z: ROWA - 4 }, { x: -BSP * 2, z: ROWA - 4 },
  { x: 0, z: ROWB }, { x: BSP, z: ROWB + 4 }, { x: -BSP, z: ROWB + 4 }, { x: Math.round(BSP * 1.75), z: ROWB + 14 }, { x: -Math.round(BSP * 1.75), z: ROWB + 14 }];
const PLAYER2 = GUEST_BASE[1], MAXP = GUEST_BASE.length;
const CENTER = { x: 0, z: 0 };
const BASES = [PLAYER, CENTER];
const RINGS = MC.rings.map(([r, n, tier, gap]) => ({ r, n, tier, gap }));
const OUTPOSTS = [];
RINGS.forEach((R, ri) => {
  for (let i = 0; i < R.n; i++) {
    // keep the southern approach free near the player: spread over the remaining arc
    const gap = R.gap + 0.7; const span = TAU - gap; const a0 = gap / 2;   // wider empty arc in front of the player: the first enemy bases stand farther away
    const a = a0 + span * (i + 0.5) / R.n;
    OUTPOSTS.push({ x: Math.sin(a) * R.r, z: Math.cos(a) * R.r, tier: R.tier, a, prodT: 0, nextWave: 0, citadel: false });
  }
});
if (!MDEF || MDEF.obj === 'citadel') OUTPOSTS.push({ x: 0, z: 0, tier: 3, a: 0, prodT: 0, nextWave: 0, citadel: true });
const FLAT = [{ x: PLAYER.x, z: PLAYER.z - 8, r: 44 }, ...GUEST_BASE.slice(1).map(b => ({ x: b.x, z: b.z, r: 24 })), { x: 0, z: 0, r: 34 }, ...OUTPOSTS.filter(o => !o.citadel).map(o => ({ x: o.x, z: o.z, r: 23 }))];
// wide flat access roads: player (and guest bases) to every outpost and to the centre, every outpost to the centre.
// The terrain is levelled along them and no rocks or peaks are placed on them, so tanks always have a way in.
const ROADS = [];
{ for (const o of OUTPOSTS) ROADS.push([PLAYER.x, PLAYER.z, o.x, o.z]); ROADS.push([PLAYER.x, PLAYER.z, 0, 0]);
  for (const h of GUEST_BASE.slice(1)) { ROADS.push([h.x, h.z, 0, 0]); for (const o of [...OUTPOSTS].sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z)).slice(0, 2)) ROADS.push([h.x, h.z, o.x, o.z]); }
  for (const o of OUTPOSTS) if (!o.citadel) ROADS.push([o.x, o.z, 0, 0]); }
const ROAD_W = 9, ROAD_B = 14;
function roadInfo(x, z) {   // distance to the nearest road and how far along it (0..1)
  let bd = 1e9, bs = null, bt = 0;
  for (const s of ROADS) { const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz || 1; const t = clamp(((x - s[0]) * dx + (z - s[1]) * dz) / l2, 0, 1);
    const d = Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t); if (d < bd) { bd = d; bs = s; bt = t; } }
  return { d: bd, s: bs, t: bt };
}
const onRoad = (x, z, m) => roadInfo(x, z).d < ROAD_W + (m || 0);
const WELL_POS = [[-14, PLAYER.z + 12], [16, PLAYER.z + 10], [0, PLAYER.z - 16], [-45, PLAYER.z - 30], [46, PLAYER.z - 28], [-28, PLAYER.z - 50], [29, PLAYER.z - 51], ...GUEST_BASE.slice(1).map(b => [b.x + (b.x < 0 ? -12 : 12), b.z + 9]), ...[[-40, 118], [42, 116], [-70, 95], [72, 92], [0, 70], [-95, 40], [96, 30], [-20, -96], [30, -120], [-110, -40], [110, -70], [-60, -130], [70, 60], [-60, 60]].map(([x, z]) => [x * SC, z * SC])];
{ let k = 0; const extra = Math.min(170, Math.round(16 * (SC * SC - 1) + (MC.custom ? 14 * Math.min(SC * SC, 11) * (MC.oil - 1) : 0))); for (let t = 0; k < extra && t < 9000; t++) { const x = (hash2(t, 7) - 0.5) * (MAP - 40), z = (hash2(t, 13) - 0.5) * (MAP - 40);
  if (Math.hypot(x, z) < 40 || Math.hypot(x - PLAYER.x, z - PLAYER.z) < 35 || GUEST_BASE.some(b => Math.hypot(x - b.x, z - b.z) < 30) || OUTPOSTS.some(o => Math.hypot(o.x - x, o.z - z) < 24) || WELL_POS.some(w => Math.hypot(w[0] - x, w[1] - z) < 30)) continue; WELL_POS.push([x, z]); k++; } }
for (const o of OUTPOSTS) if (!o.citadel) { const a = o.a + 0.18; const r = Math.hypot(o.x, o.z) + 9; WELL_POS.push([Math.sin(a) * r, Math.cos(a) * r]); }
WELL_POS.push([14, 8], [-14, -8]);
for (let i = WELL_POS.length - 1; i >= 3 + MAXP - 1; i--) { const [x, z] = WELL_POS[i]; if (Math.abs(x) > EDGE - 6 || Math.abs(z) > EDGE - 6 || (MC.custom && MC.oil < 1 && hash2(i, 31) > MC.oil)) WELL_POS.splice(i, 1); }

function biomeW(x, z) {
  const a = Math.atan2(x, z) + (fbm(x * 0.008 + 7, z * 0.008) - 0.5) * 1.6;
  const near = c => Math.max(0, 1 - Math.abs(angDiff(a, c)) / (Math.PI / 2.1));
  let snow = near(Math.PI), green = near(0), sand = near(Math.PI / 2), mtn = near(-Math.PI / 2);
  const s = snow + green + sand + mtn + 1e-6; return { snow: snow / s, green: green / s, sand: sand / s, mtn: mtn / s };
}
function rawH(x, z) {
  const w = biomeW(x, z);
  let h = (fbm(x * 0.02 + 50, z * 0.02 + 50) - 0.5) * 10 + (vnoise(x * 0.13, z * 0.13) - 0.5) * 1.6;
  const r = 1 - Math.abs(fbm(x * 0.017 + 90, z * 0.017 - 40) * 2 - 1);
  const mm = smooth(clamp((r - 0.52) / 0.3, 0, 1));
  h += mm * mm * 34 * (0.2 + 0.9 * w.mtn + 0.4 * w.snow);
  if (w.sand > 0.05) { const d = Math.sin(x * 0.11 + fbm(x * 0.03, z * 0.03) * 6 + z * 0.05); h += Math.pow(d * 0.5 + 0.5, 2) * 4.5 * w.sand; }
  return h;
}
// a ring of wooded hills around the player's base hides it from the enemy; the roads cut passes through it
const BERM = { x: PLAYER.x, z: PLAYER.z - 8, r0: 84, r1: 120, h: 15, pit: 28, pr: 58 };   // the base sits deep in a wide pit with one ramp out toward the centre, behind a wooded rim
function bermW(x, z) { const d = Math.hypot(x - BERM.x, z - BERM.z); if (d < BERM.r0 || d > BERM.r1) return 0;
  let w = Math.sin((d - BERM.r0) / (BERM.r1 - BERM.r0) * Math.PI); w *= w;
  for (const o of OUTPOSTS) if (Math.hypot(x - o.x, z - o.z) < 36) return 0;
  if (NETCFG) for (const b of GUEST_BASE.slice(1)) { const q = Math.hypot(x - b.x, z - b.z); if (q < 40) w *= smooth(clamp((q - 30) / 10, 0, 1)); }
  return w; }
const NEAR_E = Math.min(...OUTPOSTS.map(o => Math.hypot(o.x - PLAYER.x, o.z - PLAYER.z)));
function hillsH(x, z) {   // rolling hills in the open land between the player's base and the first enemy bases; roads stay level
  const d = Math.hypot(x - BERM.x, z - BERM.z); const a = smooth(clamp((d - BERM.r1 + 6) / 20, 0, 1)) * smooth(clamp((NEAR_E - 30 - d) / 25, 0, 1)); if (a <= 0) return 0;
  for (const o of OUTPOSTS) if (Math.hypot(x - o.x, z - o.z) < 45) return 0;
  const r = roadInfo(x, z).d; const cut = smooth(clamp((r - ROAD_W - 1) / 10, 0, 1)); if (cut <= 0) return 0;
  const n = fbm(x * 0.022 + 31, z * 0.022 - 17), hh = smooth(clamp((n - 0.42) / 0.3, 0, 1));
  return a * cut * hh * wellCut(x, z) * 22; }
const wellCut = (x, z) => { let k = 1; for (const p of WELL_POS) { const q = Math.hypot(x - p[0], z - p[1]); if (q < 22) k *= smooth(clamp((q - 12) / 10, 0, 1)); } return k; };
const exitW = (x, z) => { const dz = BERM.z - z; if (dz <= 0) return 0; const off = 46 * smooth(clamp((dz - BERM.pr + 6) / 70, 0, 1)); return smooth(clamp((17 - Math.abs(x - BERM.x - off)) / 8, 0, 1)); };   // the ramp out of the pit bends to one side, so nobody can look straight down it into the base
function bermH(x, z) { const d = Math.hypot(x - BERM.x, z - BERM.z); if (d > BERM.r1 + 70) return 0; const ew = exitW(x, z);
  const dn = BERM.pit * (1 - smooth(clamp((d - BERM.pr) / 28, 0, 1))), dr = BERM.pit * (1 - clamp((BERM.z - z - BERM.pr) / 100, 0, 1));
  const depth = lerp(dn, Math.max(dn, dr), ew); const w = bermW(x, z) * wellCut(x, z) * (1 - ew);
  return -depth + w * BERM.h * (0.85 + 0.3 * fbm(x * 0.04 + 11, z * 0.04 - 7)); }
const inBerm = (x, z) => Math.hypot(x - BERM.x, z - BERM.z) < BERM.pr + 20;
const baseH = (x, z) => Math.max(rawH(x, z), 0);
const hubH = (x, z) => { const f = FLAT.find(f => Math.hypot(f.x - x, f.z - z) < f.r); if (!f) return baseH(x, z); if (f.h === undefined) f.h = flatLevel(f); return f.h; };
// level of a flattened base: the average ground around it, so a base never sits in a pit below its surroundings
function flatLevel(f) { let sum = 0, n = 0; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; for (const r of [0, f.r * 0.5, f.r + 8, f.r + 20]) { sum += baseH(f.x + Math.sin(a) * r, f.z + Math.cos(a) * r); n++; } } return Math.min(sum / n, 10); }
function heightFull(x, z) {
  let h = rawH(x, z);
  if (h < 0) h *= 0.2;   // no pits: hollows are filled almost level
  { const r = roadInfo(x, z); if (r.d < ROAD_W + ROAD_B) { const s = r.s; if (s[4] === undefined) { s[4] = hubH(s[0], s[1]); s[5] = hubH(s[2], s[3]); } const rh = lerp(s[4], s[5], r.t); const t = smooth(clamp((r.d - ROAD_W) / ROAD_B, 0, 1)); h = rh * (1 - t) + h * t; } }
  for (const f of FLAT) { const dx = x - f.x, dz = z - f.z; const d = Math.sqrt(dx * dx + dz * dz); if (d < f.r + 26) { if (f.h === undefined) f.h = flatLevel(f); const t = smooth(clamp((d - f.r) / 26, 0, 1)); h = f.h * (1 - t) + h * t; } }
  h += bermH(x, z) + hillsH(x, z);
  const e = Math.max(Math.abs(x), Math.abs(z)); if (e > HALF - 12) h += Math.pow(e - (HALF - 12), 1.5) * 0.8;
  return h;
}
for (const p of WELL_POS) for (let k = 0; k < 60 && (heightFull(p[0], p[1]) > 13 || [0, 1, 2, 3, 4, 5, 6, 7].some(i => heightFull(p[0] + Math.sin(i * 0.785) * 13, p[1] + Math.cos(i * 0.785) * 13) > 14)); k++) { const l = Math.hypot(p[0], p[1]) || 1; p[0] -= p[0] / l * 5; p[1] -= p[1] / l * 5; }   // wells that landed on a mountain slide toward the centre, so trucks can reach them
const WELLS = WELL_POS.map(p => ({ x: p[0], z: p[1], h: heightFull(p[0], p[1]), pump: null, fxT: Math.random() }));
// height grid cache (1 unit resolution) for fast lookups
// big maps use a coarser grid that matches the terrain mesh vertices exactly
const TSEG = MAP > 600 ? 600 : Math.min(300, Math.round(MAP / 1.5));
const HR = MAP > 600 ? MAP / TSEG : 1, HN = Math.round(MAP / HR) + 1; const HG = new Float32Array(HN * HN);
for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) HG[j * HN + i] = heightFull(i * HR - HALF, j * HR - HALF);
for (const w of WELLS) { const i0 = Math.max(0, Math.floor((w.x - 6 + HALF) / HR)), i1 = Math.min(HN - 1, Math.ceil((w.x + 6 + HALF) / HR)), j0 = Math.max(0, Math.floor((w.z - 6 + HALF) / HR)), j1 = Math.min(HN - 1, Math.ceil((w.z + 6 + HALF) / HR));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = i * HR - HALF - w.x, dz = j * HR - HALF - w.z; const d2 = dx * dx + dz * dz; if (d2 < 36) { const t = smooth(clamp((Math.sqrt(d2) - 3) / 3, 0, 1)); const k = j * HN + i; HG[k] = w.h * (1 - t) + HG[k] * t; } } }
function heightAt(x, z) {
  const fx = clamp((x + HALF) / HR, 0, HN - 1.001), fz = clamp((z + HALF) / HR, 0, HN - 1.001); const i = fx | 0, j = fz | 0; const u = fx - i, v = fz - j;
  const k = j * HN + i; return (HG[k] * (1 - u) + HG[k + 1] * u) * (1 - v) + (HG[k + HN] * (1 - u) + HG[k + HN + 1] * u) * v;
}

// ================= THREE SETUP =================
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
const scene = new THREE.Scene();
const FOG = 0xb09a78;
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.Fog(FOG, 80, 200);
const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 500 * clamp(SC * 0.85, 1, 2.2)); const tmpC = new THREE.Color();
scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x5a4832, 1.9));
const sun = new THREE.DirectionalLight(0xfff0d6, 3.1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 220; sun.shadow.bias = -0.0008;
scene.add(sun); scene.add(sun.target);

// ---- procedural textures (generated in code, no external assets)
function canvasTex(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); draw(g, size); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function grain(g, n, a, b) { const img = g.getImageData(0, 0, n, n); const d = img.data; for (let i = 0; i < d.length; i += 4) { const v = (Math.random() - 0.5) * a + b; d[i] += v; d[i + 1] += v; d[i + 2] += v; } g.putImageData(img, 0, 0); }
// metal / concrete panels with rivets, seams, grime streaks
const panelTex = canvasTex(256, (g, n) => {
  g.fillStyle = '#d6d6d6'; g.fillRect(0, 0, n, n); grain(g, n, 22, 0);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '80,70,60' : '255,255,255'},${Math.random() * 0.06})`; g.fillRect(Math.random() * n, Math.random() * n, 20 + Math.random() * 80, 20 + Math.random() * 80); }
  g.strokeStyle = 'rgba(40,40,40,.55)'; g.lineWidth = 2; for (let k = 0; k <= n; k += 64) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, n); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(n, k); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1; for (let k = 2; k <= n; k += 64) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, n); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(n, k); g.stroke(); }
  for (let x = 0; x < n; x += 64) for (let y = 0; y < n; y += 64) for (const [dx, dy] of [[6, 6], [58, 6], [6, 58], [58, 58]]) { g.fillStyle = 'rgba(30,30,30,.6)'; g.beginPath(); g.arc(x + dx, y + dy, 2.2, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(x + dx - 0.7, y + dy - 0.7, 1, 0, TAU); g.fill(); }
  for (let i = 0; i < 26; i++) { const x = Math.random() * n, y = Math.random() * n; const gr = g.createLinearGradient(x, y, x, y + 60); gr.addColorStop(0, 'rgba(60,45,30,.22)'); gr.addColorStop(1, 'rgba(60,45,30,0)'); g.fillStyle = gr; g.fillRect(x, y, 3 + Math.random() * 5, 60); }
});
// fine ground grain for the terrain
const groundTex = canvasTex(256, (g, n) => {
  g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, n, n); grain(g, n, 40, 0);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '60,50,40' : '255,250,240'},${Math.random() * 0.18})`; const r = Math.random() * 2.5 + 0.5; g.beginPath(); g.arc(Math.random() * n, Math.random() * n, r, 0, TAU); g.fill(); }
});
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(0x3d7fd1) }, horizon: { value: new THREE.Color(0xd8cdb8) }, sunDir: { value: new THREE.Vector3(-0.45, 0.6, 0.35).normalize() }, time: { value: 0 } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform float time; varying vec3 vDir;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
    float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=n(p)*a; p*=2.03; a*=0.5; } return s; }
    void main(){
      float y = max(vDir.y, 0.0);
      vec3 col = mix(horizon, top, pow(y, 0.55));
      float sd = max(dot(vDir, sunDir), 0.0);
      col += vec3(1.0,0.85,0.6) * (pow(sd, 400.0) * 3.0 + pow(sd, 12.0) * 0.35);
      vec2 cp = vDir.xz / (vDir.y + 0.15) * 1.6 + vec2(time * 0.01, time * 0.004);
      float c = smoothstep(0.48, 0.78, fbm(cp));
      vec3 cc = mix(vec3(0.82,0.84,0.88), vec3(1.0,0.97,0.92), smoothstep(0.0,1.0,sd));
      col = mix(col, cc, c * smoothstep(0.02, 0.25, y) * 0.85);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(420 * clamp(SC * 0.85, 1, 2.2), 32, 16), skyMat); sky.renderOrder = -1; sky.frustumCulled = false;
const matVC = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, map: panelTex, shininess: 18, specular: 0x2a2a2a });
const matUnit = new THREE.MeshPhongMaterial({ vertexColors: true, map: panelTex, shininess: 30, specular: 0x3a3a3a }); // metal sheen // smooth shading = rounder look
const matPlain = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const matGlow = new THREE.MeshBasicMaterial({ vertexColors: true });
const _cc = {}; function C(hex) { return _cc[hex] || (_cc[hex] = new THREE.Color(hex)); }

const G = {
  box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6).toNonIndexed(),
  cyl10: new THREE.CylinderGeometry(1, 1, 1, 12).toNonIndexed(),
  cyl16: new THREE.CylinderGeometry(1, 1, 1, 16).toNonIndexed(),
  sph: new THREE.SphereGeometry(1, 14, 10).toNonIndexed(),
  cool: new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return new THREE.Vector2(0.78 + 0.32 * Math.pow(2 * t - 1.15, 2), t); }), 18).toNonIndexed(),
  cone: new THREE.ConeGeometry(1, 1, 8).toNonIndexed(),
  dome: new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2).toNonIndexed(),
  ico: new THREE.IcosahedronGeometry(1, 0).toNonIndexed(),
  hull: prismX([[-0.5, -0.5], [0.36, -0.5], [0.5, -0.12], [0.5, 0.0], [0.18, 0.5], [-0.44, 0.5], [-0.5, 0.3]]),
  // concrete foundation seen from above: a round centre (R 1) with three pointed arms at 120° (width 1.55, straight 0.9 + tip 0.9), one piece
  trefoil: prismY((() => { const pts = [], w = 0.775, x0 = Math.sqrt(1 - w * w), a0 = Math.atan2(w, x0);
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3, ca = Math.cos(a), sa = Math.sin(a), P = (x, y) => pts.push([x * ca - y * sa, x * sa + y * ca]);
      P(x0, -w); P(1.9, -w); P(2.8, 0); P(1.9, w); P(x0, w);
      for (let k = 1; k < 6; k++) { const t = a + a0 + (TAU / 3 - 2 * a0) * k / 6; pts.push([Math.cos(t), Math.sin(t)]); } }
    return pts; })()),
  get trefoilB() { const g = this.trefoil.clone(), a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) > 0.5) { a.setX(i, a.getX(i) * 0.6); a.setZ(i, a.getZ(i) * 0.6); } g.computeVertexNormals(); Object.defineProperty(this, 'trefoilB', { value: g }); return g; },   // trefoil with sloped sides (top 60 % of the base)
  wedge: prismY([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.18], [0.24, 0.5], [-0.24, 0.5], [-0.5, 0.18]]),
};
// side profile (z forward, y up) extruded across x, centred, size 1
function prismX(pts) { const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); const g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -0.5); g.rotateY(-Math.PI / 2); const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; }
// top outline (x right, y = forward) extruded upward, height 0..1
function prismY(pts) { const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); const g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }); g.rotateX(Math.PI / 2); g.translate(0, 1, 0); const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; }
class Builder {
  constructor() { this.parts = []; }
  add(geo, sx, sy, sz, x, y, z, color, rx = 0, ry = 0, rz = 0) { if (this.mute) return this; this.parts.push({ geo, sx, sy, sz, x, y, z, color, rx, ry, rz }); return this; }
  box(w, h, d, x, y, z, c, rx, ry, rz) { return this.add(G.box, w, h, d, x, y, z, c, rx, ry, rz); }
  // yellow/black warning band on a face: ax 'z' = band faces ±z (runs along x), ax 'x' = faces ±x (runs along z)
  hazard(len, h, x, y, z, ax, sgn) { const n = Math.max(2, Math.round(len / (h * 1.1))), st = len / n, t = 0.025;
    if (ax === 'z') { this.box(len, h, t, x, y, z, 0xe0b020); for (let i = 0; i < n; i++) this.box(st * 0.42, h * 1.15, t * 1.6, x - len / 2 + (i + 0.5) * st, y, z + sgn * 0.008, 0x161616, 0, 0, 0.62); }
    else { this.box(t, h, len, x, y, z, 0xe0b020); for (let i = 0; i < n; i++) this.box(t * 1.6, h * 1.15, st * 0.42, x + sgn * 0.008, y, z - len / 2 + (i + 0.5) * st, 0x161616, 0.62, 0, 0); }
    return this; }
  // woodland camouflage patches on the faces of a box (box rotated rx about X)
  camo(w, h, d, x, y, z, rx = 0, n = 7) { const C = [0x8fa284, 0xcdbf92, 0x4f5f3c, 0x5a4a30], c = Math.cos(rx), s = Math.sin(rx);
    const put = (ox, oy, oz, sx, sy, sz, i) => this.add(G.sph, sx, sy, sz, x + ox, y + oy * c - oz * s, z + oy * s + oz * c, C[i % 4], rx, 0, 0);
    for (let i = 0; i < n; i++) { const u = ((i * 0.618) % 1) - 0.5, v = ((i * 0.382 + 0.2) % 1) - 0.5;
      put(u * w * 0.8, h / 2, v * d * 0.85, w * 0.22, 0.02, d * 0.16, i);
      put((i % 2 ? 1 : -1) * w / 2, u * h * 0.6, v * d * 0.85, 0.02, h * 0.22, d * 0.17, i + 1); }
    return this; }
  cyl(r, h, x, y, z, c, rx, ry, rz) { return this.add(G.cyl10, r, h, r, x, y, z, c, rx, ry, rz); }
  build() {
    let n = 0; for (const p of this.parts) n += p.geo.attributes.position.count;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), nor = new Float32Array(n * 3); const nm = new THREE.Matrix3(), nv = new THREE.Vector3();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
    let o = 0;
    for (const p of this.parts) {
      q.setFromEuler(e.set(p.rx || 0, p.ry || 0, p.rz || 0));
      m.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.sx, p.sy, p.sz));
      const a = p.geo.attributes.position, na = p.geo.attributes.normal, c = C(p.color); nm.getNormalMatrix(m);
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(m);
        pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z; nv.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); nor[o * 3] = nv.x; nor[o * 3 + 1] = nv.y; nor[o * 3 + 2] = nv.z;
        col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b; o++;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uv = new Float32Array(n * 2); const uvs = this.uvScale || 0.5;
    for (let i = 0; i < n; i += 3) {
      const ax = pos[i * 3], ay = pos[i * 3 + 1], az = pos[i * 3 + 2];
      const ux = pos[i * 3 + 3] - ax, uy = pos[i * 3 + 4] - ay, uz = pos[i * 3 + 5] - az, vx = pos[i * 3 + 6] - ax, vy = pos[i * 3 + 7] - ay, vz = pos[i * 3 + 8] - az;
      const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
      for (let k = 0; k < 3; k++) { const j = i + k, x = pos[j * 3], y = pos[j * 3 + 1], z = pos[j * 3 + 2];
        if (ny >= nx && ny >= nz) { uv[j * 2] = x * uvs; uv[j * 2 + 1] = z * uvs; } else if (nx >= nz) { uv[j * 2] = z * uvs; uv[j * 2 + 1] = y * uvs; } else { uv[j * 2] = x * uvs; uv[j * 2 + 1] = y * uvs; } }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.computeBoundingSphere();
    return g;
  }
}

// ---- terrain
let terrainMesh;
// detail texture for the ground: R = grass, G = sand/snow, B = rock (tileable, generated in code)
const terrainTex = (() => {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d');
  const chan = draw => { const cv = document.createElement('canvas'); cv.width = cv.height = n; const x = cv.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, n, n); draw(x); return x.getImageData(0, 0, n, n).data; };
  const wrap = (x, f) => { for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) f(ox, oy); };
  const R = Math.random;
  const grass = chan(x => {
    for (let i = 0; i < 260; i++) { const cx = R() * n, cy = R() * n, r = 10 + R() * 40, v = R() < 0.5 ? 60 : 200; wrap(x, (ox, oy) => { const gr = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r); gr.addColorStop(0, `rgba(${v},${v},${v},.18)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); x.fillStyle = gr; x.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2); }); }
    x.lineCap = 'round';
    for (let i = 0; i < 5200; i++) { const cx = R() * n, cy = R() * n, l = 3 + R() * 7, a = -Math.PI / 2 + (R() - 0.5) * 1.2, v = R() < 0.55 ? 40 + R() * 50 : 170 + R() * 80;
      x.strokeStyle = `rgba(${v},${v},${v},${0.35 + R() * 0.4})`; x.lineWidth = 0.8 + R() * 1.2; wrap(x, (ox, oy) => { x.beginPath(); x.moveTo(cx + ox, cy + oy); x.lineTo(cx + ox + Math.cos(a) * l, cy + oy + Math.sin(a) * l); x.stroke(); }); }
  });
  const sand = chan(x => {
    for (let y = 0; y < n; y += 1) { const v = 128 + Math.sin((y + Math.sin(y * 0.05) * 6) / n * TAU * 22) * 26; x.fillStyle = `rgba(${v},${v},${v},.55)`; x.fillRect(0, y, n, 1); }
    for (let i = 0; i < 2200; i++) { const cx = R() * n, cy = R() * n, r = 0.6 + R() * 2.2, v = R() < 0.6 ? 70 : 220; x.fillStyle = `rgba(${v},${v},${v},${0.3 + R() * 0.5})`; wrap(x, (ox, oy) => { x.beginPath(); x.arc(cx + ox, cy + oy, r, 0, TAU); x.fill(); }); }
  });
  const rock = chan(x => {
    for (let i = 0; i < 90; i++) { const cx = R() * n, cy = R() * n, r = 20 + R() * 60, v = R() < 0.5 ? 80 : 180; wrap(x, (ox, oy) => { const gr = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r); gr.addColorStop(0, `rgba(${v},${v},${v},.35)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); x.fillStyle = gr; x.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2); }); }
    for (let i = 0; i < 70; i++) { let px = R() * n, py = R() * n, a = R() * TAU; x.strokeStyle = `rgba(30,30,30,${0.4 + R() * 0.4})`; x.lineWidth = 0.8 + R() * 1.6; const pts = [[px, py]];
      for (let k = 0; k < 14; k++) { a += (R() - 0.5) * 1.1; px += Math.cos(a) * 7; py += Math.sin(a) * 7; pts.push([px, py]); }
      wrap(x, (ox, oy) => { x.beginPath(); pts.forEach(([u, v], k) => k ? x.lineTo(u + ox, v + oy) : x.moveTo(u + ox, v + oy)); x.stroke(); }); }
    for (let i = 0; i < 1500; i++) { const v = R() < 0.5 ? 60 : 210; x.fillStyle = `rgba(${v},${v},${v},.35)`; x.fillRect(R() * n, R() * n, 1 + R() * 2, 1 + R() * 2); }
  });
  const img = g.createImageData(n, n); for (let i = 0; i < n * n * 4; i += 4) { img.data[i] = grass[i]; img.data[i + 1] = sand[i]; img.data[i + 2] = rock[i]; img.data[i + 3] = 255; } g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
})();
function terrainMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: terrainTex });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 bio;\nvarying vec4 vBio;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBio = bio;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vBio;\nfloat th(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }').replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec3 d1 = texture2D(map, vMapUv * 0.42).rgb, d2 = texture2D(map, vMapUv * 0.11 + vec2(0.31, 0.17)).rgb, d3 = texture2D(map, vMapUv * 1.3).rgb;
  vec3 dd = d1 * 0.5 + d2 * 0.3 + d3 * 0.2;
  float ws = vBio.x + vBio.y + vBio.z + 0.0001;
  float det = (dd.r * vBio.x + dd.g * vBio.y + dd.b * vBio.z) / ws;
  det = clamp((det - 0.5) * 2.6 + 0.5, 0.0, 1.0);
  diffuseColor.rgb *= mix(1.0, 0.58 + det * 0.84, clamp(ws, 0.0, 1.0));
  // concrete plates (2 m) with seams in base areas
  vec2 q = vMapUv * 2.5; vec2 f = fract(q); float seam = smoothstep(0.0, 0.035, f.x) * smoothstep(1.0, 0.965, f.x) * smoothstep(0.0, 0.035, f.y) * smoothstep(1.0, 0.965, f.y);
  float plate = (0.9 + th(floor(q)) * 0.16) * mix(0.62, 1.0, seam) * (0.85 + d3.b * 0.3);
  diffuseColor.rgb *= mix(1.0, plate, vBio.w);
#endif`);
  };
  return m;
}
function buildTerrain() {
  const SEG = TSEG;
  const g = new THREE.PlaneGeometry(MAP, MAP, SEG, SEG); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals(); const nrm = g.attributes.normal;
  const cols = new Float32Array(pos.count * 3), bio = new Float32Array(pos.count * 4), uv = new Float32Array(pos.count * 2); const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const cx = pos.getX(i), cy = pos.getY(i), cz = pos.getZ(i); const slope = 1 - Math.abs(nrm.getY(i));
    const bw = biomeW(cx, cz); const nz = fbm(cx * 0.07 + 300, cz * 0.07); const t1 = smooth(clamp((nz - 0.4) / 0.25, 0, 1));
    const grass = [lerp(0.33, 0.45, t1), lerp(0.50, 0.40, t1), lerp(0.20, 0.22, t1)];
    const sand = [lerp(0.88, 0.80, t1), lerp(0.73, 0.62, t1), lerp(0.46, 0.38, t1)];
    const snow = [lerp(0.93, 0.80, t1 * 0.5), lerp(0.95, 0.85, t1 * 0.5), lerp(0.99, 0.92, t1 * 0.5)];
    const rock = [lerp(0.50, 0.42, t1), lerp(0.46, 0.39, t1), lerp(0.42, 0.36, t1)];
    let r = grass[0] * bw.green + sand[0] * bw.sand + snow[0] * bw.snow + rock[0] * bw.mtn;
    let gg = grass[1] * bw.green + sand[1] * bw.sand + snow[1] * bw.snow + rock[1] * bw.mtn;
    let bb = grass[2] * bw.green + sand[2] * bw.sand + snow[2] * bw.snow + rock[2] * bw.mtn;
    let wg = bw.green, wsd = bw.sand + bw.snow * 0.8, wr = bw.mtn, wc = 0;
    if (slope > 0.2) { const t = clamp((slope - 0.2) / 0.25, 0, 1) * (1 - bw.sand * 0.7); r = lerp(r, 0.40, t); gg = lerp(gg, 0.37, t); bb = lerp(bb, 0.35, t); wr = lerp(wr, 1, t); wg *= 1 - t; wsd *= 1 - t; }
    if (cy > 16) { const t = clamp((cy - 16) / 5, 0, 1) * clamp(1 - slope * 1.5, 0.3, 1); r = lerp(r, 0.95, t); gg = lerp(gg, 0.96, t); bb = lerp(bb, 0.99, t); wsd = lerp(wsd, 0.4, t); wg *= 1 - t; wr *= 1 - t * 0.7; }
    const sc2 = fbm(cx * 0.05 - 200, cz * 0.05 + 100); if (sc2 > 0.7) { const t = clamp((sc2 - 0.7) / 0.08, 0, 1) * 0.6; r = lerp(r, 0.24, t); gg = lerp(gg, 0.21, t); bb = lerp(bb, 0.19, t); wr = lerp(wr, 1, t); }
    // dirt patches and tracks break up big uniform areas
    const dn = fbm(cx * 0.16 + 50, cz * 0.16 - 70); if (dn > 0.62 && bw.green > 0.3) { const t = clamp((dn - 0.62) / 0.1, 0, 1) * 0.55 * bw.green; r = lerp(r, 0.47, t); gg = lerp(gg, 0.40, t); bb = lerp(bb, 0.28, t); wsd = lerp(wsd, 1, t); wg *= 1 - t * 0.6; }
    for (const B of FLAT) { const d = Math.hypot(cx - B.x, cz - B.z); const pr = B.r - 4; if (d < pr + 1.5) { const t = clamp((pr - d) / 4 + 0.35, 0, 1); r = lerp(r, 0.53, t); gg = lerp(gg, 0.52, t); bb = lerp(bb, 0.49, t); wc = Math.max(wc, t); wg *= 1 - t; wsd *= 1 - t; wr *= 1 - t; } }
    for (const w of WELLS) { const d = Math.hypot(cx - w.x, cz - w.z); if (d < 2.6) { r = 0.08; gg = 0.07; bb = 0.06; } else if (d < 4) { r *= 0.6; gg *= 0.55; bb *= 0.5; } }
    const conc = (heightAt(cx + 4, cz) + heightAt(cx - 4, cz) + heightAt(cx, cz + 4) + heightAt(cx, cz - 4)) / 4 - cy;
    const v = (0.94 + (fbm(cx * 0.4, cz * 0.4) - 0.5) * 0.16) * clamp(1 - conc * 0.05, 0.72, 1.12); c.setRGB(r * v, gg * v, bb * v, THREE.SRGBColorSpace);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    bio[i * 4] = wg; bio[i * 4 + 1] = wsd; bio[i * 4 + 2] = wr; bio[i * 4 + 3] = wc;
    uv[i * 2] = cx / 5; uv[i * 2 + 1] = cz / 5;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.setAttribute('bio', new THREE.BufferAttribute(bio, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  terrainMesh = new THREE.Mesh(g, terrainMaterial());
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);
}

// ---- decor
const OBST = []; const OB = new Map(); const OBC = 16;
function obKey(i, j) { return i * 1000 + j; }
function indexObst() { OB.clear(); for (const o of OBST) { const i0 = Math.floor((o.x - o.r) / OBC), i1 = Math.floor((o.x + o.r) / OBC), j0 = Math.floor((o.z - o.r) / OBC), j1 = Math.floor((o.z + o.r) / OBC); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = obKey(i, j); if (!OB.has(k)) OB.set(k, []); OB.get(k).push(o); } } }
const _ob = []; function obstNear(x, z) { _ob.length = 0; const ci = Math.floor(x / OBC), cj = Math.floor(z / OBC); for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { const a = OB.get(obKey(i, j)); if (a) for (const o of a) if (_ob.indexOf(o) < 0) _ob.push(o); } return _ob; }
// map decoration (rocks, trees, grass) is placed from the map's seed: every phone gets the same obstacles, so units path the same way everywhere
let DRS = 1; const DR = () => { DRS = (DRS + 0x6D2B79F5) | 0; let t = Math.imul(DRS ^ (DRS >>> 15), 1 | DRS); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const drand = (x, y) => x + DR() * (y - x);
const dpick = a => a[(DR() * a.length) | 0];
function buildDecor() { DRS = SEED ^ 0x5eed1;
  const B = new Builder();
  const ok = (x, z, m) => { if (Math.abs(x) > EDGE - 2 || Math.abs(z) > EDGE - 2) return false; if (onRoad(x, z, 4 + Math.max(0, m))) return false; for (const b of FLAT) if (Math.hypot(x - b.x, z - b.z) < b.r + 6 + m) return false; for (const w of WELLS) if (Math.hypot(x - w.x, z - w.z) < 8 + m) return false; return true; };
  // impassable mountain peaks
  for (let z = -EDGE; z <= EDGE; z += 5) for (let x = -EDGE; x <= EDGE; x += 5) { if (heightAt(x, z) - bermH(x, z) - hillsH(x, z) > 15 && ok(x, z, -6)) OBST.push({ x, z, r: 3.4, mtn: true }); }
  let tries = 0, clusters = 0;
  while (clusters < Math.round(34 * Math.min(SC * SC, 9)) && tries < 900 * Math.min(SC * SC, 9)) {
    tries++; const cx = drand(-EDGE, EDGE), cz = drand(-EDGE, EDGE); if (!ok(cx, cz, 6)) continue;
    clusters++; const n = 3 + (DR() * 5 | 0);
    for (let i = 0; i < n; i++) {
      const x = cx + drand(-8, 8), z = cz + drand(-8, 8); if (!ok(x, z, 2)) continue;
      const w = drand(2.5, 6), d = drand(2.5, 6), h = drand(1.5, 9), ry = drand(0, 3); const y = heightAt(x, z);
      const col = dpick([0x7a766e, 0x6b665e, 0x878074, 0x5f5a53]);
      B.box(w, h, d, x, y + h / 2 - 0.6, z, col, drand(-0.05, 0.05), ry, drand(-0.05, 0.05));
      if (h > 3) { B.box(w * 1.02, 0.45, d * 0.25, x, y + h * 0.55, z, 0x24211e, 0, ry, 0); B.box(w * 0.25, 0.45, d * 1.02, x, y + h * 0.55, z, 0x24211e, 0, ry, 0); }
      if (DR() < 0.6) B.box(w * drand(0.3, 0.7), drand(0.5, 2), d * drand(0.3, 0.7), x + drand(-0.5, 0.5), y + h - 0.2, z + drand(-0.5, 0.5), col, drand(-0.4, 0.4), ry, drand(-0.4, 0.4));
      OBST.push({ x, z, r: Math.max(w, d) * 0.6 });
      for (let k = 0; k < 4; k++) { const rx = x + drand(-4, 4), rz = z + drand(-4, 4); B.add(G.ico, drand(0.3, 0.9), drand(0.2, 0.5), drand(0.3, 0.9), rx, heightAt(rx, rz) + 0.1, rz, col, drand(0, 3), drand(0, 3), 0); }
    }
  }
  // dense forest on the hills that hide the player's base
  for (let i = 0; i < 4000; i++) { const a = DR() * TAU, d = drand(BERM.r0 + 3, BERM.r1 - 3); const x = BERM.x + Math.sin(a) * d, z = BERM.z + Math.cos(a) * d;
    if (bermW(x, z) < 0.25 || Math.abs(x) > EDGE - 2 || Math.abs(z) > EDGE - 2 || exitW(x, z) > 0.05 || onRoad(x, z, 3) || WELLS.some(w => Math.hypot(x - w.x, z - w.z) < 8)) continue;
    const y = heightAt(x, z); const bw = biomeW(x, z);
    if (bw.snow > 0.5) { const h = drand(5, 8.5); B.add(G.cone, 0.3, h * 0.5, 0.3, x, y + h * 0.25, z, 0x3b2a1e); for (let k = 0; k < 4; k++) { const sk = (1 - k * 0.22) * h * 0.27; B.add(G.cone, sk, h * 0.3, sk, x, y + h * (0.3 + k * 0.18), z, [0x1f3b2c, 0x24432f, 0x1a3427][k % 3], 0, k * 0.7, 0); } }
    else { const h = drand(4, 7); const pal = dpick([[0x3f6b2a, 0x4d7a30, 0x5f8a36], [0x36602a, 0x447030, 0x527d34], [0x2f5a26, 0x3d6a2c, 0x4a7530]]);
      B.add(G.cone, 0.28, h * 0.75, 0.28, x, y + h * 0.37, z, 0x4a3524); B.add(G.ico, h * 0.4, h * 0.34, h * 0.4, x, y + h * 0.72, z, pal[0], drand(0, 3), drand(0, 3), 0);
      for (let k = 0; k < 3; k++) { const b = k / 3 * TAU + drand(0, 1); B.add(G.ico, h * 0.26, h * 0.22, h * 0.26, x + Math.sin(b) * h * 0.28, y + h * drand(0.7, 0.9), z + Math.cos(b) * h * 0.28, pal[1 + (k % 2)], drand(0, 3), drand(0, 3), 0); } }
  }
  // vegetation by biome
  for (let i = 0; i < 1400 * Math.min(SC * SC, 2.6); i++) {
    const x = drand(-EDGE, EDGE), z = drand(-EDGE, EDGE); if (!ok(x, z, -10)) continue; const y = heightAt(x, z); if (y > 15) continue;
    const w = biomeW(x, z); const roll = DR();
    if (roll < w.snow) { // snowy pine
      if (fbm(x * 0.05, z * 0.05 + 40) < 0.45) continue; const h = drand(3.5, 7); const tl = drand(-0.05, 0.05);
      B.add(G.cone, 0.28, h * 0.5, 0.28, x, y + h * 0.25, z, 0x3b2a1e);
      const greens = [0x1f3b2c, 0x24432f, 0x1a3427];
      for (let k = 0; k < 4; k++) { const s = (1 - k * 0.22) * h * 0.27; const yy = y + h * (0.3 + k * 0.18); B.add(G.cone, s, h * 0.3, s, x, yy, z, greens[k % 3], tl, k * 0.7, tl); B.add(G.cone, s * 0.8, h * 0.1, s * 0.8, x, yy + h * 0.1, z, 0xeef3f8, tl, k * 0.7 + 0.3, tl); }
      B.add(G.cone, h * 0.06, h * 0.12, h * 0.06, x, y + h * 0.98, z, 0xf4f8fc);
    } else if (roll < w.snow + w.green) { // leafy tree / bush
      if (fbm(x * 0.05, z * 0.05 + 40) < 0.42) continue; const h = drand(2.6, 5);
      const pal = dpick([[0x3f6b2a, 0x4d7a30, 0x5f8a36], [0x36602a, 0x447030, 0x527d34], [0x557a2c, 0x6a8f34, 0x7a9a3a]]);
      B.add(G.cone, 0.24, h * 0.75, 0.24, x, y + h * 0.37, z, 0x4a3524);
      B.add(G.cyl6, 0.07, h * 0.35, 0.07, x + 0.25, y + h * 0.55, z, 0x4a3524, 0, 0, -0.7);
      B.add(G.cyl6, 0.07, h * 0.3, 0.07, x - 0.2, y + h * 0.5, z + 0.15, 0x4a3524, 0.4, 0, 0.7);
      B.add(G.ico, h * 0.36, h * 0.3, h * 0.36, x, y + h * 0.72, z, pal[0], drand(0, 3), drand(0, 3), 0);
      for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + drand(0, 1); B.add(G.ico, h * 0.24, h * 0.21, h * 0.24, x + Math.sin(a) * h * 0.26, y + h * drand(0.72, 0.9), z + Math.cos(a) * h * 0.26, pal[1 + (k % 2)], drand(0, 3), drand(0, 3), 0); }
      B.add(G.ico, h * 0.2, h * 0.18, h * 0.2, x, y + h * 1.0, z, pal[2], 1, 2, 0);
      if (DR() < 0.4) for (let k = 0; k < 3; k++) B.add(G.ico, 0.35, 0.25, 0.35, x + drand(-1.4, 1.4), y + 0.2, z + drand(-1.4, 1.4), pal[0], drand(0, 3), 0, 0);
    } else if (roll < w.snow + w.green + w.sand) { // cactus / dry palm
      if (DR() < 0.6) continue;
      if (DR() < 0.6) { const h = drand(1.5, 3); B.add(G.cyl6, 0.22, h, 0.22, x, y + h / 2, z, 0x4f7a3a); B.add(G.cyl6, 0.13, h * 0.4, 0.13, x + 0.35, y + h * 0.55, z, 0x4f7a3a); B.add(G.cyl6, 0.13, 0.4, 0.13, x + 0.2, y + h * 0.38, z, 0x4f7a3a, 0, 0, Math.PI / 2); }
      else { const h = drand(4, 6); B.add(G.cyl6, 0.18, h, 0.18, x, y + h / 2, z, 0x6e5838, 0.1, 0, 0.08); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; B.box(0.15, 0.08, 2, x + Math.sin(a) * 0.9, y + h - 0.3, z + Math.cos(a) * 0.9, 0x5f7a32, 0, a, 0); } }
    } else { // dead tree on rock land
      if (DR() < 0.7) continue; const h = drand(1.8, 3.4);
      B.add(G.cyl6, 0.14, h, 0.14, x, y + h / 2, z, 0x3b2e22, drand(-0.15, 0.15), 0, drand(-0.15, 0.15));
      B.add(G.cyl6, 0.07, h * 0.5, 0.07, x + 0.3, y + h * 0.75, z, 0x3b2e22, 0, 0, -0.8);
    }
  }
  for (let i = 0; i < 320 * Math.min(SC * SC, 9); i++) {
    const x = drand(-EDGE, EDGE), z = drand(-EDGE, EDGE); if (!ok(x, z, -10)) continue; const s = drand(0.4, 2.2); const w = biomeW(x, z);
    const col = w.snow > 0.5 ? dpick([0xc8d0d8, 0x9aa4ad]) : w.sand > 0.5 ? dpick([0xb08a5a, 0x9c7a50]) : dpick([0x7b6f5f, 0x6a6052, 0x8a7d6a]);
    B.add(G.ico, s * drand(0.8, 1.3), s * drand(0.5, 0.9), s * drand(0.8, 1.3), x, heightAt(x, z) + s * 0.2, z, col, drand(0, 3), drand(0, 3), drand(0, 3));
    if (s > 1.4) OBST.push({ x, z, r: s });
  }
  // wells: small rock ring
  for (const w of WELLS) for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; const x = w.x + Math.cos(a) * 3.3, z = w.z + Math.sin(a) * 3.3; B.add(G.ico, 0.5, 0.35, 0.5, x, heightAt(x, z), z, 0x3b342b, a, a, 0); }
  B.uvScale = 0.35; const m = new THREE.Mesh(B.build(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, map: groundTex })); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  indexObst();
  buildGroundCover();
}
function buildGroundCover() { DRS = SEED ^ 0x9a55;
  const tuft = new THREE.ConeGeometry(0.12, 0.9, 3); tuft.translate(0, 0.45, 0);
  const blob = new THREE.IcosahedronGeometry(0.28, 0);
  const flower = new THREE.SphereGeometry(0.12, 5, 4); flower.translate(0, 0.55, 0);
  const mat = new THREE.MeshLambertMaterial();
  const GK = Math.min(SC * SC, 2.2), N = Math.round(9000 * GK), NB = Math.round(2500 * GK), NF = Math.round(1600 * GK);
  const grass = new THREE.InstancedMesh(tuft, mat, N), blobs = new THREE.InstancedMesh(blob, mat, NB), flowers = new THREE.InstancedMesh(flower, new THREE.MeshBasicMaterial(), NF);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), col = new THREE.Color();
  const near = (x, z) => { for (const f of FLAT) if (Math.hypot(x - f.x, z - f.z) < f.r - 3) return true; for (const w of WELLS) if (Math.hypot(x - w.x, z - w.z) < 4.5) return true; return false; };
  let gi = 0, bi = 0, fi = 0;
  for (let tries = 0; tries < 60000 * GK && (gi < N || bi < NB); tries++) {
    const x = drand(-EDGE, EDGE), z = drand(-EDGE, EDGE); if (near(x, z)) continue; const y = heightAt(x, z); if (y > 15) continue;
    const w = biomeW(x, z); const r = DR();
    if (r < w.green && gi < N) {
      if (fbm(x * 0.09 + 11, z * 0.09) < 0.4) continue;
      for (let k = 0; k < 3 && gi < N; k++) { const xx = x + drand(-0.5, 0.5), zz = z + drand(-0.5, 0.5); e.set(drand(-0.25, 0.25), drand(0, 6), drand(-0.25, 0.25)); q.setFromEuler(e); const s2 = drand(0.6, 1.4); sc.set(s2, s2 * drand(0.7, 1.3), s2); ps.set(xx, heightAt(xx, zz) - 0.05, zz); m.compose(ps, q, sc); grass.setMatrixAt(gi, m); col.setHSL(drand(0.22, 0.3), drand(0.45, 0.65), drand(0.22, 0.36)); grass.setColorAt(gi++, col); }
      if (fi < NF && DR() < 0.18) { ps.set(x, y, z); sc.set(1, 1, 1); q.identity(); m.compose(ps, q, sc); flowers.setMatrixAt(fi, m); flowers.setColorAt(fi++, C(dpick([0xffe24a, 0xff5a5a, 0xffffff, 0xb07aff, 0xff9a3a]))); }
    } else if (bi < NB) {
      let c2; if (w.snow > 0.5) c2 = dpick([0xf2f6fa, 0xdfe7ef]); else if (w.sand > 0.5) c2 = dpick([0x8a7a4a, 0x9a8650, 0x6f6a3a]); else if (w.mtn > 0.5) c2 = dpick([0x7a7166, 0x6a635a]); else c2 = dpick([0x5a6a32, 0x6e6a3c]);
      if (w.green > 0.5) continue;
      e.set(drand(0, 3), drand(0, 6), drand(0, 3)); q.setFromEuler(e); const s2 = drand(0.5, 1.6); sc.set(s2, s2 * drand(0.4, 0.8), s2); ps.set(x, y + 0.05, z); m.compose(ps, q, sc); blobs.setMatrixAt(bi, m); blobs.setColorAt(bi++, C(c2));
    }
  }
  grass.count = gi; blobs.count = bi; flowers.count = fi;
  for (const im of [grass, blobs, flowers]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.receiveShadow = true; scene.add(im); }
}

// ================= DEFINITIONS =================
const TEAMC = [
  { body: 0x71804e, dark: 0x3d432f, acc: 0x3f9fe0, mini: '#5fc0ff', name: 'Tu' },
  { body: 0x7e5544, dark: 0x3d2a23, acc: 0xe0402a, mini: '#ff5a3a', name: 'Inamic' },
  { body: 0x4e6a8a, dark: 0x27364a, acc: 0xffc832, mini: '#ffd23a', name: 'Aliat (albastru-galben)' }, // co-op guest commanders
  { body: 0x8a7348, dark: 0x463a24, acc: 0x30e0b0, mini: '#30e0b0', name: 'Aliat (nisip-turcoaz)' },
  { body: 0x5c5f66, dark: 0x2c2e33, acc: 0xc068ff, mini: '#c068ff', name: 'Aliat (gri-violet)' },
  { body: 0x6e6a4a, dark: 0x37352a, acc: 0xff8c1a, mini: '#ff9a30', name: 'Aliat (kaki-portocaliu)' },
  { body: 0x52485e, dark: 0x29232f, acc: 0xff5ab4, mini: '#ff6ac0', name: 'Aliat (mov-roz)' },
  { body: 0x8c8c86, dark: 0x45453f, acc: 0xf4f4f0, mini: '#f4f4f0', name: 'Aliat (gri-alb)' },
  { body: 0x3e5a3e, dark: 0x1f2d1f, acc: 0xa8ff3a, mini: '#b0ff50', name: 'Aliat (verde-lime)' },
  { body: 0x2e3e5e, dark: 0x171f2f, acc: 0x4a8cff, mini: '#5a9aff', name: 'Aliat (bleumarin)' },
  { body: 0x6a5a48, dark: 0x352d24, acc: 0xb0d8f0, mini: '#b8e0f8', name: 'Aliat (maro-argintiu)' },
  { body: 0x8e949b, dark: 0x3c4046, acc: 0xf0b44a, mini: '#c8ccd0', name: 'Iconițe (oțel)' },   // only for the research pictures
  { body: 0x9c3528, dark: 0x4a1812, acc: 0xf0b44a, mini: '#e06050', name: 'Iconițe (roșu avansat)' },
  { body: 0x66704a, dark: 0x30361f, acc: 0xd8c070, mini: '#8a9a60', name: 'Iconițe (oliv)' },
  { body: 0x2e3135, dark: 0x16171a, acc: 0xe0b040, mini: '#505458', name: 'Iconițe (negru-auriu)' },
];
const ICON_PAL = TEAMC.length - 4, ICON_RED = TEAMC.length - 3, ICON_OLV = TEAMC.length - 2, ICON_BLK = TEAMC.length - 1;
if (window.__palOverride) { const o = window.__palOverride; TEAMC[0].body = o.body; TEAMC[0].dark = o.dark; TEAMC[0].acc = o.acc; }   // test hook for colour previews
const CH = {
  scout: { name: 'Cercetaș', hp: 80, cost: 25, spd: 1.25, size: 0.8, hue: 0xb8a868 },
  light: { name: 'Ușor', hp: 110, cost: 35, spd: 1, size: 0.9 },
  medium: { name: 'Mediu', hp: 210, cost: 65, spd: 0.88, size: 1.1 },
  assault: { name: 'Asalt', hp: 290, cost: 90, spd: 0.84, size: 1.2, hue: 0x3a4a2a },
  heavy: { name: 'Greu', hp: 360, cost: 105, spd: 0.74, size: 1.3 },
  titan: { name: 'Titan', hp: 560, cost: 170, spd: 0.6, size: 1.55, hue: 0x50565e },
  nova: { name: 'Nova', hp: 420, cost: 150, spd: 0.95, size: 1.25, gold: true },
  drone: { name: 'Dronă', hp: 70, cost: 30, spd: 1.25, size: 0.85, only: 'rotor' },
  cyborg: { name: 'Cyborg', hp: 150, cost: 35, spd: 1, size: 0.62, only: 'legs' },
  hcyborg: { name: 'Cyborg greu', hp: 270, cost: 65, spd: 0.85, size: 0.74, only: 'legs' },
  stealth: { name: 'Stealth', hp: 230, cost: 95, spd: 0.95, size: 1.15, hue: 0x2e3236, cam: 1 },
  heli: { name: 'Elicopter', hp: 190, cost: 70, spd: 1.1, size: 1.0, only: 'rotor' },
};
const PR = {
  wheels: { name: 'Roți', hp: 1, spd: 1, cost: 10 },
  tracks: { name: 'Șenile', hp: 1.35, spd: 0.78, cost: 30 },
  halftrack: { name: 'Semi-șenile', hp: 1.18, spd: 0.9, cost: 20 },
  hover: { name: 'Hover', hp: 0.85, spd: 1.5, cost: 25 },
  legs: { name: 'Picioare', hp: 1, spd: 0.62, cost: 0 },
  rotor: { name: 'Rotoare', hp: 0.8, spd: 1.55, cost: 20, air: 'rotor' },
  vtol: { name: 'Reactor VTOL', hp: 0.8, spd: 2.4, cost: 70, air: 'vtol' },
  spider: { name: 'Păianjen', hp: 1.25, spd: 0.8, cost: 40 },
  amph: { name: 'Amfibiu', hp: 1.1, spd: 1.1, cost: 35, look: 'hover' },
  ltracks: { name: 'Șenile ușoare', hp: 1.2, spd: 0.95, cost: 25, look: 'tracks' },
};
const WP = {
  mg: { name: 'Mitralieră', dmg: 7, rof: 0.22, range: 12, cost: 20, kind: 'mg' },
  cannon: { name: 'Tun', dmg: 42, rof: 1.7, range: 14, cost: 45, kind: 'shell' },
  mortar: { name: 'Mortier', dmg: 38, rof: 3.4, range: 26, cost: 70, kind: 'mortar', splash: 3.6, art: 'mortar' },
  imortar: { name: 'Mortier incendiar', dmg: 22, rof: 3.6, range: 25, cost: 90, kind: 'mortar', splash: 3.2, fire: 14, art: 'mortar' },
  empmortar: { name: 'Mortier IEM', dmg: 10, rof: 4, range: 24, cost: 110, kind: 'mortar', splash: 4.2, emp: 3, art: 'mortar' },
  salvo: { name: 'Lansator salve', dmg: 16, rof: 5, range: 32, cost: 100, kind: 'salvo', splash: 2.6, n: 6, art: 'salvo' },
  howitzer: { name: 'Obuzier', dmg: 70, rof: 5.5, range: 40, cost: 140, kind: 'mortar', splash: 4.6, art: 'how' },
  ihowitzer: { name: 'Obuzier incendiar', dmg: 45, rof: 6, range: 38, cost: 160, kind: 'mortar', splash: 4.6, fire: 20, art: 'how' },
  chowitzer: { name: 'Obuzier cu azot lichid', dmg: 40, rof: 6.5, range: 38, cost: 170, kind: 'mortar', splash: 5, freeze: 60, art: 'how' },
  rhowitzer: { name: 'Obuzier rapid', dmg: 55, rof: 2.6, range: 38, cost: 190, kind: 'mortar', splash: 4.2, art: 'how' },
  ahowitzer: { name: 'Obuzier cu antimaterie', dmg: 160, rof: 14, range: 44, cost: 420, kind: 'mortar', splash: 6, vortex: 20, art: 'how' },
  hhowitzer: { name: 'Obuzier greu', dmg: 140, rof: 8, range: 50, cost: 240, kind: 'mortar', splash: 6.5, art: 'how', big: 1 },
  plasma: { name: 'Lansator plasmă', dmg: 90, rof: 6, range: 36, cost: 260, kind: 'mortar', splash: 6, fire: 25, plasma: 1, art: 'plasma' },
  ballistic: { name: 'Rachetă balistică', dmg: 220, rof: 12, range: 60, cost: 320, kind: 'salvo', splash: 7.5, n: 1, big: 1, art: 'salvo' },
  rbattery: { name: 'Baterie Tunet', dmg: 26, rof: 9, range: 70, cost: 220, kind: 'salvo', splash: 3.4, n: 12, art: 'salvo', site: 1 },
  smissile: { name: 'Rachete Săgeată', dmg: 70, rof: 7, range: 60, cost: 260, kind: 'salvo', splash: 3.2, n: 4, art: 'salvo', site: 1 },
  omissile: { name: 'Rachetă Orizont', dmg: 380, rof: 18, range: 120, cost: 420, kind: 'salvo', splash: 9, n: 1, big: 1, art: 'salvo', site: 1 },
  icbm: { name: 'Rachetă balistică strategică', dmg: 900, rof: 40, range: 9999, kind: 'salvo', splash: 16, n: 1, big: 1, site: 1 },
  flame: { name: 'Aruncător de flăcări', dmg: 10, rof: 0.16, range: 8, cost: 50, kind: 'flame' },
  laser: { name: 'Laser', dmg: 22, rof: 0.55, range: 17, cost: 80, kind: 'laser' },
  rockets: { name: 'Rachete', dmg: 30, rof: 2.4, range: 18, cost: 60, kind: 'rocket', splash: 2.8 },
  aamg: { name: 'Mitralieră antiaeriană', dmg: 9, rof: 0.12, range: 30, cost: 40, kind: 'mg', aa: 1, fam: 'mg', needs: 'mg' },
  aacannon: { name: 'Tun antiaerian', dmg: 34, rof: 0.9, range: 38, cost: 70, kind: 'shell', aa: 1, fam: 'cannon', needs: 'cannon' },
  sam: { name: 'Rachete sol-aer', dmg: 70, rof: 2.6, range: 46, cost: 90, kind: 'rocket', splash: 1.5, aa: 1, fam: 'rockets', needs: 'rockets' },
  aalaser: { name: 'Laser antiaerian', dmg: 30, rof: 0.55, range: 42, cost: 110, kind: 'laser', aa: 1, fam: 'laser', needs: 'laser' },
  viper: { name: 'Rachete Viperă', dmg: 62, rof: 3.4, range: 22, cost: 115, kind: 'rocket', splash: 2.4, heavy: true, fam: 'rockets' },
  bomb: { name: 'Bombe aeriene', dmg: 150, rof: 0.45, range: 5, cost: 45, kind: 'bomb', splash: 4.5 },
  fbomb: { name: 'Bombe incendiare', dmg: 70, rof: 0.45, range: 5, cost: 60, kind: 'bomb', splash: 5.5, fire: 30 },
  cbomb: { name: 'Bombe criogenice', dmg: 45, rof: 0.45, range: 5, cost: 70, kind: 'bomb', splash: 6, freeze: 60 },
  abomb: { name: 'Bombă cu antimaterie', dmg: 160, rof: 0.6, range: 5, cost: 180, kind: 'bomb', splash: 6, vortex: 20 },
  hbomb: { name: 'Bombă grea', dmg: 420, rof: 0.6, range: 5, cost: 90, kind: 'bomb', splash: 6.5, big: true },
  rail: { name: 'Tun electromagnetic', dmg: 95, rof: 3.0, range: 20, cost: 150, kind: 'shell', fam: 'cannon', look: 'cannon' },
  gatling: { name: 'Mitralieră rotativă', dmg: 6, rof: 0.07, range: 12, cost: 60, kind: 'mg', fam: 'mg', look: 'mg' },
  cryo: { name: 'Tun criogenic', dmg: 14, rof: 0.5, range: 13, cost: 80, kind: 'laser', slow: 2.5, fam: 'flame', look: 'laser' },
  emp: { name: 'Tun IEM', dmg: 8, rof: 2.5, range: 16, cost: 90, kind: 'laser', stun: 2, fam: 'laser', look: 'laser' },
  sonic: { name: 'Tun sonic', dmg: 30, rof: 1.2, range: 14, cost: 95, kind: 'laser', wave: 3, fam: 'laser', look: 'laser' },
  atgm: { name: 'Rachetă antitanc', dmg: 85, rof: 3.2, range: 22, cost: 110, kind: 'rocket', splash: 1.2, fam: 'rockets', look: 'rockets' },
  frag: { name: 'Tun cu fragmentare', dmg: 34, rof: 1.9, range: 14, cost: 70, kind: 'shell', splash: 3, fam: 'cannon', look: 'cannon' },
  siege: { name: 'Tun de asediu', dmg: 160, rof: 4.5, range: 18, cost: 200, kind: 'shell', splash: 2.5, vsb: 2, fam: 'cannon', look: 'cannon' },
  sniper: { name: 'Pușcă lunetist', dmg: 48, rof: 2.6, range: 22, cost: 70, kind: 'mg', fam: 'mg', look: 'mg', only: 'legs' },
  kamikaze: { name: 'Încărcătură kamikaze', dmg: 260, rof: 1, range: 3, cost: 40, kind: 'kami', splash: 4.5, look: 'mg', only: 'rotor' },
  apc: { name: 'Transport trupe', dmg: 5, rof: 0.3, range: 11, cost: 90, kind: 'mg', fam: 'mg', look: 'mg', troops: 2 },
  aamsl: { name: 'Rachete antiaeriene', dmg: 90, rof: 2.2, range: 52, cost: 100, kind: 'rocket', aa: 1, splash: 1.5, fam: 'rockets' },
  twinmg: { name: 'Mitraliere duble', dmg: 8, rof: 0.1, range: 14, cost: 45, kind: 'mg', fam: 'mg' },
  radar: { name: 'Radar', dmg: 0, range: 0, cost: 40, kind: 'radar', aura: 24 },
  command: { name: 'Comandă', dmg: 0, range: 0, cost: 90, kind: 'radar', aura: 36, cmd: 1, look: 'radar' },
  engineer: { name: 'Inginer', dmg: 0, range: 0, cost: 80, kind: 'repair', heal: 30, reach: 9, look: 'repair' },
  tanker: { name: 'Cisternă', dmg: 0, range: 0, cost: 60, kind: 'tanker', look: 'truck' },
  repair: { name: 'Reparator', dmg: 0, range: 0, cost: 50, kind: 'repair', heal: 16, reach: 7 },
  truck: { name: 'Constructor', dmg: 0, range: 0, cost: 40, kind: 'truck' },
};
// longer attack range for every weapon (direct fire +40%, artillery +25%, flamer +25%)
for (const k in WP) { const w = WP[k]; if (w.range) w.range = Math.round(w.range * (w.art ? 1.25 : w.kind === 'flame' ? 1.25 : 1.4)); if (w.art) { w.rof = +(w.rof * 0.55).toFixed(2); w.sight = w.range; w.range = w.range * 3; } } // artillery: 3x range, but beyond its own sight it needs radar // artillery reloads ~45% faster
// weapon reach grows with the map: on the 2 km map the cannon reaches 500 m and the mortar 150 m (radar-guided artillery 3x that);
// on the normal 300 m map ranges stay as they are, in between they scale linearly with the map size
const RNG_T = clamp((MAP - 300) / 1700, 0, 1), RNG_D = 1 + (500 / WP.cannon.range - 1) * RNG_T, RNG_A = 1 + (150 / WP.mortar.sight - 1) * RNG_T, PROJ_SPD = Math.sqrt(RNG_D);
for (const k in WP) { const w = WP[k]; if (!w.range || w.range >= 9999 || w.kind === 'bomb' || w.kind === 'kami') continue;
  if (w.art) { w.sight = Math.round(w.sight * RNG_A); w.range = w.sight * 3; } else w.range = Math.round(w.range * (w.kind === 'flame' ? Math.sqrt(RNG_D) : RNG_D)); }
const wfam = w => w.art ? 'art' : w.fam || w.id;
// long-range weapons fire at anything their side can see (units, buildings or radar spot it), out to 2 km
const LONG_R = 2000; for (const k of ['hhowitzer', 'rbattery', 'smissile', 'ballistic', 'omissile']) if (WP[k]) WP[k].long = 1;
const BASE_SPEED = 5.4;
const BD = {
  hq: { name: 'Cartier General', icon: '🏛', hp: 1600, cost: 300, size: 6.5, time: 40, h: 5.5 },
  factory: { name: 'Fabrică', icon: '🏭', hp: 1100, cost: 250, size: 7, time: 35, h: 5 },
  lab: { name: 'Laborator', icon: '🔬', hp: 700, cost: 150, size: 5, time: 25, h: 4.5 },
  pump: { name: 'Pompă petrol', icon: '🛢', hp: 450, cost: 50, size: 3.6, time: 12, h: 4 },
  generator: { name: 'Generator', icon: '⚡', hp: 900, cost: 100, size: 5.5, time: 22, h: 6 },
  tower: { name: 'Turn apărare', icon: '🗼', hp: 700, cost: 120, size: 3.5, time: 18, h: 1.5, ty: 0.58 },
  ptrap: { name: 'Arici antitanc', icon: '', hp: 380, cost: 15, size: 2.2, time: 5, h: 1.5, req: 'traps' },
  pwall: { name: 'Zid beton', icon: '', hp: 1400, cost: 40, size: 5, time: 10, h: 3, r: 2.7, req: 'traps' },
  repairbay: { name: 'Atelier reparații', icon: '', hp: 800, cost: 160, size: 5.5, time: 24, h: 4, req: 'repair' },
  launchpad: { name: 'Rampă de lansare orbitală', short: 'Rampă orbitală', icon: '', hp: 1800, cost: 600, size: 7, time: 40, h: 1, req: 'launch' },
  zenit: { name: 'Stație orbitală „Zenit”', short: 'Stația Zenit', icon: '', hp: 2400, cost: 800, size: 7, time: 55, h: 8, req: 'lance' },
  silo: { name: 'Siloz rachetă balistică', short: 'Siloz', icon: '', hp: 3200, cost: 900, size: 8, time: 60, h: 0.8, req: 'icbm' },
  airfactory: { name: 'Fabrică de aeronave', short: 'Fabr. aeronave', icon: '', hp: 1000, cost: 280, size: 8, time: 40, h: 5, req: 'drone' },
  cybfactory: { name: 'Fabrică de cyborgi', short: 'Fabr. cyborgi', icon: '', hp: 900, cost: 180, size: 6, time: 30, h: 4.5, req: 'cyborg' },
  vpad: { name: 'Platformă de realimentare', short: 'Platformă VTOL', icon: '', hp: 450, cost: 70, size: 4, time: 12, h: 0.5, req: 'vtol', flat: 1 },
  radartower: { name: 'Turn radar', icon: '', hp: 600, cost: 140, size: 3.5, time: 20, h: 6, req: null },
  citadel: { name: 'CETATEA', icon: '🏰', hp: 6000, cost: 0, size: 10, time: 1, h: 9 },
  wall: { name: 'Zid', icon: '🧱', hp: 1400, cost: 0, size: 5, time: 1, h: 3, r: 2.7 },
  aatower: { name: 'Turn antiaerian „Ac”', short: 'Turn AA', icon: '', hp: 900, cost: 220, size: 4.2, time: 24, h: 5, req: 'aa', nm: 'aa', gun: 'aamsl', gy: 4.6 },
  rwall: { name: 'Zid armat', icon: '', hp: 3200, cost: 90, size: 6, time: 14, h: 3.5, r: 3, req: 'rwall', nm: 'rwall' },
  jammer: { name: 'Turn de bruiaj', short: 'Bruiaj', icon: '', hp: 650, cost: 200, size: 4.6, time: 26, h: 6.8, req: 'jam', nm: 'jam' },
  mine: { name: 'Mină antitanc', short: 'Mină', icon: '', hp: 120, cost: 25, size: 1.6, time: 4, h: 0.3, req: 'mines', flat: 1, cam: 1, boom: [2.6, 240, 3.5] },
  minefield: { name: 'Câmp de mine', icon: '', hp: 300, cost: 110, size: 5.2, time: 14, h: 0.6, req: 'minefield', nm: 'minefield', flat: 1, cam: 1, boom: [4.5, 300, 6] },
  gate: { name: 'Poartă blindată', short: 'Poartă', icon: '', hp: 2600, cost: 120, size: 5.6, time: 16, h: 3.3, r: 2.9, req: 'gate', nm: 'gate' },
  domeart: { name: 'Turn de artilerie cu cupolă', short: 'Cupolă art.', icon: '', hp: 1500, cost: 380, size: 5.4, time: 36, h: 3.5, req: 'domeart', nm: 'domeart', gun: 'howitzer', gy: 3 },
  cybunker: { name: 'Bunker de cyborgi', short: 'Bunker cyb.', icon: '', hp: 1800, cost: 260, size: 4.4, time: 28, h: 2, req: 'cybunker', nm: 'cybunker', gun: 'gatling', gy: 1.6 },
  twintower: { name: 'Turn cu mitraliere duble', short: 'Turn dublu', icon: '', hp: 900, cost: 140, size: 3.2, time: 16, h: 2.7, req: 'twinmg', nm: 'twinmg', gun: 'twinmg', gy: 2.3 },
  biggen: { name: 'Generator mare', icon: '', hp: 1400, cost: 320, size: 6.4, time: 40, h: 4, req: 'biggen', nm: 'biggen', inc: 6 },
  depot: { name: 'Depozit de resurse', short: 'Depozit', icon: '', hp: 1000, cost: 200, size: 6.2, time: 30, h: 3.3, req: 'depot', nm: 'depot', inc: 3 },
  modfab: { name: 'Fabrică modulară', short: 'Fabr. modulară', icon: '', hp: 1300, cost: 340, size: 6.6, time: 40, h: 4.1, req: 'modfab', nm: 'modfab', pm: 1.5 },
  earthfab: { name: 'Fabrică de tancuri sub pământ', short: 'Fabr. subterană', icon: '', hp: 1600, cost: 380, size: 8.6, time: 45, h: 2.4, req: 'earthfab', nm: 'earthfab', cam: 1 },
  rockfab: { name: 'Fabrică de tancuri în stâncă', short: 'Fabr. în stâncă', icon: '', hp: 2600, cost: 450, size: 9, time: 50, h: 5.1, req: 'rockfab', nm: 'rockfab', cam: 1, pm: 1.15 },
  hangar: { name: 'Hangar mare VTOL', short: 'Hangar', icon: '', hp: 1200, cost: 260, size: 6.6, time: 34, h: 2.5, req: 'hangar', nm: 'hangar', pads: 4 },
  hospital: { name: 'Spital de cyborgi', short: 'Spital', icon: '', hp: 900, cost: 220, size: 6.2, time: 30, h: 2.7, req: 'hospital', nm: 'hospital' },
};
// defensive structures: class x weapon (generated)
const DCLASS = {
  tower: { name: 'Turn', hp: 750, cost: 90, size: 3.5, time: 18, h: 1.5, ty: 0.58, ts: 1, rb: 2, dm: 1.3, req: null, wps: ['mg', 'cannon', 'flame', 'rockets', 'laser'] },
  bunker: { name: 'Buncăr', hp: 1300, cost: 110, size: 3.4, time: 22, h: 2, ty: 0.72, ts: 1.15, rb: -1, dm: 1.25, req: 'bunker', wps: ['mg', 'cannon', 'flame', 'laser'] },
  hard: { name: 'Fortificație', hp: 1700, cost: 170, size: 3.8, time: 28, h: 1.6, ty: 0.58, ts: 1.15, rb: 3, dm: 1.6, req: 'hardpoint', wps: ['mg', 'cannon', 'flame', 'rockets', 'laser'] },
  fort: { name: 'Fortăreață', hp: 5200, cost: 560, size: 8, time: 70, h: 6, ty: 5.6, ts: 1.9, rb: 6, dm: 3.6, req: 'fortress', wps: ['cannon', 'rockets', 'laser'] },
  aa: { name: 'Antiaeriană (PVO)', hp: 900, cost: 100, size: 4.6, time: 20, h: 1.5, ty: 0.58, ts: 1.2, rb: 2, dm: 1.3, req: null, wps: ['aamg', 'aacannon', 'sam', 'aalaser'] },
  wgun: { name: 'Zid', hp: 1300, cost: 150, size: 5, time: 26, h: 4.2, ty: 4.3, ts: 1.05, rb: 3, dm: 1.5, req: '_enemy', wps: ['mg', 'cannon', 'flame', 'rockets', 'laser'] },
  pit: { name: 'Amplasament', hp: 700, cost: 80, size: 4.6, time: 18, h: 1.5, ty: 0.58, ts: 1.1, rb: 0, dm: 1.4, req: null, wps: ['mortar', 'imortar', 'empmortar', 'salvo', 'howitzer', 'ihowitzer', 'chowitzer', 'ahowitzer', 'rhowitzer', 'hhowitzer', 'plasma', 'ballistic', 'rbattery', 'smissile', 'omissile'] },
};
const IMP_SND = { mortar: 'imp_mortar', rmortar: 'imp_mortar', imortar: 'imp_inc', ihowitzer: 'imp_inc', chowitzer: 'imp_how', ahowitzer: 'imp_how', empmortar: 'imp_salvo', salvo: 'imp_salvo', howitzer: 'imp_how', rhowitzer: 'imp_how', hhowitzer: 'imp_hhow', ballistic: 'imp_hhow', plasma: 'imp_plasma', rbattery: 'imp_salvo', smissile: 'imp_rocket', omissile: 'imp_hhow' };
const ART_SND = { mortar: 'art_mortar', imortar: 'art_inc', empmortar: 'art_emp', rmortar: 'art_rmortar', salvo: 'art_salvo', howitzer: 'art_how', ihowitzer: 'art_inc', chowitzer: 'art_how', ahowitzer: 'art_plasma', rhowitzer: 'art_rhow', hhowitzer: 'art_hhow', plasma: 'art_plasma', ballistic: 'art_ball', rbattery: 'art_salvo', smissile: 'art_salvo', omissile: 'art_ball' };
const ART_W = ['mortar', 'imortar', 'empmortar', 'salvo', 'howitzer', 'ihowitzer', 'chowitzer', 'ahowitzer', 'rhowitzer', 'hhowitzer', 'plasma', 'ballistic'];
const WSHORT = { aamg: 'mitralieră AA', aacannon: 'tun AA', sam: 'rachete sol-aer', aalaser: 'laser AA', mg: 'mitralieră', cannon: 'tun', flame: 'flăcări', rockets: 'rachete', viper: 'rachete Viperă', rbattery: 'baterie Tunet', smissile: 'rachete Săgeată', omissile: 'rachetă Orizont', laser: 'laser', mortar: 'mortier', imortar: 'mortier incendiar', empmortar: 'mortier IEM', salvo: 'salve', howitzer: 'obuzier', ihowitzer: 'obuzier incendiar', chowitzer: 'obuzier cu azot', ahowitzer: 'obuzier antimaterie', cbomb: 'bombe criogenice', abomb: 'bombă antimaterie', rhowitzer: 'obuzier rapid', hhowitzer: 'obuzier greu', plasma: 'plasmă', ballistic: 'rachetă balistică' };
for (const [ck, c] of Object.entries(DCLASS)) for (const w of c.wps) BD['d_' + ck + '_' + w] = { short: WSHORT[w][0].toUpperCase() + WSHORT[w].slice(1), name: `${c.name} ${WSHORT[w]}`, icon: '', hp: c.hp, cost: c.cost + (WP[w].site ? Math.round(WP[w].cost * 0.8) : 0), size: c.size, time: c.time, h: c.h, tw: w, cls: ck, req: c.req, ty: c.ty, ts: c.ts, rb: c.rb, dm: c.dm };
// enemy technology tiers: 0 = outer ring (weak) … 3 = citadel (latest technology)
const TIERS = [
  { name: 'Avanpost', ch: ['light'], pr: ['wheels'], wp: ['mg'], tower: 'mg', hp: 1, garrison: 3, towers: 2 },
  { name: 'Fort', ch: ['light', 'medium'], pr: ['wheels', 'tracks'], wp: ['mg', 'cannon', 'flame'], tower: 'mg', hp: 1.1, garrison: 5, towers: 3 },
  { name: 'Bastion', ch: ['medium', 'assault', 'heavy'], pr: ['halftrack', 'tracks', 'hover'], wp: ['cannon', 'rockets'], tower: 'cannon', hp: 1.25, garrison: 7, towers: 4 },
  { name: 'Cetate', ch: ['heavy', 'titan', 'nova'], pr: ['tracks', 'hover'], wp: ['rockets', 'cannon', 'laser', 'viper'], tower: 'rockets', hp: 1.5, garrison: 10, towers: 8 },
];
const RS = [
  { id: 'halftrack', name: 'Semi-șenile', cost: 60, time: 16, req: [] },
  { id: 'tracks', name: 'Șenile', cost: 90, time: 22, req: [] },
  { id: 'cannon', name: 'Tun', cost: 110, time: 25, req: [] },
  { id: 'medium', name: 'Șasiu mediu', cost: 120, time: 28, req: [] },
  { id: 'hover', name: 'Hover', cost: 130, time: 28, req: ['tracks'] },
  { id: 'rockets', name: 'Rachete', cost: 170, time: 35, req: ['cannon'] },
  { id: 'heavy', name: 'Șasiu greu', cost: 200, time: 40, req: ['medium'] },
  { id: 'tower2', name: 'Turnuri cu tun', cost: 150, time: 30, req: ['cannon'] },
  { id: 'armor', name: 'Blindaj compozit +25%', cost: 220, time: 42, req: ['medium'] },
  { id: 'engine', name: 'Motoare turbo +20%', cost: 160, time: 32, req: ['tracks'] },
  { id: 'prod', name: 'Producție automată +40%', cost: 200, time: 38, req: [] },
  { id: 'radar', name: 'Radar de luptă', cost: 110, time: 24, req: [] },
  { id: 'repair', name: 'Modul reparator', cost: 130, time: 28, req: [] },
  { id: 'scout', name: 'Șasiu Cercetaș', cost: 80, time: 18, req: [] },
  { id: 'assault', name: 'Șasiu de Asalt', cost: 170, time: 34, req: ['medium'] },
  { id: 'titan', name: 'Șasiu Titan', cost: 260, time: 48, req: ['heavy', 'armor'] },
  { id: 'traps', name: 'Arici și ziduri', cost: 60, time: 14, req: [] },
  { id: 'cyborg', name: 'Cyborgi', cost: 120, time: 26, req: [] },
  { id: 'hcyborg', name: 'Cyborg greu', cost: 210, time: 40, req: ['cyborg', 'armor'] },
  { id: 'drone', name: 'Drone', cost: 150, time: 30, req: ['radar'] },
  { id: 'vtol', name: 'Aeronave VTOL', cost: 260, time: 46, req: ['drone', 'hover'] },
  { id: 'bomb', name: 'Bombe aeriene', cost: 200, time: 38, req: ['vtol', 'mortar'] },
  { id: 'fbomb', name: 'Bombe incendiare', cost: 240, time: 42, req: ['bomb', 'flame'] },
  { id: 'cbomb', name: 'Bombe criogenice', cost: 280, time: 46, req: ['bomb', 'cryo'] },
  { id: 'abomb', name: 'Bombă cu antimaterie', cost: 540, time: 80, req: ['hbomb', 'plasma'] },
  { id: 'hbomb', name: 'Bombă grea', cost: 320, time: 55, req: ['bomb', 'heavy'] },
  { id: 'bunker', name: 'Buncăre', cost: 110, time: 24, req: [] },
  { id: 'hardpoint', name: 'Fortificații', cost: 200, time: 36, req: ['bunker', 'armor'] },
  { id: 'fortress', name: 'Fortărețe', cost: 380, time: 60, req: ['hardpoint', 'heavy'] },
  { id: 'mortar', name: 'Mortier', cost: 150, time: 30, req: ['cannon'] },
  { id: 'imortar', name: 'Mortier incendiar', cost: 170, time: 32, req: ['mortar', 'flame'] },
  { id: 'empmortar', name: 'Mortier IEM', cost: 220, time: 40, req: ['imortar', 'radar'] },
  { id: 'salvo', name: 'Lansator salve', cost: 190, time: 36, req: ['mortar', 'rockets'] },
  { id: 'howitzer', name: 'Obuzier', cost: 230, time: 42, req: ['mortar', 'heavy'] },
  { id: 'ihowitzer', name: 'Obuzier incendiar', cost: 250, time: 44, req: ['howitzer', 'imortar'] },
  { id: 'chowitzer', name: 'Obuzier cu azot lichid', cost: 270, time: 46, req: ['howitzer', 'cryo'] },
  { id: 'rhowitzer', name: 'Obuzier rapid', cost: 280, time: 48, req: ['howitzer', 'prod'] },
  { id: 'hhowitzer', name: 'Obuzier greu', cost: 330, time: 55, req: ['rhowitzer', 'titan'] },
  { id: 'plasma', name: 'Lansator plasmă', cost: 380, time: 60, req: ['howitzer', 'laser'] },
  { id: 'ahowitzer', name: 'Obuzier cu antimaterie', cost: 520, time: 80, req: ['plasma', 'hhowitzer'] },
  { id: 'ballistic', name: 'Rachetă balistică', cost: 420, time: 65, req: ['salvo', 'hhowitzer'] },
  { id: 'flame', name: 'Aruncător de flăcări', cost: 120, time: 26, req: [] },
  { id: 'laser', name: 'Laser de luptă', cost: 240, time: 45, req: ['rockets'] },
  { id: 'rbattery', name: 'Baterie de rachete Tunet', cost: 280, time: 50, req: ['salvo', 'hardpoint'] },
  { id: 'smissile', name: 'Rachete ghidate Săgeată', cost: 340, time: 58, req: ['rbattery', 'laser'] },
  { id: 'omissile', name: 'Rachetă Orizont', cost: 480, time: 75, req: ['smissile', 'ballistic'] },
  { id: 'icbm', name: 'Siloz de rachete balistice', cost: 600, time: 90, req: ['omissile'] },
  { id: 'viper', name: 'Rachete Viperă', cost: 300, time: 52, req: ['rockets', 'heavy'] },
  { id: 'nova', name: 'Șasiu Nova (auriu)', cost: 300, time: 52, req: ['titan', 'laser'] },
  { id: 'radar2', name: 'Radar avansat', cost: 180, time: 34, req: ['radar'] },
  { id: 'repair2', name: 'Reparare rapidă', cost: 170, time: 32, req: ['repair'] },
];

// research icons: small original SVG drawings
const SV = (inner) => `<svg class="ric" viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const BRANCHES = [
  { name: 'Mobilitate', ids: ['halftrack', 'tracks', 'hover', 'engine'] },
  { name: 'Corp și blindaj', ids: ['scout', 'medium', 'assault', 'heavy', 'armor', 'titan', 'nova'] },
  { name: 'Armament', ids: ['cannon', 'flame', 'rockets', 'viper', 'laser'] },
  { name: 'Artilerie', ids: ['rbattery', 'smissile', 'omissile', 'icbm', 'mortar', 'imortar', 'empmortar', 'salvo', 'howitzer', 'ihowitzer', 'chowitzer', 'ahowitzer', 'rhowitzer', 'hhowitzer', 'plasma', 'ballistic'] },
  { name: 'Sprijin', ids: ['radar', 'radar2', 'repair', 'repair2'] },
  { name: 'Apărare', ids: ['traps', 'tower2', 'bunker', 'hardpoint', 'fortress'] },
  { name: 'Aviație și cyborgi', ids: ['cyborg', 'hcyborg', 'drone', 'vtol', 'bomb', 'fbomb', 'cbomb', 'abomb', 'hbomb'] },
  { name: 'Industrie', ids: ['prod'] },
];
// ---- upgrade lines Mk I-III (generated) ----
const ROM = ['I', 'II', 'III', 'IV', 'V'];
const FAMS = { mg: ['Mitralieră', 'mg', null], cannon: ['Tun', 'cannon', 'cannon'], flame: ['Flăcări', 'flame', 'flame'], rockets: ['Rachete', 'rockets', 'rockets'], laser: ['Laser', 'laser', 'laser'], art: ['Artilerie', 'howitzer', 'mortar'] };
const UPG = {};
function addUpg(id, name, base, req, cost, time, kind, fx, branch) { RS.push({ id, name, cost, time, req: req.filter(Boolean) }); UPG[id] = { base, kind, fx }; (BRANCHES.find(b => b.name === branch) || BRANCHES[0]).ids.push(id); }
BRANCHES.splice(4, 0, { name: 'Muniție', ids: [] }, { name: 'Cadență', ids: [] });
for (const [f, [nm, , rq]] of Object.entries(FAMS)) for (let m = 1; m <= 3; m++) {
  addUpg(`${f}_dmg${m}`, `Muniție ${nm} Mk ${ROM[m - 1]}`, f, [rq, m > 1 ? `${f}_dmg${m - 1}` : null], 70 + 60 * m, 16 + 10 * m, 'dmg', T => { T.dmg[f] = (T.dmg[f] || 1) + 0.2; }, 'Muniție');
  addUpg(`${f}_rof${m}`, `Încărcare ${nm} Mk ${ROM[m - 1]}`, f, [rq, m > 1 ? `${f}_rof${m - 1}` : `${f}_dmg1`], 80 + 60 * m, 18 + 10 * m, 'rof', T => { T.rof[f] = (T.rof[f] || 1) * 0.88; }, 'Cadență');
}
for (let m = 1; m <= 3; m++) {
  addUpg(`armor${m + 1}`, `Blindaj compozit Mk ${ROM[m]}`, 'armor', [m > 1 ? `armor${m}` : 'armor'], 160 + 70 * m, 30 + 8 * m, 'up', (T, team) => scaleHp(team, 1.15, 'unit'), 'Corp și blindaj');
  addUpg(`engine${m + 1}`, `Motoare turbo Mk ${ROM[m]}`, 'engine', [m > 1 ? `engine${m}` : 'engine'], 130 + 60 * m, 26 + 8 * m, 'up', (T, team) => { T.spdMul *= 1.1; for (const e of ents) if (e.alive && e.team === team && e.kind === 'unit') e.st.speed *= 1.1; }, 'Mobilitate');
  addUpg(`sarmor${m}`, `Beton armat Mk ${ROM[m - 1]}`, 'hardpoint', [m > 1 ? `sarmor${m - 1}` : 'traps'], 90 + 60 * m, 20 + 8 * m, 'up', (T, team) => { T.shpMul *= 1.2; scaleHp(team, 1.2, 'bld'); }, 'Apărare');
  addUpg(`power${m}`, `Turbină generator Mk ${ROM[m - 1]}`, 'power', [m > 1 ? `power${m - 1}` : null], 120 + 80 * m, 24 + 10 * m, 'up', T => { T.powMul += 0.25; }, 'Industrie');
  addUpg(`rspeed${m}`, `Analiză date Mk ${ROM[m - 1]}`, 'rspeed', [m > 1 ? `rspeed${m - 1}` : null], 100 + 70 * m, 20 + 10 * m, 'up', T => { T.rsMul += 0.25; }, 'Industrie');
  if (m < 3) addUpg(`prod${m + 1}`, `Producție automată Mk ${ROM[m]}`, 'prod', [m > 1 ? `prod${m}` : 'prod'], 200 + 80 * m, 38 + 8 * m, 'up', T => { T.prodMul += 0.3; }, 'Industrie');
}
// ---- new technologies (45): weapons, chassis, buildings and upgrades ----
const NEWT = ["rail","gatling","mines","cryo","emp","aa","rwall","jam","spider","amph","apc","engineer","refinery","recycle","parlab","sat","lance","sonic","atgm","frag","sniper","siege","twinmg","minefield","gate","domeart","cybunker","command","tanker","heli","kamikaze","stealth","biggen","depot","modfab","hangar","hospital","reactive","thermal","apammo","ltracks","smoke","launch","earthfab","rockfab"];
{ const NT = {"rail":["Tun electromagnetic „Fulger”",["laser","heavy"]],"gatling":["Mitralieră rotativă „Viespe”",["mg_dmg1"]],"mines":["Lansator de mine",["traps","tracks"]],"cryo":["Tun criogenic",["flame","medium"]],"emp":["Tun cu impuls IEM",["empmortar"]],"aa":["Turn antiaerian „Ac”",["tower2","radar"]],"rwall":["Ziduri armate",["hardpoint"]],"jam":["Turn de bruiaj",["radar2"]],"spider":["Șasiu păianjen",["cyborg","heavy"]],"amph":["Tanc amfibiu",["hover","medium"]],"apc":["Transportor de trupe",["medium","cyborg"]],"engineer":["Inginer de luptă",["cyborg","repair"]],"refinery":["Rafinărie avansată",["prod"]],"recycle":["Reciclare",["repair","prod"]],"parlab":["Cercetare paralelă",["rspeed1"]],"sat":["Satelit de observare",["launch","radar2"]],"lance":["Rază orbitală „Sulița”",["sat","laser"]],"sonic":["Tun sonic „Tunet”",["cannon","radar2"]],"atgm":["Rachetă antitanc „Țepușa”",["rockets"]],"frag":["Tun cu fragmentare",["cannon_dmg1"]],"sniper":["Lunetist cyborg",["hcyborg"]],"siege":["Tun de asediu",["howitzer","titan"]],"twinmg":["Turn cu mitraliere duble",["tower2"]],"minefield":["Câmp de mine",["mines"]],"gate":["Poartă blindată",["traps"]],"domeart":["Turn de artilerie cu cupolă",["howitzer","hardpoint"]],"cybunker":["Bunker de cyborgi",["bunker","cyborg"]],"command":["Tanc de comandă",["radar2","medium"]],"tanker":["Camion-cisternă",["prod","halftrack"]],"heli":["Elicopter de atac",["drone","rockets"]],"kamikaze":["Dronă kamikaze",["drone"]],"stealth":["Tanc stealth",["jam","assault"]],"biggen":["Generator mare",["power1"]],"depot":["Depozit de resurse",["refinery"]],"modfab":["Fabrică modulară",["prod2"]],"hangar":["Hangar mare VTOL",["vtol","prod"]],"hospital":["Spital de cyborgi",["cyborg","repair2"]],"reactive":["Blindaj reactiv",["armor2"]],"thermal":["Senzori termici",["radar2"]],"apammo":["Muniție perforantă",["cannon_dmg2"]],"ltracks":["Șenile ușoare",["tracks","engine"]],"smoke":["Fum de camuflaj",["medium"]],"launch":["Rachetă de lansare pe orbită",["ballistic","radar2"]],"earthfab":["Fabrică de tancuri sub pământ",["prod","bunker"]],"rockfab":["Fabrică de tancuri în stâncă",["earthfab","hardpoint"]]};
  const dep = id => { const r = RS.find(x => x.id === id); return r ? 1 + Math.max(0, ...r.req.map(dep)) : 1; };
  for (const id of NEWT) { const [name, req] = NT[id]; const d = Math.max(...req.map(dep)) + 1; RS.push({ id, name, cost: Math.min(600, 120 + 45 * d), time: Math.min(90, 24 + 6 * d), req }); }
  const BR = {"Mobilitate":["spider","amph","ltracks"],"Corp și blindaj":["stealth","reactive","smoke"],"Armament":["rail","gatling","cryo","emp","sonic","atgm","frag","siege"],"Muniție":["apammo"],"Sprijin":["jam","command","thermal","launch","sat","lance","engineer","tanker"],"Apărare":["aa","rwall","mines","minefield","gate","twinmg","domeart","cybunker"],"Aviație și cyborgi":["apc","sniper","heli","kamikaze","hangar","hospital"],"Industrie":["refinery","recycle","parlab","biggen","depot","modfab","earthfab","rockfab"]};
  for (const n in BR) BRANCHES.find(b => b.name === n).ids.push(...BR[n]); }
// technology level at the start (T1 = from scratch … T4 = everything researched), for all sides
const TL_DEPTH = [0, 2, 4, 99], TL_ENERGY = [500, 1000, 1600, 2500], TL_NAME = ['T1', 'T2', 'T3', 'T4'];
const RS_DEPTH = {}; { const dep = id => { if (RS_DEPTH[id]) return RS_DEPTH[id]; const r = RS.find(x => x.id === id); return RS_DEPTH[id] = 1 + Math.max(0, ...(r ? r.req : []).map(dep)); }; RS.forEach(r => dep(r.id)); }
// ---- paid research packs (Google Play one-time purchases, about 2 $ each) ----
const PACKS = {
  pack_air: { name: 'Aviație avansată', ids: ['vtol', 'bomb', 'fbomb', 'cbomb', 'abomb', 'hbomb'] },
  pack_artillery: { name: 'Artilerie cu bătaie lungă', ids: ['hhowitzer', 'plasma', 'ballistic'] },
  pack_missiles: { name: 'Rachete cu bătaie lungă', ids: ['smissile', 'omissile', 'icbm'] },
};
// paid packs are sold through Google Play (set to false to make every pack free, e.g. for a test build)
const PAY_ENABLED = !window.IFDesktop;   // Google Play packs; the desktop build has everything unlocked
const PAID = {}; if (PAY_ENABLED) for (const [k, p] of Object.entries(PACKS)) for (const id of p.ids) PAID[id] = k;
const OWNED = new Set(), PRICES = {}; let billSig = 0;
try { for (const k of JSON.parse(localStorage.getItem('ironfall.owned') || '[]')) if (PACKS[k]) OWNED.add(k); } catch (e) {}
const paidLocked = id => PAID[id] && !OWNED.has(PAID[id]);
const missionLocked = id => MISSION > 0 && RS_DEPTH[id] > MDEPTH[MISSION];
const missionOf = id => { for (let k = 1; k < MDEPTH.length; k++) if (RS_DEPTH[id] <= MDEPTH[k]) return k; return MISSIONS.length; };
window.IF_onBilling = (owned, prices, msg) => {
  let fresh = false; for (const k of owned || []) if (PACKS[k] && !OWNED.has(k)) { OWNED.add(k); fresh = true; if (typeof toast === 'function') toast('🔓 ' + PACKS[k].name + ' — deblocat!'); }
  Object.assign(PRICES, prices || {}); billSig++;
  try { localStorage.setItem('ironfall.owned', JSON.stringify([...OWNED])); } catch (e) {}
  if (msg === 'unavailable' && typeof toast === 'function') toast('Magazinul Google Play nu e disponibil acum. Încearcă mai târziu.');
  if (msg === 'error' && typeof toast === 'function') toast('Plata nu a reușit. Încearcă din nou.');
  if (typeof panelSig !== 'undefined') panelSig = '';
};
function openBuy(k) {   // what the pack contains, then Google Play's own payment sheet
  const p = PACKS[k]; let m = document.getElementById('buyBox'); if (m) m.remove();
  m = document.createElement('div'); m.id = 'buyBox'; m.className = 'modal';
  m.innerHTML = `<div class="mbox"><h2>🔓 ${p.name}</h2><div class="buyl">${p.ids.map(id => { const r = RS.find(x => x.id === id); return `<div class="bi">${RICON[id]}<span>${r.name}</span></div>`; }).join('')}</div>
    <div class="tiny">O singură plată, pentru totdeauna. Cercetarea rămâne apoi de făcut în laborator, ca de obicei.</div>
    <div class="row"><button class="ok big" data-b="buy">Cumpără · ${PRICES[k] || '2 $'}</button><button data-b="no">Anulează</button></div></div>`;
  m.addEventListener('click', ev => { const b = ev.target.closest('[data-b]'); if (!b && ev.target !== m) return; if (b && b.dataset.b === 'buy') buyPack(k); m.remove(); });
  document.body.appendChild(m); sfx('click');
}
function buyPack(k) {
  if (window.IFBilling && window.IFBilling.buy) window.IFBilling.buy(k);
  else toast('Cumpărarea merge doar în aplicația instalată din Google Play');
}
setTimeout(() => { try { window.IFBilling && window.IFBilling.refresh(); } catch (e) {} }, 300);
function applyTechLevel(tl) { tl = clamp(tl | 0, 0, 3); if (!tl) return;
  const ids = RS.filter(r => RS_DEPTH[r.id] <= TL_DEPTH[tl]).sort((a, b) => RS_DEPTH[a.id] - RS_DEPTH[b.id]).map(r => r.id);
  for (let t = 0; t < TEAMS.length; t++) { TEAMS[t].energy = TL_ENERGY[tl]; for (const id of ids) if (t === 1 || !PAID[id]) finishResearch(t, id); } }
function scaleHp(team, k, kind) { for (const e of ents) if (e.alive && e.team === team && e.kind === kind) { const r = e.hp / e.maxHp; e.maxHp = Math.round(e.maxHp * k); e.hp = e.maxHp * r; } if (kind === 'unit') TEAMS[team].hpMul *= k; }
const RICON = {
  cyborg: SV(`<circle cx="24" cy="9" r="5" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><rect x="20" y="9" width="8" height="3" fill="#3f9fe0"/><path d="M16 16h16l-2 14H18z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><path d="M19 30l-3 14M29 30l3 14" stroke="#c9b48a" stroke-width="4"/><path d="M32 18l6 8h6" stroke="#3a3a36" stroke-width="3"/><path d="M16 18l-5 9" stroke="#c9b48a" stroke-width="3"/>`),
  hcyborg: SV(`<circle cx="24" cy="9" r="5" fill="#3d432f" stroke="#c9b48a" stroke-width="2"/><rect x="20" y="9" width="8" height="3" fill="#e0402a"/><path d="M12 15h24l-3 16H15z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><rect x="9" y="14" width="8" height="7" rx="2" fill="#f0b44a"/><rect x="31" y="14" width="8" height="7" rx="2" fill="#f0b44a"/><path d="M18 31l-3 13M30 31l3 13" stroke="#c9b48a" stroke-width="5"/><path d="M36 22l6 6h5" stroke="#3a3a36" stroke-width="4"/>`),
  drone: SV(`<path d="M12 12l24 24M36 12L12 36" stroke="#c9b48a" stroke-width="3"/><ellipse cx="24" cy="24" rx="7" ry="5" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><circle cx="24" cy="28" r="2" fill="#3f9fe0"/>${[[10, 10], [38, 10], [10, 38], [38, 38]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="8" ry="2.5" fill="#3a3a36" opacity=".7"/><circle cx="${x}" cy="${y}" r="2" fill="#f0b44a"/>`).join('')}`),
  vtol: SV(`<path d="M24 4l4 12 16 10v4l-16-4-1 10 6 5v3l-9-3-9 3v-3l6-5-1-10-16 4v-4l16-10z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><rect x="21" y="10" width="6" height="6" rx="2" fill="#3f9fe0"/><path d="M16 46l2-6M32 46l-2-6" stroke="#f0b44a" stroke-width="3"/>`),
  fbomb: SV(`<path d="M24 46c-9 0-13-6-11-12 2 3 4 3 5 1-1-5 2-9 6-11-1 4 2 6 4 7 1-2 1-4 0-6 5 3 8 8 7 13 0 5-4 8-11 8z" fill="#e0602a" stroke="#f0b44a" stroke-width="1.5"/><ellipse cx="24" cy="14" rx="6" ry="10" fill="#a83a26" stroke="#c9b48a" stroke-width="2"/><rect x="18" y="10" width="12" height="3" fill="#f0b44a"/>`),
  cbomb: SV(`<path d="M24 46c-9 0-13-6-11-12 2 3 4 3 5 1-1-5 2-9 6-11-1 4 2 6 4 7 1-2 1-4 0-6 5 3 8 8 7 13 0 5-4 8-11 8z" fill="#7fd6ff" stroke="#eaffff" stroke-width="1.5"/><ellipse cx="24" cy="14" rx="6" ry="10" fill="#3f8fd0" stroke="#c9b48a" stroke-width="2"/><rect x="18" y="10" width="12" height="3" fill="#eaffff"/>`),
  abomb: SV(`<ellipse cx="24" cy="15" rx="7" ry="11" fill="#5a3a86" stroke="#c9b48a" stroke-width="2"/><rect x="17" y="12" width="14" height="3" fill="#e0c0ff"/><circle cx="24" cy="36" r="9" fill="none" stroke="#b060ff" stroke-width="3" stroke-dasharray="11 5"/><circle cx="24" cy="36" r="4" fill="#120820" stroke="#e0c0ff"/>`),
  hbomb: SV(`<ellipse cx="24" cy="22" rx="11" ry="16" fill="#2e3236" stroke="#c9b48a" stroke-width="2"/><path d="M24 38v7M15 45l9-7 9 7" stroke="#c9b48a" stroke-width="3"/><rect x="13" y="14" width="22" height="4" fill="#e0402a"/><rect x="13" y="24" width="22" height="2" fill="#f0b44a"/>`),
  bomb: SV(`<ellipse cx="24" cy="22" rx="8" ry="14" fill="#3d432f" stroke="#c9b48a" stroke-width="2"/><path d="M24 36v8M17 42l7-6 7 6" stroke="#c9b48a" stroke-width="2.5"/><rect x="16" y="16" width="16" height="3" fill="#f0b44a"/><path d="M24 2v4" stroke="#e0402a" stroke-width="3"/>`),
  halftrack: SV(`<rect x="10" y="14" width="30" height="9" rx="4" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><circle cx="12" cy="32" r="7" fill="#2a2823" stroke="#c9b48a" stroke-width="2"/><circle cx="12" cy="32" r="2.5" fill="#3f9fe0"/><rect x="22" y="24" width="22" height="14" rx="7" fill="#2a2823" stroke="#c9b48a" stroke-width="2"/><circle cx="29" cy="31" r="3.5" fill="#6b6658"/><circle cx="37" cy="31" r="3.5" fill="#6b6658"/>`),
  tracks: SV(`<rect x="5" y="22" width="38" height="16" rx="8" fill="#2a2823" stroke="#c9b48a" stroke-width="2"/><circle cx="13" cy="30" r="4" fill="#6b6658"/><circle cx="24" cy="30" r="4" fill="#6b6658"/><circle cx="35" cy="30" r="4" fill="#6b6658"/><path d="M9 22h30" stroke="#8a826e" stroke-width="2" stroke-dasharray="3 3"/><rect x="12" y="12" width="24" height="9" rx="4" fill="#71804e"/>`),
  cannon: SV(`<path d="M10 34a14 10 0 0 1 28 0z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><rect x="22" y="20" width="22" height="5" rx="2" fill="#3a3a36" stroke="#c9b48a" stroke-width="1.5" transform="rotate(-18 22 22)"/><rect x="8" y="34" width="32" height="6" rx="3" fill="#3d432f"/><circle cx="44" cy="12" r="3" fill="#ffcf5a"/>`),
  medium: SV(`<rect x="6" y="28" width="36" height="10" rx="5" fill="#2a2823"/><path d="M9 28l4-8h22l4 8z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><path d="M18 20a6 5 0 0 1 12 0z" fill="#5c6a3e"/><rect x="28" y="15" width="14" height="3" rx="1.5" fill="#3a3a36"/><text x="24" y="47" font-size="8" text-anchor="middle" fill="#f0b44a" font-family="sans-serif" font-weight="bold">II</text>`),
  hover: SV(`<ellipse cx="24" cy="38" rx="17" ry="4" fill="#3f9fe0" opacity=".55"/><path d="M8 30a16 8 0 0 1 32 0z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><ellipse cx="24" cy="31" rx="17" ry="3.5" fill="#3d432f"/><path d="M12 43q4-3 8 0t8 0 8 0" stroke="#66ccff" stroke-width="2"/><path d="M19 22a5 4 0 0 1 10 0z" fill="#5c6a3e"/>`),
  rockets: SV(`<g transform="rotate(-35 24 24)"><rect x="14" y="8" width="7" height="24" rx="3.5" fill="#e8e8e8" stroke="#c9b48a" stroke-width="1.5"/><path d="M14 12l3.5-6 3.5 6z" fill="#e0402a"/><path d="M15 32l2.5 9 2.5-9z" fill="#ff9a2a"/><rect x="27" y="12" width="7" height="24" rx="3.5" fill="#e8e8e8" stroke="#c9b48a" stroke-width="1.5"/><path d="M27 16l3.5-6 3.5 6z" fill="#e0402a"/><path d="M28 36l2.5 8 2.5-8z" fill="#ff9a2a"/></g>`),
  heavy: SV(`<rect x="3" y="28" width="42" height="12" rx="6" fill="#2a2823"/><path d="M5 28l3-11h32l3 11z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><path d="M14 17a10 7 0 0 1 20 0z" fill="#5c6a3e" stroke="#c9b48a" stroke-width="1.5"/><rect x="30" y="10" width="15" height="4" rx="2" fill="#3a3a36"/><text x="24" y="38" font-size="8" text-anchor="middle" fill="#f0b44a" font-family="sans-serif" font-weight="bold">III</text>`),
  tower2: SV(`<rect x="14" y="20" width="20" height="22" fill="#8c867a" stroke="#c9b48a" stroke-width="2"/><rect x="12" y="17" width="24" height="4" fill="#3f9fe0"/><path d="M16 17a8 6 0 0 1 16 0z" fill="#71804e"/><rect x="28" y="9" width="16" height="4" rx="2" fill="#3a3a36" transform="rotate(-12 28 11)"/><rect x="20" y="28" width="8" height="3" fill="#1c1c1c"/>`),
  armor: SV(`<path d="M24 5l16 6v11c0 11-7 18-16 21C15 40 8 33 8 22V11z" fill="#5c6a3e" stroke="#c9b48a" stroke-width="2"/><path d="M24 11l10 4v7c0 7-4 12-10 14-6-2-10-7-10-14v-7z" fill="#71804e"/><path d="M19 24l4 4 7-8" stroke="#f0b44a" stroke-width="3"/>`),
  engine: SV(`<circle cx="22" cy="26" r="11" fill="#5a564f" stroke="#c9b48a" stroke-width="2"/><circle cx="22" cy="26" r="4" fill="#f0b44a"/><path d="M22 15v-4M22 41v-4M11 26H7M37 26h-4M14 18l-3-3M30 34l3 3M14 34l-3 3M30 18l3-3" stroke="#c9b48a" stroke-width="3"/><path d="M38 12h8M36 18h10M40 24h6" stroke="#66ccff" stroke-width="2.5"/>`),
  radar: SV(`<path d="M24 44V26" stroke="#c9b48a" stroke-width="3"/><path d="M14 44h20" stroke="#c9b48a" stroke-width="3"/><path d="M8 10a20 20 0 0 0 26 22z" fill="#9ab0b8" stroke="#c9b48a" stroke-width="2"/><path d="M21 21l9-9" stroke="#3a3a36" stroke-width="2"/><circle cx="31" cy="11" r="2.5" fill="#e0402a"/><path d="M34 6a10 10 0 0 1 8 8M36 2a15 15 0 0 1 10 10" stroke="#66ccff" stroke-width="2"/>`),
  repair: SV(`<path d="M10 38l16-16" stroke="#c9b48a" stroke-width="7"/><path d="M10 38l16-16" stroke="#8c867a" stroke-width="4"/><path d="M24 12a9 9 0 0 0 12 12l4 4 4-4-4-4a9 9 0 0 0-12-12l5 5-3 4-4 1z" fill="#c9c2b0" stroke="#5a564f" stroke-width="1.5"/><circle cx="14" cy="14" r="8" fill="#2e8a3e" stroke="#bff08a" stroke-width="2"/><path d="M14 9v10M9 14h10" stroke="#fff" stroke-width="3"/>`),
  scout: SV(`<rect x="10" y="29" width="28" height="7" rx="3.5" fill="#2a2823"/><path d="M12 29l4-5h14l8 5z" fill="#8a9a5e" stroke="#c9b48a" stroke-width="2"/><path d="M22 24l2-4h5l1 4z" fill="#9fd3e6"/><path d="M40 16h6M38 20h8" stroke="#66ccff" stroke-width="2"/>`),
  assault: SV(`<rect x="5" y="29" width="38" height="10" rx="5" fill="#2a2823"/><path d="M6 29l5-9h26l6 9z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><path d="M4 30l6-12M44 30l-6-12" stroke="#3d432f" stroke-width="4"/><path d="M16 20a8 6 0 0 1 16 0z" fill="#5c6a3e"/><path d="M30 15l14-4" stroke="#3a3a36" stroke-width="3"/>`),
  titan: SV(`<rect x="2" y="30" width="44" height="12" rx="6" fill="#2a2823"/><path d="M3 30l3-12h36l3 12z" fill="#5c6a3e" stroke="#c9b48a" stroke-width="2"/><path d="M7 22h34" stroke="#3d432f" stroke-width="5"/><path d="M12 18a12 8 0 0 1 24 0z" fill="#71804e" stroke="#c9b48a" stroke-width="1.5"/><rect x="32" y="8" width="14" height="4" rx="2" fill="#3a3a36"/><rect x="32" y="13" width="14" height="4" rx="2" fill="#3a3a36"/>`),
  nova: SV(`<rect x="6" y="30" width="36" height="9" rx="4.5" fill="#2a2823"/><path d="M7 30q2-10 17-10t17 10z" fill="#d4a832" stroke="#fff0b0" stroke-width="2"/><ellipse cx="22" cy="23" rx="7" ry="3.5" fill="#2a3a44"/><path d="M9 29h30" stroke="#66e0ff" stroke-width="2"/><path d="M40 10l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#ffe680"/>`),
  traps: SV(`<path d="M8 40l14-22M22 40L8 18M15 14v28" stroke="#5a564f" stroke-width="4"/><path d="M26 40V24h18v16z" fill="#8c867a" stroke="#c9b48a" stroke-width="2"/><path d="M26 28h18M32 24v4M38 28v6M26 34h18" stroke="#5a564f" stroke-width="1.5"/>`),
  bunker: SV(`<path d="M4 40q4-16 20-16t20 16z" fill="#8c867a" stroke="#c9b48a" stroke-width="2"/><rect x="14" y="31" width="20" height="4" rx="1" fill="#1c1c1c"/><path d="M24 33h20" stroke="#3a3a36" stroke-width="3"/>`),
  hardpoint: SV(`<rect x="8" y="20" width="32" height="22" fill="#8c867a" stroke="#c9b48a" stroke-width="2"/><path d="M8 26h32M8 34h32M18 20v6M30 26v8M18 34v8" stroke="#5a564f" stroke-width="1.5"/><path d="M14 20l4-8h12l4 8z" fill="#5c6a3e" stroke="#c9b48a" stroke-width="1.5"/><path d="M28 14h16" stroke="#3a3a36" stroke-width="3"/>`),
  fortress: SV(`<path d="M3 42V22l6-4 6 4v-6l9-6 9 6v6l6-4 6 4v20z" fill="#8c867a" stroke="#c9b48a" stroke-width="2"/><path d="M17 16a7 5 0 0 1 14 0z" fill="#5c6a3e"/><path d="M28 12h18M28 16h16" stroke="#3a3a36" stroke-width="3"/><rect x="20" y="32" width="8" height="10" rx="4" fill="#2a2823"/>`),
  mortar: SV(`<ellipse cx="22" cy="40" rx="18" ry="4" fill="#5a564f"/><path d="M14 38l6-22 6 2-4 21z" fill="#3a3a36" stroke="#c9b48a" stroke-width="1.5"/><path d="M10 38h20" stroke="#c9b48a" stroke-width="3"/><path d="M24 12q10-10 20 2" stroke="#ffcf5a" stroke-width="2" stroke-dasharray="3 3"/><circle cx="44" cy="15" r="3" fill="#e0402a"/>`),
  imortar: SV(`<ellipse cx="22" cy="40" rx="18" ry="4" fill="#5a564f"/><path d="M14 38l6-22 6 2-4 21z" fill="#3a3a36" stroke="#c9b48a" stroke-width="1.5"/><path d="M15 32l9 3M17 26l8 3" stroke="#e0402a" stroke-width="2"/><path d="M34 14c4-6 8-2 10-7 0 6-2 8 0 12-3-1-6 2-10-1z" fill="#ff8a2a"/>`),
  empmortar: SV(`<ellipse cx="22" cy="40" rx="18" ry="4" fill="#5a564f"/><path d="M14 38l6-22 6 2-4 21z" fill="#3a3a36" stroke="#66ccff" stroke-width="1.5"/><path d="M34 6l-4 8h6l-4 9" stroke="#66e0ff" stroke-width="2.5"/><circle cx="40" cy="30" r="5" stroke="#66e0ff" stroke-width="2"/><circle cx="40" cy="30" r="9" stroke="#66e0ff" stroke-width="1" opacity=".6"/>`),
  salvo: SV(`<rect x="6" y="30" width="34" height="8" rx="2" fill="#3d432f"/><g transform="rotate(-30 22 26)"><rect x="8" y="16" width="30" height="12" rx="2" fill="#71804e" stroke="#c9b48a" stroke-width="1.5"/><circle cx="36" cy="19" r="2" fill="#1c1c1c"/><circle cx="36" cy="25" r="2" fill="#1c1c1c"/><circle cx="31" cy="19" r="2" fill="#1c1c1c"/><circle cx="31" cy="25" r="2" fill="#1c1c1c"/></g><path d="M38 6l4 4M42 4l3 5" stroke="#ff9a2a" stroke-width="2"/>`),
  howitzer: SV(`<path d="M6 40l8-10h20l8 10z" fill="#3d432f"/><path d="M16 30l24-18" stroke="#3a3a36" stroke-width="5"/><path d="M18 31l12-9" stroke="#71804e" stroke-width="7"/><circle cx="12" cy="38" r="4" fill="#2a2823" stroke="#c9b48a" stroke-width="1.5"/><circle cx="36" cy="38" r="4" fill="#2a2823" stroke="#c9b48a" stroke-width="1.5"/><path d="M40 12l5-3" stroke="#ffcf5a" stroke-width="2"/>`),
  ihowitzer: SV(`<path d="M6 40l8-10h20l8 10z" fill="#3d432f"/><path d="M16 30l24-18" stroke="#3a3a36" stroke-width="5"/><path d="M18 31l12-9" stroke="#b8432c" stroke-width="7"/><path d="M38 8c3-5 6-1 8-5 0 5-2 6 0 9-3-1-5 1-8-1z" fill="#ff8a2a"/>`),
  chowitzer: SV(`<path d="M6 40l8-10h20l8 10z" fill="#3d432f"/><path d="M16 30l24-18" stroke="#3a3a36" stroke-width="5"/><path d="M18 31l12-9" stroke="#5fa8d8" stroke-width="7"/><path d="M38 8c3-5 6-1 8-5 0 5-2 6 0 9-3-1-5 1-8-1z" fill="#bfeaff"/>`),
  rhowitzer: SV(`<path d="M6 40l8-10h20l8 10z" fill="#3d432f"/><path d="M14 28l24-18M18 32l24-18" stroke="#3a3a36" stroke-width="4"/><path d="M18 31l10-7" stroke="#71804e" stroke-width="8"/><path d="M40 6l5-2M44 12l4-1" stroke="#ffcf5a" stroke-width="2"/>`),
  ahowitzer: SV(`<path d="M6 40l8-10h20l8 10z" fill="#3d432f"/><path d="M16 30l20-15" stroke="#2e2a38" stroke-width="7"/><path d="M20 27l4-3M26 23l4-3" stroke="#b060ff" stroke-width="4"/><circle cx="39" cy="11" r="7" fill="none" stroke="#b060ff" stroke-width="2.5" stroke-dasharray="9 4"/><circle cx="39" cy="11" r="3.4" fill="#120820" stroke="#e0c0ff"/>`),
  hhowitzer: SV(`<path d="M3 42l8-12h26l8 12z" fill="#3d432f"/><path d="M14 30l30-22" stroke="#2e2e2a" stroke-width="7"/><path d="M16 32l14-10" stroke="#50565e" stroke-width="10"/><text x="10" y="18" font-size="9" fill="#f0b44a" font-family="sans-serif" font-weight="bold">XL</text>`),
  plasma: SV(`<path d="M6 40l8-10h20l8 10z" fill="#3d432f"/><path d="M16 30l22-16" stroke="#3a3a40" stroke-width="7"/><path d="M20 27l4-3M26 23l4-3M32 19l4-3" stroke="#60ff90" stroke-width="3"/><circle cx="41" cy="11" r="5" fill="#9affb8" stroke="#2eaa4a" stroke-width="2"/>`),
  rbattery: SV(`<rect x="6" y="34" width="36" height="7" rx="2" fill="#3d432f"/><g transform="rotate(-28 24 26)"><rect x="5" y="16" width="12" height="14" fill="#7b7f82" stroke="#c9b48a" stroke-width="1.2"/><rect x="18" y="16" width="12" height="14" fill="#7b7f82" stroke="#c9b48a" stroke-width="1.2"/><rect x="31" y="16" width="12" height="14" fill="#7b7f82" stroke="#c9b48a" stroke-width="1.2"/><g fill="#111"><circle cx="9" cy="20" r="1.5"/><circle cx="13" cy="20" r="1.5"/><circle cx="9" cy="26" r="1.5"/><circle cx="13" cy="26" r="1.5"/><circle cx="22" cy="20" r="1.5"/><circle cx="26" cy="20" r="1.5"/><circle cx="22" cy="26" r="1.5"/><circle cx="26" cy="26" r="1.5"/><circle cx="35" cy="20" r="1.5"/><circle cx="39" cy="20" r="1.5"/><circle cx="35" cy="26" r="1.5"/><circle cx="39" cy="26" r="1.5"/></g></g><path d="M8 34h32" stroke="#e0b020" stroke-width="3" stroke-dasharray="3 3"/>`),
  smissile: SV(`<rect x="8" y="34" width="32" height="7" rx="2" fill="#3d432f"/><g transform="rotate(-30 24 24)"><rect x="4" y="27" width="38" height="3" fill="#5a5e60"/><g fill="#eef0f2" stroke="#c9b48a" stroke-width=".8"><rect x="6" y="11" width="30" height="3.4" rx="1.6"/><rect x="6" y="16" width="30" height="3.4" rx="1.6"/><rect x="6" y="21" width="30" height="3.4" rx="1.6"/></g><g fill="#3f9fe0"><path d="M36 11l5 1.7-5 1.7z"/><path d="M36 16l5 1.7-5 1.7z"/><path d="M36 21l5 1.7-5 1.7z"/></g></g>`),
  omissile: SV(`<rect x="6" y="36" width="36" height="7" rx="2" fill="#3d432f"/><rect x="8" y="22" width="5" height="14" fill="#6a6e70"/><rect x="35" y="22" width="5" height="14" fill="#6a6e70"/><g transform="rotate(-55 24 30)"><rect x="6" y="26" width="32" height="8" rx="4" fill="#2e3236" stroke="#c9b48a" stroke-width="1.2"/><path d="M38 26l8 4-8 4z" fill="#c8321e"/><path d="M14 26v8M22 26v8M30 26v8" stroke="#e0b020" stroke-width="2"/><path d="M6 26l-4-3M6 34l-4 3" stroke="#1e1e1e" stroke-width="2"/></g>`),
  icbm: SV(`<rect x="4" y="36" width="40" height="7" fill="#8c867a" stroke="#c9b48a" stroke-width="1.2"/><path d="M8 36h7M33 36h7" stroke="#e0b020" stroke-width="3"/><rect x="15" y="34" width="18" height="4" fill="#111"/><rect x="20" y="10" width="8" height="26" rx="3" fill="#dfe3e6" stroke="#c9b48a" stroke-width="1"/><path d="M20 12l4-8 4 8z" fill="#2e3236"/><path d="M20 22h8" stroke="#c8321e" stroke-width="2"/><path d="M14 34l-4-6M34 34l4-6" stroke="#bbb" stroke-width="2" opacity=".7"/>`),
  ballistic: SV(`<path d="M10 42h28" stroke="#c9b48a" stroke-width="3"/><path d="M24 4c5 6 6 12 6 30h-12c0-18 1-24 6-30z" fill="#e8e8e8" stroke="#c9b48a" stroke-width="1.5"/><path d="M18 26l-5 8h5zM30 26l5 8h-5z" fill="#b8432c"/><path d="M20 34l4 7 4-7" fill="#ff9a2a"/><rect x="20" y="12" width="8" height="3" fill="#b8432c"/>`),
  flame: SV(`<rect x="6" y="20" width="9" height="18" rx="4.5" fill="#b8432c" stroke="#c9b48a" stroke-width="1.5"/><rect x="16" y="22" width="9" height="16" rx="4.5" fill="#b8432c" stroke="#c9b48a" stroke-width="1.5"/><path d="M24 28h8" stroke="#3a3a36" stroke-width="4"/><path d="M32 28c6-8 10-2 14-8-1 7-4 9-2 14-4-2-7 2-12-2z" fill="#ff8a2a"/><path d="M33 28c4-4 6-1 9-4-1 4-2 5-1 8-3-1-5 1-8-1z" fill="#ffe680"/>`),
  viper: SV(`<rect x="8" y="30" width="32" height="9" rx="3" fill="#3d432f"/><rect x="17" y="22" width="14" height="10" fill="#71804e" stroke="#c9b48a" stroke-width="1.5"/><path d="M17 30h14" stroke="#e0b020" stroke-width="3" stroke-dasharray="2.5 2.5"/><g transform="rotate(-14 24 22)"><rect x="3" y="14" width="22" height="4.5" rx="2" fill="#e8e8e8" stroke="#c9b48a" stroke-width="1"/><path d="M25 14l5 2.25-5 2.25z" fill="#e0402a"/><rect x="25" y="20" width="0" height="0"/><rect x="23" y="24" width="22" height="4.5" rx="2" fill="#e8e8e8" stroke="#c9b48a" stroke-width="1"/><path d="M45 24l3 2.25-3 2.25z" fill="#e0402a"/><path d="M3 14l-2-2M3 18.5l-2 2" stroke="#3a3a36" stroke-width="1.5"/></g>`),
  laser: SV(`<path d="M8 34a10 7 0 0 1 20 0z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><rect x="18" y="22" width="16" height="5" rx="2.5" fill="#3a3a40" transform="rotate(-15 18 24)"/><circle cx="34" cy="19" r="3" fill="#fff2a0"/><path d="M36 18l10-3" stroke="#ffd84a" stroke-width="3"/><path d="M36 18l10-3" stroke="#fff" stroke-width="1"/><rect x="6" y="34" width="26" height="6" rx="3" fill="#3d432f"/>`),
  radar2: SV(`<path d="M24 44V28" stroke="#c9b48a" stroke-width="3"/><path d="M14 44h20" stroke="#c9b48a" stroke-width="3"/><rect x="8" y="10" width="32" height="16" rx="2" fill="#3d4a52" stroke="#c9b48a" stroke-width="2"/><path d="M14 12v12M20 12v12M26 12v12M32 12v12" stroke="#6fa8c8" stroke-width="2.5"/><path d="M40 4l4 6h-3v6h-2v-6h-3z" fill="#7fb84a"/>`),
  repair2: SV(`<path d="M8 40l14-14" stroke="#8c867a" stroke-width="6"/><path d="M20 14a8 8 0 0 0 11 11l4 4 4-4-4-4a8 8 0 0 0-11-11l5 5-3 3-4 1z" fill="#c9c2b0" stroke="#5a564f" stroke-width="1.5"/><circle cx="13" cy="14" r="8" fill="#2e8a3e" stroke="#bff08a" stroke-width="2"/><path d="M13 9v10M8 14h10" stroke="#fff" stroke-width="3"/><path d="M36 36l6-6M36 42l6-6" stroke="#ffcf5a" stroke-width="3"/>`),
  wheels: SV(`<rect x="8" y="16" width="32" height="10" rx="4" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><circle cx="14" cy="32" r="7" fill="#2a2823" stroke="#c9b48a" stroke-width="2"/><circle cx="34" cy="32" r="7" fill="#2a2823" stroke="#c9b48a" stroke-width="2"/><circle cx="14" cy="32" r="2.5" fill="#8a826e"/><circle cx="34" cy="32" r="2.5" fill="#8a826e"/>`),
  light: SV(`<rect x="8" y="28" width="32" height="8" rx="4" fill="#2a2823"/><path d="M11 28l3-6h20l3 6z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><text x="24" y="46" font-size="8" text-anchor="middle" fill="#f0b44a" font-family="sans-serif" font-weight="bold">I</text>`),
  mg: SV(`<path d="M14 32a10 7 0 0 1 20 0z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><rect x="26" y="22" width="18" height="3" rx="1.5" fill="#3a3a36"/><rect x="26" y="27" width="18" height="3" rx="1.5" fill="#3a3a36"/><rect x="10" y="32" width="28" height="6" rx="3" fill="#3d432f"/><path d="M45 20l2-2M45 31l2 2" stroke="#ffcf5a" stroke-width="2"/>`),
  truck: SV(`<rect x="4" y="18" width="24" height="16" rx="3" fill="#f0b44a" stroke="#7a5a1a" stroke-width="2"/><path d="M28 22h8l6 7v5H28z" fill="#d89a30" stroke="#7a5a1a" stroke-width="2"/><circle cx="12" cy="37" r="5" fill="#2a2823" stroke="#c9b48a" stroke-width="2"/><circle cx="34" cy="37" r="5" fill="#2a2823" stroke="#c9b48a" stroke-width="2"/><path d="M8 18l6-10h6" stroke="#555" stroke-width="3"/>`),
  prod: SV(`<path d="M5 40V22l9 6v-6l9 6v-6l9 6V12h8v28z" fill="#71804e" stroke="#c9b48a" stroke-width="2"/><rect x="34" y="6" width="4" height="7" fill="#6f6a61"/><circle cx="18" cy="35" r="5" fill="#3d432f" stroke="#f0b44a" stroke-width="2"/><path d="M18 28v2M18 40v2M11 35h2M23 35h2" stroke="#f0b44a" stroke-width="2"/><rect x="28" y="32" width="6" height="8" fill="#24221f"/>`),
};
// UI icons: original SVG drawings, same style as research icons
const SI = (inner, cls = 'ui') => `<svg class="${cls}" viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const K = '#c9b48a', OL = '#71804e', OD = '#3d432f', AM = '#f0b44a', BL = '#3f9fe0';
const UIC = {
  airfactory: SI(`<path d="M3 42V24a21 16 0 0 1 42 0v18z" fill="${OL}" stroke="${K}" stroke-width="2"/><path d="M14 42V30h20v12" fill="#2c2a26" stroke="${K}" stroke-width="1.5"/><path d="M24 26l2 6 8 4v2l-8-2-1 4 3 2v1l-4-1-4 1v-1l3-2-1-4-8 2v-2l8-4z" fill="${AM}"/>`),
  cybfactory: SI(`<rect x="4" y="18" width="40" height="24" fill="${OL}" stroke="${K}" stroke-width="2"/><rect x="8" y="10" width="6" height="10" fill="${BL}" stroke="${K}" stroke-width="1.5"/><rect x="34" y="10" width="6" height="10" fill="${BL}" stroke="${K}" stroke-width="1.5"/><circle cx="24" cy="25" r="3" fill="${AM}"/><path d="M20 29h8l-1 7h-6zM21 36l-1 5M27 36l1 5" stroke="${AM}" stroke-width="2" fill="${AM}"/>`),
  vpad: SI(`<ellipse cx="24" cy="30" rx="20" ry="11" fill="#6f6a61" stroke="${K}" stroke-width="2"/><ellipse cx="24" cy="30" rx="14" ry="7.5" fill="none" stroke="${AM}" stroke-width="2"/><path d="M18 26v8M30 26v8M18 30h12" stroke="#fff" stroke-width="2.5"/><path d="M24 4l3 8 9 5v2l-9-2-1 5 3 2v1l-5-1-5 1v-1l3-2-1-5-9 2v-2l9-5z" fill="${OL}" stroke="${K}" stroke-width="1"/>`),
  silo: SI(`<rect x="3" y="30" width="42" height="12" fill="#8c867a" stroke="${K}" stroke-width="2"/><ellipse cx="24" cy="31" rx="13" ry="4" fill="#222"/><rect x="6" y="27" width="14" height="5" fill="#6f7a52" stroke="${K}"/><rect x="28" y="27" width="14" height="5" fill="#6f7a52" stroke="${K}"/><rect x="21" y="6" width="6" height="23" rx="2" fill="#dfe3e6" stroke="${K}"/><path d="M21 8l3-6 3 6z" fill="#2e3236"/><path d="M4 42h40" stroke="#e0b020" stroke-width="2" stroke-dasharray="3 3"/>`),
  generator: SI(`<path d="M7 42c3-9 3-18 0-27h14c-3 9-3 18 0 27z" fill="#8c867a" stroke="${K}" stroke-width="2"/><path d="M24 42c3-9 3-18 0-27h14c-3 9-3 18 0 27z" fill="#a39d90" stroke="${K}" stroke-width="2"/><path d="M12 12q2-5 6-4M29 12q2-5 6-4" stroke="#ddd" stroke-width="2.5" opacity=".8"/><path d="M42 18l-6 10h5l-4 10" stroke="${AM}" stroke-width="3"/>`),
  factory: SI(`<path d="M4 42V24l10 6v-6l10 6v-6l10 6V10h8v32z" fill="${OL}" stroke="${K}" stroke-width="2"/><rect x="8" y="34" width="5" height="4" fill="${AM}"/><rect x="17" y="34" width="5" height="4" fill="${AM}"/><rect x="26" y="34" width="5" height="4" fill="${AM}"/><path d="M36 6q3-3 6-1" stroke="#ccc" stroke-width="2"/>`),
  lab: SI(`<rect x="6" y="22" width="26" height="18" rx="2" fill="#9ab0b8" stroke="${K}" stroke-width="2"/><rect x="9" y="26" width="20" height="5" fill="${BL}"/><rect x="32" y="14" width="10" height="26" rx="4" fill="#c9ced2" stroke="${K}" stroke-width="2"/><path d="M32 22h10M32 30h10" stroke="#60e0ff" stroke-width="2.5"/><rect x="10" y="16" width="16" height="6" fill="#7d8a90" stroke="${K}" stroke-width="1.5"/><rect x="4" y="40" width="40" height="4" rx="1" fill="${OD}"/>`),
  tower: SI(`<rect x="15" y="20" width="18" height="22" fill="#8c867a" stroke="${K}" stroke-width="2"/><rect x="12" y="16" width="24" height="5" fill="${OD}" stroke="${K}" stroke-width="1.5"/><path d="M17 16a7 6 0 0 1 14 0z" fill="${OL}"/><path d="M29 12l14-4" stroke="#3a3a36" stroke-width="4"/><rect x="21" y="27" width="6" height="3" fill="#1c1c1c"/>`),
  hq: SI(`<path d="M6 42V22h36v20z" fill="${OL}" stroke="${K}" stroke-width="2"/><path d="M4 22l20-12 20 12z" fill="#5c6a3e" stroke="${K}" stroke-width="2"/><rect x="20" y="30" width="8" height="12" fill="${OD}"/><rect x="10" y="27" width="6" height="5" fill="${AM}"/><rect x="32" y="27" width="6" height="5" fill="${AM}"/><path d="M24 10V3" stroke="${K}" stroke-width="2"/><path d="M24 3h8l-2 3 2 3h-8" fill="#c0392b"/>`),
  truck: SI(`<rect x="4" y="18" width="24" height="16" rx="3" fill="${AM}" stroke="#7a5a1a" stroke-width="2"/><path d="M28 22h8l6 7v5H28z" fill="#d89a30" stroke="#7a5a1a" stroke-width="2"/><rect x="31" y="24" width="6" height="5" fill="#9ad4ff"/><circle cx="12" cy="37" r="5" fill="#2a2823" stroke="${K}" stroke-width="2"/><circle cx="34" cy="37" r="5" fill="#2a2823" stroke="${K}" stroke-width="2"/><path d="M8 18l6-10h6" stroke="#555" stroke-width="3"/>`),
  tank: SI(`<rect x="4" y="29" width="40" height="11" rx="5.5" fill="#2a2823" stroke="${K}" stroke-width="1.5"/><circle cx="12" cy="34.5" r="2.5" fill="#6b6658"/><circle cx="24" cy="34.5" r="2.5" fill="#6b6658"/><circle cx="36" cy="34.5" r="2.5" fill="#6b6658"/><path d="M7 29q2-8 8-8h18q6 0 8 8z" fill="${OL}" stroke="${K}" stroke-width="2"/><path d="M15 21a9 7 0 0 1 18 0z" fill="#5c6a3e" stroke="${K}" stroke-width="1.5"/><path d="M30 17l15-4" stroke="#3a3a36" stroke-width="3.5"/>`),
  design: SI(`<circle cx="24" cy="24" r="9" fill="${OD}" stroke="${K}" stroke-width="2"/><path d="M24 6v6M24 36v6M6 24h6M36 24h6M11 11l4 4M33 33l4 4M11 37l4-4M33 15l4-4" stroke="${K}" stroke-width="4"/><circle cx="24" cy="24" r="3.5" fill="${AM}"/>`),
  army: SI(`<path d="M10 38L34 8M38 38L14 8" stroke="#d8d8d8" stroke-width="4"/><path d="M6 34l8 8M42 34l-8 8" stroke="${AM}" stroke-width="5"/><path d="M30 8h6v6M18 8h-6v6" stroke="#d8d8d8" stroke-width="2.5"/>`),
  box: SI(`<rect x="7" y="9" width="34" height="28" rx="3" stroke="${BL}" stroke-width="3" stroke-dasharray="6 4"/><path d="M26 24l14 6-6 2 5 7-3 2-5-7-4 5z" fill="#fff" stroke="#333" stroke-width="1.5"/>`),
  base: SI(`<circle cx="24" cy="24" r="16" stroke="${K}" stroke-width="2.5"/><circle cx="24" cy="24" r="8" stroke="${AM}" stroke-width="2.5"/><path d="M24 2v10M24 36v10M2 24h10M36 24h10" stroke="${K}" stroke-width="3"/><circle cx="24" cy="24" r="2.5" fill="${AM}"/>`),
  energy: SI(`<path d="M28 3L10 27h12l-4 18 20-26H26z" fill="${AM}" stroke="#7a5a1a" stroke-width="2"/>`),
  units: SI(`<path d="M6 30q0-20 18-20t18 20z" fill="${OL}" stroke="${K}" stroke-width="2"/><path d="M3 30h42" stroke="${K}" stroke-width="3"/><path d="M14 22q10-6 20 0" stroke="#90a060" stroke-width="2"/>`),
  clock: SI(`<circle cx="24" cy="26" r="16" fill="#2a2823" stroke="${K}" stroke-width="3"/><path d="M24 26V16M24 26l7 5" stroke="${AM}" stroke-width="3"/><path d="M19 5h10M24 5v5" stroke="${K}" stroke-width="3"/>`),
  pause: SI(`<rect x="13" y="10" width="7" height="28" rx="2" fill="${K}"/><rect x="28" y="10" width="7" height="28" rx="2" fill="${K}"/>`),
  amove: SI(`<path d="M6 40L30 16" stroke="#d8d8d8" stroke-width="4"/><path d="M26 10h14v14" stroke="${AM}" stroke-width="4"/><path d="M4 34l10 10" stroke="${AM}" stroke-width="4"/>`),
  stop: SI(`<rect x="11" y="11" width="26" height="26" rx="4" fill="#c0392b" stroke="#f5c0b0" stroke-width="2"/>`),
  ok: SI(`<path d="M9 25l10 10 20-22" stroke="#bff08a" stroke-width="5"/>`),
  no: SI(`<path d="M12 12l24 24M36 12L12 36" stroke="#ffc0b0" stroke-width="5"/>`),
  enemy: SI(`<path d="M24 5c-10 0-16 7-16 16 0 6 3 9 6 11v6h20v-6c3-2 6-5 6-11 0-9-6-16-16-16z" fill="#c9c2b0" stroke="#7a2a1a" stroke-width="2"/><circle cx="17" cy="22" r="4.5" fill="#7a1a10"/><circle cx="31" cy="22" r="4.5" fill="#7a1a10"/><path d="M20 38v5M24 38v5M28 38v5" stroke="#7a2a1a" stroke-width="2"/>`),
  wall: SI(`<path d="M4 42V14h40v28z" fill="#8c867a" stroke="${K}" stroke-width="2"/><path d="M4 14h40v4H4z" fill="#3c3e3a"/><path d="M16 18v24M28 18v24M40 18v24" stroke="#6c675e" stroke-width="1.5"/><path d="M9 26h5M21 26h5M33 26h5" stroke="#141414" stroke-width="2"/>`),
  citadel: SI(`<path d="M3 43V20h7v-6h6v6h16v-6h6v6h7v23z" fill="#8c867a" stroke="${K}" stroke-width="2"/><rect x="15" y="9" width="18" height="11" fill="#6c675e" stroke="${K}" stroke-width="2"/><path d="M9 28h6M33 28h6M19 15h10" stroke="#141414" stroke-width="2"/><rect x="19" y="32" width="10" height="11" fill="#3c3e3a"/><path d="M33 9V2" stroke="#333" stroke-width="1.5"/><circle cx="33" cy="2" r="1.5" fill="#ff3020"/>`),
  pump: SI(`<path d="M8 40h32M14 40l6-24h8l6 24" stroke="${K}" stroke-width="3"/><rect x="18" y="8" width="12" height="8" fill="${OD}"/>`),
};
const BIC = t => UIC[t] || '';
{ const inner = svg => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const BASEI = { mg: RICON.mg, cannon: RICON.cannon, flame: RICON.flame, rockets: RICON.rockets, laser: RICON.laser, art: RICON.howitzer, armor: RICON.armor, engine: RICON.engine, hardpoint: RICON.hardpoint, power: UIC.generator, rspeed: UIC.lab, prod: RICON.prod };
  for (const [id, u] of Object.entries(UPG)) { const mk = id.match(/(\d)$/)[1]; const lvl = u.kind === 'up' ? (+mk) : +mk; const badge = u.kind === 'dmg' ? '#e0402a' : u.kind === 'rof' ? '#3f9fe0' : '#7fb84a';
    RICON[id] = SV(`<g transform="translate(2 4) scale(.82)">${inner(BASEI[u.base])}</g><circle cx="38" cy="10" r="9" fill="${badge}" stroke="#fff" stroke-width="1.5"/><text x="38" y="14" font-size="${u.kind === 'up' ? 9 : 10}" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="bold">${u.kind === 'dmg' ? '+' : u.kind === 'rof' ? '»' : '▲'}</text><text x="38" y="45" font-size="9" text-anchor="middle" fill="#f0b44a" font-family="sans-serif" font-weight="bold">${['I', 'II', 'III', 'IV'][lvl - 1] || ''}</text>`); } }
for (const [k, r] of [['repairbay', 'repair'], ['radartower', 'radar'], ['ptrap', 'traps'], ['pwall', 'hardpoint']]) UIC[k] = RICON[r].replace('class="ric"', 'class="ui"');
for (const k in BD) if (BD[k].cls) UIC[k] = RICON[BD[k].tw] ? RICON[BD[k].tw].replace('class="ric"', 'class="ui"') : UIC.tower;
for (const k in BD) if (BD[k].cls) BD[k].cost = DCLASS[BD[k].cls].cost + WP[BD[k].tw].cost * 2;
for (const k in WP) WP[k].id = k;
// new technologies: 3D pictures rendered from their models (assets/ricons)
for (const id of NEWT) RICON[id] = '<img class="ric r3d" alt="" src="ricons/' + id + '.webp">';
for (const [k, r] of [['aatower', 'aa'], ['rwall', 'rwall'], ['jammer', 'jam'], ['mine', 'mines'], ['minefield', 'minefield'], ['gate', 'gate'], ['domeart', 'domeart'], ['cybunker', 'cybunker'], ['twintower', 'twinmg'], ['biggen', 'biggen'], ['depot', 'depot'], ['modfab', 'modfab'], ['earthfab', 'earthfab'], ['rockfab', 'rockfab'], ['hangar', 'hangar'], ['hospital', 'hospital'], ['launchpad', 'launch'], ['zenit', 'lance']]) UIC[k] = RICON[r].replace('class="ric r3d"', 'class="ui r3d"');
// air & cyborg rules
const FACT_TYPES = new Set(['factory', 'airfactory', 'cybfactory', 'modfab', 'earthfab', 'rockfab']);
const FT_ALIAS = { modfab: 'factory', earthfab: 'factory', rockfab: 'factory' }, FT = t => FT_ALIAS[t] || t;
const CYB_WP = ['mg', 'cannon', 'flame', 'rockets', 'laser'], DRONE_WP = ['mg', 'rockets', 'laser'], VTOL_WP = ['mg', 'cannon', 'rockets', 'viper', 'laser', 'bomb', 'fbomb', 'cbomb', 'abomb', 'hbomb'];
CYB_WP.push('sniper'); DRONE_WP.push('kamikaze');
const VAMMO = { mg: 10, cannon: 4, rockets: 4, viper: 2, laser: 6, bomb: 2, fbomb: 2, cbomb: 2, abomb: 1, hbomb: 1 }; // VTOL attack runs before it must return to a rearming pad
const VTOL_ALT = 11, DRONE_ALT = 5.5;
const facFor = d => d.pr === 'legs' ? 'cybfactory' : PR[d.pr] && PR[d.pr].air ? 'airfactory' : 'factory';
function validDesign(d) { const c = CH[d.ch], p = PR[d.pr]; if (!c || !p || !WP[d.wp]) return false;
  if (c.only ? c.only !== d.pr : (d.pr === 'legs' || d.pr === 'rotor')) return false;
  if (d.pr === 'legs') return CYB_WP.includes(d.wp); if (d.pr === 'rotor') return DRONE_WP.includes(d.wp); if (d.pr === 'vtol') return VTOL_WP.includes(d.wp); return WP[d.wp].kind !== 'bomb' && !WP[d.wp].only; }
const canHitAir = w => !!w.aa || (!w.art && ['mg', 'rocket', 'laser'].includes(w.kind)); // like classic RTS: cannons, flamers and artillery cannot hit aircraft in flight
const flying = e => !!(e.air && e.alt > 1.5);
function mkTeam(i) { return { i, energy: 500, tech: new Set(['light', 'wheels', 'mg', 'truck']), researching: new Set(), hpMul: 1, spdMul: 1, prodMul: 1, shpMul: 1, powMul: 1, rsMul: 1, dmg: {}, rof: {}, units: 0, inc: 0 }; }
const TEAMS = [mkTeam(0), mkTeam(1)];

function unitStats(d, team) {
  const T = TEAMS[team], c = CH[d.ch], p = PR[d.pr], w = WP[d.wp];
  const cost = c.cost + p.cost + w.cost;
  return { hp: Math.round(c.hp * p.hp * T.hpMul * (d.wp === 'truck' ? 0.8 : 1)), speed: BASE_SPEED * c.spd * p.spd * T.spdMul, cost, w, range: (w.range || 0) * (w.range < 9999 ? (T.rngMul || 1) : 1), time: 3 + cost / 16 };
}
function designName(d) { return d.wp === 'truck' && d.ch === 'light' && d.pr === 'wheels' ? 'Constructor' : `${PR[d.pr].name}·${CH[d.ch].name}·${WP[d.wp].name}`; }

// ================= GEOMETRY CACHES =================
const geoCache = {};
const MSL_GEO = {};
function missileGeo(kind) {
  if (MSL_GEO[kind]) return MSL_GEO[kind];
  const K = { rocket: [0.045, 0xeeeeee, 0xc8321e, 0x3a3a36, 0xc8321e], viper: [0.05, 0xeeeeee, 0xc8321e, 0x3a3a36, 0xc8321e], seeker: [0.04, 0x7d8a5c, 0x3f9fe0, 0x3a3a36, 0xcdbf92],
    salvo: [0.06, 0xb8bcc0, 0xc8321e, 0x3a3a36, 0x5a5e60], orizont: [0.065, 0x5f6a48, 0xc8321e, 0x2e3328, 0xcdbf92], ballistic: [0.08, 0xe8e8e8, 0xb8432c, 0xb8432c, 0x3a3a36], icbm: [0.075, 0xdfe3e6, 0x2e3236, 0x3a3a36, 0xc8321e] }[kind] || [0.05, 0xeeeeee, 0xc8321e, 0x333333, 0xc8321e];
  const [r, body, nose, fin, band] = K, B = new Builder(), bl = 0.78;
  B.add(G.cyl16, r, bl, r, 0, -0.5 + bl / 2, 0, body);                                     // body (built along +y)
  if (kind === 'icbm') B.add(G.sph, r, (1 - bl) * 0.9, r, 0, -0.5 + bl, 0, body);              // rounded oval nose, same colour as the body
  else B.add(G.cone, r, 1 - bl, r, 0, -0.5 + bl + (1 - bl) / 2, 0, nose);                    // nose
  for (const k of kind === 'orizont' ? [0.22, 0.42, 0.62] : [0.55]) B.add(G.cyl16, r * 1.04, 0.035, r * 1.04, 0, -0.5 + bl * k, 0, band);
  B.add(G.cyl16, r * 0.8, 0.04, r * 0.8, 0, -0.5 - 0.01, 0, 0x222222);                       // nozzle
  for (let f = 0; f < 4; f++) { const a = f * Math.PI / 2 + Math.PI / 4; B.box(0.012, 0.16, r * 2.6, Math.sin(a) * r * 1.6, -0.42, Math.cos(a) * r * 1.6, fin, 0, a, 0); }
  if (kind === 'orizont' || kind === 'ballistic') for (let f = 0; f < 4; f++) { const a = f * Math.PI / 2 + Math.PI / 4; B.box(0.008, 0.08, r * 1.6, Math.sin(a) * r * 1.2, 0.05, Math.cos(a) * r * 1.2, fin, 0, a, 0); }
  const g = B.build(); g.rotateX(Math.PI / 2); return MSL_GEO[kind] = g;
}
function wpMini(tb, wp, s, T, x, y, z) { // compact weapon for cyborgs and drones, barrel along +z
  const P2 = Math.PI / 2;
  if (wp === 'mg') { tb.box(0.16 * s, 0.18 * s, 0.55 * s, x, y, z, 0x2a2a2a); for (const sx of [-1, 1]) tb.add(G.cyl6, 0.035 * s, 0.6 * s, 0.035 * s, x + sx * 0.05 * s, y, z + 0.55 * s, 0x111111, P2, 0, 0); tb.box(0.08 * s, 0.2 * s, 0.12 * s, x, y - 0.17 * s, z + 0.05 * s, 0x3a3a36); }
  else if (wp === 'cannon') { tb.box(0.22 * s, 0.22 * s, 0.6 * s, x, y, z, T.dark); tb.add(G.cyl16, 0.07 * s, 0.95 * s, 0.07 * s, x, y, z + 0.75 * s, 0x2e3128, P2, 0, 0); tb.add(G.cyl16, 0.09 * s, 0.14 * s, 0.09 * s, x, y, z + 1.2 * s, 0x1a1a1a, P2, 0, 0); }
  else if (wp === 'flame') { tb.add(G.cyl16, 0.12 * s, 0.5 * s, 0.12 * s, x, y, z, 0xa83a26, P2, 0, 0); tb.add(G.cyl10, 0.05 * s, 0.5 * s, 0.05 * s, x, y, z + 0.45 * s, 0x3a3a36, P2, 0, 0); tb.add(G.cone, 0.08 * s, 0.14 * s, 0.08 * s, x, y, z + 0.75 * s, 0x1a1a1a, -P2, 0, 0); tb.box(0.04 * s, 0.04 * s, 0.04 * s, x, y - 0.06 * s, z + 0.78 * s, 0x66ccff); }
  else if (wp === 'rockets') { tb.box(0.34 * s, 0.3 * s, 0.7 * s, x, y, z + 0.1 * s, T.body); tb.box(0.36 * s, 0.06 * s, 0.72 * s, x, y + 0.12 * s, z + 0.1 * s, T.acc); for (const ox of [-0.08, 0.08]) for (const oy of [-0.07, 0.07]) { tb.add(G.cyl6, 0.055 * s, 0.06 * s, 0.055 * s, x + ox * s, y + oy * s, z + 0.47 * s, 0x111111, P2, 0, 0); tb.add(G.cone, 0.045 * s, 0.08 * s, 0.045 * s, x + ox * s, y + oy * s, z + 0.5 * s, 0xc8321e, P2, 0, 0); } }
  else { tb.box(0.18 * s, 0.2 * s, 0.55 * s, x, y, z, 0x3a3a36); tb.add(G.cyl16, 0.05 * s, 0.75 * s, 0.05 * s, x, y, z + 0.6 * s, 0x9adfff, P2, 0, 0); tb.add(G.sph, 0.08 * s, 0.08 * s, 0.08 * s, x, y, z + 0.98 * s, 0x66e0ff); for (let k = 0; k < 3; k++) tb.add(G.cyl16, 0.08 * s, 0.03 * s, 0.08 * s, x, y, z + (0.35 + k * 0.15) * s, T.acc, P2, 0, 0); }
}
function smallUnitGeo(d, T, s, B, tb) {
  if (d.pr === 'legs') { // armoured cyborg infantry: pelvis on the body, legs animated separately, torso turns with the weapon
    const hy = 1.25 * s, heavy = d.ch === 'hcyborg';
    B.box(0.6 * s, 0.26 * s, 0.38 * s, 0, hy, 0, T.dark); B.box(0.62 * s, 0.06 * s, 0.4 * s, 0, hy + 0.1 * s, 0, T.acc);
    const lg = new Builder(); lg.uvScale = 1.1; const lw = heavy ? 1.25 : 1;
    lg.box(0.22 * s * lw, 0.62 * s, 0.26 * s * lw, 0, -0.32 * s, 0, T.body); lg.add(G.sph, 0.15 * s * lw, 0.15 * s, 0.15 * s, 0, -0.64 * s, 0.06 * s, T.acc);
    lg.box(0.19 * s * lw, 0.58 * s, 0.24 * s * lw, 0, -0.93 * s, -0.02 * s, T.dark); lg.box(0.26 * s * lw, 0.12 * s, 0.42 * s, 0, -1.2 * s, 0.07 * s, 0x2a2a26);
    const tb2 = tb; const ty = hy + 0.1 * s;
    tb2.box(0.72 * s, 0.72 * s, 0.46 * s, 0, 0.38 * s, 0, T.body); tb2.camo(0.74 * s, 0.6 * s, 0.48 * s, 0, 0.36 * s, 0, 0, 4);
    tb2.box(0.6 * s, 0.32 * s, 0.1 * s, 0, 0.5 * s, 0.24 * s, T.dark); tb2.box(0.62 * s, 0.07 * s, 0.11 * s, 0, 0.34 * s, 0.25 * s, T.acc);
    tb2.box(0.5 * s, 0.55 * s, 0.26 * s, 0, 0.42 * s, -0.34 * s, 0x3a3f2c); tb2.add(G.cyl6, 0.02 * s, 0.6 * s, 0.02 * s, -0.18 * s, 0.95 * s, -0.4 * s, 0x222222);
    tb2.add(G.sph, 0.2 * s, 0.22 * s, 0.22 * s, 0, 0.92 * s, 0.02 * s, T.dark); tb2.box(0.28 * s, 0.07 * s, 0.1 * s, 0, 0.94 * s, 0.19 * s, 0x3fb0ff);
    for (const sx of [-1, 1]) { tb2.add(G.sph, (heavy ? 0.24 : 0.17) * s, 0.15 * s, (heavy ? 0.24 : 0.17) * s, sx * 0.44 * s, 0.7 * s, 0, heavy ? T.acc : T.dark);
      tb2.box(0.15 * s, 0.5 * s, 0.16 * s, sx * 0.44 * s, 0.4 * s, 0.1 * s, T.body, -0.6, 0, 0); }
    wpMini(tb2, d.wp, s * (heavy ? 1.25 : 1), T, 0.42 * s, 0.32 * s, 0.38 * s);
    return { body: B.build(), tur: tb2.build(), turY: ty, msl: null, legGeo: lg.build(), hips: [[-0.17 * s, hy, 0], [0.17 * s, hy, 0]] };
  }
  // quad-rotor drone
  const by = 0.45 * s;
  B.add(G.sph, 0.5 * s, 0.28 * s, 0.75 * s, 0, by, 0, T.body); B.add(G.sph, 0.42 * s, 0.1 * s, 0.6 * s, 0, by + 0.2 * s, -0.05 * s, T.dark);
  B.box(0.52 * s, 0.05 * s, 0.1 * s, 0, by + 0.05 * s, 0.68 * s, T.acc); B.box(0.2 * s, 0.06 * s, 0.05 * s, 0, by + 0.1 * s, 0.74 * s, 0x3fb0ff);
  const rot = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * 0.95 * s, z = sz * 0.95 * s; const a = Math.atan2(x, z);
    B.box(0.09 * s, 0.07 * s, 1.25 * s, x / 2, by + 0.05 * s, z / 2, T.dark, 0, a, 0); B.add(G.cyl16, 0.12 * s, 0.2 * s, 0.12 * s, x, by + 0.1 * s, z, 0x2a2a2a);
    B.add(G.cyl16, 0.48 * s, 0.03 * s, 0.48 * s, x, by + 0.02 * s, z, T.acc); B.box(0.05 * s, 0.05 * s, 0.05 * s, x, by - 0.02 * s, z, sz > 0 ? 0x40ff60 : 0xff3020);
    rot.push([x, by + 0.24 * s, z]); }
  for (const sx of [-1, 1]) { B.box(0.04 * s, 0.35 * s, 0.04 * s, sx * 0.3 * s, by - 0.25 * s, 0, 0x333333); B.box(0.05 * s, 0.04 * s, 0.8 * s, sx * 0.3 * s, by - 0.42 * s, 0, 0x2a2a2a); }
  const bl = new Builder(); bl.box(0.95 * s, 0.015 * s, 0.09 * s, 0, 0, 0, 0x1a1a1a); bl.box(0.09 * s, 0.015 * s, 0.95 * s, 0, 0, 0, 0x1a1a1a); bl.add(G.cyl16, 0.06 * s, 0.05 * s, 0.06 * s, 0, 0.01 * s, 0, 0x8e8e88);
  tb.add(G.sph, 0.18 * s, 0.18 * s, 0.18 * s, 0, 0, 0.2 * s, 0x2a2a2a); tb.add(G.sph, 0.07 * s, 0.07 * s, 0.07 * s, 0, 0, 0.36 * s, 0x3fb0ff);
  wpMini(tb, d.wp, s, T, 0, -0.08 * s, 0.1 * s);
  return { body: B.build(), tur: tb.build(), turY: by - 0.22 * s, msl: null, rotors: rot, bladeGeo: bl.build() };
}
function unitGeo(d, team) {
  const key = d.ch + d.pr + d.wp + team + (d.bld ? 'b' : '') + (d.only || ''); if (geoCache[key]) return geoCache[key]; { const lw = WP[d.wp] && WP[d.wp].look, lp = PR[d.pr] && PR[d.pr].look; if (lw || lp) return geoCache[key] = unitGeo({ ...d, wp: lw || d.wp, pr: lp || d.pr }, team); }
  const hu = CH[d.ch].hue; const tn = (c, k) => new THREE.Color(c).lerp(new THREE.Color(hu), 0.65).multiplyScalar(k).getHex(); const tk = hu ? 1 : 1;
  const T = CH[d.ch].gold ? { ...TEAMC[team], body: 0xd4a832, dark: 0x5e4c1c } : hu ? { ...TEAMC[team], body: tn(TEAMC[team].body, 1), dark: tn(TEAMC[team].dark, 0.55) } : TEAMC[team], s = CH[d.ch].size, B = new Builder(), tb = new Builder(); B.uvScale = tb.uvScale = 1.1;
  if (d.pr === 'rotor' || d.pr === 'legs') return geoCache[key] = smallUnitGeo(d, T, s, B, tb);
  const VT = d.pr === 'vtol'; const HULL_L = { omissile: 3.9, ballistic: 3.3, hhowitzer: 3.3, rbattery: 3.1, salvo: 3.0, smissile: 2.9, howitzer: 2.9, ihowitzer: 2.9, chowitzer: 2.9, ahowitzer: 2.9, rhowitzer: 2.9, plasma: 2.8 }; const L = (VT ? 3.5 : d.pr === 'wheels' || d.pr === 'tracks' || d.pr === 'halftrack' || d.pr === 'hover' ? (HULL_L[d.wp] || 2.4) : 2.4) * s * (d.pr === 'hover' ? 1.2 : 1), W = (VT ? 1.0 : 1.65) * s, H = (d.pr === 'tracks' || d.pr === 'halftrack' ? 0.6 : 0.72) * s; const PI2 = Math.PI / 2;
  let by, msl = null;
  B.mute = d.only === 'ch' || d.only === 'wp';   // designer icons: 'ch' = body alone, 'pr' = running gear alone, 'wp' = weapon alone
  const wheel = (r, wd, x, y, z, sx) => { // chunky off-road tyre: tread rings, deep rim, coloured hub
    B.add(G.cyl16, r, wd, r, x, y, z, 0x1b1a18, 0, 0, PI2);
    for (const o of [-0.36, 0, 0.36]) B.add(G.cyl16, r * 1.04, wd * 0.16, r * 1.04, x + o * wd, y, z, 0x262421, 0, 0, PI2);
    B.add(G.cyl16, r * 0.62, wd * 1.04, r * 0.62, x, y, z, 0x8e8e88, 0, 0, PI2);
    B.add(G.cyl16, r * 0.4, wd * 1.1, r * 0.4, x, y, z, T.acc, 0, 0, PI2);
    B.add(G.sph, r * 0.18, wd * 0.25, r * 0.18, x + sx * wd * 0.58, y, z, 0xcfcfc8, 0, 0, PI2);
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; B.box(0.04 * s, r * 0.08, r * 0.08, x + sx * wd * 0.54, y + Math.sin(a) * r * 0.5, z + Math.cos(a) * r * 0.5, 0x3a3a36); } };
  if (d.pr === 'wheels') {
    const r = 0.5 * s; by = r * 0.9 + H / 2 + 0.05; const xs = W / 2 + 0.08 * s;
    const zs = d.ch === 'light' || d.ch === 'scout' ? [-L * 0.32, L * 0.32] : [-L * 0.37, 0, L * 0.37];
    for (const z of zs) for (const sx of [-1, 1]) wheel(r, 0.36 * s, sx * xs, r, z, sx);
    for (const sx of [-1, 1]) { B.add(G.cyl16, 0.36 * s, L * 0.98, 0.2 * s, sx * (W / 2 - 0.02), by - H * 0.12, 0, T.dark, PI2, 0, 0); B.box(0.05 * s, 0.05 * s, L * 0.9, sx * (W / 2 + 0.15 * s), by - H * 0.02, 0, T.acc); } // fenders + stripe
  } else if (d.pr === 'halftrack') {
    const r = 0.46 * s, th = 0.56 * s, tr = th / 2; by = Math.max(r * 0.9, th * 0.78) + H / 2 + 0.03; const xs = W / 2 + 0.1 * s;
    for (const sx of [-1, 1]) {
      wheel(r, 0.34 * s, sx * xs, r, L * 0.34, sx);
      const x = sx * (W / 2 + 0.14 * s), z0 = -L * 0.16;
      B.box(0.46 * s, th, L * 0.5, x, tr, z0, 0x262421);
      B.add(G.cyl16, tr, 0.46 * s, tr, x, tr, z0 + L * 0.25, 0x262421, 0, 0, PI2); B.add(G.cyl16, tr, 0.46 * s, tr, x, tr, z0 - L * 0.25, 0x262421, 0, 0, PI2);
      for (let k = 0; k < 3; k++) B.add(G.cyl16, tr * 0.66, 0.5 * s, tr * 0.66, x, tr * 0.9, z0 - L * 0.17 + k * L * 0.17, 0x8e8e88, 0, 0, PI2);
      for (let k = 0; k < 9; k++) B.box(0.48 * s, 0.05 * s, 0.07 * s, x, th + 0.005, z0 - L * 0.24 + k * L * 0.06, 0x3a3833);
      B.add(G.cyl16, 0.3 * s, L * 0.98, 0.16 * s, x, Math.max(th, r * 1.6) * 0.9 + 0.02, 0, T.dark, PI2, 0, 0);
      B.box(0.05 * s, 0.05 * s, L * 0.9, sx * (W / 2 + 0.33 * s), by - H * 0.05, 0, T.acc);
    }
  } else if (d.pr === 'spider') { // six armoured walking legs: hip joints on the hull sides, thigh rising to a knee, shin down to a spiked foot
    const hipY = 0.95 * s, kx = 0.75 * s, ky = 0.5 * s, fx2 = 0.45 * s; by = hipY + 0.1 * s;
    B.box(W * 0.8, 0.3 * s, L * 0.7, 0, hipY - 0.05 * s, 0, T.dark);   // belly plate carrying the leg joints
    for (const sx of [-1, 1]) for (const [zk, sp] of [[-0.36, 1.08], [0, 1], [0.36, 1.08]]) {
      const z = zk * L, hx = sx * (W / 2 - 0.05 * s), kX = hx + sx * kx * sp, kY = hipY + ky, fX = kX + sx * fx2 * sp;
      const l1 = Math.hypot(kx * sp, ky), a1 = Math.atan2(ky, kx * sp) * sx, l2 = Math.hypot(fx2 * sp, kY), a2 = -Math.atan2(kY, fx2 * sp) * sx;
      B.add(G.sph, 0.2 * s, 0.2 * s, 0.2 * s, hx, hipY, z, 0x3a3a36);                                  // hip joint
      B.box(l1, 0.2 * s, 0.22 * s, (hx + kX) / 2, (hipY + kY) / 2, z, T.body, 0, 0, a1);                 // thigh (armoured)
      B.add(G.sph, 0.15 * s, 0.15 * s, 0.15 * s, kX, kY, z, 0x3a3a36);                                  // knee
      B.box(l2, 0.13 * s, 0.15 * s, (kX + fX) / 2, kY / 2, z, 0x4a4a46, 0, 0, a2);                        // shin
      B.add(G.cyl10, 0.09 * s, 0.22 * s, 0.09 * s, fX, 0.1 * s, z, 0x222222); }                          // foot pad
  } else if (d.pr === 'tracks') {
    const th = 0.62 * s, tr = th / 2; by = th * 0.75 + H / 2;
    for (const sx of [-1, 1]) {
      const x = sx * (W / 2 + 0.15 * s);
      B.box(0.5 * s, th, L * 0.86, x, tr, 0, 0x262421);
      B.add(G.cyl16, tr, 0.5 * s, tr, x, tr, L * 0.43, 0x262421, 0, 0, PI2); B.add(G.cyl16, tr, 0.5 * s, tr, x, tr, -L * 0.43, 0x262421, 0, 0, PI2);
      for (let k = 0; k < 5; k++) B.add(G.cyl16, tr * 0.62, 0.53 * s, tr * 0.62, x, tr * 0.9, -L * 0.36 + k * L * 0.18, 0x4a473f, 0, 0, PI2);
      B.add(G.cyl16, 0.3 * s, L * 0.98, 0.14 * s, x, th + 0.02, 0, T.dark, PI2, 0, 0); // rounded track guard
    }
  } else if (d.pr === 'vtol') { // gunship: swept wings, twin lift-jet nacelles, twin tail fins, landing struts
    by = 0.75 + H / 2;
    for (const sx of [-1, 1]) {
      B.box(W * 1.25, 0.09 * s, L * 0.36, sx * W * 0.95, by + H * 0.05, -L * 0.04, T.body, 0, sx * 0.18, 0); B.box(0.16 * s, 0.1 * s, L * 0.3, sx * W * 1.55, by + H * 0.05, -L * 0.1, T.acc);
      B.add(G.cyl16, 0.24 * s, L * 0.55, 0.24 * s, sx * W * 0.78, by - H * 0.05, -L * 0.04, T.dark, Math.PI / 2, 0, 0);
      B.add(G.cyl16, 0.26 * s, 0.08 * s, 0.26 * s, sx * W * 0.78, by - H * 0.05, L * 0.24, 0x8e8e88, Math.PI / 2, 0, 0);
      B.add(G.cyl16, 0.17 * s, 0.1 * s, 0.17 * s, sx * W * 0.78, by - H * 0.05, -L * 0.32, 0x1a1a1a, Math.PI / 2, 0, 0);
      B.box(0.07 * s, 0.6 * s, 0.45 * s, sx * W * 0.32, by + H * 0.6, -L * 0.42, T.dark, 0, 0, sx * 0.3);
      B.box(0.1 * s, 0.05 * s, 0.4 * s, sx * W * 0.34, by + H * 0.9, -L * 0.44, T.acc, 0, 0, sx * 0.3);
      B.add(G.cyl6, 0.04 * s, 0.7 * s, 0.04 * s, sx * W * 0.35, by - H / 2 - 0.3 * s, L * 0.2, 0x333333); B.add(G.cyl6, 0.04 * s, 0.7 * s, 0.04 * s, sx * W * 0.35, by - H / 2 - 0.3 * s, -L * 0.25, 0x333333);
      B.box(0.08 * s, 0.05 * s, L * 0.6, sx * W * 0.35, by - H / 2 - 0.62 * s, 0, 0x2a2a2a); }
    B.box(W * 0.5, 0.25 * s, L * 0.22, 0, by + H * 0.55, L * 0.26, 0x9fd3e6); // cockpit canopy
    B.add(G.cone, W * 0.42, L * 0.2, H * 0.42, 0, by, L * 0.59, T.body, Math.PI / 2, 0, 0); // pointed nose
  } else {
    by = 0.6 + H / 2;   // long hover skirt: straight sides with rounded bow and stern, dark rubber skirt below, side air vents
    const sw = W * 1.12, sl = L * 1.02;
    B.box(sw, 0.36, sl - sw * 0.5, 0, 0.34, 0, T.dark); for (const sz of [-1, 1]) B.add(G.cyl16, sw * 0.5, 0.36, sw * 0.32, 0, 0.34, sz * (sl - sw * 0.5) / 2, T.dark);
    B.box(sw * 1.04, 0.14, sl - sw * 0.5, 0, 0.12, 0, 0x2a2622); for (const sz of [-1, 1]) B.add(G.cyl16, sw * 0.52, 0.14, sw * 0.34, 0, 0.12, sz * (sl - sw * 0.5) / 2, 0x2a2622);
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) B.box(0.04 * s, 0.16, 0.22 * s, sx * sw * 0.5, 0.36, -L * 0.2 + k * L * 0.2, 0x1a1a18);
  }
  B.mute = d.only === 'pr' || d.only === 'wp';
  // modern angular hull: sloped glacis, flat deck, angled rear
  B.add(G.hull, W * 0.98, H, L, 0, by, 0, T.body);
  B.add(G.hull, W * 0.7, H * 0.12, L * 0.5, 0, by + H * 0.5, -L * 0.18, T.dark); // engine deck
  for (let k = 0; k < 4; k++) B.box(W * 0.6, 0.03, 0.06 * s, 0, by + H * 0.57, -L * 0.36 + k * L * 0.07, 0x22241c); // grille slats
  B.box(W * 0.9, 0.05 * s, L * 0.02, 0, by + H * 0.1, L * 0.47, T.acc); // glacis team line
  if (d.pr !== 'vtol') { // ribbed armour: raised bands across the hull, pale trim along the upper edges
    const hi = new THREE.Color(T.body).multiplyScalar(1.22).getHex(), lo = new THREE.Color(T.body).multiplyScalar(0.72).getHex();
    for (let k = 0; k < 7; k++) { const z = -L * 0.4 + k * L * 0.125;
      for (const sx of [-1, 1]) { B.box(0.07 * s, H * 0.62, 0.11 * s, sx * W * 0.495, by + H * 0.02, z, hi); B.box(0.072 * s, H * 0.62, 0.03 * s, sx * W * 0.497, by + H * 0.02, z - 0.07 * s, lo); } }
    for (let k = 0; k < 3; k++) { const z = L * 0.09 + k * L * 0.1; B.box(W * 0.9, 0.06 * s, 0.11 * s, 0, by + H * 0.52, z, hi); B.box(W * 0.9, 0.065 * s, 0.03 * s, 0, by + H * 0.52, z - 0.07 * s, lo); }
    for (const sx of [-1, 1]) B.box(0.06 * s, 0.05 * s, L * 0.92, sx * W * 0.47, by + H * 0.5, 0, 0xd6d4c8); }
  if (d.pr === 'tracks') for (const sx of [-1, 1]) { // armoured side skirts
    const x = sx * (W / 2 + 0.36 * s);
    B.box(0.07 * s, H * 0.62, L * 0.92, x, by - H * 0.18, 0.02 * s, T.body, 0, 0, sx * 0.06);
    for (let k = 0; k < 5; k++) B.box(0.08 * s, H * 0.6, 0.03 * s, x, by - H * 0.18, -L * 0.37 + k * L * 0.185, T.dark);
    B.box(0.09 * s, 0.06 * s, L * 0.9, x, by + H * 0.12, 0, T.acc);
  }
  // body-specific shapes
  if (d.ch === 'scout') { B.box(W * 0.45, 0.06 * s, L * 0.22, 0, by + H * 0.52, L * 0.12, 0x9fd3e6); B.add(G.cyl6, 0.02, 0.9 * s, 0.02, W * 0.3, by + H + 0.4 * s, -L * 0.35, 0x222222); }
  if (d.ch === 'assault') {
    for (const sx of [-1, 1]) { B.box(0.08 * s, H * 0.8, L * 0.72, sx * (W * 0.5 + 0.03 * s), by + H * 0.05, 0.05 * s, T.dark, 0, 0, -sx * 0.28); for (let k = 0; k < 4; k++) B.add(G.sph, 0.04 * s, 0.04 * s, 0.04 * s, sx * (W * 0.53 + 0.03 * s), by + H * 0.1, -L * 0.25 + k * L * 0.17, 0x8a826e); }
    B.box(W * 0.92, 0.08 * s, L * 0.2, 0, by + H * 0.3, L * 0.42, T.dark, 0.6, 0, 0);
  }
  if (d.ch === 'titan') {
    B.add(G.hull, W * 1.04, H * 0.35, L * 0.86, 0, by + H * 0.55, -L * 0.04, T.dark);
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) B.box(0.14 * s, H * 0.5, L * 0.19, sx * (W * 0.5 + 0.1 * s), by + H * 0.02, -L * 0.31 + k * L * 0.21, T.body);
    B.box(W * 0.5, 0.22 * s, 0.25 * s, 0, by + H * 0.45, -L * 0.48, 0x2a2a2a);
  }
  if (d.ch === 'nova') {
    B.add(G.sph, W * 0.4, H * 0.42, L * 0.34, 0, by + H * 0.5, -L * 0.14, 0x22323c);
    for (const sx of [-1, 1]) { B.box(0.05 * s, 0.06 * s, L * 0.86, sx * W * 0.5, by + H * 0.18, 0, 0x66e0ff); B.add(G.cone, 0.13 * s, 0.4 * s, 0.13 * s, sx * W * 0.32, by, -L * 0.55, 0x66e0ff, -PI2, 0, 0); }
    B.box(W * 0.72, 0.06 * s, 0.05 * s, 0, by + H * 0.22, L * 0.5, 0x66e0ff);
  }
  if (d.wp !== 'truck' && d.ch !== 'nova') {
    for (const sx of [-1, 1]) B.box(0.22 * s, 0.26 * s, 0.14 * s, sx * W * 0.3, by + H * 0.55, -L * 0.47, 0x4a5a2a); // jerrycans
  }
  for (const sx of [-1, 1]) B.box(0.16 * s, 0.1 * s, 0.05 * s, sx * W * 0.36, by + H * 0.08, L * 0.5, 0xfff2c0); // LED headlights
  for (const sx of [-1, 1]) B.box(0.1 * s, 0.06 * s, 0.03 * s, sx * W * 0.38, by + H * 0.1, -L * 0.5, 0xff3020); // tail lights
  const top = by + H / 2 + 0.05;
  if (WP[d.wp].kind === 'bomb') { // bombs hung under the belly on a pylon
    const w = WP[d.wp], by2 = -H - 0.3 * s, n = w.big ? 1 : 3, r = (w.big ? 0.32 : 0.17) * s, len = (w.big ? 1.9 : 0.95) * s, col = w.fire ? 0xa83a26 : w.freeze ? 0x5fa8d8 : w.vortex ? 0x5a3a86 : w.big ? 0x2e3236 : 0x3d432f;
    tb.box(W * 0.5, 0.12 * s, L * 0.5, 0, by2 + r + 0.08 * s, 0, T.dark);
    for (let i = 0; i < n; i++) { const x = n === 1 ? 0 : (i - 1) * 0.42 * s;
      tb.add(G.cyl16, r, len, r, x, by2, 0, col, Math.PI / 2, 0, 0); tb.add(G.sph, r, r, r * 1.6, x, by2, len / 2, col); tb.add(G.cone, r * 0.8, r * 1.6, r * 0.8, x, by2, -len / 2 - r * 0.7, col, -Math.PI / 2, 0, 0);
      for (const a of [0, Math.PI / 2]) tb.box(a ? 0.02 * s : r * 2.6, a ? r * 2.6 : 0.02 * s, 0.3 * s, x, by2, -len / 2 - r * 0.9, 0x3a3a36);
      tb.add(G.cyl16, r * 1.04, 0.08 * s, r * 1.04, x, by2, len * 0.2, w.fire ? 0xf0b44a : w.freeze ? 0xeaf6ff : 0xc8321e, Math.PI / 2, 0, 0); }
  } else if (d.wp === 'mg') {
    tb.add(G.dome, 0.5 * s, 0.45 * s, 0.55 * s, 0, 0.02, 0, T.body); tb.add(G.cyl16, 0.52 * s, 0.08, 0.57 * s, 0, 0.05, 0, T.acc);
    tb.add(G.sph, 0.18 * s, 0.18 * s, 0.18 * s, 0, 0.3 * s, 0.45 * s, T.dark);
    for (const sx of [-1, 1]) tb.add(G.cyl16, 0.06 * s, 1.1 * s, 0.06 * s, sx * 0.12 * s, 0.28 * s, 0.95 * s, 0x1a1a1a, PI2, 0, 0);
  } else if (d.wp === 'cannon') {
    const KX = 1.32, KY = 1.22, KZ = 1.12; // larger, wider turret; barrels keep their round section
    const TC = { box: (w, h, dd, x, y, z, c, rx, ry, rz) => tb.box(w * KX, h * KY, dd * KZ, x * KX, y * KY, z * KZ, c, rx, ry, rz),
      add: (g, w, h, dd, x, y, z, c, rx, ry, rz) => rx || ry || rz ? tb.add(g, w * 1.15, h * KZ, dd * 1.15, x * KX, y * KY, z * KZ, c, rx, ry, rz) : tb.add(g, w * KX, h * KY, dd * KZ, x * KX, y * KY, z * KZ, c, rx, ry, rz) };
    // modern MBT turret: arrow-shaped wedge armour, bustle, long smoothbore gun
    tb.add(G.cyl16, 0.95 * s, 0.14 * s, 0.95 * s, 0, 0.0, -0.1 * s, T.dark); // heavy turret ring
    for (const sx of [-1, 1]) { // bolted side armour modules and stowage boxes
      TC.box(0.16 * s, 0.36 * s, 1.5 * s, sx * 0.72 * s, 0.2 * s, -0.25 * s, T.body, 0, 0, sx * 0.12);
      for (let k = 0; k < 4; k++) TC.box(0.17 * s, 0.32 * s, 0.03 * s, sx * 0.72 * s, 0.2 * s, -0.85 * s + k * 0.4 * s, T.dark, 0, 0, sx * 0.12);
      TC.box(0.22 * s, 0.2 * s, 0.5 * s, sx * 0.62 * s, 0.32 * s, -1.0 * s, 0x4a5a2a); }
    TC.box(0.62 * s, 0.42 * s, 0.34 * s, 0, 0.22 * s, 0.9 * s, T.dark); // massive gun mantlet
    TC.box(0.66 * s, 0.06 * s, 0.36 * s, 0, 0.45 * s, 0.9 * s, T.acc);
    TC.add(G.wedge, 1.38 * s, 0.4 * s, 1.8 * s, 0, 0.02, -0.05 * s, T.body);
    TC.add(G.wedge, 1.0 * s, 0.06 * s, 1.3 * s, 0, 0.44 * s, -0.12 * s, T.dark); // roof plate
    TC.box(1.0 * s, 0.32 * s, 0.55 * s, 0, 0.2 * s, -1.05 * s, T.body); // bustle
    for (let k = 0; k < 3; k++) TC.box(1.08 * s, 0.03 * s, 0.03 * s, 0, 0.22 * s + k * 0.08 * s, -1.35 * s, 0x2a2a2a); // bustle rack
    TC.box(1.27 * s, 0.05 * s, 0.9 * s, 0, 0.3 * s, -0.1 * s, T.acc); // team band
    // gun: mantlet, barrel with thermal sleeve, fume extractor, muzzle reference
    TC.box(0.42 * s, 0.3 * s, 0.25 * s, 0, 0.22 * s, 0.86 * s, T.dark);
    TC.add(G.cyl16, 0.085 * s, 1.0 * s, 0.085 * s, 0, 0.24 * s, 1.45 * s, 0x2e3128, Math.PI / 2, 0, 0);   // barrel, muzzle about level with the hull front
    TC.add(G.cyl16, 0.11 * s, 0.4 * s, 0.11 * s, 0, 0.24 * s, 1.15 * s, T.dark, Math.PI / 2, 0, 0);
    TC.add(G.cyl16, 0.14 * s, 0.22 * s, 0.14 * s, 0, 0.24 * s, 1.42 * s, T.dark, Math.PI / 2, 0, 0);
    TC.add(G.cyl16, 0.1 * s, 0.28 * s, 0.1 * s, 0, 0.24 * s, 1.68 * s, T.dark, Math.PI / 2, 0, 0);
    TC.add(G.cyl16, 0.1 * s, 0.1 * s, 0.1 * s, 0, 0.24 * s, 1.97 * s, 0x1a1a1a, Math.PI / 2, 0, 0);
    TC.box(0.08 * s, 0.07 * s, 0.1 * s, 0, 0.35 * s, 1.9 * s, 0x1a1a1a);
    // sights, cupola, smoke dischargers, antenna
    TC.box(0.26 * s, 0.22 * s, 0.24 * s, 0.32 * s, 0.58 * s, -0.2 * s, T.dark); TC.box(0.2 * s, 0.12 * s, 0.03 * s, 0.32 * s, 0.6 * s, -0.07 * s, 0x3fb0ff);
    TC.box(0.24 * s, 0.18 * s, 0.22 * s, -0.36 * s, 0.53 * s, 0.25 * s, T.dark); TC.box(0.18 * s, 0.1 * s, 0.03 * s, -0.36 * s, 0.55 * s, 0.37 * s, 0x3fb0ff);
    TC.add(G.cyl16, 0.18 * s, 0.1 * s, 0.18 * s, -0.25 * s, 0.49 * s, -0.45 * s, T.dark);
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) TC.add(G.cyl10, 0.045 * s, 0.22 * s, 0.045 * s, sx * 0.6 * s, 0.32 * s + k * 0.07 * s, 0.1 * s, 0x2a2a2a, Math.PI / 2 - 0.5, sx * 0.5, 0);
    TC.add(G.cyl6, 0.02, 1.3 * s, 0.02, -0.45 * s, 0.95 * s, -0.8 * s, 0x222222, -0.12, 0, 0);
  } else if (d.wp === 'viper') { // pivot block with two side arms, each carrying a pair of long missiles
    tb.add(G.cyl16, 0.45 * s, 0.14 * s, 0.45 * s, 0, 0.07 * s, 0, T.dark); tb.add(G.cyl16, 0.47 * s, 0.04 * s, 0.47 * s, 0, 0.15 * s, 0, T.acc);
    tb.box(0.55 * s, 0.42 * s, 0.75 * s, 0, 0.38 * s, -0.05 * s, T.body); tb.camo(0.57 * s, 0.42 * s, 0.75 * s, 0, 0.38 * s, -0.05 * s, 0, 5); tb.box(0.5 * s, 0.1 * s, 0.6 * s, 0, 0.62 * s, -0.1 * s, T.dark);
    tb.hazard(0.55 * s, 0.1 * s, 0, 0.3 * s, 0.33 * s, 'z', 1); tb.box(0.16 * s, 0.08 * s, 0.03 * s, 0.12 * s, 0.5 * s, 0.33 * s, 0x3fb0ff);
    const a = 0.22, ca = Math.cos(a), sa = Math.sin(a);
    for (const sx of [-1, 1]) { const ax = sx * 0.62 * s;
      tb.box(0.36 * s, 0.1 * s, 0.14 * s, sx * 0.4 * s, 0.48 * s, 0, T.acc);                       // arm
      tb.box(0.42 * s, 0.08 * s, 1.5 * s, ax, 0.5 * s + 0.1 * s * sa, 0.15 * s, T.body, -a, 0, 0); tb.camo(0.42 * s, 0.1 * s, 1.5 * s, ax, 0.5 * s + 0.1 * s * sa, 0.15 * s, -a, 4);   // rail
      tb.hazard(0.42 * s, 0.06 * s, ax, 0.45 * s - 0.6 * s * sa, 0.15 * s - 0.6 * s * ca, 'z', -1);
      { const y = 0.64 * s, z = 0.12 * s, L = 1.75 * s;   // both missiles sealed in one camouflaged canister per arm, closed front cap
        tb.box(0.42 * s, 0.26 * s, L, ax, y, z, 0x5f6a48, -a, 0, 0); tb.camo(0.44 * s, 0.28 * s, L + 0.02 * s, ax, y, z, -a, 6);
        tb.box(0.44 * s, 0.28 * s, 0.05 * s, ax, y + sa * L / 2, z + ca * L / 2, 0x3a3d30, -a, 0, 0);
        for (const k of [-0.3, 0.3]) tb.box(0.45 * s, 0.29 * s, 0.04 * s, ax, y + sa * L * k, z + ca * L * k, 0x3a3a30, -a, 0, 0); } }
  } else if (d.wp === 'rockets') {
    tb.add(G.dome, 0.42 * s, 0.35 * s, 0.42 * s, 0, 0.02, 0, T.dark);
    for (const sx of [-1, 1]) {
      // camouflaged launch pod: olive box with splinter camo, dark front frame and 2x2 tube mouths
      const x = sx * 0.44 * s, a = 0.25, fy = 0.5 * s + Math.sin(a) * 0.56 * s, fz = 0.1 * s + Math.cos(a) * 0.56 * s;
      tb.box(0.6 * s, 0.56 * s, 1.1 * s, x, 0.5 * s, 0.1 * s, 0x6f7a52, -a, 0, 0); tb.camo(0.62 * s, 0.58 * s, 1.1 * s, x, 0.5 * s, 0.1 * s, -a, 5);
      tb.box(0.64 * s, 0.6 * s, 0.06 * s, x, fy, fz, 0x3a3d30, -a, 0, 0);
      for (const ox of [-0.13, 0.13]) for (const oy of [-0.13, 0.13]) tb.add(G.cyl16, 0.1 * s, 0.04 * s, 0.1 * s, x + ox * s, fy + oy * s * Math.cos(a), fz + 0.03 * s - oy * s * Math.sin(a), 0x111111, PI2 - a, 0, 0);
    }
  } else if (WP[d.wp].art && d.wp !== 'mortar') {
    const w = WP[d.wp], A = w.art; const tint = w.fire ? 0xb8432c : w.freeze ? 0xd8e6ee : w.emp ? 0x3f9fe0 : w.plasma ? 0x2eaa4a : w.vortex ? 0x5a3a86 : T.body;
    if (A === 'mortar') {
      tb.add(G.cyl16, 0.55 * s, 0.12 * s, 0.55 * s, 0, 0.06 * s, 0, 0x5a564f); tb.add(G.cyl16, 0.57 * s, 0.05 * s, 0.57 * s, 0, 0.14 * s, 0, T.acc); tb.box(1.0 * s, 0.32 * s, 0.34 * s, 0, 0.3 * s, -0.5 * s, 0x6f7a52); tb.camo(1.0 * s, 0.34 * s, 0.34 * s, 0, 0.3 * s, -0.5 * s, 0, 4); for (const sx of [-1, 1]) { tb.box(0.3 * s, 0.3 * s, 0.7 * s, sx * 0.55 * s, 0.25 * s, -0.1 * s, 0x6f7a52); tb.camo(0.3 * s, 0.32 * s, 0.7 * s, sx * 0.55 * s, 0.25 * s, -0.1 * s, 0, 3); }
      tb.add(G.cyl16, 0.17 * s, 1.1 * s, 0.17 * s, 0, 0.6 * s, 0.2 * s, 0x34342e, 0.75, 0, 0); for (let k = 0; k < 2; k++) tb.add(G.cyl16, 0.2 * s, 0.08 * s, 0.2 * s, 0, (0.45 + k * 0.3) * s, (0.08 + k * 0.28) * s, tint, 0.75, 0, 0);
      if (w.emp) for (const sx of [-1, 1]) tb.add(G.sph, 0.12 * s, 0.12 * s, 0.12 * s, sx * 0.4 * s, 0.3 * s, -0.3 * s, 0x66e0ff);
      else tb.box(0.6 * s, 0.3 * s, 0.35 * s, 0, 0.25 * s, -0.4 * s, w.fire ? 0xa83a26 : 0x6a5a3a);
    } else if (A === 'salvo') {
      tb.add(G.cyl16, 0.5 * s, 0.15 * s, 0.5 * s, 0, 0.08 * s, 0, T.dark);
      const tube = (x, y, z, r, L, a, c) => tb.add(G.cyl16, r, L, r, x, y, z, c, Math.PI / 2 - a, 0, 0);
      if (d.wp === 'rbattery') { // heavy launcher: one big box of 4 x 8 open tubes on a swivel cradle, olive green
        const a = 0.42, ca = Math.cos(a), sa = Math.sin(a), P = (x, y, z) => [x, 0.95 * s + y * ca + z * sa, -0.3 * s - y * sa + z * ca];
        const BW = 2.0 * s, BH = 1.05 * s, BL = 2.3 * s;
        tb.box(1.4 * s, 0.4 * s, 1.3 * s, 0, 0.25 * s, -0.45 * s, T.dark);                                            // swivel base
        for (const sx of [-1, 1]) { tb.box(0.14 * s, 0.75 * s, 0.7 * s, sx * 0.62 * s, 0.6 * s, -0.4 * s, 0x4a4a46); tb.add(G.cyl10, 0.07 * s, 1.0 * s, 0.07 * s, sx * 0.3 * s, 0.6 * s, 0.25 * s, 0xb8b8b0, 0.75, 0, 0); }
        { const [x, y, z] = P(0, 0, 0); tb.box(BW, BH, BL, x, y, z, 0x5e6a3e, -a, 0, 0); tb.camo(BW + 0.02 * s, BH + 0.02 * s, BL + 0.02 * s, x, y, z, -a, 14); }   // launcher box, camouflaged
        for (const zz of [-0.95, -0.2, 0.55]) { const [x, y, z] = P(0, 0, zz * s); tb.box(BW + 0.06 * s, BH + 0.06 * s, 0.08 * s, x, y, z, 0x4b5530, -a, 0, 0); } // frame ribs
        { const [x, y, z] = P(0, BH / 2 + 0.04 * s, -0.2 * s); tb.box(BW * 0.9, 0.05 * s, BL * 0.8, x, y, z, 0x4b5530, -a, 0, 0); }
        { const [x, y, z] = P(0, 0, BL / 2); tb.box(BW - 0.04 * s, BH - 0.04 * s, 0.04 * s, x, y, z, 0x4b5530, -a, 0, 0); } // front face
        { const [x, y, z] = P(0, 0, BL / 2 + 0.03 * s); tb.box(BW - 0.02 * s, BH - 0.02 * s, 0.05 * s, x, y, z, 0x5f6a48, -a, 0, 0); tb.camo(BW, BH, 0.07 * s, x, y, z, -a, 6); }   // closed camouflage front cover
        for (const yy of [-0.3, 0.3]) { const [x, y, z] = P(0, yy * s, BL / 2 + 0.06 * s); tb.box(BW * 0.96, 0.04 * s, 0.03 * s, x, y, z, 0x3a3a30, -a, 0, 0); }   // cover straps
        { const [x, y, z] = P(BW / 2 + 0.06 * s, 0.1 * s, 0.3 * s); tb.box(0.08 * s, 0.4 * s, 0.6 * s, x, y, z, T.acc, -a, 0, 0); }                 // team marking plate
      } else if (d.wp === 'smissile') { // camouflaged launch box: 2x2 canisters, seeker tips peeking out of the openings
        const a = 0.45, ca = Math.cos(a), sa = Math.sin(a), P = (x, y, z) => [x, 0.78 * s + y * ca + z * sa, 0.05 * s - y * sa + z * ca];
        tb.box(1.0 * s, 0.45 * s, 0.8 * s, 0, 0.3 * s, -0.25 * s, 0x5f6a48); tb.camo(1.0 * s, 0.47 * s, 0.8 * s, 0, 0.3 * s, -0.25 * s, 0, 5); tb.hazard(1.0 * s, 0.12 * s, 0, 0.26 * s, 0.155 * s, 'z', 1);
        for (const sx of [-1, 1]) tb.box(0.1 * s, 0.7 * s, 0.4 * s, sx * 0.5 * s, 0.55 * s, -0.15 * s, 0x3a3a36);
        { const [x, y, z] = P(0, 0, 0); tb.box(1.0 * s, 0.86 * s, 2.0 * s, x, y, z, 0x6f7a52, -a, 0, 0); tb.camo(1.0 * s, 0.88 * s, 2.0 * s, x, y, z, -a, 8); }
        { const [x, y, z] = P(0, 0.45 * s, -0.2 * s); tb.box(0.7 * s, 0.06 * s, 0.9 * s, x, y, z, 0x4f5f3c, -a, 0, 0); }                 // top hatch
        for (const zz of [-0.6, 0.6]) { const [x, y, z] = P(0, 0, zz * s); tb.box(1.04 * s, 0.9 * s, 0.1 * s, x, y, z, T.acc, -a, 0, 0); } // reinforcing ribs in team colour
        { const [x, y, z] = P(0, 0, 1.0 * s); tb.box(1.0 * s, 0.86 * s, 0.04 * s, x, y, z, 0x2e3328, -a, 0, 0); }                         // front face
        { const [x, y, z] = P(0, 0, 1.03 * s); tb.box(0.98 * s, 0.84 * s, 0.05 * s, x, y, z, 0x5f6a48, -a, 0, 0); tb.camo(1.0 * s, 0.86 * s, 0.07 * s, x, y, z, -a, 4); }   // closed camouflage front cover
      } else if (d.wp === 'omissile') { // transporter-erector: one long canister lying along the whole (lengthened) hull, raised a little at the back pivot
        const a = 0.2, L = 3.9 * s, ca = Math.cos(a), sa = Math.sin(a), pz = -1.85 * s, py = 0.55 * s;
        const at = k => [0, py + sa * L * k, pz + ca * L * k];
        tb.box(1.5 * s, 0.3 * s, 1.0 * s, 0, 0.18 * s, -1.6 * s, 0x4f5a3c);                                                  // pivot deck at the rear
        for (const sx of [-1, 1]) tb.box(0.14 * s, 0.5 * s, 0.6 * s, sx * 0.6 * s, 0.4 * s, -1.75 * s, 0x3a3a36);             // pivot brackets
        { const [x, y, z] = at(0.62); tb.box(0.9 * s, 0.25 * s, 0.3 * s, x, 0.3 * s, z, 0x3a3a36); tb.add(G.cyl10, 0.07 * s, 0.6 * s, 0.07 * s, 0, 0.5 * s, z, 0xb8b8b0); } // front rest + ram
        const [cx, cy, cz] = at(0.5);
        tb.box(1.05 * s, 0.95 * s, L, cx, cy, cz, 0x56603e, -a, 0, 0); tb.camo(1.07 * s, 0.97 * s, L + 0.02 * s, cx, cy, cz, -a, 12);   // canister
        for (const k of [0.12, 0.38, 0.64, 0.9]) { const [x, y, z] = at(k); tb.box(1.11 * s, 1.01 * s, 0.1 * s, x, y, z, 0x34382a, -a, 0, 0); } // dark steel straps
        { const [x, y, z] = at(1.005); tb.box(0.95 * s, 0.85 * s, 0.05 * s, x, y, z, 0x2e3328, -a, 0, 0); }                    // front cap
        { const [x, y, z] = at(-0.005); tb.box(0.95 * s, 0.85 * s, 0.05 * s, x, y, z, 0x2e3328, -a, 0, 0); }                   // rear cap
        msl = { kind: 'orizont', x: cx, y: cy, z: cz, a, len: L * 0.92 };
      } else if (w.big) { // launcher pod: a big camouflaged box raised steeply on hydraulic rams, the missile sealed inside
        const a = 0.95, ca = Math.cos(a), sa = Math.sin(a), PL = 2.7 * s, P = (y, z) => [0.6 * s + y * ca + z * sa, -0.9 * s - y * sa + z * ca];
        tb.box(1.3 * s, 0.35 * s, 1.4 * s, 0, 0.2 * s, -0.6 * s, 0x5f6a48); tb.camo(1.32 * s, 0.37 * s, 1.42 * s, 0, 0.2 * s, -0.6 * s, 0, 5);  // turntable deck
        for (const sx of [-1, 1]) { tb.add(G.cyl10, 0.08 * s, 1.5 * s, 0.08 * s, sx * 0.45 * s, 0.75 * s, -0.2 * s, 0xb8b8b0, 0.6, 0, 0); tb.add(G.cyl10, 0.12 * s, 0.7 * s, 0.12 * s, sx * 0.45 * s, 0.5 * s, -0.45 * s, 0x3a3a36, 0.6, 0, 0); } // rams
        { const [y, z] = P(0, PL / 2); tb.box(1.25 * s, 0.95 * s, PL, 0, y, z, 0x5f6a48, -a, 0, 0); tb.camo(1.27 * s, 0.97 * s, PL + 0.02 * s, 0, y, z, -a, 12); }
        for (const k of [0.15, 0.5, 0.85]) { const [y, z] = P(0, PL * k); tb.box(1.3 * s, 1.0 * s, 0.08 * s, 0, y, z, 0x3a3a30, -a, 0, 0); }   // frame ribs
        { const [y, z] = P(0, PL + 0.02 * s); tb.box(1.2 * s, 0.9 * s, 0.06 * s, 0, y, z, 0x5f6a48, -a, 0, 0); tb.camo(1.22 * s, 0.92 * s, 0.08 * s, 0, y, z, -a, 4); }   // closed camouflage top hatch
        { const [y, z] = P(0, PL * 0.62); msl = { kind: 'ballistic', x: 0, y, z, a, len: 2.3 * s }; } }
      else { // multiple rocket launcher on open rails: a big tilted frame, two tiers of eight rails, a long rocket on each
        const a = 0.42, ca = Math.cos(a), sa = Math.sin(a), P = (x, y, z) => [x, 0.78 * s + y * ca + z * sa, -0.15 * s - y * sa + z * ca];
        const W = 0.84 * s, RL = 2.5 * s;
        tb.box(1.2 * s, 0.3 * s, 1.1 * s, 0, 0.18 * s, -0.2 * s, 0x5f6a48); tb.camo(1.22 * s, 0.32 * s, 1.12 * s, 0, 0.18 * s, -0.2 * s, 0, 5); tb.hazard(1.2 * s, 0.1 * s, 0, 0.18 * s, 0.355 * s, 'z', 1);
        for (const sx of [-1, 1]) { tb.box(0.12 * s, 0.55 * s, 0.7 * s, sx * 0.5 * s, 0.5 * s, -0.35 * s, 0x4a4a46); tb.add(G.cyl10, 0.05 * s, 0.9 * s, 0.05 * s, sx * 0.35 * s, 0.55 * s, 0.25 * s, 0xb8b8b0, 0.9, 0, 0); }
        for (const sx of [-1, 1]) { const [x, y, z] = P(sx * W, 0.1 * s, 0); tb.box(0.08 * s, 0.16 * s, RL + 0.1 * s, x, y, z, 0x6f7a52, -a, 0, 0); tb.camo(0.1 * s, 0.18 * s, RL + 0.1 * s, x, y, z, -a, 4); }          // side beams
        for (const zz of [-1.05, -0.1, 0.85]) { const [x, y, z] = P(0, -0.1 * s, zz * s); tb.box(2 * W + 0.1 * s, 0.08 * s, 0.1 * s, x, y, z, zz > 0 ? T.acc : 0x3a3a36, -a, 0, 0); } // cross members
        { const [x, y, z] = P(0, 0.12 * s, -0.1 * s); tb.box(2 * W, 0.04 * s, 0.1 * s, x, y, z, 0x3a3a36, -a, 0, 0); }
        // the rocket pack is fully hidden under camouflage covers: top, sides and a front flap
        { const [x, y, z] = P(0, 0.42 * s, 0); tb.box(2 * W + 0.14 * s, 0.06 * s, RL, x, y, z, 0x5f6a48, -a, 0, 0); tb.camo(2 * W + 0.16 * s, 0.08 * s, RL + 0.02 * s, x, y, z, -a, 14); }
        for (const sx of [-1, 1]) { const [x, y, z] = P(sx * (W + 0.05 * s), 0.17 * s, 0); tb.box(0.05 * s, 0.5 * s, RL, x, y, z, 0x5f6a48, -a, 0, 0); tb.camo(0.07 * s, 0.52 * s, RL + 0.02 * s, x, y, z, -a, 7); }
        { const [x, y, z] = P(0, 0.17 * s, RL / 2); tb.box(2 * W + 0.12 * s, 0.5 * s, 0.05 * s, x, y, z, 0x5f6a48, -a, 0, 0); tb.camo(2 * W + 0.14 * s, 0.52 * s, 0.07 * s, x, y, z, -a, 5); }
        { const [x, y, z] = P(0, -0.08 * s, 0); tb.box(2 * W + 0.12 * s, 0.05 * s, RL, x, y, z, 0x4f5a3c, -a, 0, 0); }
        for (const zz of [-0.7, 0.2, 1.0]) { const [x, y, z] = P(0, 0.46 * s, zz * s); tb.box(2 * W + 0.2 * s, 0.03 * s, 0.05 * s, x, y, z, 0x3a3a30, -a, 0, 0); } // tie-down straps
      }
    } else if (d.wp === 'hhowitzer') { // one long heavy barrel on a big armoured cradle, splinter camouflage
      const ang = 0.5, Lb = 3.1 * s, rr = 0.18 * s, CAMO = [0x8fa284, 0xcdbf92, 0x5e7058, 0x9ab6b8];
      const along = (k, ox) => [ox, 0.62 * s + Math.sin(ang) * Lb * k, 0.05 * s + Math.cos(ang) * Lb * k];
      tb.add(G.cyl16, 0.7 * s, 0.16 * s, 0.7 * s, 0, 0.08 * s, 0, 0x4a4a46); tb.add(G.cyl16, 0.72 * s, 0.05 * s, 0.72 * s, 0, 0.17 * s, 0, T.acc);
      tb.box(1.25 * s, 0.75 * s, 1.1 * s, 0, 0.55 * s, -0.05 * s, CAMO[0], -0.18, 0, 0);
      for (const sx of [-1, 1]) { tb.box(0.1 * s, 0.85 * s, 1.2 * s, sx * 0.66 * s, 0.6 * s, 0, CAMO[2], -0.18, 0, 0); tb.add(G.cyl16, 0.2 * s, 0.14 * s, 0.2 * s, sx * 0.72 * s, 0.62 * s, 0.05 * s, 0x3a3a36, 0, 0, Math.PI / 2); }
      for (let i = 0; i < 9; i++) { const c = CAMO[i % 4]; tb.add(G.sph, 0.22 * s, 0.05 * s, 0.18 * s, (i % 3 - 1) * 0.42 * s, 0.4 * s + (i % 2) * 0.32 * s, (i / 9 - 0.5) * 0.9 * s, c, 0, i, 0); }
      for (const ox of [0]) {
        const [x0, y0, z0] = along(0.5, ox * s); tb.add(G.cyl16, rr, Lb, rr, x0, y0, z0, 0x3a4436, Math.PI / 2 - ang, 0, 0);
        const [x1, y1, z1] = along(0.18, ox * s); tb.add(G.cyl16, rr * 1.65, Lb * 0.3, rr * 1.65, x1, y1, z1, T.acc, Math.PI / 2 - ang, 0, 0);
        for (const k of [0.45, 0.68]) { const [xc, yc, zc] = along(k, ox * s); tb.add(G.cyl16, rr * 1.2, 0.12 * s, rr * 1.2, xc, yc, zc, CAMO[(k * 10 | 0) % 4], Math.PI / 2 - ang, 0, 0); }
        const [x2, y2, z2] = along(1.0, ox * s); tb.add(G.cyl16, rr * 1.5, 0.28 * s, rr * 1.5, x2, y2, z2, 0x2a2a26, Math.PI / 2 - ang, 0, 0);
        const [x3, y3, z3] = along(0.3, ox * s); tb.add(G.cyl10, rr * 0.45, Lb * 0.35, rr * 0.45, x3, y3 - 0.2 * s, z3, 0xb8b8b0, Math.PI / 2 - ang, 0, 0); // recoil cylinder
      }
      tb.box(1.0 * s, 0.4 * s, 0.6 * s, 0, 0.45 * s, -0.75 * s, 0x5a5a3a); for (let k = 0; k < 4; k++) tb.add(G.cyl10, 0.07 * s, 0.4 * s, 0.07 * s, -0.3 * s + k * 0.2 * s, 0.75 * s, -0.75 * s, 0xc9a23a);
      tb.add(G.cyl6, 0.02, 1.0 * s, 0.02, 0.55 * s, 1.3 * s, -0.5 * s, 0x222222);
    } else {
      // enclosed armoured gun house, long barrel with bore evacuator and muzzle brake, warning stripes
      const L = (w.big ? 2.7 : 2.2) * s, rr = (w.big ? 0.14 : 0.1) * s, ang = 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
      const py = 0.6 * s, pz = 0.5 * s, along = (k, ox) => [ox, py + sa * L * k, pz + ca * L * k], R = Math.PI / 2 - ang;
      tb.add(G.cyl16, 0.6 * s, 0.14 * s, 0.6 * s, 0, 0.07 * s, 0, T.dark); tb.add(G.cyl16, 0.62 * s, 0.04 * s, 0.62 * s, 0, 0.15 * s, 0, T.acc);
      tb.box(1.0 * s, 0.5 * s, 1.15 * s, 0, 0.42 * s, -0.1 * s, T.body); tb.camo(1.02 * s, 0.5 * s, 1.15 * s, 0, 0.42 * s, -0.1 * s, 0, 7);                       // gun house
      tb.box(1.0 * s, 0.34 * s, 0.4 * s, 0, 0.5 * s, 0.52 * s, T.body, -0.55, 0, 0); tb.camo(1.0 * s, 0.36 * s, 0.4 * s, 0, 0.5 * s, 0.52 * s, -0.55, 3);            // sloped glacis
      tb.box(0.94 * s, 0.08 * s, 1.1 * s, 0, 0.7 * s, -0.12 * s, T.dark); tb.box(1.04 * s, 0.07 * s, 1.2 * s, 0, 0.66 * s, -0.1 * s, T.acc);                       // roof + team band
      tb.add(G.cyl16, 0.16 * s, 0.1 * s, 0.16 * s, 0.25 * s, 0.78 * s, -0.35 * s, T.dark); tb.box(0.14 * s, 0.08 * s, 0.03 * s, -0.3 * s, 0.6 * s, 0.38 * s, 0x3fb0ff);
      tb.hazard(1.0 * s, 0.18 * s, 0, 0.26 * s, 0.47 * s, 'z', 1);
      for (const sx of [-1, 1]) tb.hazard(1.0 * s, 0.16 * s, sx * 0.505 * s, 0.24 * s, -0.1 * s, 'x', sx);
      tb.box(0.42 * s, 0.36 * s, 0.24 * s, 0, py, pz + 0.04 * s, T.dark, -ang * 0.5, 0, 0);       // mantlet
      const tubes = d.wp === 'rhowitzer' ? [-0.13, 0.13] : [0];
      for (const ox of tubes) { const o = ox * s;
        { const [x, y, z] = along(0.5, o); tb.add(G.cyl16, rr, L, rr, x, y, z, w.plasma ? 0x3a3a40 : 0x2e2e2a, R, 0, 0); }
        { const [x, y, z] = along(0.16, o); tb.add(G.cyl16, rr * 1.55, L * 0.28, rr * 1.55, x, y, z, tint, R, 0, 0); }
        { const [x, y, z] = along(0.6, o); tb.add(G.cyl16, rr * 1.45, L * 0.12, rr * 1.45, x, y, z, 0x3a3a36, R, 0, 0); }   // bore evacuator
        { const [x, y, z] = along(0.98, o); tb.box(rr * 3.2, rr * 2.2, L * 0.1, x, y, z, 0x262622, -ang, 0, 0); }          // muzzle brake
        { const [x, y, z] = along(0.98, o); for (const sx of [-1, 1]) tb.box(0.012 * s, rr * 1.6, L * 0.05, x + sx * rr * 1.62, y, z, 0x111111, -ang, 0, 0); } }
      if (w.vortex) for (let k = 1; k <= 3; k++) { const [x, y, z] = along(k * 0.22, 0); tb.add(G.cyl16, rr * 1.9, 0.1 * s, rr * 1.9, x, y, z, 0xb060ff, R, 0, 0); }
      if (w.plasma) for (let k = 1; k <= 3; k++) { const [x, y, z] = along(k * 0.22, 0); tb.add(G.cyl16, rr * 1.8, 0.08 * s, rr * 1.8, x, y, z, 0x60ff90, R, 0, 0); }
      for (const sx of [-1, 1]) tb.box(0.12 * s, 0.26 * s, 0.5 * s, sx * 0.58 * s, 0.4 * s, -0.3 * s, 0x5a5a3a);                       // side stowage
      tb.box(0.8 * s, 0.22 * s, 0.25 * s, 0, 0.35 * s, -0.8 * s, 0x6a5a3a);
      tb.add(G.cyl6, 0.02, 1.0 * s, 0.02, -0.4 * s, 1.2 * s, -0.55 * s, 0x222222);
    }
  } else if (d.wp === 'mortar') {
    tb.add(G.cyl16, 0.55 * s, 0.12 * s, 0.55 * s, 0, 0.06 * s, 0, 0x5a564f); tb.add(G.cyl16, 0.57 * s, 0.05 * s, 0.57 * s, 0, 0.14 * s, 0, T.acc); tb.box(1.0 * s, 0.32 * s, 0.34 * s, 0, 0.3 * s, -0.5 * s, 0x6f7a52); tb.camo(1.0 * s, 0.34 * s, 0.34 * s, 0, 0.3 * s, -0.5 * s, 0, 4); for (const sx of [-1, 1]) { tb.box(0.3 * s, 0.3 * s, 0.7 * s, sx * 0.55 * s, 0.25 * s, -0.1 * s, 0x6f7a52); tb.camo(0.3 * s, 0.32 * s, 0.7 * s, sx * 0.55 * s, 0.25 * s, -0.1 * s, 0, 3); }
    tb.add(G.cyl16, 0.17 * s, 1.1 * s, 0.17 * s, 0, 0.6 * s, 0.2 * s, 0x34342e, 0.75, 0, 0); tb.add(G.cyl16, 0.2 * s, 0.12 * s, 0.2 * s, 0, 1.0 * s, 0.55 * s, 0x2a2a26, 0.75, 0, 0);
    for (const sx of [-1, 1]) tb.add(G.cyl6, 0.04 * s, 0.7 * s, 0.04 * s, sx * 0.25 * s, 0.35 * s, 0.35 * s, 0x3a3a36, -0.5, 0, sx * 0.3);
    tb.box(0.3 * s, 0.25 * s, 0.3 * s, 0.35 * s, 0.25 * s, -0.3 * s, 0x6a5a3a); tb.box(0.3 * s, 0.25 * s, 0.3 * s, -0.35 * s, 0.25 * s, -0.3 * s, 0x6a5a3a);
  } else if (d.wp === 'flame') {
    tb.add(G.dome, 0.5 * s, 0.38 * s, 0.55 * s, 0, 0.02, 0, T.body); tb.add(G.cyl16, 0.52 * s, 0.06 * s, 0.57 * s, 0, 0.05, 0, T.acc);
    for (const sx of [-1, 1]) { tb.add(G.cyl16, 0.17 * s, 0.75 * s, 0.17 * s, sx * 0.22 * s, 0.35 * s, -0.55 * s, 0xa83a26, Math.PI / 2, 0, 0); tb.add(G.sph, 0.17 * s, 0.17 * s, 0.17 * s, sx * 0.22 * s, 0.35 * s, -0.18 * s, 0xa83a26); }
    tb.add(G.cyl16, 0.09 * s, 1.0 * s, 0.09 * s, 0, 0.28 * s, 0.75 * s, 0x2e2e2a, Math.PI / 2, 0, 0);
    tb.add(G.cyl16, 0.14 * s, 0.25 * s, 0.14 * s, 0, 0.28 * s, 1.3 * s, 0x3a3a36, Math.PI / 2, 0, 0);
    tb.add(G.sph, 0.06 * s, 0.06 * s, 0.06 * s, 0, 0.2 * s, 1.45 * s, 0xff9a20);
  } else if (d.wp === 'laser') { // laser: tanks get the sloped turret with a 7-lens cluster (A), defences get two side emitter drums (C)
    const V = (window.__laserVar) || (d.bld ? 'C' : 'A'), G2 = 0x3cff52;
    tb.add(G.cyl16, 0.8 * s, 0.14 * s, 0.8 * s, 0, 0.07 * s, -0.1 * s, T.dark);
    if (V === 'A') { // sloped modern turret, round cluster of seven lenses
      tb.add(G.wedge, 1.6 * s, 0.75 * s, 2.0 * s, 0, 0.12 * s, -0.1 * s, T.body); tb.camo(1.62 * s, 0.5 * s, 1.6 * s, 0, 0.35 * s, -0.3 * s, 0, 8);
      tb.box(1.3 * s, 0.1 * s, 1.0 * s, 0, 0.9 * s, -0.45 * s, T.dark);
      const cz = 0.95 * s, cy = 0.55 * s; tb.add(G.cyl16, 0.48 * s, 0.25 * s, 0.48 * s, 0, cy, cz - 0.1 * s, 0x2a2c26, Math.PI / 2, 0, 0);
      for (let k = 0; k < 7; k++) { const a = k / 6 * Math.PI * 2, rr = k === 6 ? 0 : 0.27 * s; const x = Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        tb.add(G.cyl16, 0.1 * s, 0.06 * s, 0.1 * s, x, y, cz + 0.04 * s, 0x8c8c84, Math.PI / 2, 0, 0); tb.add(G.cyl16, 0.07 * s, 0.07 * s, 0.07 * s, x, y, cz + 0.05 * s, G2, Math.PI / 2, 0, 0); }
      for (const sx of [-1, 1]) tb.box(0.25 * s, 0.2 * s, 0.4 * s, sx * 0.6 * s, 0.85 * s, -0.7 * s, T.dark);
    } else if (V === 'B') { // kept for previews only // low turret, long square emitter barrel with green muzzle
      tb.box(1.4 * s, 0.45 * s, 1.6 * s, 0, 0.32 * s, -0.2 * s, T.body); tb.camo(1.42 * s, 0.47 * s, 1.62 * s, 0, 0.32 * s, -0.2 * s, 0, 8);
      tb.box(1.1 * s, 0.08 * s, 1.2 * s, 0, 0.58 * s, -0.3 * s, T.dark);
      tb.box(0.4 * s, 0.34 * s, 2.6 * s, 0, 0.4 * s, 1.5 * s, 0x34362f); for (let k = 0; k < 4; k++) tb.box(0.46 * s, 0.4 * s, 0.06 * s, 0, 0.4 * s, 0.6 * s + k * 0.55 * s, T.dark);
      tb.box(0.3 * s, 0.24 * s, 0.05 * s, 0, 0.4 * s, 2.81 * s, G2); for (const sx of [-1, 1]) tb.box(0.05 * s, 0.08 * s, 2.0 * s, sx * 0.22 * s, 0.42 * s, 1.5 * s, G2);
    } else { // two big emitter drums on the turret sides
      tb.box(1.0 * s, 0.6 * s, 1.5 * s, 0, 0.4 * s, -0.2 * s, T.body); tb.camo(1.02 * s, 0.62 * s, 1.52 * s, 0, 0.4 * s, -0.2 * s, 0, 6);
      for (const sx of [-1, 1]) { const x = sx * 0.78 * s, y = 0.55 * s;
        tb.add(G.cyl16, 0.3 * s, 1.7 * s, 0.3 * s, x, y, 0.1 * s, 0x3a3c40, Math.PI / 2, 0, 0); tb.add(G.cyl16, 0.315 * s, 0.25 * s, 0.315 * s, x, y, -0.1 * s, T.dark, Math.PI / 2, 0, 0);
        tb.add(G.cyl16, 0.33 * s, 0.1 * s, 0.33 * s, x, y, 0.95 * s, 0x2a2a2c, Math.PI / 2, 0, 0); tb.add(G.cyl16, 0.22 * s, 0.05 * s, 0.22 * s, x, y, 1.0 * s, G2, Math.PI / 2, 0, 0); }
      tb.box(0.3 * s, 0.25 * s, 0.3 * s, 0, 0.82 * s, -0.4 * s, T.dark);
    }
  } else if (WP[d.wp].aa) { // anti-aircraft mounts: everything points up at the sky
    const e = 0.8, ce = Math.cos(e), se = Math.sin(e), up = (L, x, y, z) => [x, y + se * L / 2, z + ce * L / 2];
    tb.add(G.cyl16, 0.62 * s, 0.18 * s, 0.62 * s, 0, 0.09 * s, 0, T.dark); tb.add(G.cyl16, 0.64 * s, 0.05 * s, 0.64 * s, 0, 0.2 * s, 0, T.acc);
    for (const sx of [-1, 1]) tb.box(0.12 * s, 0.6 * s, 0.5 * s, sx * 0.42 * s, 0.45 * s, 0, T.body);                          // trunnion cheeks
    if (d.wp === 'aamg') { tb.box(0.5 * s, 0.32 * s, 0.5 * s, 0, 0.5 * s, 0, T.dark, -e, 0, 0);
      for (const ox of [-0.13, 0.13]) for (const oy of [-0.1, 0.1]) { const [x, y, z] = up(1.4 * s, ox * s, 0.5 * s + oy * s, 0.1 * s); tb.add(G.cyl10, 0.05 * s, 1.4 * s, 0.05 * s, x, y, z, 0x2a2a28, Math.PI / 2 - e, 0, 0); }
      tb.box(0.08 * s, 0.4 * s, 0.4 * s, 0.32 * s, 0.4 * s, -0.25 * s, 0x6a5a3a); }                                               // ammo box
    else if (d.wp === 'aacannon') { tb.box(0.62 * s, 0.4 * s, 0.7 * s, 0, 0.55 * s, -0.05 * s, T.body, -e, 0, 0);
      for (const ox of [-0.16, 0.16]) for (const oy of [-0.12, 0.12]) { const [x, y, z] = up(2.1 * s, ox * s, 0.6 * s + oy * s, 0.15 * s); tb.add(G.cyl16, 0.055 * s, 2.1 * s, 0.055 * s, x, y, z, 0x2e3128, Math.PI / 2 - e, 0, 0);   // four barrels
        const [x2, y2, z2] = up(4.0 * s, ox * s, 0.6 * s + oy * s, 0.15 * s); tb.add(G.cyl16, 0.08 * s, 0.22 * s, 0.08 * s, x2, y2 - se * 0.95 * s, z2 - ce * 0.95 * s, 0x1a1a1a, Math.PI / 2 - e, 0, 0); } }
    else if (d.wp === 'sam') {   // open launcher box: six missiles in two rows, red seeker caps showing at the front
      const [x, y, z] = up(1.5 * s, 0, 0.65 * s, -0.3 * s); tb.box(0.95 * s, 0.62 * s, 1.5 * s, x, y, z, T.body, -e, 0, 0); tb.box(0.97 * s, 0.08 * s, 1.52 * s, x + 0, y + ce * 0.32 * s, z - se * 0.32 * s, T.dark, -e, 0, 0);
      const [fx, fy, fz] = up(3.0 * s, 0, 0.65 * s, -0.3 * s);
      for (const ox of [-0.29, 0, 0.29]) for (const ov of [-0.14, 0.14]) { const px = fx + ox * s, py = fy + ov * ce * s, pz = fz - ov * se * s;
        tb.add(G.cyl16, 0.13 * s, 0.06 * s, 0.13 * s, px, py, pz, 0x1c1d1f, Math.PI / 2 - e, 0, 0);                                    // tube mouth
        tb.add(G.cyl16, 0.1 * s, 0.05 * s, 0.1 * s, px + 0, py + se * 0.02 * s, pz + ce * 0.02 * s, 0xc8321e, Math.PI / 2 - e, 0, 0);   // red cap
        tb.add(G.cyl10, 0.035 * s, 0.03 * s, 0.035 * s, px, py + se * 0.05 * s, pz + ce * 0.05 * s, 0x2a1010, Math.PI / 2 - e, 0, 0); } }
    else { const [x, y, z] = up(1.8 * s, 0, 0.6 * s, 0.05 * s); tb.add(G.cyl16, 0.09 * s, 1.8 * s, 0.09 * s, x, y, z, 0x34343a, Math.PI / 2 - e, 0, 0);
      tb.add(G.dome, 0.4 * s, 0.4 * s, 0.4 * s, 0, 0.45 * s, 0, T.body);
      const [a3, b4, c3] = up(3.6 * s, 0, 0.6 * s, 0.05 * s); tb.add(G.sph, 0.12 * s, 0.12 * s, 0.12 * s, a3, b4, c3, 0xc8ffc0); }
  } else if (d.wp === 'radar') {
    tb.add(G.cyl16, 0.42 * s, 0.22 * s, 0.42 * s, 0, 0.11 * s, 0, T.dark); tb.add(G.cyl16, 0.44 * s, 0.05 * s, 0.44 * s, 0, 0.22 * s, 0, T.acc);
    tb.add(G.cyl10, 0.07 * s, 0.9 * s, 0.07 * s, 0, 0.65 * s, 0, 0x3a3a36);
    tb.box(1.3 * s, 0.6 * s, 0.1 * s, 0, 1.2 * s, 0.05 * s, 0x3d4a52, -0.3, 0, 0); // phased-array panel
    tb.box(1.18 * s, 0.5 * s, 0.04 * s, 0, 1.2 * s, 0.11 * s, 0x6fa8c8, -0.3, 0, 0);
    for (let k = -2; k <= 2; k++) tb.box(0.02 * s, 0.5 * s, 0.05 * s, k * 0.22 * s, 1.2 * s, 0.12 * s, 0x2a3a44, -0.3, 0, 0);
    tb.box(0.2 * s, 0.2 * s, 0.25 * s, 0, 1.15 * s, -0.12 * s, T.dark);
    tb.add(G.sph, 0.07 * s, 0.07 * s, 0.07 * s, 0.6 * s, 1.5 * s, 0.0, 0xff3020);
    for (const sx of [-1, 1]) tb.box(0.18 * s, 0.25 * s, 0.3 * s, sx * 0.4 * s, 0.25 * s, -0.25 * s, T.body);
  } else if (d.wp === 'repair') {
    tb.add(G.dome, 0.5 * s, 0.35 * s, 0.55 * s, 0, 0.02, -0.15 * s, T.body); tb.add(G.cyl16, 0.52 * s, 0.06 * s, 0.57 * s, 0, 0.05, -0.15 * s, T.acc);
    tb.box(0.5 * s, 0.32 * s, 0.05 * s, 0, 0.35 * s, -0.55 * s, 0xf2f2ea); tb.box(0.3 * s, 0.08 * s, 0.06 * s, 0, 0.35 * s, -0.56 * s, 0x2eaa4a); tb.box(0.08 * s, 0.24 * s, 0.06 * s, 0, 0.35 * s, -0.56 * s, 0x2eaa4a);
    tb.box(0.14 * s, 0.14 * s, 1.1 * s, 0, 0.5 * s, 0.4 * s, 0xd9b23a, -0.45, 0, 0); // arm
    tb.box(0.12 * s, 0.12 * s, 0.8 * s, 0, 0.62 * s, 1.05 * s, 0xd9b23a, 0.5, 0, 0); // forearm
    tb.add(G.cyl16, 0.14 * s, 0.25 * s, 0.14 * s, 0, 0.35 * s, 1.35 * s, 0x5a564f, Math.PI / 2, 0, 0); // tool head
    for (const sx of [-1, 1]) tb.box(0.05 * s, 0.05 * s, 0.22 * s, sx * 0.08 * s, 0.35 * s, 1.55 * s, 0x8c867a);
    tb.add(G.sph, 0.1 * s, 0.1 * s, 0.1 * s, 0.25 * s, 0.45 * s, -0.2 * s, 0x40ff80);
  } else {
    tb.add(G.sph, 0.48 * s, 0.38 * s, 0.4 * s, 0, 0.3 * s, 0.55 * s, 0xc9a23a); tb.add(G.cyl16, 0.49 * s, 0.1 * s, 0.41 * s, 0, 0.42 * s, 0.55 * s, T.acc);
    tb.add(G.sph, 0.3 * s, 0.16 * s, 0.12 * s, 0, 0.42 * s, 0.88 * s, 0x223344);
    tb.add(G.cyl16, 0.12 * s, 1.9 * s, 0.12 * s, 0, 0.75 * s, -0.4 * s, 0xd9b23a, PI2 - 0.4, 0, 0);
    tb.add(G.cyl6, 0.05, 0.6 * s, 0.05, 0, 0.9 * s, -1.25 * s, 0x333333);
    tb.add(G.sph, 0.12 * s, 0.12 * s, 0.12 * s, 0.3 * s, 0.7 * s, 0.4 * s, 0xff9a20);
  }
  B.mute = false; if (d.only && d.only !== 'wp') { tb.parts.length = 0; msl = null; }
  const res = { body: B.build(), tur: tb.build(), turY: top, msl };
  geoCache[key] = res; return res;
}

const bldCache = {};
// square modern concrete fortress (player's fortress and the enemy citadel share this look, at different sizes)
// k = scale, H = main wall height. Sloped armoured glacis, square corner bastions with gun turrets, firing slits, blast door.
// concrete tripod foundation for defence guns: round footing, three tapered legs leaning in, steel bracing, a cast platform with a turntable on top
function tripod(B, T, conc, conc2, H, R) {
  B.add(G.cyl16, R, 0.5, R, 0, -0.05, 0, conc2); B.add(G.cyl16, R * 0.92, 0.1, R * 0.92, 0, 0.22, 0, 0x7a756b);
  const rb = R * 0.72, rt = 0.72, tilt = Math.atan2(rb - rt, H), len = Math.hypot(H, rb - rt), mid = (rb + rt) / 2;
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5, ca = Math.cos(a), sa = Math.sin(a);
    B.box(0.55, len, 0.55, ca * mid, H / 2 + 0.2, -sa * mid, conc, 0, a, tilt); B.box(0.9, 0.4, 0.9, ca * rb, 0.35, -sa * rb, conc2, 0, a, 0);
    B.box(0.08, len * 0.85, 0.06, ca * (mid + 0.28), H / 2 + 0.2, -sa * (mid + 0.28), 0x6f6a61, 0, a, tilt); }
  { const y = H * 0.45, r = rb - (rb - rt) * (y - 0.2) / H; for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5 + Math.PI / 3; B.box(0.14, 0.14, r * 1.7, Math.cos(a) * r * 0.5, y, -Math.sin(a) * r * 0.5, 0x4a4d50, 0, a + Math.PI / 2, 0); } }
  B.add(G.cyl16, 1.45, 0.5, 1.45, 0, H + 0.25, 0, conc); B.add(G.cyl16, 1.5, 0.1, 1.5, 0, H + 0.52, 0, 0x7a756b); B.add(G.cyl16, 1.48, 0.06, 1.48, 0, H + 0.05, 0, T.acc);
  B.add(G.cyl16, 1.15, 0.12, 1.15, 0, H + 0.6, 0, 0x4a4a46);
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; B.add(G.cyl10, 0.06, 0.06, 0.06, Math.sin(a) * 1.3, H + 0.58, Math.cos(a) * 1.3, 0x2a2a28); }
}
// stepped concrete gun base: three tiers with sloped faces, pour joints, hazard stripe and a turntable on top (turret sits at y 2.0)
// light-grey concrete foundation shaped as a round centre with three pointed arms (see G.trefoil); two shallow layers and a turntable (turret sits at y 1.0)
function stepBase(B, T, k = 1.02) {   // dark armoured base: three pointed arms with sloped faces, a light rim at the foot, turntable on top
  const m1 = 0x4a4d51, m2 = 0x6e7276, m3 = 0x34363a;
  B.add(G.trefoil, k * 1.03, 0.06, k * 1.03, 0, 0, 0, m2);                         // light rim at the foot
  B.add(G.trefoilB, k, 0.46, k, 0, 0.05, 0, m1);                                     // sloped armoured body
  B.add(G.cyl16, 0.78, 0.06, 0.78, 0, 0.5, 0, m2); B.add(G.cyl16, 0.72, 0.05, 0.72, 0, 0.55, 0, m3); B.add(G.cyl16, 0.74, 0.02, 0.74, 0, 0.53, 0, T.acc);
}
function sqFort(B, T, conc, conc2, k, H, tiers) {
  const slit = 0x141414, steel = 0x3c3e3a, W = 8 * k, h2 = W / 2;
  B.box(W + 1.4 * k, 1.2, W + 1.4 * k, 0, -0.1, 0, conc2);                                              // footing
  for (const sd of [-1, 1]) { B.box(W + 0.6 * k, 1.1 * k, 1.6 * k, 0, 0.6 * k, sd * (h2 + 0.35 * k), conc2, sd * 0.75, 0, 0); // sloped glacis on all four sides
    B.box(1.6 * k, 1.1 * k, W + 0.6 * k, sd * (h2 + 0.35 * k), 0.6 * k, 0, conc2, 0, 0, -sd * 0.75); }
  B.box(W, H, W, 0, H / 2, 0, conc);                                                                      // main block
  B.box(W + 0.12, 0.08, W + 0.12, 0, H * 0.55, 0, conc2);                                                 // pour joint
  for (let j = -2; j <= 2; j++) for (const sd of [-1, 1]) {                                               // firing slits and pour joints
    B.box(0.9 * k, 0.16 * k, 0.06, j * 1.5 * k, H * 0.75, sd * (h2 + 0.02), slit); B.box(0.06, 0.16 * k, 0.9 * k, sd * (h2 + 0.02), H * 0.75, j * 1.5 * k, slit);
    B.box(0.05, H * 0.9, 0.04, j * 1.6 * k + 0.8 * k, H / 2, sd * (h2 + 0.02), conc2); }
  B.box(2.4 * k, 2.0 * k, 0.3, 0, 1.0 * k + 0.2, h2 + 0.1, steel);                                       // armoured blast door
  for (let j = 0; j < 6; j++) B.box(0.38 * k, 0.24 * k, 0.08, -1.0 * k + j * 0.4 * k, 2.15 * k + 0.2, h2 + 0.2, j % 2 ? 0x1c1c1c : 0xe8c02a, 0, 0, 0.5);
  B.box(W + 0.3 * k, 0.45 * k, W + 0.3 * k, 0, H + 0.2 * k, 0, conc2);                                    // roof parapet
  B.box(W - 0.8 * k, 0.3 * k, W - 0.8 * k, 0, H + 0.35 * k, 0, 0x5d5950);
  let y = H + 0.4 * k, w = W;
  for (let t = 0; t < tiers; t++) { w *= 0.62; const hh = 2.4 * k;                                       // stepped square upper blocks
    B.box(w, hh, w, 0, y + hh / 2, 0, t % 2 ? conc : conc2); B.box(w + 0.2, 0.3 * k, w + 0.2, 0, y + hh, 0, 0x7a756b);
    for (const sd of [-1, 1]) { B.box(w * 0.6, 0.18 * k, 0.06, 0, y + hh * 0.6, sd * (w / 2 + 0.02), slit); B.box(0.06, 0.18 * k, w * 0.6, sd * (w / 2 + 0.02), y + hh * 0.6, 0, slit); }
    y += hh; }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                                                    // square corner bastions with gun turrets
    const x = sx * h2, z = sz * h2, bw = 2.3 * k, bh = H + 1.6 * k;
    B.box(bw, bh, bw, x, bh / 2, z, conc2); B.box(bw + 0.3 * k, 0.35 * k, bw + 0.3 * k, x, bh + 0.15 * k, z, 0x7a756b);
    B.box(bw * 0.5, 0.16 * k, 0.06, x, bh * 0.7, z + sz * (bw / 2 + 0.02), slit); B.box(0.06, 0.16 * k, bw * 0.5, x + sx * (bw / 2 + 0.02), bh * 0.7, z, slit);
    const ty = bh + 0.3 * k + 0.35 * k, a = Math.atan2(sx, sz);
    B.box(1.2 * k, 0.7 * k, 1.3 * k, x, ty, z, steel, 0, a, 0);                                            // square turret
    for (const o of [-0.22, 0.22]) B.add(G.cyl10, 0.09 * k, 1.5 * k, 0.09 * k, x + Math.sin(a) * 1.2 * k + Math.cos(a) * o * k, ty + 0.05 * k, z + Math.cos(a) * 1.2 * k - Math.sin(a) * o * k, 0x262624, 0, a + Math.PI / 2, Math.PI / 2);
  }
  B.add(G.cyl6, 0.07 * k, 3.2 * k, 0.07 * k, h2 * 0.5, y + 1.6 * k, -h2 * 0.5, 0x333333);                // antenna mast
  B.box(1.4 * k, 0.8 * k, 0.1 * k, h2 * 0.5, y + 2.6 * k, -h2 * 0.5, steel, -0.3, 0.6, 0);                // flat radar panel
  B.box(0.12, 0.12, 0.12, h2 * 0.5, y + 3.25 * k, -h2 * 0.5, 0xff3020);
  return y;
}
// models of the newer buildings (glass/glow/ring/seg are small drawing helpers)
const NTM = {
  aa: (B, G, TAU, P, body, glass, glow, ring, seg) => { B.add(G.cyl6,2.2,0.5,2.2,0,0.25,0,0x6c675e); B.add(G.cyl10,1.3,2.2,1.3,0,1.6,0,0x8a857b); B.add(G.cyl10,1.35,0.1,1.35,0,2.3,0,P.acc); B.add(G.cyl16,1.5,0.3,1.5,0,2.85,0,0x4a4f56);
  B.box(1.9,0.9,1.3,0,3.45,-0.1,0x5e6a48); B.box(1.95,0.15,1.35,0,3.95,-0.1,0x3d432f);
  for (const s of [-1,1]) { B.box(0.45,0.55,1.0,s*1.15,3.55,0.15,0x4a4f56,-0.55,0,0);
    for (const t of [-1,1]) B.add(G.cyl10,0.07,2.4,0.07,s*1.15+t*0.12,4.35,1.0,0x2a2a2a,0.95,0,0); }
  B.add(G.cyl10,0.06,0.8,0.06,0,4.35,-0.4,0x3a3a3a); B.add(G.dome,0.55,0.18,0.55,0,4.8,-0.4,0xc8ccd0,-0.6,0,0); },
  rwall: (B, G, TAU, P, body, glass, glow, ring, seg) => { for (let i=-1;i<=1;i++){ B.box(3.0,2.4,1.2,i*3.05,1.2,0,0x8a857b); B.box(2.6,1.8,0.15,i*3.05,1.25,0.66,0x4a4f56);
  for (const [dx,dy] of [[-1.1,0.6],[1.1,0.6],[-1.1,-0.6],[1.1,-0.6]]) B.add(G.sph,0.08,0.08,0.08,i*3.05+dx,1.25+dy,0.76,0x9aa0a6); }
  for (const x of [-4.6,4.6]) { B.add(G.cyl10,0.9,3.2,0.9,x,1.6,0,0x6c675e); B.add(G.cyl10,1.0,0.3,1.0,x,3.3,0,0x4a4f56); }
  B.box(9.2,0.25,1.3,0,2.5,0,0x6c675e); },
  jam: (B, G, TAU, P, body, glass, glow, ring, seg) => { B.add(G.cyl6,1.9,0.4,1.9,0,0.2,0,0x6c675e); B.box(1.7,1.2,1.7,0,1.0,0,0x8a857b); B.box(1.75,0.12,1.75,0,1.4,0,P.acc);
  for (let k=0;k<4;k++){ const a=k*TAU/4+TAU/8; seg(Math.sin(a)*0.75,1.6,Math.cos(a)*0.75,Math.sin(a)*0.25,6.0,Math.cos(a)*0.25,0.1,0x3a3d42); }
  for (let i=0;i<5;i++){ const yy=2.0+i*0.85, w=1.4-i*0.2; B.box(w,0.06,0.06,0,yy,w/2,0x3a3d42); B.box(w,0.06,0.06,0,yy,-w/2,0x3a3d42); B.box(0.06,0.06,w,w/2,yy,0,0x3a3d42); B.box(0.06,0.06,w,-w/2,yy,0,0x3a3d42); }
  for (let i=0;i<2;i++){ const yy=3.2+i*1.5; for (let k=0;k<3;k++){ const a=k*TAU/3+i; B.box(0.08,0.08,1.1,Math.sin(a)*0.7,yy,Math.cos(a)*0.7,0x5a5d62,0,a,0); B.box(0.35,0.9,0.12,Math.sin(a)*1.25,yy,Math.cos(a)*1.25,0x2a2d32,0,a,0); } }
  B.add(G.cyl10,0.1,0.8,0.1,0,6.3,0,0x3a3a3a); glow(G.sph,0.22,0.22,0.22,0,6.75,0,0xff4060);
  for (let i=1;i<=3;i++) ring(i*0.75,0.04,0,6.75,0,0xff7090,0.8-i*0.2,Math.PI/2); },
  minefield: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.add(G.cyl16,2.6,0.12,2.6,0,0.06,0,0x6a5a40);
  for (const [x,z] of [[-1.2,0.6],[0.2,1.3],[1.3,0.2],[-0.3,-0.4],[0.9,-1.2],[-1.4,-1.1]]) { B.add(G.cyl16,0.32,0.12,0.32,x,0.15,z,0x4a4a32); B.add(G.cyl10,0.08,0.06,0.08,x,0.23,z,0x2a2a22); glow(G.cyl10,0.04,0.02,0.04,x,0.27,z,0xff3020); }
  B.box(0.08,1.4,0.08,1.9,0.7,1.5,0x5a4a3a); B.box(0.8,0.6,0.05,1.9,1.35,1.5,0xe0b020,0,-0.4,0.785); B.box(0.5,0.38,0.06,1.9,1.35,1.5,0x1a1a1a,0,-0.4,0.785); },
  gate: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;for (const s of [-1,1]) { B.box(1.1,2.8,1.4,s*2.2,1.4,0,9078139); B.box(1.2,0.2,1.5,s*2.2,2.9,0,7104350); glow(G.box,0.2,0.2,0.05,s*2.2,2.4,0.72,0x40e080); }
  B.box(4.6,0.4,1.5,0,3.1,0,7104350); B.box(3.3,0.3,0.05,0,3.1,0.76,P.acc);
  for (const s of [-1,1]) { B.box(1.6,2.4,0.3,s*0.83,1.2,0,0x4a4f56); B.hazard(1.6,0.25,s*0.83,0.3,0.16,'z',1); for (let i=0;i<3;i++) B.box(1.4,0.08,0.05,s*0.83,0.9+i*0.6,0.17,0x5a5f66); } },
  domeart: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.add(G.cyl16,2.6,0.6,2.6,0,0.3,0,7104350); B.add(G.cyl16,2.3,0.8,2.3,0,0.9,0,9078139); B.add(G.cyl16,2.32,0.1,2.32,0,1.2,0,P.acc);
  B.add(G.dome,2.1,1.5,2.1,0,1.3,0,9078139); B.box(0.6,0.5,1.0,0,2.2,1.4,0x1a1a1a,-0.5,0,0);
  B.add(G.cyl16,0.18,1.6,0.18,0,2.6,1.9,0x2a2a2a,-0.6,0,0); B.add(G.cyl16,0.24,0.2,0.24,0,3.3,2.55,0x1a1a1a,-0.6,0,0);
  for (let k=0;k<8;k++){ const a=k*TAU/8; B.box(0.5,0.25,0.3,Math.sin(a)*2.45,0.75,Math.cos(a)*2.45,7104350,0,a,0); } },
  cybunker: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.box(4.2,0.3,3.4,0,0.15,0,7104350); B.box(3.6,1.3,2.8,0,0.95,0,9078139); B.box(3.8,0.3,3.0,0,1.75,0,7104350);
  for (let i=-1;i<=1;i++) B.box(0.8,0.16,0.05,i*1.1,1.15,1.41,0x111111); for (const s of [-1,1]) B.box(0.05,0.16,0.7,s*1.81,1.15,0,0x111111);
  B.box(1.1,1.0,0.6,0,0.5,-1.5,7104350,-0.5,0,0); B.box(0.8,0.9,0.05,0,0.8,-1.72,0x3a3d42);
  B.add(G.sph,0.22,0.24,0.22,0.9,1.15,1.3,0x8a9098); glow(G.box,0.25,0.05,0.04,0.9,1.17,1.5,0xff3020); B.add(G.cyl10,0.05,0.5,0.05,0.6,1.15,1.6,0x222222,Math.PI/2);
  B.box(0.8,0.06,0.8,1.2,1.93,-0.6,P.acc); },
  twinmg: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.add(G.cyl6,1.6,0.4,1.6,0,0.2,0,CON2); B.box(1.8,1.6,1.8,0,1.2,0,9078139); B.box(1.9,0.12,1.9,0,2.05,0,P.acc);
  B.add(G.cyl16,0.6,0.12,0.6,0,2.15,0,J); B.box(1.0,0.45,0.9,0,2.45,0,P.body); B.box(1.0,0.3,0.3,0,2.4,0.55,P.body,0.5,0,0);
  for (const s of [-1,1]) { B.add(G.cyl10,0.06,0.9,0.06,s*0.22,2.45,1.05,0x222222,Math.PI/2); B.add(G.cyl10,0.09,0.15,0.09,s*0.22,2.45,1.45,0x1a1a1a,Math.PI/2); }
  B.box(0.3,0.35,0.4,0.6,2.35,-0.1,0x5a5a3a); },
  biggen: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.box(6.2,0.4,4.6,0,0.2,0,7104350);
  for (const x of [-1.6,1.4]) { B.add(G.cool,1.15,2.6,1.15,x,0.4,-0.9,0xb8b4aa); B.add(G.cyl16,0.95,0.12,0.95,x,3.0,-0.9,0x8a857b); glass(G.sph,0.8,0.5,0.8,x,3.5,-0.9,0xe8eef2,0.45); }
  B.box(3.2,1.6,1.6,0,1.2,1.3,9078139); B.box(3.3,0.15,1.7,0,2.05,1.3,P.acc); for (let i=0;i<3;i++) glow(G.box,0.5,0.25,0.05,-1+i,1.3,2.11,0xffc040);
  for (const s of [-1,1]) B.add(G.cyl10,0.15,1.6,0.15,s*0.6,2.6,1.6,0x5a5d62); },
  depot: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.box(6.0,0.4,4.6,0,0.2,0,7104350);
  for (const x of [-2.0,-0.7]) { B.add(G.cyl16,0.6,2.4,0.6,x,1.6,-1.2,0x9aa0a6); B.add(G.cone,0.6,0.5,0.6,x,3.05,-1.2,0x7a8088); B.add(G.cyl16,0.62,0.12,0.62,x,1.8,-1.2,P.acc); }
  for (let i=0;i<3;i++) for (let j=0;j<2;j++) B.box(0.8,0.7,0.8,0.7+i*0.9,0.75+j*0.72,0.6,[0x6a5a3a,0x5a6a4a,0x7a6a4a][(i+j)%3]);
  B.box(0.8,0.7,0.8,1.6,0.75,-0.9,0x5a6a4a); B.box(0.08,0.6,0.08,-1.4,0.7,1.5,0xe0b020); B.box(1.0,0.06,0.06,-1.4,1.0,1.5,0xe0b020); },
  modfab: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.box(6.4,0.4,5.0,0,0.2,0,7104350); B.box(3.4,2.2,3.0,0,1.5,0,P.body); B.box(3.5,0.25,3.1,0,2.7,0,P.dark); B.box(2.0,1.4,0.05,0,1.1,1.52,0x2a2a2a); B.hazard(2.0,0.2,0,1.9,1.54,'z',1);
  for (const [x,z,c] of [[-2.45,0.6,0x7a8a5a],[2.45,0.6,0x7a8a5a],[-2.45,-0.9,0x6a7a4a],[2.45,-0.9,0x6a7a4a]]) { B.box(1.4,1.3,1.3,x,1.05,z,c); B.box(1.45,0.1,1.35,x,1.75,z,P.acc); B.add(G.cyl10,0.12,0.5,0.12,x,1.95,z-0.3,0x5a5d62); }
  B.add(G.cyl10,0.25,1.4,0.25,1.0,3.4,-0.9,0x5a5d62); },
  earthfab: (B, G, TAU, P, body, glass, glow, ring, seg) => { 
  const GR=[0x4e6a32,0x5a7438,0x46602c], CON=0x8a857b, CON2=0x6c675e, E=0x5a4a34; let r=9; const rnd=()=>{ r=(r*9301+49297)%233280; return r/233280; };
   const T=1.6;
  // sol (bloc de pamant cu iarba), cu o transee pentru rampa (x -1.3..1.3, z -0.6..3.6)
  B.box(7.6,T,4.0,0,T/2,-2.6,E); B.box(7.62,0.12,4.02,0,T,-2.6,GR[0]);
  for (const s of [-1,1]) { B.box(2.5,T,4.2,s*2.55,T/2,1.5,E); B.box(2.52,0.12,4.22,s*2.55,T,1.5,GR[1]); }
  // rampa coboara spre usa
  const L=4.2, ang=Math.atan2(T-0.1,L); B.box(2.6,0.12,Math.hypot(L,T)+0.1,0,T/2,1.5,0x3a3d42,ang,0,0);
  for (let i=0;i<5;i++) B.box(0.1,0.02,0.35,0,0.08+(i+0.5)*(T/5)+0.07,-0.6+(i+0.5)*L/5,0xe0b020,ang,0,0);
  for (const s of [-1,1]) B.box(0.2,T+0.1,4.2,s*1.32,T/2,1.5,CON2);
  // fata de beton cu usa blindata
  B.box(2.6,T+0.2,0.3,0,T/2,-0.6,CON); B.box(2.0,1.2,0.08,0,0.7,-0.42,0x4a4f56); B.box(0.04,1.2,0.1,0,0.7,-0.38,0x1a1a1a);
  B.hazard(2.0,0.14,0,1.4,-0.4,'z',1); glow(G.box,0.15,0.15,0.05,-1.05,1.45,-0.43,0xff9020); glow(G.box,0.15,0.15,0.05,1.05,1.45,-0.43,0xff9020);
  // plasa de camuflaj peste jumatate din rampa
  for (let i=0;i<4;i++) for (let j=0;j<1;j++) B.box(0.68,0.05,0.5,-1.0+i*0.66,T+0.18,-0.75,GR[(i+j)%3],(rnd()-0.5)*0.3,rnd(),(rnd()-0.5)*0.3);
  // movila de pamant cu iarba deasupra fabricii
  for (let k=0;k<30;k++){ const x=-3.2+rnd()*6.4, z=-4.3+rnd()*3.3, q=0.7+rnd()*0.8; B.add(G.sph,q,q*0.35,q,x,T+0.05,z,GR[k%3]); }
  // guri de aerisire ascunse ca tufisuri + periscop
  for (const [x,z] of [[-1.8,-2.6],[1.6,-3.2]]) { B.add(G.cyl10,0.2,0.45,0.2,x,T+0.35,z,0x5a5f66); B.add(G.cyl10,0.28,0.08,0.28,x,T+0.6,z,0x3a3d42); for (let k=0;k<3;k++) B.add(G.sph,0.3,0.28,0.3,x+(rnd()-0.5)*0.7,T+0.25,z+(rnd()-0.5)*0.7,GR[k]); }
  B.add(G.cyl10,0.06,0.6,0.06,0.3,T+0.4,-1.8,0x3a3a3a); B.box(0.15,0.12,0.2,0.3,T+0.72,-1.75,0x3a3a3a); glow(G.box,0.08,0.06,0.02,0.3,T+0.72,-1.64,0x6fe0ff);
  // tanc care urca pe rampa
  const ty=0.55, tz=1.7; B.box(1.0,0.32,1.5,0,ty+0.35,tz,0x4a5a32,ang,0,0); for (const s of [-1,1]) B.box(0.3,0.36,1.6,s*0.5,ty+0.12,tz,0x222222,ang,0,0);
  B.box(0.72,0.28,0.68,0,ty+0.65,tz-0.05,0x3a4228,ang,0,0); B.add(G.cyl10,0.07,0.55,0.07,0,ty+0.78,tz+0.55,0x222222,Math.PI/2-ang,0,0);
  // tufisuri pe margini
  for (const [x,z] of [[-3.3,3.2],[3.2,3.0],[-2.0,3.4],[2.2,-0.3]]) for (let k=0;k<3;k++) B.add(G.sph,0.4,0.35,0.4,x+(rnd()-0.5)*0.6,T+0.3,z+(rnd()-0.5)*0.5,GR[k]); },
  rockfab: (B, G, TAU, P, body, glass, glow, ring, seg) => { 
  const ROCK=[0x6e665a,0x5e574c,0x7a7264,0x54504a,0x666058]; let r=3; const rnd=()=>{ r=(r*9301+49297)%233280; return r/233280; };
  const CON=0x8a857b, CON2=0x6c675e;
  B.box(7.6,0.3,7.0,0,0.15,0,0x5a4e36);
  // muntele de stanca (blocuri neregulate)
  for (let k=0;k<70;k++){ const a=rnd()*Math.PI, d=rnd(), x=Math.cos(a)*3.2*d*1.0, z=-0.6-Math.sin(a)*2.6*d, h=3.6*(1-d*d)+0.4;
    const q=0.9+rnd()*0.9; B.add(G.ico,q,q*0.8,q,x,Math.max(0.5,h-q*0.4)*rnd()*0.3+h*0.75,z,ROCK[k%5],rnd()*3,rnd()*3,rnd()*3); }
  for (let k=0;k<26;k++){ const x=-3.4+rnd()*6.8, z=-3.2+rnd()*2.6; const q=0.8+rnd()*0.7; B.add(G.ico,q,q*0.7,q,x,0.6,z,ROCK[k%5],rnd()*3,rnd()*3,0); }
  // fata taiata in stanca + portal de beton
  B.box(3.6,2.8,0.6,0,1.6,0.75,ROCK[1]);
  B.box(3.0,2.4,0.5,0,1.5,1.05,CON); B.box(3.2,0.4,0.7,0,2.85,1.1,CON2);
  for (const s of [-1,1]) B.box(0.45,2.4,0.7,s*1.4,1.5,1.1,CON2);
  // tunelul intunecat si usa blindata glisanta (pe jumatate deschisa)
  B.box(2.2,1.9,0.1,0,1.25,1.32,0x0c0c0e); B.box(1.1,1.9,0.18,0.85,1.25,1.4,0x4a4f56); for (let i=0;i<4;i++) B.box(1.0,0.06,0.05,0.85,0.6+i*0.45,1.5,0x5a5f66);
  B.hazard(2.2,0.18,0,2.35,1.42,'z',1); glow(G.box,0.18,0.18,0.05,-1.4,2.3,1.47,0xff9020); glow(G.box,0.18,0.18,0.05,1.4,2.3,1.47,0xff9020);
  // drum de acces si tanc care iese
  B.box(2.3,0.05,3.2,0,0.32,2.8,0x3a3d42); for (let i=0;i<4;i++) B.box(0.1,0.02,0.4,0,0.36,1.8+i*0.8,0xe0b020);
  for (const s of [-1,1]) B.box(0.32,0.38,1.6,s*0.52,0.52,2.3,0x222222);
  B.box(1.05,0.35,1.5,0,0.76,2.3,0x4a5a32); B.box(0.75,0.3,0.7,0,1.08,2.2,0x3a4228); B.add(G.cyl10,0.07,0.55,0.07,0,1.08,2.8,0x222222,Math.PI/2);
  // guri de aerisire si antena pe varf
  for (const [x,z] of [[-0.8,-1.2],[0.9,-1.6]]) { B.add(G.cyl10,0.22,0.6,0.22,x,3.9,z,0x5a5f66); B.add(G.cyl10,0.3,0.1,0.3,x,4.25,z,0x3a3d42); }
  B.add(G.cyl10,0.04,1.2,0.04,0.2,4.2,-0.6,0x3a3a3a); glow(G.sph,0.07,0.07,0.07,0.2,4.85,-0.6,0xff3020);
  // tufisuri
  for (const [x,z] of [[-2.4,1.6],[2.5,1.5],[-3.3,0.4],[3.2,0.2]]) for (let k=0;k<3;k++) B.add(G.sph,0.4,0.35,0.4,x+(rnd()-0.5)*0.6,0.45,z+(rnd()-0.5)*0.5,[0x4a5a32,0x3a4228,0x5a6a3a][k]); },
  hangar: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.box(6.4,0.3,5.4,0,0.15,0,7104350); B.add(G.cyl16,2.2,4.2,2.2,0,0.3,-0.7,0x8a9098,Math.PI/2,0,0); B.box(4.6,0.3,4.3,0,0.15,-0.7,7104350);
  B.add(G.cyl16,2.22,0.1,2.22,0,0.3,1.4,P.acc,Math.PI/2); B.box(2.6,1.7,0.05,0,1.15,1.42,0x2a2a2a);
  B.add(G.cyl16,1.2,0.06,1.2,0,0.33,2.6,0x3a3d42); B.box(0.2,0.02,0.9,-0.3,0.37,2.6,0xf0f0f0); B.box(0.2,0.02,0.9,0.3,0.37,2.6,0xf0f0f0); B.box(0.6,0.02,0.18,0,0.37,2.6,0xf0f0f0);
  for (let k=0;k<8;k++){ const a=k*TAU/8; glow(G.sph,0.06,0.06,0.06,Math.sin(a)*1.25,0.38,2.6+Math.cos(a)*1.25,0x40e080); } },
  hospital: (B, G, TAU, P, body, glass, glow, ring, seg) => { const J=3816770,CON=9078139,CON2=7104350;B.box(6.0,0.4,4.4,0,0.2,0,7104350); B.box(3.6,1.8,2.8,-0.6,1.3,0,0xd8dcde); B.box(3.7,0.2,2.9,-0.6,2.3,0,0x9aa0a6);
  B.box(1.0,0.3,0.3,-0.6,2.55,0,0x30b060); B.box(0.3,0.3,1.0,-0.6,2.55,0,0x30b060);
  for (const z of [-0.8,0.8]) { B.add(G.cyl16,0.45,1.5,0.45,2.0,1.15,z,0xc8ccd0); glass(G.cyl16,0.38,1.2,0.38,2.0,1.15,z,0x6fe0b0,0.55); B.add(G.dome,0.45,0.25,0.45,2.0,1.9,z,0x9aa0a6); }
  B.box(1.4,0.8,0.05,-0.6,0.8,1.42,0x8fd0ff); B.box(0.15,0.15,1.6,1.25,1.6,0,0x5a5d62); },
};
function bldGeo(type, team) {
  if (BD[type] && BD[type].cls) { if (BD[type].cls === 'tower') type = 'tower'; else type = 'cls_' + BD[type].cls; }
  const key = type + team; if (bldCache[key]) return bldCache[key];
  const T = TEAMC[team]; const B = new Builder(); const conc = 0x8c867a, conc2 = 0x6f6a61; const anim = {};
  switch (type) {
    case 'hq': { // modern armoured command centre 
      const glass = 0x1d3f52, glass2 = 0x2f6f8c, steel = 0x3c3e3a, conc3 = 0x9a948a;
      B.box(7.4, 1.4, 7.4, 0, -0.3, 0, conc2);                                                              // footing
      for (const sd of [-1, 1]) { B.box(7.2, 0.9, 1.2, 0, 0.45, sd * 3.25, conc, sd * 0.6, 0, 0); B.box(1.2, 0.9, 7.2, sd * 3.25, 0.45, 0, conc, 0, 0, -sd * 0.6); } // sloped glacis
      B.box(6.0, 0.5, 6.0, 0, 0.65, 0, conc3);                                                              // podium
      B.box(5.4, 2.4, 5.4, 0, 2.1, 0, T.body);                                                              // armoured main block
      for (const sd of [-1, 1]) { B.box(5.6, 1.5, 0.35, 0, 1.55, sd * 2.78, T.dark, sd * -0.35, 0, 0); B.box(0.35, 1.5, 5.6, sd * 2.78, 1.55, 0, T.dark, 0, 0, sd * 0.35); } // sloped skirt armour
      for (const sd of [-1, 1]) { B.box(4.6, 0.5, 0.06, 0, 2.75, sd * 2.72, glass); B.box(0.06, 0.5, 4.6, sd * 2.72, 2.75, 0, glass); } // window band
      for (let k = -2; k <= 2; k++) for (const sd of [-1, 1]) { B.box(0.08, 0.52, 0.08, k * 1.1, 2.75, sd * 2.74, steel); B.box(0.08, 0.52, 0.08, sd * 2.74, 2.75, k * 1.1, steel); }
      B.box(5.5, 0.18, 5.5, 0, 3.35, 0, T.acc);                                                             // thin team line
      B.box(5.7, 0.3, 5.7, 0, 3.55, 0, conc2);                                                              // roof slab
      // command deck: chamfered tower with a panoramic window, leaning outward like a control room
      B.box(3.0, 1.5, 3.0, 0, 4.45, 0.9, T.dark);
      for (const sd of [-1, 1]) { B.box(3.1, 0.8, 0.12, 0, 4.6, 0.9 + sd * 1.52, glass2, sd * 0.25, 0, 0); B.box(0.12, 0.8, 3.1, sd * 1.52, 4.6, 0.9, glass2, 0, 0, -sd * 0.25); }
      B.box(3.4, 0.22, 3.4, 0, 5.3, 0.9, steel);
      // phased-array radar faces on the deck roof
      for (const [a, x, z] of [[0, 0, 1.75], [Math.PI / 2, 0.85, 0.9], [Math.PI, 0, 0.05], [-Math.PI / 2, -0.85, 0.9]]) { B.box(1.3, 1.0, 0.12, x, 5.85, z, 0x2a2d30, -0.35, a, 0); B.box(1.1, 0.8, 0.02, x + Math.sin(a) * 0.07, 5.85, z + Math.cos(a) * 0.07, 0x4a5258, -0.35, a, 0); }
      B.box(1.1, 0.9, 1.1, 0, 5.85, 0.9, 0x2a2d30);
      // rotating search radar on top of the deck
      B.add(G.cyl16, 0.7, 0.5, 0.7, 0, 6.55, 0.9, 0x3c3e3a); B.add(G.cyl16, 0.5, 0.25, 0.5, 0, 6.9, 0.9, 0x2a2d30);   // radar turntable
      // rooftop helipad
      B.add(G.cyl16, 0.86, 0.1, 0.86, 0, 3.74, -1.75, 0xe8c02a); B.add(G.cyl16, 0.78, 0.12, 0.78, 0, 3.75, -1.75, 0x2c2e2b);   // landing pad across the full roof width
      B.box(0.1, 0.02, 0.7, -0.26, 3.82, -1.75, 0xf0f0f0); B.box(0.1, 0.02, 0.7, 0.26, 3.82, -1.75, 0xf0f0f0); B.box(0.52, 0.02, 0.1, 0, 3.82, -1.75, 0xf0f0f0);   // big H
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) { const a = (sx < 0 ? Math.PI : 0) + (k - 1) * 0.7; B.box(0.08, 0.03, 0.08, Math.cos(a) * 0.82, 3.82, -1.75 + Math.sin(a) * 0.82, 0x9fe0ff); }   // pad lights
      // armoured entrance with hazard frame and floodlights
      B.box(2.0, 1.8, 0.25, 0, 1.75, 2.85, steel); B.box(0.06, 1.7, 0.05, 0, 1.75, 2.99, 0x22241f);
      for (let k = 0; k < 8; k++) B.box(0.3, 0.18, 0.08, -1.05 + k * 0.3, 2.75, 2.98, k % 2 ? 0x1c1c1c : 0xe8c02a, 0, 0, 0.5);
      B.box(2.6, 0.12, 1.2, 0, 0.92, 3.4, conc3);                                                         // ramp
      for (const sx of [-1, 1]) { B.box(0.12, 1.4, 0.12, sx * 1.6, 1.6, 3.6, steel); B.box(0.3, 0.18, 0.25, sx * 1.6, 2.35, 3.55, 0xfff2c0); }
      // side plant: cooling units and a generator box
      for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) { B.box(0.9, 0.7, 0.9, sx * 2.95, 1.25, sz * 1.15, 0x55584f); B.add(G.cyl10, 0.32, 0.05, 0.32, sx * 2.95, 1.62, sz * 1.15, 0x1c1c1c); }
      { const d = new Builder(); d.add(G.dome, 1.1, 0.42, 1.1, 0, 0, 0, 0xd8d4c8, Math.PI * 0.75, 0, 0); d.add(G.cyl6, 0.06, 0.9, 0.06, 0, 0.3, 0.3, 0x333333, 0.6, 0, 0); anim.dish = d.build(); }
      break; }
    case 'factory': {
      B.box(8.6, 2, 7.8, 0, -0.5, 0, conc); B.box(8.4, 0.12, 7.6, 0, 0.52, 0, 0x7a746a);
      B.box(7, 3.2, 5.6, 0, 2, 0, T.body);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.35, 3.4, 0.35, sx * 3.45, 2.1, sz * 2.75, T.dark);
      for (let i = 0; i < 4; i++) B.box(0.18, 3.1, 0.12, -2.6 + i * 1.75, 2, 2.82, T.dark);
      // sawtooth roof with skylights
      for (let i = 0; i < 3; i++) { B.box(2.5, 0.22, 5.8, -2.3 + i * 2.33, 3.95, 0, T.dark, 0, 0, 0.35); B.box(0.1, 0.9, 5.5, -1.15 + i * 2.33, 4.05, 0, 0x9fd3e6); }
      // window band on the sides
      for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) B.box(0.08, 0.55, 0.9, sx * 3.52, 2.9, -2 + k * 1.33, 0x9fd3e6);
      // big door with hazard stripes
      B.box(3.2, 2.4, 0.15, 0, 1.6, 2.86, 0x2c2a26); for (let k = 0; k < 6; k++) B.box(0.18, 2.3, 0.05, -1.25 + k * 0.5, 1.6, 2.95, 0x3a3833);
      for (let k = 0; k < 8; k++) B.box(0.45, 0.28, 0.2, -1.6 + k * 0.45 + 0.22, 2.98, 2.9, k % 2 ? 0x1c1c1c : 0xe8c02a, 0, 0, 0.5);
      B.box(7.05, 0.3, 5.65, 0, 1, 0, T.acc); B.box(0.5, 0.2, 0.2, -1.9, 3.05, 2.95, 0xfff2c0); B.box(0.5, 0.2, 0.2, 1.9, 3.05, 2.95, 0xfff2c0);
      // ramp in front
      B.box(3.4, 0.3, 1.6, 0, 0.45, 3.6, 0x55524b, 0.18, 0, 0);
      // chimneys with rings
      for (const [cx, h] of [[-2.6, 3.5], [-1.5, 3]]) { B.cyl(0.45, h, cx, 3.4 + h / 2, -1.9, conc2); B.cyl(0.52, 0.2, cx, 3.6 + h * 0.6, -1.9, T.acc); B.cyl(0.55, 0.25, cx, 3.35 + h, -1.9, 0x3a3631); }
      // storage tanks with bands + pipes
      for (const tz of [-1.6, 0.5]) { B.cyl(0.85, 2.4, 3.95, 1.2, tz, 0x7d786e); B.cyl(0.9, 0.15, 3.95, 0.8, tz, T.dark); B.cyl(0.9, 0.15, 3.95, 1.7, tz, T.dark); B.add(G.dome, 0.85, 0.3, 0.85, 3.95, 2.4, tz, 0x7d786e); }
      B.add(G.cyl6, 0.12, 2.6, 0.12, 3.95, 2.7, -0.55, 0x4a4a46, Math.PI / 2, 0, 0); B.add(G.cyl6, 0.12, 0.9, 0.12, 3.6, 2.7, -0.55, 0x4a4a46, 0, 0, Math.PI / 2);
      // side annex + vents
      B.box(1.8, 2, 3.2, -4.3, 1.1, -0.8, T.dark); B.box(1.9, 0.15, 3.3, -4.3, 2.15, -0.8, T.acc);
      for (let k = 0; k < 3; k++) B.box(0.1, 0.5, 0.7, -5.22, 1.2, -1.9 + k * 0.9, 0x22201d);
      // roof catwalk, railing and crane
      B.box(5.5, 0.08, 0.7, 0.4, 4.45, -2.5, 0x4a4a46); for (let k = 0; k < 8; k++) B.box(0.05, 0.6, 0.05, -2.2 + k * 0.75, 4.75, -2.85, 0xd9b23a); B.box(5.5, 0.05, 0.05, 0.4, 5.05, -2.85, 0xd9b23a);
      B.box(0.3, 2.2, 0.3, 2.9, 5.4, -2.1, 0xd9b23a); B.box(3.2, 0.25, 0.25, 1.6, 6.5, -2.1, 0xd9b23a); B.box(0.08, 1, 0.08, 0.3, 5.9, -2.1, 0x333333);
      // ladder
      for (let k = 0; k < 7; k++) B.box(0.5, 0.05, 0.05, 3.62, 0.6 + k * 0.5, 2.0, 0x8a8a84); B.box(0.05, 3.6, 0.05, 3.4, 2.3, 2.0, 0x8a8a84); B.box(0.05, 3.6, 0.05, 3.84, 2.3, 2.0, 0x8a8a84);
      break; }
    case 'lab': { // modern research facility: concrete + glass blocks, glowing reactor, rooftop gear
      const GL = 0x5fb8d8, GLD = 0x2d6a86;
      B.box(6.2, 1.6, 6.2, 0, -0.4, 0, conc); B.box(6.0, 0.12, 6.0, 0, 0.42, 0, 0x7a746a);
      B.box(4.6, 2.0, 3.6, -0.5, 1.45, 0.4, T.body); B.box(4.65, 0.22, 3.65, -0.5, 2.5, 0.4, T.acc);           // main block
      B.box(4.62, 0.5, 0.08, -0.5, 1.75, 2.22, GL); B.box(0.08, 0.5, 3.4, 1.82, 1.75, 0.4, GL);               // glass band
      for (let k = -2; k <= 2; k++) B.box(0.08, 0.55, 0.1, -0.5 + k * 0.9, 1.75, 2.24, GLD);                   // mullions
      B.box(1.2, 1.3, 0.12, -1.8, 1.1, 2.24, 0x24221f); B.box(1.4, 0.12, 0.6, -1.8, 1.82, 2.45, T.dark);        // door + canopy
      B.box(3.0, 1.3, 2.4, -1.0, 3.25, 0.0, conc);                                                              // upper floor, set back
      B.box(3.02, 0.9, 0.06, -1.0, 3.3, 1.22, GL); B.box(0.06, 0.9, 2.3, 0.52, 3.3, 0.0, GL);
      B.box(3.1, 0.16, 2.5, -1.0, 3.98, 0.0, T.dark);
      // reactor / particle chamber with glowing rings
      B.add(G.cyl16, 1.05, 3.0, 1.05, 2.0, 1.9, -1.4, 0xb8bcc0); for (const y of [1.0, 1.9, 2.8]) B.add(G.cyl16, 1.12, 0.16, 1.12, 2.0, y, -1.4, 0x60e0ff);
      B.add(G.dome, 1.05, 0.5, 1.05, 2.0, 3.4, -1.4, 0x9aa0a6); B.add(G.cyl10, 0.14, 0.6, 0.14, 2.0, 3.9, -1.4, 0x60e0ff);
      B.add(G.cyl10, 0.16, 2.2, 0.16, 0.9, 2.2, -1.4, 0x8a8a84, 0, 0, Math.PI / 2);                            // pipe to building
      // roof: solar panels, fans, antenna mast
      for (let k = 0; k < 3; k++) B.box(0.8, 0.06, 1.0, -2.2 + k * 0.95, 4.2, -0.5, 0x1e3448, -0.35, 0, 0);
      for (const fx2 of [-1.7, -0.3]) { B.add(G.cyl16, 0.42, 0.3, 0.42, fx2, 4.2, 0.65, 0x6a6a66); B.add(G.cyl16, 0.34, 0.05, 0.34, fx2, 4.36, 0.65, 0x22201d); }
      B.add(G.cyl6, 0.05, 1.8, 0.05, 1.3, 3.4, 1.8, 0x333333); B.box(0.12, 0.12, 0.12, 1.3, 4.3, 1.8, 0xff3020);
      { const d = new Builder(); d.add(G.cyl10, 0.08, 0.5, 0.08, 0, 0.25, 0, 0x4a4a46); d.add(G.dome, 0.75, 0.3, 0.75, 0, 0.55, 0, 0xe0ddd4, Math.PI * 0.7, 0, 0); d.add(G.cyl6, 0.03, 0.6, 0.03, 0, 0.75, 0.25, 0x333333, 0.6, 0, 0); anim.dish = d.build(); }
      break;
    }
    case 'generator': {
      B.box(6.2, 2, 6.2, 0, -0.5, 0, conc); B.box(6, 0.12, 6, 0, 0.52, 0, 0x7a746a);
      B.box(3.2, 2.4, 2.6, -0.9, 1.7, 0.9, T.body); B.box(3.25, 0.3, 2.65, -0.9, 2.95, 0.9, T.acc);
      for (let k = 0; k < 4; k++) B.box(0.08, 1.2, 0.5, 0.72, 1.6, -0.1 + k * 0.62, 0x22201d); // vents
      // cooling towers (hyperboloid look from stacked tapered rings)
      for (const [cx, cz] of [[1.6, -1.4], [-1.7, -1.7]]) {
        B.add(G.cool, 1.05, 3.5, 1.05, cx, 0.85, cz, 0xc4beb2); B.add(G.cool, 0.98, 3.4, 0.98, cx, 0.9, cz, 0x5a554d);
        B.cyl(0.98, 0.15, cx, 4.35, cz, T.dark); B.cyl(0.88, 0.2, cx, 4.3, cz, 0x2a2622); B.cyl(1.0, 0.2, cx, 1.6, cz, T.acc);
      }
      // transformer coils + insulators
      for (let k = 0; k < 3; k++) { const x = 2.1, z = 0.6 + k * 0.9; B.cyl(0.32, 1.2, x, 1.2, z, 0x5a5650); for (let r = 0; r < 4; r++) B.cyl(0.22, 0.08, x, 2.0 + r * 0.18, z, 0xd8d4c8); B.cyl(0.1, 0.5, x, 2.9, z, 0x8a8a84); }
      B.box(0.06, 0.06, 2.0, 2.1, 3.15, 1.5, 0x222222);
      // pylon with cables
      B.box(0.15, 4.5, 0.15, -2.6, 2.6, 2.5, 0x4a4a46); B.box(1.6, 0.12, 0.12, -2.6, 4.6, 2.5, 0x4a4a46); B.box(1.0, 0.12, 0.12, -2.6, 4.0, 2.5, 0x4a4a46);
      B.box(0.05, 0.05, 2.4, -2.0, 4.5, 1.3, 0x222222, 0.25, 0, 0);
      // fuel pipe + hazard fence
      B.add(G.cyl6, 0.14, 4.6, 0.14, 0, 0.75, 2.75, 0x6a645a, 0, 0, Math.PI / 2);
      for (const sx of [-1, 1]) B.box(0.1, 0.7, 6, sx * 2.95, 0.9, 0, 0xd9b23a); B.box(6, 0.1, 0.1, 0, 1.2, -2.95, 0xd9b23a);
      { const d = new Builder(); d.cyl(0.62, 0.12, 0, 0, 0, 0x3a3833); for (let k = 0; k < 4; k++) d.box(1.1, 0.04, 0.22, 0, 0.08, 0, 0x8a8a84, 0, k * Math.PI / 4, 0.25); anim.fan = d.build();
        const c = new Builder(); for (let k = 0; k < 3; k++) c.cyl(0.24, 0.08, 2.1, 2.62, 0.6 + k * 0.9, 0x7fe8ff); anim.glow = c.build(); }
      break; }
    case 'pump':
      B.box(3.8, 1.2, 3.8, 0, -0.2, 0, conc2);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add(G.cyl6, 0.09, 3.3, 0.09, sx * 0.75, 1.8, sz * 0.75, 0x3a3a3a, -sz * 0.2, 0, sx * 0.2);
      B.box(0.35, 0.35, 0.35, 0, 3.45, 0, 0x333333);
      B.add(G.cyl10, 0.6, 1.4, 0.6, 1.25, 1.05, 1.1, T.body); B.box(0.9, 0.8, 1, -1.15, 0.8, 1.1, T.acc);
      B.cyl(0.65, 0.12, 1.25, 0.6, 1.1, T.dark); B.cyl(0.65, 0.12, 1.25, 1.5, 1.1, T.dark);
      B.add(G.cyl6, 0.1, 2.4, 0.1, 0, 0.6, 0.2, 0x4a4a46, 0, 0, Math.PI / 2); B.add(G.cyl6, 0.25, 0.9, 0.25, 0, 0.7, -1.3, 0x5a564f);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.12, 0.6, 0.12, sx * 1.75, 0.65, sz * 1.75, 0xd9b23a);
      B.box(3.5, 0.06, 0.06, 0, 0.95, 1.75, 0xd9b23a); B.box(3.5, 0.06, 0.06, 0, 0.95, -1.75, 0xd9b23a); B.box(0.06, 0.06, 3.5, 1.75, 0.95, 0, 0xd9b23a); B.box(0.06, 0.06, 3.5, -1.75, 0.95, 0, 0xd9b23a);
      { const d = new Builder(); d.box(0.25, 0.3, 3.4, 0, 0, 0.3, 0x2f2f2f); d.box(0.45, 0.9, 0.35, 0, -0.25, 2.0, 0x4a4a4a); d.box(0.4, 0.5, 0.4, 0, -0.2, -1.4, T.dark); anim.beam = d.build(); }
      break;
    case 'repairbay':
      B.box(7.2, 1.2, 7.2, 0, -0.3, 0, conc); B.box(6.6, 0.1, 6.6, 0, 0.32, 0, 0x5a564f);
      for (let k = 0; k < 8; k++) B.box(0.5, 0.12, 0.3, -2.8 + k * 0.8, 0.33, 3.1, k % 2 ? 0x1c1c1c : 0xe8c02a);
      for (const sx of [-1, 1]) { B.box(0.35, 4.2, 0.35, sx * 2.9, 2.3, -1.2, 0xd9b23a); B.box(0.35, 4.2, 0.35, sx * 2.9, 2.3, 1.2, 0xd9b23a); }
      B.box(6.2, 0.45, 0.45, 0, 4.4, -1.2, 0xd9b23a); B.box(6.2, 0.45, 0.45, 0, 4.4, 1.2, 0xd9b23a); B.box(0.6, 0.6, 2.8, 0.8, 4.0, 0, 0x4a4a46);
      B.add(G.cyl6, 0.05, 1.4, 0.05, 0.8, 3.0, 0, 0x222222); B.box(0.5, 0.3, 0.5, 0.8, 2.2, 0, 0x5a564f);
      B.box(2.2, 2.4, 1.8, -2.4, 1.4, -2.6, T.body); B.box(1.6, 1.6, 0.1, -2.4, 1.6, -1.65, 0xf2f2ea); B.box(1.1, 0.35, 0.12, -2.4, 1.6, -1.6, 0x2eaa4a); B.box(0.35, 1.1, 0.12, -2.4, 1.6, -1.6, 0x2eaa4a);
      for (const sx of [-1, 1]) { B.add(G.cyl6, 0.08, 2.2, 0.08, sx * 3.3, 1.4, 3.3, 0x333333); B.add(G.sph, 0.22, 0.22, 0.22, sx * 3.3, 2.6, 3.3, 0x60ff90); }
      B.box(6.6, 0.25, 0.25, 0, 0.6, -3.4, T.acc);
      break;
    case 'silo': { // everything sits flush with the ground: apron, rim, dark shaft, lid rails, small control bunker
      B.box(9, 0.6, 9, 0, -0.15, 0, conc); B.box(8.6, 0.06, 8.6, 0, 0.17, 0, conc2);
      B.add(G.cyl16, 2.9, 0.32, 2.9, 0, 0.3, 0, 0x6f6a61); B.add(G.cyl16, 2.25, 0.34, 2.25, 0, 0.31, 0, 0x0c0c0c);
      for (const sz of [-1, 1]) { B.box(8.4, 0.16, 0.35, 0, 0.26, sz * 2.75, 0x4a4a46); for (let k = -4; k <= 4; k++) B.box(0.12, 0.2, 0.42, k * 1.0, 0.3, sz * 2.75, 0x2e2e2a); }
      B.hazard(8.6, 0.12, 0, 0.12, 4.32, 'z', 1); B.hazard(8.6, 0.12, 0, 0.12, -4.32, 'z', -1); B.hazard(8.6, 0.12, 4.32, 0.12, 0, 'x', 1); B.hazard(8.6, 0.12, -4.32, 0.12, 0, 'x', -1);
      B.box(1.8, 0.9, 1.4, 3.3, 0.6, 3.3, T.body); B.camo(1.8, 0.92, 1.4, 3.3, 0.6, 3.3, 0, 5); B.box(0.5, 0.08, 0.05, 3.3, 0.75, 4.01, 0x3fb0ff); B.add(G.cyl6, 0.03, 2.2, 0.03, 3.8, 2.0, 3.0, 0x222222);
      for (const [vx, vz] of [[-3.4, 3.4], [-3.4, -3.4], [3.4, -3.4]]) { B.add(G.cyl10, 0.22, 0.5, 0.22, vx, 0.4, vz, 0x5a5a56); B.add(G.cyl10, 0.26, 0.06, 0.26, vx, 0.66, vz, 0x2e2e2a); }
      for (const [lx, lz] of [[-4.1, 0], [4.1, 0], [0, -4.1], [0, 4.1]]) B.box(0.18, 0.12, 0.18, lx, 0.24, lz, 0xff4020);
      { const d = new Builder(); d.box(2.9, 0.3, 5.4, 0, 0, 0, 0x6f7a52); d.camo(2.9, 0.32, 5.4, 0, 0, 0, 0, 6); d.box(0.3, 0.36, 5.4, 1.3, 0.02, 0, T.acc); d.hazard(2.9, 0.1, 0, 0.0, 2.72, 'z', 1); d.hazard(2.9, 0.1, 0, 0.0, -2.72, 'z', -1); anim.lid = d.build(); }
      break; }
    case 'airfactory': { // arched hangar, control tower, apron with markings, windsock
      B.box(9.6, 2, 9.4, 0, -0.5, 0, conc); B.box(9.4, 0.1, 9.2, 0, 0.52, 0, 0x7a746a);
      B.add(G.cyl16, 3.7, 7.2, 3.3, 0, 0.55, -0.6, T.body, Math.PI / 2, 0, 0); B.box(7.6, 1.2, 7.4, 0, 0, -0.6, conc2);
      for (let k = 0; k < 5; k++) B.add(G.cyl16, 3.78, 0.16, 3.38, 0, 0.55, -4 + k * 1.7, T.dark, Math.PI / 2, 0, 0);
      B.add(G.cyl16, 3.74, 0.4, 3.34, 0, 0.55, 2.85, T.acc, Math.PI / 2, 0, 0);
      B.box(5.0, 3.2, 0.12, 0, 2.0, 3.0, 0x2c2a26); for (let k = 0; k < 6; k++) B.box(0.06, 3.1, 0.14, -2.1 + k * 0.84, 2.0, 3.02, 0x3a3833);
      for (let k = 0; k < 6; k++) B.box(0.8, 0.22, 0.14, -2.1 + k * 0.84, 3.7, 3.04, k % 2 ? 0x1a1a1a : 0xf0b44a);
      B.box(1.3, 4.6, 1.3, 3.9, 2.3, -3.6, conc2); B.box(1.9, 1.0, 1.9, 3.9, 5.0, -3.6, 0x9fd3e6); B.box(2.1, 0.2, 2.1, 3.9, 5.6, -3.6, T.acc); B.add(G.cyl6, 0.04, 1.4, 0.04, 3.9, 6.4, -3.6, 0x333333); B.box(0.2, 0.2, 0.2, 3.9, 7.1, -3.6, 0xff3020);
      B.box(7.0, 0.06, 2.6, 0, 0.58, 4.4, 0x55524b); for (let k = 0; k < 3; k++) B.box(1.0, 0.08, 0.22, -2.4 + k * 2.4, 0.6, 4.4, 0xf0f0e8); for (const sx of [-1, 1]) B.box(0.12, 0.08, 2.4, sx * 3.4, 0.6, 4.4, 0xf0b44a);
      B.add(G.cyl6, 0.05, 3, 0.05, -4.3, 1.9, 3.9, 0x6a6a64); B.add(G.cone, 0.22, 0.9, 0.22, -4.3, 3.2, 4.3, 0xff7a20, Math.PI / 2, 0, 0);
      break; }
    case 'cybfactory': { // armoured block with growth vats and pipes
      B.box(7.2, 2, 6.8, 0, -0.5, 0, conc); B.box(5.8, 3.0, 4.8, 0, 2.0, -0.3, T.body); B.box(5.9, 0.3, 4.9, 0, 3.6, -0.3, T.acc); B.box(4.6, 0.5, 3.6, 0, 3.95, -0.6, T.dark);
      for (const sx of [-1, 1]) { B.add(G.cyl16, 0.55, 2.6, 0.55, sx * 2.0, 1.8, 2.35, 0x9fd3e6); B.add(G.cyl16, 0.4, 2.3, 0.4, sx * 2.0, 1.7, 2.35, 0x4fd08a); B.add(G.cyl16, 0.62, 0.25, 0.62, sx * 2.0, 3.15, 2.35, T.dark); B.add(G.cyl16, 0.62, 0.25, 0.62, sx * 2.0, 0.55, 2.35, T.dark); }
      B.box(1.8, 2.2, 0.12, 0, 1.6, 2.13, 0x2c2a26); B.box(1.9, 0.18, 0.14, 0, 2.8, 2.15, 0xf0b44a);
      for (let k = 0; k < 3; k++) B.add(G.cyl10, 0.1, 4.6, 0.1, -2.7, 2.6, -2.4 + k * 0.5, 0x8e8e88, Math.PI / 2, 0, 0.05 * k);
      B.add(G.cyl16, 0.4, 2.2, 0.4, 2.2, 4.8, -2.0, 0x55524b); B.add(G.cyl16, 0.48, 0.2, 0.48, 2.2, 5.9, -2.0, T.acc);
      B.box(0.6, 0.6, 0.6, -1.4, 4.4, -1.4, 0x3a3833); for (let k = 0; k < 3; k++) B.box(0.05, 0.5, 0.55, -1.65 + k * 0.25, 4.5, -1.4, 0x22201d);
      break; }
    case 'zenit': { // energy station: round plinth, six storage cells in a ring, tapering emitter spire with focusing rings
      B.add(G.cyl16, 3.7, 0.7, 3.7, 0, -0.1, 0, conc); B.add(G.cyl16, 3.45, 0.1, 3.45, 0, 0.28, 0, conc2); B.add(G.cyl16, 2.0, 0.5, 2.0, 0, 0.5, 0, 0x4a4d50);
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, x = Math.sin(a) * 2.7, z = Math.cos(a) * 2.7; B.add(G.cyl16, 0.62, 0.35, 0.62, x, 0.45, z, 0x3a3d40); B.add(G.cyl16, 0.5, 0.3, 0.5, x, 2.55, z, 0x3a3d40); B.add(G.cyl16, 0.3, 0.25, 0.3, x, 2.8, z, T.acc); B.box(0.16, 0.16, 1.7, x * 0.62, 2.55, z * 0.62, 0x6a6e72, 0, a, 0); B.box(0.34, 0.12, 1.2, x * 0.6, 0.38, z * 0.6, 0x222426, 0, a, 0); }
      B.add(G.cyl16, 1.25, 1.6, 1.25, 0, 1.4, 0, T.body); B.add(G.cyl16, 1.3, 0.16, 1.3, 0, 2.1, 0, T.acc); B.add(G.cyl16, 0.95, 1.5, 0.95, 0, 2.9, 0, 0x5b6064); B.add(G.cyl16, 0.68, 2.0, 0.68, 0, 4.5, 0, 0x4a4d50); B.add(G.cyl16, 0.45, 2.2, 0.45, 0, 6.4, 0, 0x3a3d40);
      for (const [y, r] of [[3.8, 1.25], [5.1, 1.05], [6.3, 0.88], [7.3, 0.72]]) { B.add(G.cyl16, r, 0.14, r, 0, y, 0, 0x8d9398); B.add(G.cyl16, r * 0.86, 0.18, r * 0.86, 0, y, 0, 0x2a2d30); }
      for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.5; B.box(0.14, 4.2, 0.14, Math.sin(a) * 0.95, 5.3, Math.cos(a) * 0.95, 0x7b8085); }
      B.add(G.cyl16, 0.6, 0.5, 0.6, 0, 7.75, 0, 0x55595d);
      B.box(1.2, 1.0, 0.9, 0, 0.7, 3.3, T.body); B.box(0.7, 0.3, 0.06, 0, 0.85, 3.77, 0x3fb0ff);
      break; }
    case 'launchpad': { // orbital launch pad: concrete apron, flame trench, steel launch ring, service gantry with arms, fuel tanks
      B.box(7.6, 0.6, 7.6, 0, -0.15, 0, conc); B.box(7.2, 0.06, 7.2, 0, 0.17, 0, conc2);
      B.box(1.6, 0.08, 7.4, 0, 0.2, 0, 0x151515); B.add(G.cyl16, 1.6, 0.35, 1.6, 0, 0.35, 0, 0x5a5a56); B.add(G.cyl16, 1.25, 0.37, 1.25, 0, 0.36, 0, 0x1a1a1a);
      for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.785; B.box(0.3, 0.9, 0.3, Math.sin(a) * 1.35, 0.8, Math.cos(a) * 1.35, 0x8a8a86); }
      for (let y = 0; y < 7; y++) { B.box(0.12, 1.3, 0.12, 2.4, 0.95 + y * 1.3, 0.55, 0xc8321e); B.box(0.12, 1.3, 0.12, 3.4, 0.95 + y * 1.3, 0.55, 0xc8321e); B.box(0.12, 1.3, 0.12, 2.4, 0.95 + y * 1.3, -0.55, 0xc8321e); B.box(0.12, 1.3, 0.12, 3.4, 0.95 + y * 1.3, -0.55, 0xc8321e);
        B.box(1.1, 0.1, 1.2, 2.9, 0.35 + (y + 1) * 1.3, 0, 0x8a2418); }
      for (const ay of [4.2, 7.4]) B.box(1.6, 0.18, 0.3, 1.5, ay, 0, 0x4a4a46);
      B.add(G.cyl6, 0.05, 1.4, 0.05, 2.9, 10.2, 0, 0x222222); B.box(0.18, 0.18, 0.18, 2.9, 10.95, 0, 0xff3020);
      for (const tz of [-2.6, 2.6]) { B.add(G.cyl16, 0.6, 1.8, 0.6, -2.6, 0.9, tz, 0xe8e8e2, Math.PI / 2, 0, 0); B.add(G.cyl16, 0.62, 0.12, 0.62, -2.6, 0.9, tz + 0.9 * Math.sign(tz), 0x3fb0ff, Math.PI / 2, 0, 0); }
      B.hazard(7.2, 0.12, 0, 0.12, 3.62, 'z', 1); B.hazard(7.2, 0.12, 0, 0.12, -3.62, 'z', -1);
      break; }
    case 'vpad': { // rearming pad: concrete disc, amber ring, H marking, edge lights, fuel bowser
      B.add(G.cyl16, 2.2, 0.5, 2.2, 0, 0.0, 0, 0x6f6a61); B.add(G.cyl16, 1.9, 0.04, 1.9, 0, 0.27, 0, 0xf0b44a); B.add(G.cyl16, 1.72, 0.05, 1.72, 0, 0.28, 0, 0x55524b);
      B.box(0.18, 0.04, 1.3, -0.45, 0.31, 0, 0xf0f0e8); B.box(0.18, 0.04, 1.3, 0.45, 0.31, 0, 0xf0f0e8); B.box(0.9, 0.04, 0.18, 0, 0.31, 0, 0xf0f0e8);
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; B.box(0.14, 0.12, 0.14, Math.sin(a) * 2.1, 0.3, Math.cos(a) * 2.1, k % 2 ? 0x40ff60 : 0xfff2c0); }
      B.box(0.7, 0.55, 1.1, 2.3, 0.3, -1.4, T.dark); B.add(G.cyl16, 0.3, 0.9, 0.3, 2.3, 0.62, -1.4, 0xc8321e, Math.PI / 2, 0, 0); B.add(G.cyl6, 0.04, 1.2, 0.04, 1.9, 0.4, -0.8, 0x222222, 0, 0, 1.2);
      break; }
    case 'radartower':
      // concrete tripod tower: round footing, three tapered legs leaning in, a cast platform on top carrying the rotating antenna
      B.add(G.cyl16, 1.95, 0.6, 1.95, 0, -0.25, 0, conc2); B.add(G.cyl16, 1.75, 0.12, 1.75, 0, 0.1, 0, 0x7a756b);
      for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5, ca = Math.cos(a), sa = Math.sin(a);
        B.box(0.5, 3.4, 0.5, ca * 1.03, 1.62, -sa * 1.03, conc, 0, a, 0.29); B.box(0.8, 0.35, 0.8, ca * 1.5, 0.22, -sa * 1.5, conc2, 0, a, 0);   // leg + foot block
        B.box(0.08, 3.0, 0.06, ca * 1.3, 1.5, -sa * 1.3, 0x6f6a61, 0, a, 0.29); }                                                           // pour seam
      for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5 + Math.PI / 3; B.box(0.12, 0.12, 1.35, Math.cos(a) * 0.62, 1.7, -Math.sin(a) * 0.62, 0x4a4d50, 0, a + Math.PI / 2, 0); }   // steel cross-bracing
      B.add(G.cyl16, 1.0, 0.45, 1.0, 0, 3.35, 0, conc); B.add(G.cyl16, 1.06, 0.1, 1.06, 0, 3.6, 0, 0x7a756b); B.add(G.cyl16, 1.02, 0.06, 1.02, 0, 3.2, 0, T.acc);
      B.add(G.cyl16, 0.35, 0.4, 0.35, 0, 3.8, 0, 0x6a6a64);   // pedestal for the rotating antenna
      { const d = new Builder();   // radar head: one solid oval reflector (back shell + rim), sensor on the oval face, post joining it to the turntable
        d.box(0.5, 0.3, 0.5, 0, 0.15, 0, 0x3c3e3a); d.box(0.22, 0.6, 0.22, 0, 0.55, -0.12, 0x4a4d50); d.box(0.5, 0.16, 0.42, 0, 0.82, -0.2, 0x4a4d50, -0.18, 0, 0);
        d.add(G.dome, 1.25, 0.3, 0.62, 0, 0.92, -0.1, 0x6f757a, -Math.PI / 2 - 0.18, 0, 0);                       // back shell
        d.add(G.cyl16, 1.3, 0.1, 0.67, 0, 0.92, -0.08, 0x34383c, Math.PI / 2 - 0.18, 0, 0);                        // rim
        d.add(G.cyl16, 1.22, 0.1, 0.6, 0, 0.92, -0.04, 0xb4babd, Math.PI / 2 - 0.18, 0, 0);                        // oval reflector face
        for (const k of [-0.6, 0, 0.6]) d.box(0.04, 1.1, 0.03, k, 0.92, 0.02 + Math.abs(k) * -0.02, 0x8a9094, -0.18, 0, 0);   // reflector ribs
        d.add(G.cyl16, 0.16, 0.24, 0.16, 0, 0.94, 0.08, 0x2a2c2e, Math.PI / 2 - 0.18, 0, 0); d.add(G.cyl16, 0.1, 0.06, 0.1, 0, 0.96, 0.21, 0x9fe0ff, Math.PI / 2 - 0.18, 0, 0);   // sensor on the face
        anim.dish = d.build(); }
      break;
    case 'ptrap': czech(B, -0.6, -0.4, 0, 0.3); czech(B, 0.7, -0.4, 0.4, 1.1); B.box(2.2, 0.2, 2.2, 0, -0.3, 0, 0x6a6458); break;
    case 'pwall': return bldGeo('wall', team);
    case 'cls_aa': stepBase(B, T); break;
    case 'cls_bunker':
      // round concrete pillbox: thick wall, a dark firing slit all the way round, overhanging roof slab, rear door
      B.add(G.cyl16, 2.25, 0.3, 2.25, 0, 0.05, 0, conc2);                  // footing
      B.add(G.cyl16, 2.0, 0.85, 2.0, 0, 0.6, 0, conc);                     // lower wall
      B.add(G.cyl16, 2.02, 0.3, 2.02, 0, 1.17, 0, 0x161616);               // firing slit
      B.add(G.cyl16, 2.04, 0.28, 2.04, 0, 1.46, 0, conc);                  // lintel
      B.add(G.cyl16, 2.4, 0.32, 2.4, 0, 1.75, 0, conc2);                   // roof slab
      B.add(G.cyl16, 2.42, 0.06, 2.42, 0, 1.6, 0, T.acc);                  // team stripe under the slab edge
      B.add(G.dome, 2.1, 0.4, 2.1, 0, 1.9, 0, conc);                       // shallow roof
      B.box(0.9, 1.0, 0.3, 0, 0.6, -2.0, 0x2a2a28); B.box(1.1, 0.12, 0.35, 0, 1.15, -2.0, conc2);   // rear door
      for (let k = 0; k < 6; k++) { const a = k * 1.05 + 0.3; B.box(0.5, 0.35, 0.05, Math.sin(a) * 2.01, 0.35 + (k % 2) * 0.3, Math.cos(a) * 2.01, 0x7a756b, 0, a, 0); } // weathered patches
      break;
    case 'cls_hard':   // low: the dark armoured base with three arms, plus steel armour plates round the gun
      stepBase(B, T);
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + Math.PI / 6; B.box(0.62, 0.32, 0.12, Math.sin(a) * 0.95, 0.66, Math.cos(a) * 0.95, 0x3a3d41, -0.35, a, 0); }
      break;
    case 'cls_wgun': { // wall section like the plain wall, with a round armoured gun platform on top (turret sits at y 4.3)
      const st = 0x8a857b, st2 = 0x6c675e;
      B.box(5.8, 0.6, 2.8, 0, -0.1, 0, st2); B.box(5.7, 3.6, 1.4, 0, 1.6, 0, st);
      for (const sz of [-1, 1]) B.box(5.7, 1.4, 0.7, 0, 0.75, sz * 0.85, st2, sz * 0.45, 0, 0);
      for (let i = -2; i <= 2; i++) for (const sz of [-1, 1]) B.box(0.05, 3.5, 0.04, i * 1.15 + 0.57, 1.6, sz * 0.71, st2);
      B.box(5.75, 0.3, 1.6, 0, 3.5, 0, 0x7a756b);
      B.add(G.cyl16, 1.75, 1.6, 1.75, 0, 3.0, 0, st);                          // round gun platform grown out of the wall
      B.add(G.cyl16, 1.95, 0.3, 1.95, 0, 3.95, 0, st2); B.add(G.cyl16, 1.97, 0.06, 1.97, 0, 3.78, 0, T.acc);
      B.add(G.cyl16, 1.25, 0.12, 1.25, 0, 4.15, 0, 0x4a4a46);
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.2; B.box(0.5, 0.35, 0.18, Math.sin(a) * 1.85, 4.25, Math.cos(a) * 1.85, st2, 0, a, 0); } // crenels
      for (const sz of [-1, 1]) B.box(0.9, 0.14, 0.06, 0, 2.9, sz * 1.76, 0x141414);                                  // firing slits
      break; }
    case 'cls_fort': { // hexagonal concrete keep on a stepped hexagonal base, sloped buttresses (turret sits at y 5.6)
      const st = 0x8a857b, st2 = 0x6c675e, cap = 0x7a756b, r6 = Math.PI / 6;
      B.add(G.cyl6, 4.3, 0.7, 4.3, 0, 0.05, 0, st2); B.add(G.cyl6, 3.9, 1.2, 3.9, 0, 0.9, 0, st); B.add(G.cyl6, 3.95, 0.08, 3.95, 0, 1.5, 0, 0x5a554d); // stepped base
      for (let k = 0; k < 6; k++) { const a = k * TAU / 6; B.box(1.4, 2.6, 0.9, Math.sin(a) * 3.1, 2.3, Math.cos(a) * 3.1, st2, -0.35, a, 0); }   // sloped buttresses
      B.add(G.cyl6, 2.6, 4.0, 2.6, 0, 3.4, 0, st, 0, r6, 0);                                  // keep
      B.add(G.cyl6, 2.65, 0.25, 2.65, 0, 4.1, 0, 0x141414, 0, r6, 0); B.add(G.cyl6, 2.67, 0.1, 2.67, 0, 4.7, 0, T.acc, 0, r6, 0);   // firing slits, team stripe
      B.add(G.cyl6, 2.95, 0.4, 2.95, 0, 5.4, 0, cap, 0, r6, 0);                               // cap
      for (let k = 0; k < 6; k++) { const a = k * TAU / 6; B.box(0.45, 0.4, 0.45, Math.sin(a) * 2.75, 5.8, Math.cos(a) * 2.75, st2); }   // corner merlons
      B.add(G.cyl16, 1.6, 0.12, 1.6, 0, 5.6, 0, 0x4a4a46);                                    // turret ring
      break; }
    case 'cls_pit': stepBase(B, T); for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + Math.PI / 3, x = Math.cos(a) * 1.3, z = -Math.sin(a) * 1.3; B.box(0.5, 0.22, 0.32, x, 0.11, z, 0x5a5a3a, 0, a + Math.PI / 2, 0); B.box(0.42, 0.18, 0.28, x, 0.31, z, 0x6a5a3a, 0, a + Math.PI / 2, 0); } break;   // ammunition crates, one in each gap between the arms
    case 'tower':
      // concrete foundation only (round centre + three arms), gun on the turntable
      stepBase(B, T);
      break;
    case 'wall': { // modern reinforced-concrete barrier wall: footing, sloped buttresses, precast panels, steel top rail
      const st = 0x8a857b, st2 = 0x6c675e;
      B.box(5.8, 0.6, 2.8, 0, -0.1, 0, st2);                                  // footing
      B.box(5.7, 3.6, 1.4, 0, 1.6, 0, st);                                    // wall slab
      for (const sz of [-1, 1]) B.box(5.7, 1.4, 0.7, 0, 0.75, sz * 0.85, st2, sz * 0.45, 0, 0); // sloped lower buttresses
      for (let i = -2; i <= 2; i++) for (const sz of [-1, 1]) B.box(0.05, 3.5, 0.04, i * 1.15 + 0.57, 1.6, sz * 0.71, st2); // panel joints
      B.box(5.75, 0.3, 1.6, 0, 3.5, 0, 0x7a756b);                             // cap beam
      B.box(5.72, 0.06, 1.42, 0, 2.7, 0, 0x6c675e);                           // pour joint
      for (const sx of [-1.7, 1.7]) for (const sz of [-1, 1]) B.box(0.8, 0.14, 0.06, sx, 2.2, sz * 0.72, 0x141414); // firing slits
      for (const sx of [-2.6, 0, 2.6]) B.add(G.cyl6, 0.05, 0.7, 0.05, sx, 3.95, 0, 0x3a3a38); B.box(5.7, 0.06, 0.06, 0, 4.25, 0, 0x3a3a38); // steel rail
      break; }
    case 'citadel': { sqFort(B, T, conc, conc2, 1.45, 5.0, 2);
      break; }    default: if (BD[type] && BD[type].nm && NTM[BD[type].nm]) { const GB = new Builder();
        const glass = (geo, sx, sy, sz, x, y, z, col, op, rx, ry, rz) => B.add(geo, sx, sy, sz, x, y, z, col, rx || 0, ry || 0, rz || 0);
        const glow = (geo, sx, sy, sz, x, y, z, col, rx, ry, rz) => GB.add(geo, sx, sy, sz, x, y, z, col, rx || 0, ry || 0, rz || 0);
        const ring = (R, t, x, y, z, col, op, rx) => B.add(new THREE.TorusGeometry(R, t, 6, 28).toNonIndexed(), 1, 1, 1, x, y, z, col, rx || 0, 0, 0);
        const seg = (x1, y1, z1, x2, y2, z2, w, col) => { const a = new THREE.Vector3(x1, y1, z1), b = new THREE.Vector3(x2, y2, z2), d = b.clone().sub(a), L = d.length(); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); const e = new THREE.Euler().setFromQuaternion(q, 'XYZ'); const m = a.add(b).multiplyScalar(0.5); B.box(w, L, w, m.x, m.y, m.z, col, e.x, e.y, e.z); };
        NTM[BD[type].nm](B, G, TAU, T, () => 1, glass, glow, ring, seg); if (GB.parts.length) anim.nglow = GB.build(); }
      else if (type === 'mine') { B.add(G.cyl16, 0.7, 0.22, 0.7, 0, 0.08, 0, 0x4a4e3c); B.add(G.cyl16, 0.32, 0.12, 0.32, 0, 0.22, 0, 0x2c2e26); B.add(G.cyl6, 0.06, 0.1, 0.06, 0, 0.32, 0, 0xc03020); }
  }
  // foundation skirt reaching down into the ground, so nothing floats on a slope
  if (type === 'cls_pit' || type === 'cls_aa' || type === 'tower' || type === 'cls_hard') B.add(G.trefoil, 1.0, 0.9, 1.0, 0, -0.9, 0, 0x3c3f42);   // short footing below ground for slopes
  else if (type === 'cls_bunker') { const r = 2.2; B.add(G.cyl16, r, 3.0, r, 0, -1.55, 0, conc2); }
    else if (type === 'cls_fort') B.add(G.cyl6, 4.3, 3.0, 4.3, 0, -1.75, 0, conc2);
    else if (type === 'cls_hard') { const sz = BD[type] ? BD[type].size : (DCLASS[type.slice(4)] || { size: 3.6 }).size; B.box(sz * 1.05, 3.0, sz * 1.05, 0, -1.7, 0, conc2); }
  const res = { geo: B.build(), anim }; bldCache[key] = res; return res;
}

// ================= ENTITIES =================
const ents = []; let uid = 1; const EID = new Map(); const byId = id => EID.get(id);
const glowDisc = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
const glowMat = TEAMC.map((t, i) => new THREE.MeshBasicMaterial({ color: [0x66ccff, 0xff7040, 0xffd040][i] || t.acc, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));

function createUnit(team, d, x, z, tier, pal) {
  if (pal === undefined) pal = team;
  const T = TEAMS[team]; const st = unitStats(d, team); if (tier !== undefined) st.hp = Math.round(st.hp * TIERS[tier].hp); const g = unitGeo(d, pal);
  const grp = new THREE.Group(); grp.rotation.order = 'YXZ';
  const body = new THREE.Mesh(g.body, matUnit); body.castShadow = true; grp.add(body);
  const tur = new THREE.Mesh(g.tur, matUnit); tur.position.y = g.turY; tur.castShadow = true; grp.add(tur); const mslMesh = attachMissile(tur, g);
  if (d.pr === 'hover') { const gl = new THREE.Mesh(glowDisc, glowMat[pal]); gl.scale.set(CH[d.ch].size * 1.1, 1, CH[d.ch].size * 1.9); gl.position.y = 0.05; grp.add(gl); }
  scene.add(grp);
  const u = { kind: 'unit', team, d, st, x, z, y: heightAt(x, z), hp: st.hp, maxHp: st.hp, r: 1.0 * CH[d.ch].size, h: g.turY + 0.6, heading: team === 0 ? Math.PI * 0.75 : -Math.PI * 0.25, vx: 0, vz: 0, mesh: grp, tur, mslMesh, turYaw: 0, state: 'idle', tx: x, tz: z, target: null, cd: srand(0, 0.5), acq: srand(0, 0.3), isTruck: d.wp === 'truck', bob: Math.random() * 6, smokeT: 0, alive: true, id: uid++, lastHit: -99, amove: false, lx: x, lz: z, tier, post: null, pal, fire: 0, mvo: 1, ret: 0, pat: null };
  u.air = PR[d.pr].air || null; u.alt = u.air === 'rotor' ? DRONE_ALT : 0; u.maxAmmo = u.air === 'vtol' ? (VAMMO[d.wp] || 4) : 0; u.ammo = u.maxAmmo;
  if (g.legGeo) { u.legs = g.hips.map(h => { const l = new THREE.Mesh(g.legGeo, matUnit); l.position.set(h[0], h[1], h[2]); l.castShadow = true; grp.add(l); return l; }); u.walk = 0; }
  if (g.rotors) u.rotors = g.rotors.map(r => { const b = new THREE.Mesh(g.bladeGeo, matUnit); b.position.set(r[0], r[1], r[2]); grp.add(b); return b; });
  ents.push(u); EID.set(u.id, u); T.units++; return u;
}

function bldY(x, z, size) { const r = size * 0.4; let s = 0; const pts = [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r]]; for (const p of pts) s += heightAt(x + p[0], z + p[1]); return s / pts.length; }
function attachMissile(turMesh, g) { if (!g.msl) return null; const m = new THREE.Mesh(missileGeo(g.msl.kind), matVC); m.position.set(g.msl.x, g.msl.y, g.msl.z); m.rotation.x = -g.msl.a; m.scale.setScalar(g.msl.len); m.castShadow = true; turMesh.add(m); return m; }
function makeBldMesh(type, team) { // team = colour palette index
  const g = bldGeo(type, team); const grp = new THREE.Group(); const main = new THREE.Mesh(g.geo, matVC); main.castShadow = true; main.receiveShadow = true; grp.add(main); const parts = {};
  if (type === 'hq') { const d = new THREE.Mesh(bldGeo('radartower', team).anim.dish, matVC); d.position.set(0, 7.0, 0.9); d.scale.setScalar(1.35); grp.add(d); parts.dish = d; }
  if (type === 'lab') { const d = new THREE.Mesh(g.anim.dish, matVC); d.position.set(-1.6, 4.05, 0.2); grp.add(d); parts.dish = d; }
  if (type === 'generator') { const f = new THREE.Mesh(g.anim.fan, matVC); f.position.set(-0.9, 3.15, 0.9); grp.add(f); parts.fan = f; const gl = new THREE.Mesh(g.anim.glow, matGlow); grp.add(gl); parts.glow = gl; }
  if (type === 'pump') { const b = new THREE.Mesh(g.anim.beam, matVC); b.position.set(0, 3.55, 0); grp.add(b); parts.beam = b; }
  if (type === 'silo') { for (const sd of [-1, 1]) { const l = new THREE.Mesh(g.anim.lid, matVC); l.position.set(sd * 1.45, 0.5, 0); l.scale.x = sd; l.castShadow = true; grp.add(l); parts[sd < 0 ? 'lidL' : 'lidR'] = l; }
    const L = 9; const m = new THREE.Mesh(missileGeo('icbm'), matVC); m.rotation.x = -Math.PI / 2; m.scale.setScalar(L); m.position.y = -L * 0.62; grp.add(m); parts.msl = m; parts.mslL = L; }
  if (g.anim.nglow) grp.add(new THREE.Mesh(g.anim.nglow, matGlow));
  if (type === 'radartower') { const d = new THREE.Mesh(g.anim.dish, matVC); d.position.set(0, 3.95, 0); d.scale.setScalar(1.9); grp.add(d); parts.dish = d; }
  if (type === 'tower' || BD[type].tw) {
    const t = new THREE.Group(); t.position.y = BD[type].ty || 3.3; t.scale.setScalar(BD[type].ts || 1); grp.add(t);
    parts.wl = BD[type].tw ? [BD[type].tw] : ['mg', 'cannon', 'rockets', 'laser'];
    for (const w of parts.wl) { const ug = unitGeo({ ch: 'heavy', pr: 'wheels', wp: w, bld: 1 }, team); const m = new THREE.Mesh(ug.tur, matUnit); m.castShadow = true; m.visible = false; t.add(m); parts[w] = m; const ms = attachMissile(m, ug); if (ms) parts.msl = ms; }
    parts.tur = t;
  }
  return { grp, parts };
}
function wellAt(x, z) { for (const w of WELLS) if (Math.hypot(w.x - x, w.z - z) < 1) return w; return null; }

function createBuilding(team, type, x, z, complete, rotOverride, tier, pal) {
  if (pal === undefined) pal = team;
  const def = BD[type]; const m = makeBldMesh(type, pal);
  const y = (type === 'pump' || type === 'generator') ? heightAt(x, z) : bldY(x, z, def.size); m.grp.position.set(x, y, z);
  const rot = rotOverride !== undefined && rotOverride !== null ? rotOverride : Math.round(Math.atan2(-x, -z) / (Math.PI / 2)) * (Math.PI / 2); m.grp.rotation.y = rot;
  if (type === 'zenit') { const mk = (g, x, y, z) => { const c = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x45d0ff, toneMapped: false })); c.position.set(x, y, z); m.grp.add(c); return c; };   // glowing cells show how full the station is
    const cg = new THREE.CylinderGeometry(0.44, 0.44, 1.8, 14); m.grp.userData.cells = [0, 1, 2, 3, 4, 5].map(k => { const c = mk(cg, Math.sin(k / 6 * TAU) * 2.7, 1.5, Math.cos(k / 6 * TAU) * 2.7); c.visible = false; return c; }); mk(new THREE.SphereGeometry(0.42, 16, 12), 0, 8.15, 0); }
  if (type === 'launchpad') { const rk = rocketMesh(); rk.scale.setScalar(1.4); rk.position.y = 0.55; m.grp.add(rk); m.grp.userData.rk = rk; }   // the carrier rocket stands on the pad until launch
  scene.add(m.grp);
  const maxHp = Math.round(def.hp * TEAMS[team].shpMul * (tier !== undefined ? TIERS[tier].hp : 1));
  const b = { kind: 'bld', type, team, x, z, y, rot, def, hp: complete ? maxHp : maxHp * 0.1, maxHp, r: def.r || def.size * 0.55, h: def.h, tier, mesh: m.grp, parts: m.parts, complete: !!complete, built: complete ? 1 : 0, queue: [], prod: 0, rally: null, res: null, resProg: 0, cd: 0, acq: 0, target: null, turYaw: 0, alive: true, id: uid++, smokeT: 0, lastHit: -99, anim: Math.random() * 6, pal };
  if (!complete) m.grp.scale.y = 0.12;
  if (type === 'pump' || type === 'generator') { const w = wellAt(x, z); b.well = w; if (w) w.pump = b; }
  ents.push(b); EID.set(b.id, b); bldVer++; return b;
}
function completeBld(b) {
  b.complete = true; b.built = 1; b.mesh.scale.y = 1;
  if (b.team === 0) teamToast(`${b.def.icon} ${b.def.name} — gata!`, 'done');
}

// ================= FX =================
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
// solid round fireball for gun flashes: white-hot core, yellow body, orange rim
const ballTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,250,210,1)'); gr.addColorStop(0.22, 'rgba(255,225,70,1)'); gr.addColorStop(0.6, 'rgba(255,165,25,1)'); gr.addColorStop(0.82, 'rgba(240,90,10,.75)'); gr.addColorStop(1, 'rgba(200,60,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
function makePool(n, blend) { const arr = []; for (let i = 0; i < n; i++) { const m = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: blend }); const s = new THREE.Sprite(m); s.visible = false; scene.add(s); arr.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, s0: 1, s1: 2, a0: 1, g: 0, smoke: false }); } return arr; }
const addPool = makePool(420, THREE.AdditiveBlending), normPool = makePool(900, THREE.NormalBlending);
let addIdx = 0, normIdx = 0;
const FXT = {
  flash: { life: 0.14, s0: 1.6, s1: 4, a: 1, color: 0xfff0b0, v: 0, vy: 0 },
  fire: { life: 0.6, s0: 1.2, s1: 2.6, a: 0.95, color: 0xff7a22, v: 1.2, vy: 2 },
  spark: { life: 0.45, s0: 0.35, s1: 0.1, a: 1, color: 0xffd060, v: 6, vy: 7, g: 14 },
  smoke: { life: 2.6, s0: 1, s1: 4.2, a: 0.55, color: 0x48433c, v: 0.4, vy: 1.6, wind: 0.6 },
  mtrail: { life: 4.2, s0: 0.75, s1: 2.3, a: 0.62, color: 0xd6d2ca, v: 0.04, vy: 0.12, wind: 0.12 },
  trail: { life: 2.6, s0: 0.8, s1: 3.2, a: 0.85, color: 0xc4bfb5, v: 0.15, vy: 0.5, wind: 0.35 },
  dust: { life: 1.1, s0: 1, s1: 2.8, a: 0.4, color: 0xb59c78, v: 0.8, vy: 0.6 },
  blastball: { life: 0.42, s0: 2.4, s1: 5.2, a: 1, color: 0xffffff, v: 0, vy: 1.2, tex: 'ball' },
  gunflash: { life: 0.22, s0: 3.4, s1: 1.6, a: 1, color: 0xffffff, v: 0, vy: 0.4, tex: 'ball' },
  muzzle: { life: 0.06, s0: 0.7, s1: 1.1, a: 1, color: 0xfff3c0, v: 0, vy: 0 },
  snow: { life: 5, s0: 0.35, s1: 0.3, a: 0.9, color: 0xffffff, v: 0.6, vy: -5, wind: 0.8 },
  antiout: { life: 1.1, s0: 0.75, s1: 0.1, a: 1, color: 0xc88cff, v: 13, vy: 9, g: 13 },
  anti: { life: 0.5, s0: 0.9, s1: 0.15, a: 1, color: 0xb060ff, v: 0.3, vy: 0.2 },
  frost: { life: 0.9, s0: 0.55, s1: 0.12, a: 1, color: 0xbdf0ff, v: 1.1, vy: 1.4, g: 2.5 },
  iceshard: { life: 1.3, s0: 0.32, s1: 0.1, a: 1, color: 0xe4faff, v: 4.5, vy: 5.5, g: 11 },
  icemist: { life: 2.2, s0: 0.9, s1: 3, a: 0.45, color: 0xd8f2ff, v: 0.4, vy: 0.6, wind: 0.2 },
  brass: { life: 0.9, s0: 0.2, s1: 0.16, a: 1, color: 0xd9a63a, v: 1.6, vy: 3.5, g: 13 },
  bolt: { life: 0.35, s0: 0.9, s1: 0.2, a: 1, color: 0xa98bff, v: 2.5, vy: 1, g: 0 },
  rspark: { life: 0.5, s0: 0.6, s1: 0.1, a: 1, color: 0x8fe8ff, v: 3, vy: 2, g: 6 },
  steam: { life: 3, s0: 1.2, s1: 4.5, a: 0.5, color: 0xf2f2ee, v: 0.3, vy: 2.2, wind: 0.5 },
  flame: { life: 0.5, s0: 1.4, s1: 0.4, a: 0.9, color: 0xff8a30, v: 0.3, vy: 3 },
  ember: { life: 1.4, s0: 0.22, s1: 0.05, a: 1, color: 0xff9a30, v: 3, vy: 6, g: 4 },
  fireball: { life: 0.9, s0: 1.5, s1: 4.2, a: 0.9, color: 0xff6a18, v: 0.6, vy: 2.6 },
  blacksmoke: { life: 5, s0: 1.4, s1: 6.5, a: 0.62, color: 0x24211e, v: 0.35, vy: 2.4, wind: 0.7 },
};
function fx(type, x, y, z, size = 1) {
  const P = FXT[type]; const normal = type === 'smoke' || type === 'trail' || type === 'mtrail' || type === 'dust' || type === 'snow' || type === 'steam' || type === 'icemist';
  const p = (normal || type === 'blacksmoke' || P.tex === 'ball') ? normPool[normIdx = (normIdx + 1) % normPool.length] : addPool[addIdx = (addIdx + 1) % addPool.length];
  p.life = p.max = P.life * rand(0.8, 1.2); p.s0 = P.s0 * size; p.s1 = P.s1 * size; p.a0 = P.a; p.smoke = normal || type === 'blacksmoke'; p.fast = type === 'trail' || type === 'mtrail'; p.ball = P.tex === 'ball';
  p.vx = rand(-P.v, P.v) + (P.wind || 0); p.vy = P.vy * rand(0.6, 1.2); p.vz = rand(-P.v, P.v); p.g = P.g || 0;
  p.s.material.color.setHex(P.color); { const mp = P.tex === 'ball' ? ballTex : glowTex; if (p.s.material.map !== mp) p.s.material.map = mp; p.s.material.depthTest = P.tex !== 'ball'; } p.s.position.set(x, y, z); p.s.visible = true; p.s.scale.setScalar(p.s0);
}
function updFx(dt) {
  for (const pool of [addPool, normPool]) for (const p of pool) {
    if (!p.s.visible) continue; p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; }
    const k = 1 - p.life / p.max; p.s.scale.setScalar(lerp(p.s0, p.s1, k));
    p.s.material.opacity = p.ball ? (k < 0.45 ? 1 : (1 - k) / 0.55) : p.smoke ? p.a0 * (1 - k) * Math.min(1, k * (p.fast ? 30 : 6)) : p.a0 * (1 - k);
    if (p.s.position.y < -50) p.life = 0;
    p.vy -= p.g * dt; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
  }
}
let shake = 0;
// ---- explosion extras: ground shockwave, scorch marks, flying debris
const shockGeo = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
const shocks = []; for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; scene.add(m); shocks.push({ m, t: 0, max: 1, r: 1 }); }
const scorchTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(10,8,6,.95)'); gr.addColorStop(0.55, 'rgba(25,20,15,.7)'); gr.addColorStop(1, 'rgba(30,25,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(32 + rand(-24, 24), 32 + rand(-24, 24), rand(1, 4), 0, TAU); g.fill(); } return new THREE.CanvasTexture(c); })();
const scorchGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const scorches = []; let scIdx = 0; for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(scorchGeo, new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.visible = false; m.renderOrder = 1; scene.add(m); scorches.push({ m, t: 0 }); }
const debGeo = new THREE.BoxGeometry(1, 1, 1); const debMats = [0x2a2622, 0x4a4438, 0x6a5a40, 0x3a3f30].map(c => new THREE.MeshLambertMaterial({ color: c, flatShading: true }));
const debris = []; let dbIdx = 0; for (let i = 0; i < 48; i++) { const m = new THREE.Mesh(debGeo, debMats[i % 4]); m.visible = false; scene.add(m); debris.push({ m, t: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, smk: 0 }); }
function shockwave(x, z, r) { const s = shocks.find(q => !q.m.visible) || shocks[0]; s.m.position.set(x, heightAt(x, z) + 0.25, z); s.t = 0; s.max = 0.32 + r * 0.03; s.r = r; s.m.visible = true; }
function scorch(x, z, r) { const s = scorches[scIdx = (scIdx + 1) % scorches.length]; s.m.position.set(x, heightAt(x, z) + 0.08, z); s.m.rotation.y = rand(0, TAU); s.m.scale.set(r * 2, 1, r * 2); s.t = 40; s.m.visible = true; s.m.material.opacity = 0.85; }
function throwDebris(x, y, z, n, pw) { for (let i = 0; i < n; i++) { const d = debris[dbIdx = (dbIdx + 1) % debris.length]; const sz = rand(0.15, 0.4) * Math.min(2, pw); d.m.scale.set(sz, sz * rand(0.4, 1), sz * rand(0.6, 1.4)); d.m.position.set(x, y, z); const a = rand(0, TAU), v = rand(3, 7) * pw; d.vx = Math.sin(a) * v; d.vz = Math.cos(a) * v; d.vy = rand(5, 10) * pw; d.rx = rand(-12, 12); d.rz = rand(-12, 12); d.t = 3.5; d.smk = 0; d.burn = Math.random() < 0.5; d.m.visible = true; } }
const EXPL = 3; // impact explosions are 3x their original size
// solid 3D fireballs: opaque yellow-white core inside an orange shell, grows fast, darkens to red and fades
// fireball like a photo of a real gas explosion: soft round clouds, white-hot centre, then yellow, orange, deep red,
// dark smoke at the blurry edge. Painted once into textures; each explosion layers a few of them and lets them cool down.
const FB_TEX = (() => {
  const ramp = (h, cs) => { for (let i = 1; i < cs.length; i++) if (h <= cs[i][0]) { const a = cs[i - 1], b = cs[i], t = (h - a[0]) / (b[0] - a[0]); return [0, 1, 2].map(j => a[1][j] + (b[1][j] - a[1][j]) * t); } return cs[cs.length - 1][1]; };
  const HOT = [[0, [120, 30, 8]], [0.18, [205, 60, 12]], [0.38, [255, 135, 30]], [0.58, [255, 205, 80]], [0.78, [255, 244, 190]], [1, [255, 255, 245]]];
  const COOL = [[0, [34, 22, 18]], [0.16, [90, 28, 12]], [0.36, [180, 50, 12]], [0.6, [240, 110, 26]], [0.82, [255, 170, 60]], [1, [255, 215, 110]]];
  const mk = (seed, cs, soft, heatK) => { const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data;
    const ph = [0, 1, 2, 3, 4, 5].map(k => seed * 1.7 + k * 2.3);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1, a = Math.atan2(v, u), r = Math.hypot(u, v);
      const edge = 0.8 + 0.08 * Math.sin(3 * a + ph[0]) + 0.06 * Math.sin(5 * a + ph[1]) + 0.04 * Math.sin(9 * a + ph[2]) + 0.025 * Math.sin(15 * a + ph[3]);
      const turb = Math.sin(u * 9 + ph[4]) * Math.sin(v * 8 + ph[5]) * 0.5 + Math.sin(u * 19 + v * 7 + ph[2]) * Math.sin(v * 17 - u * 5 + ph[3]) * 0.3;
      const rr = r / edge; const heat = Math.max(0, Math.min(1, (1 - Math.pow(rr, 1.3)) * heatK + turb * 0.13));
      const al = Math.max(0, Math.min(1, (1 - rr) / soft)) * (0.85 + turb * 0.15); const col = ramp(heat, cs), o = (y * S + x) * 4;
      d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = Math.max(0, Math.min(255, al * al * (3 - 2 * al) * 255)); }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { hot: [0, 1, 2, 3].map(k => mk(k + 1, HOT, 0.5, 1.15)), cool: [0, 1, 2, 3].map(k => mk(k + 7, COOL, 0.32, 0.92)) }; })();
const FB_OP = 0.6; // explosions are 40% see-through
const FBALLS = []; for (let i = 0; i < 40; i++) {
  const g = new THREE.Group(); const sp = (tex, blend, order) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: blend || THREE.NormalBlending })); m.renderOrder = order; g.add(m); return m; };
  const body = [0, 1, 2, 3, 4].map(j => ({ m: sp(FB_TEX.cool[(i + j) % 4], 0, 2), dx: 0, dy: 0, dz: 0, s: 1 }));
  const core = [0, 1, 2].map(j => ({ m: sp(FB_TEX.hot[(i + j) % 4], 0, 3), dx: 0, dy: 0, dz: 0, s: 1 }));
  const glow = sp(glowTex, THREE.AdditiveBlending, 4);
  g.visible = false; scene.add(g); FBALLS.push({ m: g, body, core, glow, t: 0, life: 0, r: 1 }); }
let fbIdx = 0;
// light rays bursting out of an explosion: thin bright spikes, mostly upwards and sideways
const RAY_GEO = [0, 1, 2].map(v => { const B = new Builder(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), e = new THREE.Euler(), d = new THREE.Vector3();
  for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + v * 0.7 + Math.sin(i * 3.1 + v) * 0.2, el = 0.05 + Math.abs(Math.sin(i * 1.7 + v * 2.3)) * 1.1; d.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize();
    const L = 0.6 + Math.abs(Math.sin(i * 2.9 + v)) * 0.6; q.setFromUnitVectors(up, d); e.setFromQuaternion(q);
    B.add(G.cone, 0.045, L, 0.045, d.x * L / 2, d.y * L / 2, d.z * L / 2, i % 3 ? 0xffe9a0 : 0xffffff, e.x, e.y, e.z); }
  return B.build(); });
const RAYS = []; for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(RAY_GEO[i % 3], new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false })); m.visible = false; m.renderOrder = 3; scene.add(m); RAYS.push({ m, t: 0, life: 0.32, r: 1 }); }
let rayIdx = 0;
// burning streamers: fly out along the rays, arc over and fall to the ground trailing black smoke
const STREAM = [];
function streamers(x, y, z, r) { const n = Math.max(3, Math.min(12, Math.round(r * 1.3))); const a0 = rand(0, TAU);
  for (let i = 0; i < n; i++) { if (STREAM.length > 90) STREAM.shift(); const a = a0 + (i / n) * TAU + rand(-0.25, 0.25), el = rand(0.35, 1.1), sp = r * rand(3.2, 4.6) + 4;
    STREAM.push({ x, y, z, vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp, vz: Math.sin(a) * Math.cos(el) * sp, t: 0, life: rand(1.2, 1.9), tr: 0, s: Math.max(0.5, r * 0.16) }); } }
function updStreamers(dt) { for (let i = STREAM.length - 1; i >= 0; i--) { const q = STREAM[i]; q.t += dt; q.vy -= 13 * dt; q.vx *= 1 - 0.6 * dt; q.vz *= 1 - 0.6 * dt;
  q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const gy = heightAt(q.x, q.z);
  q.tr -= dt; if (q.tr <= 0) { q.tr = 0.03; const k = q.t / q.life; fx('blacksmoke', q.x, q.y, q.z, q.s * (0.75 + k * 0.6)); if (k < 0.7) fx('fire', q.x, q.y, q.z, q.s * 0.55 * (1 - k)); }
  if (q.y <= gy + 0.2 || q.t >= q.life) { fx('smoke', q.x, gy + 0.3, q.z, q.s * 1.2); fx('fire', q.x, gy + 0.2, q.z, q.s * 0.6); STREAM.splice(i, 1); } } }
function rays3D(x, y, z, r, life, tint) { const f = RAYS[rayIdx = (rayIdx + 1) % RAYS.length]; f.t = 0; f.r = r; f.life = life || 0.35; f.m.position.set(x, y, z); f.m.rotation.y = rand(0, TAU); f.m.visible = true; f.m.scale.setScalar(0.01); f.m.material.opacity = 0.4; const tt = tint || [1, 1, 1]; f.m.material.color.setRGB(tt[0], tt[1], tt[2]); }
function updRays(dt) { for (const f of RAYS) { if (!f.m.visible) continue; f.t += dt; const k = f.t / f.life; if (k >= 1) { f.m.visible = false; continue; }
  f.m.scale.setScalar(f.r * (0.5 + 1.3 * (1 - Math.pow(1 - k, 3)))); f.m.material.opacity = 0.4 * (k < 0.25 ? 1 : 1 - (k - 0.25) / 0.75); } }
const XLIGHTS = []; for (let i = 0; i < 4; i++) { const L = new THREE.PointLight(0xffc070, 0, 10, 1.6); L.visible = true; scene.add(L); XLIGHTS.push({ L, t: 1, life: 1, peak: 0 }); } let xlIdx = 0;
function xlight(x, y, z, r, tint, life) { if (Math.abs(x - cam.x) > 120 || Math.abs(z - cam.z) > 120) return; let o = XLIGHTS[0]; for (const q of XLIGHTS) if (q.t / q.life > o.t / o.life) o = q; const tt = tint || [1, 1, 1];
  o.t = 0; o.life = life; o.peak = 30 * r * r + 40; o.L.position.set(x, y + r * 0.6, z); o.L.distance = r * 9 + 8; o.L.color.setRGB(Math.min(1, tt[0]), Math.min(1, 0.72 * tt[1] + 0.05), Math.min(1, 0.4 * tt[2] + 0.05)); }
function updXLights(dt) { for (const o of XLIGHTS) { if (o.t >= o.life) { o.L.intensity = 0; continue; } o.t += dt; const k = Math.min(1, o.t / o.life); o.L.intensity = o.peak * (k < 0.1 ? k / 0.1 : Math.pow(1 - (k - 0.1) / 0.9, 2)); } }
function fireball3D(x, y, z, r, tint, str, lm) { xlight(x, y, z, r, tint, (0.5 + r * 0.04) * (lm || 1)); const f = FBALLS[fbIdx = (fbIdx + 1) % FBALLS.length];
  f.t = 0; f.tint = tint || [1, 1, 1]; f.life = (0.75 + r * 0.05) * (lm || 1); f.r = r; f.m.position.set(x, y + r * 0.45, z); f.m.visible = true;
  for (const q of f.body) { q.dx = rand(-0.4, 0.4); q.dy = rand(-0.15, 0.4); q.dz = rand(-0.4, 0.4); q.s = rand(0.75, 1.05); q.m.material.rotation = rand(0, TAU); q.m.material.color.setRGB(Math.min(1, f.tint[0]), Math.min(1, 0.4 + 0.6 * f.tint[1]), Math.min(1, 0.4 + 0.6 * f.tint[2])); }
  for (const q of f.core) { q.dx = rand(-0.18, 0.18); q.dy = rand(-0.1, 0.2); q.dz = rand(-0.18, 0.18); q.s = rand(0.7, 0.95); q.m.material.rotation = rand(0, TAU); q.m.material.color.setRGB(Math.min(1, f.tint[0]), Math.min(1, 0.55 + 0.45 * f.tint[1]), Math.min(1, 0.55 + 0.45 * f.tint[2])); }
  f.glow.material.color.setRGB(Math.min(1, f.tint[0]), Math.min(1, 0.55 * f.tint[1]), Math.min(1, 0.25 * f.tint[2]));
  updFireballs(0, f);
  if (str !== 0 && Math.abs(x - cam.x) < 110 && Math.abs(z - cam.z) < 110) streamers(x, y + r * 0.35, z, r * (str || 1)); }
function updFireballs(dt, only) { for (const f of only ? [only] : FBALLS) { if (!f.m.visible) continue; f.t += dt; const k = f.t / f.life; if (k >= 1) { f.m.visible = false; continue; }
  const grow = 1 - Math.pow(1 - Math.min(1, k / 0.28), 3), R = f.r * (0.3 + 0.75 * grow + 0.3 * k); f.m.position.y += dt * f.r * 0.5;
  // the cloud: grows fast, rises a little, cools from orange to red and smoke, then fades
  const bo = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4, dk = Math.max(0, (k - 0.35) / 0.65);
  for (const q of f.body) { const sc = R * 1.5 * q.s * (1 + 0.25 * k); q.m.scale.set(sc, sc, 1); q.m.position.set(q.dx * R, q.dy * R + k * R * 0.25, q.dz * R); q.m.material.opacity = bo * FB_OP;
    const c = 1 - dk * 0.62; q.m.material.color.setRGB(Math.min(1, f.tint[0]) * c, Math.min(1, 0.4 + 0.6 * f.tint[1]) * c * (1 - dk * 0.25), Math.min(1, 0.4 + 0.6 * f.tint[2]) * c * (1 - dk * 0.4)); }
  // the white-hot heart: biggest at the start, shrinks and fades as it burns out
  const co = k < 0.2 ? 1 : Math.max(0, 1 - (k - 0.2) / 0.35);
  for (const q of f.core) { const sc = R * 1.25 * q.s * (1 - 0.35 * k); q.m.scale.set(sc, sc, 1); q.m.position.set(q.dx * R, q.dy * R, q.dz * R); q.m.material.opacity = co * FB_OP; q.m.visible = co > 0; }
  const go = k < 0.1 ? 0.45 : Math.max(0, 0.45 * (1 - (k - 0.1) / 0.4)); f.glow.scale.setScalar(R * 2.4); f.glow.material.opacity = go; f.glow.visible = go > 0; } }
const XST = { shell: { t: [1, 0.85, 0.55], str: 0.6 }, rocket: { t: [1, 0.6, 0.35], str: 1 }, mortar: { t: [1, 0.78, 0.42], str: 0.9, dirt: 1 }, how: { t: [1, 0.7, 0.35], str: 1.3, dirt: 1.5 },
  salvo: { t: [1, 0.62, 0.3], str: 0.8 }, fire: { t: [1, 0.32, 0.12], str: 1.4, flames: 1 }, emp: { t: [0.3, 0.65, 1], str: 0, sparks: 1 }, plasma: { t: [0.5, 0.78, 1], str: 0.6, sparks: 1 },
  heavy: { t: [1, 0.42, 0.18], str: 1.7, dirt: 2 }, bomb: { t: [1, 0.66, 0.3], str: 1.2, dirt: 2 }, icbm: { t: [1, 0.95, 0.85], str: 2, dirt: 3 }, def: { t: [1, 1, 1], str: 1 } };
const xstyle = p => { const W = p.w; if (!W) return p.kind === 'shell' ? XST.shell : XST.rocket; return W.emp ? XST.emp : W.plasma ? XST.plasma : W.fire ? XST.fire : W.id === 'icbm' ? XST.icbm : W.kind === 'bomb' ? XST.bomb : W.big ? XST.heavy : W.art === 'how' ? XST.how : W.kind === 'salvo' ? XST.salvo : W.kind === 'rocket' ? XST.rocket : XST.mortar; };
function impactFx(x, y, z, sz, big, st) { st = st || XST.def;
  const near = Math.abs(x - cam.x) < 110 && Math.abs(z - cam.z) < 110;
  fx('flash', x, y, z, sz * 0.5); fireball3D(x, y, z, sz * 1.1, st.t, st.str);  fx('fire', x, y, z, sz * 0.5);
  if (st.dirt) for (let k = 0; k < 3 + st.dirt * 2; k++) fx('dust', x + rand(-1, 1) * sz * 0.3, y + rand(0.3, 1.6) * sz * 0.5, z + rand(-1, 1) * sz * 0.3, sz * (0.5 + st.dirt * 0.25));
  if (st.flames) for (let k = 0; k < 6; k++) fx('flame', x + rand(-1, 1) * sz * 0.5, y + 0.3, z + rand(-1, 1) * sz * 0.5, sz * 0.5);
  if (st.sparks) for (let k = 0; k < 14; k++) fx('spark', x, y + 0.5, z, 1.6);
  if (!near) { fx('smoke', x, y + 0.5, z, sz * 0.9); return; }
  for (let i = 0; i < 2; i++) fx('fireball', x + rand(-0.4, 0.4) * sz, y + rand(0.1, 0.5) * sz, z + rand(-0.4, 0.4) * sz, sz * 0.7);
  fx('smoke', x, y + 0.5 * sz, z, sz * 0.9); fx('smoke', x + rand(-1, 1) * sz * 0.4, y + 0.9 * sz, z + rand(-1, 1) * sz * 0.4, sz * 0.7); fx('blacksmoke', x, y + 0.4 * sz, z, sz * 0.55);
  fx('dust', x, y, z, sz * 0.9); for (let k = 0; k < 6; k++) fx('spark', x, y + 0.3, z, 1.2); for (let k = 0; k < 4; k++) fx('ember', x, y + 0.3, z, 1);
  scorch(x, z, sz * 0.6); if (sz > 4) throwDebris(x, y + 0.3, z, big ? 6 : 3, 0.9);
  if (big) for (let k = 0; k < 4; k++) fx('fire', x + rand(-1, 1) * sz * 0.4, y, z + rand(-1, 1) * sz * 0.4, sz * 0.45);
  shake = Math.max(shake, Math.min(0.6, sz * 0.05 * Math.max(0, 1 - Math.hypot(x - cam.x, z - cam.z) / 80)));
}
// an air bomb: a carpet of fireballs that go up one after another over the whole blast area, with dark rubble thrown high
function bombFx(x, y, z, w) { if (Math.abs(x - cam.x) > 130 || Math.abs(z - cam.z) > 130) return;
  const n = w.big ? 8 : 5, R = w.splash * 0.85, fire = !!w.fire, tint = fire ? [1, 0.4, 0.16] : w.freeze ? [0.55, 0.85, 1] : [1, 0.68, 0.32];
  throwDebris(x, y + 0.5, z, w.big ? 16 : 10, w.big ? 1.5 : 1.15);
  for (let i = 0; i < n; i++) { const a = rand(0, TAU), d = R * Math.sqrt(rand(0.05, 1)), bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    later(i * rand(0.04, 0.08), () => { const gy = heightAt(bx, bz), r = (w.big ? 3.6 : 2.4) * rand(0.8, 1.15);
      if (w.freeze) { fireball3D(bx, gy + 0.2, bz, r, tint, 0.4, 0.9); fx('icemist', bx, gy + 0.4, bz, r * 0.9); for (let k = 0; k < 5; k++) fx('frost', bx + rand(-1.2, 1.2), gy + rand(0.2, 1.8), bz + rand(-1.2, 1.2), 1.3); fx('steam', bx, gy + 0.3, bz, r * 0.6); return; }
      fireball3D(bx, gy + 0.2, bz, r, tint, 0.4, 0.9); fx('fire', bx, gy + 0.4, bz, r * 0.5); fx('dust', bx, gy + 0.2, bz, r * 0.7);
      for (let k = 0; k < 3; k++) fx('ember', bx, gy + 0.5, bz, 1.2); if (fire) for (let k = 0; k < 3; k++) fx('flame', bx + rand(-1, 1), gy + 0.3, bz + rand(-1, 1), r * 0.45);
      if (i % 2 === 0) fx('blacksmoke', bx, gy + r * 0.6, bz, r * 0.6); scorch(bx, bz, r * 0.5); }); } }
// missiles on launchers: hidden after launch, back after reload
const reloadVis = [];
function updReload() { const t = S.time; for (let i = reloadVis.length - 1; i >= 0; i--) if (t >= reloadVis[i].t) { reloadVis[i].m.visible = true; reloadVis.splice(i, 1); } }
function updBoomFx(dt) {
  updReload(); updXLights(dt); updFireballs(dt); updRays(dt); updStreamers(dt);
  for (const s of shocks) if (s.m.visible) { s.t += dt; const k = s.t / s.max; if (k >= 1) { s.m.visible = false; continue; } const r = s.r * (0.6 + 2.4 * Math.sqrt(k)); s.m.scale.set(r, 1, r); s.m.material.opacity = 0.55 * (1 - k) * (1 - k); }
  for (const s of scorches) if (s.m.visible) { s.t -= dt; if (s.t < 8) s.m.material.opacity = 0.85 * Math.max(0, s.t / 8); if (s.t <= 0) s.m.visible = false; }
  for (const d of debris) if (d.m.visible) { d.t -= dt; const p = d.m.position; d.vy -= 18 * dt; p.x += d.vx * dt; p.y += d.vy * dt; p.z += d.vz * dt; d.m.rotation.x += d.rx * dt; d.m.rotation.z += d.rz * dt;
    const gy = heightAt(p.x, p.z) + 0.1; if (p.y < gy) { p.y = gy; if (Math.abs(d.vy) > 2.5) { d.vy *= -0.3; d.vx *= 0.5; d.vz *= 0.5; d.rx *= 0.5; d.rz *= 0.5; } else { d.vx = d.vz = d.vy = d.rx = d.rz = 0; } }
    d.smk -= dt; if (d.burn && d.smk <= 0 && d.t > 1.2) { d.smk = 0.07; fx('smoke', p.x, p.y, p.z, 0.3); if (d.vy > 0) fx('fire', p.x, p.y, p.z, 0.25); }
    if (d.t < 0.8) d.m.scale.multiplyScalar(1 - dt * 2.5); if (d.t <= 0) d.m.visible = false; }
}
function explosion(x, y, z, size) {
  const near = Math.abs(x - cam.x) < 90 && Math.abs(z - cam.z) < 90; // keep effects cheap off-screen
  fx('flash', x, y, z, size * 1.3); fireball3D(x, y, z, size * 1.6);
  if (near) {
    for (let i = 0; i < 2 + size * 2; i++) fx('fireball', x + rand(-0.6, 0.6) * size, y + rand(0, 0.6) * size, z + rand(-0.6, 0.6) * size, size * 0.75);
    for (let i = 0; i < 3 + size * 3; i++) fx('fire', x + rand(-0.5, 0.5) * size, y + rand(0, 0.5) * size, z + rand(-0.5, 0.5) * size, size * 0.8);
    for (let i = 0; i < 5 * size; i++) fx('spark', x, y, z, 1);
    for (let i = 0; i < 4 + size * 3; i++) fx('ember', x, y + 0.3, z, 1);
    for (let i = 0; i < 2 + size * 2; i++) fx('smoke', x + rand(-1, 1) * size, y + rand(0, 1), z + rand(-1, 1) * size, size);
    for (let i = 0; i < 1 + size; i++) later(0.15 + i * 0.12, () => fx('blacksmoke', x + rand(-0.5, 0.5) * size, y + 0.8, z + rand(-0.5, 0.5) * size, size * 0.8));
    fx('dust', x, heightAt(x, z) + 0.3, z, size * 1.5);
    shockwave(x, z, size * 1.6); scorch(x, z, size * 1.4); throwDebris(x, y + 0.5, z, Math.round(3 + size * 3), 0.7 + size * 0.25);
  }
  sfx(size > 1.5 ? 'bigboom' : 'boom', x, z);
  if (size > 1.5) { later(0.12, () => sfx('collapse', x, z)); } else { later(0.08, () => sfx('debris', x, z)); if (Math.random() < 0.45) later(rand(0.5, 1.1), () => { sfx('cookoff', x, z); fx('spark', x, y + 0.5, z, 1.2); fx('fire', x, y + 0.6, z, 0.6); }); }
  if (size > 1.5) shake = Math.max(shake, 0.5 * clamp(1 - Math.hypot(x - cam.x, z - cam.z) / 60, 0, 1));
}

// tracers & projectiles
// tracers: short glowing bolts that fly to the target (bright core + soft halo)
const tracerGeo = new THREE.BoxGeometry(0.07, 0.07, 1); const tracerMat = new THREE.MeshBasicMaterial({ color: 0xf4ffc0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
const tracerHaloGeo = new THREE.BoxGeometry(0.26, 0.26, 1.15); const tracerHaloMat = new THREE.MeshBasicMaterial({ color: 0xc8ff60, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
const tracers = []; for (let i = 0; i < 90; i++) { const m = new THREE.Mesh(tracerGeo, tracerMat); m.add(new THREE.Mesh(tracerHaloGeo, tracerHaloMat)); m.visible = false; m.renderOrder = 3; scene.add(m); tracers.push({ m, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, d: 0, p: 0, L: 1 }); }
let trIdx = 0;
const beamGeo = new THREE.BoxGeometry(0.6, 0.6, 1), beamMat = new THREE.MeshBasicMaterial({ color: 0x00ff1a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });   // intense green
const beamCore = new THREE.MeshBasicMaterial({ color: 0x2bff3c, fog: false, toneMapped: false }); const beamCoreGeo = new THREE.BoxGeometry(0.16, 0.16, 1);
const beams = []; for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(beamGeo, beamMat.clone()); m.add(new THREE.Mesh(beamCoreGeo, beamCore.clone())); m.visible = false; scene.add(m); beams.push({ m, life: 0 }); }
let bmIdx = 0;
const waveGeo = new THREE.TorusGeometry(1, 0.09, 6, 28), waves = []; for (let i = 0; i < 18; i++) { const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; scene.add(m); waves.push({ m, life: 0 }); }
let wvIdx = 0;
function soundWave(x1, y1, z1, x2, y2, z2, delay) { const w = waves[wvIdx = (wvIdx + 1) % waves.length]; Object.assign(w, { x1, y1, z1, x2, y2, z2, life: 0.42 + delay, max: 0.42, delay }); w.m.visible = false; w.m.position.set(x1, y1, z1); w.m.lookAt(x2, y2, z2); }
function updWaves(dt) { for (const w of waves) { if (w.life <= 0) continue; w.life -= dt; if (w.life <= 0) { w.m.visible = false; continue; } if (w.life > w.max) continue; const f = 1 - w.life / w.max; w.m.visible = true;
  w.m.position.set(lerp(w.x1, w.x2, f), lerp(w.y1, w.y2, f), lerp(w.z1, w.z2, f)); w.m.scale.setScalar(0.35 + f * 1.5); w.m.material.opacity = 0.85 * (1 - f * 0.7); } }
// zig-zag lightning made of short beams
function bolt(x1, y1, z1, x2, y2, z2, c1, c2) { let px = x1, py = y1, pz = z1; const n = 5; for (let i = 1; i <= n; i++) { const f = i / n, j = i === n ? 0 : 0.9; const nx = lerp(x1, x2, f) + rand(-j, j), ny = lerp(y1, y2, f) + rand(-j * 0.6, j * 0.6), nz = lerp(z1, z2, f) + rand(-j, j); beam(px, py, pz, nx, ny, nz, c1, c2); const b = beams[bmIdx]; b.thin = 0.3; px = nx; py = ny; pz = nz; } }
function beam(x1, y1, z1, x2, y2, z2, c1, c2) { const t = beams[bmIdx = (bmIdx + 1) % beams.length]; t.m.material.color.setHex(c1 || 0x00ff1a); t.m.children[0].material.color.setHex(c2 || 0x2bff3c); const d = Math.hypot(x2 - x1, y2 - y1, z2 - z1); t.m.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2); t.m.lookAt(x2, y2, z2); t.m.scale.set(1, 1, d); t.m.visible = true; t.life = 0.2; t.thin = 1; }
function tracer(x1, y1, z1, x2, y2, z2) { const t = tracers[trIdx = (trIdx + 1) % tracers.length]; const d = Math.hypot(x2 - x1, y2 - y1, z2 - z1) || 0.01;
  Object.assign(t, { x: x1, y: y1, z: z1, dx: (x2 - x1) / d, dy: (y2 - y1) / d, dz: (z2 - z1) / d, d, p: 0, L: Math.min(3, 0.6 + d * 0.3) }); t.m.lookAt(x2, y2, z2); t.m.position.set(x1, y1, z1); t.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(t.dx, t.dy, t.dz)); t.m.scale.set(1, 1, 0.01); t.m.visible = true; }
function updTracers(dt) { for (const t of tracers) { if (!t.m.visible) continue; t.p += 150 * dt; const head = Math.min(t.p, t.d), tail = Math.max(0, t.p - t.L); if (tail >= t.d) { t.m.visible = false; continue; }
  const mid = (head + tail) / 2; t.m.position.set(t.x + t.dx * mid, t.y + t.dy * mid, t.z + t.dz * mid); t.m.scale.set(1, 1, Math.max(0.05, head - tail)); } }
const antiMat = new THREE.MeshBasicMaterial({ color: 0xc070ff, toneMapped: false });
const plasmaMat = new THREE.MeshBasicMaterial({ color: 0x9affb8 });
const shellGeo = new THREE.SphereGeometry(0.2, 6, 4), rocketGeo = new THREE.ConeGeometry(0.18, 1.0, 6).rotateX(Math.PI / 2);
const artShellGeo = (() => { const B = new Builder(); B.add(G.cyl16, 0.16, 0.5, 0.16, 0, 0, 0, 0x1c1c1c); B.add(G.cone, 0.16, 0.32, 0.16, 0, 0.41, 0, 0x262626); B.add(G.cyl16, 0.17, 0.06, 0.17, 0, -0.12, 0, 0x6a5a3a); B.add(G.cyl16, 0.12, 0.1, 0.12, 0, -0.3, 0, 0x111111); const g = B.build(); g.rotateX(Math.PI / 2); return g; })();
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffd27a }), rocketMat = new THREE.MeshBasicMaterial({ color: 0xe8e8e8 });
const mslExh = new THREE.ConeGeometry(0.07, 0.7, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.85), mslExhCore = new THREE.ConeGeometry(0.035, 0.4, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.7);
const exhGeo = new THREE.ConeGeometry(0.12, 1.1, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.85), exhCoreGeo = new THREE.ConeGeometry(0.06, 0.6, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.6);
const exhMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), exhCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const projs = [];
function spawnProj(kind, src, tgt, dmg, splash, ox, oy, oz, w, realT, mlen, lift) {
  const rk = kind === 'rocket' || (w && w.kind === 'salvo'); let m;
  if (rk && !(w && w.plasma)) { const mk = !w ? 'rocket' : w.id === 'viper' ? 'viper' : w.id === 'smissile' ? 'seeker' : w.id === 'omissile' ? 'orizont' : w.id === 'ballistic' ? 'ballistic' : w.id === 'icbm' ? 'icbm' : w.kind === 'salvo' ? 'salvo' : 'rocket';
    m = new THREE.Mesh(missileGeo(mk), matVC); m.add(new THREE.Mesh(mslExh, exhMat)); m.add(new THREE.Mesh(mslExhCore, exhCoreMat));
    m.scale.setScalar(mlen || ({ rocket: 1.5, viper: 2.3, seeker: 2.0, orizont: 4.5, ballistic: 3, salvo: 1.4 })[mk]); }
  else if (kind === 'shell') { m = new THREE.Mesh(artShellGeo, matVC); m.scale.setScalar(1.5); const g = new THREE.Mesh(shellGeo, shellMat); g.scale.setScalar(0.9); g.position.z = -0.45; m.add(g); }
  else if (kind === 'mortar' && !(w && (w.plasma || w.vortex))) { m = new THREE.Mesh(artShellGeo, matVC); m.scale.setScalar(w && w.big ? 0.9 : w && w.art === 'how' ? 0.7 : 0.6); }
  else { m = new THREE.Mesh(shellGeo, w && w.vortex ? antiMat : w && w.plasma ? plasmaMat : shellMat); if (kind === 'mortar') m.scale.setScalar(w && w.big ? 0.9 : w && w.vortex ? 2 : w && w.plasma ? 1.4 : 0.6); }
  scene.add(m); if (lift) m.position.set(ox, oy, oz);
  const tx = tgt.x, tz = tgt.z, ty = tgt.y + (tgt.kind === 'bld' ? 1.5 : 0.8); const d = Math.hypot(tx - ox, tz - oz); const spd = (kind === 'shell' ? 26 : kind === 'mortar' ? 26 : 22) * (kind === 'mortar' ? Math.sqrt(RNG_A) : PROJ_SPD);
  // artillery firing at a close target it can see itself shoots flat and fast (direct fire), not in a high arc
  const flat = kind === 'mortar' && w && w.art && !lift && d <= (w.sight || 0) && losClear(ox, oy, oz, tgt);
  projs.push({ kind, m, team: src.team, src, tgt, ox, oy, oz, tx, ty, tz, t: 0, dur: w && w.kind === 'bomb' ? 0.75 : flat ? Math.max(0.15, d / (spd * 2.4)) : Math.max(0.12, kind === 'mortar' ? Math.min(d / spd, 3 + d / 120) : d / spd), arc: w && w.kind === 'bomb' ? 0 : flat ? d * 0.035 : kind === 'shell' ? d * 0.05 : kind === 'mortar' ? Math.min(d * 0.55, 60 + d * 0.1) : d * 0.13, dmg, splash, smokeT: 0, w, realT, lift: !!lift, big: !!(w && w.big) });
}
const fireZones = [];
function updFireZones(dt) {
  for (let i = fireZones.length - 1; i >= 0; i--) { const f = fireZones[i]; f.t -= dt; f.fxT -= dt;
    if (f.fxT <= 0) { f.fxT = 0.12; fx('flame', f.x + rand(-f.r, f.r) * 0.7, heightAt(f.x, f.z) + 0.4, f.z + rand(-f.r, f.r) * 0.7, 1.2); }
    for (const e of ents) if (e.alive && e.team !== f.team && !flying(e) && Math.hypot(e.x - f.x, e.z - f.z) < f.r + e.r * 0.5) damage(e, f.dps * dt, f.src);
    if (f.t <= 0) fireZones.splice(i, 1); }
}
function updProjs(dt) {
  for (let i = projs.length - 1; i >= 0; i--) {
    const p = projs[i]; p.t += dt / p.dur;
    if (p.tgt.alive) { p.tx = p.tgt.x; p.tz = p.tgt.z; p.ty = p.tgt.y + (p.tgt.kind === 'bld' ? 1.5 : 0.8); }
    const k = Math.min(1, p.lift ? Math.pow(p.t, 1.6) : p.t); const x = lerp(p.ox, p.tx, k), z = lerp(p.oz, p.tz, k), y = lerp(p.oy, p.ty, k) + Math.sin(k * Math.PI) * p.arc;
    const px = p.m.position.x, py = p.m.position.y, pz = p.m.position.z;
    p.m.position.set(x, y, z); if (p.w && p.w.plasma && Math.random() < 0.5) fx('spark', x, y, z, 0.6); if (p.w && p.w.vortex) fx('anti', x, y, z, 1.1); if (p.kind === 'rocket' || (p.w && p.w.kind === 'salvo')) { p.m.lookAt(x + (x - px), y + (y - py), z + (z - pz)); p.smokeT -= dt; if (p.smokeT <= 0) { const hv = p.w && (p.w.heavy || p.w.big); p.smokeT = 0.035; fx('trail', x, y, z, p.big ? 1.8 : hv ? 0.75 : 0.55); fx('fire', x, y, z, p.big ? 1.0 : hv ? 0.45 : 0.32); if (p.big && Math.random() < 0.3) fx('blacksmoke', x, y, z, 0.8); } }
    else if (p.kind === 'shell') { p.m.lookAt(x + (x - px), y + (y - py), z + (z - pz)); p.smokeT -= dt; if (p.smokeT <= 0) { p.smokeT = 0.03; fx('trail', x, y, z, 0.5); fx('fire', x, y, z, 0.28); } }
    else if (p.kind === 'mortar' && !(p.w && (p.w.plasma || p.w.vortex))) { p.m.lookAt(x + (x - px), y + (y - py), z + (z - pz)); p.sd = (p.sd || 0) + Math.hypot(x - px, y - py, z - pz); const gap = p.w && p.w.big ? 2.2 : 1.7; if (p.sd >= gap && p.w.kind !== 'bomb') { p.sd = 0; fx('mtrail', x, y, z, p.w && p.w.big ? 1.25 : 1); } }
    if (p.kind === 'mortar' && !p.wh && p.dur > 1.2 && (1 - p.t) * p.dur < 0.95 && !(p.w && (p.w.plasma || p.w.kind === 'salvo' || p.w.id === 'ballistic'))) { p.wh = 1; sfx('whistle', p.tx, p.tz); }
    if (k >= 1) {
      scene.remove(p.m); projs.splice(i, 1);
      { const big = p.w && p.w.big; const base = p.kind === 'shell' ? 1 : p.kind === 'rocket' ? (p.w && p.w.heavy ? 1.3 : 1) : p.w && p.w.kind === 'salvo' ? (big ? 2.6 : 1.2) : big ? 2.6 : 1.5;
        if (p.w && p.w.vortex) openVortex(x, z, p); else if (!(p.w && p.w.freeze)) impactFx(x, y, z, p.w && p.w.id === 'icbm' ? 11 : Math.min(6.5, base * EXPL), big, xstyle(p)); if (p.w && p.w.kind === 'bomb' && !p.w.vortex) bombFx(x, y, z, p.w); if (p.w && p.w.id === 'icbm') { for (let k = 0; k < 8; k++) fx('blacksmoke', x + rand(-4, 4), y + 4 + k * 2.2, z + rand(-4, 4), 4 + k * 0.4); fireball3D(x, y + 8, z, 7); } }
      sfx(p.kind === 'shell' ? 'imp_shell' : p.kind === 'rocket' ? 'imp_rocket' : (p.w && IMP_SND[p.w.id]) || 'imp_mortar', x, z); if (p.kind !== 'mortar' && p.tgt.alive) sfx('hit', x, z);
      if (p.w && p.w.fire) fireZones.push({ x, z, r: p.splash, t: 5, dps: p.w.fire, team: p.team, src: p.src, fxT: 0 });
      if (p.w && p.w.freeze) { for (const e of ents) if (e.alive && e.kind === 'unit' && e.team !== p.team && !flying(e) && Math.hypot(e.x - x, e.z - z) < p.splash) { e.frost = 1; e.iced = p.w.freeze; e.stun = p.w.freeze; e.slowT = p.w.freeze + 2.5; fx('icemist', e.x, e.y + 0.6, e.z, 2.2); }
        for (let k = 0; k < 26; k++) { const a = rand(0, TAU), d = p.splash * Math.sqrt(rand(0, 1)); fx(k % 3 ? 'frost' : 'icemist', x + Math.cos(a) * d, y + rand(0.1, 2.4), z + Math.sin(a) * d, k % 3 ? 1.4 : 3); } sfx('cryo', x, z); }
      if (p.w && p.w.emp) { sfx('art_emp', x, z); for (const e of ents) if (e.alive && e.kind === 'unit' && e.team !== p.team && Math.hypot(e.x - x, e.z - z) < p.splash) e.stun = p.w.emp; for (let s = 0; s < 6; s++) fx('spark', x + rand(-2, 2), y + rand(0, 2), z + rand(-2, 2), 1.2); }
      if (p.realT && p.realT.alive && Math.hypot(p.realT.x - x, p.realT.z - z) < p.splash + p.realT.r) damage(p.realT, p.dmg, p.src);
      if (p.tgt.alive) damage(p.tgt, p.dmg, p.src);
      if (p.splash) for (const e of ents) if (e.alive && e.team !== p.team && e !== p.tgt && !flying(e) && Math.hypot(e.x - x, e.z - z) < p.splash + e.r * 0.5) damage(e, p.dmg * 0.5, p.src);
    }
  }
  updTracers(dt);
  updWaves(dt);
  for (const t of beams) if (t.m.visible) { t.life -= dt; t.m.scale.x = t.m.scale.y = Math.max(0.2, t.life / 0.14) * (t.thin || 1); if (t.life <= 0) t.m.visible = false; }
}

// wrecks
const wrecks = [];
const matWreck = new THREE.MeshLambertMaterial({ color: 0x2a2622, flatShading: true });
function addWreck(e) {
  let m;
  if (e.kind === 'unit') { m = new THREE.Mesh(unitGeo(e.d, e.pal).body, matWreck); m.position.set(e.x, e.y - 0.15, e.z); m.rotation.set(rand(-0.2, 0.2), e.heading, rand(-0.2, 0.2)); }
  else { const B = new Builder(); for (let i = 0; i < 9; i++) B.add(G.ico, rand(0.6, 1.6), rand(0.3, 0.9), rand(0.6, 1.6), rand(-e.r, e.r) * 0.7, 0, rand(-e.r, e.r) * 0.7, pick([0x3a3530, 0x2a2622, 0x4a443c]), rand(0, 3), rand(0, 3), 0); m = new THREE.Mesh(B.build(), matVC); m.position.set(e.x, e.y, e.z); }
  let fly = null;
  if (e.kind === 'unit' && e.legs) { m.geometry = e.tur.geometry; m.position.set(e.x, heightAt(e.x, e.z) + 0.25, e.z); m.rotation.set(-Math.PI / 2 + rand(-0.2, 0.2), e.heading, rand(-0.3, 0.3)); scene.add(m); wrecks.push({ m, fly: null, life: 14, smokeT: 0, x: e.x, y: e.y, z: e.z }); return; }
  if (e.kind === 'unit' && flying(e)) { const t = new THREE.Mesh(e.tur.geometry, matWreck); t.position.y = unitGeo(e.d, e.pal).turY; m.add(t); m.position.set(e.x, e.y, e.z);
    fly = { m, vx: e.vx * 0.8, vy: 1, vz: e.vz * 0.8, sx: rand(-2, 2), sz: rand(-4, 4), rest: false, trail: 0, crash: true }; scene.add(m); wrecks.push({ m: new THREE.Object3D(), fly, life: 25, smokeT: 0, x: e.x, y: e.y, z: e.z }); return; }
  if (e.kind === 'unit' && e.tur) { const tm = new THREE.Mesh(e.tur.geometry, matWreck); const ty = e.heading + (e.turYaw || 0); tm.position.set(e.x, e.y + (e.h || 1.5) - 0.4, e.z); tm.rotation.set(0, ty, 0); scene.add(tm);
    if (Math.random() < 0.65 && Math.abs(e.x - cam.x) < 140 && Math.abs(e.z - cam.z) < 140) { const a = rand(0, TAU), hs = rand(1.5, 4.5); fly = { m: tm, vx: Math.sin(a) * hs, vy: rand(8, 14), vz: Math.cos(a) * hs, sx: rand(-6, 6), sz: rand(-6, 6), rest: false, trail: 0 }; }
    else { tm.rotation.set(rand(-0.15, 0.15), ty + rand(-0.4, 0.4), rand(-0.15, 0.15)); fly = { m: tm, rest: true }; } }
  scene.add(m); wrecks.push({ m, fly, life: e.kind === 'unit' ? 25 : 60, smokeT: 0, x: e.x, y: e.y, z: e.z, big: e.kind !== 'unit' });
}
function updWrecks(dt) {
  for (let i = wrecks.length - 1; i >= 0; i--) {
    const w = wrecks[i]; w.life -= dt; w.smokeT -= dt;
    if (w.smokeT <= 0 && w.life > 8) { w.smokeT = w.big ? 0.25 : 0.6; fx('smoke', w.x + rand(-1, 1), w.y + 1, w.z + rand(-1, 1), w.big ? 1.2 : 0.6); }
    const f = w.fly; if (f && !f.rest) { f.vy -= 24 * dt; const P = f.m.position; P.x += f.vx * dt; P.y += f.vy * dt; P.z += f.vz * dt; f.m.rotation.x += f.sx * dt; f.m.rotation.z += f.sz * dt;
      f.trail -= dt; if (f.trail <= 0) { f.trail = 0.04; fx('blacksmoke', P.x, P.y, P.z, 0.5); if (Math.random() < 0.5) fx('fire', P.x, P.y, P.z, 0.4); }
      const gy = heightAt(P.x, P.z) + 0.25; if (P.y < gy && f.vy < 0) { P.y = gy; if (f.crash) { f.crash = false; explosion(P.x, gy + 0.5, P.z, 1); w.x = P.x; w.z = P.z; w.y = gy; f.vy = -2; f.vx *= 0.3; f.vz *= 0.3; } if (f.vy < -4) { f.vy *= -0.32; f.vx *= 0.55; f.vz *= 0.55; f.sx *= 0.4; f.sz *= 0.4; fx('dust', P.x, gy, P.z, 1); if (Math.random() < 0.6) sfx('debris', P.x, P.z); } else { f.rest = true; f.m.rotation.x = rand(-0.5, 0.5) + (Math.random() < 0.3 ? Math.PI : 0); f.m.rotation.z = rand(-0.4, 0.4); } } }
    if (w.life < 3) { w.m.position.y -= dt * 0.4; if (f) f.m.position.y -= dt * 0.4; }
    if (w.life <= 0) { scene.remove(w.m); if (f) scene.remove(f.m); wrecks.splice(i, 1); }
  }
}

// ================= COMBAT =================
let heat = 0, lastAlert = -99;
const pings = [];
const BATTLES = [];   // recent fighting spots for the radar: merged within 30 m, fade 4 s after the last hit
function battleMark(x, z) { for (const b of BATTLES) if (Math.abs(b.x - x) < 30 && Math.abs(b.z - z) < 30) { b.t = 4; b.n = Math.min(b.n + 1, 40); return; } if (BATTLES.length < 16) BATTLES.push({ x, z, t: 4, n: 1 }); }
function damage(e, amt, src) {
  if (!e.alive || S.over) return;
  if (e.kind === 'unit' && TEAMS[e.team] && TEAMS[e.team].tech.has('smoke')) amt *= 0.85;
  if (e.iced > 0) amt *= 1.5;   // frozen: armour is brittle, takes 50% more damage
  e.hp -= amt; e.lastHit = S.time; battleMark(e.x, e.z);
  heat = Math.min(1.5, heat + amt * (e.team === 0 ? 0.01 : 0.005));
  if (e.team === 0 && S.time - lastAlert > 25) { lastAlert = S.time; teamToast('⚠ Ești atacat!', 'alert', e.x, e.z); }
  if (e.kind === 'unit' && src && src.alive && e.st.range > 0 && (e.state === 'idle' || e.state === 'patrol') && e.fire !== 2) { e.target = src; e.state = 'engage'; e.lx = e.x; e.lz = e.z; }
  if (e.hp <= 0) { if (src && src.kind === 'unit' && src.alive) { src.kills = (src.kills || 0) + 1; const rk = src.kills >= 15 ? 3 : src.kills >= 8 ? 2 : src.kills >= 3 ? 1 : 0; if (rk > (src.rank || 0)) { src.rank = rk; if (src.team === 0) fx('spark', src.x, src.y + 2, src.z, 1.4); } } kill(e); }
}
function kill(e) {
  if (e.ice && (e.iced > 0 || e.frost > 0.4)) for (let i = 0; i < 22; i++) fx("iceshard", e.x + rand(-1, 1), e.y + rand(0.3, 1.4), e.z + rand(-1, 1), rand(0.9, 1.6));
  e.alive = false; e.hp = 0; scene.remove(e.mesh); if (e.kind === 'bld') bldVer++;
  if (e.kind === 'unit') { TEAMS[e.team].units--; explosion(e.x, e.y + 0.8, e.z, 1); addWreck(e); if (TEAMS[e.team].tech.has('recycle')) TEAMS[e.team].energy += Math.round(unitStats(e.d, e.team).cost * 0.3);
    if (e.st.w.troops && TEAMS[e.team].units < CAP) for (let k = 0; k < e.st.w.troops; k++) { const c = createUnit(e.team, { ch: 'cyborg', pr: 'legs', wp: 'mg' }, e.x + srand(-1.5, 1.5), e.z + srand(-1.5, 1.5)); c.heading = e.heading; } if (e.team === 0) S.stats.lost++; else S.stats.killed++; }
  else {
    explosion(e.x, e.y + 1.5, e.z, 2.4);
    for (let k = 0; k < 3; k++) later(0.25 * (k + 1), () => explosion(e.x + rand(-e.r, e.r), e.y + rand(1, 3), e.z + rand(-e.r, e.r), 1.4));
    if (e.well && e.well.pump === e) e.well.pump = null; addWreck(e);
  }
  if (e.selected) { e.selected = false; sel = sel.filter(s => s !== e); panelSig = ''; }
}
const timers = []; function later(t, fn) { timers.push({ t: S.time + t, fn }); }

// radar spotting: enemies near a friendly radar tower / radar vehicle can be shelled by artillery emplacements from afar
const SPOT = [[], []], SPOTSET = [new Set(), new Set()]; let spotT = 0;
const KNOWN = new Set();   // player buildings the enemy has found: attack waves go only there, otherwise they search
// what each side can see: radar towers and radar units far, every other unit and building around itself
function updSpot(dt) { spotT -= dt; if (spotT > 0) return; spotT = 0.5;
  const C = 40;
  for (let t = 0; t < 2; t++) { const adv = TEAMS[t].tech.has('radar2'); const grid = new Map(); let maxR = 0;
    for (const e of ents) { if (!e.alive || e.team !== t) continue; let r;
      if (e.type === 'radartower' && e.complete) r = adv ? 80 : 60;
      else if (e.kind === 'unit') r = e.st.w.kind === 'radar' ? (adv ? 52 : 40) : (e.st.w.art ? e.st.w.sight : e.st.range) + 10;
      else if (e.kind === 'bld' && e.complete) r = 22; else continue;
      maxR = Math.max(maxR, r); const k = Math.floor(e.x / C) + ',' + Math.floor(e.z / C); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(e.x, e.z, r); }
    const out = [], set = new Set(), reach = Math.ceil(maxR / C);
    if (grid.size || TEAMS[t].satUp) for (const e of ents) { if (!e.alive || e.team === t || (e.team !== 0 && e.team !== 1)) continue;
      const cx = Math.floor(e.x / C), cz = Math.floor(e.z / C); let seen = TEAMS[t].satUp && !(e.kind === 'bld' && e.def.cam);
      for (let i = -reach; i <= reach && !seen; i++) for (let j = -reach; j <= reach && !seen; j++) { const a = grid.get((cx + i) + ',' + (cz + j)); if (!a) continue;
        const hid = t === 1 && e.kind === 'bld' && inBerm(e.x, e.z);
        for (let q = 0; q < a.length; q += 3) { const dx = e.x - a[q], dz = e.z - a[q + 1], r = hid ? Math.min(a[q + 2], 30) : a[q + 2]; if (dx * dx + dz * dz < r * r && (t !== 1 || e.kind !== 'bld' || losClear(a[q], heightAt(a[q], a[q + 1]) + 3, a[q + 1], e))) { seen = true; break; } } }
      if (seen) { out.push(e); set.add(e); if (t === 1 && e.kind === 'bld') KNOWN.add(e); } }
    SPOT[t] = out; SPOTSET[t] = set; } }
const spotted = (team, e) => SPOTSET[team] && SPOTSET[team].has(e);
const effRange = (u, t) => u.st.w.long && t && spotted(u.team, t) ? LONG_R : u.st.range * (u.rb || 1);
// walls and anti-tank traps are only shot at when nothing better is in reach (units, guns, factories come first)
const camo = e => e.kind === 'unit' ? CH[e.d.ch].cam : e.def && e.def.cam;
const hidden = (team, e, d) => d > (e.type === 'mine' || e.type === 'minefield' ? 6 : 14) && camo(e) && !(TEAMS[team] && TEAMS[team].tech.has('thermal'));
const lowPri = e => e.type === 'wall' || e.type === 'pwall' || e.type === 'ptrap';
function nearestSpotted(team, x, z, range) { let best = null, bd = 1e9; for (const e of SPOT[team] || []) { if (!e.alive || flying(e)) continue; const d = Math.hypot(e.x - x, e.z - z) - e.r; const s = d + (lowPri(e) ? 5000 : 0); if (d < range && s < bd && !hidden(team, e, d)) { bd = s; best = e; } } return best; }
// direct-fire weapons (laser, cannon, machine gun, rockets, flamer) need a clear line of sight: no shooting through hills
const directW = w => w && w.dmg > 0 && !w.art && w.kind !== 'bomb' && w.kind !== 'salvo' && w.kind !== 'mortar';
function losClear(ax, ay, az, t) {
  const bx = t.x, bz = t.z, by = t.y + Math.max(1, (t.h || 2) * 0.9), d = Math.hypot(bx - ax, bz - az); if (d < 6) return true;
  const n = Math.min(60, Math.ceil(d / 2.5));
  for (let i = 1; i < n; i++) { const k = i / n; if (k * d < 3 || (1 - k) * d < (t.r || 1) + 1) continue; if (heightAt(ax + (bx - ax) * k, az + (bz - az) * k) > ay + (by - ay) * k + 0.9) return false; }
  return true;
}
const eyeY = e => e.y + (e.kind === 'bld' ? (e.def.ty || 3.3) + 0.5 : Math.max(1.5, (e.h || 2)) + 0.3);
function nearestEnemy(team, x, z, range, w, eye) {
  let best = null, bd = 1e9; const na = w && !canHitAir(w), ao = w && w.aa, dw = directW(w) ? (eye !== undefined ? eye : heightAt(x, z) + 2) : null;
  for (const e of ents) { if (!e.alive || e.team === team || (na && flying(e)) || (ao && !flying(e))) continue; const d = Math.hypot(e.x - x, e.z - z) - e.r; if (d > range || hidden(team, e, d)) continue; const s = d + (e.kind === 'bld' ? (lowPri(e) ? 5000 : 5) : 0); if (s < bd && (dw === null || flying(e) || losClear(x, dw, z, e))) { bd = s; best = e; } }
  return best;
}
function inRange(u, t, extra) { return Math.hypot(t.x - u.x, t.z - u.z) - t.r <= effRange(u, t) + (extra || 0); }

// tip of a raised artillery barrel relative to the turret base, in units of the chassis size: [height, forward]
const artMuzzle = w => w.kind !== 'mortar' ? null : w.id === 'hhowitzer' ? [2.1, 2.77] : w.art === 'how' ? (w.big ? [1.87, 2.83] : [1.63, 2.39]) : w.art === 'mortar' || w.id === 'mortar' ? [1.0, 0.6] : null;
// rocket launchers: rockets and their flash leave from the front of the launch pods (middle height, front face of the turret model)
const geoBox = geo => { if (!geo.boundingBox) geo.computeBoundingBox(); return geo.boundingBox; };
const podMuzzle = (w, geo) => (w.kind === 'rocket' || (w.kind === 'salvo' && w.n > 1)) && geo ? (bb => [(bb.min.y + bb.max.y) / 2 + (bb.max.y - bb.min.y) * 0.15, bb.max.z * 0.95])(geoBox(geo)) : null;
// firing animation and sound of each new weapon; returning true means the shot is fully handled here
const tgtY = t => t.y + (t.kind === 'bld' ? 1.5 : 0.7);
const NWFX = {
  rail: (src, t, w, mx, my, mz, dmg) => { const ty = tgtY(t); for (let i = 0; i < 6; i++) fx('rspark', mx + rand(-0.4, 0.4), my + rand(-0.2, 0.3), mz + rand(-0.4, 0.4), 1);
    later(0.12, () => { if (!t.alive) return; beam(mx, my, mz, t.x, ty, t.z, 0x1a8cff, 0xeaffff); beams[bmIdx].thin = 0.45; fx('flash', mx, my, mz, 1.6); fx('flash', t.x, ty, t.z, 1.6);
      for (let i = 0; i < 8; i++) { const f = i / 8; fx('rspark', lerp(mx, t.x, f) + rand(-0.3, 0.3), lerp(my, ty, f), lerp(mz, t.z, f) + rand(-0.3, 0.3), 0.7); }
      for (let i = 0; i < 10; i++) fx('spark', t.x, ty, t.z, 1.3); fx('smoke', t.x, ty, t.z, 1.4); damage(t, dmg, src); if (src.kind === 'unit') src.kv = (src.kv || 0) + 3; }); sfx('rail', mx, mz); return true; },
  emp: (src, t, w, mx, my, mz, dmg) => { const ty = tgtY(t); bolt(mx, my, mz, t.x, ty, t.z, 0x7a4cff, 0xf0e8ff); later(0.07, () => { if (t.alive) bolt(mx, my, mz, t.x, ty, t.z, 0x5a7cff, 0xffffff); });
    for (let i = 0; i < 12; i++) fx('bolt', t.x + rand(-1, 1), ty + rand(-0.4, 0.8), t.z + rand(-1, 1), 1); fx('flash', t.x, ty, t.z, 1.2); fx('bolt', mx, my, mz, 1.5); damage(t, dmg, src); sfx('emp', mx, mz); return true; },
  sonic: (src, t, w, mx, my, mz, dmg) => { const ty = tgtY(t); for (let i = 0; i < 3; i++) soundWave(mx, my, mz, t.x, ty, t.z, i * 0.09);
    later(0.42, () => { fx('dust', t.x, t.y + 0.3, t.z, 2.4); fx('dust', t.x, t.y + 0.3, t.z, 3.2); if (t.alive) damage(t, dmg, src); }); fx('dust', mx, my - 0.3, mz, 1); sfx('sonic', mx, mz); return true; },
  cryo: (src, t, w, mx, my, mz, dmg) => { const ty = tgtY(t); beam(mx, my, mz, t.x, ty, t.z, 0x0a4cff, 0x7fd6ff); for (let i = 0; i < 3; i++) fx('icemist', mx + rand(-0.2, 0.2), my, mz + rand(-0.2, 0.2), 0.5);
    for (let i = 0; i < 4; i++) fx('frost', t.x + rand(-0.7, 0.7), ty + rand(-0.3, 0.5), t.z + rand(-0.7, 0.7), 1); fx('icemist', t.x, ty, t.z, 0.8); damage(t, dmg, src); sfx('cryo', mx, mz); return true; },
  gatling: (src, t, w, mx, my, mz, dmg) => { const ty = tgtY(t); for (let i = 0; i < 2; i++) tracer(mx, my, mz, t.x + rand(-0.5, 0.5), ty + rand(-0.2, 0.3), t.z + rand(-0.5, 0.5));
    fx('gunflash', mx, my, mz, 0.45); if (Math.random() < 0.6) fx('brass', src.x, my, src.z, 1); if (Math.random() < 0.4) fx('spark', t.x, ty, t.z, 1); damage(t, dmg, src); sfx('gatling', mx, mz); return true; },
  twinmg: (src, t, w, mx, my, mz, dmg) => { const ty = tgtY(t), a = Math.atan2(t.x - mx, t.z - mz), ox = Math.cos(a) * 0.35, oz = -Math.sin(a) * 0.35;
    for (const sd of [-1, 1]) { tracer(mx + ox * sd, my, mz + oz * sd, t.x + rand(-0.4, 0.4), ty, t.z + rand(-0.4, 0.4)); fx('gunflash', mx + ox * sd, my, mz + oz * sd, 0.32); } if (Math.random() < 0.5) fx('brass', mx, my, mz, 1); if (Math.random() < 0.3) fx('spark', t.x, ty, t.z, 1); damage(t, dmg, src); sfx('twinmg', mx, mz); return true; },
  sniper: (src, t, w, mx, my, mz, dmg) => { const ty = tgtY(t); tracer(mx, my, mz, t.x, ty, t.z); fx('gunflash', mx, my, mz, 0.6); fx('smoke', mx, my, mz, 0.6); fx('spark', t.x, ty, t.z, 1.2); fx('flash', t.x, ty, t.z, 0.5); damage(t, dmg, src); sfx('sniper', mx, mz); return true; },
  siege: (src, t, w, mx, my, mz) => { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; fx('dust', src.x + Math.sin(a) * 2.2, src.y + 0.3, src.z + Math.cos(a) * 2.2, 2.6); } fx('blacksmoke', mx, my, mz, 1.6); sfx('siege', mx, mz); return false; },
  frag: (src, t, w, mx, my, mz) => { sfx('frag', mx, mz); return false; },
  atgm: (src, t, w, mx, my, mz) => { const hx = mx - src.x, hz = mz - src.z, hl = Math.hypot(hx, hz) || 1; for (let i = 0; i < 4; i++) fx('smoke', src.x - hx / hl * (1 + i), my, src.z - hz / hl * (1 + i), 1.2 + i * 0.3); fx('flash', mx, my, mz, 0.8); sfx('atgm', mx, mz); return false; },
  aamsl: (src, t, w, mx, my, mz) => { fx('smoke', mx, my - 0.4, mz, 1.6); fx('flash', mx, my, mz, 0.7); sfx('aamsl', mx, mz); return false; },
};
function fireWeapon(src, t, w, mx, my, mz, mul) {
  const dmg = w.dmg * (mul || 1) * (TEAMS[src.team].dmg[wfam(w)] || 1) * (1 + 0.1 * (src.rank || 0)) * (w.vsb && t.kind === 'bld' ? w.vsb : 1);
  if (w.kind === 'kami') { if (src.kind !== 'unit' || !src.alive) return; explosion(src.x, src.y + 1, src.z, 2.4); sfx('imp_shell', src.x, src.z);
    for (const e of ents) if (e.alive && e.team !== src.team && !flying(e) && Math.hypot(e.x - src.x, e.z - src.z) < w.splash + e.r * 0.5) damage(e, e === t ? dmg : dmg * 0.6, src);
    src.hp = 0; later(0, () => { if (src.alive) kill(src); }); return; }
  if (t.kind === 'unit' && !flying(t)) { if (w.slow) { t.slowT = w.slow; if (!(t.iced > 0)) { t.frost = Math.min(1, (t.frost || 0) + 0.12); if (t.frost >= 1) { t.iced = 2.2; t.stun = 2.2; fx('icemist', t.x, t.y + 0.6, t.z, 2.2); for (let i = 0; i < 10; i++) fx('frost', t.x + rand(-1, 1), t.y + rand(0.2, 1.4), t.z + rand(-1, 1), 1.2); } } } if (w.stun) { t.stun = w.stun; fx('spark', t.x, t.y + 1, t.z, 1.2); } }
  if (w.wave) for (const e of ents) if (e.alive && e !== t && e.team !== src.team && !flying(e) && Math.hypot(e.x - t.x, e.z - t.z) < w.wave) { damage(e, dmg * 0.5, src); fx('dust', e.x, e.y + 0.3, e.z, 1.2); }
  if (src.kind === 'unit') src.kv = (src.kv || 0) + (w.kind === 'shell' ? 3.2 : w.kind === 'mortar' ? (w.art === 'how' ? 4 : 2.2) : w.kind === 'rocket' || w.kind === 'missile' ? 1 : 0.35) / Math.max(0.8, CH[src.d.ch].size);
  if (NWFX[w.id] && NWFX[w.id](src, t, w, mx, my, mz, dmg)) return;
  if (w.kind === 'shell') { const hx = (mx - src.x), hz = (mz - src.z), hl = Math.hypot(hx, hz) || 1; const big = (src.kind === 'bld' ? 1.25 : 1) * 3;
    if (Math.abs(mx - cam.x) < 140 && Math.abs(mz - cam.z) < 140) fireball3D(mx + hx / hl * 0.5 * big, my - big * 0.15, mz + hz / hl * 0.5 * big, 0.55 * big, null, 0, 0.55); fx('gunflash', mx, my, mz, 0.5 * big); fx('fire', mx + hx / hl * 0.6, my, mz + hz / hl * 0.6, 0.6); fx('muzzle', mx, my, mz, 1.6); }
  else if (w.kind === 'mg') fx('gunflash', mx, my, mz, 0.35);
  else fx('muzzle', mx, my, mz, 1.4);
  if (w.kind === 'mg') { const ty = t.y + (t.kind === 'bld' ? 1.5 : 0.7); tracer(mx, my, mz, t.x + rand(-0.4, 0.4), ty, t.z + rand(-0.4, 0.4)); if (Math.random() < 0.3) { fx('spark', t.x, ty, t.z, 1); if (Math.random() < 0.5) sfx('ric', t.x, t.z); } damage(t, dmg, src); sfx('mg', mx, mz); }
  else if (w.kind === 'shell') { spawnProj('shell', src, t, dmg, w.splash || 0, mx, my, mz, w.splash ? w : undefined); const hx = mx - src.x, hz = mz - src.z, hl = Math.hypot(hx, hz) || 1; for (let i = 0; i < 6; i++) { const d = i * 1.6; fx('smoke', mx + hx / hl * d + rand(-0.8, 0.8), my + rand(-0.3, 0.6), mz + hz / hl * d + rand(-0.8, 0.8), 1.4 + i * 0.25); } fx('trail', mx, my, mz, 2.2); fx('dust', src.x, src.y + 0.3, src.z, 2.2); if (!NWFX[w.id]) sfx('shell', mx, mz); }
  else if (w.kind === 'mortar') {
    spawnProj('mortar', src, t, dmg, w.splash, mx, my, mz, w);
    { const hx = mx - src.x, hz = mz - src.z, hl = Math.hypot(hx, hz) || 1, k = w.big ? 1.5 : w.art === 'how' ? 1.2 : 1;   // muzzle blast: flash, smoke cloud drifting forward, dust kicked up round the gun
      if (Math.abs(mx - cam.x) < 140 && Math.abs(mz - cam.z) < 140) fireball3D(mx + hx / hl * 0.4, my + 0.2, mz + hz / hl * 0.4, 0.5 * k, null, 0, 0.5);
      for (let i = 0; i < 6; i++) { const d = i * 1.1; fx(i % 2 ? 'smoke' : 'steam', mx + hx / hl * d + rand(-0.3, 0.3), my + 0.15 + d * (w.art === 'mortar' || w.id === 'mortar' ? 1.1 : 0.5), mz + hz / hl * d + rand(-0.3, 0.3), (1.4 + i * 0.4) * k); } fx('steam', mx, my + 0.6, mz, 2.6 * k); fx('flash', mx, my, mz, 1.2 * k);
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + rand(-0.4, 0.4); fx('dust', src.x + Math.sin(a) * 1.6, src.y + 0.3, src.z + Math.cos(a) * 1.6, 1.8 * k); } }
    fx('smoke', mx, my, mz, w.big ? 2.6 : 1.5); fx('smoke', mx, my + 0.8, mz, w.big ? 2 : 1.1); fx('trail', mx, my, mz, w.big ? 2 : 1.2); fx('flash', mx, my, mz, w.big ? 1.2 : 0.6); sfx(ART_SND[w.id] || 'art_mortar', mx, mz); }
  else if (w.kind === 'salvo') { sfx(ART_SND[w.id], mx, mz);
    const ms = w.n === 1 ? (src.mslMesh || (src.parts && src.parts.msl)) : null; let mlen = 0;
    if (ms && S.time >= (src.mslT || 0)) { const v = new THREE.Vector3(); ms.getWorldPosition(v); mx = v.x; my = v.y; mz = v.z; mlen = ms.getWorldScale(v).x; ms.visible = false; src.mslT = S.time + w.rof * 0.7; reloadVis.push({ m: ms, t: src.mslT }); }
    for (let i = 0; i < w.n; i++) later(i * 0.12, () => { if (src.alive && t.alive) { spawnProj('mortar', src, { ...t, x: t.x + srand(-2.5, 2.5) * (w.n > 1 ? 1 : 0), z: t.z + srand(-2.5, 2.5) * (w.n > 1 ? 1 : 0), alive: false, kind: t.kind, y: t.y }, dmg, w.splash, mx, my, mz, w, t, mlen, !!mlen); fx('fire', mx, my, mz, w.big ? 1.4 : 0.55); fx('smoke', mx, my - 0.3, mz, w.big ? 3 : 1.4); fx('trail', mx, my, mz, w.big ? 2.6 : 1.2); if (w.big) { fx('dust', src.x, src.y + 0.3, src.z, 4); for (let k = 0; k < 7; k++) fx('smoke', src.x + rand(-4, 4), src.y + rand(0.5, 3), src.z + rand(-4, 4), rand(3, 5.5)); fx('blacksmoke', src.x, src.y + 1, src.z, 3); } } }); }
  else if (w.kind === 'flame') { const ty = t.y + (t.kind === 'bld' ? 1.2 : 0.6);
    for (let k = 1; k <= 5; k++) { const f = k / 5; fx('flame', lerp(mx, t.x, f) + rand(-0.3, 0.3), lerp(my, ty, f) + rand(-0.2, 0.3), lerp(mz, t.z, f) + rand(-0.3, 0.3), 0.6 + f * 1.1); }
    if (Math.random() < 0.4) fx('smoke', t.x, ty + 1, t.z, 0.7); damage(t, dmg, src);
    for (const e of ents) if (e.alive && e !== t && e.team !== src.team && e.kind === 'unit' && !flying(e) && Math.hypot(e.x - t.x, e.z - t.z) < 2.4) damage(e, dmg * 0.5, src);
    sfx('flame', mx, mz); }
  else if (w.kind === 'laser') { const ty = t.y + (t.kind === 'bld' ? 1.5 : 0.7); if (w.slow) { beam(mx, my, mz, t.x, ty, t.z, 0x0a4cff, 0x7fd6ff); for (let i = 0; i < 4; i++) fx('frost', t.x + rand(-0.7, 0.7), ty + rand(-0.3, 0.5), t.z + rand(-0.7, 0.7), 1); fx('icemist', t.x, ty, t.z, 0.8); } else beam(mx, my, mz, t.x, ty, t.z); fx('spark', t.x, ty, t.z, 1.4); fx('flash', t.x, ty, t.z, 0.8); damage(t, dmg, src); sfx('laser', mx, mz); }
  else if (w.kind === 'bomb') { const n = w.big ? 1 : 3, sp = w.big ? 0.3 : 2; for (let i = 0; i < n; i++) later(i * 0.14, () => { if (src.alive) spawnProj('mortar', src, { x: t.x + srand(-sp, sp), z: t.z + srand(-sp, sp), y: heightAt(t.x, t.z) - 0.8, kind: 'unit', alive: false }, dmg, w.splash, src.x, src.y - 0.4, src.z, w, t); }); sfx('whistle', t.x, t.z); }
  else if (w.kind === 'rocket') { for (let i = 0; i < 2; i++) later(i * 0.15, () => { if (src.alive && t.alive) { spawnProj('rocket', src, t, dmg, w.splash, mx, my, mz, w); if (w.heavy) { fx('fire', mx, my, mz, 0.7); fx('smoke', mx, my, mz, 1); } } }); if (!NWFX[w.id]) sfx('rocket', mx, mz); }
}

// ================= PATHFINDING =================
// ground units search a route on a 4 m grid: around mountains, rocks, steep slopes and buildings (enemy walls included, so they find the gates).
// Gentle ground and roads are preferred. Paths are shared by units of the same group and computed a few per frame.
const PC = 4, PN = Math.ceil(2 * EDGE / PC) + 1;
let PSTAT = null, PCOST = null, PBLD = null, pBldVer = -1, bldVer = 0, pathBudget = 0;
const PCACHE = new Map();
const pcell = v => clamp(Math.round((v + EDGE) / PC), 0, PN - 1), pwx = i => i * PC - EDGE;
function pathStatic() {
  PSTAT = new Uint8Array(PN * PN); PCOST = new Float32Array(PN * PN);
  for (const o of OBST) { const r = o.r + 1.6, i0 = pcell(o.x - r), i1 = pcell(o.x + r), j0 = pcell(o.z - r), j1 = pcell(o.z + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(pwx(i) - o.x, pwx(j) - o.z) < r) PSTAT[j * PN + i] = 1; }
  for (let j = 0; j < PN; j++) for (let i = 0; i < PN; i++) { const x = pwx(i), z = pwx(j), h = heightAt(x, z);
    const dh = Math.max(Math.abs(heightAt(x + PC, z) - h), Math.abs(heightAt(x - PC, z) - h), Math.abs(heightAt(x, z + PC) - h), Math.abs(heightAt(x, z - PC) - h));
    PCOST[j * PN + i] = 1 + dh * 0.6 + Math.max(0, h - 8) * 0.05; }   // slopes cost more but never block: tanks can climb them
}
function pathBlds() {
  PBLD = new Uint8Array(PSTAT); pBldVer = bldVer;
  for (const e of ents) { if (e.kind !== 'bld' || !e.alive || e.def.flat) continue; const r = e.r + 1.2, i0 = pcell(e.x - r), i1 = pcell(e.x + r), j0 = pcell(e.z - r), j1 = pcell(e.z + r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(pwx(i) - e.x, pwx(j) - e.z) < r) PBLD[j * PN + i] = 1; }
}
function freeNear(i, j, G) { if (!G[j * PN + i]) return [i, j];
  for (let r = 1; r < 14; r++) { let best = null, bd = 1e9; for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= PN || b >= PN || G[b * PN + a]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = [a, b]; } } if (best) return best; }
  return null; }
function lineFree(G, x0, z0, x1, z1) { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.5); for (let k = 1; k < n; k++) { const t = k / n; if (G[pcell(z0 + (z1 - z0) * t) * PN + pcell(x0 + (x1 - x0) * t)]) return false; } return true; }
const PH = { g: null, f: null, from: null, seen: null, stamp: 0 };
function findPath(sx, sz, gx, gz) {
  if (!PSTAT) pathStatic(); if (pBldVer !== bldVer) pathBlds(); const G = PBLD;
  const s = freeNear(pcell(sx), pcell(sz), G), g = freeNear(pcell(gx), pcell(gz), G); if (!s || !g) return null;
  if (!PH.g) { PH.g = new Float32Array(PN * PN); PH.from = new Int32Array(PN * PN); PH.seen = new Uint32Array(PN * PN); }
  const st = ++PH.stamp, S0 = s[1] * PN + s[0], GI = g[1] * PN + g[0]; const heap = [], hk = [];
  const push = (k, f) => { heap.push(k); hk.push(f); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (hk[p] <= hk[c]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; [hk[p], hk[c]] = [hk[c], hk[p]]; c = p; } };
  const pop = () => { const top = heap[0], lk = heap.pop(), lf = hk.pop(); if (heap.length) { heap[0] = lk; hk[0] = lf; let c = 0; for (;;) { const l = c * 2 + 1, r = l + 1; let m = c; if (l < heap.length && hk[l] < hk[m]) m = l; if (r < heap.length && hk[r] < hk[m]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; [hk[m], hk[c]] = [hk[c], hk[m]]; c = m; } } return top; };
  const hh = k => { const dx = Math.abs(k % PN - g[0]), dz = Math.abs(((k / PN) | 0) - g[1]); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * 1.15; };
  PH.seen[S0] = st; PH.g[S0] = 0; PH.from[S0] = -1; push(S0, hh(S0)); let found = false, it = 0;
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  if (!PH.closed) PH.closed = new Uint32Array(PN * PN);
  while (heap.length && it++ < 250000) { const k = pop(); if (k === GI) { found = true; break; } if (PH.closed[k] === st) continue; PH.closed[k] = st; const i = k % PN, j = (k / PN) | 0, gk = PH.g[k];
    for (const [di, dj, c] of NB) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= PN || b >= PN) continue; const n = b * PN + a; if (G[n]) continue;
      if (di && dj && (G[j * PN + a] || G[b * PN + i])) continue;   // no squeezing diagonally between two blocked cells
      const ng = gk + c * PCOST[n]; if (PH.closed[n] === st || (PH.seen[n] === st && PH.g[n] <= ng)) continue; PH.seen[n] = st; PH.g[n] = ng; PH.from[n] = k; push(n, ng + hh(n)); } }
  PH.it = it; if (!found) return null;
  const pts = []; for (let k = GI; k !== -1; k = PH.from[k]) pts.push([pwx(k % PN), pwx((k / PN) | 0)]); pts.reverse();
  const out = []; let cx = sx, cz = sz, a = 0;   // string pulling: keep only the corners
  while (a < pts.length - 1) { let b = pts.length - 1; while (b > a + 1 && !lineFree(G, cx, cz, pts[b][0], pts[b][1])) b--; out.push(pts[b]); cx = pts[b][0]; cz = pts[b][1]; a = b; }
  return out;
}
// next point a ground unit should head for on its way to (gx, gz); null = go straight
function routeStep(u, gx, gz, dt) {
  if (u.air) return null;
  const d = Math.hypot(gx - u.x, gz - u.z); if (d < 9) { u.path = null; return null; }
  u.stkT = (u.stkT || 0) + dt;
  const stuck = u.stkT > 1.5 && Math.hypot(u.x - (u.stkX || 0), u.z - (u.stkZ || 0)) < 0.8; if (u.stkT > 1.5) { u.stkT = 0; u.stkX = u.x; u.stkZ = u.z; }
  const stale = !u.path || Math.hypot((u.pgx || 0) - gx, (u.pgz || 0) - gz) > Math.max(6, d * 0.2) || stuck;
  if (stale && S.time >= (u.pthT || 0) && pathBudget > 0) {
    const key = pcell(gx) * 4096 + pcell(gz) + '/' + Math.floor(u.x / 24) + ',' + Math.floor(u.z / 24) + '/' + bldVer; let c = stuck ? null : PCACHE.get(key);
    if (!c || S.time - c.t > 6) { pathBudget--; c = { p: findPath(u.x, u.z, gx, gz), t: S.time }; PCACHE.set(key, c); if (PCACHE.size > 400) PCACHE.delete(PCACHE.keys().next().value); }
    u.pthT = S.time + 0.6; u.pgx = gx; u.pgz = gz; u.path = c.p ? c.p.map(p => [p[0], p[1]]) : null; u.pi = 0;
    if (u.path) { u.path[u.path.length - 1] = [gx, gz]; while (u.pi < u.path.length - 1 && Math.hypot(u.path[u.pi][0] - u.x, u.path[u.pi][1] - u.z) < 6) u.pi++; } }
  if (!u.path) return null;
  while (u.pi < u.path.length - 1 && Math.hypot(u.path[u.pi][0] - u.x, u.path[u.pi][1] - u.z) < 3.5) u.pi++;
  return u.pi < u.path.length - 1 ? u.path[u.pi] : null;
}
// ================= MOVEMENT =================
function steer(u, tx, tz, dt, arrive) {
  const dx = tx - u.x, dz = tz - u.z; const d = Math.hypot(dx, dz);
  let dvx = 0, dvz = 0;
  if (d > arrive) {
    let sx = dx / d, sz = dz / d; let spd = u.st.speed * (u.frost > 0 ? 1 - 0.65 * u.frost : 1); if (d < 3) spd *= Math.max(0.35, d / 3);
    let ax = 0, az = 0;
    const check = (ox, oz, or) => {
      const rx = ox - u.x, rz = oz - u.z; const proj = rx * sx + rz * sz; const look = 5 + or; if (proj < 0 || proj > look || proj - or > d) return;
      const perp = rx * sz - rz * sx; const need = or + u.r + 0.6; if (Math.abs(perp) >= need) return;
      const wgt = (1 - proj / look) * 2.2; if (perp > 0) { ax -= sz * wgt; az += sx * wgt; } else { ax += sz * wgt; az -= sx * wgt; }
    };
    if (!u.air) for (const o of obstNear(u.x, u.z)) check(o.x, o.z, o.r);
    if (!u.air) for (const e of ents) if (e.kind === 'bld' && e.alive && !e.def.flat && e !== u.buildTarget && e !== u.target && Math.abs(e.x - u.x) < 16 && Math.abs(e.z - u.z) < 16) check(e.x, e.z, e.r);
    sx += ax; sz += az; const l = Math.hypot(sx, sz) || 1; dvx = sx / l * spd; dvz = sz / l * spd;
  }
  const k = Math.min(1, dt * 5); u.vx = lerp(u.vx, dvx, k); u.vz = lerp(u.vz, dvz, k);
}
function collide(u) {
  if (u.air) { u.x = clamp(u.x, -EDGE, EDGE); u.z = clamp(u.z, -EDGE, EDGE); return; }
  for (const o of obstNear(u.x, u.z)) { const dx = u.x - o.x, dz = u.z - o.z; const m = o.r + u.r; const d2 = dx * dx + dz * dz; if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); u.x = o.x + dx / d * m; u.z = o.z + dz / d * m; } }
  for (const e of ents) { if (e.kind !== 'bld' || !e.alive || e.def.flat) continue; const dx = u.x - e.x, dz = u.z - e.z; const m = e.r + u.r; const d2 = dx * dx + dz * dz; if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); u.x = e.x + dx / d * m; u.z = e.z + dz / d * m; } }
  u.x = clamp(u.x, -EDGE, EDGE); u.z = clamp(u.z, -EDGE, EDGE);
}
function separate() { // spatial grid so hundreds of units stay cheap
  const C = 4, grid = new Map(), us = [];
  for (const e of ents) if (e.alive && e.kind === 'unit') { us.push(e); const k = Math.floor(e.x / C) * 4096 + Math.floor(e.z / C); let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(e); }
  for (const a of us) { const gx = Math.floor(a.x / C), gz = Math.floor(a.z / C);
    for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) { const c = grid.get((gx + ox) * 4096 + gz + oz); if (!c) continue;
      for (const b of c) { if (b.id <= a.id || flying(a) !== flying(b)) continue; const dx = b.x - a.x, dz = b.z - a.z; const m = a.r + b.r + 0.15; const d2 = dx * dx + dz * dz; if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); const o = (m - d) * 0.3; const nx = dx / d, nz = dz / d; a.x -= nx * o; a.z -= nz * o; b.x += nx * o; b.z += nz * o; } } } }
}

// ================= UNIT / BUILDING UPDATE =================
function supportTick(u, dt) {
  const w = u.st.w;
  if (w.kind === 'tanker') { TEAMS[u.team].energy += dt; if (Math.random() < dt * 0.5) fx('steam', u.x, u.y + 1.6, u.z, 0.6); return; }
  if (w.kind === 'radar') {
    u.turYaw += dt * 1.8; u.tur.rotation.y = u.turYaw; u.sT = (u.sT || 0) - dt;
    if (u.sT <= 0) { u.sT = 0.5; const adv = TEAMS[u.team].tech.has('radar2'); const ar = w.aura * (adv ? 1.4 : 1); for (const e of ents) if (e.alive && e.kind === 'unit' && e.team === u.team && e !== u && e.st.w.dmg > 0 && Math.hypot(e.x - u.x, e.z - u.z) < ar) { e.rb = w.cmd ? 1.45 : adv ? 1.35 : 1.25; e.rbT = 1.2; } }
    return;
  }
  if (w.kind === 'repair') {
    u.sT = (u.sT || 0) - dt;
    if (u.sT <= 0) { u.sT = 0.6; let best = null, bd = 18;
      for (const e of ents) if (e.alive && e.team === u.team && e !== u && e.hp < e.maxHp && (e.kind === 'unit' || e.complete)) { const d = Math.hypot(e.x - u.x, e.z - u.z) - e.r; if (d < bd) { bd = d; best = e; } }
      u.heal = best;
      if (best && bd > w.reach + (TEAMS[u.team].tech.has('repair2') ? 3 : 0) && (u.state === 'idle' || u.state === 'heal')) { u.state = 'heal'; u.tx = best.x; u.tz = best.z; }
      else if (u.state === 'heal' && (!best || bd <= w.reach + (TEAMS[u.team].tech.has('repair2') ? 3 : 0))) { u.state = 'idle'; } }
    const t = u.heal; const fast = TEAMS[u.team].tech.has('repair2');
    if (t && t.alive && t.hp < t.maxHp && Math.hypot(t.x - u.x, t.z - u.z) - t.r <= w.reach + (fast ? 3 : 0)) {
      t.hp = Math.min(t.maxHp, t.hp + w.heal * (fast ? 1.8 : 1) * dt * (t.kind === 'bld' ? 1.5 : 1));
      const a = Math.atan2(t.x - u.x, t.z - u.z); u.turYaw += clamp(angDiff(u.turYaw, angDiff(u.heading, a)), -4 * dt, 4 * dt);
      if (Math.random() < dt * 8) { const ty = t.y + (t.kind === 'bld' ? 1.5 : 0.8); tracer(u.x, u.y + u.h - 0.2, u.z, t.x + rand(-0.4, 0.4), ty, t.z + rand(-0.4, 0.4)); fx('spark', t.x + rand(-0.5, 0.5), ty, t.z + rand(-0.5, 0.5), 0.8); }
      if (u.team === 0 && Math.random() < dt * 2) sfx('weld', u.x, u.z);
    }
  }
}
// ---- VTOL: attack runs with limited ammunition, then return to a rearming pad (one aircraft per pad) ----
function padFor(u) {
  let best = null, bs = 1e9;
  for (const e of ents) { if (!e.alive || e.team !== u.team || (e.type !== 'vpad' && e.type !== 'hangar') || !e.complete) continue;
    let load = 0; for (const o of ents) if (o.alive && o !== u && o.pad === e && o.kind === 'unit') load++;
    const sc = Math.hypot(e.x - u.x, e.z - u.z) + load * 60 / (e.def.pads || 1); if (sc < bs) { bs = sc; best = e; } }
  return best;
}
function vtolTick(u, dt) {
  const w = u.st.w, s = CH[u.d.ch].size;
  if (u.target && !u.target.alive) { u.target = null; if (u.state === 'attack' || u.state === 'engage') u.state = 'rearm'; }
  if (u.state === 'engage') u.state = 'attack';
  if (u.state === 'amove' && u.ammo > 0) { u.acq -= dt; if (u.acq <= 0) { u.acq = 0.4; const t = nearestEnemy(u.team, u.x, u.z, 34, w); if (t) { u.target = t; u.state = 'attack'; } } }
  if (u.state === 'attack' && u.ammo <= 0) { u.state = 'rearm'; u.target = null; }
  if (u.state === 'rearm' && (!u.pad || !u.pad.alive)) u.pad = padFor(u);
  let tx = null, tz = null, land = false, fast = false, landY = 0;
  if (u.state === 'attack' && u.target) { tx = u.target.x; tz = u.target.z; fast = true; u.atPad = false; }
  else if (u.state === 'move' || u.state === 'amove') { tx = u.tx; tz = u.tz; u.atPad = false; if (Math.hypot(tx - u.x, tz - u.z) < 1.5) { u.state = 'idle'; u.amove = false; } }
  else if (u.state === 'rearm') {
    if (u.pad) { const p = u.pad; const busy = ents.some(o => o.alive && o !== u && o.atPad === p);
      if (busy && SR() < dt) { const q = padFor(u); if (q && !ents.some(o => o.alive && o !== u && o.atPad === q)) u.pad = q; }
      if (busy) { const a = S.time * 0.6 + u.id; tx = p.x + Math.sin(a) * 9; tz = p.z + Math.cos(a) * 9; } // wait in a holding circle
      else { tx = p.x; tz = p.z; land = true; landY = 0.35;
        if (Math.hypot(tx - u.x, tz - u.z) < 1.2 && u.alt < 0.5) { u.atPad = p; u.rt = (u.rt || 0) + dt; const per = 4.5 / u.maxAmmo;
          while (u.rt > per && u.ammo < u.maxAmmo) { u.rt -= per; u.ammo++; fx('spark', u.x + rand(-1, 1), u.y + 0.8, u.z + rand(-1, 1), 0.8); if (u.team === 0 && Math.random() < 0.5) sfx('weld', u.x, u.z); }
          u.hp = Math.min(u.maxHp, u.hp + 30 * dt);
          if (u.ammo >= u.maxAmmo && u.hp >= u.maxHp) { u.rt = 0; u.atPad = false; u.pad = null; const a = (u.id * 2.39) % TAU; u.state = 'move'; u.tx = clamp(p.x + Math.sin(a) * 7, -EDGE, EDGE); u.tz = clamp(p.z + Math.cos(a) * 7, -EDGE, EDGE); } } } }
    else { // no pad: wait beside the aircraft factory, unarmed
      const f = ents.find(e => e.alive && e.team === u.team && e.type === 'airfactory');
      if (f) { tx = f.x + Math.sin(f.rot) * (f.r + 6); tz = f.z + Math.cos(f.rot) * (f.r + 6); land = true; }
      if (u.team === 0 && !u.warned) { u.warned = true; teamToast('✈ Construiește o Platformă de realimentare — aeronavele fără muniție așteaptă'); } }
  }
  if (u.state === 'idle') land = true;
  if (u.state !== 'rearm') u.warned = false;
  const spd = u.st.speed * (u.frost > 0 ? 1 - 0.65 * u.frost : 1);
  const dist = tx === null ? 0 : Math.hypot(tx - u.x, tz - u.z);
  if (tx !== null && !(land && dist < 1.2)) {
    const want = Math.atan2(tx - u.x, tz - u.z), turn = fast ? 1.8 : 2.6;
    if (fast && dist < 5 && !(u.egress > 0)) u.egress = 1.4; // attack run: fly straight past the target, then turn back for the next pass
    if (u.egress > 0) u.egress -= dt; else u.heading += clamp(angDiff(u.heading, want), -turn * dt, turn * dt);
    let v = spd * clamp(u.alt / (VTOL_ALT * 0.6), 0.15, 1); if (!fast) { if (dist < 10) v *= Math.max(0.2, dist / 10); v *= Math.max(0.2, Math.cos(Math.min(Math.PI / 2, Math.abs(angDiff(u.heading, want))))); }
    const k = Math.min(1, dt * 2.2); u.vx = lerp(u.vx, Math.sin(u.heading) * v, k); u.vz = lerp(u.vz, Math.cos(u.heading) * v, k);
    u.alt = Math.min(VTOL_ALT, u.alt + dt * 7);
  } else {
    const k = Math.min(1, dt * 2.5); u.vx = lerp(u.vx, 0, k); u.vz = lerp(u.vz, 0, k);
    if (tx !== null) { u.x = lerp(u.x, tx, Math.min(1, dt * 3)); u.z = lerp(u.z, tz, Math.min(1, dt * 3)); }
    if (land) u.alt = Math.max(landY, u.alt - dt * 4.5);
  }
  u.x += u.vx * dt; u.z += u.vz * dt; u.x = clamp(u.x, -EDGE, EDGE); u.z = clamp(u.z, -EDGE, EDGE);
  u.turYaw = 0; u.tur.rotation.y = 0;
  const t = u.target;
  if (u.state === 'attack' && t && t.alive && u.ammo > 0 && u.alt > VTOL_ALT * 0.6) { u.cd -= dt;
    const d = Math.hypot(t.x - u.x, t.z - u.z) - t.r, a = Math.atan2(t.x - u.x, t.z - u.z);
    if (d <= u.st.range && Math.abs(angDiff(u.heading, a)) < (w.kind === 'bomb' ? 1.0 : 0.38) && u.cd <= 0) {
      fireWeapon(u, t, w, u.x + Math.sin(u.heading) * 1.8 * s, u.y + 0.5, u.z + Math.cos(u.heading) * 1.8 * s, 1); u.ammo--;
      u.cd = u.cdMax = w.rof * (w.kind === 'mg' ? 1 : 1.6) * (TEAMS[u.team].rof[wfam(w)] || 1); } }
  else u.cd = Math.max(0, u.cd - dt);
}
// ---- standing orders (fire / movement / retreat), patrol, return, recycle
const resume = u => u.pat ? 'patrol' : u.amove ? 'amove' : 'idle';
function homeFor(u, types) {   // nearest own building of one of the types, the unit's own player first
  let best = null, bd = 1e9;
  for (const e of ents) if (e.alive && e.kind === 'bld' && e.team === u.team && e.complete && types.includes(e.type)) {
    const d = Math.hypot(e.x - u.x, e.z - u.z) + (e.pal === u.pal ? 0 : 400); if (d < bd) { bd = d; best = e; } }
  return best;
}
function sendTo(u, b, state) {
  const a = Math.atan2(u.x - b.x, u.z - b.z), r = b.r + (state === 'recycle' ? 1.5 : 3.5);
  u.state = state; u.rto = b; u.target = null; u.amove = false; u.pat = null; u.buildTarget = null;
  u.tx = r1(b.x + Math.sin(a) * r); u.tz = r1(b.z + Math.cos(a) * r);
}
function goRetreat(u, forced) {
  const b = homeFor(u, ['repairbay']) || (forced ? null : homeFor(u, ['hq', 'factory', 'cybfactory', 'modfab', 'earthfab', 'rockfab']));
  if (!b) { u.retHold = true; return false; } sendTo(u, b, 'retreat'); return true;
}
function recycleUnit(u) {
  const T = TEAMS[u.team]; T.energy += Math.round(unitStats(u.d, u.team).cost * 0.5 * Math.max(0.2, u.hp / u.maxHp));
  u.alive = false; u.hp = 0; scene.remove(u.mesh); T.units--;
  for (let k = 0; k < 6; k++) fx('spark', u.x + rand(-1, 1), u.y + rand(0.3, 1.6), u.z + rand(-1, 1), 1);
  if (u.selected) { u.selected = false; sel = sel.filter(s => s !== u); panelSig = ''; }
}
function updUnit(u, dt) {
  const w = u.st.w;
  if (u.frost > 0 || u.iced > 0) frostTick(u, dt);
  if (u.air === 'vtol' && !(u.stun > 0)) { vtolTick(u, dt); unitVisual(u, dt); return; }
  if (u.air === 'rotor') u.alt = Math.min(DRONE_ALT, (u.alt || 0) + dt * 4);
  if (u.stun > 0) { u.stun -= dt; u.vx *= 0.8; u.vz *= 0.8; if (!(u.iced > 0) && Math.random() < dt * 6) fx('spark', u.x + rand(-0.6, 0.6), u.y + u.h * 0.7, u.z + rand(-0.6, 0.6), 0.8); return; }
  if (u.rbT > 0) { u.rbT -= dt; if (u.rbT <= 0) u.rb = 1; }
  if (u.slowT > 0) u.slowT -= dt;
  if (w.kind === 'radar' || w.kind === 'repair' || w.kind === 'tanker') supportTick(u, dt);
  if (u.ret && !u.isTruck) { const thr = u.maxHp * (u.ret === 1 ? 0.5 : 0.25);
    if (u.hp >= thr) u.retHold = false;
    else if (!u.retHold && u.state !== 'retreat' && u.state !== 'recycle') goRetreat(u, false); }
  if (u.state === 'retreat' && u.hp >= u.maxHp * 0.98) { u.state = 'idle'; u.rto = null; }
  if (u.target && !u.target.alive) { u.target = null; if (u.state === 'engage' || u.state === 'attack') u.state = resume(u); }
  u.acq -= dt;
  if (w.dmg > 0 && u.acq <= 0 && u.state !== 'attack' && u.state !== 'retreat' && u.state !== 'recycle' && u.fire === 0) {
    u.acq = 0.35 + SR() * 0.15;
    const passive = u.state === 'move'; const vis = (w.art ? w.sight : u.st.range) + (passive || u.mvo === 2 ? 0 : 9);
    if (!u.target || !inRange(u, u.target)) {
      const t = nearestEnemy(u.team, u.x, u.z, vis, w, eyeY(u)) || (w.art && !passive ? nearestSpotted(u.team, u.x, u.z, w.long ? LONG_R : u.st.range) : null);
      if (t) { u.target = t; if (u.state === 'idle' || u.state === 'amove' || u.state === 'patrol') { if (u.state === 'idle') { u.lx = u.x; u.lz = u.z; } u.state = 'engage'; } }
      else if (passive && u.target && !inRange(u, u.target, 4)) u.target = null;
    }
  }
  if (u.defending && u.post && Math.hypot(u.x - u.post.x, u.z - u.post.z) > (u.post.citadel ? 60 : 42)) { u.defending = false; u.target = null; u.amove = false; u.state = 'move'; u.tx = u.post.x + srand(-8, 8); u.tz = u.post.z + srand(-8, 8); }
  let mx = null, mz = null, arrive = 0.6;
  switch (u.state) {
    case 'heal': if (u.heal && u.heal.alive) { u.tx = u.heal.x; u.tz = u.heal.z; } // fallthrough
    case 'move': case 'amove': mx = u.tx; mz = u.tz; arrive = 0.8; if (Math.hypot(u.tx - u.x, u.tz - u.z) < 1.3) { u.state = 'idle'; u.amove = false; } break;
    case 'patrol': mx = u.tx; mz = u.tz; arrive = 0.8; if (!u.pat) { u.state = 'idle'; break; }
      if (Math.hypot(u.tx - u.x, u.tz - u.z) < 1.5) { const ox = u.tx, oz = u.tz; u.tx = u.pat.x; u.tz = u.pat.z; u.pat = { x: ox, z: oz }; } break;
    case 'retreat': case 'recycle': { const b = u.rto;
      if (!b || !b.alive) { u.state = 'idle'; u.rto = null; break; }
      mx = u.tx; mz = u.tz; arrive = 0.8;
      if (Math.hypot(u.tx - u.x, u.tz - u.z) < 2.2) { mx = null;
        if (u.state === 'recycle') { recycleUnit(u); return; }
        if (b.type !== 'repairbay') { u.state = 'idle'; u.rto = null; u.retHold = true; } }
      break; }
    case 'engage': case 'attack': {
      const t = u.target; if (!t || !t.alive) { u.state = resume(u); u.target = null; break; }
      const d = Math.hypot(t.x - u.x, t.z - u.z) - t.r, R = effRange(u, t);
      if (u.state === 'engage') {
        if (u.mvo === 2 && d > R) { u.target = null; u.state = resume(u); break; }
        const over = u.mvo === 0 ? 45 : 14, leash = u.mvo === 0 ? 80 : 24;
        if (d > R + over || (!u.amove && !u.pat && Math.hypot(u.x - u.lx, u.z - u.lz) > leash)) { u.target = null; if (u.amove || u.pat) u.state = resume(u); else { u.state = 'move'; u.tx = u.lx; u.tz = u.lz; } break; }
      }
      if (directW(w) && !flying(t)) { u.losT = (u.losT || 0) - dt; if (u.losT <= 0 || u.losFor !== t) { u.losT = 0.3; u.losFor = t; u.losOk = losClear(u.x, eyeY(u), u.z, t); } } else u.losOk = true;
      if (!u.losOk && u.state === 'engage' && (u.mvo === 2 || d > R * 0.9)) { u.target = null; u.state = resume(u); break; }   // hidden behind terrain: look for another target
      if ((d > R * 0.9 || !u.losOk) && !(u.mvo === 2 && u.state === 'engage')) { mx = t.x; mz = t.z; arrive = 0; }
      break;
    }
    case 'build': {
      const b = u.buildTarget;
      if (!b || !b.alive || (b.complete && b.hp >= b.maxHp)) { u.state = 'idle'; u.buildTarget = null; truckAuto(u); break; }
      const d = Math.hypot(b.x - u.x, b.z - u.z) - b.r - u.r;
      if (d > 1.3) { mx = b.x; mz = b.z; arrive = 0; }
      else {
        if (!b.complete) { b.built += dt / b.def.time; b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * dt / b.def.time); if (b.built >= 1) completeBld(b); }
        else b.hp = Math.min(b.maxHp, b.hp + 30 * dt);
        if (Math.random() < dt * 10) fx('spark', b.x + rand(-b.r, b.r) * 0.6, b.y + rand(0.5, 3), b.z + rand(-b.r, b.r) * 0.6, 1);
        const a = Math.atan2(b.x - u.x, b.z - u.z); u.turYaw += clamp(angDiff(u.turYaw, angDiff(u.heading, a)), -4 * dt, 4 * dt);
        if (u.team === 0 && Math.random() < dt * 3) sfx('weld', u.x, u.z);
      }
      break;
    }
  }
  if (mx !== null) { const wp = routeStep(u, mx, mz, dt); if (wp) { mx = wp[0]; mz = wp[1]; arrive = 0; } }
  if (mx !== null) steer(u, mx, mz, dt, arrive); else { const k = Math.max(0, 1 - dt * 8); u.vx *= k; u.vz *= k; }
  u.x += u.vx * dt; u.z += u.vz * dt; collide(u);

  // aim & fire
  const t = u.target;
  if (t && flying(t) && !canHitAir(w)) { u.target = null; if (u.state === 'engage' || u.state === 'attack') u.state = resume(u); }
  else if (t && t.alive && w.dmg > 0) {
    const a = Math.atan2(t.x - u.x, t.z - u.z); const local = angDiff(u.heading, a);
    u.turYaw += clamp(angDiff(u.turYaw, local), -5 * dt, 5 * dt);
    u.cd -= dt;
    if (inRange(u, t, 0.5) && Math.abs(angDiff(u.turYaw, local)) < 0.25 && u.cd <= 0 && (u.losOk !== false || u.losFor !== t || !directW(w))) {
      const wy = u.heading + u.turYaw; const s = CH[u.d.ch].size;
      const ml = (w.kind === 'shell' ? 2.2 : w.kind === 'laser' ? 0.9 : w.kind === 'flame' ? 1.5 : w.kind === 'mortar' ? (w.art === 'how' ? 2.2 : 1.2) : 1.6) * s;
      // raised artillery barrels: smoke and shell leave from the real muzzle tip, high up at the end of the barrel
      const MZ = artMuzzle(w);
      const PM = MZ ? null : podMuzzle(w, u.tur.geometry);
      const LZ = w.kind === 'laser' && WP[u.d.wp] && (WP[u.d.wp].look || u.d.wp) === 'laser' && !u.d.bld;
      const mf = MZ ? MZ[1] * s : PM ? PM[1] : LZ ? 1.0 * s : ml, mY = MZ ? u.y + u.h - 0.6 + MZ[0] * s : PM ? u.y + u.h - 0.6 + PM[0] : LZ ? u.y + u.h - 0.6 + 0.55 * s : u.y + u.h - 0.3;
      fireWeapon(u, t, w, u.x + Math.sin(wy) * mf, mY, u.z + Math.cos(wy) * mf, u.rb > 1.3 ? 1.25 : u.rb > 1 ? 1.15 : 1);
      u.cd = u.cdMax = w.rof * srand(0.9, 1.1) * (TEAMS[u.team].rof[wfam(w)] || 1);
    }
  } else if ((!u.isTruck || u.state !== 'build') && w.kind !== 'radar' && !(w.kind === 'repair' && u.heal)) { u.cd = Math.max(0, u.cd - dt); u.turYaw += clamp(angDiff(u.turYaw, 0), -2 * dt, 2 * dt); }
  u.tur.rotation.y = u.turYaw;
  const sp = Math.hypot(u.vx, u.vz);
  if (sp > 0.4) { const th = Math.atan2(u.vx, u.vz); u.heading += clamp(angDiff(u.heading, th), -5 * dt, 5 * dt); }
  unitVisual(u, dt);
}
// cryo freezing: ice crystals creep over the unit hit by hit, it slows down; fully covered it freezes solid, then the ice cracks off
const iceGeo = new THREE.OctahedronGeometry(0.5, 0), iceFilmGeo = new THREE.SphereGeometry(1, 14, 10);
const ICE_SH = []; for (let i = 0; i < 14; i++) { const a = i * 2.39996, top = i % 3 === 2; ICE_SH.push([Math.sin(a) * (top ? 0.55 : 1.0), top ? 0.95 + (i % 2) * 0.25 : 0.15 + (i % 2) * 0.35, Math.cos(a) * (top ? 0.75 : 1.35), 0.45 + (i % 4) * 0.08, 1.1 + (i % 5) * 0.25, 0.42 + (i % 3) * 0.08, Math.cos(a) * 0.55, -Math.sin(a) * 0.55]); }
function frostTick(u, dt) {
  const s = CH[u.d.ch].size;
  if (!u.ice) { const m = new THREE.MeshStandardMaterial({ color: 0xa9dcff, emissive: 0x1d5f9a, emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.85 });
    const fm = new THREE.MeshStandardMaterial({ color: 0xb8e4ff, emissive: 0x2a74b0, emissiveIntensity: 0.45, roughness: 0.05, transparent: true, opacity: 0, depthWrite: false });
    const g = new THREE.Group(); const sh = ICE_SH.map(p => { const k = new THREE.Mesh(iceGeo, m); k.position.set(p[0] * s, p[1] * s, p[2] * s); k.rotation.set(p[6], (p[6] * 3) % 1, p[7]); k.userData.sc = [p[3] * s, p[4] * s, p[5] * s]; k.visible = false; g.add(k); return k; });
    const film = new THREE.Mesh(iceFilmGeo, fm); film.scale.set(1.3 * s, Math.max(0.8, u.h * 0.75), 1.75 * s); film.position.y = u.h * 0.4; g.add(film); u.mesh.add(g); u.ice = { g, sh, film, fm }; }
  const I = u.ice;
  if (u.iced > 0) { u.iced -= dt; if (Math.random() < dt * 3) fx('icemist', u.x + rand(-0.8, 0.8), u.y + 0.3, u.z + rand(-0.8, 0.8), 1);
    if (u.iced <= 0) { u.iced = 0; u.frost = 0.3; for (let i = 0; i < 16; i++) fx('iceshard', u.x + rand(-0.8, 0.8), u.y + rand(0.3, 1.2), u.z + rand(-0.8, 0.8), rand(0.8, 1.4)); fx('icemist', u.x, u.y + 0.5, u.z, 2); sfx('ric', u.x, u.z); } }
  else u.frost = Math.max(0, u.frost - dt * (u.slowT > 0 ? 0.04 : 0.16));
  const f = u.iced > 0 ? 1 : u.frost, n = Math.ceil(f * I.sh.length), gr = u.iced > 0 ? 1.25 : 0.45 + 0.6 * f;
  I.sh.forEach((k, i) => { k.visible = i < n; if (k.visible) { const c = k.userData.sc; k.scale.set(c[0] * gr, c[1] * gr, c[2] * gr); } });
  I.fm.opacity = u.iced > 0 ? 0.7 : f * 0.4; I.film.visible = I.fm.opacity > 0.01; I.g.visible = f > 0;
  if (f > 0 && Math.random() < dt * 2 * f) fx('frost', u.x + rand(-0.8, 0.8), u.y + rand(0.3, 1.1), u.z + rand(-0.8, 0.8), 0.7);
}
function unitVisual(u, dt) {
  u.y = heightAt(u.x, u.z) + (u.alt || 0); let yy = u.y;
  if (u.air === 'rotor') { u.bob += dt * 2.2; yy += Math.sin(u.bob) * 0.18; }
  if (u.rotors) for (let i = 0; i < u.rotors.length; i++) u.rotors[i].rotation.y += dt * (i % 2 ? 38 : -38);
  if (u.legs) { const v = Math.hypot(u.vx, u.vz); u.walk += dt * v * 3.4; const a = Math.sin(u.walk) * 0.6 * Math.min(1, v / 1.2); u.legs[0].rotation.x = a; u.legs[1].rotation.x = -a; yy += Math.abs(Math.cos(u.walk)) * 0.06 * Math.min(1, v); }
  if (u.air === 'vtol' && u.alt > 0.3) { if (Math.random() < dt * 14) { const sh = Math.sin(u.heading), ch = Math.cos(u.heading); for (const sx of [-1, 1]) fx('trail', u.x - ch * sx * 1.6 - sh * 1.4, yy + 0.6, u.z + sh * sx * 1.6 - ch * 1.4, 0.35); } if (u.alt < 4 && Math.random() < dt * 10) fx('dust', u.x + rand(-1.5, 1.5), heightAt(u.x, u.z) + 0.2, u.z + rand(-1.5, 1.5), 1.2); }
  if (u.d.pr === 'spider') { u.bob = (u.bob || 0) + dt * Math.hypot(u.vx, u.vz) * 3; yy += Math.abs(Math.sin(u.bob)) * 0.07; }
  if (u.d.pr === 'hover') { u.bob += dt * 3; yy += 0.2 + Math.sin(u.bob) * 0.08; }
  const sp = Math.hypot(u.vx, u.vz);
  const sh = Math.sin(u.heading), ch = Math.cos(u.heading);
  const hf = heightAt(u.x + sh, u.z + ch), hb = heightAt(u.x - sh, u.z - ch), hr = heightAt(u.x + ch, u.z - sh), hl = heightAt(u.x - ch, u.z + sh);
  const flat = u.d.pr === 'hover' || (u.air && u.alt > 0.5) || u.legs; let pitch = flat ? 0 : -Math.atan2(hf - hb, 2), roll = flat ? 0 : Math.atan2(hr - hl, 2);
  if (dt > 0) { // suspension physics: recoil spring + lean from acceleration and turning
    u.kk = u.kk || 0; u.kv = u.kv || 0; u.kv += (-60 * u.kk - 7 * u.kv) * dt; u.kk += u.kv * dt;
    const fwd = u.vx * sh + u.vz * ch, acc = clamp((fwd - (u.pf || 0)) / dt, -40, 40), turn = angDiff(u.ph === undefined ? u.heading : u.ph, u.heading) / dt; u.pf = fwd; u.ph = u.heading;
    const hv = u.air ? 3 : u.d.pr === 'hover' ? 2 : u.legs ? 0.3 : 1, tp = clamp(-acc * 0.006 * hv, -0.09, 0.09), tr = clamp(-turn * fwd * 0.012 * hv, -0.1, 0.1), kf = Math.min(1, dt * 5);
    u.lp = lerp(u.lp || 0, tp, kf); u.lr = lerp(u.lr || 0, tr, kf);
    const ty = u.turYaw || 0, k = u.kk * 0.25; pitch += u.lp - k * Math.cos(ty); roll += u.lr + k * Math.sin(ty);
    const rc = Math.max(0, u.kk) * 0.9; u.tur.position.x = -Math.sin(ty) * rc; u.tur.position.z = -Math.cos(ty) * rc; }
  u.mesh.position.set(u.x, yy, u.z); u.mesh.rotation.set(pitch, u.heading, roll);
  if (sp > 1 && !u.air && !u.legs && Math.abs(u.x - cam.x) < 60 && Math.abs(u.z - cam.z) < 60 && Math.random() < dt * 4) fx('smoke', u.x - sh * 1.4 * CH[u.d.ch].size, yy + 0.6, u.z - ch * 1.4 * CH[u.d.ch].size, 0.22);
  if (sp > 2 && !u.air && Math.random() < dt * (u.d.pr === 'hover' ? 8 : u.legs ? 1 : 4)) fx('dust', u.x - sh * 1.2, u.y + 0.3, u.z - ch * 1.2, u.d.pr === 'hover' ? 0.9 : 0.6);
  if (u.hp < u.maxHp * 0.5) { u.smokeT -= dt; if (u.smokeT <= 0) { u.smokeT = 0.25; fx('smoke', u.x, yy + 1.2, u.z, 0.5); if (u.hp < u.maxHp * 0.25) fx('fire', u.x, yy + 1, u.z, 0.45); } }
}

function truckAuto(u) {
  let best = null, bd = 30;
  for (const e of ents) if (e.alive && e.kind === 'bld' && e.team === u.team && !e.complete) { const d = Math.hypot(e.x - u.x, e.z - u.z); if (d < bd) { bd = d; best = e; } }
  if (best) { u.state = 'build'; u.buildTarget = best; }
}

function localToWorld(b, lx, lz) { const c = Math.cos(b.rot), s = Math.sin(b.rot); return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; }
// strategic missile silo: lids slide open, missile rises out of the shaft, hot launch, lids close, long reload
function siloTarget(b) { let t = nearestSpotted(b.team, b.x, b.z, 1e9); if (t) return t; let best = null, bd = 1e9;
  for (const e of ents) if (e.alive && e.team !== b.team && e.kind === 'bld' && (e.team === 0 || e.team === 1)) { const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < bd) { bd = d; best = e; } } return best; }
// observation satellite: a carrier rocket lifts off next to the HQ, then the satellite circles high above the map
const SATS = []; let satChk = 1;
function satMesh() { const g = new THREE.Group(), M = (c, e = 0) => new THREE.MeshStandardMaterial({ color: c, emissive: e, roughness: 0.4, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.2), M(0xd8c27a)); g.add(body);
  for (const sd of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.12), M(0x999999)); arm.position.x = sd * 1.1; g.add(arm);
    const pan = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.06, 1.5), M(0x1b3a8a, 0x0a1a44)); pan.position.x = sd * 3.1; g.add(pan); }
  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.4, 16, 1, true), M(0xeeeeee)); dish.rotation.x = Math.PI; dish.position.y = -0.85; g.add(dish);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 })); led.position.y = 0.7; g.add(led); g.userData.led = led;
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshBasicMaterial({ color: 0x55ff66, transparent: true, opacity: 0.85, toneMapped: false })); glow.position.y = -1.1; glow.visible = false; g.add(glow); g.userData.glow = glow; return g; }
function rocketMesh() {   // carrier rocket: one smooth oval body, single colour, no fins
  const pts = [], R = 0.75, H = 11; pts.push(new THREE.Vector2(0, 0), new THREE.Vector2(R * 0.7, 0), new THREE.Vector2(R * 0.95, 0.5));
  for (let i = 0; i <= 24; i++) { const k = i / 24, y = 0.5 + k * (H - 0.5); pts.push(new THREE.Vector2(R * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (y - 5.2) / (H - 5.2)), 2.2))) * (y < 1.2 ? 0.95 + (y - 0.5) * 0.07 : 1), y)); }
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), new THREE.MeshStandardMaterial({ color: 0xeef0f2, roughness: 0.25, metalness: 0.35 }));
  body.castShadow = true; g.add(body); return g; }
function launchSat(team) { const T = TEAMS[team]; if (!T || T.satLaunched) return;
  const pad = ents.find(e => e.alive && e.team === team && e.type === 'launchpad' && e.complete);
  if (!pad) { if (team === 0) { if (!T.satAsk) { T.satAsk = 1; teamToast('🛰 Satelit gata: construiește Rampa de lansare orbitală', 'done'); } return; }   // the player launches from a pad
    const hq = ents.find(e => e.alive && e.team === team && e.type === 'hq') || ents.find(e => e.alive && e.team === team && e.kind === 'bld'); T.satLaunched = 1; if (!hq) return addSat(team); return launchFrom(team, hq.x + 6, hq.z + 6); }
  T.satLaunched = 1; const rk = pad.mesh && pad.mesh.userData && pad.mesh.userData.rk; if (rk) rk.visible = false; launchFrom(team, pad.x, pad.z, 0.55); }
function launchFrom(team, x, z, dy) {
  const y0 = heightAt(x, z) + (dy || 0), r = rocketMesh(); r.scale.setScalar(1.4); r.position.set(x, y0, z); scene.add(r);
  if (team === 0) { teamToast('🚀 Lansare: satelitul pleacă pe orbită!', 'done', x, z); shake = Math.max(shake, 0.25); }
  SATS.push({ team, rocket: r, t: 0, x, z, y0 }); }
function addSat(team) { if (TEAMS[team]) TEAMS[team].satUp = 1; const m = satMesh(); m.scale.setScalar(1.4); scene.add(m); SATS.push({ team, sat: m, a: team * Math.PI, t: 0 });
  if (team === 0) { teamToast('🛰 Satelit de observare pe orbită: vezi toți inamicii', 'done'); const b = $('satB'); if (b) b.classList.remove('hidden'); } }
// antimatter vortex: for a few seconds everything within its radius is dragged round and into the centre, then it collapses in a blast
const VORT = [];
const vortTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128, 128);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 126); gr.addColorStop(0, 'rgba(8,2,18,1)'); gr.addColorStop(0.18, 'rgba(30,8,60,.92)'); gr.addColorStop(0.55, 'rgba(70,25,130,.5)'); gr.addColorStop(1, 'rgba(90,40,160,0)'); g.fillStyle = gr; g.fillRect(-128, -128, 256, 256);
  for (let a = 0; a < 7; a++) { let px = 0, py = 0; for (let i = 0; i <= 60; i++) { const f = i / 60, r = 8 + f * 114, an = a / 7 * TAU + f * 4.4, x = Math.cos(an) * r, y = Math.sin(an) * r; if (i) { g.strokeStyle = `rgba(${210 - f * 60 | 0},${150 - f * 70 | 0},255,${0.95 * (1 - f)})`; g.lineWidth = 2 + f * 7; g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); } px = x; py = y; } }
  return new THREE.CanvasTexture(c); })();
const tornGeo = (() => { const p = []; for (let i = 0; i <= 24; i++) { const f = i / 24; p.push(new THREE.Vector2(1.1 + 8.4 * Math.pow(f, 1.7), f * 17)); } return new THREE.LatheGeometry(p, 40); })();
const tornMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, a: { value: 1 } }, vertexShader: 'varying float y; varying vec3 p; void main(){ y=position.y/17.; p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform float t,a; varying float y; varying vec3 p; void main(){ float an=atan(p.z,p.x); float s=sin(an*3.+y*17.+t*13.)*.5+.5, s2=sin(an*7.+y*31.+t*21.)*.5+.5, s3=sin(an*2.-y*9.+t*8.)*.5+.5; float w=pow(s,3.)*.65+pow(s2,5.)*.4+s3*.2+.16; w*=smoothstep(1.,.6,y)*smoothstep(0.,.05,y)*a; w=clamp(w,0.,.85); vec3 k=mix(vec3(.28,.08,.62),vec3(.86,.68,1.),pow(s,6.)*.8+pow(s2,8.)*.5); gl_FragColor=vec4(k*w,w); }' });
function openVortex(x, z, p) { const r = p.w.vortex, y = heightAt(x, z), g = new THREE.Group(); g.position.set(x, y, z);
  // the disc follows the ground so that slopes do not hide it
  const geo = new THREE.PlaneGeometry(2 * r, 2 * r, 28, 28).rotateX(-Math.PI / 2), base = geo.attributes.position.array.slice();
  const disc = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: vortTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 })); g.add(disc);
  const core = new THREE.Mesh(new THREE.SphereGeometry(1.5, 24, 16), new THREE.MeshBasicMaterial({ color: 0x07020f })); core.position.y = 2.2; g.add(core);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.16, 10, 40), new THREE.MeshBasicMaterial({ color: 0xc070ff, toneMapped: false })); halo.position.y = 2.2; halo.rotation.x = 1.2; g.add(halo);
  const torn = new THREE.Mesh(tornGeo, tornMat()), torn2 = new THREE.Mesh(tornGeo, tornMat()); torn2.scale.set(0.6, 1.05, 0.6); g.add(torn, torn2);
  scene.add(g); VORT.push({ x, z, y, r, g, disc, core, halo, base, torn, torn2, t: 0, dur: 4.4, team: p.team, src: p.src, dmg: p.dmg, tick: 0 }); sfx('art_plasma', x, z); fx('flash', x, y + 2, z, 4); }
// annihilation blast: white core, violet energy shells, a shock ring that runs over the terrain, a light column, lightning and glowing cracks
const ABL = [];
const abNoise = 'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}';
const abShell = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { a: { value: 1 }, t: { value: 0 }, c: { value: new THREE.Color(0.55, 0.2, 1) } },
  vertexShader: 'varying vec3 N,V,P; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); N=normalize(normalMatrix*normal); V=normalize(-m.xyz); P=normalize(position); gl_Position=projectionMatrix*m; }',
  fragmentShader: abNoise + 'uniform float a,t; uniform vec3 c; varying vec3 N,V,P; void main(){ float r=pow(1.-abs(dot(N,V)),2.6); float w=n(vec2(atan(P.x,P.z)*5.,P.y*7.-t*5.)); float v=smoothstep(.09,0.,abs(w-.5))*.7; float q=clamp(r*1.1+v*.8+.10,0.,1.)*a; vec3 k=mix(c,vec3(.95,.85,1.),clamp(r*1.1-.55,0.,1.)+v*.5); gl_FragColor=vec4(k*q,q*.85); }' });
const abGround = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -6, uniforms: { t: { value: 0 } },
  vertexShader: 'varying vec2 q; void main(){ q=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: abNoise + `uniform float t; varying vec2 q; void main(){ float d=length(q), an=atan(q.y,q.x), R=1.-pow(1.-clamp(t/1.1,0.,1.),2.6), f=1.-clamp(t/1.1,0.,1.);
    float j=(n(vec2(an*6.,t*6.))-.5)*.05*R; float ring=exp(-pow((d-R*.95+j)/.028,2.))*f*1.7, wake=smoothstep(R*.35,R,d)*step(d,R)*(.35+.65*n(vec2(an*22.,3.)))*f*.55;
    float cr=smoothstep(.055,0.,abs(n(q*9.)-.5))+.6*smoothstep(.04,0.,abs(n(q*19.+4.)-.5)); float cool=1.-clamp(t/3.2,0.,1.); float crack=cr*smoothstep(.42,.05,d)*cool*cool*1.3*step(.08,t), pool=exp(-d*d*26.)*cool*.7;
    vec3 col=mix(vec3(.45,.12,1.),vec3(.75,.85,1.),ring*.5)*ring+vec3(.5,.18,1.)*wake+mix(vec3(.75,.15,1.),vec3(1.,.85,1.),cool*.6)*crack+vec3(.45,.1,.9)*pool; col*=smoothstep(1.,.93,d); float al=clamp(max(ring,max(wake*1.2,max(crack,pool*1.3))),0.,.92)*smoothstep(1.,.93,d); gl_FragColor=vec4(col,al); }` });
const abColGeo = new THREE.CylinderGeometry(0.35, 1, 1, 20, 1, true).translate(0, 0.5, 0), abSph = new THREE.SphereGeometry(1, 40, 28);
const abCol = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: { a: { value: 1 }, t: { value: 0 } },
  vertexShader: 'varying vec2 q; varying vec3 N,V; void main(){ q=uv; vec4 m=modelViewMatrix*vec4(position,1.); N=normalize(normalMatrix*normal); V=normalize(-m.xyz); gl_Position=projectionMatrix*m; }',
  fragmentShader: abNoise + 'uniform float a,t; varying vec2 q; varying vec3 N,V; void main(){ float c=pow(abs(dot(N,V)),1.6); float s=.55+.6*n(vec2(q.x*14.,q.y*5.-t*9.)); vec3 k=mix(vec3(.5,.15,1.),vec3(1.),c*c*.75); float w=clamp(c*s*pow(1.-q.y,1.3)*a,0.,1.); gl_FragColor=vec4(k*w,w*.9); }' });
function antiBlast(x, y, z) { const r = 24, g = new THREE.Group(); g.position.set(x, y, z);
  const geo = new THREE.PlaneGeometry(2 * r, 2 * r, 36, 36).rotateX(-Math.PI / 2), P = geo.attributes.position; for (let j = 0; j < P.count; j++) P.setY(j, heightAt(x + P.getX(j), z + P.getZ(j)) - y + 0.35);
  const gr = new THREE.Mesh(geo, abGround()), s1 = new THREE.Mesh(abSph, abShell()), s2 = new THREE.Mesh(abSph, abShell()), col = new THREE.Mesh(abColGeo, abCol()); s2.material.uniforms.c.value.setRGB(0.95, 0.25, 0.9); s1.position.y = s2.position.y = 2;
  const core = new THREE.Mesh(abSph, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true })); core.position.y = 2;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x9a50ff, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })); glow.position.y = 3;
  g.add(gr, s1, s2, col, core, glow); scene.add(g); ABL.push({ g, gr, s1, s2, col, core, glow, x, y, z, t: 0, bt: 0 }); xlight(x, y + 3, z, 4.5, [0.55, 0.2, 1], 1.4); scorch(x, z, 6);
  for (let k = 0; k < 46; k++) { const a = rand(0, TAU), d = rand(0.5, 4); fx(k % 4 ? 'antiout' : 'anti', x + Math.cos(a) * d, y + rand(0.5, 4), z + Math.sin(a) * d, rand(0.8, 1.8)); } throwDebris(x, y + 0.5, z, 8, 1.1); }
function updABL(dt) { for (let i = ABL.length - 1; i >= 0; i--) { const b = ABL[i]; b.t += dt; const t = b.t, eo = (T, p) => 1 - Math.pow(1 - clamp(t / T, 0, 1), p), fade = T => Math.max(0, 1 - t / T);
    b.gr.material.uniforms.t.value = t; for (const m of [b.s1, b.s2, b.col]) m.material.uniforms.t.value = t;
    b.s1.scale.setScalar(1 + 15 * eo(0.95, 3)); b.s1.material.uniforms.a.value = Math.pow(fade(0.95), 0.8); b.s2.scale.setScalar(0.6 + 8.5 * eo(0.7, 2.4)); b.s2.material.uniforms.a.value = fade(0.7) * 1.1; b.s2.rotation.y = t * 4; b.s1.visible = t < 0.95; b.s2.visible = t < 0.7;
    b.core.visible = t < 0.55; b.core.scale.setScalar(Math.max(0.01, 3 * eo(0.1, 2) * Math.pow(fade(0.55), 0.8))); const w = eo(0.12, 2) * fade(1.15); b.col.visible = w > 0; b.col.scale.set(2.6 * w + 0.01, 46 * eo(0.3, 3), 2.6 * w + 0.01); b.col.material.uniforms.a.value = w * 1.5;
    b.glow.visible = t < 1.4; b.glow.scale.setScalar(16 + 22 * eo(0.5, 2)); b.glow.material.opacity = 0.42 * Math.pow(fade(1.4), 2);
    b.bt -= dt; if (t < 1.0 && b.bt <= 0) { b.bt = 0.07; const a = rand(0, TAU), d = rand(5, 6 + 13 * eo(1, 2)), x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d; bolt(b.x, b.y + 2.5, b.z, x, heightAt(x, z) + 0.3, z, 0xa040ff, 0xf0dcff); fx('anti', x, heightAt(x, z) + 0.4, z, 2); }
    if (t > 0.35 && t < 1.8 && Math.random() < dt * 14) fx('smoke', b.x + rand(-4, 4), b.y + 1, b.z + rand(-4, 4), 1.4);
    if (t < 2.8 && Math.random() < dt * 16) { const a = rand(0, TAU), d = rand(0, 7); fx('anti', b.x + Math.cos(a) * d, b.y + 0.6 + rand(0, 1.5), b.z + Math.sin(a) * d, 0.7); }
    if (t > 3.2) { scene.remove(b.g); b.gr.geometry.dispose(); for (const m of [b.gr, b.s1, b.s2, b.col, b.core, b.glow]) m.material.dispose(); ABL.splice(i, 1); } } }
function updVort(dt) { updABL(dt); for (let i = VORT.length - 1; i >= 0; i--) { const v = VORT[i]; v.t += dt; const k = clamp(v.t / 0.4, 0, 1) * clamp((v.dur - v.t) / 0.25, 0.05, 1);
    // spin the disc by moving its texture coordinates' vertices: rotate the grid and lay it on the terrain
    const an = v.t * 5.5, ca = Math.cos(an), sa = Math.sin(an), P = v.disc.geometry.attributes.position; for (let j = 0; j < P.count; j++) { const bx = v.base[j * 3] * k, bz = v.base[j * 3 + 2] * k, wx = bx * ca - bz * sa, wz = bx * sa + bz * ca; P.setXYZ(j, wx, heightAt(v.x + wx, v.z + wz) - v.y + 0.35, wz); } P.needsUpdate = true;
    v.core.scale.setScalar(k * (1 + 0.12 * Math.sin(v.t * 30))); v.halo.scale.setScalar(k); v.halo.rotation.z = v.t * 9; v.halo.rotation.y = v.t * 3;
    for (const [m, q] of [[v.torn, 1], [v.torn2, 0.6]]) { m.material.uniforms.t.value = v.t * (q === 1 ? 1 : 1.5); m.material.uniforms.a.value = k; m.scale.set(q * (0.35 + 0.65 * k), Math.max(0.01, k), q * (0.35 + 0.65 * k)); m.position.set(Math.sin(v.t * 3) * 0.35, 0, Math.cos(v.t * 2.3) * 0.35); }
    // units are caught by the tornado: they circle faster and faster, rise, tumble, and blow up when they reach the middle
    for (const e of ents) { if (!e.alive || e.kind !== 'unit' || e.team === v.team || flying(e)) continue; const dx = v.x - e.x, dz = v.z - e.z, d = Math.hypot(dx, dz); if (d > v.r) continue;
      e.stun = Math.max(e.stun || 0, 0.25); const c = 1 - d / v.r, L = 9.5 * Math.pow(c, 1.4) * Math.min(1, v.t / 0.8);
      if (d < 1.6 && v.t > 2 || v.dur - v.t < 0.12 && d < 6) { const y = heightAt(e.x, e.z) + L; fx('flash', e.x, y, e.z, 4); fireball3D(e.x, y, e.z, 3.4, [0.8, 0.45, 1], 1); throwDebris(e.x, y, e.z, 6, 1.2); for (let q = 0; q < 10; q++) fx('antiout', e.x, y, e.z, 1.1); sfx('boom', e.x, e.z); damage(e, 9999 + e.hp * 40, v.src); continue; }
      const nd = v.t < 2 && d < 3 ? Math.min(3, d + 4 * dt) : Math.max(0.5, d - (3 + 5.5 * c) * dt), a = Math.atan2(-dz, -dx) + (1.6 + 5.4 * c * c) * dt; e.x = clamp(v.x + Math.cos(a) * nd, -EDGE, EDGE); e.z = clamp(v.z + Math.sin(a) * nd, -EDGE, EDGE); e.heading -= (1.5 + 7 * c) * dt;
      unitVisual(e, dt); e.mesh.position.y += L; e.mesh.rotation.x += Math.sin(v.t * 5 + e.id) * 0.7 * c; e.mesh.rotation.z += Math.cos(v.t * 6 + e.id * 2) * 0.8 * c; }   // stunned units do not refresh their own model
    v.tick -= dt; if (v.tick <= 0) { v.tick = 0.25; for (const e of ents) if (e.alive && e.team !== v.team && !flying(e)) { const d = Math.hypot(e.x - v.x, e.z - v.z); if (d < v.r) damage(e, 4 + 16 * (1 - d / v.r), v.src); } }
    if (Math.abs(v.x - cam.x) < 130 && Math.abs(v.z - cam.z) < 130) for (let j = 0; j < 3; j++) { const f = (v.t * 0.9 + j / 3 + Math.random() * 0.1) % 1, r = v.r * (1 - f), a = f * 9 + j * 2.1 + Math.random() * 0.5, x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r; fx(j ? 'anti' : 'dust', x, heightAt(x, z) + 0.5 + f * 1.8, z, j ? 1.3 : 1.5); }
    if (v.t >= v.dur) { scene.remove(v.g); v.disc.geometry.dispose(); for (const m of [v.disc, v.torn, v.torn2]) m.material.dispose(); VORT.splice(i, 1);
      antiBlast(v.x, v.y, v.z); shake = Math.max(shake, 0.55 * Math.max(0, 1 - Math.hypot(v.x - cam.x, v.z - cam.z) / 100)); sfx('bigboom', v.x, v.z);
      for (const e of ents) if (e.alive && e.team !== v.team && !flying(e)) { const d = Math.hypot(e.x - v.x, e.z - v.z); if (d < 7 + e.r * 0.5) damage(e, v.dmg * 2 * (1 - 0.5 * Math.min(1, d / 7)), v.src); } } } }
// "Zenit" orbital station: stores energy, then sends one thick beam straight up; the team's satellite turns a mirror and throws it on the chosen spot.
// While it burns the commander steers it: the spot runs after the mouse (or the last tap) at ZEN.spd
const ZEN = { full: 240, rate: 4, h: 8.6, burn: 9, spd: 15 }, ZST = []; let aiming = null;
const zGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).rotateX(Math.PI / 2);
function zBeam() { const g = new THREE.Group(); for (const [r, c, o] of [[1.25, 0x1fa8ff, 0.32], [0.75, 0x45d0ff, 0.6], [0.32, 0xffffff, 1]]) { const m = new THREE.Mesh(zGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide })); m.scale.set(r, r, 1); m.renderOrder = 5; m.frustumCulled = false; g.add(m); } g.visible = false; scene.add(g); return g; }
function zSet(g, x1, y1, z1, x2, y2, z2, w) { g.visible = w > 0.01; if (!g.visible) return; g.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2); g.lookAt(x2, y2, z2); g.scale.set(w, w, Math.max(0.01, Math.hypot(x2 - x1, y2 - y1, z2 - z1))); }
const zenSat = team => SATS.find(o => o.sat && o.team === team);
function zenFire(b, x, z) { b.zc = 0; b.zr = 0; const m = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.25, 6), new THREE.MeshStandardMaterial({ color: 0xdff4ff, metalness: 1, roughness: 0.08, emissive: 0x2a88c0, emissiveIntensity: 0.6, fog: false })); m.visible = false; scene.add(m);
  const ring = new THREE.Mesh(new THREE.RingGeometry(6.4, 7, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x45d0ff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, toneMapped: false })); ring.position.set(x, heightAt(x, z) + 0.6, z); scene.add(ring);
  ZST.push({ b, team: b.team, x, z, gx: x, gz: z, t: 0, tick: 0, n: 0, up: zBeam(), dn: zBeam(), m, ring, sat: zenSat(b.team) }); sfx('art_plasma', b.x, b.z); }
function updZen(dt) { for (let i = ZST.length - 1; i >= 0; i--) { const s = ZST[i], b = s.b; s.t += dt; const A = 1.8, B = A + 0.35, E = B + ZEN.burn, sx = b.x, sz = b.z, by = b.y + ZEN.h, my = b.y + 62, mv = s.t < E ? Math.hypot(s.gx - s.x, s.gz - s.z) : 0; if (mv > 0.05) { const q = Math.min(1, ZEN.spd * dt / mv); s.x += (s.gx - s.x) * q; s.z += (s.gz - s.z) * q; }
    const ty = heightAt(s.x, s.z);
    const end = () => { scene.remove(s.up, s.dn, s.m, s.ring); s.m.geometry.dispose(); if (s.sat) s.sat.hold = null; ZST.splice(i, 1); };
    if (!b.alive && s.t < A) { end(); continue; }
    if (s.sat) s.sat.hold = { x: sx, y: my + 1.6, z: sz };
    s.ring.position.set(s.x, ty + 0.6, s.z); s.ring.rotation.y = s.t * 1.5; s.ring.scale.setScalar(1 + 0.5 * Math.max(0, 1 - s.t / A));
    if (s.t < A) { const a = rand(0, TAU), r = rand(2, 4) * (1 - s.t / A); fx('spark', sx + Math.cos(a) * r, by + rand(-3, 1), sz + Math.sin(a) * r, 1.4); if (Math.random() < 0.3) fx('flash', sx, by, sz, 0.8 + s.t); }
    // mirror normal lies halfway between the way down to the station and the way to the target
    const dx = s.x - sx, dy = ty - my, dz = s.z - sz, dl = Math.hypot(dx, dy, dz), n = new THREE.Vector3(dx / dl, dy / dl - 1, dz / dl).normalize(); s.m.visible = s.t > A - 0.9; s.m.position.set(sx, my, sz); s.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), n);
    if (s.t >= A) { if (!s.f1) { s.f1 = 1; sfx('art_hhow', sx, sz); fx('flash', sx, by, sz, 5); shake = Math.max(shake, 0.3 * Math.max(0, 1 - Math.hypot(sx - cam.x, sz - cam.z) / 90)); }
      const w = (s.t > E ? Math.max(0, 1 - (s.t - E) / 0.3) : 1) * (0.9 + 0.12 * Math.sin(s.t * 60)), k = clamp((s.t - A) / 0.35, 0, 1), q = clamp((s.t - B) / 0.25, 0, 1);
      zSet(s.up, sx, by, sz, sx, lerp(by, my, k), sz, w); if (q > 0) { zSet(s.dn, sx, my, sz, sx + dx * q, my + dy * q, sz + dz * q, w * 1.25); }
      if (q >= 1 && s.t < E) { fx('flash', s.x, ty + 1, s.z, 3); fx('fire', s.x + rand(-3, 3), ty + 0.6, s.z + rand(-3, 3), 2.2); fx('spark', s.x, ty + 1, s.z, 2); if (Math.random() < 0.4) fx('blacksmoke', s.x + rand(-3, 3), ty + 1.5, s.z + rand(-3, 3), 2);
        s.tick -= dt; if (s.tick <= 0) { s.tick = 0.28; s.n++; scorch(s.x, s.z, 2.2); if (s.n % 2) sfx('imp_how', s.x, s.z); for (const e of ents) if (e.alive && e.team !== s.team && !flying(e)) { const d = Math.max(0, Math.hypot(e.x - s.x, e.z - s.z) - e.r * 0.5); if (d < 7) damage(e, 130 * (1 - 0.5 * d / 7), b); } } }
      if (s.t >= E && !s.f2) { s.f2 = 1; explosion(s.x, ty + 1, s.z, 4); fireball3D(s.x, ty + 2, s.z, 9, [0.4, 0.8, 1], 1.5); sfx('bigboom', s.x, s.z); } }
    if (s.t > E + 0.3) end(); } }
function zenTick(b, dt) { const T = TEAMS[b.team]; if (b.zc === undefined) b.zc = 0;
  if (b.zc < ZEN.full && !ZST.some(s => s.b === b) && T.energy > 25) { const q = Math.min(ZEN.rate * dt, ZEN.full - b.zc); b.zc += q; T.energy -= q; }
  if (b.zc >= ZEN.full && !b.zr) { b.zr = 1; if (b.team === 0) { teamToast('⚡ Stația Zenit e încărcată: alege ținta', 'done', b.x, b.z); panelSig = ''; } }
  const c = b.mesh.userData.cells; if (c) for (let k = 0; k < 6; k++) c[k].visible = b.zc >= ZEN.full * (k + 1) / 6 - 0.01 || (b.zc > ZEN.full * k / 6 && (S.time * 3 % 1) < 0.5); }
const aimRing = new THREE.Mesh(new THREE.RingGeometry(6.5, 7, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x45d0ff, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false })); aimRing.visible = false; aimRing.renderOrder = 6; scene.add(aimRing);
const zSteer = () => ZST.find(s => s.team === 0 && s.t < 2.15 + ZEN.burn); let steerT = 0, steerP = null;
function steerTo(x, z) { steerP = [r1(clamp(x, -EDGE, EDGE)), r1(clamp(z, -EDGE, EDGE))]; }
function steerSend() { if (!zSteer()) { steerP = null; return; } const n = performance.now(); if (!steerP || n - steerT < 90) return; steerT = n; doCmd(['zs', steerP[0], steerP[1]]); steerP = null; }   // a few orders a second are enough, also online
function setAim(b) { aiming = b; panelSig = ''; aimRing.visible = false; if (b) toast('☄ Alege locul unde lovește raza'); }
function moveAim(x, z) { aimRing.visible = true; aimRing.scale.setScalar(aiming && aiming.lance ? 5 / 7 : 1); aimRing.position.set(x, heightAt(x, z) + 0.6, z); }
function updSats(dt) { updVort(dt); updZen(dt); if (aiming && !aiming.alive) setAim(null); if ((satChk -= dt) < 0) { satChk = 1; for (let t = 0; t < TEAMS.length; t++) if (TEAMS[t] && TEAMS[t].tech.has('sat') && !TEAMS[t].satLaunched) launchSat(t); }
  for (let i = SATS.length - 1; i >= 0; i--) { const o = SATS[i]; o.t += dt;
    if (o.rocket) { const r = o.rocket, h = o.t < 1.2 ? 0 : 1.6 * Math.pow(o.t - 1.2, 2.2); r.position.y = o.y0 + h; r.rotation.z = Math.min(0.35, h * 0.004);
      const by = r.position.y; if (Math.random() < 0.9) { fx('fire', o.x + rand(-0.3, 0.3), by - 0.3, o.z + rand(-0.3, 0.3), 1.3); fx(o.t < 1.2 ? 'dust' : 'smoke', o.x + rand(-1, 1), by - 1.5, o.z + rand(-1, 1), o.t < 1.2 ? 2.5 : 1.8); }
      if (o.t < 1.2 && Math.random() < 0.5) fx('smoke', o.x + rand(-4, 4), o.y0 + 0.5, o.z + rand(-4, 4), 3);
      if (h > 160 || o.t > 14) { scene.remove(r); SATS.splice(i, 1); addSat(o.team); } continue; }
    const m = o.sat; o.a += dt * 0.05; const R = HALF * 0.55; { const h = o.hold, f = h || o.back > 0 ? 1 - Math.exp(-dt * (h ? 4.5 : 1.5)) : 1; if (h) o.back = 4; else o.back = (o.back || 0) - dt; m.position.set(lerp(m.position.x, h ? h.x : Math.cos(o.a) * R, f), lerp(m.position.y, h ? h.y : 30, f), lerp(m.position.z, h ? h.z : Math.sin(o.a) * R, f)); } m.rotation.y = -o.a; m.rotation.x = 0.25;
    m.userData.led.visible = (o.t % 1.2) < 0.2;
    const gl = m.userData.glow; if (o.charge > 0) { o.charge -= dt; m.lookAt(o.tx, 0, o.tz); m.rotateX(-Math.PI / 2); const k = 1 - Math.max(0, o.charge) / 1.4; gl.visible = true; gl.scale.setScalar(0.4 + k * 1.6 + Math.random() * 0.3); }
    else if (o.charge > -1.2) { o.charge -= dt; gl.visible = true; gl.scale.setScalar(2 + Math.random() * 0.6); m.lookAt(o.tx, 0, o.tz); m.rotateX(-Math.PI / 2); } else gl.visible = false; } }
// orbital lance: about once a minute a beam from orbit hits the strongest enemy the side can see
function lanceTick(T) { T.lanceT = (T.lanceT === undefined ? 20 : T.lanceT) - 1; if (T.lanceT > 0) return;
  if (T.i === 0) { T.lanceT = 0; if (!T.lanceOk && zenSat(0)) { T.lanceOk = 1; teamToast('☄ Satelitul e gata de atac: apasă „Satelit”', 'done'); } return; }   // the player aims it by hand
  let best = null; for (const e of SPOT[T.i] || []) if (e.alive && !flying(e) && (!best || e.maxHp > best.maxHp)) best = e; if (!best) { T.lanceT = 5; return; } T.lanceT = 60;
  const o = SATS.find(o => o.sat && o.team === T.i); if (!o || o.hold) { T.lanceT = 3; return; }   // the lance is fired by the team's satellite
  lanceStrike(T, o, best.x, best.z); }
function lanceStrike(T, o, x, z) { const y = heightAt(x, z), hitsUs = T.i !== 0 && ents.some(e => e.alive && e.team === 0 && Math.hypot(e.x - x, e.z - z) < 8); if (T.i === 0 || hitsUs) teamToast('☄ Rază orbitală!', T.i === 0 ? 'done' : 'alert', x, z);
  o.charge = 1.4; o.tx = x; o.tz = z;   // satellite turns its dish to the target and charges up
  for (let k = 0; k < 6; k++) later(k * 0.2, () => fx('flash', x + rand(-1.5, 1.5), y + 0.4, z + rand(-1.5, 1.5), 1.2));   // aiming marks on the ground
  for (let k = 0; k < 10; k++) later(1.4 + k * 0.1, () => { const p = o.sat.position; beam(p.x, p.y - 1, p.z, x + rand(-0.3, 0.3), y + 0.5, z + rand(-0.3, 0.3)); fx('flash', x, y + 1, z, 2.4); });
  later(2.0, () => { explosion(x, y + 1, z, 3.2); sfx('art_hhow', x, z); for (const e of ents) if (e.alive && e.team !== T.i && !flying(e)) { const d = Math.hypot(e.x - x, e.z - z); if (d < 5 + e.r * 0.5) damage(e, d < 2.2 + e.r * 0.5 ? 650 : 260, null); } }); }
function siloTick(b, dt) { const P = b.parts, L = P.mslL, w = WP.icbm; if (b.sPh === undefined) { b.sPh = 'idle'; b.sT = 6; }
  b.sT -= dt; const lid = k => { P.lidL.position.x = -1.45 - 2.7 * k; P.lidR.position.x = 1.45 + 2.7 * k; };
  if (b.sPh === 'idle') { if (b.sT <= 0) { const t = siloTarget(b); if (t) { b.sTarget = t; b.sPh = 'open'; b.sT = 1.4; sfx('art_hhow', b.x, b.z); } else b.sT = 2; } }
  else if (b.sPh === 'open') { lid(1 - Math.max(0, b.sT) / 1.4); if (b.sT <= 0) { b.sPh = 'rise'; b.sT = 1.6; P.msl.visible = true; } }
  else if (b.sPh === 'rise') { const k = 1 - Math.max(0, b.sT) / 1.6; P.msl.position.y = -L * 0.62 + L * 0.72 * (1 - Math.pow(1 - k, 2));
    if (Math.random() < 0.5) fx('steam', b.x + rand(-2, 2), b.y + 0.6, b.z + rand(-2, 2), 1.6);
    if (b.sT <= 0) { const t = b.sTarget && b.sTarget.alive ? b.sTarget : siloTarget(b);
      if (t) { fireWeapon(b, t, w, b.x, b.y + 4, b.z, 1); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; fx('blacksmoke', b.x + Math.sin(a) * 3, b.y + 0.8, b.z + Math.cos(a) * 3, 3.2); fx('dust', b.x + Math.sin(a) * 4.5, b.y + 0.4, b.z + Math.cos(a) * 4.5, 3); }
        fx('fireball', b.x, b.y + 1.5, b.z, 3); fx('flash', b.x, b.y + 2, b.z, 4); shockwave(b.x, b.z, 5); shake = Math.max(shake, 0.5 * Math.max(0, 1 - Math.hypot(b.x - cam.x, b.z - cam.z) / 120)); }
      P.msl.visible = false; P.msl.position.y = -L * 0.62; b.sPh = 'close'; b.sT = 1.6; } }
  else if (b.sPh === 'close') { lid(Math.max(0, b.sT) / 1.6); if (b.sT <= 0) { lid(0); b.sPh = 'idle'; b.sT = w.rof * (TEAMS[b.team].rof.art || 1); P.msl.visible = true; } } }
function updBld(b, dt) {
  if (!b.complete) { b.mesh.scale.y = 0.12 + 0.88 * b.built; return; }
  b.anim += dt; const T = TEAMS[b.team];
  if (b.parts.beam) { b.parts.beam.rotation.x = Math.sin(b.anim * 2.2) * 0.35; if (Math.random() < dt * 0.8) fx('smoke', b.x, b.y + 4, b.z, 0.4); }
  if (b.parts.dish) b.parts.dish.rotation.y += dt * (b.type === 'radartower' || b.type === 'hq' ? 1.4 : 0.8);
  if (b.type === 'generator') {
    b.parts.fan.rotation.y += dt * 9; b.parts.glow.visible = Math.sin(b.anim * 6) > -0.6;
    if (Math.random() < dt * 3) { for (const [lx, lz] of [[1.6, -1.4], [-1.7, -1.7]]) { const [wx, wz] = localToWorld(b, lx, lz); fx('steam', wx, b.y + 4.8, wz, 1); } }
    if (Math.random() < dt * 1.5) { const [wx, wz] = localToWorld(b, 2.1, 1.5); fx('spark', wx, b.y + 3, wz, 1); }
  }
  if (FACT_TYPES.has(b.type)) {
    if (b.queue.length) {
      if (Math.random() < dt * 4) { const [wx, wz] = localToWorld(b, -2.6, -1.9); fx('smoke', wx, b.y + 7, wz, 0.9); }
      const d = b.queue[0]; const st = unitStats(d, b.team); b.prod += dt * T.prodMul * (b.def.pm || 1);
      if (b.prod >= st.time) { if (T.units < CAP) { b.queue.shift(); b.prod = 0; spawnFromFactory(b, d); } else b.prod = st.time; }
    }
  }
  if (b.type === 'lab' && b.res) { b.resProg += dt * TEAMS[b.team].rsMul; if (Math.random() < dt * 2) fx('muzzle', b.x, b.y + 4.3, b.z, 1.5); if (b.resProg >= b.res.time) { const id = b.res.id; b.res = null; b.resProg = 0; b.lastRes = id; finishResearch(b.team, id); if (b.team === 0) { techPopup(id); } } }
  if (b.type === 'repairbay') {
    b.acq -= dt; if (b.acq <= 0) { b.acq = 0.5; const fast = T.tech.has('repair2');
      for (const e of ents) if (e.alive && e.kind === 'unit' && e.team === b.team && e.hp < e.maxHp && Math.hypot(e.x - b.x, e.z - b.z) < 11) { e.hp = Math.min(e.maxHp, e.hp + (fast ? 40 : 25) * 0.5); if (Math.random() < 0.6) { tracer(b.x + 0.8, b.y + 3.6, b.z, e.x, e.y + 0.8, e.z); fx('spark', e.x, e.y + 0.9, e.z, 0.8); } } }
  }
  if (b.type === 'silo' && b.parts.msl && b.complete) siloTick(b, dt);
  if (b.type === 'zenit') zenTick(b, dt);
  if (b.def.gun) { const w = WP[b.def.gun]; b.acq -= dt; b.cd -= dt;
    if (b.acq <= 0) { b.acq = 0.4; if (!b.target || !b.target.alive || Math.hypot(b.target.x - b.x, b.target.z - b.z) - b.target.r > (w.art ? w.sight : w.range) + 2) { b.target = nearestEnemy(b.team, b.x, b.z, (w.art ? w.sight : w.range) + 2, w, b.y + b.def.gy); if (!b.target && w.art) b.target = nearestSpotted(b.team, b.x, b.z, w.range); } }
    if (b.target && b.target.alive && b.cd <= 0) { const a = Math.atan2(b.target.x - b.x, b.target.z - b.z); fireWeapon(b, b.target, w, b.x + Math.sin(a) * 1.4, b.y + b.def.gy, b.z + Math.cos(a) * 1.4, 1.3); b.cd = w.rof * (T.rof[wfam(w)] || 1); } }
  if (b.def.boom) { b.acq -= dt; if (b.acq <= 0) { b.acq = 0.25; const [r, dm, sp] = b.def.boom;
    if (ents.some(e => e.alive && e.kind === 'unit' && e.team !== b.team && !flying(e) && Math.hypot(e.x - b.x, e.z - b.z) < r)) { explosion(b.x, b.y + 0.5, b.z, sp * 0.6); sfx('imp_shell', b.x, b.z);
      for (const e of ents) if (e.alive && e !== b && e.team !== b.team && !flying(e) && Math.hypot(e.x - b.x, e.z - b.z) < sp + e.r * 0.5) damage(e, dm, b); b.hp = 0; later(0, () => { if (b.alive) kill(b); }); } } }
  if (b.type === 'jammer') { b.acq -= dt; if (b.acq <= 0) { b.acq = 0.5; for (const e of ents) if (e.alive && e.kind === 'unit' && e.team !== b.team && Math.hypot(e.x - b.x, e.z - b.z) < 34) { e.rb = 0.75; e.rbT = 1.2; } } }
  if (b.type === 'hospital') { b.acq -= dt; if (b.acq <= 0) { b.acq = 0.5; for (const e of ents) if (e.alive && e.kind === 'unit' && e.team === b.team && e.hp < e.maxHp && Math.hypot(e.x - b.x, e.z - b.z) < 14) { e.hp = Math.min(e.maxHp, e.hp + (e.d.pr === 'legs' ? 30 : 8)); if (Math.random() < 0.5) fx('spark', e.x, e.y + 0.9, e.z, 0.7); } } }
  if (b.type === 'radartower') {
    b.acq -= dt; if (b.acq <= 0) { b.acq = 0.5; const adv = T.tech.has('radar2'), ar = adv ? 44 : 34;
      for (const e of ents) if (e.alive && e.kind === 'unit' && e.team === b.team && e.st.w.dmg > 0 && Math.hypot(e.x - b.x, e.z - b.z) < ar) { e.rb = adv ? 1.35 : 1.25; e.rbT = 1.2; } }
  }
  if (b.type === 'tower' || b.def.tw) {
    const wk = b.def.tw || (b.tier !== undefined ? TIERS[b.tier].tower : (T.tech.has('tower2') ? 'cannon' : 'mg'));
    for (const k of b.parts.wl) b.parts[k].visible = k === wk; const w = WP[wk]; const range = w.range + (b.def.rb !== undefined ? b.def.rb : 2);
    {
    b.acq -= dt; if (b.acq <= 0) { b.acq = 0.4; if (!b.target || !b.target.alive || Math.hypot(b.target.x - b.x, b.target.z - b.z) - b.target.r > (b.tgtR || range) || (b.tgtR > range && !spotted(b.team, b.target)) || (directW(w) && !flying(b.target) && !losClear(b.x, eyeY(b), b.z, b.target))) { const own = w.art ? w.sight + (b.def.rb || 0) : range; b.target = nearestEnemy(b.team, b.x, b.z, own, w, eyeY(b)); b.tgtR = own;
      if (!b.target && w.art) { const er = w.long ? LONG_R : range; b.target = nearestSpotted(b.team, b.x, b.z, er); if (b.target) b.tgtR = er; } } }
    b.cd -= dt;
    if (b.target && b.target.alive) {
      const a = Math.atan2(b.target.x - b.x, b.target.z - b.z); const local = angDiff(b.rot, a); b.turYaw += clamp(angDiff(b.turYaw, local), -4 * dt, 4 * dt);
      if (b.cd <= 0 && Math.abs(angDiff(b.turYaw, local)) < 0.2) { const wy = b.rot + b.turYaw; const ts = b.def.ts || 1, MZ = artMuzzle(w), k = CH.heavy.size * ts, PM = MZ ? null : podMuzzle(w, b.parts[wk] && b.parts[wk].geometry), fw = MZ ? MZ[1] * k : PM ? PM[1] * ts : 2 * ts; if (wk === 'laser') { for (const sd of [-1, 1]) { const sx = sd * 0.78 * k, f = 1.02 * k; fireWeapon(b, b.target, w, b.x + Math.sin(wy) * f + Math.cos(wy) * sx, b.y + (b.def.ty || 3.3) + 0.55 * k, b.z + Math.cos(wy) * f - Math.sin(wy) * sx, (b.def.dm || 1.3) / 2); } } else fireWeapon(b, b.target, w, b.x + Math.sin(wy) * fw, b.y + (b.def.ty || 3.3) + (MZ ? MZ[0] * k : PM ? PM[0] * ts : 0.3 * ts), b.z + Math.cos(wy) * fw, b.def.dm || 1.3); b.cd = w.rof * (TEAMS[b.team].rof[wfam(w)] || 1); }
    }
    b.parts.tur.rotation.y = b.turYaw; }
  }
  if (b.hp < b.maxHp * 0.5) { b.smokeT -= dt; if (b.smokeT <= 0) { b.smokeT = 0.2; fx('smoke', b.x + rand(-1, 1), b.y + b.h, b.z + rand(-1, 1), 1); if (b.hp < b.maxHp * 0.3) fx('fire', b.x + rand(-1, 1), b.y + b.h * 0.8, b.z + rand(-1, 1), 0.9); } }
}
function spawnFromFactory(b, d) {
  const fxv = Math.sin(b.rot), fz = Math.cos(b.rot);
  const u = createUnit(b.team, d, b.x + fxv * (b.r + 1.6), b.z + fz * (b.r + 1.6), undefined, b.pal); u.heading = b.rot;
  if (b.team === 0) S.stats.built++;
  if (u.isTruck && b.team === 0) { truckAuto(u); if (u.state === 'build') return; }
  if (u.air === 'vtol' && padFor(u)) { u.state = 'rearm'; return; }
  const rx = b.rally ? b.rally.x : b.x + fxv * (b.r + 7) + srand(-3, 3), rz = b.rally ? b.rally.z : b.z + fz * (b.r + 7) + srand(-3, 3);
  orderMove([u], rx + srand(-1.5, 1.5), rz + srand(-1.5, 1.5), false, true);
}
function finishResearch(team, id) {
  const T = TEAMS[team]; if (T.tech.has(id)) return; T.tech.add(id); T.researching.delete(id);
  if (UPG[id]) UPG[id].fx(T, team);
  if (id === 'armor') { T.hpMul *= 1.25; for (const e of ents) if (e.alive && e.team === team) { const r = e.hp / e.maxHp; e.maxHp = Math.round(e.maxHp * 1.25); e.hp = e.maxHp * r; } }
  if (id === 'engine') { T.spdMul *= 1.2; for (const e of ents) if (e.alive && e.team === team && e.kind === 'unit') e.st.speed *= 1.2; }
  if (id === 'prod') T.prodMul = 1.4;
  if (id === 'refinery') T.powMul += 0.2;
  if (id === 'parlab') T.rsMul += 0.35;
  if (id === 'reactive') scaleHp(team, 1.2, 'unit');
  if (id === 'apammo') T.dmg.cannon = (T.dmg.cannon || 1) + 0.25;
  if (id === 'thermal') { T.rngMul = (T.rngMul || 1) * 1.1; for (const e of ents) if (e.alive && e.team === team && e.kind === 'unit') e.st.range *= 1.1; }
  if (id === 'lance') T.lanceT = 20;
  if (id === 'sat') launchSat(team);
  if (id === 'cyborg') T.tech.add('legs'); if (id === 'drone') T.tech.add('rotor');
  panelSig = '';
}

// ================= ORDERS =================
const markerGeo = new THREE.RingGeometry(0.8, 1.1, 24).rotateX(-Math.PI / 2);
const markers = [];
function marker(x, z, color) { const m = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false })); m.position.set(x, heightAt(x, z) + 0.15, z); scene.add(m); markers.push({ m, t: 0.8 }); }
function orderMove(units, x, z, amove, silent) {
  const list = formation(units, x, z);
  if (silent) applyMove(list, amove); else doCmd(['mv', list, amove ? 1 : 0]);
  if (!silent) { marker(x, z, amove ? 0xff6040 : 0x80ff80); sfx('ack'); }
}
function applyMove(list, amove) {
  for (const [id, tx, tz] of list) { const u = byId(id); if (!u || !u.alive || u.kind !== 'unit') continue;
    u.tx = tx; u.tz = tz; u.state = amove ? 'amove' : 'move'; u.amove = !!amove; u.pat = null; u.rto = null; if (!amove) u.target = null; u.buildTarget = null; }
}
function formation(units, x, z) {
  const n = units.length; const cols = Math.ceil(Math.sqrt(n)); const rows = Math.ceil(n / cols); const sp = 2.8;
  const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw), fwx = -Math.sin(cam.yaw), fwz = -Math.cos(cam.yaw);
  return units.map((u, i) => {
    const c = i % cols, r = Math.floor(i / cols); const ox = (c - (cols - 1) / 2) * sp, oz = (r - (rows - 1) / 2) * sp;
    return [u.id, r1(clamp(x + rx * ox + fwx * oz, -EDGE, EDGE)), r1(clamp(z + rz * ox + fwz * oz, -EDGE, EDGE))];
  });
}
function orderAttack(units, t) { const us = units.filter(u => u.st.w.dmg > 0); if (us.length) { doCmd(['at', us.map(u => u.id), t.id]); marker(t.x, t.z, 0xff3020); sfx('ack'); } }
function orderBuild(trucks, b) { if (!trucks.length) return; doCmd(['bd', trucks.map(u => u.id), b.id]); sfx('ack'); }
const r1 = v => Math.round(v * 10) / 10;
// ---- commands: every change to the game goes through here so the host can run it for both players
// an order: alone it runs now; online it goes to the host, which puts it into a turn that every phone runs
function doCmd(c) { if (!NET.on || !NET.started) execCmd(c, 0); else if (NET.host) NET.pend.push([0, c]); else netSend({ t: 'c', c }); }
function execCmd(c, pal) {
  const T = TEAMS[0]; const U = ids => (ids || []).map(byId).filter(e => e && e.alive && e.team === 0);
  const say = m => { if (pal === myPal()) toast(m); };   // only the player who gave the order hears why it failed
  switch (c[0]) {
    case 'mv': applyMove(c[1].filter(x => { const u = byId(x[0]); return u && u.team === 0; }), c[2]); break;
    case 'at': { const t = byId(c[2]); if (!t || !t.alive) break; for (const u of U(c[1])) if (u.kind === 'unit' && u.st.w.dmg > 0 && !(flying(t) && !canHitAir(u.st.w))) { u.state = 'attack'; u.target = t; u.amove = false; u.pat = null; u.rto = null; } break; }
    case 'bd': { const b = byId(c[2]); if (!b || !b.alive || b.kind !== 'bld') break; for (const u of U(c[1])) if (u.isTruck) { u.state = 'build'; u.buildTarget = b; u.target = null; u.pat = null; } break; }
    case 'st': for (const u of U(c[1])) if (u.kind === 'unit') { u.state = 'idle'; u.target = null; u.amove = false; u.pat = null; u.rto = null; u.vx = u.vz = 0; } break;
    case 'or': { const k = c[2], v = c[3] | 0; if (!['fire', 'mvo', 'ret'].includes(k) || v < 0 || v > 2) break;
      for (const u of U(c[1])) if (u.kind === 'unit') { u[k] = v; if (k === 'fire' && v && u.state === 'engage') { u.target = null; u.state = resume(u); } if (k === 'ret') u.retHold = false; } break; }
    case 'pt': for (const [id, tx, tz] of c[1] || []) { const u = byId(id); if (!u || !u.alive || u.team !== 0 || u.kind !== 'unit' || u.isTruck) continue;
      u.pat = { x: r1(u.x), z: r1(u.z) }; u.tx = tx; u.tz = tz; u.state = 'patrol'; u.amove = false; u.target = null; u.rto = null; u.buildTarget = null; } break;
    case 'rb': { let n = 0; for (const u of U(c[1])) if (u.kind === 'unit') { const b = homeFor(u, ['hq']) || homeFor(u, ['factory', 'cybfactory', 'airfactory']); if (!b) continue;
      const a = n * 2.4, rr = b.r + 4 + Math.floor(n / 8) * 3; n++; u.pat = null; u.rto = null; u.buildTarget = null; u.target = null;
      u.tx = r1(b.x + Math.sin(a) * rr); u.tz = r1(b.z + Math.cos(a) * rr); u.state = 'move'; u.amove = false; } if (!n) say('Nu ai Cartier General'); break; }
    case 'rr': { let n = 0; for (const u of U(c[1])) if (u.kind === 'unit' && !u.air) { if (goRetreat(u, true)) n++; } if (!n) say('Construiește un Atelier de reparații'); break; }
    case 'rc': { let n = 0; for (const u of U(c[1])) if (u.kind === 'unit') { const b = homeFor(u, ['factory', 'cybfactory', 'airfactory', 'modfab', 'earthfab', 'rockfab', 'hq']); if (b) { sendTo(u, b, 'recycle'); n++; } } if (!n) say('Nu ai fabrică pentru reciclare'); break; }
    case 'pl': { const [, type, x, z, ids] = c; const def = BD[type]; if (!def) break;
      if (!canPlace(type, x, z, 0)) { say('Nu se poate construi aici'); break; }
      if (type === 'lab' && labCount() >= MAX_LABS) { say(`Maxim ${MAX_LABS} laboratoare`); break; }
      if (T.energy < def.cost) { say('Energie insuficientă'); break; }
      T.energy -= def.cost; const wl = wallFor(type, x, z, 0); if (wl) { wl.alive = false; wl.hp = 0; scene.remove(wl.mesh); }
      const b = createBuilding(0, type, wl ? wl.x : x, wl ? wl.z : z, false, wl ? wl.rot : undefined, undefined, pal | 0); for (const u of U(ids)) if (u.isTruck) { u.state = 'build'; u.buildTarget = b; u.target = null; } break; }
    case 'zs': { const z = ZST.find(z => z.team === 0); if (z && isFinite(c[1]) && isFinite(c[2])) { z.gx = clamp(c[1], -EDGE, EDGE); z.gz = clamp(c[2], -EDGE, EDGE); } break; }
    case 'lf': { if (!T.tech.has('lance') || !isFinite(c[1]) || !isFinite(c[2])) break; const o = zenSat(0); if (!o) { say('Ai nevoie de satelitul de pe orbită'); break; } if (o.hold) { say('Satelitul e ocupat cu altă lovitură'); break; }
      if (T.lanceT === undefined || T.lanceT > 0) { say('Satelitul se reîncarcă'); break; } T.lanceT = 60; T.lanceOk = 0; lanceStrike(T, o, clamp(c[1], -EDGE, EDGE), clamp(c[2], -EDGE, EDGE)); break; }
    case 'zf': { const b = byId(c[1]); if (!b || !b.alive || b.team !== 0 || b.type !== 'zenit' || !b.complete || !isFinite(c[2]) || !isFinite(c[3])) break;
      if (!(b.zc >= ZEN.full)) { say('Stația încă strânge energie'); break; } const o = zenSat(0); if (!o) { say('Ai nevoie de satelitul de pe orbită'); break; } if (o.hold) { say('Satelitul e ocupat cu altă lovitură'); break; }
      zenFire(b, clamp(c[2], -EDGE, EDGE), clamp(c[3], -EDGE, EDGE)); o.hold = { x: b.x, y: b.y + 63.6, z: b.z }; say('☄ Condu raza cu mouse-ul sau cu degetul!'); panelSig = ''; break; }
    case 'ra': { const f = byId(c[1]); if (f && f.team === 0) f.rally = { x: c[2], z: c[3] }; break; }
    case 'q': { const f = byId(c[1]); if (!f || !f.alive || f.team !== 0 || !FACT_TYPES.has(f.type)) break; const d = c[2]; if (!validDesign(d) || facFor(d) !== FT(f.type)) break;
      let k = 0; for (let i = 0; i < Math.min(QMAX, c[3] | 0); i++) { const cost = unitStats(d, 0).cost; if (T.energy < cost || f.queue.length >= QMAX) break; T.energy -= cost; f.queue.push({ ch: d.ch, pr: d.pr, wp: d.wp }); k++; }
      if (!k) say('Energie insuficientă sau coadă plină'); panelSig = ''; break; }
    case 'uq': { const f = byId(c[1]); if (!f || f.team !== 0 || !f.queue) break; const i = c[2] | 0; const d = f.queue[i]; if (d) { T.energy += unitStats(d, 0).cost; f.queue.splice(i, 1); if (i === 0) f.prod = 0; panelSig = ''; } break; }
    case 'rs': { let l = byId(c[1]); const r = RS.find(x => x.id === c[2]); if (!r) break;
      if (!l || !l.alive || l.team !== 0 || l.type !== 'lab' || !l.complete || l.res) l = ents.find(e => e.alive && e.team === 0 && e.type === 'lab' && e.complete && !e.res);
      if (!l) { say('Toate laboratoarele sunt ocupate'); break; }
      if (T.tech.has(r.id) || T.researching.has(r.id) || (r.req && !r.req.every(q => T.tech.has(q)))) break;
      if (T.energy >= r.cost) { T.energy -= r.cost; l.res = r; l.resProg = 0; T.researching.add(r.id); panelSig = ''; } else say('Energie insuficientă'); break; }
  }
}
// big "research complete" card with the technology's icon
const techQ = []; let techBusy = false;
function techPopup(id) { techQ.push(id); if (!techBusy) techNext(); }
function techNext() {
  const id = techQ.shift(); const el = $('techPop'); if (id === undefined || !el) { techBusy = false; return; } techBusy = true;
  const r = RS.find(x => x.id === id); el.innerHTML = `<div class="tpi">${RICON[id] || ''}</div><div class="tpt"><small>🔬 Cercetare finalizată</small><b>${r ? r.name : id}</b></div>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); sfx('done');
  setTimeout(() => { el.classList.remove('show'); setTimeout(techNext, 350); }, 2600);
}
function teamToast(msg, snd, x, z) { toast(msg); if (snd) sfx(snd); if (x !== undefined) pings.push({ x, z, t: 2 }); }

// a hardpoint can be built straight into one of your concrete walls: it replaces that wall segment
function wallFor(type, x, z, team, snap) { if (!BD[type] || BD[type].cls !== 'hard') return null;
  let best = null, bd = snap || 0.5; for (const e of ents) if (e.alive && e.kind === 'bld' && e.team === team && e.type === 'pwall' && e.complete) { const d = Math.hypot(e.x - x, e.z - z); if (d < bd) { bd = d; best = e; } } return best; }
function canPlace(type, x, z, team) {
  const def = BD[type]; const r = def.size * 0.55;
  if (Math.abs(x) > EDGE - 4 || Math.abs(z) > EDGE - 4) return false;
  if (type === 'pump' || type === 'generator') { const w = wellAt(x, z); if (!w || w.pump) return false; }
  else for (const w of WELLS) if (Math.hypot(w.x - x, w.z - z) < r + 3) return false;
  const wl = wallFor(type, x, z, team);
  if (wl) { for (const e of ents) if (e.alive && e.kind === 'bld' && e !== wl && e.type !== 'pwall' && Math.hypot(e.x - x, e.z - z) < r + e.r) return false; return true; }
  for (const e of ents) if (e.alive && e.kind === 'bld' && Math.hypot(e.x - x, e.z - z) < r + e.r + 1) return false;
  for (const o of obstNear(x, z)) if (Math.hypot(o.x - x, o.z - z) < r + o.r) return false;
  if (type !== 'pump' && type !== 'generator') { let mn = 1e9, mxh = -1e9; for (const p of [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r]]) { const h = heightAt(x + p[0], z + p[1]); mn = Math.min(mn, h); mxh = Math.max(mxh, h); } if (mxh - mn > 3.2) return false; }
  if (team === 0 && !ents.some(e => e.alive && e.team === 0 && e.kind === 'bld' && Math.hypot(e.x - x, e.z - z) < 50) && type !== 'pump' && type !== 'generator') return false;
  return true;
}

// ================= AI =================
// Every outpost has a factory that builds units of its technology tier, keeps a garrison,
// defends itself and, after a while, sends attack waves toward the player.
const OWR = 15;   // nominal half-size of an enemy outpost compound
// enemy defences: guns mounted on the walls, plus artillery placed inside the compound
const ENEMY_WALL = [['mg', 'mg'], ['mg', 'cannon'], ['cannon', 'rockets'], ['laser', 'rockets']];
const ENEMY_IN = [[], ['d_pit_mortar'], ['d_pit_howitzer', 'd_pit_salvo'], []];
// compound outlines in a local frame where +z faces the player. R = nominal radius, gates = edges with a gate in the middle
const regPoly = (n, R, flat = true) => Array.from({ length: n }, (_, k) => { const a = (flat ? -Math.PI / n : 0) + k * TAU / n; return [Math.sin(a) * R, Math.cos(a) * R]; });
const starPts = (c, s) => { const p = []; for (let k = 0; k < 4; k++) { const b = k * Math.PI / 2; for (const [da, r] of [[-0.31, c], [0.31, c], [Math.PI / 4, s]]) p.push([Math.sin(b + da) * r, Math.cos(b + da) * r]); } return p; };
const arcPts = R => Array.from({ length: 6 }, (_, k) => { const a = (-120 + k * 48) * Math.PI / 180; return [Math.sin(a) * R, Math.cos(a) * R]; });
const FORT_SHAPES = [
  { id: 'square', pts: R => regPoly(4, R * 1.414), gates: [0, 2], cg: [0, 1, 2, 3], cit: 1 },
  { id: 'octagon', pts: R => regPoly(8, R * 1.08), gates: [0, 4], cg: [0, 2, 4, 6], cit: 1 },
  { id: 'hexagon', pts: R => regPoly(6, R * 1.15), gates: [0, 3], cg: [0, 3], cit: 1 },
  { id: 'star', pts: R => starPts(R, R * 1.35), gates: [0, 6], cg: [0, 3, 6, 9], cit: 1 },
  { id: 'diamond', pts: R => regPoly(4, R * 1.3, false), gates: [0, 2] },
  { id: 'pentagon', pts: R => regPoly(5, R * 1.2), gates: [0] },
  { id: 'horseshoe', pts: R => arcPts(R * 1.1), gates: [2], open: true },
];
const fortHash = i => { let h = (SEED * 2654435761 + i * 40503) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return h >>> 0; };
// lays out the wall ring: returns wall segments, gates and corner points (all in world space)
function fortOutline(cx, cz, g0, shape, R, gates) {
  const cs = Math.cos(g0), sn = Math.sin(g0);
  const pts = shape.pts(R).map(([lx, lz]) => [cx + lx * cs + lz * sn, cz - lx * sn + lz * cs]);
  const segs = [], gl = [], ne = shape.open ? pts.length - 1 : pts.length;
  for (let e = 0; e < ne; e++) {
    const [ax, az] = pts[e], [bx, bz] = pts[(e + 1) % pts.length]; const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
    let g = Math.atan2(-dz, dx); const mx = (ax + bx) / 2, mz = (az + bz) / 2; if (Math.sin(g) * (mx - cx) + Math.cos(g) * (mz - cz) < 0) g += Math.PI;   // face outwards
    const run = (from, dir, len) => { if (len < 1.5) return; const n = Math.max(1, Math.ceil((len - 0.4) / 5.4)), st = n > 1 ? (len - 5.8) / (n - 1) : 0;
      for (let k = 0; k < n; k++) { const t = from + dir * (Math.min(2.9, len / 2) + k * st); segs.push({ x: ax + dx * t, z: az + dz * t, g }); } };
    if (gates.includes(e)) { run(L / 2 - 4.5, -1, L / 2 - 4.5); run(L / 2 + 4.5, 1, L / 2 - 4.5); gl.push({ x: mx, z: mz, g }); }
    else run(0, 1, L);
  }
  return { segs, gates: gl, corners: pts };
}
// picks n wall segments spread evenly around the ring, starting from the side facing the player
function pickSegs(segs, cx, cz, g0, n) {
  const ang = s => { let a = Math.atan2(s.x - cx, s.z - cz) - g0; while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const left = segs.map(s => ({ s, a: ang(s) })), out = [];
  for (let i = 0; i < n && left.length; i++) { const tg = (i % 2 ? 1 : -1) * (Math.floor(i / 2) * 2 + 1) * Math.PI / Math.max(2, n); let bi = 0, bd = 1e9;
    left.forEach((c, j) => { const d = Math.abs(angDiff(c.a, tg)); if (d < bd) { bd = d; bi = j; } }); out.push(left.splice(bi, 1)[0].s); }
  return out;
}
const spick = a => a[(SR() * a.length) | 0];
function tierDesign(t) { const T = TIERS[t]; return { ch: spick(T.ch), pr: spick(T.pr), wp: spick(T.wp) }; }
const AI = { tick: 0 };
const CAP_E = Math.round(95 * Math.min(SC, 1.6));
function aiTick() {
  const t = S.time; const dm = [1.4, 1, 0.75][S.diff];
  const enemyUnits = ents.filter(e => e.alive && e.team === 1 && e.kind === 'unit');
  const playerUnits = ents.filter(e => e.alive && e.team === 0);
  for (const o of OUTPOSTS) {
    if (!o.alive) continue;
    const f = o.factories.find(x => x.alive);
    if (!f && !o.citadel && !o.towers.some(x => x.alive)) { o.alive = false; if (!S.over) teamToast(`🏴 ${TIERS[o.tier].name} cucerit!`, 'done'); continue; }
    const garrison = enemyUnits.filter(u => u.post === o);
    const home = garrison.filter(u => u.state === 'idle' && Math.hypot(u.x - o.x, u.z - o.z) < 30);
    // production
    o.prodT -= 1;
    if (f && o.prodT <= 0 && enemyUnits.length < CAP_E) {
      o.prodT = (28 + o.tier * 7) * dm;
      const fxv = Math.sin(f.rot), fz = Math.cos(f.rot);
      const u = createUnit(1, tierDesign(o.tier), f.x + fxv * (f.r + 1.6), f.z + fz * (f.r + 1.6), o.tier); u.post = o; u.heading = f.rot;
      u.state = 'move'; u.tx = o.x + srand(-9, 9); u.tz = o.z + srand(-9, 9);
    }
    // defence: player units near the outpost
    const threat = playerUnits.find(e => Math.hypot(e.x - o.x, e.z - o.z) < (o.citadel ? 48 : 34));
    if (threat) {
      for (const u of garrison) if (u.state === 'idle' || u.state === 'move') { u.state = 'amove'; u.amove = true; u.tx = threat.x; u.tz = threat.z; u.defending = true; }
      if (o.citadel) for (const u of enemyUnits) if (u.post && u.post.tier === 2 && u.state === 'idle') { u.state = 'amove'; u.amove = true; u.tx = threat.x; u.tz = threat.z; u.defending = true; }
    }
    // attack waves (outer outposts attack first; the citadel only defends until late)
    if (t >= o.nextWave && home.length > TIERS[o.tier].garrison) {
      const extra = home.slice(TIERS[o.tier].garrison);
      for (const k of KNOWN) if (!k.alive) KNOWN.delete(k);
      const targets = [...KNOWN];
      if (targets.length && extra.length >= 2) {
        const tg = targets.reduce((a, b) => Math.hypot(a.x - o.x, a.z - o.z) < Math.hypot(b.x - o.x, b.z - o.z) ? a : b);
        for (const u of extra) { u.state = 'amove'; u.amove = true; u.tx = tg.x + srand(-6, 6); u.tz = tg.z + srand(-6, 6); u.post = null; u.defending = false; }
        toast(`⚠ Val de atac din ${TIERS[o.tier].name}!`); pings.push({ x: o.x, z: o.z, t: 2 });
      } else if (extra.length >= 2) {   // the base has not been found yet: a small patrol searches the land, then returns home
        const sx = clamp(o.x + srand(-90, 90) * SC, -EDGE + 10, EDGE - 10), sz = clamp(o.z + srand(-20, 90) * SC, -EDGE + 10, EDGE - 10);
        for (const u of extra.slice(0, 2)) { u.state = 'amove'; u.amove = true; u.tx = sx + srand(-5, 5); u.tz = sz + srand(-5, 5); u.defending = false; }
      }
      o.nextWave = t + srand(90, 140) * dm;
    }
  }
}
// decorative (non-entity) fortifications around every enemy base
function fortDecor(o) {
  const B = new Builder(); const T = TEAMC[1];
  const gy = (x, z) => heightAt(x, z);
  const flag = (x, z, h) => { const y = gy(x, z); B.add(G.cyl6, 0.08, h, 0.08, x, y + h / 2, z, 0x333333); B.box(0.05, 0.9, 1.5, x, y + h - 0.5, z + 0.75, T.acc); B.box(0.06, 0.3, 1.5, x, y + h - 0.85, z + 0.75, 0x1c1c1c); };
  const pillar = (x, z, k) => { const y = gy(x, z); B.add(G.cyl10, 1.25 * k, 4.6 * k, 1.25 * k, x, y + 2.1 * k, z, 0x8a857b); B.add(G.cyl10, 1.45 * k, 0.35 * k, 1.45 * k, x, y + 4.5 * k, z, 0x7a756b); B.add(G.cyl10, 1.27 * k, 0.06, 1.27 * k, x, y + 3.6 * k, z, 0x141414); };
  for (const [x, z] of o.corners) pillar(x, z, o.citadel ? 1.25 : 1);   // round concrete pillars where the wall turns
  if (o.open) for (const [x, z] of [o.corners[0], o.corners[o.corners.length - 1]]) { const y = gy(x, z); B.add(G.cyl10, 1.7, 0.4, 1.7, x, y + 0.15, z, 0x6c675e); }
  if (o.citadel) {
    for (const gt of o.gates) {
      const g = gt.g, nx = Math.sin(g), nz = Math.cos(g), tx = Math.cos(g), tz = -Math.sin(g);
      for (const side of [-1, 1]) { // round concrete gate towers either side of the gate, with a gun cupola on top
        const x = gt.x + tx * side * 4.6, z = gt.z + tz * side * 4.6, y = gy(x, z);
        B.add(G.cyl16, 2.0, 0.5, 2.0, x, y + 0.1, z, 0x6c675e); B.add(G.cyl16, 1.75, 5.4, 1.75, x, y + 2.6, z, 0x8a857b); B.add(G.cyl16, 2.0, 0.4, 2.0, x, y + 5.3, z, 0x7a756b);
        B.add(G.cyl16, 1.77, 0.22, 1.77, x, y + 3.8, z, 0x141414); B.add(G.cyl16, 1.78, 0.06, 1.78, x, y + 4.6, z, TEAMC[1].acc);
        B.add(G.dome, 1.0, 0.7, 1.0, x, y + 5.5, z, 0x3c3e3a); B.add(G.cyl10, 0.08, 1.4, 0.08, x + nx * 1.1, y + 5.8, z + nz * 1.1, 0x262624, 0, g + Math.PI / 2, Math.PI / 2);
      }
      const x = gt.x, z = gt.z, y = gy(x, z); // steel gate frame with hazard stripes
      B.box(6.4, 0.7, 1.2, x, y + 4.6, z, 0x3c3e3a, 0, g, 0);
      for (let k = 0; k < 9; k++) { const o2 = -2.8 + k * 0.7; B.box(0.5, 0.35, 0.1, x + tx * o2 + nx * 0.62, y + 4.6, z + tz * o2 + nz * 0.62, k % 2 ? 0x1c1c1c : 0xe8c02a, 0, g, 0.5); }
      for (let k = 0; k < 6; k++) { const r = 6 + k * 1.2; const xx = x + nx * r, zz = z + nz * r; B.box(4, 0.08, 1, xx, gy(xx, zz) + 0.05, zz, 0x4a453e, 0, g + Math.PI / 2, 0); } // road
      for (let t = -20; t <= 20; t += 3) { if (Math.abs(t) < 6) continue; const xx = x + nx * 4.5 + tx * t, zz = z + nz * 4.5 + tz * t; czech(B, xx, gy(xx, zz), zz, g); } // anti-tank hedgehogs
    }
  } else {
    const ang = Math.atan2(PLAYER.x - o.x, PLAYER.z - o.z), g0 = o.g0 || 0;
    o.gates.forEach((gt, gi) => { const gs = gt.g, nx = Math.sin(gs), nz = Math.cos(gs), tx = Math.cos(gs), tz = -Math.sin(gs);
      const x = gt.x, z = gt.z, y = gy(x, z); // steel gate frame with hazard stripes
      B.box(5.6, 0.6, 1.0, x, y + 3.6, z, 0x3c3e3a, 0, gs, 0); for (const sd of [-1, 1]) B.box(0.5, 3.6, 0.8, x + tx * sd * 2.6, y + 1.8, z + tz * sd * 2.6, 0x3c3e3a, 0, gs, 0);
      for (let k = 0; k < 7; k++) { const o2 = -2.4 + k * 0.8; B.box(0.55, 0.3, 0.1, x + tx * o2 + nx * 0.52, y + 3.6, z + tz * o2 + nz * 0.52, k % 2 ? 0x1c1c1c : 0xe8c02a, 0, gs, 0.5); }
      for (let k = 0; k < 4; k++) { const r = 2 + k * 1.2; const xx = x + nx * r, zz = z + nz * r; B.box(3.6, 0.08, 1, xx, gy(xx, zz) + 0.05, zz, 0x4a453e, 0, gs + Math.PI / 2, 0); } // road
      if (gi === 0) for (let t = -14; t <= 14; t += 2.6) { if (Math.abs(t) < 4.5) continue; const r = 4 + (Math.round(t) % 2 ? 1.2 : 0); const xx = x + nx * r + tx * t, zz = z + nz * r + tz * t; czech(B, xx, gy(xx, zz), zz, gs); } // hedgehogs in front of the main gate
    });
    // round watchtower with a searchlight, inside at the back
    const wa = g0 + Math.PI * 0.8; const wx = o.x + Math.sin(wa) * 9, wz = o.z + Math.cos(wa) * 9, wy = gy(wx, wz);
    B.add(G.cyl16, 1.5, 0.4, 1.5, wx, wy + 0.1, wz, 0x6c675e); B.add(G.cyl16, 1.1, 6.0, 1.3, wx, wy + 3.1, wz, 0x8a857b); B.add(G.cyl16, 1.7, 0.35, 1.7, wx, wy + 6.2, wz, 0x7a756b);
    B.add(G.cyl16, 1.12, 0.18, 1.12, wx, wy + 5.0, wz, 0x141414);
    B.add(G.cyl16, 0.9, 0.7, 0.9, wx, wy + 6.75, wz, 0x3c3e3a); B.cyl(0.3, 0.4, wx + Math.sin(ang) * 0.7, wy + 6.9, wz + Math.cos(ang) * 0.7, 0xfff4c0, Math.PI / 2, ang, 0);
    flag(o.x + Math.sin(ang + 0.5) * 7, o.z + Math.cos(ang + 0.5) * 7, 7 + o.tier);
    if (o.tier >= 1) for (let k = 0; k < 4; k++) { const a = ang + Math.PI + (k - 1.5) * 0.7; const x = o.x + Math.sin(a) * 6, z = o.z + Math.cos(a) * 6; B.box(2.5, 1.6, 2, x, gy(x, z) + 0.6, z, 0x6a645a, 0, a, 0); B.box(2.6, 0.25, 2.1, x, gy(x, z) + 1.5, z, T.dark, 0, a, 0); } // crates/bunkers
  }
  B.uvScale = 0.6; const m = new THREE.Mesh(B.build(), matVC); m.castShadow = true; m.receiveShadow = true; scene.add(m);
}
function czech(B, x, y, z, a) { for (let k = 0; k < 3; k++) B.box(0.18, 0.18, 2, x, y + 0.6, z, 0x3a3631, k === 0 ? 0.6 : (k === 1 ? -0.6 : 0), a + k * 1.05, k === 2 ? 0.6 : 0); }
function setupEnemy() {
  const dm = [1.4, 1, 0.75][S.diff];
  for (const o of OUTPOSTS) {
    o.alive = true; o.factories = []; o.towers = [];
    const T = TIERS[o.tier]; const ang = Math.atan2(PLAYER.x - o.x, PLAYER.z - o.z);
    o.nextWave = (o.citadel ? 900 : [240, 360, 520][o.tier]) * dm + srand(0, 60);
    o.prodT = srand(5, 25);
    if (o.citadel) {
      createBuilding(1, 'citadel', 0, 0, true, 0, 3);
      for (const [fx2, fz2, r] of [[0, 14, 0], [0, -14, Math.PI]]) o.factories.push(createBuilding(1, 'factory', fx2, fz2, true, r, 3));
      createBuilding(1, 'lab', 13, 0, true, -Math.PI / 2, 3); createBuilding(1, 'hq', -13, 0, true, Math.PI / 2, 3);
      // perimeter wall: its outline changes from game to game, guns are mounted on the wall itself
      const cands = FORT_SHAPES.filter(f => f.cit); const shape = cands[fortHash(99) % cands.length]; o.shape = shape.id;
      const L = fortOutline(0, 0, 0, shape, 25, shape.cg || shape.gates); o.gates = L.gates; o.corners = L.corners; o.open = !!shape.open;
      const guns = new Set(pickSegs(L.segs, 0, 0, 0, T.towers)); let gi = 0;
      for (const sg of L.segs) { if (guns.has(sg)) o.towers.push(createBuilding(1, gi++ % 2 ? 'd_wgun_rockets' : 'd_wgun_laser', sg.x, sg.z, true, sg.g, 3)); else createBuilding(1, 'wall', sg.x, sg.z, true, sg.g, 3); }
      for (const a of [Math.PI / 4, -Math.PI / 4]) o.towers.push(createBuilding(1, 'd_fort_laser', Math.sin(a) * 42, Math.cos(a) * 42, true, a, 3));
      for (const gt of o.gates) o.towers.push(createBuilding(1, 'd_bunker_laser', gt.x + Math.sin(gt.g) * 6, gt.z + Math.cos(gt.g) * 6, true, gt.g, 3));   // a bunker guarding each gate
      for (const w of WELLS) if (Math.hypot(w.x, w.z) < 20) createBuilding(1, 'generator', w.x, w.z, true, null, 3);
    } else {
      const g0 = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2); o.g0 = g0;
      o.factories.push(createBuilding(1, 'factory', o.x, o.z, true, g0, o.tier));
      // compound wall: every outpost gets its own outline (square, octagon, star fort, horseshoe…), with guns mounted on the wall
      const shape = FORT_SHAPES[fortHash(OUTPOSTS.indexOf(o)) % FORT_SHAPES.length]; o.shape = shape.id;
      const L = fortOutline(o.x, o.z, g0, shape, OWR, shape.gates); o.gates = L.gates; o.corners = L.corners; o.open = !!shape.open;
      const wg = ENEMY_WALL[o.tier], ins = ENEMY_IN[o.tier], nw = Math.max(wg.length, T.towers - ins.length);
      const guns = new Set(pickSegs(L.segs, o.x, o.z, g0, nw)); let gi = 0;
      for (const sg of L.segs) { if (guns.has(sg)) o.towers.push(createBuilding(1, 'd_wgun_' + wg[gi++ % wg.length], sg.x, sg.z, true, sg.g, o.tier)); else createBuilding(1, 'wall', sg.x, sg.z, true, sg.g, o.tier); }
      ins.forEach((k, i) => { const a = g0 + (i ? -1 : 1) * Math.PI * 0.56; o.towers.push(createBuilding(1, k, o.x + Math.sin(a) * 9.5, o.z + Math.cos(a) * 9.5, true, a, o.tier)); });   // artillery inside, on the flanks
      const w = WELLS.find(w => Math.hypot(w.x - o.x, w.z - o.z) < 14); if (w) createBuilding(1, 'generator', w.x, w.z, true, null, o.tier);
    }
    fortDecor(o);
    for (let i = 0; i < Math.max(2, Math.round(T.garrison * MC.gar)); i++) { const a = srand(0, TAU), r = srand(5, o.citadel ? 18 : 10); const u = createUnit(1, tierDesign(o.tier), o.x + Math.sin(a) * r, o.z + Math.cos(a) * r, o.tier); u.post = o; }
  }
}
// ================= CAMERA / INPUT =================
const cam = { x: PLAYER.x, z: PLAYER.z - 8, dist: 46, yaw: 0, ty: 0, tilt: 0 };
function updateCamera(dt) {
  cam.dist = clamp(cam.dist, 14, 120); cam.x = clamp(cam.x, -EDGE, EDGE); cam.z = clamp(cam.z, -EDGE, EDGE);
  const pitch = clamp(lerp(0.55, 1.05, Math.pow((cam.dist - 14) / 106, 0.7)) + cam.tilt, 0.22, 1.45);
  cam.ty = lerp(cam.ty, Math.max(0, heightAt(cam.x, cam.z)), Math.min(1, dt * 5));
  const cp = Math.cos(pitch) * cam.dist; let sx = 0, sy = 0; if (shake > 0) { sx = rand(-1, 1) * shake; sy = rand(-1, 1) * shake; shake = Math.max(0, shake - dt * 1.5); }
  camera.position.set(cam.x + Math.sin(cam.yaw) * cp + sx, cam.ty + Math.sin(pitch) * cam.dist + sy, cam.z + Math.cos(cam.yaw) * cp);
  { const gh = heightAt(camera.position.x, camera.position.z) + 4; if (camera.position.y < gh) camera.position.y = gh; }
  camera.lookAt(cam.x, cam.ty, cam.z);
  scene.fog.near = cam.dist * 1.1 + 20; scene.fog.far = cam.dist * 2.6 + 90;
  { const w = biomeW(cam.x, cam.z); const c = scene.fog.color; const tr = 0.62 * w.green + 0.86 * w.sand + 0.80 * w.snow + 0.66 * w.mtn, tg = 0.70 * w.green + 0.74 * w.sand + 0.84 * w.snow + 0.64 * w.mtn, tb = 0.62 * w.green + 0.56 * w.sand + 0.90 * w.snow + 0.62 * w.mtn; const k = Math.min(1, dt * 1.5) || 1; tmpC.setRGB(tr, tg, tb, THREE.SRGBColorSpace); c.lerp(tmpC, k); scene.background.copy(c); skyMat.uniforms.horizon.value.copy(c).lerp(C(0xffffff), 0.15); skyMat.uniforms.time.value = S.time; sky.position.copy(camera.position);
    if (S.running && !S.paused && w.snow > 0.45) for (let i = 0; i < 3; i++) if (Math.random() < w.snow) fx('snow', cam.x + rand(-40, 40), cam.ty + rand(15, 30), cam.z + rand(-40, 40), 1); }
  sun.position.set(cam.x - 40, 90, cam.z + 30); sun.target.position.set(cam.x, 0, cam.z);
  const sr = clamp(cam.dist * 0.9, 30, 80); sc.left = -sr; sc.right = sr; sc.top = sr; sc.bottom = -sr; sc.updateProjectionMatrix();
}
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
function screenToGround(sx, sy) {
  ndc.set(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); const o = ray.ray.origin, d = ray.ray.direction;
  let t = 0, prev = 0;
  for (let i = 0; i < 600; i++) { t += 0.6; const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (y < heightAt(x, z)) { let a = prev, b = t; for (let k = 0; k < 10; k++) { const m = (a + b) / 2; if (o.y + d.y * m < heightAt(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } const m = (a + b) / 2; return { x: o.x + d.x * m, z: o.z + d.z * m }; } prev = t; }
  return null;
}
const _v = new THREE.Vector3();
function toScreen(x, y, z) { _v.set(x, y, z).project(camera); return { x: (_v.x + 1) / 2 * innerWidth, y: (1 - _v.y) / 2 * innerHeight, z: _v.z }; }
function pickEntity(sx, sy) {
  let best = null, bs = 1e9; const ppu = innerHeight / (2 * Math.tan(camera.fov * Math.PI / 360));
  for (const e of ents) {
    if (!e.alive) continue; const p = toScreen(e.x, e.y + e.h * 0.45, e.z); if (p.z > 1) continue;
    const dc = camera.position.distanceTo(_v.set(e.x, e.y, e.z)); const rad = Math.max(e.kind === 'unit' ? 30 : 24, e.r * ppu / dc * 1.15);
    const d = Math.hypot(p.x - sx, p.y - sy); if (d < rad) { const s = d / rad + (e.kind === 'bld' ? 0.35 : 0); if (s < bs) { bs = s; best = e; } }
  }
  return best;
}

let unitGroups = [];
const unitIcon = d => d.wp === 'truck' ? UIC.truck : d.pr === 'legs' && RICON.cyborg ? RICON.cyborg.replace('class="ric"', 'class="ui"') : d.pr === 'rotor' && RICON.drone ? RICON.drone.replace('class="ric"', 'class="ui"') : RICON[d.wp] ? RICON[d.wp].replace('class="ric"', 'class="ui"') : UIC.tank;
let sel = [], panelSig = '', placing = null, boxMode = false, amoveNext = false, patrolNext = false, ordOpen = false;
function setSel(arr) { if (aiming && !arr.includes(aiming)) setAim(null); for (const e of sel) e.selected = false; sel = arr.filter(e => e && e.alive); for (const e of sel) e.selected = true; amoveNext = false; patrolNext = false; panelSig = ''; }

const ptrs = new Map(); let gesture = null, lpTimer = null, lastTap = { t: 0, e: null };
const DESK = !!window.IFDesktop;   // desktop: the ghost follows the mouse, left click builds at once, right click cancels
canvas.addEventListener('pointermove', e => { if (DESK && placing && !gesture && e.pointerType === 'mouse' && S.running && !S.paused) { const g = screenToGround(e.clientX, e.clientY); if (g) movePlacing(g.x, g.z); } });
canvas.addEventListener('pointermove', e => { if (aiming && e.pointerType === 'mouse' && S.running && !S.paused) { const g = screenToGround(e.clientX, e.clientY); if (g) moveAim(g.x, g.z); } else if (e.pointerType === 'mouse' && S.running && !S.paused && zSteer()) { const g = screenToGround(e.clientX, e.clientY); if (g) steerTo(g.x, g.z); } });
canvas.addEventListener('contextmenu', e => { e.preventDefault(); if (DESK && placing) { cancelPlacing(); sfx('click'); } });
canvas.addEventListener('pointerdown', e => {
  if (!S.running || S.paused) return; if (DESK && placing && e.button === 2) return; canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) {
    gesture = { type: boxMode ? 'boxwait' : 'tap', sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY };
    if (DESK && e.pointerType === 'mouse') { gesture.mouse = e.button === 0 ? 'L' : e.button === 2 ? 'R' : 'M'; return; }   // desktop: left drag = box select, right drag = orbit, middle drag = pan
    clearTimeout(lpTimer); lpTimer = setTimeout(() => { if (gesture && gesture.type === 'tap') { gesture.type = 'box'; if (navigator.vibrate) navigator.vibrate(25); } }, 420);
  } else if (ptrs.size === 2) {
    clearTimeout(lpTimer); const [a, b] = [...ptrs.values()];
    gesture = { type: 'two', d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
});
canvas.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p || !gesture) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (gesture.type === 'two' && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    cam.dist *= gesture.d / Math.max(10, d); cam.yaw -= angDiff(gesture.a, ang); panBy(mx - gesture.mx, my - gesture.my);
    gesture.d = d; gesture.a = ang; gesture.mx = mx; gesture.my = my; return;
  }
  gesture.x = e.clientX; gesture.y = e.clientY;
  const moved = Math.hypot(e.clientX - gesture.sx, e.clientY - gesture.sy);
  if (gesture.type === 'tap' && moved > (gesture.mouse ? 6 : 10)) { gesture.type = gesture.mouse === 'L' ? 'box' : gesture.mouse === 'R' ? 'orbit' : 'pan'; clearTimeout(lpTimer); }
  if (gesture.type === 'boxwait' && moved > 10) gesture.type = 'box';
  if (gesture.type === 'pan') panBy(dx, dy);
  // right mouse drag orbits the camera around the selection (or the view centre): sideways turns, up/down tilts
  if (gesture.type === 'orbit') { const da = -dx * 0.006; cam.yaw += da; cam.tilt = clamp(cam.tilt + dy * 0.004, -0.6, 0.6);
    const ss = sel.filter(e => e.alive); if (ss.length) { let px = 0, pz = 0; for (const e of ss) { px += e.x; pz += e.z; } px /= ss.length; pz /= ss.length;
      const vx = cam.x - px, vz = cam.z - pz, c = Math.cos(da), sn = Math.sin(da); cam.x = px + vx * c + vz * sn; cam.z = pz - vx * sn + vz * c; } }
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId); clearTimeout(lpTimer);
  if (!gesture) return;
  if (ptrs.size === 0) {
    if (aiming && gesture.type === 'tap' && gesture.mouse === 'R') { setAim(null); sfx('click'); }
    else if (gesture.type === 'tap' && gesture.mouse === 'R') { if (sel.length) { setSel([]); sfx('click'); } }   // desktop: a short right click deselects
    else if (gesture.type === 'tap' || gesture.type === 'boxwait') handleTap(gesture.sx, gesture.sy);
    else if (gesture.type === 'box') boxSelect(gesture.sx, gesture.sy, gesture.x, gesture.y);
    gesture = null;
  } else gesture = { type: 'none' };
}
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist *= e.deltaY > 0 ? 1.1 : 0.9; }, { passive: false });
addEventListener('keydown', e => { if (e.key === 'q') cam.yaw += 0.1; if (e.key === 'e') cam.yaw -= 0.1; });
const KEYS = new Set();   // desktop: WASD / arrows pan the camera
addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; KEYS.add(e.key.toLowerCase()); if (e.key === 'Escape' && DESK && placing) cancelPlacing(); if (e.key === 'Escape' && aiming) setAim(null); });
addEventListener('keyup', e => KEYS.delete(e.key.toLowerCase())); addEventListener('blur', () => KEYS.clear());
function keyPan(dt) { if (!KEYS.size || !S.running || S.paused) return; let x = 0, y = 0;
  if (KEYS.has('a') || KEYS.has('arrowleft')) x += 1; if (KEYS.has('d') || KEYS.has('arrowright')) x -= 1; if (KEYS.has('w') || KEYS.has('arrowup')) y += 1; if (KEYS.has('s') || KEYS.has('arrowdown')) y -= 1;
  if (x || y) panBy(x * 900 * dt, y * 900 * dt); }
function panBy(dx, dy) {
  const wpp = 2 * cam.dist * Math.tan(camera.fov * Math.PI / 360) / innerHeight * 1.15;
  const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw), fwx = -Math.sin(cam.yaw), fwz = -Math.cos(cam.yaw);
  cam.x -= rx * dx * wpp; cam.z -= rz * dx * wpp; cam.x += fwx * dy * wpp * 1.3; cam.z += fwz * dy * wpp * 1.3;
}
function boxSelect(x1, y1, x2, y2) {
  const minx = Math.min(x1, x2), maxx = Math.max(x1, x2), miny = Math.min(y1, y2), maxy = Math.max(y1, y2);
  const us = ents.filter(e => { if (!e.alive || e.team !== 0 || e.kind !== 'unit') return false; const p = toScreen(e.x, e.y + 0.8, e.z); return p.x >= minx && p.x <= maxx && p.y >= miny && p.y <= maxy && p.z < 1; });
  if (us.length) { setSel(us); sfx('click'); }
  if (boxMode) { boxMode = false; $('bBox').classList.remove('on'); }
}
function handleTap(sx, sy) {
  if (aiming) { const h = pickEntity(sx, sy), g = h && h.team === 1 ? h : screenToGround(sx, sy); if (g) { const b = aiming; setAim(null); doCmd(b.lance ? ['lf', r1(g.x), r1(g.z)] : ['zf', b.id, r1(g.x), r1(g.z)]); marker(g.x, g.z, 0x45d0ff); sfx('ack'); } return; }
  if (placing) { const g = screenToGround(sx, sy); if (g) { movePlacing(g.x, g.z); if (DESK) { if (placing.valid) confirmPlacing(); else sfx('click'); } } return; }
  if (zSteer() && !(gesture && gesture.mouse)) { const g = screenToGround(sx, sy); if (g) { steerTo(g.x, g.z); marker(g.x, g.z, 0x45d0ff); return; } }   // touch: tap where the beam should go
  const hit = pickEntity(sx, sy); const g = screenToGround(sx, sy);
  const units = sel.filter(e => e.kind === 'unit' && e.team === 0); const trucks = units.filter(u => u.isTruck);
  if (hit) {
    if (hit.team === 1) { if (units.some(u => !u.isTruck)) orderAttack(units, hit); else { setSel([hit]); sfx('click'); } return; }
    if (trucks.length && hit.kind === 'bld' && (!hit.complete || hit.hp < hit.maxHp)) { orderBuild(trucks, hit); marker(hit.x, hit.z, 0xffd040); return; }
    const now = performance.now();
    if (hit.kind === 'unit' && lastTap.e === hit && now - lastTap.t < 400) {
      const key = designName(hit.d); setSel(ents.filter(e => e.alive && e.team === 0 && e.kind === 'unit' && designName(e.d) === key && toScreen(e.x, e.y, e.z).z < 1 && Math.hypot(e.x - cam.x, e.z - cam.z) < cam.dist * 1.5));
    } else setSel([hit]);
    lastTap = { t: now, e: hit }; sfx('click'); return;
  }
  if (!g) return;
  if (trucks.length) { const w = WELLS.find(w => !w.pump && Math.hypot(w.x - g.x, w.z - g.z) < 4); if (w && TEAMS[0].energy >= BD.generator.cost) { doCmd(['pl', 'generator', w.x, w.z, trucks.map(u => u.id)]); sfx('ack'); marker(w.x, w.z, 0xffd040); return; } }
  if (units.length && patrolNext) { const army = units.filter(u => !u.isTruck); if (army.length) { doCmd(['pt', formation(army, g.x, g.z)]); marker(g.x, g.z, 0x60b0ff); sfx('ack'); } patrolNext = false; panelSig = ''; return; }
  if (units.length) { orderMove(units, g.x, g.z, amoveNext); amoveNext = false; panelSig = ''; return; }
  const f = sel.length === 1 && sel[0].kind === 'bld' && sel[0].team === 0 && FACT_TYPES.has(sel[0].type) ? sel[0] : null;
  if (f) { doCmd(['ra', f.id, r1(g.x), r1(g.z)]); marker(g.x, g.z, 0x60c0ff); toast('📍 Punct de adunare setat'); return; }
  if (sel.length) setSel([]);
}

// placement
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x60ff60, transparent: true, opacity: 0.45, depthWrite: false });
function startPlacing(type) {
  const trucks = sel.filter(e => e.isTruck); if (!trucks.length) return;
  const m = new THREE.Mesh(bldGeo(type, 0).geo, ghostMat); scene.add(m);
  placing = { type, x: cam.x, z: cam.z, ghost: m, trucks, valid: false };
  if (type === 'pump' || type === 'generator') { let best = null, bd = 1e9; for (const w of WELLS) { if (w.pump) continue; const d = Math.hypot(w.x - trucks[0].x, w.z - trucks[0].z); if (d < bd) { bd = d; best = w; } } if (best) { movePlacing(best.x, best.z); cam.x = best.x; cam.z = best.z; } }
  else movePlacing(cam.x, cam.z);
  panelSig = '';
}
function movePlacing(x, z) {
  const p = placing; if (p.type === 'pump' || p.type === 'generator') { const w = WELLS.find(w => Math.hypot(w.x - x, w.z - z) < 6); if (w) { x = w.x; z = w.z; } }
  const wl = wallFor(p.type, x, z, 0, 4); if (wl) { x = wl.x; z = wl.z; }
  p.x = x; p.z = z; p.valid = canPlace(p.type, x, z, 0);
  p.ghost.position.set(x, (p.type === 'pump' || p.type === 'generator') ? heightAt(x, z) : bldY(x, z, BD[p.type].size), z); p.ghost.rotation.y = wl ? wl.rot : Math.round(Math.atan2(-x, -z) / (Math.PI / 2)) * (Math.PI / 2);
  ghostMat.color.setHex(p.valid ? 0x60ff60 : 0xff4040); panelSig = '';
}
function confirmPlacing() {
  const p = placing; if (!p || !p.valid) return; const def = BD[p.type];
  if (TEAMS[0].energy < def.cost) { toast('Energie insuficientă'); return; }
  doCmd(['pl', p.type, p.x, p.z, p.trucks.filter(t => t.alive).map(u => u.id)]); sfx('ack');
  cancelPlacing();
}
function cancelPlacing() { if (!placing) return; scene.remove(placing.ghost); placing = null; panelSig = ''; }

// ================= UI =================
const panel = $('panel'); let panelMini = false;
let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); toastT = 2.6; }
function fmtTime(s) { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function computeSig() {
  const T = TEAMS[0]; let s = (placing ? 'P' + placing.type + placing.valid : '') + '|' + sel.map(e => e.id).join(',') + '|' + T.tech.size + '|' + amoveNext + patrolNext + ordOpen + '|' + labCount() + '|' + billSig + '|' + sel.map(e => e.kind === 'unit' ? '' + e.fire + e.mvo + e.ret : '').join('');
  for (const e of sel) if (e.kind === 'bld') s += `|${e.complete}|${e.queue.length}|${e.res ? e.res.id : ''}|${[...T.researching].join()}`;
  if (sel[0] && sel[0].type === 'zenit') s += '|Z' + (sel[0].zc >= ZEN.full) + !!aiming + !!zenSat(0) + ZST.length;
  if (sel[0] && sel[0].type === 'lab') s += '|L' + ents.filter(e => e.alive && e.team === 0 && e.type === 'lab').map(e => e.id + (e.complete ? 'c' : '') + (e.res ? e.res.id : '') + (e.lastRes || '')).join(',');
  const costs = [35, 50, 65, 75, 100, 120, 130, 140, 150, 160, 180, 200, 220, 250, 300]; s += '|' + costs.map(c => T.energy >= c ? 1 : 0).join('');
  return s;
}
let buildTab = 'base', defCls = 'tower', labBr = 0;
function buildMenu(T) {
  let h = `<div class="tabs"><button data-act="btab" data-v="base" class="${buildTab === 'base' ? 'on' : ''}">${UIC.factory}Bază</button><button data-act="btab" data-v="def" class="${buildTab === 'def' ? 'on' : ''}">${UIC.tower}Apărare</button></div>`;
  if (buildTab === 'base') {
    h += `<div class="grid">${bdBtn('generator')}${bdBtn('factory')}${bdBtn('lab')}${['repairbay', 'radartower', 'cybfactory', 'airfactory', 'vpad', 'silo', 'launchpad', 'zenit', 'aatower', 'rwall', 'jammer', 'mine', 'minefield', 'gate', 'domeart', 'cybunker', 'twintower', 'biggen', 'depot', 'modfab', 'earthfab', 'rockfab', 'hangar', 'hospital'].filter(k => !BD[k].req || T.tech.has(BD[k].req)).map(bdBtn).join('')}${ents.some(e => e.alive && e.team === 0 && e.type === 'hq') ? '' : bdBtn('hq')}</div>`;
  } else {
    const cls = Object.keys(DCLASS).filter(c => !DCLASS[c].req || T.tech.has(DCLASS[c].req)); if (!cls.includes(defCls)) defCls = 'tower';
    h += `<div class="chips">${cls.map(c => `<button data-act="dcls" data-v="${c}" class="${defCls === c ? 'on' : ''}">${DCLASS[c].name}</button>`).join('')}</div>`;
    const ws = DCLASS[defCls].wps.filter(w => { const n = WP[w].needs || w; return n === 'mg' || T.tech.has(n); });
    h += `<div class="grid">${defCls === 'tower' ? bdBtn('tower') : ''}${ws.filter(w => !(defCls === 'tower' && (w === 'mg' || w === 'cannon'))).map(w => bdBtn('d_' + defCls + '_' + w)).join('')}${T.tech.has('traps') ? bdBtn('ptrap') + bdBtn('pwall') : ''}</div>`;
    if (!ws.length) h += `<div class="hint">Cercetează mai întâi o armă potrivită (ex.: Mortier pentru amplasamente).</div>`;
  }
  return h;
}
const MAX_LABS = 5; const labCount = () => ents.filter(e => e.alive && e.team === 0 && e.type === 'lab').length;
function bdBtn(type) { const d = BD[type]; const lim = type === 'lab' ? labCount() : -1; const full = lim >= MAX_LABS;
  return `<button data-act="build" data-v="${type}" ${TEAMS[0].energy < d.cost || full ? 'disabled' : ''}>${BIC(type)}<span class="bn">${d.short || d.name}${lim >= 0 ? ` ${lim}/${MAX_LABS}` : ''}</span><small>${full ? 'maxim' : d.cost + '<i class="eu">⚡</i>'}</small></button>`; }
let lastDesigns = [];
function renderPanel() {
  const T = TEAMS[0]; let h = '';
  if (placing) {
    const d = BD[placing.type];
    h = `<div class="ph"><span>${BIC(placing.type)}Plasează: ${d.name}</span><span class="pc">${d.cost}<i class="eu">⚡</i></span></div><div class="hint">${placing.type === 'pump' || placing.type === 'generator' ? (DESK ? 'Click stânga pe o sondă de petrol liberă. Click dreapta = anulează.' : 'Atinge o sondă de petrol liberă (pată neagră).') : (DESK ? 'Click stânga = construiește aici. Click dreapta = anulează. Verde = loc bun.' : 'Atinge harta pentru a muta clădirea. Verde = loc bun.')}</div>
    <div class="row">${DESK ? '' : `<button data-act="place-ok" class="ok" ${placing.valid && T.energy >= d.cost ? '' : 'disabled'}>${UIC.ok}Construiește</button>`}<button data-act="place-cancel" class="bad">${UIC.no}Anulează</button></div>`;
  } else if (!sel.length) {
    h = '';
  } else if (sel[0].team === 1) {
    const e = sel[0]; h = `<div class="ph"><span>${UIC.enemy}Inamic: ${e.kind === 'bld' ? e.def.name : designName(e.d)}</span></div><div class="bar"><i id="pHp"></i></div><div class="hint">Selectează unitățile tale și atinge inamicul pentru atac.</div>`;
  } else if (sel[0].kind === 'unit') {
    const trucks = sel.filter(u => u.isTruck), army = sel.filter(u => !u.isTruck);
    h = `<div class="ph"><span>${army.length ? UIC.tank + army.length + ' unități ' : ''}${trucks.length ? UIC.truck + trucks.length + ' constructori' : ''}</span></div>`;
    if (sel.length === 1) h += `<div class="hint">${designName(sel[0].d)}</div><div class="bar"><i id="pHp"></i></div>`;
    if (sel.length > 1) {   // one card per unit type: picture, how many, their health; tap a card to keep only those selected
      const gm = new Map(); for (const u of sel) { const k = designName(u.d); if (!gm.has(k)) gm.set(k, []); gm.get(k).push(u); }
      unitGroups = [...gm.entries()];
      h += `<div class="ucards">${unitGroups.map(([k, us], i) => { const d = us[0].d, rk = Math.max(...us.map(u => u.rank || 0));
        const one = f => us.every(u => (u[f] || 0) === (us[0][f] || 0)) ? (us[0][f] || 0) : -1, fi = one('fire'), mv = one('mvo'), rt = one('ret');
        return `<button data-act="selg" data-v="${i}" title="${k}"><span class="uo ul">${['🔥', '↩', '✋'][fi] || '·'}</span><span class="uo ur">${['🏃', '🛡', '📌'][mv] || '·'}${rt > 0 ? '❤' : ''}</span>${unitIcon(d)}<b>×${us.length}</b>${rk ? `<span class="urk">${'★'.repeat(rk)}</span>` : ''}<span class="ubar"><i id="ug${i}"></i></span></button>`; }).join('')}</div>`; }
    if (trucks.length) h += buildMenu(T);
    if (army.length) { h += `<div class="row"><button data-act="amove" class="${amoveNext ? 'on' : ''}">${UIC.amove}Atac-deplasare</button><button data-act="stop">${UIC.stop}Stop</button><button data-act="ordt" class="${ordOpen ? 'on' : ''}">📋 Ordine</button></div>`;
      if (ordOpen) h += ordersBox(army); }
  } else {
    const b = sel[0];
    h = `<div class="ph"><span>${BIC(b.type)}${b.def.name}</span><span id="pHpT"></span></div><div class="bar"><i id="pHp"></i></div>`;
    if (!b.complete) h += `<div class="hint">În construcție…</div><div class="bar b"><i id="pBuild"></i></div><div class="hint">Selectează constructori și atinge clădirea ca să ajute.</div>`;
    else if (FACT_TYPES.has(b.type)) {
      h += `<div class="lbl">Producție</div><div class="queue">${b.queue.map((d, i) => `<button data-act="unq" data-v="${i}">${unitIcon(d)}${i === 0 ? '<span id="pProdT"></span>' : ''} ✖</button>`).join('') || '<span class="hint">Coada e goală</span>'}</div><div class="bar o"><i id="pProd"></i></div>`;
      const truck = { ch: 'light', pr: 'wheels', wp: 'truck' };
      h += `<div class="grid">` + (FT(b.type) === 'factory' ? `<button data-act="produce" data-v='${JSON.stringify(truck)}' ${T.energy < unitStats(truck, 0).cost || b.queue.length >= QMAX ? 'disabled' : ''}>${UIC.truck}<span class="bn">Constructor</span><small>${unitStats(truck, 0).cost}<i class="eu">⚡</i></small></button>` : '');
      const mine = lastDesigns.filter(d => facFor(d) === FT(b.type)); const quick = mine.length ? mine : [defDesign(FT(b.type))];
      if (b.type === 'airfactory') { const pads = ents.filter(e => e.alive && e.team === 0 && e.type === 'vpad').length, vt = ents.filter(e => e.alive && e.team === 0 && e.air === 'vtol').length; h += `<div class="hint" style="grid-column:1/-1">Platforme de realimentare: <b>${pads}</b> · aeronave VTOL: <b>${vt}</b>. Fiecare VTOL are muniție pentru câteva atacuri, apoi se întoarce singur pe platformă.</div>`; }
      for (const d of quick) { const c = unitStats(d, 0).cost; h += `<button data-act="produce" data-v='${JSON.stringify(d)}' ${T.energy < c || b.queue.length >= QMAX || !validDesign(d) || !T.tech.has(d.ch) || !T.tech.has(d.pr) ? 'disabled' : ''}>${d.wp === 'radar' || d.wp === 'repair' || d.wp === 'truck' ? RICON[d.wp].replace('class="ric"', 'class="ui"') : d.pr === 'legs' ? RICON.cyborg.replace('class="ric"', 'class="ui"') : d.pr === 'rotor' ? RICON.drone.replace('class="ric"', 'class="ui"') : d.pr === 'vtol' ? RICON.vtol.replace('class="ric"', 'class="ui"') : UIC.tank}<span class="bn">${designName(d).replace(/·/g, '·\u200b')}</span><small>${c}<i class="eu">⚡</i></small></button>`; }
      h += `<button data-act="designer" class="ok">${UIC.design}<span class="bn">Proiectant</span></button></div><div class="hint">Atinge harta pentru punctul de adunare.</div>`;
    } else if (b.type === 'lab') {
      h += `<div class="lbl">Cercetare</div>`;
      const labs = ents.filter(e => e.alive && e.team === 0 && e.type === 'lab');
      const busy = labs.filter(l => l.res).length;
      const free = labs.filter(l => l.complete && !l.res).length;
      h += `<div class="labs"><div class="labsh">Laboratoare <b>${labs.length}/${MAX_LABS}</b> · lucrează <b>${busy}</b> · libere <b>${free}</b></div>`;
      if (false) labs.forEach((l, i) => { h += `<button class="labrow ${l === b ? 'cur' : ''} ${l.res ? '' : 'idle'}" data-act="sellab" data-v="${l.id}">${l.res ? RICON[l.res.id] : l.lastRes ? `<span class="lastico">${RICON[l.lastRes]}</span>` : UIC.lab.replace('class="ui"', 'class="ric"')}<span class="ln">#${i + 1}</span><span class="lt"><b>${!l.complete ? 'În construcție' : l.res ? l.res.name : l.lastRes ? '✔ ' + (RS.find(x => x.id === l.lastRes) || {}).name + ' — liber' : 'Liber — alege o cercetare'}</b>${l.res ? `<span class="bar b"><i id="labB${l.id}"></i></span>` : ''}</span><span class="lr" id="labT${l.id}"></span></button>`; });
      h += `</div>`;
      const avail = br => br.ids.filter(id => { const r = RS.find(x => x.id === id); return !T.tech.has(id) && !missionLocked(id) && !r.req.some(q => !T.tech.has(q)); }).length;
      h += `<div class="chips">${BRANCHES.map((br, i) => `<button data-act="rbr" data-v="${i}" class="${labBr === i ? 'on' : ''}">${br.name}${avail(br) ? ` <b class="cnt">${avail(br)}</b>` : ''}</button>`).join('')}</div>`;
      for (const br of [BRANCHES[labBr]]) {
        const st = id => { const r = RS.find(x => x.id === id); return T.tech.has(id) ? 3 : T.researching.has(id) ? 0 : r.req.some(q => !T.tech.has(q)) ? 2 : 1; };
        h += `<div class="rgrid">`;
        for (const id of [...br.ids].sort((a, c) => st(a) - st(c))) { const r = RS.find(x => x.id === id);
          const done = T.tech.has(r.id), locked = !done && r.req.some(q => !T.tech.has(q)), busy = !done && T.researching.has(r.id);
          if (!done && !busy && missionLocked(r.id)) { h += `<button class="rcard locked mlock" disabled>${RICON[r.id]}<span class="rn">${r.name}</span><span class="rm">🔒 Mis. ${missionOf(r.id)}</span></button>`; continue; }
          if (!done && !busy && paidLocked(r.id)) { const k = PAID[r.id];
            h += `<button class="rcard paid" data-act="buy" data-v="${k}">${RICON[r.id]}<span class="rn">${r.name}</span><span class="rm">🔒 ${PRICES[k] || '2 $'}</span></button>`; continue; }
          const meta = done ? '✔ Cercetat' : locked ? '🔒 ' + r.req.map(q => RS.find(x => x.id === q).name).join(', ') : busy ? '⏳ În curs' : `${r.cost}⚡ · ${r.time}s`;
          const cls = done ? 'done' : locked ? 'locked' : busy ? 'busy' : '';
          const dis = done || locked || busy || !free || T.energy < r.cost;
          h += `<button class="rcard ${cls}" data-act="research" data-v="${r.id}" ${dis ? 'disabled' : ''}>${RICON[r.id]}<span class="rn">${r.name}</span><span class="rm">${meta}</span></button>`;
        }
        h += `</div>`;
      }
    } else if (b.type === 'generator') { h += `<div class="hint">Extrage petrol din sondă și produce +${(4 * T.powMul).toFixed(1)} ⚡/s.</div>`; }
    else if (b.type === 'zenit') { const full = b.zc >= ZEN.full, st = zenSat(0);
      h += `<div class="lbl">Energie strânsă</div><div class="bar b"><i id="pZen"></i></div><button data-act="aim" class="${aiming ? 'on' : 'ok'}" style="width:100%;margin-top:5px" ${full && st && !ZST.length ? '' : 'disabled'}>☄ ${aiming ? 'Alege ținta pe hartă' : 'Lovește cu raza'}</button><div class="hint">${!st ? 'Ai nevoie de satelitul de pe orbită' : full ? 'Apasă butonul, apoi locul de pe hartă.' : 'Stația încă strânge energie'}</div>`; }
    else if (b.type === 'repairbay') h += `<div class="hint">Repară automat unitățile tale aflate la mai puțin de 11 m.</div>`;
    else if (b.type === 'radartower') h += `<div class="hint">Unitățile tale din jur (${T.tech.has('radar2') ? 44 : 34} m) trag mai departe și mai tare. Inamicii văzuți de radar (${T.tech.has('radar2') ? 80 : 60} m) pot fi loviți de artilerie de la distanță: toată artileria până la bătaia ei maximă (de 3× mai mare decât ce vede singură), iar armele cu rază lungă (obuzier greu, Tunet, Săgeată, balistică, Orizont) până la 2 km. Orice unitate de-a ta vede și ea inamicii din jurul ei.</div>`;
    else if (b.def.tw) h += `<div class="hint">${b.def.name}: ${WP[b.def.tw].name.toLowerCase()}, rază ${WP[b.def.tw].range + (b.def.rb || 0)} m. Atacă automat inamicii din apropiere.</div>`;
    else if (b.type === 'tower') h += `<div class="hint">Atacă automat inamicii din apropiere. ${TEAMS[0].tech.has('tower2') ? 'Armă: tun.' : 'Armă: mitralieră (cercetează „Turnuri cu tun”).'}</div>`;
    else if (b.type === 'hq') h += `<div class="hint">Centrul de comandă. Dă +1.5 ⚡/s. Nu-l pierde!</div>`;
  }
  panel.innerHTML = h.replace('<div class="ph">', '<div class="ph"><button class="pmin" data-act="pmin">' + (panelMini ? '▴' : '▾') + '</button>');
  panel.classList.toggle('mini', panelMini);
}
// the "Satelit" button: a charged Zenit station first, otherwise the satellite's own lance
const LANCE_AIM = { lance: 1, alive: true };
function satState() { const T = TEAMS[0], o = zenSat(0); if (!o) return { msg: 'Ai nevoie de satelitul de pe orbită', w: '—' }; if (o.hold) return { msg: '☄ Condu raza cu mouse-ul sau cu degetul!', w: '☄' };
  const zs = ents.filter(e => e.alive && e.team === 0 && e.type === 'zenit' && e.complete), z = zs.find(e => e.zc >= ZEN.full); if (z) return { b: z }; const L = T.tech.has('lance'); if (L && T.lanceT <= 0) return { b: LANCE_AIM };
  const w = Math.min(L ? (T.lanceT === undefined ? 20 : T.lanceT) : 1e9, ...zs.map(e => (ZEN.full - (e.zc || 0)) / ZEN.rate)); return { msg: L ? 'Satelitul se reîncarcă' : 'Cercetează „Raza orbitală” ca să ataci', w: w < 1e9 ? Math.ceil(w) + ' s' : '🔒' }; }
let satBtn = '';
function updSatBtn() { steerSend(); const b = $('bSat'), on = !!zenSat(0); let k = ''; if (on) { const s = satState(); k = (aiming ? 'on|' : s.b ? 'ok|' : '|') + (s.b ? 'Satelit' : s.w); } if (k === satBtn) return; satBtn = k; b.classList.toggle('hidden', !on); if (!on) return;
  const [c, t] = k.split('|'); b.classList.toggle('on', c === 'on'); b.classList.toggle('ready', c === 'ok'); $('bSatT').textContent = t; }
function updDyn() {
  labColPos();
  const e = sel[0]; if (!e) return;
  if (sel.length > 1) unitGroups.forEach(([k, us], i) => { const b = $('ug' + i); if (!b) return; let h = 0, m = 0; for (const u of us) if (u.alive) { h += u.hp; m += u.maxHp; } const r = m ? h / m : 0; b.style.width = (r * 100) + '%'; b.style.background = r > 0.5 ? '#7fb84a' : r > 0.25 ? '#e0b030' : '#d04020'; });
  const hp = $('pHp'); if (hp) { const r = clamp(e.hp / e.maxHp, 0, 1); hp.style.width = (r * 100) + '%'; hp.style.background = r > 0.5 ? '#7fb84a' : r > 0.25 ? '#e0b030' : '#d04020'; }
  const ht = $('pHpT'); if (ht) ht.textContent = Math.ceil(e.hp) + '/' + e.maxHp;
  const pb = $('pBuild'); if (pb) pb.style.width = (e.built * 100) + '%';
  const pp = $('pProd'); if (pp) pp.style.width = e.queue && e.queue.length ? (e.prod / unitStats(e.queue[0], 0).time * 100) + '%' : '0%';
  const pz = $('pZen'); if (pz) pz.style.width = ((e.zc || 0) / ZEN.full * 100) + '%';
  const pr = $('pRes'); if (pr && e.res) pr.style.width = (e.resProg / e.res.time * 100) + '%';
  if (e.type === 'lab') for (const l of ents) if (l.alive && l.type === 'lab' && l.team === 0) { const bb = $('labB' + l.id), tt = $('labT' + l.id), lc = $('lc' + l.id), lt = $('lct' + l.id);
    if (lc) lc.style.setProperty('--p', (l.res ? l.resProg / l.res.time * 100 : !l.complete ? (l.built || 0) * 100 : 0) + '%');
    if (lt) lt.textContent = l.res ? fmtTime(Math.ceil((l.res.time - l.resProg) / (TEAMS[0].rsMul || 1))) : '';
    if (bb && l.res) bb.style.width = (l.resProg / l.res.time * 100) + '%';
    if (tt) tt.textContent = l.res ? fmtTime(Math.ceil((l.res.time - l.resProg) / (TEAMS[0].rsMul || 1))) : ''; }
}
const ORD = [['fire', 'Foc', ['🔥 Liber', '↩ Ripostă', '✋ Nu trage']], ['mvo', 'Poziție', ['Urmărește', '🛡 Păzește', '📌 Pe loc']], ['ret', 'Retragere', ['💀 Niciodată', '❤ La 50%', '❤ La 25%']]];
function ordersBox(army) {
  let h = '<div class="ord">';
  for (const [k, name, opts] of ORD) { const same = army.every(u => u[k] === army[0][k]) ? army[0][k] : -1;
    h += `<span class="ol">${name}</span>` + opts.map((t, i) => `<button data-act="ord" data-k="${k}" data-v="${i}" class="${same === i ? 'on' : ''}">${t}</button>`).join(''); }
  h += `</div><div class="ord2"><button data-act="patrol" class="${patrolNext ? 'on' : ''}">🔁 Patrulare</button><button data-act="rtb">🏠 La bază</button><button data-act="rtr">🔧 La reparații</button><button data-act="recyc">♻ Reciclează</button></div>`;
  return h;
}
// the five research labs as small fixed tiles on the left side of the research menu
function labColHtml() {
  const labs = ents.filter(e => e.alive && e.team === 0 && e.type === 'lab'); let h = '';
  for (let i = 0; i < MAX_LABS; i++) { const l = labs[i];
    if (!l) { h += `<div class="lt none"><span class="pl">＋</span><span class="n">${i + 1}</span></div>`; continue; }
    h += `<button class="lt ${l === sel[0] ? 'cur' : ''} ${!l.complete ? 'bld' : l.res ? '' : 'free'}" data-lab="${l.id}" id="lc${l.id}"><span class="ring"></span>${l.res ? RICON[l.res.id] : `<span class="pl">${l.complete ? '＋' : '⚒'}</span>`}<span class="n">${i + 1}</span><span class="tm" id="lct${l.id}"></span></button>`; }
  return h;
}
function labColPos() {
  const lc = $('labCol'); if (lc.classList.contains('hidden')) return;
  const r = panel.getBoundingClientRect(); if (!r.height) { lc.style.display = 'none'; return; } lc.style.display = '';
  const sz = Math.round(clamp((Math.max(r.height, 150) - 4 * 7) / 5 * 0.72, 24, 34));
  lc.style.setProperty('--s', sz + 'px'); lc.style.left = Math.max(2, r.left - sz - 7) + 'px'; lc.style.top = (r.top + 4) + 'px';
}
$('labCol').addEventListener('click', ev => { const b = ev.target.closest('[data-lab]'); if (!b) return; const l = byId(+b.dataset.lab); if (l && l.alive) { sfx('click'); setSel([l]); } });
function updatePanel() { updSatBtn(); const s = computeSig(); if (s !== panelSig) { panelSig = s; renderPanel();
    const lc = $('labCol'), on = !placing && sel.length === 1 && sel[0].type === 'lab' && sel[0].team === 0;
    lc.classList.toggle('hidden', !on); if (on) lc.innerHTML = labColHtml(); }
  updDyn(); }
panel.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]'); if (!b || b.disabled) return; const act = b.dataset.act, v = b.dataset.v; sfx('click');
  const T = TEAMS[0]; const e = sel[0];
  if (act === 'pmin') { panelMini = !panelMini; panelSig = ''; return; }
  if (act === 'sellab') { const l = ents.find(x => x.id === +v); if (l) { setSel([l]); cam.x = l.x; cam.z = l.z; } return; }
  if (act === 'rbr') { labBr = +v; panelSig = ''; return; }
  if (act === 'btab') { buildTab = v; panelSig = ''; return; }
  if (act === 'dcls') { defCls = v; panelSig = ''; return; }
  if (act === 'aim') { setAim(aiming ? null : e); return; }
  if (act === 'build') startPlacing(v);
  else if (act === 'place-ok') confirmPlacing();
  else if (act === 'place-cancel') cancelPlacing();
  else if (act === 'amove') { amoveNext = !amoveNext; patrolNext = false; panelSig = ''; if (amoveNext) toast('Atinge harta: unitățile atacă pe drum'); }
  else if (act === 'stop') { patrolNext = false; doCmd(['st', sel.filter(u => u.kind === 'unit').map(u => u.id)]); }
  else if (act === 'ordt') { ordOpen = !ordOpen; panelSig = ''; }
  else if (act === 'ord') doCmd(['or', sel.filter(u => u.kind === 'unit' && !u.isTruck).map(u => u.id), b.dataset.k, +v]);
  else if (act === 'patrol') { patrolNext = !patrolNext; amoveNext = false; panelSig = ''; if (patrolNext) toast('Atinge harta: unitățile patrulează între locul lor și punctul ales'); }
  else if (act === 'rtb') { doCmd(['rb', sel.filter(u => u.kind === 'unit').map(u => u.id)]); sfx('ack'); }
  else if (act === 'rtr') { doCmd(['rr', sel.filter(u => u.kind === 'unit').map(u => u.id)]); sfx('ack'); }
  else if (act === 'recyc') { doCmd(['rc', sel.filter(u => u.kind === 'unit').map(u => u.id)]); sfx('ack'); }
  else if (act === 'produce') queueUnit(e, JSON.parse(v), 1);
  else if (act === 'unq') doCmd(['uq', e.id, +v]);
  else if (act === 'selg') { const g = unitGroups[+v]; if (g) { setSel(g[1]); sfx('click'); } }
  else if (act === 'designer') openDesigner(e);
  else if (act === 'buy') { if (PACKS[v]) openBuy(v); }
  else if (act === 'research') { const r = RS.find(x => x.id === v); const l = !e.res && e.complete ? e : ents.find(x => x.alive && x.team === 0 && x.type === 'lab' && x.complete && !x.res);
    if (!l) toast('Toate laboratoarele sunt ocupate'); else if (T.energy >= r.cost) { doCmd(['rs', l.id, r.id]); panelSig = ''; } }
});
const QMAX = 20;   // factory queue: up to 20 units
function queueUnit(f, d, n) {
  const T = TEAMS[0];
  if (T.energy < unitStats(d, 0).cost || f.queue.length >= QMAX) toast('Energie insuficientă sau coadă plină'); else doCmd(['q', f.id, { ch: d.ch, pr: d.pr, wp: d.wp }, n]);
  panelSig = '';
  if (!(d.wp === 'truck' && d.ch === 'light' && d.pr === 'wheels')) { lastDesigns = [d, ...lastDesigns.filter(x => designName(x) !== designName(d))].slice(0, 3); }
}

// designer
let dsg = { ch: 'light', pr: 'wheels', wp: 'mg' }, dsgFactory = null;
function defDesign(ft) { return ft === 'cybfactory' ? { ch: 'cyborg', pr: 'legs', wp: 'mg' } : ft === 'airfactory' ? (TEAMS[0].tech.has('vtol') ? { ch: 'light', pr: 'vtol', wp: 'mg' } : { ch: 'drone', pr: 'rotor', wp: 'mg' }) : { ch: 'light', pr: 'wheels', wp: 'mg' }; }
function dsgLists(ft) { const std = Object.keys(CH).filter(k => !CH[k].only);
  if (ft === 'cybfactory') return { pr: ['legs'], ch: ['cyborg', 'hcyborg'], wp: CYB_WP };
  if (ft === 'airfactory') return { pr: ['rotor', 'vtol'], ch: dsg.pr === 'rotor' ? ['drone', 'heli'] : std, wp: dsg.pr === 'rotor' ? DRONE_WP : VTOL_WP };
  return { pr: Object.keys(PR).filter(k => !PR[k].air && k !== 'legs'), ch: std, wp: null }; }
function fixDesign(ft, f) { const T = TEAMS[0]; const D = defDesign(ft);
  if (facFor(dsg) !== ft) Object.assign(dsg, D);
  if (ft === 'airfactory') { const ro = c => CH[c].only === 'rotor'; if (f === 'ch') dsg.pr = ro(dsg.ch) ? 'rotor' : 'vtol'; if (dsg.pr === 'rotor') { if (!ro(dsg.ch)) dsg.ch = 'drone'; } else if (ro(dsg.ch)) dsg.ch = 'light'; }
  if (ft === 'cybfactory' && !CH[dsg.ch].only) dsg.ch = 'cyborg';
  if (!validDesign(dsg)) dsg.wp = 'mg'; if (!validDesign(dsg)) Object.assign(dsg, D); }
let dsgBase = null;
function openDesigner(f) { dsgFactory = f; PG.dPr = PG.dCh = PG.dWp = -1; const mine = lastDesigns.filter(d => facFor(d) === FT(f.type)); if (mine[0]) dsg = { ...mine[0] }; fixDesign(FT(f.type)); dsgBase = { ...(mine[0] || dsg) }; $('designer').classList.remove('hidden'); renderDesigner(); }
// numbers used by the comparison bars and the spider chart
function dsgVals(d) { const st = unitStats(d, 0), w = st.w; return { hp: st.hp, spd: st.speed, atk: w.dmg > 0 ? w.dmg / w.rof : 0, rng: st.range, sup: w.kind === 'radar' ? w.aura : w.kind === 'repair' ? w.heal : 0, cost: st.cost, time: st.time }; }
const DSG_AX = [['hp', 'Viață', 900], ['spd', 'Viteză', 9], ['atk', 'Atac', 45], ['rng', 'Rază', 36], ['cost', 'Ieftin', 420]];
function drawRadar(cur, base) {
  const c = $('dRadar'); if (!c) return; const g = c.getContext('2d'), W = c.width, H = c.height, cx = W / 2, cy = H / 2 + 4, R = Math.min(W, H) * 0.36, n = DSG_AX.length;
  g.clearRect(0, 0, W, H); const pt = (i, k) => { const a = -Math.PI / 2 + i / n * TAU; return [cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k]; };
  const norm = (v, ax) => clamp(ax[0] === 'cost' ? 1 - v[ax[0]] / ax[2] : v[ax[0]] / ax[2], 0.04, 1);
  g.strokeStyle = '#ffffff22'; g.lineWidth = 1; for (const k of [0.33, 0.66, 1]) { g.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = pt(i % n, k); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
  for (let i = 0; i < n; i++) { const [x, y] = pt(i, 1); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); const [lx, ly] = pt(i, 1.28); g.fillStyle = '#cfc8b8'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(DSG_AX[i][1], lx, ly); }
  const poly = (v, fill, line) => { g.beginPath(); DSG_AX.forEach((ax, i) => { const [x, y] = pt(i, norm(v, ax)); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = line; g.lineWidth = 1.5; g.stroke(); };
  if (base) poly(base, 'rgba(160,160,170,.18)', 'rgba(200,200,210,.7)'); poly(cur, 'rgba(110,210,70,.35)', '#8be05a');
}
const DICON = { ...RICON, rotor: RICON.drone, legs: RICON.cyborg };
const SPIN = {}; let spinCss = '';
const dIcon = k => { const id = k === 'rotor' ? 'drone' : k === 'legs' ? 'cyborg' : k; return SPIN[id] !== undefined ? `<i class="ric spin sp${SPIN[id]}"></i>` : DICON[k] || ''; };
function renderDesigner() {
  const T = TEAMS[0];
  const card = (obj, field, k, sub) => { const ok = T.tech.has(k); const o = obj[k];
    return `<button data-f="${field}" data-k="${k}" class="dcard ${dsg[field] === k ? 'on' : ''}" ${ok ? '' : 'disabled'}>${dIcon(k)}<span class="rn">${o.name}</span><span class="rm">${ok ? sub(o) : '🔒 cercetează'}</span></button>`; };
  const ft = dsgFactory ? FT(dsgFactory.type) : 'factory', LS = dsgLists(ft);
  $('dPr').innerHTML = LS.pr.map(k => card(PR, 'pr', k, o => `${o.cost}⚡ · viteză ×${o.spd}`)).join('');
  $('dCh').innerHTML = LS.ch.map(k => card(CH, 'ch', k, o => `${o.cost}⚡ · ${o.hp} viață`)).join('');
  $('dWp').innerHTML = (LS.wp || ['mg', 'cannon', 'flame', 'rockets', 'viper', 'laser', 'mortar', ...ART_W.filter(k => k !== 'mortar' && T.tech.has(k)), 'rail', 'gatling', 'cryo', 'emp', 'sonic', 'atgm', 'frag', 'siege', 'apc', 'radar', 'command', 'repair', 'engineer', 'tanker', 'truck']).map(k => card(WP, 'wp', k, o => o.kind === 'radar' ? `${o.cost}⚡ · +25% rază aliați` : o.kind === 'repair' ? `${o.cost}⚡ · repară ${o.heal}/s` : o.kind === 'truck' ? `${o.cost}⚡ · construiește` : o.kind === 'tanker' ? `${o.cost}⚡ · +1⚡/s` : `${o.cost}⚡ · rază ${o.range}`)).join(''); pageWp(); requestAnimationFrame(pageWp);
  const st = unitStats(dsg, 0); const cur = dsgVals(dsg), base = dsgBase && designName(dsgBase) !== designName(dsg) ? dsgVals(dsgBase) : null;
  // bar with a marker for the previous design and a coloured difference
  const bar = (n, k, mx, fmt, lowGood) => { const v = cur[k], b = base ? base[k] : null; const d = b === null ? 0 : v - b; const good = lowGood ? d < 0 : d > 0;
    const dl = b === null || Math.abs(d) < 1e-6 ? '' : `<em class="${good ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}</em>`;
    return `<div class="st"><span>${n}</span><div class="bar cmp"><i style="width:${clamp(v / mx, 0, 1) * 100}%"></i>${b !== null ? `<b style="left:${clamp(b / mx, 0, 1) * 100}%"></b>` : ''}</div><span>${fmt(v)}${dl}</span></div>`; };
  const w = st.w; const R0 = v => String(Math.round(v)), R1 = v => v.toFixed(1);
  const third = w.kind === 'radar' ? bar('Radar', 'sup', 30, v => R0(v) + 'm') : w.kind === 'repair' ? bar('Reparare', 'sup', 20, v => R0(v) + '/s') : w.kind === 'truck' ? '<div class="hint">Construiește și repară clădiri.</div>' : bar('Atac', 'atk', 45, R0) + bar('Rază', 'rng', 36, R0);
  $('dName').innerHTML = `${designName(dsg)}<small>${PR[dsg.pr].name} · ${CH[dsg.ch].name} · ${WP[dsg.wp].name}</small>`;
  $('dStats').innerHTML = `${bar('Viață', 'hp', 900, R0)}${bar('Viteză', 'spd', 9, R1)}${third}${bar('Cost', 'cost', 420, v => R0(v) + '⚡', true)}${bar('Timp', 'time', 30, v => R0(v) + 's', true)}${base ? `<div class="cmpnote"><i></i> față de: ${designName(dsgBase)}</div>` : ''}`;
  drawRadar(cur, base);
  updatePreview();
}
// module cards are split into pages (◀ ▶) only when they do not all fit in the window
const PG = { dPr: -1, dCh: -1, dWp: -1 };
function pageWp() { const box = $('designer').querySelector('.mbox'); if (!box) return;
  const G = ['dWp', 'dCh', 'dPr'].map(id => { const g = $(id), cs = [...g.children]; cs.forEach(c => c.classList.remove('pg-off'));
    const cols = Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').length); return { id, g, cs, cols, all: Math.ceil(cs.length / cols), rows: Math.ceil(cs.length / cols) }; });
  const apply = (meas) => G.forEach(o => { const nav = $('designer').querySelector(`.pgnav[data-g="${o.id}"]`), per = o.cols * o.rows, pages = Math.ceil(o.cs.length / per);
    if (pages <= 1) { nav.classList.add('hidden'); o.cs.forEach(c => c.classList.remove('pg-off')); return; }
    if (!meas) { if (PG[o.id] < 0) PG[o.id] = Math.max(0, Math.floor(o.cs.findIndex(c => c.classList.contains('on')) / per)); PG[o.id] = clamp(PG[o.id], 0, pages - 1); }   // never while measuring: the page count is still wrong then
    o.cs.forEach((c, i) => c.classList.toggle('pg-off', Math.floor(i / per) !== (meas ? 0 : PG[o.id]))); nav.classList.remove('hidden'); nav.children[1].textContent = `${PG[o.id] + 1}/${pages}`;
    nav.children[0].disabled = PG[o.id] === 0; nav.children[2].disabled = PG[o.id] === pages - 1; });
  apply(true); if (!box.offsetHeight) return apply();
  // take one row at a time from the tallest group (weapons first) until everything fits
  const over = () => Math.max(box.scrollHeight - box.clientHeight, box.offsetHeight + 22 - window.innerHeight);   // inside its own scroll or past the screen edge
  for (let n = 0; n < 30 && over() > 1; n++) { const o = G.filter(o => o.rows > 1).sort((a, b) => b.rows - a.rows)[0]; if (!o) break; o.rows--; apply(true); } apply(); }   // measured on the first (fullest) page so the page count stays fixed
window.addEventListener('resize', () => { if (!$('designer').classList.contains('hidden')) pageWp(); });
$('designer').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b || b.disabled) return; sfx('click');
  if (b.dataset.f) { dsg[b.dataset.f] = b.dataset.k; fixDesign(dsgFactory ? FT(dsgFactory.type) : 'factory', b.dataset.f); renderDesigner(); return; }
  if (b.dataset.d === 'pgPrev' || b.dataset.d === 'pgNext') { const id = b.parentNode.dataset.g; PG[id] += b.dataset.d === 'pgNext' ? 1 : -1; pageWp(); return; }
  const a = b.dataset.d; if (a === 'close') $('designer').classList.add('hidden');
  if (/^q\d+$/.test(a) && dsgFactory && dsgFactory.alive) { queueUnit(dsgFactory, { ...dsg }, +a.slice(1)); $('designer').classList.add('hidden'); }
});
// research icons rendered from the game's own 3D models, lit by a low sun (done once, replaces the flat drawings)
const ICON3D = {
  scout: { ch: 'scout', pr: 'wheels', wp: 'mg' }, medium: { ch: 'medium', pr: 'tracks', wp: 'cannon' }, heavy: { ch: 'heavy', pr: 'tracks', wp: 'cannon' },
  assault: { ch: 'assault', pr: 'tracks', wp: 'cannon' }, titan: { ch: 'titan', pr: 'tracks', wp: 'cannon' }, nova: { ch: 'nova', pr: 'tracks', wp: 'laser' },
  halftrack: { ch: 'medium', pr: 'halftrack', wp: 'mg' }, tracks: { ch: 'medium', pr: 'tracks', wp: 'mg' }, hover: { ch: 'medium', pr: 'hover', wp: 'mg' },
  cyborg: { ch: 'cyborg', pr: 'legs', wp: 'mg' }, hcyborg: { ch: 'hcyborg', pr: 'legs', wp: 'cannon' }, drone: { ch: 'drone', pr: 'rotor', wp: 'mg' },
  vtol: { ch: 'medium', pr: 'vtol', wp: 'rockets' }, bomb: { ch: 'medium', pr: 'vtol', wp: 'bomb' }, fbomb: { ch: 'medium', pr: 'vtol', wp: 'fbomb' }, cbomb: { ch: 'medium', pr: 'vtol', wp: 'cbomb' }, abomb: { ch: 'heavy', pr: 'vtol', wp: 'abomb' }, hbomb: { ch: 'heavy', pr: 'vtol', wp: 'hbomb' },
  mg: { ch: 'light', pr: 'wheels', wp: 'mg' }, truck: { ch: 'light', pr: 'wheels', wp: 'truck' }, engine: { ch: 'scout', pr: 'hover', wp: 'mg' }, _gen: 'generator', _lab: 'lab', wheels: { ch: 'medium', pr: 'wheels', wp: 'mg' }, light: { ch: 'light', pr: 'wheels', wp: 'cannon' }, tower2: 'tower', bunker: 'd_bunker_cannon', hardpoint: 'd_hard_cannon', fortress: 'd_fort_laser', traps: 'ptrap', icbm: 'silo', radar2: 'radartower', repair2: 'repairbay', prod: 'factory', armor: { ch: 'heavy', pr: 'tracks', wp: 'mg' }
};
Object.assign(ICON3D, { stealth: { ch: 'stealth', pr: 'tracks', wp: 'cannon' }, spider: { ch: 'medium', pr: 'spider', wp: 'mg' }, amph: { ch: 'medium', pr: 'amph', wp: 'mg' }, ltracks: { ch: 'light', pr: 'ltracks', wp: 'mg' } });
for (const w of ['mg', 'rail', 'gatling', 'cryo', 'emp', 'sonic', 'atgm', 'frag', 'siege', 'apc', 'command', 'engineer', 'tanker', 'truck', ...ART_W]) if (WP[w] && !ICON3D[w]) ICON3D[w] = { ch: 'medium', pr: 'tracks', wp: w };
for (const w of ['cannon', 'rockets', 'mortar', 'imortar', 'empmortar', 'salvo', 'howitzer', 'ihowitzer', 'chowitzer', 'ahowitzer', 'rhowitzer', 'hhowitzer', 'plasma', 'ballistic', 'flame', 'laser', 'rbattery', 'smissile', 'omissile', 'viper', 'radar', 'repair']) if (!ICON3D[w]) ICON3D[w] = { ch: 'medium', pr: 'tracks', wp: w };
function unitModel(d, pal) {
  const grp = new THREE.Group(); const g = unitGeo(d, pal); grp.add(new THREE.Mesh(g.body, matUnit)); const t = new THREE.Mesh(g.tur, matUnit); t.position.y = g.turY; grp.add(t); attachMissile(t, g);
  if (g.legGeo) for (const h of g.hips) { const l = new THREE.Mesh(g.legGeo, matUnit); l.position.set(h[0], h[1], h[2]); grp.add(l); }
  if (g.rotors) for (const r of g.rotors) { const bl = new THREE.Mesh(g.bladeGeo, matUnit); bl.position.set(r[0], r[1], r[2]); grp.add(bl); }
  return grp;
}
let icons3dDone = false;
function make3DIcons() {
  if (icons3dDone) return; icons3dDone = true;
  let r = null, sc3, cam3, box3, c3, sz3, dir3; const D = {};
  try {
    const S = 112, cv = document.createElement('canvas'); cv.width = cv.height = S;
    r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(S, S, false);
    r.toneMapping = renderer.toneMapping; r.toneMappingExposure = renderer.toneMappingExposure; if ('outputColorSpace' in renderer) r.outputColorSpace = renderer.outputColorSpace;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xdce8ff, 0x40382a, 1.5));
    const sun = new THREE.DirectionalLight(0xfff0d0, 3.4); sun.position.set(-5, 8, 6); sc.add(sun);
    const rim = new THREE.DirectionalLight(0x9fdcff, 1.4); rim.position.set(6, 3, -5); sc.add(rim);
    const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 400), box = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
    const dir = new THREE.Vector3(1, 0.8, 1.25).normalize();
    sc3 = sc; cam3 = cam; box3 = box; c3 = c; sz3 = sz; dir3 = dir;
    const BASE3 = { mg: 'mg', cannon: 'cannon', flame: 'flame', rockets: 'rockets', laser: 'laser', art: 'howitzer', armor: 'armor', hardpoint: 'hardpoint', prod: 'prod', engine: 'engine', power: '_gen', rspeed: '_lab' }, redBase = new Set(Object.values(BASE3));
    const jobs = []; for (const [id, spec] of Object.entries(ICON3D)) { const adv = (RS_DEPTH[id] || 0) >= 4; jobs.push([id, spec, adv]); if (!adv && redBase.has(id)) jobs.push([id + '#r', spec, true]); }
    for (const [id, spec, adv] of jobs) {
      try {
        let grp; const pal = adv ? ICON_RED : ICON_PAL;
        if (typeof spec === 'string') { const m = makeBldMesh(spec, pal); grp = m.grp; if (m.parts.wl) { const k = BD[spec].tw || 'cannon'; for (const w of m.parts.wl) m.parts[w].visible = w === k; } }
        else grp = unitModel(spec, pal);
        grp.rotation.y = -0.35; sc.add(grp); grp.updateMatrixWorld(true);
        box.setFromObject(grp); box.getCenter(c); box.getSize(sz); const rad = sz.length() * 0.5;
        cam.position.copy(c).addScaledVector(dir, rad / Math.sin(cam.fov * Math.PI / 360) * 0.92); cam.lookAt(c);
        r.render(sc, cam); const url = cv.toDataURL('image/png'); D[id] = url; if (!id.endsWith('#r') && id[0] !== '_') RICON[id] = `<img class="ric r3d${adv ? ' adv' : ''}" alt="" src="${url}">`;
        // turntable strip for the designer cards: the same model from 16 angles, played as a CSS sprite
        let solo = null; if (typeof spec !== 'string' && !id.endsWith('#r') && (CH[id] || PR[id] || (WP[id] && WP[id].kind !== 'bomb')) && spec.pr !== 'rotor' && spec.pr !== 'legs' && spec.pr !== 'vtol') { solo = unitModel({ ...spec, only: CH[id] ? 'ch' : PR[id] ? 'pr' : 'wp' }, pal); solo.updateMatrixWorld(true); if (new THREE.Box3().setFromObject(solo).isEmpty()) solo = grp; sc.remove(grp); grp = solo; sc.add(grp); grp.updateMatrixWorld(true);
          box.setFromObject(grp); box.getCenter(c); box.getSize(sz); cam.position.copy(c).addScaledVector(dir, sz.length() * 0.5 / Math.sin(cam.fov * Math.PI / 360) * 0.92); cam.lookAt(c); }
        if (!id.endsWith('#r') && id[0] !== '_') { const F = 16, st = document.createElement('canvas'); st.width = S * F; st.height = S; const sg = st.getContext('2d');
          for (let f = 0; f < F; f++) { grp.rotation.y = -0.35 + f * TAU / F; grp.updateMatrixWorld(true); r.render(sc, cam); sg.drawImage(cv, f * S, 0); }
          const n = Object.keys(SPIN).length; SPIN[id] = n; spinCss += `.sp${n}{background-image:url(${st.toDataURL('image/png')})}`; grp.rotation.y = -0.35; }
        sc.remove(grp);
      } catch (e) { }
    }
  } catch (e) { }
  if (spinCss) { const el = document.createElement('style'); el.textContent = spinCss; document.head.appendChild(el); spinCss = ''; }
  // every building (base and defences) gets a 3D picture for the construction menus
  try { if (r) for (const k in BD) { if (k === 'wall' || k === 'citadel') continue; const m = makeBldMesh(k, ICON_PAL); const grp = m.grp;
      if (m.parts.wl) { const wk = BD[k].tw || 'cannon'; for (const w of m.parts.wl) m.parts[w].visible = w === wk; }
      grp.rotation.y = -0.35; sc3.add(grp); grp.updateMatrixWorld(true); box3.setFromObject(grp); box3.getCenter(c3); box3.getSize(sz3);
      cam3.position.copy(c3).addScaledVector(dir3, sz3.length() * 0.5 / Math.sin(cam3.fov * Math.PI / 360) * 0.92); cam3.lookAt(c3);
      r.render(sc3, cam3); UIC[k] = `<img class="ui r3d" alt="" src="${r.domElement.toDataURL('image/png')}">`; sc3.remove(grp); } } catch (e) { }
  // every upgrade gets its own picture: level = colour scheme, chassis and angle; kind = what lies next to it
  const UPGP = {}; try { if (r) {
    const BASE = { mg: 'mg', cannon: 'cannon', flame: 'flame', rockets: 'rockets', laser: 'laser', art: 'howitzer', armor: 'armor', hardpoint: 'hardpoint', prod: 'prod', engine: 'engine', power: '_gen', rspeed: '_lab' };
    const PALS = [ICON_PAL, ICON_OLV, ICON_RED, ICON_BLK], CHS = ['light', 'medium', 'heavy', 'assault'];
    const M = c => new THREE.MeshLambertMaterial({ color: c }), mesh = (g, c, x, y, z, sx, sy, sz, rx = 0, rz = 0) => { const m = new THREE.Mesh(g, M(c)); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.x = rx; m.rotation.z = rz; return m; };
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 14), cone = new THREE.ConeGeometry(1, 1, 14), bx = new THREE.BoxGeometry(1, 1, 1);
    const prop = (kind, base, lvl) => { const g = new THREE.Group(); const n = 1 + lvl;
      if (kind === 'dmg') for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.42; g.add(mesh(cyl, 0xc8a040, x, 0.45, 0, 0.16, 0.9, 0.16)); g.add(mesh(cone, i % 2 ? 0x9a3024 : 0x5a5e56, x, 1.05, 0, 0.16, 0.32, 0.16)); g.add(mesh(cyl, 0x7a5a20, x, 0.06, 0, 0.18, 0.1, 0.18)); }
      else if (kind === 'rof') { g.add(mesh(bx, 0x4f5f34, 0, 0.35, 0, 1.0, 0.7, 0.6)); g.add(mesh(bx, 0x3a4626, 0, 0.72, 0, 1.04, 0.06, 0.64)); for (let i = 0; i < n * 2; i++) g.add(mesh(cyl, 0xc8a040, -0.45 + i * (0.9 / Math.max(1, n * 2 - 1)), 0.85, 0.2, 0.05, 0.3, 0.05, 0, Math.PI / 2)); g.add(mesh(cyl, 0x2e3128, 0.75, 0.5, 0, 0.35, 0.25 + lvl * 0.05, 0.35, Math.PI / 2)); }
      else if (base === 'armor' || base === 'hardpoint') for (let i = 0; i < n; i++) g.add(mesh(bx, [0x7a7a72, 0x6b7550, 0x8a3a2e, 0x2e3135][lvl - 1], 0, 0.12 + i * 0.22, 0, 1.2 - i * 0.12, 0.18, 0.9 - i * 0.08));
      else if (base === 'engine') for (let i = 0; i < n; i++) { g.add(mesh(cyl, [0x6b7550, 0x8a3a2e, 0x3a4a6a, 0x2e3135][i % 4], (i - (n - 1) / 2) * 0.55, 0.45, 0, 0.24, 0.9, 0.24)); g.add(mesh(cyl, 0x222222, (i - (n - 1) / 2) * 0.55, 0.92, 0, 0.08, 0.06, 0.08)); }
      else if (base === 'power') for (let i = 0; i < n; i++) { g.add(mesh(cyl, 0x3a3c40, (i - (n - 1) / 2) * 0.42, 0.45, 0, 0.17, 0.9, 0.17)); g.add(mesh(cyl, 0x40e8ff, (i - (n - 1) / 2) * 0.42, 0.45, 0, 0.18, 0.2, 0.18)); }
      else if (base === 'rspeed') { g.add(mesh(bx, 0x3a3c40, 0, 0.45, 0, 0.9, 0.9, 0.5)); for (let i = 0; i < n; i++) g.add(mesh(bx, [0x40e8ff, 0x60ff70, 0xffc040, 0xff5040][i], 0, 0.2 + i * 0.18, 0.26, 0.7, 0.12, 0.02)); }
      else for (let i = 0; i < n; i++) g.add(mesh(bx, 0x8a7a50, (i % 2) * 0.6 - 0.3, 0.3 + ((i / 2) | 0) * 0.6, 0, 0.55, 0.55, 0.55));
      return g; };
    for (const [id, u] of Object.entries(UPG)) { const lvl = Math.min(4, +id.match(/(\d)$/)[1]), b3 = BASE[u.base], spec = ICON3D[b3]; if (!spec) continue;
      const pal = PALS[lvl - 1]; let grp;
      if (typeof spec === 'string') { const m = makeBldMesh(spec, pal); grp = m.grp; if (m.parts.wl) { const wk = BD[spec].tw || 'cannon'; for (const w of m.parts.wl) m.parts[w].visible = w === wk; } }
      else { const d = { ...spec }; if (d.pr !== 'legs' && d.pr !== 'rotor' && CH[CHS[lvl - 1]]) d.ch = CHS[lvl - 1]; grp = unitModel(validDesign(d) ? d : spec, pal); }
      const all = new THREE.Group(); grp.rotation.y = -0.35 - (lvl - 1) * 0.3; all.add(grp);
      const pr = prop(u.kind, u.base, lvl); box3.setFromObject(grp); pr.scale.setScalar(Math.max(0.8, (box3.max.y - box3.min.y) * 0.55)); pr.position.set(box3.max.x + 0.6, box3.min.y, box3.max.z * 0.3); all.add(pr);
      sc3.add(all); all.updateMatrixWorld(true); box3.setFromObject(all); box3.getCenter(c3); box3.getSize(sz3);
      cam3.position.copy(c3).addScaledVector(dir3, sz3.length() * 0.5 / Math.sin(cam3.fov * Math.PI / 360) * 0.9); cam3.lookAt(c3);
      r.render(sc3, cam3); UPGP[id] = r.domElement.toDataURL('image/png'); sc3.remove(all); }
  } } catch (e) { }
  if (r) { r.dispose(); try { r.forceContextLoss(); } catch (e) { } }
  // upgrade lines (Mk I-IV) reuse the rendered picture of what they improve, with the same badge as before
  const BASE3 = { mg: 'mg', cannon: 'cannon', flame: 'flame', rockets: 'rockets', laser: 'laser', art: 'howitzer', armor: 'armor', hardpoint: 'hardpoint', prod: 'prod', engine: 'engine', power: '_gen', rspeed: '_lab' };
  for (const [id, u] of Object.entries(UPG)) { const lvl = +id.match(/(\d)$/)[1], b3 = BASE3[u.base]; const src = UPGP[id] || (lvl >= 3 ? (D[b3 + '#r'] || D[b3]) : D[b3]); if (!src) continue;
    const badge = u.kind === 'dmg' ? '#e0402a' : u.kind === 'rof' ? '#3f9fe0' : '#7fb84a';
    RICON[id] = SV(`<image href="${src}" x="0" y="3" width="42" height="42"/><circle cx="38" cy="10" r="9" fill="${badge}" stroke="#fff" stroke-width="1.5"/><text x="38" y="14" font-size="${u.kind === 'up' ? 9 : 10}" text-anchor="middle" fill="#fff" font-family="sans-serif" font-weight="bold">${u.kind === 'dmg' ? '+' : u.kind === 'rof' ? '»' : '▲'}</text><text x="38" y="45" font-size="9" text-anchor="middle" fill="#f0b44a" font-family="sans-serif" font-weight="bold" stroke="#000" stroke-width="2" paint-order="stroke">${ROM[lvl - 1] || ''}</text>`).replace('class="ric"', 'class="ric r3d"'); }
  panelSig = '';
}
let prevR = null, prevScene, prevCam, prevGrp;
function updatePreview() {
  try {
    if (!prevR) { prevR = new THREE.WebGLRenderer({ canvas: $('prev'), antialias: true, alpha: true }); prevR.setPixelRatio(Math.min(devicePixelRatio, 2)); prevR.setSize(260, $('prev').clientHeight || 150, false); prevScene = new THREE.Scene(); prevScene.add(new THREE.HemisphereLight(0xffffff, 0x444033, 2)); const dl = new THREE.DirectionalLight(0xffffff, 2); dl.position.set(3, 5, 4); prevScene.add(dl); prevCam = new THREE.PerspectiveCamera(35, 260 / 150, 0.1, 50); prevCam.position.set(4.5, 3.2, 5.5); prevCam.lookAt(0, 0.8, 0); }
    if (prevGrp) prevScene.remove(prevGrp); prevGrp = new THREE.Group(); const g = unitGeo(dsg, myPal()); prevGrp.add(new THREE.Mesh(g.body, matUnit)); const t = new THREE.Mesh(g.tur, matUnit); t.position.y = g.turY; prevGrp.add(t); if (g.legGeo) for (const h of g.hips) { const l = new THREE.Mesh(g.legGeo, matUnit); l.position.set(h[0], h[1], h[2]); prevGrp.add(l); } if (g.rotors) for (const r of g.rotors) { const bl = new THREE.Mesh(g.bladeGeo, matUnit); bl.position.set(r[0], r[1], r[2]); prevGrp.add(bl); } if (CH[dsg.ch].only) prevGrp.scale.setScalar(1.8); prevGrp.position.x = -1.6; prevScene.add(prevGrp);
  } catch (e) { prevR = null; }
}

// minimap: a military radar screen — dark phosphor terrain, range rings, rotating sweep, red blinking battle spots
const mini = $('mini'), mctx = mini.getContext('2d'); const MS = 220; let miniBg;
mini.width = mini.height = 240;
function buildMiniBg() {
  const c = document.createElement('canvas'); c.width = c.height = MS; const g = c.getContext('2d'); const img = g.createImageData(MS, MS);
  const hs = []; for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) hs.push(heightAt((i / MS - 0.5) * MAP, (j / MS - 0.5) * MAP));
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) { const k = j * MS + i, h = hs[k];
    const hx = i < MS - 1 ? hs[k + 1] - h : 0, hz = j < MS - 1 ? hs[k + MS] - h : 0; const shade = clamp(0.5 + (hx + hz) * 0.25, 0.15, 1);   // hill shading
    const contour = Math.abs((h / 4) - Math.round(h / 4)) < 0.06 ? 1 : 0;                                                                // height lines every 4 m
    const v = clamp(0.18 + h * 0.012, 0.08, 0.55) * shade + contour * 0.18; const q = k * 4;
    img.data[q] = 10 + v * 40; img.data[q + 1] = 30 + v * 150; img.data[q + 2] = 18 + v * 60; img.data[q + 3] = 255; }
  g.putImageData(img, 0, 0);
  g.fillStyle = 'rgba(120,200,120,.35)'; for (const o of OBST) { if (o.mtn) continue; g.beginPath(); g.arc((o.x / MAP + 0.5) * MS, (o.z / MAP + 0.5) * MS, Math.max(0.6, o.r / MAP * MS), 0, TAU); g.fill(); }
  miniBg = c;
}
let miniView = null, miniViewT = 0, sweep = 0, blink = 0;
function drawMini(dt) {
  const W = mini.width, R = W / 2; sweep = (sweep + dt * 1.6) % TAU; blink += dt;
  mctx.save(); mctx.clearRect(0, 0, W, W); mctx.beginPath(); mctx.arc(R, R, R, 0, TAU); mctx.clip();
  mctx.fillStyle = '#04100a'; mctx.fillRect(0, 0, W, W);
  mctx.save(); mctx.translate(R, R); mctx.rotate(cam.yaw); mctx.translate(-R, -R);
  mctx.globalAlpha = 0.95; mctx.drawImage(miniBg, 0, 0, W, W); mctx.globalAlpha = 1; const k = W / MAP; const P = (x) => (x + HALF) * k;
  for (const w of WELLS) { mctx.fillStyle = w.pump ? TEAMC[w.pump.pal].mini : '#0a0a0a'; mctx.strokeStyle = '#6a8a6a'; mctx.lineWidth = 1; mctx.beginPath(); mctx.arc(P(w.x), P(w.z), 2.6, 0, TAU); mctx.fill(); mctx.stroke(); }
  // your base: soft zone around the HQ and a gold command star
  for (const e of ents) if (e.alive && e.type === 'hq' && e.team === 0) { const x = P(e.x), z = P(e.z);
    const gr = mctx.createRadialGradient(x, z, 0, x, z, 22); gr.addColorStop(0, 'rgba(90,200,255,.35)'); gr.addColorStop(1, 'rgba(90,200,255,0)'); mctx.fillStyle = gr; mctx.beginPath(); mctx.arc(x, z, 22, 0, TAU); mctx.fill();
    mctx.strokeStyle = 'rgba(140,220,255,.7)'; mctx.lineWidth = 1; mctx.setLineDash([3, 3]); mctx.beginPath(); mctx.arc(x, z, 16, 0, TAU); mctx.stroke(); mctx.setLineDash([]); }
  for (const e of ents) { if (!e.alive) continue; const x = P(e.x), z = P(e.z), c = e.selected ? '#ffffff' : e.team === 1 ? '#c8643c' : TEAMC[e.pal].mini;
    if (e.kind === 'bld') { const s = e.type === 'citadel' ? 9 : e.type === 'wall' || e.type === 'pwall' ? 3 : 5; mctx.fillStyle = c; mctx.fillRect(x - s / 2, z - s / 2, s, s); mctx.strokeStyle = 'rgba(0,0,0,.7)'; mctx.lineWidth = 1; mctx.strokeRect(x - s / 2, z - s / 2, s, s); }
    else { mctx.fillStyle = c; mctx.beginPath(); mctx.arc(x, z, flying(e) ? 1.8 : 2.2, 0, TAU); mctx.fill(); } }
  for (const e of ents) if (e.alive && e.type === 'hq' && e.team === 0) { const x = P(e.x), z = P(e.z); mctx.fillStyle = '#ffd23a'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.2; mctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, r = i % 2 ? 3 : 7.5; mctx.lineTo(x + Math.cos(a) * r, z + Math.sin(a) * r); } mctx.closePath(); mctx.fill(); mctx.stroke(); }
  // battles: red blinking dot with an expanding ring
  for (let i = BATTLES.length - 1; i >= 0; i--) { const b = BATTLES[i]; b.t -= dt; if (b.t <= 0) { BATTLES.splice(i, 1); continue; }
    const x = P(b.x), z = P(b.z), on = Math.sin(blink * 10) > -0.2, ph = (blink * 1.4 + i * 0.3) % 1, a = Math.min(1, b.t / 1.5);
    mctx.strokeStyle = `rgba(255,50,40,${(1 - ph) * a})`; mctx.lineWidth = 2.5; mctx.beginPath(); mctx.arc(x, z, 6 + ph * 18, 0, TAU); mctx.stroke();
    if (on) { mctx.fillStyle = `rgba(255,40,30,${a})`; mctx.shadowColor = '#ff2010'; mctx.shadowBlur = 8; mctx.beginPath(); mctx.arc(x, z, 5.5 + Math.min(3, b.n / 10), 0, TAU); mctx.fill(); mctx.shadowBlur = 0; mctx.fillStyle = `rgba(255,230,210,${a})`; mctx.beginPath(); mctx.arc(x, z, 2, 0, TAU); mctx.fill(); } }
  for (let i = pings.length - 1; i >= 0; i--) { const p = pings[i]; p.t -= dt; if (p.t <= 0) { pings.splice(i, 1); continue; } mctx.strokeStyle = 'rgba(255,80,40,' + p.t / 2 + ')'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(P(p.x), P(p.z), (2 - p.t) * 16 + 4, 0, TAU); mctx.stroke(); }
  miniViewT -= dt; if (miniViewT <= 0) { miniViewT = 0.2; const pts = [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]].map(p => screenToGround(p[0], p[1])); miniView = pts.every(p => p) ? pts : null; }
  if (miniView) { mctx.strokeStyle = 'rgba(230,255,230,.85)'; mctx.lineWidth = 1.4; mctx.beginPath(); miniView.forEach((p, i) => i ? mctx.lineTo(P(p.x), P(p.z)) : mctx.moveTo(P(p.x), P(p.z))); mctx.closePath(); mctx.stroke(); }
  mctx.restore();
  // radar overlay (screen-fixed): range rings, cross hairs, bearing ticks, rotating sweep with a fading trail
  mctx.strokeStyle = 'rgba(110,255,140,.22)'; mctx.lineWidth = 1;
  for (const f of [0.33, 0.66]) { mctx.beginPath(); mctx.arc(R, R, R * f, 0, TAU); mctx.stroke(); }
  mctx.beginPath(); mctx.moveTo(R, 4); mctx.lineTo(R, W - 4); mctx.moveTo(4, R); mctx.lineTo(W - 4, R); mctx.stroke();
  mctx.strokeStyle = 'rgba(140,255,160,.55)'; for (let i = 0; i < 36; i++) { const a = i / 36 * TAU, l = i % 9 === 0 ? 10 : i % 3 === 0 ? 6 : 3; mctx.beginPath(); mctx.moveTo(R + Math.cos(a) * (R - 1), R + Math.sin(a) * (R - 1)); mctx.lineTo(R + Math.cos(a) * (R - l), R + Math.sin(a) * (R - l)); mctx.stroke(); }
  if (mctx.createConicGradient) { const cg = mctx.createConicGradient(sweep - 1.2, R, R); cg.addColorStop(0, 'rgba(80,255,120,0)'); cg.addColorStop(0.19, 'rgba(80,255,120,.22)'); cg.addColorStop(0.191, 'rgba(80,255,120,0)'); cg.addColorStop(1, 'rgba(80,255,120,0)');
    mctx.fillStyle = cg; mctx.fillRect(0, 0, W, W); }
  mctx.strokeStyle = 'rgba(150,255,170,.85)'; mctx.lineWidth = 1.6; mctx.beginPath(); mctx.moveTo(R, R); mctx.lineTo(R + Math.cos(sweep) * R, R + Math.sin(sweep) * R); mctx.stroke();
  const vg = mctx.createRadialGradient(R, R, R * 0.7, R, R, R); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); mctx.fillStyle = vg; mctx.fillRect(0, 0, W, W);   // glass vignette
  mctx.restore();
}
function miniTap(e) { const r = mini.getBoundingClientRect(); let px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5; const c = Math.cos(-cam.yaw), s = Math.sin(-cam.yaw); const x = px * c - py * s, y = px * s + py * c; cam.x = x * MAP; cam.z = y * MAP; }
let miniDown = false;
mini.addEventListener('pointerdown', e => { miniDown = true; mini.setPointerCapture(e.pointerId); miniTap(e); });
mini.addEventListener('pointermove', e => { if (miniDown) miniTap(e); });
mini.addEventListener('pointerup', () => miniDown = false);

// overlay
const ov = $('ov'), og = ov.getContext('2d');
function drawOverlay() {
  og.clearRect(0, 0, ov.width, ov.height);
  for (const e of ents) {
    if (!e.alive) continue; const show = e.selected || e.hp < e.maxHp - 0.5 || (e.kind === 'bld' && !e.complete); if (!show && !e.rank) continue;
    const p = toScreen(e.x, e.y + e.h + 0.7, e.z); if (p.z > 1 || p.x < -50 || p.x > innerWidth + 50 || p.y < -20 || p.y > innerHeight + 20) continue;
    if (e.rank) { og.fillStyle = '#ffd23a'; og.strokeStyle = '#000a'; og.lineWidth = 1; for (let k = 0; k < e.rank; k++) { const cx = p.x + (e.kind === 'bld' ? 30 : 22), cy = p.y + 6 - k * 6; og.beginPath(); og.moveTo(cx - 6, cy); og.lineTo(cx, cy - 4.5); og.lineTo(cx + 6, cy); og.lineTo(cx + 6, cy + 2.6); og.lineTo(cx, cy - 1.9); og.lineTo(cx - 6, cy + 2.6); og.closePath(); og.fill(); og.stroke(); } }
    if (e.selected) { const c = toScreen(e.x, e.y + e.h * 0.45, e.z), q = toScreen(e.x + e.r * 1.25, e.y + e.h * 0.45, e.z); const hw = clamp(Math.hypot(q.x - c.x, q.y - c.y), 10, 90) * 1.1, hh = hw * 0.85, k = Math.max(4, hw * 0.35);
      og.strokeStyle = e.team === 1 ? '#ff7050' : '#e8ffe0'; og.lineWidth = 1.6; og.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = c.x + sx * hw, y = c.y + sy * hh; og.moveTo(x - sx * k, y); og.lineTo(x, y); og.lineTo(x, y - sy * k); } og.stroke(); }
    if (!show) continue;
    const w = e.kind === 'bld' ? 46 : 28; const r = clamp(e.hp / e.maxHp, 0, 1);
    og.fillStyle = 'rgba(0,0,0,.6)'; og.fillRect(p.x - w / 2 - 1, p.y - 1, w + 2, 6);
    og.fillStyle = e.team === 1 ? (r > 0.5 ? '#e05a3a' : '#a02010') : (r > 0.5 ? '#7fd04a' : r > 0.25 ? '#e0b030' : '#d04020'); og.fillRect(p.x - w / 2, p.y, w * r, 4);
    if (e.kind === 'bld' && !e.complete) { og.fillStyle = '#3f9fe0'; og.fillRect(p.x - w / 2, p.y + 6, w * e.built, 3); }
    if (e.kind === 'unit' && e.team === 0 && e.st.w.dmg > 0) {   // white reload line under the health bar
      const k = e.cdMax > 0 ? clamp(1 - e.cd / e.cdMax, 0, 1) : 1;
      og.fillStyle = 'rgba(0,0,0,.7)'; og.fillRect(p.x - w / 2 - 1, p.y + 4, w + 2, 4);
      og.fillStyle = k >= 1 ? '#ffffff' : '#d8d8d8'; og.fillRect(p.x - w / 2, p.y + 5, w * k, 2);
      og.strokeStyle = 'rgba(255,255,255,.35)'; og.lineWidth = 1; og.strokeRect(p.x - w / 2 - 1.5, p.y - 1.5, w + 3, 10); }
  }
  if (gesture && gesture.type === 'box') { og.strokeStyle = '#7fff7f'; og.lineWidth = 1.5; og.fillStyle = 'rgba(120,255,120,.12)'; const x = Math.min(gesture.sx, gesture.x), y = Math.min(gesture.sy, gesture.y), w = Math.abs(gesture.x - gesture.sx), h = Math.abs(gesture.y - gesture.sy); og.fillRect(x, y, w, h); og.strokeRect(x, y, w, h); }
}
// selection rings
const ringGeo = new THREE.RingGeometry(1, 1.18, 28).rotateX(-Math.PI / 2);
const ringMats = [new THREE.MeshBasicMaterial({ color: 0x80ff80, transparent: true, opacity: 0.9, depthWrite: false }), new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.9, depthWrite: false })];
const rings = []; for (let i = 0; i < 60; i++) { const m = new THREE.Mesh(ringGeo, ringMats[0]); m.visible = false; scene.add(m); rings.push(m); }
function updRings() { let i = 0; for (const e of sel) { if (i >= rings.length) break; if (!e.alive) continue; const m = rings[i++]; m.material = ringMats[e.team]; m.visible = true; m.position.set(e.x, (e.kind === 'unit' ? heightAt(e.x, e.z) : e.y) + 0.15, e.z); m.scale.setScalar(e.r * 1.25); } for (; i < rings.length; i++) rings[i].visible = false; }

// well flames
function updWells(dt) { for (const w of WELLS) { if (w.pump) continue; w.fxT -= dt; if (w.fxT <= 0) { w.fxT = 0.09; fx('flame', w.x + rand(-0.6, 0.6), w.h + 0.6, w.z + rand(-0.6, 0.6), 1); if (Math.random() < 0.25) fx('smoke', w.x, w.h + 2.5, w.z, 0.9); } } }

// ================= AUDIO (procedural, original) =================
const AU = { ctx: null, music: true, sfx: true, heat: 0, step: 0, nextT: 0 };
const BPM = 84, STEP = 60 / BPM / 4;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const PROG_A = [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]];
const PROG_B = [[50, 53, 57], [48, 52, 55], [46, 50, 53], [45, 49, 52]];
const SCALE = [62, 64, 65, 67, 69, 70, 72, 74];
function audioInit() {
  if (AU.ctx) { AU.ctx.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  let ctx; try { ctx = new AC({ latencyHint: 'playback' }); } catch (e) { ctx = new AC(); } AU.ctx = ctx;   // larger audio buffer: no crackle when the phone is busy drawing
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ctx.destination);
  AU.master = ctx.createGain(); AU.master.gain.value = 0.9; AU.master.connect(comp);
  AU.mus = ctx.createGain(); AU.mus.gain.value = 0.55; AU.mus.connect(AU.master);
  AU.sfxG = ctx.createGain(); AU.sfxG.gain.value = 0.7; AU.sfxG.connect(AU.master);
  const len = Math.round(ctx.sampleRate * 1.1), ir = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2); }   // short reverb: a long one overloads phone audio
  AU.rev = ctx.createConvolver(); AU.rev.buffer = ir; const rg = ctx.createGain(); rg.gain.value = 0.5; AU.rev.connect(rg); rg.connect(AU.mus);
  AU.dly = ctx.createDelay(1); AU.dly.delayTime.value = STEP * 3; const fb = ctx.createGain(); fb.gain.value = 0.38; AU.dly.connect(fb); fb.connect(AU.dly); const dl = ctx.createGain(); dl.gain.value = 0.5; AU.dly.connect(dl); dl.connect(AU.mus);
  AU.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const nd = AU.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const n = ctx.createBufferSource(); n.buffer = AU.noise; n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.7; const wg = ctx.createGain(); wg.gain.value = 0.05; const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 200; lfo.connect(lg); lg.connect(bp.frequency); n.connect(bp); bp.connect(wg); wg.connect(AU.mus); n.start(); lfo.start();
  AU.nextT = ctx.currentTime + 0.1; setInterval(schedule, 120); setTimeout(() => { if (!SB.click) buildSfx(); }, 30);
}
function schedule() { const ctx = AU.ctx; if (!ctx || ctx.state !== 'running') return; if (AU.nextT < ctx.currentTime) AU.nextT = ctx.currentTime + 0.05; while (AU.nextT < ctx.currentTime + 1.0) {   // music is planned 1 s ahead so a slow frame never makes it stutter
 if (AU.music && !S.paused) playStep(AU.step, AU.nextT); AU.nextT += STEP; AU.step++; } }
function env(g, t, a, peak, dur, rel) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + Math.max(a, dur)); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, dur) + rel); }
function playStep(s, t) {
  const ctx = AU.ctx; const bar = Math.floor(s / 16), st = s % 16, sec = Math.floor(bar / 8) % 4;
  const prog = sec === 2 ? PROG_B : PROG_A; const ch = prog[Math.floor(bar / 2) % 4]; const heat = AU.heat;
  if (st === 0 && bar % 2 === 0) pad(ch, t, STEP * 32);
  const root = ch[0] - 12;
  if (heat > 0.35) { if (st % 2 === 0) bass(root + (st === 14 ? 7 : 0), t, STEP * 1.5, 0.14); } else if (st === 0 || st === 10) bass(root, t, STEP * (st === 0 ? 9 : 5), 0.18);
  if (sec === 1 || sec === 3 || heat > 0.5) { if (st % 2 === 0 || heat > 0.7) { const pat = [0, 1, 2, 1, 0, 2, 1, 2]; arp(ch[pat[(st >> 1) % 8]] + ((st % 8 < 4) ? 12 : 24), t); } }
  if (sec === 2 && st % 8 === 0 && Math.random() < 0.65) lead(pick(SCALE) + (Math.random() < 0.3 ? 12 : 0), t, STEP * rand(4, 8));
  if (heat > 0.3) { if (st === 0 || st === 6 || st === 10) kick(t); if (st === 4 || st === 12) snare(t); if (st % 2 === 1) hat(t, 0.04 + heat * 0.03); }
  else if (st === 0 && bar % 4 === 0) boom(t);
}
function osc(type, f, t, dur) { const o = AU.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur); return o; }
function pad(ch, t, dur) {
  const ctx = AU.ctx; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(350, t); f.frequency.linearRampToValueAtTime(900 + AU.heat * 800, t + dur * 0.5); f.frequency.linearRampToValueAtTime(400, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.055, t + 2.5); g.gain.setValueAtTime(0.055, t + dur - 1); g.gain.linearRampToValueAtTime(0.0001, t + dur + 2);
  f.connect(g); g.connect(AU.mus); g.connect(AU.rev);
  for (const n of ch) for (const det of [-8, 8]) { const o = osc('sawtooth', mtof(n + 12), t, dur + 2.2); o.detune.value = det; o.connect(f); }
  const sub = osc('sine', mtof(ch[0]), t, dur + 2.2); const sg = ctx.createGain(); sg.gain.value = 0.6; sub.connect(sg); sg.connect(f);
}
function bass(n, t, dur, vol) { const ctx = AU.ctx; const o = osc('sawtooth', mtof(n), t, dur + 0.4); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; const g = ctx.createGain(); env(g, t, 0.01, vol, dur * 0.6, 0.3); o.connect(f); f.connect(g); g.connect(AU.mus); }
function arp(n, t) { const ctx = AU.ctx; const o = osc('triangle', mtof(n), t, 0.4); const g = ctx.createGain(); env(g, t, 0.005, 0.04, 0.02, 0.25); o.connect(g); g.connect(AU.dly); g.connect(AU.mus); }
function lead(n, t, dur) { const ctx = AU.ctx; const o = osc('sine', mtof(n), t, dur + 1); const l = osc('sine', 5, t, dur + 1); const lg = ctx.createGain(); lg.gain.value = 10; l.connect(lg); lg.connect(o.detune); const g = ctx.createGain(); env(g, t, 0.3, 0.05, dur * 0.7, 0.8); o.connect(g); g.connect(AU.mus); g.connect(AU.rev); }
function kick(t) { const ctx = AU.ctx; const o = osc('sine', 130, t, 0.4); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); const g = ctx.createGain(); env(g, t, 0.003, 0.45, 0.02, 0.3); o.connect(g); g.connect(AU.mus); }
function noiseSrc(t, dur) { const s = AU.ctx.createBufferSource(); s.buffer = AU.noise; s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05); return s; }
function snare(t) { const ctx = AU.ctx; const s = noiseSrc(t, 0.25); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1200; const g = ctx.createGain(); env(g, t, 0.002, 0.14, 0.01, 0.15); s.connect(f); f.connect(g); g.connect(AU.mus); g.connect(AU.rev); }
function hat(t, v) { const ctx = AU.ctx; const s = noiseSrc(t, 0.06); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = ctx.createGain(); env(g, t, 0.001, v, 0.005, 0.04); s.connect(f); f.connect(g); g.connect(AU.mus); }
function boom(t) { const ctx = AU.ctx; const o = osc('sine', 60, t, 2.5); o.frequency.exponentialRampToValueAtTime(30, t + 2); const g = ctx.createGain(); env(g, t, 0.01, 0.3, 0.05, 2); o.connect(g); g.connect(AU.mus); g.connect(AU.rev); }
// ---- realistic procedural sound effects (pre-rendered once into buffers) ----
const SB = {};
function buildSfx() {
  const ctx = AU.ctx, SR = ctx.sampleRate, TAU2 = Math.PI * 2;
  const lpA = f => 1 - Math.exp(-TAU2 * f / SR);
  const W = () => Math.random() * 2 - 1;
  const mk = (dur, fn, drive = 1.2) => {
    const n = Math.floor(dur * SR), b = ctx.createBuffer(1, n, SR), d = b.getChannelData(0); let pk = 1e-6;
    for (let i = 0; i < n; i++) { const v = Math.tanh(fn(i / SR, i) * drive); d[i] = v; pk = Math.max(pk, Math.abs(v)); }
    const fade = Math.min(n, SR * 0.02); for (let i = 0; i < n; i++) { d[i] /= pk; if (i > n - fade) d[i] *= (n - i) / fade; }
    return b;
  };
  // filters as closures
  const LP = () => { let y = 0; return (x, f) => (y += lpA(f) * (x - y)); };
  const BR = () => { let y = 0; return () => (y = (y + 0.02 * W()) / 1.02) * 3.5; }; // brown noise
  // gun crack + body + low thump
  const gun = (dur, crackDecay, bodyF0, bodyF1, bodyDecay, thumpF0, thumpF1, thumpAmp, rumbleAmp) => { const l1 = LP(), l2 = LP(), br = BR(); let ph = 0;
    return mk(dur, t => { const crack = W() * Math.exp(-t * crackDecay);
      const bf = bodyF1 + (bodyF0 - bodyF1) * Math.exp(-t * 8); const body = l1(W(), bf) * Math.exp(-t * bodyDecay) * 2.2;
      const tf = thumpF1 + (thumpF0 - thumpF1) * Math.exp(-t * 12); ph += TAU2 * tf / SR; const thump = Math.sin(ph) * Math.exp(-t * 7) * thumpAmp;
      const rum = l2(br(), 180) * Math.exp(-t * 2.2) * rumbleAmp; return crack * 0.9 + body + thump + rum; }, 1.6); };
  SB.cannon = [gun(1.8, 220, 3200, 160, 6, 75, 34, 1.1, 0.9), gun(1.8, 260, 2800, 140, 5.5, 68, 30, 1.2, 1.0)];
  SB.mg = [0, 1, 2].map(k => { const l = LP(), l2 = LP(); return mk(0.22, t => { const crack = W() * Math.exp(-t * (380 + k * 40)); const body = l(W(), 2200 - k * 300) * Math.exp(-t * 38) * 1.6; const thump = Math.sin(TAU2 * (130 + k * 15) * t) * Math.exp(-t * 45) * 0.6; const tail = l2(W(), 700) * Math.exp(-t * 14) * 0.35; const bolt = t > 0.05 && t < 0.058 ? W() * 0.35 : 0; return crack + body + thump + tail + bolt; }, 1.8); });
  { const l = LP(), l2 = LP(), br = BR(); SB.rocket = mk(1.4, t => { const pop = W() * Math.exp(-t * 120) * 0.8; const att = Math.min(1, t / 0.04); const f = 900 + 3200 * Math.exp(-t * 2.5); const hiss = (l2(W(), f) - l(W(), 300) * 0.5) * att * Math.exp(-t * 2.4) * 1.4; const roar = br() * att * Math.exp(-t * 2.8) * 0.6; return pop + hiss + roar; }); }
  const boom = (dur, decay, f0, f1, low, debris) => { const l = LP(), l2 = LP(), br = BR(); let ph = 0;
    return mk(dur, t => { const crack = W() * Math.exp(-t * 90) * 0.9; const f = f1 + (f0 - f1) * Math.exp(-t * 3); const rum = l(br() * 0.7 + W() * 0.3, f) * Math.exp(-t * decay) * 2.4; ph += TAU2 * (low * (0.6 + 0.4 * Math.exp(-t * 4))) / SR; const sub = Math.sin(ph) * Math.exp(-t * decay * 1.3) * 0.9;
      const deb = t > 0.15 && Math.random() < debris * Math.exp(-t * 2) ? W() * 0.6 : 0; const dd = l2(deb, 2500) * 1.5; return crack + rum + sub + dd; }, 1.5); };
  SB.boom = [boom(2.4, 2.2, 1600, 120, 55, 0.004), boom(2.4, 2.0, 1400, 100, 48, 0.005)];
  SB.bigboom = [boom(4.2, 1.15, 1300, 70, 40, 0.007)];
  { const l = LP(); const P = [[440, 6], [1187, 9], [1993, 13], [3121, 18], [4470, 24]]; SB.hit = mk(0.7, t => { let s = W() * Math.exp(-t * 90) * 0.7 + l(W(), 900) * Math.exp(-t * 18) * 0.8; for (const [f, d] of P) s += Math.sin(TAU2 * f * t + f) * Math.exp(-t * d) * 0.22; return s; }); }
  // electric arc welding: steady mains buzz + sizzling arc, smooth fade, no knocks
  { const l = LP(), l2 = LP(); let env = 0.6, tgt = 0.6; SB.weld = [0, 1, 2].map(k => mk(0.9, (t, i) => { if (i % 220 === 0) tgt = 0.45 + Math.random() * 0.55; env += (tgt - env) * 0.004;
      const f0 = 100 + k * 3; let buzz = 0; for (let h = 1; h <= 7; h += 2) buzz += Math.sin(TAU2 * f0 * h * t) / h; buzz = Math.tanh(buzz * 2.2) * 0.35;
      const hiss = (W() - l(W(), 2200)) * 0.55; const sizzle = l2((Math.random() < 0.004 ? W() * 3 : 0), 6000) * 0.8;
      const fade = Math.min(1, t / 0.12) * Math.min(1, (0.9 - t) / 0.2); return (buzz + hiss * env + sizzle) * fade * 0.8; }, 1)); }
  // new weapons
  { let ph = 0; const l = LP(); SB.rail = mk(1.1, t => { if (t < 0.12) { ph += TAU2 * (300 + 2600 * (t / 0.12) ** 2) / SR; return Math.sin(ph) * (t / 0.12) * 0.55 + l(W(), 6000) * 0.1; } const u = t - 0.12;
    return W() * Math.exp(-u * 260) * 1.5 + Math.sin(TAU2 * 1830 * u) * Math.exp(-u * 6) * 0.22 + Math.sin(TAU2 * 2710 * u) * Math.exp(-u * 8) * 0.15 + Math.sin(TAU2 * 58 * u) * Math.exp(-u * 9) * 0.9 + l(W(), 900) * Math.exp(-u * 4) * 0.5; }, 1.6); }
  { const l = LP(), l2 = LP(); let ph = 0; SB.emp = mk(0.55, t => { ph += TAU2 * (200 + 2800 * Math.exp(-t * 9)) / SR; const buzz = Math.sign(Math.sin(TAU2 * 118 * t)) * 0.35 + Math.sign(Math.sin(TAU2 * 237 * t)) * 0.15;
    const crackle = l2(Math.random() < 0.02 ? W() * 4 : 0, 7000); return (buzz + Math.sin(ph) * 0.45 + crackle + l(W(), 4000) * 0.3) * Math.min(1, t * 400) * Math.exp(-t * 6); }, 1.4); }
  { const l = LP(); let ph = 0; SB.sonic = mk(0.8, t => { ph += TAU2 * (62 + 46 * Math.exp(-t * 5)) / SR; const am = 0.6 + 0.4 * Math.sin(TAU2 * 13 * t); return (Math.sin(ph) * 1.1 + Math.sin(ph * 2) * 0.3 + l(W(), 380) * 0.5) * am * Math.min(1, t * 60) * Math.exp(-t * 3.6); }, 1.8); }
  { const l = LP(), l2 = LP(); SB.cryo = mk(0.6, t => { const hiss = (W() - l(W(), 2600)) * 0.9; const ice = l2(Math.random() < 0.012 ? W() * 3 : 0, 9000); return (hiss + ice) * Math.min(1, t * 40) * Math.exp(-t * 4.5); }, 1.2); }
  SB.gatling = [0, 1].map(k => { const l = LP(); return mk(0.1, t => W() * Math.exp(-t * (650 + k * 60)) + l(W(), 2800 - k * 300) * Math.exp(-t * 60) * 1.3 + Math.sin(TAU2 * (190 + k * 20) * t) * Math.exp(-t * 70) * 0.5, 1.8); });
  { const l = LP(), l2 = LP(); SB.twinmg = mk(0.26, t => { const sh = u => u < 0 ? 0 : W() * Math.exp(-u * 420) + l(W(), 1900) * Math.exp(-u * 36) * 1.3 + Math.sin(TAU2 * 110 * u) * Math.exp(-u * 40) * 0.7; return sh(t) + sh(t - 0.045) * 0.9 + l2(W(), 600) * Math.exp(-t * 12) * 0.3; }, 1.8); }
  { const l = LP(), l2 = LP(); SB.sniper = mk(1.4, t => { const crack = W() * Math.exp(-t * 520) * 1.6 + Math.sin(TAU2 * 150 * t) * Math.exp(-t * 28) * 0.8; const echo = t > 0.22 ? l(W(), 1300) * Math.exp(-(t - 0.22) * 4.5) * 0.4 : 0; const echo2 = t > 0.55 ? l2(W(), 700) * Math.exp(-(t - 0.55) * 4) * 0.25 : 0; return crack + echo + echo2; }, 1.7); }
  SB.siege = [gun(2.8, 150, 2400, 100, 3.6, 52, 22, 1.6, 1.5)];
  SB.frag = [gun(1.4, 320, 4200, 220, 7.5, 95, 42, 0.9, 0.6)];
  { const l = LP(), l2 = LP(), br = BR(); SB.atgm = mk(1.8, t => { const thump = Math.sin(TAU2 * 52 * t) * Math.exp(-t * 14) * 1.1 + W() * Math.exp(-t * 90) * 0.8; const att = Math.min(1, t / 0.06); const whoosh = (l2(W(), 500 + 2200 * Math.exp(-t * 1.6)) - l(W(), 200) * 0.4) * att * Math.exp(-t * 1.7) * 1.3; return thump + whoosh + br() * att * Math.exp(-t * 2) * 0.5; }); }
  { const l = LP(), l2 = LP(); SB.aamsl = mk(1.1, t => { const att = Math.min(1, t / 0.03); return W() * Math.exp(-t * 140) * 0.6 + (l2(W(), 1500 + 4500 * Math.exp(-t * 3)) - l(W(), 400) * 0.5) * att * Math.exp(-t * 3) * 1.4; }); }
  { const l = LP(); SB.click = mk(0.04, t => l(W(), 2500) * 0.7 * Math.exp(-t * 160), 1); }
  { const l = LP(), l2 = LP(); SB.ack = mk(0.32, t => { const radio = (l(W(), 3200) - l2(W(), 900)) * (t < 0.06 || t > 0.24 ? 0.9 : 0.12); return radio; }, 1); }
  { const l = LP(); let ph = 0; SB.laser = mk(0.45, t => { const f = 600 + 2600 * Math.exp(-t * 9); ph += TAU2 * (f + 180 * Math.sin(TAU2 * 55 * t)) / SR; return (Math.sin(ph) * 0.8 + Math.sin(ph * 1.5) * 0.3 + l(W(), 5000) * 0.25) * Math.min(1, t * 300) * Math.exp(-t * 7); }, 1.3); }
  { const l = LP(), l2 = LP(), br = BR(); SB.flame = mk(0.4, t => (l(W(), 1400) * 1.4 + l2(br(), 200) * 0.8 + (Math.random() < 0.02 ? W() * 0.5 : 0)) * Math.min(1, t * 60) * Math.exp(-t * 5)); }
  // ---- artillery: each weapon has its own firing sound
  { const l = LP(); let ph = 0; SB.art_mortar = mk(0.7, t => { ph += TAU2 * (60 + 140 * Math.exp(-t * 18)) / SR; return Math.sin(ph) * Math.exp(-t * 9) * 1.2 + l(W(), 900) * Math.exp(-t * 14) * 0.9 + W() * Math.exp(-t * 300) * 0.5; }); }
  { const l = LP(); SB.art_rmortar = mk(0.5, t => { const k = Math.floor(t / 0.12), tt = t - k * 0.12; return k < 3 ? (Math.sin(TAU2 * (90 + 120 * Math.exp(-tt * 25)) * tt) * Math.exp(-tt * 20) + l(W(), 1100) * Math.exp(-tt * 22) * 0.7) : 0; }); }
  SB.art_how = gun(2.6, 160, 2200, 90, 3.6, 60, 26, 1.5, 1.4);
  SB.art_rhow = gun(1.6, 240, 2600, 120, 5, 70, 32, 1.1, 0.9);
  SB.art_hhow = gun(4, 90, 1600, 60, 2.2, 46, 20, 2, 2);
  { const l = LP(), l2 = LP(); SB.art_inc = mk(1.8, t => { const b = l(W(), 1400) * Math.exp(-t * 5) * 1.4 + Math.sin(TAU2 * (55 + 40 * Math.exp(-t * 10)) * t) * Math.exp(-t * 5); const whoosh = l2(W(), 600 + 2400 * Math.exp(-t * 3)) * Math.min(1, t * 8) * Math.exp(-t * 2.2) * 0.9; return b + whoosh; }); }
  { const l = LP(); let ph = 0; SB.art_emp = mk(1.2, t => { ph += TAU2 * (300 + 1800 * Math.exp(-t * 6) + 120 * Math.sin(TAU2 * 30 * t)) / SR; const zap = (Math.random() < 0.06 ? W() : 0) * Math.exp(-t * 3); return Math.sin(ph) * 0.5 * Math.exp(-t * 3) + zap * 1.4 + Math.sin(TAU2 * 70 * t) * Math.exp(-t * 12) * 0.8 + l(W(), 700) * Math.exp(-t * 18); }); }
  { const l = LP(); let ph = 0; SB.art_plasma = mk(1.4, t => { ph += TAU2 * (200 + 900 * (1 - Math.exp(-t * 4))) / SR; const crackle = (Math.random() < 0.03 ? W() : 0) * Math.exp(-t * 2); return (Math.sin(ph) + 0.5 * Math.sin(ph * 2.02)) * Math.min(1, t * 10) * Math.exp(-t * 2.4) * 0.6 + crackle + l(W(), 500) * Math.exp(-t * 10) * 1.2; }); }
  { const l = LP(), l2 = LP(); SB.art_salvo = mk(1.3, t => { let s = 0; for (let k = 0; k < 4; k++) { const tt = t - k * 0.12; if (tt > 0) s += (W() * Math.exp(-tt * 140) * 0.6 + l(W(), 3000 * Math.exp(-tt * 2)) * Math.exp(-tt * 4) * 0.6); } return s + l2(W(), 250) * Math.exp(-t * 3) * 0.6; }); }
  { const l = LP(), l2 = LP(), br = BR(); SB.art_ball = mk(4, t => { const ign = W() * Math.exp(-t * 40) * 0.8; const roar = (l(br(), 220) * 1.6 + l2(W(), 1400) * 0.5) * Math.min(1, t * 2.5) * Math.exp(-t * 0.9); return ign + roar; }, 1.6); }
  // ---- impacts: every projectile lands with its own explosion (blast + sub thump + dirt/debris rain)
  const blast = (dur, o) => { const l = LP(), l2 = LP(), l3 = LP(), br = BR(); let ph = 0;
    return mk(dur, t => { const crack = W() * Math.exp(-t * o.crack) * o.ca;
      const f = o.f1 + (o.f0 - o.f1) * Math.exp(-t * 4); const body = l(br() * 0.6 + W() * 0.4, f) * Math.exp(-t * o.decay) * 2.2;
      ph += TAU2 * o.sub * (0.55 + 0.45 * Math.exp(-t * 5)) / SR; const sub = Math.sin(ph) * Math.exp(-t * o.decay * 1.4) * o.sa;
      const t2 = t - o.dd; const deb = t2 > 0 && Math.random() < o.deb * Math.exp(-t2 * 2.5) ? W() : 0;
      const dirt = l2(deb, 3500) * 1.6 + (t2 > 0 ? l3(W(), 1800) * Math.exp(-t2 * 3) * o.sand * Math.min(1, t2 * 10) : 0);
      return crack + body + sub + dirt; }, 1.5); };
  SB.imp_shell = [blast(1.6, { crack: 160, ca: 1, f0: 2600, f1: 150, decay: 4, sub: 65, sa: 0.8, dd: 0.12, deb: 0.006, sand: 0.25 }), blast(1.6, { crack: 180, ca: 1, f0: 2300, f1: 140, decay: 4.4, sub: 70, sa: 0.8, dd: 0.1, deb: 0.006, sand: 0.3 })];
  SB.imp_rocket = [blast(1.4, { crack: 200, ca: 1.2, f0: 3500, f1: 200, decay: 5, sub: 80, sa: 0.6, dd: 0.1, deb: 0.004, sand: 0.2 }), blast(1.4, { crack: 230, ca: 1.2, f0: 3800, f1: 220, decay: 5.4, sub: 85, sa: 0.6, dd: 0.08, deb: 0.004, sand: 0.2 })];
  SB.imp_mortar = [blast(2.2, { crack: 110, ca: 0.9, f0: 1800, f1: 110, decay: 2.8, sub: 52, sa: 1, dd: 0.2, deb: 0.008, sand: 0.45 }), blast(2.2, { crack: 120, ca: 0.9, f0: 2000, f1: 120, decay: 3, sub: 56, sa: 1, dd: 0.18, deb: 0.009, sand: 0.4 })];
  SB.imp_how = [blast(3, { crack: 80, ca: 1, f0: 1500, f1: 80, decay: 1.8, sub: 42, sa: 1.2, dd: 0.25, deb: 0.01, sand: 0.5 })];
  SB.imp_hhow = [blast(4.5, { crack: 60, ca: 1, f0: 1300, f1: 60, decay: 1.1, sub: 34, sa: 1.4, dd: 0.3, deb: 0.012, sand: 0.6 })];
  SB.imp_salvo = [blast(1.2, { crack: 220, ca: 1, f0: 3000, f1: 180, decay: 5.5, sub: 70, sa: 0.5, dd: 0.1, deb: 0.003, sand: 0.15 })];
  { const l = LP(), l2 = LP(), br = BR(); let ph = 0; SB.imp_inc = mk(2.4, t => { ph += TAU2 * (35 + 40 * Math.exp(-t * 6)) / SR; const whump = Math.sin(ph) * Math.exp(-t * 4) * 1.3;
      const roar = (l(br(), 300) * 1.2 + l2(W(), 1600) * 0.5) * Math.min(1, t * 6) * Math.exp(-t * 1.2); const crackle = Math.random() < 0.02 * Math.exp(-t) ? W() * 0.9 : 0; return W() * Math.exp(-t * 120) * 0.6 + whump + roar + crackle; }); }
  { const l = LP(); let ph = 0; const b = blast(2, { crack: 140, ca: 0.8, f0: 2200, f1: 150, decay: 2.6, sub: 60, sa: 0.9, dd: 0.2, deb: 0.004, sand: 0.2 }).getChannelData(0);
    SB.imp_plasma = mk(2, (t, i) => { ph += TAU2 * (1400 * Math.exp(-t * 3) + 180) / SR; const zap = (Math.random() < 0.05 * Math.exp(-t * 2) ? W() : 0) + Math.sin(ph) * 0.35 * Math.exp(-t * 4); return b[i] + l(zap, 6000) * 1.2; }); }
  // wreck: scattered metal clanks and rattles after a vehicle blows up
  SB.debris = [0, 1].map(v => { const l = LP(); const hits = []; for (let i = 0; i < 14; i++) hits.push([0.05 + Math.pow(Math.random(), 1.6) * 1.5, 600 + Math.random() * 2600, 0.3 + Math.random() * 0.7]);
    return mk(1.8, t => { let s = 0; for (const [t0, f, a] of hits) { const tt = t - t0; if (tt > 0 && tt < 0.25) s += (Math.sin(TAU2 * f * tt) * 0.6 + Math.sin(TAU2 * f * 1.47 * tt) * 0.35 + W() * 0.5) * Math.exp(-tt * 28) * a * Math.exp(-t0 * 1.2); } return s + l(W(), 1200) * Math.exp(-t * 4) * 0.25; }, 1.2); });
  // building collapse: long low rumble with falling concrete
  { const l = LP(), l2 = LP(), l3 = LP(), br = BR(); SB.collapse = mk(4.2, t => { const env = Math.min(1, t * 3) * Math.exp(-t * 0.75); const rum = l(br(), 140) * 2.2 * env; const crunch = l2(Math.random() < 0.012 * Math.exp(-t * 0.6) ? W() * 3 : 0, 1800) * 1.4; const grit = l3(W(), 900) * env * 0.35; return rum + crunch + grit; }, 1.4); }
  // ammunition cooking off: irregular pops and crackles
  { const l = LP(); const pops = []; for (let i = 0; i < 9; i++) pops.push([Math.random() * 1.6, 0.4 + Math.random() * 0.6]);
    SB.cookoff = mk(2.2, t => { let s = 0; for (const [t0, a] of pops) { const tt = t - t0; if (tt > 0 && tt < 0.2) s += (W() * Math.exp(-tt * 160) + Math.sin(TAU2 * 110 * tt) * Math.exp(-tt * 30) * 0.8) * a; } return s + l(Math.random() < 0.02 ? W() * 1.5 : 0, 3000) * Math.exp(-t * 0.8); }, 1.5); }
  SB.boom.push(boom(2.6, 1.9, 1800, 110, 52, 0.006), boom(2.2, 2.6, 2200, 140, 62, 0.003));
  SB.bigboom.push(boom(4.6, 1.0, 1100, 60, 36, 0.009));
  // incoming artillery whistle (falling pitch) heard just before the shell lands
  SB.whistle = [0, 1].map(k => { const l = LP(); let ph = 0; return mk(1.0, t => { const f = (1700 - k * 200) - 900 * t + 25 * Math.sin(TAU2 * 7 * t); ph += TAU2 * f / SR; return (Math.sin(ph) * 0.7 + l(W(), f) * 0.35) * Math.min(1, t * 2.5) * Math.min(1, (1 - t) * 30); }, 1); });
  // bullet ricochet off armour
  SB.ric = [0, 1, 2].map(k => { const l = LP(); let ph = 0; return mk(0.4, t => { ph += TAU2 * ((3200 - k * 500) - 1400 * t) / SR; return W() * Math.exp(-t * 400) * 0.8 + Math.sin(ph) * Math.exp(-t * 9) * 0.6 + l(W(), 5000) * Math.exp(-t * 30) * 0.3; }, 1); });
  const bell = (f, dur) => mk(dur, t => (Math.sin(TAU2 * f * t) + 0.45 * Math.sin(TAU2 * f * 2.01 * t) * Math.exp(-t * 3) + 0.2 * Math.sin(TAU2 * f * 3.02 * t) * Math.exp(-t * 6)) * Math.min(1, t * 400) * Math.exp(-t * 3.2), 1);
  SB.done = [bell(784, 1.2)]; SB.done2 = [bell(1175, 1.4)];
  SB.alert = mk(1.1, t => { const on = (t % 0.5) < 0.38 ? 1 : 0; const f = 420 + 40 * Math.sin(TAU2 * 6 * t); let s = 0; for (let k = 1; k <= 7; k += 2) s += Math.sin(TAU2 * f * k * t) / k; return s * on * 0.7; }, 1.4);
  // short outdoor reverb for effects
  const len = Math.round(SR * 0.6), ir = ctx.createBuffer(2, len, SR); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = W() * Math.pow(1 - i / len, 4) * (i < SR * 0.01 ? 0 : 1); }
  AU.srev = ctx.createConvolver(); AU.srev.buffer = ir; const rg = ctx.createGain(); rg.gain.value = 0.35; AU.srev.connect(rg); rg.connect(AU.sfxG);
  // engine rumble loop (louder when units move near the camera)
  { const n = SR * 2, b = ctx.createBuffer(1, n, SR), d = b.getChannelData(0); const br = BR(); for (let i = 0; i < n; i++) { const t = i / SR; d[i] = br() * 0.5 * (0.75 + 0.25 * Math.sin(TAU2 * 21 * t)) + Math.sin(TAU2 * 42 * t) * 0.25 + Math.sin(TAU2 * 63 * t + 1) * 0.12; }
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; AU.engG = ctx.createGain(); AU.engG.gain.value = 0; s.connect(f); f.connect(AU.engG); AU.engG.connect(AU.sfxG); s.start(); }
}
let engT = 0;
function engineAudio(dt) {
  if (!AU.engG) return; engT += dt; if (engT < 0.2) return; engT = 0; let n = 0;
  for (const e of ents) if (e.alive && e.kind === 'unit' && Math.hypot(e.vx, e.vz) > 1 && Math.hypot(e.x - cam.x, e.z - cam.z) < 35 + cam.dist * 0.4) n++;
  const lvl = AU.sfx && !S.paused ? clamp(n / 6, 0, 1) * 0.5 * clamp(60 / (cam.dist + 20), 0.3, 1) : 0;
  AU.engG.gain.setTargetAtTime(lvl, AU.ctx.currentTime, 0.4);
}
const lastS = {};
function sfx(type, x, z) {
  if (type === 'whistle') return;   // incoming-shell whistle removed
  const ctx = AU.ctx; if (!ctx || !AU.sfx || ctx.state !== 'running') return; if (!SB.click) buildSfx();
  // keep the mixer light on phones: at most 12 battle sounds at once (UI clicks always play)
  const ui = ['click', 'ack', 'done', 'done2', 'alert'].includes(type); if (!ui && (AU.voices || 0) >= 8) return;
  const t = ctx.currentTime;
  const thr = { rail: 0.08, emp: 0.08, sonic: 0.1, cryo: 0.12, gatling: 0.035, twinmg: 0.06, sniper: 0.05, siege: 0.15, frag: 0.05, atgm: 0.1, aamsl: 0.1, weld: 0.55, flame: 0.12, laser: 0.06, mg: 0.07, shell: 0.05, rocket: 0.08, boom: 0.06, bigboom: 0.2, hit: 0.05, imp_shell: 0.05, imp_rocket: 0.06, imp_mortar: 0.07, imp_how: 0.12, imp_hhow: 0.2, imp_inc: 0.15, imp_plasma: 0.12, imp_salvo: 0.09, whistle: 0.15, ric: 0.12, debris: 0.1, collapse: 0.4, cookoff: 0.3, click: 0.03, ack: 0.25 }[type] || 0; if (lastS[type] && t - lastS[type] < thr) return; lastS[type] = t;
  let vol = 1, pan = 0;
  if (x !== undefined) { const dx = x - cam.x, dz = z - cam.z, d = Math.hypot(dx, dz); vol = clamp(1 - d / (60 + cam.dist), 0, 1) * clamp(70 / (cam.dist + 20), 0.4, 1); if (vol < 0.03) return; pan = clamp((dx * Math.cos(cam.yaw) - dz * Math.sin(cam.yaw)) / 40, -0.7, 0.7); }
  const key = type === 'shell' ? 'cannon' : type; let buf = SB[key]; if (!buf) return; if (Array.isArray(buf)) buf = pick(buf);
  const VOL = { rail: 0.8, emp: 0.4, sonic: 0.7, cryo: 0.3, gatling: 0.3, twinmg: 0.34, sniper: 0.55, siege: 0.95, frag: 0.7, atgm: 0.6, aamsl: 0.5, art_mortar: 0.7, art_rmortar: 0.6, art_how: 0.85, art_rhow: 0.75, art_hhow: 1, art_inc: 0.75, art_emp: 0.5, art_plasma: 0.55, art_salvo: 0.6, art_ball: 0.9, weld: 0.14, flame: 0.3, laser: 0.35, cannon: 0.75, mg: 0.32, rocket: 0.5, boom: 0.85, bigboom: 1, hit: 0.35, imp_shell: 0.7, imp_rocket: 0.75, imp_mortar: 0.85, imp_how: 0.95, imp_hhow: 1, imp_inc: 0.8, imp_plasma: 0.75, imp_salvo: 0.6, whistle: 0.3, ric: 0.22, debris: 0.45, collapse: 0.8, cookoff: 0.4, click: 0.25, ack: 0.22, done: 0.3, done2: 0.3, alert: 0.25 }[key] || 0.4;
  const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = ['click', 'ack', 'done', 'done2', 'alert'].includes(key) ? 1 : rand(0.9, 1.1);
  const g = ctx.createGain(); g.gain.value = VOL * vol; const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  const loud = key.startsWith('imp_') || key.startsWith('art_') || ['boom', 'bigboom', 'cannon', 'rocket', 'collapse', 'debris', 'cookoff', 'rail', 'siege', 'frag', 'atgm', 'sonic', 'sniper'].includes(key);
  if (loud && x !== undefined) { const d = Math.hypot(x - cam.x, z - cam.z); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(16000 / (1 + Math.pow(d / 22, 1.7)), 500, 16000); s.connect(lp); lp.connect(g); } else s.connect(g);
  if (p) { p.pan.value = pan; g.connect(p); p.connect(AU.sfxG); if (['bigboom', 'collapse'].includes(key) || key.startsWith('art_') || key === 'imp_how' || key === 'imp_hhow') p.connect(AU.srev); } else g.connect(AU.sfxG);
  if (!ui) { AU.voices = (AU.voices || 0) + 1; s.onended = () => { AU.voices--; }; }
  s.start(t);
  if (type === 'done') setTimeout(() => sfx('done2'), 140);
}

// ================= MULTIPLAYER (co-op: two commanders share one army against the citadel) =================
// The host phone runs the whole battle. The guest sends its orders and receives the state ~10x/s.
// Phones meet through the room server (room code); then talk directly (WebRTC) or, if a network blocks
// that, through the server.
const NET_URL = (() => { try { return localStorage.getItem('ironfall.server') || 'https://easofty.com/ironfall/api.php'; } catch (e) { return 'https://easofty.com/ironfall/api.php'; } })();
const NET = { on: false, host: false, cl: false, room: '', after: 0, me: 1, peers: {}, guests: [], ready: new Set(), players: [], gone: new Set(), ack: {}, pend: [], rx: {}, out: [], lastRx: 0, started: false, prepared: false, loopT: null, fails: 0 };
// up to 4 commanders: the host plus guests 1..3, each with a base and a colour of their own (one army, shared energy and research)
const palOf = k => k ? k + 1 : 0;   // guest k (1..9) uses colour k+1 (colour 1 is the enemy)
async function api(a, params, body) {
  const q = new URLSearchParams(Object.assign({ a, room: NET.room, me: NET.host ? 'h' : 'c' + (NET.me || 1) }, params || {}));
  const ctl = window.AbortController ? new AbortController() : null; const to = ctl ? setTimeout(() => ctl.abort(), 8000) : 0;
  try { const r = await fetch(NET_URL + '?' + q.toString(), Object.assign(body ? { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain' } } : { cache: 'no-store' }, ctl ? { signal: ctl.signal } : {}));
    if (!r.ok) { let j = null; try { j = await r.json(); } catch (x) {} throw new Error(j && j.err ? 'srv:' + j.err : 'http ' + r.status); } return await r.json(); } finally { clearTimeout(to); }
}
// direct links: the guest has one (key 'h', to the host); the host has one per guest (keys 1..3)
const peer = k => NET.peers[k] || (NET.peers[k] = { pc: null, dc: null, dcRx: 0, dcSnap: 0, rtcT: 0 });
const dcOpen = k => { const p = NET.peers[k === undefined ? 'h' : k]; return !!(p && p.dc && p.dc.readyState === 'open'); };
// the guest trusts the direct link only while game state actually arrives on it
const dcLive = k => dcOpen(k) && (NET.host || performance.now() - (NET.peers.h.dcSnap || 0) < 1500);
function queueOut(m) {
  NET.out.push(m); if (NET.out.length > 400) NET.out.splice(0, NET.out.length - 400);
  if (NET.out.length === 1 && NET.on) { clearTimeout(NET.loopT); NET.loopT = setTimeout(netPollLoop, 60); }
}
function netSend(m, to) {
  if (!NET.host) { if (NET.started) m.ack = LS.turn; if (dcLive('h') || (dcOpen('h') && m.t === 'p')) { try { NET.peers.h.dc.send(JSON.stringify(m)); return; } catch (e) { rtcDrop('h'); } } queueOut(m); return; }
  const list = to !== undefined ? [to] : NET.guests, srv = [];
  for (const k of list) { if (dcOpen(k)) { try { NET.peers[k].dc.send(JSON.stringify(m)); continue; } catch (e) { rtcDrop(k); } } srv.push(k); }
  if (srv.length) queueOut(to === undefined && srv.length === NET.guests.length ? m : Object.assign({}, m, { _to: srv }));
}
// one request does everything: deliver my queued messages and fetch the ones waiting for me
function netPollLoop() {
  clearTimeout(NET.loopT);
  const go = async () => {
    const out = NET.out.splice(0, 80);
    try {
      const r = await api('sync', { after: NET.after, st: NET.host && NET.started ? 1 : 0 }, { to: out }); NET.fails = 0;
      if (r && NET.host) { const g = Array.isArray(r.guests) ? r.guests.map(Number) : r.joined ? [1] : []; if (g.join() !== NET.guests.join()) { NET.guests = g; onGuests(); } }
      if (r && r.msgs) for (const [seq, m] of r.msgs) { if (seq <= NET.after) continue; NET.after = seq; netRecv(m); }
    } catch (e) { NET.out.unshift(...out); NET.fails++; if (NET.fails > 2) netStatus('Conexiune slabă cu serverul… se reîncearcă'); }
    const allDirect = NET.host ? NET.guests.length && NET.guests.every(k => dcOpen(k)) : dcLive('h'); const wait = allDirect ? 1500 : NET.out.length ? 120 : 200;
    NET.loopT = setTimeout(go, NET.fails ? Math.min(3000, 400 * NET.fails) : wait);
  };
  go();
}
function netRecv(m, via) {
  if (!m || typeof m !== 'object') return;
  NET.lastRx = performance.now();
  if (NET.host) {
    const k = via !== undefined ? via : (m._from | 0) || 1; NET.rx[k] = NET.lastRx;
    if (m.ack !== undefined) NET.ack[k] = Math.max(NET.ack[k] || 0, m.ack | 0);
    if (m.t === 'p') return;
    if (m.t === 'sdp' || m.t === 'ice') return rtcSignal(m, k);
    if (m.t === 'hi' || m.t === 'nm') { if (m.n) NET.names[k] = cleanName(m.n) || 'Aliat'; if (m.t === 'nm') { mpHostRefresh(); netSend({ t: 'chh', h: NET.chat }, k); return; } }
    if (m.t === 'hi') netSend({ t: 'cfg', seed: SEED, map: MAPI, diff: S.diff, tl: S.tl, mdef: MC.custom ? MC : null, slot: k }, k);
    else if (m.t === 'ready') { if (NET.started) netSend({ t: 'late' }, k); else { NET.ready.add(k); mpHostRefresh(); } }
    else if (m.t === 'c' && Array.isArray(m.c) && NET.players.includes(k)) NET.pend.push([palOf(k), m.c]);   // goes into the next turn
    else if (m.t === 'ch' && !NET.started && m.x) { const x = String(m.x).replace(/[\u0000-\u001f]/g, '').slice(0, 120), n = NET.names[k] || 'Aliat'; chatAdd(k, n, x); netSend({ t: 'ch', k, n, x }); }
    else if (m.t === 'rq') lsResend(k, m.n | 0);
    else if (m.t === 'h') lsCheck(k, m.n | 0, m.h | 0);
  } else {
    if (m.t === 'p') return;
    if (m.t === 'sdp' || m.t === 'ice') return rtcSignal(m, 'h');
    if (m.t === 'cfg') { if (NETCFG) return; if (m.slot) NET.me = m.slot | 0; try { sessionStorage.setItem('ironfall.net', JSON.stringify({ room: NET.room, me: NET.me, seed: m.seed, map: m.map, diff: m.diff, tl: m.tl | 0, mdef: m.mdef || null, after: NET.after })); } catch (e) {} location.reload(); }
    else if (m.t === 'go') lsBegin(m.pl);
    else if (m.t === 'lob' && Array.isArray(m.p)) { NET.lob = m.p; mpLobby(); }
    else if (m.t === 'ch') chatAdd(m.k | 0, cleanName(m.n) || 'Aliat', String(m.x || '').slice(0, 120));
    else if (m.t === 'chh' && Array.isArray(m.h)) { NET.chat = m.h.slice(-40); mpLobby(); }
    else if (m.t === 'T') lsTurns(m);
    else if (m.t === 'fx') LS.fix = m;   // applied when my simulation reaches that turn
    else if (m.t === 'late') { NET.on = false; $('mp').classList.remove('hidden'); mpView('msg', '❌ Partida a început fără tine. Cere-i gazdei o partidă nouă.'); }
  }
}
function onGuests() { if (!NET.started) mpHostRefresh(); }
// --- WebRTC direct links; each is watched by a heartbeat and falls back to the server if it goes quiet
function rtcMake(k) {
  if (!window.RTCPeerConnection) return null;
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] });
  pc.onicecandidate = e => { if (e.candidate) netSend({ t: 'ice', c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }, NET.host ? k : undefined); };
  pc.ondatachannel = e => rtcChannel(e.channel, k);
  pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState) && peer(k).pc === pc) rtcDrop(k); };
  peer(k).pc = pc; return pc;
}
function rtcChannel(dc, k) { const p = peer(k); p.dc = dc; dc.onmessage = e => { p.dcRx = performance.now(); try { const m = JSON.parse(e.data); if (m && m.t === 'T') p.dcSnap = p.dcRx; netRecv(m, NET.host ? k : undefined); } catch (x) {} }; dc.onopen = () => { p.dcRx = performance.now(); toast(NET.host ? `🔗 Legătură directă cu ${TEAMC[palOf(k)].name}` : '🔗 Legătură directă cu gazda'); }; dc.onclose = () => { if (p.dc === dc) rtcDrop(k); }; }
function rtcDrop(k) {   // a direct link died: go back to the server and resend the whole world
  const p = peer(k); const had = dcOpen(k) || p.dc; try { p.dc && p.dc.close(); } catch (e) {} try { p.pc && p.pc.close(); } catch (e) {}
  p.dc = null; p.pc = null; if (NET.host) p.rtcT = 20;
  if (had && NET.started) toast('↺ Legătura directă s-a pierdut — continuăm prin server');
  clearTimeout(NET.loopT); NET.loopT = setTimeout(netPollLoop, 50);
}
async function rtcOffer(k) { try { const pc = rtcMake(k); if (!pc) return; rtcChannel(pc.createDataChannel('g', { ordered: true }), k); const o = await pc.createOffer(); await pc.setLocalDescription(o); netSend({ t: 'sdp', d: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } }, k); } catch (e) {} }
async function rtcSignal(m, k) {
  const p = peer(k), to = NET.host ? k : undefined;
  try {
    if (m.t === 'sdp') {
      if (m.d.type === 'offer') { if (p.pc) { try { p.pc.close(); } catch (e) {} } p.dc = null; const pc = rtcMake(k); if (!pc) return; await pc.setRemoteDescription(m.d); const a = await pc.createAnswer(); await pc.setLocalDescription(a); netSend({ t: 'sdp', d: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } }, to); }
      else if (p.pc) await p.pc.setRemoteDescription(m.d);
    } else if (m.t === 'ice' && p.pc) await p.pc.addIceCandidate(m.c);
  } catch (e) {}
}
// ================= LOCKSTEP (how classic RTS games play online) =================
// Every phone runs the whole battle itself. Only the players' orders travel over the network.
// Time is cut into turns of 0.1 s (3 steps of 1/30 s). The host decides in which turn each order runs and
// sends the list of turns; every phone executes the same orders in the same turn, with the same random
// numbers, so all copies of the battle stay identical. Every 5 s the phones compare a fingerprint of the
// world; a phone that drifted apart gets the host's state.
const TICK = 1 / 30, TPT = 3, MAXLAG = 60;   // MAXLAG: the host waits for a phone more than 6 s behind
const LS = { acc: 0, turn: 0, tick: 0, have: -1, q: new Map(), sent: -1, sendT: 0, hist: new Map(), hash: new Map(), rqT: 0, pingT: 0, lastT: 0, fix: null, wait: '', fixT: {} };
const myPal = () => NET.on && !NET.host ? palOf(NET.me) : 0;
function lsFrame(dt) {
  if (!NET.host) { const behind = LS.have - LS.turn; if (behind > 3) dt += TICK * Math.min(behind - 2, 8); }   // catch up smoothly when turns piled up
  LS.acc = Math.min(LS.acc + dt, 0.6); let steps = 0;
  while (LS.acc >= TICK && steps < 40 && !S.over) {
    if (LS.tick === 0 && !lsTurnStart()) { LS.acc = Math.min(LS.acc, TICK); break; }
    update(TICK); steps++; LS.acc -= TICK;
    if (++LS.tick >= TPT) { LS.tick = 0; lsTurnEnd(); LS.turn++; }
  }
  if (NET.host) lsHostSend(dt);
  else { LS.pingT -= dt; if (LS.pingT <= 0) { LS.pingT = 0.5; netSend({ t: 'p' }); } }   // carries how far I got (ack)
}
function lsTurnStart() {
  let cmds;
  if (NET.host) {
    const slow = NET.players.filter(k => !NET.gone.has(k) && LS.turn - (NET.ack[k] || 0) > MAXLAG);
    LS.wait = slow.map(k => TEAMC[palOf(k)].name).join(', '); if (slow.length) return false;
    const fixK = Object.keys(LS.fixT).filter(k => LS.fixT[k] === 1);
    if (fixK.length) { const s = lsSnap(); for (const k of fixK) { LS.fixT[k] = performance.now() + 8000; netSend({ t: 'fx', n: LS.turn, s }, +k); } }
    cmds = NET.pend.splice(0); if (cmds.length) LS.hist.set(LS.turn, cmds);
    if (LS.turn % 100 === 0) for (const n of LS.hist.keys()) if (n < LS.turn - 3000) LS.hist.delete(n);
  } else {
    if (LS.turn > LS.have) return false;   // the host has not sent this turn yet
    if (LS.fix && LS.fix.n === LS.turn) { lsApplyFix(LS.fix.s); LS.fix = null; }
    cmds = LS.q.get(LS.turn) || []; LS.q.delete(LS.turn);
  }
  for (const [pal, c] of cmds) { try { execCmd(c, pal); } catch (e) {} }
  return true;
}
function lsTurnEnd() {
  if (window.__lsDump) window.__lsDump(LS.turn);
  if (LS.turn % 50) return; const h = worldHash();
  if (NET.host) { LS.hash.set(LS.turn, h); LS.hash.delete(LS.turn - 3000); } else netSend({ t: 'h', n: LS.turn, h });
}
function worldHash() {
  let h = SRS | 0;
  for (const e of ents) if (e.alive) h = (Math.imul(h, 31) + e.id * 7 + Math.round(e.x * 64) * 3 + Math.round(e.z * 64) * 5 + Math.round(e.hp * 8)) | 0;
  return (Math.imul(h, 31) + Math.round(TEAMS[0].energy * 8)) | 0;
}
function lsHostSend(dt) {
  for (const k of NET.players) { const p = peer(k); if (!p.dc && p.rtcT > 0) { p.rtcT -= dt; if (p.rtcT <= 0) rtcOffer(k); } }
  const now = performance.now(); if (now < LS.sendT || LS.turn - 1 <= LS.sent) return;
  LS.sendT = now + (NET.players.every(k => dcOpen(k)) ? 90 : 240);
  const a = LS.sent + 1, b = LS.turn - 1; LS.sent = b;
  netSend({ t: 'T', a, b, c: lsCmds(a, b) });
}
function lsCmds(a, b) { const out = []; for (const [n, cmds] of LS.hist) if (n >= a && n <= b) for (const [pal, c] of cmds) out.push([n, pal, c]); return out; }
function lsResend(k, n) { if (n > LS.sent) return; netSend({ t: 'T', a: Math.max(0, n), b: LS.sent, c: lsCmds(n, LS.sent) }, k); }
function lsTurns(m) {
  LS.lastT = performance.now();
  if (m.a > LS.have + 1) { if (LS.lastT > LS.rqT) { LS.rqT = LS.lastT + 1000; netSend({ t: 'rq', n: LS.have + 1 }); } return; }   // a gap: ask again
  if (m.b <= LS.have) return;
  for (const [n, pal, c] of m.c || []) if (n > LS.have) { if (!LS.q.has(n)) LS.q.set(n, []); LS.q.get(n).push([pal, c]); }
  LS.have = m.b;
}
function lsCheck(k, n, h) {
  const mine = LS.hash.get(n); if (mine === undefined || mine === h) return;
  if (!LS.fixT[k] || (LS.fixT[k] > 1 && performance.now() > LS.fixT[k])) { LS.fixT[k] = 1; console.log('desync', k, n); }
}
// the host's full state, sent to a phone that drifted apart
function lsSnap() {
  return { r: SRS, uid, time: S.time, T: TEAMS.map(T => [T.energy, [...T.tech]]),
    u: ents.filter(e => e.alive && e.kind === 'unit').map(e => [e.id, e.team, e.d.ch, e.d.pr, e.d.wp, e.tier === undefined ? -1 : e.tier, e.pal, e.x, e.z, e.heading, e.turYaw, e.hp, e.maxHp, e.state, e.tx, e.tz, e.target ? e.target.id : 0, e.alt || 0, e.ammo === undefined ? -1 : e.ammo, e.cd, e.fire, e.mvo, e.ret, e.pat ? [e.pat.x, e.pat.z] : 0]),
    b: ents.filter(e => e.alive && e.kind === 'bld').map(e => [e.id, e.team, e.type, e.x, e.z, e.rot, e.tier === undefined ? -1 : e.tier, e.pal, e.hp, e.maxHp, e.built, e.complete ? 1 : 0, e.target ? e.target.id : 0]) };
}
function lsApplyFix(s) { console.log("fix applied");
  const adopt = (e, id) => { EID.delete(e.id); e.id = id; EID.set(id, e); };
  const keep = new Set([...s.u.map(a => a[0]), ...s.b.map(a => a[0])]);
  for (const e of ents) if (e.alive && !keep.has(e.id)) { e.alive = false; e.hp = 0; scene.remove(e.mesh); if (e.kind === 'unit') TEAMS[e.team].units--; if (e.selected) { e.selected = false; sel = sel.filter(x => x !== e); } }
  for (let i = ents.length - 1; i >= 0; i--) if (!ents[i].alive) ents.splice(i, 1);
  for (const [id, team, type, x, z, rot, tier, pal, hp, mhp, built, comp] of s.b) { let b = byId(id);
    if (!b) { b = createBuilding(team, type, x, z, !!comp, rot, tier < 0 ? undefined : tier, pal); adopt(b, id); }
    b.maxHp = mhp; b.hp = hp; b.built = built; if (comp && !b.complete) completeBld(b); }
  for (const [id, team, ch, pr, wp, tier, pal, x, z, hd, ty, hp, mhp, st, tx, tz] of s.u) { let u = byId(id);
    if (!u) { u = createUnit(team, { ch, pr, wp }, x, z, tier < 0 ? undefined : tier, pal); adopt(u, id); }
    Object.assign(u, { x, z, heading: hd, turYaw: ty, hp, maxHp: mhp, state: st, tx, tz }); }
  for (const a of s.u) { const u = byId(a[0]); u.target = a[16] ? byId(a[16]) || null : null; u.alt = a[17]; if (a[18] >= 0) u.ammo = a[18]; u.cd = a[19]; u.fire = a[20] | 0; u.mvo = a[21] === undefined ? 1 : a[21]; u.ret = a[22] | 0; u.pat = a[23] ? { x: a[23][0], z: a[23][1] } : null; if (u.state === 'retreat' || u.state === 'recycle') u.state = 'idle'; }
  for (const a of s.b) { const b = byId(a[0]); b.target = a[12] ? byId(a[12]) || null : null; }
  s.T.forEach(([en, tech], t) => { TEAMS[t].energy = en; for (const id of tech) if (!TEAMS[t].tech.has(id)) finishResearch(t, id); });
  SRS = s.r; uid = s.uid; S.time = s.time; panelSig = '';
}
// --- start: the host picks who plays; everybody builds the same starting world
function hostStart() {
  if (NET.started || !NET.ready.size) return; NET.started = true; NET.players = [...NET.ready].sort();
  for (const k of NET.guests) if (!NET.ready.has(k)) netSend({ t: 'late' }, k);
  for (const k of NET.players) { netSend({ t: 'go', pl: NET.players }, k); NET.rx[k] = performance.now(); }
  $('mp').classList.add('hidden'); $('intro').classList.add('hidden'); startGame();
  toast('👥 ' + [0, ...NET.players].map(k => k ? TEAMC[palOf(k)].name : 'Tu (verde-albastru)').join(' · ')); for (const k of NET.players) rtcOffer(k);
}
function lsBegin(pl) {
  if (NET.started || !NET.prepared) return; NET.started = true; NET.players = (pl || []).map(Number);
  $('mp').classList.add('hidden'); netStatus(''); $('hud').classList.remove('hidden');
  setupForces(); S.running = true; LS.lastT = performance.now(); setTimeout(make3DIcons, 400);
  const GB = GUEST_BASE[NET.me] || PLAYER2; cam.x = GB.x; cam.z = GB.z - 8;
  toast(`👥 Tu: ${TEAMC[palOf(NET.me)].name.replace('Aliat ', '')} · Gazda: verde-albastru`);
}
function netWatch() {   // connection banner for both sides
  if (!NET.on || !NET.started || S.over) return;
  const now = performance.now();
  if (NET.host) {
    for (const k of NET.players) if (dcOpen(k)) { netSend({ t: 'p' }, k); if (now - NET.peers[k].dcRx > 5000) rtcDrop(k); }
    for (const k of NET.players) if (!NET.gone.has(k) && now - (NET.rx[k] || now) > 30000) { NET.gone.add(k); teamToast(`👋 ${TEAMC[palOf(k)].name} a ieșit din joc`); }
    netStatus(LS.wait ? '⏳ Se așteaptă ' + LS.wait + '…' : '');
  } else {
    if (dcOpen('h') && now - NET.peers.h.dcRx > 5000) rtcDrop('h');
    netStatus(now - LS.lastT > 3000 ? '⏳ Se așteaptă gazda… (verifică internetul)' : '');
  }
}
setInterval(netWatch, 1000);
function netStatus(t) { const el = $('netSt'); if (!el) return; el.textContent = t; el.classList.toggle('hidden', !t); }
// --- lobby: who is in the room, who is ready, and a chat everybody in the room can read before the battle
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cleanName = n => String(n || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 16);
NET.name = (() => { try { return cleanName(localStorage.getItem('ironfall.name')) || 'Comandant'; } catch (e) { return 'Comandant'; } })();
NET.names = {}; NET.chat = []; NET.lob = [];
function lobList() { return NET.host ? [[0, NET.name, 1], ...NET.guests.map(k => [k, NET.names[k] || '…', NET.ready.has(k) ? 1 : 0])] : NET.lob; }
function lobBroadcast() { if (NET.host && !NET.started && NET.guests.length) netSend({ t: 'lob', p: lobList() }); }
function mpLobby() {
  const pl = $('mpPl'); if (pl) { const L = lobList();
    pl.innerHTML = `👥 Jucători: <b>${L.length || 1}/${MAXP}</b>` + L.map(([k, n, r]) => `<div class="mppl"><span style="color:${TEAMC[palOf(k)].mini}">■</span> ${esc(n)}${k === (NET.host ? 0 : NET.me) ? ' <i>(tu)</i>' : ''}${k ? '' : ' <i>gazda</i>'} <small>${k ? (r ? '✔ gata' : '⏳ încarcă…') : ''}</small></div>`).join(''); }
  const ch = $('mpChat'); if (ch) { ch.innerHTML = NET.chat.map(([k, n, x]) => `<div><b style="color:${TEAMC[palOf(k)].mini}">${esc(n)}:</b> ${esc(x)}</div>`).join('') || '<div class="dim">Niciun mesaj încă — salută-ți aliații!</div>'; ch.scrollTop = ch.scrollHeight; }
  if (NET.host) { const n = NET.guests.length, msg = $('mpMsg');
    if (msg) msg.textContent = !n ? 'Se așteaptă jucătorii…' : NET.ready.size ? (NET.ready.size < n ? 'Unii prieteni încă încarcă harta — poți începe, dar cei care nu sunt gata rămân pe dinafară.' : 'Toți sunt gata!') : 'Prietenii încarcă harta…';
    const b = $('mpStart'); if (b) b.disabled = !NET.ready.size; }
}
function mpHostRefresh() { mpLobby(); lobBroadcast(); }
function chatAdd(k, n, x) { NET.chat.push([k, n, x]); if (NET.chat.length > 40) NET.chat.shift(); mpLobby(); if (k !== (NET.host ? 0 : NET.me)) sfx('click'); }
function chatSay() { const el = $('mpSay'); if (!el) return; const x = el.value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120); if (!x) return; el.value = '';
  if (NET.host) { chatAdd(0, NET.name, x); if (NET.guests.length) netSend({ t: 'ch', k: 0, n: NET.name, x }); } else netSend({ t: 'ch', x }); }
const lobbyBox = () => `<div class="mplob"><div class="mpset" id="mpPl"></div><div class="mpchatw"><div class="mpchat" id="mpChat"></div><div class="mpsay"><input id="mpSay" maxlength="120" placeholder="Scrie un mesaj…" autocomplete="off"><button data-mp="say">➤</button></div></div></div>`;
function mpOpen() { $('mp').classList.remove('hidden'); mpView('menu'); }
const mpSet = () => `🗺️ <b>${MC.name}</b> (${MC.size} m) · ${['Ușor', 'Normal', 'Greu'][S.diff]} · tehnologie <b>${TL_NAME[S.tl]}</b>`;
function mpView(v, txt) {
  const box = $('mpBody');
  if (v === 'menu') box.innerHTML = `<p class="mph">Joacă împreună cu până la ${MAXP - 1} prieteni (${MAXP} jucători), de oriunde. Comandați aceeași armată (energie și cercetare comune), fiecare cu baza și culoarea lui, împotriva citadelei. Harta, dificultatea și nivelul de tehnologie le alege cel care creează partida.</p>
    <div class="mpset">${mpSet()}</div>
    <div class="mpb" id="mpTl">${TL_NAME.map((n, i) => `<button data-tl="${i}" class="${i === S.tl ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="mpb"><input id="mpName" maxlength="16" placeholder="Numele tău" value="${esc(NET.name)}" autocomplete="off"></div>
    <div class="mpb"><button class="ok big" data-mp="create">➕ Creează partidă</button></div>
    <div class="mpb"><input id="mpCode" maxlength="5" placeholder="COD" autocomplete="off" autocapitalize="characters"><button class="ok big" data-mp="join">➜ Intră cu cod</button></div>
    <div class="mpb"><button data-mp="close">Înapoi</button></div>`;
  else if (v === 'wait') { box.innerHTML = `<p class="mph">Codul camerei (până la ${MAXP - 1} prieteni): <span class="mpcode sm">${NET.room}</span></p><div class="mpset">${mpSet()}</div>${lobbyBox()}<p class="mph" id="mpMsg">${txt || ''}</p><div class="mpb"><button class="ok big" data-mp="start" id="mpStart" disabled>▶ Începe lupta</button><button data-mp="cancel">Anulează</button></div>`; mpHostRefresh(); }
  else if (v === 'msg') box.innerHTML = `<p class="mph">${txt}</p><div class="mpb"><button data-mp="cancel">Înapoi</button></div>`;
  else if (v === 'guest') { box.innerHTML = `<p class="mph">Camera <b>${NET.room}</b> · ${mpSet()}</p>${lobbyBox()}<div class="mpb" id="mpGo"><button class="ok big" data-mp="go">▶ Sunt gata</button><button data-mp="cancel">Ieși</button></div><p class="mph" id="mpMsg"></p>`; mpLobby(); }
}
function saveName() { const el = $('mpName'); if (!el) return; NET.name = cleanName(el.value) || 'Comandant'; try { localStorage.setItem('ironfall.name', NET.name); } catch (e) {} }
async function mpClick(ev) {
  const tb = ev.target.closest('[data-tl]'); if (tb && !NET.on) { saveName(); S.tl = +tb.dataset.tl; try { localStorage.setItem('ironfall.tl', S.tl); } catch (e) {} tlRefresh(); mpView('menu'); sfx('click'); return; }
  const b = ev.target.closest('[data-mp]'); if (!b) return; const a = b.dataset.mp; sfx('click');
  if (a === 'say') { chatSay(); return; }
  if (a === 'close') { saveName(); $('mp').classList.add('hidden'); return; }
  if (a === 'cancel') { if (NET.room) api('leave').catch(() => {}); location.reload(); return; }
  if (a === 'create') { saveName(); mpView('msg', 'Se creează camera…');
    try { const r = await api('create', { mode: 'coop', map: MAPI }); if (!r.room) throw 0; NET.on = NET.host = true; NET.room = r.room; mpView('wait'); netPollLoop(); }
    catch (e) { mpView('msg', '❌ Nu mă pot conecta la server. Verifică internetul.'); } return; }
  if (a === 'join') { saveName(); const code = ($('mpCode').value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 5) { toast('Codul are 5 caractere'); return; }
    mpView('msg', 'Se intră în camera ' + code + '…');
    try { NET.room = code; NET.me = 1; const r = await api('join'); if (r.slot) NET.me = r.slot | 0; if (r.err) { mpView('msg', '❌ ' + (r.err === 'nu există camera' ? 'Nu există camera ' + code : r.err)); NET.room = ''; return; }
      NET.on = NET.cl = true; netPollLoop(); netSend({ t: 'hi', n: NET.name }); mpView('msg', 'Se primește harta…'); }
    catch (e) { mpView('msg', String(e && e.message).startsWith('srv:') ? '❌ ' + e.message.slice(4) : '❌ Nu mă pot conecta la server. Verifică internetul.'); } return; }
  if (a === 'start') { if (NET.host && NET.ready.size) { audioInit(); hostStart(); } return; }
  if (a === 'go') { audioInit(); const g = $('mpGo'); if (g) g.innerHTML = '<p class="mph">✔ Ești gata. Se așteaptă ca gazda să înceapă lupta…</p>'; $('intro').classList.add('hidden'); clientPrepare(); netSend({ t: 'ready' }); }
}
function clientPrepare() {   // build the map while the host is still in the lobby; the armies come with the host's start signal
  scene.add(sky); buildTerrain(); buildDecor(); buildMiniBg(); NET.prepared = true;
  const GB = GUEST_BASE[NET.me] || PLAYER2; cam.x = GB.x; cam.z = GB.z - 8; $('mp').classList.remove('hidden');
}

// ================= GAME FLOW =================
function setupGame() { scene.add(sky); buildTerrain(); buildDecor(); buildMiniBg(); setupForces(); }
function setupForces() {   // the same on every phone of a multiplayer game: same ids, same random numbers
  uid = 1; SRS = Math.imul(SEED | 0, 2654435761) | 0;
  const B = PLAYER;
  createBuilding(0, 'hq', B.x - 6, B.z + 6, true, Math.PI);
  createBuilding(0, 'factory', B.x + 9, B.z - 2, true, Math.PI);
  createBuilding(0, 'generator', B.x - 14, B.z + 12, true);
  for (let i = 0; i < 3; i++) createUnit(0, { ch: 'light', pr: 'wheels', wp: 'truck' }, B.x - 4 + i * 3, B.z - 10);
  for (let i = 0; i < 4; i++) createUnit(0, { ch: 'light', pr: 'wheels', wp: 'mg' }, B.x + 6 + i * 3, B.z - 13);
  for (const k of NET.players) { const P = GUEST_BASE[k], pal = palOf(k), sd = P.x < 0 ? -1 : 1;
    createBuilding(0, 'hq', P.x + 5 * sd, P.z + 5, true, Math.PI, undefined, pal); createBuilding(0, 'factory', P.x - 6 * sd, P.z - 2, true, Math.PI, undefined, pal);
    for (let i = 0; i < 2; i++) createUnit(0, { ch: 'light', pr: 'wheels', wp: 'truck' }, P.x - 3 + i * 3, P.z - 10, undefined, pal);
    for (let i = 0; i < 3; i++) createUnit(0, { ch: 'light', pr: 'wheels', wp: 'mg' }, P.x - 3 + i * 3, P.z - 13, undefined, pal);
  }
  for (const u of ents) if (u.kind === 'unit') u.heading = Math.PI;
  setupEnemy();
  if (MDEF) { const prev = MDEPTH[MISSION - 1]; for (const r of [...RS].sort((a, b) => RS_DEPTH[a.id] - RS_DEPTH[b.id])) if (RS_DEPTH[r.id] <= prev && !PAID[r.id]) finishResearch(0, r.id);
    TEAMS[0].energy = 500 + 350 * (MISSION - 1); }
  else applyTechLevel(S.tl);
  if (MDEF && LOAD_SAVE) { const d = savedGame(); if (d && d.mission === MISSION) { S.diff = d.diff; loadSaved(d); setTimeout(() => toast('💾 Joc încărcat'), 1300); } }
}
// ================= CAMPAIGN SAVE =================
// one save slot for the campaign: the map is rebuilt from the mission seed, then the saved buildings, units, research and energy replace the starting ones
const SAVE_KEY = 'ironfall.save';
function saveData() {
  const OI = new Map(OUTPOSTS.map((o, i) => [o, i]));
  const blds = [], units = [];
  for (const e of ents) { if (!e.alive) continue;
    if (e.kind === 'bld') blds.push([e.id, e.type, e.team, +e.x.toFixed(2), +e.z.toFixed(2), +e.rot.toFixed(4), Math.round(e.hp), e.maxHp, e.complete ? 1 : 0, +e.built.toFixed(3), e.tier === undefined ? -1 : e.tier, e.pal, e.queue, +(e.prod || 0).toFixed(2), e.res || null, +(e.resProg || 0).toFixed(2), e.rally ? [Math.round(e.rally.x), Math.round(e.rally.z)] : null, Math.round(e.zc || 0)]);
    else units.push([e.id, e.team, e.d, +e.x.toFixed(2), +e.z.toFixed(2), +e.heading.toFixed(3), Math.round(e.hp), e.maxHp, e.tier === undefined ? -1 : e.tier, e.pal, e.kills || 0, e.rank || 0, e.post ? OI.get(e.post) : -1, e.state === 'move' || e.state === 'amove' ? [e.state, Math.round(e.tx), Math.round(e.tz)] : null, e.ammo || 0]); }
  return { v: 1, mission: MISSION, diff: S.diff, time: +S.time.toFixed(1), stats: S.stats, uid, srs: SRS,
    teams: TEAMS.map(T => ({ energy: Math.round(T.energy), tech: [...T.tech] })),
    outposts: OUTPOSTS.map(o => [o.alive ? 1 : 0, +o.nextWave.toFixed(1), +o.prodT.toFixed(1), o.factories.map(f => f.id), o.towers.map(t => t.id)]), blds, units, at: Date.now() };
}
function saveGame(quiet) {
  if (!MDEF || NET.on || S.over || S.done || !S.running) return false;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveData())); if (!quiet) toast('💾 Joc salvat'); return true; } catch (e) { if (!quiet) toast('Salvarea a eșuat'); return false; }
}
function savedGame() { try { const d = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return d && d.v === 1 && MISSIONS[d.mission - 1] ? d : null; } catch (e) { return null; } }
function loadSaved(d) {   // called right after setupForces() for the same mission
  for (const e of ents) { scene.remove(e.mesh); if (e.well && e.well.pump === e) e.well.pump = null; }
  ents.length = 0; EID.clear();
  for (let i = 0; i < TEAMS.length; i++) { const T = mkTeam(i); Object.assign(TEAMS[i], T); for (const id of (d.teams[i] || {}).tech || []) finishResearch(i, id); TEAMS[i].energy = (d.teams[i] || {}).energy || 0; TEAMS[i].units = 0; }
  const relabel = (e, id) => { EID.delete(e.id); e.id = id; EID.set(id, e); };
  for (const b of d.blds) { const [id, type, team, x, z, rot, hp, maxHp, comp, built, tier, pal, queue, prod, res, resProg, rally, zc] = b; if (!BD[type]) continue;
    const e = createBuilding(team, type, x, z, !!comp, rot, tier < 0 ? undefined : tier, pal); relabel(e, id);
    if (zc) e.zc = zc; e.hp = hp; e.maxHp = maxHp; e.built = built; if (!comp) e.mesh.scale.y = 0.12 + 0.88 * built; e.queue = queue || []; e.prod = prod || 0; e.rally = rally ? { x: rally[0], z: rally[1] } : null;
    if (res) { e.res = res; e.resProg = resProg || 0; TEAMS[team].researching.add(res); } }
  for (const u of d.units) { const [id, team, des, x, z, heading, hp, maxHp, tier, pal, kills, rank, post, mv, ammo] = u;
    const e = createUnit(team, des, x, z, tier < 0 ? undefined : tier, pal); relabel(e, id);
    e.heading = heading; e.hp = hp; e.maxHp = maxHp; e.kills = kills; e.rank = rank; if (post >= 0) e.post = OUTPOSTS[post]; if (e.maxAmmo) e.ammo = ammo;
    if (mv) { e.state = mv[0]; e.amove = mv[0] === 'amove'; e.tx = mv[1]; e.tz = mv[2]; } }
  OUTPOSTS.forEach((o, i) => { const s = d.outposts[i]; if (!s) return; o.alive = !!s[0]; o.nextWave = s[1]; o.prodT = s[2]; o.factories = s[3].map(byId).filter(Boolean); o.towers = s[4].map(byId).filter(Boolean); });
  uid = d.uid; SRS = d.srs; S.time = d.time; S.stats = d.stats || S.stats; panelSig = '';
}
setInterval(() => { if (S.running && !S.paused) saveGame(true); }, 60000);   // autosave every minute
document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(true); });
let ecoT = 0, aiT = 0, uiT = 0, winT = 0;
function update(dt) {
  S.time += dt; pathBudget = 2;
  for (let i = timers.length - 1; i >= 0; i--) if (S.time >= timers[i].t) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  ecoT += dt; if (ecoT >= 1) { ecoT -= 1; for (const T of TEAMS) { const gens = ents.filter(e => e.alive && e.team === T.i && e.type === 'generator' && e.complete).length; const hq = ents.some(e => e.alive && e.team === T.i && e.type === 'hq'); const xg = ents.reduce((s, e) => s + (e.alive && e.team === T.i && e.kind === 'bld' && e.complete && e.def.inc ? e.def.inc : 0), 0); T.inc = (hq ? 1.5 : 0.5) + (4 * gens + xg) * T.powMul; if (T.tech.has('lance')) lanceTick(T); T.energy += T.inc; } }
  aiT += dt; if (aiT >= 1) { aiT = 0; aiTick(); }
  for (const e of ents) if (e.alive) (e.kind === 'unit' ? updUnit : updBld)(e, dt);
  separate();
  for (let i = ents.length - 1; i >= 0; i--) if (!ents[i].alive) ents.splice(i, 1);
  updSpot(dt); updSats(dt); updProjs(dt); updWrecks(dt); updWells(dt); updFireZones(dt); updBoomFx(dt);
  for (let i = markers.length - 1; i >= 0; i--) { const m = markers[i]; m.t -= dt; m.m.scale.setScalar(0.4 + m.t); m.m.material.opacity = m.t; if (m.t <= 0) { scene.remove(m.m); markers.splice(i, 1); } }
  engineAudio(dt); heat = Math.max(0, heat - dt * 0.08); AU.heat = lerp(AU.heat, clamp(heat, 0, 1), dt * 0.5);
  winT += dt; if (winT > 1) { winT = 0; checkEnd(); }
}
// after the end the player can close the dialog, look round the map and play on; the small button brings the dialog back
function showEnd(on) { $('end').classList.toggle('hidden', !on); $('bEnd').classList.toggle('hidden', on); if (!NET.on) { S.over = on; if (!on) S.paused = false; } panelSig = ''; }
function checkEnd() {
  if (S.over || S.done) return;
  const has = (t, types) => ents.some(e => e.alive && e.team === t && types.includes(e.type));
  if (MDEF && MDEF.obj === 'outposts' ? OUTPOSTS.every(o => !o.alive) : !has(1, ['citadel'])) endGame(true);
  else if (!has(0, ['hq', 'factory']) && !ents.some(e => e.alive && e.team === 0 && e.isTruck)) endGame(false);
}
function endGame(win) { if (MDEF) try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  S.done = true; S.over = true; if (placing) cancelPlacing(); setAim(null); $('end').classList.remove('hidden'); $('endT').textContent = win ? 'VICTORIE' : 'ÎNFRÂNGERE';
  $('endS').innerHTML = `Timp: ${fmtTime(S.time)} · Unități produse: ${S.stats.built} · Inamici distruși: ${S.stats.killed} · Pierderi: ${S.stats.lost}`;
  sfx(win ? 'done' : 'alert');
  if (MDEF) { if (win) { CAMP = Math.max(CAMP, MISSION); try { localStorage.setItem('ironfall.camp', CAMP); } catch (e) {} }
    $('endT').textContent = win ? (MISSION === MISSIONS.length ? 'CAMPANIE CÂȘTIGATĂ' : 'MISIUNE ÎNDEPLINITĂ') : 'MISIUNE EȘUATĂ';
    if (win && MISSION === MISSIONS.length) $('endS').innerHTML = 'Cetatea a căzut. Legiunea Roșie nu mai există, iar cerul este, în sfârșit, liniștit. Mulțumim, comandante!<br>' + $('endS').innerHTML;
    const row = $('bAgain').parentNode; row.querySelectorAll('.mx').forEach(x => x.remove());
    if (win && MISSION < MISSIONS.length) { const b = document.createElement('button'); b.className = 'ok big mx'; b.textContent = '▶ Misiunea următoare'; b.onclick = () => missionGo(MISSION + 1); row.prepend(b); }
    $('bAgain').textContent = win ? '🎖 Campanie' : '↻ Reîncearcă';
    $('bAgain').onclick = ev => { ev.stopImmediatePropagation(); if (win) { try { localStorage.removeItem('ironfall.mission'); localStorage.setItem('ironfall.openCamp', '1'); } catch (e) {} location.reload(); } else missionGo(MISSION); }; }
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000) * (window.__speed || 1); last = now;
  if (S.running && !S.paused && !S.over) (NET.started ? lsFrame : update)(dt);
  updFx(S.paused ? 0 : dt);
  updateCamera(dt); updRings();
  if (prevR && !$('designer').classList.contains('hidden') && prevGrp) { prevGrp.rotation.y += dt * 0.8; prevR.render(prevScene, prevCam); }
  renderer.render(scene, camera);
  if (S.running) {
    keyPan(dt); drawOverlay(); drawMini(dt);
    uiT -= dt; if (uiT <= 0) { uiT = 0.2; const T = TEAMS[0]; $('en').textContent = Math.floor(T.energy); $('inc').textContent = '+' + T.inc.toFixed(1) + '/s'; $('uc').textContent = T.units; $('clk').textContent = fmtTime(S.time); updatePanel(); }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('show'); }
  }
}
function resize() {   // desktop: 'ironfall.res' = "1920x1080" renders at that resolution, scaled to the window
  const w = innerWidth, h = innerHeight; let rw = 0; try { rw = +((localStorage.getItem('ironfall.res') || '').split('x')[0]) || 0; } catch (e) {}
  renderer.setPixelRatio(rw ? clamp(rw / w, 0.25, 4) : window.IFDesktop ? Math.min(window.devicePixelRatio || 1, 1600 / w) : Math.min(window.devicePixelRatio || 1, 1.5));   // desktop 'auto': at most 1600 px wide (the UI zoom raises devicePixelRatio)
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  ov.width = w; ov.height = h;
}
addEventListener('resize', resize); window.ifResize = resize;

// buttons
try { const d0 = localStorage.getItem('ironfall.diff'); if (d0 !== null) { S.diff = +d0; document.querySelectorAll('#diff button').forEach(x => x.classList.toggle('on', +x.dataset.v === S.diff)); } } catch (e) {}
document.querySelectorAll('#diff button').forEach(b => b.addEventListener('click', () => { document.querySelectorAll('#diff button').forEach(x => x.classList.remove('on')); b.classList.add('on'); S.diff = +b.dataset.v; }));
function startGame() { if (MDEF && LOAD_SAVE) { const d = savedGame(); if (d && d.mission === MISSION) S.diff = d.diff; } audioInit(); $('intro').classList.add('hidden'); $('hud').classList.remove('hidden'); setupGame(); S.running = true; toast('Construiește generatoare pe sondele de petrol! ⚡'); setTimeout(make3DIcons, 400); }
$('bPlay').addEventListener('click', () => { if (MISSION) { try { localStorage.removeItem('ironfall.mission'); localStorage.setItem('ironfall.autostart', '1'); } catch (e) {} location.reload(); return; } startGame(); });
function missionGo(k) { try { localStorage.setItem('ironfall.mission', k); localStorage.setItem('ironfall.autostart', '1'); } catch (e) {} location.reload(); }
function campOpen() {   // campaign screen: the story so far and the 5 missions
  const sv = savedGame(); let m = $('camp'); if (m) m.remove(); m = document.createElement('div'); m.id = 'camp'; m.className = 'modal';
  m.innerHTML = `<div class="mbox wide scroll"><h2>🎖 Campanie</h2><p class="cint">${CAMPAIGN_INTRO}</p><div class="clist">${MISSIONS.map((d, i) => { const k = i + 1, open = k <= CAMP + 1, done = k <= CAMP;
    return `<button class="cm ${done ? 'done' : ''}" data-k="${k}" ${open ? '' : 'disabled'}><b>${done ? '✔' : open ? '▶' : '🔒'} Misiunea ${k}</b><span>${d.name}</span><small>${d.map} · ${d.size} m</small></button>`; }).join('')}</div>
    <div class="row">${sv ? `<button class="ok big" data-c="load">💾 Continuă salvarea · Misiunea ${sv.mission} · ${Math.floor(sv.time / 60)} min</button>` : ''}<button data-c="x">Închide</button></div></div>`;
  m.addEventListener('click', ev => { if (ev.target.closest('[data-c="x"]')) { m.remove(); return; }
    if (ev.target.closest('[data-c="load"]')) { try { localStorage.setItem('ironfall.loadSave', '1'); } catch (e) {} missionGo(sv.mission); return; } const b = ev.target.closest('[data-k]'); if (b && !b.disabled) briefOpen(+b.dataset.k); });
  document.body.appendChild(m); sfx('click'); }
function briefOpen(k) {
  const d = MISSIONS[k - 1], n = RS.filter(r => RS_DEPTH[r.id] > MDEPTH[k - 1] && RS_DEPTH[r.id] <= MDEPTH[k]).length;
  let m = $('brief'); if (m) m.remove(); m = document.createElement('div'); m.id = 'brief'; m.className = 'modal';
  m.innerHTML = `<div class="mbox wide scroll"><h2>Misiunea ${k}: ${d.name}</h2><div class="bmap">🗺️ ${d.map} · ${d.size}×${d.size} m</div><p class="cint">${d.brief}</p>
    <div class="bobj"><b>Obiectiv:</b> <span>${d.obj === 'citadel' ? 'Distruge Cetatea Legiunii.' : 'Distruge toate avanposturile inamice.'}</span></div>
    <div class="bobj"><b>Tehnologii noi de cercetat:</b> ${n}</div>
    <div class="row"><button class="ok big" data-b="go">▶ Începe misiunea</button><button data-b="back">Înapoi</button></div></div>`;
  m.addEventListener('click', ev => { const b = ev.target.closest('[data-b]'); if (!b) return; if (b.dataset.b === 'go') missionGo(k); else m.remove(); });
  document.body.appendChild(m); sfx('click'); }
{ const hb = $('bPlay'); const cb = document.createElement('button'); cb.id = 'bCamp'; cb.className = 'ok big'; cb.textContent = '🎖 CAMPANIE'; cb.addEventListener('click', campOpen); hb.parentNode.insertBefore(cb, hb); }
setTimeout(() => { let auto = false, oc = false; try { auto = localStorage.getItem('ironfall.autostart') === '1'; oc = localStorage.getItem('ironfall.openCamp') === '1'; localStorage.removeItem('ironfall.autostart'); localStorage.removeItem('ironfall.openCamp'); } catch (e) {}
  if (oc) campOpen();
  if (auto && !NETCFG) { startGame(); if (MDEF) setTimeout(() => toast(`🎖 Misiunea ${MISSION}: ${MDEF.name} — ${MDEF.obj === 'citadel' ? 'Distruge Cetatea Legiunii.' : 'Distruge toate avanposturile inamice.'}`), 1200); } }, 60);
$('bMp').addEventListener('click', () => { audioInit(); mpOpen(); });
$('mp').addEventListener('click', mpClick);
$('mp').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'mpSay') { e.preventDefault(); chatSay(); } });
if (NETCFG) { NET.on = NET.cl = true; NET.me = clamp(NETCFG.me | 0 || 1, 1, MAXP - 1); NET.room = NETCFG.room; NET.after = NETCFG.after | 0; S.diff = NETCFG.diff | 0; S.tl = NETCFG.tl | 0; $('mp').classList.remove('hidden'); mpView('guest'); netPollLoop(); netSend({ t: 'nm', n: NET.name }); }
$('bHelp').addEventListener('click', () => $('help').classList.remove('hidden'));
$('pHelp').addEventListener('click', () => $('help').classList.remove('hidden'));
$('hClose').addEventListener('click', () => $('help').classList.add('hidden'));
$('bPause').addEventListener('click', () => { S.paused = !NET.on; $('pause').classList.remove('hidden'); sfx('click'); });
{ const pr = $('pRestart'), sb = document.createElement('button'); sb.id = 'pSave'; sb.textContent = '💾 Salvează'; pr.parentNode.insertBefore(sb, pr);
  sb.addEventListener('click', () => { if (!MDEF) { toast('Salvarea merge doar în campanie'); return; } if (S.done) { toast('Misiunea s-a încheiat deja'); return; } saveGame(false); }); }
$('pResume').addEventListener('click', () => { S.paused = false; $('pause').classList.add('hidden'); });
$('pMusic').addEventListener('click', e => { AU.music = !AU.music; e.target.textContent = '🎵 Muzică: ' + (AU.music ? 'DA' : 'NU'); });
$('pSfx').addEventListener('click', e => { AU.sfx = !AU.sfx; e.target.textContent = '🔊 Sunete: ' + (AU.sfx ? 'DA' : 'NU'); });
$('pRestart').addEventListener('click', () => location.reload());
$('bAgain').addEventListener('click', () => location.reload());
$('bMap').addEventListener('click', () => { showEnd(false); sfx('click'); }); $('bEnd').addEventListener('click', () => { showEnd(true); sfx('click'); });
// ---- tech level selector ----
function tlRefresh() { document.querySelectorAll('#tlSel button').forEach(x => x.classList.toggle('on', +x.dataset.v === S.tl)); const n = RS.filter(r => RS_DEPTH[r.id] <= TL_DEPTH[S.tl]).length;
  const el = $('tlInfo'); if (el) el.textContent = S.tl ? `${TL_NAME[S.tl]}: ${n} tehnologii deja cercetate · ${TL_ENERGY[S.tl]}⚡ la start (și pentru inamic)` : 'T1: pornești de la zero, cu 500⚡'; }
try { const t0 = localStorage.getItem('ironfall.tl'); if (t0 !== null && !NETCFG) S.tl = clamp(+t0 | 0, 0, 3); } catch (e) {}
document.querySelectorAll('#tlSel button').forEach(b => b.addEventListener('click', () => { S.tl = +b.dataset.v; try { localStorage.setItem('ironfall.tl', S.tl); } catch (e) {} tlRefresh(); sfx('click'); }));
tlRefresh();
// ---- map list + map maker ----
function saveCustomMaps() { try { localStorage.setItem('ironfall.maps', JSON.stringify(CUSTOM_MAPS.map(m => ({ name: m.name, size: m.size, nr: m.nr, dens: m.dens, oil: m.oil, seed: m.seed })))); } catch (e) {} }
function loadMap(i) { const mm = $('mapSel'); try { localStorage.removeItem('ironfall.mission'); localStorage.setItem('ironfall.map', i); localStorage.setItem('ironfall.diff', S.diff); } catch (e) {} if (mm) mm.classList.add('loading'); setTimeout(() => location.reload(), 50); }
{ const mm = $('mapSel'); if (mm) {
  mm.innerHTML = MAPS.slice(0, BUILTIN_MAPS + CUSTOM_MAPS.length).map((m, i) => { const n = m.rings.reduce((a, r) => a + r[1], 0) + 1;
    return `<button data-m="${i}" class="mapc ${i === MAPI ? 'on' : ''}">${m.custom ? `<i class="cp" data-cp="${i}" title="Cod pentru prieten">🔗</i><i class="del" data-del="${i}" title="Șterge">✕</i>` : ''}<b>${m.custom ? '★ ' : ''}${m.name}</b><small>${m.size}×${m.size} m · ${n} baze inamice</small><small>${m.rings.length} inele de forturi</small></button>`; }).join('')
    + `<button class="mapc add" data-m="new"><b>＋</b><small>Hartă nouă</small></button>`;
  mm.addEventListener('click', ev => {
    const del = ev.target.closest('[data-del]'); if (del) { ev.stopPropagation(); const i = +del.dataset.del; const m = MAPS[i];
      if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'șterge?'; setTimeout(() => { del.dataset.sure = ''; del.textContent = '✕'; }, 2500); return; }
      CUSTOM_MAPS.splice(CUSTOM_MAPS.indexOf(m), 1); saveCustomMaps(); loadMap(MAPI === i ? 0 : MAPI > i ? MAPI - 1 : MAPI); return; }
    const cp = ev.target.closest('[data-cp]'); if (cp) { ev.stopPropagation(); const code = mapCode(MAPS[+cp.dataset.cp]); mapEdOpen(); $('meCode').value = code; $('meCode').select();
      try { navigator.clipboard.writeText(code).then(() => toast('Codul hărții a fost copiat — trimite-l prietenului')).catch(() => toast('Copiază codul de mai jos și trimite-l prietenului')); } catch (e) {} return; }
    const b = ev.target.closest('[data-m]'); if (!b) return; sfx('click'); if (b.dataset.m === 'new') { mapEdOpen(); return; }
    const i = +b.dataset.m; if (i !== MAPI) loadMap(i); }); } }
const ME = { size: 360, nr: 3, dens: 1, oil: 1, fixed: false };
function meRead() { ME.size = +$('meSize').value; ME.nr = +$('meRing').value; $('meSizeV').textContent = ME.size + ' m'; $('meRingV').textContent = ME.nr; mePreview(); }
function mePreview() { const c = $('mePrev'); if (!c) return; const g = c.getContext('2d'), W = c.width, k = W / Math.max(600, ME.size * 1.05), cx = W / 2;
  g.fillStyle = '#1b1a16'; g.fillRect(0, 0, W, W); const half = ME.size / 2 * k;
  const gr = g.createLinearGradient(0, cx - half, 0, cx + half); gr.addColorStop(0, '#c9d2d6'); gr.addColorStop(0.5, '#8d7a52'); gr.addColorStop(1, '#5f7a3a');
  g.fillStyle = gr; g.fillRect(cx - half, cx - half, half * 2, half * 2); g.strokeStyle = '#f0b44a'; g.lineWidth = 1; g.strokeRect(cx - half, cx - half, half * 2, half * 2);
  const rings = genRings(ME.size, ME.nr, ME.dens); const col = ['#e0c060', '#e08a40', '#e05030'];
  for (const [r, n, tier, gap] of rings) { g.strokeStyle = '#0006'; g.setLineDash([3, 3]); g.beginPath(); g.arc(cx, cx, r * k, 0, TAU); g.stroke(); g.setLineDash([]);
    for (let i = 0; i < n; i++) { const a = gap / 2 + (TAU - gap) * (i + 0.5) / n; g.fillStyle = col[tier]; g.beginPath(); g.arc(cx + Math.sin(a) * r * k, cx + Math.cos(a) * r * k, 3.2, 0, TAU); g.fill(); } }
  g.fillStyle = '#c02020'; g.beginPath(); g.arc(cx, cx, 6, 0, TAU); g.fill();
  const pz = cx + (ME.size / 2 - 26) * k; g.fillStyle = '#4ad04a'; g.fillRect(cx - 5, pz - 5, 10, 10);
  const wells = Math.round(Math.min(190, 19 + 14 * (ME.size / 300) ** 2 * ME.oil)); g.fillStyle = '#111'; for (let i = 0; i < wells; i++) { const x = (Math.sin(i * 91.7) * 0.5) * (ME.size - 40) * k, z = (Math.cos(i * 37.3) * 0.5) * (ME.size - 40) * k; g.fillRect(cx + x - 1.5, cx + z - 1.5, 3, 3); }
  g.fillStyle = '#ddd'; g.font = '10px sans-serif'; g.fillText(`${rings.reduce((a, r) => a + r[1], 0) + 1} baze inamice`, 6, W - 6); }
function meOpt(id, cb) { document.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => { document.querySelectorAll(`#${id} button`).forEach(x => x.classList.toggle('on', x === b)); cb(b.dataset.v); mePreview(); sfx('click'); })); }
function mapEdOpen() { $('mapEd').classList.remove('hidden'); $('meCode').value = ''; meRead(); }
meOpt('meDens', v => ME.dens = +v); meOpt('meOil', v => ME.oil = +v);
meOpt('meSeedM', v => { ME.fixed = v === 'f'; $('meSeedL').classList.toggle('hidden', !ME.fixed); if (ME.fixed && !$('meSeed').value) $('meSeed').value = (Math.random() * 999999) | 0; });
$('meSize').addEventListener('input', meRead); $('meRing').addEventListener('input', meRead);
function meAdd(m) { if (!m) { toast('Cod de hartă greșit'); return; } if (CUSTOM_MAPS.length >= 12) CUSTOM_MAPS.shift(); CUSTOM_MAPS.push(m); saveCustomMaps(); loadMap(BUILTIN_MAPS + CUSTOM_MAPS.length - 1); }
$('mapEd').addEventListener('click', ev => { const b = ev.target.closest('[data-me]'); if (!b) return; sfx('click'); const a = b.dataset.me;
  if (a === 'close') $('mapEd').classList.add('hidden');
  else if (a === 'imp') meAdd(mapFromCode($('meCode').value));
  else if (a === 'save') meAdd(cleanMap({ name: $('meName').value, size: ME.size, nr: ME.nr, dens: ME.dens, oil: ME.oil, seed: ME.fixed ? +$('meSeed').value : null })); });
$('bAll').innerHTML = UIC.army + '<span>Armata</span>'; $('bTrucks').innerHTML = UIC.truck + '<span>Constr.</span>';
$('bBox').innerHTML = UIC.box + '<span>Selecție</span>'; $('bSat').innerHTML = '<svg class="ui" viewBox="0 0 48 48"><g transform="rotate(-35 24 18)"><rect x="1" y="12" width="14" height="12" rx="1" fill="#3f7fe0" stroke="#bcd8ff" stroke-width="1.6"/><rect x="33" y="12" width="14" height="12" rx="1" fill="#3f7fe0" stroke="#bcd8ff" stroke-width="1.6"/><path d="M15 18h18" stroke="#ddd" stroke-width="2.5"/><rect x="18" y="11" width="12" height="14" rx="2" fill="#e8c46a" stroke="#fff3cf" stroke-width="1.6"/></g><path d="M29 27l9 17" stroke="#45d0ff" stroke-width="4" stroke-linecap="round"/></svg>' + '<span id="bSatT"></span>'; $('bBase').innerHTML = UIC.base + '<span>Baza</span>'; $('bPause').innerHTML = UIC.pause;
document.querySelectorAll('#top .ri').forEach(el => el.innerHTML = UIC[el.dataset.i]);
$('bAll').addEventListener('click', () => { setSel(ents.filter(e => e.alive && e.team === 0 && e.kind === 'unit' && !e.isTruck)); sfx('click'); });
$('bSat').addEventListener('click', () => { sfx('click'); if (aiming) { setAim(null); return; } const s = satState(); if (s.b) setAim(s.b); else toast(s.msg); });
$('bTrucks').addEventListener('click', () => { setSel(ents.filter(e => e.alive && e.team === 0 && e.isTruck)); sfx('click'); });
$('bBox').addEventListener('click', () => { boxMode = !boxMode; $('bBox').classList.toggle('on', boxMode); sfx('click'); });
$('bBase').addEventListener('click', () => { const hq = ents.find(e => e.alive && e.team === 0 && e.kind === 'bld') || { x: BASES[0].x, z: BASES[0].z }; cam.x = hq.x; cam.z = hq.z; sfx('click'); });

window.onAppPause = () => { if (S.running && !S.over && !NET.on) { S.paused = true; $('pause').classList.remove('hidden'); } if (AU.ctx) AU.ctx.suspend(); };
window.onAppResume = () => { if (AU.ctx) AU.ctx.resume(); };
window.onBack = () => {
  if (!$('help').classList.contains('hidden')) { $('help').classList.add('hidden'); return true; }
  if (!$('designer').classList.contains('hidden')) { $('designer').classList.add('hidden'); return true; }
  if (placing) { cancelPlacing(); return true; }
  if (aiming) { setAim(null); return true; }
  if (S.done && !$('end').classList.contains('hidden')) { showEnd(false); return true; }
  if (!S.running || S.over) return false;
  if (S.paused || !$('pause').classList.contains('hidden')) return false;
  S.paused = !NET.on; $('pause').classList.remove('hidden'); return true;
};
window.__game = { PH, pgrid: (x, z, r) => { findPath(x, z, x + 1, z); const out = []; for (let j = pcell(z - r); j <= pcell(z + r); j++) { let l = ''; for (let i = pcell(x - r); i <= pcell(x + r); i++) l += PBLD[j * PN + i] ? '#' : PSTAT[j * PN + i] ? 'o' : '.'; out.push(l); } return out.join('\n'); }, findPath, routeStep, OBST, OUTPOSTS, EDGE, UIC, RICON, make3DIcons, losClear, nearestEnemy, eyeY, RS_DEPTH, RICON, RS, LS, worldHash, bombFx, fireball3D, kill, wrecks, FBALLS, updFireballs, SPOT, nearestSpotted, WP, impactFx, XST, heightAt,  killNear: () => { for (const e of ents) if (e.alive && e.team === 1 && Math.hypot(e.x - PLAYER2.x, e.z - PLAYER2.z) < 25) kill(e); }, NET, execCmd, doCmd, byId, PLAYER, PLAYER2, S, TEAMS, ents, cam, setSel, sel: () => sel, createUnit, createBuilding, sfx, AU, SB, buildSfx, projs: () => projs, BD, WP };

resize(); updateCamera(0); requestAnimationFrame(loop);
// background scene behind the intro
buildTerrainPreview();
function buildTerrainPreview() { /* terrain is built on start; show sky meanwhile */ }
})();
