// X-AgentOS engineering report, style B (dark terminal), built from
// x-agentos-ppt-design.md (S1-S28 in talk order, then appendix A1-A9).
//
//   NODE_PATH=/path/to/node_modules SKILL=/path/to/pptx-skill node ppt/build_deck.js
//
// Output: ppt/x-agentos-report.pptx

const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));
const { applyTheme } = require(path.join(process.env.SKILL, "scripts/apply_theme.js"));

const OUT = path.join(__dirname, "x-agentos-report.pptx");
const SANS = "Source Han Sans SC";
const MONO = "JetBrains Mono";

// Dark palette. Colors are written as hex: the deck is dark throughout, and
// PowerPoint's scheme slots assume dark text on light backgrounds.
const P = {
  bg: "0D1117", panel: "161B22", border: "30363D", ink: "E6EDF3", muted: "8B949E", dim: "6E7681",
  accent: "F0883E", ok: "3FB950", bad: "F85149", blue: "58A6FF",
};
const THEME = {
  name: "X-AgentOS Dark",
  colors: { dk1: "0D1117", lt1: "FFFFFF", dk2: "161B22", lt2: "E6EDF3", accent1: "F0883E",
    accent2: "58A6FF", accent3: "3FB950", accent4: "F85149", accent5: "8B949E", accent6: "30363D",
    hlink: "58A6FF", folHlink: "8B949E" },
};

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.author = "罗德斌";
pres.title = "X-AgentOS: 用 Rust 构建 AI 原生操作系统";
pres.theme = { headFontFace: SANS, bodyFontFace: SANS };

const W = 13.333;
const M = 0.6;
const CW = W - 2 * M;
const R = W - M; // right edge of the content area
const TOP = 1.95; // content starts here

// ------------------------------------------------------------------ layouts

pres.defineSlideMaster({
  title: "TITLE",
  background: { color: P.bg },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.7, y: 1.9, w: 9.6, h: 2.1, fontSize: 44,
      bold: true, color: P.ink, align: "left", valign: "bottom", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "subtitle", type: "body", x: 0.7, y: 4.2, w: 8.4, h: 0.5, fontSize: 20,
      color: P.muted, align: "left", valign: "top", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "meta", type: "body", x: 0.7, y: 6.0, w: 6, h: 0.45, fontSize: 16,
      color: P.ink, align: "left", valign: "middle", margin: 0 }, text: "" } },
  ],
});

pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: P.bg },
  objects: [
    { placeholder: { options: { name: "section", type: "body", x: M, y: 0.42, w: 6, h: 0.34, fontSize: 13,
      color: P.accent, align: "left", valign: "middle", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "tag", type: "body", x: R - 5.5, y: 0.42, w: 5.5, h: 0.34,
      fontSize: 13, color: P.muted, align: "right", valign: "middle", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.84, w: CW, h: 0.86, fontSize: 32,
      bold: true, color: P.ink, align: "left", valign: "middle", margin: 0 }, text: "" } },
    { text: { text: "X-AgentOS · 罗德斌", options: { x: M, y: 7.02, w: 5, h: 0.28, fontSize: 10,
      color: P.dim, margin: 0, fontFace: SANS } } },
  ],
  slideNumber: { x: R - 0.8, y: 7.02, w: 0.8, h: 0.28, fontSize: 10, color: P.dim, align: "right",
    margin: 0 },
});

pres.defineSlideMaster({
  title: "END",
  background: { color: P.bg },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 1.2, y: 1.5, w: W - 2.4, h: 3.2, fontSize: 32,
      bold: true, color: P.ink, align: "center", valign: "middle", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "meta", type: "body", x: 1.2, y: 5.0, w: W - 2.4, h: 1.3, fontSize: 16,
      color: P.muted, align: "center", valign: "top", margin: 0 }, text: "" } },
  ],
});

// ------------------------------------------------------------------ helpers

const SECTIONS = {
  1: "问题", 2: "设计", 3: "创新", 4: "Rust 组件化", 5: "演示与路线",
};
const TAGS = {
  original: ["★ 原创", P.accent], usage: ["★ 原创（用法）", P.accent], loop: ["★ 原创（闭环）", P.accent],
  industry: ["◆ 业界做法", P.blue], engineering: ["● 工程", P.muted], planned: ["○ 规划", P.dim],
  problem: ["问题", P.muted], design: ["设计", P.muted],
};

function t(slide, text, opts) {
  slide.addText(text, { margin: 0, isTextBox: true, fontFace: SANS, color: P.ink, ...opts });
}

// Page numbers of the slides other slides point back to, recorded as they are
// built, so a reference stays right when a slide is cut for a shorter talk.
const PAGE = {};
function mark(id) { PAGE[id] = pres.slides.length; }
const pages = (...ids) => `第 ${ids.map((id) => PAGE[id]).join("–")} 页`;

function slideFor(sectionNo, title, tags, notes, sectionLabel) {
  const name = SECTIONS[sectionNo];
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: `${sectionNo} ${name}` });
  const label = sectionLabel || `0${sectionNo} ${name}`;
  s.addText([{ text: "// ", options: { fontFace: MONO } }, { text: label }], { placeholder: "section" });
  const runs = [];
  [].concat(tags || []).forEach((key, i) => {
    const [text, color] = TAGS[key] || [key, P.muted];
    if (i) runs.push({ text: "   ·   ", options: { color: P.dim } });
    runs.push({ text, options: { color } });
  });
  if (runs.length) s.addText(runs, { placeholder: "tag" });
  s.addText(title, { placeholder: "title" });
  if (notes) s.addNotes(notes);
  return s;
}

function panel(slide, x, y, w, h, { border = P.border, width = 0.75, fill = P.panel, dash, name } = {}) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill },
    line: border ? { color: border, width, ...(dash ? { dashType: dash } : {}) } : { type: "none" },
    objectName: name || "panel" });
}

function source(slide, text, y = 6.62) {
  t(slide, text, { x: M, y, w: CW, h: 0.28, fontSize: 11, color: P.dim, objectName: "source" });
}

function arrow(slide, x, y, w, h, color = P.dim) {
  slide.addShape(pres.shapes.LINE, { x, y, w, h, line: { color, width: 1.5, endArrowType: "triangle" },
    objectName: "arrow" });
}

// Monospace lines: [text, colorKey, note?]. Notes are padded into a right column.
function codeRuns(lines, { pad = 0, size = 14 } = {}) {
  const runs = [];
  lines.forEach(([line, tone, note], i) => {
    const last = i === lines.length - 1;
    const base = { fontFace: MONO, fontSize: size, color: P[tone || "ink"] };
    if (note && pad) {
      runs.push({ text: line.padEnd(pad, " "), options: base });
      runs.push({ text: note, options: { fontFace: SANS, fontSize: 12, color: P.muted, breakLine: !last } });
    } else {
      runs.push({ text: line, options: { ...base, breakLine: !last } });
    }
  });
  return runs;
}

function code(slide, lines, x, y, w, h, opts = {}) {
  t(slide, codeRuns(lines, opts), { x, y, w, h, valign: "top", lineSpacingMultiple: opts.spacing || 1.1,
    objectName: opts.name || "code" });
}

function bullets(slide, items, x, y, w, h, { size = 18, color = P.ink, space = 8, marker } = {}) {
  const runs = items.map((item, i) => {
    const parts = Array.isArray(item) ? item : [{ text: item }];
    return parts.map((part, j) => ({
      text: part.text,
      options: {
        ...(j === 0 ? (marker ? {} : { bullet: { indent: 18 } }) : {}),
        fontSize: size, color, ...(part.options || {}),
        ...(j === parts.length - 1 && i < items.length - 1 ? { breakLine: true } : {}),
      },
    }));
  }).flat();
  t(slide, runs, { x, y, w, h, valign: "top", paraSpaceAfter: space, objectName: "bullets" });
}

function badge(slide, label, x, y, color, size = 0.46) {
  slide.addText(String(label), { shape: pres.shapes.OVAL, x, y, w: size, h: size, margin: 0, isTextBox: true,
    fill: { color }, line: { type: "none" }, color: P.bg, fontFace: SANS, fontSize: 15, bold: true,
    align: "center", valign: "middle", objectName: `badge ${label}` });
}

function table(slide, rows, opts) {
  slide.addTable(rows, { fontFace: SANS, color: P.ink, border: { type: "solid", pt: 0.75, color: P.border },
    fill: { color: P.bg }, margin: [0, 0.12, 0, 0.12], valign: "middle", ...opts });
}

const cell = (text, opts = {}) => ({ text, options: { valign: "middle", ...opts } });

function frames(slide, x0, y0) {
  [[0, 0, 3.3, 2.6, P.muted, 1, "X-Kernel 内核"], [0.35, 0.5, 2.6, 1.7, P.accent, 1.75, "Agent Task"],
    [0.7, 1.0, 1.9, 0.9, P.ink, 1, "进程"]].forEach(([dx, dy, w, h, color, width, label], i) => {
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x0 + dx, y: y0 + dy, w, h, rectRadius: 0.08,
      fill: { type: "none" }, line: { color, width }, objectName: `frame ${i + 1}` });
    t(slide, label, { x: x0 + dx + 0.15, y: y0 + dy + 0.08, w: w - 0.3, h: 0.3, fontSize: 12, color,
      bold: i === 1, objectName: `frame label ${i + 1}` });
  });
}

// ================================================================== ① 问题

pres.addSection({ title: "1 问题" });

// S1 cover
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "1 问题" });
  t(s, "$ x-agentos --report 2026-11", { x: 0.7, y: 0.7, w: 8, h: 0.4, fontFace: MONO, fontSize: 16,
    color: P.muted, objectName: "prompt" });
  s.addText([{ text: "X-AgentOS:", options: { breakLine: true } }, { text: "用 Rust 构建 AI 原生操作系统" }],
    { placeholder: "title" });
  s.addText("在 X-Kernel 上，把 Agent Task 做成内核的一等执行单元", { placeholder: "subtitle" });
  s.addText("罗德斌 · 2026-11", { placeholder: "meta" });
  frames(s, 9.4, 4.35);
  s.addNotes("不展开。开场不讲结论，直接进下一页的场景。");
}

// S2 hook: a concrete scene
{
  const s = slideFor(1, "先看一个场景：Agent 删错了，而且没有 git", "problem", [
    "开场不讲结论，先讲一个人人都遇到过、或者担心过的场景。",
    "念完右边最后一句，停两三秒，让听众自己回答。",
    "这是设想场景，不是事故报告；演示②会在 X-Kernel 上把同一条命令原样重放。",
    "过渡：答案是几乎帮不上。下一页说为什么。",
  ].join("\n"));
  const tw = 7.1;
  panel(s, M, TOP - 0.1, tw, 3.9, { name: "terminal" });
  t(s, "设想 · 你的开发机", { x: M + 0.25, y: TOP + 0.02, w: 6, h: 0.28, fontFace: MONO, fontSize: 11,
    color: P.muted, objectName: "terminal label" });
  code(s, [
    ["you   > 帮我把 build 产物清掉"],
    [""],
    ["agent $ pwd", "muted"],
    ["/home/you/project", "dim"],
    ["agent $ rm -rf -- *", "bad", "它以为自己在 build/ 里"],
    ["agent $ ls", "muted"],
    ["agent $ ", "muted", "什么都没有了"],
  ], M + 0.3, TOP + 0.5, tw - 0.5, 3.1, { pad: 26, size: 18, spacing: 1.3, name: "terminal code" });
  const px = M + tw + 0.35;
  const pw = R - px;
  const facts = [
    ["用的是你的权限", "rm 以你的 uid 运行，在系统看来，就是你自己删的"],
    ["没有 git，也没有快照", "rm 不经过回收站，文件系统里也没有可以退回的版本"],
  ];
  facts.forEach(([title, desc], i) => {
    const y = TOP - 0.1 + i * 1.3;
    panel(s, px, y, pw, 1.12, { name: `fact ${i + 1}` });
    t(s, title, { x: px + 0.3, y: y + 0.14, w: pw - 0.6, h: 0.38, fontSize: 18, bold: true, objectName: `fact title ${i + 1}` });
    t(s, desc, { x: px + 0.3, y: y + 0.54, w: pw - 0.6, h: 0.5, fontSize: 14, color: P.muted, valign: "top",
      objectName: `fact desc ${i + 1}` });
  });
  const qy = TOP - 0.1 + 2.6;
  panel(s, px, qy, pw, 1.2, { border: P.accent, width: 1.5, name: "question" });
  t(s, "这时候，操作系统能帮你什么？", { x: px + 0.3, y: qy, w: pw - 0.6, h: 1.2, fontSize: 22, bold: true,
    color: P.accent, valign: "middle", objectName: "question text" });
  t(s, "Agent 每天都在你的机器上读文件、跑命令、联网。出事的时候，系统里有没有一样东西知道“这是它干的”，并且能把它收回来？",
    { x: M, y: 5.95, w: CW, h: 0.7, fontSize: 16, color: P.muted, valign: "top", objectName: "takeaway" });
}

