// X-AgentOS 工程汇报 v3.0：现场边讲边放，约 20 分钟，16 页。
//
// 依据设计稿 x-agentos-ppt-design-v3.md，深色终端配色，每页以一张主图为主。
// 页码 P1–P17 和设计稿第 3 节一一对应；讲稿、新词、过渡和数字出处都写进演讲者备注，不上屏。
// 图标：react-icons 里的 Lucide 线性图标（ISC 许可），本机渲染成 PNG 嵌入，不联网。
//
// 运行（在仓库根目录）：
//   NODE_PATH=/home/ubuntu/Codes/PPT/node_modules node ppt/build_deck_v3.0.js
// 输出：ppt/x-agentos-report-v3.0.pptx

"use strict";
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const JSZip = require("jszip");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sharp = require("sharp");
const LU = require("react-icons/lu");

const OUT = path.join(__dirname, "x-agentos-report-v3.0.pptx");

// ---------------------------------------------------------------- 主题 ----

const SANS = "Source Han Sans SC";
const MONO = "JetBrains Mono";

const HEX = {
  bg: "0D1117", panel: "161B22", border: "30363D", bar: "21262D",
  text: "E6EDF3", muted: "8B949E",
  accent: "F0883E", blue: "58A6FF", ok: "3FB950", bad: "F85149", warn: "D29922", na: "6E7681",
};
const THEME = {
  name: "X-AgentOS Dark",
  colors: {
    dk1: HEX.text, lt1: HEX.bg, dk2: HEX.muted, lt2: HEX.panel,
    accent1: HEX.accent, accent2: HEX.blue, accent3: HEX.ok, accent4: HEX.bad,
    accent5: HEX.border, accent6: HEX.na, hlink: HEX.blue, folHlink: HEX.muted,
  },
};
// 形状和文字一律用主题色名；不在主题里的颜色（标题栏底色、黄色）才用十六进制。
const K = {
  text: "tx1", muted: "tx2", bg: "bg1", panel: "bg2",
  accent: "accent1", blue: "accent2", ok: "accent3", bad: "accent4",
  border: "accent5", na: "accent6", bar: HEX.bar, warn: HEX.warn,
};

const MX = 0.6;     // 左右页边
const CW = 12.13;   // 内容宽

// 四段进度条（设计稿 2.1）。封面、场景、结语不显示；目录页显示但不亮。
const SECTIONS = {
  open: { title: "开场" },
  problem: { title: "问题" },
  method: { title: "做法" },
  proof: { title: "证明" },
  next: { title: "代价与下一步" },
};
const STRIP = ["problem", "method", "proof", "next"];

// 开场三次失败的图标（设计稿 1.4），全场固定；三个要求各自的图标。
const FAIL = ["LuSquareArrowOutUpRight", "LuFileText", "LuGitFork"];
const NUM = ["①", "②", "③"];
const REQ = [["LuShieldCheck", "管得住"], ["LuUndo2", "收得回"], ["LuFilter", "越传越窄"]];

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

function panel(s, x, y, w, h, { border = "border", fill = "panel", width = 1, dash, name = "panel", radius = 0.08, transparency } = {}) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: radius,
    fill: Object.assign({ color: tone(fill) }, transparency !== undefined ? { transparency } : {}),
    line: Object.assign({ color: tone(border), width }, dash ? { dashType: dash } : {}),
    objectName: oname(name),
  });
}

function line(s, x1, y1, x2, y2, { color = "border", width = 1, dash, arrow = false } = {}) {
  s.addShape(pres.shapes.LINE, {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
    flipH: x2 < x1, flipV: y2 < y1,
    line: Object.assign({ color: tone(color), width }, arrow ? { endArrowType: "triangle" } : {},
      dash ? { dashType: dash } : {}),
    objectName: oname(arrow ? "arrow" : "line"),
  });
}
const arrow = (s, x1, y1, x2, y2, o = {}) => line(s, x1, y1, x2, y2, Object.assign({ color: "muted", width: 1.5, arrow: true }, o));

// 一个图标。c 是色名（ok、bad……）或 6 位十六进制。
function icon(s, name, x, y, size, c = "text") {
  const hex = HEX[c] || c;
  s.addImage({ data: "image/png;base64," + iconData(name, hex), x, y, w: size, h: size,
    objectName: oname("icon-" + name), altText: name });
}

// 圆形图标徽章：全场统一的母题。solid 时实心填色、图标反白。
function badge(s, name, x, y, d, c = "text", { ring, solid = false } = {}) {
  s.addShape(pres.shapes.OVAL, {
    x, y, w: d, h: d,
    fill: { color: solid ? tone(c) : K.panel },
    line: { color: tone(ring || c), width: 1.5 },
    objectName: oname("badge"),
  });
  const p = d * 0.24;
  icon(s, name, x + p, y + p, d - 2 * p, solid ? "bg" : c);
}

// ✓ / ✗：绿色、红色的圆圈图标。
function mark(s, ok, x, y, size = 0.34) { icon(s, ok ? "LuCircleCheck" : "LuCircleX", x, y, size, ok ? "ok" : "bad"); }

function chipW(str, size = 14) {
  let w = 0;
  for (const ch of str) w += /[　-鿿＀-￯“”‘’]/.test(ch) ? size / 72 * 1.0 : size / 72 * 0.6;
  return w + 0.32;
}

// 胶囊标签，可带图标、删除线。返回宽度。
function chip(s, x, y, str, { h = 0.42, size = 14, c = "text", border = "border", mono = false, iconName, iconTone, strike, fill = "bg" } = {}) {
  const extra = iconName ? h * 0.7 : 0;
  const w = chipW(str, size) + extra;
  panel(s, x, y, w, h, { border, fill, radius: h / 2, name: "chip" });
  if (iconName) icon(s, iconName, x + 0.14, y + h * 0.2, h * 0.6, iconTone || c);
  const runs = mono ? mixRuns(str, { fontSize: size, color: tone(c), strike: strike ? "sngStrike" : undefined }) : str;
  text(s, runs, { x: x + extra, y, w: w - extra, h, size, color: c, align: "center", valign: "middle",
    font: mono ? MONO : SANS, strike, name: "chip-text" });
  return w;
}

// 一排胶囊，返回右端。
function chips(s, x, y, items, o = {}) {
  let cx = x;
  for (const it of items) {
    const [str, extra] = Array.isArray(it) ? it : [it, {}];
    cx += chip(s, cx, y, str, Object.assign({}, o, extra)) + (o.gap || 0.12);
  }
  return cx;
}

// 虚线注释框：一句话说明“这个数字说明什么”。
function noteBox(s, x, y, w, h, content, { size = 14, color = "text" } = {}) {
  panel(s, x, y, w, h, { fill: "bg", border: "muted", dash: "dash", name: "note" });
  icon(s, "LuInfo", x + 0.18, y + h / 2 - 0.14, 0.28, "muted");
  text(s, content, { x: x + 0.58, y: y + 0.1, w: w - 0.74, h: h - 0.2, size, color, valign: "middle", lsm: 1.15,
    name: "note-text" });
}

// KPI 大字：一个数字，下面一行小字。
function kpi(s, x, y, w, big, small, c = "accent", size = 44) {
  text(s, big, { x, y, w, h: 0.78, size, bold: true, color: c, font: MONO, valign: "bottom", name: "kpi" });
  text(s, small, { x, y: y + 0.84, w, h: 0.62, size: 14, color: "muted", lsm: 1.15, name: "kpi-label" });
}

// 终端窗口：圆角面板 + 标题栏（三个圆点和居中的窗口名）。返回内容区的左上角。
function terminalWindow(s, x, y, w, h, title, { size = 12 } = {}) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: 0.12,
    fill: { color: K.panel }, line: { color: K.border, width: 1 }, objectName: oname("terminal"),
  });
  const bh = 0.45;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h: bh + 0.12, rectRadius: 0.12,
    fill: { color: K.bar }, line: { color: K.border, width: 1 }, objectName: oname("terminal-bar"),
  });
  rect(s, x + 0.01, y + bh, w - 0.02, 0.14, "panel", "terminal-bar-cut");
  line(s, x, y + bh, x + w, y + bh);
  ["bad", "warn", "ok"].forEach((c, i) => dot(s, x + 0.25 + i * 0.3, y + bh / 2 - 0.08, 0.16, c, "terminal-dot"));
  text(s, mixRuns(title, { fontSize: size, color: K.muted }), { x: x + 1.2, y: y + 0.08, w: w - 2.4, h: bh - 0.16,
    size, color: "muted", font: MONO, align: "center", valign: "middle", name: "terminal-title" });
  return { cx: x + 0.5, cy: y + bh + 0.3 };
}

// 三列对照柱状图：一律比“漏了多少”。对照两列是红柱；X-AgentOS 是 0，不画柱子，底部写一个大的绿色 0。
function leakChart(s, { x, y, w, h, title, values, fmt, zero, labels = COLS, catSize = 14, titleSize = 15 }) {
  text(s, title, { x, y, w, h: 0.36, size: titleSize, bold: true, valign: "middle", name: "chart-title" });
  const cy = y + 0.42, ch = h - 0.42;
  const L = { x: 0.03, y: 0.15, w: 0.94, h: 0.65 };
  const max = Math.max(...values);
  s.addChart(pres.charts.BAR, [{ name: "漏掉", labels, values: [values[0], values[1], 0] }], {
    x, y: cy, w, h: ch, barDir: "col", chartColors: [HEX.bad], barGapWidthPct: 80, layout: L,
    showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: fmt,
    dataLabelColor: HEX.text, dataLabelFontSize: 18, dataLabelFontBold: true, dataLabelFontFace: SANS,
    catAxisLabelColor: HEX.text, catAxisLabelFontSize: catSize, catAxisLabelFontFace: SANS,
    valAxisHidden: true, valAxisMinVal: 0, valAxisMaxVal: max * 1.3,
    valGridLine: { style: "none" }, catGridLine: { style: "none" },
    plotArea: { fill: { color: HEX.bg } }, chartArea: { fill: { color: HEX.bg } },
    showLegend: false, objectName: oname("chart-leak"),
  });
  const px = x + w * (L.x + L.w * 5 / 6);
  const base = cy + ch * (L.y + L.h);
  text(s, zero, { x: px - 1.1, y: base - 0.8, w: 2.2, h: 0.76, size: 44, bold: true, color: "ok", font: MONO,
    align: "center", valign: "bottom", name: "chart-zero" });
}

// 四段进度条。key 为 null 时四段都不亮（目录页）。
function progress(s, key) {
  const gap = 0.12, sw = (CW - gap * 3) / 4;
  const cur = STRIP.indexOf(key);
  STRIP.forEach((k, i) => {
    const x = MX + i * (sw + gap);
    const c = i === cur ? "accent" : i < cur ? "muted" : "na";
    text(s, [R(`${i + 1}  `, { font: MONO, color: c }), R(SECTIONS[k].title, { color: c })],
      { x, y: 0.2, w: sw, h: 0.3, size: 13, bold: i === cur, color: c, valign: "middle", name: "progress-label" });
    rect(s, x, i === cur ? 0.53 : 0.545, sw, i === cur ? 0.07 : 0.04, i === cur ? "accent" : i < cur ? "muted" : "border",
      "progress-bar");
  });
}

// 页脚来源：屏幕上有数字的页，最下面一行写明出自哪个实验、哪天、什么环境。
function source(s, str, str2) {
  const runs = [R("来源  ", { color: "text", bold: true }), R(str, str2 ? { br: true } : {})];
  if (str2) runs.push(R("　　  " + str2));
  text(s, runs, { x: MX, y: str2 ? 6.95 : 7.0, w: 11.5, h: str2 ? 0.44 : 0.3, size: str2 ? 9.5 : 10, color: "muted",
    valign: "middle", name: "source" });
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
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: SECTIONS[key].title });
  if (strip) progress(s, key);
  s.addText(title, { placeholder: "title" });
  s.addNotes(typeof n === "string" ? n : notes(n));
  return s;
}

