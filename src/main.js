import './style.css';
import {
  TELESCOPES,
  EYEPIECES,
  FILTERS,
  BORTLE,
  MAX_STARS,
  telById,
  epById,
  barlowFactor,
  magnification,
  trueFovDeg,
  exitPupilMm,
  dawesArcsec,
  maxUsefulMag,
  limitingMagnitude,
  surfaceBrightnessGain,
  transmission,
  pxPerDeg,
  blurSigmaPx,
  formatMag,
} from './optics-math.js';
import {
  clockToLst,
  formatClock,
  targetAltitudeDeg,
  airmass,
  extinctionFactor,
  effectiveSeeing,
  dispersionArcsec,
  skyLuminance,
  skyColor,
  clampPan,
  scaleBarArcsec,
  formatAngleArcsec,
  observationHints,
  pickHints,
} from './physics.js';
import { TARGETS, targetById, targetSizeLabel, starColor } from './targets.js';
import { paintPlate } from './plates.js';
import { EyepieceRenderer } from './optics.js';
import { Observatory } from './observatory.js';
import {
  TASKS,
  MAX_JOURNAL,
  loadProgress,
  saveProgress,
  unlockTarget,
  isUnlocked,
  canDiscover,
  evaluateTasks,
  completeTasks,
  loadJournal,
  saveJournal,
  addJournalEntry,
} from './progress.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const sceneCanvas = $('scene');
const eyeCanvas = $('eyepiece');

const S = {
  view: 'bench',
  telId: 'newt150',
  epId: '14',
  barlow: false,
  focus: 0,
  targetId: 'moon',
  clock: 22,
  seeing: 2.2,
  bortle: 4,
  filter: 'none',
  pan: { x: 0, y: 0 },
  paused: false,
  modalOpen: false,
  modalTab: 'atlas',
};

let progress = loadProgress(window.localStorage);
let journal = loadJournal(window.localStorage);

const TEL_KIND_SHORT = {
  refractor: 'рефрактор',
  newton: 'Ньютон',
  maksutov: 'Максутов',
  dobson: 'Добсон',
};

const BORTLE_NOTES = {
  1: 'идеально тёмное небо: Млечный Путь бьёт в глаза, видны слабейшие туманности',
  2: 'настоящая глушь: Млечный Путь структурен, галактики доступны',
  3: 'сельская местность: Млечный Путь ещё хорошо заметен',
  4: 'пригород: Млечный Путь виден, туманности доступны',
  5: 'окраина города: Млечный Путь едва угадывается, туманности тускнеют',
  6: 'город: Млечный Путь не виден, яркие туманности теряются в засветке',
  7: 'крупный город: только яркие планеты, Луна и звёзды до 5ᵐ',
  8: 'центр города: звёзд почти не видно, окуляр показывает серую дымку',
  9: 'мегаполис: засветка съедает почти всё, кроме Луны и планет',
};

const PART_INFO = (part, tel, d) => {
  switch (part) {
    case 'eyepiece':
      return { title: 'Окуляр', text: 'Нажмите на окуляр, чтобы посмотреть в него. Сейчас стоит ' + epById(S.epId).label + ' — это ' + formatMag(d.mag) + '.' };
    case 'objective':
      if (tel.kind === 'refractor')
        return { title: 'Объектив', text: 'Двухлинзовый ахромат ' + tel.apertureMm + ' мм собирает свет и строит изображение в фокальной плоскости. Даёт лёгкий хроматический ореол на контрастных краях.' };
      if (tel.kind === 'maksutov')
        return { title: 'Корректор Мениска', text: 'Менисковая линза с зеркальным покрытием закрывает трубу и вместе с главным зеркалом убирает сферическую аберрацию. Центральное экранирование ' + Math.round(tel.obstruction * 100) + '% снижает контраст.' };
      return { title: 'Главное зеркало', text: 'Параболическое зеркало ' + tel.apertureMm + ' мм собирает свет на вторичном зеркале. Растяжки паука дают дифракционные лучи у ярких звёзд.' };
    case 'finder':
      return { title: 'Искатель', text: 'Маленький телескоп с большим полем: помогает навести большую трубу на объект, когда в окуляре виден лишь крошечный клочок неба.' };
    case 'mount':
      if (tel.kind === 'dobson')
        return { title: 'Табурет Добсона', text: 'Альт-азимутальная вилка на деревянном основании: труба просто толкается руками. Дёшево и надёжно для большой апертуры.' };
      return { title: 'Монтировка', text: 'Альт-азимутальная вилка на треноге. Небольшая красная подсветка бережёт ночное зрение.' };
    default:
      return { title: '', text: '' };
  }
};

// ───────────────────────────────────────────────────────────── renderers ──
const observatory = new Observatory(sceneCanvas);
let eye = null;
try {
  eye = new EyepieceRenderer(eyeCanvas);
} catch (err) {
  console.error('WebGL2 eyepiece renderer failed', err);
}

const plateCache = new Map();
function setPlateFor(targetId) {
  if (!eye) return;
  let plate = plateCache.get(targetId);
  if (!plate) {
    plate = paintPlate(targetById(targetId));
    plateCache.set(targetId, plate);
  }
  eye.setPlate(plate);
}