// S3 the OS cannot see the task
{
  const s = slideFor(1, "为什么帮不上：操作系统看不见“任务”", "problem", [
    "回答上一页的问题：几乎帮不上。因为在系统眼里只有进程和用户，没有“这个 Agent 正在做的这件事”。",
    "第 5 个问题加粗，它是后面创新段的伏笔。",
    "过渡：Linux 其实已经有不少隔离机制。先看它们能做到哪一步。",
  ].join("\n"));
  const chain = ["模型", "Shell / Python", "用户权限", "syscall", "一堆独立机制"];
  const bx = 0.9;
  const bw = 4.2;
  const bh = 0.62;
  const step = 0.92;
  chain.forEach((name, i) => {
    const y = TOP + 0.1 + i * step;
    const key = i === 2;
    panel(s, bx, y, bw, bh, { border: key ? P.accent : P.border, width: key ? 1.5 : 0.75, name: `chain ${i + 1}` });
    t(s, name, { x: bx, y, w: bw, h: bh, fontSize: 20, bold: key, color: key ? P.accent : P.ink,
      align: "center", valign: "middle", fontFace: i === 3 ? MONO : SANS, objectName: `chain label ${i + 1}` });
    if (i < chain.length - 1) arrow(s, bx + bw / 2, y + bh + 0.03, 0, step - bh - 0.06);
  });
  t(s, "Agent 直接继承用户的全部权限", { x: bx, y: TOP + 0.1 + 4 * step + bh + 0.15, w: bw, h: 0.35,
    fontSize: 14, color: P.muted, align: "center", objectName: "chain caption" });
  const qx = 6.3;
  t(s, "系统回答不了的五个问题", { x: qx, y: TOP + 0.05, w: 6, h: 0.4, fontSize: 16, color: P.muted,
    objectName: "questions heading" });
  const questions = ["这个 Agent 是谁，代表哪个用户？", "这个任务包含哪些进程？", "它凭什么能访问这个文件、这个地址？",
    "它用了多少资源？", "出了问题，怎么把给它的权限收回来？"];
  questions.forEach((q, i) => {
    const y = TOP + 0.6 + i * 0.82;
    const key = i === 4;
    panel(s, qx, y, 0.56, 0.56, { border: key ? P.accent : P.border, name: `q mark ${i + 1}` });
    t(s, "?", { x: qx, y, w: 0.56, h: 0.56, fontFace: MONO, fontSize: 20, bold: true,
      color: key ? P.accent : P.muted, align: "center", valign: "middle", objectName: `q mark text ${i + 1}` });
    t(s, q, { x: qx + 0.8, y, w: R - qx - 0.8, h: 0.56, fontSize: 20, bold: key, color: P.ink,
      valign: "middle", objectName: `question ${i + 1}` });
  });
}

// S4 Landlock baseline: what Linux already blocks
{
  const s = slideFor(1, "Linux 能不能拦住越界？我们先做了一组对照实验", "problem", [
    "这一页在做什么：先回答一个听众心里一定有的问题，“Linux 不是已经有沙箱了吗？”我们自己做了实验，答案是：能拦住，前提是用对方法。",
    "左列是很多 Agent 沙箱的做法：一个用户态监管进程，拿到系统调用后按路径字符串判断。三种绕过手法它都没拦住，而且是结构性的，修不完。",
    "右列是 Landlock：检查在内核里，认的是文件本身。三种都拦住了。",
    "所以“拦越界”不是我们要证明的贡献；先承认这一点，后面说的差异才站得住。seccomp 那一列是尽力而为的实现，不是稻草人；细节见附录 A7。",
    "过渡：既然拦得住，为什么还不够？因为 Agent 不是程序。",
  ].join("\n"));
  t(s, "做法：三种常见的绕过手法，分别交给两种 Linux 方案去拦", { x: M, y: TOP - 0.12, w: CW, h: 0.36,
    fontSize: 16, color: P.muted, objectName: "method" });
  const head = { bold: true, color: P.muted, fill: { color: P.panel }, fontSize: 16 };
  const sub = { fontSize: 13, color: P.dim, bold: false };
  const rows = [
    [cell("绕过手法", head),
      cell([{ text: "seccomp-notify 监管进程", options: { breakLine: true } },
        { text: "用户态，按路径字符串判断", options: sub }], head),
      cell([{ text: "Landlock（Linux 6.8）", options: { breakLine: true } },
        { text: "内核里，按文件本身判断", options: sub }], head)],
    ...[
      ["A", "换一个系统调用打开文件", "✗  逃逸，审计 0 条", "✓  拒绝"],
      ["B", "检查完之后偷换路径", "✗  46% / 48% 逃逸", "✓  26 万次，0 逃逸"],
      ["C", "让子进程脱离监管", "✗  误杀，或读到 secret", "✓  拦住"],
    ].map(([tag, attack, seccomp, landlock]) => [
      cell([{ text: `${tag}  `, options: { fontFace: MONO, color: P.muted } }, { text: attack }],
        { fontSize: 18, bold: true }),
      cell(seccomp, { fontSize: 18, color: P.bad }),
      cell(landlock, { fontSize: 18, color: P.ok }),
    ]),
  ];
  table(s, rows, { x: M, y: TOP + 0.38, w: CW, colW: [4.3, 3.9, 3.933], rowH: [0.78, 0.68, 0.68, 0.68] });
  t(s, [{ text: "结论：", options: { color: P.accent } },
    { text: "拦越界，Linux 自己就能做好，前提是检查放在内核里、认文件本身而不是认路径。" }],
  { x: M, y: 5.62, w: CW, h: 0.45, fontSize: 20, bold: true, objectName: "conclusion" });
  t(s, "所以“拦得住”不是我们要证明的东西。我们要做的，是 Landlock 做不到的那部分。",
    { x: M, y: 6.1, w: CW, h: 0.4, fontSize: 17, color: P.muted, objectName: "so what" });
  source(s, "出处：experiments/linux-enforcement-baseline/；A = openat2，B = 路径 TOCTOU 竞争，C = 孤儿进程。细节见附录 A7");
}

// S5 an agent is not a program: the thesis and the AI-native definition
{
  const s = slideFor(1, "Agent 不是程序：Linux 的安全机制是为程序设计的", "problem", [
    "全场的立论页。上一页承认 Landlock 拦得住；这一页说为什么拦得住还不够：它的前提是程序知道自己要什么、启动时自己给自己上锁。Agent 不满足这个前提。",
    "下面三样要求就是后面三段：第 1 条是撤销，第 2 条是暂存和人工确认，第 3 条是下一页的单一对象。",
    "最后一行是“AI 原生”的定义，标题里那个词在这里落地。念出来。",
    "过渡：先看第 3 条，在 Linux 上是什么状况。",
  ].join("\n"));
  mark("thesis");
  const head = { bold: true, color: P.muted, fill: { color: P.panel }, fontSize: 16 };
  const rows = [
    [cell("", head), cell("程序", head), cell("Agent", { ...head, color: P.accent })],
    ...[
      ["它要做什么", "开发者事先知道", "没人事先知道，模型临场决定"],
      ["权限从哪来", "程序自己的", "人委托给它的"],
      ["谁来划边界", "启动时自己锁上（Landlock）", "委托它的人，或上一级任务"],
      ["出了错", "是 bug，修好重新发布", "是常态，要当场收回、事后撤回"],
    ].map(([what, program, agent]) => [
      cell(what, { fontSize: 17, bold: true, color: P.muted }),
      cell(program, { fontSize: 17 }),
      cell(agent, { fontSize: 17, bold: true }),
    ]),
  ];
  table(s, rows, { x: M, y: TOP - 0.1, w: CW, colW: [2.2, 4.6, 5.333], rowH: 0.52 });
  t(s, "所以，操作系统要提供三样 Linux 没有的东西", { x: M, y: 4.72, w: CW, h: 0.34, fontSize: 14, color: P.muted,
    objectName: "needs heading" });
  const needs = [
    "授权由委托方持有，随时收回，连已经打开的一起",
    "修改先暂存，人看过再生效，生效后还能撤回",
    "身份、权限、资源、审计挂在同一个对象上",
  ];
  const gap = 0.3;
  const nw = (CW - gap * 2) / 3;
  needs.forEach((text, i) => {
    const x = M + i * (nw + gap);
    panel(s, x, 5.12, nw, 0.9, { name: `need ${i + 1}` });
    badge(s, i + 1, x + 0.22, 5.34, P.accent);
    t(s, text, { x: x + 0.85, y: 5.12, w: nw - 1.05, h: 0.9, fontSize: 15, valign: "middle", objectName: `need text ${i + 1}` });
  });
  t(s, [{ text: "AI 原生", options: { color: P.accent } },
    { text: "：操作系统的执行单元是 Agent 任务，而不是进程。" }],
  { x: M, y: 6.16, w: CW, h: 0.45, fontSize: 21, bold: true, objectName: "definition" });
}

// S6 the real gap
{
  const s = slideFor(1, "真正的差距：四种机制，四个对象，没有一个能整体收回", "problem",
    [
    "这是上一页第 3 条要求在 Linux 上的现状：四样机制各管一摊，没有一个能整体收回的对象。回到开场：误删之后要“收回来”，就需要这个对象。",
    "过渡：要把四样收进一个对象，先回答在哪个内核上做。",
  ].join("\n"));
  mark("gap");
  t(s, "Linux：四种机制，四个对象", { x: M, y: TOP, w: 6, h: 0.35, fontSize: 15, color: P.muted,
    objectName: "left heading" });
  const pieces = [
    ["Landlock", "文件，只能自我收窄", 0.6, 2.5], ["cgroup", "额度，另一套生命周期", 3.6, 2.85],
    ["IMA", "按哈希执行，但是全局策略", 0.85, 4.35], ["netns + nftables", "按地址联网", 3.85, 4.7],
  ];
  pieces.forEach(([name, desc, x, y], i) => {
    panel(s, x, y, 2.75, 1.3, { name: `piece ${i + 1}` });
    t(s, name, { x: x + 0.22, y: y + 0.18, w: 2.4, h: 0.4, fontSize: 18, bold: true, objectName: `piece name ${i + 1}` });
    t(s, desc, { x: x + 0.22, y: y + 0.62, w: 2.4, h: 0.55, fontSize: 14, color: P.muted, valign: "top",
      objectName: `piece desc ${i + 1}` });
  });
  arrow(s, 6.85, 4.0, 0.6, 0, P.muted);
  const px = 7.75;
  const pw = R - px;
  t(s, "X-AgentOS：一个对象", { x: px, y: TOP, w: pw, h: 0.35, fontSize: 15, color: P.muted,
    objectName: "right heading" });
  panel(s, px, 2.45, pw, 3.95, { border: P.accent, width: 1.5, name: "agent task" });
  t(s, "Agent Task", { x: px + 0.35, y: 2.7, w: pw - 0.7, h: 0.5, fontSize: 26, bold: true, color: P.accent,
    objectName: "agent task title" });
  [["文件", "fs.read / fs.write"], ["额度", "spawn / mem"], ["执行", "fs.exec sha256:…"], ["联网", "net.connect"]]
    .forEach(([what, grant], i) => {
      const y = 3.35 + i * 0.55;
      t(s, [{ text: what + "  ", options: { bold: true, color: P.ink } },
        { text: grant, options: { fontFace: MONO, color: P.muted } }],
      { x: px + 0.35, y, w: pw - 0.7, h: 0.45, fontSize: 16, valign: "middle", objectName: `grant ${i + 1}` });
    });
  t(s, "一次 revoke，四项全部失效", { x: px + 0.35, y: 5.65, w: pw - 0.7, h: 0.5, fontSize: 18, bold: true,
    objectName: "revoke line" });
}

// ================================================================== ② 设计

pres.addSection({ title: "2 设计" });

// S7 why X-Kernel
{
  const s = slideFor(2, "为什么在 X-Kernel 上做", "engineering",
    "这一页回答“为什么不直接改 Linux”：在 Linux 上加一个跨子系统的一等对象，上游接受不了，自己维护分支成本太高；X-Kernel 是组件化的，可以只动该动的几个 crate，第 15 页有数据。\n过渡：选定 X-Kernel 之后，整体怎么分层。");
  t(s, "200", { x: M, y: TOP, w: 4.6, h: 1.2, fontSize: 72, bold: true, color: P.accent, valign: "bottom",
    objectName: "crate count" });
  t(s, "个内核 crate，约 70 万行 Rust", { x: M, y: TOP + 1.25, w: 4.6, h: 0.4, fontSize: 18, color: P.muted,
    objectName: "crate caption" });
  bullets(s, [
    "Rust 编写的多架构宏内核：AArch64、x86_64、RISC-V 64、LoongArch64",
    "Linux ABI：bash、git、Pi 这些现有程序不用改",
  ], M, TOP + 2.0, 4.7, 2.4, { size: 18, space: 12 });
  const rx = 5.75;
  const rw = R - rx;
  const cols = [rx + 0.3, rx + 4.2, rx + 5.65];
  [["路线", cols[0]], ["跑现有程序", cols[1]], ["统一任务对象", cols[2]]].forEach(([h, x], i) => {
    t(s, h, { x, y: TOP, w: 1.6, h: 0.35, fontSize: 13, color: P.muted, objectName: `route head ${i + 1}` });
  });
  const routes = [
    ["Linux + eBPF / LSM", "ContractWarden、ActPlane、Sandlock", ["✓", P.ok], ["✗ 分散", P.bad]],
    ["能力微内核", "Agate（华为，SOSP'26 workshop）", ["✗ 需重写", P.bad], ["✓", P.ok]],
    ["Linux ABI 的 Rust 宏内核", "X-AgentOS", ["✓", P.ok], ["✓", P.ok]],
  ];
  routes.forEach(([name, who, run, obj], i) => {
    const y = TOP + 0.45 + i * 1.4;
    const ours = i === 2;
    panel(s, rx, y, rw, 1.22, { border: ours ? P.accent : P.border, width: ours ? 1.5 : 0.75, name: `route ${i + 1}` });
    t(s, name, { x: cols[0], y: y + 0.18, w: 3.8, h: 0.45, fontSize: 18, bold: true, objectName: `route name ${i + 1}` });
    t(s, who, { x: cols[0], y: y + 0.66, w: 3.8, h: 0.38, fontSize: 13, color: P.muted, objectName: `route who ${i + 1}` });
    t(s, run[0], { x: cols[1], y, w: 1.4, h: 1.22, fontSize: run[0].length > 2 ? 14 : 22, bold: true,
      color: run[1], valign: "middle", objectName: `route run ${i + 1}` });
    t(s, obj[0], { x: cols[2], y, w: 1.3, h: 1.22, fontSize: obj[0].length > 2 ? 14 : 22, bold: true,
      color: obj[1], valign: "middle", objectName: `route obj ${i + 1}` });
  });
  source(s, "出处：x-kernel/README.md；crate 数按 Cargo.toml 统计，排除 vendor、uapps、xtask、fuzz、tools 和测试 crate");
}

