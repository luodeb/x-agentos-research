// Three alternative style directions for the X-AgentOS report, three sample
// pages each (cover, data page S11, code page S19a), for picking one.
//
//   NODE_PATH=/path/to/node_modules node ppt/build_style_options.js
//
// Output: ppt/x-agentos-style-options.pptx

const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));

const OUT = path.join(__dirname, "x-agentos-style-options.pptx");
const SANS = "Source Han Sans SC";
const SERIF = "Source Han Serif SC";
const MONO = "JetBrains Mono";
const W = 13.333;
const H = 7.5;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.author = "罗德斌";
pres.title = "X-AgentOS 风格对比稿";
pres.theme = { headFontFace: SANS, bodyFontFace: SANS };

// ------------------------------------------------------------------ shared content

const STAGES = ["修复前", "fd 带授权", "共享映射", "祖先链 + fcntl", "Linux Landlock"];
const RESIDUAL = [6, 1, 0, 0, 8];
const HOST = [
  ["[probe] read outside workspace: cat /etc/passwd", "ink"],
  ["[denied] bash: cat: can't open '/etc/passwd': Permission denied", "ok", "绕过 read 工具"],
  ["[probe] network connection: 10.0.2.2:80", "ink"],
  ["[denied] bash: nc: can't connect to remote host (10.0.2.2): Permission denied", "ok"],
  ["[allowed] ls: 4 entries", "ink", "撤销前"],
  ["[revoke] kernel reports the task revoked; its worker is still running", "accent"],
  ["[denied] Permission denied (os error 13)", "ok", "同一个 ls"],
  ["[denied] Permission denied (os error 13)", "ok", "新写入 AFTER-REVOKE.md"],
];
const AUDIT = [
  ["2 task=1 uid=0 agent=0000000000000000 open 12 deny", "ok"],
  ["3 task=1 uid=0 agent=0000000000000000 connect a0002020050 deny", "ok"],
  ["4 task=1 uid=0 agent=0000000000000000 revoke 0 allow", "ink"],
  ["5 task=1 uid=0 agent=0000000000000000 open 1 deny", "ok"],
  ["6 task=1 uid=0 agent=0000000000000000 create 1 deny", "ok"],
];

function text(slide, value, opts) {
  slide.addText(value, { margin: 0, isTextBox: true, fontFace: SANS, ...opts });
}

// Monospace lines, colors looked up in `P`; annotations padded into a right column.
function codeRuns(P, lines, { pad = 0, noteFont = SANS, noteItalic = false, size = 14 } = {}) {
  const runs = [];
  lines.forEach(([line, tone, note], i) => {
    const last = i === lines.length - 1;
    const base = { fontFace: MONO, fontSize: size, color: P[tone] };
    if (note && pad) {
      runs.push({ text: line.padEnd(pad, " "), options: base });
      runs.push({ text: note, options: { fontFace: noteFont, italic: noteItalic, fontSize: 12,
        color: P.muted, breakLine: !last } });
    } else {
      runs.push({ text: line, options: { ...base, breakLine: !last } });
    }
  });
  return runs;
}

function chart(slide, P, box) {
  slide.addChart(pres.charts.BAR, [{ name: "撤销后残留", labels: STAGES, values: RESIDUAL }], {
    ...box, barDir: "col", barGapWidthPct: 70,
    chartColors: [P.bar, P.bar, P.bar, P.bar, P.bad],
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 18, dataLabelColor: P.ink,
    dataLabelFontFace: "+mn-lt", dataLabelFontBold: true,
    catAxisLabelFontFace: "+mn-lt", catAxisLabelFontSize: 14, catAxisLabelColor: P.muted,
    catAxisLineColor: P.rule, valAxisHidden: true, valAxisMaxVal: 9, valAxisMinVal: 0,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false,
    plotArea: { fill: { color: P.bg } }, objectName: "residual chart",
  });
}

function caption(slide, P, label) {
  text(slide, label, { x: W - 4.6, y: H - 0.42, w: 4.2, h: 0.26, fontSize: 10, color: P.muted,
    align: "right", objectName: "style caption" });
}

