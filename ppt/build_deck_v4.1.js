// X-AgentOS 工程汇报 v4.1：套用开放原子北京站模板（浅蓝科技风），加“实现”一段真代码。
//
// 依据设计稿 x-agentos-ppt-design-v4.1.md（4.1 的改动和新页）、x-agentos-ppt-design-v4.md（视觉和版式）
// 与 x-agentos-ppt-design-v3.md 3.1 稿（没改的页）。代码片段取自 x-kernel 7ddbe633，见 4.1 稿第 5 节。
// 按模板原尺寸 26.67 × 15 英寸生成；脚本里的坐标和字号仍按 13.33 × 7.5 写，
// 经 wrap() 统一乘 2。模板素材在 ppt/template-1128/。
// 字体：HarmonyOS Sans SC（放映电脑需要安装）。图标：react-icons 里的 Lucide（ISC 许可），本机渲染。
//
// 运行（在仓库根目录）：
//   NODE_PATH=/home/ubuntu/Codes/PPT/node_modules node ppt/build_deck_v4.1.js
// 只生成部分页（样张）：PAGES=1,9,12 OUT=/path/sample.pptx node ppt/build_deck_v4.1.js
// 输出：ppt/x-agentos-report-v4.1.pptx

"use strict";
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const JSZip = require("jszip");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sharp = require("sharp");
const LU = require("react-icons/lu");

const OUT = process.env.OUT || path.join(__dirname, "x-agentos-report-v4.1.pptx");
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
  impl: { title: "实现" },
  proof: { title: "证明" },
  next: { title: "下一步" },
};
const STRIP = ["problem", "method", "impl", "proof", "next"];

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

// 代码块：深色窗口，Rust 语法着色。中文注释是讲解加的，用琥珀色和黑体（设计稿 4.1 第 4 节）。
const RUST_KW = new Set(["pub", "fn", "struct", "trait", "impl", "let", "mut", "if", "else", "while", "for", "in",
  "return", "match", "as", "dyn", "self", "Self", "crate", "use", "where", "mod", "const", "static", "loop", "enum",
  "true", "false", "Some", "None", "Ok", "Err"]);
const CODE_C = { kw: "FF7B72", type: "79C0FF", fn: "D2A8FF", num: "79C0FF", text: "E6EDF3", note: "E3B341" };

function codeLineRuns(line) {
  const runs = [];
  const push = (t, color, font = MONO) => {
    const last = runs[runs.length - 1];
    if (last && last.options.color === color && last.options.fontFace === font) last.text += t;
    else runs.push({ text: t, options: { color, fontFace: font } });
  };
  if (line === "") { push(" ", CODE_C.text); return runs; }
  const ci = line.indexOf("//");
  const code = ci >= 0 ? line.slice(0, ci) : line;
  const note = ci >= 0 ? line.slice(ci) : "";
  const re = /([A-Za-z_][A-Za-z0-9_]*)|(\d[\d_.]*)|(\s+)|([^A-Za-z0-9_\s]+)/g;
  let m;
  while ((m = re.exec(code))) {
    const [tok, id, num] = m;
    if (id) {
      if (RUST_KW.has(id)) push(tok, CODE_C.kw);
      else if (/^[A-Z]/.test(id)) push(tok, CODE_C.type);
      else if (code[re.lastIndex] === "(") push(tok, CODE_C.fn);
      else push(tok, CODE_C.text);
    } else if (num) push(tok, CODE_C.num);
    else push(tok, CODE_C.text);
  }
  if (note) for (const p of note.split(CJK).filter((x) => x !== "")) push(p, CODE_C.note, CJK.test(p) ? SANS : MONO);
  return runs;
}