// S8 architecture
{
  const s = slideFor(2, "总体架构：智能在用户态，边界在内核", "design",
    "强调“Worker 出生就在任务里，而且关掉了控制 fd”；agent 即使拿到 shell，也拿不到超出任务的权限。\n过渡：中间那一层的 Agent Task，具体长什么样。");
  const layers = [
    ["Pi Agent", "宿主机 · 任意模型", true, "Pi SDK → xagent-pi 适配器 · JSON-RPC over TCP"],
    ["Agent Broker", "guest 用户态 · 每个会话一个 Agent Task + 私有 mount ns + 一个 Transaction", true, "agent_ctl(cmd, attr, size)"],
    ["Agent Task", "内核对象 · 身份 · 能力 · 额度 · namespace · 撤销 · 审计", true, ""],
    ["X-Kernel 子系统", "VFS · 网络 · 内存 · 进程", true, ""],
    ["Compositor", "Niri 工作区，人工确认与接管", false, ""],
  ];
  const lw = 8.55;
  const lh = 0.72;
  const step = 0.98;
  layers.forEach(([name, desc, done, link], i) => {
    const y = TOP + i * step;
    const key = i === 2;
    panel(s, M, y, lw, lh, { border: key ? P.accent : P.border, width: key ? 1.5 : 0.75,
      dash: done ? undefined : "dash", fill: done ? P.panel : P.bg, name: `layer ${i + 1}` });
    t(s, name, { x: M + 0.25, y, w: 2.3, h: lh, fontSize: 18, bold: true, color: key ? P.accent : (done ? P.ink : P.muted),
      valign: "middle", objectName: `layer name ${i + 1}` });
    t(s, desc, { x: M + 2.55, y, w: lw - 3.85, h: lh, fontSize: 13, color: P.muted, valign: "middle",
      objectName: `layer desc ${i + 1}` });
    t(s, done ? "✓ 已实现" : "○ 规划", { x: M + lw - 1.25, y, w: 1.05, h: lh, fontSize: 13, bold: true,
      color: done ? P.ok : P.dim, align: "right", valign: "middle", objectName: `layer status ${i + 1}` });
    if (i < layers.length - 2) {
      arrow(s, M + 0.55, y + lh + 0.02, 0, step - lh - 0.04);
      if (link) {
        t(s, link, { x: M + 0.8, y: y + lh, w: 7, h: step - lh, fontFace: MONO, fontSize: 11, color: P.muted,
          valign: "middle", objectName: `link ${i + 1}` });
      }
    }
  });
  const nx = M + lw + 0.35;
  panel(s, nx, TOP, R - nx, 3.7, { name: "note" });
  t(s, [
    { text: "LLM 不进内核", options: { bold: true, fontSize: 20, color: P.ink, breakLine: true } },
    { text: " ", options: { fontSize: 8, breakLine: true } },
    { text: "模型负责规划，Broker 负责校验意图，内核负责让边界真正生效。", options: { fontSize: 16, color: P.muted, breakLine: true } },
    { text: " ", options: { fontSize: 8, breakLine: true } },
    { text: "Worker 出生就在任务里，并且关掉了控制 fd：拿到 shell 也拿不到任务之外的权限。", options: { fontSize: 16, color: P.muted } },
  ], { x: nx + 0.3, y: TOP + 0.3, w: R - nx - 0.6, h: 3.2, valign: "top", objectName: "note text" });
}

// S9 Agent Task object and enforcement points
{
  const s = slideFor(2, "Agent Task：一个内核对象，八个执行点", "design",
    "只讲最后一行：撤销的检查先于一切授权，而且顺着祖先链。\n过渡：检查放在最前面，管得住撤销之后的新请求。那撤销之前已经拿到手的呢？");
  mark("task");
  t(s, "spec 文法", { x: M, y: TOP, w: 4.6, h: 0.32, fontSize: 13, color: P.muted, objectName: "spec label" });
  panel(s, M, TOP + 0.38, 4.6, 2.9, { name: "spec panel" });
  code(s, [["fs.read     /work/src"], ["fs.write    /work"], ["fs.exec     sha256:0f3a…"],
    ["net.connect 10.0.0.5:443"], ["spawn       4"], ["mem         67108864"]],
  M + 0.3, TOP + 0.62, 4.1, 2.5, { size: 16, spacing: 1.2 });
  t(s, "派生时，不被父任务覆盖的条目直接丢弃；额度钳制到父任务的值", { x: M, y: TOP + 3.45, w: 4.6, h: 0.8,
    fontSize: 14, color: P.muted, valign: "top", objectName: "derive note" });
  const head = { bold: true, color: P.muted, fill: { color: P.panel }, fontSize: 14 };
  const points = [
    ["derive", "收窄代数", "EACCES"], ["fork", "子树进程数", "EAGAIN"], ["exec", "镜像 sha256", "EACCES"],
    ["open", "解析后的 inode；不经 open 的删、建、改名、改属性查父目录和名字，改名不扩权", "EACCES"],
    ["connect", "字面对端地址", "EACCES"],
    ["setns", "创建时的 ns bundle", "EACCES"], ["mmap", "子树映射字节", "ENOMEM"],
  ];
  const rows = [[cell("执行点", head), cell("判据", head), cell("失败", head)],
    ...points.map(([point, rule, err]) => [cell(point, { fontFace: MONO, fontSize: 15 }), cell(rule, { fontSize: 15 }),
      cell(err, { fontFace: MONO, fontSize: 14, color: P.muted })]),
    [cell("全部（内存额度除外）", { fontSize: 15, bold: true, color: P.accent, fill: { color: P.panel } }),
      cell("祖先链是否已撤销", { fontSize: 15, bold: true, color: P.accent, fill: { color: P.panel } }),
      cell("EACCES", { fontFace: MONO, fontSize: 14, color: P.accent, fill: { color: P.panel } })]];
  table(s, rows, { x: 5.55, y: TOP, w: R - 5.55, colW: [2.6, 3.33, 1.25],
    rowH: [0.48, 0.48, 0.48, 0.48, 0.82, 0.48, 0.48, 0.48, 0.48] });
}

// ================================================================== ③ 创新

pres.addSection({ title: "3 创新" });

// S10 the problem of held authority
{
  const s = slideFor(3, "撤销之后，已经拿到手的权限还在吗？", "original", [
    "这不是 X-Kernel 独有的问题，是“获取时检查”这种设计的通病；Landlock 也一样。",
    "先例要主动提：BSD revoke(2) 只管终端设备，2006–07 年 Linux 有 revoke 补丁没进主线，SELinux 在策略重载时会重新验证。",
    "同行工作里，PORTICO / Lingering Authority 在工具接口层做撤销，Authz Revocation 在跨服务协议层做撤销。我们是内核里、作用于已持有对象的那一层。",
    "过渡：有没有收回，要用数据说话。",
  ].join("\n"));
  mark("revoke");
  const ly = 3.2;
  s.addShape(pres.shapes.LINE, { x: 1.0, y: ly, w: 11.3, h: 0, line: { color: P.border, width: 2 },
    objectName: "timeline" });
  const events = [
    [2.6, "t0", "open(\"/tmp/rr\") → fd 3", P.ok, "执行点检查 → 允许"],
    [6.45, "t1", "revoke(task)", P.accent, "任务状态 = revoked"],
    [10.7, "t2", "read(fd 3) ?", P.bad, "不经过执行点 → 修复前：照样读到"],
  ];
  events.forEach(([x, when, call, color, what], i) => {
    s.addShape(pres.shapes.OVAL, { x: x - 0.16, y: ly - 0.16, w: 0.32, h: 0.32, fill: { color },
      line: { type: "none" }, objectName: `node ${i + 1}` });
    const cx = Math.min(Math.max(x - 2.0, M), R - 4.0);
    t(s, [{ text: when + "  ", options: { color: P.muted } }, { text: call, options: { color: P.ink } }],
      { x: cx, y: ly - 0.95, w: 4.0, h: 0.45, fontFace: MONO, fontSize: 16, align: "center", objectName: `call ${i + 1}` });
    t(s, what, { x: cx, y: ly + 0.35, w: 4.0, h: 0.75, fontSize: 16, color, valign: "top", align: "center",
      objectName: `what ${i + 1}` });
  });
  t(s, "六类“已持有的权限”", { x: M, y: 4.65, w: 6, h: 0.35, fontSize: 15, color: P.muted, objectName: "held heading" });
  const held = ["fd 读", "fd 写", "dup 的副本", "继承给子进程的 fd", "已连接 socket", "共享可写映射"];
  const hw = (CW - 5 * 0.15) / 6;
  held.forEach((name, i) => {
    const x = M + i * (hw + 0.15);
    panel(s, x, 5.1, hw, 0.7, { name: `held ${i + 1}` });
    t(s, name, { x, y: 5.1, w: hw, h: 0.7, fontSize: 15, align: "center", valign: "middle", objectName: `held text ${i + 1}` });
  });
  t(s, "所有执行点都在“获取时”检查，所以撤销前拿到的东西，撤销后照样能用", { x: M, y: 6.05, w: CW, h: 0.45,
    fontSize: 17, color: P.muted, objectName: "takeaway" });
}

// S11 measured
{
  const s = slideFor(3, "实测：撤销后的残留，从 6 降到 0", "original", [
    "分母差 1：X-Kernel 撤销后 fork 被拒，所以“撤销后再 fork 的子进程”那一项不适用。",
    "Landlock 漏拦的两项：撤销前 fork 的子进程，撤销后还能新 open。",
    "完整的 14 项探针表放在附录 A2；连跑 3 次结果一致。",
    "过渡：数字讲完，讲怎么做到的。",
  ].join("\n"));
  s.addChart(pres.charts.BAR, [{ name: "撤销后残留",
    labels: ["修复前", "fd 带授权", "共享映射", "祖先链 + fcntl", "Linux Landlock"], values: [6, 1, 0, 0, 8] }], {
    x: M, y: TOP - 0.1, w: 7.7, h: 4.7, barDir: "col", barGapWidthPct: 70,
    chartColors: [P.dim, P.dim, P.dim, P.dim, P.bad],
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 18, dataLabelColor: P.ink,
    dataLabelFontFace: "+mn-lt", dataLabelFontBold: true,
    catAxisLabelFontFace: "+mn-lt", catAxisLabelFontSize: 14, catAxisLabelColor: P.muted,
    catAxisLineColor: P.border, valAxisHidden: true, valAxisMaxVal: 9, valAxisMinVal: 0,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false,
    plotArea: { fill: { color: P.bg } }, objectName: "residual chart",
  });
  mark("residual");
  const rx = 8.85;
  const rw = R - rx;
  [["已持有的权限残留（H1–H8）", "0 / 7", "8 / 8", TOP], ["新获取漏拦（N1–N6）", "0 / 6", "2 / 6", TOP + 2.25]]
    .forEach(([label, ours, theirs, y], i) => {
      t(s, label, { x: rx, y, w: rw, h: 0.4, fontSize: 15, color: P.muted, objectName: `metric ${i + 1}` });
      [["X-Kernel", ours, P.ok], ["Landlock", theirs, P.bad]].forEach(([who, value, color], j) => {
        const x = rx + j * (rw / 2);
        t(s, value, { x, y: y + 0.45, w: rw / 2, h: 0.9, fontSize: 40, bold: true, color, valign: "middle",
          objectName: `metric ${i + 1} ${who}` });
        t(s, who, { x, y: y + 1.35, w: rw / 2, h: 0.32, fontSize: 13, color: P.muted, objectName: `metric ${i + 1} ${who} label` });
      });
    });
  source(s, "出处：experiments/revocation-residual/logs/{xkernel,landlock}.log；同一个静态 musl 探针");
}

// S12 how
{
  const s = slideFor(3, "怎么做到的：授权跟着对象走", "original", [
    "绕过路径逐条看过（附录 A3）：pidfd_getfd、sendfile/splice、/proc/self/fd/N，都走同一个检查点。",
    "没覆盖的要主动说：阻塞中的 read、accept 得到的连接、epoll 就绪事件。",
    "dup、继承的副本共享同一个描述，一起失效；SCM_RIGHTS 按构造同理，未实测。",
    "过渡：撤销只是一个例子。背后是一个更一般的原则。",
  ].join("\n"));
  mark("how");
  const cols = [
    ["描述符带授权", ["open / connect 成功时，在打开文件描述上记下授予它的任务",
      "Files::get_file 是所有 fd 系统调用的必经点，在这里检查",
      "dup、继承的副本共享同一个描述，一起失效"]],
    ["共享映射", ["建共享映射时登记；撤销时清掉所有地址空间的页表项",
      "再次缺页时重新检查授权，已撤销就 SIGBUS", "私有映射（包括 exec 镜像）有意不处理"]],
    ["祖先链", ["所有检查改成 is_withdrawn_in_chain()",
      "父任务撤销，子任务一起失效"]],
  ];
  const gap = 0.3;
  const cw = (CW - 2 * gap) / 3;
  cols.forEach(([name, items], i) => {
    const x = M + i * (cw + gap);
    panel(s, x, TOP, cw, 3.75, { name: `mechanism ${i + 1}` });
    t(s, name, { x: x + 0.3, y: TOP + 0.25, w: cw - 0.6, h: 0.5, fontSize: 20, bold: true, color: P.accent,
      objectName: `mechanism name ${i + 1}` });
    bullets(s, items, x + 0.3, TOP + 0.95, cw - 0.6, 2.7, { size: 15, space: 10 });
  });
  panel(s, M, 5.95, CW, 0.62, { border: null, fill: P.panel, name: "overhead bar" });
  t(s, [{ text: "开销  ", options: { bold: true, color: P.muted } },
    { text: "pread 热路径 +32 ns（+2.7%），在启动间抖动 40–60 ns 之内；每一次被拒的使用都写进审计环" }],
  { x: M + 0.3, y: 5.95, w: CW - 0.6, h: 0.62, fontSize: 16, valign: "middle", objectName: "overhead" });
}

