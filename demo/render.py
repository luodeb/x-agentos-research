#!/usr/bin/env python3
"""Render a recorded demo (record.py output) into an MP4.

The terminal text is the recorded output, byte for byte; only its pacing is
changed (each line gets a reading time instead of the few milliseconds it took
to print). Cards are drawn with Pillow, frames are piped to ffmpeg.

    FFMPEG=/path/to/ffmpeg python3 demo/render.py
"""

import argparse
import json
import os
import re
import subprocess
import sys
import tomllib
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
W, H, FPS = 1920, 1080, 30
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")

BG = (13, 17, 23)
PANEL = (22, 27, 34)
BORDER = (48, 54, 61)
FG = (201, 209, 217)
DIM = (125, 133, 144)
RED = (248, 81, 73)
GREEN = (63, 185, 80)
ORANGE = (240, 136, 62)
YELLOW = (210, 168, 255)
CYAN = (88, 166, 255)
GOLD = (227, 179, 65)
RUST = (206, 66, 43)

CJK_REGULAR = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
CJK_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"


def face(path: str, family: str, size: int) -> ImageFont.FreeTypeFont:
    for index in range(32):
        try:
            font = ImageFont.truetype(path, size, index=index)
        except OSError:
            break
        if font.getname()[0] == family:
            return font
    raise SystemExit(f"font {family} not found in {path}")


class Fonts:
    def __init__(self) -> None:
        self.mono = face(CJK_REGULAR, "Noto Sans Mono CJK SC", 20)
        self.mono_small = face(CJK_REGULAR, "Noto Sans Mono CJK SC", 16)
        self.mono_bold = face(CJK_BOLD, "Noto Sans Mono CJK SC", 20)
        self.sans = face(CJK_REGULAR, "Noto Sans CJK SC", 22)
        self.caption = face(CJK_REGULAR, "Noto Sans CJK SC", 34)
        self.label = face(CJK_BOLD, "Noto Sans CJK SC", 22)
        self.h1 = face(CJK_BOLD, "Noto Sans CJK SC", 68)
        self.h2 = face(CJK_BOLD, "Noto Sans CJK SC", 40)
        self.h3 = face(CJK_REGULAR, "Noto Sans CJK SC", 30)
        self.big = face(CJK_BOLD, "Noto Sans CJK SC", 96)


# ---------------------------------------------------------------- recording


def host_units(path: Path) -> list[dict]:
    """Split the pty stream into display units: complete lines, and partial
    lines (prompts and the characters typed after them)."""
    units, buffer = [], ""
    for raw in path.read_text().splitlines():
        chunk = json.loads(raw)
        text = ANSI.sub("", chunk["data"]).replace("\r\n", "\n").replace("\r", "")
        buffer += text
        *complete, buffer = buffer.split("\n")
        for line in complete:
            units.append({"t": chunk["t"], "kind": "line", "text": line})
        if buffer:
            units.append({"t": chunk["t"], "kind": "partial", "text": buffer})
    if buffer:
        units.append({"t": units[-1]["t"], "kind": "line", "text": buffer})
    # A partial immediately completed by the next line is superseded by it.
    merged = []
    for unit in units:
        if merged and merged[-1]["kind"] == "partial" and unit["text"].startswith(
            merged[-1]["text"]
        ):
            if unit["kind"] == "line" and unit["text"] == merged[-1]["text"]:
                merged[-1] = unit
                continue
        merged.append(unit)
    while merged and not merged[0]["text"].strip():
        merged.pop(0)
    return merged


def guest_lines(path: Path) -> list[dict]:
    """Broker and audit lines from the serial console.

    The broker dumps the whole audit ring after every tool error, so the same
    record appears many times; each record (keyed by its sequence number) is
    shown once, the first time it appears. Nothing else is dropped.
    """
    keep = re.compile(r"^(agent-broker-server|agent-worker|\d+ task=)")
    record = re.compile(r"^(\d+) task=")
    lines, started, seen = [], False, set()
    for raw in path.read_text().splitlines():
        entry = json.loads(raw)
        line = ANSI.sub("", entry["line"]).strip()
        if "listening on" in line:
            started = True
        if not (started and keep.match(line)):
            continue
        sequence = record.match(line)
        if sequence:
            if sequence.group(1) in seen:
                continue
            seen.add(sequence.group(1))
        lines.append({"t": entry["t"], "text": line})
    return lines


