/**
 * Draws the /get demo: Unnepo's spider drops in big, shrinks onto a job application, then shows what the extension
 * does: fills the form, tailors your resume to the job, writes the cover letter, finds real people at the company
 * with verified work emails, knocks out the daily boss with the XP from all of it, and logs the job in your tracker.
 * It ends on the pitch.
 * Writes public/get/demo.webp (the page), demo.gif (emails, 480 px) and demo.jpg (the still for reduced motion).
 * Run: npx jiti scripts/demo-animation.ts
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { BOSSES, bossSvg } from "../lib/game/boss";
import { ART_W, artRects, spiderArt, spiderPalette } from "../lib/spiders";

const W = 720;
const H = 450;
const FPS = 12.5;
const OUT = path.join(process.cwd(), "public/get");

const BG = "#070708", CARD = "#0C0C0E", LINE = "#26262C", INK = "#F7F7F8", MUTED = "#9A9AA3", SOFT = "#B4B4BC", BLUE = "#3D8BFF", GREEN = "#4ADE80";
const XP = "#A57BFF", RED = "#F87171", GOLD = "#F2B227";
const SANS = "Helvetica Neue, Helvetica, Arial, sans-serif";
const MONO = "Menlo, monospace";

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0→1 over [from, to]. */
const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const easeInOut = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const type = (s: string, k: number) => s.slice(0, Math.round(s.length * clamp(k)));

