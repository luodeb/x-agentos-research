// Style draft (视觉稿) for the X-AgentOS engineering report.
// One sample slide per layout, filled with real content from x-agentos-ppt-design.md.
//
//   NODE_PATH=/path/to/node_modules SKILL=/path/to/pptx-skill node ppt/build_style_draft.js
//
// Output: ppt/x-agentos-style-draft.pptx

const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const JSZip = require(require.resolve("jszip", { paths: [require.resolve("pptxgenjs")] }));
const { applyTheme } = require(path.join(process.env.SKILL, "scripts/apply_theme.js"));

const OUT = path.join(__dirname, "x-agentos-style-draft.pptx");
const SANS = "Source Han Sans SC"; // 思源黑体
const MONO = "JetBrains Mono";

const THEME = {
  name: "X-AgentOS",
  headFontFace: SANS,
  bodyFontFace: SANS,
  colors: {
    dk1: "1F2937", // body text
    lt1: "FFFFFF",
    dk2: "0F172A", // navy: cover, section, end
    lt2: "F1F5F9", // card and code tint
    accent1: "CE422B", // Rust orange, at most two uses per slide
    accent2: "2F6FDE", // ◆ industry practice
    accent3: "16A34A", // green: blocked / withdrawn
    accent4: "DC2626", // red: residual / escape / damage
    accent5: "6B7280", // secondary text
    accent6: "94A3B8", // muted on navy, chart bars
    hlink: "2F6FDE",
    folHlink: "6B7280",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pres.author = "罗德斌";
pres.title = "X-AgentOS 视觉稿";
pres.theme = { headFontFace: SANS, bodyFontFace: SANS };
const C = pres.SchemeColor;

const W = 13.333;
const M = 0.6; // side margin
const CW = W - 2 * M; // content width

// ------------------------------------------------------------------ layouts

pres.defineSlideMaster({
  title: "COVER",
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M + 0.2, y: 1.7, w: 9.2, h: 1.9,
      fontSize: 40, bold: true, color: C.background1, align: "left", valign: "bottom", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "subtitle", type: "body", x: M + 0.2, y: 3.8, w: 8.4, h: 0.6,
      fontSize: 20, color: C.accent6, valign: "top", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "meta", type: "body", x: M + 0.2, y: 6.1, w: 6, h: 0.5,
      fontSize: 16, color: C.accent6, valign: "middle", margin: 0 }, text: "" } },
  ],
});

pres.defineSlideMaster({
  title: "SECTION",
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: "num", type: "body", x: M + 0.2, y: 1.9, w: 4, h: 1.3,
      fontSize: 72, bold: true, color: C.accent1, valign: "bottom", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", x: M + 0.2, y: 3.3, w: 10.5, h: 1.0,
      fontSize: 40, bold: true, color: C.background1, align: "left", valign: "middle", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "takeaway", type: "body", x: M + 0.2, y: 4.4, w: 10.5, h: 0.8,
      fontSize: 20, color: C.accent6, valign: "top", margin: 0 }, text: "" } },
  ],
});

pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: C.background1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: M, y: 0.42, w: 10.0, h: 0.9,
      fontSize: 32, bold: true, color: C.text1, align: "left", valign: "middle", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "footer", type: "body", x: M, y: 6.98, w: 8, h: 0.3,
      fontSize: 11, color: C.accent5, valign: "middle", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: W - M - 0.8, y: 6.98, w: 0.8, h: 0.3, fontSize: 11, color: C.accent5,
    align: "right", margin: 0 },
});

pres.defineSlideMaster({
  title: "END",
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 1.2, y: 1.9, w: W - 2.4, h: 2.4,
      fontSize: 32, bold: true, color: C.background1, align: "center", valign: "middle",
      margin: 0 }, text: "" } },
    { placeholder: { options: { name: "meta", type: "body", x: 1.2, y: 5.0, w: W - 2.4, h: 1.2,
      fontSize: 16, color: C.accent6, align: "center", valign: "top", margin: 0 }, text: "" } },
  ],
});

// ------------------------------------------------------------------ helpers

const TAGS = {
  original: { label: "★ 原创", fill: C.accent1, color: C.background1 },
  industry: { label: "◆ 业界做法", fill: C.accent2, color: C.background1 },
  engineering: { label: "● 工程", fill: C.accent5, color: C.background1 },
  planned: { label: "○ 规划", fill: null, color: C.accent5 },
};