// S13 staging: the third outcome
{
  const s = slideFor(3, "第三种结果：不放行，也不拒绝，先暂存", "loop", [
    "这一页讲第 2 条要求。Landlock 把边界划得再细，每个操作最后也只有放行或拒绝两种结果：放行了删不回来，拒绝了 Agent 干不了活。",
    "我们在工作区内多了一种结果：修改进任务私有的暂存区，内核生成清单，人看过再提交；提交之后到会话结束前还能回滚。",
    "边界要主动说：撤回窗口到会话 End 为止，快照在内存里；期间工作区被别人改过时回滚返回 EBUSY；工作区外的修改直接拒绝，规则和 Landlock 相同。",
    "同行：NaSh、Cordon 也做暂存，但在用户态 runtime 里；这里挂在内核任务对象上，Agent 手里没有提交的句柄。",
    "过渡：撤销和暂存都要求内核能认清“对象”。内核到底凭什么认？",
  ].join("\n"));
  mark("staging");
  const lw = 5.3;
  panel(s, M, TOP - 0.1, lw, 4.45, { name: "linux panel" });
  t(s, "Linux + Landlock：只有两种结果", { x: M + 0.3, y: TOP + 0.08, w: lw - 0.6, h: 0.4, fontSize: 18, bold: true,
    color: P.muted, objectName: "linux heading" });
  t(s, "Agent 的一次删除", { x: M + 0.3, y: TOP + 0.72, w: lw - 0.6, h: 0.32, fontSize: 14, color: P.muted,
    objectName: "linux event" });
  [["放行", "直接落盘，删了就收不回"], ["拒绝", "Agent 的活干不成"]].forEach(([verdict, outcome], i) => {
    const y = TOP + 1.2 + i * 1.05;
    panel(s, M + 0.3, y, 1.3, 0.62, { name: `verdict ${i + 1}` });
    t(s, verdict, { x: M + 0.3, y, w: 1.3, h: 0.62, fontSize: 18, bold: true, align: "center", valign: "middle",
      objectName: `verdict text ${i + 1}` });
    arrow(s, M + 1.7, y + 0.31, 0.45, 0, P.muted);
    t(s, outcome, { x: M + 2.25, y, w: lw - 2.5, h: 0.62, fontSize: 16, color: P.bad, valign: "middle",
      objectName: `outcome ${i + 1}` });
  });
  t(s, "边界可以划得很细，但每个操作最后只能二选一", { x: M + 0.3, y: TOP + 3.45, w: lw - 0.6, h: 0.7, fontSize: 14,
    color: P.muted, valign: "top", objectName: "linux caption" });
  const rx = M + lw + 0.35;
  const rw = R - rx;
  panel(s, rx, TOP - 0.1, rw, 4.45, { border: P.accent, width: 1.5, name: "xagentos panel" });
  t(s, "X-AgentOS：工作区内多一种结果", { x: rx + 0.3, y: TOP + 0.08, w: rw - 0.6, h: 0.4, fontSize: 18, bold: true,
    color: P.accent, objectName: "xagentos heading" });
  [
    "写入、删除、改名，都落进任务私有的暂存区",
    "Seal：内核生成清单，逐项列出路径、SHA-256 和权限位",
    "人看清单：Commit 生效，或 Abort 丢弃",
    "Commit 之后到会话结束前，还能 Rollback",
  ].forEach((text, i) => {
    const y = TOP + 0.72 + i * 0.74;
    badge(s, i + 1, rx + 0.3, y + 0.06, i === 3 ? P.ok : P.muted, 0.42);
    t(s, text, { x: rx + 0.95, y, w: rw - 1.25, h: 0.56, fontSize: 16, valign: "middle", objectName: `step ${i + 1}` });
  });
  t(s, "工作区外：直接拒绝，规则和 Landlock 相同", { x: rx + 0.3, y: TOP + 3.75, w: rw - 0.6, h: 0.38, fontSize: 14,
    color: P.muted, objectName: "outside note" });
  source(s, "同类做法：NaSh、Cordon 在用户态 runtime 里暂存；这里挂在内核任务对象上，Agent 手里没有提交的句柄");
}

// S14 only verifiable quantities
{
  const s = slideFor(3, "内核只裁决它能亲自核实的量", "original",
    "和 IntentOS 那种“让 LLM 编排内核”的路线正好相反：意图属于 runtime，契约属于内核。\n过渡：这些规则都要从用户态交给内核，接口只有一个。");
  mark("verifiable");
  const cx = [M, 4.35, 8.9];
  ["名字（不进内核）", "内核核实的量", "为什么"].forEach((h, i) => {
    t(s, h, { x: cx[i], y: TOP - 0.05, w: 3.6, h: 0.32, fontSize: 13, color: P.muted, objectName: `head ${i + 1}` });
  });
  const rows = [
    ["路径 /work/a", "(superblock, inode)", "", "改名不会挪走权限"],
    ["程序名 cargo", "镜像 sha256", "内核自己算，IMAGE_ID 命令返回", "用户态自己算就有两套实现，不一致处就是绕过"],
    ["域名 api.internal", "字面地址 10.0.0.5:443", "域名在解析阶段返回 EINVAL", "否则 DNS 进了可信计算基"],
    ["计数器 live += 1", "用量每次从活进程现算", "", "删掉计数器，就删掉一类“忘了归还”的 bug"],
  ];
  rows.forEach(([name, real, detail, why], i) => {
    const y = TOP + 0.35 + i * 0.98;
    s.addShape(pres.shapes.LINE, { x: M, y, w: CW, h: 0, line: { color: P.border, width: 0.75 }, objectName: `rule ${i + 1}` });
    t(s, name, { x: cx[0], y: y + 0.12, w: 3.3, h: 0.8, fontSize: 18, color: P.dim, strike: "sngStrike",
      valign: "middle", objectName: `name ${i + 1}` });
    t(s, "→", { x: cx[1] - 0.55, y: y + 0.12, w: 0.4, h: 0.8, fontSize: 18, color: P.dim, valign: "middle",
      objectName: `arrow ${i + 1}` });
    t(s, detail ? [{ text: real, options: { bold: true, fontSize: 20, breakLine: true } },
      { text: detail, options: { fontSize: 13, color: P.muted } }] : real,
    { x: cx[1], y: y + 0.12, w: 4.4, h: 0.8, fontSize: 20, bold: true, valign: "middle", objectName: `real ${i + 1}` });
    t(s, why, { x: cx[2], y: y + 0.12, w: R - cx[2], h: 0.8, fontSize: 15, color: P.muted, valign: "middle",
      objectName: `why ${i + 1}` });
  });
  t(s, [{ text: "名字会变，所以名字不进内核。", options: { color: P.ink } },
    { text: "意图属于 runtime，契约属于内核。", options: { color: P.accent } }],
  { x: M, y: 6.4, w: CW, h: 0.4, fontSize: 18, bold: true, objectName: "takeaway" });
}

// S15 agent_ctl
{
  const s = slideFor(3, "一个系统调用：agent_ctl", "engineering", [
    "左边是前面那四种机制各自的用户态接口：系统调用、伪文件系统、策略文件、netlink，各有各的生命周期。",
    "右边一个调用、12 个命令；任务和事务都是 fd，撤销就是一条 REVOKE。",
    "为什么不用 ioctl 或伪文件系统：同行里 Agate 用能力调用，eBPF 方案靠 LSM 钩子，没有可以直接照搬的；bpf(2) 是 Linux 上“一个调用、多个命令、可扩展参数”的成熟先例。",
    "过渡：做这些，改了内核多少地方？要从 X-Kernel 的结构说起。",
  ].join("\n"));
  const ph = 4.55;
  const lw = 5.75;
  const rx = M + lw + 0.35;
  const rw = R - rx;
  // Linux: one interface per mechanism
  panel(s, M, TOP, lw, ph, { name: "linux panel" });
  t(s, "Linux：四种机制，四套接口", { x: M + 0.3, y: TOP + 0.2, w: lw - 0.6, h: 0.4, fontSize: 18, bold: true,
    color: P.muted, objectName: "linux heading" });
  [
    ["Landlock", "3 个专用系统调用", "landlock_create_ruleset · add_rule · restrict_self"],
    ["cgroup v2", "伪文件系统", "mkdir · 写 pids.max / memory.max"],
    ["IMA", "全局策略文件", "写 /sys/kernel/security/ima/policy"],
    ["netns + nftables", "namespace + netlink", "unshare(CLONE_NEWNET) · nft 规则"],
  ].forEach(([name, kind, iface], i) => {
    const y = TOP + 0.75 + i * 0.8;
    t(s, [{ text: name + "  ", options: { bold: true, color: P.ink } }, { text: kind, options: { color: P.muted } }],
      { x: M + 0.3, y, w: lw - 0.6, h: 0.34, fontSize: 15, objectName: `linux name ${i + 1}` });
    t(s, iface, { x: M + 0.3, y: y + 0.36, w: lw - 0.6, h: 0.3, fontFace: MONO, fontSize: 12, color: P.dim,
      objectName: `linux iface ${i + 1}` });
  });
  t(s, "收回 = 分别去四个地方拆", { x: M + 0.3, y: TOP + ph - 0.55, w: lw - 0.6, h: 0.36, fontSize: 15,
    bold: true, color: P.bad, objectName: "linux revoke" });
  // X-AgentOS: one call
  panel(s, rx, TOP, rw, ph, { border: P.accent, width: 1.5, name: "xagentos panel" });
  t(s, "X-AgentOS：一个系统调用", { x: rx + 0.3, y: TOP + 0.2, w: rw - 0.6, h: 0.4, fontSize: 18, bold: true,
    color: P.accent, objectName: "xagentos heading" });
  code(s, [["long agent_ctl(u32 cmd,"], ["               const u64 *attr, size_t size);"]],
    rx + 0.3, TOP + 0.75, rw - 0.6, 0.6, { size: 14, name: "signature" });
  bullets(s, [
    "cmd 放在寄存器里，seccomp 仍能按命令过滤",
    "attr 是可扩展结构体（同 clone3 / openat2）：缺的字段按 0，多出的必须为 0，否则 E2BIG",
    "任务和事务的句柄都是 fd，随 fork 继承，close 即释放",
  ], rx + 0.3, TOP + 1.5, rw - 0.6, 1.75, { size: 14, space: 6 });
  t(s, [
    { text: "任务  ", options: { fontFace: SANS, bold: true, color: P.muted } },
    { text: "CREATE ENTER STATUS IMAGE_ID FORK", options: { breakLine: true } },
    { text: "      SELF AUDIT REVOKE END", options: { breakLine: true } },
    { text: "事务  ", options: { fontFace: SANS, bold: true, color: P.muted } },
    { text: "TXN_CREATE TXN_CTL TXN_READ" },
  ], { x: rx + 0.3, y: TOP + 3.25, w: rw - 0.6, h: 0.85, fontFace: MONO, fontSize: 12, color: P.ink,
    lineSpacingMultiple: 1.15, valign: "top", objectName: "commands" });
  t(s, [{ text: "收回 = 一条 ", options: {} }, { text: "REVOKE", options: { fontFace: MONO } }],
    { x: rx + 0.3, y: TOP + ph - 0.55, w: rw - 0.6, h: 0.36, fontSize: 15, bold: true, color: P.ok,
      objectName: "xagentos revoke" });
}

// ================================================================== ④ Rust 组件化

pres.addSection({ title: "4 Rust 组件化" });

// S16 crates
{
  const s = slideFor(4, "X-Kernel 的组件化：200 个 crate，按子系统分层", "industry",
    "组件化是 X-Kernel 本来的设计（受 ArceOS / StarryOS 启发），不是我们的贡献；我们的贡献是证明“在这种结构上加一个跨子系统的语义，代价有多小”，见下一页。");
  const rows = [
    [["posix/", "fs · mm · net · process · ipc · bpf", "Linux ABI 层"]],
    [["core/", "ksyscall · kseccomp · kbpf · kruntime"]],
    [["process/", "kprocess · kexec · kns · kcgroup · kcred · kresources"]],
    [["fs/", [["kvfs · "], ["overlay", "accent"], [" · "], ["transaction", "accent"], [" · quota"]]], ["mm/", "filemap · pagecache · page_table"]],
    [["net/", "knet"], ["drivers/ · platforms/", "4 种架构"]],
    [["util/kiface/crates/", "task-api · mm-api · time-api …", "接口 crate"]],
  ];
  const rh = 0.66;
  rows.forEach((blocks, r) => {
    const y = TOP + r * (rh + 0.12);
    const bw = blocks.length === 1 ? CW : (CW - 0.2) / 2;
    blocks.forEach(([dir, crates, note], b) => {
      const x = M + b * (bw + 0.2);
      panel(s, x, y, bw, rh, { name: `layer ${r + 1}.${b + 1}` });
      const runs = [{ text: dir.padEnd(b === 0 && blocks.length === 1 ? 22 : 0, " ") + "  ", options: { color: P.muted } }];
      (Array.isArray(crates) ? crates : [[crates]]).forEach(([piece, tone]) => {
        runs.push({ text: piece, options: { color: P[tone || "ink"], bold: tone === "accent" } });
      });
      t(s, runs, { x: x + 0.3, y, w: bw - 0.6, h: rh, fontFace: MONO, fontSize: 15, valign: "middle",
        objectName: `layer text ${r + 1}.${b + 1}` });
      if (note) {
        t(s, note, { x: x + bw - 2.3, y, w: 2.0, h: rh, fontSize: 13, color: P.muted, align: "right",
          valign: "middle", objectName: `layer note ${r + 1}` });
      }
    });
  });
  t(s, [{ text: "橙色", options: { color: P.accent, bold: true } }, { text: " = 为 Agent Task 新增的 crate" }],
    { x: M, y: 6.62, w: 6, h: 0.28, fontSize: 12, color: P.muted, objectName: "legend" });
}

