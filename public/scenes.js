/*
 * ComicArt: draws comic panels as inline SVG from structured data.
 *
 * The AI never writes SVG. It only picks names from a fixed vocabulary
 * (scene, character kind/colour/mood, props); this file owns every pixel.
 * That keeps the art consistent, safe (nothing from the model reaches the
 * markup) and cheap (no image-generation call per panel).
 *
 * Panel canvas: viewBox 0 0 400 340, characters' feet on y = 300.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./vocab.js'));
  else root.ComicArt = factory(root.VOCAB);
})(typeof self !== 'undefined' ? self : this, function (VOCAB) {
  'use strict';

  const INK = '#1f2a44';
  const ST = `stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
  const GROUND = 300;

  /* ---------- tiny SVG helpers ---------- */
  const attrs = (extra) => (extra ? ' ' + extra : '');
  const R = (x, y, w, h, fill, rx = 0, extra = '') =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ''} fill="${fill}"${attrs(extra)}/>`;
  const C = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${attrs(extra)}/>`;
  const E = (x, y, rx, ry, fill, extra = '') =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${attrs(extra)}/>`;
  const P = (d, fill, extra = '') => `<path d="${d}" fill="${fill}"${attrs(extra)}/>`;
  const LN = (x1, y1, x2, y2, stroke, w = 2) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`;
  const STROKE_PATH = (d, stroke, w = 2, extra = '') =>
    `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${attrs(extra)}/>`;
  const loop = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const t = amt < 0 ? 0 : 255;
    const p = Math.abs(amt);
    const mix = (v) => Math.round((t - v) * p + v);
    const r = mix(n >> 16);
    const g = mix((n >> 8) & 255);
    const b = mix(n & 255);
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /** Overlapping circles drawn as one silhouette with a clean outer outline. */
  function blobs(list, fill) {
    return (
      list.map(([x, y, r]) => C(x, y, r + 2.2, INK)).join('') +
      list.map(([x, y, r]) => C(x, y, r, fill)).join('')
    );
  }

  /* ---------- backgrounds ---------- */
  const sky = (u, top, bottom) =>
    `<defs><linearGradient id="sky${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>` +
    R(0, 0, 400, 340, `url(#sky${u})`);
  const sun = (x, y) => C(x, y, 31, '#ffe58a', 'opacity=".55"') + C(x, y, 20, '#ffd23f');
  const cloud = (x, y, s = 1) =>
    E(x, y, 28 * s, 12 * s, '#fff', 'opacity=".92"') +
    E(x + 18 * s, y - 9 * s, 20 * s, 14 * s, '#fff', 'opacity=".92"') +
    E(x - 18 * s, y - 4 * s, 18 * s, 11 * s, '#fff', 'opacity=".92"');

  function stall(x, w, color, goods) {
    const goodsCount = Math.floor((w - 24) / 22);
    return (
      R(x + 6, 160, 5, 92, '#7b5a37') +
      R(x + w - 11, 160, 5, 92, '#7b5a37') +
      R(x, 112, w, 44, '#fff') +
      loop(Math.ceil(w / 30), (i) => (i % 2 === 0 ? R(x + i * 30, 112, Math.min(30, x + w - (x + i * 30)), 44, color) : '')) +
      loop(Math.ceil(w / 30), (i) => C(Math.min(x + 15 + i * 30, x + w - 15), 156, 15, i % 2 === 0 ? color : '#fff')) +
      R(x + 2, 214, w - 4, 38, '#a9743f', 3) +
      R(x + 2, 207, w - 4, 9, '#c18a52', 3) +
      loop(goodsCount, (i) => C(x + 22 + i * 22, 198, 10, goods[i % goods.length], 'stroke="#00000030" stroke-width="1"'))
    );
  }

  function building(x, w, h, color) {
    const y = 250 - h;
    const rows = Math.floor((h - 20) / 38);
    const cols = Math.floor((w - 8) / 24);
    return (
      R(x, y, w, h, color) +
      loop(rows, (r) => loop(cols, (c) => R(x + 10 + c * 24, y + 14 + r * 38, 14, 20, '#fdf6d6', 2, 'opacity=".92"')))
    );
  }

  function shelf(y0) {
    const cols = ['#e8554e', '#3d7fd9', '#3aa876', '#f2b830', '#8e63c9', '#f28a30', '#ee7aa6', '#1f9fa6'];
    let s = '';
    let x = 6;
    let i = 0;
    while (x < 394) {
      const w = 12 + ((i * 7) % 10);
      const h = 36 + ((i * 13) % 20);
      s += R(x, y0 + 58 - h, w, h, cols[(i * 3) % cols.length], 2, 'stroke="#00000033" stroke-width="1"');
      x += w + 1;
      i += 1;
    }
    return s + R(0, y0 + 58, 400, 9, '#8b5e34');
  }

  const BG = {
    park: (u) =>
      sky(u, '#9fd8f2', '#e8f8fd') + sun(335, 62) + cloud(80, 58) + cloud(215, 40, 0.75) +
      P('M0,235 Q70,185 150,222 T300,212 T400,222 L400,340 L0,340Z', '#a3dd90') +
      P('M0,258 Q110,232 210,254 T400,250 L400,340 L0,340Z', '#82d06f') +
      R(0, 272, 400, 68, '#6fc45c') +
      P('M150,340 Q196,304 252,272 L280,272 Q226,310 212,340Z', '#ead6a6') +
      E(34, 266, 34, 20, '#4fae56') + E(68, 272, 24, 14, '#5cbc61') + E(372, 264, 36, 22, '#4fae56') + E(342, 272, 22, 13, '#5cbc61'),

    garden: (u) =>
      sky(u, '#a8def5', '#effaff') + sun(60, 60) + cloud(200, 50, 0.9) + cloud(320, 84, 0.6) +
      R(0, 172, 400, 110, '#4f9f55') +
      loop(9, (i) => C(i * 50 + 20, 176, 28, '#58ad5c')) +
      loop(17, (i) => R(i * 24 + 4, 214, 14, 62, '#fff8e8', 3, 'stroke="#d8c9a6" stroke-width="1.5"')) +
      R(0, 228, 400, 6, '#f0e2c4') + R(0, 252, 400, 6, '#f0e2c4') +
      R(0, 272, 400, 68, '#79c966') +
      [[24, 290, '#ff6f91'], [74, 322, '#ffd23f'], [130, 296, '#ffffff'], [186, 326, '#ff8a3d'], [246, 292, '#ff6f91'], [300, 324, '#b388ff'], [352, 294, '#ffd23f'], [382, 322, '#ff6f91']]
        .map(([x, y, c]) => C(x, y, 5.5, c) + C(x, y, 2.2, '#fff3b0')).join(''),

    school_ground: (u) =>
      sky(u, '#a9dff5', '#f1fbff') + cloud(70, 52) + cloud(330, 70, 0.7) +
      R(36, 118, 328, 152, '#f3d7a2') + R(26, 104, 348, 20, '#c4553f') +
      loop(5, (i) => R(58 + i * 62, 138, 36, 38, '#a6d9ee', 3, 'stroke="#8b6b3e" stroke-width="3"') + LN(76 + i * 62, 138, 76 + i * 62, 176, '#8b6b3e', 2)) +
      R(176, 200, 48, 70, '#7b4f2a', 5) + C(214, 236, 2.5, '#f5d76e') +
      LN(200, 24, 200, 104, '#6b7280', 3) + P('M200,26 L240,38 L200,52Z', '#2e9d52') + C(214, 38, 5, '#fff') + C(216, 37, 4, '#2e9d52') +
      R(0, 270, 400, 70, '#dcc79d') + LN(0, 288, 400, 288, '#cdb584', 2) +
      loop(4, (i) => R(24 + i * 100, 316, 60, 5, '#fff', 2, 'opacity=".6"')),

    street: (u) =>
      sky(u, '#b4e0f3', '#eef9fd') + cloud(300, 46, 0.8) + cloud(60, 70, 0.6) +
      building(0, 84, 150, '#e9a98a') + building(84, 70, 195, '#9fc3dd') + building(154, 92, 128, '#f0cf7a') +
      building(246, 72, 170, '#c9a6d9') + building(318, 82, 145, '#a9d6b5') +
      R(0, 250, 400, 24, '#6b7078') + loop(8, (i) => R(i * 52 + 8, 260, 30, 4, '#f1ecc8', 2)) +
      R(0, 274, 400, 66, '#cfc9bb') + R(0, 274, 400, 5, '#b5afa0') +
      LN(372, 146, 372, 274, '#46525e', 5) + C(372, 142, 10, '#ffe27a') + R(364, 134, 16, 4, '#46525e', 2),

    market: (u) =>
      sky(u, '#ffe3b3', '#fff4dc') + R(0, 250, 400, 90, '#dcbc8a') +
      stall(6, 186, '#e8554e', ['#e24b4b', '#f6b73c', '#e24b4b', '#ff8a3d']) +
      stall(208, 186, '#3aa876', ['#4caf50', '#8bc34a', '#e8554e', '#4caf50']) +
      loop(5, (i) => R(14 + i * 82, 322, 40, 5, '#c9a46c', 2)),

    farm: (u) =>
      sky(u, '#a8def5', '#f0fbff') + sun(60, 56) + cloud(200, 46, 0.9) + cloud(310, 90, 0.6) +
      P('M0,198 Q100,148 210,190 T400,182 L400,340 L0,340Z', '#a8d974') +
      P('M0,232 Q120,206 240,230 T400,224 L400,340 L0,340Z', '#8fcb5f') +
      R(262, 150, 110, 90, '#c0453a') + P('M250,152 L317,102 L384,152Z', '#8d2f27') +
      R(296, 184, 42, 56, '#f6ece0') + LN(296, 184, 338, 240, '#c0453a', 3) + LN(338, 184, 296, 240, '#c0453a', 3) +
      E(60, 248, 38, 24, '#e8c04a') + P('M30,248 Q60,200 90,248Z', '#f0d36a') +
      loop(9, (i) => R(i * 46 + 14, 232, 6, 34, '#b78b52', 2)) + R(0, 240, 400, 5, '#c9a36b') + R(0, 254, 400, 5, '#c9a36b') +
      R(0, 272, 400, 68, '#7fbf4a'),

    river: (u) =>
      sky(u, '#a5dcf3', '#eefaff') + sun(340, 58) + cloud(100, 52) + cloud(240, 36, 0.7) +
      P('M0,190 Q90,150 180,184 T400,176 L400,260 L0,260Z', '#9ad67f') +
      P('M0,222 Q100,212 200,224 T400,216 L400,290 Q300,300 200,288 T0,296Z', '#5db6e6') +
      loop(5, (i) => STROKE_PATH(`M${20 + i * 76},${246 + (i % 2) * 14} q10,-8 20,0 t20,0`, '#fff', 2.5, 'opacity=".75"')) +
      R(0, 290, 400, 50, '#76c862') +
      loop(4, (i) => LN(18 + i * 9, 292, 14 + i * 9, 250 - (i % 2) * 10, '#3f8f4a', 3) + E(14 + i * 9, 247 - (i % 2) * 10, 3, 9, '#8a5a2b')) +
      E(330, 296, 18, 8, '#b9b5aa') + E(354, 300, 12, 6, '#cfcbc0'),

    classroom: (u) =>
      R(0, 0, 400, 340, '#fdeebb') + R(0, 196, 400, 80, '#f4dc92') +
      R(0, 274, 400, 66, '#bd8a55') + loop(7, (i) => LN(0, 286 + i * 9, 400, 286 + i * 9, '#a97844', 1.5)) + R(0, 270, 400, 6, '#8d6238') +
      R(104, 46, 196, 112, '#2f5d50', 6, 'stroke="#8b5e34" stroke-width="7"') +
      STROKE_PATH('M126,80 q14,-14 28,0 t28,0 t28,0', '#f5f5f0', 3, 'opacity=".85"') +
      STROKE_PATH('M130,112 L186,112 M130,128 L170,128', '#f5f5f0', 3, 'opacity=".85"') +
      C(244, 112, 14, 'none', 'stroke="#f5f5f0" stroke-width="3" opacity=".85"') +
      R(150, 160, 100, 6, '#8b5e34', 2) +
      R(14, 52, 74, 96, '#bfe6f7', 4, 'stroke="#9a7a4e" stroke-width="5"') + LN(51, 52, 51, 148, '#9a7a4e', 4) + LN(14, 100, 88, 100, '#9a7a4e', 4) +
      R(322, 56, 58, 74, '#ffd1dc', 4, 'stroke="#d98aa0" stroke-width="3"') + C(351, 84, 14, '#ffb703') + R(334, 106, 34, 5, '#fb8500', 2) + R(334, 116, 24, 5, '#fb8500', 2),

    home: (u) =>
      R(0, 0, 400, 340, '#fbe1cd') +
      R(0, 274, 400, 66, '#c99a69') + loop(6, (i) => LN(0, 286 + i * 10, 400, 286 + i * 10, '#b88955', 1.5)) + R(0, 270, 400, 6, '#9f7448') +
      R(26, 44, 86, 100, '#bfe6f7', 4, 'stroke="#a98262" stroke-width="5"') + LN(69, 44, 69, 144, '#a98262', 4) +
      P('M16,36 L50,36 Q44,100 52,150 L16,150Z', '#e07a5f') + P('M122,36 L88,36 Q94,100 86,150 L122,150Z', '#e07a5f') +
      R(296, 50, 64, 50, '#fff3c9', 3, 'stroke="#8b5e34" stroke-width="5"') + P('M300,96 L322,70 L338,88 L348,78 L356,96Z', '#6fc45c') + C(338, 64, 7, '#ffd23f') +
      R(112, 170, 176, 70, '#e07a5f', 18) + R(100, 206, 200, 50, '#d96a4d', 14) + R(92, 196, 28, 62, '#c95a3f', 12) + R(280, 196, 28, 62, '#c95a3f', 12) +
      E(200, 306, 160, 20, '#8e63c9', 'opacity=".28"'),

    kitchen: (u) =>
      R(0, 0, 400, 340, '#d8f0ec') +
      loop(10, (i) => LN(i * 40, 0, i * 40, 196, '#c3e3de', 1.5)) + loop(5, (i) => LN(0, i * 40, 400, i * 40, '#c3e3de', 1.5)) +
      R(16, 34, 112, 74, '#e0b27e', 6, 'stroke="#b88950" stroke-width="3"') + LN(72, 34, 72, 108, '#b88950', 3) + C(66, 76, 3, '#7a5a30') + C(78, 76, 3, '#7a5a30') +
      R(272, 34, 112, 74, '#e0b27e', 6, 'stroke="#b88950" stroke-width="3"') + LN(328, 34, 328, 108, '#b88950', 3) + C(322, 76, 3, '#7a5a30') + C(334, 76, 3, '#7a5a30') +
      R(160, 40, 80, 76, '#bfe6f7', 4, 'stroke="#8aa6a2" stroke-width="5"') + LN(200, 40, 200, 116, '#8aa6a2', 3) +
      R(0, 200, 400, 76, '#b8784a') + R(0, 190, 400, 14, '#ece6da') +
      loop(5, (i) => R(8 + i * 80, 212, 68, 56, '#c58a58', 4, 'stroke="#9b6338" stroke-width="2"') + R(36 + i * 80, 222, 12, 4, '#7a5a30', 2)) +
      R(306, 160, 50, 32, '#8a96a3', 5) + R(302, 154, 58, 8, '#aab4bf', 4) + R(326, 146, 10, 8, '#6b7580', 3) +
      R(0, 276, 400, 64, '#efe3c8') +
      loop(10, (i) => loop(2, (j) => ((i + j) % 2 ? R(i * 40, 276 + j * 32, 40, 32, '#e3d3b0') : ''))),

    library: (u) =>
      R(0, 0, 400, 340, '#ead5af') + shelf(30) + shelf(108) + shelf(186) +
      R(0, 0, 400, 276, '#ffffff', 0, 'opacity=".16"') +
      R(0, 276, 400, 64, '#a9733f') + loop(6, (i) => LN(0, 288 + i * 10, 400, 288 + i * 10, '#955f2d', 1.5)),
  };

  /* ---------- characters ---------- */
  const SKIN = { boy: '#f0c8a0', girl: '#f0c8a0', teacher: '#e7b78a', mother: '#e9bb8e', father: '#d9a477', noor: '#f0c8a0' };
  const HAIR = '#2b2118';
  const SCALE = { boy: 0.82, girl: 0.82, teacher: 0.98, mother: 0.98, father: 1.02, noor: 0.88 };
  const NOOR_YELLOW = '#f5b82e';

  const star = (cx, cy, r) =>
    P('M' + Array.from({ length: 10 }, (_, i) => {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      return (cx + Math.cos(a) * rr).toFixed(1) + ',' + (cy + Math.sin(a) * rr).toFixed(1);
    }).join(' L') + 'Z', '#fff', `stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"`);

  function limb(points, shirt, skin) {
    const d = 'M' + points.map((p) => p.join(',')).join(' L');
    return (
      STROKE_PATH(d, INK, 13) +
      STROKE_PATH(d, skin, 9) +
      STROKE_PATH(`M${points[0].join(',')} L${points[0][0] + (points[1][0] - points[0][0]) * 0.45},${points[0][1] + (points[1][1] - points[0][1]) * 0.45}`, shirt, 11)
    );
  }

  function arms(mood, shirt, skin) {
    switch (mood) {
      case 'happy':
        return limb([[-24, -84], [-36, -52]], shirt, skin) + limb([[24, -84], [44, -114]], shirt, skin);
      case 'surprised':
        return limb([[-24, -84], [-44, -112]], shirt, skin) + limb([[24, -84], [44, -112]], shirt, skin);
      case 'thinking':
        return limb([[-24, -84], [-36, -52]], shirt, skin) + limb([[24, -84], [38, -66], [10, -90]], shirt, skin);
      case 'sad':
        return limb([[-24, -84], [-30, -48]], shirt, skin) + limb([[24, -84], [30, -48]], shirt, skin);
      default:
        return limb([[-24, -84], [-36, -52]], shirt, skin) + limb([[24, -84], [36, -52]], shirt, skin);
    }
  }

  function face(mood) {
    const line = `stroke="${INK}" stroke-width="2.4" stroke-linecap="round" fill="none"`;
    const eyeRing = `stroke="${INK}" stroke-width="1.8"`;
    switch (mood) {
      case 'happy':
        return (
          C(-18, -107, 4.5, '#ff8fa3', 'opacity=".55"') + C(18, -107, 4.5, '#ff8fa3', 'opacity=".55"') +
          `<path d="M-14,-119 Q-10,-125 -5,-119" ${line}/><path d="M5,-119 Q10,-125 14,-119" ${line}/>` +
          P('M-10,-107 Q0,-93 10,-107Z', '#b3382c', `stroke="${INK}" stroke-width="2" stroke-linejoin="round"`)
        );
      case 'surprised':
        return (
          C(-9, -120, 6, '#fff', eyeRing) + C(9, -120, 6, '#fff', eyeRing) + C(-9, -120, 2.6, INK) + C(9, -120, 2.6, INK) +
          `<path d="M-15,-131 Q-9,-136 -3,-131" ${line}/><path d="M3,-131 Q9,-136 15,-131" ${line}/>` +
          E(0, -100, 5, 7, '#7a1f1a', `stroke="${INK}" stroke-width="2"`)
        );
      case 'thinking':
        return (
          C(-8, -121, 3.2, INK) + C(10, -121, 3.2, INK) +
          `<path d="M-15,-129 Q-9,-134 -3,-130" ${line}/><path d="M3,-128 L15,-128" ${line}/>` +
          `<path d="M-5,-102 Q2,-106 8,-101" ${line}/>`
        );
      case 'sad':
        return (
          C(-9, -119, 3.2, INK) + C(9, -119, 3.2, INK) +
          `<path d="M-15,-127 L-4,-132" ${line}/><path d="M4,-132 L15,-127" ${line}/>` +
          `<path d="M-7,-98 Q0,-107 7,-98" ${line}/>`
        );
      default:
        return C(-9, -120, 3.2, INK) + C(9, -120, 3.2, INK) + `<path d="M-6,-103 Q0,-99 6,-103" ${line}/>`;
    }
  }

  /** One person in local coordinates: feet at (0,0), about 150 units tall. */
  function drawPerson(kind, colorName, mood) {
    kind = VOCAB.kinds.includes(kind) ? kind : 'boy';
    // Noor, the guide, always wears her own yellow kameez whatever colour the model asks for
    const shirt = kind === 'noor' ? NOOR_YELLOW : VOCAB.colors[colorName] || VOCAB.colors.blue;
    const skin = SKIN[kind];
    const dark = shade(shirt, -0.22);
    const legColor = kind === 'boy' ? '#3b4a6b' : '#f6f1e7';
    let s = E(0, 2, 34, 7, '#000', 'opacity=".14"');

    // legs and shoes
    s += R(-17, -42, 13, 40, legColor, 4, ST) + R(4, -42, 13, 40, legColor, 4, ST);
    s += E(-11, -2, 11, 5, '#3a2c26') + E(11, -2, 11, 5, '#3a2c26');

    // mother's headscarf sits behind the head
    if (kind === 'mother') {
      s += P('M-35,-114 Q-38,-158 0,-158 Q38,-158 35,-114 Q38,-80 30,-66 L-30,-66 Q-38,-80 -35,-114Z', shade(shirt, 0.35), ST);
    }
    // girl's braids and teacher's bun sit behind the head too
    if (kind === 'girl') {
      s += E(-31, -100, 8, 20, HAIR, ST) + E(31, -100, 8, 20, HAIR, ST) + C(-31, -82, 3.5, '#ffd166') + C(31, -82, 3.5, '#ffd166');
    }
    if (kind === 'teacher') s += C(0, -154, 11, HAIR, ST);
    // Noor's high ponytail swings out behind her head
    if (kind === 'noor') s += P('M10,-146 Q44,-160 42,-120 Q40,-96 29,-104 Q34,-126 10,-136Z', HAIR, ST);

    // torso
    if (kind === 'boy') {
      s += R(-25, -92, 50, 54, shirt, 13, ST) + R(8, -78, 12, 10, dark, 2);
    } else {
      s += P('M-24,-84 Q-24,-92 -16,-92 L16,-92 Q24,-92 24,-84 L31,-38 L-31,-38Z', shirt, ST) + LN(-29, -46, 29, -46, dark, 2.5);
      if (kind === 'father') s += C(0, -76, 1.8, '#fff') + C(0, -64, 1.8, '#fff') + C(0, -52, 1.8, '#fff');
      if (kind === 'noor') s += P('M-25,-91 Q0,-81 25,-91 L30,-72 Q0,-62 -30,-72Z', '#fff', ST) + star(0, -52, 8);
      if (kind === 'teacher') s += R(-5, -78, 10, 13, '#fff', 2, `stroke="${INK}" stroke-width="1.2"`) + LN(-3, -72, 3, -72, '#9aa5b1', 1.2);
    }

    s += arms(mood, shirt, skin);

    // head
    s += C(-27, -114, 5, skin, ST) + C(27, -114, 5, skin, ST) + C(0, -116, 27, skin, ST);

    // hair on top
    if (kind === 'father') {
      s += P('M-27,-124 Q-29,-148 0,-148 Q29,-148 27,-124 Q20,-134 0,-133 Q-20,-134 -27,-124Z', HAIR, ST);
    } else if (kind === 'mother') {
      s += P('M-24,-130 Q0,-148 24,-130 Q10,-138 -24,-130Z', HAIR);
    } else {
      s += P('M-28,-120 Q-31,-152 0,-152 Q31,-152 28,-120 Q22,-136 0,-134 Q-22,-136 -28,-120Z', HAIR, ST);
    }
    if (kind === 'girl') s += C(-17, -141, 5, '#ffd166', ST);
    if (kind === 'noor') s += C(17, -141, 5.5, '#ffd23f', ST);

    s += face(mood);

    if (kind === 'father') {
      s += P('M-11,-108 Q-5,-113 0,-109 Q5,-113 11,-108 Q6,-104 0,-106 Q-6,-104 -11,-108Z', HAIR);
    }
    if (kind === 'teacher') {
      s += C(-10, -120, 9, 'none', `stroke="${INK}" stroke-width="2"`) + C(10, -120, 9, 'none', `stroke="${INK}" stroke-width="2"`) + LN(-1, -120, 1, -120, INK, 2);
    }
    return s;
  }

  /* ---------- props (origin: bottom centre, or centre when lifted) ---------- */
  const PROPS = {
    book: { size: 's', draw: () =>
      P('M-30,-4 L-2,0 L-2,-26 L-30,-30Z', '#fff', ST) + P('M30,-4 L2,0 L2,-26 L30,-30Z', '#fff', ST) +
      P('M-34,-1 L-2,4 L2,4 L34,-1 L34,-4 L2,0 L-2,0 L-34,-4Z', '#d9534f', ST) +
      LN(-24, -12, -8, -10, '#9aa5b1', 1.5) + LN(-24, -19, -8, -17, '#9aa5b1', 1.5) + LN(8, -10, 24, -12, '#9aa5b1', 1.5) + LN(8, -17, 24, -19, '#9aa5b1', 1.5) },
    ball: { size: 's', draw: () =>
      C(0, -22, 22, '#f2a03d', ST) + STROKE_PATH('M-22,-22 Q0,-10 22,-22 M0,-44 Q-12,-22 0,0 M0,-44 Q12,-22 0,0', INK, 2) },
    apple: { size: 's', draw: () =>
      P('M0,-32 Q-24,-40 -22,-16 Q-18,2 0,0 Q18,2 22,-16 Q24,-40 0,-32Z', '#e24b4b', ST) + LN(0, -32, 3, -42, '#6b4423', 3) +
      P('M3,-38 Q14,-48 22,-40 Q12,-34 3,-38Z', '#4caf50', ST) + STROKE_PATH('M-13,-24 Q-16,-16 -12,-10', '#fff', 3, 'opacity=".6"') },
    mango: { size: 's', draw: () =>
      P('M2,-46 Q26,-42 26,-20 Q24,2 0,2 Q-22,0 -24,-22 Q-22,-44 2,-46Z', '#f6b73c', ST) +
      P('M2,-46 Q26,-42 26,-20 Q18,-30 2,-34Z', '#ef7a3a', 'opacity=".5"') + P('M2,-46 Q8,-58 22,-56 Q16,-46 2,-46Z', '#4caf50', ST) },
    banana: { size: 's', draw: () =>
      P('M-30,-34 Q-22,-4 20,-6 Q32,-8 32,-16 Q8,-12 -16,-36Z', '#f7d84a', ST) + P('M30,-8 Q34,-10 34,-16 L30,-14Z', '#6b4423') + LN(-30, -34, -33, -40, '#6b4423', 4) },
    tree: { size: 'l', scale: 1.05, draw: () =>
      R(-9, -72, 18, 72, '#8b5a2b', 3, ST) +
      blobs([[0, -98, 42], [-32, -78, 28], [32, -78, 28], [0, -124, 26]], '#48a957') + C(-12, -112, 7, '#5cc069', 'opacity=".7"') },
    cat: { size: 's', draw: () =>
      STROKE_PATH('M-24,-20 Q-50,-24 -42,-54', INK, 10) + STROKE_PATH('M-24,-20 Q-50,-24 -42,-54', '#f0a45d', 6) +
      E(0, -22, 26, 20, '#f0a45d', ST) + LN(-8, -38, -6, -30, '#c97d3a', 3) + LN(2, -40, 4, -31, '#c97d3a', 3) +
      E(-12, -2, 8, 4, '#f0a45d', ST) + E(10, -2, 8, 4, '#f0a45d', ST) +
      P('M12,-58 L14,-78 L26,-60Z', '#f0a45d', ST) + P('M26,-60 L36,-78 L38,-56Z', '#f0a45d', ST) + C(24, -46, 16, '#f0a45d', ST) +
      C(19, -48, 2.2, INK) + C(31, -48, 2.2, INK) + P('M23,-43 L27,-43 L25,-40Z', '#ee7aa6') +
      LN(32, -42, 45, -45, INK, 1.2) + LN(32, -40, 45, -38, INK, 1.2) },
    dog: { size: 's', draw: () =>
      STROKE_PATH('M-30,-30 Q-46,-44 -40,-58', INK, 9) + STROKE_PATH('M-30,-30 Q-46,-44 -40,-58', '#c9a06b', 5) +
      R(-24, -16, 9, 16, '#c9a06b', 3, ST) + R(14, -16, 9, 16, '#c9a06b', 3, ST) + E(0, -28, 32, 18, '#c9a06b', ST) +
      C(32, -50, 15, '#c9a06b', ST) + E(22, -48, 6, 13, '#8a5a2b', ST) + E(44, -46, 9, 6, '#e2c298', ST) + C(51, -48, 3, INK) + C(36, -54, 2.4, INK) +
      P('M44,-41 L48,-41 L46,-34Z', '#ee7aa6') },
    bird: { lift: 90, draw: () =>
      P('M-16,2 L-34,-6 L-32,10Z', '#2f7db5', ST) + E(0, 0, 18, 12, '#4aa3df', ST) + C(15, -8, 9, '#4aa3df', ST) +
      P('M23,-10 L33,-6 L23,-3Z', '#f5a623', ST) + C(18, -10, 2, INK) + P('M-6,-2 Q-2,-18 12,-12 Q4,-4 -6,-2Z', '#2f7db5', ST) +
      LN(-2, 12, -2, 18, INK, 2) + LN(5, 12, 5, 18, INK, 2) },
    flower: { size: 's', draw: () =>
      STROKE_PATH('M0,0 Q-3,-20 0,-44', '#3c9d4a', 4) + P('M0,-18 Q-16,-26 -18,-14 Q-8,-10 0,-18Z', '#4caf50', ST) +
      loop(6, (i) => { const a = (i * 60 * Math.PI) / 180; return C((Math.cos(a) * 10).toFixed(1), (-54 + Math.sin(a) * 10).toFixed(1), 7, '#ff6f91', ST); }) +
      C(0, -54, 6.5, '#ffd23f', ST) },
    pencil: { size: 's', draw: () =>
      `<g transform="rotate(-22)">` +
      R(-5, -64, 10, 52, '#f7c531', 1, ST) + P('M-5,-12 L5,-12 L0,2Z', '#f1c27d', ST) + P('M-1.6,-4 L1.6,-4 L0,2Z', INK) +
      R(-5, -70, 10, 8, '#f08ca0', 2, ST) + R(-5, -62, 10, 4, '#b0b7c3', 0, ST) + `</g>` },
    bag: { size: 's', draw: () =>
      STROKE_PATH('M-12,-52 Q0,-72 12,-52', INK, 3) + R(-24, -54, 48, 54, '#4c6ef5', 12, ST) + R(-16, -30, 32, 22, '#3b5bdb', 6, ST) + LN(-24, -40, 24, -40, INK, 1.5) + C(0, -19, 2.5, '#ffd43b') },
    kite: { lift: 100, draw: () =>
      STROKE_PATH('M0,36 Q-14,52 2,62 Q18,72 4,88', INK, 2) + P('M-2,52 L-12,46 L-12,58Z', '#3d7fd9', ST) + P('M4,76 L14,70 L14,82Z', '#3aa876', ST) +
      P('M0,-34 L24,0 L0,36 L-24,0Z', '#ef5da8', ST) + P('M0,-34 L24,0 L0,0Z', '#ffd23f', 'opacity=".85"') + LN(0, -34, 0, 36, INK, 1.5) + LN(-24, 0, 24, 0, INK, 1.5) },
    cup: { size: 's', draw: () =>
      E(0, 1, 24, 4, '#e9edf2', ST) + STROKE_PATH('M17,-26 Q34,-26 31,-12 Q29,-6 14,-8', INK, 3) +
      P('M-18,-32 L18,-32 L14,0 L-14,0Z', '#fff', ST) + R(-16, -31, 32, 7, '#b0652d') +
      STROKE_PATH('M-6,-38 Q-12,-48 -4,-54 Q2,-60 -4,-66 M6,-38 Q0,-48 8,-54 Q14,-60 8,-66', '#9aa5b1', 2.5, 'opacity=".75"') },
    chair: { size: 'l', draw: () =>
      R(-22, -82, 10, 52, '#a9743f', 3, ST) + R(-22, -38, 44, 9, '#c18a52', 3, ST) + R(-20, -30, 7, 30, '#a9743f', 2, ST) + R(13, -30, 7, 30, '#a9743f', 2, ST) },
    table: { size: 'l', draw: () =>
      R(-40, -42, 8, 42, '#a9743f', 2, ST) + R(32, -42, 8, 42, '#a9743f', 2, ST) + R(-46, -52, 92, 10, '#b97f48', 3, ST) },
    house: { size: 'l', scale: 0.95, draw: () =>
      R(-46, -62, 92, 62, '#f2c879', 2, ST) + P('M-58,-62 L0,-110 L58,-62Z', '#c8553d', ST) + R(-10, -40, 20, 40, '#7b4f2a', 3, ST) +
      R(-38, -50, 20, 18, '#bfe6f7', 2, ST) + R(18, -50, 20, 18, '#bfe6f7', 2, ST) + LN(-28, -50, -28, -32, INK, 1.5) + LN(28, -50, 28, -32, INK, 1.5) + C(6, -20, 1.8, '#ffd23f') },
    car: { size: 'l', scale: 0.9, draw: () =>
      P('M-52,-16 L-52,-32 Q-48,-37 -32,-39 L-20,-56 Q-16,-60 -2,-60 L22,-60 Q30,-60 34,-54 L44,-39 Q56,-37 56,-28 L56,-16Z', '#e8554e', ST) +
      P('M-18,-52 L-6,-54 L-6,-40 L-30,-40Z', '#bfe6f7', ST) + P('M2,-54 L22,-54 L32,-40 L2,-40Z', '#bfe6f7', ST) +
      C(-30, -14, 12, '#2c3440', ST) + C(-30, -14, 5, '#cfd6de') + C(32, -14, 12, '#2c3440', ST) + C(32, -14, 5, '#cfd6de') + R(48, -30, 8, 6, '#ffe27a', 2) },
    fish: { size: 's', draw: () =>
      C(0, -30, 28, '#d7effa') + E(-2, -28, 13, 8, '#f5933d', ST) + P('M10,-28 L22,-36 L22,-20Z', '#f5933d', ST) + C(-9, -30, 1.8, INK) +
      P('M-18,-6 Q-14,-20 -10,-6Z', '#4caf50') + C(0, -30, 28, 'none', ST) + R(-14, -3, 28, 5, '#a9743f', 2, ST) },
    clock: { lift: 150, draw: () =>
      C(0, 0, 24, '#fff', `stroke="${INK}" stroke-width="3.5"`) +
      loop(12, (i) => { const a = (i * 30 * Math.PI) / 180; return LN((Math.sin(a) * 17).toFixed(1), (-Math.cos(a) * 17).toFixed(1), (Math.sin(a) * 20).toFixed(1), (-Math.cos(a) * 20).toFixed(1), INK, 2); }) +
      LN(0, 0, 0, -14, INK, 3) + LN(0, 0, 10, 5, INK, 3) + C(0, 0, 2.5, '#e8554e') },
    balloon: { lift: 110, draw: () =>
      STROKE_PATH('M0,24 Q-8,42 2,60 Q8,72 0,86', INK, 1.8) + E(0, 0, 19, 24, '#ff6b81', ST) + P('M-4,24 L4,24 L0,30Z', '#ff6b81', ST) +
      STROKE_PATH('M-9,-12 Q-12,-4 -9,4', '#fff', 3, 'opacity=".6"') },
    umbrella: { size: 's', scale: 0.9, draw: () =>
      STROKE_PATH('M0,-54 L0,-8 Q0,0 -8,0', INK, 3.5) + P('M-38,-54 Q0,-104 38,-54 Q25,-60 12.7,-54 Q0,-62 -12.7,-54 Q-25,-60 -38,-54Z', '#7c4dff', ST) +
      P('M-12.7,-54 Q-6,-80 0,-98 Q6,-80 12.7,-54 Q6,-60 0,-54 Q-6,-60 -12.7,-54Z', '#ffd23f') },
  };

  /* ---------- composition ---------- */
  let uid = 0;

  function slotXs(n) {
    if (n <= 1) return [200];
    if (n === 2) return [282, 118];
    return [310, 200, 90];
  }

  function choose(cands, taken, minDist) {
    let best = cands[0];
    let bestScore = -1;
    for (const c of cands) {
      const d = taken.length ? Math.min(...taken.map((t) => Math.abs(t - c))) : 999;
      if (d >= minDist) return c;
      if (d > bestScore) { bestScore = d; best = c; }
    }
    return best;
  }

  function placeProps(names, castXs) {
    const taken = castXs.slice();
    const liftTaken = [];
    const out = [];
    for (const name of names) {
      const def = PROPS[name];
      if (!def) continue;
      const scale = def.scale || 1;
      if (def.lift) {
        const x = choose([330, 70, 200, 130, 270], liftTaken.concat(castXs), 55);
        liftTaken.push(x);
        out.push({ name, x, y: GROUND - def.lift, scale, layer: 'back' });
      } else if (def.size === 'l') {
        const x = choose([50, 350, 130, 270], taken, 78);
        taken.push(x);
        out.push({ name, x, y: GROUND, scale, layer: 'back' });
      } else {
        const x = choose([200, 130, 270, 75, 325, 160, 240, 38, 362], taken, 56);
        taken.push(x);
        out.push({ name, x, y: GROUND + 12, scale: scale * 1.05, layer: 'front' });
      }
    }
    return out;
  }

  function renderProp(p) {
    if (hasProp(p.name)) return propImage(p);
    return `<g transform="translate(${p.x},${p.y}) scale(${p.scale})">${PROPS[p.name].draw()}</g>`;
  }

  /* ---------- picture library (optional) ----------
   * When the app has loaded public/art/manifest.json (useImages), panels are
   * built from the pictures in public/art. Anything the library does not have
   * (and every test run in Node) falls back to the code-drawn art above. */
  let LIB = null;
  let LIB_BASE = 'art/';

  // Height of each character in panel units (the panel is 400 x 340, feet on y = 300).
  const CHAR_H = { boy: 150, girl: 150, teacher: 188, mother: 180, father: 192, noor: 158 };
  // Longest side of each object in panel units.
  const PROP_SIZE = {
    book: 62, ball: 40, apple: 40, mango: 44, banana: 56, tree: 178, cat: 70, dog: 78,
    bird: 62, flower: 72, pencil: 72, bag: 62, kite: 88, cup: 46, chair: 92, table: 104,
    house: 124, car: 118, fish: 58, clock: 58, balloon: 74, umbrella: 72,
  };

  function useImages(manifest, base) {
    LIB = manifest && manifest.chars ? manifest : null;
    if (base) LIB_BASE = base;
  }

  const hasChar = (kind, mood) => !!(LIB && LIB.chars[kind] && LIB.chars[kind].includes(mood) && LIB.charAspect[kind]);
  const hasProp = (name) => !!(LIB && LIB.props[name]);
  const hasScene = (name) => !!(LIB && LIB.scenes.includes(name));
  const artUrl = (folder, file) => `${LIB_BASE}${folder}/${file}.${LIB.ext || 'webp'}`;

  function imageEl(href, x, y, w, h, extra = '') {
    return `<image href="${href}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"${extra} decoding="async"/>`;
  }

  function charImage(kind, mood, x, mirrored) {
    const h = CHAR_H[kind] || 160;
    const w = h * LIB.charAspect[kind];
    const flip = mirrored ? ' scale(-1,1)' : '';
    return `<g transform="translate(${x},${GROUND})${flip}">${imageEl(artUrl('chars', `${kind}-${mood}`), -w / 2, -h + 2, w, h)}</g>`;
  }

  function propImage(p) {
    const size = PROP_SIZE[p.name] || 60;
    const asp = LIB.props[p.name];
    const w = asp >= 1 ? size : size * asp;
    const h = asp >= 1 ? size / asp : size;
    const lifted = !!PROPS[p.name].lift;
    const y = lifted ? p.y - h / 2 : p.y - h;
    return imageEl(artUrl('props', p.name), p.x - w / 2, y, w, h);
  }

  /** panel: {scene, cast:[{id,mood}], props:[]}, characters: [{id,kind,color,name}] */
  function renderPanelSVG(panel, characters, { label = '' } = {}) {
    uid += 1;
    const scene = BG[panel.scene] || BG.classroom;
    const cast = (panel.cast || []).slice(0, 3);
    const xs = slotXs(cast.length);
    const byId = {};
    (characters || []).forEach((c) => { byId[c.id] = c; });
    const placed = placeProps(panel.props || [], xs);

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 340" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid slice">`;
    svg += hasScene(panel.scene) ? imageEl(artUrl('scenes', panel.scene), 0, 0, 400, 340, ' preserveAspectRatio="xMidYMid slice"') : scene(uid);
    svg += placed.filter((p) => p.layer === 'back').map(renderProp).join('');
    cast.forEach((member, i) => {
      const c = byId[member.id];
      if (!c) return;
      const x = xs[i];
      if (hasChar(c.kind, member.mood)) { svg += charImage(c.kind, member.mood, x, x > 200); return; }
      const s = SCALE[c.kind] || 0.85;
      const sx = x > 200 ? -s : s; // the right-hand character is mirrored so gestures point inward
      svg += `<g transform="translate(${x},${GROUND}) scale(${sx},${s})">${drawPerson(c.kind, c.color, member.mood)}</g>`;
    });
    svg += placed.filter((p) => p.layer === 'front').map(renderProp).join('');
    return svg + '</svg>';
  }

  return {
    renderPanelSVG,
    slotXs,
    slotPercents: (n) => slotXs(n).map((x) => (x / 400) * 100),
    drawPerson,
    /** One character on its own, for the app screens (Noor welcoming, coaching ...). */
    renderCharacter: (kind, mood, label = '') => {
      if (hasChar(kind, mood)) {
        const asp = LIB.charAspect[kind];
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${(asp * 100).toFixed(1)} 100" role="img" aria-label="${esc(label)}">${imageEl(artUrl('chars', `${kind}-${mood}`), 0, 0, asp * 100, 100)}</svg>`;
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -166 120 182" role="img" aria-label="${esc(label)}">${drawPerson(kind, 'yellow', mood)}</svg>`;
    },
    useImages,
    drawProp: (name) => {
      const def = PROPS[name];
      if (!def) return '';
      if (hasProp(name)) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 ${(100 / LIB.props[name]).toFixed(1)}">${imageEl(artUrl('props', name), 0, 0, 100, 100 / LIB.props[name])}</svg>`;
      const box = def.lift ? '-60 -60 120 150' : '-70 -150 140 165';
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${def.draw()}</svg>`;
    },
    SCENE_NAMES: Object.keys(BG),
    PROP_NAMES: Object.keys(PROPS),
    renderSceneOnly: (name) => hasScene(name) ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 340">${imageEl(artUrl('scenes', name), 0, 0, 400, 340, ' preserveAspectRatio="xMidYMid slice"')}</svg>` : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 340">${(BG[name] || BG.classroom)(++uid)}</svg>`,
  };
});