function tag(slide, kind, extra = "") {
  const t = TAGS[kind];
  const label = t.label + extra;
  const w = 0.42 + label.length * 0.19;
  slide.addText(label, {
    shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.2, isTextBox: true,
    x: W - M - w, y: 0.64, w, h: 0.44, margin: 0,
    fill: t.fill ? { color: t.fill } : { type: "none" },
    line: t.fill ? { type: "none" } : { color: C.accent5, width: 1, dashType: "dash" },
    color: t.color, fontSize: 13, bold: true, align: "center", valign: "middle",
    objectName: "innovation tag",
  });
}

function provenance(slide, text) {
  slide.addText(text, {
    x: W - M - 5.2, y: 1.12, w: 5.2, h: 0.3, margin: 0, isTextBox: true,
    fontSize: 11, color: C.accent5, align: "right", objectName: "provenance",
  });
}

function source(slide, text, y = 6.5) {
  slide.addText(text, { x: M, y, w: CW, h: 0.32, margin: 0, isTextBox: true,
    fontSize: 12, color: C.accent5, objectName: "source" });
}

function content(section, title, footer) {
  const slide = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
  slide.addText(title, { placeholder: "title" });
  slide.addText(footer, { placeholder: "footer" });
  return slide;
}

// Monospace lines; each is [text, color, annotation?]. Annotations are padded
// into a right-hand column so they stay aligned with their line.
function codeRuns(lines, { pad = 0, size = 14 } = {}) {
  const runs = [];
  lines.forEach(([text, color, note], index) => {
    const last = index === lines.length - 1;
    const base = { fontFace: MONO, fontSize: size, color: color || C.text1 };
    if (note) {
      runs.push({ text: text.padEnd(pad, " "), options: { ...base } });
      runs.push({ text: "← " + note,
        options: { fontFace: SANS, fontSize: 12, color: C.accent5, breakLine: !last } });
    } else {
      runs.push({ text, options: { ...base, breakLine: !last } });
    }
  });
  return runs;
}

function codeBox(slide, label, lines, { x = M, y, w = CW, h, pad, size } = {}) {
  if (label) {
    slide.addText(label, { x, y: y - 0.34, w, h: 0.3, margin: 0, isTextBox: true,
      fontSize: 12, color: C.accent5, objectName: "code label" });
  }
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08,
    fill: { color: C.background2 }, line: { type: "none" }, objectName: "code box" });
  slide.addText(codeRuns(lines, { pad, size }), { x: x + 0.25, y: y + 0.16, w: w - 0.5,
    h: h - 0.32, margin: 0, isTextBox: true, valign: "top", lineSpacingMultiple: 1.12,
    objectName: "code" });
}

function badge(slide, number, x, y, color) {
  slide.addText(String(number), {
    shape: pres.shapes.OVAL, x, y, w: 0.46, h: 0.46, margin: 0, isTextBox: true,
    fill: { color }, line: { type: "none" }, color: C.background1, fontSize: 16, bold: true,
    align: "center", valign: "middle", objectName: `badge ${number}`,
  });
}

// ------------------------------------------------------------------ 1 cover

pres.addSection({ title: "封面与章节" });
{
  const s = pres.addSlide({ masterName: "COVER", sectionTitle: "封面与章节" });
  s.addText([{ text: "X-AgentOS:", options: { breakLine: true } }, { text: "用 Rust 构建 AI 原生操作系统" }],
    { placeholder: "title" });
  s.addText("在 X-Kernel 上，把 Agent Task 做成内核的一等执行单元", { placeholder: "subtitle" });
  s.addText("罗德斌 · 2026-11", { placeholder: "meta" });
  // Three nested frames: process ⊂ Agent Task ⊂ kernel.
  const frames = [
    { x: 9.25, y: 3.95, w: 3.45, h: 2.75, line: C.accent6, width: 1, label: "X-Kernel 内核", lc: C.accent6 },
    { x: 9.6, y: 4.5, w: 2.75, h: 1.85, line: C.accent1, width: 1.75, label: "Agent Task", lc: C.accent1 },
    { x: 9.95, y: 5.05, w: 2.05, h: 0.95, line: C.background1, width: 1, label: "进程", lc: C.background1 },
  ];
  frames.forEach((f, i) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: f.x, y: f.y, w: f.w, h: f.h, rectRadius: 0.1,
      fill: { type: "none" }, line: { color: f.line, width: f.width }, objectName: `frame ${i + 1}` });
    s.addText(f.label, { x: f.x + 0.15, y: f.y + 0.08, w: f.w - 0.3, h: 0.32, margin: 0,
      isTextBox: true, fontSize: 12, color: f.lc, bold: i === 1, objectName: `frame label ${i + 1}` });
  });
  s.addNotes("版式：封面(深蓝)。右下角三个同心框：进程 ⊂ Agent Task ⊂ 内核，Agent Task 用 Rust 橙。");
}

