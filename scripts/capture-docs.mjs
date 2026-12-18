// Regenerate the README screenshots from the real app in headless Chromium.
// The Vite dev server is started automatically when it is not running yet:
//
//   npm run docs

import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = fileURLToPath(new URL('../docs/', import.meta.url));
const BASE = process.env.DOCS_URL ?? 'http://127.0.0.1:5180/';
const TASKS = [
  'first_light',
  'focus',
  'moon',
  'saturn',
  'jupiter',
  'mizar',
  'orion_filter',
  'barlow',
  'dark_sky',
  'seeing',
  'atlas_half',
  'all',
];

const alive = async () => {
  try {
    const res = await fetch(BASE);
    return res.ok;
  } catch {
    return false;
  }
};

let server = null;
if (!(await alive())) {
  server = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', '5180', '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: 'ignore',
    shell: process.platform === 'win32',
  });
  for (let i = 0; i < 80 && !(await alive()); i++) await new Promise((r) => setTimeout(r, 500));
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await mkdir(OUT, { recursive: true });

const boot = async () => {
  await page.goto(`${BASE}?scale=1`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__astro), null, { timeout: 20_000 });
};

const seed = async (unlocked, tasks) => {
  await page.evaluate(
    ({ unlocked, tasks }) => {
      localStorage.setItem('astro.progress.v1', JSON.stringify({ unlocked, tasks }));
      localStorage.removeItem('astro.journal.v1');
    },
    { unlocked, tasks }
  );
  await boot();
};

/** Configure the app through its real controls and clear transient overlays. */
const apply = async (o = {}) => {
  await page.evaluate((o) => {
    const a = window.__astro;
    const S = a.state;
    a.setView('eye');
    a.selectTarget(o.target ?? 'moon');
    if (o.scope) document.querySelector(`#scopes [data-scope="${o.scope}"]`)?.click();
    a.selectEyepiece(o.ep ?? '14');
    if (S.barlow !== Boolean(o.barlow)) document.getElementById('btn-barlow').click();
    document.querySelector(`#filters [data-filter="${o.filter ?? 'none'}"]`)?.click();
    const set = (id, v) => {
      const el = document.getElementById(id);
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set('time', o.clock ?? 22);
    set('bortle', o.bortle ?? 4);
    set('seeing', o.seeing ?? 2.2);
    S.paused = false;
    document.getElementById('toast-stack').innerHTML = '';
    document.getElementById('focus').value = '0';
    S.focus = 0;
    a.sync();
  }, o);
  await page.waitForTimeout(750);
  await page.evaluate(() => {
    document.getElementById('toast-stack').innerHTML = '';
  });
  await page.waitForTimeout(120);
};

const shot = async (name) => {
  await page.screenshot({ path: join(OUT, name) });
  console.log('  saved docs/' + name);
};

// ── 1. clean first visit: the observatory ────────────────────────────────
await boot();
await page.evaluate(() => {
  localStorage.clear();
});
await boot();
await page.evaluate(() => {
  const a = window.__astro;
  a.setView('bench');
  a.selectTarget('moon');
  a.selectEyepiece('14');
  document.querySelector('#scopes [data-scope="newt150"]')?.click();
  const set = (id, v) => {
    const el = document.getElementById(id);
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  set('time', 22);
  set('bortle', 4);
  set('seeing', 2.2);
  document.getElementById('toast-stack').innerHTML = '';
});
await page.waitForTimeout(900);
await shot('bench.png');

// ── 2. atlas with half of the cards already open ─────────────────────────
await seed(['moon', 'jupiter', 'saturn', 'mars', 'venus', 'm42', 'm31'], TASKS);
await page.locator('#btn-atlas').click();
await page.locator('.modal-tabs [data-tab="atlas"]').click();
await page.waitForTimeout(500);
await shot('atlas.png');
await page.locator('.modal-tabs [data-tab="tasks"]').click();
await page.waitForTimeout(300);
await shot('tasks.png');
await page.keyboard.press('Escape');

// ── 3. eyepiece views (all cards open so nothing unlocks mid-shot) ───────
const ALL = ['moon', 'jupiter', 'saturn', 'mars', 'venus', 'm42', 'm31', 'm45', 'm81', 'mizar', 'double_cluster', 'm1'];
await seed(ALL, TASKS);

const views = [
  ['eye-moon.png', { target: 'moon', scope: 'newt150', ep: '14', clock: 19.6, bortle: 4 }],
  ['eye-jupiter.png', { target: 'jupiter', scope: 'dob254', ep: '6', barlow: true, clock: 21.25, bortle: 4 }],
  ['eye-saturn.png', { target: 'saturn', scope: 'dob254', ep: '6', barlow: true, clock: 16.9, bortle: 4 }],
  ['eye-m42.png', { target: 'm42', scope: 'newt150', ep: '25', filter: 'uhc', clock: 21.6, bortle: 3 }],
  ['eye-m31.png', { target: 'm31', scope: 'dob254', ep: '25', clock: 16.75, bortle: 2 }],
  ['eye-m45.png', { target: 'm45', scope: 'newt150', ep: '32', clock: 19.8, bortle: 3 }],
  ['eye-m1.png', { target: 'm1', scope: 'dob254', ep: '9', filter: 'oiii', clock: 21.6, bortle: 2 }],
  ['eye-double-cluster.png', { target: 'double_cluster', scope: 'refr70', ep: '32', clock: 18.35, bortle: 3 }],
  ['eye-mizar.png', { target: 'mizar', scope: 'dob254', ep: '6', barlow: true, clock: 29.4, bortle: 3 }],
];
for (const [name, opts] of views) {
  await apply(opts);
  await shot(name);
}

// ── 4. journal with two saved observations ───────────────────────────────
await apply({ target: 'moon', scope: 'newt150', ep: '14', clock: 19.6, bortle: 4 });
await page.locator('#btn-journal').click();
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await apply({ target: 'm42', scope: 'newt150', ep: '25', filter: 'uhc', clock: 21.6, bortle: 3 });
await page.locator('#btn-journal').click();
await page.waitForTimeout(500);
await shot('journal.png');

await browser.close();
if (server) server.kill();
if (errors.length) {
  console.error('page errors:', errors);
  process.exitCode = 1;
}
console.log('docs screenshots updated');
