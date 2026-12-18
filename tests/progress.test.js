import { describe, expect, it } from 'vitest';
import {
  JOURNAL_KEY,
  MAX_JOURNAL,
  PROGRESS_KEY,
  TASKS,
  addJournalEntry,
  canDiscover,
  completeTasks,
  defaultProgress,
  evaluateTasks,
  isUnlocked,
  loadJournal,
  loadProgress,
  normalizeProgress,
  saveJournal,
  saveProgress,
  taskById,
  unlockTarget,
} from '../src/progress.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

describe('atlas unlocking', () => {
  const m42 = { id: 'm42', minMag: 40 };

  it('needs the eyepiece view, altitude, sharp focus and enough magnification', () => {
    const ok = { view: 'eye', altDeg: 30, focus: 0, mag: 60, target: m42 };
    expect(canDiscover(ok)).toBe(true);
    expect(canDiscover({ ...ok, view: 'bench' })).toBe(false);
    expect(canDiscover({ ...ok, altDeg: 4.9 })).toBe(false);
    expect(canDiscover({ ...ok, altDeg: 5 })).toBe(true);
    expect(canDiscover({ ...ok, focus: 0.21 })).toBe(false);
    expect(canDiscover({ ...ok, focus: -0.2 })).toBe(true);
    expect(canDiscover({ ...ok, mag: 39.9 })).toBe(false);
    expect(canDiscover({ ...ok, mag: 40 })).toBe(true);
    expect(canDiscover({ ...ok, target: null })).toBe(false);
  });

  it('adds a target once and reports whether anything changed', () => {
    const start = defaultProgress();
    const first = unlockTarget(start, 'm42');
    expect(first.changed).toBe(true);
    expect(first.progress.unlocked).toEqual(['m42']);
    expect(isUnlocked(first.progress, 'm42')).toBe(true);
    expect(isUnlocked(start, 'm42')).toBe(false);
    const again = unlockTarget(first.progress, 'm42');
    expect(again.changed).toBe(false);
    expect(again.progress).toBe(first.progress);
  });
});

describe('observing tasks', () => {
  it('lists twelve tasks with unique ids', () => {
    expect(TASKS).toHaveLength(12);
    expect(new Set(TASKS.map((t) => t.id)).size).toBe(12);
    for (const t of TASKS) {
      expect(t.title.length).toBeGreaterThan(3);
      expect(t.desc.length).toBeGreaterThan(10);
    }
    expect(taskById('moon').title).toBe('Лунные моря');
    expect(taskById('nope')).toBeNull();
  });

  it('does nothing before the observer looks through the eyepiece', () => {
    expect(evaluateTasks({}, 12)).toEqual([]);
    expect(evaluateTasks({ looked: false, targetId: 'm42', filter: 'uhc', barlow: true, seeingBase: 1 }, 12)).toEqual([]);
  });

  it('awards tasks for observing actions', () => {
    const done = evaluateTasks(
      {
        looked: true,
        focusAbs: 0.02,
        targetId: 'mizar',
        mag: 125,
        filter: 'none',
        bortle: 3,
        seeingBase: 1.2,
        barlow: true,
        unlocked: [],
      },
      12
    );
    expect(done).toEqual(expect.arrayContaining(['first_light', 'focus', 'mizar', 'barlow', 'seeing']));
    expect(done).not.toContain('orion_filter');
    expect(done).not.toContain('dark_sky');
  });

  it('checks the filters, the dark sky and the magnification threshold', () => {
    const m42 = evaluateTasks({ looked: true, targetId: 'm42', filter: 'uhc', bortle: 5, focusAbs: 1 }, 12);
    expect(m42).toContain('orion_filter');
    expect(m42).not.toContain('focus');
    expect(evaluateTasks({ looked: true, targetId: 'm42', filter: 'oiii' }, 12)).toContain('orion_filter');
    expect(evaluateTasks({ looked: true, targetId: 'm42', filter: 'moon' }, 12)).not.toContain('orion_filter');
    expect(evaluateTasks({ looked: true, targetId: 'm31', bortle: 4 }, 12)).toContain('dark_sky');
    expect(evaluateTasks({ looked: true, targetId: 'm31', bortle: 5 }, 12)).not.toContain('dark_sky');
    expect(evaluateTasks({ looked: true, targetId: 'mizar', mag: 99 }, 12)).not.toContain('mizar');
    expect(evaluateTasks({ looked: true, targetId: 'mizar', mag: 100 }, 12)).toContain('mizar');
    expect(evaluateTasks({ looked: true, seeingBase: 1.3 }, 12)).toContain('seeing');
    expect(evaluateTasks({ looked: true, seeingBase: 1.4 }, 12)).not.toContain('seeing');
  });

  it('rewards filling the atlas', () => {
    const five = ['moon', 'jupiter', 'saturn', 'mars', 'venus'];
    expect(evaluateTasks({ unlocked: five }, 12)).not.toContain('atlas_half');
    expect(evaluateTasks({ unlocked: [...five, 'm42'] }, 12)).toContain('atlas_half');
    const all = Array.from({ length: 12 }, (_, i) => `t${i}`);
    expect(evaluateTasks({ unlocked: all }, 12)).toContain('all');
    expect(evaluateTasks({ unlocked: all }, 0)).not.toContain('all');
  });

  it('completes each task once and ignores unknown ids', () => {
    const start = defaultProgress();
    const first = completeTasks(start, ['first_light', 'focus', 'bogus']);
    expect(first.newly).toEqual(['first_light', 'focus']);
    expect(first.progress.tasks).toEqual(['first_light', 'focus']);
    const second = completeTasks(first.progress, ['focus', 'moon']);
    expect(second.newly).toEqual(['moon']);
    expect(second.progress.tasks).toEqual(['first_light', 'focus', 'moon']);
    expect(start.tasks).toEqual([]);
    const empty = completeTasks(first.progress, ['focus']);
    expect(empty.newly).toEqual([]);
    expect(empty.progress).toBe(first.progress);
  });
});

