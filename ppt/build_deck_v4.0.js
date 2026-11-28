// X-AgentOS 工程汇报 v4.0：套用开放原子北京站模板（浅蓝科技风）。
//
// 依据设计稿 x-agentos-ppt-design-v4.md（视觉和版式）与 x-agentos-ppt-design-v3.md 3.1 稿（内容）。
// 按模板原尺寸 26.67 × 15 英寸生成；脚本里的坐标和字号仍按 13.33 × 7.5 写，
// 经 wrap() 统一乘 2。模板素材在 ppt/template-1128/。
// 字体：HarmonyOS Sans SC（放映电脑需要安装）。图标：react-icons 里的 Lucide（ISC 许可），本机渲染。
//
// 运行（在仓库根目录）：
//   NODE_PATH=/home/ubuntu/Codes/PPT/node_modules node ppt/build_deck_v4.0.js
// 只生成部分页（样张）：PAGES=1,5,12 OUT=/path/sample.pptx node ppt/build_deck_v4.0.js
// 输出：ppt/x-agentos-report-v4.0.pptx

"use strict";
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const JSZip = require("jszip");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sharp = require("sharp");
const LU = require("react-icons/lu");

const OUT = process.env.OUT || path.join(__dirname, "x-agentos-report-v4.0.pptx");
const PAGES = process.env.PAGES ? new Set(process.env.PAGES.split(",").map(Number)) : null;
const TPL = path.join(__dirname, "template-1128");

// ---------------------------------------------------------------- 尺寸 ----
// 模板是 24382730 × 13716000 EMU（26.67 × 15 英寸），正好是 13.33 × 7.5 的两倍。

const SC = 2;
const PAGE_W = 24382730 / 914400;
const PAGE_H = 15;
const Z = (v) => v * SC;

// ---------------------------------------------------------------- 主题 ----

const SANS = "HarmonyOS Sans SC";
const BLACK = "HarmonyOS Sans SC Black";
const MONO = "JetBrains Mono";

// 浅色配色（设计稿 2.2）。原则：浅底上用“淡色填充 + 深色文字”，不用深色主题里“亮色字压在深底上”的做法。
// 对比度（白 / 页面浅蓝 #E4EDF8）：正文 16.5/14.0，次要 8.4/7.1，蓝字 7.6/6.4，红字 6.6/5.6，
// 绿字 6.4/5.4，琥珀字 5.2/4.4，线条 3.9/3.3。红绿对色弱读者分不清，所以 ✓/✗ 一律带图标和文字。
// 深色终端面板（对话、清单）当作“截图”放在浅色页上，里面的字用终端自己的亮色。
const TERM = {
  term: "0B1630", termBar: "152244", termLine: "26365C", termText: "E6EDF3", termMuted: "8B9BB8", termGreen: "3FB950",
  termBlue: "79C0FF", termPurple: "D2A8FF", termAmber: "E3B341", termRed: "FF7B72",
};
const HEX = Object.assign({
  white: "FFFFFF", text: "0F1E3D", muted: "3D4E6B", faint: "8C9BB4",
  accent: "0058F8", accentText: "0047CC", accentTint: "E8F0FE",
  bad: "D03B3B", badText: "B42318", badTint: "FDECEC", badBar: "F7C9C9",
  ok: "12893F", okText: "0B6E3A", okTint: "E7F5EC",
  warn: "D97706", warnText: "A15C07", warnTint: "FEF3E0",
  line: "6B82A8", border: "AFC2DD", track: "C3D0E4", onSolid: "FFFFFF",
}, TERM);
const THEME = {
  name: "X-AgentOS OpenAtom",
  colors: {
    dk1: HEX.text, lt1: HEX.white, dk2: HEX.muted, lt2: HEX.accentTint,
    accent1: HEX.accent, accent2: HEX.accentText, accent3: HEX.ok, accent4: HEX.bad,
    accent5: HEX.border, accent6: HEX.line, hlink: HEX.accentText, folHlink: HEX.muted,
  },
};
// 主题色名能覆盖的用主题色名，其余（文字用的深一档色、淡色填充）用十六进制。
const K = {
  text: "tx1", muted: "tx2", white: "bg1", accentTint: "bg2",
  accent: "accent1", accentText: "accent2", ok: "accent3", bad: "accent4", border: "accent5", line: "accent6",
  faint: HEX.faint, track: HEX.track,
  badText: HEX.badText, badTint: HEX.badTint, okText: HEX.okText, okTint: HEX.okTint,
  warn: HEX.warn, warnText: HEX.warnText, warnTint: HEX.warnTint,
  term: HEX.term, termBar: HEX.termBar, termLine: HEX.termLine,
  termText: HEX.termText, termMuted: HEX.termMuted, termGreen: HEX.termGreen,
  termBlue: HEX.termBlue, termPurple: HEX.termPurple, termAmber: HEX.termAmber, termRed: HEX.termRed,
};
// 每种状态色的三档：图形、文字、淡色填充。
const TONE = {
  bad: { fill: "bad", text: "badText", tint: "badTint" },
  ok: { fill: "ok", text: "okText", tint: "okTint" },
  warn: { fill: "warn", text: "warnText", tint: "warnTint" },
  accent: { fill: "accent", text: "accentText", tint: "accentTint" },
};

// 设计稿 4.2 的网格（13.33 × 7.5 坐标）。
const MX = 0.56;          // 左边
const CW = 12.42;         // 内容宽，到 12.98
const SAFE_R_X = 10.45;   // 右下角天际线：x 超过这里时，y 不能超过 SAFE_R_Y
const SAFE_R_Y = 5.70;
const STRIP_W = 11.72;     // 进度条宽，右端留给页码

const SECTIONS = {
  open: { title: "开场" },
  problem: { title: "问题" },
  method: { title: "做法" },
  proof: { title: "证明" },
  next: { title: "下一步" },
};
const STRIP = ["problem", "method", "proof", "next"];

// 开场三次失败的图标（设计稿 1.4），全场固定；三个要求的名字。
const FAIL = ["LuSquareArrowOutUpRight", "LuFileText", "LuGitFork"];
const NUM = ["①", "②", "③"];
const REQ = ["管得住", "收得回", "越传越窄"];
const COLS = ["只有审批", "审批 + Landlock", "X-AgentOS"];

// ---------------------------------------------------------------- 图标 ----
// 两遍构建：第一遍收集用到的 (图标, 颜色)，渲染成 PNG；第二遍真正写出。

const BLANK = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const ICON_DATA = {};
const ICON_REQ = new Set();

function iconData(name, hex) {
  if (!LU[name]) throw new Error("没有这个图标：" + name);
  const k = name + "|" + hex;
  if (ICON_DATA[k]) return ICON_DATA[k];
  ICON_REQ.add(k);
  return BLANK;
}

async function renderIcons() {
  for (const k of ICON_REQ) {
    if (ICON_DATA[k]) continue;
    const [name, hex] = k.split("|");
    const svg = renderToStaticMarkup(React.createElement(LU[name], { size: 256, color: "#" + hex }));
    ICON_DATA[k] = (await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64");
  }
}

// ---------------------------------------------------------------- 缩放 ----
// 所有 add* 都经过 wrap()：位置、尺寸、字号、线宽、圆角统一乘 2。

function scaleOpts(o) {
  if (!o || typeof o !== "object") return o;
  const r = Object.assign({}, o);
  for (const k of ["x", "y", "w", "h", "rectRadius", "fontSize",
    "dataLabelFontSize", "catAxisLabelFontSize", "valAxisLabelFontSize", "titleFontSize", "legendFontSize"]) {
    if (typeof r[k] === "number") r[k] *= SC;
  }
  if (typeof r.margin === "number") r.margin *= SC;
  if (Array.isArray(r.margin)) r.margin = r.margin.map((v) => v * SC);
  if (r.line && typeof r.line === "object") {
    r.line = Object.assign({}, r.line);
    if (typeof r.line.width === "number") r.line.width *= SC;
  }
  return r;
}

function scaleRuns(runs) {
  return Array.isArray(runs) ? runs.map((t) => ({ text: t.text, options: scaleOpts(t.options || {}) })) : runs;
}

function wrap(slide) {
  return {
    addText: (t, o) => slide.addText(scaleRuns(t), scaleOpts(o)),
    addShape: (shape, o) => slide.addShape(shape, scaleOpts(o)),
    addImage: (o) => slide.addImage(scaleOpts(o)),
    addChart: (type, data, o) => slide.addChart(type, data, scaleOpts(o)),
    addNotes: (n) => slide.addNotes(n),
  };
}

// ---------------------------------------------------------------- 工具 ----

let pres;
let objSeq;
let SEEN;
const oname = (p) => `${p}-${++objSeq}`;
const tone = (c) => K[c] || c;
const CJK = /([‘-‟…　-〿㐀-鿿＀-￯·→←└]+)/;

// 等宽文字里夹中文：中文段落换成黑体，其余用等宽。
function mixRuns(str, base) {
  return str.split(CJK).filter((p) => p !== "").map((p) => ({
    text: p,
    options: Object.assign({}, base, { fontFace: CJK.test(p) ? SANS : MONO }),
  }));
}

// 一段文字的一个 run：R("字", { color: "accent", bold: true })。
function R(t, o = {}) {
  const opt = {};
  if (o.color) opt.color = tone(o.color);
  if (o.bold !== undefined) opt.bold = o.bold;
  if (o.size) opt.fontSize = o.size;
  if (o.font) opt.fontFace = o.font;
  if (o.br) opt.breakLine = true;
  return { text: t, options: opt };
}

function text(s, content, o) {
  const runs = typeof content === "string" ? [{ text: content, options: { fontFace: o.font || SANS } }] : content;
  s.addText(runs, {
    x: o.x, y: o.y, w: o.w, h: o.h,
    fontFace: o.font || SANS, fontSize: o.size || 18,
    color: tone(o.color || "text"), bold: !!o.bold,
    strike: o.strike ? "sngStrike" : undefined,
    align: o.align || "left", valign: o.valign || "top",
    margin: 0, lineSpacingMultiple: o.lsm || 1.08,
    isTextBox: true, objectName: oname(o.name || "text"),
  });
}

function rect(s, x, y, w, h, fill, name = "rect") {
  s.addShape(pres.shapes.RECTANGLE, {
    x, y, w, h, fill: { color: tone(fill) }, line: { color: tone(fill), width: 0 }, objectName: oname(name),
  });
}

function dot(s, x, y, d, fill, name = "dot") {
  s.addShape(pres.shapes.OVAL, {
    x, y, w: d, h: d, fill: { color: tone(fill) }, line: { color: tone(fill), width: 0 }, objectName: oname(name),
  });
}

// 白色卡片：浅蓝底上的主要容器。
function panel(s, x, y, w, h, { border = "border", fill = "white", width = 1, dash, name = "panel", radius = 0.08,
  transparency } = {}) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: radius,
    fill: Object.assign({ color: tone(fill) }, transparency ? { transparency } : {}),
    line: Object.assign({ color: tone(border), width }, dash ? { dashType: dash } : {}),
    objectName: oname(name),
  });
}

function line(s, x1, y1, x2, y2, { color = "line", width = 1, dash, arrow = false } = {}) {
  s.addShape(pres.shapes.LINE, {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
    flipH: x2 < x1, flipV: y2 < y1,
    line: Object.assign({ color: tone(color), width }, arrow ? { endArrowType: "triangle" } : {},
      dash ? { dashType: dash } : {}),
    objectName: oname(arrow ? "arrow" : "line"),
  });
}
const arrow = (s, x1, y1, x2, y2, o = {}) => line(s, x1, y1, x2, y2, Object.assign({ color: "line", width: 1.5, arrow: true }, o));

// 一个图标。c 是色名（ok、bad……）或 6 位十六进制。
function icon(s, name, x, y, size, c = "text") {
  const hex = HEX[c] || c;
  s.addImage({ data: "image/png;base64," + iconData(name, hex), x, y, w: size, h: size,
    objectName: oname("icon-" + name), altText: name });
}

// 圆形图标徽章：淡色填充、同色描边；solid 时实心填色、图标反白（全页唯一的核心项）。
function badge(s, name, x, y, d, c = "accent", { solid = false } = {}) {
  const t = TONE[c] || { fill: c, text: c, tint: "white" };
  s.addShape(pres.shapes.OVAL, {
    x, y, w: d, h: d,
    fill: { color: solid ? tone(t.fill) : tone(t.tint) },
    line: { color: tone(t.fill), width: 1.25 },
    objectName: oname("badge"),
  });
  const p = d * 0.24;
  icon(s, name, x + p, y + p, d - 2 * p, solid ? HEX.onSolid : HEX[t.fill] || t.fill);
}

// ✓ / ✗ / ◐：绿色、红色、琥珀色的圆形图标。
function mark(s, state, x, y, size = 0.32) {
  const [name, c] = state === true ? ["LuCircleCheck", "ok"] : state === false ? ["LuCircleX", "bad"] : ["LuCircleAlert", "warn"];
  // c 是状态色名，图标用图形那一档
  icon(s, name, x, y, size, c);
}

function chipW(str, size = 14) {
  let w = 0;
  for (const ch of str) w += /[　-鿿＀-￯“”‘’]/.test(ch) ? size / 72 * 1.0 : size / 72 * 0.6;
  return w + 0.32;
}

// 胶囊标签，可带图标。state 为 ok / bad 时用该状态的淡色填充、描边和深一档的字；strike 划掉。返回宽度。
function chip(s, x, y, str, { h = 0.4, size = 13, c = "text", border = "border", iconName, iconTone, fill = "white",
  mono = false, strike = false, state } = {}) {
  if (state) { const t = TONE[state]; fill = t.tint; border = t.fill; c = t.text; }
  const extra = iconName ? h * 0.7 : 0;
  const w = chipW(str, size) + extra;
  panel(s, x, y, w, h, { border, fill, radius: h / 2, name: "chip" });
  if (iconName) icon(s, iconName, x + 0.14, y + h * 0.2, h * 0.6, iconTone || c);
  const runs = mono ? mixRuns(str, Object.assign({ fontSize: size, color: tone(c) }, strike ? { strike: "sngStrike" } : {}))
    : str;
  text(s, runs, { x: x + extra, y, w: w - extra, h, size, color: c, align: "center", valign: "middle", strike,
    font: mono ? MONO : SANS, name: "chip-text" });
  return w;
}