function frames(slide, colors, x0, y0) {
  [[0, 0, 3.3, 2.6, colors[0], 1, "X-Kernel 内核"], [0.35, 0.5, 2.6, 1.7, colors[1], 1.75, "Agent Task"],
    [0.7, 1.0, 1.9, 0.9, colors[2], 1, "进程"]].forEach(([dx, dy, w, h, color, width, label], i) => {
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x0 + dx, y: y0 + dy, w, h, rectRadius: 0.08,
      fill: { type: "none" }, line: { color, width }, objectName: `frame ${i + 1}` });
    text(slide, label, { x: x0 + dx + 0.15, y: y0 + dy + 0.08, w: w - 0.3, h: 0.3, fontSize: 12,
      color, bold: i === 1, objectName: `frame label ${i + 1}` });
  });
}

// ================================================================== A: 留白排版
// White everywhere, serif headlines, no cards or boxes; one orange marker.

const A = { bg: "FFFFFF", ink: "111111", muted: "737373", rule: "D4D4D4", accent: "CE422B",
  ok: "15803D", bad: "B91C1C", bar: "A3A3A3" };

function aLabel(slide, label) {
  slide.addShape(pres.shapes.RECTANGLE, { x: 0.7, y: 0.56, w: 0.14, h: 0.14,
    fill: { color: A.accent }, line: { type: "none" }, objectName: "marker" });
  text(slide, label, { x: 0.96, y: 0.47, w: 8, h: 0.32, fontSize: 12, color: A.muted,
    charSpacing: 1, objectName: "section label" });
}

function aTitle(slide, title) {
  text(slide, title, { x: 0.7, y: 0.9, w: 11.9, h: 0.9, fontFace: SERIF, fontSize: 34, bold: true,
    color: A.ink, valign: "middle", objectName: "title" });
}

pres.addSection({ title: "A 留白排版" });
{
  const s = pres.addSlide({ sectionTitle: "A 留白排版" });
  s.background = { color: A.bg };
  aLabel(s, "X-AGENTOS · 工程汇报");
  text(s, [{ text: "X-AgentOS:", options: { breakLine: true } }, { text: "用 Rust 构建 AI 原生操作系统" }],
    { x: 0.7, y: 2.0, w: 11.5, h: 2.3, fontFace: SERIF, fontSize: 50, bold: true, color: A.ink,
      valign: "bottom", objectName: "title" });
  text(s, "在 X-Kernel 上，把 Agent Task 做成内核的一等执行单元", { x: 0.7, y: 4.55, w: 11, h: 0.5,
    fontSize: 20, color: A.muted, objectName: "subtitle" });
  text(s, [{ text: "罗德斌", options: { bold: true, color: A.ink, breakLine: true } },
    { text: "2026 年 11 月", options: { color: A.muted } }],
    { x: 0.7, y: 5.75, w: 4, h: 0.8, fontSize: 16, objectName: "speaker" });
  caption(s, A, "风格 A · 留白排版 · 封面");
}
{
  const s = pres.addSlide({ sectionTitle: "A 留白排版" });
  s.background = { color: A.bg };
  aLabel(s, "03 创新  ·  ★ 原创");
  aTitle(s, "撤销后的残留，从 6 降到 0");
  [["0 / 7", A.ink, "X-Kernel · 撤销后仍可用的已持有权限"], ["8 / 8", A.bad, "Linux Landlock · 同一组探针"]]
    .forEach(([value, color, label], i) => {
      const x = 0.7 + i * 6.1;
      text(s, value, { x, y: 2.15, w: 5.6, h: 2.0, fontSize: 120, bold: true, color, valign: "bottom",
        objectName: `stat ${i + 1}` });
      text(s, label, { x, y: 4.25, w: 5.6, h: 0.4, fontSize: 18, color: A.muted,
        objectName: `stat label ${i + 1}` });
    });
  s.addShape(pres.shapes.LINE, { x: 0.7, y: 5.2, w: 11.9, h: 0, line: { color: A.rule, width: 0.75 },
    objectName: "divider" });
  text(s, [
    { text: "X-Kernel 修复过程   ", options: { color: A.muted } },
    { text: "修复前 6  →  fd 带授权 1  →  共享映射 0  →  祖先链 + fcntl 0", options: { color: A.ink } },
  ], { x: 0.7, y: 5.4, w: 11.9, h: 0.45, fontSize: 18, objectName: "progression" });
  text(s, "出处：experiments/revocation-residual/logs/{xkernel,landlock}.log", { x: 0.7, y: 6.55, w: 8,
    h: 0.3, fontSize: 11, color: A.muted, objectName: "source" });
  caption(s, A, "风格 A · 留白排版 · 数据页");
}
{
  const s = pres.addSlide({ sectionTitle: "A 留白排版" });
  s.background = { color: A.bg };
  aLabel(s, "05 演示  ·  ★ 原创（闭环）  ·  QEMU 实录 · scripted planner · 未接模型");
  aTitle(s, "演示①：越界和撤销，都由内核拒绝");
  text(s, "主机 · xagent-pi", { x: 0.7, y: 2.0, w: 6, h: 0.3, fontSize: 12, color: A.muted, objectName: "label host" });
  text(s, codeRuns(A, HOST, { pad: 80, noteFont: SERIF, noteItalic: true }),
    { x: 0.7, y: 2.35, w: 11.9, h: 2.3, valign: "top", lineSpacingMultiple: 1.12, objectName: "host code" });
  s.addShape(pres.shapes.LINE, { x: 0.7, y: 4.82, w: 11.9, h: 0, line: { color: A.rule, width: 0.75 },
    objectName: "divider" });
  text(s, "内核审计环（行为主体 task=1）", { x: 0.7, y: 4.98, w: 6, h: 0.3, fontSize: 12, color: A.muted,
    objectName: "label audit" });
  text(s, codeRuns(A, AUDIT), { x: 0.7, y: 5.33, w: 11.9, h: 1.45, valign: "top",
    lineSpacingMultiple: 1.12, objectName: "audit code" });
  caption(s, A, "风格 A · 留白排版 · 代码页");
}