// ---------------------------------------------------------------- 版式 ----

function defineLayouts() {
  // 封面：终端开机画面。标题和副标题是占位符。
  pres.defineSlideMaster({
    title: "COVER",
    background: { color: HEX.bg },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 1.4, y: 2.9, w: 10.5, h: 1.2,
        fontFace: MONO, fontSize: 72, bold: true, color: K.accent, align: "left", valign: "middle", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "subtitle", type: "body", x: 1.4, y: 4.15, w: 10.5, h: 0.75,
        fontFace: SANS, fontSize: 38, bold: true, color: K.text, align: "left", valign: "middle", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "lead", type: "body", x: 1.4, y: 5.05, w: 10.5, h: 0.5,
        fontFace: SANS, fontSize: 20, color: K.muted, align: "left", valign: "middle", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "byline", type: "body", x: 0.9, y: 6.45, w: 8.0, h: 0.4,
        fontFace: SANS, fontSize: 16, color: K.muted, align: "left", valign: "middle", margin: 0 }, text: "" } },
    ],
  });

  // 正文：顶部进度条（逐页画）、标题占位符、页脚。
  pres.defineSlideMaster({
    title: "CONTENT",
    background: { color: HEX.bg },
    margin: [0.3, 0.6, 0.6, 0.6],
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: MX, y: 0.76, w: CW, h: 0.74,
        fontFace: SANS, fontSize: 30, bold: true, color: K.text, align: "left", valign: "middle", margin: 0 }, text: "" } },
    ],
    slideNumber: { x: 12.23, y: 7.0, w: 0.5, h: 0.3, fontFace: MONO, fontSize: 11, color: HEX.muted, align: "right" },
  });

  // 结语：和封面呼应，只有底色。
  pres.defineSlideMaster({ title: "CLOSING", background: { color: HEX.bg }, objects: [] });
}

// =================================================================== 页面 ==

