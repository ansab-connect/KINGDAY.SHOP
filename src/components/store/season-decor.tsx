import { getActiveHeroTheme } from "@/features/marketing/hero-themes";
import { decorCardSelector, resolveDecor } from "@/features/marketing/hero-theme-config";
import { FestiveBurst } from "@/components/store/festive-burst";

/**
 * Whole-site festive decorations for the live theme (Admin → Season & Theme →
 * "Whole-site decorations"). Always on-brand (solid Christmas red + KING DAY gold, no gradients), drawn with
 * inline SVG + CSS only: no images, no client JS, so pages stay fast.
 * STANDARD / default theme renders nothing, unless it is set to the light "snowfall" pack. To add a festival (Onam, Eid, Diwali…): add its key
 * to DECORS in hero-theme-config.ts and a pack below with a `top` and a `bottom` part.
 *
 * top    → hanging foil baubles (red, gold, silver) on a gold swag + gentle gold snow
 * bottom → Christmas-red festive band above the footer (tree, Santa, gifts)
 * also   → red Add buttons with a Santa hat + spark burst on click, festive search bar
 */
export async function SeasonDecor({ slot }: { slot: "top" | "bottom" }) {
  const theme = await getActiveHeroTheme();
  const decor = resolveDecor(theme);
  if (decor === "christmas") return slot === "top" ? <ChristmasTop cards={decorCardSelector(theme.decor_cards)} /> : <ChristmasBottom />;
  if (decor === "snowfall") return slot === "top" ? <Snowfall /> : null;
  if (decor === "newyear") return slot === "top" ? <NewYearConfetti /> : null;
  return null;
}

// ---------------------------------------------------------------- Christmas (KING DAY royal)

const GOLD = "#d4af37";

/** Foil baubles on a tinsel swag: one 240px tile, repeated across the page under the header. */
const FOILS = {
  red: ["#ff8a8a", "#d90429", "#5c0010"],
  silver: ["#ffffff", "#c9ced6", "#5b6470"],
  gold: ["#fff3b0", GOLD, "#6b4f00"],
} as const;
const BALLS: [number, number, number, keyof typeof FOILS][] = [
  [40, 20, 10, "red"],
  [120, 8, 8, "gold"],
  [200, 20, 10, "silver"],
];
const BAUBLES = `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='58'><defs>${Object.entries(FOILS)
  .map(([k, [a, b, c]]) => `<radialGradient id='${k}' cx='.35' cy='.3' r='.75'><stop offset='0' stop-color='${a}'/><stop offset='.45' stop-color='${b}'/><stop offset='1' stop-color='${c}'/></radialGradient>`)
  .join("")}</defs>${BALLS.map(([x, len]) => `<line x1='${x}' y1='4' x2='${x}' y2='${len + 4}' stroke='${GOLD}' stroke-width='1'/>`).join("")}<path d='M0 2 Q60 12 120 2 T240 2' fill='none' stroke='${GOLD}' stroke-width='1.4'/>${BALLS.map(([x, len, r, f]) => {
  const cy = len + 7 + r;
  return `<rect x='${x - 3}' y='${len + 3}' width='6' height='5' rx='1' fill='url(#gold)'/><circle cx='${x}' cy='${cy}' r='${r}' fill='url(#${f})'/><path d='M${x - r + 1} ${cy + 1}q${r - 1} ${r * 0.45} ${2 * r - 2} 0' fill='none' stroke='#fff' stroke-opacity='.35' stroke-width='1.2'/><ellipse cx='${x - r * 0.38}' cy='${cy - r * 0.42}' rx='${r * 0.28}' ry='${r * 0.16}' fill='#fff' opacity='.85' transform='rotate(-35 ${x - r * 0.38} ${cy - r * 0.42})'/>`;
}).join("")}</svg>`;
/** Small Santa hat (red with a white brim and pompom). */
const HAT = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 32'><path d='M4 24Q8 4 26 4q8 1 10 12-6-3-9-1l-2 9Z' fill='#d90429'/><rect x='2' y='21' width='26' height='8' rx='4' fill='#fff'/><circle cx='35' cy='17' r='4.5' fill='#fff'/></svg>`;
const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

const XMAS_SPARKS = ["❄", "★", "✦"];