function text(x: number, y: number, s: string, o: { size?: number; fill?: string; weight?: number; font?: string; anchor?: string; opacity?: number } = {}) {
  return `<text x="${x}" y="${y}" font-family="${o.font ?? SANS}" font-size="${o.size ?? 14}" font-weight="${o.weight ?? 400}" fill="${o.fill ?? INK}" text-anchor="${o.anchor ?? "start"}" opacity="${o.opacity ?? 1}">${esc(s)}</text>`;
}
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
const check = (x: number, y: number, color = GREEN, size = 1) => `<path d="M${x} ${y + 5 * size} l${4 * size} ${4 * size} l${8 * size} ${-9 * size}" stroke="${color}" stroke-width="${2.4 * Math.max(0.7, size)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const cursor = (x: number, y: number) => `<path d="M${x} ${y} l0 18 l5 -5 l4 9 l3 -1.5 l-4 -8.5 l7 0 z" fill="#fff" stroke="#000" stroke-width="1.2"/>`;
const fileIcon = (x: number, y: number, color = BLUE) => rect(x, y, 9, 12, color, `rx="1"`);
const linkIcon = (x: number, y: number) => `<circle cx="${x + 5}" cy="${y + 6}" r="5" fill="none" stroke="${GREEN}" stroke-width="2"/>`;

const PALETTE = spiderPalette({ skin: "classic" });
const SPIDER = { shut: artRects(spiderArt(false, { skin: "classic" }), PALETTE), open: artRects(spiderArt(true, { skin: "classic" }), PALETTE) };

/** The spider centered at (cx, top), `scale` px per art pixel, hanging from a thread down from `threadTop`. */
function spider(cx: number, top: number, scale: number, open: boolean, threadTop = 0) {
  const x = cx - (ART_W * scale) / 2;
  const thread = top > threadTop ? rect(cx - Math.max(1, scale / 2), threadTop, Math.max(2, scale), top - threadTop + scale * 2, "#D4D4DA") : "";
  return `${thread}<g transform="translate(${x} ${top}) scale(${scale})" shape-rendering="crispEdges">${open ? SPIDER.open : SPIDER.shut}</g>`;
}

/** The daily boss (the Doomscroller, crown and all), as 16×16 art: normal, flashing when hit, and knocked out. */
const BOSS = BOSSES[5];
const bossArt = (b: typeof BOSS) => bossSvg(b).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
const BOSS_ART = {
  normal: bossArt(BOSS),
  hit: bossArt({ ...BOSS, body: "#FFFFFF", shade: "#FFD6E4" }),
  down: bossArt({ ...BOSS, body: "#5E5E66", shade: "#3E3E44", extraColor: "#7A7A82" }),
};

/** The scenes, in seconds. */
const T = {
  click: 1.6, fill: 2.3, step: 0.34,
  tailor: 4.7, letter: 8.0, people: 10.2, boss: 12.8, tracker: 16.4, end: 18.6,
  length: 20.4,
};
/** Inside the tailor scene: the menu, the rewrite, the reorder, the attach. */
const TA = {
  press: T.tailor + 0.45, pick: T.tailor + 1.0, view: T.tailor + 1.1,
  rewrite: T.tailor + 1.5, reorder: T.tailor + 2.15, attach: T.tailor + 2.85,
};

type Field = { label: string; value: string; kind?: "file" | "link"; at: number };
const FILL_ORDER = [0, 1, 2, 4, 5, 6];
const RESUME_FIELD = 3;
const FIELDS: Field[] = [
  { label: "First name", value: "John", at: 0 },
  { label: "Last name", value: "P.", at: 0 },
  { label: "Email", value: "john.p@school.edu", at: 0 },
  { label: "Resume", value: "John_P_Resume_Stripe.pdf", kind: "file", at: TA.attach },
  { label: "Portfolio", value: "johnp.dev", kind: "link", at: 0 },
  { label: "Why do you want to work at Stripe?", value: "I built a payments app for my campus club and…", at: 0 },
  { label: "Are you authorized to work in the US?", value: "Yes", at: 0 },
];
FILL_ORDER.forEach((field, i) => { FIELDS[field].at = T.fill + i * T.step; });
const FILL_DONE = T.fill + FILL_ORDER.length * T.step;
const FIELD_Y = (i: number) => 112 + i * 38;
/** The home page's cut: cropped to the browser window, with the steps in a band under it, big enough to read on a phone. */
const HOME = { x: 14, y: 8, w: 692, h: 382, band: 132 };
const HOME_H = HOME.h + HOME.band;

function homeBand(t: number, shown: number) {
  if (shown <= 0) return "";
  const top = HOME.y + HOME.h;
  const box = 40, gap = 12;
  const now = CAPTIONS.findIndex(([from, to]) => t >= from && t < to);
  const done = t >= T.tracker + 0.1 ? CAPTIONS.length : now;
  let s = `<g opacity="${shown}">`;
  CAPTIONS.forEach(([, , n], i) => {
    const x = 32 + i * (box + gap);
    const fill = i === now ? BLUE : i < done ? "#26262C" : "none";
    const stroke = i === now ? BLUE : i < done ? "#3A3A42" : LINE;
    s += rect(x, top + 14, box, box, fill, `rx="8" stroke="${stroke}" stroke-width="2"`);
    s += text(x + box / 2, top + 14 + 27, n, { size: 20, weight: 800, anchor: "middle", fill: i === now ? "#000" : i < done ? SOFT : MUTED });
  });
  if (now >= 0) {
    const [from, to, , words] = CAPTIONS[now];
    const k = easeOut(span(t, from, from + 0.25)) * (1 - span(t, to - 0.2, to));
    s += text(32, top + 108 + (1 - k) * 8, words, { size: 36, weight: 800, opacity: k });
  }
  return s + "</g>";
}

/** Where the small spider hangs: between the form and the panel, beside the field being filled. */
const SPIDER_X = 412;
/** The "Attach with unnepo" button inside the resume box, and the menu it opens. */
const RES_BTN = { x: 262, y: FIELD_Y(RESUME_FIELD) + 8, w: 108, h: 16 };
const MENU = { x: 170, y: FIELD_Y(RESUME_FIELD) + 32, w: 210, row: 30 };

const LETTER = [
  "Dear Stripe team,",
  "",
  "I'm a junior studying computer",
  "science, and I'd love to join as",
  "a Software Engineering Intern.",
  "Last spring I built a payments",
  "API in TypeScript that my club",
  "now uses for dues, which taught",
  "me how much good infra matters…",
];
const PEOPLE = [
  ["Priya Nair", "Hiring manager", "priya.nair@stripe.com"],
  ["Maya Chen", "University recruiter", "mchen@stripe.com"],
  ["Sam Patel", "Engineer · Your school", "sam.patel@stripe.com"],
];
/** XP earned during the boss fight, on top of the 55 from earlier today (4 applications and a follow-up). */
const TARGET = 120;
const START = { xp: 55, apply: 4, tailor: 0, email: 0, follow: 1 };
const HITS: Array<{ key: keyof typeof START; label: string; xp: number; at: number }> = [
  { key: "apply", label: "Apply to a job", xp: 10, at: T.boss + 0.9 },
  { key: "tailor", label: "Tailor a resume", xp: 25, at: T.boss + 1.5 },
  { key: "email", label: "Email a person", xp: 30, at: T.boss + 2.1 },
];
const KO = T.boss + 2.35;
const ROWS: Array<[keyof typeof START, string, number]> = [["apply", "Apply to a job", 10], ["tailor", "Tailor a resume", 25], ["email", "Email a person", 30], ["follow", "Send a follow-up", 15]];
const xpAt = (t: number) => START.xp + HITS.reduce((sum, hit) => sum + hit.xp * easeOut(span(t, hit.at, hit.at + 0.3)), 0);

const BOARD: Array<[string, string, Array<[string, string]>]> = [
  ["SAVED", MUTED, [["Ramp", "Finance Intern"], ["Figma", "Design Intern"]]],
  ["APPLIED", INK, [["Patagonia", "Marketing Intern"], ["Notion", "Ops Intern"]]],
  ["INTERVIEW", BLUE, [["Duolingo", "Product Intern"]]],
  ["OFFER", GREEN, [["Spotify", "Data Intern"]]],
];

function windowFrame(url: string) {
  const x = 20, y = 14, w = 680, h = 370;
  let s = rect(x, y, w, h, CARD, `rx="12" stroke="${LINE}" stroke-width="2"`);
  s += rect(x + 1, y + 1, w - 2, 30, "#141418", `rx="11"`) + rect(x + 1, y + 20, w - 2, 12, "#141418");
  for (const [i, c] of ["#FF5F57", "#FEBC2E", "#28C840"].entries()) s += `<circle cx="${x + 18 + i * 16}" cy="${y + 16}" r="5" fill="${c}"/>`;
  return s + rect(x + 80, y + 7, 380, 18, "#0A0A0C", `rx="9"`) + text(x + 94, y + 20, url, { size: 11, fill: MUTED });
}

/** The job application in the window. */
function application(t: number) {
  const x = 20;
  let s = text(x + 28, 72, "Software Engineering Intern", { size: 20, weight: 700 });
  s += text(x + 28, 91, "Stripe · New York · Summer 2026", { size: 12, fill: MUTED });
  FIELDS.forEach((field, i) => {
    const fy = FIELD_Y(i);
    const k = span(t, field.at, field.at + (field.kind ? 0.3 : T.step * 0.8));
    const pressing = i === RESUME_FIELD && t >= TA.press - 0.1 && t < TA.attach;
    const active = (k > 0 && k < 1) || pressing;
    s += text(x + 28, fy, field.label, { size: 11, fill: SOFT });
    s += rect(x + 28, fy + 5, 330, 22, BG, `rx="6" stroke="${active ? BLUE : k >= 1 ? "#1F4D33" : LINE}" stroke-width="${active ? 2 : 1}"`);
    if (k > 0) {
      const value = field.kind ? type(field.value, k * 1.5) : type(field.value, k);
      if (field.kind === "file") s += fileIcon(x + 38, fy + 10) + text(x + 54, fy + 21, value, { size: 12 });
      else if (field.kind === "link") s += linkIcon(x + 37, fy + 10) + text(x + 54, fy + 21, value, { size: 12, fill: "#9CC3FF" });
      else s += text(x + 38, fy + 21, value, { size: 12 });
    } else if (field.kind) {
      s += text(x + 38, fy + 21, field.kind === "file" ? "Attach a file" : "https://", { size: 12, fill: "#4A4A52" });
    }
    if (i === RESUME_FIELD && k === 0) {
      const down = t >= TA.press - 0.08 && t < TA.press + 0.1 ? 1 : 0;
      s += rect(RES_BTN.x, RES_BTN.y + down, RES_BTN.w, RES_BTN.h, BLUE, `rx="5"`) + text(RES_BTN.x + RES_BTN.w / 2, RES_BTN.y + 12 + down, "Attach with unnepo ▾", { size: 9.5, weight: 700, fill: "#000", anchor: "middle" });
    }
    if (k >= 1) s += check(x + 336, fy + 11);
  });
  // The resume menu: attach as it is, or tailor it to this job.
  const menu = span(t, TA.press, TA.press + 0.12) * (1 - span(t, TA.pick + 0.1, TA.pick + 0.25));
  if (menu > 0) {
    const hover = t >= TA.pick - 0.25;
    s += `<g opacity="${menu}">` + rect(MENU.x, MENU.y, MENU.w, MENU.row * 2 + 8, "#141418", `rx="8" stroke="#33333B"`);
    ["Attach my resume now", "Tailor my resume to this job"].forEach((label, i) => {
      const ry = MENU.y + 4 + i * MENU.row;
      if (i === 1 && hover) s += rect(MENU.x + 4, ry, MENU.w - 8, MENU.row - 2, "#1B2A44", `rx="6"`);
      s += text(MENU.x + 14, ry + 19, label, { size: 12, weight: i === 1 ? 700 : 400, fill: i === 1 ? INK : SOFT });
      if (i === 1) s += text(MENU.x + MENU.w - 14, ry + 19, "✦", { size: 11, fill: BLUE, anchor: "end" });
    });
    s += "</g>";
  }
  return s;
}