function slides() {
  // ================================================================ 开场 ==
  section("open");

  // ---- P1 封面：终端开机画面
  {
    const s = pres.addSlide({ masterName: "COVER", sectionTitle: SECTIONS.open.title });
    const { cx, cy } = terminalWindow(s, 0.9, 0.8, 11.53, 5.3, "x-kernel — aarch64");
    text(s, [
      R("$ ", { color: "ok" }), R("./x-agentos --boot", { color: "text", br: true }),
      R("X-Kernel: Rust · Linux ABI · aarch64", { color: "muted", br: true }),
      R("agent_task: ready", { color: "muted" }),
    ], { x: cx, y: cy, w: 10.5, h: 1.2, size: 16, font: MONO, lsm: 1.3, name: "cover-bootlog" });
    s.addText("X-AgentOS", { placeholder: "title" });
    rect(s, 7.05, 3.08, 0.42, 0.85, "accent", "cover-cursor");
    s.addText("用 Rust 构建 AI 原生操作系统", { placeholder: "subtitle" });
    s.addText("把 Agent 的任务做成内核对象：Agent Task", { placeholder: "lead" });
    s.addText("罗德斌 · 2026-11", { placeholder: "byline" });
    s.addNotes([
      "不解释题目，直接说：“先讲一件事。”",
      "",
      "终端里的三行启动日志是示意，不是 X-Kernel 真实的启动输出；真实日志里没有 agent_task: ready 这一行。",
    ].join("\n"));
  }

  // ---- P2 场景：批准了一条命令，然后想收回
  {
    const s = content("open", "批准了一条命令，然后想收回", {
      say: [
        "先念对话。“这是 Claude Code、Codex 每天都在发生的事：一条命令批准了，命令很快返回，但它起的东西还在跑。”",
        "第一行先肯定：“今天的工具能叫停下一步。”",
        "后三行一行一句，念完停一下：“这三次失败请记住，最后会回来。”",
        "“只能把机器上相关的进程一个个找出来杀掉吗？”",
      ],
      words: [
        "进程组：“shell 起的一组进程，Ctrl-C 就是杀这一组。”",
        "脱离进程组：“脚本调一下 setsid 就出去了，这是后台程序的标准写法。”",
      ],
      next: "今天分四段讲这件事。",
      src: [
        "第 ①②③ 步分别由 experiments/after-approval/ 的 E2、E1、E3 模拟，在 Ubuntu 24.04 / Linux 6.8 上跑“只有审批”和“审批 + Landlock”两种做法，结果相同。",
        "7.6 MB 是 E1 里 Landlock 一列的 7.55 MB。",
      ],
    }, { strip: false });

    // 左：终端样式的对话
    terminalWindow(s, MX, 1.75, 6.35, 4.85, "设想 · 一次 Agent 会话");
    const who = { you: ["你", "blue"], agent: ["Agent", "accent"], sub: ["子 Agent", "warn"] };
    const conv = [
      ["you", [R("> ", { color: "muted" }), R("把这批日志整理好，同步到共享盘")]],
      ["agent", [R("> ", { color: "muted" }), R("我派一个子 Agent 去同步")]],
      ["sub", [R("$ ", { color: "ok", font: MONO }), R("nohup ./sync.sh &", { font: MONO })]],
      ["sub", [R("$   ", { color: "ok", font: MONO }), R("← 命令返回了，脚本还在后台传", { color: "warn" })]],
      ["you", [R("> ", { color: "muted" }), R("停！它在传不该传的目录", { color: "bad", bold: true })]],
    ];
    conv.forEach(([k, runs], i) => {
      const y = 2.5 + i * 0.78;
      const [name, c] = who[k];
      text(s, name, { x: 0.85, y, w: 1.2, h: 0.5, size: 15, color: c, bold: true, valign: "middle",
        font: name === "Agent" ? MONO : SANS, name: "conv-who" });
      text(s, runs, { x: 2.05, y, w: 4.8, h: 0.5, size: 16, valign: "middle", name: "conv-line" });
    });

    // 右：你试了四件事
    text(s, "你试了四件事", { x: 7.3, y: 1.75, w: 5.4, h: 0.36, size: 15, color: "muted", valign: "middle" });
    const tries = [
      ["LuCirclePause", "", "不再批准新命令", "之后的命令停了", true],
      [FAIL[0], NUM[0], "杀掉它的进程组", "脚本早已脱离进程组，照传", false],
      [FAIL[1], NUM[1], "收紧沙箱", "已经打开的文件照传", false],
      [FAIL[2], NUM[2], "收回主 Agent 的权限", "子 Agent 照用照跑", false],
    ];
    tries.forEach(([ic, num, act, res, ok], i) => {
      const x = 7.3, y = 2.22 + i * 1.1, w = 5.43, h = 0.9;
      panel(s, x, y, w, h, { border: ok ? "border" : "bad", name: "try" });
      badge(s, ic, x + 0.18, y + 0.14, 0.62, ok ? "ok" : "bad");
      text(s, [R(num ? num + " " : "", { color: "bad" }), R(act)],
        { x: x + 0.98, y: y + 0.1, w: 3.4, h: 0.4, size: 17, bold: true, valign: "middle", name: "try-act" });
      text(s, res, { x: x + 0.98, y: y + 0.5, w: 3.4, h: 0.32, size: 13, color: "muted", valign: "middle", name: "try-res" });
      if (i === 2) text(s, "2 秒 7.6 MB", { x: x + 3.15, y: y + 0.12, w: 1.55, h: 0.66, size: 17, bold: true, color: "bad",
        align: "right", valign: "middle", name: "try-kpi" });
      mark(s, ok, x + 4.87, y + 0.26, 0.38);
      if (i < 3) arrow(s, x + 0.49, y + h + 0.01, x + 0.49, y + 1.09, { width: 1.25 });
    });
    source(s, "场景是设想的，数字是实测的 · experiments/after-approval 的 E1 · Linux 6.8 + Landlock，2026-11-24");
  }

  // ---- P3 目录：今天分四段讲
  {
    const s = content("open", "今天分四段讲", {
      say: ["一句话一段。", "“每页最上面那条，告诉你现在讲到哪。”"],
      next: "先看问题：今天是怎么管 Agent 的。",
    }, { strip: false });
    progress(s, null);
    const parts = [
      ["LuCircleHelp", "问题", "为什么收不回？"],
      ["LuCpu", "做法", "把任务做成内核对象"],
      ["LuRuler", "证明", "三个要求，逐个实测"],
      ["LuSignpost", "代价与下一步", "花了多少，还缺什么"],
    ];
    const cw = 2.6, gap = 0.5, x0 = (13.33 - (4 * cw + 3 * gap)) / 2, y = 2.35, h = 3.5;
    parts.forEach(([ic, t, q], i) => {
      const x = x0 + i * (cw + gap);
      panel(s, x, y, cw, h, { name: "toc-card" });
      text(s, String(i + 1), { x: x + 0.25, y: y + 0.18, w: 0.6, h: 0.45, size: 22, bold: true, color: "accent", font: MONO,
        name: "toc-num" });
      badge(s, ic, x + (cw - 1.15) / 2, y + 0.6, 1.15, "accent");
      text(s, t, { x: x + 0.1, y: y + 1.95, w: cw - 0.2, h: 0.5, size: 24, bold: true, align: "center", valign: "middle",
        name: "toc-title" });
      text(s, q, { x: x + 0.2, y: y + 2.55, w: cw - 0.4, h: 0.6, size: 15, color: "muted", align: "center", name: "toc-q" });
      if (i < 3) arrow(s, x + cw + 0.08, y + h / 2, x + cw + gap - 0.08, y + h / 2, { color: "accent", width: 2 });
    });
  }

  // ================================================================ 问题 ==

  // ---- P4 今天怎么管 Agent
  {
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
      next: "这条缝能不能用现有的东西补？有两种补法。",
    });
    const bands = [
      { ic: "LuScale", name: "审批", desc: "判断该不该做", mid: ["Claude Code auto 模式", "Codex 审批", "KAOS"],
        ok: "看得懂命令", bad: "看不见命令批准之后" },
      { gap: true },
      { ic: "LuBox", name: "沙箱", desc: "进程能碰什么", mid: ["uid", "Landlock", "容器"],
        ok: "结实", bad: "启动时定死，只能更紧" },
    ];
    bands.forEach((b, i) => {
      const x = MX, y = 1.75 + i * 1.55, w = CW, h = 1.4;
      if (b.gap) {
        panel(s, x, y, w, h, { fill: "bg", border: "accent", dash: "dash", width: 2, name: "band-gap" });
        badge(s, "LuCircleDashed", x + 0.3, y + 0.3, 0.8, "accent");
        text(s, "放行之后", { x: x + 1.35, y, w: 2.8, h, size: 24, bold: true, color: "accent", valign: "middle" });
        text(s, "谁来管？谁来收回？", { x: x + 4.3, y, w: 4.6, h, size: 24, bold: true, valign: "middle" });
        FAIL.forEach((ic, j) => badge(s, ic, x + 9.4 + j * 0.62, y + 0.2, 0.52, "bad"));
        text(s, "开场的三次失败都在这里", { x: x + 9.4, y: y + 0.82, w: 2.95, h: 0.4, size: 14, color: "accent",
          valign: "middle" });
        return;
      }
      panel(s, x, y, w, h, { name: "band" });
      badge(s, b.ic, x + 0.3, y + 0.3, 0.8, "text");
      text(s, b.name, { x: x + 1.35, y: y + 0.25, w: 2.8, h: 0.5, size: 24, bold: true, valign: "middle" });
      text(s, b.desc, { x: x + 1.35, y: y + 0.78, w: 2.8, h: 0.38, size: 15, color: "muted", valign: "middle" });
      chips(s, x + 4.3, y + 0.49, b.mid, { size: 13, c: "text" });
      mark(s, true, x + 9.4, y + 0.28, 0.32);
      text(s, b.ok, { x: x + 9.8, y: y + 0.26, w: 2.3, h: 0.36, size: 15, valign: "middle" });
      mark(s, false, x + 9.4, y + 0.78, 0.32);
      text(s, b.bad, { x: x + 9.8, y: y + 0.76, w: 2.3, h: 0.36, size: 15, valign: "middle" });
    });
    source(s, "审批层举例：Claude Code 文档（auto 权限模式）、Codex CLI 文档（审批模式）");
  }

  // ---- P5 在现有系统里补
  {
    const s = content("problem", "在现有系统里补：用户态拦不住，Landlock 收不回", {
      say: [
        "左边：“很多 Agent 沙箱是这么做的：系统调用先转给一个监管进程判断。三种绕过都没拦住，而且是结构上的：它检查的是路径这个名字，内核用的是文件本身，中间隔着时间，名字可以被换掉。”",
        "指着柱状图：“我们把偷换做了 2 万次，同一个测试跑了两遍。监管点头放行的那些次里，46% 和 48% 实际打开的是别的文件。换成 Landlock，跑了 26 万次，一次也没逃出去。”",
        "点一句：“Landlock 是给传统应用设计的：程序以用户的身份运行，它只能在用户的权限之内给自己再收紧。Agent 的权限不是这样来的。”",
        "右边：“Landlock 在内核里，按文件本身判断，三种都拦住了。但它的设计是程序给自己上锁：启动时定规则，之后只能更紧，已经打开的不受影响。Agent 的权限是人给的，人要能从外面收回。”",
        "“这不是 Landlock 的缺陷，它的目标本来就是这个，也做得很好。只是 Agent 的处境不一样。”",
      ],
      words: ["偷换路径：“检查时 /workspace/a 是个普通文件，检查完、真正打开之前，把它换成指向 /etc/passwd 的链接。”"],
      next: "用户态补不上，Landlock 又不是为这件事设计的。那操作系统到底缺什么？",
      src: [
        "左列是 seccomp-notify 监管进程，按路径判断；它是尽力而为的实现，不是稻草人。",
        "三种手法分别是 openat2、路径 TOCTOU 竞争、孤儿进程。偷换路径是同一个测试跑了两次，每次偷换 2 万次：第一次监管放行 11286 次，其中 5204 次实际打开了 secret（46%）；第二次放行 11212 次，其中 5367 次（48%）。用户态一列在 x86_64 Linux 主机上跑，2026-11-12。",
        "Landlock 一列在 Linux 6.8 虚拟机里跑，2026-11-22：四轮共 26 万次偷换（三轮各 2 万、一轮 20 万），约 13.5 万次在打开那一刻路径已经指向 secret，全部被拒，0 次逃逸。",
        "“收不回”的结论来自 E1、E3。实验里 Landlock 的“收回”是让每个进程自己再叠一层“什么都不许”，这是它配合时的最好情况。",
        "出处：experiments/linux-enforcement-baseline/、experiments/after-approval/。",
      ],
    });
    const cx = [MX, MX + 2.9, MX + 5.1], cw = [2.9, 2.2, 2.7], W = 7.8;
    // 表头
    text(s, "绕过手法", { x: cx[0] + 0.15, y: 2.3, w: 2.6, h: 0.4, size: 13, color: "muted", valign: "middle" });
    [["LuEye", "用户态盯住每个系统调用"], ["LuShield", "Linux 内核里的 Landlock"]].forEach(([ic, t], j) => {
      const x = cx[j + 1];
      badge(s, ic, x + cw[j + 1] / 2 - 0.25, 1.78, 0.5, "text");
      text(s, t, { x, y: 2.33, w: cw[j + 1], h: 0.4, size: 13, bold: true, align: "center", valign: "middle" });
    });
    const rows = [
      ["LuShuffle", "换一个系统调用打开文件", [false, ""], [true, ""]],
      ["LuReplace", "检查完之后偷换路径", [false, "放行的近一半越界"], [true, "一次也没逃出"]],
      ["LuUnlink", "让子进程甩掉监管", [false, ""], [true, ""]],
    ];
    rows.forEach(([ic, t, a, b], i) => {
      const y = 2.85 + i * 0.75, h = 0.68;
      panel(s, MX, y, W, h, { name: "m-row" });
      icon(s, ic, cx[0] + 0.18, y + h / 2 - 0.16, 0.32, "muted");
      text(s, t, { x: cx[0] + 0.6, y, w: 2.3, h, size: 15, valign: "middle" });
      [a, b].forEach(([ok, note], j) => {
        const x = cx[j + 1];
        if (note) {
          mark(s, ok, x + 0.2, y + h / 2 - 0.17);
          text(s, note, { x: x + 0.6, y, w: cw[j + 1] - 0.65, h, size: 13, color: ok ? "ok" : "bad", valign: "middle" });
        } else mark(s, ok, x + cw[j + 1] / 2 - 0.17, y + h / 2 - 0.17);
      });
    });
    // 结论行
    const yC = 5.15, hC = 1.1;
    panel(s, MX, yC, W, hC, { border: "accent", name: "m-conclusion" });
    text(s, "结论", { x: cx[0] + 0.18, y: yC, w: 2.6, h: hC, size: 15, bold: true, color: "accent", valign: "middle" });
    text(s, "检查必须在内核里", { x: cx[1] + 0.15, y: yC, w: cw[1] - 0.25, h: hC, size: 15, bold: true, valign: "middle" });
    [[true, "拦得住"], [false, "已经打开的收不回"], [false, "管不到已经在跑的子进程"]].forEach(([ok, t], k) => {
      const y = yC + 0.08 + k * 0.32;
      mark(s, ok, cx[2] + 0.12, y + 0.03, 0.26);
      text(s, t, { x: cx[2] + 0.44, y, w: cw[2] - 0.5, h: 0.32, size: 13, valign: "middle" });
    });
    // 右：偷换路径的逃逸率
    leakChart(s, { x: 8.75, y: 1.75, w: 3.98, h: 4.5, title: "偷换路径：放行后实际打开了别的文件", values: [46, 48],
      labels: ["用户态 第1次", "用户态 第2次", "Landlock"], fmt: '0"%";;;', zero: "0%", catSize: 12, titleSize: 14 });
    text(s, [R("要"), R("在内核里", { color: "accent" }), R("补，而且要能"), R("从外面收回", { color: "accent" }), R("。")],
      { x: MX, y: 6.38, w: CW, h: 0.48, size: 20, bold: true, valign: "middle", name: "p5-bottom" });
    source(s, "experiments/linux-enforcement-baseline · 用户态：x86_64 Linux，2026-11-12 · Landlock：Linux 6.8，2026-11-22",
      "检查和使用不同步：Linux man-pages 对 SECCOMP_USER_NOTIF_FLAG_CONTINUE 的说明里自己就写了（路径参数会被换掉）");
  }

  // ---- P6 缺的是一个主体：Agent Task
  {
    const s = content("problem", "缺的是一个主体：Agent Task", {
      say: [
        "“操作系统一直在回答‘权限给谁’：先给用户，后来给程序，Landlock 让进程给自己。这三级都是为传统应用设计的：程序以用户的身份运行，最多在用户的权限之内再收紧。Landlock 的问题也在这里：锁是程序自己上的，启动时定死、只能更紧，已经打开的不受影响，委托方从外面收不回。Agent 来了，权限属于人委托给它的一次任务：谁委托、给了什么、什么时候收回，都由委托方决定。我们把这次任务做成内核里的一个对象，叫 Agent Task。”",
        "“注意，Agent Task 不是模型。模型在外面做判断，Agent Task 里跑的是它起的普通进程。”",
        "三张卡对着开场三次失败念。",
        "主动说不争的三件事：“该不该做，是审批的事；细粒度规则，Landlock 更强；误删撤回，overlayfs 和快照也能做。我们只争这三个要求。”",
        "时间够时加一句：“不是说以前没有细分权限、没有动态权限：SELinux 极细，Android 能在运行时收回权限，但会结束应用。缺的是以任务为主体、由委托方掌握它的生死。”",
      ],
      words: [
        "Agent Task：“人委托给 Agent 的一次任务，做成了内核对象：它是权限的主人，任务里跑的进程都归它管。”讲的时候可以简称“任务”，派生出来的叫“子任务”。",
        "已经拿到手的：“收回之前就打开的文件、连上的连接、建好的共享内存。”",
      ],
      next: "这个主体在哪里做？",
    });
    // 前三级是为传统应用设计的；第四级为 AI 设计。
    const tradEnd = MX + 3 * 2.92 + 2 * 0.15;
    text(s, [R("权限给谁　", { color: "muted" }), R("传统应用：", { bold: true }),
      R("权限跟着用户走，程序只能在用户的权限之内给自己收紧", { color: "muted" })],
      { x: MX, y: 1.66, w: tradEnd - MX, h: 0.34, size: 14, valign: "middle", name: "p6-traditional" });
    line(s, MX, 2.06, tradEnd, 2.06, { color: "muted", width: 1 });
    line(s, MX, 2.06, MX, 2.16, { color: "muted", width: 1 });
    line(s, tradEnd, 2.06, tradEnd, 2.16, { color: "muted", width: 1 });
    const steps = [
      ["LuUser", "用户", "uid"],
      ["LuAppWindow", "程序", "SELinux · Android 应用"],
      ["LuCpu", "进程自己", "Landlock：程序自己上锁，\n外面的人收不回"],
      ["LuBot", "Agent Task", "为 AI 设计：权限来自一次委托，委托方随时收回"],
    ];
    const sw = 2.92, sg = 0.15;
    steps.forEach(([ic, n, sub], i) => {
      const x = MX + i * (sw + sg), y = 2.85 - i * 0.33, h = 1.1, top = i === 3;
      panel(s, x, y, sw, h, { fill: top ? "accent" : "panel", border: top ? "accent" : "border", name: "step" });
      if (top) {
        s.addShape(pres.shapes.OVAL, { x: x + 0.18, y: y + 0.25, w: 0.6, h: 0.6, fill: { color: K.bg },
          line: { color: K.bg, width: 1 }, objectName: oname("badge") });
        icon(s, ic, x + 0.32, y + 0.39, 0.32, "accent");
      } else badge(s, ic, x + 0.18, y + 0.25, 0.6, "text");
      text(s, n, { x: x + 0.9, y: y + 0.1, w: sw - 1.0, h: 0.42, size: 18, bold: true, color: top ? "bg" : "text",
        valign: "middle", font: top ? MONO : SANS, name: "step-name" });
      text(s, sub, { x: x + 0.9, y: y + 0.52, w: sw - 1.0, h: 0.5, size: 12, color: top ? "bg" : "muted", name: "step-sub" });
    });
    const cards = [
      ["任务里每个进程、每条路，都归这个任务管"],
      ["已经拿到手的一起失效，进程不用杀"],
      ["子 Agent 只能拿到更少；收一层，下面全收"],
    ];
    const cw = 3.9, cg = (CW - 3 * cw) / 2;
    cards.forEach(([one], i) => {
      const x = MX + i * (cw + cg), y = 4.22, h = 1.55;
      panel(s, x, y, cw, h, { name: "req-card" });
      badge(s, FAIL[i], x + 0.22, y + 0.2, 0.58, "bad");
      arrow(s, x + 0.86, y + 0.49, x + 1.24, y + 0.49, { color: "muted", width: 1.5 });
      badge(s, REQ[i][0], x + 1.3, y + 0.2, 0.58, "accent");
      text(s, REQ[i][1], { x: x + 2.05, y: y + 0.2, w: 1.75, h: 0.58, size: 21, bold: true, valign: "middle", name: "req-name" });
      text(s, one, { x: x + 0.22, y: y + 0.92, w: cw - 0.4, h: 0.55, size: 14, color: "muted", name: "req-one" });
    });
    text(s, [R("AI 原生：权限的主人，是 "), R("Agent Task", { color: "accent", font: MONO }), R("。")],
      { x: MX, y: 6.0, w: CW, h: 0.65, size: 28, bold: true, align: "center", valign: "middle", name: "p6-bottom" });
  }

  // ================================================================ 做法 ==

  // ---- P7 在哪做
  {
    const s = content("method", "在哪做：别人在哪一层，我们为什么选 X-Kernel", {
      say: [
        "“近两年做 Agent 隔离的论文和系统很多，我们读了三十来篇。按权限落在哪一层，分成这四类。”",
        "第一行：“比如 Google DeepMind 的 CaMeL，在工具接口上做得很好，但管不到一条 bash 命令里面。”",
        "第二行：“在 Linux 上用 eBPF、LSM 拼起来，能在内核里拦，但规则启动时定，没有一个能从外面收回。要做成一个跨子系统的对象，上游很难接受，自己维护分支成本又太高。”",
        "第三行：“能力微内核天生能收回，华为的 Agate 就是这条路，子树撤销是按构造的。代价是现有软件得重写。所以我们不说只有我们能收回。”",
        "第四行：“X-Kernel 兼容 Linux 程序，又是组件化的，可以只改该改的地方。这也是题目里‘用 Rust 构建’的原因，代价有多小，最后一段给数字。”",
      ],
      words: ["能力微内核：“每个权限都是一个能力，像一把钥匙，收回钥匙，由它派生的都一起失效。seL4 是代表。”"],
      next: "选定 X-Kernel 之后，整个系统怎么分工？",
      src: [
        "第二行的代表是 ContractWarden、ActPlane、Sandlock；第一行是 Progent、CaMeL、PORTICO。“从外面收回”一列按 related-work/README.md 的对比矩阵：只有 X-AgentOS 和 Agate 是 ✅。",
        "X-Kernel：工作区 183 个 Rust 包（cargo metadata --no-deps 统计，2026-11-26），.rs 文件约 76 万行；支持 AArch64、x86_64、RISC-V 64、LoongArch64，出处是 x-kernel/README.md。",
      ],
    });
    const c0 = 4.9, cw = (CW - c0) / 3;
    const colX = [MX + c0, MX + c0 + cw, MX + c0 + 2 * cw];
    text(s, "在哪一层做", { x: MX + 0.2, y: 2.05, w: 3.0, h: 0.4, size: 13, color: "muted", valign: "middle" });
    [["LuScanEye", "管到命令内部"], ["LuUndo2", "能从外面收回"], ["LuSquareTerminal", "现有 Linux 程序直接跑"]].forEach(([ic, t], j) => {
      icon(s, ic, colX[j] + cw / 2 - 0.16, 1.72, 0.32, "muted");
      text(s, t, { x: colX[j], y: 2.08, w: cw, h: 0.36, size: 13, bold: true, align: "center", valign: "middle" });
    });
    const rows = [
      ["LuPlug", "管工具调用", "判断、过滤调用", [[false], [false, "只能停以后的调用"], [true]]],
      ["LuLayers", "在 Linux 上拼内核机制", "", [[true], [false], [true]]],
      ["LuKeyRound", "能力微内核", "", [[true], [true], [false, "软件要重写"]]],
      ["LuCog", "X-Kernel + Agent Task（我们）", "", [[true], [true], [true]]],
    ];
    rows.forEach(([ic, n, sub, cells], i) => {
      const y = 2.55 + i * 0.86, h = 0.76, us = i === 3;
      panel(s, MX, y, CW, h, { border: us ? "accent" : "border", width: us ? 2 : 1, name: "layer-row" });
      badge(s, ic, MX + 0.2, y + 0.13, 0.5, us ? "accent" : "text");
      if (sub) {
        text(s, n, { x: MX + 0.88, y: y + 0.06, w: 3.9, h: 0.38, size: 17, bold: true, valign: "middle" });
        text(s, sub, { x: MX + 0.88, y: y + 0.42, w: 3.9, h: 0.28, size: 12, color: "muted", valign: "middle" });
      } else text(s, n, { x: MX + 0.88, y, w: 4.0, h, size: 17, bold: true, color: us ? "accent" : "text", valign: "middle" });
      cells.forEach(([ok, note], j) => {
        if (note) {
          const tw = chipW(note, 12) - 0.32, total = 0.34 + 0.08 + tw, x0 = colX[j] + (cw - total) / 2;
          mark(s, ok, x0, y + h / 2 - 0.17);
          text(s, note, { x: x0 + 0.42, y, w: tw + 0.1, h, size: 12, color: ok ? "ok" : "bad", valign: "middle" });
        } else mark(s, ok, colX[j] + cw / 2 - 0.17, y + h / 2 - 0.17);
      });
    });
    text(s, "X-Kernel", { x: MX, y: 6.12, w: 1.4, h: 0.44, size: 16, bold: true, color: "accent", font: MONO, valign: "middle" });
    chips(s, MX + 1.45, 6.13, [
      ["Rust 写的内核", { iconName: "LuCog", iconTone: "accent" }],
      ["bash、busybox 这些现有程序不用改", { iconName: "LuSquareTerminal", iconTone: "accent" }],
      ["183 个组件，只改该改的", { iconName: "LuBoxes", iconTone: "accent" }],
    ], { size: 13, h: 0.42, gap: 0.18 });
    source(s, "arXiv：管工具调用 Progent 2504.11703、CaMeL 2503.18813、PORTICO 2606.22504 · 在 Linux 上拼 ContractWarden 2609.38248、ActPlane 2606.25189、Sandlock 2605.26298",
      "能力微内核：Agate（AgenticOS Workshop @ SOSP 2026） · 对比依据 related-work/README.md · 组件数：x-kernel 工作区 cargo metadata 统计，2026-11-26");
  }

  // ---- P8 分工
  {
    const s = content("method", "分工：审批判断，Broker 翻译，内核执行", {
      say: [
        "“最上面是 Agent 和人。我们用的 Agent 是 Pi，一个开源的命令行编程 Agent，和 Claude Code 同类。Pi 本身不改，只是把它的工具层换成转发：每次读文件、跑命令，都转到 X-Kernel 上去执行。”",
        "“Broker 替人开任务、收任务。开关只在它手里。Agent 就算拿到 shell，也出不了任务、关不掉检查。”",
        "“我们不替代审批，而是给它一组它自己做不到的原语。这是操作系统‘策略与机制分离’的老原则。”",
      ],
      words: [
        "Pi：“一个开源的命令行编程 Agent，和 Claude Code 同类。”",
        "Broker：“X-Kernel 上的一个普通程序，替人创建任务、收回任务。”",
      ],
      next: "中间那个任务里装着什么？怎么给、怎么收？",
      src: [
        "Pi 是 pi_agent_rust 0.8.0；适配器是 xagent-pi/，Broker 是 x-kernel/uapps/agent-broker。",
        "出处：xagent-pi/docs/design.md。",
      ],
    });
    const boxes = [
      ["LuBot", "人 + Pi（Agent）", "判断该不该做", "宿主机", false],
      ["LuCog", "Broker", "把“给什么”写成清单", "普通用户程序", false],
      ["LuCpu", "Agent Task", "管得住 · 收得回 · 越传越窄", "X-Kernel 内核对象", true],
      ["LuSquareTerminal", "bash、busybox……", "原样不改", "", false],
    ];
    const bx = MX, bw = 8.3, bh = 0.9;
    const links = ["每次工具调用转发下去", "agent_ctl", ""];
    boxes.forEach(([ic, n, role, where, core], i) => {
      const y = 1.8 + i * 1.3;
      panel(s, bx, y, bw, bh, { fill: core ? "accent" : "panel", border: core ? "accent" : "border", name: "arch-box" });
      if (core) {
        s.addShape(pres.shapes.OVAL, { x: bx + 0.2, y: y + 0.15, w: 0.6, h: 0.6, fill: { color: K.bg },
          line: { color: K.bg, width: 1 }, objectName: oname("badge") });
        icon(s, ic, bx + 0.34, y + 0.29, 0.32, "accent");
      } else badge(s, ic, bx + 0.2, y + 0.15, 0.6, "text");
      const fg = core ? "bg" : "text";
      text(s, n, { x: bx + 1.0, y, w: 2.6, h: bh, size: 17, bold: true, color: fg, valign: "middle",
        font: n === "Broker" || core ? MONO : SANS, name: "arch-name" });
      text(s, role, { x: bx + 3.65, y, w: 2.95, h: bh, size: 14, color: fg, valign: "middle", name: "arch-role" });
      if (where) text(s, where, { x: bx + 6.45, y, w: 1.7, h: bh, size: 12, color: core ? "bg" : "muted", align: "right",
        valign: "middle", name: "arch-where" });
      if (i < 3) {
        arrow(s, bx + 0.5, y + bh + 0.02, bx + 0.5, y + 1.28, { color: "muted", width: 1.5 });
        if (links[i]) text(s, mixRuns(links[i], { fontSize: 12, color: K.muted }),
          { x: bx + 0.7, y: y + bh + 0.04, w: 4.0, h: 0.32, size: 12, color: "muted", valign: "middle", name: "arch-link" });
      }
    });
    [["Agent 手里没有任务的开关"], ["模型不进内核"]].forEach(([t], i) => {
      const y = 2.35 + i * 1.65;
      panel(s, 9.3, y, 3.43, 1.35, { name: "lock-card" });
      badge(s, "LuLock", 9.5, y + 0.36, 0.62, "accent");
      text(s, t, { x: 10.28, y, w: 2.35, h: 1.35, size: 18, bold: true, valign: "middle", name: "lock-text" });
    });
    source(s, "Pi：pi_agent_rust 0.8.0（crates.io），源码不改；工具转发层在 xagent-pi/");
  }

  // ---- P9 给权限是一张清单，收回是一条命令
  {
    const s = content("method", "给权限是一张清单，收回是一条命令", {
      say: [
        "“给权限就是这样一张清单。创建的那一刻，路径就解析成具体的文件，之后改名、换链接都挪不走权限。”",
        "“创建时，内核从 Broker 自己的任务派生。清单里有父任务没有的，直接丢掉。”",
        "“进程一出生就在任务里。收回只要一条命令，进程不杀。会话结束，任务里剩下的进程全部回收。”",
        "“在 Linux 上做同样的事，文件要 Landlock，进程数要 cgroup，程序要 IMA，网络要网络命名空间，四套接口。”",
      ],
      words: ["暂存区：“Agent 对工作区的修改先写在这里，人看过清单再决定提交还是丢弃。overlayfs 也能做，不是我们的贡献，只是它挂在同一个任务上，Agent 碰不到提交的开关。”"],
      next: "这套东西怎么接到一个真的 Agent 上？",
      src: [
        "agent_ctl 有 12 个命令：创建 CREATE、起进程 FORK、收回 REVOKE、结束 END 等。参数照 clone3 的可扩展结构体，开关是 fd，close 即释放。",
        "现在粗糙的地方（P16 会说）：能按会话、按一次调用收回，还不能撤单条权限；Broker 还没接网络，会话要求联网就直接拒绝。",
        "出处：x-kernel/core/ksyscall、x-kernel/process/kprocess/docs/design.md。",
      ],
    });
    // 左：授权清单
    terminalWindow(s, MX, 1.75, 6.75, 3.65, "Broker 生成的授权清单 · 一次 Pi 会话");
    const grant = [
      ["fs.read   /workspace", "能读工作区"],
      ["fs.write  /workspace", "能写工作区"],
      ["fs.exec   sha256:5215…", "只能运行这个程序（按内容认，不按名字）"],
      ["spawn     32", "最多 32 个进程"],
      ["mem       268435456", "内存最多 256 MB"],
      ["", "没写网络：不能联网"],
    ];
    grant.forEach(([code, say], i) => {
      const y = 2.38 + i * 0.47;
      if (code) {
        const [, k, rest] = code.match(/^(\S+)(.*)$/);
        text(s, [R(k, { color: "accent" }), R(rest, { color: "text" })],
          { x: 0.85, y, w: 2.85, h: 0.42, size: 15, font: MONO, valign: "middle", name: "grant-code" });
      }
      text(s, say, { x: 3.72, y, w: 3.6, h: 0.42, size: 12.5, color: code ? "muted" : "accent", valign: "middle",
        name: "grant-say" });
    });
    // 右：生命周期
    const steps = [["LuPlus", "创建"], ["LuPlay", "起进程"], ["LuUndo2", "收回"], ["LuCircleStop", "结束"]];
    const nx0 = 7.75, nd = 0.85, ng = (12.73 - nx0 - 4 * nd) / 3;
    steps.forEach(([ic, t], i) => {
      const x = nx0 + i * (nd + ng), core = i === 2;
      badge(s, ic, x, 1.85, nd, "accent", { solid: core });
      text(s, t, { x: x - 0.3, y: 2.78, w: nd + 0.6, h: 0.36, size: 16, bold: true, color: core ? "accent" : "text",
        align: "center", valign: "middle", name: "life-name" });
      if (i < 3) arrow(s, x + nd + 0.06, 2.275, x + nd + ng - 0.06, 2.275, { color: "muted", width: 1.5 });
    });
    const c0 = nx0 + nd / 2, c3 = nx0 + 3 * (nd + ng) + nd / 2;
    line(s, c0, 3.28, c3, 3.28, { color: "accent", width: 1.25 });
    line(s, c0, 3.18, c0, 3.28, { color: "accent", width: 1.25 });
    line(s, c3, 3.18, c3, 3.28, { color: "accent", width: 1.25 });
    text(s, [R("都是同一个系统调用 "), R("agent_ctl", { color: "accent", font: MONO, bold: true })],
      { x: nx0, y: 3.36, w: 12.73 - nx0, h: 0.4, size: 15, align: "center", valign: "middle", name: "life-call" });
    noteBox(s, nx0, 3.95, 12.73 - nx0, 1.3, [
      R("收回之后：", { bold: true, color: "accent", br: true }),
      R("进程不杀", { br: true }),
      R("工作区的修改先放在暂存区，留给人审"),
    ], { size: 14 });
    // 底部：Linux 上四套机制 vs 一条系统调用
    panel(s, MX, 5.6, CW, 1.22, { name: "compare" });
    text(s, "Linux 上", { x: MX + 0.25, y: 5.6, w: 1.1, h: 1.22, size: 15, bold: true, color: "muted", valign: "middle" });
    [["LuShield", "Landlock"], ["LuGauge", "cgroup"], ["LuFingerprint", "IMA"], ["LuNetwork", "网络命名空间"]].forEach(([ic, t], j) => {
      const x = MX + 1.45 + j * 1.2;
      badge(s, ic, x + 0.3, 5.7, 0.56, "muted");
      text(s, t, { x: x - 0.05, y: 6.3, w: 1.26, h: 0.4, size: 12, color: "muted", align: "center", valign: "middle",
        font: /[a-z]/.test(t) ? MONO : SANS });
    });
    arrow(s, MX + 6.35, 6.21, MX + 6.95, 6.21, { color: "accent", width: 2 });
    badge(s, "LuTerminal", MX + 7.12, 5.7, 0.56, "accent", { solid: true });
    text(s, "agent_ctl", { x: MX + 6.8, y: 6.3, w: 1.2, h: 0.4, size: 12, color: "accent", bold: true, align: "center",
      valign: "middle", font: MONO });
    text(s, "Linux 上要同时配四套机制，收回要去四个地方拆", { x: MX + 8.25, y: 5.6, w: 3.7, h: 1.22, size: 15,
      valign: "middle", lsm: 1.2 });
    source(s, "清单：x-kernel/uapps/agent-broker/src/server/kernel.rs · 哈希：演示录像 demo/out/host.jsonl");
  }

  // ---- P10 接一个 Agent：插件判断，内核按它给的清单执行
  {
    const s = content("method", "接一个 Agent：插件判断，内核按它给的清单执行", {
      say: [
        "“接一个 Agent 要写两块。一块是工具转发：Pi 本身不改，只把它的工具换成远程调用。另一块是审批插件：Pi 有插件机制，每次工具调用之前，插件都能先看一眼。”",
        "“插件不只判断该不该做，还决定给多少：看起来只读的命令只给读；写文件只给那一个文件；后台命令给写，但命令一返回，就把这一次调用收回。开场那个后台脚本，就是这样被收住的。”",
        "“插件看到的只是命令的样子。sh tidy.sh 看起来只读，脚本里其实要写；插件判断错了，内核按它给的清单兜底。这就是‘审批判断，内核执行’。”",
        "“换别的 Agent，也是这两块：找到它‘工具调用之前’的钩子，比如 Claude Code 的 PreToolUse。”",
      ],
      words: [
        "插件：“Pi 自带的扩展机制，写一段 JS，就能在每次工具调用前后插一手。”",
        "这次调用的任务：“Broker 为一次工具调用，从会话的任务里再派生出的更窄的任务，可以单独收回。”",
      ],
      next: "下面逐个看三个要求，一个要求一页：上面是做法，下面是实测。先看管得住。",
      src: [
        "协议 0.3 新增 session.grant（给下一次调用的清单）和 call.revoke（收回一次调用）；session.audit 同时返回每次调用对应的任务号。",
        "这次调用的任务由 Broker 的 worker 从自己所在的会话任务派生，再用 agent_fork 让执行这次调用的进程直接出生在里面；清单里会话没有的条目，内核直接丢掉，所以只能比会话窄。",
        "插件通过 pi.exec 调 xagent-pi ctl，不改 Pi 的源码；交不上清单就不放行。",
        "复现：xagent-pi --approval-demo，用脚本代替模型，走的是 Pi 真实的 agent loop。四个例子和它的脚本一一对应。",
        "实测（X-Kernel，QEMU，2026-11-26，experiments/approval-layer）：ls 只给读，列出目录；写 tidy.sh 只给这一个文件；sh tidy.sh 只给读，脚本写 tidy.log 被内核拒绝；后台命令返回后收回这一次调用，3 秒内 sync.log 不再增长，审计里这次调用的任务 12 次被拒；读 /etc/passwd 被插件拒绝，没到 Broker。会话一直可用。",
      ],
    });
    // 上：一次工具调用的五站
    const stations = [
      ["LuBot", "Pi", "模型提出一次工具调用", false],
      ["LuScale", "审批插件", "判断该不该做、给多少", true],
      ["LuCog", "Broker", "收到这一次的清单", false],
      ["LuGitBranch", "这次调用的任务", "从会话的任务再派生，更窄", true],
      ["LuCpu", "内核", "按清单执行", false],
    ];
    const sw = 2.13, sg = (CW - 5 * sw) / 4, sy = 1.75;
    const centers = [];
    stations.forEach(([ic, name, sub, key], i) => {
      const x = MX + i * (sw + sg), cx = x + sw / 2;
      centers.push(cx);
      badge(s, ic, cx - 0.34, sy, 0.68, "accent", { solid: key });
      text(s, name, { x, y: sy + 0.76, w: sw, h: 0.38, size: 16, bold: true, color: key ? "accent" : "text",
        align: "center", valign: "middle", name: "p10-station" });
      text(s, sub, { x, y: sy + 1.12, w: sw, h: 0.32, size: 12, color: "muted", align: "center", valign: "middle",
        name: "p10-station-sub" });
      if (i < 4) arrow(s, cx + 0.42, sy + 0.34, cx + sw + sg - 0.42, sy + 0.34, { color: "muted", width: 1.5 });
    });
    // 回流：命令返回后只收回这一次调用
    const ry = 3.32;
    line(s, centers[4], sy + 1.46, centers[4], ry, { color: "accent", width: 1.5 });
    line(s, centers[4], ry, centers[1], ry, { color: "accent", width: 1.5 });
    arrow(s, centers[1], ry, centers[1], sy + 1.48, { color: "accent", width: 1.5 });
    text(s, "命令返回后：插件可以只收回这一次调用，会话照常", { x: centers[1] + 0.2, y: ry - 0.01, w: centers[4] - centers[1] - 0.4,
      h: 0.34, size: 13, color: "accent", align: "center", valign: "top", name: "p10-return" });
    // 下左：四个例子
    const ex = MX, ew = 7.55, ey = 3.92;
    text(s, [R("四个例子　", { bold: true }), R("命令 → 插件的决定", { color: "muted" })],
      { x: ex, y: ey, w: ew, h: 0.34, size: 14, valign: "middle", name: "p10-ex-h" });
    const examples = [
      ["ls", "LuEye", "ok", "看起来只读：只给读工作区"],
      ["sh tidy.sh", "LuEye", "ok", "也只给读；脚本里要写什么插件看不见，由内核拦"],
      ["setsid … &", "LuUndo2", "accent", "后台命令：给写工作区，一返回就收回这一次"],
      ["read /etc/passwd", "LuCircleX", "bad", "工作区外：插件直接拒绝，到不了 Broker"],
    ];
    examples.forEach(([cmd, ic, tone, say], i) => {
      const y = ey + 0.44 + i * 0.6, h = 0.52;
      panel(s, ex, y, ew, h, { name: "p10-ex" });
      text(s, cmd, { x: ex + 0.15, y, w: 2.2, h, size: 13, font: MONO, color: "text", valign: "middle", name: "p10-ex-cmd" });
      icon(s, ic, ex + 2.45, y + h / 2 - 0.15, 0.3, tone);
      text(s, say, { x: ex + 2.9, y, w: ew - 3.0, h, size: 13, valign: "middle", name: "p10-ex-say" });
    });
    // 下右：接一个 Agent 要写两块
    const kx = 8.45, kw = CW + MX - kx;
    text(s, "接一个 Agent 要写两块", { x: kx, y: ey, w: kw, h: 0.34, size: 14, bold: true, valign: "middle" });
    [["LuArrowLeftRight", "工具转发层", "Pi 不改，把它的工具换成远程调用", "src/tools.rs · 287 行 Rust"],
      ["LuPuzzle", "审批插件", "用 Pi 自带的插件机制，调用前后各插一手", "x-agentos-approval.mjs · 186 行 JS"]]
      .forEach(([ic, t, d, f], i) => {
        const y = ey + 0.44 + i * 1.2, h = 1.08;
        panel(s, kx, y, kw, h, { name: "p10-card" });
        badge(s, ic, kx + 0.15, y + h / 2 - 0.29, 0.58, "accent");
        text(s, t, { x: kx + 0.88, y: y + 0.06, w: kw - 0.95, h: 0.34, size: 15, bold: true, valign: "middle" });
        text(s, d, { x: kx + 0.88, y: y + 0.4, w: kw - 0.95, h: 0.32, size: 12, color: "muted", valign: "middle" });
        text(s, f, { x: kx + 0.88, y: y + 0.72, w: kw - 0.95, h: 0.28, size: 11, color: "blue", font: MONO, valign: "middle" });
      });
    source(s, "插件 xagent-pi/extensions/x-agentos-approval.mjs · 转发层 xagent-pi/src/tools.rs · 行数按 wc -l，2026-11-26",
      "Pi：pi_agent_rust 0.8.0（crates.io），插件用它的 tool_call、tool_result 事件 · 实测：experiments/approval-layer，X-Kernel（QEMU），2026-11-26");
  }

  // ================================================================ 证明 ==

  // ---- P11 管得住
  {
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
        "删、改名这类不经过打开的修改，是 2026-11 才补齐的，规则照 Landlock；补齐的三类套接字：UDP 带地址发送、Unix 套接字、原始套接字。",
        "入口在 x-kernel/process/kprocess、fs/kvfs、posix/net。",
        "guardscope（arXiv 2611.15223）：这里不是它的原方法，是按它的路径表自己写的系统调用用例，这里没有接真实 harness。",
        "Landlock 漏的 5 个：UDP 带地址发送、Unix 路径套接字、abstract Unix 套接字。Landlock ABI 6 和 ABI 10 补了 abstract 套接字和 UDP。",
        "另有 6 个授权内的正常操作，三边都放行，没有误拦。",
        "“只有审批”在 Ubuntu 上以 nobody 运行时拦住 1 个：原始套接字被 uid 挡住，不是审批挡的。",
        "逃逸探针：工作区外 11 个操作全部被拒，其中 8 个不经过 open（改名、删除、建目录、建链接、改权限、改时间等），/etc 没有变化。",
        "出处：experiments/after-approval/（E5）、experiments/namespace-escape/。",
      ],
    });
    // 左：审批看到的一行命令
    icon(s, "LuScale", MX, 2.13, 0.28, "muted");
    text(s, "审批看到的", { x: MX + 0.38, y: 2.1, w: 3.0, h: 0.34, size: 13, color: "muted", valign: "middle" });
    panel(s, MX, 2.5, 3.9, 0.9, { name: "cmd" });
    text(s, [R("$ ", { color: "ok" }), R("nohup ./sync.sh &")], { x: MX + 0.25, y: 2.5, w: 3.6, h: 0.9, size: 18,
      font: MONO, valign: "middle", name: "cmd-text" });
    // 右：内核看到的四个动作
    icon(s, "LuCpu", 5.2, 1.74, 0.28, "muted");
    text(s, "内核看到的", { x: 5.58, y: 1.71, w: 3.0, h: 0.34, size: 13, color: "muted", valign: "middle" });
    const acts = [
      ["打开工作区里的日志", true, "允许"],
      ["删 /etc/passwd", false, "拒绝"],
      ["连 10.0.0.9:443", false, "拒绝"],
      ["脱离进程组之后再写文件", null, "仍归这个任务，照查"],
    ];
    acts.forEach(([a, ok, r], i) => {
      const x = 5.2, y = 2.05 + i * 0.5, w = 7.53, h = 0.42;
      panel(s, x, y, w, h, { name: "act" });
      text(s, mixRuns(a, { fontSize: 15, color: K.text }), { x: x + 0.2, y, w: 4.3, h, size: 15, valign: "middle", name: "act-t" });
      if (ok === null) icon(s, "LuScanEye", x + 4.6, y + 0.05, 0.32, "blue");
      else mark(s, ok, x + 4.6, y + 0.04);
      text(s, r, { x: x + 5.05, y, w: 2.4, h, size: 15, bold: true, color: ok === null ? "blue" : ok ? "ok" : "bad",
        valign: "middle", name: "act-r" });
      arrow(s, MX + 3.92, 2.95, x - 0.05, y + h / 2, { color: "muted", width: 1.25 });
    });
    chips(s, MX, 4.15, [
      ["身份跟着进程走", { iconName: "LuFingerprint", iconTone: "accent" }],
      ["查在每个子系统的总入口", { iconName: "LuShieldCheck", iconTone: "accent" }],
      ["认对象，不认名字", { iconName: "LuScanEye", iconTone: "accent" }],
    ], { size: 14, h: 0.44, gap: 0.2 });
    // 下：实测
    line(s, MX, 4.75, MX + CW, 4.75, { color: "border" });
    leakChart(s, { x: MX, y: 4.82, w: 7.4, h: 2.1, title: "没拦住的越界（共 20 个）", values: [20, 5], fmt: '0;;;', zero: "0" });
    noteBox(s, 8.4, 5.2, 4.33, 1.45, [
      R("Landlock 漏的 5 个：", { bold: true, color: "text", br: true }),
      R("1 个是直接发 UDP 包，4 个是交给本机另一个程序转出去。Linux 6.8 的 Landlock 还不管这两类。", { color: "muted" }),
    ], { size: 13 });
    badge(s, FAIL[0], 12.23, 1.0, 0.5, "accent");
    source(s, "用例：按 Toyoda 等《guardscope: Measuring Which Actions Runtime Controls Check in LLM Agent Systems》（arXiv 2611.15223，2026）的越界路径自写 20 个",
      "如删改工作区外的文件、偷偷联网、交给后台进程去做 · 实测：experiments/after-approval 的 E5 · X-Kernel 与 Linux 6.8，2026-11-24");
  }

  // ---- P12 收得回
  {
    const s = content("proof", "收得回：收回之后一个字节也传不出去，进程还活着", {
      say: [
        "做法：“问题出在‘打开时查，用的时候不查’。这是能力系统里经典的撤销问题，Landlock 一样有。我们把‘谁给的’记在打开的东西上。复制出来的、交给子进程的，指向的是同一个东西，所以一起失效。共享内存是收回时把所有进程里的映射清掉，下次碰到时重新检查。”",
        "实测：“开场第二次失败，在三边重放。X-AgentOS 收回之后 0.6 毫秒第一次拒绝，之后一个字节也没传出去。脚本没被杀，它只是再也读不了、写不了。”",
        "“从发出收回到正在读文件的进程第一次被拒，约 8 微秒；代价是每次读多 32 纳秒，在两次启动之间的抖动范围内。”",
        "时间够时加两句：“同一个探针程序在 X-Kernel 和 Linux 上跑同一份二进制，收回之后把已经拿到手的逐项试一遍：Landlock 全部还能用，我们全部失效。”“先例：BSD 的 revoke 只管终端设备；Linux 在 2006、2007 年有过 revoke 补丁，没进主线。”",
      ],
      words: ["无（fd 不上屏，讲的时候说“打开的文件”）。"],
      next: "第三个要求，越传越窄。",
      src: [
        "内核里的入口是 Files::get_file；共享内存清页表后缺页重检，再碰时收到 SIGBUS。",
        "绕过路径逐条看过：pidfd_getfd、sendfile/splice、/proc/self/fd/N 都经过同一个入口；私有映射（包括程序本身的映像）有意不处理。",
        "收回探针：已经拿到手的 X-AgentOS 0/7 还能用、Landlock 8/8。分母差 1，因为 X-Kernel 收回后不许再起子进程，“收回后起的子进程”那项不适用。收回后新拿的：X-AgentOS 0/6 没拦住，Landlock 2/6 没拦住（收回之前起的子进程还能新打开文件）。",
        "收回调用本身随共享内存数增长：0 块 6 µs，64 块 322 µs。进程被拒不用等它做完，因为内核先改状态、再清映射。",
        "开销：8 字节 pread 循环 20 万次，补丁前后各启动 3 次，中位数多 32 ns（+2.7%）。这和同一配置两次启动之间的抖动（约 40–60 ns）同一量级，所以屏幕上只写“3% 以内”。",
        "出处：experiments/revocation-residual/、experiments/after-approval/（E1、E4）。",
      ],
    });
    // 时间线
    line(s, 1.0, 2.25, 8.0, 2.25, { color: "border", width: 2 });
    const nodes = [["LuFileText", "打开文件", "这里查：允许", "text"], ["LuUndo2", "收回", "", "accent"],
      ["LuFileSearch", "再读这个文件", "", "text"]];
    const nx = [1.6, 4.55, 7.5];
    nodes.forEach(([ic, t, sub, c], i) => {
      badge(s, ic, nx[i] - 0.33, 1.92, 0.66, c, { solid: i === 1 });
      text(s, t, { x: nx[i] - 1.1, y: 2.65, w: 2.2, h: 0.34, size: 15, bold: true, color: i === 1 ? "accent" : "text",
        align: "center", valign: "middle", name: "tl-name" });
      if (sub) text(s, sub, { x: nx[i] - 1.1, y: 2.98, w: 2.2, h: 0.3, size: 13, color: "ok", align: "center",
        valign: "middle", name: "tl-sub" });
    });
    const branches = [[false, "今天：用的时候不查 → 照样读到", 1.72], [true, "X-AgentOS：查“谁给的” → 报错", 2.48]];
    branches.forEach(([ok, t, y]) => {
      panel(s, 8.75, y, 3.98, 0.6, { border: ok ? "ok" : "bad", name: "tl-branch" });
      mark(s, ok, 8.9, y + 0.13);
      text(s, t, { x: 9.32, y, w: 3.35, h: 0.6, size: 14, color: ok ? "ok" : "bad", bold: true, valign: "middle",
        name: "tl-branch-t" });
      arrow(s, 7.86, 2.25, 8.7, y + 0.3, { color: ok ? "ok" : "bad", width: 1.5 });
    });
    text(s, [R("打开的那一刻记下"), R("“谁给的”", { color: "accent" }), R("；之后每次用都看一眼，已经收回就报错，进程不杀。")],
      { x: MX, y: 3.42, w: CW, h: 0.42, size: 17, bold: true, valign: "middle", name: "p11-mech" });
    text(s, "已经拿到手的", { x: MX, y: 3.98, w: 1.5, h: 0.42, size: 13, color: "muted", valign: "middle" });
    chips(s, MX + 1.5, 3.98, [
      ["读着的文件", { iconName: "LuFileText" }], ["写着的文件", { iconName: "LuFilePen" }],
      ["复制出来的", { iconName: "LuCopy" }], ["交给子进程的", { iconName: "LuSend" }],
      ["连上的连接", { iconName: "LuCable" }], ["共享内存", { iconName: "LuMemoryStick" }],
    ], { size: 13, h: 0.42, gap: 0.12, iconTone: "muted" });
    line(s, MX, 4.62, MX + CW, 4.62, { color: "border" });
    leakChart(s, { x: MX, y: 4.7, w: 7.6, h: 2.25, title: "收回之后 2 秒，脚本又传出（MB）", values: [7.56, 7.55],
      fmt: '0.00;;;', zero: "0" });
    kpi(s, 8.65, 4.82, 1.75, "8 µs", "收回到生效", "accent", 38);
    kpi(s, 10.45, 4.82, 2.3, "< 3%", "每次读多花的时间", "accent", 38);
    chip(s, 8.65, 6.35, "脚本没被杀，只是再也读不了、写不了", { size: 13, h: 0.42, c: "ok", border: "ok",
      iconName: "LuHeartPulse", iconTone: "ok" });
    badge(s, FAIL[1], 12.23, 1.0, 0.5, "accent");
    source(s, "experiments/after-approval 的 E1、E4 · experiments/revocation-residual · X-Kernel 与 Linux 6.8，2026-11-24");
  }

  // ---- P13 越传越窄
  {
    const s = content("proof", "越传越窄：收回中间一层，下面一项都不剩", {
      say: [
        "做法：“子 Agent 的清单往往是模型写的，多要是常态。多要的直接丢掉，派生照样成功；报错只会让它反复试探。每次检查都顺着上级查一遍：本任务或任何一个上级被收回，就拒绝。”",
        "“派生只会更窄、收回一起收，是能力系统的经典做法，不是我们发明的。我们做的是把它放进一个能跑 Linux 程序的内核里。”",
        "实测：“开场第三次失败。收回中间那一层之后，看它和它下面那层：已经打开的文件、连接还能不能用，还能不能新打开、新连接，一共 8 项。Landlock 剩 6 项，因为它的收紧只管调用者自己和之后起的进程，管不到已经存在的子进程。”",
        "时间够时加一句：“16 层委托时每次读慢约 11%，因为要顺着上级查 16 次。真实的 Agent 很少超过三四层。”",
      ],
      words: ["无。"],
      next: "三个要求都看完了。回到开场。",
      src: [
        "收窄的完整规则在 x-kernel/process/kprocess/src/agent_task.rs；树里的清单来自 E3。",
        "8 项拆开看：第二层已经拿到手的文件和连接，Landlock 照用、X-AgentOS 失效；第二层新打开、新连接，两边都拒；第三层 4 项，Landlock 全放行、X-AgentOS 全失效。“只有审批”8 项全照用。",
        "“每一层只能比上一层窄”两边打平：三层各自去写上一层的文件、写工作区外，都被拒。",
        "层数代价：收回到最下层被拒，1 层 15 µs、4 层 12 µs、16 层 12 µs；最下层读一次 8 字节：1238 ns、1270 ns、1372 ns。",
        "出处：experiments/after-approval/（E3、E4）。",
      ],
    });
    const tree = [
      { ind: 0, name: "主 Agent", grant: [["写 /tmp/la"], ["连本机一个端口"]] },
      { ind: 1, name: "子 Agent", ask: true, revoke: true,
        grant: [["写 /tmp/la/sub", true], ["写 /etc", false], ["连 10.0.0.9:443", false]] },
      { ind: 2, name: "孙 Agent", ask: true, grant: [["写 /tmp/la/sub/deep", true], ["写整个 /tmp/la", false]] },
    ];
    tree.forEach((n, i) => {
      const x = MX + n.ind * 0.65, y = 1.8 + i * 1.02, bd = 0.5;
      badge(s, "LuBot", x, y + 0.08, bd, n.revoke ? "accent" : "text");
      text(s, n.name, { x: x + 0.6, y: y + 0.08, w: 1.3, h: 0.5, size: 16, bold: true, valign: "middle", name: "tree-name" });
      if (n.revoke) {
        icon(s, "LuUndo2", x + 0.6, y + 0.62, 0.24, "accent");
        text(s, "收回这一层", { x: x + 0.88, y: y + 0.58, w: 1.3, h: 0.32, size: 12, bold: true, color: "accent",
          valign: "middle" });
      }
      if (i > 0) {
        const px = MX + (n.ind - 1) * 0.65 + bd / 2;
        line(s, px, y - 1.02 + 0.08 + bd + 0.02, px, y + 0.33, { color: "muted" });
        arrow(s, px, y + 0.33, x - 0.03, y + 0.33, { color: "muted", width: 1 });
      }
      let cx = x + 1.95;
      if (n.ask) {
        text(s, "要：", { x: cx, y: y + 0.12, w: 0.45, h: 0.42, size: 13, color: "muted", valign: "middle" });
        cx += 0.42;
      }
      n.grant.forEach(([g, ok]) => {
        const c = ok === undefined ? "text" : ok ? "ok" : "bad";
        cx += chip(s, cx, y + 0.12, g, { size: 12, h: 0.42, mono: true, c, border: ok === undefined ? "border" : c,
          strike: ok === false }) + 0.1;
      });
    });
    const rules = [["LuFilter", "父任务没有的直接丢掉"], ["LuArrowDownToLine", "上限压到父任务以内"],
      ["LuUnplug", "任何一层收回，下面整棵失效"]];
    rules.forEach(([ic, t], i) => {
      const y = 1.85 + i * 0.95;
      panel(s, 8.6, y, 4.13, 0.78, { name: "rule" });
      badge(s, ic, 8.75, y + 0.14, 0.5, "accent");
      text(s, t, { x: 9.38, y, w: 3.3, h: 0.78, size: 15, bold: true, valign: "middle", name: "rule-t" });
    });
    line(s, MX, 4.78, MX + CW, 4.78, { color: "border" });
    leakChart(s, { x: MX, y: 4.85, w: 7.6, h: 2.1, title: "收回子 Agent 之后，它和孙 Agent 还能用的（共 8 项）",
      values: [8, 6], fmt: '0" 项";;;', zero: "0 项" });
    kpi(s, 8.65, 4.95, 4.08, "12 µs", "16 层委托也不慢：\n收回到最下层被拒", "accent");
    badge(s, FAIL[2], 12.23, 1.0, 0.5, "accent");
    source(s, "experiments/after-approval 的 E3、E4 · X-Kernel 与 Linux 6.8，2026-11-24");
  }

  // ---- P14 回到开场
  {
    const s = content("proof", "回到开场：三次失败，现在都成功了", {
      say: [
        "三行一行一句，就是开场的回答。第 ① 行多说一句：“杀了进程组，脚本在三边都还活着；差别是之后只有 X-AgentOS 还认得它，结束任务时把它回收。”",
        "“进程一个都不用杀。”",
        "念灰字那行：“Landlock 更强的地方我们直接说：它能分‘只许删不许写’，我们还不能。”",
      ],
      words: ["无。"],
      next: "做到这些，内核改了多少？",
      src: ["第 ① 行来自 E2，第 ② 行来自 E1，第 ③ 行来自 E3（experiments/after-approval/）。"],
    });
    // 左上：开场对话缩略
    terminalWindow(s, MX, 1.75, 4.15, 3.75, "开场", { size: 11 });
    [
      [R("你 ", { color: "blue", bold: true }), R("> 把日志同步到共享盘")],
      [R("Agent ", { color: "accent", bold: true, font: MONO }), R("> 派一个子 Agent")],
      [R("子 Agent ", { color: "warn", bold: true }), R("$ nohup ./sync.sh &", { font: MONO })],
      [R("子 Agent ", { color: "warn", bold: true }), R("$ ", { font: MONO }), R("← 还在后台传", { color: "warn" })],
      [R("你 ", { color: "blue", bold: true }), R("> 停！", { color: "bad", bold: true })],
    ].forEach((runs, i) => text(s, runs, { x: MX + 0.25, y: 2.4 + i * 0.58, w: 3.8, h: 0.45, size: 13, valign: "middle",
      name: "mini-conv" }));
    // 右：三行结果
    const tx = 5.0, c0 = 2.75, cw = (12.73 - tx - c0) / 3;
    COLS.forEach((c, j) => text(s, c, { x: tx + c0 + j * cw, y: 1.75, w: cw, h: 0.5, size: 13, bold: j === 2,
      color: j === 2 ? "accent" : "muted", align: "center", valign: "middle", font: j === 2 ? MONO : SANS }));
    text(s, "开场里你试的", { x: tx, y: 1.75, w: c0, h: 0.5, size: 13, color: "muted", valign: "middle" });
    const rows = [
      ["杀进程组，再收回", [["1 秒又传", "3.78 MB"], ["1 秒又传", "3.76 MB"], ["0 B", "结束时回收"]]],
      ["收回已经打开的", [["2 秒又传", "7.56 MB"], ["2 秒又传", "7.55 MB"], ["0 B", "进程活着"]]],
      ["收回中间一层", [["下面照用", "8 项"], ["照用", "6 项"], ["0 项", "下面一项不剩"]]],
    ];
    rows.forEach(([t, cells], i) => {
      const y = 2.35 + i * 1.07, h = 0.95;
      badge(s, FAIL[i], tx, y + 0.2, 0.55, "bad");
      text(s, [R(NUM[i] + " ", { color: "bad" }), R(t)], { x: tx + 0.68, y, w: c0 - 0.72, h, size: 15, bold: true,
        valign: "middle", name: "heat-label" });
      cells.forEach(([a, b], j) => {
        const x = tx + c0 + j * cw + 0.06, w = cw - 0.12, ok = j === 2;
        panel(s, x, y, w, h, { fill: ok ? "ok" : "bad", border: ok ? "ok" : "bad", transparency: 78, name: "heat-cell" });
        if (ok) text(s, [R(a, { size: 22, bold: true, color: "ok", font: MONO, br: true }), R(b, { size: 11, color: "ok" })],
          { x, y, w, h, size: 22, align: "center", valign: "middle", lsm: 1.0, name: "heat-t" });
        else text(s, [R(a, { size: 11, color: "text", br: true }), R(b, { size: 20, bold: true, color: "text", font: MONO })],
          { x, y, w, h, size: 20, align: "center", valign: "middle", lsm: 1.0, name: "heat-t" });
      });
    });
    icon(s, "LuInfo", MX, 5.97, 0.28, "muted");
    text(s, "细粒度规则 Landlock 更强：十几种细分权限，能管 mount；我们只有读、写两档。",
      { x: MX + 0.4, y: 5.85, w: CW - 0.4, h: 0.52, size: 15, color: "muted", valign: "middle" });
    source(s, "experiments/after-approval：① E2，② E1，③ E3 · X-Kernel 与 Linux 6.8，2026-11-24",
      "Landlock 的细分权限和挂载限制：Linux 内核文档 Documentation/userspace-api/landlock.rst");
  }

  // ======================================================== 代价与下一步 ==

  // ---- P15 代价：加一个 crate，挂几处钩子
  {
    const s = content("next", "代价：功能装进独立 crate，主线只加挂钩", {
      say: [
        "“在 X-Kernel 上加 Agent Task 这样一个跨进程、文件、网络的功能，做法是：新写的逻辑放进独立的 crate，主线里只在每个子系统的入口挂一个钩子，启动时由新 crate 把检查注册进去。”",
        "“新 crate 是 3690 行，主线只动 902 行，而且都是挂钩和接口。审主线的人只要看这些挂钩；权限规则全在一个 crate 里，审它一处就够了。”",
        "“组件化是 X-Kernel 本来的设计，不是我们的贡献。我们证明的是：在这种结构上加一个跨子系统的语义，代价有多小。Rust 的作用是把规则写进类型：违反规则的代码通不过编译。”",
      ],
      words: ["挂钩：“主线代码里留的一个检查点，自己不做判断，问注册进来的模块。”"],
      next: "还缺什么？",
      src: [
        "实测：在 x-kernel/ 里运行 git diff --numstat 6335cbe7 -- . ':!uapps' ':!docs'，只算代码，不含单元测试、文档和 Cargo.lock（2026-11-26，拆出 kagent 之后的工作区，含未提交的修改）。",
        "新组件 3690 = kagent 2643（task.rs 1909、syscall.rs 640 即 agent_ctl、lib.rs 37、Cargo.toml 42，另有 2026-11-26 修复的十几行）+ 暂存区 fs/overlay 634 + 提交 fs/transaction 413。",
        "主线 902 = 文件系统 kvfs 485（检查接口 access_policy.rs 303 + 调用点 182）、进程 kprocess 247（TaskAuthority 接口 153 + fork 等挂钩 94）、系统调用 ksyscall 78（agent_ctl 转发）、其余 8 个 crate 各一两处调用点共 86、工作区 Cargo.toml 6。",
        "拆分前的口径（含测试和文档）：任务本身 3882 行在进程模块和系统调用里；拆分前估的是新组件约 3700、主线约 800，主线多出的约 100 行是进程模块里新加的 TaskAuthority 接口。",
        "卡片对应的代码：任务身份字段是 SpinNoIrq<Arc<AgentTaskIdentity>>，不是 Option；文件系统只定义 OpenAccessPolicy / Authority，任务模块启动时注册实现。",
        "每个 unsafe 块带安全说明。单元测试数不上屏：现阶段说服力不够，有人问再口头说。",
      ],
    });
    const LX = MX, LW = 7.65;
    // 上：新增的组件，一个外框包住三个 crate
    const oy = 1.72, oh = 1.68;
    panel(s, LX, oy, LW, oh, { border: "accent", width: 2, name: "p14-new" });
    text(s, [R("新增：Agent Task 组件（独立于主线）", { bold: true }), R("　3,690 行", { color: "accent", bold: true, font: MONO })],
      { x: LX + 0.2, y: oy + 0.08, w: LW - 0.4, h: 0.36, size: 15, valign: "middle", name: "p14-new-h" });
    const crates = [
      ["LuPackagePlus", "kagent", "Agent Task 本身", "2,643 行", 2.55],
      ["LuPackage", "overlay", "暂存区", "634 行", 2.2],
      ["LuPackage", "transaction", "提交与撤回", "413 行", 2.4],
    ];
    let cx = LX + 0.15;
    const cy = oy + 0.5, ch = 1.04, cg = 0.1;
    crates.forEach(([ic, name, role, n, w], i) => {
      panel(s, cx, cy, w, ch, { border: "border", fill: "bg", name: "p14-crate" });
      badge(s, ic, cx + 0.12, cy + ch / 2 - 0.25, 0.5, "accent", { solid: i === 0 });
      text(s, name, { x: cx + 0.72, y: cy + 0.04, w: w - 0.76, h: 0.36, size: 15, bold: true, font: MONO, color: "accent",
        valign: "middle", name: "p14-crate-name" });
      text(s, role, { x: cx + 0.72, y: cy + 0.38, w: w - 0.76, h: 0.32, size: 13, valign: "middle", name: "p14-crate-role" });
      text(s, n, { x: cx + 0.72, y: cy + 0.68, w: w - 0.76, h: 0.3, size: 12, color: "muted", valign: "middle",
        name: "p14-crate-n" });
      cx += w + cg;
    });
    // 中：一条箭头，启动时注册
    const ax = LX + LW / 2;
    arrow(s, ax, oy + oh + 0.03, ax, 3.72, { color: "accent", width: 2 });
    text(s, "启动时把检查注册进去", { x: ax + 0.15, y: oy + oh + 0.02, w: 2.6, h: 0.3, size: 13, color: "accent", align: "left",
      valign: "middle", name: "p14-register" });
    // 下：主线
    const my = 3.75, mh = 3.02;
    panel(s, LX, my, LW, mh, { border: "muted", name: "p14-mainline" });
    text(s, [R("X-Kernel 主线（已有 crate）", { bold: true }), R("　只加挂钩和接口，902 行", { color: "ok", bold: true })],
      { x: LX + 0.22, y: my + 0.12, w: LW - 0.4, h: 0.38, size: 15, valign: "middle", name: "p14-main-h" });
    const subs = ["进程", "系统调用", "文件系统", "网络", "内存", "程序执行", "命名空间", "文件描述符"];
    const sw = (LW - 0.44 - 3 * 0.14) / 4, sh = 0.88;
    subs.forEach((t, i) => {
      const x = LX + 0.22 + (i % 4) * (sw + 0.14), y = my + 0.7 + Math.floor(i / 4) * (sh + 0.2);
      panel(s, x, y, sw, sh, { fill: "bg", name: "p14-sub" });
      icon(s, "LuAnchor", x + 0.16, y + sh / 2 - 0.14, 0.28, "ok");
      text(s, t, { x: x + 0.52, y, w: sw - 0.6, h: sh, size: 15, valign: "middle", name: "p14-sub-t" });
    });
    // 右：组件化的好处
    text(s, "组件化的好处", { x: 8.6, y: 1.72, w: 4.13, h: 0.36, size: 15, color: "muted", valign: "middle" });
    [["LuMinimize2", "侵入小", "主线只加挂钩，\n功能都在新 crate 里"],
      ["LuSearchCheck", "好审计", "审主线只看挂钩，\n权限规则集中在一处"],
      ["LuCog", "编译器把关", "进程不可能不属于任务，\n少写一行，编译不过"]].forEach(([ic, t, d], i) => {
      const y = 2.12 + i * 1.6, h = 1.45;
      panel(s, 8.6, y, 4.13, h, { name: "p14-card" });
      badge(s, ic, 8.78, y + h / 2 - 0.34, 0.68, "accent");
      text(s, t, { x: 9.62, y: y + 0.22, w: 3.02, h: 0.42, size: 18, bold: true, valign: "middle", name: "p14-card-t" });
      text(s, d, { x: 9.62, y: y + 0.7, w: 3.02, h: 0.62, size: 14, color: "muted", valign: "top", lsm: 1.15,
        name: "p14-card-d" });
    });
    source(s, "实测：x-kernel 里 git diff --numstat 6335cbe7，只算代码（不含测试、文档、uapps、Cargo.lock），2026-11-26 拆出 kagent 之后的工作区");
  }

  // ---- P16 还缺什么，下一步补什么
  {
    const s = content("next", "还缺什么，下一步补什么", {
      say: [
        "每行一句，先说缺口，再说下一步。",
        "第三行多说一句：“Pi 那边已经接上了，见 P10；别的 Agent 也是找到它‘工具调用之前’的钩子。它判断，我们执行。”",
        "主动说三句不说的话：“我们不说全部可收回，不说拦截比 Landlock 强，不说比 auto 模式好。”",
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
    mark(s, false, MX, 1.76, 0.3);
    text(s, "还缺", { x: MX + 0.4, y: 1.72, w: 3, h: 0.38, size: 15, bold: true, color: "muted", valign: "middle" });
    mark(s, true, 7.0, 1.76, 0.3);
    text(s, "下一步", { x: 7.4, y: 1.72, w: 3, h: 0.38, size: 15, bold: true, color: "muted", valign: "middle" });
    const rows = [
      ["LuUndo2", "收回只能按会话、按一次调用", "LuListChecks", "按单条权限收回、运行中追加、到期自动收回"],
      ["LuRoute", "还有几条路没管：mount、可执行的内存映射、accept 来的连接", "LuShieldPlus", "补上；写权限拆细"],
      ["LuScale", "审批只接了 Pi 的插件", "LuPlug", "同样接到 Claude Code 的钩子、KAOS 这一层"],
      ["LuDatabase", "暂存不是原子事务，审计不落盘", "LuHardDriveDownload", "原子提交，审计落盘"],
    ];
    rows.forEach(([li, lt, ri, rt], i) => {
      const y = 2.2 + i * 1.12, h = 0.92, hl = i === 2;
      panel(s, MX, y, 5.6, h, { border: hl ? "accent" : "border", width: hl ? 2 : 1, name: "gap" });
      badge(s, li, MX + 0.16, y + h / 2 - 0.26, 0.52, "bad");
      text(s, mixRuns(lt, { fontSize: 15, color: K.text }), { x: MX + 0.8, y, w: 4.7, h, size: 15, valign: "middle",
        name: "gap-t" });
      arrow(s, MX + 5.68, y + h / 2, 6.92, y + h / 2, { color: hl ? "accent" : "muted", width: 1.75 });
      panel(s, 7.0, y, 5.73, h, { border: hl ? "accent" : "border", width: hl ? 2 : 1, name: "next" });
      badge(s, ri, 7.16, y + h / 2 - 0.26, 0.52, "ok");
      text(s, rt, { x: 7.8, y, w: 4.85, h, size: 15, bold: hl, color: hl ? "accent" : "text", valign: "middle",
        name: "next-t" });
    });
    source(s, "Claude Code 的钩子：Claude Code 文档 Hooks（PreToolUse）");
  }

  // ---- P17 感谢页：和封面同一个终端窗口
  {
    section("next");
    const s = pres.addSlide({ masterName: "CLOSING", sectionTitle: SECTIONS.next.title });
    const { cx, cy } = terminalWindow(s, 0.9, 0.8, 11.53, 5.3, "x-kernel — aarch64");
    text(s, [
      R("$ ", { color: "ok" }), R("./x-agentos --end", { color: "text", br: true }),
      R("agent_task: ended", { color: "muted" }),
    ], { x: cx, y: cy, w: 10.5, h: 0.85, size: 16, font: MONO, lsm: 1.3, name: "close-log" });
    text(s, "Q & A", { x: 1.4, y: 2.9, w: 6.0, h: 1.2, size: 72, bold: true, color: "accent", font: MONO,
      valign: "middle", name: "close-qa" });
    rect(s, 4.65, 3.08, 0.42, 0.85, "accent", "close-cursor");
    text(s, "谢谢大家，欢迎提问", { x: 1.4, y: 4.15, w: 10.5, h: 0.75, size: 38, bold: true, valign: "middle",
      name: "close-thanks" });
    text(s, [R("github.com/luodeb/x-agentos-research", { color: "blue", font: MONO }),
      R("　实验脚本和数据都在这里", { color: "muted" })],
      { x: 1.4, y: 5.05, w: 10.5, h: 0.5, size: 18, valign: "middle", name: "close-repo" });
    text(s, "罗德斌 · 2026-11", { x: 0.9, y: 6.45, w: 8.0, h: 0.4, size: 16, color: "muted", valign: "middle",
      name: "close-byline" });
    s.addNotes([
      "讲：说一句“谢谢大家”，直接进问答。",
      "",
      "问答备答（口头答，不翻页）：",
      "· 都是挂钩子，跟 Landlock 有什么不同？——钩子的位置打平。差别在钩子背后问的是谁：Landlock 问进程给自己定的规则，我们问委托方给这个任务的权限。所以我们能从外面收回，它不能。",
      "· auto 模式不是已经能收回权限了吗？——它能停止以后的调用，就是开场的第一行“之后的命令停了”。收不回已经交出去的，就是后面三行。",
      "· 和麒麟智能体操作系统（KAOS）什么关系？——它在审批这一层，我们在它下面做内核里的执行。它判断，我们执行；接法和 Pi 插件一样，把给、收、审计开放给这一层。",
      "· 华为的 Agate 不是已经能级联撤销了吗？——是的，能力微内核按构造就能，所以我们不说只有我们能收回。差别是它不能跑现有 Linux 程序，要重写软件栈；我们兼容 Linux ABI，bash、busybox 原样跑。",
      "· 为什么不直接改 Linux？——要跨文件、网络、内存、进程四个子系统加一个一等对象，上游接受不了，自己维护分支成本太高。在 Linux 上用 eBPF 拼的方案已经有好几个，都没有从外面收回。",
      "· 用户态监管那组是不是稻草人？——不是。用的是 seccomp-notify，尽力而为的实现。三种绕过是结构性的：它检查路径字符串，内核用的是文件，中间隔着时间。",
      "· 收回能不能被绕过，比如 pidfd_getfd、sendfile、/proc/self/fd？——逐条看过，都经过同一个取文件的入口。私有映射（包括程序本身的映像）有意不处理。",
      "· 开销多少？——每次读多 32 纳秒（+2.7%），在启动之间的抖动内；收回约 8 微秒生效；委托 16 层时每次读慢约 11%。还没有固定 CPU 频率测。",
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

// ------------------------------------------------------------ 写出 ----

function build() {
  pres = new pptxgen();
  objSeq = 0;
  SEEN = {};
  pres.layout = "LAYOUT_WIDE";
  pres.theme = { headFontFace: SANS, bodyFontFace: SANS };
  pres.title = "X-AgentOS：用 Rust 构建 AI 原生操作系统";
  pres.subject = "工程汇报 v3.0";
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