// ─────────────────────────────────────────────────────── derived numbers ──
function derive() {
  const tel = telById(S.telId);
  const ep = epById(S.epId);
  const barlow = barlowFactor(S.barlow);
  const mag = magnification(tel, ep, barlow);
  const fovDeg = trueFovDeg(ep, mag);
  const fovArcmin = fovDeg * 60;
  const pupil = exitPupilMm(tel, mag);
  const target = targetById(S.targetId);
  const lst = clockToLst(S.clock);
  const alt = targetAltitudeDeg(target.ra, target.dec, lst);
  const altClamped = Math.max(1.5, alt);
  const X = airmass(altClamped);
  const ext = extinctionFactor(altClamped);
  const seeingEff = effectiveSeeing(S.seeing, altClamped);
  const limMag = limitingMagnitude(tel, S.bortle, barlow);
  const sbGain = surfaceBrightnessGain(tel, mag, barlow);
  const dawes = dawesArcsec(tel);
  const maxMag = maxUsefulMag(tel);
  const trans = transmission(tel, barlow);
  const hints = observationHints({
    tel,
    ep,
    barlow,
    mag,
    focus: S.focus,
    altDeg: alt,
    seeingEff,
    bortle: S.bortle,
    filter: S.filter,
    target,
  });
  return { tel, ep, barlow, mag, fovDeg, fovArcmin, pupil, target, lst, alt, altClamped, X, ext, seeingEff, limMag, sbGain, dawes, maxMag, trans, hints };
}

function fmtFov(deg) {
  if (deg >= 1) return `${deg.toFixed(2)}°`;
  const arcmin = deg * 60;
  if (arcmin >= 10) return `${arcmin.toFixed(0)}′`;
  if (arcmin >= 1) return `${arcmin.toFixed(1)}′`;
  return `${(deg * 3600).toFixed(0)}″`;
}
function fmtPupil(mm) {
  return `${mm < 1 ? mm.toFixed(2) : mm.toFixed(1)} мм`;
}
function fmtPercent(v) {
  return `${Math.round(v * 100)}%`;
}

// ─────────────────────────────────────────────────────────────── static DOM ──
const partLabels = new Map();
const skyLabels = new Map();

function buildStaticDom() {
  // telescopes
  $('scopes').innerHTML = TELESCOPES.map(
    (t) =>
      `<button class="scope-btn" type="button" data-scope="${t.id}"><b>${t.short}</b><span>${TEL_KIND_SHORT[t.kind]}</span></button>`
  ).join('');

  // eyepieces
  $('eyepieces').innerHTML = EYEPIECES.map(
    (e) => `<button class="ep-btn" type="button" data-ep="${e.id}"><b>${e.focalMm}</b><span>мм · ${e.afov}°</span></button>`
  ).join('');

  // targets
  $('targets').innerHTML = TARGETS.map(
    (t) =>
      `<button class="target-btn" type="button" data-target="${t.id}"><i style="--c:${t.color}"></i><span>${t.name}</span><em data-alt="${t.id}">—</em></button>`
  ).join('');

  // filters
  $('filters').innerHTML = Object.values(FILTERS)
    .map((f) => `<button class="filter-btn" type="button" data-filter="${f.id}"><b>${f.short}</b><span>${f.id === 'none' ? 'нет' : f.label}</span></button>`)
    .join('');

  // atlas cards
  $('atlas-grid').innerHTML = TARGETS.map(
    (t) => `
    <button class="atlas-card" type="button" data-target="${t.id}">
      <div class="atlas-visual kind-${t.kind}" style="--c:${t.color}"><i></i></div>
      <div class="atlas-info">
        <div class="atlas-top"><h3>${t.name}</h3><em>${targetSizeLabel(t)}</em></div>
        <p class="atlas-sub">${t.typeLabel} · ${t.constellation}</p>
        <p class="atlas-hint">${t.hint}</p>
      </div>
      <span class="atlas-badge" data-badge="${t.id}">не открыт</span>
    </button>`
  ).join('');

  // tasks
  $('tasks-list').innerHTML = TASKS.map(
    (t) => `<div class="task" data-task="${t.id}"><i class="task-check" aria-hidden="true"></i><div><b>${t.title}</b><span>${t.desc}</span></div></div>`
  ).join('');

  // 3D bench part labels
  const benchLabels = $('bench-labels');
  for (const part of ['eyepiece', 'objective', 'finder', 'mount']) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `part-label part-${part}`;
    btn.dataset.part = part;
    btn.innerHTML = '<span></span>';
    benchLabels.appendChild(btn);
    partLabels.set(part, btn);
  }
  // sky target labels
  for (const t of TARGETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sky-target';
    btn.dataset.target = t.id;
    btn.style.setProperty('--c', t.color);
    btn.innerHTML = `<i></i><span>${t.name}</span>`;
    benchLabels.appendChild(btn);
    skyLabels.set(t.id, btn);
  }

  renderJournal();
}