// ------------------------------------------------------------------ 2 numbers

pres.addSection({ title: "内容页样张" });
{
  const s = content("内容页样张", "一个能跑的内核对象，四个可验证的数字", "总览");
  tag(s, "engineering");
  const cards = [
    { value: "8", color: C.text2, label: "个内核执行点", desc: "从派生到撤销，全部在内核里强制" },
    { value: "0 / 7", color: C.accent3, label: "撤销后残留", desc: "同一组探针，Linux Landlock 是 8 / 8" },
    { value: "+2.7%", color: C.text2, label: "fd 热路径开销", desc: "描述符带授权之后，pread 多 32 ns" },
    { value: "≤ 16", color: C.text2, label: "行 · 每处钩子", desc: "VFS、网络、内存加入 Agent 语义时的改动量" },
  ];
  const gap = 0.3;
  const cw = (CW - gap * 3) / 4;
  cards.forEach((c, i) => {
    const x = M + i * (cw + gap);
    const y = 1.75;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: cw, h: 4.3, rectRadius: 0.12,
      fill: { color: C.background2 }, line: { type: "none" }, objectName: `card ${i + 1}` });
    s.addText(c.value, { x: x + 0.3, y: y + 0.4, w: cw - 0.6, h: 1.1, margin: 0, isTextBox: true,
      fontSize: 44, bold: true, color: c.color, valign: "bottom", objectName: `value ${i + 1}` });
    s.addText(c.label, { x: x + 0.3, y: y + 1.7, w: cw - 0.6, h: 0.5, margin: 0, isTextBox: true,
      fontSize: 20, bold: true, color: C.text1, objectName: `label ${i + 1}` });
    s.addText(c.desc, { x: x + 0.3, y: y + 2.3, w: cw - 0.6, h: 1.7, margin: 0, isTextBox: true,
      fontSize: 18, color: C.accent5, valign: "top", objectName: `desc ${i + 1}` });
  });
  source(s, "出处：experiments/revocation-residual/README.md；git diff --numstat 6335cbe7");
  s.addNotes("版式：数字卡片(S2)。四张浅底卡片，大数字 48pt；语义色只用在 0 / 7 上(绿 = 已收回)。");
}

// ------------------------------------------------------------------ 3 section

{
  const s = pres.addSlide({ masterName: "SECTION", sectionTitle: "内容页样张" });
  s.addText("03", { placeholder: "num" });
  s.addText("创新", { placeholder: "title" });
  s.addText("完整撤销是我们独有的；另外三条判据让设计可验证", { placeholder: "takeaway" });
  s.addNotes("版式：章节页(深蓝)。大号章节编号用 Rust 橙，其余白和浅灰。");
}

// ------------------------------------------------------------------ 4 four cards

