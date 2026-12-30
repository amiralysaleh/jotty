import type { CSSProperties, ReactNode } from "react";

/**
 * outline مینیمال و لطیف مسکات «brain» (همان شکل SVG دقیق open-bot-avatar که مسکات Jotty است)
 * که به‌صورت پس‌زمینهٔ تزئینی روی کارت‌های یادداشت، با حالت‌های چهره، زاویه، مقیاس، قرینه و
 * جایگاه (گوشه/لبه) متنوع و رندوم در هر بار باز شدن اپ، از لبه‌های کارت سرک می‌کشد.
 *
 * نکته: انتخاب‌ها با hash پایدار از (seed جلسه + id یادداشت) ساخته می‌شوند تا هنگام تعامل‌های
 * داخلی (تیک چک‌لیست، جست‌وجو، فیلتر، منو) کارت‌ها نپرند؛ فقط با reload / mount دوبارهٔ صفحه
 * seed تازه می‌شود و ترکیب‌ها عوض می‌شوند.
 */

/** مسیر دقیق بدنهٔ brain از open-bot-avatar (material=flat) — همان مسیر Mascot.tsx */
export const BRAIN_BODY_PATH =
  "M14 50C10 42 14 32 22 30C24 21 34 17 41 21C46 15 56 15 61 20C68 16 78 20 79 28C87 30 91 39 88 47C92 54 89 64 81 66C80 71 76 74 71 73C67 75 64 74 62 72C61 74 61 76 61.5 78C62 81 59 82.5 57 81.5C55.5 80.5 55 78 54 76C53 74 50 72.5 47 72.5C42 74 38 72 36 70C30 73 20 71 18 64C12 62 10 56 14 50Z";

/** مرکز چشم‌های brain طبق تعریف open-bot-avatar: x=50, y=45, spacing=17 */
const EYE_L = 41.5;
const EYE_R = 58.5;
const EYE_Y = 45;

/* ---------------- ۱۴ حالت چهرهٔ خطی مینیمال داخل outline ---------------- */

export const EXPRESSION_NAMES = [
  "happy",
  "peek-left",
  "peek-right",
  "wink",
  "sleepy",
  "surprised",
  "shy",
  "thinking",
  "grin",
  "focused",
  "sparkle",
  "cool",
  "heart",
  "curious",
] as const;
export type ExpressionName = (typeof EXPRESSION_NAMES)[number];

const star4 = (cx: number, cy: number) =>
  `M${cx} ${cy - 5}C${cx + 0.5} ${cy - 1.6} ${cx + 1.6} ${cy - 0.5} ${cx + 5} ${cy}C${cx + 1.6} ${cy + 0.5} ${cx + 0.5} ${cy + 1.6} ${cx} ${cy + 5}C${cx - 0.5} ${cy + 1.6} ${cx - 1.6} ${cy + 0.5} ${cx - 5} ${cy}C${cx - 1.6} ${cy - 0.5} ${cx - 0.5} ${cy - 1.6} ${cx} ${cy - 5}Z`;

const heart = (cx: number, cy: number) =>
  `M${cx} ${cy + 3}C${cx - 2} ${cy + 0.6} ${cx - 4.8} ${cy - 0.6} ${cx - 4.8} ${cy - 2.8}C${cx - 4.8} ${cy - 4.7} ${cx - 3.4} ${cy - 5.7} ${cx - 1.9} ${cy - 5.7}C${cx - 0.9} ${cy - 5.7} ${cx - 0.3} ${cy - 5.1} ${cx} ${cy - 4.4}C${cx + 0.3} ${cy - 5.1} ${cx + 0.9} ${cy - 5.7} ${cx + 1.9} ${cy - 5.7}C${cx + 3.4} ${cy - 5.7} ${cx + 4.8} ${cy - 4.7} ${cx + 4.8} ${cy - 2.8}C${cx + 4.8} ${cy - 0.6} ${cx + 2} ${cy + 0.6} ${cx} ${cy + 3}Z`;

