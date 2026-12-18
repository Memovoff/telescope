// Pure optical math — shared by the eyepiece shader, HUD and tests.
// Every formula here is textbook optics: magnification, exit pupil, Dawes
// limit, light gathering and the classic limiting-magnitude estimate.

export const EYE_PUPIL_MM = 7;
export const FIELD_STOP_FRACTION = 0.92;
export const MAX_STARS = 64;

export const TELESCOPES = [
  {
    id: 'refr70',
    name: 'Ахромат 70/700',
    short: '70/700',
    kind: 'refractor',
    kindLabel: 'рефрактор',
    apertureMm: 70,
    focalMm: 700,
    obstruction: 0,
    throughput: 0.9,
  },
  {
    id: 'newt150',
    name: 'Ньютон 150/750',
    short: '150/750',
    kind: 'newton',
    kindLabel: 'рефлектор Ньютона',
    apertureMm: 150,
    focalMm: 750,
    obstruction: 0.24,
    throughput: 0.86,
  },
  {
    id: 'maksutov127',
    name: 'Максутов 127/1500',
    short: '127/1500',
    kind: 'maksutov',
    kindLabel: 'катадиоптрик',
    apertureMm: 127,
    focalMm: 1500,
    obstruction: 0.3,
    throughput: 0.84,
  },
  {
    id: 'dob254',
    name: 'Добсон 254/1200',
    short: '254/1200',
    kind: 'dobson',
    kindLabel: 'рефлектор Ньютона',
    apertureMm: 254,
    focalMm: 1200,
    obstruction: 0.25,
    throughput: 0.88,
  },
];

export const EYEPIECES = [
  { id: '32', focalMm: 32, afov: 50, label: '32 мм', series: 'Плёссл · 50°' },
  { id: '25', focalMm: 25, afov: 52, label: '25 мм', series: 'Плёссл · 52°' },
  { id: '14', focalMm: 14, afov: 62, label: '14 мм', series: 'Широкоугольный · 62°' },
  { id: '9', focalMm: 9, afov: 68, label: '9 мм', series: 'Широкоугольный · 68°' },
  { id: '6', focalMm: 6, afov: 66, label: '6 мм', series: 'Планетный · 66°' },
];

export const BARLOW = { factor: 2, throughput: 0.95, label: 'Линза Барлоу 2×' };

export const FILTERS = {
  none: {
    id: 'none',
    label: 'Без фильтра',
    short: '—',
    contTint: [1, 1, 1],
    emitTint: [1, 1, 1],
    skyFactor: 1,
  },
  moon: {
    id: 'moon',
    label: 'Лунный ND',
    short: 'ND',
    contTint: [0.13, 0.13, 0.13],
    emitTint: [0.13, 0.13, 0.13],
    skyFactor: 0.13,
  },
  uhc: {
    id: 'uhc',
    label: 'UHC',
    short: 'UHC',
    contTint: [0.36, 0.48, 0.52],
    emitTint: [0.66, 0.96, 0.84],
    skyFactor: 0.16,
  },
  oiii: {
    id: 'oiii',
    label: 'OIII',
    short: 'OIII',
    contTint: [0.05, 0.26, 0.22],
    emitTint: [0.1, 0.95, 0.72],
    skyFactor: 0.05,
  },
};

export const BORTLE = {
  1: { nelm: 7.8, skySb: 22.0, label: 'идеально тёмное небо' },
  2: { nelm: 7.4, skySb: 21.7, label: 'настоящая глушь' },
  3: { nelm: 6.9, skySb: 21.4, label: 'сельская местность' },
  4: { nelm: 6.4, skySb: 20.9, label: 'пригород' },
  5: { nelm: 6.0, skySb: 20.3, label: 'окраина города' },
  6: { nelm: 5.5, skySb: 19.4, label: 'город' },
  7: { nelm: 5.0, skySb: 18.5, label: 'крупный город' },
  8: { nelm: 4.5, skySb: 17.8, label: 'центр города' },
  9: { nelm: 4.0, skySb: 17.0, label: 'мегаполис' },
};

export function telById(id) {
  return TELESCOPES.find((t) => t.id === id) ?? TELESCOPES[1];
}