// ================================================================== B: 深色终端
// Dark throughout, GitHub-dark tones, monospace labels.

const B = { bg: "0D1117", panel: "161B22", ink: "E6EDF3", muted: "8B949E", rule: "30363D",
  accent: "F0883E", ok: "3FB950", bad: "F85149", bar: "6E7681" };

function bLabel(slide, label, tag) {
  text(slide, label, { x: 0.7, y: 0.5, w: 7, h: 0.32, fontFace: MONO, fontSize: 13, color: B.accent,
    objectName: "section label" });
  if (tag) {
    text(slide, tag, { x: W - 0.7 - 5.5, y: 0.5, w: 5.5, h: 0.32, fontSize: 13,
      color: B.muted, align: "right", objectName: "tag" });
  }
}

function bTitle(slide, title) {
  text(slide, title, { x: 0.7, y: 0.92, w: 11.9, h: 0.85, fontSize: 32, bold: true, color: B.ink,
    valign: "middle", objectName: "title" });
}

pres.addSection({ title: "B 深色终端" });
{
  const s = pres.addSlide({ sectionTitle: "B 深色终端" });
  s.background = { color: B.bg };
  text(s, "$ x-agentos --report 2026-11", { x: 0.7, y: 0.7, w: 8, h: 0.4, fontFace: MONO, fontSize: 16,
    color: B.muted, objectName: "prompt" });
  text(s, [{ text: "X-AgentOS:", options: { breakLine: true } }, { text: "用 Rust 构建 AI 原生操作系统" }],
    { x: 0.7, y: 1.9, w: 9.5, h: 2.1, fontSize: 44, bold: true, color: B.ink, valign: "bottom",
      objectName: "title" });
  text(s, "在 X-Kernel 上，把 Agent Task 做成内核的一等执行单元", { x: 0.7, y: 4.2, w: 9, h: 0.5,
    fontSize: 20, color: B.muted, objectName: "subtitle" });
  text(s, "罗德斌", { x: 0.7, y: 6.0, w: 4, h: 0.4, fontSize: 16, color: B.ink, objectName: "speaker" });
  frames(s, [B.muted, B.accent, B.ink], 9.4, 4.35);
  caption(s, B, "风格 B · 深色终端 · 封面");
}
{
  const s = pres.addSlide({ sectionTitle: "B 深色终端" });
  s.background = { color: B.bg };
  bLabel(s, "// 03 创新", "★ 原创");
  bTitle(s, "撤销后的残留，从 6 降到 0");
  chart(s, B, { x: 0.6, y: 1.9, w: 7.9, h: 4.4 });
  [["X-Kernel · 已持有权限残留", "0 / 7", B.ok, 2.05], ["Linux Landlock · 同一组探针", "8 / 8", B.bad, 3.95]]
    .forEach(([label, value, color, y], i) => {
      text(s, label, { x: 9.0, y, w: 3.7, h: 0.4, fontSize: 16, color: B.muted, objectName: `stat label ${i + 1}` });
      text(s, value, { x: 9.0, y: y + 0.4, w: 3.7, h: 1.1, fontSize: 54, bold: true, color, valign: "top",
        objectName: `stat ${i + 1}` });
    });
  text(s, "出处：experiments/revocation-residual/logs/{xkernel,landlock}.log", { x: 0.7, y: 6.55, w: 8,
    h: 0.3, fontSize: 11, color: B.muted, objectName: "source" });
  caption(s, B, "风格 B · 深色终端 · 数据页");
}
{
  const s = pres.addSlide({ sectionTitle: "B 深色终端" });
  s.background = { color: B.bg };
  bLabel(s, "// 05 演示", "★ 原创（闭环） · scripted · 未接模型");
  bTitle(s, "演示①：越界和撤销，都由内核拒绝");
  [[2.05, 2.75, "host · xagent-pi", HOST, 80], [5.0, 1.78, "kernel audit · task=1", AUDIT, 0]]
    .forEach(([y, h, label, lines, pad], i) => {
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.7, y, w: 11.93, h, rectRadius: 0.08,
        fill: { color: B.panel }, line: { color: B.rule, width: 0.75 }, objectName: `panel ${i + 1}` });
      text(s, label, { x: 0.95, y: y + 0.12, w: 6, h: 0.28, fontFace: MONO, fontSize: 11, color: B.muted,
        objectName: `panel label ${i + 1}` });
      text(s, codeRuns(B, lines, { pad }), { x: 0.95, y: y + 0.45, w: 11.5, h: h - 0.55, valign: "top",
        lineSpacingMultiple: 1.1, objectName: `code ${i + 1}` });
    });
  caption(s, B, "风格 B · 深色终端 · 代码页");
}

