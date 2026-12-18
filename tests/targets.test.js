import { describe, expect, it } from 'vitest';
import {
  TARGETS,
  TARGET_BY_ID,
  starColor,
  targetById,
  targetRiseInfo,
  targetSizeLabel,
} from '../src/targets.js';
import { PAINTED_TARGETS } from '../src/plates.js';

describe('target catalogue', () => {
  it('contains twelve unique objects', () => {
    expect(TARGETS).toHaveLength(12);
    expect(new Set(TARGETS.map((t) => t.id)).size).toBe(12);
    expect(TARGETS.map((t) => t.id)).toEqual([
      'moon',
      'jupiter',
      'saturn',
      'mars',
      'venus',
      'm42',
      'm31',
      'm45',
      'm81',
      'mizar',
      'double_cluster',
      'm1',
    ]);
  });

  it('gives every target the fields the UI and shader need', () => {
    for (const t of TARGETS) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.latin.length).toBeGreaterThan(0);
      expect(t.description.length).toBeGreaterThan(40);
      expect(t.hint.length).toBeGreaterThan(20);
      expect(t.ra).toBeGreaterThanOrEqual(0);
      expect(t.ra).toBeLessThan(24);
      expect(t.dec).toBeGreaterThanOrEqual(-90);
      expect(t.dec).toBeLessThanOrEqual(90);
      expect(t.plateSpanDeg).toBeGreaterThan(0);
      expect(t.plateSize).toBeGreaterThanOrEqual(512);
      expect(t.panArcmin).toBeGreaterThan(0);
      expect(t.minMag).toBeGreaterThan(0);
      expect(t.exposure).toBeGreaterThan(0);
      expect(t.color).toMatch(/^#[0-9a-f]{6}$/i);
      // the Moon fills the whole plate, every other target has catalogue stars
      expect(t.stars.length).toBeGreaterThanOrEqual(t.id === 'moon' ? 0 : 4);
      expect(t.stars.length).toBeLessThanOrEqual(64);
      for (const s of t.stars) {
        expect(s).toHaveLength(4);
        expect(Number.isFinite(s[0])).toBe(true);
        expect(Number.isFinite(s[1])).toBe(true);
        expect(s[2]).toBeGreaterThan(-2);
        expect(s[2]).toBeLessThan(14);
        expect(s[3]).toBeGreaterThanOrEqual(-0.3);
        expect(s[3]).toBeLessThanOrEqual(2);
      }
    }
  });

  it('keeps every star within 2° of the target centre', () => {
    // Jupiter has a tight plate around the disc while its moons sit up to
    // 6′ away as catalogue stars, so the catalogue itself is bounded loosely.
    for (const t of TARGETS) {
      for (const [x, y] of t.stars) {
        expect(Math.abs(x)).toBeLessThanOrEqual(120);
        expect(Math.abs(y)).toBeLessThanOrEqual(120);
      }
    }
  });

  it('has a plate for every extended object and none for the double star', () => {
    expect([...PAINTED_TARGETS].sort()).toEqual(TARGETS.map((t) => t.id).filter((id) => id !== 'mizar').sort());
  });

  it('places the Mizar pair at the real 14.4″ separation', () => {
    const mizar = targetById('mizar');
    const a = mizar.stars[0];
    const b = mizar.stars[1];
    const sepArcmin = Math.hypot(a[0] - b[0], a[1] - b[1]);
    expect(sepArcmin * 60).toBeCloseTo(14.4, 1);
    // Alcor sits about 12′ away
    const alcor = mizar.stars[2];
    expect(Math.hypot(alcor[0] - a[0], alcor[1] - a[1])).toBeCloseTo(12, 0);
  });

  it('includes the Galilean moons around Jupiter and Titan near Saturn', () => {
    const jupiter = targetById('jupiter');
    expect(jupiter.stars.length).toBeGreaterThanOrEqual(4);
    const moons = jupiter.stars.filter((s) => s[2] < 7);
    expect(moons.length).toBeGreaterThanOrEqual(4);
    const saturn = targetById('saturn');
    expect(saturn.stars.some((s) => s[2] < 9)).toBe(true);
  });

  it('looks up targets by id and falls back to the Moon', () => {
    expect(targetById('m42').name).toBe('Туманность Ориона');
    expect(targetById('nope').id).toBe('moon');
    expect(TARGET_BY_ID.m31.id).toBe('m31');
  });

  it('labels angular sizes the way the card does', () => {
    expect(targetSizeLabel(targetById('moon'))).toBe('31′');
    expect(targetSizeLabel(targetById('jupiter'))).toBe('40″');
    expect(targetSizeLabel(targetById('saturn'))).toBe('42″ с кольцами');
    expect(targetSizeLabel(targetById('mars'))).toBe('15″');
    expect(targetSizeLabel(targetById('venus'))).toBe('24″');
    expect(targetSizeLabel(targetById('mizar'))).toBe('12,5′');
    expect(targetSizeLabel(targetById('m42'))).toBe('1.1°');
  });

  it('reports the rise geometry for the observer', () => {
    const info = targetRiseInfo(targetById('m42'), 6);
    expect(info.ra).toBeCloseTo(5.588, 3);
    expect(info.dec).toBeCloseTo(-5.39, 2);
    expect(info.lst).toBe(6);
    expect(info.lat).toBeCloseTo(55.75, 6);
  });
});

describe('star colour', () => {
  it('maps B−V to blue, white, orange and red', () => {
    const blue = starColor(-0.3);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    const white = starColor(0.3);
    expect(Math.max(...white) - Math.min(...white)).toBeLessThan(0.2);
    const orange = starColor(0.9);
    expect(orange[0]).toBeGreaterThan(orange[2]);
    const red = starColor(2.0);
    expect(red[0]).toBeGreaterThan(red[1]);
    expect(red[1]).toBeGreaterThan(red[2]);
  });

  it('clamps out-of-range and invalid indices', () => {
    expect(starColor(-5)).toEqual(starColor(-0.3));
    expect(starColor(99)).toEqual(starColor(2.0));
    expect(starColor(Number.NaN)).toEqual(starColor(0.3));
  });

  it('stays inside the linear RGB range', () => {
    for (let bv = -0.4; bv <= 2.2; bv += 0.1) {
      for (const v of starColor(bv)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});