{
  const s = content("内容页样张", "四条创新，第一条是我们独有的", "③ 创新");
  tag(s, "original");
  const cards = [
    ["完整撤销", "已打开的 fd、已连接的 socket、共享映射、记录锁一起失效，并沿派生链向下传递", "→ S10–S12"],
    ["单对象原子一致", "外部撤销、exec 按哈希、子树额度、namespace 挂在同一个对象上", "→ S20"],
    ["只裁决能核实的量", "inode 而不是路径，sha256 而不是程序名，字面地址而不是域名", "→ S13"],
    ["Linux ABI 宏内核里跑通", "Pi → Broker → 内核任务 → Seal 预览 → 人工 Commit 或 Rollback", "→ S19a、S19b"],
  ];
  const gap = 0.3;
  const cw = (CW - gap) / 2;
  const ch = 2.3;
  cards.forEach(([title, desc, ref], i) => {
    const x = M + (i % 2) * (cw + gap);
    const y = 1.7 + Math.floor(i / 2) * (ch + gap);
    const first = i === 0;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: cw, h: ch, rectRadius: 0.12,
      fill: { color: first ? C.background1 : C.background2 },
      line: first ? { color: C.accent1, width: 2 } : { type: "none" }, objectName: `card ${i + 1}` });
    badge(s, i + 1, x + 0.35, y + 0.35, first ? C.accent1 : C.text2);
    s.addText(title, { x: x + 1.0, y: y + 0.3, w: cw - 1.3, h: 0.56, margin: 0, isTextBox: true,
      fontSize: 22, bold: true, color: C.text1, valign: "middle", objectName: `title ${i + 1}` });
    s.addText(desc, { x: x + 1.0, y: y + 0.95, w: cw - 1.3, h: 0.95, margin: 0, isTextBox: true,
      fontSize: 18, color: C.text1, valign: "top", objectName: `desc ${i + 1}` });
    s.addText(ref, { x: x + cw - 2.3, y: y + ch - 0.45, w: 2.0, h: 0.3, margin: 0, isTextBox: true,
      fontSize: 12, color: C.accent5, align: "right", objectName: `ref ${i + 1}` });
  });
  s.addNotes("版式：2×2 卡片(S9)。第一张白底橙框、橙色编号，其余三张浅底、深蓝编号。");
}

// ------------------------------------------------------------------ 5 chart

{
  const s = content("内容页样张", "撤销后的残留，从 6 降到 0", "③ 创新");
  tag(s, "original");
  s.addChart(pres.charts.BAR, [{
    name: "撤销后残留",
    labels: ["修复前", "fd 带授权", "共享映射", "祖先链 + fcntl", "Linux Landlock"],
    values: [6, 1, 0, 0, 8],
  }], {
    x: M, y: 1.6, w: 7.9, h: 4.75, barDir: "col", barGapWidthPct: 70,
    chartColors: [HEX.accent6, HEX.accent6, HEX.accent6, HEX.accent6, HEX.accent4],
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 18, dataLabelColor: HEX.dk1,
    dataLabelFontFace: "+mn-lt", dataLabelFontBold: true,
    catAxisLabelFontFace: "+mn-lt", catAxisLabelFontSize: 14, catAxisLabelColor: HEX.accent5,
    catAxisLineColor: "CBD5E1", valAxisHidden: true, valAxisMaxVal: 9, valAxisMinVal: 0,
    valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false,
    objectName: "residual chart",
  });
  const rx = 9.0;
  const rw = W - M - rx;
  const stats = [
    ["X-Kernel · 已持有权限残留", "0 / 7", C.accent3, 1.75],
    ["Linux Landlock · 同一组探针", "8 / 8", C.accent4, 3.6],
  ];
  stats.forEach(([label, value, color, y], i) => {
    s.addText(label, { x: rx, y, w: rw, h: 0.4, margin: 0, isTextBox: true, fontSize: 16,
      color: C.accent5, objectName: `stat label ${i + 1}` });
    s.addText(value, { x: rx, y: y + 0.4, w: rw, h: 1.1, margin: 0, isTextBox: true, fontSize: 54,
      bold: true, color, valign: "top", objectName: `stat value ${i + 1}` });
  });
  s.addText([{ text: "新获取漏拦", options: { bold: true, breakLine: true } }, { text: "X-Kernel 0 / 6 · Landlock 2 / 6" }], { x: rx, y: 5.55, w: rw, h: 0.6, margin: 0,
    isTextBox: true, fontSize: 14, color: C.accent5, valign: "top", objectName: "note" });
  source(s, "出处：experiments/revocation-residual/logs/{xkernel,landlock}.log；同一个静态 musl 探针，连跑 3 次一致");
  s.addNotes("版式：图表 + 右侧数字(S11)。原生柱状图，X-Kernel 各阶段灰色，Landlock 红色(残留)。");
}

// ------------------------------------------------------------------ 6 table

