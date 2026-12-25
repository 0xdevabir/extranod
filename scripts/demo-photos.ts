import sharp from "sharp";

/** Drawings, not photographs, and each one says so. Drawn here so the demo needs no picture of a real home. */
const W = 1200;
const H = 900;

/** The same "random" wobble every time, so tiles and boards don't look printed. */
function wobble(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const grey = (light: number, tint = 0) => `rgb(${Math.round(light - tint)},${Math.round(light)},${Math.round(light + tint)})`;
const chalk = (d: string, width = 9) => `<path d="${d}" fill="none" stroke="#f7f4e6" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" opacity=".92"/>`;

function grid(x0: number, y0: number, x1: number, y1: number, w: number, h: number, seed: number, light: number, tint = 4, skip: (c: number, r: number) => boolean = () => false): string {
  const next = wobble(seed);
  let out = "";
  for (let r = 0, y = y0; y < y1; y += h, r++) {
    for (let c = 0, x = x0; x < x1; x += w, c++) {
      const fill = grey(light + next() * 16 - 8, tint);
      if (!skip(c, r)) out += `<rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" fill="${fill}"/>`;
    }
  }
  return out;
}

const drain = (x: number, y: number, r: number) =>
  `<circle cx="${x}" cy="${y}" r="${r + 9}" fill="#6d747a"/><circle cx="${x}" cy="${y}" r="${r}" fill="#a9b0b5"/>` +
  Array.from({ length: 8 }, (_, i) => `<circle cx="${x + Math.cos(i * 0.785) * r * 0.6}" cy="${y + Math.sin(i * 0.785) * r * 0.6}" r="${r * 0.13}" fill="#20262a"/>`).join("") +
  `<circle cx="${x}" cy="${y}" r="${r * 0.16}" fill="#20262a"/>`;

const boards = (seed: number, y0: number, y1: number, h: number) => {
  const next = wobble(seed);
  let out = "";
  for (let y = y0; y < y1; y += h) {
    const n = next() * 14;
    out += `<rect x="0" y="${y}" width="${W}" height="${h - 5}" fill="rgb(${178 + n},${140 + n},${96 + n})"/>`;
    out += `<path d="M0 ${y + h * 0.4}Q${W * next()} ${y + h * 0.2} ${W} ${y + h * 0.55}" stroke="#8a6238" stroke-width="2" fill="none" opacity=".5"/>`;
    const joint = 150 + next() * 900;
    out += `<path d="M${joint} ${y}v${h - 5}" stroke="#5c4022" stroke-width="4"/><circle cx="${joint - 16}" cy="${y + h / 2}" r="4" fill="#4b3520"/><circle cx="${joint + 16}" cy="${y + h / 2}" r="4" fill="#4b3520"/>`;
  }
  return out;
};

const SCENES = {
  drain: () =>
    `<rect width="${W}" height="${H}" fill="#7e878c"/>${grid(-30, -40, W, H, 124, 124, 7, 186, 7)}` +
    `<path d="M0 0H${W}V70H0z" fill="#e4e8ea"/><path d="M0 70H${W}" stroke="#98a1a6" stroke-width="8"/>` +
    drain(330, 330, 58) +
    `<circle cx="850" cy="590" r="74" fill="none" stroke="#f7f4e6" stroke-width="10" stroke-dasharray="34 16"/>` +
    chalk("M850 560v60M820 590h60") + chalk("M420 385Q600 500 752 552M700 508l56 45-70 16"),
  joists: () =>
    `<rect width="${W}" height="${H}" fill="#241a12"/>${boards(11, 0, 220, 110)}${boards(5, 700, 900, 100)}` +
    [120, 400, 680, 960].map((x) => `<rect x="${x}" y="215" width="96" height="490" fill="#a57f51"/><rect x="${x + 78}" y="215" width="18" height="490" fill="#7c5c36"/>`).join("") +
    `<path d="M400 330Q440 300 496 345L496 590Q450 640 400 575Z" fill="#3f3020"/><path d="M412 372l66 40-58 46 70 44-62 40" stroke="#17100a" stroke-width="9" fill="none"/>` +
    `<path d="M680 380Q730 360 776 410V560Q722 600 680 540Z" fill="#4d3a26"/><path d="M694 420l64 50-52 44" stroke="#17100a" stroke-width="8" fill="none"/>` +
    `<path d="M0 640H${W}" stroke="#b8763d" stroke-width="22"/><path d="M0 634H${W}" stroke="#e2a468" stroke-width="5"/>`,
  heating: () => {
    let d = "M90 150H1080";
    for (let i = 0; i < 6; i++) d += i % 2 ? `a48 48 0 0 1 0 96H1080` : `a48 48 0 0 1 0 96H120`;
    return `<rect width="${W}" height="${H}" fill="#b8b4aa"/>${grid(0, 0, W, H, 400, 450, 3, 178, -5)}` +
      `<path d="${d.replace(/H120a48 48 0 0 1 0 96/g, "H120a48 48 0 0 0 0 96")}" fill="none" stroke="#8c2f1d" stroke-width="16"/><path d="M90 150V20" stroke="#8c2f1d" stroke-width="16"/>` +
      [300, 600, 900].map((x) => `<path d="M${x} 110V770" stroke="#e8e6df" stroke-width="26" opacity=".75"/>`).join("");
  },
  door: () =>
    `<rect width="${W}" height="${H}" fill="#d5d8d6"/><path d="M0 800H${W}V${H}H0z" fill="#a27a4c"/><path d="M0 780H${W}v26H0z" fill="#f1f2f0"/>` +
    `<path d="M330 60H820V800H330z" fill="#8f979b"/><path d="M372 100H778V800H372z" fill="#3b444a"/><path d="M372 100L640 168V842L372 800z" fill="#eceeec"/><path d="M420 190l165 40v220l-165-32zM420 480l165 32v240l-165-30z" fill="none" stroke="#b5bbbb" stroke-width="8"/>` +
    `<circle cx="608" cy="500" r="16" fill="#8a8f93"/>` + chalk("M940 380H1080M1034 336l50 44-50 44") + chalk("M860 170v560", 7),
  shower: () =>
    `<rect width="${W}" height="${H}" fill="#9aa2a6"/>${grid(0, -20, W, 700, 150, 76, 9, 214, 3, (c, r) => c > 2 && r > 2)}` +
    `<path d="M450 208H${W}V692H450z" fill="#c9bfae"/><path d="M450 208h210v90H560v120h-60v110h-50z" fill="#b3a68f"/>` +
    `<path d="M700 330l60 40-20 90 80 30-30 80" stroke="#6b5f4d" stroke-width="6" fill="none"/><path d="M0 692H${W}V${H}H0z" fill="#e8ebec"/><path d="M0 692H${W}" stroke="#7d868b" stroke-width="10"/>` + drain(620, 800, 40) +
    `<path d="M900 208V96h120" stroke="#6d747a" stroke-width="22" fill="none"/><circle cx="1030" cy="100" r="34" fill="#aab1b5"/>`,
  valve: () =>
    `<rect width="${W}" height="${H}" fill="#6f5a43"/><path d="M0 0H${W}V90H0z" fill="#d9dcda"/><path d="M0 760H${W}V${H}H0z" fill="#8b7354"/>` +
    `<path d="M600 0V340M600 540V${H}" stroke="#b8763d" stroke-width="54"/><path d="M586 0V340M586 540V${H}" stroke="#e2a468" stroke-width="10"/>` +
    `<path d="M548 330h104v220H548z" fill="#c2a24a"/><path d="M530 318h140v40H530zM530 522h140v40H530z" fill="#a78a38"/><path d="M652 412h110v54H652z" fill="#a78a38"/><ellipse cx="800" cy="439" rx="40" ry="92" fill="#2e5d3b"/><path d="M536 560q-26 60 6 120" stroke="#3a7f6a" stroke-width="16" fill="none"/>` +
    `<path d="M540 700q-20 34 0 50 20-16 0-50z" fill="#7fb6cf"/>`,
  floor: () =>
    `<rect width="${W}" height="${H}" fill="#a9a69d"/>${grid(0, 260, W, H, 600, 320, 21, 168, -4)}<path d="M0 0H${W}V260H0z" fill="#dcdfde"/><path d="M0 236H${W}v26H0z" fill="#c1c6c6"/>` +
    `<path d="M200 560Q420 470 700 540T1040 600Q900 740 620 720T200 560z" fill="#8f8c82"/><path d="M330 580Q520 530 700 580T900 620Q760 680 600 668T330 580z" fill="#7b786e"/>` +
    `<path d="M120 540L1060 500l6 46-940 42z" fill="#d9a514"/><path d="M560 526l90-4 2 30-90 4z" fill="#d8efb0" stroke="#5b4a10" stroke-width="5"/>`,
  socket: () =>
    `<rect width="${W}" height="${H}" fill="#cdd2cf"/>${grid(0, 520, W, H, 200, 130, 13, 226, 2)}<path d="M0 506H${W}v22H0z" fill="#a9b0ad"/>` +
    `<rect x="190" y="230" width="210" height="140" rx="12" fill="#f4f5f4" stroke="#9ba3a0" stroke-width="5"/><path d="M250 270v24M340 270v24M232 320h36M322 320h36" stroke="#4b5357" stroke-width="12"/>` +
    `<rect x="720" y="230" width="210" height="140" fill="none" stroke="#1d3f8f" stroke-width="7" stroke-dasharray="22 12"/><path d="M745 340l160-90M745 252l160 92" stroke="#1d3f8f" stroke-width="6"/><path d="M400 300H700M660 268l42 32-42 32" stroke="#1d3f8f" stroke-width="7" fill="none"/>`,
} satisfies Record<string, () => string>;
export type Scene = keyof typeof SCENES;

export function demoPhoto(scene: Scene): Promise<Buffer> {
  const label = `<path d="M0 ${H - 84}H470V${H}H0z" fill="#14181c"/><text x="34" y="${H - 25}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="50" fill="#ffc61a">DEMO PHOTO</text>`;
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${SCENES[scene]()}${label}</svg>`))
    .jpeg({ quality: 82 })
    .toBuffer();
}
