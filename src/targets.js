// Catalogue of observable objects.
// Star coordinates are in arcminutes relative to the target centre:
// x grows to the east (right on screen), y grows to the north (up on screen).
// Each star is [xArcmin, yArcmin, magnitude, B−V colour index].

import { formatAngleArcsec, formatAngularSize, OBSERVER_LAT_DEG } from './physics.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/** Scattered field stars with magnitudes between mMin (bright) and mMax. */
function fieldStars(seed, count, halfArcmin, mMin, mMax) {
  const r = rng(seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = round2((r() * 2 - 1) * halfArcmin);
    const y = round2((r() * 2 - 1) * halfArcmin);
    const mag = round2(mMin + (r() ** 1.4) * (mMax - mMin));
    const bv = round2(-0.15 + r() * 1.3);
    out.push([x, y, mag, bv]);
  }
  return out;
}

/** Loose open-cluster members around a centre. */
function clusterStars(seed, count, cx, cy, radiusArcmin, mMin, mMax, blueBias = 0.75) {
  const r = rng(seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    const ang = r() * Math.PI * 2;
    const rad = Math.sqrt(r()) * radiusArcmin;
    const x = round2(cx + Math.cos(ang) * rad);
    const y = round2(cy + Math.sin(ang) * rad * 0.85);
    const mag = round2(mMin + (r() ** 1.6) * (mMax - mMin));
    const bv = round2(r() < blueBias ? -0.2 + r() * 0.45 : 0.7 + r() * 0.8);
    out.push([x, y, mag, bv]);
  }
  return out;
}