// ───────────────────────────────────────────────────────────────── sync ──
function syncStatic() {
  const d = derive();
  const { tel, ep, target } = d;

  // clamp pan to the target's panning range
  S.pan = clampPan(S.pan, target.panArcmin);

  // sidebar selection states
  for (const b of document.querySelectorAll('#scopes [data-scope]')) b.classList.toggle('is-active', b.dataset.scope === tel.id);
  for (const b of document.querySelectorAll('#eyepieces [data-ep]')) b.classList.toggle('is-active', b.dataset.ep === ep.id);
  for (const b of document.querySelectorAll('#filters [data-filter]')) b.classList.toggle('is-active', b.dataset.filter === S.filter);
  for (const b of document.querySelectorAll('#targets [data-target]')) {
    b.classList.toggle('is-active', b.dataset.target === target.id);
    b.classList.toggle('is-unlocked', isUnlocked(progress, b.dataset.target));
  }
  const barlowBtn = $('btn-barlow');
  barlowBtn.classList.toggle('is-on', S.barlow);
  barlowBtn.setAttribute('aria-pressed', String(S.barlow));
  $('barlow-state').textContent = S.barlow ? 'вкл' : 'выкл';

  // telescope block
  $('tel-kind').textContent = tel.kindLabel;
  $('tel-aperture').textContent = `${tel.apertureMm} мм`;
  $('tel-focal').textContent = `${tel.focalMm} мм`;
  $('tel-fratio').textContent = (tel.focalMm / tel.apertureMm).toFixed(1);
  $('ep-series').textContent = ep.series;
  $('eye-mag').textContent = formatMag(d.mag);
  $('eye-fov').textContent = fmtFov(d.fovDeg);
  $('eye-pupil').textContent = fmtPupil(d.pupil);

  // focus block
  const focusInput = $('focus');
  if (document.activeElement !== focusInput || true) focusInput.value = String(S.focus);
  $('focus-out').textContent = `${Math.round(Math.abs(S.focus) * 100)}%`;
  const focusState = $('focus-state');
  const fa = Math.abs(S.focus);
  focusState.textContent = fa <= 0.05 ? 'резко' : fa <= 0.25 ? 'слегка размыто' : 'расфокусировано';
  focusState.dataset.state = fa <= 0.05 ? 'ok' : fa <= 0.25 ? 'warn' : 'bad';

  // target buttons with altitude at the current time
  for (const t of TARGETS) {
    const alt = targetAltitudeDeg(t.ra, t.dec, d.lst);
    const el = document.querySelector(`#targets [data-alt="${t.id}"]`);
    const btn = el?.closest('.target-btn');
    if (el) el.textContent = alt > 2 ? `${Math.round(alt)}°` : 'низко';
    if (btn) btn.classList.toggle('is-below', alt <= 2);
  }
  $('target-kind').textContent = target.typeLabel;

  // sky & conditions
  $('time-out').textContent = formatClock(S.clock);
  $('seeing-out').textContent = `${S.seeing.toFixed(1)}″`;
  $('bortle-out').textContent = `Bortle ${S.bortle}`;
  $('sky-summary').textContent = `Bortle ${S.bortle}`;
  $('bortle-note').textContent = BORTLE_NOTES[S.bortle];
  $('filter-hint').textContent = S.filter === 'none' ? 'без фильтра' : FILTERS[S.filter].label;

  // object card
  $('obj-type').textContent = target.typeLabel;
  $('obj-constellation').textContent = target.constellation;
  $('obj-name').textContent = target.name;
  $('obj-latin').textContent = target.latin;
  $('obj-desc').textContent = target.description;
  $('obj-size').textContent = targetSizeLabel(target);
  $('obj-alt').textContent = d.alt > 2 ? `${Math.round(d.alt)}°` : 'под горизонтом';
  const found = isUnlocked(progress, target.id);
  $('obj-status').textContent = found ? 'открыт' : 'не открыт';
  $('obj-status').dataset.found = String(found);
  $('obj-hint').textContent = target.hint;

  // optical metrics
  $('m-mag').textContent = formatMag(d.mag);
  $('m-fov').textContent = fmtFov(d.fovDeg);
  $('m-pupil').textContent = fmtPupil(d.pupil);
  $('m-maxmag').textContent = `${Math.round(d.maxMag)}×`;
  $('m-limit').textContent = `${d.limMag.toFixed(1)}ᵐ`;
  $('m-res').textContent = `${d.dawes.toFixed(2)}″`;
  $('m-bright').textContent = fmtPercent(d.sbGain);
  $('m-seeing').textContent = `${d.seeingEff.toFixed(1)}″`;
  $('m-trans').textContent = d.ext.toFixed(2);
  $('m-thru').textContent = fmtPercent(d.trans);

  // hints
  const picked = pickHints(d.hints, 4);
  $('hints').innerHTML = picked.length
    ? picked.map((h) => `<p class="hint hint-${h.level}">${h.text}</p>`).join('')
    : '<p class="hint hint-ok">Условия отличные — можно наблюдать</p>';
  const strip = pickHints(d.hints, 2);
  $('hint-strip').innerHTML = strip.map((h) => `<span class="hint-chip hint-${h.level}">${h.text}</span>`).join('');

  // eyepiece HUD
  $('hud-object-type').textContent = target.typeLabel;
  $('hud-object-name').textContent = target.name;
  $('hud-alt').textContent = d.alt > 2 ? `высота ${Math.round(d.alt)}°` : 'под горизонтом';
  $('hud-mag').textContent = formatMag(d.mag);
  $('hud-fov').textContent = `поле ${fmtFov(d.fovDeg)} · зрачок ${fmtPupil(d.pupil)}`;
  const barArcsec = scaleBarArcsec(d.fovArcmin);
  const fieldPx = 0.92 * Math.min(window.innerWidth, window.innerHeight);
  const linePx = Math.max(18, (barArcsec / (d.fovArcmin * 60)) * fieldPx);
  $('scale-line').style.width = `${linePx}px`;
  $('scale-label').textContent = formatAngleArcsec(barArcsec);
  $('eye-below').hidden = d.alt > 2;
  $('eye-paused').hidden = !S.paused;

  // atlas / journal badges
  $('atlas-count').textContent = `${progress.unlocked.length}/${TARGETS.length}`;
  $('journal-count').textContent = String(journal.length);
  $('journal-count-2').textContent = String(journal.length);
  $('tasks-count').textContent = `${progress.tasks.length}/${TASKS.length}`;
  for (const t of TARGETS) {
    const badge = document.querySelector(`[data-badge="${t.id}"]`);
    const card = badge?.closest('.atlas-card');
    const unlocked = isUnlocked(progress, t.id);
    if (badge) badge.textContent = unlocked ? 'открыт' : 'не открыт';
    if (card) card.classList.toggle('is-unlocked', unlocked);
  }
  for (const el of document.querySelectorAll('#tasks-list .task')) {
    el.classList.toggle('is-done', progress.tasks.includes(el.dataset.task));
  }

  // observatory sky + scope
  observatory.setSky({ lstHours: d.lst, bortle: S.bortle });
  observatory.setTelescope(tel.id);
  for (const [part, btn] of partLabels) {
    const span = btn.querySelector('span');
    if (span && observatory.labels[part]) span.textContent = observatory.labels[part];
  }
  app.classList.toggle('is-paused', S.paused);

  renderState.dirty = true;
  updateTasks();
}