function panelShell(title: string, heading: string) {
  const x = 440, y = 46, w = 252, h = 330;
  return rect(x, y, w, h, "#101014", `rx="10" stroke="${LINE}" stroke-width="1.5"`)
    + text(x + 16, y + 26, "unnepo", { size: 15, weight: 700 }) + text(x + 66, y + 26, ".", { size: 15, weight: 700, fill: BLUE })
    + text(x + 16, y + 58, title, { size: 11, fill: MUTED }) + text(x + 16, y + 78, heading, { size: 14, weight: 600 });
}

const fadeIn = (t: number, from: number) => span(t, from, from + 0.25);

/** Panel: autofill. */
function fillPanel(t: number) {
  const x = 440, y = 46, w = 252;
  const pressed = t >= 1.95 && t < 2.15;
  const done = t >= FILL_DONE;
  let s = panelShell("On this page", "Stripe · SWE Intern");
  s += rect(x + 16, y + 94 + (pressed ? 2 : 0), w - 32, 44, done ? "#0B1F14" : BLUE, `rx="10" ${done ? `stroke="#1F4D33"` : ""}`);
  s += done
    ? check(x + 34, y + 110) + text(x + 56, y + 122, "Filled in seconds", { size: 14, weight: 700, fill: GREEN })
    : text(x + w / 2, y + 122 + (pressed ? 2 : 0), t < T.fill ? "Fill application" : "Filling…", { size: 15, weight: 700, fill: "#000", anchor: "middle" });
  const filled = FILL_ORDER.filter((i) => t >= FIELDS[i].at + 0.1).length;
  s += rect(x + 16, y + 156, w - 32, 6, LINE, `rx="3"`) + rect(x + 16, y + 156, ((w - 32) * filled) / FILL_ORDER.length, 6, done ? GREEN : BLUE, `rx="3"`);
  s += text(x + 16, y + 182, `${filled} of ${FILL_ORDER.length} answers filled`, { size: 11, fill: MUTED, font: MONO });
  ["Details from your profile", "Questions answered"].forEach((line, i) => {
    const on = filled >= [3, 6][i];
    s += (on ? check(x + 16, y + 202 + i * 24) : rect(x + 18, y + 204 + i * 24, 10, 10, "none", `stroke="${LINE}" rx="2"`)) + text(x + 38, y + 214 + i * 24, line, { size: 12, fill: on ? INK : MUTED });
  });
  if (done) s += text(x + 16, y + 270, "Resume still to attach ↓", { size: 11, fill: SOFT, font: MONO, opacity: span(t, FILL_DONE + 0.2, FILL_DONE + 0.5) });
  return s;
}

