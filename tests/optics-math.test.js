import { describe, expect, it } from 'vitest';
import {
  BARLOW,
  BORTLE,
  EYEPIECES,
  EYE_PUPIL_MM,
  FIELD_STOP_FRACTION,
  FILTERS,
  MAX_STARS,
  TELESCOPES,
  areaFactor,
  blurSigmaPx,
  dawesArcsec,
  defocusArcsec,
  effectiveApertureMm,
  epById,
  exitPupilMm,
  formatMag,
  limitingMagnitude,
  magClass,
  magnification,
  maxUsefulMag,
  pxPerDeg,
  rayleighArcsec,
  surfaceBrightnessGain,
  telById,
  transmission,
  trueFovDeg,
} from '../src/optics-math.js';

describe('telescopes', () => {
  it('offers four instruments from 70 mm to 254 mm', () => {
    expect(TELESCOPES).toHaveLength(4);
    expect(TELESCOPES.map((t) => t.id)).toEqual(['refr70', 'newt150', 'maksutov127', 'dob254']);
    expect(TELESCOPES.map((t) => t.apertureMm).sort((a, b) => a - b)).toEqual([70, 127, 150, 254]);
    for (const t of TELESCOPES) {
      expect(t.focalMm).toBeGreaterThan(0);
      expect(t.throughput).toBeGreaterThan(0.8);
      expect(t.throughput).toBeLessThanOrEqual(1);
      expect(t.obstruction).toBeGreaterThanOrEqual(0);
      expect(t.obstruction).toBeLessThan(0.5);
    }
  });

  it('uses the expected optical kinds', () => {
    expect(telById('refr70').kind).toBe('refractor');
    expect(telById('newt150').kind).toBe('newton');
    expect(telById('maksutov127').kind).toBe('maksutov');
    expect(telById('dob254').kind).toBe('dobson');
    expect(telById('refr70').obstruction).toBe(0);
    expect(telById('newt150').obstruction).toBeCloseTo(0.24, 5);
  });

  it('falls back to the Newtonian for unknown ids', () => {
    expect(telById('nope').id).toBe('newt150');
    expect(telById(undefined).id).toBe('newt150');
  });
});

describe('eyepieces and the Barlow', () => {
  it('offers five eyepieces with decreasing focal length', () => {
    expect(EYEPIECES).toHaveLength(5);
    expect(EYEPIECES.map((e) => e.id)).toEqual(['32', '25', '14', '9', '6']);
    for (let i = 1; i < EYEPIECES.length; i++) {
      expect(EYEPIECES[i].focalMm).toBeLessThan(EYEPIECES[i - 1].focalMm);
      expect(EYEPIECES[i].afov).toBeGreaterThan(0);
    }
  });

  it('accepts ids as strings or numbers and falls back to 25 mm', () => {
    expect(epById(14).id).toBe('14');
    expect(epById('6').id).toBe('6');
    expect(epById('nope').id).toBe('25');
  });

  it('doubles magnification with the Barlow and loses a little light', () => {
    expect(BARLOW.factor).toBe(2);
    expect(BARLOW.throughput).toBeLessThan(1);
    const tel = telById('newt150');
    const ep = epById('14');
    const one = magnification(tel, ep, 1);
    const two = magnification(tel, ep, BARLOW.factor);
    expect(two).toBeCloseTo(one * 2, 6);
  });
});

