// Atlas discoveries, observing tasks and the field journal.
// Pure functions: persistence is injected, so the tests do not need a browser.

import { readJson, writeJson } from './storage.js';

export const PROGRESS_KEY = 'astro.progress.v1';
export const JOURNAL_KEY = 'astro.journal.v1';
export const MAX_JOURNAL = 8;

export const TASKS = [
  { id: 'first_light', title: 'Первый свет', desc: 'Заглянуть в окуляр и посмотреть на любой объект' },
  { id: 'focus', title: 'Резкий фокус', desc: 'Навести резкость: расфокус не больше 5%' },
  { id: 'moon', title: 'Лунные моря', desc: 'Открыть Луну в атласе' },
  { id: 'saturn', title: 'Властелин колец', desc: 'Разглядеть Сатурн с кольцами' },
  { id: 'jupiter', title: 'Галилеевы спутники', desc: 'Открыть Юпитер и увидеть его свиту' },
  { id: 'mizar', title: 'Проверка разрешения', desc: 'Разрешить Мицар на увеличении от 100×' },
  { id: 'orion_filter', title: 'Сквозь фильтр', desc: 'Посмотреть туманность Ориона с фильтром UHC или OIII' },
  { id: 'barlow', title: 'Барлоу в деле', desc: 'Поставить линзу Барлоу 2× и посмотреть в окуляр' },
  { id: 'dark_sky', title: 'Охота за галактикой', desc: 'Увидеть Туманность Андромеды при Bortle не выше 4' },
  { id: 'seeing', title: 'Идеальный сиинг', desc: 'Наблюдать при сиинге 1.3″ или лучше' },
  { id: 'atlas_half', title: 'Картограф неба', desc: 'Открыть 6 объектов в атласе' },
  { id: 'all', title: 'Полный атлас', desc: 'Открыть все объекты в атласе' },
];

export function defaultProgress() {
  return { unlocked: [], tasks: [] };
}

export function normalizeProgress(raw) {
  const base = defaultProgress();
  if (!raw || typeof raw !== 'object') return base;
  return {
    unlocked: Array.isArray(raw.unlocked) ? [...new Set(raw.unlocked.filter((x) => typeof x === 'string'))] : [],
    tasks: Array.isArray(raw.tasks) ? [...new Set(raw.tasks.filter((x) => typeof x === 'string'))] : [],
  };
}

export function loadProgress(storage) {
  return normalizeProgress(readJson(storage, PROGRESS_KEY, null));
}

export function saveProgress(storage, progress) {
  return writeJson(storage, PROGRESS_KEY, progress);
}

export function isUnlocked(progress, targetId) {
  return progress.unlocked.includes(targetId);
}

export function unlockTarget(progress, targetId) {
  if (!targetId || progress.unlocked.includes(targetId)) return { progress, changed: false };
  return {
    progress: { ...progress, unlocked: [...progress.unlocked, targetId] },
    changed: true,
  };
}

/** Can the atlas card open right now? */
export function canDiscover({ view, altDeg, focus, mag, target }) {
  if (!target) return false;
  if (view !== 'eye') return false;
  if (altDeg < 5) return false;
  if (Math.abs(focus) > 0.2) return false;
  if (mag < target.minMag) return false;
  return true;
}

/** Task ids whose conditions hold right now. */
export function evaluateTasks(ctx, totalTargets) {
  const {
    looked = false,
    focusAbs = 1,
    targetId = null,
    mag = 0,
    filter = 'none',
    bortle = 4,
    seeingBase = 2.2,
    barlow = false,
    unlocked = [],
  } = ctx ?? {};
  const done = [];
  const unlockedCount = unlocked.length;
  if (looked) done.push('first_light');
  if (looked && targetId && focusAbs <= 0.05) done.push('focus');
  if (unlocked.includes('moon')) done.push('moon');
  if (unlocked.includes('saturn')) done.push('saturn');
  if (unlocked.includes('jupiter')) done.push('jupiter');
  if (looked && targetId === 'mizar' && mag >= 100) done.push('mizar');
  if (looked && targetId === 'm42' && (filter === 'uhc' || filter === 'oiii')) done.push('orion_filter');
  if (looked && barlow) done.push('barlow');
  if (looked && targetId === 'm31' && bortle <= 4) done.push('dark_sky');
  if (looked && seeingBase <= 1.3) done.push('seeing');
  if (unlockedCount >= 6) done.push('atlas_half');
  if (totalTargets > 0 && unlockedCount >= totalTargets) done.push('all');
  return done;
}

export function completeTasks(progress, taskIds) {
  const known = new Set(TASKS.map((t) => t.id));
  const newly = taskIds.filter((id) => known.has(id) && !progress.tasks.includes(id));
  if (newly.length === 0) return { progress, newly: [] };
  return {
    progress: { ...progress, tasks: [...progress.tasks, ...newly] },
    newly,
  };
}

export function loadJournal(storage) {
  const raw = readJson(storage, JOURNAL_KEY, null);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e) => e && typeof e.thumb === 'string' && typeof e.targetId === 'string')
    .slice(0, MAX_JOURNAL);
}

export function saveJournal(storage, journal) {
  return writeJson(storage, JOURNAL_KEY, journal);
}

export function addJournalEntry(journal, entry, max = MAX_JOURNAL) {
  return [entry, ...journal].slice(0, max);
}

export function taskById(id) {
  return TASKS.find((t) => t.id === id) ?? null;
}