export const TARGETS = [
  {
    id: 'moon',
    name: 'Луна',
    latin: 'Luna',
    kind: 'moon',
    typeLabel: 'естественный спутник',
    constellation: '—',
    ra: 3.6,
    dec: 20,
    angularSizeArcmin: 31,
    plateSpanDeg: 0.75,
    plateSize: 1536,
    panArcmin: 17,
    exposure: 1.55,
    emissionShare: 0,
    bright: true,
    minMag: 40,
    color: '#d7dbe2',
    hint: 'Хватит 40–120×. На большом увеличении поможет лунный фильтр.',
    description:
      'Ближайшее к нам небесное тело. В окуляр видны моря базальтовой лавы, кратеры с валами и светлые лучевые выбросы Тихо и Коперника. Луна так ярка, что на малом увеличении слепит — пригодится нейтральный фильтр.',
    stars: [],
  },
  {
    id: 'jupiter',
    name: 'Юпитер',
    latin: 'Jupiter',
    kind: 'planet',
    typeLabel: 'газовый гигант',
    constellation: 'Телец / Близнецы',
    ra: 5.2,
    dec: 22.5,
    angularSizeArcmin: 40 / 60,
    plateSpanDeg: 70 / 3600,
    plateSize: 1024,
    panArcmin: 9,
    exposure: 1.45,
    emissionShare: 0,
    bright: false,
    minMag: 80,
    color: '#e0b58a',
    hint: 'Нужно от 120×: полосы, Большое Красное Пятно и четыре спутника Галилея.',
    description:
      'Самый крупный газовый гигант: две тёмные экваториальные полосы, светлые зоны и овальное Большое Красное Пятно. Рядом в одну линию выстраиваются Ио, Европа, Ганимед и Каллисто — их открыл ещё Галилей.',
    stars: [
      [-1.55, 0.35, 5.0, 0.62], // Io
      [2.45, -0.45, 5.3, 0.5], // Europa
      [-4.6, 0.15, 4.6, 0.55], // Ganymede
      [6.4, 0.55, 5.7, 0.45], // Callisto
    ],
  },
  {
    id: 'saturn',
    name: 'Сатурн',
    latin: 'Saturnus',
    kind: 'planet',
    typeLabel: 'газовый гигант',
    constellation: 'Рыбы',
    ra: 0.9,
    dec: 7,
    angularSizeArcmin: 42 / 60,
    plateSpanDeg: 90 / 3600,
    plateSize: 1024,
    panArcmin: 4.5,
    exposure: 1.35,
    emissionShare: 0,
    bright: false,
    minMag: 80,
    color: '#e6d29a',
    hint: 'От 80× видны кольца и щель Кассини; рядом — Титан.',
    description:
      'Кольца из льда и пыли шириной в десятки тысяч километров, разделённые тёмной щелью Кассини. Планета слегка приплюснута, а в поле зрения рядом с ней виден оранжевый Титан — крупнейший спутник Сатурна.',
    stars: [
      [-2.6, 0.9, 8.4, 0.9], // Titan
      [1.2, -0.35, 9.7, 0.6], // Rhea
      ...fieldStars(7, 6, 6, 8.8, 11.8),
    ],
  },
  {
    id: 'mars',
    name: 'Марс',
    latin: 'Mars',
    kind: 'planet',
    typeLabel: 'планета земной группы',
    constellation: 'Близнецы',
    ra: 6.8,
    dec: 23.5,
    angularSizeArcmin: 15 / 60,
    plateSpanDeg: 48 / 3600,
    plateSize: 1024,
    panArcmin: 1.6,
    exposure: 1.2,
    emissionShare: 0,
    bright: false,
    minMag: 120,
    color: '#e2795a',
    hint: 'Маленький диск: нужен сиинг лучше 2″ и увеличение от 150×.',
    description:
      'Ржаво-красная пустыня с тёмными базальтовыми областями (Ситис Майор, Ацидалийское море) и белыми полярными шапками из углекислого льда. Диск Марса невелик, поэтому детали сильно зависят от сиинга и увеличения.',
    stars: fieldStars(11, 8, 3, 8.2, 11.8),
  },
  {
    id: 'venus',
    name: 'Венера',
    latin: 'Venus',
    kind: 'planet',
    typeLabel: 'планета земной группы',
    constellation: 'Водолей',
    ra: 21.5,
    dec: -6,
    angularSizeArcmin: 24 / 60,
    plateSpanDeg: 68 / 3600,
    plateSize: 1024,
    panArcmin: 2.5,
    exposure: 1.6,
    emissionShare: 0,
    bright: true,
    minMag: 60,
    color: '#f2e7c8',
    hint: 'Вечерняя звезда низко над горизонтом: ищите фазу серпа и не ставьте большое увеличение.',
    description:
      'Плотный слой облаков серной кислоты скрывает поверхность, зато фаза Венеры видна как у Луны: перед нижним соединением она превращается в тонкий серп. Планета настолько яркая, что на увеличении слепит и «кипит» от турбулентности.',
    stars: fieldStars(13, 6, 4, 8.2, 11.5),
  },
  {
    id: 'm42',
    name: 'Туманность Ориона',
    latin: 'M 42 · NGC 1976',
    kind: 'emission',
    typeLabel: 'эмиссионная туманность',
    constellation: 'Орион',
    ra: 5.588,
    dec: -5.39,
    angularSizeArcmin: 65,
    plateSpanDeg: 1.7,
    plateSize: 1024,
    panArcmin: 32,
    exposure: 1.15,
    emissionShare: 1,
    bright: false,
    minMag: 40,
    color: '#ff7a9a',
    hint: 'От 40× видно крылья газа; фильтр UHC или OIII усиливает контраст.',
    description:
      'Ближайший к нам звёздный роддом: розово-зелёное облако ионизированного водорода и кислорода с тёмным заливом Птичий клюв. В сердце — Трапеция Ориона, четыре молодые горячие звезды, освещающие газ.',
    stars: [
      [0.42, 1.22, 5.1, -0.2], // θ1 Ori C
      [0.3, 1.34, 6.3, -0.1], // A
      [0.1, 1.2, 7.9, -0.15], // B
      [0.56, 1.05, 6.7, -0.1], // D
      [0.2, 0.6, 8.2, 0.1],
      [-0.2, 1.8, 8.9, 0.0],
      [0.95, 1.6, 9.1, 0.05],
      [-1.6, 2.6, 7.1, 0.3],
      [2.8, 2.2, 8.0, 0.2],
      [3.6, -1.6, 8.6, 0.5],
      [-4.2, -1.2, 7.4, 0.4],
      [-3.2, 3.4, 8.8, 0.2],
      [1.8, -3.6, 9.2, 0.3],
      [-1.2, -3.2, 9.5, 0.1],
      ...fieldStars(42, 22, 48, 7.2, 11.8),
    ],
  },
  {
    id: 'm31',
    name: 'Туманность Андромеды',
    latin: 'M 31 · NGC 224',
    kind: 'galaxy',
    typeLabel: 'спиральная галактика',
    constellation: 'Андромеда',
    ra: 0.712,
    dec: 41.27,
    angularSizeArcmin: 178,
    plateSpanDeg: 3.8,
    plateSize: 1024,
    panArcmin: 95,
    exposure: 0.9,
    emissionShare: 0,
    bright: false,
    minMag: 25,
    color: '#9db7e8',
    hint: 'Нужно тёмное небо (Bortle до 4–5) и широкое поле от 25×: ищите большое овальное ядро.',
    description:
      'Ближайшая крупная спиральная галактика, видимая с ребра под углом. Яркое жёлтое ядро, пылевые полосы и слабое голубоватое гало; рядом — компактные спутники M 32 и M 110. Поверхностная яркость низкая, поэтому городская засветка убивает галактику первой.',
    stars: [
      [-31, 41, 7.2, 0.55], // ν And (approximately in the field)
      [42, -36, 8.1, 0.35],
      ...fieldStars(31, 16, 110, 8.2, 11.5),
    ],
  },
  {
    id: 'm45',
    name: 'Плеяды',
    latin: 'M 45 · Семь сестёр',
    kind: 'cluster',
    typeLabel: 'рассеянное скопление',
    constellation: 'Телец',
    ra: 3.79,
    dec: 24.1,
    angularSizeArcmin: 110,
    plateSpanDeg: 2.3,
    plateSize: 1024,
    panArcmin: 46,
    exposure: 1.0,
    emissionShare: 0,
    bright: false,
    minMag: 20,
    color: '#8fc2ff',
    hint: 'Широкое поле от 20×: горячие голубые звёзды и вуаль голубой пыли вокруг Меропы.',
    description:
      'Молодое скопление горячих голубых звёзд, возраст которого около 100 млн лет. Сквозь скопление случайно проходит пылевое облако, отражающее их свет — вокруг Меропы и других звёзд видна голубая вуаль.',
    stars: [
      [0, 0, 2.85, -0.09], // Alcyone
      [-14.0, 18.0, 3.62, -0.08], // Atlas
      [-15.0, 15.6, 5.05, -0.08], // Pleione
      [8.5, 13.0, 3.7, -0.05], // Electra
      [3.0, 11.0, 3.87, -0.07], // Maia
      [12.0, 6.0, 4.18, -0.06], // Merope
      [-6.0, 4.0, 4.3, -0.06], // Taygeta
      [-11.5, 6.5, 5.45, -0.07], // Celaeno
      [-4.2, 1.0, 5.76, -0.05], // Asterope 1
      [-3.6, 0.2, 6.43, -0.05], // Asterope 2
      [28, -9, 5.1, -0.04],
      [-30, -22, 5.4, -0.06],
      [22, 30, 5.8, -0.03],
      [-42, 12, 6.15, -0.05],
      [44, -26, 6.4, 0.02],
      [12, -34, 6.7, -0.02],
      [-20, -38, 6.9, 0.05],
      [52, 18, 7.1, 0.0],
      [-55, -8, 7.3, 0.04],
      [35, -48, 7.5, 0.02],
      [-8, 36, 7.6, -0.03],
      [70, -5, 7.9, 0.06],
      [-64, 30, 8.1, 0.1],
      ...clusterStars(45, 22, 0, 0, 62, 6.4, 10.8, 0.85),
    ],
  },
  {
    id: 'm81',
    name: 'Галактики Боде',
    latin: 'M 81 и M 82 · NGC 3031, 3034',
    kind: 'galaxy',
    typeLabel: 'пара галактик',
    constellation: 'Большая Медведица',
    ra: 9.926,
    dec: 69.07,
    angularSizeArcmin: 38,
    plateSpanDeg: 1.15,
    plateSize: 1024,
    panArcmin: 42,
    exposure: 0.85,
    emissionShare: 0,
    bright: false,
    minMag: 40,
    color: '#c8d4ef',
    hint: 'Тёмное небо и увеличение от 40×: спираль M 81 и сигара M 82 в одном поле.',
    description:
      'Красивая пара взаимодействующих галактик в созвездии Большой Медведицы. M 81 — почти лицом к нам с ярким ядром и закрученными рукавами; M 82 — ребром, с изломанным диском и красными выбросами водорода из областей звездообразования.',
    stars: [
      [0.4, 2.6, 8.4, 0.5], // nearby 24 UMa-like star
      ...fieldStars(81, 14, 50, 8.6, 12.0),
    ],
  },
  {
    id: 'mizar',
    name: 'Мицар и Алькор',
    latin: 'ζ UMa и 80 UMa',
    kind: 'doublestar',
    typeLabel: 'двойная звезда',
    constellation: 'Большая Медведица',
    ra: 13.4,
    dec: 54.92,
    angularSizeArcmin: 12.5,
    plateSpanDeg: 0.6,
    plateSize: 512,
    panArcmin: 16,
    exposure: 1.0,
    emissionShare: 0,
    bright: false,
    minMag: 80,
    color: '#e8efff',
    hint: 'Проверка разрешения: на 100×+ Мицар распадается на две звезды в 14″; Алькор виден рядом.',
    description:
      'Знаменитая пара в ручке ковша Большой Медведицы. Мицар сам состоит из двух звёзд с расстоянием всего 14,4″ — для их разделения нужно увеличение от 100× и приличный сиинг. Алькор сияет в 12′ от Мицара; в телескоп видны и более слабые компаньоны.',
    stars: [
      [-5.9, -1.0, 2.27, 0.05], // Mizar A
      [-5.78, -1.208, 3.95, 0.15], // Mizar B, 14.4″ away
      [5.9, 1.0, 3.99, 0.16], // Alcor
      [-6.15, -0.55, 7.6, 0.3], // Sidus Ludovicianum-like faint neighbour
      ...fieldStars(19, 10, 22, 7.4, 11.6),
    ],
  },
  {
    id: 'double_cluster',
    name: 'Двойное скопление',
    latin: 'χ и h Персея · NGC 884 и 869',
    kind: 'cluster',
    typeLabel: 'два рассеянных скопления',
    constellation: 'Персей',
    ra: 2.33,
    dec: 57.1,
    angularSizeArcmin: 60,
    plateSpanDeg: 1.9,
    plateSize: 1024,
    panArcmin: 48,
    exposure: 1.0,
    emissionShare: 0,
    bright: false,
    minMag: 20,
    color: '#b8ccff',
    hint: 'Широкое поле от 20×: сотни голубых звёзд двумя россыпями и пара оранжевых сверхгигантов.',
    description:
      'Два ярких рассеянных скопления рядом в созвездии Персея, физически связанные друг с другом. На широком поле они помещаются вместе: плотные россыпи молодых голубых звёзд с несколькими контрастными оранжевыми сверхгигантами.',
    stars: [
      ...clusterStars(869, 25, -15, 5, 11, 5.4, 11.2, 0.82),
      ...clusterStars(884, 25, 17, -5, 10, 5.2, 11.0, 0.8),
      [-15.4, 5.2, 6.6, 1.35], // red supergiant in h Per
      [-13.2, 6.4, 7.2, 1.5], // red supergiant in h Per
      [17.6, -4.4, 8.1, 1.55], // red supergiant in χ Per
      [15.8, -6.6, 8.3, 1.4],
      ...fieldStars(233, 6, 48, 7.0, 11.0),
    ],
  },
  {
    id: 'm1',
    name: 'Крабовидная туманность',
    latin: 'M 1 · NGC 1952',
    kind: 'emission',
    typeLabel: 'остаток сверхновой',
    constellation: 'Телец',
    ra: 5.575,
    dec: 22.01,
    angularSizeArcmin: 6,
    plateSpanDeg: 0.34,
    plateSize: 1024,
    panArcmin: 9,
    exposure: 1.1,
    emissionShare: 0.5,
    bright: false,
    minMag: 60,
    color: '#9fe3c8',
    hint: 'Небольшое овальное пятнышко 6′: нужно от 60× и тёмное небо, фильтр помогает слабо.',
    description:
      'Остаток взрыва сверхновой 1054 года, которую китайские и арабские астрономы видели днём. Внутри — пульсар, раскручивающий магнитные поля; видимая оболочка состоит из волокон ионизированного газа и релятивистского ветра.',
    stars: [
      [-2.6, 1.6, 7.3, 0.5],
      [2.2, -2.4, 8.6, 0.25],
      ...fieldStars(101, 12, 12, 8.0, 11.8),
    ],
  },
];