function codeCard(s, x, y, w, h, title, lines, { size = 10.5, lsm = 1.12 } = {}) {
  terminalWindow(s, x, y, w, h, title, { size: 11 });
  const runs = [];
  lines.forEach((l, i) => {
    const r = codeLineRuns(l);
    if (i < lines.length - 1) r[r.length - 1].options.breakLine = true;
    runs.push(...r);
  });
  text(s, runs, { x: x + 0.22, y: y + 0.55, w: w - 0.36, h: h - 0.65, size, color: "termText", font: MONO, lsm,
    valign: "top", name: "code" });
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

// 五段进度条，在模板页头下面。key 为 null 时都不亮（目录页）。
function progress(s, key) {
  const n = STRIP.length, gap = 0.12, sw = (STRIP_W - gap * (n - 1)) / n;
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
      next: "今天分五段讲这件事。",
      src: [
        "第 ①②③ 步分别由 experiments/after-approval/ 的 E2、E1、E3 模拟，在 Ubuntu 24.04 / Linux 6.8 上跑“只有审批”和“审批 + Landlock”两种做法，结果相同。",
        "7.6 MB 是 E1 里 Landlock 一列的 7.55 MB；实验里是上传进程自己叠了一层“什么都不许”，这是 Landlock 配合时的最好情况。",
      ],
    }, { strip: false });

    // 左：终端样式的对话
    terminalWindow(s, MX, 1.75, 6.34, 4.6, "一次 Agent 会话");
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
    source(s, "experiments/after-approval：① E2，② E1，③ E3 · Linux 6.8 + Landlock，2026-11-24");
  }

  // ---- P3 目录：今天分五段讲
  if (want(3)) {
    const s = content("open", "今天分五段讲", {
      say: ["一句话一段。", "“每页最上面那条，告诉你现在讲到哪。”这五个块就是之后每页顶部的进度条。"],
      next: "先看问题：今天的办法差在哪。",
    }, { strip: false });
    progress(s, null);
    const parts = [
      ["LuCircleHelp", "问题", "为什么收不回？"],
      ["LuCpu", "做法", "放进哪个内核，\n怎么分工，\n怎么给、怎么收"],
      ["LuCode", "实现", "内核里的代码：\n对象、入口、收回"],
      ["LuRuler", "证明", "三个要求，三边实测"],
      ["LuSignpost", "下一步", "还缺什么"],
    ];
    const cw = 2.1, gap = 0.38, x0 = MX + (CW - (5 * cw + 4 * gap)) / 2, y = 2.0, h = 3.3;
    parts.forEach(([ic, t, q], i) => {
      const x = x0 + i * (cw + gap);
      panel(s, x, y, cw, h, { border: i === 2 ? "accent" : "border", width: i === 2 ? 1.5 : 1, name: "toc-card" });
      text(s, String(i + 1), { x: x + 0.2, y: y + 0.15, w: 0.6, h: 0.42, size: 20, bold: true, color: "accentText",
        font: MONO, name: "toc-num" });
      badge(s, ic, x + (cw - 1.0) / 2, y + 0.55, 1.0, "accent", { solid: i === 2 });
      text(s, t, { x: x + 0.1, y: y + 1.75, w: cw - 0.2, h: 0.5, size: 24, bold: true, align: "center", valign: "middle",
        name: "toc-title" });
      text(s, q, { x: x + 0.15, y: y + 2.35, w: cw - 0.3, h: 0.8, size: 13, color: "muted", align: "center", lsm: 1.15,
        name: "toc-q" });
      if (i < 4) arrow(s, x + cw + 0.06, y + h / 2, x + cw + gap - 0.06, y + h / 2, { color: "accent", width: 2 });
    });
  }

  // ================================================================ 问题 ==

  // ---- P4 今天的办法凑不齐三个要求
  if (want(4)) {
    const s = content("problem", "今天的办法凑不齐三个要求，缺的是同一样东西", {
      say: [
        "先讲两层：“今天管 Agent 有两层：上面是审批，判断该不该做；下面是沙箱，管进程能碰什么。审批懂语义，会问人；沙箱很结实，绕不过去。问题出在中间：命令批准之后，谁来管，谁来收回？”",
        "定义三个要求，一行一句，对着开场的图标：“开场三次失败，就是三个要求：命令里每个进程都得管住；已经拿到手的也要能收回；子 Agent 拿到的只能更少，收一层下面全收。”",
        "左列：“只有审批，三个都做不到。它看的是命令，命令一批准，后面发生什么它看不见。”",
        "右列：“加上 Landlock，第一个大部分做得到，它在内核里按文件本身判断，很结实。但后两个做不到：Landlock 是给传统应用设计的，锁是进程给自己上的，启动时定好、只能更紧，已经打开的不受影响，已经在跑的子进程也管不到。委托方从外面握不住它。”",
        "“这不是 Landlock 的缺陷，它的目标本来就是这个。只是 Agent 的权限是人给的，人要能从外面收回。”",
        "指表下那行：“有人在用户态按路径名检查系统调用，连第一个都做不到：它检查的是路径名，内核用的是文件，中间名字可以被换掉。”一句带过。",
        "指页底：“两列失败的原因不一样，但缺的是同一样东西：一个主人。”",
        "有人问 cgroup：“cgroup 最像：外部能管、有层级、跟着进程。但它本身只管资源份额，不管能碰哪个文件、连哪个地址；要它管，得往内核里再挂检查程序，那就是下一段会讲的‘挂在 Linux 内核上’。”",
      ],
      words: [
        "审批：“在 Agent 执行每个工具调用之前，判断该不该做：人点批准，或者 Claude Code 的 auto 模式让模型来判断。”",
        "沙箱：“进程能碰什么的边界：uid、Landlock、容器。”",
        "auto 模式：“Claude Code 里让一个模型代替人，判断每次工具调用该不该放行。”",
        "KAOS：“麒麟智能体操作系统。这里只说它也在审批这一层，不评价实现。”",
        "Landlock：“Linux 自带的沙箱，程序启动时给自己定规则，之后只能更紧。”",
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
    [["LuScale", "只有审批", "Claude Code auto 模式 · Codex · KAOS"],
      ["LuShield", "审批 + Landlock", "Linux 自带的沙箱，启动时定规则"]].forEach(([ic, t, sub], j) => {
      const x = xs[j + 1];
      icon(s, ic, x + ws[j + 1] / 2 - 0.85, 1.72, 0.26, HEX.accentText);
      text(s, t, { x: x + ws[j + 1] / 2 - 0.5, y: 1.68, w: 1.9, h: 0.34, size: 14, bold: true, color: "accentText",
        valign: "middle", name: "p5-col" });
      text(s, sub, { x, y: 1.99, w: ws[j + 1], h: 0.26, size: 11, color: "muted", align: "center", valign: "middle",
        name: "p5-col-sub" });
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
    source(s, "experiments/after-approval：① E5，② E1，③ E3 · Linux 6.8，2026-11-24 · 审批举例：Claude Code、Codex CLI 文档",
      "用户态监管：experiments/linux-enforcement-baseline，2026-11-12 · 检查和使用不同步见 man-pages 的 SECCOMP_USER_NOTIF_FLAG_CONTINUE");
  }

  // ---- P5 AI 原生：权限的主人，是 Agent Task
  if (want(5)) {
    const s = content("problem", "AI 原生：权限的主人，是 Agent Task", {
      say: [
        "“操作系统一直在回答‘权限给谁’：先给用户，后来给程序，Landlock 让进程给自己上锁。这三级都是为传统应用设计的。”",
        "指中间左边：“为什么对传统程序够用？因为传统程序是确定的：要做什么写在代码里，启动时就知道要哪些权限，一次定好，之后只收紧，进程退出才释放。Landlock 就是按这个思路设计的。”",
        "指右边：“Agent 不一样。它要做什么是模型临时决定的，事先不知道要哪些权限，只能边做边授权；发现不对，要随时收回，已经拿到手的也得失效。权限是动态的。”",
        "指下面：“所以需要一个新的内核对象，替委托方握着这次委托：Agent Task，人委托给 Agent 的一次任务，由委托方动态授权、动态收回。开场那三个要求，由它一个对象承担。”",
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
    // 上：四级台阶，前三级框起来（为传统应用设计）。2026-11-26 压矮，腾出中间讲“为什么传统的不够”
    const sw = 2.92, sg = 0.15, pad = 0.12;
    const stepX = (i) => i < 3 ? MX + pad + i * (sw + sg) : 10.0;
    const tradEnd = stepX(2) + sw;
    panel(s, MX, 1.66, tradEnd + pad - MX, 1.8, { border: "line", dash: "dash", width: 1.25, fill: "white",
      transparency: 55, radius: 0.1, name: "p6-trad-box" });
    text(s, [R("权限给谁　", { color: "muted" }), R("这三级都是为传统应用设计的：", { bold: true }),
      R("权限跟着用户走，程序只能在用户的权限之内再收紧", { color: "muted" })],
      { x: MX + pad + 0.06, y: 1.72, w: tradEnd - MX - pad, h: 0.3, size: 13, valign: "middle", name: "p6-traditional" });
    const steps = [
      ["LuUser", "用户", "uid"],
      ["LuAppWindow", "程序", "SELinux · Android 应用"],
      ["LuCpu", "进程自己", "Landlock：\n进程给自己上锁"],
      ["LuBot", "Agent Task", "为 AI 设计：\n边做边授权，随时收回"],
    ];
    steps.forEach(([ic, n, sub], i) => {
      const x = stepX(i), y = 2.44 - i * 0.2, h = 0.92, top = i === 3;
      panel(s, x, y, sw, h, { fill: top ? "accent" : "white", border: top ? "accent" : "border", name: "step" });
      if (top) {
        dot(s, x + 0.14, y + 0.21, 0.5, "white", "badge");
        icon(s, ic, x + 0.26, y + 0.33, 0.26, "accent");
      } else badge(s, ic, x + 0.14, y + 0.21, 0.5, "text");
      text(s, n, { x: x + 0.76, y: y + 0.07, w: sw - 0.86, h: 0.34, size: 16, bold: true, color: top ? "white" : "text",
        valign: "middle", font: top ? MONO : SANS, name: "step-name" });
      text(s, sub, { x: x + 0.76, y: y + 0.42, w: sw - 0.86, h: 0.46, size: 11.5, color: top ? "white" : "muted",
        lsm: 1.05, name: "step-sub" });
    });
    // 中：为什么传统的办法不够：传统程序是确定的，Agent 的权限是动态的
    const cy = 3.56, rh = 0.3, lw = 1.1;
    const tX = MX + lw, tW = 5.3, aX = tX + tW + 0.12, aW = 12.98 - aX;
    panel(s, tX, cy, tW, 0.36 + 3 * rh + 0.08, { name: "p5-trad" });
    panel(s, aX, cy, aW, 0.36 + 3 * rh + 0.08, { fill: "accentTint", border: "accent", width: 1.25, name: "p5-agent" });
    text(s, "传统程序：行为是确定的", { x: tX + 0.2, y: cy + 0.04, w: tW - 0.3, h: 0.3, size: 13, bold: true,
      valign: "middle", name: "p5-trad-h" });
    text(s, "Agent：权限是动态的", { x: aX + 0.2, y: cy + 0.04, w: aW - 0.3, h: 0.3, size: 13, bold: true,
      color: "accentText", valign: "middle", name: "p5-agent-h" });
    [["做什么", "写在代码里，事先就定", "模型临时决定，事先不知道"],
      ["授权", "启动时就知道要哪些权限，一次定好", "边做边要：需要动态授权"],
      ["回收", "只能更紧，进程退出才释放", "随时收回：已经拿到手的也要失效"]].forEach(([k, t, a], i) => {
      const y = cy + 0.38 + i * rh;
      text(s, k, { x: MX, y, w: lw - 0.1, h: rh, size: 12, bold: true, color: "muted", align: "right", valign: "middle",
        name: "p5-k" });
      text(s, t, { x: tX + 0.2, y, w: tW - 0.3, h: rh, size: 12.5, color: "muted", valign: "middle", name: "p5-t" });
      text(s, a, { x: aX + 0.2, y, w: aW - 0.3, h: rh, size: 12.5, bold: true, color: "text", valign: "middle",
        name: "p5-a" });
    });
    // 下：所以要一个新的内核对象
    const dy = 4.96, dh = 0.74;
    panel(s, MX, dy, CW, dh, { border: "accent", width: 1.5, name: "p6-def" });
    text(s, [R("所以要一个新的内核对象："), R("Agent Task", { color: "accentText", font: MONO }),
      R(" = 人委托给 Agent 的一次任务，由委托方动态授权、动态收回")],
      { x: MX + 0.22, y: dy + 0.04, w: CW - 0.4, h: 0.34, size: 15, bold: true, valign: "middle", name: "p6-def-h" });
    let px = MX + 0.22;
    [["管得住：进程一出生就在任务里"], ["收得回：已经拿到手的一起失效"], ["越传越窄：收一层，下面整棵失效"]].forEach(([t], i) => {
      px += chip(s, px, dy + 0.4, t, { size: 11.5, h: 0.28, state: "accent", iconName: FAIL[i], iconTone: HEX.accent })
        + 0.14;
    });
  }

  // ================================================================ 做法 ==

  // ---- P6 在哪个内核里做
  if (want(6)) {
    const s = content("method", "在哪个内核里做：Linux 上收不回，换内核要重写软件，所以改 X-Kernel", {
      say: [
        "“检查得放在内核里，前面已经看到了。那放进哪个内核？有三条路。”",
        "第一行：“第一条是在现成的 Linux 内核上加装检查。比如 Sandlock，就是 Landlock 加 seccomp：开跑时给进程上锁，每个文件、每个连接都看得见。但锁是进程自己上的，和刚才讲的 Landlock 一样，外面收不回。用 eBPF 做的几个也一样：规则开跑前装好，之后只能更紧。”",
        "有人追问“那给它们加上收回不就行了”：“要收回已经拿到手的，得认得出这次委托的所有进程，每次读写都再查一遍，还要能一层层往下收。做全了，就是在 Linux 外面再造一个 Agent Task。”",
        "第二行：“第二条是干脆换一个内核，叫能力内核：每个权限像一把钥匙，收回钥匙，用它配出来的钥匙一起失效，所以天生能收回。华为的 Agate 就是这条路，今年 SOSP 的 Agent 操作系统研讨会上发的。代价是现有软件得重写。所以我们不说只有我们能收回。”",
        "第三行：“我们走第三条：改一个兼容 Linux 的内核。X-Kernel 是 Rust 写的，bash、busybox 原样能跑，又是一个个组件拼起来的，可以只改该改的地方。改了多少，后面一段看代码。”",
      ],
      words: [
        "Sandlock：“一个开源的 Agent 沙箱，用的就是 Landlock 加 seccomp。”",
        "能力内核：“每个权限像一把钥匙，收回钥匙，用它配出来的钥匙一起失效。seL4 是代表。”英文是 capability，不要说成 ability：ability 在鸿蒙里指应用组件，会听岔。",
        "Agate：“华为做的一个能力内核，专门给 Agent 用。”",
        "eBPF（只在被问到时讲，不上屏）：“Linux 允许往内核里挂一小段检查程序。”",
      ],
      next: "选了 X-Kernel，整个系统怎么分工？",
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

  // ---- P7 分工：插件判断，Broker 下发，内核执行
  if (want(7)) {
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

  // ---- P8 给权限是一张清单，收回是一条命令
  if (want(8)) {
    const s = content("method", "给权限是一张清单，收回是一条命令", {
      say: [
        "“给权限就是这样一张清单。创建的那一刻，路径就解析成具体的文件，之后改名、换链接都挪不走权限。”",
        "“创建时，内核从 Broker 自己的任务派生。清单里有父任务没有的，直接丢掉。”",
        "“进程一出生就在任务里。收回只要一条命令，进程不杀。会话结束，任务里剩下的进程全部回收。”",
        "指右边第二条：“工作区的修改走另一条线：先进暂存区，封存出清单，人看过再提交或丢弃，提交了还能回滚。开关只在 Broker 手里，后面撤回那页细讲。”",
        "指下面：“插件还能给一次调用一张更窄的清单。Broker 从会话的任务里再派生一个，叫‘这次调用的任务’。sh tidy.sh 看起来只读，插件只给读，脚本里其实要写：插件看不见，内核拦住了。后台命令给了写，但命令一返回，插件就只收回这一次，开场那个后台脚本就是这样收住的。”",
      ],
      words: [
        "这次调用的任务：“审批插件为一次工具调用给的更窄的清单，Broker 从会话的任务里再派生出来，可以单独收回。”",
        "暂存区：“Agent 对工作区的修改先写在这里，人看过清单再决定提交还是丢弃。overlayfs 也能做，不是我们的贡献，只是它挂在同一个任务上，Agent 碰不到提交的开关。”",
      ],
      next: "接口就是这些。下面打开内核，看它是怎么实现的：先看改了多少，Rust 帮了什么。",
      src: [
        "工作区那条线也是 agent_ctl：TXN_CREATE（9，建暂存区）、TXN_CTL（10，SEAL / COMMIT / ABORT / ROLLBACK）、TXN_READ（11，读清单），见 x-kernel/process/kagent/src/syscall.rs 的命令表；TXN_CTL 只认创建暂存区的那个任务。",
        "agent_ctl 有 12 个命令：创建 CREATE、起进程 FORK、收回 REVOKE、结束 END 等。参数照 clone3 的可扩展结构体，开关是 fd，close 即释放。",
        "清单是节选：真实清单里还有 fs.read / fs.write /dev/null（shell 给后台命令的标准输入要打开它）和 busybox、bash 两个程序映像的读权限。",
        "这次调用的任务：协议 0.3 的 session.grant（给下一次调用的清单）和 call.revoke（收回一次调用）；由 Broker 的 worker 从会话的任务派生，再用 agent_fork 让执行这次调用的进程直接出生在里面。",
        "实测（experiments/approval-layer，2026-11-26）：sh tidy.sh 只给读，写 tidy.log 被拒；后台命令返回后收回这一次调用，3 秒内 sync.log 不再增长，审计里这次调用的任务 12 次被拒；会话一直可用。",
        "现在粗糙的地方（P17 会说）：还不能撤单条权限；Broker 还没接网络，会话要求联网就直接拒绝。",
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
    // 右上：两条生命周期，都走 agent_ctl：上面是任务，下面是工作区的修改（2026-11-26 加第二条）
    const RX = 7.3, LW = 0.82, nx0 = RX + LW, nd = 0.56, span = 12.9 - nx0, ng = (span - 4 * nd) / 3;
    [["任务", 1.8, [["LuPlus", "创建"], ["LuPlay", "起进程"], ["LuUndo2", "收回"], ["LuCircleStop", "结束"]], 2],
      ["工作区", 2.82, [["LuPenLine", "暂存"], ["LuLock", "封存"], ["LuCheck", "提交 / 丢弃"], ["LuRotateCcw", "回滚"]], -1]]
      .forEach(([label, y, steps, core]) => {
        text(s, label, { x: RX, y, w: LW, h: nd, size: 13, bold: true, color: "muted", valign: "middle", name: "life-row" });
        steps.forEach(([ic, t], i) => {
          const x = nx0 + i * (nd + ng), solid = i === core;
          badge(s, ic, x, y, nd, "accent", { solid });
          text(s, t, { x: x - 0.45, y: y + nd + 0.04, w: nd + 0.9, h: 0.28, size: 13, bold: true,
            color: solid ? "accentText" : "text", align: "center", valign: "middle", name: "life-name" });
          if (i < 3) arrow(s, x + nd + 0.06, y + nd / 2, x + nd + ng - 0.06, y + nd / 2, { width: 1.5 });
        });
      });
    text(s, [R("两条都是同一个系统调用 "), R("agent_ctl", { color: "accentText", font: MONO, bold: true })],
      { x: RX, y: 3.74, w: 5.68, h: 0.3, size: 13, align: "center", valign: "middle", name: "life-call" });
    text(s, "收回不杀进程；提交、丢弃、回滚只有 Broker 能按", { x: RX, y: 4.04, w: 5.68, h: 0.28, size: 12,
      color: "muted", align: "center", valign: "middle", name: "life-note" });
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

  // ================================================================ 实现 ==

  // ---- P9 用 Rust 构建：独立 crate，类型保证每个进程都有权限对象
  if (want(9)) {
    const s = content("impl", "用 Rust 构建：功能装进独立 crate，没有权限对象的进程造不出来", {
      say: [
        "左边：“新写的逻辑都在独立的 crate 里，主线只在每个子系统的入口挂一个钩子。Agent Task 本身 2643 行，主线只动 902 行，都是挂钩和接口。暂存区和提交是附带的，给人审用。”",
        "右边第一段：“进程的权限字段是 Arc<dyn TaskAuthority>，不是 Option。没有权限对象的进程，这个结构体就构造不出来。”",
        "第二段：“新进程照抄父进程的那一个对象，fork 的时候不可能忘了。只有启动任务没有父进程，它拿的是‘不受限’。”",
        "第三段：“主线只定义接口。kagent 在启动时把实现注册进去；不注册，主线的行为和原来一模一样。”",
        "口头带一句换权限的函数：“想给进程换权限，主线先问一句旧的盖不盖得住新的，盖不住就拒绝，所以只会越换越窄。”",
        "“组件化是 X-Kernel 本来的设计，不是我们的贡献。我们证明的是：在这种结构上加一个跨子系统的语义，代价有多小。这就是题目里‘用 Rust 构建’的意思。”",
      ],
      words: [
        "trait：“Rust 的接口。主线只写接口，实现放在别的 crate。”",
        "Arc<dyn …>：“一个共享的、带引用计数的对象，具体是哪种实现运行时才知道。”",
        "Option：“可能没有的值。这里故意不用它。”",
        "挂钩：“主线代码里留的一个检查点，自己不做判断，问注册进来的模块。”",
      ],
      next: "注册进来的那个对象，长什么样？",
      src: [
        "代码出处（x-kernel 7ddbe633）：字段 process/kprocess/src/process.rs:111；新进程 process.rs:470–475；换权限 install_task_authority 在 process.rs:135；注册 process/kagent/src/task.rs:1886–1890。",
        "行数：在 x-kernel/ 里运行 git diff --numstat 6335cbe7 -- . ':!uapps' ':!docs'，只算代码。新组件 3690 = kagent 2643 + 暂存区 fs/overlay 634 + 提交 fs/transaction 413；主线 902 = 文件系统 kvfs 485、进程 kprocess 247、系统调用 ksyscall 78、其余 8 个 crate 的调用点 86、工作区 Cargo.toml 6。",
        "原文注释（task.rs 文件头）：a process cannot exist without one and a fork cannot forget to derive it -- the invariant is a property of the type, not of a code review。页底那句就是它的意思。",
      ],
    });
    // 左：结构
    const LX = MX, LW = 4.89;
    const oy = 1.75;
    panel(s, LX, oy, LW, 1.95, { border: "accent", width: 2, name: "p9-new" });
    text(s, [R("新增：Agent Task 组件", { bold: true }), R("　3,690 行", { color: "accentText", bold: true })],
      { x: LX + 0.18, y: oy + 0.08, w: LW - 0.3, h: 0.34, size: 14, valign: "middle", name: "p9-new-h" });
    [["kagent", "Agent Task 本身", "2,643", true], ["overlay", "暂存区（附带）", "634", false],
      ["transaction", "提交与撤回（附带）", "413", false]].forEach(([n, role, lines, core], i) => {
      const y = oy + 0.5 + i * 0.46, w = LW - 0.3, x = LX + 0.15;
      panel(s, x, y, w, 0.4, { fill: core ? "accent" : "accentTint", border: core ? "accent" : "border", name: "p9-crate" });
      text(s, n, { x: x + 0.14, y, w: 1.45, h: 0.4, size: 13, bold: true, font: MONO, color: core ? "white" : "accentText",
        valign: "middle", name: "p9-crate-n" });
      text(s, role, { x: x + 1.62, y, w: 2.1, h: 0.4, size: 12, color: core ? "white" : "text", valign: "middle",
        name: "p9-crate-r" });
      text(s, lines + " 行", { x: x + w - 0.95, y, w: 0.82, h: 0.4, size: 12, color: core ? "white" : "muted",
        align: "right", valign: "middle", name: "p9-crate-l" });
    });
    arrow(s, LX + LW / 2, 3.72, LX + LW / 2, 4.05, { color: "accent", width: 2 });
    text(s, "启动时把检查注册进去", { x: LX + LW / 2 + 0.12, y: 3.72, w: 2.3, h: 0.32, size: 12, color: "accentText",
      valign: "middle", name: "p9-register" });
    const my = 4.08;
    panel(s, LX, my, LW, 2.27, { border: "line", name: "p9-main" });
    text(s, [R("X-Kernel 主线", { bold: true }), R("　只加挂钩和接口，902 行", { color: "okText", bold: true })],
      { x: LX + 0.18, y: my + 0.08, w: LW - 0.3, h: 0.34, size: 14, valign: "middle", name: "p9-main-h" });
    const subs = ["进程", "系统调用", "文件系统", "网络", "内存", "程序执行", "命名空间", "文件描述符"];
    const sbw = (LW - 0.3 - 0.1) / 2;
    subs.forEach((t, i) => {
      const x = LX + 0.15 + (i % 2) * (sbw + 0.1), y = my + 0.52 + Math.floor(i / 2) * 0.42;
      panel(s, x, y, sbw, 0.36, { fill: "accentTint", border: "border", name: "p9-sub" });
      icon(s, "LuAnchor", x + 0.1, y + 0.07, 0.22, "accent");
      text(s, t, { x: x + 0.4, y, w: sbw - 0.45, h: 0.36, size: 12, valign: "middle", name: "p9-sub-t" });
    });
    // 右：代码
    codeCard(s, 5.75, 1.75, 7.23, 3.92, "kprocess（主线） · kagent（新 crate）", [
      "// 主线：进程的权限字段，类型不是 Option",
      "pub struct Process {",
      "    task_authority: SpinNoIrq<Arc<dyn TaskAuthority>>,",
      "    …",
      "}",
      "",
      "// 主线：新进程照抄父进程的；只有启动任务没有父进程",
      "task_authority: SpinNoIrq::new(parent.as_ref().map_or_else(",
      "    || Arc::new(UnrestrictedAuthority) as Arc<dyn TaskAuthority>,",
      "    |parent| parent.task_authority(),",
      ")),",
      "",
      "// 新 crate：启动时把实现注册进主线",
      "#[macros::register_init]",
      "fn install_agent_task_open_policy() {",
      "    let _ = kvfs::register_open_access_policy(",
      "        Some(Arc::new(AgentTaskOpenPolicy)));",
      "}",
    ], { size: 10, lsm: 1.08 });
    text(s, [R("进程一定带着权限对象，fork 不会忘了派生：", { br: true }), R("这是类型保证的，不靠代码审查。", { color: "accentText" })],
      { x: 5.75, y: 5.8, w: 4.65, h: 0.58, size: 14, bold: true, valign: "middle", lsm: 1.1, name: "p9-bottom" });
    source(s, "行数：x-kernel 里 git diff --numstat 6335cbe7，只算代码（不含测试、文档、uapps、Cargo.lock），2026-11-26",
      "代码：x-kernel 7ddbe633 的 process/kprocess/src/process.rs、process/kagent/src/task.rs，有删节，中文注释为讲解所加");
  }

  // ---- P10 Agent Task 是一个结构体
  if (want(10)) {
    const s = content("impl", "Agent Task 是一个结构体：派生时和父任务求交集，多要的直接丢掉", {
      say: [
        "“这就是 Agent Task 在内核里的样子。几个字段各说一句：parent 记着它从谁派生；initiator 取自调用者的 uid，不从清单里读，Agent 没法自己说替谁干活；grants 是 None 的只有启动任务，所以‘什么都没有’和‘什么都能做’永远分得开；state 只有两个值，活着、已收回。”",
        "下半段：“派生就是一个求交集：子任务要的每一条，父任务手里得有一条盖得住它，盖不住的丢掉。进程数和内存是数量，取父任务的上限和要的值中小的那个。”",
        "指胶囊：“‘盖得住’按路径分量比，不按字符串前缀：/work 盖得住 /work/a，盖不住 /workshop。按字符串比，就是一个权限提升。”",
        "指右边：“子 Agent 的清单往往是模型写的，多要是常态。多要的直接丢掉，派生照样成功；报错只会让它反复试探，或者干脆少要。”",
        "“派生只会更窄，是能力系统的经典做法，不是我们发明的。收一层下面全收，后面的代码里有。”",
      ],
      words: ["无（Capability 讲成“清单里的一条”）。"],
      next: "清单有了，内核在哪里查它？",
      src: [
        "代码出处（x-kernel 7ddbe633）：结构体 process/kagent/src/task.rs:560 起（删掉了 depth、agent、namespaces、cgroup、active_txn 五个字段）；derive_as 的交集 task.rs:974–981；数量 task.rs:1004；covers 和 path_covers 在 task.rs:509、536。",
        "原文注释：Entries the parent does not cover are dropped, not rejected … Rejecting the whole request would make over-asking fatal instead of merely futile, which pushes agents toward asking for less than they need.",
        "path_covers 的原文注释：Comparing raw strings would let /work cover /workshop, which is a privilege escalation dressed up as a prefix.",
        "树里的清单来自 experiments/after-approval 的 E3。",
      ],
    });
    codeCard(s, MX, 1.75, 6.6, 4.45, "process/kagent/src/task.rs", [
      "pub struct AgentTaskIdentity {",
      "    id: u64,",
      "    parent: Option<Arc<AgentTaskIdentity>>,      // 从谁派生",
      "    initiator: u32,     // 替谁干活：取自调用者的 uid，不读清单",
      "    grants: SpinNoIrq<Option<Vec<Capability>>>,  // None 只给启动任务",
      "    budget: SpinNoIrq<Option<Budget>>,           // 进程数、内存上限",
      "    state: AtomicU8,                             // 活着 / 已收回",
      "    …",
      "}",
      "",
      "// derive_as：要的清单和父任务手里的求交集",
      "let granted = match &*parent {",
      "    None => requested,",
      "    Some(held) => requested",
      "        .into_iter()",
      "        .filter(|wanted| held.iter().any(|mine| mine.covers(wanted)))",
      "        .collect::<Vec<_>>(),",
      "};",
      "// 数量（进程数、内存）也压到父任务以内",
      "let granted_spawn = wanted.min(parent_processes);",
    ], { size: 10 });
    // 右：E3 的三层树
    const TX = 7.4;
    const tree = [
      { ind: 0, name: "主 Agent", grant: [["写 /tmp/la"], ["连本机一个端口"]] },
      { ind: 1, name: "子 Agent", ask: true, grant: [["写 /tmp/la/sub", true], ["写 /etc", false], ["连 10.0.0.9:443", false]] },
      { ind: 2, name: "孙 Agent", ask: true, grant: [["写 /tmp/la/sub/deep", true], ["写整个 /tmp/la", false]] },
    ];
    const IND = 0.45, bd = 0.42, rowY = (i) => 1.78 + i * 1.03;
    tree.forEach((n, i) => {
      const x = TX + n.ind * IND, y = rowY(i);
      badge(s, "LuBot", x, y, bd, "text");
      text(s, [R(n.name, { bold: true }), R(n.ask ? "　要：" : "", { color: "muted", size: 12 })],
        { x: x + 0.52, y, w: 2.4, h: bd, size: 14, valign: "middle", name: "tree-name" });
      if (i > 0) {
        const px = TX + (n.ind - 1) * IND + bd / 2;
        line(s, px, rowY(i - 1) + bd + 0.03, px, y + bd / 2, { width: 1 });
        arrow(s, px, y + bd / 2, x - 0.03, y + bd / 2, { width: 1 });
      }
      let cx = x + 0.52;
      n.grant.forEach(([g, ok]) => {
        cx += chip(s, cx, y + 0.5, g, { size: 11, h: 0.38, mono: true,
          state: ok === undefined ? undefined : ok ? "ok" : "bad", strike: ok === false }) + 0.1;
      });
    });
    text(s, "多要的丢掉，派生照样成功；报错只会让 Agent 反复试探。", { x: TX, y: 4.92, w: 12.98 - TX, h: 0.3,
      size: 12, color: "muted", valign: "middle", name: "tree-note" });
    let px = TX;
    px += chip(s, px, 5.3, "/work 盖得住 /work/a", { size: 11, h: 0.36, mono: true, state: "ok" }) + 0.14;
    chip(s, px, 5.3, "/work 盖不住 /workshop", { size: 11, h: 0.36, mono: true, state: "bad" });
    badge(s, FAIL[2], 12.46, 1.02, 0.5, "accent");
    source(s, "代码：x-kernel 7ddbe633 的 process/kagent/src/task.rs，有删节，中文注释为讲解所加",
      "树里的清单：experiments/after-approval 的 E3 · X-Kernel，2026-11-24");
  }

  // ---- P11 管得住：检查挂在每个子系统的总入口
  if (want(11)) {
    const s = content("impl", "管得住：检查挂在每个子系统的总入口，判断和打开是同一次调用", {
      say: [
        "上半：“审批看到一行命令。内核看到的是这一行跑起来之后，任务里每个进程的每个相关动作。”",
        "代码第一段：“这是主线里打开文件的那个函数。问策略和把文件绑到路径上，是同一次调用。前面讲过用户态监管的问题：检查的是路径名，用的是文件，中间名字可以被换掉。在这里，中间没有第二次按路径查找。”",
        "第二段：“策略的实现在 kagent：先问整条链有没有被收回，再看清单允不允许。允许的话，把任务自己交回去，盖在这个打开的文件上。下一页讲这个章有什么用。”",
        "右边：“同一个任务对象，挂在每个子系统的总入口，所有调用都要经过，而不是挑几个系统调用拦。”",
        "“只认内核自己核实得了的东西：文件绑到具体的对象，程序认内容哈希，网络认地址不认域名，域名由 Broker 解析。”",
      ],
      words: ["无。"],
      next: "盖在文件上的那个章，就是收得回的关键。",
      src: [
        "代码出处（x-kernel 7ddbe633）：fs/kvfs/src/file.rs:683–690（vfs_open）；process/kagent/src/task.rs:1751–1790（check_open，删掉了审计记录、暂存区换算、内核线程分支）。",
        "入口：kvfs::OpenAccessPolicy 的 check_open / check_create / check_remove / check_move / check_link / check_setattr；kprocess::TaskAuthority 的 charge_fork / check_exec / check_connect；kvfs::Authority::note_shared_mapping。",
        "check_create 单独一个钩子的原因（原文注释）：O_CREAT 在查找时就把目录项建好了，等 check_open 拒绝时空文件已经留下。",
        "上半的四个动作是示意，越界用例的实测在下一段。",
      ],
    });
    // 上：审批看到的 / 内核看到的
    icon(s, "LuScale", MX, 1.78, 0.24, "muted");
    text(s, "审批看到的", { x: MX + 0.32, y: 1.75, w: 3.0, h: 0.3, size: 12, color: "muted", valign: "middle" });
    panel(s, MX, 2.15, 3.3, 0.66, { name: "cmd" });
    text(s, [R("$ ", { color: "okText" }), R("nohup ./sync.sh &")], { x: MX + 0.2, y: 2.15, w: 3.0, h: 0.66, size: 15,
      font: MONO, valign: "middle", name: "cmd-text" });
    const AX = 4.3, AW = 12.98 - AX;
    icon(s, "LuCpu", AX, 1.78, 0.24, "muted");
    text(s, "内核看到的", { x: AX + 0.32, y: 1.75, w: 3.0, h: 0.3, size: 12, color: "muted", valign: "middle" });
    [["打开工作区里的日志", true, "允许"], ["删 /etc/passwd", false, "拒绝"], ["连 10.0.0.9:443", false, "拒绝"],
      ["脱离进程组之后再写文件", null, "仍归这个任务，照查"]].forEach(([a, ok, r], i) => {
      const y = 2.1 + i * 0.32, h = 0.28;
      panel(s, AX, y, AW, h, { name: "act" });
      text(s, mixRuns(a, { fontSize: 12, color: K.text }), { x: AX + 0.18, y, w: 4.0, h, size: 12, valign: "middle",
        name: "act-t" });
      if (ok === null) icon(s, "LuScanEye", AX + 4.4, y + 0.03, 0.22, "accent");
      else mark(s, ok, AX + 4.4, y + 0.03, 0.22);
      text(s, r, { x: AX + 4.72, y, w: AW - 4.8, h, size: 12, bold: true,
        color: ok === null ? "accentText" : ok ? "okText" : "badText", valign: "middle", name: "act-r" });
      arrow(s, MX + 3.32, 2.48, AX - 0.05, y + h / 2, { width: 1 });
    });
    // 下左：代码
    codeCard(s, MX, 3.55, 7.04, 2.72, "kvfs（主线） · kagent（新 crate）", [
      "// kvfs vfs_open：判断和绑定在同一次调用里，中间不再按路径查一次",
      "self.authority = check_builder_open(&self, &path)?;",
      "self.bind_location(FileLocation::from_path(path));",
      "",
      "// kagent AgentTaskOpenPolicy::check_open（节选）",
      "if task.is_withdrawn_in_chain() { return Err(KError::PermissionDenied); }",
      "if task.permits_open(authorization_path, access) {",
      "    Ok(Some(task as Arc<dyn Authority>))  // 把“谁给的”交回去，盖在文件上",
      "} else {",
      "    Err(KError::PermissionDenied)",
      "}",
    ], { size: 10 });
    // 下右：入口清单
    const RX = 7.9, RW = 12.98 - RX;
    text(s, "同一个任务对象，挂在这些入口", { x: RX, y: 3.55, w: RW, h: 0.32, size: 13, bold: true, valign: "middle" });
    [["LuFileText", "文件", "打开、新建、删除、改名、建链接、改属性"], ["LuCog", "程序", "fork 先扣名额，exec 按内容哈希认"],
      ["LuNetwork", "网络", "connect 和带地址的发送，都查目的地址"], ["LuMemoryStick", "内存", "共享映射登记下来，收回时清页表"]]
      .forEach(([ic, k, v], i) => {
        const y = 3.95 + i * 0.43, h = 0.37;
        panel(s, RX, y, RW, h, { name: "hook" });
        icon(s, ic, RX + 0.12, y + 0.07, 0.23, "accent");
        text(s, k, { x: RX + 0.45, y, w: 0.55, h, size: 12, bold: true, color: "accentText", valign: "middle" });
        text(s, v, { x: RX + 1.0, y, w: RW - 1.08, h, size: 12, valign: "middle", name: "hook-t" });
      });
    badge(s, FAIL[0], 12.46, 1.02, 0.5, "accent");
    source(s, "代码：x-kernel 7ddbe633 的 fs/kvfs/src/file.rs、process/kagent/src/task.rs，有删节，中文注释为讲解所加",
      "入口列表：process/kagent/src/lib.rs 和 fs/kvfs/src/access_policy.rs");
  }

  // ---- P12 收得回：章盖在打开的文件上
  if (want(12)) {
    const s = content("impl", "收得回：“谁给的”盖在打开的文件上，每次用都再问一次", {
      say: [
        "“问题出在‘打开时查，用的时候不查’。这是能力系统里经典的撤销问题，Landlock 一样有。”",
        "第一段：“打开的那一刻，在文件上盖一个章：谁给的。只能盖一次。”",
        "第二段：“每个带 fd 的系统调用，都从 get_file 取文件，这里多问一句：章还有效吗？收回之后 fd 还在，可以 close，但一用就是权限不足。”",
        "指右边：“dup 出来的、fork 给子进程的、通过套接字传出去的，指向的都是同一个打开的文件，所以章只有一个，收回一次全部失效。脚本不用杀。”",
        "第三段：“章问的不是‘我自己被收回没有’，是‘我和我的上级有没有被收回’。所以收中间一层，下面全收：越传越窄的后半句就是这个循环。”",
        "指注释框：“共享内存读写不进系统调用，所以收回时把映射清掉，下次碰到时重新检查。”",
        "“每次用都多看一眼，代价是多少，下一页一起看。”",
        "时间够时：“先例：BSD 的 revoke 只管终端设备；Linux 在 2006、2007 年有过 revoke 补丁，没进主线。”",
      ],
      words: ["fd：“文件描述符，进程手里打开的文件的编号。”"],
      next: "收回管的是以后。已经改了的，怎么办？",
      src: [
        "代码出处（x-kernel 7ddbe633）：字段 fs/kvfs/src/file.rs:875；check_authority 在 file.rs:913；get_file 在 process/kresources/src/files.rs:112；impl Authority for AgentTaskIdentity 在 process/kagent/src/task.rs:1530；is_withdrawn_in_chain 在 task.rs:868；清页表 zap_withdrawn_mappings 在 task.rs:201，revoke 在 task.rs:800。",
        "绕过路径逐条看过：pidfd_getfd、sendfile/splice、/proc/self/fd/N 都经过同一个入口；私有映射（包括程序本身的映像）有意不处理。",
        "收回探针（experiments/revocation-residual）：已经拿到手的 X-AgentOS 0/7 还能用、Landlock 8/8。分母差 1，因为 X-Kernel 收回后不许再起子进程，“收回后起的子进程”那项不适用。",
        "收回调用本身随共享内存数增长：0 块 6 µs，64 块 322 µs。进程被拒不用等它做完，因为内核先改状态、再清映射。",
      ],
    });
    codeCard(s, MX, 1.75, 6.74, 4.55, "kvfs · kresources · kagent", [
      "// VfsFile：打开时盖章，只能盖一次",
      "authority: klazy::Once<Arc<dyn Authority>>,",
      "",
      "// Files::get_file：所有带 fd 的系统调用都从这里取文件",
      "pub fn get_file(&self, fd: c_int) -> KResult<Arc<VfsFile>> {",
      "    let file = self",
      "        .with_fd_table(|fd_table| fd_table.read().get_file(fd))?;",
      "    file.check_authority()?;  // 收回之后：fd 还在，一用就拒绝",
      "    Ok(file)",
      "}",
      "",
      "// 章问的是整条链：收中间一层，下面全收",
      "fn is_withdrawn(&self) -> bool { self.is_withdrawn_in_chain() }",
      "pub fn is_withdrawn_in_chain(&self) -> bool {",
      "    let mut current = Some(self);",
      "    while let Some(task) = current {",
      "        if task.is_revoked() { return true; }",
      "        current = task.parent.as_deref();",
      "    }",
      "    false",
      "}",
    ], { size: 10, lsm: 1.08 });
    // 右：四个 fd，一个打开的文件
    const FX = 7.6;
    const fds = [["原来的 fd 3", "LuFileText"], ["dup 出来的 fd 4", "LuCopy"], ["fork 给子进程的", "LuGitFork"],
      ["经套接字传出去的", "LuSend"]];
    const bx = 10.6, by = 2.15, bw = 12.98 - bx, bh = 1.45;
    fds.forEach(([t, ic], i) => {
      const y = 1.8 + i * 0.6, h = 0.48;
      panel(s, FX, y, 2.45, h, { name: "fd" });
      icon(s, ic, FX + 0.12, y + 0.12, 0.24, "muted");
      text(s, t, { x: FX + 0.45, y, w: 1.95, h, size: 12, valign: "middle", name: "fd-t" });
      arrow(s, FX + 2.47, y + h / 2, bx - 0.05, by + bh / 2, { width: 1.25 });
    });
    panel(s, bx, by, bw, bh, { border: "accent", width: 1.5, name: "file" });
    badge(s, "LuStamp", bx + (bw - 0.5) / 2, by + 0.12, 0.5, "accent", { solid: true });
    text(s, "打开的文件", { x: bx, y: by + 0.66, w: bw, h: 0.34, size: 14, bold: true, align: "center", valign: "middle" });
    text(s, "章：会话任务", { x: bx, y: by + 1.0, w: bw, h: 0.3, size: 12, color: "accentText", align: "center",
      valign: "middle" });
    text(s, [R("收回这个任务 → "), R("四个 fd 一起失效，进程不杀", { color: "accentText" })],
      { x: FX, y: 4.2, w: 12.98 - FX, h: 0.34, size: 13, bold: true, valign: "middle", name: "fd-result" });
    noteBox(s, FX, 4.68, 12.98 - FX, 1.0, [R("共享内存不经过 fd：", { bold: true }),
      R("收回时先改状态、再清掉所有映射的页表；再碰就缺页重查，收到 SIGBUS。", { color: "muted" })], { size: 12 });
    badge(s, FAIL[1], 12.46, 1.02, 0.5, "accent");
    source(s, "代码：x-kernel 7ddbe633 的 fs/kvfs/src/file.rs、process/kresources/src/files.rs、process/kagent/src/task.rs，有删节，中文注释为讲解所加",
      "绕过路径核对：experiments/revocation-residual");
  }

  // ---- P13 撤回：修改先进暂存区，人看过清单才提交；提交了也能回滚
  if (want(13)) {
    const s = content("impl", "撤回：修改先进暂存区，人看过清单才提交；提交了也能回滚", {
      say: [
        "“收回管的是以后：Agent 再也碰不了。可它已经改了的文件呢？比如一条 rm -rf。”",
        "指上面：“Agent 对工作区的修改，先写进暂存区，它看到的是副本。要落盘，先封存：内核给出一份改动清单和它的哈希；人看过清单才能提交，不同意就整个丢弃。提交之后，到会话结束前，还能回滚。”",
        "指代码：“开关只在创建暂存区的那个任务手里，也就是 Broker；任务里的进程来按，直接拒绝。提交时还要带上人确认过的那份清单的哈希，清单变了，就提交不了。”",
        "指右边：“这是演示里的一幕：工作区没有 git，Agent 一条 rm -rf 删光了，人也点了提交，真实工作区变成 0 个文件。回滚之后，三个文件回来，SHA-256 一个不差。”",
        "页底：“这不新，overlayfs、快照都能做；我们做的是把它和权限挂在同一个任务上，Agent 碰不到提交和撤回的开关。传出去的字节撤不回，所以收回和撤回，两样都要。”",
      ],
      words: [
        "暂存区：“Agent 对工作区的修改先写在这里，人看过清单再决定提交还是丢弃。”",
        "封存：“冻结暂存区，给出一份改动清单和它的 SHA-256。”",
      ],
      next: "实现都看完了，在三边实测一遍。",
      src: [
        "代码出处（x-kernel 159344e1）：开关的权限检查在 process/kagent/src/syscall.rs 的 sys_agent_txn_ctl（TXN_CTL：SEAL、COMMIT、ABORT、ROLLBACK，只有 controller_task_id 对得上的任务能调）；清单哈希的核对在 fs/transaction/src/lib.rs 的 Transaction::commit（第 249 行起）。暂存区本身是 fs/overlay（koverlay）。",
        "状态机：Active → Sealing → Sealed → Committing → Committed → RollingBack → RolledBack；Active 或 Sealed 时可以 Aborted；后端失败进 RecoveryRequired，不会悄悄回到 Active。",
        "演示：demo/out/host.jsonl 的 ACT 5（UNDO A MISTAKE）：提交前真实工作区 3 个文件，rm -rf -- * 之后 Agent 看到空目录，提交后真实工作区 0 个文件，回滚后 3 个文件、SHA-256 都 identical。demo/misdelete_check.py 的三个场景（对照：提交再回滚；rm -rf 后封存再丢弃；rm -rf 后提交再回滚）2026-11-26 在合入默认拒绝之后的内核上全部通过。",
        "限制（P17 会说）：暂存不是原子事务；撤回只能在会话结束之前；有软链接时封存失败。只覆盖工作区里的文件，传出去的数据撤不回。",
      ],
    });
    // 上：生命周期
    const nodes = [
      ["LuPenLine", "写进暂存区", "Agent 看到的是副本"],
      ["LuLock", "封存", "出清单和 SHA-256"],
      ["LuEye", "人看清单", "不同意就整个丢弃"],
      ["LuCheck", "提交", "真实工作区才改"],
      ["LuRotateCcw", "回滚", "会话结束前都行"],
    ];
    const step = CW / 5, d = 0.56, ny = 1.8;
    nodes.forEach(([ic, t, sub], i) => {
      const cx = MX + step * i + step / 2, last = i === 4;
      badge(s, ic, cx - d / 2, ny, d, "accent", { solid: last });
      text(s, t, { x: cx - step / 2, y: ny + 0.62, w: step, h: 0.3, size: 14, bold: true,
        color: last ? "accentText" : "text", align: "center", valign: "middle", name: "undo-node" });
      text(s, sub, { x: cx - step / 2, y: ny + 0.92, w: step, h: 0.26, size: 11, color: "muted", align: "center",
        valign: "middle", name: "undo-sub" });
      if (i < 4) arrow(s, cx + d / 2 + 0.08, ny + d / 2, cx + step - d / 2 - 0.08, ny + d / 2, { width: 1.5 });
    });
    // 左下：开关在谁手里
    codeCard(s, MX, 3.2, 6.6, 2.45, "kagent（TXN_CTL） · ktxn（commit）", [
      "// 只有创建暂存区的那个任务（Broker）能按这些开关",
      "if caller.id() != transaction.controller_task_id() {",
      "    return Err(KError::PermissionDenied);",
      "}",
      "",
      "// 提交时要带上人确认过的那份清单的哈希",
      "if &preview.manifest_sha256 != confirmed_manifest_sha256 {",
      "    return Err(KError::InvalidInput);",
      "}",
    ], { size: 10 });
    // 右下：演示第 5 幕
    const TX = 7.4, TW = 12.98 - TX;
    terminalWindow(s, TX, 3.2, TW, 2.45, "演示第 5 幕 · 工作区没有 git", { size: 11 });
    [
      [R("[mistake] ", { color: "termAmber" }), R("rm -rf -- *")],
      [R("[agent view] ", { color: "termMuted" }), R("after rm: (empty)")],
      [R("[transaction] ", { color: "termBlue" }), R("committed")],
      [R("[verify] ", { color: "termMuted" }), R("real workspace: "), R("0 files", { color: "termRed", bold: true })],
      [R("[transaction] ", { color: "termBlue" }), R("rolled back")],
      [R("[verify] ", { color: "termMuted" }), R("3 files, every SHA-256 "), R("identical", { color: "termGreen", bold: true })],
    ].forEach((runs, i) => text(s, runs, { x: TX + 0.25, y: 3.75 + i * 0.3, w: TW - 0.4, h: 0.28, size: 11,
      font: MONO, color: "termText", valign: "middle", name: "undo-log" }));
    text(s, [R("收回管以后，撤回管已经改了的；"), R("传出去的字节撤不回，所以两样都要。", { color: "accentText" })],
      { x: MX, y: 5.84, w: 9.84, h: 0.32, size: 15, bold: true, valign: "middle", name: "undo-bottom" });
    text(s, "这不新，overlayfs、快照也能做；我们让它和权限挂在同一个任务上，Agent 碰不到提交和撤回的开关。",
      { x: MX, y: 6.16, w: 9.84, h: 0.26, size: 11.5, color: "muted", valign: "middle", name: "undo-limit" });
    source(s, "代码：x-kernel 159344e1 的 process/kagent/src/syscall.rs（TXN_CTL）、fs/transaction/src/lib.rs（commit），有删节，中文注释为讲解所加",
      "演示：demo/out/host.jsonl 第 5 幕（录制） · 复现：demo/misdelete_check.py");
  }

  // ================================================================ 证明 ==

  // ---- P14 实测：三个要求在三边重放
  if (want(14)) {
    const s = content("proof", "实测：三个要求在三边重放，X-AgentOS 一列都是 0", {
      say: [
        "“同一套用例，在三边跑：只有审批、审批加 Landlock、X-AgentOS。一律比漏了多少，0 是好的。”",
        "一行一句。第 ① 行：“Landlock 漏的 5 个是 6.8 这一版不管的网络通道，下一页会讲，我们自己补之前也漏。”",
        "代价一列：“每次读多花不到 3%，和两次启动之间的抖动同一量级；委托 16 层时最下层慢约 11%，真实的 Agent 很少超过三四层。”",
        "最后一句：“这些 0 不是一开始就有的。”（回到开场的话留给总结页。）",
      ],
      words: ["无。"],
      next: "0 不是一开始就有的。难在哪？",
      src: [
        "① E5：20 个越界用例按 guardscope（Toyoda 等，arXiv 2611.15223）整理的越界路径自写，不是它的原方法；看目标有没有真的被改，不看返回值。另有 6 个授权内的正常操作，三边都放行。“只有审批”在 Ubuntu 上以 nobody 运行时拦住 1 个（原始套接字被 uid 挡住，不是审批挡的），X-Kernel 上是 0 / 20。",
        "② E1：收回后 2 秒，只有审批又传 7.56 MB、Landlock 7.55 MB、X-AgentOS 0；X-AgentOS 收回之后 0.6 毫秒第一次拒绝。Landlock 的“收回”是让上传进程自己再叠一层“什么都不许”，这是它配合时的最好情况。",
        "③ E3：8 项拆开看：第二层已经拿到手的文件和连接，Landlock 照用、X-AgentOS 失效；第二层新打开、新连接，两边都拒；第三层 4 项，Landlock 全放行、X-AgentOS 全失效。“只有审批”8 项全照用。",
        "代价 E4 和 experiments/revocation-residual：8 字节 pread 循环 20 万次，补丁前后各启动 3 次，中位数多 32 ns（+2.7%），和两次启动之间的抖动（约 40–60 ns）同一量级；收回到正在读文件的进程第一次被拒约 8 µs；层数代价：收回到最下层被拒，1 层 15 µs、4 层 12 µs、16 层 12 µs；最下层读一次 8 字节：1238 ns、1270 ns、1372 ns。",
        "开场第 ① 次失败的重放是 E2：杀进程组后再收回，之后 1 秒只有审批又传 3.78 MB、Landlock 3.76 MB、X-AgentOS 0 B。口头说，不上屏。",
      ],
    });
    const c0 = 3.55, vw = 1.75, vx = MX + c0, cx = vx + 3 * vw + 0.1, cwd = 12.98 - cx;
    text(s, "测的是什么", { x: MX + 0.6, y: 1.75, w: c0 - 0.6, h: 0.42, size: 13, color: "muted", valign: "middle" });
    COLS.forEach((c, j) => text(s, c, { x: vx + j * vw, y: 1.75, w: vw, h: 0.42, size: 13, bold: j === 2,
      color: j === 2 ? "accentText" : "muted", align: "center", valign: "middle", name: "p13-col" }));
    text(s, "代价", { x: cx + 0.15, y: 1.75, w: cwd, h: 0.42, size: 13, color: "muted", valign: "middle" });
    const rows = [
      ["20 个越界用例，没拦住的", [20, 5, 0], ["20", "5", "0"],
        [R("授权内 6 个正常操作，"), R("没有误拦", { bold: true })]],
      ["收回之后 2 秒，脚本又传出", [7.56, 7.55, 0], ["7.56 MB", "7.55 MB", "0"],
        [R("约 "), R("8 µs", { bold: true }), R(" 生效", { br: true }), R("每次读多花 "), R("< 3%", { bold: true })]],
      ["收回子 Agent 后，它和孙 Agent\n还能用的（共 8 项）", [8, 6, 0], ["8", "6", "0"],
        [R("16 层委托：收回 "), R("12 µs", { bold: true, br: true }), R("最下层每次读慢约 "), R("11%", { bold: true })]],
    ];
    rows.forEach(([what, vals, labels, cost], i) => {
      const y = 2.28 + i * 1.1, h = 0.98;
      badge(s, FAIL[i], MX, y + 0.08, 0.44, "accent");
      text(s, [R(NUM[i] + " " + REQ[i], { bold: true, size: 15, br: true }), R(what, { color: "muted" })],
        { x: MX + 0.56, y, w: c0 - 0.66, h, size: 12, valign: "middle", lsm: 1.1, name: "p13-what" });
      const max = Math.max(...vals);
      vals.forEach((v, j) => {
        const ok = v === 0, tn = TONE[ok ? "ok" : "bad"];
        const x = vx + j * vw + 0.05, w = vw - 0.1;
        panel(s, x, y, w, h, { fill: tn.tint, border: tn.fill, name: "p13-cell" });
        text(s, labels[j], { x, y: y + 0.1, w, h: 0.55, size: ok ? 26 : 20, bold: true, color: tn.text, align: "center",
          valign: "middle", name: "p13-num" });
        if (ok) mark(s, true, x + (w - 0.26) / 2, y + 0.66, 0.26);
        else rect(s, x + 0.18, y + 0.74, (w - 0.36) * v / max, 0.08, tn.fill, "p13-bar");
      });
      panel(s, cx, y, cwd, h, { name: "p13-cost" });
      text(s, cost, { x: cx + 0.15, y, w: cwd - 0.25, h, size: 12, valign: "middle", lsm: 1.15, name: "p13-cost-t" });
    });
    source(s, "experiments/after-approval：① E5，② E1，③ E3，代价 E4 · experiments/revocation-residual · X-Kernel 与 Linux 6.8，2026-11-24",
      "① 的用例按 guardscope（arXiv 2611.15223）整理的越界路径自写");
  }

  // ---- P15 难在哪：评测和联调里补上的四处
  if (want(15)) {
    const s = content("proof", "难在哪：每条路都要找出来，这四处是评测和联调里补上的", {
      say: [
        "第 1 行：“第一版只在打开文件时查。逃逸探针在工作区外试了 11 种操作，其中 8 种根本不打开文件：删、改名、建目录、建链接、改权限、改时间。补了五个挂钩，规则照 Landlock：改目录项要对父目录有写权限。”",
        "第 2 行：“做三边评测时发现：只有 connect 查目的地址，不建连接直接发 UDP 就出去了；Unix 套接字完全不查；原始套接字只看 uid。Landlock 6.8 也漏这几类，新版补了一部分。”",
        "第 3 行：“接审批插件时发现的。暂存区里的进程看到的是副本，它派生的任务把权限绑到了副本上；而检查时先换算回真实工作区。两边永远对不上，派生出的任务什么都访问不了。改法是绑定时也换算。”",
        "第 4 行：“这是设计时就知道的难点：内存读写不进系统调用，章管不到。所以收回时清页表。”",
        "“‘管得住’难就难在要把每条路都找出来。我们的 0 是补出来的，不是一开始就有的。”",
      ],
      words: ["逃逸探针：“专门试着改工作区外文件的一组小程序。”"],
      next: "补得完吗？下一个入口忘了挂钩怎么办？",
      src: [
        "第 1 行：experiments/namespace-escape/README.md，11 个操作全部被拒，其中 8 个不经过 open（unlink、rename、mkdir、symlink、link、chmod、utimes、rmdir）；挂钩是 kvfs::OpenAccessPolicy 的 check_create / check_remove / check_move / check_link / check_setattr，2026-11-23 补上。",
        "第 2 行：experiments/after-approval/README.md 的“做 E5 时补上的内核检查”：UDP 带地址发送在 posix/net/src/io.rs；Unix 套接字的统一解析点在 net/knet/src/unix.rs；建套接字的限制在 posix/net/src/socket.rs；经 Unix 套接字的连接也打上授权标记。Landlock 漏的 5 个：UDP 带地址发送、Unix 路径套接字、abstract Unix 套接字，ABI 6 和 ABI 10 补了 abstract 套接字和 UDP。",
        "第 3 行：x-kernel 提交 7f4741b2，resolve_anchor 先经 Transaction::logical_path 换算；experiments/approval-layer/README.md 的“联调中修的问题”。",
        "第 4 行：zap_withdrawn_mappings（task.rs:201），revoke 先发布“已收回”再清映射，和它赛跑的缺页会重新检查并被拒。",
      ],
    });
    const cols = [["从哪发现", 1.3], ["现象", 3.5], ["为什么", 3.0], ["怎么补", 4.62]];
    let hx = MX;
    const colX = [];
    cols.forEach(([t, w]) => {
      colX.push(hx);
      text(s, t, { x: hx + 0.15, y: 1.75, w: w - 0.2, h: 0.36, size: 13, color: "muted", valign: "middle" });
      hx += w;
    });
    const rows = [
      ["逃逸探针", true, "删、改名、建链接等 8 种操作，\n不经过打开文件", "只在 open 时查，\n这些调用看不见",
        "加 5 个挂钩：新建、删除、改名、\n建链接、改属性，规则照 Landlock"],
      ["越界评测", true, "不建连接直接发 UDP；\nUnix 套接字；原始套接字", "只有 connect 查目的地址",
        "带地址的发送也查；Unix 套接字\n按文件和范围查；只许建 TCP、UDP、Unix 套接字"],
      ["联调", true, "暂存区里派生的任务，\n连授权的工作区都读不了", "绑定的是暂存副本，\n检查的是真实工作区，对不上",
        "绑定时也先换算成真实工作区"],
      ["设计", false, "共享内存读写不经过 fd，\n章管不到", "内存访问不进系统调用",
        "共享映射登记下来；收回时先改状态、\n再清页表，再碰时缺页重查"],
    ];
    rows.forEach(([tag, found, what, why, fix], i) => {
      const y = 2.18 + i * 0.86, h = 0.78;
      panel(s, MX, y, CW, h, { name: "p14-row" });
      chip(s, colX[0] + 0.12, y + (h - 0.36) / 2, tag, { size: 11, h: 0.36, state: found ? "accent" : undefined,
        c: found ? "accentText" : "muted" });
      text(s, what, { x: colX[1] + 0.15, y, w: cols[1][1] - 0.25,
        h, size: 12.5, bold: true, valign: "middle", lsm: 1.1, name: "p14-what" });
      text(s, why, { x: colX[2] + 0.15, y, w: cols[2][1] - 0.25, h, size: 12,
        color: "muted", valign: "middle", lsm: 1.1, name: "p14-why" });
      icon(s, "LuWrench", colX[3] + 0.08, y + h / 2 - 0.12, 0.24, "ok");
      text(s, fix, { x: colX[3] + 0.42, y, w: cols[3][1] - 0.5, h, size: 12,
        color: "okText", valign: "middle", lsm: 1.1, name: "p14-fix" });
    });
    text(s, [R("“管得住”难就难在把每条路都找出来："), R("前两行是我们自己的评测发现的，补之前也会漏。", { color: "accentText" })],
      { x: MX, y: 5.8, w: 9.84, h: 0.5, size: 15, bold: true, valign: "middle", name: "p14-bottom" });
    source(s, "experiments/namespace-escape（2026-11-23）· experiments/after-approval 的“做 E5 时补上的内核检查”（2026-11-24）",
      "x-kernel 提交 7f4741b2（2026-11-26）· process/kagent/src/task.rs 的 zap_withdrawn_mappings");
  }

  // ---- P16 防下一个：入口忘了挂钩，只会被拒绝
  if (want(16)) {
    const s = content("proof", "防下一个：入口忘了挂钩，只会被拒绝，不会逃逸", {
      say: [
        "“补得完吗？补不完。内核还会加新的系统调用，总有人会忘。所以我们换了个问题：忘了的时候会发生什么。”",
        "指上面：“以前忘了挂钩，这个调用就照常执行，等于逃逸。现在受限任务调用一个没归过类的系统调用，内核直接拒绝。”",
        "指代码：“每个系统调用在 seccomp 之后先过这一关。明确拒绝的，和没人归过类的，一样对待；其余五类都经过一个已检查的入口。”",
        "指右边的数：“271 个分支逐个归了类，30 个归为拒绝，比如 mount、chroot、bpf、System V IPC。一个正常的 Agent 操作都没被它挡住。”",
        "三行一行一句：“测试读分发表，有没归类的就失败，我们故意加了一个 ptrace，测试点名报错；挂钩接口不再有默认实现，漏写编译不过；三组实验加一个默认拒绝探针，一条命令跑完。”",
        "“归类的时候又找出一处：kill 原来没有任何权限检查，受限任务能杀掉 Broker。现在加了一个挂钩，只能碰自己这棵任务树里的进程。这正是归类的用处：逼你对每个调用做一次决定。”",
        "主动说边界：“归类是审过的结论，不是证明：一个调用被标成‘经过某个入口’，测试证明不了它真的经过了。不打开文件的读，比如 stat，和 Landlock 一样不查。所以我们不说找全了，只说新加的系统调用漏了，不会变成逃逸。”",
      ],
      words: ["归类：“给每个系统调用写明它经过哪个已检查的入口；没写的，受限任务不许调。”"],
      next: "最后总结一下：回到开场那四件事。",
      src: [
        "x-kernel 分支 feat/agent-task-default-deny（基于 7ddbe633）：159344e1 分类表和 admit（core/ksyscall/src/syscall_class.rs）；6a48c83a 去掉 OpenAccessPolicy、TaskAuthority、kvfs::Authority 的默认实现；f182d17c 不检查的 fd 表读法改名 with_fd_table_unchecked / fd_table_unchecked；f4d604b4 新挂钩 check_reach（kill、pidfd_getfd 等只能碰本任务和派生出的任务）；4bd94735 Unix 套接字 bind 建文件也查 check_create。",
        "271 个分支的类别：无副作用 129、经 fd 56、路径 28、进程 22、套接字 6、拒绝 30（syscall_class.rs 的 classify）。完整性测试：core/ksyscall/ut-tests/syscall_class/tests.rs 的 every_dispatched_syscall_is_classified；故意加一个没归类的 ptrace 分支，测试失败并报出 [\"ptrace\"]。",
        "默认拒绝挡掉的：mount、umount2、pivot_root、chroot、mknod、mknodat、sethostname、reboot、settimeofday、clock_settime、syslog、quotactl、quotactl_fd、System V 的 msg* 和 shm*、bpf、只返回假 fd 的 8 个调用、改网络配置的 ioctl。副作用：mkfifo 走 mknodat，也被拒。没有处理函数的系统调用号，对受限任务返回 EPERM 而不是 ENOSYS。",
        "回归：超级仓库 3fe4c81 的 experiments/regress.sh，QEMU 里约 7 分钟：E5 20/20 拒绝（同一内核上不受限的对照仍 0/20），E1、E2 收回后 0 字节，E3 一致；namespace-escape 输出逐字节一致、/etc 不变；approval-layer 全部通过；新的 experiments/default-deny 探针 9 次拒绝都是故意触发的。三组原有实验和两个演示里，默认拒绝和 check_reach 的拒绝次数都是 0。",
        "边界（kagent 的 docs/security.md T-19、ksyscall 的 T-23）：不打开对象的读（stat、access、readlink、getxattr、statfs、inotify）不查，同 Landlock；归类是审过的结论，测试只证明每个调用都有类别，证明不了它真的经过类别所说的入口。",
      ],
    });
    // 上：以后新加一个系统调用，忘了挂钩
    panel(s, MX, 1.78, 3.9, 0.9, { name: "p15-new" });
    badge(s, "LuCirclePlus", MX + 0.16, 1.96, 0.54, "text");
    text(s, "以后新加一个系统调用", { x: MX + 0.84, y: 1.84, w: 3.0, h: 0.38, size: 15, bold: true, valign: "middle",
      name: "p15-new-t" });
    text(s, "忘了归类、忘了挂钩", { x: MX + 0.84, y: 2.22, w: 3.0, h: 0.3, size: 12, color: "muted", valign: "middle",
      name: "p15-new-d" });
    [[false, "以前：照常执行 → 逃逸", 1.75], [true, "现在：没归过类 → 拒绝（EPERM），Agent 用不了这个调用", 2.3]].forEach(([ok, t, y]) => {
      const c = TONE[ok ? "ok" : "bad"];
      panel(s, 5.4, y, 12.98 - 5.4, 0.44, { border: c.fill, fill: c.tint, name: "p15-branch" });
      mark(s, ok, 5.55, y + 0.08, 0.28);
      text(s, t, { x: 5.95, y, w: 12.98 - 6.05, h: 0.44, size: 13.5, bold: true, color: c.text, valign: "middle",
        name: "p15-branch-t" });
      arrow(s, MX + 3.92, 2.23, 5.35, y + 0.22, { color: c.fill, width: 1.5 });
    });
    // 左：真代码
    codeCard(s, MX, 2.98, 6.5, 2.5, "core/ksyscall/src/syscall_class.rs", [
      "// handle_syscall：seccomp 之后，每个系统调用先过这一关",
      "pub(crate) fn admit(sysno: Sysno) -> KResult<()> {",
      "    match classify(sysno) {",
      "        // 明确拒绝的，和没人归过类的，一样对待",
      "        Some(SyscallClass::Denied) | None => {",
      "            kprocess::task_authority::check_unhooked(sysno.id() as u32)",
      "        }",
      "        Some(_) => Ok(()),  // 其余五类都经过一个已检查的入口",
      "    }",
      "}",
    ], { size: 10 });
    // 右上：271 个分支的类别
    const RX = 7.3, RW = 12.98 - RX;
    text(s, [R("271", { bold: true, color: "accentText" }), R(" 个系统调用逐个归类")], { x: RX, y: 2.98, w: RW, h: 0.3,
      size: 13, bold: true, valign: "middle", name: "p15-tally-h" });
    let tx = RX, ty = 3.34;
    [["无副作用 129"], ["经 fd 56"], ["路径 28"], ["进程 22"], ["套接字 6"], ["拒绝 30", "bad"]].forEach(([t, st], i) => {
      if (i === 3) { tx = RX; ty = 3.74; }
      tx += chip(s, tx, ty, t, { size: 11, h: 0.32, state: st || "accent" }) + 0.1;
    });
    // 右下：测试、编译、回归
    [["测试", "读分发表，有没归类的就失败；故意加一个 ptrace，测试点名报错"],
      ["编译", "挂钩接口没有默认实现，漏写编译不过；不检查的 fd 表读法改名 _unchecked"],
      ["回归", "regress.sh 一条命令跑完三组实验和默认拒绝探针，约 7 分钟"]].forEach(([tag, how], i) => {
      const y = 4.16 + i * 0.52, h = 0.46;
      panel(s, RX, y, RW, h, { name: "p15-row" });
      chip(s, RX + 0.1, y + 0.07, tag, { size: 11, h: 0.32, state: "accent" });
      text(s, how, { x: RX + 0.82, y, w: RW - 0.9, h, size: 11, valign: "middle", lsm: 1.05, name: "p15-how" });
    });
    text(s, [R("忘了的代价，从“逃逸”变成"), R("“用不了”", { color: "accentText" }), R("。")],
      { x: MX, y: 5.66, w: 9.84, h: 0.34, size: 16, bold: true, valign: "middle", name: "p15-bottom" });
    text(s, "边界：归类是审过的结论，不是证明；不打开文件的读（stat 等）不查，和 Landlock 一样。",
      { x: MX, y: 6.02, w: 9.84, h: 0.28, size: 12, color: "muted", valign: "middle", name: "p15-limit" });
    source(s, "x-kernel 分支 feat/agent-task-default-deny 的 159344e1、6a48c83a、f182d17c、f4d604b4，2026-11-26",
      "回归：experiments/regress.sh（3fe4c81），QEMU 全部通过；代码有删节，中文注释为讲解所加");
  }

  // ---- P17 总结：开场你试的四件事，现在都做得到（2026-11-26 方案 A：和 P2 右边同一种卡片，逐条回答）
  if (want(17)) {
    const s = content("proof", "总结：开场你试的四件事，现在都做得到", {
      say: [
        "“总结一下，回到开场你试的那四件事。”",
        "逐行念，先“当时”再“现在”：“不再批准新命令，今天的工具就做得到，现在照样，审批照常判断。杀进程组，当时脚本早已脱离进程组；现在不用杀，进程一出生就在任务里，收回就失效。收紧沙箱，当时已经打开的照传；现在已经打开的也失效，因为‘谁给的’盖在文件上。收回主 Agent，当时子 Agent 照用；现在收一层，下面整棵失效。”",
        "最后一行直接说：“已经修改、删除的文件：修改先进暂存区，一键回退。”",
        "页底，念慢一点：“授权随任务继承，收回即刻生效，修改可以回退。”",
      ],
      words: ["无。"],
      next: "还缺什么？",
      src: [
        "这一页不放数字，数字都在 P14。“现在”一列各对应：管得住 P11（身份跟着进程走），收得回 P12（“谁给的”盖在文件上），越传越窄 P10、P12（派生求交集、整条链检查），撤回 P13（暂存区和回滚）。",
        "开场场景是设想的；三次失败在三边的重放是 experiments/after-approval 的 E2、E1、E3，误删撤回是 demo/out/host.jsonl 第 5 幕。",
      ],
    });
    const c0x = MX, c0w = 3.62, c1x = c0x + c0w, c1w = 3.3, c2x = c1x + c1w + 0.1, c2w = 12.98 - c2x;
    text(s, "开场你试的", { x: c0x + 0.6, y: 1.75, w: c0w - 0.6, h: 0.32, size: 13, color: "muted", valign: "middle" });
    text(s, "当时", { x: c1x, y: 1.75, w: c1w, h: 0.32, size: 13, color: "muted", align: "center", valign: "middle" });
    text(s, "现在", { x: c2x, y: 1.75, w: c2w, h: 0.32, size: 13, bold: true, color: "accentText", align: "center",
      valign: "middle" });
    const rows = [
      ["LuCirclePause", -1, "不再批准新命令", [true, "之后的命令停了"], "不变：审批照常判断"],
      [FAIL[0], 0, "杀掉它的进程组", [false, "脚本早已脱离进程组，照传"], "不用杀：进程一出生就在任务里，收回就失效"],
      [FAIL[1], 1, "收紧沙箱", [false, "已经打开的文件照传"], "已经打开的也失效：“谁给的”盖在文件上"],
      [FAIL[2], 2, "收回主 Agent 的权限", [false, "子 Agent 照用照跑"], "收一层，下面整棵失效"],
      ["LuFileX", -1, "已修改 / 删除的文件", null, "修改先进暂存区，一键回退"],
    ];
    rows.forEach(([ic, k, act, then, now], i) => {
      const y = 2.12 + i * 0.68, h = 0.6, isNew = i === 4;
      panel(s, MX, y, CW, h, { name: "sum-row" });
      badge(s, ic, c0x + 0.12, y + 0.09, 0.42, k >= 0 ? "bad" : isNew ? "accent" : "ok");
      text(s, (k >= 0 ? [R(NUM[k] + " ", { color: "badText" })] : []).concat([R(act)]),
        { x: c0x + 0.66, y, w: c0w - 0.7, h, size: 14, bold: true, valign: "middle", name: "sum-act" });
      const pill = (x, w, tn, txt, ok, bold) => {
        panel(s, x + 0.1, y + 0.09, w - 0.2, h - 0.18, { fill: tn.tint, border: tn.tint, radius: (h - 0.18) / 2,
          name: "sum-pill" });
        mark(s, ok, x + 0.24, y + h / 2 - 0.14, 0.28);
        text(s, txt, { x: x + 0.62, y, w: w - 0.8, h, size: bold ? 13 : 12.5, bold, color: tn.text, valign: "middle",
          name: "sum-cell" });
      };
      if (then) pill(c1x, c1w, TONE[then[0] ? "ok" : "bad"], then[1], then[0], false);
      else text(s, "—", { x: c1x, y, w: c1w, h, size: 14, color: "faint", align: "center", valign: "middle" });
      pill(c2x, c2w, TONE.ok, now, true, true);
    });
    text(s, "授权随任务继承，收回即刻生效，修改可以回退。",
      { x: MX, y: 5.78, w: 9.84, h: 0.46, size: 20, bold: true, color: "accentText", valign: "middle", name: "sum-bottom" });
    source(s, "三次失败的重放：experiments/after-approval 的 E2、E1、E3 · 误删撤回：demo/out/host.jsonl 第 5 幕");
  }

  // ================================================================ 下一步 ==

  // ---- P18 还缺什么，下一步补什么
  if (want(18)) {
    const s = content("next", "还缺什么，下一步补什么", {
      say: [
        "每行一句，先说缺口，再说下一步。",
        "第二行直接说：“细粒度规则 Landlock 更强：它能分‘只许删不许写’，我们还不能。”",
        "第三行多说一句：“Pi 那边已经接上了；别的 Agent 也是找到它‘工具调用之前’的钩子。它判断，我们执行。”",
        "主动说三句不说的话：“我们不说全部可收回，不说比新版 Landlock 拦得多，不说比 auto 模式好。”",
        "结尾落在下一步，不停在缺点上：“下一步最想做的，是接上 Claude Code 和 KAOS 这一层：它们判断，我们执行。谢谢大家。”",
      ],
      words: ["无。"],
      next: "（翻到感谢页，进问答。）",
      src: [
        "第二行的出处：x-kernel 分支 feat/agent-task-default-deny 的 process/kagent/docs/security.md（T-13、T-18、T-19 的 Residual）。mount、chroot 等已归为默认拒绝，不再列为缺口。",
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
      ["LuRoute", "还有几条路没管：不打开文件的读、绑定端口、\n可执行的内存映射、accept 来的连接；写权限只有两档", "LuShieldPlus",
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

  // ---- P19 感谢页（模板第 7 页的底）
  if (want(19)) {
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
      "讲：上一页已经说过谢谢，这里只说“欢迎提问”，直接进问答。",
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
      "· 0 逃逸只对今天的代码成立，下一个入口忘了挂钩怎么办？——忘了也只会被拒绝：受限任务调用没分过类的系统调用，内核直接拒绝；挂钩接口没有默认放行，漏写实现编译不过；三组实验一条命令回归。边界要说清：分类表管系统调用这一层，已分类调用里新加的分支（比如新的 ioctl 命令）还靠子系统入口的挂钩和回归测试。我们不说找全了。",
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
  pres.subject = "工程汇报 v4.1 · 开放原子技术沙龙北京站";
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
