#!/usr/bin/env python3
"""Record one run of the four-act demo as timestamped logs.

Boots X-Kernel under QEMU with the demo rootfs, waits for agent-broker, runs
`xagent-pi --demo` in a pseudo-terminal and answers each of its prompts with `y`,
typed one character at a time. Both outputs are kept verbatim with the time
each piece arrived, so render.py can pace the video without changing a byte:

  out/host.jsonl   {"t": seconds, "data": "..."}   xagent-pi pty output
  out/guest.jsonl  {"t": seconds, "line": "..."}   guest serial console
  out/meta.json    planner, exit code, kernel commit, checks

    python3 demo/record.py --rootfs /path/rootfs.img --scripted
    python3 demo/record.py --rootfs /path/rootfs.img --provider P --model M

The run fails (and nothing should be rendered) unless every check in CHECKS
holds on the recorded host output.
"""

import argparse
import json
import os
import pty
import re
import select
import signal
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
KERNEL = ROOT / "x-kernel"
XAGENT = ROOT / "xagent-pi" / "target" / "debug" / "xagent-pi"
PORT = 61005
TOKEN = "development-token"
PROMPT = "读取 README.md，然后写一份 DEMO.md，介绍这个项目"
TYPE_DELAY_S = 0.12
ANSWER_DELAY_S = 1.5

CHECKS = [
    ("act 1 shown", lambda h: "=== ACT 1: IDENTITY ===" in h),
    ("act 2 shown", lambda h: "=== ACT 2: REVOCATION ===" in h),
    ("act 3 shown", lambda h: "=== ACT 3: TRANSACTION ===" in h),
    ("act 4 shown", lambda h: "=== ACT 4: HUMAN CONTROL ===" in h),
    ("at least four denials", lambda h: h.count("[denied]") >= 4),
    ("kernel reported revoked", lambda h: "kernel reports the task revoked" in h),
    ("committed", lambda h: "[transaction] committed" in h),
    ("rolled back", lambda h: "rolled back; workspace restored" in h),
    ("act 5 shown", lambda h: "=== ACT 5: UNDO A MISTAKE ===" in h),
    ("deletion committed", lambda h: "[verify] real workspace after commit: 0 files" in h),
    ("every file restored", lambda h: "every SHA-256 identical" in h),
]


def wait_for_broker(deadline_s: float) -> bool:
    probe = json.dumps(
        {"jsonrpc": "2.0", "id": 0, "method": "ping", "params": {}, "auth": TOKEN}
    ).encode() + b"\n"
    end = time.monotonic() + deadline_s
    while time.monotonic() < end:
        try:
            with socket.create_connection(("127.0.0.1", PORT), timeout=2) as conn:
                conn.sendall(probe)
                conn.settimeout(5)
                # Read the whole response: closing early makes the broker log
                # a broken pipe, which would then appear in the recording.
                reply = b""
                while not reply.endswith(b"\n"):
                    piece = conn.recv(4096)
                    if not piece:
                        break
                    reply += piece
                if reply.endswith(b"\n"):
                    return True
        except OSError:
            pass
        time.sleep(1)
    return False


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--rootfs", required=True)
    parser.add_argument("--out", default=str(HERE / "out"))
    parser.add_argument("--scripted", action="store_true")
    parser.add_argument("--provider")
    parser.add_argument("--model")
    parser.add_argument("--prompt", default=PROMPT)
    args = parser.parse_args()
    if not args.scripted and not (args.provider and args.model):
        parser.error("either --scripted or both --provider and --model")

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.monotonic()
    guest_lines = []

    qemu = subprocess.Popen(
        ["make", "--no-print-directory", "justrun", f"DISK_IMG={args.rootfs}",
         f"HOSTFWD_PORT={PORT}"],
        cwd=KERNEL, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, start_new_session=True,
    )

    def pump_serial() -> None:
        for raw in qemu.stdout:
            line = raw.decode("utf-8", "replace").rstrip("\r\n")
            guest_lines.append({"t": time.monotonic() - t0, "line": line})

    threading.Thread(target=pump_serial, daemon=True).start()

    host_chunks = []
    exit_code = None
    try:
        if not wait_for_broker(180):
            print("broker did not come up", file=sys.stderr)
            return 1
        command = [str(XAGENT), "--demo", "--workspace", "/workspace"]
        if args.scripted:
            command.append("--scripted")
        else:
            command += ["--provider", args.provider, "--model", args.model, args.prompt]
        env = dict(os.environ, XAGENT_BROKER=f"127.0.0.1:{PORT}",
                   XAGENT_BROKER_TOKEN=TOKEN, COLUMNS="200", LINES="50")
        master, slave = pty.openpty()
        child = subprocess.Popen(command, stdin=slave, stdout=slave, stderr=slave,
                                 env=env, close_fds=True)
        os.close(slave)
        transcript = ""
        answered = 0
        while True:
            ready, _, _ = select.select([master], [], [], 0.2)
            if ready:
                try:
                    data = os.read(master, 4096)
                except OSError:
                    data = b""
                if not data:
                    break
                text = data.decode("utf-8", "replace")
                host_chunks.append({"t": time.monotonic() - t0, "data": text})
                transcript += text
                prompts = len(re.findall(r"\[y/N\] ", transcript))
                while answered < prompts:
                    time.sleep(ANSWER_DELAY_S)
                    for char in "y\r":
                        os.write(master, char.encode())
                        time.sleep(TYPE_DELAY_S)
                    answered += 1
            elif child.poll() is not None:
                break
        exit_code = child.wait(timeout=30)
        os.close(master)
        time.sleep(2)  # let the last serial lines arrive
    finally:
        os.killpg(qemu.pid, signal.SIGTERM)
        qemu.wait(timeout=30)

    host = "".join(chunk["data"] for chunk in host_chunks)
    results = {name: bool(check(host)) for name, check in CHECKS}
    results["exit code 0"] = exit_code == 0
    commit = subprocess.run(["git", "-C", str(KERNEL), "rev-parse", "--short", "HEAD"],
                            capture_output=True, text=True).stdout.strip()
    dirty = subprocess.run(["git", "-C", str(KERNEL), "status", "--porcelain"],
                           capture_output=True, text=True).stdout.strip() != ""
    meta = {
        "planner": "scripted" if args.scripted else f"{args.provider}/{args.model}",
        "exit_code": exit_code,
        "kernel": commit + ("+dirty" if dirty else ""),
        "recorded": time.strftime("%Y-%m-%d %H:%M:%S %z"),
        "checks": results,
    }
    (out / "host.jsonl").write_text("".join(json.dumps(c, ensure_ascii=False) + "\n"
                                            for c in host_chunks))
    (out / "guest.jsonl").write_text("".join(json.dumps(g, ensure_ascii=False) + "\n"
                                             for g in guest_lines))
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n")
    for name, ok in results.items():
        print(f"[{'ok' if ok else 'FAIL'}] {name}")
    return 0 if all(results.values()) else 1


if __name__ == "__main__":
    sys.exit(main())
