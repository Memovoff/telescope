import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function boot(page, { fresh = false } = {}) {
  // ?scale=0.5 keeps software WebGL in headless Chromium responsive
  await page.goto('/?scale=0.5');
  await page.waitForFunction(() => Boolean(window.__astro), null, { timeout: 20_000 });
  if (fresh) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__astro), null, { timeout: 20_000 });
  }
  await expect(page.locator('#app')).toHaveAttribute('data-view', 'bench');
}

async function openEye(page) {
  await page.locator('#tab-eye').click();
  await expect(page.locator('#app')).toHaveAttribute('data-view', 'eye');
}

async function pick(page, { target, scope, ep, barlow, filter } = {}) {
  if (target) await page.locator(`#targets [data-target="${target}"]`).click();
  if (scope) await page.locator(`#scopes [data-scope="${scope}"]`).click();
  if (ep) await page.locator(`#eyepieces [data-ep="${ep}"]`).click();
  if (filter) await page.locator(`#filters [data-filter="${filter}"]`).click();
  if (barlow !== undefined) {
    const pressed = await page.locator('#btn-barlow').getAttribute('aria-pressed');
    if ((pressed === 'true') !== barlow) await page.locator('#btn-barlow').click();
  }
}

async function slide(page, id, value) {
  await page.locator(`#${id}`).evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

test('boots the observatory without runtime errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await boot(page, { fresh: true });
  const info = await page.evaluate(() => ({
    scopes: document.querySelectorAll('#scopes [data-scope]').length,
    eyepieces: document.querySelectorAll('#eyepieces [data-ep]').length,
    targets: document.querySelectorAll('#targets [data-target]').length,
    filters: document.querySelectorAll('#filters [data-filter]').length,
    cards: document.querySelectorAll('#atlas-grid .atlas-card').length,
    tasks: document.querySelectorAll('#tasks-list .task').length,
    scope: window.__astro.state.telId,
    target: window.__astro.state.targetId,
    clock: window.__astro.state.clock,
    webgl2: Boolean(document.createElement('canvas').getContext('webgl2')),
  }));
  expect(info.scopes).toBe(4);
  expect(info.eyepieces).toBe(5);
  expect(info.targets).toBe(12);
  expect(info.filters).toBe(4);
  expect(info.cards).toBe(12);
  expect(info.tasks).toBe(12);
  expect(info.scope).toBe('newt150');
  expect(info.target).toBe('moon');
  expect(info.clock).toBe(22);
  expect(info.webgl2).toBe(true);
  await expect(page.locator('#obj-name')).toHaveText('Луна');
  await expect(page.locator('#atlas-count')).toHaveText('0/12');
  expect(errors).toEqual([]);
});