def dwell(unit: dict) -> float:
    text = unit["text"]
    if unit["kind"] == "partial":
        return 0.16 if text.rstrip().endswith((" y", "]y")) else 1.8
    if text.startswith("=== ACT"):
        return 3.4
    if text.startswith("[kernel]"):
        return 0.12
    if text.startswith(("[denied]", "[allowed]", "[revoke]", "[mistake]")):
        return 2.0
    if text.startswith(("[fingerprint]", "[verify]", "[review]")):
        return 2.2
    if text.startswith("[delete]"):
        return 0.9
    if re.match(r"^  [0-9a-f]{16}  ", text):
        return 0.5
    if text.startswith("[audit]"):
        return 1.1
    if text.startswith(("[preview]", "[transaction]")):
        return 1.8
    if text.startswith(("[tool:start]", "[probe]")):
        return 0.9
    if not text.strip():
        return 0.25
    return 0.6


# ---------------------------------------------------------------- drawing


def wrap(text: str, font: ImageFont.FreeTypeFont, width: int) -> list[str]:
    if not text:
        return [""]
    rows, row = [], ""
    for char in text:
        if font.getlength(row + char) > width:
            rows.append(row)
            row = "  " + char
        else:
            row += char
    rows.append(row)
    return rows


def host_color(line: str) -> tuple:
    if line.startswith("=== ACT"):
        return CYAN
    if line.startswith(("[denied]", "[delete]")) or line.endswith(" deny"):
        return RED
    if line.startswith(("[allowed]", "[transaction]")) or line.endswith("  identical"):
        return GREEN
    if line.startswith(("[revoke]", "[revocation]", "[mistake]")):
        return ORANGE
    if line.startswith(("[fingerprint]", "[verify]")):
        return CYAN
    if line.startswith("[review]"):
        return GOLD
    if line.startswith("[audit]"):
        return GOLD
    if line.startswith("[kernel]"):
        return (139, 148, 158)
    if line.startswith("[tool:"):
        return YELLOW
    if line.startswith("[preview]"):
        return CYAN
    return FG


def guest_color(line: str) -> tuple:
    if line.endswith(" deny"):
        return RED
    if " revoke " in line:
        return ORANGE
    if line.endswith(" allow"):
        return GREEN
    return DIM


def centered(draw, y, text, font, fill):
    width = draw.textlength(text, font=font)
    draw.text(((W - width) / 2, y), text, font=font, fill=fill)