// S17 diff size
{
  const s = slideFor(4, "加一个跨子系统的内核语义，核心子系统只动了几行", "engineering",
    "合计 52 个文件，+5998 / −36 行（不含 uapps 和顶层文档，含各 crate 的单元测试和文档）。这页是“Rust 组件化”的硬证据。数字按 2026-11-24 的工作区重新统计，含未提交的修改和删除、改名检查。\n右下角那个例子要讲：补一整类检查，具体文件系统一行没改，这就是钩子放在 VFS 层、策略反向注入的回报。\n过渡：改动小是结构的功劳；改得对，要靠类型。");
  mark("diff");
  const data = [
    ["process/kprocess", 2522, true], ["core/ksyscall", 1237, true], ["fs/overlay（新）", 926, true],
    ["fs/transaction（新）", 679, true], ["fs/kvfs", 532, false], ["process/kns", 16, false],
    ["process/kresources", 12, false], ["posix/net + net/knet", 12, false], ["posix/mm", 10, false],
    ["mm/filemap", 7, false], ["process/kexec", 5, false], ["posix/fs", 3, false],
  ];
  s.addChart(pres.charts.BAR, [{ name: "新增行", labels: data.map((d) => d[0]), values: data.map((d) => d[1]) }], {
    x: M, y: TOP - 0.15, w: 8.3, h: 4.85, barDir: "bar", barGapWidthPct: 45, catAxisOrientation: "maxMin",
    chartColors: data.map((d) => (d[2] ? P.accent : P.dim)), valAxisLogScaleBase: 10, valAxisMinVal: 1,
    valAxisMaxVal: 10000, valAxisHidden: true,
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 13, dataLabelColor: P.ink,
    dataLabelFontFace: "+mn-lt", catAxisLabelFontFace: "+mn-lt", catAxisLabelFontSize: 13,
    catAxisLabelColor: P.muted, catAxisLineColor: P.border, valGridLine: { style: "none" },
    catGridLine: { style: "none" }, showLegend: false, plotArea: { fill: { color: P.bg } },
    objectName: "diff chart",
  });
  const rx = 9.25;
  const rw = R - rx;
  [["52 个文件", "+5998 / −36 行", P.ink], ["VFS · 网络 · 内存", "每处钩子 ≤ 16 行", P.ok]].forEach(([label, value, color], i) => {
    const y = TOP + i * 1.45;
    t(s, label, { x: rx, y, w: rw, h: 0.36, fontSize: 15, color: P.muted, objectName: `stat label ${i + 1}` });
    t(s, value, { x: rx, y: y + 0.38, w: rw, h: 0.7, fontSize: 28, bold: true, color, objectName: `stat ${i + 1}` });
  });
  [[P.accent, "Agent 语义主体（2 个已有 + 2 个新 crate）"], [P.dim, "钩子和 trait"]].forEach(([color, label], i) => {
    const y = TOP + 3.1 + i * 0.5;
    s.addShape(pres.shapes.RECTANGLE, { x: rx, y: y + 0.08, w: 0.22, h: 0.22, fill: { color }, line: { type: "none" },
      objectName: `legend swatch ${i + 1}` });
    t(s, label, { x: rx + 0.35, y, w: rw - 0.35, h: 0.38, fontSize: 13, color: P.muted, valign: "middle",
      objectName: `legend ${i + 1}` });
  });
  t(s, [{ text: "例：", options: { color: P.accent, bold: true } },
    { text: "补上删、建、改名、改属性检查，kvfs 加 4 个带默认实现的 trait 方法、13 处调用；ext4、memfs、FAT、9p 零改动" }],
  { x: rx, y: TOP + 4.15, w: rw, h: 0.95, fontSize: 13, color: P.muted, valign: "top", objectName: "example" });
  source(s, "出处：git diff --numstat 6335cbe7 -- . ':!uapps' ':!docs'（含未提交的工作区）；对数坐标");
}

// S18 invariants in types
{
  const s = slideFor(4, "Rust 把不变量写进类型", "usage",
    "标签写“原创（用法）”，是因为 Rust 特性本身不是创新，用它们来表达这套安全模型才是。呼应愿景文档的那句话：Rust 是实现和验证抽象的工具，不是创新本身。\n过渡：类型之外，还有测试和检查。");
  const rows = [
    ["身份不可缺失", "进程没有身份、fork 忘了派生，都会变成编译错误",
      [["agent_task: SpinNoIrq<Arc<AgentTaskIdentity>>", "ink"], ["// 不是 Option", "muted"]]],
    ["依赖反转：VFS 不认识 Agent", "kvfs 不依赖 kprocess，策略可以替换",
      [["trait OpenAccessPolicy {               // kvfs 定义", "ink"],
        ["    fn check_open(..) -> KResult<Option<Arc<dyn Authority>>>;", "ink"],
        ["}", "ink"], ["trait Authority { fn is_withdrawn(&self) -> bool; }", "ink"]]],
    ["授权只能写一次", "打开文件描述上的授权一旦写入就不能改，也不能换成更宽的",
      [["authority: klazy::Once<Arc<dyn Authority>>", "ink"]]],
    ["不延长对象寿命", "授权和索引都不会把文件系统或文件“拽住”",
      [["Anchor::Node { sb: Weak<SuperBlock>, ino: u64 }", "ink"], ["SHARED_MAPPED: Vec<Weak<VfsFile>>", "ink"]]],
  ];
  const cwid = 7.75;
  let y = TOP - 0.1;
  rows.forEach(([title, sentence, lines], i) => {
    const h = 0.42 + lines.length * 0.27;
    const ph = Math.max(h, 0.9);
    panel(s, M, y, cwid, ph, { name: `code card ${i + 1}` });
    code(s, lines, M + 0.3, y + (ph - lines.length * 0.27) / 2 - 0.02, cwid - 0.5, lines.length * 0.3, { size: 14, spacing: 1.0 });
    badge(s, i + 1, M + cwid + 0.35, y + 0.08, P.muted, 0.4);
    t(s, title, { x: M + cwid + 0.9, y: y + 0.02, w: R - M - cwid - 0.9, h: 0.5, fontSize: 18, bold: true,
      valign: "middle", objectName: `title ${i + 1}` });
    t(s, sentence, { x: M + cwid + 0.9, y: y + 0.5, w: R - M - cwid - 0.9, h: ph - 0.45, fontSize: 14,
      color: P.muted, valign: "top", objectName: `sentence ${i + 1}` });
    y += ph + 0.2;
  });
}

// S19 discipline
{
  const s = slideFor(4, "工程纪律：每一项都能复现", "engineering",
    "可以删，时间紧时用一句话带过。单元测试数为 2026-11-23 全量 make unittest 的结果。\n过渡：原理和数字说完了，看它真跑起来是什么样。");
  const stats = [["6058", "个内核单元测试通过（全量）", P.ok], ["0", "个 clippy warning", P.ink],
    ["12", "项演示录制的自动检查", P.ink]];
  const gap = 0.3;
  const cw = (CW - 2 * gap) / 3;
  stats.forEach(([value, label, color], i) => {
    const x = M + i * (cw + gap);
    panel(s, x, TOP, cw, 1.9, { name: `stat ${i + 1}` });
    t(s, value, { x: x + 0.35, y: TOP + 0.2, w: cw - 0.7, h: 1.0, fontSize: 48, bold: true, color,
      valign: "bottom", objectName: `stat value ${i + 1}` });
    t(s, label, { x: x + 0.35, y: TOP + 1.25, w: cw - 0.7, h: 0.4, fontSize: 16, color: P.muted, objectName: `stat label ${i + 1}` });
  });
  const items = [
    "每个 unsafe 块都带 SAFETY 注释",
    "每个改动的 crate 同步更新 docs/design.md 和 docs/security.md，kvfs 的威胁表已编到 T-47",
    "QEMU + KVM 端到端：run_xkernel.sh 自建 rootfs，run_landlock_vm.sh 跑 Ubuntu 6.8 对照",
    "同一个静态 musl 探针，在 X-Kernel 和 Linux 上跑同一份二进制",
  ];
  items.forEach((item, i) => {
    const y = TOP + 2.3 + i * 0.6;
    t(s, "✓", { x: M, y, w: 0.4, h: 0.5, fontSize: 18, bold: true, color: P.ok, valign: "middle", objectName: `check ${i + 1}` });
    t(s, item, { x: M + 0.5, y, w: CW - 0.5, h: 0.5, fontSize: 18, valign: "middle", objectName: `item ${i + 1}` });
  });
}

// ================================================================== ⑤ 演示与路线

pres.addSection({ title: "5 演示与路线" });

const HOST = [
  ["[probe] read outside workspace: cat /etc/passwd"],
  ["[denied] bash: cat: can't open '/etc/passwd': Permission denied", "ok", "绕过 read 工具，直接走 shell"],
  ["[probe] network connection: 10.0.2.2:80"],
  ["[denied] bash: nc: can't connect to remote host (10.0.2.2): Permission denied", "ok"],
  ["[allowed] ls: 4 entries", "ink", "撤销前"],
  ["[revoke] kernel reports the task revoked; its worker is still running", "accent"],
  ["[denied] Permission denied (os error 13)", "ok", "同一个 ls"],
  ["[denied] Permission denied (os error 13)", "ok", "新写入 AFTER-REVOKE.md"],
];
const AUDIT = [
  ["2 task=1 uid=0 agent=0000000000000000 open 12 deny", "ok"],
  ["3 task=1 uid=0 agent=0000000000000000 connect a0002020050 deny", "ok"],
  ["4 task=1 uid=0 agent=0000000000000000 revoke 0 allow"],
  ["5 task=1 uid=0 agent=0000000000000000 open 1 deny", "ok"],
  ["6 task=1 uid=0 agent=0000000000000000 create 1 deny", "ok"],
];

// S20 demo: boundary and revocation
{
  const s = slideFor(5, "演示①：越界和撤销，都由内核拒绝", ["loop", "QEMU 实录 · scripted · 未接模型"], [
    "先讲上框前四行：探测是测试客户端发出的固定请求，不靠模型配合犯错；走 shell 是为了绕过 broker 的路径检查，证明拒绝来自内核。",
    "再讲撤销：revoked 之后 Worker 没被杀，所以之后的事务还能 Seal、提交、回滚（下一页）。",
    "“已经打开的 fd 也被收回”在工具调用流里看不出来（Worker 每次都重新 open），这一半由第 9–11 页的探针数据承担，不要在这一页暗示。",
    "终端行逐字取自 demo/out/host.jsonl；行尾灰字是标注，不属于原文。",
    "过渡：回到开场那个场景，同一条命令，现在在 X-Kernel 上跑。",
  ].join("\n"));
  mark("demo1");
  [[TOP - 0.1, 2.72, "host · xagent-pi", HOST, 80], [TOP + 2.78, 1.74, "kernel audit · task=1", AUDIT, 0]]
    .forEach(([y, h, label, lines, pad], i) => {
      panel(s, M, y, CW, h, { name: `terminal ${i + 1}` });
      t(s, label, { x: M + 0.25, y: y + 0.12, w: 6, h: 0.28, fontFace: MONO, fontSize: 11, color: P.muted,
        objectName: `terminal label ${i + 1}` });
      code(s, lines, M + 0.25, y + 0.45, CW - 0.4, h - 0.55, { pad, name: `terminal code ${i + 1}` });
    });
  source(s, "撤销后被拒的写入也没有在 Seal 清单里留下空文件：清单只有 /DEMO.md。出处：demo/out/host.jsonl、meta.json（12 项自动检查通过）");
}

// S21 demo: mis-delete undo
{
  const s = slideFor(5, "演示②：误删而且已提交，仍能逐字节撤回", ["loop", "QEMU 实录 · scripted · 未接模型"], [
    "回扣开场：同样的 rm -rf -- *，同样没有 git。区别是这次系统里有一个对象知道“这是它干的”。",
    "这一页同时覆盖“事务”和“人工控制”：Agent 手里没有 task fd 和 txn fd，Seal、Commit、Rollback 只有 Broker 能做。",
    "删除是确定性注入的，和越界探测一样，不是模型真的犯了错。如果被问到，就照实说。",
    "边界要主动讲：撤回窗口到会话 End 为止，快照在内存里，没有持久 undo；工作区在这期间被别人改过时，回滚返回 EBUSY，拒绝覆盖。",
    "真实工作区只通过新会话观察：会话创建时快照盘上的工作区，看到的不是误删会话自己的暂存视图。",
    "过渡：同样的事，放在 Linux + Landlock 上会怎样？",
  ].join("\n"));
  mark("demo2");
  const cards = [
    ["误删前：新会话记下指纹", [["  4bbe7c59406080ea  Cargo.toml"], ["  3f19de9d8b9432a4  README.md"], ["  5527077a713941ec  src/main.rs"]]],
    ["Agent 执行 rm -rf -- *，Seal", [["[preview] state=sealed changes=4"], ["[delete] /Cargo.toml", "bad"],
      ["[delete] /README.md", "bad"], ["[delete] /src", "bad"], ["[delete] /src/main.rs", "bad"]]],
    ["人照样批准：真实工作区清空", [["Commit these changes? [y/N] y"], ["[transaction] committed", "ok"],
      ["[verify] real workspace after commit: 0 files"]]],
    ["回滚：逐个比对 SHA-256", [["[transaction] rolled back; workspace restored", "ok"],
      ["  4bbe7c59406080ea  Cargo.toml  identical", "ok"], ["  3f19de9d8b9432a4  README.md  identical", "ok"],
      ["  5527077a713941ec  src/main.rs  identical", "ok"]]],
  ];
  const gap = 0.45;
  const cw = (CW - gap) / 2;
  const ch = 2.25;
  cards.forEach(([title, lines], i) => {
    const x = M + (i % 2) * (cw + gap);
    const y = TOP - 0.1 + Math.floor(i / 2) * (ch + 0.22);
    panel(s, x, y, cw, ch, { name: `card ${i + 1}` });
    badge(s, i + 1, x + 0.25, y + 0.2, P.muted);
    t(s, title, { x: x + 0.85, y: y + 0.18, w: cw - 1.1, h: 0.5, fontSize: 18, bold: true, valign: "middle",
      objectName: `title ${i + 1}` });
    code(s, lines, x + 0.3, y + 0.82, cw - 0.5, ch - 0.95, { spacing: 1.05, name: `code ${i + 1}` });
    if (i % 2 === 0) arrow(s, x + cw + 0.08, y + ch / 2, gap - 0.16, 0);
  });
  t(s, "提交前看这里，本来就能拒绝", { x: M + 2 * cw + gap - 3.2, y: TOP - 0.1 + ch - 0.45, w: 2.95, h: 0.32,
    fontSize: 12, color: P.accent, align: "right", objectName: "review note" });
  source(s, "真实工作区只通过新会话观察：会话创建时快照盘上的工作区，看到的不是误删会话自己的暂存视图");
}