/** Panel: the resume, reworded and reordered toward this job. Same facts, nothing added. */
function tailorPanel(t: number) {
  const x = 440, y = 46, w = 252;
  let s = `<g opacity="${fadeIn(t, TA.view)}">` + panelShell("Tailor resume", "Tuned to Stripe · SWE");
  const px = x + 16, py = y + 92, pw = w - 32;
  s += rect(px, py, pw, 150, "#F4F4F6", `rx="6"`);
  s += text(px + 12, py + 22, "John P.", { size: 13, weight: 800, fill: "#111" });
  s += text(px + 12, py + 35, "CS '27 · john.p@school.edu", { size: 9, fill: "#666" });
  s += text(px + 12, py + 56, "EXPERIENCE", { size: 8.5, weight: 800, fill: "#1F5BB8" }) + rect(px + 12, py + 60, pw - 24, 1, "#D0D0D6");
  const rewrite = span(t, TA.rewrite, TA.rewrite + 0.55);
  const order = easeInOut(span(t, TA.reorder, TA.reorder + 0.45));
  const bullets: Array<{ text: string; from: number; to: number; tuned?: boolean }> = [
    { text: "Built a Discord bot for 400 members", from: 0, to: 1 },
    { text: "TA for Intro to Programming", from: 1, to: 2 },
    { text: rewrite > 0 ? type("Built a payments API in TypeScript", rewrite) : "Made an app for club dues", from: 2, to: 0, tuned: true },
  ];
  for (const b of bullets) {
    const by = py + 78 + lerp(b.from, b.to, order) * 20;
    if (b.tuned && t >= TA.rewrite && t < TA.attach + 0.6) s += rect(px + 8, by - 12, pw - 16, 17, "#DCEBFF", `rx="3"`);
    s += text(px + 14, by, "•", { size: 10, fill: "#333" }) + text(px + 24, by, b.text, { size: 10, fill: "#222", weight: b.tuned && rewrite > 0 ? 700 : 400 });
  }
  s += text(px + 12, py + 140, "SKILLS  TypeScript · REST APIs · SQL", { size: 8.5, fill: "#444" });
  s += text(x + 16, y + 262, "Matches the job", { size: 10, fill: MUTED, font: MONO });
  let cx = x + 16;
  ["payments", "APIs", "TypeScript"].forEach((word, i) => {
    const k = easeOut(span(t, TA.rewrite + 0.2 + i * 0.18, TA.rewrite + 0.4 + i * 0.18));
    const cw = word.length * 6 + 24;
    if (k > 0) s += `<g opacity="${k}">` + rect(cx, y + 270, cw, 22, "#0B1F14", `rx="11" stroke="#1F4D33"`) + check(cx + 8, y + 276, GREEN, 0.7) + text(cx + 20, y + 285, word, { size: 11, fill: GREEN, weight: 600 }) + "</g>";
    cx += cw + 4;
  });
  const attached = t >= TA.attach;
  s += attached
    ? text(x + 16, y + 314, "Same facts · attached to the form", { size: 10.5, fill: GREEN, font: MONO })
    : text(x + 16, y + 314, t >= TA.reorder ? "Best match moved to the top" : "Rewording for this job…", { size: 10.5, fill: SOFT, font: MONO });
  return s + "</g>";
}

/** Panel: the cover letter. */
function letterPanel(t: number) {
  const x = 440, y = 46, w = 252;
  let s = `<g opacity="${fadeIn(t, T.letter)}">` + panelShell("Write with unnepo", "Cover letter for this job");
  const shown = LETTER.length * span(t, T.letter + 0.3, T.letter + 1.6);
  LETTER.forEach((line, i) => {
    if (i > shown) return;
    s += text(x + 16, y + 104 + i * 18, i + 1 > shown ? type(line, shown - i) : line, { size: 12, fill: SOFT });
  });
  const attached = t >= T.letter + 1.75;
  s += rect(x + 16, y + 280, w - 32, 34, attached ? "#0B1F14" : "#1A1A20", `rx="8" ${attached ? `stroke="#1F4D33"` : ""}`);
  s += attached ? check(x + 70, y + 291) + text(x + 92, y + 302, "Attached", { size: 13, weight: 700, fill: GREEN }) : text(x + w / 2, y + 302, "Attach to application", { size: 13, weight: 600, anchor: "middle" });
  return s + "</g>";
}

