// Procedural "sky plates": every extended object is painted once into a
// transparent Canvas2D texture. No downloaded images: the Moon, planets,
// nebulae and galaxies are generated from deterministic code.
// Star fields are NOT painted here — the eyepiece shader draws them from the
// catalogue so they stay sharp and respond to seeing and magnitude limits.

import { targetById } from './targets.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/** Soft elliptical blob with a radial falloff, drawn in the current transform. */
function blob(ctx, x, y, rx, ry, rot, rgb, alpha, power = 1) {
  if (rx <= 0 || ry <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  const [r, gch, b] = rgb;
  g.addColorStop(0, `rgba(${r},${gch},${b},${alpha})`);
  g.addColorStop(0.45 * (1 - 0.25 * (power - 1)), `rgba(${r},${gch},${b},${alpha * 0.62})`);
  g.addColorStop(0.78, `rgba(${r},${gch},${b},${alpha * 0.18})`);
  g.addColorStop(1, `rgba(${r},${gch},${b},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function radialSphere(ctx, cx, cy, r, stops) {
  const g = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.05, cx, cy, r);
  for (const [t, color] of stops) g.addColorStop(t, color);
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
}

// ───────────────────────────────────────────────────────────── Moon ──
function paintMoon(ctx, size) {
  const rnd = mulberry32(4242);
  const c = size / 2;
  const R = size * (15.5 / 45) ; // Moon radius: 15.5′ inside a 45′ plate
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.clip();

  const base = ctx.createRadialGradient(c - R * 0.2, c - R * 0.25, R * 0.1, c, c, R * 1.05);
  base.addColorStop(0, '#d9dadb');
  base.addColorStop(0.6, '#c6c8cb');
  base.addColorStop(1, '#9fa2a8');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // brighter highland patches
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * R;
    blob(ctx, c + Math.cos(a) * r, c + Math.sin(a) * r, 30 + rnd() * 90, 25 + rnd() * 70, rnd() * 3, [235, 234, 228], 0.05 + rnd() * 0.08);
  }

  // maria — approximate near-side layout, slightly rotated for natural look
  const maria = [
    [-0.32, -0.34, 0.3, 0.27, -0.3, 0.5], // Imbrium
    [0.12, -0.32, 0.17, 0.17, 0, 0.46], // Serenitatis
    [0.29, -0.05, 0.19, 0.15, 0.2, 0.44], // Tranquillitatis
    [0.63, -0.13, 0.09, 0.12, 0, 0.5], // Crisium
    [0.46, 0.17, 0.13, 0.12, 0.3, 0.36], // Fecunditatis
    [0.28, 0.26, 0.08, 0.09, 0, 0.33], // Nectaris
    [-0.11, 0.36, 0.14, 0.15, 0, 0.35], // Nubium
    [-0.34, 0.29, 0.12, 0.11, 0, 0.37], // Humorum
    [-0.59, -0.04, 0.21, 0.36, 0.1, 0.4], // Procellarum
    [-0.05, -0.66, 0.44, 0.06, 0.04, 0.3], // Frigoris
    [-0.02, -0.09, 0.09, 0.08, 0, 0.26], // Vaporum
    [-0.24, 0.02, 0.085, 0.09, 0, 0.3], // Cognitum
    [-0.39, 0.07, 0.1, 0.1, 0, 0.27], // Insularum
    [0.5, 0.05, 0.07, 0.06, 0, 0.28],
  ];
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(-0.18);
  for (const [mx, my, mrx, mry, rot, alpha] of maria) {
    blob(ctx, mx * R, my * R, mrx * R, mry * R, rot, [78, 84, 98], alpha);
  }
  ctx.restore();

  // ray systems first (they sit on top of the maria and highlands)
  const rays = (x, y, radius, count, alpha, len) => {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rnd() * 0.4;
      const L = radius * len * (0.55 + rnd() * 0.8);
      const g = ctx.createLinearGradient(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L);
      g.addColorStop(0, `rgba(240,240,235,${alpha})`);
      g.addColorStop(0.5, `rgba(235,235,230,${alpha * 0.45})`);
      g.addColorStop(1, 'rgba(235,235,230,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.2 + rnd() * 2.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L);
      ctx.stroke();
    }
    ctx.restore();
  };
  // Tycho (south), Copernicus (west of centre), Kepler, Aristarchus
  rays(c + 0.04 * R, c + 0.62 * R, R * 0.09, 26, 0.11, 6.5);
  rays(c - 0.27 * R, c - 0.05 * R, R * 0.05, 14, 0.09, 4.5);
  rays(c - 0.5 * R, c - 0.2 * R, R * 0.04, 10, 0.07, 3.2);
  rays(c - 0.5 * R, c - 0.31 * R, R * 0.035, 8, 0.08, 2.2);

  // craters
  const crater = (x, y, cr, dark = 0.16, bright = 0.22) => {
    // bright ejecta blanket
    blob(ctx, x, y, cr * 2.1, cr * 2.1, 0, [235, 234, 228], 0.07);
    // floor
    const g = ctx.createRadialGradient(x + cr * 0.25, y + cr * 0.25, cr * 0.1, x, y, cr);
    g.addColorStop(0, `rgba(70,74,84,${dark * 0.9})`);
    g.addColorStop(0.75, `rgba(92,96,108,${dark})`);
    g.addColorStop(1, 'rgba(120,122,132,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, cr, 0, Math.PI * 2);
    ctx.fill();
    // rim: lit upper-left, shadowed lower-right
    ctx.lineWidth = Math.max(1, cr * 0.14);
    ctx.strokeStyle = `rgba(245,244,238,${bright})`;
    ctx.beginPath();
    ctx.arc(x, y, cr * 0.92, Math.PI * 0.95, Math.PI * 1.95);
    ctx.stroke();
    ctx.strokeStyle = `rgba(52,56,68,${dark * 1.4})`;
    ctx.beginPath();
    ctx.arc(x, y, cr * 0.92, Math.PI * 0.02, Math.PI * 0.92);
    ctx.stroke();
  };

  for (let i = 0; i < 320; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * R * 0.99;
    const cr = (1.6 + rnd() ** 3.2 * 30) * (R / 529);
    crater(c + Math.cos(a) * rr, c + Math.sin(a) * rr, cr, 0.12 + rnd() * 0.1, 0.14 + rnd() * 0.16);
  }
  // Notable large craters
  crater(c - 0.18 * R, c - 0.64 * R, 0.05 * R, 0.42, 0.2); // Plato, dark floor
  crater(c + 0.04 * R, c + 0.63 * R, 0.028 * R, 0.14, 0.35); // Tycho
  crater(c - 0.27 * R, c - 0.06 * R, 0.03 * R, 0.14, 0.3); // Copernicus
  crater(c - 0.5 * R, c - 0.31 * R, 0.016 * R, 0.08, 0.4); // Aristarchus (bright)
  blob(ctx, c - 0.5 * R, c - 0.31 * R, 0.05 * R, 0.05 * R, 0, [255, 250, 240], 0.25);
  crater(c - 0.48 * R, c - 0.2 * R, 0.018 * R, 0.14, 0.28); // Kepler

  // fine grain
  for (let i = 0; i < 5000; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * R;
    const bright = rnd() > 0.5;
    ctx.fillStyle = bright ? `rgba(255,255,250,${0.03 + rnd() * 0.05})` : `rgba(30,34,48,${0.03 + rnd() * 0.05})`;
    ctx.fillRect(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 1 + rnd(), 1 + rnd());
  }

  // spherical shading: light from upper-left, limb darkening
  const shade = ctx.createRadialGradient(c - R * 0.35, c - R * 0.35, R * 0.1, c, c, R * 1.02);
  shade.addColorStop(0, 'rgba(255,252,240,0.10)');
  shade.addColorStop(0.55, 'rgba(0,0,0,0)');
  shade.addColorStop(0.86, 'rgba(8,10,22,0.22)');
  shade.addColorStop(1, 'rgba(4,6,16,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, size, size);

  ctx.restore();
}

// ─────────────────────────────────────────────────────────── Jupiter ──
function paintJupiter(ctx, size) {
  const rnd = mulberry32(1717);
  const c = size / 2;
  const pxArcsec = size / 70;
  const rx = 20 * pxArcsec;
  const ry = rx * 0.935;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(c, c, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();

  const bands = [
    [-1.02, '#8f96a6'],
    [-0.86, '#a7a49f'],
    [-0.7, '#8a7a73'],
    [-0.58, '#cdbb9f'],
    [-0.5, '#b3764e'],
    [-0.42, '#d9ba90'],
    [-0.33, '#a25f3e'],
    [-0.2, '#e6d1b0'],
    [-0.08, '#f0e2c5'],
    [0.04, '#efe0c0'],
    [0.13, '#b26a43'],
    [0.25, '#d8b68b'],
    [0.34, '#9f9088'],
    [0.48, '#cbb99e'],
    [0.62, '#b0805b'],
    [0.74, '#a79683'],
    [0.86, '#8f8a94'],
    [1.02, '#7c8292'],
  ];

  const sampleBand = (y) => {
    const yy = Math.max(-1, Math.min(1, y));
    for (let i = 1; i < bands.length; i++) {
      if (yy <= bands[i][0]) {
        const t = (yy - bands[i - 1][0]) / (bands[i][0] - bands[i - 1][0]);
        const a = hexToRgb(bands[i - 1][1]);
        const b = hexToRgb(bands[i][1]);
        return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * t));
      }
    }
    return hexToRgb(bands[bands.length - 1][1]);
  };

  // base bands as smooth vertical gradient
  const g = ctx.createLinearGradient(0, c - ry, 0, c + ry);
  for (const [y, color] of bands) g.addColorStop(Math.max(0, Math.min(1, (y + 1) / 2)), color);
  ctx.fillStyle = g;
  ctx.fillRect(c - rx, c - ry, rx * 2, ry * 2);

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // stretched turbulence streaks along latitude circles
  for (let i = 0; i < 520; i++) {
    const y = (rnd() * 2 - 1) * 0.94;
    const x = (rnd() * 2 - 1) * rx;
    const col = sampleBand(y + (rnd() - 0.5) * 0.05);
    const shift = (rnd() - 0.5) * 46;
    const rgb = col.map((v) => Math.round(clamp(v + shift, 0, 255)));
    const w = (0.08 + rnd() * 0.4) * rx;
    const h = (0.008 + rnd() ** 2 * 0.045) * ry;
    blob(ctx, x, c + y * ry, w, h, (rnd() - 0.5) * 0.06, rgb, 0.07 + rnd() * 0.12);
  }
  // wavy belt edges
  for (const [lineY, color, alpha, width] of [
    [-0.34, [250, 230, 200], 0.16, 3],
    [-0.2, [90, 50, 35], 0.2, 4],
    [0.12, [252, 235, 205], 0.16, 3],
    [0.26, [92, 55, 38], 0.2, 4],
    [0.62, [245, 228, 200], 0.1, 3],
    [-0.56, [80, 60, 55], 0.14, 3],
  ]) {
    ctx.strokeStyle = `rgba(${color[0]},${color[1]},${color[2]},${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let x = -rx; x <= rx; x += 8) {
      const t = x / rx;
      const wave = Math.sin(t * 9 + lineY * 20) * 0.018 + Math.sin(t * 23 + lineY) * 0.008;
      const y = c + (lineY + wave) * ry * Math.sqrt(Math.max(0, 1 - t * t * 0.98));
      if (x === -rx) ctx.moveTo(c + x, y);
      else ctx.lineTo(c + x, y);
    }
    ctx.stroke();
  }

  // Great Red Spot
  const gx = c + rx * 0.3;
  const gy = c + ry * 0.3;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(-0.06);
  blob(ctx, 0, 0, rx * 0.3, ry * 0.17, 0, [240, 215, 180], 0.55); // pale hollow
  blob(ctx, 0, 0, rx * 0.24, ry * 0.135, 0, [196, 96, 66], 0.92);
  blob(ctx, -rx * 0.02, -ry * 0.01, rx * 0.15, ry * 0.085, 0, [222, 128, 92], 0.85);
  blob(ctx, 0, 0, rx * 0.08, ry * 0.045, 0, [176, 78, 56], 0.85);
  ctx.restore();

  // white ovals in the southern temperature belts
  for (const [ox, oy, sx, sy] of [
    [-0.42, 0.36, 0.05, 0.028],
    [-0.3, 0.4, 0.035, 0.022],
    [-0.56, 0.32, 0.03, 0.02],
    [0.5, -0.26, 0.035, 0.02],
    [-0.1, -0.36, 0.03, 0.018],
  ]) {
    blob(ctx, c + ox * rx, c + oy * ry, sx * rx, sy * ry, 0, [250, 246, 236], 0.75);
  }
  // polar hoods
  blob(ctx, c, c - ry * 0.96, rx * 0.75, ry * 0.2, 0, [92, 100, 120], 0.55);
  blob(ctx, c, c + ry * 0.96, rx * 0.7, ry * 0.18, 0, [86, 92, 112], 0.5);

  // limb darkening
  const limb = ctx.createRadialGradient(c - rx * 0.1, c - ry * 0.1, rx * 0.3, c, c, rx * 1.02);
  limb.addColorStop(0, 'rgba(0,0,0,0)');
  limb.addColorStop(0.7, 'rgba(12,16,34,0.08)');
  limb.addColorStop(0.93, 'rgba(10,14,30,0.34)');
  limb.addColorStop(1, 'rgba(6,10,24,0.62)');
  ctx.fillStyle = limb;
  ctx.fillRect(c - rx, c - ry, rx * 2, ry * 2);

  ctx.restore();
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

// ──────────────────────────────────────────────────────────── Saturn ──
function paintSaturn(ctx, size) {
  const rnd = mulberry32(2020);
  const c = size / 2;
  const pxArcsec = size / 90;
  const pr = 8.4 * pxArcsec;
  const pry = pr * 0.9;
  const tilt = 0.33; // sin of the ring opening angle
  const rot = -0.2;

  const ringTransform = (fn) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(rot);
    ctx.scale(1, tilt);
    fn();
    ctx.restore();
  };

  const ringBands = [
    [132, 150, [150, 140, 122], 0.3], // C ring
    [150, 168, [228, 214, 186], 0.88],
    [166, 192, [240, 228, 202], 0.95], // B ring
    [192, 197, [120, 110, 95], 0.0], // Cassini division
    [197, 220, [212, 198, 168], 0.8], // A ring
    [212, 214, [110, 100, 88], 0.0], // Encke gap
    [214, 224, [200, 186, 156], 0.68],
    [231, 234, [200, 190, 170], 0.28], // F ring
  ];

  const drawRings = (half) => {
    ringTransform(() => {
      ctx.save();
      ctx.beginPath();
      if (half === 'back') ctx.rect(-400, -400, 800, 400);
      else ctx.rect(-400, 0, 800, 400);
      ctx.clip();
      for (const [r1, r2, col, alpha] of ringBands) {
        if (alpha <= 0) continue;
        ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${alpha})`;
        ctx.lineWidth = r2 - r1;
        ctx.beginPath();
        ctx.arc(0, 0, (r1 + r2) / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      // fine ringlet texture
      for (let i = 0; i < 70; i++) {
        const r = 150 + rnd() * 74;
        ctx.strokeStyle = rnd() > 0.5 ? 'rgba(255,245,225,0.13)' : 'rgba(90,78,62,0.14)';
        ctx.lineWidth = 0.8 + rnd() * 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });
  };

  drawRings('back');

  // planet globe
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(c, c, pr, pry, 0, 0, Math.PI * 2);
  ctx.clip();
  const g = ctx.createLinearGradient(0, c - pry, 0, c + pry);
  g.addColorStop(0, '#b9aa84');
  g.addColorStop(0.2, '#e2d2a4');
  g.addColorStop(0.42, '#f0e2b8');
  g.addColorStop(0.6, '#e6d2a0');
  g.addColorStop(0.8, '#c3b388');
  g.addColorStop(1, '#9c8f70');
  ctx.fillStyle = g;
  ctx.fillRect(c - pr, c - pry, pr * 2, pry * 2);

  // subtle belts
  for (const [y, h, alpha] of [
    [-0.5, 0.08, 0.16],
    [-0.25, 0.06, 0.12],
    [0.05, 0.09, 0.16],
    [0.3, 0.05, 0.12],
    [0.55, 0.07, 0.2],
  ]) {
    ctx.fillStyle = `rgba(140,110,70,${alpha})`;
    ctx.fillRect(c - pr, c + y * pry - h * pry, pr * 2, h * pry * 2);
  }
  for (let i = 0; i < 120; i++) {
    const y = (rnd() * 2 - 1) * 0.85;
    blob(ctx, c + (rnd() * 2 - 1) * pr, c + y * pry, pr * (0.15 + rnd() * 0.3), pry * 0.025, 0, rnd() > 0.5 ? [252, 240, 210] : [170, 140, 100], 0.1);
  }
  // ring shadow across the globe
  ringTransform(() => {
    ctx.strokeStyle = 'rgba(52,38,22,0.34)';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.arc(0, 0, 176, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(52,38,22,0.22)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 210, 0, Math.PI * 2);
    ctx.stroke();
  });
  const limb = ctx.createRadialGradient(c - pr * 0.12, c - pry * 0.12, pr * 0.25, c, c, pr * 1.02);
  limb.addColorStop(0, 'rgba(0,0,0,0)');
  limb.addColorStop(0.72, 'rgba(20,18,30,0.07)');
  limb.addColorStop(0.94, 'rgba(14,12,26,0.36)');
  limb.addColorStop(1, 'rgba(8,8,20,0.6)');
  ctx.fillStyle = limb;
  ctx.fillRect(c - pr, c - pry, pr * 2, pry * 2);
  ctx.restore();

  drawRings('front');

  // planet shadow on the rings (right/far side), applied only where pixels exist
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.translate(c, c);
  ctx.rotate(rot);
  const sh = ctx.createLinearGradient(30, 0, 300, 0);
  sh.addColorStop(0, 'rgba(2,3,10,0.0)');
  sh.addColorStop(0.12, 'rgba(2,3,10,0.72)');
  sh.addColorStop(0.75, 'rgba(2,3,10,0.5)');
  sh.addColorStop(1, 'rgba(2,3,10,0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(120, -40, 190, 75, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ────────────────────────────────────────────────────────────── Mars ──
function paintMars(ctx, size) {
  const rnd = mulberry32(3033);
  const c = size / 2;
  const pxArcsec = size / 48;
  const R = 7.5 * pxArcsec;
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.clip();

  radialSphere(ctx, c, c, R, [
    [0, '#e08a56'],
    [0.55, '#d2703f'],
    [0.86, '#b6532f'],
    [1, '#8c3f28'],
  ]);

  // big dark albedo features (unit-disc coordinates, y down)
  const dark = (x, y, rx, ry, rot, alpha) => blob(ctx, c + x * R, c + y * R, rx * R, ry * R, rot, [92, 48, 36], alpha);
  // Syrtis Major
  dark(0.22, -0.1, 0.32, 0.16, 0.85, 0.62);
  dark(0.12, 0.05, 0.24, 0.14, 0.6, 0.5);
  // Sinus Sabaeus / Meridiani
  dark(0.06, 0.26, 0.3, 0.085, 0.05, 0.46);
  dark(-0.14, 0.3, 0.22, 0.08, -0.15, 0.4);
  // Mare Acidalium
  dark(-0.16, -0.48, 0.22, 0.13, 0.25, 0.52);
  dark(-0.32, -0.34, 0.12, 0.1, 0.4, 0.4);
  // Mare Erythraeum
  dark(-0.32, 0.3, 0.24, 0.15, -0.35, 0.44);
  // Solis Lacus
  dark(-0.34, -0.02, 0.1, 0.075, 0.2, 0.48);
  // Aurorae / narrow streaks
  dark(0.48, 0.2, 0.15, 0.045, 0.9, 0.34);
  dark(-0.1, 0.06, 0.16, 0.06, -0.5, 0.26);

  // bright dusty regions
  for (let i = 0; i < 60; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * R * 0.9;
    blob(ctx, c + Math.cos(a) * rr, c + Math.sin(a) * rr, R * (0.06 + rnd() * 0.16), R * (0.05 + rnd() * 0.12), rnd() * 3, [240, 170, 110], 0.06 + rnd() * 0.07);
  }
  // fine mottling
  for (let i = 0; i < 2600; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * R;
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,200,150,${0.03 + rnd() * 0.05})` : `rgba(80,36,24,${0.03 + rnd() * 0.05})`;
    ctx.fillRect(c + Math.cos(a) * rr, c + Math.sin(a) * rr, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
  }

  // polar caps
  blob(ctx, c + 0.02 * R, c - 0.99 * R, 0.42 * R, 0.17 * R, 0, [250, 248, 242], 0.95);
  blob(ctx, c + 0.04 * R, c + 0.99 * R, 0.3 * R, 0.12 * R, 0, [246, 244, 238], 0.85);
  // bluish limb haze
  ctx.strokeStyle = 'rgba(180,200,255,0.22)';
  ctx.lineWidth = R * 0.035;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.985, 0, Math.PI * 2);
  ctx.stroke();
  // limb darkening
  const limb = ctx.createRadialGradient(c - R * 0.25, c - R * 0.25, R * 0.2, c, c, R * 1.02);
  limb.addColorStop(0, 'rgba(255,220,180,0.08)');
  limb.addColorStop(0.58, 'rgba(0,0,0,0)');
  limb.addColorStop(0.9, 'rgba(20,8,6,0.3)');
  limb.addColorStop(1, 'rgba(10,4,6,0.62)');
  ctx.fillStyle = limb;
  ctx.fillRect(c - R, c - R, R * 2, R * 2);
  ctx.restore();
}

// ───────────────────────────────────────────────────────────── Venus ──
function paintVenus(ctx, size) {
  const rnd = mulberry32(5050);
  const c = size / 2;
  const pxArcsec = size / 68;
  const R = 12 * pxArcsec;
  const k = 0.3; // illuminated fraction — evening crescent
  const cosTheta = 2 * k - 1;

  // rotate the whole planet a little so the crescent is tilted
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(-0.42);
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.clip();

  radialSphere(ctx, 0, 0, R, [
    [0, '#fff8e4'],
    [0.55, '#f7e8c0'],
    [0.85, '#e6d09c'],
    [1, '#c8ae7a'],
  ]);

  // soft sulphuric-acid cloud swirls
  for (let i = 0; i < 90; i++) {
    const y = (rnd() * 2 - 1) * R * 0.95;
    const x = (rnd() * 2 - 1) * R * 0.95;
    const dx = x / R;
    const len = (0.15 + rnd() * 0.5) * R;
    const curve = (rnd() - 0.5) * 0.6;
    ctx.strokeStyle = rnd() > 0.5 ? `rgba(255,252,240,${0.05 + rnd() * 0.1})` : `rgba(196,170,120,${0.04 + rnd() * 0.08})`;
    ctx.lineWidth = 2 + rnd() * 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len * 0.5, y + curve * R * 0.2 + dx * 8, x + len, y + curve * R * 0.35);
    ctx.stroke();
  }
  // brighter polar cusps
  blob(ctx, 0, -R * 0.92, R * 0.4, R * 0.22, 0, [255, 252, 240], 0.4);
  blob(ctx, 0, R * 0.92, R * 0.4, R * 0.22, 0, [255, 252, 240], 0.4);

  // carve the night side: x > cosTheta * R * sqrt(1 - (y/R)^2)
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  const steps = 80;
  for (let i = 0; i <= steps; i++) {
    const y = -1 + (2 * i) / steps;
    const x = cosTheta * Math.sqrt(Math.max(0, 1 - y * y));
    const px = x * R;
    const py = y * R;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  const rr = R * 1.01;
  for (let i = 1; i < 60; i++) {
    const a = Math.PI / 2 - (Math.PI * i) / 60;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(0,0,0,1)';
  ctx.fill();
  // soften the terminator with a narrow translucent band
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = R * 0.07;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const y = -1 + (2 * i) / steps;
    const x = cosTheta * Math.sqrt(Math.max(0, 1 - y * y));
    if (i === 0) ctx.moveTo(x * R, y * R);
    else ctx.lineTo(x * R, y * R);
  }
  ctx.stroke();
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────── M 42 ──
function paintM42(ctx, size) {
  const rnd = mulberry32(4242);
  const c = size / 2;
  const pxArcmin = size / 102;
  const X = (min) => c + min * pxArcmin;
  const Y = (min) => c - min * pxArcmin;
  const rot = -0.5;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // huge faint outer halo
  blob(ctx, c, c, 46 * pxArcmin, 33 * pxArcmin, rot, [64, 88, 220], 0.1);
  blob(ctx, X(-14), Y(6), 32 * pxArcmin, 20 * pxArcmin, rot, [40, 190, 170], 0.12);
  blob(ctx, X(10), Y(-8), 30 * pxArcmin, 17 * pxArcmin, rot + 0.2, [255, 70, 120], 0.13);

  // main wings
  blob(ctx, X(-14), Y(4), 22 * pxArcmin, 12 * pxArcmin, rot, [255, 62, 112], 0.34);
  blob(ctx, X(12), Y(-5), 21 * pxArcmin, 11 * pxArcmin, rot + 0.12, [255, 84, 120], 0.3);
  blob(ctx, X(-22), Y(14), 17 * pxArcmin, 9 * pxArcmin, rot - 0.25, [64, 200, 178], 0.26);
  blob(ctx, X(22), Y(-14), 16 * pxArcmin, 8 * pxArcmin, rot + 0.3, [70, 150, 255], 0.2);
  blob(ctx, X(0), Y(1), 17 * pxArcmin, 10 * pxArcmin, rot, [255, 120, 140], 0.4);

  // bright core around the Trapezium
  const tx = X(0.35);
  const ty = Y(1.2);
  blob(ctx, tx, ty, 7.5 * pxArcmin, 6 * pxArcmin, rot, [255, 150, 165], 0.55);
  blob(ctx, tx, ty, 4.2 * pxArcmin, 3.3 * pxArcmin, rot, [255, 200, 195], 0.6);
  blob(ctx, tx - 3, ty + 2, 2 * pxArcmin, 1.6 * pxArcmin, rot, [255, 232, 220], 0.5);

  // turbulence knots
  for (let i = 0; i < 46; i++) {
    const dx = (rnd() * 2 - 1) * 30;
    const dy = (rnd() * 2 - 1) * 18;
    const pal = rnd() > 0.45 ? [255, 90, 130] : rnd() > 0.5 ? [70, 210, 180] : [120, 140, 255];
    blob(ctx, X(dx), Y(dy), (2 + rnd() * 7) * pxArcmin, (1 + rnd() * 3.4) * pxArcmin, rot + (rnd() - 0.5) * 0.6, pal, 0.08 + rnd() * 0.12);
  }

  // dark "Fish mouth" bay cutting into the bright core from the left
  ctx.globalCompositeOperation = 'destination-out';
  blob(ctx, X(-7), Y(2), 11 * pxArcmin, 5 * pxArcmin, rot + 0.12, [0, 0, 0], 0.78);
  blob(ctx, X(-15), Y(4), 9 * pxArcmin, 4 * pxArcmin, rot, [0, 0, 0], 0.55);
  // dark lane on the north-west edge
  blob(ctx, X(-11), Y(19), 15 * pxArcmin, 3.2 * pxArcmin, rot + 0.05, [0, 0, 0], 0.42);
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────── M 31 ──
function paintM31(ctx, size) {
  const c = size / 2;
  const pxArcmin = size / 228;
  const X = (min) => c + min * pxArcmin;
  const Y = (min) => c - min * pxArcmin;
  const rot = -0.6; // major axis tilt on screen

  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(rot);

  // disk glows in galaxy frame (pixels)
  const R = (min) => min * pxArcmin;
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 0, 0, R(100), R(32), 0, [120, 150, 235], 0.1);
  blob(ctx, 0, 0, R(78), R(26), 0, [160, 180, 240], 0.13);
  blob(ctx, 0, 0, R(52), R(19), 0, [220, 210, 210], 0.2);
  blob(ctx, 0, 0, R(28), R(13), 0, [255, 224, 170], 0.34);
  blob(ctx, 0, 0, R(11), R(8), 0, [255, 240, 210], 0.7);
  blob(ctx, 0, 0, R(3.6), R(3.2), 0, [255, 250, 235], 0.95);

  // spiral arm haze
  for (let side = -1; side <= 1; side += 2) {
    for (let t = 0; t < 1; t += 0.045) {
      const ang = t * 4.4;
      const rad = R(16 + 66 * t);
      const x = Math.cos(ang) * rad * side + R(6);
      const y = Math.sin(ang) * rad * 0.31 * side;
      blob(ctx, x, y, R(11 - 4 * t), R(4.4 - 1.6 * t), ang * 0.4, [130, 160, 240], 0.11 * (1 - t * 0.5));
    }
  }

  // dust lanes via destination-out
  ctx.globalCompositeOperation = 'destination-out';
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = `rgba(0,0,0,${0.2 - k * 0.03})`;
      ctx.lineWidth = R(3.4 - k * 0.7);
      ctx.beginPath();
      for (let t = 0; t <= 1.001; t += 0.04) {
        const ang = t * 3.6 + 0.4;
        const rad = R(13 + 58 * t) * side;
        const x = Math.cos(ang) * rad + R(5);
        const y = Math.sin(ang) * rad * 0.3 * side + R(2.5 - k * 1.2) * (side > 0 ? 1 : -1);
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();

  // companions M 32 and M 110 (screen coordinates)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, X(-25), Y(-30), 9 * pxArcmin, 7.5 * pxArcmin, 0, [220, 210, 190], 0.3);
  blob(ctx, X(-25), Y(-30), 4 * pxArcmin, 3.5 * pxArcmin, 0, [255, 238, 210], 0.65);
  blob(ctx, X(42), Y(36), 16 * pxArcmin, 6.5 * pxArcmin, 0.55, [140, 160, 220], 0.12);
  blob(ctx, X(42), Y(36), 5.5 * pxArcmin, 3 * pxArcmin, 0.55, [210, 205, 195], 0.3);
  blob(ctx, X(42), Y(36), 1.6 * pxArcmin, 1.2 * pxArcmin, 0, [250, 240, 220], 0.5);
  ctx.restore();
}

// ─────────────────────────────────────────────────────────── M 81/82 ──
function paintM81(ctx, size) {
  const c = size / 2;
  const pxArcmin = size / 69;
  const X = (min) => c + min * pxArcmin;
  const Y = (min) => c - min * pxArcmin;
  const R = (min) => min * pxArcmin;

  // M 81
  const x1 = X(-19);
  const y1 = Y(3);
  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(-0.5);
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 0, 0, R(15), R(8.4), 0, [120, 150, 230], 0.12);
  blob(ctx, 0, 0, R(10), R(6), 0, [170, 190, 240], 0.16);
  for (let side = -1; side <= 1; side += 2) {
    for (let t = 0; t <= 1.001; t += 0.05) {
      const ang = t * 3.9 + 0.5 + (side > 0 ? 0 : Math.PI);
      const rad = R(2.2 + 11 * t);
      const x = Math.cos(ang) * rad * side * -1;
      const y = Math.sin(ang) * rad * 0.6;
      blob(ctx, x, y, R(2.6 - t), R(1.4), ang, [150, 180, 250], 0.2 * (1 - t * 0.55));
    }
  }
  blob(ctx, 0, 0, R(4.2), R(3.4), 0, [255, 226, 170], 0.5);
  blob(ctx, 0, 0, R(1.7), R(1.5), 0, [255, 244, 220], 0.9);
  ctx.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 2; k++) {
    ctx.strokeStyle = `rgba(0,0,0,${0.2 - k * 0.06})`;
    ctx.lineWidth = R(1.1);
    ctx.beginPath();
    for (let t = 0; t <= 1.001; t += 0.05) {
      const ang = t * 3.4 + 0.2;
      const rad = R(3 + 8 * t);
      const x = Math.cos(ang) * rad + R(0.8 * k);
      const y = Math.sin(ang) * rad * 0.55 + R(1.0 * k);
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // M 82 — edge-on cigar with reddish core
  const x2 = X(19);
  const y2 = Y(-3);
  ctx.save();
  ctx.translate(x2, y2);
  ctx.rotate(0.62);
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, 0, 0, R(6.4), R(1.6), 0, [215, 210, 205], 0.4);
  blob(ctx, 0, 0, R(4.8), R(1.0), 0, [235, 230, 220], 0.35);
  blob(ctx, 0, 0, R(1.9), R(0.75), 0, [255, 110, 80], 0.6);
  // faint polar outflow cones
  blob(ctx, 0, -R(2.4), R(1.2), R(2.1), 0, [255, 80, 70], 0.16);
  blob(ctx, 0, R(2.4), R(1.2), R(2.1), 0, [255, 80, 70], 0.16);
  // mottled dust along the disk
  const rnd = mulberry32(8182);
  for (let i = 0; i < 18; i++) {
    const t = (rnd() * 2 - 1) * 5.2;
    blob(ctx, R(t), R((rnd() - 0.5) * 0.9), R(0.5 + rnd() * 0.6), R(0.3 + rnd() * 0.3), 0.1, [30, 26, 24], 0.35);
  }
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) {
    const t = (rnd() * 2 - 1) * 4.6;
    blob(ctx, R(t), R((rnd() - 0.5) * 0.7), R(0.5 + rnd() * 0.5), R(0.22), 0.08, [0, 0, 0], 0.4);
  }
  ctx.restore();
}

// ───────────────────────────────────────────────────── Pleiades haze ──
function paintM45(ctx, size) {
  const c = size / 2;
  const pxArcmin = size / 138;
  const X = (m) => c + m * pxArcmin;
  const Y = (m) => c - m * pxArcmin;
  const A = (m) => m * pxArcmin;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, X(2), Y(4), A(55), A(42), 0.3, [90, 140, 255], 0.07);
  // Merope nebula — the brightest reflection veil
  blob(ctx, X(11), Y(5), A(9), A(7), 0.6, [140, 185, 255], 0.17);
  blob(ctx, X(14), Y(8), A(6), A(4), 0.5, [170, 205, 255], 0.14);
  blob(ctx, X(8), Y(3), A(5), A(4), 0.4, [190, 215, 255], 0.1);
  // Alcyone, Maia, Electra neighbourhoods
  blob(ctx, X(0), Y(0), A(9), A(7), 0.2, [140, 180, 255], 0.11);
  blob(ctx, X(3), Y(11), A(6), A(5), 0.1, [130, 170, 255], 0.1);
  blob(ctx, X(9), Y(13), A(5), A(4), 0.4, [140, 180, 255], 0.09);
  blob(ctx, X(-4), Y(2), A(7), A(5), 0.3, [110, 150, 240], 0.07);
  // faint filamentary wisps
  for (let i = 0; i < 18; i++) {
    const a = i * 0.9;
    blob(ctx, X(9 + Math.cos(a) * 8), Y(6 + Math.sin(a) * 5), A(3.4), A(1.1), a, [150, 190, 255], 0.06);
  }
  ctx.restore();
}

// ──────────────────────────────────────────────── Double cluster glow ──
function paintDoubleCluster(ctx, size) {
  const c = size / 2;
  const pxArcmin = size / 114;
  const X = (m) => c + m * pxArcmin;
  const Y = (m) => c - m * pxArcmin;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  blob(ctx, X(-15), Y(5), 13 * pxArcmin, 11 * pxArcmin, 0, [130, 165, 255], 0.1);
  blob(ctx, X(17), Y(-5), 12 * pxArcmin, 10 * pxArcmin, 0, [140, 170, 255], 0.1);
  blob(ctx, X(-15), Y(5), 6 * pxArcmin, 5 * pxArcmin, 0, [190, 210, 255], 0.08);
  blob(ctx, X(17), Y(-5), 5.5 * pxArcmin, 4.6 * pxArcmin, 0, [190, 210, 255], 0.08);
  ctx.restore();
}

// ─────────────────────────────────────────────────────────────── M 1 ──
function paintM1(ctx, size) {
  const rnd = mulberry32(1952);
  const c = size / 2;
  const pxArcmin = size / 20.4; // the plate spans 0.34°
  const X = (m) => c + m * pxArcmin;
  const Y = (m) => c - m * pxArcmin;
  const A = (m) => m * pxArcmin;
  const rot = -0.52; // long axis of the oval

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // faint outer halo and the oval body (≈ 6′ × 4′)
  blob(ctx, c, c, A(4.4), A(3.1), rot, [64, 112, 188], 0.13);
  blob(ctx, c, c, A(3.1), A(2.1), rot, [110, 186, 200], 0.24);
  blob(ctx, c, c, A(2.2), A(1.45), rot, [170, 224, 204], 0.3);
  // synchrotron glow in the heart
  blob(ctx, X(0.1), Y(0.1), A(0.95), A(0.68), rot, [214, 240, 224], 0.5);
  blob(ctx, X(0.1), Y(0.1), A(0.38), A(0.3), rot, [255, 250, 236], 0.7);

  // filamentary cage: looping arcs wrapped around the oval
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(rot);
  ctx.lineCap = 'round';
  for (let i = 0; i < 30; i++) {
    const phase = rnd() * 9;
    const base = rnd() * Math.PI * 2;
    const rr = A(1.25 + rnd() * 1.55);
    const cr = Math.round(135 + rnd() * 75);
    const cg = Math.round(196 + rnd() * 50);
    const cb = Math.round(168 + rnd() * 60);
    ctx.strokeStyle = `rgba(${cr},${cg},${cb},${0.1 + rnd() * 0.17})`;
    ctx.lineWidth = A(0.09 + rnd() * 0.2);
    ctx.beginPath();
    const span = 0.7 + rnd() * 1.4;
    for (let k = 0; k <= 16; k++) {
      const a = base + (k / 16) * span;
      const wob = 1 + 0.17 * Math.sin(a * 3 + phase);
      const x = Math.cos(a) * rr * 1.38 * wob;
      const y = Math.sin(a) * rr * 0.84 * wob;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // dark bays between the filaments
  ctx.globalCompositeOperation = 'destination-out';
  blob(ctx, X(-0.9), Y(0.7), A(0.85), A(0.42), rot + 0.3, [0, 0, 0], 0.3);
  blob(ctx, X(1.0), Y(-0.5), A(0.75), A(0.38), rot - 0.2, [0, 0, 0], 0.26);
  ctx.restore();
}

const PAINTERS = {
  moon: paintMoon,
  jupiter: paintJupiter,
  saturn: paintSaturn,
  mars: paintMars,
  venus: paintVenus,
  m42: paintM42,
  m31: paintM31,
  m81: paintM81,
  m45: paintM45,
  double_cluster: paintDoubleCluster,
  m1: paintM1,
};

/** Paints the extended-object plate for a target and returns the canvas. */
export function paintPlate(targetOrId) {
  const target = typeof targetOrId === 'string' ? targetById(targetOrId) : targetOrId;
  const canvas = makeCanvas(target.plateSize);
  const painter = PAINTERS[target.id];
  if (painter) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    painter(ctx, target.plateSize);
  }
  return canvas;
}

export const PAINTED_TARGETS = Object.keys(PAINTERS);