// ─────────────────────────────────────────────────────── progress & journal ──
function updateTasks() {
  const d = derive();
  const looked = S.view === 'eye' && d.alt > 5;
  const ids = evaluateTasks(
    {
      looked,
      focusAbs: Math.abs(S.focus),
      targetId: S.targetId,
      mag: d.mag,
      filter: S.filter,
      bortle: S.bortle,
      seeingBase: S.seeing,
      barlow: S.barlow,
      unlocked: progress.unlocked,
    },
    TARGETS.length
  );
  const res = completeTasks(progress, ids);
  if (res.newly.length === 0) return;
  progress = res.progress;
  saveProgress(window.localStorage, progress);
  for (const id of res.newly) {
    const task = TASKS.find((t) => t.id === id);
    if (task) toast('Задание выполнено', task.title, 'task');
  }
  syncStatic();
}

function renderJournal() {
  const list = $('journal-list');
  const actions =
    '<div class="journal-actions"><button id="journal-save" class="link-btn" type="button">＋ сохранить текущий вид</button>' +
    (journal.length ? '<button id="journal-clear" class="link-btn" type="button">очистить дневник</button>' : '') +
    '</div>';
  const bindActions = () => {
    $('journal-save')?.addEventListener('click', () => saveToJournal());
    $('journal-clear')?.addEventListener('click', () => {
      journal = [];
      saveJournal(window.localStorage, journal);
      renderJournal();
      syncStatic();
      toast('Дневник очищен', 'Все записи наблюдений удалены', 'info');
    });
  };
  if (journal.length === 0) {
    list.innerHTML =
      actions +
      '<p class="empty-note">Пока пусто. Откройте окуляр и нажмите «В дневник» (клавиша J) — снимок и параметры наблюдения сохранятся здесь.</p>';
    bindActions();
    return;
  }
  list.innerHTML =
    actions +
    journal
      .map(
        (e) => `
      <article class="journal-item" data-entry="${e.id}">
        <img src="${e.thumb}" alt="${e.name}" width="132" height="132" />
        <div class="journal-meta">
          <h4>${e.name}</h4>
          <p>${e.clock} · ${e.telName} · окуляр ${e.epLabel}${e.barlow ? ' + Барлоу 2×' : ''}</p>
          <p>${formatMag(e.mag)} · сиинг ${Number(e.seeing).toFixed(1)}″ · Bortle ${e.bortle}${e.filter && e.filter !== 'none' ? ' · фильтр ' + FILTERS[e.filter].label : ''}</p>
        </div>
      </article>`
      )
      .join('');
  bindActions();
}

let freezeTime = 0;

function captureThumb() {
  const src = eyeCanvas;
  const s = Math.min(src.width, src.height);
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 480;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 480, 480);
  const sx = (src.width - s) / 2;
  const sy = (src.height - s) / 2;
  ctx.drawImage(src, sx, sy, s, s, 0, 0, 480, 480);
  return c.toDataURL('image/jpeg', 0.82);
}