test('recomputes the optics when telescope, eyepiece, Barlow and time change', async ({ page }) => {
  await boot(page, { fresh: true });
  await openEye(page);
  // default: Newton 150/750 with the 14 mm eyepiece
  await expect(page.locator('#eye-mag')).toHaveText('53.6×');
  await expect(page.locator('#m-fov')).toHaveText('1.16°');
  await expect(page.locator('#m-pupil')).toHaveText('2.8 мм');
  await expect(page.locator('#m-maxmag')).toHaveText('300×');
  await expect(page.locator('#m-res')).toHaveText('0.77″');
  await expect(page.locator('#hud-mag')).toHaveText('53.6×');

  // 6 mm eyepiece and the 2× Barlow reach 250×
  await pick(page, { ep: '6', barlow: true });
  await expect(page.locator('#eye-mag')).toHaveText('250×');
  await expect(page.locator('#m-pupil')).toHaveText('0.60 мм');
  await expect(page.locator('#btn-barlow')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#barlow-state')).toHaveText('вкл');
  const barlow = await page.evaluate(() => {
    const m = window.__astro.metrics;
    return { mag: m.mag, fov: m.fovDeg, pupil: m.pupil, lim: m.limMag };
  });
  expect(barlow.mag).toBeCloseTo(250, 6);
  expect(barlow.fov).toBeCloseTo(66 / 250, 6);
  expect(barlow.pupil).toBeCloseTo(0.6, 6);

  // 254 mm Dobsonian: more resolution and a deeper limiting magnitude
  await pick(page, { scope: 'dob254', ep: '14', barlow: false });
  await expect(page.locator('#tel-kind')).toHaveText('рефлектор Ньютона');
  await expect(page.locator('#tel-aperture')).toHaveText('254 мм');
  await expect(page.locator('#m-maxmag')).toHaveText('508×');
  await expect(page.locator('#m-res')).toHaveText('0.46″');
  const dob = await page.evaluate(() => window.__astro.metrics.limMag);
  expect(dob).toBeGreaterThan(13.5);

  // 70 mm achromat: highest useful magnification 140×
  await pick(page, { scope: 'refr70' });
  await expect(page.locator('#tel-kind')).toHaveText('рефрактор');
  await expect(page.locator('#m-maxmag')).toHaveText('140×');
  await expect(page.locator('#m-res')).toHaveText('1.66″');

  // sidereal clock past midnight and Bortle class
  await slide(page, 'time', 25.5);
  await expect(page.locator('#time-out')).toHaveText('01:30');
  await slide(page, 'bortle', 8);
  await expect(page.locator('#bortle-out')).toHaveText('Bortle 8');
  await expect(page.locator('#sky-summary')).toHaveText('Bortle 8');
  await slide(page, 'seeing', 1.2);
  await expect(page.locator('#seeing-out')).toHaveText('1.2″');

  // filters apply their label and hint tone
  await pick(page, { filter: 'oiii' });
  await expect(page.locator('#filter-hint')).toHaveText('OIII');
  await expect(page.locator('#filters [data-filter="oiii"]')).toHaveClass(/is-active/);
});

test('defocuses and refocuses the eyepiece', async ({ page }) => {
  await boot(page, { fresh: true });
  await openEye(page);
  await slide(page, 'focus', 0.5);
  await expect(page.locator('#focus-state')).toHaveText('расфокусировано');
  await expect(page.locator('#focus-out')).toHaveText('50%');
  // leave the slider so the keyboard shortcut is not swallowed by the input
  await page.locator('#focus').evaluate((el) => el.blur());
  await page.keyboard.press('a');
  await expect.poll(() => page.evaluate(() => window.__astro.state.focus), { timeout: 5_000 }).toBe(0);
  await expect(page.locator('#focus-state')).toHaveText('резко');
  await expect(page.locator('#focus-out')).toHaveText('0%');

  // focus wheel on the eyepiece canvas
  await page.locator('#eyepiece').hover();
  await page.mouse.wheel(0, -120);
  expect(await page.evaluate(() => window.__astro.state.focus)).toBeLessThan(0);
});

test('pans the field by dragging and recentres with a double click', async ({ page }) => {
  await boot(page, { fresh: true });
  await openEye(page);
  const canvas = page.locator('#eyepiece');
  const box = await canvas.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 40, { steps: 4 });
  await page.mouse.up();
  const pan = await page.evaluate(() => window.__astro.state.pan);
  expect(pan.x).not.toBe(0);
  expect(pan.y).not.toBe(0);
  await page.mouse.dblclick(cx, cy);
  expect(await page.evaluate(() => window.__astro.state.pan)).toEqual({ x: 0, y: 0 });
});

test('opens the atlas, browses tasks and jumps to an object', async ({ page }) => {
  await boot(page, { fresh: true });
  await page.locator('#btn-atlas').click();
  const modal = page.locator('#modal');
  await expect(modal).toBeVisible();
  await expect(page.locator('#atlas-grid .atlas-card')).toHaveCount(12);
  await expect(page.locator('#atlas-grid .atlas-card.is-unlocked')).toHaveCount(0);

  await page.locator('.modal-tabs [data-tab="tasks"]').click();
  await expect(page.locator('#tab-tasks')).toBeVisible();
  await expect(page.locator('#tasks-list .task')).toHaveCount(12);
  await expect(page.locator('#tasks-list .task.is-done')).toHaveCount(0);

  await page.locator('.modal-tabs [data-tab="atlas"]').click();
  await page.locator('#atlas-grid .atlas-card[data-target="saturn"]').click();
  await expect(modal).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-view', 'eye');
  await expect(page.locator('#obj-name')).toHaveText('Сатурн');
  await expect(page.locator('#hud-object-name')).toHaveText('Сатурн');

  // Escape closes the modal
  await page.keyboard.press('t');
  await expect(modal).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
});