/** Panel: real people at the company, each with a checked work email. */
function peoplePanel(t: number) {
  const x = 440, y = 46, w = 252;
  let s = `<g opacity="${fadeIn(t, T.people)}">` + panelShell("Find people", "Verified at Stripe");
  PEOPLE.forEach(([name, role, email], i) => {
    const at = T.people + 0.35 + i * 0.32;
    const k = easeOut(span(t, at, at + 0.3));
    if (!k) return;
    const py = y + 92 + i * 66 + (1 - k) * 12;
    const verified = t >= at + 0.55;
    s += `<g opacity="${k}">` + rect(x + 16, py, w - 32, 58, CARD, `rx="8" stroke="${verified ? "#1F4D33" : LINE}"`);
    s += `<circle cx="${x + 38}" cy="${py + 22}" r="12" fill="#1F2A44"/>` + text(x + 38, py + 26, name[0], { size: 12, weight: 700, fill: BLUE, anchor: "middle" });
    s += text(x + 58, py + 18, name, { size: 13, weight: 700 }) + text(x + 58, py + 33, role, { size: 10.5, fill: MUTED });
    s += verified
      ? check(x + 58, py + 40, GREEN, 0.65) + text(x + 70, py + 49, email, { size: 9.5, fill: GREEN, font: MONO })
      : text(x + 58, py + 49, "checking email…", { size: 9.5, fill: "#6A6A72", font: MONO });
    s += rect(x + w - 70, py + 9, 44, 20, verified ? BLUE : "#1A1A20", `rx="6"`) + text(x + w - 48, py + 23, "Email", { size: 10.5, weight: 700, fill: verified ? "#000" : "#55555C", anchor: "middle" }) + "</g>";
  });
  if (t >= T.people + 1.9) s += text(x + 16, y + 314, "3 verified work emails · drafts ready", { size: 10.5, fill: GREEN, font: MONO });
  return s + "</g>";
}

/** Panel: today's XP, one row per kind of action, ticking up as each one lands. */
function bossPanel(t: number) {
  const x = 440, y = 46, w = 252;
  const down = t >= KO;
  let s = `<g opacity="${fadeIn(t, T.boss)}">` + panelShell("Game mode", "Today's XP");
  const xp = Math.round(xpAt(t));
  s += text(x + 16, y + 122, `${xp}`, { size: 34, weight: 800, fill: down ? GOLD : XP, font: MONO }) + text(x + 16 + `${xp}`.length * 21 + 6, y + 122, `/ ${TARGET} XP`, { size: 13, fill: MUTED, font: MONO });
  s += rect(x + 16, y + 136, w - 32, 8, "#1A1A1F", `rx="2"`) + rect(x + 16, y + 136, (w - 32) * Math.min(1, xpAt(t) / TARGET), 8, down ? GOLD : XP, `rx="2"`);
  ROWS.forEach(([key, label, gain], i) => {
    const ry = y + 160 + i * 34;
    const hit = HITS.find((h) => h.key === key);
    const count = START[key] + (hit && t >= hit.at ? 1 : 0);
    const flash = hit ? 1 - span(t, hit.at, hit.at + 0.6) : 1;
    const lit = hit && t >= hit.at && flash > 0;
    s += rect(x + 16, ry, w - 32, 28, lit ? "#1E1633" : CARD, `rx="6" stroke="${lit ? XP : "#1F1F24"}"`);
    s += text(x + 26, ry + 18, label, { size: 12, fill: lit ? INK : SOFT });
    if (count) s += text(x + w - 70, ry + 18, `×${count}`, { size: 11, fill: MUTED, font: MONO, anchor: "end" });
    s += text(x + w - 26, ry + 18, `+${gain}`, { size: 11, fill: XP, font: MONO, anchor: "end" });
  });
  s += down
    ? text(x + 16, y + 314, `${BOSS.name} is beaten`, { size: 11, fill: GOLD, font: MONO, weight: 700 })
    : text(x + 16, y + 314, "New boss every morning", { size: 11, fill: MUTED, font: MONO });
  return s + "</g>";
}

/** The extension's panel down the right of the window, one view per scene. */
function panel(t: number) {
  if (t < TA.view) return fillPanel(t);
  if (t < T.letter) return tailorPanel(t);
  if (t < T.people) return letterPanel(t);
  if (t < T.boss) return peoplePanel(t);
  return bossPanel(t);
}