function saveToJournal() {
  if (S.view !== 'eye') {
    setView('eye');
  }
  if (!eye) return;
  renderState.dirty = true;
  renderEye(renderState.paused ? freezeTime : renderState.elapsed);
  const d = derive();
  const entry = {
    id: Date.now(),
    targetId: S.targetId,
    name: d.target.name,
    thumb: captureThumb(),
    telName: d.tel.short,
    epLabel: d.ep.label,
    barlow: S.barlow,
    mag: d.mag,
    clock: formatClock(S.clock),
    seeing: S.seeing,
    bortle: S.bortle,
    filter: S.filter,
  };
  journal = addJournalEntry(journal, entry, MAX_JOURNAL);
  const ok = saveJournal(window.localStorage, journal);
  renderJournal();
  syncStatic();
  if (ok) toast('В дневнике', `${d.target.name} · ${formatClock(S.clock)} · ${formatMag(d.mag)}`, 'info');
  else toast('Дневник переполнен', 'Браузер не смог сохранить снимок — очистите старые записи', 'warn');
}

function downloadSnapshot() {
  if (S.view !== 'eye') setView('eye');
  if (!eye) return;
  renderState.dirty = true;
  renderEye(renderState.paused ? freezeTime : renderState.elapsed);
  const d = derive();
  const src = eyeCanvas;
  const s = Math.min(src.width, src.height);
  const SIZE = 1200;
  const CAP = 156;
  const out = document.createElement('canvas');
  out.width = SIZE;
  out.height = SIZE + CAP;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#04060a';
  ctx.fillRect(0, 0, out.width, out.height);
  const sx = (src.width - s) / 2;
  const sy = (src.height - s) / 2;
  ctx.drawImage(src, sx, sy, s, s, 0, 0, SIZE, SIZE);

  const grad = ctx.createLinearGradient(0, SIZE, 0, SIZE + CAP);
  grad.addColorStop(0, '#0a1019');
  grad.addColorStop(1, '#060a10');
  ctx.fillStyle = grad;
  ctx.fillRect(0, SIZE, SIZE, CAP);
  ctx.fillStyle = '#ffb454';
  ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('АСТРО', 40, SIZE + 40);
  ctx.fillStyle = '#eef1f7';
  ctx.font = '600 36px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(d.target.name, 40, SIZE + 86);
  ctx.fillStyle = '#94a1b6';
  ctx.font = '19px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(
    `${d.tel.name} · окуляр ${d.ep.label}${S.barlow ? ' + Барлоу 2×' : ''} · ${formatMag(d.mag)} · ${formatClock(S.clock)} · сиинг ${S.seeing.toFixed(1)}″ · Bortle ${S.bortle}`,
    40,
    SIZE + 122
  );
  ctx.fillStyle = '#5e6b7f';
  ctx.font = '14px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('виртуальный телескоп · memovoff.github.io/telescope', SIZE - 40, SIZE + 40);
  ctx.textAlign = 'left';

  const name = `astro-${S.targetId}-${formatClock(S.clock).replace(':', '')}.png`;
  out.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }, 'image/png');
  toast('Снимок сохранён', `${d.target.name} — PNG 1200×${SIZE + CAP} с подписью`, 'info');
}

function toast(title, text, kind = 'info') {
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  const b = document.createElement('b');
  b.textContent = title;
  const sp = document.createElement('span');
  sp.textContent = text;
  el.append(b, sp);
  $('toast-stack').appendChild(el);
  setTimeout(() => {
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 340);
  }, 4200);
}

// ──────────────────────────────────────────────────────────────── eyepiece ──
// ?scale=0.5 renders the eyepiece at half resolution — handy for slow GPUs,
// headless browsers and the e2e suite. Without it the canvas starts at 1×.
const urlScale = Number(new URLSearchParams(window.location.search).get('scale'));
const BASE_SCALE = Number.isFinite(urlScale) && urlScale > 0 ? Math.min(1.25, Math.max(0.35, urlScale)) : 1.0;
const renderState = {
  scale: BASE_SCALE,
  dirty: true,
  elapsed: 0,
  perfAcc: 0,
  perfN: 0,
  lastScaleChange: 0,
};

let dwell = 0;
let dwellTarget = null;
let focusAnim = null;

function ensureEyeSize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const maxScale = Math.max(BASE_SCALE, dpr >= 2 ? 0.8 : 1.25);
  renderState.scale = Math.min(renderState.scale, maxScale);
  const W = Math.round(window.innerWidth * dpr * renderState.scale);
  const H = Math.round(window.innerHeight * dpr * renderState.scale);
  return eye.setSize(W, H);
}