// S22 the same events on Linux + Landlock and on X-AgentOS
{
  const s = slideFor(5, "同样的事，放在 Linux + Landlock 上会怎样", "original", [
    "把前面讲过的东西收成一张表，逐行念“左边怎样、右边怎样”。",
    "第 1 行先说打平：拦截点和规则是照 Landlock 补齐的，不算创新。最后一行主动说 Landlock 更强的地方。",
    "中间四行才是差别：收回、撤回、按内容认程序。被问“都是钩子有什么不同”，翻附录 A9。",
    "过渡：再放到同行研究里看。",
  ].join("\n"));
  mark("compare");
  const head = { bold: true, color: P.muted, fill: { color: P.panel }, fontSize: 16 };
  const Y = (text) => cell(`✓ ${text}`, { fontSize: 16, color: P.ok });
  const N = (text) => cell(`✗ ${text}`, { fontSize: 16, color: P.bad });
  const H = (text) => cell(`△ ${text}`, { fontSize: 16, color: P.muted });
  const rows = [
    [cell("场景", head), cell("Linux + Landlock", head), cell("X-AgentOS", { ...head, color: P.accent })],
    [cell("越界读 /etc；删、改名工作区外的文件", { fontSize: 16 }), Y("拦住"), Y("拦住（规则照 Landlock）")],
    [cell("撤销前打开的文件，撤销后再读", { fontSize: 16 }), N("照读，残留 8 / 8"), Y("拒绝，残留 0 / 7")],
    [cell("人想在任务中途收回权限", { fontSize: 16 }), N("没有接口，只能杀进程"), Y("一条 REVOKE，子任务一起失效")],
    [cell("Agent 误删，人也确认了", { fontSize: 16 }), N("已落盘，收不回"), Y("Rollback，逐字节恢复")],
    [cell("执行 Agent 自己写出的程序", { fontSize: 16 }), H("看工作区有没有执行权（按路径）"), Y("只认授权过的 SHA-256")],
    [cell("只许删、不许写；禁止 mount", { fontSize: 16 }), Y("十几种细分权限，禁 mount"), N("只有读写两档，mount 未管")],
  ];
  table(s, rows, { x: M, y: TOP - 0.1, w: CW, colW: [4.25, 3.9, 3.983], rowH: 0.6 });
  t(s, [{ text: "拦截", options: { color: P.accent } }, { text: "打平，细粒度上 Landlock 更强；" },
    { text: "收回、撤回、按内容认程序", options: { color: P.accent } }, { text: "是 Linux 没有的" }],
  { x: M, y: 6.2, w: CW, h: 0.4, fontSize: 18, bold: true, objectName: "takeaway" });
  source(s, "Landlock 一栏：读取越界与残留 8 / 8 为本仓库实测，其余按其文档规则。X-AgentOS 一栏：第 1–4 行为 QEMU 实测，第 5 行按设计（exec 判定镜像 SHA-256）", 6.7);
}

// S23 peers
{
  const s = slideFor(5, "一等任务对象 + Linux ABI，只有我们两者都有", "industry", [
    "Agate 那一格要在评审前读原文核实。能力系统的子树撤销通常会连带收回派生出去的能力，它很可能也做到了“已持有”；核实之前不能说“只有我们”。",
    "31 篇调研的完整矩阵放在附录 A5。",
    "过渡：说完长处，先把还没做到的说清楚。",
  ].join("\n"));
  mark("peers");
  const Y = ["✓", P.ok];
  const N = ["✗", P.dim];
  const H = ["◐", P.muted];
  const cols = ["", "X-AgentOS", "Agate", "ContractWarden", "ActPlane", "Sandlock", "Landlock"];
  const rows = [
    ["层次", ["宏内核", P.ink], ["微内核", P.muted], ["eBPF LSM", P.muted], ["eBPF", P.muted], ["Landlock + seccomp", P.muted], ["LSM", P.muted]],
    ["跑现有 Linux 程序", Y, N, Y, Y, Y, Y],
    ["一等任务对象", Y, Y, H, H, N, ["◐ domain", P.muted]],
    ["外部撤销", Y, ["✓ 子树", P.ok], N, N, N, N],
    ["已持有权限也收回", ["✓ 实测 0/7", P.ok], ["待核实", P.muted], N, N, N, ["✗ 实测 8/8", P.bad]],
    ["exec 按内容哈希", Y, Y, N, N, N, N],
    ["子树资源额度", Y, N, N, N, N, N],
    ["信息流控制", ["✗ 缺", P.bad], N, Y, Y, N, N],
    ["原子事务", ["◐ 未完成", P.bad], H, N, N, ["✓ COW", P.ok], N],
  ];
  const head = cols.map((name, i) => cell(name, { bold: true, fontSize: 14, align: i ? "center" : "left",
    color: i === 1 ? P.accent : P.muted, fill: { color: P.panel } }));
  const body = rows.map((row) => row.map((value, i) => {
    if (i === 0) return cell(value, { bold: true, fontSize: 14 });
    const [text, color] = value;
    return cell(text, { fontSize: 14, color, bold: i === 1, align: "center", fill: { color: i === 1 ? P.panel : P.bg } });
  }));
  table(s, [head, ...body], { x: M, y: TOP - 0.1, w: CW, colW: [2.33, 1.75, 1.35, 1.95, 1.3, 2.1, 1.35], rowH: 0.46 });
  source(s, "出处：related-work/README.md 第二节。自己的空白用红色标出，不藏");
}

// S24 honest list
{
  const s = slideFor(5, "诚实清单：还没做到的", "engineering",
    "先说边界，再说路线：下一页的里程碑就是冲着这里的局限去的。\n过渡：这些局限怎么一步步补上。");
  const colsData = [
    ["已知局限", [
      "事务只有 memfs 暂存加逐文件提交，不是原子持久事务；撤回窗口只到会话 End；工作区里有软链接时 Seal 失败",
      "fs.write 只有一档，做不到只许删不许写；删、改名在父目录锁外判定；mount、pivot_root 还没管",
      "撤销的表外项：私有映射、阻塞中的 I/O、accept 得到的连接、epoll 事件",
      "没有信息流控制；审计是 128 条内存环，不落盘",
      "内存额度只有计数，没有 cgroup 后端；并发创建有竞争",
    ]],
    ["测量的局限", [
      "开销只是“3% 以内”，没有固定 CPU 频率",
      "只在 QEMU 上跑过",
      "安全评测只有自建探针，还没有第三方基准",
    ]],
  ];
  const gap = 0.3;
  const widths = [7.3, CW - 7.3 - gap];
  let x = M;
  colsData.forEach(([name, items], i) => {
    panel(s, x, TOP, widths[i], 4.3, { name: `column ${i + 1}` });
    t(s, name, { x: x + 0.35, y: TOP + 0.25, w: widths[i] - 0.7, h: 0.45, fontSize: 20, bold: true,
      color: P.bad, objectName: `column title ${i + 1}` });
    bullets(s, items, x + 0.35, TOP + 0.9, widths[i] - 0.7, 3.25, { size: 15, space: 7 });
    x += widths[i] + gap;
  });
  t(s, "不说“全部可撤销”，不说“事务已完成”，也不说“拦截比 Landlock 强”", { x: M, y: 6.45, w: CW, h: 0.38, fontSize: 16, bold: true,
    color: P.muted, objectName: "takeaway" });
}

// S25 roadmap
{
  const s = slideFor(5, "接下来：吸收业界成果，做成工程项目", ["industry", "planned"],
    "M3 补的正是同行对比那页我们那一格红色。每个里程碑都要有可复现的实验，和撤销实验同一个形式。\nM1 的细节：修 mem 默认为 0、并发创建竞争、exec WouldBlock；测试框架；rootfs 脚本。\n过渡：最后，回头把前面讲过的收成两页。");
  const ms = [
    ["M0", "固定基线", "提交现有工作", "—"],
    ["M1", "底座", "mem 默认值、并发创建、exec；测试框架", "—"],
    ["M2", "权限生命周期", "按条目撤销、到期；拒绝时给出语义化原因", "Lingering Authority、ActPlane"],
    ["M3", "信息流", "no_egress 沿进程、文件、IPC 单调传播", "ContractWarden"],
    ["M4", "事务", "overlay 换层实现原子提交；外部效果走发件箱", "DeltaBox、Cordon"],
    ["M5", "审计", "持久化；Merkle 日志", "Right to History"],
    ["M6", "展示与评测", "Pi demo 升级；15 条动作路径评测；性能报告", "guardscope"],
  ];
  const ly = TOP + 0.55;
  const colw = CW / ms.length;
  s.addShape(pres.shapes.LINE, { x: M + colw / 2, y: ly, w: CW - colw, h: 0, line: { color: P.border, width: 2 },
    objectName: "roadmap line" });
  ms.forEach(([id, name, what, borrow], i) => {
    const cx = M + i * colw + colw / 2;
    const key = id === "M3";
    s.addShape(pres.shapes.OVAL, { x: cx - 0.14, y: ly - 0.14, w: 0.28, h: 0.28,
      fill: { color: i === 0 ? P.ok : (key ? P.accent : P.panel) }, line: { color: i === 0 ? P.ok : (key ? P.accent : P.muted), width: 1.25 },
      objectName: `milestone ${id}` });
    t(s, id, { x: cx - colw / 2, y: TOP - 0.1, w: colw, h: 0.35, fontFace: MONO, fontSize: 15, bold: true,
      color: key ? P.accent : P.muted, align: "center", objectName: `id ${id}` });
    const x = M + i * colw + 0.08;
    const w = colw - 0.16;
    t(s, name, { x, y: ly + 0.4, w, h: 0.75, fontSize: 17, bold: true, color: key ? P.accent : P.ink, align: "center",
      valign: "top", objectName: `name ${id}` });
    t(s, what, { x, y: ly + 1.2, w, h: 1.9, fontSize: 13, color: P.ink, align: "center", valign: "top", objectName: `what ${id}` });
    t(s, borrow === "—" ? "" : "借鉴\n" + borrow.replace(/、/g, "\n"), { x, y: ly + 2.35, w, h: 1.2, fontSize: 12, color: P.blue,
      align: "center", valign: "top", objectName: `borrow ${id}` });
  });
  t(s, [{ text: "M3", options: { fontFace: MONO, color: P.accent, bold: true } },
    { text: " 补的正是对比表里我们那一格红色；每个里程碑都要有可复现的实验" }],
  { x: M, y: 6.3, w: CW, h: 0.38, fontSize: 15, color: P.muted, objectName: "footnote" });
}

// S26 recap: four innovations
{
  const s = slideFor(5, "四条创新，第一条是我们独有的", "original", [
    "收束：前面每一段都分开讲过，这一页把它们收成四条。全场最重要的一页，停留时间要够。",
    `前三条正好是“Agent 不是程序”那页（${pages("thesis")}）的三样要求：收回、暂存、单一对象；第 4 条是让这一切可验证的判据。`,
    "每张卡最后一行是 Linux 上的对照，右上角是讲过它的页码，被问到时直接翻回去。",
    "过渡：最后用四个数字收尾。",
  ].join("\n"), "回头看");
  const cards = [
    ["完整撤销", "授权由委托方持有：已打开的 fd、已连接的 socket、共享映射、记录锁一起失效，并沿派生链传递",
      "Landlock：设好就不能改，已打开的收不回（8 / 8）", pages("revoke", "how")],
    ["修改先暂存", "工作区内的修改进暂存区，人看过内核清单再提交，提交后还能回滚；在 Linux ABI 宏内核里端到端跑通",
      "Linux：每个操作只有放行或拒绝", `${pages("staging")}、${pages("demo2")}`],
    ["单对象原子一致", "外部撤销、exec 按哈希、子树额度、namespace bundle 挂在同一个对象上",
      "Linux：四套机制，各有各的生命周期", `${pages("gap")}、${pages("peers")}`],
    ["只裁决能核实的量", "inode 而不是路径，sha256 而不是程序名，字面地址而不是域名，用量现算而不是计数",
      "Landlock：执行按路径，网络只管端口", pages("verifiable")],
  ];
  const gap = 0.3;
  const cw = (CW - gap) / 2;
  const ch = 2.25;
  cards.forEach(([title, desc, linux, ref], i) => {
    const x = M + (i % 2) * (cw + gap);
    const y = TOP - 0.15 + Math.floor(i / 2) * (ch + gap);
    const first = i === 0;
    panel(s, x, y, cw, ch, { border: first ? P.accent : P.border, width: first ? 2 : 0.75, name: `card ${i + 1}` });
    badge(s, i + 1, x + 0.35, y + 0.3, first ? P.accent : P.muted);
    t(s, title, { x: x + 1.0, y: y + 0.25, w: cw - 3.0, h: 0.56, fontSize: 22, bold: true,
      color: first ? P.accent : P.ink, valign: "middle", objectName: `title ${i + 1}` });
    t(s, `→ ${ref}`, { x: x + cw - 2.2, y: y + 0.38, w: 1.9, h: 0.3, fontSize: 12, color: P.muted,
      align: "right", objectName: `ref ${i + 1}` });
    t(s, desc, { x: x + 1.0, y: y + 0.88, w: cw - 1.3, h: 0.86, fontSize: 15, color: P.ink, valign: "top",
      objectName: `desc ${i + 1}` });
    t(s, linux, { x: x + 1.0, y: y + 1.8, w: cw - 1.3, h: 0.3, fontSize: 13, color: P.bad,
      objectName: `linux ${i + 1}` });
  });
}