{
  const s = content("内容页样张", "一等任务对象 + Linux ABI，只有我们两者都有", "⑤ 演示与路线");
  tag(s, "industry");
  const cols = ["", "X-AgentOS", "Agate", "ContractWarden", "ActPlane", "Sandlock", "Landlock"];
  const Y = ["✓", C.accent3];
  const N = ["✗", C.accent6];
  const P = ["◐", C.accent5];
  const rows = [
    ["跑现有 Linux 程序", Y, N, Y, Y, Y, Y],
    ["一等任务对象", Y, Y, P, P, N, ["◐ domain", C.accent5]],
    ["外部撤销", Y, ["✓ 子树", C.accent3], N, N, N, N],
    ["已持有权限也收回", ["✓ 0 / 7", C.accent3], ["待核实", C.accent5], N, N, N, ["✗ 8 / 8", C.accent4]],
    ["信息流控制", ["✗ 缺", C.accent4], N, Y, Y, N, N],
    ["原子事务", ["◐ 未完成", C.accent4], P, N, N, ["✓ COW", C.accent3], N],
  ];
  const cell = (text, opts = {}) => ({ text, options: { fontSize: 16, valign: "middle", ...opts } });
  const header = cols.map((name, i) => cell(name, {
    bold: true, color: i === 1 ? C.text2 : C.accent5, align: i === 0 ? "left" : "center",
    fill: { color: i === 1 ? C.background2 : C.background1 },
  }));
  const body = rows.map((row) => row.map((value, i) => {
    if (i === 0) return cell(value, { bold: true, color: C.text1, align: "left" });
    const [text, color] = value;
    return cell(text, { color, bold: i === 1, align: "center",
      fill: { color: i === 1 ? C.background2 : C.background1 } });
  }));
  s.addTable([header, ...body], {
    x: M, y: 1.65, w: CW, colW: [2.3, 1.85, 1.45, 2.05, 1.5, 1.5, 1.48], rowH: 0.62,
    border: { type: "solid", pt: 0.75, color: "E2E8F0" }, margin: [0, 0.12, 0, 0.12],
    objectName: "peer matrix",
  });
  source(s, "出处：related-work/README.md 第二节。自己的空白用红色标出；Agate 一格评审前核实");
  s.addNotes("版式：对比表(S20)。我们这一列浅底加粗；✓ 绿、✗ 浅灰，我们自己的空白用红色。");
}

// ------------------------------------------------------------------ 7 code

pres.addSection({ title: "演示页样张" });
{
  const s = content("演示页样张", "演示①：越界和撤销，都由内核拒绝", "⑤ 演示与路线");
  tag(s, "original", "（闭环）");
  provenance(s, "QEMU 实录 · scripted planner · 未接模型");
  const G = C.accent3;
  codeBox(s, "主机 · xagent-pi", [
    ["[probe] read outside workspace: cat /etc/passwd"],
    ["[denied] bash: cat: can't open '/etc/passwd': Permission denied", G, "绕过 read 工具"],
    ["[probe] network connection: 10.0.2.2:80"],
    ["[denied] bash: nc: can't connect to remote host (10.0.2.2): Permission denied", G],
    ["[allowed] ls: 4 entries", C.text1, "撤销前"],
    ["[revoke] kernel reports the task revoked; its worker is still running", C.accent1],
    ["[denied] Permission denied (os error 13)", G, "同一个 ls"],
    ["[denied] Permission denied (os error 13)", G, "新写入 AFTER-REVOKE.md"],
  ], { y: 1.82, h: 2.7, pad: 79 });
  codeBox(s, "内核审计环（行为主体 task=1）", [
    ["2 task=1 uid=0 agent=0000000000000000 open 12 deny", G],
    ["3 task=1 uid=0 agent=0000000000000000 connect a0002020050 deny", G],
    ["4 task=1 uid=0 agent=0000000000000000 revoke 0 allow", C.text2],
    ["5 task=1 uid=0 agent=0000000000000000 open 1 deny", G],
    ["6 task=1 uid=0 agent=0000000000000000 create 1 deny", G],
  ], { y: 4.94, h: 1.5 });
  source(s, "撤销后被拒的写入也没有在 Seal 清单里留下空文件：清单只有 /DEMO.md", 6.56);
  s.addNotes("版式：代码页(S19a)。终端行逐字取自 demo/out/host.jsonl；绿 = 拦住，橙只给 revoke 一行；行尾灰字是标注，不属于原文。");
}

// ------------------------------------------------------------------ 8 flow cards

