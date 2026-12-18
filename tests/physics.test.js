import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CLOCK_H,
  EXTINCTION_K,
  MAX_CLOCK_H,
  MIN_CLOCK_H,
  OBSERVER_LAT_DEG,
  airmass,
  clampPan,
  clockToLst,
  dispersionArcsec,
  effectiveSeeing,
  extinctionFactor,
  extinctionMag,
  formatAngleArcsec,
  formatAngularSize,
  formatClock,
  isAboveHorizon,
  observationHints,
  pickHints,
  scaleBarArcsec,
  skyColor,
  skyLuminance,
  targetAltitudeDeg,
} from '../src/physics.js';
import { epById, telById } from '../src/optics-math.js';
import { targetById } from '../src/targets.js';

describe('observing clock', () => {
  it('runs from 16:00 to 06:00 of the next morning', () => {
    expect(MIN_CLOCK_H).toBe(16);
    expect(MAX_CLOCK_H).toBe(30);
    expect(DEFAULT_CLOCK_H).toBe(22);
    expect(OBSERVER_LAT_DEG).toBeCloseTo(55.75, 6);
  });

  it('converts local time to sidereal time', () => {
    expect(clockToLst(22)).toBe(6);
    expect(clockToLst(18)).toBe(2);
    expect(clockToLst(16)).toBe(0);
    expect(clockToLst(30)).toBe(14);
    expect(clockToLst(6)).toBe(14);
    // a full sidereal day comes back to the same hour
    expect(clockToLst(22 + 24)).toBe(6);
  });

  it('formats the clock past midnight', () => {
    expect(formatClock(22)).toBe('22:00');
    expect(formatClock(25.5)).toBe('01:30');
    expect(formatClock(29.75)).toBe('05:45');
    expect(formatClock(24)).toBe('00:00');
    expect(formatClock(16)).toBe('16:00');
  });
});

describe('altitude and air mass', () => {
  it('puts the celestial pole at the observer latitude', () => {
    expect(targetAltitudeDeg(0, 90, 6)).toBeCloseTo(55.75, 6);
    expect(targetAltitudeDeg(0, OBSERVER_LAT_DEG, 0)).toBeCloseTo(90, 6);
    expect(targetAltitudeDeg(0, OBSERVER_LAT_DEG - 90, 0)).toBeCloseTo(0, 6);
  });

  it('peaks when the object crosses the meridian', () => {
    const ra = 5.588;
    const atMeridian = targetAltitudeDeg(ra, -5.39, ra);
    expect(atMeridian).toBeCloseTo(28.85, 1);
    expect(atMeridian).toBeGreaterThan(targetAltitudeDeg(ra, -5.39, ra + 2));
    expect(atMeridian).toBeGreaterThan(targetAltitudeDeg(ra, -5.39, ra - 2));
  });

  it('returns negative altitudes below the horizon', () => {
    expect(targetAltitudeDeg(12.4, -5, 0)).toBeLessThan(0);
  });

  it('computes the Kasten–Young air mass', () => {
    expect(airmass(90)).toBeCloseTo(1, 3);
    expect(airmass(0)).toBeGreaterThan(30);
    expect(airmass(30)).toBeCloseTo(1.99, 2);
    expect(airmass(30)).toBeLessThan(airmass(10));
  });

  it('extinguishes light toward the horizon', () => {
    expect(EXTINCTION_K).toBeCloseTo(0.22, 6);
    expect(extinctionMag(1)).toBe(0);
    expect(extinctionMag(2)).toBeCloseTo(0.22, 6);
    expect(extinctionFactor(90)).toBeCloseTo(1, 2);
    expect(extinctionFactor(30)).toBeLessThan(extinctionFactor(90));
    expect(extinctionFactor(10)).toBeLessThan(extinctionFactor(30));
  });

  it('makes seeing worse at low altitude', () => {
    expect(effectiveSeeing(2, 90)).toBeCloseTo(2, 2);
    expect(effectiveSeeing(2, 30)).toBeGreaterThan(2.5);
    expect(effectiveSeeing(2, 10)).toBeGreaterThan(effectiveSeeing(2, 30));
  });

  it('grows dispersion toward the horizon and caps it', () => {
    expect(dispersionArcsec(90)).toBeCloseTo(0, 6);
    expect(dispersionArcsec(30)).toBeCloseTo(Math.tan(Math.PI / 3), 4);
    expect(dispersionArcsec(10)).toBeCloseTo(Math.tan((80 * Math.PI) / 180), 4);
    expect(dispersionArcsec(1.5)).toBe(8);
    expect(dispersionArcsec(-10)).toBe(8);
  });
});

describe('sky brightness', () => {
  it('turns Bortle surface brightness into a linear glow', () => {
    expect(skyLuminance(22)).toBeCloseTo(0.006, 6);
    expect(skyLuminance(17)).toBeCloseTo(0.6, 6);
    expect(skyLuminance(19.4)).toBeCloseTo(0.0658, 4);
    expect(skyLuminance(18.5)).toBeGreaterThan(skyLuminance(20.9));
  });

  it('shifts from navy to sodium glow with light pollution', () => {
    expect(skyColor(1)).toEqual([0.018, 0.03, 0.075]);
    const city = skyColor(9);
    expect(city[0]).toBeCloseTo(0.36, 6);
    expect(city[1]).toBeCloseTo(0.23, 6);
    expect(city[2]).toBeCloseTo(0.14, 6);
    expect(skyColor(9)[0]).toBeGreaterThan(skyColor(4)[0]);
  });

  it('treats everything within 2° as below the horizon', () => {
    expect(isAboveHorizon(2.1)).toBe(true);
    expect(isAboveHorizon(2)).toBe(false);
    expect(isAboveHorizon(-5)).toBe(false);
  });
});