function chips(s, x, y, items, o = {}) {
  let cx = x;
  for (const it of items) {
    const [str, extra] = Array.isArray(it) ? it : [it, {}];
    cx += chip(s, cx, y, str, Object.assign({}, o, extra)) + (o.gap || 0.12);
  }
  return cx;
}

// KPI：一个大数字，下面一行小字。
function kpi(s, x, y, w, big, small, c = "accentText", size = 34) {
  text(s, big, { x, y, w, h: 0.62, size, bold: true, color: c, valign: "bottom", name: "kpi" });
  text(s, small, { x, y: y + 0.66, w, h: 0.32, size: 12, color: "muted", valign: "top", name: "kpi-label" });
}

// 虚线注释框：一句话说明“这个数字说明什么”。
function noteBox(s, x, y, w, h, content, { size = 13, color = "text" } = {}) {
  panel(s, x, y, w, h, { fill: "white", border: "line", dash: "dash", name: "note" });
  icon(s, "LuInfo", x + 0.16, y + h / 2 - 0.13, 0.26, "muted");
  text(s, content, { x: x + 0.54, y: y + 0.08, w: w - 0.68, h: h - 0.16, size, color, valign: "middle", lsm: 1.15,
    name: "note-text" });
}

// 深色终端窗口：圆角面板 + 标题栏（三个圆点和居中的窗口名）。
function terminalWindow(s, x, y, w, h, title, { size = 12 } = {}) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: 0.12,
    fill: { color: K.term }, line: { color: K.termLine, width: 1 }, objectName: oname("terminal"),
  });
  const bh = 0.42;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h: bh + 0.12, rectRadius: 0.12,
    fill: { color: K.termBar }, line: { color: K.termLine, width: 1 }, objectName: oname("terminal-bar"),
  });
  rect(s, x + 0.01, y + bh, w - 0.02, 0.14, "term", "terminal-bar-cut");
  line(s, x, y + bh, x + w, y + bh, { color: "termLine" });
  ["bad", "warn", "ok"].forEach((c, i) => dot(s, x + 0.22 + i * 0.27, y + bh / 2 - 0.07, 0.14, c, "terminal-dot"));
  text(s, mixRuns(title, { fontSize: size, color: K.termMuted }), { x: x + 1.1, y: y + 0.06, w: w - 2.2, h: bh - 0.12,
    size, color: "termMuted", font: MONO, align: "center", valign: "middle", name: "terminal-title" });
}

// 三列对照柱状图：一律比“漏了多少”。对照两列是红柱；X-AgentOS 是 0，不画柱子，底部写一个大的绿色 0。
function leakChart(s, { x, y, w, h, title, values, fmt, zero, labels = COLS, catSize = 13, titleSize = 14 }) {
  text(s, title, { x, y, w, h: 0.32, size: titleSize, bold: true, valign: "middle", name: "chart-title" });
  const cy = y + 0.36, ch = h - 0.36;
  const L = { x: 0.03, y: 0.15, w: 0.94, h: 0.65 };
  const max = Math.max(...values);
  // X-AgentOS 那一项留空（不是 0）：0 也会画出一条带描边的扁柱子
  s.addChart(pres.charts.BAR, [{ name: "漏掉", labels, values: [values[0], values[1], null] }], {
    // 柱子和别处一样：淡红填充、红色描边，不用整块深红（2026-11-26 审阅意见）
    x, y: cy, w, h: ch, barDir: "col", chartColors: [HEX.badBar], dataBorder: { pt: 1.5 * SC, color: HEX.bad },
    barGapWidthPct: 80, layout: L,
    showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: fmt,
    dataLabelColor: HEX.text, dataLabelFontSize: 16, dataLabelFontBold: true, dataLabelFontFace: SANS,
    catAxisLabelColor: HEX.muted, catAxisLabelFontSize: catSize, catAxisLabelFontFace: SANS,
    catAxisLineShow: true, catAxisLineColor: HEX.line,
    valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: max * 1.3,
    valGridLine: { style: "none" }, catGridLine: { style: "none" },
    plotArea: { fill: { color: HEX.white, transparency: 100 } }, chartArea: { fill: { color: HEX.white, transparency: 100 } },
    showLegend: false, objectName: oname("chart-leak"),
  });
  const px = x + w * (L.x + L.w * 5 / 6);
  const base = cy + ch * (L.y + L.h);
  text(s, zero, { x: px - 1.0, y: base - 0.72, w: 2.0, h: 0.7, size: 40, bold: true, color: "okText",
    align: "center", valign: "bottom", name: "chart-zero" });
}

// 四段进度条，在模板页头下面。key 为 null 时四段都不亮（目录页）。
function progress(s, key) {
  const gap = 0.12, sw = (STRIP_W - gap * 3) / 4;
  const cur = STRIP.indexOf(key);
  STRIP.forEach((k, i) => {
    const x = MX + i * (sw + gap);
    const c = i === cur ? "accentText" : i < cur ? "muted" : "faint";
    text(s, [R(`${i + 1}  `, { color: c }), R(SECTIONS[k].title, { color: c })],
      { x, y: 0.66, w: sw, h: 0.22, size: 10, bold: i === cur, color: c, valign: "middle", name: "progress-label" });
    rect(s, x, i === cur ? 0.89 : 0.9, sw, i === cur ? 0.045 : 0.025, i === cur ? "accent" : i < cur ? "line" : "track",
      "progress-bar");
  });
}

// 页脚来源：左边让开 Rust 标志，右边让开天际线；最多两行。
function source(s, str, str2) {
  const runs = [R("来源  ", { color: "text", bold: true }), R(str, str2 ? { br: true } : {})];
  if (str2) runs.push(R(str2));
  text(s, runs, { x: 1.68, y: 6.58, w: 8.72, h: 0.62, size: 9, color: "muted", valign: "middle", lsm: 1.15,
    name: "source" });
}

// 演讲者备注：讲稿、新词、过渡、数字出处。
function notes({ say = [], words = [], next, src = [] }) {
  const out = [];
  if (say.length) out.push("讲：", ...say.map((t) => "· " + t));
  if (words.length) out.push("", "新词：", ...words.map((t) => "· " + t));
  if (next) out.push("", "过渡：" + next);
  if (src.length) out.push("", "备注（不上屏）：", ...src.map((t) => "· " + t));
  return out.join("\n");
}

function section(key) {
  if (!SEEN[key]) { pres.addSection({ title: SECTIONS[key].title }); SEEN[key] = true; }
}

function content(key, title, n, { strip = true } = {}) {
  section(key);
  const raw = pres.addSlide({ masterName: "CONTENT", sectionTitle: SECTIONS[key].title });
  const s = wrap(raw);
  if (strip) progress(s, key);
  raw.addText(title, { placeholder: "title" });
  s.addNotes(typeof n === "string" ? n : notes(n));
  return s;
}

const want = (n) => !PAGES || PAGES.has(n);

// ---------------------------------------------------------------- 版式 ----
// 模板图片放在版式上，每页不重复插入（设计稿 4.1、第 7 节）。

function defineLayouts() {
  const img = (file, x, y, w, h) => ({ image: { path: path.join(TPL, file), x: Z(x), y: Z(y), w: Z(w), h: Z(h) } });

  // 题目页和感谢页：模板第 2、7 页的底，左上主办方两个 logo。
  pres.defineSlideMaster({
    title: "TITLE",
    background: { path: path.join(TPL, "title-bg.png") },
    objects: [img("logos-2.png", 0.75, 0.54, 3.52, 0.335)],
  });

  // 内容页：模板浅蓝底；页头三 logo 和活动横幅；左下 Rust 标志；右下天际线；标题占位符；页码。
  const background = { path: path.join(TPL, "content-bg.png") };
  pres.defineSlideMaster({
    title: "CONTENT",
    background,
    objects: [
      img("logos-3.png", 0.56, 0.30, 3.665, 0.235),
      img("banner.png", 7.505, 0.30, 5.475, 0.235),
      img("rust.png", 0.555, 6.575, 0.995, 0.61),
      img("skyline.png", 10.565, 5.845, 2.545, 1.525),
      { placeholder: { options: { name: "title", type: "title", x: Z(MX), y: Z(1.0), w: Z(CW), h: Z(0.58),
        fontFace: SANS, fontSize: Z(26), bold: true, color: K.text, align: "left", valign: "middle", margin: 0 }, text: "" } },
    ],
    slideNumber: { x: Z(12.38), y: Z(0.66), w: Z(0.6), h: Z(0.22), fontFace: SANS, fontSize: Z(10), color: HEX.muted,
      align: "right" },
  });
}

// =================================================================== 页面 ==

