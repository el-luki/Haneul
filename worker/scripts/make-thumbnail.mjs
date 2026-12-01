// Haneul's thumbnail (README / GitHub social preview, 1280×640): the dusk sky of her icon, the glass look of the
// app, and what she does. Renders with resvg + Windows fonts (Segoe UI, Malgun Gothic for 하).
//   node scripts/make-thumbnail.mjs <out.png>
import { Resvg } from "@resvg/resvg-js";
import { writeFileSync } from "node:fs";

const W = 1280, H = 640;
const out = process.argv[2] || "thumbnail.png";
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

// stars (fixed, so every render is the same)
const stars = [[90, 70, 1.6], [240, 40, 1.1], [410, 95, 1.3], [560, 30, 1.8], [700, 70, 1.0], [880, 34, 1.4], [1010, 92, 1.1], [1190, 50, 1.7],
  [150, 180, 1.0], [470, 210, 0.9], [640, 150, 1.2], [1230, 160, 1.0], [60, 300, 1.1], [1120, 240, 0.9], [330, 150, 0.8], [960, 180, 0.8]]
  .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${0.45 + r / 4}"/>`).join("");

// a glass panel: soft fill, light rim, glare on top
const glass = (x, y, w, h, r, op = 0.10) => `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#ffffff" fill-opacity="${op}"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#glare)"/>
  <rect x="${x + 0.75}" y="${y + 0.75}" width="${w - 1.5}" height="${h - 1.5}" rx="${r}" fill="none" stroke="url(#rim)" stroke-width="1.5"/>`;

const pill = (x, y, text) => {
  const w = Math.round(text.length * 9.6 + 34);
  return { w, svg: `${glass(x, y, w, 40, 20, 0.12)}<text x="${x + w / 2}" y="${y + 26}" text-anchor="middle" font-family="Segoe UI" font-weight="600" font-size="17" fill="#f3f1ff">${esc(text)}</text>` };
};
let px = 96, py = 448, pills = "";
for (const t of ["Chat + voice calls", "Calendar + to-dos", "Mentor outreach", "Focus + phone", "Newsletter", "Desk station"]) {
  const p = pill(px, py, t);
  if (px + p.w > 720) { px = 96; py += 52; const q = pill(px, py, t); pills += q.svg; px += q.w + 12; continue; }
  pills += p.svg; px += p.w + 12;
}

// chat bubbles inside the app mock
const bubble = (x, y, w, h, text, me) => `
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" fill="${me ? "url(#me)" : "#ffffff"}" fill-opacity="${me ? 1 : 0.14}"/>
  ${me ? "" : `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="18" fill="none" stroke="#fff" stroke-opacity="0.22"/>`}
  ${text.map((l, i) => `<text x="${x + 16}" y="${y + 27 + i * 22}" font-family="Segoe UI" font-size="16" fill="${me ? "#1d1640" : "#f5f3ff"}">${esc(l)}</text>`).join("")}`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0.25" y2="1">
    <stop offset="0" stop-color="#0d1033"/><stop offset="0.45" stop-color="#2b2670"/><stop offset="0.78" stop-color="#7a4a9a"/><stop offset="1" stop-color="#e48a7c"/>
  </linearGradient>
  <filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter>
  <filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#060420" flood-opacity="0.55"/></filter>
  <linearGradient id="glare" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="0.35" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.12"/><stop offset="1" stop-color="#fff" stop-opacity="0.35"/></linearGradient>
  <linearGradient id="me" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd3b8"/><stop offset="1" stop-color="#f3a6d6"/></linearGradient>
  <linearGradient id="iconSky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#161a48"/><stop offset="0.45" stop-color="#3f3487"/><stop offset="0.72" stop-color="#a5589b"/><stop offset="1" stop-color="#f4977c"/>
  </linearGradient>
  <radialGradient id="iconGlow" cx="0.5" cy="0.56" r="0.42"><stop offset="0" stop-color="#ffe7d4" stop-opacity="0.32"/><stop offset="1" stop-color="#ffe7d4" stop-opacity="0"/></radialGradient>
  <clipPath id="iconClip"><rect x="96" y="88" width="112" height="112" rx="25"/></clipPath>
