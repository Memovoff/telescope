// Atmosphere, sky and observing conditions. Everything here is a pure
// function so the HUD, the shaders, the tests and the README agree.

import { EYE_PUPIL_MM, magClass, formatMag, maxUsefulMag, exitPupilMm } from './optics-math.js';

export const OBSERVER_LAT_DEG = 55.75;
export const EXTINCTION_K = 0.22;
export const MIN_CLOCK_H = 16;
export const MAX_CLOCK_H = 30; // 06:00 of the next morning
export const DEFAULT_CLOCK_H = 22;

/** Approximate local sidereal time: on Jan 15 LST is ~2h at 18:00 local. */
export function clockToLst(clockHours) {
  return (((clockHours - 18 + 2) % 24) + 24) % 24;
}

export function formatClock(clockHours) {
  const h = ((clockHours % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${String(mm === 60 ? (hh + 1) % 24 : hh).padStart(2, '0')}:${String(mm === 60 ? 0 : mm).padStart(2, '0')}`;
}

/** Altitude of a target above the horizon, degrees. */
export function targetAltitudeDeg(raHours, decDeg, lstHours, latDeg = OBSERVER_LAT_DEG) {
  const H = ((lstHours - raHours) * 15 * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  const s = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
  return (Math.asin(Math.max(-1, Math.min(1, s))) * 180) / Math.PI;
}

/** Kasten–Young air mass. */
export function airmass(altDeg) {
  const h = Math.max(0, altDeg);
  return 1 / (Math.sin((h * Math.PI) / 180) + 0.50572 * Math.pow(h + 6.07995, -1.6364));
}

/** Extinction in magnitudes relative to the zenith. */
export function extinctionMag(X, k = EXTINCTION_K) {
  return k * (X - 1);
}

/** Fraction of a target's light surviving the atmosphere. */
export function extinctionFactor(altDeg) {
  return Math.pow(10, -0.4 * extinctionMag(airmass(altDeg)));
}

/** Seeing gets worse toward the horizon roughly as airmass^0.6. */
export function effectiveSeeing(fwhmBase, altDeg) {
  return fwhmBase * Math.pow(airmass(altDeg), 0.6);
}

/** Differential atmospheric dispersion (red vs blue) in arcseconds. */
export function dispersionArcsec(altDeg) {
  const alt = Math.max(1.5, altDeg);
  const z = ((90 - alt) * Math.PI) / 180;
  return Math.min(8, Math.tan(z) * 1.0);
}

/** Linear sky glow level used by the eyepiece shader. */
export function skyLuminance(skySb) {
  return 0.6 * Math.pow(10, -0.4 * (skySb - 17));
}

/** Sky tint: dark navy at a dark site, warm sodium glow in the city. */
export function skyColor(bortle) {
  const t = Math.pow(Math.max(0, Math.min(1, (bortle - 1) / 8)), 1.4);
  const dark = [0.018, 0.03, 0.075];
  const lit = [0.36, 0.23, 0.14];
  return dark.map((v, i) => v + (lit[i] - v) * t);
}

export function isAboveHorizon(altDeg) {
  return altDeg > 2;
}

export function clampPan(pan, panArcmin) {
  const limit = Math.max(0, panArcmin);
  const r = Math.hypot(pan.x, pan.y);
  if (r <= limit || r === 0) return { x: pan.x, y: pan.y };
  const k = limit / r;
  return { x: pan.x * k, y: pan.y * k };
}

/** Round 1-2-5 scale bar length in arcseconds for the current field. */
export function scaleBarArcsec(fovArcmin) {
  const target = fovArcmin * 60 * 0.16;
  const pow = Math.pow(10, Math.floor(Math.log10(target)));
  const norm = target / pow;
  const step = norm < 1.5 ? 1 : norm < 3.5 ? 2 : 5;
  return step * pow;
}

export function formatAngleArcsec(arcsec) {
  if (arcsec >= 3600) {
    const d = arcsec / 3600;
    return `${Number(d.toFixed(d >= 10 ? 0 : 1))}°`;
  }
  if (arcsec >= 60) {
    const m = arcsec / 60;
    return `${Number(m.toFixed(m >= 10 ? 0 : 1))}′`;
  }
  if (arcsec >= 1) return `${Number(arcsec.toFixed(arcsec >= 10 ? 0 : 1))}″`;
  return `${Number(arcsec.toFixed(2))}″`;
}

/** Angular size from arcminutes, e.g. 31′ or 2.3°. */
export function formatAngularSize(arcmin) {
  return formatAngleArcsec(arcmin * 60);
}

/**
 * Observing hints shown under the eyepiece. Pure: takes already-computed
 * numbers and the target definition, returns [{ level, text }].
 */
export function observationHints({
  tel,
  ep,
  barlow = 1,
  mag,
  focus = 0,
  altDeg = 45,
  seeingEff = 2,
  bortle = 4,
  filter = 'none',
  target,
}) {
  const hints = [];
  const exit = exitPupilMm(tel, mag);
  const maxMag = maxUsefulMag(tel);
  const isEmission = (target?.emissionShare ?? 0) >= 0.5;
  const isNebulaLike = target?.kind === 'emission';
  const isMoon = target?.kind === 'moon';
  const isGalaxy = target?.kind === 'galaxy';
  const isPlanet = target?.kind === 'planet';

  if (altDeg < 6) {
    hints.push({ level: 'warn', text: 'Объект у горизонта или под ним — смените время наблюдения' });
  } else if (altDeg < 15) {
    hints.push({ level: 'warn', text: `Объект низко (${altDeg.toFixed(0)}°): атмосфера размывает детали и съедает свет` });
  }

  if (seeingEff > 3.6) {
    hints.push({ level: 'warn', text: `Сиинг ${seeingEff.toFixed(1)}″ — планеты и звёзды расплываются; подождите или уменьшите увеличение` });
  }

  if (magClass(tel, mag) === 'over') {
    hints.push({ level: 'warn', text: `Увеличение ${formatMag(mag)} выше разумного предела ${Math.round(maxMag)}× (2D) — картинка только мылится` });
  } else if (magClass(tel, mag) === 'edge') {
    hints.push({ level: 'info', text: `Увеличение на пределе ${Math.round(maxMag)}× (2D) — новых деталей уже не прибавится` });
  }

  if (exit > EYE_PUPIL_MM + 0.1) {
    hints.push({ level: 'info', text: `Выходной зрачок ${exit.toFixed(1)} мм больше зрачка глаза (7 мм) — лишний свет срезает радужка` });
  } else if (exit < 0.8) {
    hints.push({ level: 'warn', text: `Выходной зрачок ${exit.toFixed(2)} мм — изображение очень тусклое` });
  }

  if (Math.abs(focus) > 0.25) {
    hints.push({ level: 'warn', text: 'Расфокусировано — наведите резкость колесом или клавишей A' });
  }

  if (filter === 'moon') {
    if (target?.bright) {
      hints.push({ level: 'ok', text: 'Лунный фильтр приглушает яркий диск и бережёт глаза' });
    } else {
      hints.push({ level: 'info', text: 'Лунный фильтр бесполезен для тусклых объектов — он только затемняет' });
    }
  }

  if (isNebulaLike && (filter === 'uhc' || filter === 'oiii')) {
    hints.push({ level: 'ok', text: `${filter === 'oiii' ? 'OIII' : 'UHC'} пропускает линии туманности и режет засветку неба` });
  }

  if (isGalaxy && (filter === 'uhc' || filter === 'oiii')) {
    hints.push({ level: 'info', text: 'UHC и OIII не помогают галактикам: их свет сплошной' });
  }

  if ((isGalaxy || (isNebulaLike && filter === 'none') || target?.kind === 'cluster') && bortle >= 6) {
    hints.push({ level: 'warn', text: `Bortle ${bortle}: городская засветка съедает туманные объекты — попробуйте тёмное небо` });
  }

  if (isMoon) {
    if (filter === 'none' && mag > 30) {
      hints.push({ level: 'info', text: 'Луна яркая: на 40–120× попробуйте лунный фильтр' });
    }
    if (mag > 220) {
      hints.push({ level: 'info', text: 'Для Луны обычно достаточно 40–150× — больше не значит детальнее' });
    }
  }

  if (isPlanet && ep.focalMm <= 6 && barlow <= 1 && seeingEff > 2.2) {
    hints.push({ level: 'info', text: 'Короткий окуляр на слабом сиинге только раздувает диск планеты' });
  }

  if (isEmission && filter === 'none' && bortle <= 4) {
    hints.push({ level: 'ok', text: 'Небо тёмное — туманность видна и без фильтра' });
  }

  return hints;
}

/** Warnings first, then info, then positive notes; at most `limit`. */
export function pickHints(hints, limit = 3) {
  const order = { warn: 0, info: 1, ok: 2 };
  return [...hints].sort((a, b) => order[a.level] - order[b.level]).slice(0, limit);
}