test('unlocks an atlas card by dwelling in the eyepiece', async ({ page }) => {
  await boot(page, { fresh: true });
  // Set up the instrument while still in the observatory so the default Moon
  // does not have time to unlock during the first 1.2 s in the eyepiece.
  await pick(page, { target: 'jupiter', ep: '6', barlow: true, filter: 'none' });
  await expect(page.locator('#eye-mag')).toHaveText('250×');
  await openEye(page);

  // holding the view for ~1.2 s opens the card and completes the tasks
  await expect
    .poll(() => page.evaluate(() => window.__astro.progress.unlocked), { timeout: 10_000 })
    .toContain('jupiter');
  const state = await page.evaluate(() => ({
    unlocked: window.__astro.progress.unlocked,
    tasks: window.__astro.progress.tasks,
    stored: JSON.parse(localStorage.getItem('astro.progress.v1') || '{}'),
  }));
  expect(state.unlocked).toEqual(['jupiter']);
  expect(state.tasks).toEqual(expect.arrayContaining(['first_light', 'jupiter', 'barlow']));
  expect(state.stored.unlocked).toEqual(['jupiter']);
  await expect(page.locator('#obj-status')).toHaveText('открыт');
  await expect(page.locator('#atlas-count')).toHaveText('1/12');

  // a blurry view is not enough to open the next card
  await slide(page, 'focus', 0.6);
  await page.locator('#focus').evaluate((el) => el.blur());
  await pick(page, { target: 'saturn', scope: 'dob254', ep: '6', barlow: true });
  await page.waitForTimeout(2_000);
  expect(await page.evaluate(() => window.__astro.progress.unlocked)).not.toContain('saturn');

  // progress survives a reload and the unlocked card is marked in the atlas
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__astro));
  expect(await page.evaluate(() => window.__astro.progress.unlocked)).toContain('jupiter');
  await page.locator('#btn-atlas').click();
  await expect(page.locator('#atlas-grid .atlas-card.is-unlocked')).toHaveCount(1);
  await expect(page.locator('.atlas-card[data-target="jupiter"] [data-badge="jupiter"]')).toHaveText('открыт');
});

test('exports a captioned PNG snapshot', async ({ page }) => {
  await boot(page, { fresh: true });
  await openEye(page);
  await pick(page, { target: 'saturn', ep: '9' });
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20_000 }), page.locator('#btn-photo').click()]);
  expect(download.suggestedFilename()).toMatch(/^astro-saturn-\d{4}\.png$/);
  const file = await download.path();
  const bytes = await readFile(file);
  expect(bytes.length).toBeGreaterThan(50_000);
  // PNG magic number
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  // IHDR width × height: 1200 × (1200 + 156)
  expect(bytes.readUInt32BE(16)).toBe(1200);
  expect(bytes.readUInt32BE(20)).toBe(1356);
});

test('saves observations to the journal and clears them', async ({ page }) => {
  await boot(page, { fresh: true });
  await openEye(page);
  await pick(page, { target: 'm42', ep: '25', filter: 'uhc' });
  await page.locator('#btn-journal').click();
  const modal = page.locator('#modal');
  await expect(modal).toBeVisible();
  await expect(page.locator('#tab-journal')).toBeVisible();
  await expect(page.locator('.journal-item')).toHaveCount(1);
  await expect(page.locator('#journal-count')).toHaveText('1');
  const entry = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('astro.journal.v1') || '[]');
    return { count: raw.length, jpeg: raw[0]?.thumb?.startsWith('data:image/jpeg;base64,/'), len: raw[0]?.thumb?.length, name: raw[0]?.name, filter: raw[0]?.filter };
  });
  expect(entry.count).toBe(1);
  expect(entry.jpeg).toBe(true);
  expect(entry.len).toBeGreaterThan(2000);
  expect(entry.name).toBe('Туманность Ориона');
  expect(entry.filter).toBe('uhc');
  await expect(page.locator('.journal-item img')).toHaveAttribute('src', /^data:image\/jpeg/);

  // a second capture from inside the modal
  await page.locator('#journal-save').click();
  await expect(page.locator('.journal-item')).toHaveCount(2);

  // 'J' on the eyepiece adds one without opening the modal
  await page.locator('#modal-close').click();
  await expect(modal).toBeHidden();
  await page.keyboard.press('j');
  await expect(page.locator('#journal-count')).toHaveText('3');

  await page.locator('#btn-journal').click();
  await expect(page.locator('.journal-item')).toHaveCount(4);
  await page.locator('#journal-clear').click();
  await expect(page.locator('.journal-item')).toHaveCount(0);
  expect(await page.evaluate(() => window.__astro.journal.length)).toBe(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('astro.journal.v1') || '[]').length)).toBe(0);
});

test('switches views and cycles optics with the keyboard', async ({ page }) => {
  await boot(page, { fresh: true });
  await page.keyboard.press('v');
  await expect(page.locator('#app')).toHaveAttribute('data-view', 'eye');
  await page.keyboard.press('3');
  expect(await page.evaluate(() => window.__astro.state.epId)).toBe('14');
  await page.keyboard.press('b');
  expect(await page.evaluate(() => window.__astro.state.barlow)).toBe(true);
  await page.keyboard.press('f');
  expect(await page.evaluate(() => window.__astro.state.filter)).toBe('moon');
  await page.keyboard.press(' ');
  expect(await page.evaluate(() => window.__astro.state.paused)).toBe(true);
  await expect(page.locator('#eye-paused')).toBeVisible();
  await page.keyboard.press(' ');
  expect(await page.evaluate(() => window.__astro.state.paused)).toBe(false);
  await page.keyboard.press('v');
  await expect(page.locator('#app')).toHaveAttribute('data-view', 'bench');
});