export const TARGET_BY_ID = Object.fromEntries(TARGETS.map((t) => [t.id, t]));

const STAR_STOPS = [
  [-0.3, [0.64, 0.74, 1.0]],
  [0.0, [0.83, 0.89, 1.0]],
  [0.3, [1.0, 0.97, 0.92]],
  [0.6, [1.0, 0.9, 0.74]],
  [1.0, [1.0, 0.78, 0.55]],
  [1.5, [1.0, 0.62, 0.4]],
  [2.0, [1.0, 0.48, 0.33]],
];

/** Approximate linear RGB for a B−V colour index (blue → white → orange → red). */
export function starColor(bv = 0.3) {
  const v = Math.max(-0.3, Math.min(2.0, Number.isFinite(bv) ? bv : 0.3));
  for (let i = 1; i < STAR_STOPS.length; i++) {
    if (v <= STAR_STOPS[i][0]) {
      const [b0, c0] = STAR_STOPS[i - 1];
      const [b1, c1] = STAR_STOPS[i];
      const t = (v - b0) / (b1 - b0);
      return c0.map((c, k) => c + (c1[k] - c) * t);
    }
  }
  return STAR_STOPS[STAR_STOPS.length - 1][1].slice();
}

export function targetById(id) {
  return TARGET_BY_ID[id] ?? TARGETS[0];
}

/** Angular size formatted for the UI, e.g. 31′ or 40″. */
export function targetSizeLabel(target) {
  if (target.kind === 'doublestar') return '12,5′';
  if (target.id === 'jupiter') return '40″';
  if (target.id === 'saturn') return '42″ с кольцами';
  if (target.id === 'mars') return '15″';
  if (target.id === 'venus') return '24″';
  return formatAngularSize(target.angularSizeArcmin);
}

export function targetRiseInfo(target, lstHours) {
  return { ra: target.ra, dec: target.dec, lst: lstHours, lat: OBSERVER_LAT_DEG };
}

export { formatAngleArcsec };