/** The boss fight over the left of the window: every action is a hit, and the last one knocks it out. */
function bossFight(t: number) {
  const k = easeOut(span(t, T.boss, T.boss + 0.35));
  if (!k) return "";
  const cx = 214, top = 128, scale = 8.5, size = 16 * scale;
  let s = `<g opacity="${k}">` + rect(22, 46, 412, 336, CARD);
  s += `<circle cx="${cx}" cy="${top + size / 2}" r="${size * 0.75}" fill="${t >= KO ? GOLD : "#E0457B"}" opacity="0.10"/>`;
  s += text(cx, 76, "TODAY'S BOSS", { size: 10, weight: 700, fill: MUTED, font: MONO, anchor: "middle" });
  s += text(cx, 100, BOSS.name, { size: 20, weight: 800, anchor: "middle" });

  const hit = HITS.find((h) => t >= h.at && t < h.at + 0.18);
  const shake = hit ? Math.sin(t * 90) * 5 : 0;
  const fall = easeOut(span(t, KO, KO + 0.35));
  const bob = t < KO ? Math.sin(t * 5) * 3 : 0;
  const art = t >= KO ? BOSS_ART.down : hit ? BOSS_ART.hit : BOSS_ART.normal;
  const bx = cx - size / 2 + shake, by = top + bob + fall * 18;
  s += `<g transform="translate(${bx} ${by}) rotate(${-90 * fall} ${size / 2} ${size / 2}) scale(${scale})" shape-rendering="crispEdges">${art}</g>`;

  // Damage numbers float up off the boss.
  for (const h of HITS) {
    const f = span(t, h.at, h.at + 0.75);
    if (f <= 0 || f >= 1) continue;
    s += text(cx + 84, top + 90 - f * 40, `-${h.xp}`, { size: 22, weight: 800, fill: RED, opacity: 1 - f * f });
    s += text(cx - 76, top + 90 - f * 40, `+${h.xp} XP`, { size: 13, weight: 700, fill: XP, font: MONO, anchor: "end", opacity: 1 - f * f });
  }

  // Health: what's left of the target.
  const left = Math.max(0, TARGET - xpAt(t));
  const bw = 250, barX = cx - bw / 2, barY = 296;
  s += rect(barX, barY, bw, 14, "#1A1A1F", `rx="2" stroke="#33333B"`) + rect(barX, barY, (bw * left) / TARGET, 14, RED, `rx="2"`);
  s += text(barX, barY + 32, t >= KO ? "Beaten today" : `${Math.round(left)} XP left`, { size: 12, fill: t >= KO ? GOLD : SOFT, weight: t >= KO ? 700 : 400 });
  s += text(barX + bw, barY + 32, `${Math.round(xpAt(t))} / ${TARGET} XP`, { size: 12, fill: XP, font: MONO, anchor: "end" });
  if (t >= KO) {
    const pop = easeOut(span(t, KO, KO + 0.25));
    s += `<g transform="translate(${cx} 150) scale(${lerp(1.8, 1, pop)})" opacity="${pop}">` + text(0, 0, "K.O.!", { size: 46, weight: 900, fill: GOLD, anchor: "middle" }) + "</g>";
  }
  return s + "</g>";
}

/** Columns of the tracker board, and where the new Stripe card lands. */
const COL_X = (i: number) => 36 + i * 164;
const NEW_CARD_Y = 152;

/** The tracker: every job you applied to, with the new one dropping into Applied. */
function tracker(t: number) {
  let s = text(48, 72, "Your applications", { size: 20, weight: 700 });
  const count = t >= T.tracker + 0.95 ? 5 : 4;
  s += text(48, 91, `${count} applied today · logged automatically`, { size: 12, fill: MUTED });
  BOARD.forEach(([stage, color, cards], col) => {
    const cx = COL_X(col);
    s += rect(cx, 104, 152, 262, "#0A0A0C", `rx="8" stroke="#1F1F24"`) + text(cx + 12, 124, stage, { size: 10, weight: 700, fill: color, font: MONO });
    const shift = col === 1 ? easeOut(span(t, T.tracker + 0.6, T.tracker + 0.95)) * 54 : 0;
    cards.forEach(([company, role], i) => {
      const cy = 136 + i * 54 + shift;
      s += rect(cx + 8, cy, 136, 46, CARD, `rx="6" stroke="${LINE}"`) + text(cx + 18, cy + 20, company, { size: 13, weight: 700 }) + text(cx + 18, cy + 36, role, { size: 11, fill: MUTED });
    });
  });
  // The new card, carried down by the spider.
  const drop = easeOut(span(t, T.tracker + 0.4, T.tracker + 0.95));
  if (drop > 0) {
    const cx = COL_X(1) + 8, cy = lerp(40, NEW_CARD_Y - 16, drop);
    const glow = t >= T.tracker + 0.95 ? 1 - span(t, T.tracker + 1.6, T.tracker + 2.1) : 0;
    s += rect(cx, cy, 136, 46, "#0E1A2E", `rx="6" stroke="${BLUE}" stroke-width="${1 + glow}"`);
    s += text(cx + 10, cy + 20, "Stripe", { size: 13, weight: 700 }) + text(cx + 10, cy + 36, "SWE Intern", { size: 11, fill: MUTED });
    if (t >= T.tracker + 1.0) s += text(cx + 126, cy + 20, "just now", { size: 9, fill: GREEN, anchor: "end", font: MONO });
  }
  return s;
}