export function epById(id) {
  return EYEPIECES.find((e) => e.id === String(id)) ?? EYEPIECES[1];
}

export function barlowFactor(enabled) {
  return enabled ? BARLOW.factor : 1;
}

/** Magnification = telescope focal length × Barlow / eyepiece focal length. */
export function magnification(tel, ep, barlow = 1) {
  return (tel.focalMm * barlow) / ep.focalMm;
}

/** True field of view = apparent field / magnification. */
export function trueFovDeg(ep, mag) {
  return ep.afov / mag;
}

/** Exit pupil = aperture / magnification. */
export function exitPupilMm(tel, mag) {
  return tel.apertureMm / mag;
}

/** Fraction of the aperture that is not blocked by the secondary mirror. */
export function areaFactor(tel) {
  return 1 - tel.obstruction * tel.obstruction;
}

/** Total throughput of the optical train (coatings, mirrors, obstruction, Barlow). */
export function transmission(tel, barlow = 1) {
  const b = barlow > 1 ? BARLOW.throughput : 1;
  return tel.throughput * areaFactor(tel) * b;
}

/** Aperture equivalent after all losses — drives the limiting magnitude. */
export function effectiveApertureMm(tel, barlow = 1) {
  return tel.apertureMm * Math.sqrt(transmission(tel, barlow));
}

/** Dawes limit for a 150 mm telescope is ~0.77″, a 70 mm one ~1.66″. */
export function dawesArcsec(tel) {
  return 116 / tel.apertureMm;
}

/** Rayleigh criterion: first dark ring of the Airy disk. */
export function rayleighArcsec(tel) {
  return 138 / tel.apertureMm;
}

/** Classic "2×D" rule for the highest useful magnification. */
export function maxUsefulMag(tel) {
  return 2 * tel.apertureMm;
}

/** Limiting stellar magnitude: naked-eye limit plus light-gathering gain. */
export function limitingMagnitude(tel, bortle, barlow = 1) {
  const gain = 5 * Math.log10(effectiveApertureMm(tel, barlow) / EYE_PUPIL_MM);
  return BORTLE[bortle].nelm + gain;
}

/**
 * How bright an extended object looks per unit area compared to the naked eye.
 * A telescope never makes a surface brighter: once the exit pupil exceeds the
 * dark-adapted eye pupil the iris stops the extra light down.
 */
export function surfaceBrightnessGain(tel, mag, barlow = 1, eyePupil = EYE_PUPIL_MM) {
  const d = exitPupilMm(tel, mag);
  return transmission(tel, barlow) * Math.min(1, d / eyePupil) ** 2;
}

/** Screen pixels per degree for the current field of view. */
export function pxPerDeg(fovDeg, viewportPx) {
  return (viewportPx * FIELD_STOP_FRACTION) / fovDeg;
}

export const DEFOCUS_FWHM_ARCSEC = 80;

/** Defocus blur in arcseconds for a focuser error in [-1, 1]. */
export function defocusArcsec(focus) {
  return Math.pow(Math.abs(focus), 1.5) * DEFOCUS_FWHM_ARCSEC;
}

/**
 * Combined long-exposure PSF width in screen pixels: atmospheric seeing,
 * diffraction and defocus add in quadrature (FWHM, arcseconds).
 */
export function blurSigmaPx({ seeingArcsec, tel, focus = 0, pxPerDegValue }) {
  const diffraction = rayleighArcsec(tel);
  const defocus = defocusArcsec(focus);
  const fwhm = Math.sqrt(seeingArcsec ** 2 + diffraction ** 2 + defocus ** 2);
  return (fwhm / 2.355 / 3600) * pxPerDegValue;
}

export function magClass(tel, mag) {
  const max = maxUsefulMag(tel);
  if (mag > max * 1.25) return 'over';
  if (mag > max) return 'edge';
  if (mag < tel.apertureMm * 0.25) return 'low';
  return 'good';
}

export function formatMag(mag) {
  if (mag >= 100) return `${Math.round(mag)}×`;
  if (mag >= 10) return `${mag.toFixed(mag % 1 < 0.05 ? 0 : 1).replace('.0', '')}×`;
  return `${mag.toFixed(1).replace('.0', '')}×`;
}