const EXPRESSIONS: Record<ExpressionName, ReactNode> = {
  /* ۱) شاد/لبخند — چشم‌های کمانی ^ ^ + لبخند */
  happy: (
    <>
      <path d="M37 46.5Q41.5 40.5 46 46.5" vectorEffect="non-scaling-stroke" />
      <path d="M54 46.5Q58.5 40.5 63 46.5" vectorEffect="non-scaling-stroke" />
      <path d="M44 55.5Q50 62 56 55.5" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۲) کنجکاو/نگاه به چپ */
  "peek-left": (
    <>
      <circle cx="38.3" cy="45" r="3.1" vectorEffect="non-scaling-stroke" />
      <circle cx="55.3" cy="45" r="3.1" vectorEffect="non-scaling-stroke" />
      <path d="M47.5 58Q50 59.4 52.8 57.4" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۳) کنجکاو/نگاه به راست */
  "peek-right": (
    <>
      <circle cx="44.7" cy="45" r="3.1" vectorEffect="non-scaling-stroke" />
      <circle cx="61.7" cy="45" r="3.1" vectorEffect="non-scaling-stroke" />
      <path d="M47.2 57.4Q50 59.4 52.5 58" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۴) چشمک — یک چشم باز، یکی کمانی */
  wink: (
    <>
      <circle cx={EYE_L} cy={EYE_Y} r="3.1" vectorEffect="non-scaling-stroke" />
      <path d="M54.5 46Q58.5 41 62.5 46" vectorEffect="non-scaling-stroke" />
      <path d="M44.5 56Q50 61.5 55.5 56" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۵) خواب‌آلود/آرام — خط‌های خمیدهٔ پایین + z کوچک */
  sleepy: (
    <>
      <path d="M37.5 45.5Q41.5 49 45.5 45.5" vectorEffect="non-scaling-stroke" />
      <path d="M54.5 45.5Q58.5 49 62.5 45.5" vectorEffect="non-scaling-stroke" />
      <path d="M46.5 58.5H53.5" vectorEffect="non-scaling-stroke" />
      <path d="M67.5 29.5H72L67.5 34H72" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۶) متعجب — چشم‌های گرد باز + دهان o */
  surprised: (
    <>
      <circle cx={EYE_L} cy={EYE_Y} r="3.6" vectorEffect="non-scaling-stroke" />
      <circle cx={EYE_R} cy={EYE_Y} r="3.6" vectorEffect="non-scaling-stroke" />
      <circle cx="50" cy="58" r="2.2" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۷) خجالتی/کیوت — چشم‌های نزدیک‌تر + خطوط گونه */
  shy: (
    <>
      <circle cx="45" cy="46" r="2.3" vectorEffect="non-scaling-stroke" />
      <circle cx="55" cy="46" r="2.3" vectorEffect="non-scaling-stroke" />
      <path d="M47.5 57.5Q50 60 52.5 57.5" vectorEffect="non-scaling-stroke" />
      <path d="M35.5 53l3.5-1.8" vectorEffect="non-scaling-stroke" />
      <path d="M37 56l3.5-1.8" vectorEffect="non-scaling-stroke" />
      <path d="M64.5 53l-3.5-1.8" vectorEffect="non-scaling-stroke" />
      <path d="M63 56l-3.5-1.8" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۸) متفکر — یک چشم کمی بالاتر + سه نقطهٔ ... */
  thinking: (
    <>
      <circle cx={EYE_L} cy="44" r="2.7" vectorEffect="non-scaling-stroke" />
      <circle cx={EYE_R} cy="46" r="2.5" vectorEffect="non-scaling-stroke" />
      <path d="M46.5 58.5q2 1.5 4 0.3" vectorEffect="non-scaling-stroke" />
      <circle cx="65.5" cy="33" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="69" cy="32.4" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="72.5" cy="31.8" r="0.8" fill="currentColor" stroke="none" />
    </>
  ),
  /* ۹) خندان/پرذوق — چشم‌های درشت + دهان باز */
  grin: (
    <>
      <circle cx={EYE_L} cy="44.5" r="3.2" vectorEffect="non-scaling-stroke" />
      <circle cx={EYE_R} cy="44.5" r="3.2" vectorEffect="non-scaling-stroke" />
      <path d="M43 54.5Q50 64.5 57 54.5Z" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۱۰) جدی/متمرکز — ابروهای کج + نگاه مستقیم */
  focused: (
    <>
      <path d="M36.8 38.8L45 41.2" vectorEffect="non-scaling-stroke" />
      <path d="M63.2 38.8L55 41.2" vectorEffect="non-scaling-stroke" />
      <circle cx={EYE_L} cy="45.5" r="2.7" vectorEffect="non-scaling-stroke" />
      <circle cx={EYE_R} cy="45.5" r="2.7" vectorEffect="non-scaling-stroke" />
      <path d="M46.5 58.5H53.5" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۱۱) ستاره‌چشم/ذوق‌زده — چشم‌های ستاره‌ای چهارپر */
  sparkle: (
    <>
      <path d={star4(EYE_L, EYE_Y)} vectorEffect="non-scaling-stroke" />
      <path d={star4(EYE_R, EYE_Y)} vectorEffect="non-scaling-stroke" />
      <path d="M46 57.5Q50 61.5 54 57.5" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۱۲) خنک/عینک خطی — عینک آفتابی مینیمال */
  cool: (
    <>
      <circle cx={EYE_L} cy={EYE_Y} r="4.1" vectorEffect="non-scaling-stroke" />
      <circle cx={EYE_R} cy={EYE_Y} r="4.1" vectorEffect="non-scaling-stroke" />
      <path d="M45.6 44.2H54.4" vectorEffect="non-scaling-stroke" />
      <path d="M37.4 44L33.6 42.6" vectorEffect="non-scaling-stroke" />
      <path d="M62.6 44L66.4 42.6" vectorEffect="non-scaling-stroke" />
      <path d="M46 58.5Q51 60.5 55.5 57" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۱۳) عاشقانه — چشم‌های قلبی */
  heart: (
    <>
      <path d={heart(EYE_L, 44)} vectorEffect="non-scaling-stroke" />
      <path d={heart(EYE_R, 44)} vectorEffect="non-scaling-stroke" />
      <path d="M45.5 56.5Q50 61 54.5 56.5" vectorEffect="non-scaling-stroke" />
    </>
  ),
  /* ۱۴) کنجکاو با ابروی بالا */
  curious: (
    <>
      <circle cx={EYE_L} cy="45.5" r="2.6" vectorEffect="non-scaling-stroke" />
      <circle cx={EYE_R} cy="43.5" r="3.3" vectorEffect="non-scaling-stroke" />
      <path d="M54 36.8Q58.5 34.8 63 37" vectorEffect="non-scaling-stroke" />
      <path d="M47.5 58Q50.5 60.5 53 57.5" vectorEffect="non-scaling-stroke" />
    </>
  ),
};