function renderEye(time) {
  if (!eye) return 0;
  const t0 = performance.now();
  const d = derive();
  const { width: W, height: H } = ensureEyeSize();
  const minDim = Math.min(W, H);
  const { tel, target } = d;
  const ppd = pxPerDeg(d.fovDeg, minDim);
  const sigmaPx = blurSigmaPx({ seeingArcsec: d.seeingEff, tel, focus: S.focus, pxPerDegValue: ppd });
  const f = FILTERS[S.filter];
  const sb = d.sbGain;
  // The physical surface-brightness gain G can drop below 1% at tiny exit
  // pupils, which no display can reproduce next to a bright Moon. The eye
  // adapts: dark-adapted rod vision compresses that range, so the view uses
  // G^0.45 as its exposure while the HUD keeps reporting the physical G.
  const adapt = Math.pow(Math.max(sb, 0.0008), 0.45);
  const skyLevel = skyLuminance(BORTLE[S.bortle].skySb) * adapt * f.skyFactor;
  const stars = target.stars.slice(0, MAX_STARS);
  const n = stars.length;
  const starPos = new Float32Array(MAX_STARS * 4);
  const starCol = new Float32Array(MAX_STARS * 3);
  for (let i = 0; i < n; i++) {
    const [x, y, mag, bv] = stars[i];
    starPos[i * 4] = x / 60;
    starPos[i * 4 + 1] = y / 60;
    starPos[i * 4 + 2] = mag;
    starPos[i * 4 + 3] = (i * 0.6180339 + Math.abs(x) * 0.37 + Math.abs(y) * 0.11) % 1;
    const c = starColor(bv);
    starCol[i * 3] = c[0];
    starCol[i * 3 + 1] = c[1];
    starCol[i * 3 + 2] = c[2];
  }
  const dispArc = dispersionArcsec(d.altClamped);
  // differential dispersion in screen pixels → vertical uv units
  const dispUvY = ((dispArc / 3600) * 0.42 * ppd) / H;
  const chroma = tel.kind === 'refractor' ? 1.0 : tel.kind === 'maksutov' ? 0.16 : 0;
  const scint = 0.04 + Math.min(0.3, Math.max(0, d.X - 1) * 0.05) + (d.alt < 15 ? 0.05 : 0);
  eye.render({
    fovDeg: d.fovDeg,
    pan: { x: S.pan.x / 60, y: S.pan.y / 60 },
    plateSpanDeg: target.plateSpanDeg,
    plateGain: target.exposure * adapt * d.ext * 1.05,
    hasPlate: true,
    starCount: n,
    starPos,
    starCol,
    magLim: d.limMag + 0.35,
    starAmp: 0.6,
    extinction: d.ext,
    scint,
    spikes: tel.kind === 'newton' || tel.kind === 'dobson',
    time,
    blurSigmaPx: sigmaPx,
    skyColor: skyColor(S.bortle),
    skyLevel,
    filterCont: f.contTint,
    filterEmit: f.emitTint,
    emission: target.emissionShare,
    chroma,
    dispUvY,
    exposure: 1.35,
    noise: 0.0009 + 0.0024 * Math.min(1, 1 - adapt) + S.bortle * 0.00018,
  });
  renderState.dirty = false;
  return performance.now() - t0;
}

function adaptScale(ms) {
  renderState.perfAcc += ms;
  renderState.perfN += 1;
  if (renderState.perfN < 12) return;
  const avg = renderState.perfAcc / renderState.perfN;
  renderState.perfAcc = 0;
  renderState.perfN = 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const maxScale = Math.max(BASE_SCALE, dpr >= 2 ? 0.8 : 1.25);
  const minScale = Math.min(BASE_SCALE, 0.62);
  let s = renderState.scale;
  if (avg > 19 && s > minScale) s = Math.max(minScale, s - 0.08);
  else if (avg < 7.5 && s < maxScale) s = Math.min(maxScale, s + 0.05);
  if (s !== renderState.scale) {
    renderState.scale = s;
    renderState.dirty = true;
  }
}

function updateDwell(dt) {
  const d = derive();
  if (!S.paused && canDiscover({ view: S.view, altDeg: d.alt, focus: S.focus, mag: d.mag, target: d.target })) {
    if (dwellTarget !== d.target.id) {
      dwellTarget = d.target.id;
      dwell = 0;
    }
    dwell += dt;
    if (dwell >= 1.2) {
      dwell = 0;
      const res = unlockTarget(progress, d.target.id);
      if (res.changed) {
        progress = res.progress;
        saveProgress(window.localStorage, progress);
        toast('Открыто в атласе', `${d.target.name} — карточка добавлена в атлас`, 'ok');
        syncStatic();
      }
    }
  } else if (dwell > 0) {
    dwell = Math.max(0, dwell - dt * 2);
  }
}

// ─────────────────────────────────────────────────────────┴ bench labels ──
function updateBenchLabels() {
  if (S.view !== 'bench') return;
  const lst = clockToLst(S.clock);
  for (const [part, btn] of partLabels) {
    const world = observatory.anchorWorld(part);
    const pos = world ? observatory.project(world) : null;
    if (!pos) {
      btn.style.display = 'none';
      continue;
    }
    btn.style.display = '';
    btn.style.transform = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px) translate(-50%, -100%)`;
  }
  for (const t of TARGETS) {
    const btn = skyLabels.get(t.id);
    if (!btn) continue;
    const alt = targetAltitudeDeg(t.ra, t.dec, lst);
    if (alt <= 3) {
      btn.hidden = true;
      continue;
    }
    const dir = observatory.skyDir(t.ra, t.dec, lst);
    const pos = observatory.project(dir);
    if (!pos || pos.x < 0 || pos.x > observatory.width || pos.y < 0 || pos.y > observatory.height) {
      btn.hidden = true;
      continue;
    }
    btn.hidden = false;
    btn.classList.toggle('is-active', t.id === S.targetId);
    btn.style.transform = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px) translate(-50%, 0)`;
  }
}