</defs>

<rect width="${W}" height="${H}" fill="url(#sky)"/>
<g filter="url(#blur)" opacity="0.75">
  <circle cx="1040" cy="170" r="190" fill="#62c6f2" opacity="0.55"/>
  <circle cx="820" cy="520" r="210" fill="#c86ad8" opacity="0.5"/>
  <circle cx="200" cy="600" r="220" fill="#f4977c" opacity="0.45"/>
</g>
${stars}

<!-- the 하 icon, behind glass -->
<g filter="url(#shadow)">
  <g clip-path="url(#iconClip)">
    <rect x="96" y="88" width="112" height="112" fill="url(#iconSky)"/>
    <rect x="96" y="88" width="112" height="112" fill="url(#iconGlow)"/>
    <circle cx="121" cy="108" r="1.6" fill="#fff"/><circle cx="185" cy="104" r="2" fill="#fff"/><circle cx="194" cy="129" r="1.2" fill="#fff"/>
    <text x="152" y="146" text-anchor="middle" dominant-baseline="central" font-family="Malgun Gothic" font-weight="700" font-size="58" fill="#fff6e8">하</text>
    <rect x="96" y="88" width="112" height="112" fill="url(#glare)"/>
  </g>
  <rect x="96.75" y="88.75" width="110.5" height="110.5" rx="25" fill="none" stroke="url(#rim)" stroke-width="1.5"/>
</g>

<text x="96" y="300" font-family="Segoe UI" font-weight="700" font-size="92" fill="#ffffff" letter-spacing="-2">Haneul</text>
<text x="404" y="300" font-family="Malgun Gothic" font-weight="400" font-size="40" fill="#ffffff" fill-opacity="0.62">하늘</text>
<text x="98" y="352" font-family="Segoe UI" font-size="25" fill="#ebe6ff" fill-opacity="0.92">An AI best friend and assistant for a busy student.</text>
<text x="98" y="388" font-family="Segoe UI" font-size="25" fill="#ebe6ff" fill-opacity="0.92">Telegram + her own app, built on a $0 budget.</text>
${pills}

<!-- the app, in glass -->
<g filter="url(#shadow)">${glass(760, 86, 430, 470, 30, 0.09)}</g>
${glass(778, 104, 52, 434, 20, 0.08)}
${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="793" y="${132 + i * 44}" width="22" height="22" rx="7" fill="#fff" fill-opacity="${i === 0 ? 0.55 : 0.2}"/>`).join("")}
<text x="852" y="138" font-family="Segoe UI" font-weight="700" font-size="20" fill="#fff">Haneul</text>
<circle cx="928" cy="132" r="4.5" fill="#86f0d0"/><text x="938" y="138" font-family="Segoe UI" font-size="14" fill="#fff" fill-opacity="0.65">online</text>
<line x1="848" y1="158" x2="1172" y2="158" stroke="#fff" stroke-opacity="0.14"/>
${bubble(848, 176, 292, 74, ["morning captain. 3 mentor drafts are", "ready, every fact has a source"], false)}
${bubble(944, 264, 196, 42, ["ring my phone pls"], true)}
${bubble(848, 320, 250, 42, ["ringing it now, check the desk"], false)}
${bubble(848, 376, 312, 74, ["you've been on it 45 min straight.", "focus session? 25 · 45 · 90"], false)}
${glass(848, 470, 324, 50, 25, 0.12)}
<text x="872" y="501" font-family="Segoe UI" font-size="16" fill="#fff" fill-opacity="0.55">Message Haneul</text>
<circle cx="1146" cy="495" r="16" fill="url(#me)"/>
</svg>`;

const png = new Resvg(svg, {
  fitTo: { mode: "width", value: W * 2 },
  font: { loadSystemFonts: false, fontFiles: ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/seguisb.ttf", "C:/Windows/Fonts/malgun.ttf", "C:/Windows/Fonts/malgunbd.ttf"], defaultFontFamily: "Segoe UI" },
}).render().asPng();
writeFileSync(out, png);
console.log(`wrote ${out} (${W * 2}×${H * 2})`);