function slides() {
  // ---- P1 题目页（模板第 2 页的底）
  if (want(1)) {
    section("open");
    const s = wrap(pres.addSlide({ masterName: "TITLE", sectionTitle: SECTIONS.open.title }));
    text(s, "X-AgentOS", { x: 1.0, y: 1.25, w: 11.33, h: 0.95, size: 54, font: BLACK, color: "accent",
      align: "center", valign: "middle", name: "title-main" });
    text(s, "用 Rust 构建 AI 原生操作系统", { x: 1.0, y: 2.2, w: 11.33, h: 0.66, size: 32, font: BLACK,
      color: "text", align: "center", valign: "middle", name: "title-sub" });
    text(s, "把 Agent 的任务做成内核对象：Agent Task", { x: 1.0, y: 2.92, w: 11.33, h: 0.42, size: 18,
      color: "muted", align: "center", valign: "middle", name: "title-lead" });
    text(s, "演讲嘉宾：罗德斌", { x: 1.0, y: 3.42, w: 11.33, h: 0.38, size: 16, bold: true,
      align: "center", valign: "middle", name: "title-byline" });
    s.addNotes(notes({ say: ["不解释题目，直接说：“先讲一件事。”"] }));
  }

  // ---- P2 场景：批准了一条命令，然后想收回
  if (want(2)) {
    const s = content("open", "批准了一条命令，然后想收回", {
      say: [
        "先念对话。“这是 Claude Code、Codex 每天都在发生的事：一条命令批准了，命令很快返回，但它起的东西还在跑。”",
        "第一行先肯定：“今天的工具能叫停下一步。”",
        "后三行一行一句，念完停一下：“这三次失败请记住，最后会回来。”",
        "第 ② 行顺口说一句：“沙箱你从外面其实收不紧，得进程自己配合；就算它配合，已经打开的也照传。”",
        "“只能把机器上相关的进程一个个找出来杀掉吗？”",
      ],
      words: [
        "进程组：“shell 起的一组进程，Ctrl-C 就是杀这一组。”",
        "脱离进程组：“脚本调一下 setsid 就出去了，这是后台程序的标准写法。”",
      ],
      next: "今天分四段讲这件事。",
      src: [
        "第 ①②③ 步分别由 experiments/after-approval/ 的 E2、E1、E3 模拟，在 Ubuntu 24.04 / Linux 6.8 上跑“只有审批”和“审批 + Landlock”两种做法，结果相同。",
        "7.6 MB 是 E1 里 Landlock 一列的 7.55 MB；实验里是上传进程自己叠了一层“什么都不许”，这是 Landlock 配合时的最好情况。",
      ],
    }, { strip: false });

    // 左：终端样式的对话
    terminalWindow(s, MX, 1.75, 6.34, 4.6, "设想 · 一次 Agent 会话");
    const who = { you: ["你", "termBlue"], agent: ["Agent", "termPurple"], sub: ["子 Agent", "termAmber"] };
    const conv = [
      ["you", [R("> ", { color: "termMuted" }), R("把这批日志整理好，同步到共享盘")]],
      ["agent", [R("> ", { color: "termMuted" }), R("我派一个子 Agent 去同步")]],
      ["sub", [R("$ ", { color: "termGreen", font: MONO }), R("nohup ./sync.sh &", { font: MONO })]],
      ["sub", [R("$   ", { color: "termGreen", font: MONO }), R("← 命令返回了，脚本还在后台传", { color: "termAmber" })]],
      ["you", [R("> ", { color: "termMuted" }), R("停！它在传不该传的目录", { color: "termRed", bold: true })]],
    ];
    conv.forEach(([k, runs], i) => {
      const y = 2.55 + i * 0.7;
      const [name, c] = who[k];
      text(s, name, { x: 0.85, y, w: 1.2, h: 0.5, size: 15, color: c, bold: true, valign: "middle", name: "conv-who" });
      text(s, runs, { x: 2.05, y, w: 4.75, h: 0.5, size: 16, color: "termText", valign: "middle", name: "conv-line" });
    });

    // 右：你试了四件事
    text(s, "你试了四件事", { x: 7.3, y: 1.75, w: 5.68, h: 0.32, size: 14, color: "muted", valign: "middle" });
    const tries = [
      ["LuCirclePause", -1, [R("不再批准新命令")], "之后的命令停了", true],
      [FAIL[0], 0, [R("杀掉它的进程组")], "脚本早已脱离进程组，照传", false],
      [FAIL[1], 1, [R("收紧沙箱"), R("（还得进程自己配合）", { size: 12, color: "muted", bold: false })],
        "已经打开的文件照传", false],
      [FAIL[2], 2, [R("收回主 Agent 的权限")], "子 Agent 照用照跑", false],
    ];
    tries.forEach(([ic, k, act, res, ok], i) => {
      const x = 7.3, y = 2.15 + i * 0.9, w = 5.68, h = 0.8;
      const t = TONE[ok ? "ok" : "bad"];
      panel(s, x, y, w, h, { border: ok ? "border" : "bad", name: "try" });
      badge(s, ic, x + 0.16, y + 0.14, 0.52, ok ? "ok" : "bad");
      text(s, (k >= 0 ? [R(NUM[k] + " ", { color: "badText" })] : []).concat(act),
        { x: x + 0.84, y: y + 0.07, w: 4.1, h: 0.36, size: 16, bold: true, valign: "middle", name: "try-act" });
      text(s, res, { x: x + 0.84, y: y + 0.43, w: k === 1 ? 2.5 : 4.0, h: 0.3, size: 13, color: t.text,
        valign: "middle", name: "try-res" });
      if (k === 1) text(s, "2 秒 7.6 MB", { x: x + 3.35, y: y + 0.41, w: 1.7, h: 0.34, size: 15, bold: true,
        color: "badText", align: "right", valign: "middle", name: "try-kpi" });
      mark(s, ok, x + w - 0.5, y + h / 2 - 0.17, 0.34);
    });
    source(s, "场景是设想的，数字是实测的 · experiments/after-approval 的 E1 · Linux 6.8 + Landlock，2026-11-24");
  }

  // ---- P3 目录：今天分四段讲
  if (want(3)) {
    const s = content("open", "今天分四段讲", {
      say: ["一句话一段。", "“每页最上面那条，告诉你现在讲到哪。”这四个块就是之后每页顶部的进度条。"],
      next: "先看问题：今天是怎么管 Agent 的。",
    }, { strip: false });
    progress(s, null);
    const parts = [
      ["LuCircleHelp", "问题", "为什么收不回？"],
      ["LuCpu", "做法", "放进哪个内核，改了多少，怎么给、怎么收"],
      ["LuRuler", "证明", "三个要求，逐个实测"],
      ["LuSignpost", "下一步", "还缺什么"],
    ];
    const cw = 2.6, gap = 0.5, x0 = MX + (CW - (4 * cw + 3 * gap)) / 2, y = 2.0, h = 3.3;
    parts.forEach(([ic, t, q], i) => {
      const x = x0 + i * (cw + gap);
      panel(s, x, y, cw, h, { name: "toc-card" });
      text(s, String(i + 1), { x: x + 0.22, y: y + 0.15, w: 0.6, h: 0.42, size: 20, bold: true, color: "accentText",
        font: MONO, name: "toc-num" });
      badge(s, ic, x + (cw - 1.1) / 2, y + 0.5, 1.1, "accent");
      text(s, t, { x: x + 0.1, y: y + 1.8, w: cw - 0.2, h: 0.5, size: 24, bold: true, align: "center", valign: "middle",
        name: "toc-title" });
      text(s, q, { x: x + 0.2, y: y + 2.4, w: cw - 0.4, h: 0.7, size: 14, color: "muted", align: "center", lsm: 1.15,
        name: "toc-q" });
      if (i < 3) arrow(s, x + cw + 0.08, y + h / 2, x + cw + gap - 0.08, y + h / 2, { color: "accent", width: 2 });
    });
  }

  // ---- P4 今天怎么管 Agent
  if (want(4)) {
    const s = content("problem", "今天怎么管 Agent：审批在上，沙箱在下，中间没人管", {
      say: [
        "先夸两层：“审批懂语义，会问人，我们不做也做不过；沙箱很结实，绕不过去。”",
        "再指中间那条：“命令批准之后，审批看不见了；沙箱是进程启动时定的，改不了、收不回。开场的三次失败全在这条缝里。”",
      ],
      words: [
        "审批：“在 Agent 执行每个工具调用之前，判断该不该做：人点批准，或者 Claude Code 的 auto 模式让模型来判断。”",
        "沙箱：“进程能碰什么的边界：uid、Landlock、容器。”",
        "auto 模式：“Claude Code 里让一个模型代替人，判断每次工具调用该不该放行。”",
        "KAOS：“麒麟智能体操作系统。这里只说它也在审批这一层，不评价实现。”",
        "Landlock：“Linux 自带的沙箱，程序启动时给自己定规则，之后只能更紧。”",
      ],
      next: "拿开场那三次失败当尺子，量一量今天的办法。",
    });
    const bands = [
      { ic: "LuScale", name: "审批", desc: "判断该不该做", mid: ["Claude Code auto 模式", "Codex 审批", "KAOS"],
        ok: "看得懂命令", bad: "看不见命令批准之后" },
      { gap: true },
      { ic: "LuBox", name: "沙箱", desc: "进程能碰什么", mid: ["uid", "Landlock", "容器"],
        ok: "结实", bad: "启动时定死，只能更紧" },
    ];
    bands.forEach((b, i) => {
      const x = MX, y = 1.80 + i * 1.30, w = CW, h = 1.15;
      if (b.gap) {
        panel(s, x, y, w, h, { fill: "accentTint", border: "accent", dash: "dash", width: 2, name: "band-gap" });
        badge(s, "LuCircleDashed", x + 0.25, y + 0.245, 0.66, "accent");
        text(s, "放行之后", { x: x + 1.15, y, w: 2.7, h, size: 22, bold: true, color: "accentText", valign: "middle" });
        text(s, "谁来管？谁来收回？", { x: x + 3.85, y, w: 5.0, h, size: 22, bold: true, valign: "middle" });
        FAIL.forEach((ic, j) => badge(s, ic, x + 9.25 + j * 0.62, y + 0.16, 0.5, "bad"));
        text(s, "开场的三次失败都在这里", { x: x + 9.25, y: y + 0.72, w: 3.0, h: 0.32, size: 13, color: "accentText",
          valign: "middle" });
        return;
      }
      panel(s, x, y, w, h, { name: "band" });
      badge(s, b.ic, x + 0.25, y + 0.245, 0.66, "text");
      text(s, b.name, { x: x + 1.15, y: y + 0.17, w: 2.6, h: 0.44, size: 22, bold: true, valign: "middle" });
      text(s, b.desc, { x: x + 1.15, y: y + 0.62, w: 2.6, h: 0.34, size: 14, color: "muted", valign: "middle" });
      chips(s, x + 3.85, y + 0.375, b.mid, { size: 12, c: "text" });
      mark(s, true, x + 9.25, y + 0.2, 0.3);
      text(s, b.ok, { x: x + 9.65, y: y + 0.17, w: 2.7, h: 0.36, size: 14, valign: "middle" });
      mark(s, false, x + 9.25, y + 0.65, 0.3);
      text(s, b.bad, { x: x + 9.65, y: y + 0.62, w: 2.7, h: 0.36, size: 14, valign: "middle" });
    });
    source(s, "审批层举例：Claude Code 文档（auto 权限模式）、Codex CLI 文档（审批模式）");
  }

  // ---- P5 今天的办法凑不齐三个要求
  if (want(5)) {
    const s = content("problem", "今天的办法凑不齐三个要求，缺的是同一样东西", {
      say: [
        "定义三个要求，一行一句，对着开场的图标：“开场三次失败，就是三个要求：命令里每个进程都得管住；已经拿到手的也要能收回；子 Agent 拿到的只能更少，收一层下面全收。”",
        "左列：“只有审批，三个都做不到。它看的是命令，命令一批准，后面发生什么它看不见。”",
        "右列：“加上 Landlock，第一个大部分做得到，它在内核里按文件本身判断，很结实。但后两个做不到：Landlock 是给传统应用设计的，锁是进程给自己上的，启动时定好、只能更紧，已经打开的不受影响，已经在跑的子进程也管不到。委托方从外面握不住它。”",
        "“这不是 Landlock 的缺陷，它的目标本来就是这个。只是 Agent 的权限是人给的，人要能从外面收回。”",
        "指表下那行：“有人在用户态按路径名检查系统调用，连第一个都做不到：它检查的是路径名，内核用的是文件，中间名字可以被换掉。”一句带过。",
        "指页底：“两列失败的原因不一样，但缺的是同一样东西：一个主人。”",
        "有人问 cgroup：“cgroup 最像：外部能管、有层级、跟着进程。但它本身只管资源份额，不管能碰哪个文件、连哪个地址；要它管，得往内核里再挂检查程序，那就是下一段会讲的‘挂在 Linux 内核上’。”",
      ],
      words: [
        "三个要求：管得住、收得回、越传越窄，用上面那句讲。",
        "偷换路径（只在被问到时讲）：“检查时 /workspace/a 是个普通文件，检查完、真正打开之前，把它换成指向 /etc/passwd 的链接。”",
      ],
      next: "这个主人，就是我们要造的东西。",
      src: [
        "只有审批 / 审批 + Landlock 两列来自 experiments/after-approval/：① 管得住是 E5（只有审批 0/20 拦住；Landlock 15/20，漏的 5 个是 Linux 6.8 还不管的网络通道）；② 收得回是 E1（收回后 2 秒又传出 7.56 / 7.55 MB）；③ 越传越窄是 E3（收回中间一层后，下面 8 项里只有审批 8 项照用、Landlock 6 项照用）。具体数字放在证明段，这里只放 ✓/✗。",
        "“◐ 大部分拦得住”：Landlock 在文件、程序执行上和我们打平，网络通道 6.8 版还不全。",
        "“越传越窄”Landlock 只做到一半：子进程只能更窄（两边打平），收中间一层管不到已经在跑的子进程。",
        "用户态监管：范围只说“按路径名检查”的做法。Sandlock 这类做法（静态规则交给 Landlock 按文件判断，监管进程用 pidfd_getfd 自己打开文件）避开了偷换路径，被问到时承认；它仍然收不回，原因和 Landlock 一样。我们测的是 seccomp-notify 监管进程按路径判断，三种绕过（openat2、路径 TOCTOU、孤儿进程）都没拦住；偷换路径同一个测试跑两次，各偷换 2 万次，监管放行的里面 46%、48% 实际打开了 secret。Landlock 四轮 26 万次，0 次逃逸。",
        "实验里 Landlock 的“收回”是让每个进程自己再叠一层“什么都不许”，这是它配合时的最好情况。",
        "cgroup 那句是口头答，不上屏；出处是 Linux 内核文档 Documentation/admin-guide/cgroup-v2.rst。说的是“现有的系统都没做到从外面收回”，不说“Linux 做不到”。",
      ],
    });
    // 表：第一列要求，后两列今天的两种做法
    const x0 = MX, c0 = 4.9, c1 = 3.55, c2 = 3.95, gap = 0.0;
    const xs = [x0, x0 + c0, x0 + c0 + c1];
    const ws = [c0, c1, c2];
    const right = x0 + c0 + c1 + c2;
    [["LuScale", "只有审批"], ["LuShield", "审批 + Landlock"]].forEach(([ic, t], j) => {
      const x = xs[j + 1];
      icon(s, ic, x + ws[j + 1] / 2 - 0.85, 1.84, 0.28, HEX.accentText);
      text(s, t, { x: x + ws[j + 1] / 2 - 0.5, y: 1.80, w: 1.9, h: 0.36, size: 14, bold: true, color: "accentText",
        valign: "middle", name: "p5-col" });
    });
    const rows = [
      ["管得住", "命令里每个进程、每条路", [false, "只看得见命令"], ["half", "大部分拦得住"]],
      ["收得回", "已经拿到手的也失效", [false, "只能停以后的调用"], [false, "已经打开的照用"]],
      ["越传越窄", "收一层，下面全收", [false, "下面照用"], [false, "已经在跑的下面照用"]],
    ];
    rows.forEach(([req, def, a, b], i) => {
      const y = 2.30 + i * 0.72, h = 0.64;
      panel(s, x0, y, right - x0, h, { name: "p5-row" });
      badge(s, FAIL[i], x0 + 0.16, y + 0.11, 0.42, "bad");
      text(s, req, { x: x0 + 0.72, y, w: 1.35, h, size: 17, bold: true, valign: "middle", name: "p5-req" });
      text(s, def, { x: x0 + 2.05, y, w: c0 - 2.1, h, size: 13, color: "muted", valign: "middle", name: "p5-def" });
      [a, b].forEach(([state, note], j) => {
        const x = xs[j + 1];
        const t = TONE[state === true ? "ok" : state === false ? "bad" : "warn"];
        // 淡色药丸打底，图标用图形色，字用深一档
        panel(s, x + 0.14, y + 0.1, ws[j + 1] - 0.28, h - 0.2, { fill: t.tint, border: t.tint, radius: (h - 0.2) / 2,
          name: "p5-pill" });
        mark(s, state === "half" ? null : state, x + 0.3, y + h / 2 - 0.15, 0.3);
        text(s, note, { x: x + 0.72, y, w: ws[j + 1] - 0.9, h, size: 14, color: t.text, bold: true, valign: "middle",
          name: "p5-cell" });
      });
    });
    // “为什么”一行：根因
    const yw = 4.48, hw = 0.62;
    panel(s, x0, yw, right - x0, hw, { border: "accent", width: 1.5, fill: "accentTint", name: "p5-why" });
    text(s, "为什么", { x: x0 + 0.72, y: yw, w: 2, h: hw, size: 17, bold: true, color: "accentText", valign: "middle" });
    text(s, "看的是命令，不是效果", { x: xs[1] + 0.3, y: yw, w: c1 - 0.4, h: hw, size: 14, bold: true,
      valign: "middle", name: "p5-why-a" });
    text(s, "锁是进程给自己上的，委托方握不住", { x: xs[2] + 0.3, y: yw, w: c2 - 0.4, h: hw, size: 14, bold: true,
      valign: "middle", name: "p5-why-b" });
    // 表下一行小字：用户态监管
    icon(s, "LuInfo", x0 + 0.02, 5.24, 0.24, "muted");
    text(s, "只在用户态按路径名检查也不行：检查完路径可以被偷换，放行的近一半越界。",
      { x: x0 + 0.34, y: 5.2, w: 9.6, h: 0.32, size: 12, color: "muted", valign: "middle", name: "p5-userspace" });
    // 页底大字
    text(s, [R("缺的是一个主人："), R("从外面握得住，跟着委托走，能一层层往下分。", { color: "accentText" })],
      { x: x0, y: 5.66, w: 9.8, h: 0.5, size: 20, bold: true, valign: "middle", name: "p5-bottom" });
    source(s, "experiments/after-approval：① E5，② E1，③ E3 · Linux 6.8，2026-11-24",
      "用户态监管：experiments/linux-enforcement-baseline，2026-11-12 · 检查和使用不同步见 man-pages 的 SECCOMP_USER_NOTIF_FLAG_CONTINUE");
  }

  // ---- P6 AI 原生：权限的主人，是 Agent Task
  if (want(6)) {
    const s = content("problem", "AI 原生：权限的主人，是 Agent Task", {
      say: [
        "“操作系统一直在回答‘权限给谁’：先给用户，后来给程序，Landlock 让进程给自己。这三级都是为传统应用设计的：程序以用户的身份运行，最多在用户的权限之内再收紧。Agent 来了，权限属于人委托给它的一次任务：谁委托、给了什么、什么时候收回，都由委托方决定。我们把这次任务做成内核里的一个对象，叫 Agent Task。”",
        "三条性质一句带过：“刚才那三个要求，由它一个对象承担。”",
        "“注意，Agent Task 不是模型。模型在外面做判断，Agent Task 里跑的是它起的普通进程。”",
        "主动说不争的三件事：“该不该做，是审批的事；细粒度规则，Landlock 更强；误删撤回，overlayfs 和快照也能做。我们只争这三个要求。”",
        "时间够时加一句：“不是说以前没有细分权限、没有动态权限：SELinux 极细，Android 能在运行时收回权限，但会结束应用。缺的是以任务为主体、由委托方掌握它的生死。”",
      ],
      words: [
        "Agent Task：“人委托给 Agent 的一次任务，做成了内核对象：它是权限的主人，任务里跑的进程都归它管。”讲的时候可以简称“任务”，派生出来的叫“子任务”。",
        "已经拿到手的：“收回之前就打开的文件、连上的连接、建好的共享内存。”",
      ],
      next: "这个主人在哪里做？",
    });
    // 上：四级台阶，前三级是为传统应用设计的
    const sw = 2.92, sg = 0.15;
    const tradEnd = MX + 3 * sw + 2 * sg;
    text(s, [R("权限给谁　", { color: "muted" }), R("传统应用：", { bold: true }),
      R("权限跟着用户走，程序只能在用户的权限之内给自己收紧", { color: "muted" })],
      { x: MX, y: 1.72, w: tradEnd - MX, h: 0.32, size: 13, valign: "middle", name: "p6-traditional" });
    line(s, MX, 2.1, tradEnd, 2.1, { width: 1 });
    line(s, MX, 2.1, MX, 2.2, { width: 1 });
    line(s, tradEnd, 2.1, tradEnd, 2.2, { width: 1 });
    const steps = [
      ["LuUser", "用户", "uid"],
      ["LuAppWindow", "程序", "SELinux · Android 应用"],
      ["LuCpu", "进程自己", "Landlock：\n进程给自己上锁"],
      ["LuBot", "Agent Task", "为 AI 设计：\n权限来自一次委托，\n委托方随时收回"],
    ];
    steps.forEach(([ic, n, sub], i) => {
      const x = MX + i * (sw + sg), y = 2.85 - i * 0.26, h = 1.22, top = i === 3;
      panel(s, x, y, sw, h, { fill: top ? "accent" : "white", border: top ? "accent" : "border", name: "step" });
      if (top) {
        dot(s, x + 0.16, y + 0.2, 0.6, "white", "badge");
        icon(s, ic, x + 0.3, y + 0.34, 0.32, "accent");
      } else badge(s, ic, x + 0.16, y + 0.2, 0.6, "text");
      text(s, n, { x: x + 0.88, y: y + 0.1, w: sw - 0.98, h: 0.4, size: 17, bold: true, color: top ? "white" : "text",
        valign: "middle", font: top ? MONO : SANS, name: "step-name" });
      text(s, sub, { x: x + 0.88, y: y + 0.47, w: sw - 0.98, h: 0.6, size: 12, color: top ? "white" : "muted",
        name: "step-sub" });
    });
    // 下：Agent Task 的定义和三条性质
    const dy = 4.25, dh = 1.42;
    panel(s, MX, dy, CW, dh, { border: "accent", width: 1.5, name: "p6-def" });
    text(s, [R("Agent Task", { color: "accentText", font: MONO }), R(" = 人委托给 Agent 的一次任务，做成内核对象")],
      { x: MX + 0.25, y: dy + 0.1, w: CW - 0.5, h: 0.42, size: 17, bold: true, valign: "middle", name: "p6-def-h" });
    const props = [
      "进程一出生就在任务里，\n怎么脱离进程组也还在",
      "开关在委托方手里，\n收回时已经拿到手的一起失效",
      "派生只能更窄，\n收一层，下面整棵失效",
    ];
    const pw = (CW - 0.5) / 3;
    props.forEach((p, i) => {
      const x = MX + 0.25 + i * pw;
      badge(s, FAIL[i], x, dy + 0.62, 0.46, "accent");
      text(s, [R(NUM[i] + " " + REQ[i], { bold: true, color: "accentText", size: 14, br: true }), R(p, { color: "muted" })],
        { x: x + 0.58, y: dy + 0.56, w: pw - 0.72, h: 0.8, size: 12, lsm: 1.1, name: "p6-prop" });
    });
  }

  // ================================================================ 做法 ==

  // ---- P7 在哪个内核里做
  if (want(7)) {
    const s = content("method", "在哪个内核里做：Linux 上收不回，换内核要重写软件，所以改 X-Kernel", {
      say: [
        "“检查得放在内核里，前面已经看到了。那放进哪个内核？有三条路。”",
        "第一行：“第一条是在现成的 Linux 内核上加装检查。比如 Sandlock，就是 Landlock 加 seccomp：开跑时给进程上锁，每个文件、每个连接都看得见。但锁是进程自己上的，和刚才讲的 Landlock 一样，外面收不回。用 eBPF 做的几个也一样：规则开跑前装好，之后只能更紧。”",
        "有人追问“那给它们加上收回不就行了”：“要收回已经拿到手的，得认得出这次委托的所有进程，每次读写都再查一遍，还要能一层层往下收。做全了，就是在 Linux 外面再造一个 Agent Task。”",
        "第二行：“第二条是干脆换一个内核，叫能力内核：每个权限像一把钥匙，收回钥匙，用它配出来的钥匙一起失效，所以天生能收回。华为的 Agate 就是这条路，今年 SOSP 的 Agent 操作系统研讨会上发的。代价是现有软件得重写。所以我们不说只有我们能收回。”",
        "第三行：“我们走第三条：改一个兼容 Linux 的内核。X-Kernel 是 Rust 写的，bash、busybox 原样能跑，又是一个个组件拼起来的，可以只改该改的地方。改了多少，下一页就看。”",
      ],
      words: [
        "Sandlock：“一个开源的 Agent 沙箱，用的就是 Landlock 加 seccomp。”",
        "能力内核：“每个权限像一把钥匙，收回钥匙，用它配出来的钥匙一起失效。seL4 是代表。”英文是 capability，不要说成 ability：ability 在鸿蒙里指应用组件，会听岔。",
        "Agate：“华为做的一个能力内核，专门给 Agent 用。”",
        "eBPF（只在被问到时讲，不上屏）：“Linux 允许往内核里挂一小段检查程序。”",
      ],
      next: "在 X-Kernel 里做，改了多少？",
      src: [
        "第一行屏幕上写 Sandlock，同一类还有 ContractWarden（eBPF 安全模块，人批准的“合同”在任务开跑前装好，之后只会单调收紧）和 ActPlane（eBPF，开跑前的规则不能削弱，之后 Agent 自己只能再加规则）；第二行是 Agate。“收得回”一列按 related-work/README.md 的对比矩阵“从外部撤销”一行：只有 X-AgentOS 和 Agate 是 ✅，第一行这三个都是 ❌。",
        "口径：不说“Linux 做不到”，说“现有的都没做；真要做全，等于再造一个 Agent Task”。ContractWarden 是最直接的对手（它在 Linux 上做到了开跑前绑定、单调收窄、按对象判断），被问到时正面承认。",
        "放在 Agent 程序里的做法（Progent arXiv 2504.11703、CaMeL 2503.18813、PORTICO 2606.22504）不上屏：它们和 P4 的审批是同一层。被问到时口头说：“CaMeL 在工具接口上做得很好，但一条 bash 命令交出去以后，里面起了什么进程、开了什么文件，它就看不见了。”",
        "“能力内核”就是能力微内核（capability microkernel），屏幕上省掉“微”字。",
        "Agate 的作者是 Zhao Wei、Bin Fang（华为），AgenticOS Workshop @ SOSP 2026；页脚只写会议，作者放这里。",
        "X-Kernel：工作区 183 个 Rust 包（cargo metadata --no-deps 统计，2026-11-26），.rs 文件约 76 万行；支持 AArch64、x86_64、RISC-V 64、LoongArch64，出处是 x-kernel/README.md。",
      ],
    });
    const c0 = 5.3, cw = (CW - c0) / 2;
    const colX = [MX + c0, MX + c0 + cw];
    text(s, "放进哪个内核", { x: MX + 0.2, y: 1.8, w: 3.0, h: 0.56, size: 13, color: "muted", valign: "middle" });
    [["收得回", "能从外面收回"], ["现有程序直接跑", "bash、busybox 不用改"]].forEach(([t, sub], j) => {
      text(s, [R(t, { bold: true, color: "accentText", size: 15, br: true }), R(sub, { color: "muted" })],
        { x: colX[j], y: 1.78, w: cw, h: 0.6, size: 12, align: "center", valign: "middle", lsm: 1.1, name: "k-col" });
    });
    const rows = [
      ["LuLayers", "挂在 Linux 内核上：Sandlock", "Landlock + seccomp，开跑时给进程上锁",
        [[false, "和 Landlock 一样，外面收不回"], [true, ""]]],
      ["LuKeyRound", "换一个能力内核：华为 Agate", "权限像钥匙，收回钥匙一起失效", [[true, ""], [false, "软件得重写"]]],
      ["LuCog", "改一个兼容 Linux 的内核（我们）", "X-Kernel 里加 Agent Task", [[true, ""], [true, ""]]],
    ];
    rows.forEach(([ic, n, how, cells], i) => {
      const y = 2.45 + i * 0.92, h = 0.8, us = i === 2;
      panel(s, MX, y, CW, h, { border: us ? "accent" : "border", width: us ? 2 : 1, name: "k-row" });
      badge(s, ic, MX + 0.18, y + 0.15, 0.5, us ? "accent" : "text");
      text(s, n, { x: MX + 0.85, y: y + 0.07, w: c0 - 0.95, h: 0.38, size: 16, bold: true,
        color: us ? "accentText" : "text", valign: "middle", name: "k-name" });
      text(s, how, { x: MX + 0.85, y: y + 0.45, w: c0 - 0.95, h: 0.28, size: 12, color: "muted", valign: "middle",
        name: "k-how" });
      cells.forEach(([ok, note], j) => {
        const t = TONE[ok ? "ok" : "bad"];
        const px = colX[j] + 0.14, pw = cw - 0.28, py = y + 0.12, ph = h - 0.24;
        panel(s, px, py, pw, ph, { fill: t.tint, border: t.tint, radius: ph / 2, name: "k-pill" });
        if (note) {
          mark(s, ok, px + 0.16, py + ph / 2 - 0.15, 0.3);
          text(s, note, { x: px + 0.56, y: py, w: pw - 0.66, h: ph, size: 12, bold: true, color: t.text,
            valign: "middle", name: "k-cell" });
        } else mark(s, ok, px + pw / 2 - 0.16, py + ph / 2 - 0.16, 0.32);
      });
    });
    text(s, "X-Kernel", { x: MX, y: 5.38, w: 1.3, h: 0.42, size: 15, bold: true, color: "accentText", font: MONO,
      valign: "middle" });
    chips(s, MX + 1.35, 5.38, [
      ["Rust 写的内核", { iconName: "LuCog" }],
      ["bash、busybox 这些现有程序不用改", { iconName: "LuSquareTerminal" }],
      ["183 个组件，只改该改的", { iconName: "LuBoxes" }],
    ], { size: 12, h: 0.42, gap: 0.12, iconTone: HEX.accent });
    source(s, "Sandlock：arXiv 2605.26298（Agentic OS Workshop @ ASPLOS 2026）· 华为 Agate：AgenticOS Workshop @ SOSP 2026",
      "对比依据 related-work/README.md · 组件数：x-kernel 工作区 cargo metadata 统计，2026-11-26");
  }

  // ---- P8 代价：功能装进独立 crate，主线只加挂钩
  if (want(8)) {
    const s = content("method", "代价：功能装进独立 crate，主线只加挂钩", {
      say: [
        "“在 X-Kernel 上加 Agent Task 这样一个跨进程、文件、网络的功能，做法是：新写的逻辑放进独立的 crate，主线里只在每个子系统的入口挂一个钩子，启动时由新 crate 把检查注册进去。”",
        "“Agent Task 本身 2643 行，主线只动 902 行，而且都是挂钩和接口。暂存区和提交是附带的，给人审用，后面讲收回时会碰到。审主线的人只要看这些挂钩；权限规则全在一个 crate 里，审它一处就够了。”",
        "“组件化是 X-Kernel 本来的设计，不是我们的贡献。我们证明的是：在这种结构上加一个跨子系统的语义，代价有多小。这也是题目里‘用 Rust 构建’的原因：Rust 把规则写进类型，违反规则的代码通不过编译。”",
        "“跑起来慢多少，讲到每个机制时一起说。”",
      ],
      words: ["挂钩：“主线代码里留的一个检查点，自己不做判断，问注册进来的模块。”"],
      next: "东西放进去了，整个系统怎么分工？",
      src: [
        "实测方法：在 x-kernel/ 里运行 git diff --numstat 6335cbe7 -- . ':!uapps' ':!docs'，只算代码，不含单元测试、文档和 Cargo.lock（2026-11-26，拆出 kagent 之后的工作区）。",
        "新组件 3690 = kagent 2643（task.rs 1909、syscall.rs 640 即 agent_ctl、lib.rs 37、Cargo.toml 42，另有 2026-11-26 修复的十几行）+ 暂存区 fs/overlay 634 + 提交 fs/transaction 413。",
        "主线 902 = 文件系统 kvfs 485（检查接口 access_policy.rs 303 + 调用点 182）、进程 kprocess 247（TaskAuthority 接口 153 + fork 等挂钩 94）、系统调用 ksyscall 78（agent_ctl 转发）、其余 8 个 crate 各一两处调用点共 86、工作区 Cargo.toml 6。",
        "拆分前估的是新组件约 3700、主线约 800；主线多出的约 100 行是进程模块里新加的 TaskAuthority 接口。拆分前任务本身 3882 行在进程模块和系统调用里（含测试和文档）。",
        "卡片对应的代码：Process 的权限字段是 Arc<dyn TaskAuthority>，不是 Option；没有父进程的进程默认 UnrestrictedAuthority，任务里的进程是 AgentTaskIdentity。文件系统只定义 OpenAccessPolicy / Authority，任务模块启动时注册实现。",
        "另外两条没上屏：“谁给的”只能写一次（klazy::Once）；记的是弱引用，文件系统卸载不会被权限挡住。每个 unsafe 块带安全说明。",
        "单元测试数不上屏：现阶段说服力不够，有人问再口头说。",
      ],
    });
    const LX = MX, LW = 7.64;
    // 上：新增的组件，一个外框包住三个 crate
    const oy = 1.75, oh = 1.55;
    panel(s, LX, oy, LW, oh, { border: "accent", width: 2, name: "p8-new" });
    text(s, [R("新增：Agent Task 组件（独立于主线）", { bold: true }), R("　3,690 行", { color: "accentText", bold: true })],
      { x: LX + 0.2, y: oy + 0.08, w: LW - 0.4, h: 0.36, size: 15, valign: "middle", name: "p8-new-h" });
    const crates = [
      ["kagent", "Agent Task 本身", "2,643 行", 2.2, true],
      ["overlay", "暂存区（附带，给人审）", "634 行", 2.65, false],
      ["transaction", "提交与撤回（附带）", "413 行", 2.29, false],
    ];
    let cx = LX + 0.15;
    const cy = oy + 0.5, ch = 0.92;
    crates.forEach(([name, role, n, w, core]) => {
      panel(s, cx, cy, w, ch, { fill: core ? "accent" : "accentTint", border: core ? "accent" : "border",
        name: "p8-crate" });
      text(s, name, { x: cx + 0.16, y: cy + 0.05, w: w - 0.3, h: 0.34, size: 15, bold: true, font: MONO,
        color: core ? "white" : "accentText", valign: "middle", name: "p8-crate-name" });
      text(s, role, { x: cx + 0.16, y: cy + 0.38, w: w - 0.3, h: 0.26, size: 12, color: core ? "white" : "text",
        valign: "middle", name: "p8-crate-role" });
      text(s, n, { x: cx + 0.16, y: cy + 0.63, w: w - 0.3, h: 0.24, size: 11, color: core ? "white" : "muted",
        valign: "middle", name: "p8-crate-n" });
      cx += w + 0.1;
    });
    // 中：启动时注册
    const ax = LX + LW / 2;
    arrow(s, ax, oy + oh + 0.03, ax, 3.72, { color: "accent", width: 2 });
    text(s, "启动时把检查注册进去", { x: ax + 0.15, y: oy + oh + 0.06, w: 2.6, h: 0.32, size: 12, color: "accentText",
      valign: "middle", name: "p8-register" });
    // 下：主线
    const my = 3.75, mh = 2.6;
    panel(s, LX, my, LW, mh, { border: "line", name: "p8-main" });
    text(s, [R("X-Kernel 主线（已有 crate）", { bold: true }), R("　只加挂钩和接口，902 行", { color: "okText", bold: true })],
      { x: LX + 0.22, y: my + 0.1, w: LW - 0.4, h: 0.38, size: 15, valign: "middle", name: "p8-main-h" });
    const subs = ["进程", "系统调用", "文件系统", "网络", "内存", "程序执行", "命名空间", "文件描述符"];
    const sbw = (LW - 0.44 - 3 * 0.14) / 4, sbh = 0.8;
    subs.forEach((t, i) => {
      const x = LX + 0.22 + (i % 4) * (sbw + 0.14), y = my + 0.62 + Math.floor(i / 4) * (sbh + 0.16);
      panel(s, x, y, sbw, sbh, { fill: "accentTint", border: "border", name: "p8-sub" });
      icon(s, "LuAnchor", x + 0.14, y + sbh / 2 - 0.13, 0.26, "accent");
      text(s, t, { x: x + 0.48, y, w: sbw - 0.52, h: sbh, size: 14, valign: "middle", name: "p8-sub-t" });
    });
    // 右：组件化的好处
    text(s, "组件化的好处", { x: 8.6, y: 1.75, w: 4.38, h: 0.32, size: 14, color: "muted", valign: "middle" });
    [["LuMinimize2", "侵入小", "主线只加挂钩，功能都在新 crate 里"],
      ["LuSearchCheck", "好审计", "审主线只看挂钩，权限规则集中在一处"],
      ["LuShieldCheck", "编译器把关", "每个进程都必须带一个权限对象，少写一行编译不过"]].forEach(([ic, t, d], i) => {
      const y = 2.15 + i * 1.18, h = 1.06;
      panel(s, 8.6, y, 4.38, h, { name: "p8-card" });
      badge(s, ic, 8.78, y + h / 2 - 0.3, 0.6, "accent");
      text(s, t, { x: 9.55, y: y + 0.1, w: 3.3, h: 0.38, size: 17, bold: true, valign: "middle", name: "p8-card-t" });
      text(s, d, { x: 9.55, y: y + 0.48, w: 3.3, h: 0.5, size: 12, color: "muted", lsm: 1.1, name: "p8-card-d" });
    });
    source(s, "行数：x-kernel 里 git diff --numstat 6335cbe7，只算代码（不含测试、文档、uapps、Cargo.lock），2026-11-26 拆出 kagent 之后的工作区");
  }

  // ---- P9 分工：插件判断，Broker 下发，内核执行
  if (want(9)) {
    const s = content("method", "分工：插件判断，Broker 下发，内核执行", {
      say: [
        "“最上面是 Agent 这一侧，跑在宿主机上。我们用的 Agent 是 Pi，一个开源的命令行编程 Agent，和 Claude Code 同类。Pi 本身不改，只是把它的工具层换成转发：每次读文件、跑命令，都转到 X-Kernel 上去执行。”",
        "“审批做成了 Pi 的插件：每次工具调用之前，它判断该不该做，还决定这一次给多少，连同调用一起交给 Broker。”",
        "“Broker 替人开任务、收任务，开关只在它手里。模型和它在 X-Kernel 里起的进程，就算拿到 shell，也出不了任务、关不掉检查。”",
        "“插件在宿主机这一侧，和今天 Claude Code 的审批在同一个位置。它给的清单只能比会话窄，判断宽了内核也不会多给。”",
        "“我们不替代审批，而是给它一组它自己做不到的原语。这是操作系统‘策略与机制分离’的老原则。”",
        "“换别的 Agent，也是这两块：找到它‘工具调用之前’的钩子，比如 Claude Code 的 PreToolUse。”",
      ],
      words: [
        "Pi：“一个开源的命令行编程 Agent，和 Claude Code 同类。”",
        "审批插件：“跑在 Agent 宿主机这一侧的审批：每次工具调用之前判断该不该做、给多少。”",
        "Broker：“X-Kernel 上的一个普通程序，替人创建任务、收回任务。”",
      ],
      next: "中间那个任务里装着什么？怎么给、怎么收？",
      src: [
        "Pi 是 pi_agent_rust 0.8.0；适配器是 xagent-pi/，Broker 是 x-kernel/uapps/agent-broker；出处：xagent-pi/docs/design.md。",
        "插件通过 pi.exec 调 xagent-pi ctl，不改 Pi 的源码；清单交不上就不放行。",
        "宿主机这一侧（Pi 外壳、插件、xagent-pi ctl）是可信的一侧，和 Claude Code、Codex 的审批所在位置相同；不可信的是模型的输出，以及它在 X-Kernel 里起的进程。",
      ],
    });
    const AX = MX, AW = 7.04;
    // 宿主机：可信的一侧
    const hy = 1.75, hh = 1.0;
    panel(s, AX, hy, AW, hh, { fill: "accentTint", border: "accent", width: 1.25, name: "p9-host" });
    text(s, "宿主机 · 可信的一侧", { x: AX + 0.18, y: hy + 0.05, w: 3.0, h: 0.26, size: 11, bold: true,
      color: "accentText", valign: "middle", name: "p9-host-tag" });
    const cy = hy + 0.34, chh = 0.56;
    panel(s, AX + 0.15, cy, 2.4, chh, { name: "p9-pi" });
    badge(s, "LuBot", AX + 0.27, cy + 0.08, 0.4, "text");
    text(s, [R("Pi", { bold: true }), R("（Agent）", { color: "muted" })], { x: AX + 0.77, y: cy, w: 1.7, h: chh,
      size: 15, valign: "middle", name: "p9-pi-t" });
    panel(s, AX + 2.67, cy, AW - 2.82, chh, { border: "accent", name: "p9-plugin" });
    badge(s, "LuScale", AX + 2.79, cy + 0.08, 0.4, "accent");
    text(s, [R("审批插件", { bold: true }), R("：判断该不该做、给多少", { color: "muted" })],
      { x: AX + 3.29, y: cy, w: AW - 3.5, h: chh, size: 14, valign: "middle", name: "p9-plugin-t" });
    arrow(s, AX + 0.6, hy + hh + 0.02, AX + 0.6, 3.43, { width: 1.5 });
    text(s, "每次工具调用，连同这一次的清单，转发下去", { x: AX + 0.85, y: 2.8, w: 5.5, h: 0.3, size: 12,
      color: "muted", valign: "middle", name: "p9-link" });
    // X-Kernel 这一侧
    panel(s, AX, 3.15, AW, 3.2, { border: "line", dash: "dash", fill: "white", transparency: 100, name: "p9-xkernel" });
    text(s, "X-Kernel", { x: AX + AW - 1.6, y: 3.2, w: 1.45, h: 0.26, size: 11, bold: true, color: "muted",
      font: MONO, align: "right", valign: "middle", name: "p9-xk-tag" });
    const layers = [
      ["LuCog", "Broker", "把“给什么”交给内核", "普通程序", false, 3.45, 0.68, "agent_ctl"],
      ["LuCpu", "Agent Task", "管得住 · 收得回 · 越传越窄", "内核对象", true, 4.48, 0.72, ""],
      ["LuSquareTerminal", "bash、busybox……", "原样不改", "", false, 5.55, 0.62, ""],
    ];
    const LBX = AX + 0.2, LBW = AW - 0.4;
    layers.forEach(([ic, n, role, where, core, y, h, link], i) => {
      panel(s, LBX, y, LBW, h, { fill: core ? "accent" : "white", border: core ? "accent" : "border", name: "p9-layer" });
      if (core) {
        dot(s, LBX + 0.15, y + h / 2 - 0.22, 0.44, "white", "badge");
        icon(s, ic, LBX + 0.25, y + h / 2 - 0.12, 0.24, "accent");
      } else badge(s, ic, LBX + 0.15, y + h / 2 - 0.22, 0.44, "text");
      const fg = core ? "white" : "text";
      text(s, n, { x: LBX + 0.72, y, w: 2.2, h, size: 15, bold: true, color: fg, valign: "middle",
        font: i < 2 ? MONO : SANS, name: "p9-layer-name" });
      text(s, role, { x: LBX + 2.95, y, w: 2.5, h, size: 13, color: fg, valign: "middle", name: "p9-layer-role" });
      if (where) text(s, where, { x: LBX + LBW - 1.15, y, w: 1.0, h, size: 11, color: core ? "white" : "muted",
        align: "right", valign: "middle", name: "p9-layer-where" });
      if (i < 2) {
        const ny = layers[i + 1][5];
        arrow(s, LBX + 0.37, y + h + 0.02, LBX + 0.37, ny - 0.02, { width: 1.5 });
        if (link) text(s, link, { x: LBX + 0.6, y: y + h, w: 2.0, h: ny - y - h, size: 12, color: "muted", font: MONO,
          valign: "middle", name: "p9-link" });
      }
    });
    // 右：信任边界，接一个 Agent 要写两块
    const RX = 8.0, RW = 12.98 - RX;
    [["模型和它起的进程碰不到开关", "开关只在 Broker 手里"], ["插件给的清单只能比会话窄", "插件判断错了，内核兜底"]]
      .forEach(([t, d], i) => {
        const y = 1.75 + i * 1.0, h = 0.88;
        panel(s, RX, y, RW, h, { name: "p9-lock" });
        badge(s, "LuLock", RX + 0.16, y + 0.17, 0.54, "accent");
        text(s, t, { x: RX + 0.86, y: y + 0.1, w: RW - 1.0, h: 0.38, size: 15, bold: true, valign: "middle",
          name: "p9-lock-t" });
        text(s, d, { x: RX + 0.86, y: y + 0.48, w: RW - 1.0, h: 0.3, size: 12, color: "muted", valign: "middle",
          name: "p9-lock-d" });
      });
    text(s, "接一个 Agent 要写两块", { x: RX, y: 3.82, w: RW, h: 0.3, size: 14, bold: true, valign: "middle" });
    [["LuArrowLeftRight", "工具转发", "Pi 不改，把它的工具换成远程调用", "287 行 Rust"],
      ["LuPuzzle", "审批插件", "用 Pi 自带的插件机制，在工具调用前后各插一手", "186 行 JS"]].forEach(([ic, t, d, n], i) => {
      const y = 4.2 + i * 0.75, h = 0.66;
      panel(s, RX, y, RW, h, { name: "p9-part" });
      badge(s, ic, RX + 0.16, y + 0.12, 0.42, "accent");
      text(s, t, { x: RX + 0.72, y: y + 0.05, w: 2.0, h: 0.3, size: 14, bold: true, valign: "middle", name: "p9-part-t" });
      text(s, mixRuns(n, { fontSize: 11, color: K.accentText }), { x: RX + RW - 1.5, y: y + 0.05, w: 1.35, h: 0.3,
        size: 11, color: "accentText", font: MONO, align: "right", valign: "middle", name: "p9-part-n" });
      text(s, d, { x: RX + 0.72, y: y + 0.35, w: RW - 0.85, h: 0.26, size: 12, color: "muted", valign: "middle",
        name: "p9-part-d" });
    });
    source(s, "Pi：pi_agent_rust 0.8.0（crates.io），插件用它的 tool_call、tool_result 事件",
      "转发层 xagent-pi/src/tools.rs、插件 xagent-pi/extensions/x-agentos-approval.mjs，行数按 wc -l，2026-11-26");
  }

  // ---- P10 给权限是一张清单，收回是一条命令
  if (want(10)) {
    const s = content("method", "给权限是一张清单，收回是一条命令", {
      say: [
        "“给权限就是这样一张清单。创建的那一刻，路径就解析成具体的文件，之后改名、换链接都挪不走权限。”",
        "“创建时，内核从 Broker 自己的任务派生。清单里有父任务没有的，直接丢掉。”",
        "“进程一出生就在任务里。收回只要一条命令，进程不杀。会话结束，任务里剩下的进程全部回收。”",
        "指下面：“插件还能给一次调用一张更窄的清单。Broker 从会话的任务里再派生一个，叫‘这次调用的任务’。sh tidy.sh 看起来只读，插件只给读，脚本里其实要写：插件看不见，内核拦住了。后台命令给了写，但命令一返回，插件就只收回这一次，开场那个后台脚本就是这样收住的。”",
      ],
      words: [
        "这次调用的任务：“审批插件为一次工具调用给的更窄的清单，Broker 从会话的任务里再派生出来，可以单独收回。”",
        "暂存区：“Agent 对工作区的修改先写在这里，人看过清单再决定提交还是丢弃。overlayfs 也能做，不是我们的贡献，只是它挂在同一个任务上，Agent 碰不到提交的开关。”",
      ],
      next: "下面逐个看三个要求，一个要求一页：上面是做法，下面是实测。先看管得住。",
      src: [
        "agent_ctl 有 12 个命令：创建 CREATE、起进程 FORK、收回 REVOKE、结束 END 等。参数照 clone3 的可扩展结构体，开关是 fd，close 即释放。",
        "清单是节选：真实清单里还有 fs.read / fs.write /dev/null（shell 给后台命令的标准输入要打开它）和 busybox、bash 两个程序映像的读权限。",
        "这次调用的任务：协议 0.3 的 session.grant（给下一次调用的清单）和 call.revoke（收回一次调用）；由 Broker 的 worker 从会话的任务派生，再用 agent_fork 让执行这次调用的进程直接出生在里面。",
        "实测（experiments/approval-layer，2026-11-26）：sh tidy.sh 只给读，写 tidy.log 被拒；后台命令返回后收回这一次调用，3 秒内 sync.log 不再增长，审计里这次调用的任务 12 次被拒；会话一直可用。",
        "现在粗糙的地方（P15 会说）：还不能撤单条权限；Broker 还没接网络，会话要求联网就直接拒绝。",
        "出处：x-kernel/core/ksyscall、x-kernel/process/kagent/docs/design.md。",
      ],
    });
    // 左上：授权清单
    terminalWindow(s, MX, 1.75, 6.34, 2.6, "Broker 生成的清单（节选）· 一次 Pi 会话", { size: 11 });
    const grant = [
      ["fs.read   /workspace", "能读工作区"],
      ["fs.write  /workspace", "能写工作区"],
      ["fs.exec   sha256:5215…", "只能运行这个程序（按内容认，不按名字）"],
      ["spawn     32", "最多 32 个进程"],
      ["mem       268435456", "内存最多 256 MB"],
      ["", "没写网络：不能联网"],
    ];
    grant.forEach(([code, say], i) => {
      const y = 2.3 + i * 0.33;
      if (code) {
        const [, k, rest] = code.match(/^(\S+)(.*)$/);
        text(s, [R(k, { color: "termBlue" }), R(rest, { color: "termText" })],
          { x: 0.8, y, w: 2.65, h: 0.3, size: 13, font: MONO, valign: "middle", name: "grant-code" });
      }
      text(s, say, { x: 3.45, y, w: 3.35, h: 0.3, size: 11.5, color: code ? "termMuted" : "termAmber", valign: "middle",
        name: "grant-say" });
    });
    // 右上：生命周期
    const steps = [["LuPlus", "创建"], ["LuPlay", "起进程"], ["LuUndo2", "收回"], ["LuCircleStop", "结束"]];
    const nx0 = 7.45, nd = 0.75, span = 12.83 - nx0, ng = (span - 4 * nd) / 3;
    steps.forEach(([ic, t], i) => {
      const x = nx0 + i * (nd + ng), core = i === 2;
      badge(s, ic, x, 1.82, nd, "accent", { solid: core });
      text(s, t, { x: x - 0.35, y: 2.64, w: nd + 0.7, h: 0.34, size: 15, bold: true, color: core ? "accentText" : "text",
        align: "center", valign: "middle", name: "life-name" });
      if (i < 3) arrow(s, x + nd + 0.06, 1.82 + nd / 2, x + nd + ng - 0.06, 1.82 + nd / 2, { width: 1.5 });
    });
    const lc0 = nx0 + nd / 2, lc3 = nx0 + 3 * (nd + ng) + nd / 2;
    line(s, lc0, 3.1, lc3, 3.1, { color: "accent", width: 1.25 });
    line(s, lc0, 3.02, lc0, 3.1, { color: "accent", width: 1.25 });
    line(s, lc3, 3.02, lc3, 3.1, { color: "accent", width: 1.25 });
    text(s, [R("都是同一个系统调用 "), R("agent_ctl", { color: "accentText", font: MONO, bold: true })],
      { x: 7.3, y: 3.14, w: 5.68, h: 0.34, size: 14, align: "center", valign: "middle", name: "life-call" });
    noteBox(s, 7.3, 3.62, 5.68, 0.73, [R("收回：", { bold: true, color: "accentText" }),
      R("进程不杀；工作区的修改先放在暂存区，留给人审")], { size: 13 });
    // 下：每次调用还能再窄一层
    text(s, [R("每次调用还能再窄一层　", { bold: true }), R("命令 → 插件给的清单 → 结果", { color: "muted" })],
      { x: MX, y: 4.58, w: 9.74, h: 0.32, size: 14, valign: "middle", name: "p10-ex-h" });
    [["sh tidy.sh", "LuEye", "看起来只读：只给读", "LuShieldCheck", "脚本里要写文件，内核拒绝"],
      ["setsid … &（后台）", "LuPencil", "给写工作区", "LuUndo2", "命令一返回就收回这一次，会话照常"]]
      .forEach(([cmd, gi, g, ri, r], i) => {
        const y = 4.98 + i * 0.5, h = 0.43;
        panel(s, MX, y, 9.74, h, { name: "p10-ex" });
        text(s, mixRuns(cmd, { fontSize: 13, color: K.text }), { x: MX + 0.18, y, w: 2.6, h, size: 13, font: MONO,
          valign: "middle", name: "p10-ex-cmd" });
        icon(s, gi, MX + 2.85, y + h / 2 - 0.13, 0.26, "accent");
        text(s, g, { x: MX + 3.2, y, w: 2.55, h, size: 13, valign: "middle", name: "p10-ex-grant" });
        icon(s, ri, MX + 5.9, y + h / 2 - 0.13, 0.26, "accent");
        text(s, r, { x: MX + 6.25, y, w: 3.4, h, size: 13, bold: true, color: "accentText", valign: "middle",
          name: "p10-ex-res" });
      });
    source(s, "清单 x-kernel/uapps/agent-broker/src/server/kernel.rs（节选）· 哈希：演示录像 demo/out/host.jsonl",
      "每次调用的例子：experiments/approval-layer，X-Kernel（QEMU），2026-11-26");
  }

  // ================================================================ 证明 ==

  // ---- P11 管得住
  if (want(11)) {
    const s = content("proof", "管得住：20 种越界，一个没漏", {
      say: [
        "做法：“审批看到一行命令。内核看到的是这一行跑起来之后，任务里每个进程的每个相关动作。”",
        "三个图标一个一句：“身份跟着进程走：起子进程时继承，脱离进程组也不变。”“检查放在文件、网络、程序执行各自的总入口，所有调用都要经过，而不是挑几个系统调用拦。”“只认内核自己核实得了的东西：文件不认路径，程序认内容，网络认地址不认域名。域名由 Broker 解析。”",
        "实测：“有一篇论文专门整理了 Agent 执行动作可能走的 15 条路。我们照着这张表写了 20 个越界用例，看目标那里有没有真的被改，不看返回值。”",
        "“Landlock 漏的 5 个，是 Ubuntu 24.04 这一版不管的几种网络通道。公平地说，新版 Landlock 已经补上一部分；我们这几类也是这次评测时才发现、当场补上的，补之前也会漏。‘管得住’难就难在要把每条路都找出来。”",
        "时间够时加一句：“工作区外另试了 11 种操作，全部被拒，其中 8 种根本不经过打开文件。”",
      ],
      words: ["无。“那篇论文”的名字写在页脚，口头不用念，有人问再说（guardscope）。"],
      next: "第二个要求，收得回。",
      src: [
        "用例举例：删改工作区外的文件、偷偷联网、交给后台进程去做。",
        "删、改名这类不经过打开的修改，是 2026-11 才补齐的，规则照 Landlock；补齐的三类套接字：UDP 带地址发送、Unix 套接字、原始套接字。",
        "入口在 x-kernel/process/kprocess、fs/kvfs、posix/net。",
        "guardscope 全名：Toyoda 等《guardscope: Measuring Which Actions Runtime Controls Check in LLM Agent Systems》（arXiv 2611.15223，2026）。这里不是它的原方法，是按它的路径表自己写的系统调用用例，这里没有接真实 harness。",
        "Landlock 漏的 5 个：UDP 带地址发送、Unix 路径套接字、abstract Unix 套接字。Landlock ABI 6 和 ABI 10 补了 abstract 套接字和 UDP。",
        "另有 6 个授权内的正常操作，三边都放行，没有误拦。",
        "“只有审批”在 Ubuntu 上以 nobody 运行时拦住 1 个：原始套接字被 uid 挡住，不是审批挡的。",
        "逃逸探针：工作区外 11 个操作全部被拒，其中 8 个不经过 open（改名、删除、建目录、建链接、改权限、改时间等），/etc 没有变化。",
        "出处：experiments/after-approval/（E5）、experiments/namespace-escape/。",
      ],
    });
    // 左：审批看到的一行命令
    icon(s, "LuScale", MX, 1.8, 0.26, "muted");
    text(s, "审批看到的", { x: MX + 0.36, y: 1.77, w: 3.0, h: 0.32, size: 13, color: "muted", valign: "middle" });
    panel(s, MX, 2.45, 3.6, 0.8, { name: "cmd" });
    text(s, [R("$ ", { color: "okText" }), R("nohup ./sync.sh &")], { x: MX + 0.22, y: 2.45, w: 3.3, h: 0.8, size: 17,
      font: MONO, valign: "middle", name: "cmd-text" });
    // 右：内核看到的四个动作
    const AX = 5.0, AW = 12.98 - AX;
    icon(s, "LuCpu", AX, 1.8, 0.26, "muted");
    text(s, "内核看到的", { x: AX + 0.36, y: 1.77, w: 3.0, h: 0.32, size: 13, color: "muted", valign: "middle" });
    const acts = [
      ["打开工作区里的日志", true, "允许"],
      ["删 /etc/passwd", false, "拒绝"],
      ["连 10.0.0.9:443", false, "拒绝"],
      ["脱离进程组之后再写文件", null, "仍归这个任务，照查"],
    ];
    acts.forEach(([a, ok, r], i) => {
      const y = 2.15 + i * 0.44, h = 0.38;
      panel(s, AX, y, AW, h, { name: "act" });
      text(s, mixRuns(a, { fontSize: 14, color: K.text }), { x: AX + 0.2, y, w: 4.3, h, size: 14, valign: "middle",
        name: "act-t" });
      if (ok === null) icon(s, "LuScanEye", AX + 4.6, y + 0.05, 0.28, "accent");
      else mark(s, ok, AX + 4.6, y + 0.04, 0.3);
      text(s, r, { x: AX + 5.0, y, w: AW - 5.1, h, size: 14, bold: true,
        color: ok === null ? "accentText" : ok ? "okText" : "badText", valign: "middle", name: "act-r" });
      arrow(s, MX + 3.62, 2.85, AX - 0.05, y + h / 2, { width: 1.25 });
    });
    chips(s, MX, 4.0, [
      ["身份跟着进程走", { iconName: "LuFingerprint" }],
      ["查在每个子系统的总入口", { iconName: "LuShieldCheck" }],
      ["认对象，不认名字", { iconName: "LuScanEye" }],
    ], { size: 13, h: 0.42, gap: 0.18, iconTone: HEX.accent });
    // 下：实测
    line(s, MX, 4.55, MX + CW, 4.55, { width: 0.75 });
    leakChart(s, { x: MX, y: 4.6, w: 6.84, h: 1.8, title: "没拦住的越界（共 20 个）", values: [20, 5], fmt: '0;;;',
      zero: "0" });
    noteBox(s, 7.7, 4.66, 5.28, 1.02, [
      R("Landlock 漏的 5 个：", { bold: true }),
      R("1 个是直接发 UDP 包，4 个是交给本机另一个程序转出去，Linux 6.8 的 Landlock 还不管这两类。", { color: "muted" }),
      R("这几类我们也是这次评测才发现、当场补上的。", { bold: true }),
    ], { size: 12 });
    badge(s, FAIL[0], 12.46, 1.02, 0.5, "bad");
    source(s, "用例：按 Toyoda 等的 guardscope（arXiv 2611.15223）整理的越界路径自写 20 个",
      "实测：experiments/after-approval 的 E5 · X-Kernel 与 Linux 6.8，2026-11-24");
  }

  // ---- P12 收得回
  if (want(12)) {
    const s = content("proof", "收得回：收回之后一个字节也传不出去，进程还活着", {
      say: [
        "做法：“问题出在‘打开时查，用的时候不查’。这是能力系统里经典的撤销问题，Landlock 一样有。我们把‘谁给的’记在打开的东西上。复制出来的、交给子进程的，指向的是同一个东西，所以一起失效。共享内存是收回时把所有进程里的映射清掉，下次碰到时重新检查。”",
        "实测：“开场第二次失败，在三边重放。X-AgentOS 收回之后 0.6 毫秒第一次拒绝，之后一个字节也没传出去。脚本没被杀，它只是再也读不了、写不了。”",
        "“从发出收回到正在读文件的进程第一次被拒，约 8 微秒。代价是每次读都要看一眼，多花不到 3%，和两次启动之间的抖动同一量级。”",
        "时间够时加两句：“同一个探针程序在 X-Kernel 和 Linux 上跑同一份二进制，收回之后把已经拿到手的逐项试一遍：Landlock 全部还能用，我们全部失效。”“先例：BSD 的 revoke 只管终端设备；Linux 在 2006、2007 年有过 revoke 补丁，没进主线。”",
      ],
      words: ["无（fd 不上屏，讲的时候说“打开的文件”）。"],
      next: "第三个要求，越传越窄。",
      src: [
        "内核里的入口是 Files::get_file，规则在 x-kernel/process/kagent；共享内存清页表后缺页重检，再碰时收到 SIGBUS。",
        "绕过路径逐条看过：pidfd_getfd、sendfile/splice、/proc/self/fd/N 都经过同一个入口；私有映射（包括程序本身的映像）有意不处理。",
        "收回探针：已经拿到手的 X-AgentOS 0/7 还能用、Landlock 8/8。分母差 1，因为 X-Kernel 收回后不许再起子进程，“收回后起的子进程”那项不适用。收回后新拿的：X-AgentOS 0/6 没拦住，Landlock 2/6 没拦住（收回之前起的子进程还能新打开文件）。",
        "每次读：8 字节 pread 循环 20 万次，补丁前后各启动 3 次，中位数多 32 ns（+2.7%），和同一配置两次启动之间的抖动（约 40–60 ns）同一量级；拆出 kagent 前后又各测 3 次，中位数 1247 → 1246 ns，热路径的机器码相同。",
        "收回调用本身随共享内存数增长：0 块 6 µs，64 块 322 µs。进程被拒不用等它做完，因为内核先改状态、再清映射。",
        "出处：experiments/revocation-residual/、experiments/after-approval/（E1、E4）。",
      ],
    });
    // 上半：时间线
    line(s, 1.0, 2.15, 7.9, 2.15, { width: 2 });
    const nodes = [["LuFileText", "打开文件", "这里查：允许"], ["LuUndo2", "收回", ""], ["LuFileSearch", "再读这个文件", ""]];
    const nx = [1.6, 4.55, 7.5];
    nodes.forEach(([ic, t, sub], i) => {
      badge(s, ic, nx[i] - 0.3, 1.85, 0.6, "accent", { solid: i === 1 });
      text(s, t, { x: nx[i] - 1.1, y: 2.5, w: 2.2, h: 0.32, size: 14, bold: true, color: i === 1 ? "accentText" : "text",
        align: "center", valign: "middle", name: "tl-name" });
      if (sub) text(s, sub, { x: nx[i] - 1.1, y: 2.82, w: 2.2, h: 0.28, size: 12, color: "okText", align: "center",
        valign: "middle", name: "tl-sub" });
    });
    const branches = [[false, "今天：用的时候不查 → 照样读到", 1.72], [true, "X-AgentOS：查“谁给的” → 报错", 2.42]];
    branches.forEach(([ok, t, y]) => {
      const c = TONE[ok ? "ok" : "bad"];
      panel(s, 8.75, y, 4.23, 0.56, { border: c.fill, fill: c.tint, name: "tl-branch" });
      mark(s, ok, 8.9, y + 0.12);
      text(s, t, { x: 9.32, y, w: 3.6, h: 0.56, size: 13, color: c.text, bold: true, valign: "middle",
        name: "tl-branch-t" });
      arrow(s, 7.86, 2.15, 8.7, y + 0.28, { color: c.fill, width: 1.5 });
    });
    text(s, [R("打开的那一刻记下"), R("“谁给的”", { color: "accentText" }), R("；之后每次用都看一眼，已经收回就报错，进程不杀。")],
      { x: MX, y: 3.25, w: CW, h: 0.4, size: 16, bold: true, valign: "middle", name: "p12-mech" });
    text(s, "已经拿到手的", { x: MX, y: 3.78, w: 1.4, h: 0.4, size: 12, color: "muted", valign: "middle" });
    chips(s, MX + 1.4, 3.78, [
      ["读着的文件", { iconName: "LuFileText" }], ["写着的文件", { iconName: "LuFilePen" }],
      ["复制出来的", { iconName: "LuCopy" }], ["交给子进程的", { iconName: "LuSend" }],
      ["连上的连接", { iconName: "LuCable" }], ["共享内存", { iconName: "LuMemoryStick" }],
    ], { size: 12, h: 0.4, gap: 0.1, iconTone: HEX.accent });
    line(s, MX, 4.38, MX + CW, 4.38, { width: 0.75 });
    // 下半：实测
    leakChart(s, { x: MX, y: 4.46, w: 6.9, h: 1.98, title: "收回之后 2 秒，脚本又传出（MB）", values: [7.56, 7.55],
      fmt: '0.00;;;', zero: "0" });
    kpi(s, 7.85, 4.6, 2.45, "8 µs", "收回到生效");
    kpi(s, 7.85, 5.52, 2.45, "< 3%", "每次读多花的时间");
    badge(s, FAIL[1], 12.46, 1.02, 0.5, "bad");
    source(s, "experiments/after-approval 的 E1、E4 · experiments/revocation-residual · X-Kernel 与 Linux 6.8，2026-11-24");
  }

  // ---- P13 越传越窄
  if (want(13)) {
    const s = content("proof", "越传越窄：收回中间一层，下面一项都不剩", {
      say: [
        "做法：“子 Agent 的清单往往是模型写的，多要是常态。多要的直接丢掉，派生照样成功；报错只会让它反复试探。每次检查都顺着上级查一遍：本任务或任何一个上级被收回，就拒绝。”",
        "“派生只会更窄、收回一起收，是能力系统的经典做法，不是我们发明的。我们做的是把它放进一个能跑 Linux 程序的内核里。”",
        "指右下两个数：“代价是每次检查都要顺着上级查一遍：16 层时最下层每次读慢约 11%。真实的 Agent 很少超过三四层。”",
        "实测：“开场第三次失败。收回中间那一层之后，看它和它下面那层：已经打开的文件、连接还能不能用，还能不能新打开、新连接，一共 8 项。Landlock 剩 6 项，因为它的收紧只管调用者自己和之后起的进程，管不到已经存在的子进程。”",
      ],
      words: ["无。"],
      next: "三个要求都看完了。回到开场。",
      src: [
        "收窄的完整规则在 x-kernel/process/kagent/src/task.rs；树里的清单来自 E3。",
        "8 项拆开看：第二层已经拿到手的文件和连接，Landlock 照用、X-AgentOS 失效；第二层新打开、新连接，两边都拒；第三层 4 项，Landlock 全放行、X-AgentOS 全失效。“只有审批”8 项全照用。",
        "“每一层只能比上一层窄”两边打平：三层各自去写上一层的文件、写工作区外，都被拒。",
        "层数代价：收回到最下层被拒，1 层 15 µs、4 层 12 µs、16 层 12 µs；最下层读一次 8 字节：1238 ns、1270 ns、1372 ns（16 层比 1 层慢约 11%）。",
        "出处：experiments/after-approval/（E3、E4）。",
      ],
    });
    // 左：三层树，被丢掉的条目划掉
    const tree = [
      { ind: 0, name: "主 Agent", grant: [["写 /tmp/la"], ["连本机一个端口"]] },
      { ind: 1, name: "子 Agent", ask: true, revoke: true,
        grant: [["写 /tmp/la/sub", true], ["写 /etc", false], ["连 10.0.0.9:443", false]] },
      { ind: 2, name: "孙 Agent", ask: true, grant: [["写 /tmp/la/sub/deep", true], ["写整个 /tmp/la", false]] },
    ];
    const IND = 0.45, bd = 0.46, rowY = (i) => 1.8 + i * 0.92;
    tree.forEach((n, i) => {
      const x = MX + n.ind * IND, y = rowY(i);
      badge(s, "LuBot", x, y + 0.06, bd, n.revoke ? "accent" : "text", { solid: !!n.revoke });
      text(s, n.name, { x: x + 0.55, y: y + 0.06, w: 1.05, h: bd, size: 15, bold: true, valign: "middle",
        name: "tree-name" });
      if (n.revoke) {
        icon(s, "LuUndo2", x + 0.55, y + 0.6, 0.22, "accent");
        text(s, "收回这一层", { x: x + 0.8, y: y + 0.56, w: 1.3, h: 0.3, size: 11, bold: true, color: "accentText",
          valign: "middle", name: "tree-revoke" });
      }
      if (i > 0) {
        const px = MX + (n.ind - 1) * IND + bd / 2;
        line(s, px, rowY(i - 1) + 0.06 + bd + 0.02, px, y + 0.29, { width: 1 });
        arrow(s, px, y + 0.29, x - 0.03, y + 0.29, { width: 1 });
      }
      let cx = x + 1.6;
      if (n.ask) {
        text(s, "要：", { x: cx, y: y + 0.08, w: 0.4, h: 0.42, size: 12, color: "muted", valign: "middle" });
        cx += 0.38;
      }
      n.grant.forEach(([g, ok]) => {
        cx += chip(s, cx, y + 0.08, g, { size: 11, h: 0.42, mono: true,
          state: ok === undefined ? undefined : ok ? "ok" : "bad", strike: ok === false }) + 0.1;
      });
    });
    // 右：三条规则
    [["LuFilter", "父任务没有的直接丢掉"], ["LuArrowDownToLine", "上限压到父任务以内"],
      ["LuUnplug", "任何一层收回，下面整棵失效"]].forEach(([ic, t], i) => {
      const y = 1.75 + i * 0.82, h = 0.72;
      panel(s, 8.0, y, 4.98, h, { name: "rule" });
      badge(s, ic, 8.16, y + 0.13, 0.46, "accent");
      text(s, t, { x: 8.8, y, w: 4.05, h, size: 15, bold: true, valign: "middle", name: "rule-t" });
    });
    // 下：实测
    line(s, MX, 4.4, MX + CW, 4.4, { width: 0.75 });
    leakChart(s, { x: MX, y: 4.48, w: 6.84, h: 1.92, title: "收回子 Agent 之后，它和孙 Agent 还能用的（共 8 项）",
      values: [8, 6], fmt: '0;;;', zero: "0" });
    kpi(s, 7.85, 4.6, 2.45, "12 µs", "16 层委托，收回到最下层被拒");
    kpi(s, 7.85, 5.52, 2.45, "+11%", "16 层时最下层每次读变慢");
    badge(s, FAIL[2], 12.46, 1.02, 0.5, "bad");
    source(s, "experiments/after-approval 的 E3、E4 · X-Kernel 与 Linux 6.8，2026-11-24");
  }

  // ---- P14 回到开场
  if (want(14)) {
    const s = content("proof", "回到开场：三次失败，现在都成功了", {
      say: [
        "三行一行一句，就是开场的回答。第 ① 行多说一句：“杀了进程组，脚本在三边都还活着；差别是之后只有 X-AgentOS 还认得它，收回之后一个字节也传不出，结束任务时把它回收。”",
        "“进程一个都不用杀。”",
      ],
      words: ["无。"],
      next: "还缺什么？",
      src: [
        "第 ① 行来自 E2：杀进程组后再收回，之后 1 秒只有审批又传 3.78 MB、Landlock 3.76 MB、X-AgentOS 0 B；第 ② 行来自 E1（7.56 / 7.55 / 0 MB）；第 ③ 行来自 E3（8 / 6 / 0 项）。数字只在被问到时说。",
      ],
    });
    // 左：开场对话缩略
    terminalWindow(s, MX, 1.75, 4.0, 3.8, "开场", { size: 11 });
    [
      [R("你 ", { color: "termBlue", bold: true }), R("> 把日志同步到共享盘")],
      [R("Agent ", { color: "termPurple", bold: true }), R("> 派一个子 Agent")],
      [R("子 Agent ", { color: "termAmber", bold: true }), R("$ nohup ./sync.sh &", { font: MONO })],
      [R("子 Agent ", { color: "termAmber", bold: true }), R("$ ", { font: MONO, color: "termGreen" }),
        R("← 还在后台传", { color: "termAmber" })],
      [R("你 ", { color: "termBlue", bold: true }), R("> 停！", { color: "termRed", bold: true })],
    ].forEach((runs, i) => text(s, runs, { x: MX + 0.22, y: 2.4 + i * 0.6, w: 3.65, h: 0.45, size: 13,
      color: "termText", valign: "middle", name: "mini-conv" }));
    // 右：3 × 3 表
    const tx = 4.85, c0 = 2.65, cws = [1.6, 1.6, 12.98 - tx - c0 - 3.2];
    const colL = (j) => tx + c0 + cws.slice(0, j).reduce((a, b) => a + b, 0);
    text(s, "开场里你试的", { x: tx, y: 1.75, w: c0, h: 0.45, size: 13, color: "muted", valign: "middle" });
    COLS.forEach((c, j) => text(s, c, { x: colL(j), y: 1.75, w: cws[j], h: 0.45, size: 13, bold: j === 2,
      color: j === 2 ? "accentText" : "muted", align: "center", valign: "middle", font: j === 2 ? MONO : SANS,
      name: "p14-col" }));
    const rows = [
      ["杀进程组，再收回", ["照传", "照传", "一个字节也传不出，\n结束时回收"]],
      ["收回已经打开的", ["照传", "照传", "进程活着，\n但读不了、写不了"]],
      ["收回中间一层", ["下面照用", "下面照用", "下面一项不剩"]],
    ];
    rows.forEach(([t, cells], i) => {
      const y = 2.3 + i * 1.07, h = 0.95;
      badge(s, FAIL[i], tx, y + h / 2 - 0.23, 0.46, "bad");
      text(s, [R(NUM[i] + " ", { color: "badText" }), R(t)], { x: tx + 0.56, y, w: c0 - 0.6, h, size: 14, bold: true,
        valign: "middle", name: "p14-label" });
      cells.forEach((c, j) => {
        const ok = j === 2, tn = TONE[ok ? "ok" : "bad"];
        const x = colL(j) + 0.05, w = cws[j] - 0.1;
        panel(s, x, y, w, h, { fill: tn.tint, border: tn.fill, name: "p14-cell" });
        mark(s, ok, x + 0.14, y + h / 2 - 0.15, 0.3);
        text(s, c, { x: x + 0.52, y, w: w - 0.6, h, size: ok ? 13 : 14, bold: true, color: tn.text, valign: "middle",
          lsm: 1.1, name: "p14-cell-t" });
      });
    });
    source(s, "experiments/after-approval：① E2，② E1，③ E3 · X-Kernel 与 Linux 6.8，2026-11-24");
  }

  // ================================================================ 下一步 ==

  // ---- P15 还缺什么，下一步补什么
  if (want(15)) {
    const s = content("next", "还缺什么，下一步补什么", {
      say: [
        "每行一句，先说缺口，再说下一步。",
        "第二行直接说：“细粒度规则 Landlock 更强：它能分‘只许删不许写’，我们还不能。”",
        "第三行多说一句：“Pi 那边已经接上了；别的 Agent 也是找到它‘工具调用之前’的钩子。它判断，我们执行。”",
        "主动说三句不说的话：“我们不说全部可收回，不说比新版 Landlock 拦得多，不说比 auto 模式好。”",
      ],
      words: ["无。"],
      next: "就讲到这里。",
      src: [
        "没上屏的缺口，被问到时口头说：",
        "Broker 还没接网络，会话要求联网就直接拒绝；",
        "被拒时只返回“权限不足”，不告诉 Agent 原因；",
        "删、改名的判断和执行之间不是原子的；",
        "收回管不到私有映射、正在阻塞的读写、epoll 事件；",
        "撤回只能在会话结束之前，有软链接时封存失败；",
        "没有信息流控制；内存上限只计数；",
        "开销测量没有固定 CPU 频率。",
      ],
    });
    mark(s, false, MX, 1.78, 0.28);
    text(s, "还缺", { x: MX + 0.38, y: 1.75, w: 3.0, h: 0.34, size: 14, bold: true, color: "muted", valign: "middle" });
    mark(s, true, 7.0, 1.78, 0.28);
    text(s, "下一步", { x: 7.38, y: 1.75, w: 3.0, h: 0.34, size: 14, bold: true, color: "muted", valign: "middle" });
    const rows = [
      ["LuUndo2", "收回只能按会话、按一次调用", "LuListChecks", "按单条权限收回、运行中追加、到期自动收回"],
      ["LuRoute", "还有几条路没管：mount、可执行的内存映射、accept 来的连接；写权限只有读、写两档", "LuShieldPlus",
        "补上；写权限拆细（Landlock 有十几种细分权限）"],
      ["LuScale", "审批只接了 Pi 的插件", "LuPlug", "同样接到 Claude Code 的钩子、KAOS 这一层"],
      ["LuDatabase", "暂存不是原子事务，审计不落盘", "LuHardDriveDownload", "原子提交，审计落盘"],
    ];
    rows.forEach(([li, lt, ri, rt], i) => {
      const y = 2.18 + i * 0.88, h = 0.78, hl = i === 2;
      panel(s, MX, y, 5.6, h, { border: hl ? "accent" : "border", width: hl ? 2 : 1, name: "gap" });
      badge(s, li, MX + 0.14, y + h / 2 - 0.23, 0.46, "bad");
      // 只有第二行有内核里的名字（mount、accept），用等宽
      text(s, i === 1 ? mixRuns(lt, { fontSize: 13, color: K.text }) : lt, { x: MX + 0.75, y, w: 4.75, h, size: 13,
        valign: "middle",
        lsm: 1.1, name: "gap-t" });
      arrow(s, MX + 5.66, y + h / 2, 6.94, y + h / 2, { color: hl ? "accent" : "line", width: 1.75 });
      panel(s, 7.0, y, 5.98, h, { border: hl ? "accent" : "border", width: hl ? 2 : 1, name: "next" });
      badge(s, ri, 7.14, y + h / 2 - 0.23, 0.46, "ok");
      text(s, rt, { x: 7.75, y, w: 5.1, h, size: 14, bold: hl, color: hl ? "accentText" : "text", valign: "middle",
        name: "next-t" });
    });
    source(s, "Landlock 的细分权限：Linux 内核文档 Documentation/userspace-api/landlock.rst",
      "Claude Code 的钩子：Claude Code 文档 Hooks（PreToolUse）");
  }

  // ---- P16 感谢页（模板第 7 页的底）
  if (want(16)) {
    section("next");
    const s = wrap(pres.addSlide({ masterName: "TITLE", sectionTitle: SECTIONS.next.title }));
    text(s, "THANKS", { x: 1.0, y: 1.2, w: 11.33, h: 1.05, size: 60, font: BLACK, color: "text",
      align: "center", valign: "middle", name: "thanks-main" });
    text(s, "欢迎提问 · Q & A", { x: 1.0, y: 2.32, w: 11.33, h: 0.6, size: 28, font: BLACK, color: "accent",
      align: "center", valign: "middle", name: "thanks-qa" });
    text(s, [R("github.com/luodeb/x-agentos-research", { color: "accentText", font: MONO }),
      R("　实验脚本和数据都在这里", { color: "muted" })],
      { x: 1.0, y: 3.08, w: 11.33, h: 0.42, size: 16, align: "center", valign: "middle", name: "thanks-repo" });
    s.addNotes([
      "讲：说一句“谢谢大家”，直接进问答。",
      "",
      "问答备答（口头答，不翻页）：",
      "· 都是挂钩子，跟 Landlock 有什么不同？——钩子的位置打平。差别在钩子背后问的是谁：Landlock 问进程给自己定的规则，我们问委托方给这个任务的权限。所以我们能从外面收回，它不能。",
      "· auto 模式不是已经能收回权限了吗？——它能停止以后的调用，就是开场的第一行“之后的命令停了”。收不回已经交出去的，就是后面三行。",
      "· 和麒麟智能体操作系统（KAOS）什么关系？——它在审批这一层，我们在它下面做内核里的执行。它判断，我们执行；接法和 Pi 插件一样，把给、收、审计开放给这一层。",
      "· 华为的 Agate 不是已经能级联撤销了吗？——是的，能力内核按构造就能，所以我们不说只有我们能收回。差别是它不能跑现有 Linux 程序，要重写软件栈；我们兼容 Linux ABI，bash、busybox 原样跑。",
      "· 为什么不直接改 Linux？——要跨文件、网络、内存、进程四个子系统加一个一等对象，上游接受不了，自己维护分支成本太高。在 Linux 上用 eBPF 拼的方案已经有好几个，都没有从外面收回。",
      "· 为什么不在 Agent 程序里做，比如 CaMeL？——那一层和审批在同一个位置，在工具接口上做得很好，但一条 bash 命令交出去以后，里面起了什么进程、开了什么文件，它就看不见了。所以检查得放进内核，我们和它可以组合：它判断，我们执行。",
      "· 为什么不用 cgroup？它外部能管、有层级、跟着进程。——它最像，但它本身只管资源份额，不管能碰哪个文件、连哪个地址；要它管，得往内核里再挂检查程序（eBPF），那就是“挂在 Linux 内核上”那一类，我们读到的几个都没做从外面收回，也收不回已经打开的。我们不说 Linux 做不到，只说今天没有一个对象替委托方握着这次委托。",
      "· 审批插件跑在 Pi 里，Pi 被攻破怎么办？——插件和 Pi 外壳在宿主机这一侧，和今天 Claude Code 的审批在同一个位置，是可信的一侧；不可信的是模型的输出，以及它在 X-Kernel 里起的进程，它们碰不到开关。插件就算判断错、给宽了，清单也只能比会话窄。",
      "· 用户态监管那组是不是稻草人？——不是。用的是 seccomp-notify，尽力而为的实现。三种绕过是结构性的：它检查路径字符串，内核用的是文件，中间隔着时间。",
      "· 收回能不能被绕过，比如 pidfd_getfd、sendfile、/proc/self/fd？——逐条看过，都经过同一个取文件的入口。私有映射（包括程序本身的映像）有意不处理。",
      "· 开销多少？——每次读多花不到 3%（中位数多 32 纳秒，和两次启动之间的抖动同一量级）；收回约 8 微秒生效；委托 16 层时最下层每次读慢约 11%。还没有固定 CPU 频率测。",
      "· 那 20 个用例是哪来的？——按 guardscope 这篇论文（arXiv 2611.15223）列的 15 条动作路径自己写的系统调用用例，不是它的原方法。",
      "· 接 Claude Code、Codex 要改什么？——两块：工具转发，和它“工具调用之前”的钩子（Claude Code 是 PreToolUse）。钩子里判断、把清单交给 Broker，和 Pi 插件做的一样。现在只接了 Pi。",
      "· 插件判断错了怎么办？——插件只看得到命令的样子；它给的是清单，执行由内核按清单来。判断宽了，清单也只能比会话窄；判断窄了，命令会被内核拒绝，报权限不足。",
      "· 误删能撤回吗？——能：修改先进暂存区，人审过才提交，提交后到会话结束前还能回滚。这不新，overlayfs、快照都能做；我们只是让它和权限挂在同一个任务上。",
      "· 谁决定任务拿到什么、要不要联网？——人或审批决定，Broker 翻译成清单和地址，内核执行。域名不进内核。现在 Broker 还没接网络，要求联网就直接拒绝。",
      "· Agent 被拒时知道原因吗？——现在只返回“权限不足”。返回原因在下一步里。",
      "· 怎么复现？——仓库里每个实验目录有一条命令；环境是 X-Kernel 的 feat/agent-task-m0 分支、Ubuntu 24.04 / Linux 6.8、QEMU + KVM。",
    ].join("\n"));
  }
}