const FLAKES = Array.from({ length: 14 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  delay: -((i * 1.9) % 14),
  dur: 12 + ((i * 5) % 9),
  size: 8 + ((i * 7) % 9),
  drift: i % 2 ? 30 : -30,
}));

const XMAS_CSS = `
.kd-baubles{height:58px;background:${uri(BAUBLES)} repeat-x 50% 0/240px 58px;pointer-events:none;filter:drop-shadow(0 2px 2px #0002)}
@media (max-width:767px){.kd-baubles{height:44px;background-size:182px 44px}}
.kd-snow{position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:30;pointer-events:none;overflow:hidden}
.kd-snow i{position:absolute;top:-20px;color:${GOLD};opacity:.55;font-style:normal;line-height:1;animation:kd-fall linear infinite}
@keyframes kd-fall{to{transform:translate3d(var(--dx),105vh,0) rotate(180deg)}}
@media (max-width:767px){.kd-snow i:nth-child(odd){display:none}}
@media (prefers-reduced-motion:reduce){.kd-snow{display:none}}
.kd-xmas{position:relative;overflow:hidden;background:#c8102e;border-top:3px solid ${GOLD}}}
.kd-xmas::before{content:"";position:absolute;inset:0;opacity:.5;background-image:radial-gradient(${GOLD} 1px,transparent 1.5px),radial-gradient(#fff 1px,transparent 1.5px);background-size:46px 46px,70px 70px;background-position:0 0,23px 31px}
/* Add buttons: Christmas red with a little Santa hat */
button:has(> .lucide-shopping-bag)::before{content:"";position:absolute;top:-9px;right:-4px;width:20px;height:16px;background:${uri(HAT)} no-repeat center/contain;transform:rotate(18deg);pointer-events:none}
button:has(> .lucide-shopping-bag){position:relative;border-color:#d90429!important;color:#a4031f!important}
/* Search bar: red + gold festive ring and a Santa hat on its corner */
form[role=search] input[type=search]{border-color:#d90429!important;box-shadow:0 0 0 3px #d9042914,0 0 0 1px ${GOLD}55}
form[role=search]::before{content:"";position:absolute;z-index:1;top:-8px;left:6px;width:22px;height:17px;background:${uri(HAT)} no-repeat center/contain;transform:rotate(-20deg);pointer-events:none}
/* Footer scene in motion: tree twinkles, Santa waves, gifts bounce */
.kd-xmas .kd-tree{transform-origin:50% 100%;animation:kd-tree 3s ease-in-out infinite alternate}
.kd-xmas .kd-tree circle{animation:kd-blink 1.6s ease-in-out infinite alternate}
.kd-xmas .kd-tree circle:nth-child(odd){animation-delay:-.8s}
.kd-xmas .kd-santa{transform-origin:50% 100%;animation:kd-santa 2.6s ease-in-out infinite}
.kd-xmas .kd-gifts{animation:kd-bounce 1.8s ease-in-out infinite}
@keyframes kd-tree{from{transform:rotate(-1.5deg)}to{transform:rotate(1.5deg)}}
@keyframes kd-blink{from{opacity:.35}to{opacity:1}}
@keyframes kd-santa{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-4px) rotate(-2deg)}}
@keyframes kd-bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
/* Home "Special offers" panel turns Christmas red */
.kd-offers{background:#c8102e!important}
.kd-offers>div:first-child>div[aria-hidden]{display:none}
.kd-spark{position:fixed;z-index:70;pointer-events:none;font-size:14px;line-height:1;color:${GOLD};translate:-50% -50%;animation:kd-spark .85s ease-out forwards;text-shadow:0 0 4px #fff}
@keyframes kd-spark{0%{transform:translate(0,0) scale(.4);opacity:1}100%{transform:translate(var(--tx),var(--ty)) scale(1.1) rotate(160deg);opacity:0}}
`;

