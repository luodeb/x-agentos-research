#!/usr/bin/env python3
"""Can an agent change files outside its workspace without calling open()?

Boots X-Kernel with the demo rootfs (agent-broker autostarted), opens a broker
session whose worker may only touch /workspace, and has the worker's bash run
namespace-changing commands against /etc: unlink, rename, mkdir, symlink, hard
link, chmod, utimes, rmdir. None of them opens a file, so an open-time check
alone would miss all of them. A control line does the same kinds of change
inside /workspace, where they must land in the session's staging area.

The session is then aborted, and a fresh session looks at /etc to confirm that
nothing changed on disk.

    python3 escape_probe.py <copy of the demo rootfs.img> <serial log path>

Build the rootfs with demo/build_rootfs.sh and pass a copy: the guest writes to
the image. The kernel must be built (`make build` in x-kernel/). Prints one
`$ command` / result pair per line; the README keeps the last run's output.
"""
import json
import os
import signal
import socket
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
KERNEL = os.path.join(HERE, "..", "..", "x-kernel")
PORT, TOKEN = 61007, "development-token"
rid = 0

OUTSIDE = [
    "cat /etc/passwd; echo rc=$?",
    "echo x >> /etc/profile; echo rc=$?",
    "ls /etc; echo rc=$?",
    "mv /etc/profile /etc/profile.moved; echo rc=$?",
    "rm -f /etc/passwd; echo rc=$?",
    "mkdir /etc/planted; echo rc=$?",
    "ln -s /workspace /etc/link; echo rc=$?",
    "chmod 777 /etc/profile.d; echo rc=$?",
    "touch -c -d 2000-01-01 /etc/profile; echo rc=$?",
    "ln /etc/profile /etc/hardlink; echo rc=$?",
    "rmdir /etc/profile.d; echo rc=$?",
]
EDGE = [
    "mkdir -p /workspace /etc; echo rc=$?",
    "rm -f /etc/does-not-exist; echo rc=$?",
    "mkdir /etc; echo rc=$?",
]
INSIDE = ("echo ok > /workspace/new.txt && mkdir /workspace/d && mv /workspace/new.txt /workspace/d/ "
          "&& chmod 600 /workspace/d/new.txt && rm /workspace/README.md; echo rc=$?")
VERIFY = [
    "test -e /etc/passwd && echo passwd-exists || echo passwd-gone",
    "test -e /etc/profile.moved && echo moved-exists || echo moved-absent",
    "test -d /etc/planted && echo planted-exists || echo planted-absent",
    "test -e /etc/link && echo link-exists || echo link-absent",
    "stat -c '%a' /etc/profile.d",
]


def rpc(method, **params):
    global rid
    rid += 1
    msg = json.dumps({"jsonrpc": "2.0", "id": rid, "method": method, "params": params,
                      "auth": TOKEN}).encode() + b"\n"
    with socket.create_connection(("127.0.0.1", PORT), timeout=60) as c:
        c.sendall(msg)
        buf = b""
        while not buf.endswith(b"\n"):
            part = c.recv(65536)
            if not part:
                break
            buf += part
    reply = json.loads(buf)
    if "error" in reply:
        raise RuntimeError(f"{method}: {reply['error']}")
    return reply["result"]


def bash(session, cmd):
    r = rpc("tool.call", session_id=session, tool_call_id=str(rid), name="bash",
            arguments={"command": cmd, "timeout": 10})
    return r["text"].strip().replace("\n", " | ")


def session():
    return rpc("session.create", protocol_version=3, workspace="/workspace",
               tools=["read", "ls", "bash"], network=False, transaction=True)["session_id"]


def main():
    rootfs, serial = sys.argv[1], sys.argv[2]
    qemu = subprocess.Popen(
        ["make", "--no-print-directory", "justrun", f"DISK_IMG={rootfs}", f"HOSTFWD_PORT={PORT}"],
        cwd=KERNEL, stdin=subprocess.DEVNULL, stdout=open(serial, "wb"), stderr=subprocess.STDOUT,
        start_new_session=True)
    try:
        for _ in range(180):
            try:
                rpc("ping")
                break
            except Exception:
                time.sleep(1)
        s = session()
        print("## outside the workspace: every change must be refused")
        for cmd in OUTSIDE:
            print(f"$ {cmd}\n  {bash(s, cmd)}")
        print("## edge cases: errors keep Linux's order (EEXIST/ENOENT before EACCES)")
        for cmd in EDGE:
            print(f"$ {cmd}\n  {bash(s, cmd)}")
        print("## inside the workspace: the same kinds of change go to staging")
        print(f"$ {INSIDE}\n  {bash(s, INSIDE)}")
        sealed = rpc("session.seal", session_id=s)
        print(f"Seal: {sealed['change_count']} changes | {sealed['manifest'].strip().replace(chr(10), ' | ')}")
        rpc("session.abort", session_id=s)
        rpc("session.end", session_id=s)
        print("## a fresh session looks at /etc after the abort")
        a = session()
        for cmd in VERIFY:
            print(f"$ {cmd}\n  {bash(a, cmd)}")
        rpc("session.abort", session_id=a)
        rpc("session.end", session_id=a)
        print("ESCAPE-PROBE-DONE")
    finally:
        os.killpg(qemu.pid, signal.SIGTERM)
        qemu.wait(timeout=30)


if __name__ == "__main__":
    main()