// ──────────────────────────────────────────────────────────────── actions ──
function setView(view) {
  if (S.view === view) return;
  S.view = view;
  app.dataset.view = view;
  $('tab-bench').classList.toggle('is-active', view === 'bench');
  $('tab-eye').classList.toggle('is-active', view === 'eye');
  $('eye-hud').setAttribute('aria-hidden', String(view !== 'eye'));
  dwell = 0;
  dwellTarget = null;
  renderState.dirty = true;
  if (view === 'eye') {
    setPlateFor(S.targetId);
    renderState.perfAcc = 0;
    renderState.perfN = 0;
  } else {
    observatory.render(0);
  }
  syncStatic();
}

function selectTarget(id) {
  if (S.targetId !== id) {
    S.targetId = id;
    S.pan = { x: 0, y: 0 };
    dwell = 0;
    dwellTarget = null;
    if (eye) setPlateFor(id);
  }
  syncStatic();
}

function startAutofocus() {
  if (Math.abs(S.focus) < 0.005) {
    S.focus = 0;
    syncStatic();
    return;
  }
  focusAnim = {
    from: S.focus,
    to: 0,
    t: 0,
    dur: Math.max(0.28, Math.min(0.65, 0.22 + Math.abs(S.focus) * 0.35)),
  };
}

function togglePause() {
  S.paused = !S.paused;
  if (S.paused) freezeTime = renderState.elapsed;
  syncStatic();
}

function cycleFilter() {
  const ids = Object.keys(FILTERS);
  const i = ids.indexOf(S.filter);
  S.filter = ids[(i + 1) % ids.length];
  syncStatic();
}

function toggleBarlow() {
  S.barlow = !S.barlow;
  syncStatic();
}

function selectEyepiece(id) {
  if (!EYEPIECES.some((e) => e.id === String(id))) return;
  S.epId = String(id);
  syncStatic();
}

function centerPan() {
  S.pan = { x: 0, y: 0 };
  syncStatic();
}

// ───────────────────────────────────────────────────────────────── modals ──
function switchModalTab(tab) {
  S.modalTab = tab;
  for (const b of document.querySelectorAll('.modal-tabs [data-tab]')) b.classList.toggle('is-active', b.dataset.tab === tab);
  for (const p of document.querySelectorAll('.tab-pane')) p.classList.toggle('is-active', p.dataset.pane === tab);
}

function openModal(tab = 'atlas') {
  S.modalOpen = true;
  $('modal').hidden = false;
  switchModalTab(tab);
  syncStatic();
}

function closeModal() {
  S.modalOpen = false;
  $('modal').hidden = true;
}

