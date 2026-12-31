// Every coin gets a rat of its own, drawn from the bytes of its address. The same address always gives the same rat.
/** The color behind this rat. It has no violet. */
export const hueOf = bytes => { const h = bytes[0] * 285 / 256; return Math.round(h > 235 ? h + 75 : h) };
export function rat(bytes, size = 64, bare = false) {
  const b = i => bytes[i % 32], pick = (i, list) => list[b(i) % list.length], hue = hueOf(bytes), back = `hsl(${hue} 72% 84%)`, deep = `hsl(${hue} 55% 38%)`;
  const [fur, dark, belly] = pick(1, [["#9aa0ab", "#6f7682", "#d9dce2"], ["#c79a6b", "#97693c", "#f0dcc2"], ["#5b606b", "#3b3f48", "#a9aeb8"], ["#f1eee8", "#c9c3b8", "#ffffff"], ["#b56f4a", "#824a2c", "#eec6ab"], ["#8d8fb8", "#62648f", "#d5d6ec"]]);
  const eyes = pick(2, [
    `<circle cx="39" cy="53" r="4.6" fill="#1a1c22"/><circle cx="61" cy="53" r="4.6" fill="#1a1c22"/><circle cx="40.6" cy="51.3" r="1.6" fill="#fff"/><circle cx="62.6" cy="51.3" r="1.6" fill="#fff"/>`,
    `<path d="M34 54q5-6 10 0M56 54q5-6 10 0" fill="none" stroke="#1a1c22" stroke-width="3.2" stroke-linecap="round"/>`,
    `<rect x="29" y="46" width="19" height="13" rx="5" fill="#1a1c22"/><rect x="52" y="46" width="19" height="13" rx="5" fill="#1a1c22"/><path d="M46 50h8" stroke="#1a1c22" stroke-width="3"/><path d="M33 50l5-2M56 50l5-2" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/>`,
    `<circle cx="39" cy="53" r="4.6" fill="#1a1c22"/><circle cx="40.6" cy="51.3" r="1.6" fill="#fff"/><path d="M56 54q5-5 10 0" fill="none" stroke="#1a1c22" stroke-width="3.2" stroke-linecap="round"/>`,
    `<circle cx="39" cy="53" r="8" fill="#fff" stroke="#1a1c22" stroke-width="2.4"/><circle cx="61" cy="53" r="8" fill="#fff" stroke="#1a1c22" stroke-width="2.4"/><circle cx="39" cy="53" r="3" fill="#1a1c22"/><circle cx="61" cy="53" r="3" fill="#1a1c22"/><path d="M47 53h6" stroke="#1a1c22" stroke-width="2.4"/>`,
  ]);
  const hat = pick(3, ["", "",
    `<path d="M35 31l3-15 7 8 5-11 5 11 7-8 3 15z" fill="#f4b72f" stroke="#c98a12" stroke-width="1.5" stroke-linejoin="round"/>`,
    `<path d="M32 33q0-17 18-17t18 17z" fill="${deep}"/><path d="M30 33h47q2 0 1 3H31z" fill="${deep}"/><circle cx="50" cy="16" r="2.6" fill="${back}"/>`,
    `<path d="M38 32L51 8l11 24z" fill="${deep}"/><circle cx="51" cy="8" r="4" fill="#fff"/><path d="M43 24l15 1" stroke="#fff" stroke-width="2.6"/>`,
    `<path d="M50 28l-14-8v15zM50 28l14-8v15z" fill="${deep}"/><circle cx="50" cy="28" r="4" fill="${deep}" stroke="${back}" stroke-width="1.4"/>`,
    `<rect x="36" y="10" width="28" height="20" rx="2" fill="#2a2d36"/><rect x="28" y="28" width="44" height="5" rx="2.5" fill="#2a2d36"/><rect x="36" y="23" width="28" height="5" fill="${deep}"/>`,
  ]);
  const teeth = b(4) & 1 ? `<path d="M46.5 75.5h3.2v5h-3.2zM50.4 75.5h3.2v5h-3.2z" fill="#fff" stroke="${dark}" stroke-width=".7"/>` : "";
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">${bare ? "" : `<rect width="100" height="100" fill="${back}"/>`}<g><circle cx="26" cy="33" r="15" fill="${fur}"/><circle cx="26" cy="33" r="9" fill="#f3a9a0"/><circle cx="74" cy="33" r="15" fill="${fur}"/><circle cx="74" cy="33" r="9" fill="#f3a9a0"/><path d="M50 26c20 0 27 14 27 29 0 17-14 28-27 28S23 72 23 55c0-15 7-29 27-29z" fill="${fur}"/><path d="M50 57c9 0 15 6 15 13s-7 13-15 13-15-6-15-13 6-13 15-13z" fill="${belly}"/>${teeth}<path d="M44.5 62.5q5.5-4 11 0-1 6-5.500 6t-5.500-6z" fill="#e8716a"/><path d="M50 68.500v4M50 72.500q-4 4-8 1M50 72.500q4 4 8 1" fill="none" stroke="${dark}" stroke-width="1.800" stroke-linecap="round"/><path d="M31 66l-15-3M31 70l-15 3M69 66l15-3M69 70l15 3" stroke="${dark}" stroke-width="1.500" stroke-linecap="round"/>${eyes}${hat}</g></svg>`;
}
