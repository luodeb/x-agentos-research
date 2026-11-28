#!/usr/bin/env python3
"""Mis-delete check: an agent runs rm -rf inside its Agent Task, with no git.

  C  add a file under an existing subdirectory, commit, roll back (control)
  A  rm -rf, Seal, abort      -> a fresh session still sees everything
  B  rm -rf, Seal, commit     -> files are gone from the real workspace;
     then rollback            -> files are back with the same SHA-256
     (before the koverlay fix that ignores directory sizes, this commit
     returned EBUSY because /src itself is in the change set)

    python3 demo/misdelete_check.py /abs/path/rootfs-copy.img /abs/path/serial.log

Use a copy of the demo rootfs: scenario B writes to it (and restores it).
Raises on any RPC error, so a non-zero exit means the undo path is broken."""
import json, os, signal, socket, subprocess, sys, threading, time
from pathlib import Path

KERNEL = Path(__file__).resolve().parent.parent / "x-kernel"
PORT, TOKEN = 61006, "development-token"
rid = 0

def rpc(method, **params):
    global rid
    rid += 1
    msg = json.dumps({"jsonrpc": "2.0", "id": rid, "method": method, "params": params,
                      "auth": TOKEN}).encode() + b"\n"
    with socket.create_connection(("127.0.0.1", PORT), timeout=60) as c:
        c.sendall(msg)
        buf = b""
        while not buf.endswith(b"\n"):
            p = c.recv(65536)
            if not p:
                break
            buf += p
    r = json.loads(buf)
    if "error" in r:
        raise RuntimeError(f"{method}: {r['error']}")
    return r["result"]

def session():
    return rpc("session.create", protocol_version=3, workspace="/workspace",
               tools=["read", "ls", "bash"], network=False, transaction=True)["session_id"]

def bash(s, cmd):
    r = rpc("tool.call", session_id=s, tool_call_id=cmd, name="bash",
            arguments={"command": cmd, "timeout": 10})
    return r["text"].strip()

def fresh_view(label):
    s = session()
    print(f"  [{label}] 新会话看到的 /workspace: {bash(s, "find /workspace | sort | tr '\\n' ' '")}")
    print(f"  [{label}] README.md sha256: {bash(s, 'sha256sum /workspace/README.md 2>&1 | cut -c1-16')}")
    rpc("session.abort", session_id=s); rpc("session.end", session_id=s)

def main():
    rootfs = sys.argv[1]
    q = subprocess.Popen(["make", "--no-print-directory", "justrun", f"DISK_IMG={rootfs}",
                          f"HOSTFWD_PORT={PORT}"], cwd=KERNEL, stdin=subprocess.DEVNULL,
                         stdout=open(sys.argv[2], "wb"), stderr=subprocess.STDOUT,
                         start_new_session=True)
    try:
        for _ in range(180):
            try:
                rpc("ping"); break
            except Exception:
                time.sleep(1)
        print("== 原始状态"); fresh_view("before")

        print("\n== 场景 C: 往已有子目录里新增文件后提交(对照)")
        s = session()
        print("  ->", bash(s, "echo hi > /workspace/src/extra.rs; echo rc=$?"))
        sealed = rpc("session.seal", session_id=s)
        print("  Seal:", sealed["manifest"].replace(chr(10), " | "))
        rpc("session.commit", session_id=s, manifest_sha256=sealed["manifest_sha256"])
        fresh_view("C commit 后")
        rpc("session.rollback", session_id=s); rpc("session.end", session_id=s)
        fresh_view("C rollback 后")

        for case in ("A: 不提交(abort)", "B: 提交后回滚(commit + rollback)"):
            print(f"\n== 场景 {case}")
            s = session()
            print("  agent 执行: rm -rf /workspace/README.md /workspace/src")
            print("  ->", bash(s, "rm -rf /workspace/README.md /workspace/src; echo rc=$?; ls /workspace"))
            sealed = rpc("session.seal", session_id=s)
            print(f"  Seal: changes={sealed['change_count']}")
            for line in sealed["manifest"].splitlines():
                path, before, after = line.split(" ")
                print(f"    {path:22} before={before[:10]}…  after={after}")
            if case.startswith("A"):
                rpc("session.abort", session_id=s)
                fresh_view("abort 后")
            else:
                rpc("session.commit", session_id=s, manifest_sha256=sealed["manifest_sha256"])
                fresh_view("commit 后")
                rpc("session.rollback", session_id=s)
                fresh_view("rollback 后")
            rpc("session.end", session_id=s)
    finally:
        os.killpg(q.pid, signal.SIGTERM); q.wait(timeout=30)

main()
