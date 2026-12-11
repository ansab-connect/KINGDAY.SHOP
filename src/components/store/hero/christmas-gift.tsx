/**
 * Christmas hero moment beside King & Mia: a red gift drops in, bounces, the lid pops and
 * gold stars fly out, then it repeats. Pure SVG + CSS (no JS).
 */
const STARS = [
  [-34, -46],
  [-12, -64],
  [14, -60],
  [36, -42],
  [0, -78],
];

const CSS = `
.kd-gift{position:absolute;z-index:20;bottom:6%;left:50%;width:clamp(40px,9%,64px);translate:-50% 0;pointer-events:none;animation:kd-gift-drop 6.5s cubic-bezier(.3,.7,.4,1) infinite}
.kd-gift svg{display:block;width:100%;height:auto;overflow:visible;filter:drop-shadow(0 6px 6px #0005)}
.kd-gift .lid{transform-box:fill-box;transform-origin:0% 100%;animation:kd-gift-lid 6.5s ease-out infinite}
.kd-gift .star{position:absolute;left:50%;top:10%;font-size:14px;line-height:1;color:#ffd166;text-shadow:0 0 6px #fff8;opacity:0;animation:kd-gift-star 6.5s ease-out infinite}
@keyframes kd-gift-drop{0%{transform:translateY(-320%);opacity:0}6%{opacity:1}24%{transform:translateY(0)}29%{transform:translateY(-14%)}34%{transform:translateY(0)}88%{opacity:1;transform:translateY(0)}100%{opacity:0;transform:translateY(0)}}
@keyframes kd-gift-lid{0%,40%{transform:none}50%,100%{transform:translateY(-38%) rotate(-24deg)}}
@keyframes kd-gift-star{0%,44%{opacity:0;transform:translate(-50%,0) scale(.3)}52%{opacity:1}80%{opacity:0;transform:translate(calc(-50% + var(--tx)),var(--ty)) scale(1.1) rotate(120deg)}100%{opacity:0}}
`;

export function ChristmasGift() {
  return (
    <div className="kd-gift" aria-hidden="true">
      <style>{CSS}</style>
      {STARS.map(([tx, ty], i) => (
        <span key={i} className="star" style={{ ["--tx" as string]: `${tx}px`, ["--ty" as string]: `${ty}px`, animationDelay: `${i * 0.06}s` }}>
          {i % 2 ? "✦" : "★"}
        </span>
      ))}
      <svg viewBox="0 0 64 60">
        <rect x="6" y="24" width="52" height="34" rx="3" fill="#c8102e" />
        <rect x="29" y="24" width="6" height="34" fill="#d4af37" />
        <g className="lid">
          <rect x="2" y="14" width="60" height="11" rx="2.5" fill="#a50d26" />
          <rect x="29" y="14" width="6" height="11" fill="#d4af37" />
          <path d="M32 14C22 0 10 4 14 11s18 3 18 3Zm0 0c10-14 22-10 18-3s-18 3-18 3Z" fill="#d4af37" stroke="#a8841c" strokeWidth=".8" />
        </g>
      </svg>
    </div>
  );
}