describe('optical math', () => {
  const tel = telById('newt150');
  const ep = epById('14');

  it('computes magnification, field of view and exit pupil', () => {
    const mag = magnification(tel, ep);
    expect(mag).toBeCloseTo(750 / 14, 6);
    expect(trueFovDeg(ep, mag)).toBeCloseTo(62 / (750 / 14), 6);
    expect(exitPupilMm(tel, mag)).toBeCloseTo(150 / (750 / 14), 6);
    // a 32 mm eyepiece gives a wider, brighter field
    const wide = magnification(tel, epById('32'));
    expect(trueFovDeg(epById('32'), wide)).toBeGreaterThan(trueFovDeg(ep, mag));
    expect(exitPupilMm(tel, wide)).toBeGreaterThan(exitPupilMm(tel, mag));
  });

  it('accounts for the central obstruction and coatings', () => {
    expect(areaFactor(tel)).toBeCloseTo(1 - 0.24 * 0.24, 6);
    expect(areaFactor(telById('refr70'))).toBe(1);
    expect(transmission(tel)).toBeCloseTo(0.86 * (1 - 0.24 * 0.24), 6);
    expect(transmission(tel, 2)).toBeCloseTo(transmission(tel) * BARLOW.throughput, 6);
    expect(effectiveApertureMm(tel)).toBeCloseTo(150 * Math.sqrt(transmission(tel)), 6);
    expect(effectiveApertureMm(tel)).toBeLessThan(tel.apertureMm);
  });

  it('knows Dawes, Rayleigh and the 2D magnification limit', () => {
    expect(dawesArcsec(tel)).toBeCloseTo(116 / 150, 6);
    expect(rayleighArcsec(tel)).toBeCloseTo(138 / 150, 6);
    expect(dawesArcsec(telById('refr70'))).toBeCloseTo(116 / 70, 6);
    expect(maxUsefulMag(tel)).toBe(300);
    expect(maxUsefulMag(telById('dob254'))).toBe(508);
  });

  it('derives the limiting magnitude from the naked-eye limit', () => {
    const lim = limitingMagnitude(tel, 4);
    const gain = 5 * Math.log10(effectiveApertureMm(tel) / EYE_PUPIL_MM);
    expect(lim).toBeCloseTo(BORTLE[4].nelm + gain, 6);
    expect(lim).toBeCloseTo(12.83, 2);
    expect(limitingMagnitude(tel, 1)).toBeGreaterThan(lim);
    expect(limitingMagnitude(tel, 8)).toBeLessThan(lim);
    expect(limitingMagnitude(tel, 4, 2)).toBeLessThan(lim);
  });

  it('never makes an extended object brighter than the naked eye', () => {
    const wide = magnification(tel, epById('32'));
    const mid = magnification(tel, ep);
    expect(surfaceBrightnessGain(tel, mid)).toBeCloseTo(transmission(tel) * (2.8 / 7) ** 2, 6);
    expect(surfaceBrightnessGain(tel, wide)).toBeCloseTo(transmission(tel) * (6.4 / 7) ** 2, 6);
    // once the exit pupil exceeds the iris the extra light is stopped down
    expect(surfaceBrightnessGain(tel, wide, 1, 5)).toBeCloseTo(transmission(tel), 6);
    expect(surfaceBrightnessGain(tel, 10, 1, 5)).toBeCloseTo(transmission(tel), 6);
    // tiny exit pupil: light falls off with the square of the pupil ratio
    expect(surfaceBrightnessGain(tel, 250)).toBeCloseTo(transmission(tel) * (0.6 / 7) ** 2, 6);
    expect(surfaceBrightnessGain(tel, 500)).toBeLessThan(surfaceBrightnessGain(tel, 250));
  });

  it('grows the blur with defocus and seeing', () => {
    const ppd = pxPerDeg(1.157333, 800);
    expect(defocusArcsec(0)).toBe(0);
    expect(defocusArcsec(1)).toBeCloseTo(80, 6);
    expect(defocusArcsec(-0.5)).toBeCloseTo(defocusArcsec(0.5), 6);
    const sharp = blurSigmaPx({ seeingArcsec: 2.4, tel, focus: 0, pxPerDegValue: ppd });
    const soft = blurSigmaPx({ seeingArcsec: 2.4, tel, focus: 0.4, pxPerDegValue: ppd });
    const rough = blurSigmaPx({ seeingArcsec: 4, tel, focus: 0, pxPerDegValue: ppd });
    expect(sharp).toBeGreaterThan(0);
    expect(soft).toBeGreaterThan(sharp);
    expect(rough).toBeGreaterThan(sharp);
  });

  it('classifies magnification as low, good, edge or over', () => {
    expect(magClass(tel, 20)).toBe('low');
    expect(magClass(tel, 37.5)).toBe('good');
    expect(magClass(tel, 150)).toBe('good');
    expect(magClass(tel, 300)).toBe('good');
    expect(magClass(tel, 301)).toBe('edge');
    expect(magClass(tel, 375)).toBe('edge');
    expect(magClass(tel, 376)).toBe('over');
  });

  it('formats magnification for the HUD', () => {
    expect(formatMag(7.5)).toBe('7.5×');
    expect(formatMag(12.04)).toBe('12×');
    expect(formatMag(53.571)).toBe('53.6×');
    expect(formatMag(250)).toBe('250×');
  });
});

describe('constants shared with the shader', () => {
  it('keeps the eye pupil, field stop and star budget fixed', () => {
    expect(EYE_PUPIL_MM).toBe(7);
    expect(FIELD_STOP_FRACTION).toBeCloseTo(0.92, 6);
    expect(MAX_STARS).toBe(64);
  });

  it('defines four filters with physical tint and sky rejection', () => {
    expect(Object.keys(FILTERS)).toEqual(['none', 'moon', 'uhc', 'oiii']);
    for (const f of Object.values(FILTERS)) {
      expect(f.contTint).toHaveLength(3);
      expect(f.emitTint).toHaveLength(3);
      expect(f.skyFactor).toBeGreaterThan(0);
      expect(f.skyFactor).toBeLessThanOrEqual(1);
    }
    expect(FILTERS.oiii.skyFactor).toBeLessThan(FILTERS.uhc.skyFactor);
    expect(FILTERS.uhc.skyFactor).toBeLessThan(FILTERS.none.skyFactor);
  });

  it('has nine Bortle classes, each brighter and more washed out', () => {
    expect(Object.keys(BORTLE).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (let b = 2; b <= 9; b++) {
      expect(BORTLE[b].nelm).toBeLessThan(BORTLE[b - 1].nelm);
      expect(BORTLE[b].skySb).toBeLessThan(BORTLE[b - 1].skySb);
    }
  });
});