describe('panning and the scale bar', () => {
  it('leaves a small pan untouched', () => {
    expect(clampPan({ x: 2, y: -3 }, 10)).toEqual({ x: 2, y: -3 });
    expect(clampPan({ x: 0, y: 0 }, 0)).toEqual({ x: 0, y: 0 });
  });

  it('pulls an excessive pan back to the rim', () => {
    const p = clampPan({ x: 30, y: 0 }, 10);
    expect(p.x).toBeCloseTo(10, 6);
    expect(p.y).toBe(0);
    const diag = clampPan({ x: 12, y: 16 }, 10);
    expect(Math.hypot(diag.x, diag.y)).toBeCloseTo(10, 6);
  });

  it('chooses a 1-2-5 scale bar', () => {
    expect(scaleBarArcsec(1.157)).toBe(10);
    expect(scaleBarArcsec(2.13)).toBe(20);
    expect(scaleBarArcsec(0.264)).toBe(2);
    expect(scaleBarArcsec(3.8)).toBe(50);
    expect(scaleBarArcsec(69.4)).toBe(500);
    for (const fov of [0.26, 0.5, 1.16, 2.13, 3.8]) {
      const bar = scaleBarArcsec(fov);
      expect(bar).toBeGreaterThan(0);
      expect(bar).toBeLessThan(fov * 60 * 0.3);
    }
  });

  it('formats angles in degrees, arcminutes and arcseconds', () => {
    expect(formatAngleArcsec(3600)).toBe('1°');
    expect(formatAngleArcsec(90)).toBe('1.5′');
    expect(formatAngleArcsec(30)).toBe('30″');
    expect(formatAngleArcsec(0.77)).toBe('0.77″');
    expect(formatAngleArcsec(0.01)).toBe('0.01″');
    expect(formatAngularSize(31)).toBe('31′');
    expect(formatAngularSize(1.1)).toBe('1.1′');
  });
});

describe('observation hints', () => {
  const tel = telById('newt150');
  const base = {
    tel,
    ep: epById('14'),
    barlow: 1,
    mag: 53.57,
    focus: 0,
    altDeg: 45,
    seeingEff: 2,
    bortle: 4,
    filter: 'none',
    target: targetById('m42'),
  };

  it('warns about low altitude, rough seeing and defocus', () => {
    const low = observationHints({ ...base, altDeg: 8 });
    expect(low.some((h) => h.level === 'warn' && /низко/.test(h.text))).toBe(true);
    const below = observationHints({ ...base, altDeg: 3 });
    expect(below.some((h) => h.level === 'warn' && /горизонта/.test(h.text))).toBe(true);
    const rough = observationHints({ ...base, seeingEff: 4 });
    expect(rough.some((h) => h.level === 'warn' && /Сиинг/.test(h.text))).toBe(true);
    const blurred = observationHints({ ...base, focus: 0.5 });
    expect(blurred.some((h) => /Расфокусировано/.test(h.text))).toBe(true);
  });

  it('flags excessive magnification and a tiny exit pupil', () => {
    const over = observationHints({ ...base, mag: 400 });
    expect(over.some((h) => /выше разумного предела/.test(h.text))).toBe(true);
    const edge = observationHints({ ...base, mag: 320 });
    expect(edge.some((h) => /на пределе/.test(h.text))).toBe(true);
    const tiny = observationHints({ ...base, mag: 260 });
    expect(tiny.some((h) => h.level === 'warn' && /тусклое/.test(h.text))).toBe(true);
    const huge = observationHints({ ...base, mag: 15 });
    expect(huge.some((h) => /больше зрачка глаза/.test(h.text))).toBe(true);
  });

  it('explains filters for nebulae, galaxies and the Moon', () => {
    const nebula = observationHints({ ...base, filter: 'uhc' });
    expect(nebula.some((h) => h.level === 'ok' && /UHC/.test(h.text))).toBe(true);
    const oiii = observationHints({ ...base, filter: 'oiii' });
    expect(oiii.some((h) => h.level === 'ok' && /OIII/.test(h.text))).toBe(true);
    const galaxy = observationHints({ ...base, target: targetById('m31'), filter: 'uhc' });
    expect(galaxy.some((h) => /не помогают галактикам/.test(h.text))).toBe(true);
    const moon = observationHints({ ...base, target: targetById('moon'), mag: 60 });
    expect(moon.some((h) => /Луна яркая/.test(h.text))).toBe(true);
    const moonNarrow = observationHints({ ...base, target: targetById('moon'), mag: 250 });
    expect(moonNarrow.some((h) => /достаточно 40–150/.test(h.text))).toBe(true);
  });

  it('warns about light pollution and short planet eyepieces', () => {
    const city = observationHints({ ...base, target: targetById('m31'), bortle: 7 });
    expect(city.some((h) => h.level === 'warn' && /Bortle 7/.test(h.text))).toBe(true);
    const planet = observationHints({ ...base, target: targetById('jupiter'), ep: epById('6'), mag: 125, seeingEff: 3 });
    expect(planet.some((h) => /Короткий окуляр/.test(h.text))).toBe(true);
  });

  it('sorts warnings first and limits the list', () => {
    const hints = [
      { level: 'ok', text: 'a' },
      { level: 'info', text: 'b' },
      { level: 'warn', text: 'c' },
      { level: 'warn', text: 'd' },
    ];
    expect(pickHints(hints, 3).map((h) => h.text)).toEqual(['c', 'd', 'b']);
    expect(pickHints(hints)).toHaveLength(3);
    expect(pickHints([], 3)).toEqual([]);
  });
});