describe('progress persistence', () => {
  it('starts empty and normalises broken storage', () => {
    expect(defaultProgress()).toEqual({ unlocked: [], tasks: [] });
    expect(normalizeProgress(null)).toEqual({ unlocked: [], tasks: [] });
    expect(normalizeProgress('x')).toEqual({ unlocked: [], tasks: [] });
    expect(normalizeProgress({ unlocked: ['a', 'a', 3, null], tasks: ['t', 't'] })).toEqual({
      unlocked: ['a'],
      tasks: ['t'],
    });
    expect(loadProgress(memoryStorage())).toEqual({ unlocked: [], tasks: [] });
  });

  it('round-trips through storage and survives corrupt JSON', () => {
    const storage = memoryStorage();
    const progress = { unlocked: ['moon', 'm42'], tasks: ['first_light'] };
    expect(saveProgress(storage, progress)).toBe(true);
    expect(JSON.parse(storage.dump()[PROGRESS_KEY])).toEqual(progress);
    expect(loadProgress(storage)).toEqual(progress);
    storage.setItem(PROGRESS_KEY, '{not json');
    expect(loadProgress(storage)).toEqual({ unlocked: [], tasks: [] });
  });

  it('reports a storage failure instead of throwing', () => {
    const broken = {
      getItem: () => '{oops',
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(saveProgress(broken, defaultProgress())).toBe(false);
  });
});

describe('field journal', () => {
  const entry = (id) => ({ id, targetId: 'm42', name: 'Туманность Ориона', thumb: 'data:image/jpeg;base64,AAAA' });

  it('keeps the newest entries up to the limit', () => {
    let journal = [];
    for (let i = 0; i < MAX_JOURNAL + 4; i++) journal = addJournalEntry(journal, entry(i), MAX_JOURNAL);
    expect(journal).toHaveLength(MAX_JOURNAL);
    expect(journal[0].id).toBe(MAX_JOURNAL + 3);
    expect(journal[MAX_JOURNAL - 1].id).toBe(4);
  });

  it('defaults to the built-in maximum', () => {
    let journal = [];
    for (let i = 0; i < 12; i++) journal = addJournalEntry(journal, entry(i));
    expect(journal).toHaveLength(MAX_JOURNAL);
  });

  it('round-trips journal entries through storage', () => {
    const storage = memoryStorage();
    expect(loadJournal(storage)).toEqual([]);
    const list = [entry(2), entry(1)];
    expect(saveJournal(storage, list)).toBe(true);
    expect(JSON.parse(storage.dump()[JOURNAL_KEY])).toHaveLength(2);
    expect(loadJournal(storage)).toEqual(list);
  });

  it('drops malformed entries from storage', () => {
    const storage = memoryStorage();
    storage.setItem(
      JOURNAL_KEY,
      JSON.stringify([
        null,
        { targetId: 'm42' },
        { targetId: 'moon', thumb: 'data:image/jpeg;base64,BBBB' },
        { targetId: 3, thumb: 'data:image/jpeg;base64,CCCC' },
      ])
    );
    expect(loadJournal(storage)).toEqual([{ targetId: 'moon', thumb: 'data:image/jpeg;base64,BBBB' }]);
    storage.setItem(JOURNAL_KEY, '{"not":"an array"}');
    expect(loadJournal(storage)).toEqual([]);
  });

  it('never loads more than the maximum from storage', () => {
    const storage = memoryStorage();
    storage.setItem(
      JOURNAL_KEY,
      JSON.stringify(Array.from({ length: 20 }, (_, i) => entry(i)))
    );
    expect(loadJournal(storage)).toHaveLength(MAX_JOURNAL);
  });
});