/* ---------------- ۸ الگوی جایگاه: سرک کشیدن از گوشه‌ها و لبه‌های کارت ---------------- */

export const PLACEMENT_NAMES = [
  "bottom-left",
  "bottom-right",
  "top-left",
  "top-right",
  "mid-left",
  "mid-right",
  "bottom-center",
  "top-center",
] as const;
export type PlacementName = (typeof PLACEMENT_NAMES)[number];

interface PlacementDef {
  style: CSSProperties;
  size: number;
  scale: [number, number];
  /** بیشینهٔ چرخش نرم حول زاویهٔ پایه (± درجه) */
  tilt: number;
  /** شانس وارونه بودن (برای گوشه‌های بالا) */
  upsideDownChance: number;
  translate?: string;
}

const PLACEMENTS: Record<PlacementName, PlacementDef> = {
  "bottom-left": {
    style: { left: "-40px", bottom: "-46px" },
    size: 196,
    scale: [0.85, 1.15],
    tilt: 28,
    upsideDownChance: 0,
  },
  "bottom-right": {
    style: { right: "-40px", bottom: "-46px" },
    size: 196,
    scale: [0.85, 1.15],
    tilt: 28,
    upsideDownChance: 0,
  },
  "top-left": {
    style: { left: "-38px", top: "-52px" },
    size: 196,
    scale: [0.85, 1.15],
    tilt: 24,
    upsideDownChance: 0.65,
  },
  "top-right": {
    style: { right: "-38px", top: "-52px" },
    size: 196,
    scale: [0.85, 1.15],
    tilt: 24,
    upsideDownChance: 0.65,
  },
  "mid-left": {
    style: { left: "-72px", top: "50%" },
    translate: "translateY(-50%)",
    size: 204,
    scale: [1.15, 1.35],
    tilt: 14,
    upsideDownChance: 0,
  },
  "mid-right": {
    style: { right: "-72px", top: "50%" },
    translate: "translateY(-50%)",
    size: 204,
    scale: [1.15, 1.35],
    tilt: 14,
    upsideDownChance: 0,
  },
  "bottom-center": {
    style: { left: "50%", bottom: "-58px" },
    translate: "translateX(-50%)",
    size: 190,
    scale: [0.9, 1.15],
    tilt: 20,
    upsideDownChance: 0,
  },
  "top-center": {
    style: { left: "50%", top: "-62px" },
    translate: "translateX(-50%)",
    size: 190,
    scale: [0.9, 1.15],
    tilt: 20,
    upsideDownChance: 0.35,
  },
};