// ───────────────────────────────────────────────────────────────── events ──
function bindEvents() {
  // selection grids
  $('scopes').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-scope]');
    if (!btn) return;
    S.telId = btn.dataset.scope;
    syncStatic();
  });
  $('eyepieces').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ep]');
    if (btn) selectEyepiece(btn.dataset.ep);
  });
  $('filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    S.filter = btn.dataset.filter;
    syncStatic();
  });
  $('targets').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-target]');
    if (!btn) return;
    selectTarget(btn.dataset.target);
    if (S.view === 'bench') {
      const d = derive();
      if (d.alt <= 2) toast('Объект под горизонтом', `${d.target.name} сейчас ниже горизонта — сдвиньте время наблюдения`, 'warn');
    }
  });
  $('btn-barlow').addEventListener('click', toggleBarlow);
  $('btn-focus').addEventListener('click', startAutofocus);

  $('focus').addEventListener('input', (e) => {
    focusAnim = null;
    S.focus = Number(e.target.value);
    syncStatic();
  });
  $('time').addEventListener('input', (e) => {
    S.clock = Number(e.target.value);
    syncStatic();
  });
  $('seeing').addEventListener('input', (e) => {
    S.seeing = Number(e.target.value);
    syncStatic();
  });
  $('bortle').addEventListener('input', (e) => {
    S.bortle = Number(e.target.value);
    syncStatic();
  });
  // release keyboard focus after a slider is used so shortcuts keep working
  for (const id of ['focus', 'time', 'seeing', 'bortle']) {
    $(id).addEventListener('change', (e) => e.target.blur());
  }

  $('tab-bench').addEventListener('click', () => setView('bench'));
  $('tab-eye').addEventListener('click', () => setView('eye'));

  $('btn-atlas').addEventListener('click', () => openModal('atlas'));
  $('btn-journal').addEventListener('click', () => {
    // In the eyepiece view the button records the current observation into the
    // journal and opens it; from the observatory it just opens the journal.
    if (S.view === 'eye') saveToJournal();
    openModal('journal');
  });
  $('btn-photo').addEventListener('click', downloadSnapshot);
  $('modal-close').addEventListener('click', closeModal);
  $('modal').addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeModal();
  });
  for (const b of document.querySelectorAll('.modal-tabs [data-tab]')) {
    b.addEventListener('click', () => switchModalTab(b.dataset.tab));
  }
  $('atlas-grid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-target]');
    if (!card) return;
    closeModal();
    selectTarget(card.dataset.target);
    setView('eye');
  });

  // bench labels
  $('bench-labels').addEventListener('click', (e) => {
    const partBtn = e.target.closest('.part-label');
    if (partBtn) {
      const part = partBtn.dataset.part;
      const d = derive();
      if (part === 'eyepiece') {
        setView('eye');
        return;
      }
      const info = PART_INFO(part, d.tel, d);
      if (info.text) toast(info.title, info.text, 'info');
      return;
    }
    const skyBtn = e.target.closest('.sky-target');
    if (skyBtn) {
      selectTarget(skyBtn.dataset.target);
      setView('eye');
    }
  });

  // eyepiece pointer: drag to pan, wheel to focus, double-click to centre
  let drag = null;
  eyeCanvas.addEventListener('pointerdown', (e) => {
    if (S.view !== 'eye') return;
    drag = { x: e.clientX, y: e.clientY };
    eyeCanvas.setPointerCapture?.(e.pointerId);
  });
  eyeCanvas.addEventListener('pointermove', (e) => {
    if (!drag || S.view !== 'eye') return;
    const d = derive();
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    const fieldPx = 0.92 * Math.min(window.innerWidth, window.innerHeight);
    const arcminPerPx = (d.fovArcmin / fieldPx) * 1.0;
    S.pan = clampPan({ x: S.pan.x - dx * arcminPerPx, y: S.pan.y + dy * arcminPerPx }, d.target.panArcmin);
    syncStatic();
  });
  const endDrag = (e) => {
    if (!drag) return;
    drag = null;
    eyeCanvas.releasePointerCapture?.(e.pointerId);
  };
  eyeCanvas.addEventListener('pointerup', endDrag);
  eyeCanvas.addEventListener('pointercancel', endDrag);
  eyeCanvas.addEventListener(
    'wheel',
    (e) => {
      if (S.view !== 'eye') return;
      e.preventDefault();
      focusAnim = null;
      const step = Math.sign(e.deltaY) * 0.035;
      S.focus = Math.max(-1, Math.min(1, Math.round((S.focus + step) * 100) / 100));
      syncStatic();
    },
    { passive: false }
  );
  eyeCanvas.addEventListener('dblclick', () => {
    if (S.view === 'eye') centerPan();
  });

  window.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (S.modalOpen) closeModal();
      return;
    }
    if (S.modalOpen) return;
    if (k === ' ') {
      e.preventDefault();
      togglePause();
    } else if (k === 'v') {
      setView(S.view === 'bench' ? 'eye' : 'bench');
    } else if (k === 'a') {
      startAutofocus();
    } else if (k === 'b') {
      toggleBarlow();
    } else if (k === 'f') {
      cycleFilter();
    } else if (k === 'c') {
      centerPan();
    } else if (k === 't') {
      openModal('atlas');
    } else if (k === 'j') {
      if (S.view === 'eye') saveToJournal();
      else openModal('journal');
    } else if (k >= '1' && k <= '9') {
      const idx = Number(k) - 1;
      if (idx < EYEPIECES.length) selectEyepiece(EYEPIECES[idx].id);
    }
  });

  window.addEventListener('resize', () => {
    observatory.resize(window.innerWidth, window.innerHeight);
    renderState.dirty = true;
    syncStatic();
    if (S.view === 'bench') observatory.render(0);
  });
}

// ─────────────────────────────────────────────────────────────────── loop ──
let lastFrame = performance.now();

function frame(now) {
  // rawDt drives the dwell timer so unlocking takes 1.2 s of wall-clock time
  // even when the frame rate drops; dt is clamped for smooth animations.
  const rawDt = Math.max(0, (now - lastFrame) / 1000);
  const dt = Math.min(0.1, rawDt);
  lastFrame = now;

  if (!S.paused) renderState.elapsed += dt;

  if (focusAnim) {
    focusAnim.t = Math.min(1, focusAnim.t + dt / focusAnim.dur);
    const k = 1 - Math.pow(1 - focusAnim.t, 3);
    S.focus = Math.round((focusAnim.from + (focusAnim.to - focusAnim.from) * k) * 1000) / 1000;
    if (focusAnim.t >= 1) {
      S.focus = focusAnim.to;
      focusAnim = null;
    }
    syncStatic();
  }

  if (S.view === 'bench') {
    updateBenchLabels();
    observatory.render(dt);
  } else if (eye) {
    const needRender = renderState.dirty || !S.paused;
    if (needRender) {
      const ms = renderEye(S.paused ? freezeTime : renderState.elapsed);
      if (!S.paused) adaptScale(ms);
    }
    updateDwell(Math.min(1.0, rawDt));
    updateTasks();
  }
  requestAnimationFrame(frame);
}

// ──────────────────────────────────────────────────────────────────  boot ──
buildStaticDom();
bindEvents();
observatory.resize(window.innerWidth, window.innerHeight);
setPlateFor(S.targetId);
syncStatic();
setView('bench');
app.dataset.view = 'bench';
$('tab-bench').classList.add('is-active');
$('eye-hud').setAttribute('aria-hidden', 'true');
observatory.render(0);
requestAnimationFrame(frame);

// expose a tiny debug hook for e2e / console experiments (read-only intent)
window.__astro = {
  state: S,
  eye,
  observatory,
  get progress() {
    return progress;
  },
  get metrics() {
    return derive();
  },
  get journal() {
    return journal;
  },
  setView,
  selectTarget,
  selectEyepiece,
  sync: syncStatic,
};