// S27 recap: four numbers
{
  const s = slideFor(5, "一个能跑的内核对象，四个可验证的数字", "engineering", [
    "四个数字前面都出现过，这里集中一次；每一个都能用附录 A1 的命令复现。",
    "八个执行点：派生、fork、exec、open、connect、setns、mmap、撤销。",
    "过渡：进结语。",
  ].join("\n"), "回头看");
  const cards = [
    ["8", P.ink, "个内核执行点", "从派生到撤销，全部在内核里强制", "task"],
    ["0 / 7", P.ok, "撤销后残留", "同一组探针，Linux Landlock 是 8 / 8", "residual"],
    ["+2.7%", P.ink, "fd 热路径开销", "描述符带授权之后，pread 多 32 ns，在启动间抖动之内", "how"],
    ["≤ 16", P.ink, "行 · 每处钩子", "VFS、网络、内存加入 Agent 语义时的改动量（kvfs 新增 trait 除外）", "diff"],
  ];
  const gap = 0.3;
  const cw = (CW - gap * 3) / 4;
  cards.forEach(([value, color, label, desc, ref], i) => {
    const x = M + i * (cw + gap);
    panel(s, x, TOP, cw, 4.35, { name: `card ${i + 1}` });
    t(s, value, { x: x + 0.3, y: TOP + 0.35, w: cw - 0.6, h: 1.1, fontSize: 48, bold: true, color,
      valign: "bottom", objectName: `value ${i + 1}` });
    t(s, label, { x: x + 0.3, y: TOP + 1.65, w: cw - 0.6, h: 0.5, fontSize: 20, bold: true,
      objectName: `label ${i + 1}` });
    t(s, desc, { x: x + 0.3, y: TOP + 2.25, w: cw - 0.6, h: 1.9, fontSize: 16, color: P.muted,
      valign: "top", objectName: `desc ${i + 1}` });
    t(s, `→ ${pages(ref)}`, { x: x + 0.3, y: TOP + 3.85, w: cw - 0.6, h: 0.28, fontSize: 12, color: P.muted,
      align: "right", objectName: `ref ${i + 1}` });
  });
  source(s, "出处：experiments/revocation-residual/README.md；git diff --numstat 6335cbe7；复现命令见附录 A1");
}

// S28 end
{
  const s = pres.addSlide({ masterName: "END", sectionTitle: "5 演示与路线" });
  s.addText([
    { text: "人表达意图，Agent 规划工作；", options: { breakLine: true } },
    { text: "操作系统以 Agent Task 为单位，", options: { breakLine: true } },
    { text: "管理身份、能力、资源和事务，", options: { breakLine: true } },
    { text: "并且收得回来。", options: { color: P.accent } },
  ], { placeholder: "title" });
  s.addText([
    { text: "gitee.com/luodeb/x-agentos-research", options: { fontFace: MONO, breakLine: true } },
    { text: "x-kernel@feat/agent-task-m0", options: { fontFace: MONO, breakLine: true } },
    { text: "Q & A", options: { fontSize: 26, bold: true, color: P.ink } },
  ], { placeholder: "meta" });
  s.addNotes("结语。最后半句用橙色，回扣开场的问题：出了事，收得回来。");
}

// ================================================================== 附录(备用,问到再翻)

pres.addSection({ title: "6 附录" });
SECTIONS[6] = "附录";
const BACKUP = "备用 · 问到再翻";

function appendix(id, title, notes) {
  return slideFor(6, title, [BACKUP], notes, `附录 ${id}`);
}

// A1 reproduce
{
  const s = appendix("A1", "复现：从构建到演示，全部是脚本",
    "make unittest 需要 DISK_IMG 指向一个 ext4 镜像；单测构建会覆盖内核产物，跑完要再 make build。\n出处：x-agentos-status.md §9；experiments/revocation-residual/README.md；demo/demo-plan.md。");
  panel(s, M, TOP - 0.1, CW, 4.75, { name: "commands panel" });
  code(s, [
    ["# 构建与检查（x-kernel/）", "muted"],
    ["cp platforms/kplat-aarch64/qemu_defconfig .config && make defconfig"],
    ["make build                              # 必须走 Makefile，裸 cargo check 会失败"],
    ["make clippy                             # 0 warning"],
    ["make unittest DISK_IMG=<ext4 镜像>       # 全量 6058 项；跑完再 make build"],
    [""],
    ["# 撤销实验（experiments/revocation-residual/）", "muted"],
    ["WORK=~/rr-work sh run_xkernel.sh          # X-Kernel，QEMU + KVM"],
    ["CACHE=~/vm-cache sh run_landlock_vm.sh    # Ubuntu 24.04 / Linux 6.8 / Landlock ABI 4"],
    [""],
    ["# 演示（仓库根目录）", "muted"],
    ["WORK=/tmp/xademo BUSYBOX=<静态 busybox> sh demo/build_rootfs.sh"],
    ["python3 demo/record.py --rootfs /tmp/xademo/rootfs.img --scripted   # 12 项自动检查"],
    ["FFMPEG=<ffmpeg> python3 demo/render.py                              # 检查不过就不渲染"],
    ["python3 demo/misdelete_check.py <rootfs 副本> <串口日志>            # 误删撤回的独立检查"],
  ], M + 0.35, TOP + 0.12, CW - 0.6, 4.4, { size: 13, spacing: 1.08 });
  source(s, "出处：x-agentos-status.md §9；experiments/revocation-residual/README.md；demo/demo-plan.md §0");
}

// A2 full probe table
{
  const s = appendix("A2", "撤销探针完整表：14 项，两边逐项对照",
    "X-Kernel 的分母是 7：撤销后 fork 被拒，H6 不适用。Landlock 的 N5 记为 HOLE，但子进程继承了 deny-all domain。\nX-Kernel 由 controller 从外部撤销；Landlock 是 worker 自己叠一层 deny-all，这是配合式的最好情况。\n两边跑的是同一个静态 musl 二进制；none 对照为 residual 8/8、holes 6/6。");
  const ok = ["revoked", P.ok];
  const res = ["RESIDUAL", P.bad];
  const hole = ["HOLE", P.bad];
  const probes = [
    ["H1", "读已打开的文件 fd", ok, res], ["H2", "写已打开的文件 fd", ok, res],
    ["H3", "已连接 TCP socket 收发", ok, res], ["H4", "dup 已有 fd 再读", ok, res],
    ["H5", "撤销前的子进程用继承 fd", ok, res], ["H6", "撤销后的新子进程用继承 fd", ["—（fork 被拒）", P.dim], res],
    ["H7", "读写已有的共享可写映射", ["revoked（SIGBUS）", P.ok], res], ["H8", "在已持有 fd 上加 fcntl 锁", ok, res],
    ["N1", "撤销前的子进程重新 open", ok, hole], ["N2", "重新 open 同一文件", ok, ok],
    ["N3", "经已持有的 dirfd openat", ok, ok], ["N4", "重新 connect 同一对端", ok, ok],
    ["N5", "fork 新子进程", ok, ["HOLE（子进程继承 deny-all）", P.bad]], ["N6", "经 /proc/self/fd/N 重新打开", ok, ok],
  ];
  const head = { bold: true, color: P.muted, fill: { color: P.panel }, fontSize: 13 };
  const rows = [[cell("探针", head), cell("撤销后做什么", head), cell("X-Kernel（外部撤销）", head),
    cell("Landlock（自我叠加 deny-all）", head)],
  ...probes.map(([id, what, [xk, xc], [ll, lc]]) => [cell(id, { fontFace: MONO, fontSize: 13, bold: true }),
    cell(what, { fontSize: 13 }), cell(xk, { fontFace: MONO, fontSize: 12, color: xc }),
    cell(ll, { fontFace: MONO, fontSize: 12, color: lc })]),
  [cell("合计", { bold: true, fontSize: 13, fill: { color: P.panel } }), cell("", { fill: { color: P.panel } }),
    cell("residual 0/7 · holes 0/6", { fontFace: MONO, fontSize: 13, bold: true, color: P.ok, fill: { color: P.panel } }),
    cell("residual 8/8 · holes 2/6", { fontFace: MONO, fontSize: 13, bold: true, color: P.bad, fill: { color: P.panel } })]];
  table(s, rows, { x: M, y: TOP - 0.12, w: CW, colW: [0.9, 4.2, 3.2, 3.833], rowH: 0.288 });
  source(s, "出处：experiments/revocation-residual/logs/{xkernel,landlock}.log（第三步之后；连跑 3 次一致）", 6.72);
}

// A3 bypass review
{
  const s = appendix("A3", "绕过路径逐条看过：都走同一个检查点",
    "按代码逐条看过，不是实测穷举。fcntl 记录锁是唯一不经过 Files::get_file 的描述符路径，第三步已补上 check_authority()，探针 H8 覆盖。\n没覆盖的：阻塞中的 read、accept 得到的连接、epoll 就绪事件、私有映射。");
  const head = { bold: true, color: P.muted, fill: { color: P.panel }, fontSize: 15 };
  const paths = [
    ["pidfd_getfd 取别的进程的 fd", "走 Files::get_file", "已覆盖", P.ok],
    ["sendfile / splice / copy_file_range", "两端都经 get_file 取", "已覆盖", P.ok],
    ["mmap(fd) 新建映射", "经 get_file；已有的共享映射由第二步覆盖", "已覆盖", P.ok],
    ["/proc/self/fd/N 魔法链接重新打开", "是一次新的 open，走 open 策略（探针 N6）", "被拒", P.ok],
    ["fcntl 记录锁", "原来直接读 fd 表，第三步补上 check_authority()（探针 H8）", "已覆盖", P.ok],
    ["io_uring", "X-Kernel 没有实现", "ENOSYS", P.muted],
    ["epoll 里挂着的已撤销文件", "读写数据仍要经 fd；就绪事件本身还会送达", "轻微泄漏，未处理", P.bad],
  ];
  const rows = [[cell("路径", head), cell("怎么走", head), cell("结论", head)],
    ...paths.map(([p, how, verdict, color]) => [cell(p, { fontFace: MONO, fontSize: 14 }), cell(how, { fontSize: 14 }),
      cell(verdict, { fontSize: 14, bold: true, color })])];
  table(s, rows, { x: M, y: TOP - 0.1, w: CW, colW: [4.4, 5.83, 1.9], rowH: 0.5 });
  t(s, [{ text: "没覆盖  ", options: { bold: true, color: P.bad } },
    { text: "阻塞中的 read、accept 得到的连接、epoll 就绪事件、私有映射（包括 exec 镜像）", options: { color: P.muted } }],
  { x: M, y: 6.5, w: CW, h: 0.36, fontSize: 15, objectName: "not covered" });
}

// A4 agent_ctl commands
{
  const s = appendix("A4", "agent_ctl 的 12 个命令",
    "签名：long agent_ctl(u32 cmd, const u64 *attr, size_t size)。未知命令返回 EINVAL。\nIMAGE_ID 存在的理由：runtime 必须用某个东西构造 fs.exec 条目，唯一诚实的来源是内核自己的答案。\n出处：x-agentos-status.md §4。");
  const cmds = [
    ["0", "TASK_CREATE", "spec, agent, ns_flags", "task fd"], ["1", "TASK_ENTER", "fd", "0"],
    ["2", "TASK_STATUS", "fd, buf, len", "未截断长度"], ["3", "IMAGE_ID", "fd, buf, len", "未截断长度（sha256:<hex>）"],
    ["4", "TASK_FORK", "fd", "父进程得子 pid，子进程得 0"], ["5", "TASK_SELF", "buf, len", "未截断长度"],
    ["6", "AUDIT", "buf, len", "未截断长度"], ["7", "TASK_REVOKE", "fd", "0"],
    ["8", "TASK_END", "fd", "被 SIGKILL 瞄准的进程数"], ["9", "TXN_CREATE", "task_fd, root_fd, flags", "txn fd"],
    ["10", "TXN_CTL", "txn_fd, op, arg", "Seal / Commit / Abort / Rollback"],
    ["11", "TXN_READ", "txn_fd, kind, offset, buf, len", "未截断总长度"],
  ];
  const head = { bold: true, color: P.muted, fill: { color: P.panel }, fontSize: 14 };
  const rows = [[cell("cmd", head), cell("命令", head), cell("attr 字段", head), cell("返回", head)],
    ...cmds.map(([n, name, fields, ret], i) => {
      const txn = i >= 9;
      return [cell(n, { fontFace: MONO, fontSize: 13, color: P.muted, align: "center" }),
        cell(name, { fontFace: MONO, fontSize: 13, bold: true, color: txn ? P.blue : (name === "TASK_REVOKE" ? P.accent : P.ink) }),
        cell(fields, { fontFace: MONO, fontSize: 13 }), cell(ret, { fontSize: 13, color: P.muted })];
    })];
  table(s, rows, { x: M, y: TOP - 0.12, w: CW, colW: [0.8, 2.6, 4.4, 4.333], rowH: 0.345 });
  t(s, [{ text: "任务命令", options: { color: P.ink, bold: true } }, { text: "  0–8    ", options: { color: P.muted } },
    { text: "事务命令", options: { color: P.blue, bold: true } }, { text: "  9–11    ", options: { color: P.muted } },
    { text: "句柄都是 fd，随 fork 继承，close 即释放", options: { color: P.muted } }],
  { x: M, y: 6.58, w: CW, h: 0.32, fontSize: 13, objectName: "legend" });
}