const CAPTIONS: Array<[number, number, string, string]> = [
  [T.click, T.tailor, "1", "Fills the whole application"],
  [T.tailor, T.letter, "2", "Tailors your resume to each job"],
  [T.letter, T.people, "3", "Writes a cover letter for each job"],
  [T.people, T.boss, "4", "Finds real people with verified emails"],
  [T.boss, T.tracker, "5", "Every step hits today's boss"],
  [T.tracker, T.end - 0.1, "6", "Logs every job you apply to"],
];

function caption(t: number) {
  for (const [from, to, n, words] of CAPTIONS) {
    if (t < from || t >= to) continue;
    const k = easeOut(span(t, from, from + 0.25)) * (1 - span(t, to - 0.2, to));
    const y = 422 + (1 - k) * 10;
    return `<g opacity="${k}">` + rect(28, y - 22, 30, 30, BLUE, `rx="6"`) + text(43, y - 1, n, { size: 16, weight: 800, fill: "#000", anchor: "middle" }) + text(70, y, words, { size: 22, weight: 700 }) + "</g>";
  }
  return "";
}

/** Where the small spider hangs at time t (on the page, between the form and the panel). */
function smallSpider(t: number, talk: boolean) {
  if (t >= T.tracker) {
    // Over the Applied column, carrying the new card down, then back up.
    const move = easeInOut(span(t, T.tracker, T.tracker + 0.35));
    const back = easeInOut(span(t, T.tracker + 1.3, T.tracker + 1.8));
    const down = easeOut(span(t, T.tracker + 0.4, T.tracker + 0.95)) * (1 - back);
    // Then off to the empty top-right, clear of the heading.
    const cx = lerp(lerp(SPIDER_X, COL_X(1) + 76, move), 640, back);
    return spider(cx, lerp(52, NEW_CARD_Y - 44, down), 1.3, down > 0 && down < 1, 46);
  }
  if (t >= T.boss) {
    // Drops down beside the boss and cheers each hit.
    const down = easeOut(span(t, T.boss, T.boss + 0.4)) * (1 - easeInOut(span(t, T.tracker - 0.35, T.tracker)));
    const cheering = HITS.some((h) => t >= h.at && t < h.at + 0.4) || (t >= KO && t < KO + 0.8);
    return spider(SPIDER_X, lerp(52, 170, down), 1.3, cheering && talk, 46);
  }
  const filling = FILL_ORDER.find((i) => t >= FIELDS[i].at && t < FIELDS[i].at + T.step);
  const tailoring = t >= TA.view && t < TA.attach + 0.4 ? RESUME_FIELD : undefined;
  const at = filling ?? tailoring;
  return spider(SPIDER_X, at === undefined ? 52 : FIELD_Y(at) + 2, 1.3, at !== undefined && talk, 46);
}