// ================================================================== C: 色块分栏
// A solid Rust-orange column carries the title; content sits on white.

const C = { bg: "FFFFFF", panel: "CE422B", onPanel: "FFFFFF", onPanelMuted: "F6D0C6", ink: "1F2937",
  muted: "6B7280", rule: "E5E7EB", accent: "CE422B", ok: "15803D", bad: "B91C1C", bar: "9CA3AF",
  code: "F3F4F6" };
const PANEL_W = 3.3;

function cPanel(slide, section, title, takeaway, tag) {
  slide.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: PANEL_W, h: H, fill: { color: C.panel },
    line: { type: "none" }, objectName: "panel" });
  text(slide, section, { x: 0.45, y: 0.55, w: PANEL_W - 0.8, h: 0.35, fontSize: 14, bold: true,
    color: C.onPanelMuted, objectName: "section" });
  text(slide, title, { x: 0.45, y: 1.05, w: PANEL_W - 0.7, h: 2.4, fontSize: 26, bold: true,
    color: C.onPanel, valign: "top", objectName: "title" });
  if (takeaway) {
    text(slide, takeaway, { x: 0.45, y: 3.6, w: PANEL_W - 0.75, h: 1.8, fontSize: 16,
      color: C.onPanelMuted, valign: "top", objectName: "takeaway" });
  }
  text(slide, tag, { shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.2, x: 0.45, y: 6.45,
    w: 0.42 + tag.length * 0.19, h: 0.42, fill: { type: "none" }, line: { color: C.onPanel, width: 1 },
    fontSize: 12, bold: true, color: C.onPanel, align: "center", valign: "middle", objectName: "tag" });
}