class Renderer:
    def __init__(self, fonts: Fonts, captions: dict, meta: dict) -> None:
        self.f = fonts
        self.captions = captions
        self.meta = meta
        scripted = meta["planner"] == "scripted"
        self.planner_label = (
            "scripted planner · 未接模型" if scripted else f"Pi · {meta['planner']}"
        )

    # Cards ----------------------------------------------------------------

    def title_card(self) -> Image.Image:
        image = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(image)
        draw.rectangle([0, 0, W, 8], fill=RUST)
        centered(draw, 360, self.captions["title"], self.f.h1, (240, 246, 252))
        centered(draw, 470, self.captions["subtitle"], self.f.h2, CYAN)
        centered(draw, 560, self.captions["speaker"], self.f.h3, DIM)
        centered(draw, 900, f"录制：{self.meta['recorded']} · 内核 {self.meta['kernel']} · "
                 f"{self.planner_label}", self.f.sans, DIM)
        return image

    def architecture_card(self) -> Image.Image:
        image = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(image)
        centered(draw, 120, "模型在主机上规划，工具在内核的 Agent Task 里执行", self.f.h2, FG)
        boxes = [
            ("Pi Agent", ["规划", "任意模型"], "主机"),
            ("xagent-pi", ["只注册远程工具", "没有本地文件工具"], "主机"),
            ("agent-broker", ["每会话一个任务", "+ 一个事务"], "guest 用户态"),
            ("Agent Task", ["身份 · 能力", "额度 · 撤销"], "X-Kernel 内核对象"),
            ("执行点", ["open · connect", "exec · fork", "mmap · setns"], "VFS · 网络 · 内存 · 进程"),
        ]
        arrows = ["Pi SDK", "JSON-RPC", "agent_ctl(cmd, attr, size)", "派生只收窄"]
        box_w, gap, top = 290, 80, 380
        left = (W - (len(boxes) * box_w + (len(boxes) - 1) * gap)) / 2
        for index, (name, detail, where) in enumerate(boxes):
            x = left + index * (box_w + gap)
            is_kernel = index >= 3
            draw.rounded_rectangle([x, top, x + box_w, top + 230], 18,
                                   fill=PANEL, outline=RUST if is_kernel else BORDER, width=3)
            draw.text((x + 24, top + 30), name, font=self.f.h2, fill=(240, 246, 252))
            for row, piece in enumerate(detail):
                draw.text((x + 24, top + 100 + row * 34), piece, font=self.f.sans, fill=FG)
            draw.text((x + 24, top + 250), where, font=self.f.sans,
                      fill=RUST if is_kernel else DIM)
            if index + 1 < len(boxes):
                ax = x + box_w + 8
                draw.line([ax, top + 115, ax + gap - 16, top + 115], fill=DIM, width=4)
                draw.polygon([(ax + gap - 16, top + 105), (ax + gap - 4, top + 115),
                              (ax + gap - 16, top + 125)], fill=DIM)
                label = arrows[index]
                lw = draw.textlength(label, font=self.f.mono_small)
                draw.text((ax + (gap - 8) / 2 - lw / 2, top - 40), label,
                          font=self.f.mono_small, fill=CYAN)
        centered(draw, 760, "Agent 拿不到 task fd 和 txn fd：它不能给自己加权限，也不能自己提交",
                 self.f.h3, GOLD)
        return image

    def insert_card(self) -> Image.Image:
        probe = ROOT / "experiments" / "revocation-residual" / "logs"
        summary = {}
        for name in ("xkernel", "landlock"):
            for line in (probe / f"{name}.log").read_text().splitlines():
                match = re.match(rf"SUMMARY backend={name} residual=(\d+)/(\d+) holes=(\d+)/(\d+)", line)
                if match:
                    summary[name] = tuple(int(v) for v in match.groups())
        image = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(image)
        centered(draw, 110, self.captions["insert"]["title"], self.f.h2, (240, 246, 252))
        centered(draw, 180, "撤销之后，仍然能用的权限有几项（越少越好）", self.f.h3, DIM)
        groups = [
            ("已持有：fd、socket、dup、继承、共享映射、记录锁", 0, 1),
            ("新获取：open、openat、connect、fork、/proc/self/fd", 2, 3),
        ]
        bar_left, bar_max, y = 700, 900, 300
        for title, used, total in groups:
            draw.text((140, y), title, font=self.f.sans, fill=FG)
            y += 50
            for name, label, color in (("xkernel", "X-Kernel", GREEN),
                                       ("landlock", "Linux Landlock", RED)):
                value, of = summary[name][used], summary[name][total]
                draw.text((180, y + 6), label, font=self.f.h3, fill=FG)
                draw.rounded_rectangle([bar_left, y, bar_left + bar_max, y + 46], 8, fill=PANEL)
                if value:
                    draw.rounded_rectangle([bar_left, y, bar_left + bar_max * value / of, y + 46],
                                           8, fill=color)
                draw.text((bar_left + bar_max + 30, y + 2), f"{value} / {of}",
                          font=self.f.h2, fill=color)
                y += 70
            y += 50
        note = self.captions["insert"]["note"]
        for row, piece in enumerate(wrap(note, self.f.sans, W - 280)):
            draw.text((140, 900 + row * 34), piece.strip(), font=self.f.sans, fill=DIM)
        return image

    def end_card(self) -> Image.Image:
        image = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(image)
        draw.rectangle([0, 0, W, 8], fill=RUST)
        centered(draw, 150, self.captions["title"], self.f.h2, (240, 246, 252))
        stats = [("8", "个内核执行点"), ("0 / 7", "撤销后残留的已持有权限"),
                 ("+2.7%", "fd 热路径开销"), ("1", "个系统调用 agent_ctl")]
        cell = (W - 200) / len(stats)
        for index, (value, label) in enumerate(stats):
            x = 100 + index * cell
            vw = draw.textlength(value, font=self.f.big)
            draw.text((x + cell / 2 - vw / 2, 400), value, font=self.f.big, fill=RUST)
            lw = draw.textlength(label, font=self.f.sans)
            draw.text((x + cell / 2 - lw / 2, 540), label, font=self.f.sans, fill=FG)
        centered(draw, 760, "Rust 组件化内核 X-Kernel · Linux ABI · 现有程序不改即可运行", self.f.h3, DIM)
        centered(draw, 840, self.captions["speaker"], self.f.h3, DIM)
        return image

    # Terminal ---------------------------------------------------------------

    def terminal(self, shown: list[dict], guest: list[str], caption: str, act: int) -> Image.Image:
        image = Image.new("RGB", (W, H), BG)
        draw = ImageDraw.Draw(image)
        # Top bar
        draw.text((40, 26), "X-AgentOS · Pi 驱动的 Agent Task", font=self.f.label, fill=FG)
        acts = ["身份", "撤销", "事务", "人工控制", "误删撤回"]
        x = 520
        for index, name in enumerate(acts, start=1):
            label = f"{index} {name}"
            width = draw.textlength(label, font=self.f.label) + 32
            active = index == act
            draw.rounded_rectangle([x, 20, x + width, 60], 20,
                                   fill=RUST if active else PANEL, outline=BORDER)
            draw.text((x + 16, 25), label, font=self.f.label, fill=(255, 255, 255) if active else DIM)
            x += width + 12
        tag = f"{self.planner_label} · 节奏已调整，输出逐字未改"
        tw = draw.textlength(tag, font=self.f.sans)
        draw.text((W - 40 - tw, 28), tag, font=self.f.sans, fill=GOLD)

        # Panes
        left = (30, 80, 1170, 880)
        right = (1190, 80, 1890, 880)
        for box, title in ((left, "主机 · xagent-pi"),
                           (right, "Guest · X-Kernel 串口（审计记录每条只显示一次）")):
            draw.rounded_rectangle(box, 12, fill=PANEL, outline=BORDER, width=2)
            draw.text((box[0] + 18, box[1] + 10), title, font=self.f.sans, fill=DIM)
            draw.line([box[0], box[1] + 48, box[2], box[1] + 48], fill=BORDER, width=1)

        # A prompt shown while waiting is replaced by the line that completes it.
        shown = [unit for index, unit in enumerate(shown)
                 if not (unit["kind"] == "partial" and index + 1 < len(shown)
                         and shown[index + 1]["text"].startswith(unit["text"]))]
        rows = []
        for unit in shown:
            for piece in wrap(unit["text"], self.f.mono, left[2] - left[0] - 40):
                rows.append((piece, host_color(unit["text"]), unit["text"].startswith("=== ACT")))
        line_h, top = 29, left[1] + 62
        capacity = (left[3] - top - 10) // line_h
        visible = rows[-capacity:]
        for index, (piece, color, bold) in enumerate(visible):
            y = top + index * line_h
            if index == len(visible) - 1:
                draw.rectangle([left[0] + 6, y - 2, left[2] - 6, y + line_h - 4], fill=(33, 38, 45))
            draw.text((left[0] + 20, y), piece, font=self.f.mono_bold if bold else self.f.mono,
                      fill=color)

        grows = []
        for line in guest:
            for piece in wrap(line, self.f.mono_small, right[2] - right[0] - 36):
                grows.append((piece, guest_color(line)))
        gline_h, gtop = 24, right[1] + 62
        gcap = (right[3] - gtop - 10) // gline_h
        for index, (piece, color) in enumerate(grows[-gcap:]):
            draw.text((right[0] + 18, gtop + index * gline_h), piece, font=self.f.mono_small,
                      fill=color)

        # Caption bar
        draw.rectangle([0, 900, W, H], fill=(9, 12, 16))
        draw.rectangle([0, 900, 10, H], fill=RUST)
        for row, piece in enumerate(wrap(caption, self.f.caption, W - 160)[:2]):
            draw.text((70, 935 + row * 52), piece.strip(), font=self.f.caption, fill=(240, 246, 252))
        return image