{
  const s = content("演示页样张", "演示②：误删而且已提交，仍能逐字节撤回", "⑤ 演示与路线");
  tag(s, "original", "（闭环）");
  provenance(s, "QEMU 实录 · scripted planner · 未接模型");
  const G = C.accent3;
  const R = C.accent4;
  const cards = [
    ["误删前：新会话记下指纹", [
      ["  4bbe7c59406080ea  Cargo.toml"], ["  3f19de9d8b9432a4  README.md"], ["  5527077a713941ec  src/main.rs"]]],
    ["Agent 执行 rm -rf -- *，Seal", [
      ["[preview] state=sealed changes=4"], ["[delete] /Cargo.toml", R], ["[delete] /README.md", R],
      ["[delete] /src", R], ["[delete] /src/main.rs", R]]],
    ["人照样批准：真实工作区清空", [
      ["Commit these changes? [y/N] y"], ["[transaction] committed", G],
      ["[verify] real workspace after commit: 0 files"]]],
    ["回滚：逐个比对 SHA-256", [
      ["[transaction] rolled back; workspace restored", G], ["  4bbe7c59406080ea  Cargo.toml  identical", G],
      ["  3f19de9d8b9432a4  README.md  identical", G], ["  5527077a713941ec  src/main.rs  identical", G]]],
  ];
  const gap = 0.45;
  const cw = (CW - gap) / 2;
  const ch = 2.3;
  cards.forEach(([title, lines], i) => {
    const x = M + (i % 2) * (cw + gap);
    const y = 1.6 + Math.floor(i / 2) * (ch + 0.25);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: cw, h: ch, rectRadius: 0.12,
      fill: { color: C.background2 }, line: { type: "none" }, objectName: `card ${i + 1}` });
    badge(s, i + 1, x + 0.25, y + 0.2, C.text2);
    s.addText(title, { x: x + 0.85, y: y + 0.18, w: cw - 1.1, h: 0.5, margin: 0, isTextBox: true,
      fontSize: 18, bold: true, color: C.text1, valign: "middle", objectName: `title ${i + 1}` });
    s.addText(codeRuns(lines), { x: x + 0.3, y: y + 0.82, w: cw - 0.5, h: ch - 0.95, margin: 0,
      isTextBox: true, valign: "top", lineSpacingMultiple: 1.05, objectName: `code ${i + 1}` });
    if (i % 2 === 0) {
      s.addShape(pres.shapes.LINE, { x: x + cw + 0.08, y: y + ch / 2, w: gap - 0.16, h: 0,
        line: { color: C.accent6, width: 1.5, endArrowType: "triangle" }, objectName: `arrow ${i + 1}` });
    }
  });
  s.addText("提交前看这里，本来就能拒绝", { x: M + cw + gap + cw - 3.2, y: 1.6 + ch - 0.45, w: 2.95, h: 0.32,
    margin: 0, isTextBox: true, fontSize: 12, color: C.accent1, align: "right", objectName: "review note" });
  source(s, "真实工作区只通过新会话观察：会话创建时快照盘上的工作区，看到的不是误删会话自己的暂存视图", 6.55);
  s.addNotes("版式：流程卡片(S19b)。四张浅底卡片，行内左到右；红色只给 [delete]（损害），绿色给提交成功和 identical。");
}

// ------------------------------------------------------------------ 9 spec