/** Festive product cards (scope chosen in admin): red-gold frame, a gift bow, red Add button with a Santa hat. */
const xmasCards = (sel: string | null) => {
  if (!sel) return "";
  const each = (suffix: string) => sel.split(",").map((x) => x + suffix).join(",");
  return `${sel}{border-color:#c8102e!important;box-shadow:0 0 0 1px #c8102e}
${each("::before")}{content:"🎄 Christmas Deal";position:absolute;z-index:5;top:0;left:50%;translate:-50% 0;white-space:nowrap;padding:3px 10px 4px;border-radius:0 0 10px 10px;background:#c8102e;color:#fff;font-size:10px;font-weight:700;letter-spacing:.02em;box-shadow:0 0 0 1px ${GOLD};pointer-events:none}
${each(' button[aria-label$=" to cart"]')}{background:#c8102e!important;color:#fff!important}
${each(' button[aria-label$=" to cart"]::before')}{content:"";position:absolute;top:-9px;right:-4px;width:20px;height:16px;background:${uri(HAT)} no-repeat center/contain;transform:rotate(18deg);pointer-events:none}`;
};

function ChristmasTop({ cards }: { cards: string | null }) {
  return (
    <>
      <style>{XMAS_CSS + xmasCards(cards)}</style>
      <div className="kd-baubles" aria-hidden="true" />
      <FestiveBurst glyphs={XMAS_SPARKS} />
      <div className="kd-snow" aria-hidden="true">
        {FLAKES.map((f, i) => (
          <i
            key={i}
            style={{ left: `${f.left}%`, fontSize: f.size, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`, ["--dx" as string]: `${f.drift}px` }}
          >
            ❄
          </i>
        ))}
      </div>
    </>
  );
}

function ChristmasBottom() {
  return (
    <section className="kd-xmas mt-10" aria-label="Merry Christmas from KING DAY">
      <div className="relative mx-auto flex max-w-6xl items-end justify-between gap-2 px-3 pt-6 sm:gap-6 sm:px-6 sm:pt-8">
        <Tree className="kd-tree h-24 w-auto shrink-0 sm:h-40" />
        <div className="mb-5 flex min-w-0 flex-1 flex-col items-center gap-1.5 text-center sm:mb-8 sm:gap-2">
          <p className="text-[10px] font-semibold tracking-[0.3em] text-[#d4af37] uppercase sm:text-xs">KING DAY wishes you</p>
          <p className="font-heading text-xl leading-tight font-bold text-white sm:text-4xl">
            Merry <span className="text-[#d4af37]">Christmas</span>
          </p>
          <p className="hidden text-sm text-white/70 sm:block">Royal gifts they will never forget.</p>
          <Gifts className="kd-gifts mt-1 h-8 w-auto sm:h-12" />
        </div>
        <Santa className="kd-santa h-24 w-auto shrink-0 sm:h-40" />
      </div>
    </section>
  );
}

function Tree({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 130" className={className} aria-hidden="true">
      <rect x="44" y="110" width="12" height="16" rx="2" fill="#7a4a2c" />
      <path d="M50 16 14 62h17L9 92h22L5 114h90L69 92h22L69 62h17Z" fill="#14532d" stroke={GOLD} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M50 16 32 62h9L26 92h11l-10 22h23Z" fill="#1f7a3f" opacity=".6" />
      <path d="M24 82q26 12 52-4M14 104q36 12 72-8" fill="none" stroke={GOLD} strokeWidth="2" strokeLinecap="round" />
      {[
        [40, 52, GOLD], [60, 58, "#fff"], [32, 76, "#fff"], [66, 80, GOLD], [50, 70, "#c084fc"],
        [22, 102, GOLD], [44, 100, "#c084fc"], [74, 100, "#fff"],
      ].map(([x, y, c], i) => (
        <circle key={i} cx={x} cy={y} r="3.6" fill={c as string} />
      ))}
      <path d="m50 2 3.5 7.2 7.9 1.1-5.7 5.6 1.3 7.8L50 20l-7 3.7 1.3-7.8-5.7-5.6 7.9-1.1Z" fill={GOLD} stroke="#fff3" />
    </svg>
  );
}

function Santa({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 130" className={className} aria-hidden="true">
      {/* royal gift sack */}
      <path d="M70 70q22 4 24 30t-14 26H66q-8-20 4-56Z" fill="#6d28d9" stroke={GOLD} strokeWidth="1.5" />
      <path d="M70 72q8-6 14 0" fill="none" stroke={GOLD} strokeWidth="3" />
      {/* body */}
      <path d="M22 126q-4-42 28-50 32 8 28 50Z" fill="#c1121f" stroke="#fff" strokeWidth="1.5" />
      <rect x="22" y="104" width="56" height="9" fill="#1a0f2e" />
      <rect x="44" y="102" width="12" height="13" rx="2" fill="none" stroke={GOLD} strokeWidth="2.5" />
      <path d="M50 78v48" stroke="#fff" strokeWidth="6" />
      {/* waving arm */}
      <path d="M26 88 12 64" stroke="#c1121f" strokeWidth="11" strokeLinecap="round" />
      <circle cx="11" cy="60" r="6.5" fill="#1a0f2e" />
      <path d="M17 72 7 77" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      {/* face + beard */}
      <circle cx="50" cy="46" r="16" fill="#f6d3b3" />
      <path d="M32 46q-2 30 18 34 20-4 18-34-4 10-18 10T32 46Z" fill="#fff" />
      <path d="M42 56q8-5 16 0-8 4-16 0Z" fill="#eee" />
      <circle cx="44" cy="43" r="2" fill="#1a0f2e" />
      <circle cx="56" cy="43" r="2" fill="#1a0f2e" />
      <circle cx="40" cy="49" r="3" fill="#f4978e" opacity=".7" />
      <circle cx="60" cy="49" r="3" fill="#f4978e" opacity=".7" />
      <circle cx="50" cy="49" r="3" fill="#e8a07a" />
      {/* hat with a gold crown band (KING DAY) */}
      <path d="M33 34q6-26 30-24 14 2 20 18-10-6-14-4l-2 12Z" fill="#c1121f" stroke="#fff" strokeWidth="1.5" />
      <rect x="31" y="30" width="38" height="9" rx="4.5" fill="#fff" />
      <path d="m40 30 3-5 4 4 3-6 3 6 4-4 3 5Z" fill={GOLD} />
      <circle cx="84" cy="29" r="6" fill="#fff" />
    </svg>
  );
}

function Gifts({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 50" className={className} aria-hidden="true">
      {[
        [4, 16, 30, 34, "#6d28d9"],
        [38, 6, 40, 44, "#f8f5ff"],
        [84, 20, 30, 30, "#c1121f"],
      ].map(([x, y, w, h, c], i) => (
        <g key={i}>
          <rect x={x} y={y} width={w} height={h} rx="2" fill={c as string} />
          <rect x={(x as number) + (w as number) / 2 - 2.5} y={y} width="5" height={h} fill={GOLD} />
          <rect x={x} y={(y as number) + (h as number) / 3} width={w} height="4" fill={GOLD} />
          <path d={`M${(x as number) + (w as number) / 2} ${y}q-8-8-10 0q2 3 10 0q8-8 10 0q-2 3-10 0`} fill={GOLD} />
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Snowfall (light: keeps the normal look)

/** A small wrapped gift (red box, gold ribbon and bow) drawn as SVG, so it looks the same everywhere. */
const GIFT = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><path d='M16 9c-3-6-9-5-8-1 1 2 5 2 8 1Zm0 0c3-6 9-5 8-1-1 2-5 2-8 1Z' fill='#d4af37'/><rect x='4' y='9' width='24' height='7' rx='1.5' fill='#e0182f'/><rect x='6' y='16' width='20' height='13' rx='1.5' fill='#c8102e'/><rect x='14' y='9' width='4' height='20' fill='#d4af37'/><rect x='4' y='9' width='24' height='7' rx='1.5' fill='#fff' opacity='.12'/></svg>`;

/** Snowflakes (soft blue-white with a thin outline, so they show on white pages) and a few gifts. */
const FALL = Array.from({ length: 22 }, (_, i) => {
  const dur = 14 + ((i * 7) % 10);
  // Golden-ratio phases spread the flakes over the whole height, so they never fall in a row.
  return { dur, delay: -(((i * 0.618) % 1) * dur), left: (i * 41 + 7) % 100,
  size: i % 5 === 2 ? 22 + (i % 3) * 4 : 9 + ((i * 5) % 8),
  drift: i % 2 ? 40 : -40,
  gift: i % 5 === 2 };
});

const SNOWFALL_CSS = `
.kd-fall{position:fixed;inset:0;z-index:30;pointer-events:none;overflow:hidden}
.kd-fall i{position:absolute;top:-40px;font-style:normal;line-height:1;animation:kd-drop linear infinite;will-change:transform}
.kd-fall .f{color:#cfe3ff;opacity:.9;text-shadow:0 0 1px #6b8fc4,0 0 6px #ffffff}
.kd-fall .g{background:${uri(GIFT)} no-repeat center/contain;opacity:.85;filter:drop-shadow(0 2px 3px #0003)}
@keyframes kd-drop{to{transform:translate3d(var(--dx),110vh,0) rotate(var(--r))}}
@media (max-width:767px){.kd-fall i:nth-child(3n){display:none}}
/* Reduce motion: nothing falls; a still sprinkle stays along the top of the screen instead. */
@media (prefers-reduced-motion:reduce){.kd-fall i{animation:none!important;top:var(--y);left:var(--x)!important;transform:rotate(var(--r0))}}
`;

function Snowfall() {
  return (
    <>
      <style>{SNOWFALL_CSS}</style>
      <div className="kd-fall" aria-hidden="true">
        {FALL.map((f, i) => (
          <i
            key={i}
            className={f.gift ? "g" : "f"}
            style={{
              left: `${f.left}%`,
              animationDuration: `${f.gift ? f.dur + 6 : f.dur}s`,
              animationDelay: `${f.delay}s`,
              ["--dx" as string]: `${f.drift}px`,
              ["--r" as string]: f.gift ? `${f.drift > 0 ? 200 : -200}deg` : "180deg",
              ...still(i),
              ...(f.gift ? { width: f.size, height: f.size } : { fontSize: f.size }),
            }}
          >
            {f.gift ? null : "❄"}
          </i>
        ))}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- New Year (light: keeps the normal look)

/** Gold, royal purple and red confetti strips with a few gold stars, falling and turning. */
const CONFETTI_COLOURS = [GOLD, "#4b0082", "#c8102e", GOLD, "#7b3fb5", "#f5cf6a"];
const CONFETTI = Array.from({ length: 26 }, (_, i) => {
  const dur = 11 + ((i * 7) % 9);
  return {
    dur,
    delay: -(((i * 0.618) % 1) * dur),
    left: (i * 37 + 5) % 100,
    star: i % 6 === 3,
    size: i % 6 === 3 ? 12 + (i % 3) * 3 : 6 + (i % 3) * 2,
    colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
    drift: i % 2 ? 50 : -50,
  };
});

const CONFETTI_CSS = `
.kd-confetti{position:fixed;inset:0;z-index:30;pointer-events:none;overflow:hidden}
.kd-confetti i{position:absolute;top:-30px;font-style:normal;line-height:1;animation:kd-confetti linear infinite;will-change:transform}
.kd-confetti .c{border-radius:1px;opacity:.85}
.kd-confetti .s{color:${GOLD};opacity:.9;text-shadow:0 0 6px #fff3b0}
@keyframes kd-confetti{0%{transform:translate3d(0,0,0) rotateZ(0) rotateY(0)}100%{transform:translate3d(var(--dx),110vh,0) rotateZ(540deg) rotateY(720deg)}}
@media (max-width:767px){.kd-confetti i:nth-child(3n){display:none}}
/* Reduce motion: nothing falls; a still sprinkle stays along the top of the screen instead. */
@media (prefers-reduced-motion:reduce){.kd-confetti i{animation:none!important;top:var(--y);left:var(--x)!important;transform:rotate(var(--r0))}}
`;

function NewYearConfetti() {
  return (
    <>
      <style>{CONFETTI_CSS}</style>
      <div className="kd-confetti" aria-hidden="true">
        {CONFETTI.map((c, i) => (
          <i
            key={i}
            className={c.star ? "s" : "c"}
            style={{
              left: `${c.left}%`,
              animationDuration: `${c.dur}s`,
              animationDelay: `${c.delay}s`,
              ["--dx" as string]: `${c.drift}px`,
              ...still(i),
              ...(c.star ? { fontSize: c.size } : { width: c.size, height: c.size * 1.8, background: c.colour }),
            }}
          >
            {c.star ? "✦" : null}
          </i>
        ))}
      </div>
    </>
  );
}

/** Still position for "reduce motion": down the left and right edges (clear of the header), each turned a little. */
function still(i: number) {
  const along = (i * 0.618) % 1;
  return {
    ["--y" as string]: `${24 + along * 70}vh`,
    ["--x" as string]: i % 2 ? `calc(100% - ${10 + ((i * 13) % 50)}px)` : `${4 + ((i * 17) % 50)}px`,
    ["--r0" as string]: `${((i * 47) % 90) - 45}deg`,
  };
}