# ---------------------------------------------------------------- timeline


def act_of(text: str, act: int) -> int:
    """The act a host line belongs to: its own number for a header line."""
    if text.startswith("=== ACT "):
        return int(text.split()[2].rstrip(":"))
    return act


def fires(trigger: dict, text: str, act: int) -> bool:
    """A caption fires on its trigger text, and only inside its own act:
    acts 3-5 print the same [preview] / committed / rolled back lines."""
    return trigger["trigger"] in text and trigger.get("act", act) == act


def build_timeline(units, guest, captions):
    """Returns segments: ("card", image_fn, seconds) or ("terminal", states)."""
    triggers = captions["caption"]
    start, video_t, act = [], 0.0, 0
    for unit in units:
        start.append(video_t)
        hold = dwell(unit)
        act = act_of(unit["text"], act)
        # A line that brings up a caption stays long enough to read it.
        for trigger in triggers:
            if fires(trigger, unit["text"], act):
                hold = max(hold, 1.2 + len(trigger["text"]) / 7)
        video_t += hold
    total = video_t + 3.0

    # Guest line -> video time of the latest host unit already printed then.
    guest_at = []
    for entry in guest:
        index = max((i for i, u in enumerate(units) if u["t"] <= entry["t"]), default=0)
        guest_at.append((start[index] + 0.2, entry["text"]))

    def state(t):
        count = sum(1 for s in start if s <= t)
        shown = units[:count]
        caption, act = "", 0
        for unit in shown:
            act = act_of(unit["text"], act)
            for trigger in triggers:
                if fires(trigger, unit["text"], act):
                    caption = trigger["text"]
        visible_guest = [text for at, text in guest_at if at <= t]
        return shown, visible_guest, caption, act

    split = next(i for i, u in enumerate(units) if u["text"].startswith("=== ACT 3"))
    return start, total, split, state


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--rec", default=str(HERE / "out"))
    parser.add_argument("--output", default=str(HERE / "out" / "x-agentos-demo.mp4"))
    args = parser.parse_args()
    ffmpeg = os.environ.get("FFMPEG", "ffmpeg")
    rec = Path(args.rec)
    meta = json.loads((rec / "meta.json").read_text())
    if not all(meta["checks"].values()):
        print("recording failed its checks; not rendering", file=sys.stderr)
        return 1
    captions = tomllib.loads((HERE / "captions.toml").read_text())
    units = host_units(rec / "host.jsonl")
    guest = guest_lines(rec / "guest.jsonl")
    renderer = Renderer(Fonts(), captions, meta)
    start, total, split, state = build_timeline(units, guest, captions)

    encoder = subprocess.Popen(
        [ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
         "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "medium",
         "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", args.output],
        stdin=subprocess.PIPE,
    )

    frames = 0

    def emit(image: Image.Image, count: int) -> None:
        nonlocal frames
        data = image.tobytes()
        for _ in range(count):
            encoder.stdin.write(data)
        frames += count

    def card(image: Image.Image, seconds: float) -> None:
        fade = int(0.4 * FPS)
        body = int(seconds * FPS) - 2 * fade
        black = Image.new("RGB", (W, H), (0, 0, 0))
        for i in range(fade):
            emit(Image.blend(black, image, (i + 1) / fade), 1)
        emit(image, body)
        for i in range(fade):
            emit(Image.blend(image, black, (i + 1) / fade), 1)

    def terminal(t_from: float, t_to: float) -> None:
        cache_key, cache_image = None, None
        cover_written = False
        for frame in range(int((t_to - t_from) * FPS)):
            t = t_from + frame / FPS
            shown, visible_guest, caption, act = state(t)
            key = (len(shown), len(visible_guest), caption, act)
            if key != cache_key:
                cache_image = renderer.terminal(shown, visible_guest, caption, act)
                cache_key = key
                if act == 2 and caption.startswith("刚才") and not cover_written:
                    cache_image.save(Path(args.output).with_suffix(".cover.png"))
                    cover_written = True
            emit(cache_image, 1)

    card(renderer.title_card(), 5)
    card(renderer.architecture_card(), 9)
    terminal(0.0, start[split])
    card(renderer.insert_card(), 13)
    terminal(start[split], total)
    card(renderer.end_card(), 8)

    encoder.stdin.close()
    if encoder.wait() != 0:
        return 1
    print(f"{args.output}: {frames / FPS:.1f} s, {frames} frames")
    return 0


if __name__ == "__main__":
    sys.exit(main())