function frame(t: number, home = false) {
  let s = home
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${HOME.w}" height="${HOME_H}" viewBox="${HOME.x} ${HOME.y} ${HOME.w} ${HOME_H}">` + rect(HOME.x, HOME.y, HOME.w, HOME_H, BG)
    : `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` + rect(0, 0, W, H, BG);
  const windowIn = easeOut(span(t, 0.75, 1.25)) * (1 - span(t, T.end - 0.2, T.end + 0.1));
  const talk = Math.floor(t * 6) % 2 === 0;
  if (windowIn > 0) {
    const toTracker = span(t, T.tracker, T.tracker + 0.3);
    s += `<g opacity="${windowIn}">` + windowFrame(toTracker < 0.5 ? "boards.greenhouse.io/stripe/jobs/intern-2026" : "unnepo.com/applications");
    if (toTracker < 1) s += `<g opacity="${1 - toTracker}">${application(t)}${bossFight(t)}${panel(t)}</g>`;
    if (toTracker > 0) s += `<g opacity="${toTracker}">${tracker(t)}</g>`;
    s += "</g>";
  }

  // The spider: drops in big, then shrinks onto the page, then comes back for the pitch.
  if (t < 1.25) {
    const drop = easeOut(span(t, 0, 0.4));
    const shrink = easeInOut(span(t, 0.55, 1.15));
    const scale = lerp(8, 1.3, shrink);
    s += spider(lerp(W / 2, SPIDER_X, shrink), lerp(lerp(-90, 70, drop), 52, shrink), scale, t < 0.55 ? talk : false, lerp(0, 46, shrink));
    if (t < 0.6) s += text(W / 2, 360, "unnepo.", { size: 44, weight: 800, anchor: "middle", opacity: 1 - span(t, 0.5, 0.6) });
  } else if (t < T.end) {
    s += `<g opacity="${windowIn}">${smallSpider(t, talk)}</g>`;
  } else {
    const k = easeOut(span(t, T.end, T.end + 0.35));
    s += spider(W / 2, lerp(-120, 34, k), 4, talk && t > T.end + 0.4, 0);
    s += text(W / 2, 228, "Apply in minutes. Actually hear back.", { size: 30, weight: 800, anchor: "middle", opacity: span(t, T.end + 0.25, T.end + 0.55) });
    s += `<g opacity="${span(t, T.end + 0.45, T.end + 0.75)}">` + rect(W / 2 - 130, 256, 260, 52, BLUE, `rx="12"`) + text(W / 2, 289, "Add to Chrome, it's free", { size: 18, weight: 700, fill: "#000", anchor: "middle" }) + "</g>";
    s += text(W / 2, 340, "Free for students · unnepo.com", { size: 14, fill: MUTED, anchor: "middle", opacity: span(t, T.end + 0.6, T.end + 0.9) });
  }

  // The cursor: presses Fill, then opens the resume menu and picks Tailor.
  const resumeBtn: [number, number] = [RES_BTN.x + 40, RES_BTN.y + 9];
  const tailorItem: [number, number] = [MENU.x + 90, MENU.y + 4 + MENU.row + 16];
  const moves: Array<[number, number, number, number, number, number]> = [
    [T.click, 1.95, 300, 330, 566, 166],
    [T.tailor, TA.press, 566, 166, ...resumeBtn],
    [TA.press + 0.2, TA.pick, ...resumeBtn, ...tailorItem],
  ];
  for (const [from, to, x0, y0, x1, y1] of moves) {
    if (t >= from && t < to + 0.35) {
      const k = easeInOut(span(t, from, to));
      s += cursor(lerp(x0, x1, k), lerp(y0, y1, k));
    }
  }
  s += home ? homeBand(t, windowIn) : caption(t);
  return s + "</svg>";
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const count = Math.round(T.length * FPS);
  const frames: Buffer[] = [];
  for (let i = 0; i < count; i++) frames.push(await sharp(Buffer.from(frame(i / FPS))).ensureAlpha().raw().toBuffer());

  // Merge runs of identical frames into one longer frame.
  const unique: Buffer[] = [];
  const delays: number[] = [];
  const step = Math.round(1000 / FPS);
  for (const buf of frames) {
    if (unique.length && unique[unique.length - 1].equals(buf)) delays[delays.length - 1] += step;
    else { unique.push(buf); delays.push(step); }
  }
  delays[delays.length - 1] += 1400; // hold the pitch before looping

  const png = (buf: Buffer, width = W) => sharp(buf, { raw: { width: W, height: H, channels: 4 } }).resize(width).png().toBuffer();
  const pngs = await Promise.all(unique.map((buf) => png(buf)));
  await sharp(pngs, { join: { animated: true } }).webp({ lossless: true, effort: 6, loop: 0, delay: delays }).toFile(path.join(OUT, "demo.webp"));
  const small = await Promise.all(unique.map((buf) => png(buf, 480)));
  await sharp(small, { join: { animated: true } }).gif({ loop: 0, delay: delays, colours: 96, effort: 10, dither: 0, interFrameMaxError: 0 }).toFile(path.join(OUT, "demo.gif"));
  const still = await sharp(Buffer.from(frame(FILL_DONE + 0.1))).flatten({ background: BG }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(OUT, "demo.jpg"));
  // A sharp, full-color version for sharing (posts, decks, DMs): drawn at 1.5× instead of scaled up, 256 colors.
  const HD = 1.5;
  const hd: Buffer[] = [];
  for (let i = 0; i < count; i++) {
    if (i > 0 && frames[i].equals(frames[i - 1])) continue;
    hd.push(await sharp(Buffer.from(frame(i / FPS)), { density: 72 * HD }).flatten({ background: BG }).png().toBuffer());
  }
  await sharp(hd, { join: { animated: true } }).gif({ loop: 0, delay: delays, colours: 256, effort: 10, dither: 0.4, interFrameMaxError: 0 }).toFile(path.join(OUT, "demo-hd.gif"));
  // The home page's cut (cropped, steps in a band under it), drawn at 1.5× so it stays sharp edge to edge on a phone.
  const homeFrames: Buffer[] = [];
  const homeDelays: number[] = [];
  let last: Buffer | undefined;
  for (let i = 0; i < count; i++) {
    const buf = await sharp(Buffer.from(frame(i / FPS, true)), { density: 72 * HD }).flatten({ background: BG }).png().toBuffer();
    const raw = await sharp(buf).raw().toBuffer();
    if (last && last.equals(raw)) { homeDelays[homeDelays.length - 1] += step; continue; }
    last = raw;
    homeFrames.push(buf);
    homeDelays.push(step);
  }
  homeDelays[homeDelays.length - 1] += 1400;
  await sharp(homeFrames, { join: { animated: true } }).webp({ quality: 88, effort: 6, loop: 0, delay: homeDelays }).toFile(path.join(OUT, "demo-home.webp"));
  await sharp(Buffer.from(frame(FILL_DONE + 0.1, true)), { density: 72 * HD }).flatten({ background: BG }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(OUT, "demo-home.jpg"));
  if (process.env.DEMO_FRAMES) {
    const dir = process.env.DEMO_FRAMES;
    mkdirSync(dir, { recursive: true });
    for (const at of (process.env.DEMO_AT ?? "").split(",").filter(Boolean).map(Number)) {
      await sharp(Buffer.from(frame(at))).png().toFile(path.join(dir, `t${at}.png`));
      await sharp(Buffer.from(frame(at, true))).png().toFile(path.join(dir, `home-t${at}.png`));
    }
  }
  console.log(`${unique.length} frames (${count} drawn), poster ${still.width}×${still.height}`);
}

main();