/* ---------------- رندوم‌سازی پایدار در هر جلسه ---------------- */

export interface CardLook {
  placement: PlacementName;
  expression: ExpressionName;
  rotation: number;
  scale: number;
  flipX: boolean;
  upsideDown: boolean;
  opacity: number;
}

/** هش ۳۲ بیتی سریع و قطعی از (seed, id, attempt) */
function hash32(seed: number, str: string, salt = 0): number {
  let h = (seed ^ 0x9e3779b9 ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 15;
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** mulberry32 — مولد شبه‌تصادفی یکنواخت در [0,1) */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** یک seed تصادفی جلسه (با crypto؛ fallback به Math.random/زمان) */
export function newSessionSeed(): number {
  try {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] >>> 0;
  } catch {
    return ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
  }
}

/** یک ترکیب کامل (چهره × جایگاه × چرخش × مقیاس × قرینه × شفافیت) برای یک یادداشت */
export function makeLook(seed: number, id: string, attempt = 0): CardLook {
  const r = rng(hash32(seed, id, attempt));
  const expression = EXPRESSION_NAMES[Math.floor(r() * EXPRESSION_NAMES.length)];
  const placement = PLACEMENT_NAMES[Math.floor(r() * PLACEMENT_NAMES.length)];
  const def = PLACEMENTS[placement];
  const scale = def.scale[0] + r() * (def.scale[1] - def.scale[0]);
  const upsideDown = r() < def.upsideDownChance;
  const flipX = r() < 0.5;
  const jitter = (r() * 2 - 1) * (upsideDown ? def.tilt * 0.6 : def.tilt);
  const rotation = (upsideDown ? 180 : 0) + jitter;
  const opacity = 0.11 + r() * 0.05;
  return { placement, expression, rotation, scale, flipX, upsideDown, opacity };
}

/**
 * نقشهٔ نهایی nid → CardLook برای یک جلسه.
 * ترتیب ورودی پایدار است؛ اگر دو کارت همسایه هم‌چهره یا هم‌جایگاه شوند، کارت دوم با
 * salt بعدی دوباره hش می‌شود تا تکرار پشت‌سرهم پیش نیاید.
 */
export function makeLooks(seed: number, orderedIds: string[]): Map<string, CardLook> {
  const map = new Map<string, CardLook>();
  let prevPlacement: PlacementName | null = null;
  let prevExpression: ExpressionName | null = null;
  for (const id of orderedIds) {
    let look = makeLook(seed, id, 0);
    for (let attempt = 1; attempt < 10; attempt++) {
      if (look.placement !== prevPlacement && look.expression !== prevExpression) break;
      look = makeLook(seed, id, attempt);
    }
    map.set(id, look);
    prevPlacement = look.placement;
    prevExpression = look.expression;
  }
  return map;
}

/* ---------------- کامپوننت رندر outline ---------------- */

export function MascotPeek({ look, className = "" }: { look: CardLook; className?: string }) {
  const def = PLACEMENTS[look.placement];
  const flip = look.flipX ? -1 : 1;
  const transform = `${def.translate ? def.translate + " " : ""}rotate(${look.rotation.toFixed(1)}deg) scale(${(
    look.scale * flip
  ).toFixed(2)}, ${look.scale.toFixed(2)})`;
  return (
    <div
      aria-hidden="true"
      data-mascot-peek={look.placement}
      data-expression={look.expression}
      data-upside-down={look.upsideDown ? "true" : "false"}
      data-flip-x={look.flipX ? "true" : "false"}
      className={`pointer-events-none absolute z-0 select-none ${className}`}
      style={{
        ...def.style,
        width: def.size,
        height: def.size,
        transform,
        transformOrigin: "center",
        opacity: look.opacity,
        color: "currentColor",
      }}
    >
      <svg
        viewBox="0 0 100 100"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-full w-full overflow-visible"
        data-brain-outline="true"
      >
        <path d={BRAIN_BODY_PATH} vectorEffect="non-scaling-stroke" data-brain-body="true" />
        <g data-brain-face={look.expression}>{EXPRESSIONS[look.expression]}</g>
      </svg>
    </div>
  );
}