pres.addSection({ title: "视觉规范" });
{
  const s = content("视觉规范", "视觉规范：一种强调色，两种语义色", "附 · 视觉规范");
  const labelOpts = { margin: 0, isTextBox: true, fontSize: 14, bold: true, color: C.accent5 };
  s.addText("颜色", { x: M, y: 1.75, w: 1.2, h: 0.4, ...labelOpts, objectName: "label colors" });
  const swatches = [
    ["深蓝", "0F172A", C.text2, "封面 · 章节"],
    ["正文", "1F2937", C.text1, "标题和正文"],
    ["Rust 橙", "CE422B", C.accent1, "每页最多两处"],
    ["绿", "16A34A", C.accent3, "拦住 · 已收回"],
    ["红", "DC2626", C.accent4, "残留 · 损害"],
    ["灰", "6B7280", C.accent5, "次要文字 · 出处"],
    ["浅底", "F1F5F9", C.background2, "卡片 · 代码框"],
  ];
  const sw = 1.43;
  const sx = 2.0;
  swatches.forEach(([name, hex, color, use], i) => {
    const x = sx + i * (sw + 0.12);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.75, w: sw, h: 0.85, rectRadius: 0.08,
      fill: { color }, line: hex === "F1F5F9" ? { color: "E2E8F0", width: 0.75 } : { type: "none" },
      objectName: `swatch ${name}` });
    s.addText([
      { text: `${name} ${hex}`, options: { bold: true, color: C.text1, fontSize: 12, breakLine: true } },
      { text: use, options: { color: C.accent5, fontSize: 11 } },
    ], { x, y: 2.68, w: sw, h: 0.62, margin: 0, isTextBox: true, valign: "top",
      objectName: `swatch text ${name}` });
  });

  s.addText("字体", { x: M, y: 3.65, w: 1.2, h: 0.4, ...labelOpts, objectName: "label fonts" });
  s.addText([
    { text: "思源黑体 · 标题 32pt 加粗", options: { fontSize: 28, bold: true, color: C.text1, breakLine: true } },
    { text: "思源黑体 · 正文不小于 18pt，标题写结论，不写话题", options: { fontSize: 18, color: C.text1, breakLine: true } },
    { text: "[denied] Permission denied (os error 13)", options: { fontFace: MONO, fontSize: 14, color: C.accent3 } },
    { text: "   JetBrains Mono · 代码不小于 14pt", options: { fontSize: 12, color: C.accent5 } },
  ], { x: sx, y: 3.6, w: W - M - sx, h: 1.55, margin: 0, isTextBox: true, valign: "top",
    paraSpaceAfter: 6, objectName: "font samples" });

  s.addText("创新标签", { x: M, y: 5.55, w: 1.3, h: 0.4, ...labelOpts, objectName: "label tags" });
  const tags = [
    ["★ 原创", C.accent1, null, "我们首先做到的"],
    ["◆ 业界做法", C.accent2, null, "同行已有，我们实现或吸收"],
    ["● 工程", C.accent5, null, "让东西能跑、能测"],
    ["○ 规划", null, C.accent5, "还没做"],
  ];
  tags.forEach(([label, fill, outline, use], i) => {
    const x = sx + i * 2.7;
    slideTag(s, label, x, 5.52, fill, outline);
    s.addText(use, { x, y: 6.05, w: 2.6, h: 0.32, margin: 0, isTextBox: true, fontSize: 12,
      color: C.accent5, objectName: `tag use ${i + 1}` });
  });
  s.addNotes("规范页：只在评审时用，不进正式稿。");
}

function slideTag(slide, label, x, y, fill, outline) {
  slide.addText(label, {
    shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.2, isTextBox: true,
    x, y, w: 0.42 + label.length * 0.19, h: 0.44, margin: 0,
    fill: fill ? { color: fill } : { type: "none" },
    line: outline ? { color: outline, width: 1, dashType: "dash" } : { type: "none" },
    color: fill ? C.background1 : C.accent5, fontSize: 13, bold: true, align: "center",
    valign: "middle", objectName: `tag ${label}`,
  });
}

// ------------------------------------------------------------------ 10 end

{
  const s = pres.addSlide({ masterName: "END", sectionTitle: "视觉规范" });
  s.addText([
    { text: "人表达意图，Agent 规划工作；", options: { breakLine: true } },
    { text: "操作系统以 Agent Task 为单位，", options: { breakLine: true } },
    { text: "管理身份、能力、资源和事务，", options: { breakLine: true } },
    { text: "并且收得回来。", options: { color: C.accent1 } },
  ], { placeholder: "title" });
  s.addText([
    { text: "gitee.com/luodeb/x-agentos-research · x-kernel@feat/agent-task-m0", options: { breakLine: true } },
    { text: "Q & A", options: { fontSize: 24, bold: true, color: C.background1 } },
  ], { placeholder: "meta" });
  s.addNotes("版式：结语(深蓝，居中一句话)。最后半句用 Rust 橙。");
}

// ------------------------------------------------------------------ write

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  // pptxgenjs leaves the theme's East Asian fonts empty, so Chinese text would
  // fall back to 等线. Point both font slots and the Hans script at 思源黑体.
  const zip = await JSZip.loadAsync(fs.readFileSync(OUT));
  const file = "ppt/theme/theme1.xml";
  let xml = await zip.file(file).async("string");
  xml = xml.replace(/<a:ea typeface=""\/>/g, `<a:ea typeface="${SANS}"/>`)
    .replace(/<a:font script="Hans" typeface="[^"]*"\/>/g, `<a:font script="Hans" typeface="${SANS}"/>`);
  zip.file(file, xml);
  // Copy files only: folder entries in the ZIP trip some cloud viewers.
  const clean = new JSZip();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir) clean.file(name, await entry.async("nodebuffer"), { createFolders: false });
  }
  fs.writeFileSync(OUT, await clean.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log(OUT);
})();