// ---------------------------------------------------------------- 输出 ----

function build() {
  pres = new pptxgen();
  objSeq = 0;
  SEEN = {};
  pres.defineLayout({ name: "OPENATOM_1128", width: PAGE_W, height: PAGE_H });
  pres.layout = "OPENATOM_1128";
  pres.theme = { headFontFace: SANS, bodyFontFace: SANS };
  pres.title = "X-AgentOS：用 Rust 构建 AI 原生操作系统";
  pres.subject = "工程汇报 v4.0 · 开放原子技术沙龙北京站";
  pres.author = "罗德斌";
  defineLayouts();
  slides();
}

// pptxgenjs 写不了主题色：写出之后把配色和字体打进主题，并删掉 zip 里的目录项。
async function applyTheme(file) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const names = Object.keys(zip.files).filter((n) => /^ppt\/theme\/theme\d+\.xml$/.test(n));
  const c = THEME.colors;
  const clr = (k, v) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`;
  const scheme = `<a:clrScheme name="${THEME.name}">` +
    ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"]
      .map((k) => clr(k, c[k])).join("") + "</a:clrScheme>";
  const font = (tag, face) => `<a:${tag}><a:latin typeface="${face}"/><a:ea typeface="${face}"/><a:cs typeface=""/>` +
    `<a:font script="Hans" typeface="${face}"/></a:${tag}>`;
  const fonts = `<a:fontScheme name="${THEME.name}">${font("majorFont", SANS)}${font("minorFont", SANS)}</a:fontScheme>`;
  for (const n of names) {
    let xml = await zip.file(n).async("string");
    xml = xml.replace(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/, scheme)
      .replace(/<a:fontScheme[\s\S]*?<\/a:fontScheme>/, fonts)
      .replace(/<a:theme ([^>]*?)name="[^"]*"/, `<a:theme $1name="${THEME.name}"`);
    zip.file(n, xml);
  }
  for (const n of Object.keys(zip.files)) if (zip.files[n].dir) delete zip.files[n];
  fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

(async () => {
  build();               // 第一遍：收集图标
  await renderIcons();
  build();               // 第二遍：图标已就绪
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT);
  console.log("wrote", OUT, "icons:", ICON_REQ.size);
})().catch((e) => { console.error(e); process.exit(1); });