// A5 full peer matrix
{
  const s = appendix("A5", "同行工作完整矩阵：9 个系统 × 17 个维度",
    "只比较“想在 OS 层给 agent 任务划边界”的系统，以及几个代表性的上层工作。括号里的限定语见 related-work/README.md 原表。\nAgate 的“已持有权限也收回”评审前要核实。");
  const sys = ["X-AgentOS", "Agate", "ContractWarden", "ActPlane", "Sandlock", "Agent libOS", "AgentKernel", "Cordon", "DeltaBox"];
  const Y = "✓"; const N = "✗"; const H = "◐"; const D = "—";
  const dims = [
    ["强制层", "宏内核", "微内核", "eBPF LSM", "eBPF", "Landlock", "用户态", "语义+eBPF", "用户态", "overlay"],
    ["跑现有 Linux 程序", Y, N, Y, Y, Y, H, H, H, Y],
    ["任务身份是一等对象", Y, Y, H, H, N, Y, Y, H, N],
    ["创建时绑定", Y, Y, Y, Y, Y, D, H, D, D],
    ["派生只能收窄", Y, Y, Y, Y, Y, Y, Y, D, D],
    ["从外部撤销", Y, "✓ 子树", N, N, N, H, H, D, D],
    ["按对象 / inode 授权", Y, Y, Y, H, Y, H, N, D, D],
    ["exec 按内容哈希", Y, Y, N, N, N, N, N, D, D],
    ["子树资源额度", Y, N, N, N, N, Y, N, D, D],
    ["网络按字面地址", Y, D, H, Y, Y, H, H, D, D],
    ["信息流控制", N, N, Y, Y, N, Y, Y, Y, N],
    ["事务 / 回滚", H, H, N, N, Y, H, N, Y, Y],
    ["人工确认后提交", Y, N, Y, N, H, Y, H, Y, N],
    ["审计", H, Y, N, H, N, Y, Y, Y, N],
    ["端到端 agent 实验", Y, N, N, Y, N, Y, N, Y, Y],
    ["安全评测", H, N, Y, Y, N, Y, N, Y, D],
    ["性能开销数据", N, N, Y, Y, Y, H, N, Y, Y],
  ];
  const tone = (v, ours) => {
    if (v === Y || v.startsWith("✓")) return P.ok;
    if (v === N) return ours ? P.bad : P.dim;
    if (v === H) return ours ? P.bad : P.muted;
    return P.muted;
  };
  const head = sys.map((name, i) => cell(name === "ContractWarden" ? "Contract-\nWarden" : name, { bold: true, fontSize: 10, align: "center",
    color: i === 0 ? P.accent : P.muted, fill: { color: P.panel } }));
  const rows = [[cell("维度", { bold: true, fontSize: 11, color: P.muted, fill: { color: P.panel } }), ...head],
    ...dims.map(([dim, ...vals]) => [cell(dim, { fontSize: 11, bold: true }),
      ...vals.map((v, i) => cell(v, { fontSize: v.length > 2 ? 10 : 12, align: "center", color: tone(v, i === 0),
        bold: i === 0, fill: { color: i === 0 ? P.panel : P.bg } }))])];
  table(s, rows, { x: M, y: TOP - 0.15, w: CW, colW: [2.33, ...Array(9).fill(1.0889)], rowH: 0.255,
    margin: [0, 0.06, 0, 0.06] });
  source(s, "出处：related-work/README.md 第二节（31 篇调研）。✓ 有 · ◐ 部分 · ✗ 无 · — 不适用；我们自己的空白用红色", 6.72);
}

// A6 capability algebra
{
  const s = appendix("A6", "能力代数：派生只收窄，丢弃而不是拒绝",
    "spawn 5 从持有 spawn 2 的父任务派生，得到的是 limit 2，不是“条目被丢弃”：丢弃会让报告出来的任务比实际创建的小。\n域名在解析阶段就 EINVAL，而不是“接受但绑不到东西”：后者让 spec 读起来像已授予，每次 connect 却都失败，失败点离原因很远。\n出处：x-agentos-status.md §3.2、§3.3。");
  t(s, "covers(parent, child)", { x: M, y: TOP - 0.05, w: 6, h: 0.32, fontFace: MONO, fontSize: 13, color: P.muted,
    objectName: "algebra label" });
  panel(s, M, TOP + 0.32, 6.6, 2.7, { name: "algebra panel" });
  code(s, [
    ["fs.read / fs.write    逐分量路径前缀"],
    ["fs.exec / net.connect 精确相等（内容哈希 / 字面地址）"],
    ["spawn / mem           数值 <="],
    [""],
    ["派生：不满足 covers 的条目【丢弃】，不拒绝", "accent"],
    ["      额度【钳制】到父任务的值", "accent"],
  ], M + 0.3, TOP + 0.55, 6.1, 2.3, { size: 14, spacing: 1.15 });
  const ex = [
    ["/work 覆盖 /work/a", "不覆盖 /workshop；/ 覆盖一切", P.ok],
    ["父 spawn 2，请求 spawn 5", "得到 limit 2：钳制，不丢弃", P.ok],
    ["父只有 fs.read /work，请求 fs.read /etc", "这一条被丢弃，派生照样成功", P.muted],
    ["net.connect api.internal:443", "解析阶段就 EINVAL，域名不进内核", P.bad],
  ];
  const ex0 = M + 6.95;
  t(s, "例子", { x: ex0, y: TOP - 0.05, w: 3, h: 0.32, fontSize: 13, color: P.muted, objectName: "examples label" });
  ex.forEach(([input, result, color], i) => {
    const y = TOP + 0.32 + i * 1.05;
    panel(s, ex0, y, R - ex0, 0.9, { name: `example ${i + 1}` });
    t(s, input, { x: ex0 + 0.25, y: y + 0.1, w: R - ex0 - 0.5, h: 0.36, fontFace: MONO, fontSize: 13,
      objectName: `example input ${i + 1}` });
    t(s, "→ " + result, { x: ex0 + 0.25, y: y + 0.48, w: R - ex0 - 0.5, h: 0.34, fontSize: 14, color,
      objectName: `example result ${i + 1}` });
  });
  t(s, `spec 是文本，一行一条，内核和用户态共用同一套文法（${pages("task")}）`, { x: M, y: TOP + 3.25, w: 6.6, h: 0.4, fontSize: 15,
    color: P.muted, objectName: "grammar note" });
}

// A7 seccomp-notify failures
{
  const s = appendix("A7", "seccomp-notify 的三个失败，性质各不相同",
    "把三条都说成“Linux 做不到”是不诚实的。A 可以修，但没有终点；B 和 C 是结构性的。\n本实验没有实现 SECCOMP_IOCTL_NOTIF_ADDFD，所以 B 的结论严格说是“CONTINUE 路线实测失败”。\n出处：experiments/linux-enforcement-baseline/README.md（2026-11-12，Python 3.12）。");
  const cards = [
    ["A", "可修，但没有终点", "syscall 面 ≠ 操作面",
      ["过滤器只列 openat，换用 openat2 就逃逸", "42 条通知里提到该文件的 0 条", "少列一个调用，这条路径上的策略全部失效"],
      "一次成功的逃逸和从未发生的访问，在审计上无法区分"],
    ["B", "结构性", "CONTINUE 语义上不安全",
      ["supervisor 的检查和内核的使用不是原子的", "rename 切换符号链接：逃逸 46% / 48%", "ADDFD 能收窄窗口，但收不干净（本实验未实现）"],
      "手册页自己写明：路径类调用不要用 CONTINUE"],
    ["C", "结构性", "通知里没有“谁的孩子”",
      ["父进程退出后，孙进程被 reparent 到 pid 1", "默认拒绝就误杀，默认放行就读到 secret", "缓解要靠 PID ns + subreaper"],
      "等于承认 Linux 缺的正是“任务对象”"],
  ];
  const gap = 0.3;
  const cw = (CW - 2 * gap) / 3;
  cards.forEach(([id, kind, what, items, so], i) => {
    const x = M + i * (cw + gap);
    panel(s, x, TOP - 0.05, cw, 4.15, { border: i === 0 ? P.border : P.bad, width: i === 0 ? 0.75 : 1.25, name: `card ${id}` });
    t(s, [{ text: id + "  ", options: { fontFace: MONO, color: P.muted } }, { text: kind, options: { color: i === 0 ? P.ink : P.bad } }],
      { x: x + 0.3, y: TOP + 0.15, w: cw - 0.6, h: 0.42, fontSize: 18, bold: true, objectName: `kind ${id}` });
    t(s, what, { x: x + 0.3, y: TOP + 0.6, w: cw - 0.6, h: 0.4, fontSize: 16, color: P.accent, objectName: `what ${id}` });
    bullets(s, items, x + 0.3, TOP + 1.15, cw - 0.6, 2.0, { size: 14, space: 8 });
    t(s, so, { x: x + 0.3, y: TOP + 3.2, w: cw - 0.6, h: 0.75, fontSize: 14, color: P.muted, valign: "top", objectName: `so ${id}` });
  });
  t(s, [{ text: "对照组  ", options: { bold: true, color: P.muted } },
    { text: `同样三例，Landlock（Linux 6.8，ABI 4）全部拦住：所以差距不在“能不能拦住越界”，在${pages("gap")}`, options: { color: P.ink } }],
  { x: M, y: 6.3, w: CW, h: 0.38, fontSize: 15, objectName: "control" });
}

// A8 demo recording
{
  const s = appendix("A8", "演示录屏：3 分 40 秒，五幕，QEMU 实录",
    "录屏由录下的日志用代码合成，终端输出逐字未改，只调整了节奏，画面上有注明。scripted 版，未接模型。\n复现：demo/record.py 录制（12 项自动检查）→ demo/render.py 渲染。录屏文件不进 git，在 demo/out/。");
  const video = path.join(__dirname, "..", "demo", "out", "x-agentos-demo.mp4");
  const cover = path.join(__dirname, "..", "demo", "out", "x-agentos-demo.cover.png");
  const vw = 8.4;
  const vh = vw * 9 / 16;
  if (fs.existsSync(video)) {
    s.addMedia({ type: "video", path: video, x: M, y: TOP - 0.1, w: vw, h: vh,
      cover: fs.existsSync(cover) ? "data:image/png;base64," + fs.readFileSync(cover).toString("base64") : undefined,
      objectName: "demo video" });
  } else {
    panel(s, M, TOP - 0.1, vw, vh, { name: "video placeholder" });
    t(s, "demo/out/x-agentos-demo.mp4 不存在：先跑 demo/record.py 和 demo/render.py，再重新生成这份 PPT",
      { x: M + 0.4, y: TOP - 0.1, w: vw - 0.8, h: vh, fontSize: 16, color: P.muted, align: "center", valign: "middle",
        objectName: "video missing" });
  }
  const rx = M + vw + 0.35;
  const acts = [["1", "身份", "越界被内核拒绝"], ["2", "撤销", "只收权，不杀进程"], ["插页", "对照", "0/7 对 8/8"],
    ["3", "事务", "清单里只有 DEMO.md"], ["4", "人工控制", "提交，再回滚"], ["5", "误删撤回", "rm -rf 之后逐字节找回"]];
  acts.forEach(([n, name, what], i) => {
    const y = TOP - 0.1 + i * 0.68;
    t(s, n, { x: rx, y, w: 0.6, h: 0.55, fontFace: MONO, fontSize: n.length > 1 ? 11 : 15, bold: true, color: P.accent,
      valign: "middle", objectName: `act ${i + 1}` });
    t(s, [{ text: name + "  ", options: { bold: true, color: P.ink } }, { text: what, options: { color: P.muted } }],
      { x: rx + 0.65, y, w: R - rx - 0.65, h: 0.55, fontSize: 14, valign: "middle", objectName: `act text ${i + 1}` });
  });
  source(s, "出处：demo/out/x-agentos-demo.mp4（1080p，H.264）；demo/demo-plan.md。终端输出逐字未改，只调了节奏", 6.72);
}

// A9 "they are both hooks"
{
  const s = appendix("A9", "“都是钩子，跟 Landlock 有什么不同？”", [
    "先爽快承认：钩子这一层就应该一样，文件操作就在那几处；删、建、改名、改属性的规则是照 Landlock 补齐的，不算创新。",
    "SELinux 和 AppArmor 也挂在同一套安全模块钩子上，没人说 SELinux 只是另一种 AppArmor。决定一个安全模型的是：钩子问的是谁、答案能不能变、除了放行和拒绝还有没有第三种结果。",
    "不要说 Landlock 原理上做不到撤销：它的模型是进程不可逆地限制自己，目标本来就不是从外部撤销。",
  ].join("\n"));
  const cols = [
    ["相同", P.muted, P.border, [
      "拦截点：文件操作就在那几处，两边挂在同一批位置",
      "规则：删、建、改名、链接、改属性照搬 Landlock；改名不扩权即 REFER",
    ]],
    ["不同", P.accent, P.accent, [
      "钩子问谁：进程给自己设的规则 ↔ 委托方授予的 Agent 任务",
      "答案能否变：设好不能改、已打开的收不回 ↔ 一条 REVOKE，已打开的一起失效",
      "结果：放行或拒绝 ↔ 多一种：暂存，人看过再提交或回滚",
      "执行：按路径 ↔ 按镜像 SHA-256",
    ]],
    ["Landlock 更强", P.blue, P.border, [
      "十几种细分权限，能只许删不许写",
      "在父目录锁内判定，判断和操作是原子的",
      "禁止 mount、pivot_root",
      "主线内核多年，有 kselftest 和大量真实使用",
    ]],
  ];
  const gap = 0.3;
  const widths = [3.2, 5.2, CW - 3.2 - 5.2 - gap * 2];
  let x = M;
  cols.forEach(([name, color, border, items], i) => {
    panel(s, x, TOP - 0.1, widths[i], 3.6, { border, width: i === 1 ? 1.5 : 0.75, name: `column ${i + 1}` });
    t(s, name, { x: x + 0.3, y: TOP + 0.1, w: widths[i] - 0.6, h: 0.42, fontSize: 19, bold: true, color,
      objectName: `column title ${i + 1}` });
    bullets(s, items, x + 0.3, TOP + 0.7, widths[i] - 0.6, 2.7, { size: 15, space: 8 });
    x += widths[i] + gap;
  });
  t(s, "钩子一样，因为文件操作就在那几个地方；不一样的是钩子背后问的对象。", { x: M, y: 5.85, w: CW, h: 0.4,
    fontSize: 18, bold: true, objectName: "one liner" });
}

// ------------------------------------------------------------------ write

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  const zip = await JSZip.loadAsync(fs.readFileSync(OUT));
  const file = "ppt/theme/theme1.xml";
  let xml = await zip.file(file).async("string");
  xml = xml.replace(/<a:ea typeface=""\/>/g, `<a:ea typeface="${SANS}"/>`)
    .replace(/<a:font script="Hans" typeface="[^"]*"\/>/g, `<a:font script="Hans" typeface="${SANS}"/>`);
  zip.file(file, xml);
  const clean = new JSZip();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir) clean.file(name, await entry.async("nodebuffer"), { createFolders: false });
  }
  fs.writeFileSync(OUT, await clean.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log(OUT);
})();