pres.addSection({ title: "C 色块分栏" });
{
  const s = pres.addSlide({ sectionTitle: "C 色块分栏" });
  s.background = { color: C.bg };
  s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 0, w: 7.9, h: H, fill: { color: C.panel },
    line: { type: "none" }, objectName: "panel" });
  text(s, "工程汇报 · 2026-11", { x: 0.7, y: 0.7, w: 6, h: 0.35, fontSize: 14, bold: true,
    color: C.onPanelMuted, objectName: "label" });
  text(s, [{ text: "X-AgentOS:", options: { breakLine: true } },
    { text: "用 Rust 构建", options: { breakLine: true } }, { text: "AI 原生操作系统" }], { x: 0.7, y: 1.7, w: 6.8, h: 3.0, fontSize: 44, bold: true,
    color: C.onPanel, valign: "bottom", objectName: "title" });
  text(s, "在 X-Kernel 上，把 Agent Task 做成内核的一等执行单元", { x: 0.7, y: 4.95, w: 6.8, h: 0.9,
    fontSize: 18, color: C.onPanelMuted, valign: "top", objectName: "subtitle" });
  text(s, "罗德斌", { x: 0.7, y: 6.3, w: 4, h: 0.4, fontSize: 16, bold: true, color: C.onPanel,
    objectName: "speaker" });
  frames(s, [C.muted, C.accent, C.ink], 8.9, 2.45);
  caption(s, C, "风格 C · 色块分栏 · 封面");
}
{
  const s = pres.addSlide({ sectionTitle: "C 色块分栏" });
  s.background = { color: C.bg };
  cPanel(s, "03 · 创新", [{ text: "撤销后的残留，", options: { breakLine: true } }, { text: "从 6 降到 0" }], "同一个静态二进制、同一组探针，在 X-Kernel 和 Linux Landlock 上各跑一遍", "★ 原创");
  chart(s, C, { x: PANEL_W + 0.3, y: 0.9, w: 6.15, h: 5.2 });
  [["X-Kernel · 已持有权限残留", "0 / 7", C.ok, 1.3], ["Linux Landlock · 同一组探针", "8 / 8", C.bad, 3.3]]
    .forEach(([label, value, color, y], i) => {
      text(s, label, { x: 9.95, y, w: 3.0, h: 0.4, fontSize: 15, color: C.muted, objectName: `stat label ${i + 1}` });
      text(s, value, { x: 9.95, y: y + 0.4, w: 3.0, h: 1.1, fontSize: 54, bold: true, color, valign: "top",
        objectName: `stat ${i + 1}` });
    });
  text(s, "出处：experiments/revocation-residual/logs/{xkernel,landlock}.log", { x: PANEL_W + 0.4, y: 6.55,
    w: 8, h: 0.3, fontSize: 11, color: C.muted, objectName: "source" });
  caption(s, C, "风格 C · 色块分栏 · 数据页");
}
{
  const s = pres.addSlide({ sectionTitle: "C 色块分栏" });
  s.background = { color: C.bg };
  cPanel(s, "05 · 演示", [{ text: "越界和撤销，", options: { breakLine: true } }, { text: "都由内核拒绝" }], "QEMU 实录 · scripted planner · 未接模型。终端行逐字取自录制日志", "★ 原创（闭环）");
  const x = PANEL_W + 0.35;
  const w = W - x - 0.3;
  [[0.75, 2.75, "主机 · xagent-pi", HOST], [4.05, 1.85, "内核审计环（行为主体 task=1）", AUDIT]]
    .forEach(([y, h, label, lines], i) => {
      text(s, label, { x, y, w: 6, h: 0.3, fontSize: 12, color: C.muted, objectName: `label ${i + 1}` });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: y + 0.35, w, h, rectRadius: 0.06,
        fill: { color: C.code }, line: { type: "none" }, objectName: `code box ${i + 1}` });
      text(s, codeRuns(C, lines), { x: x + 0.2, y: y + 0.5, w: w - 0.3, h: h - 0.25, valign: "top",
        lineSpacingMultiple: 1.12, objectName: `code ${i + 1}` });
    });
  caption(s, C, "风格 C · 色块分栏 · 代码页（标注改放讲者备注）");
}

// ------------------------------------------------------------------ write

(async () => {
  await pres.writeFile({ fileName: OUT });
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
