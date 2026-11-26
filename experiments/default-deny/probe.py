#!/usr/bin/env python3
"""Syscalls that no Agent Task hook judges: are they refused to a task?

Boots X-Kernel with the demo rootfs (agent-broker autostarted), opens a broker
session whose worker may only touch /workspace, and has the worker's shell make
syscalls that pass none of the hooks (open, path changes, descriptors, sockets,
fork/exec/setns/mmap): mount, mknod, sethostname, clock_settime, syslog. Then
the calls with which one process acts on another, which now go through
`check_reach`: signalling init (outside the task), and the shell's own child
(inside it). Controls show that what the task owns keeps working.

    python3 probe.py <copy of the demo rootfs.img> <serial log path>

Prints one `$ command` / result pair per line; logs/probe.log keeps the
reference run and ../regress.sh compares against it byte for byte.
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
PORT, TOKEN = 61009, "development-token"
rid = 0

# Classified Denied: no hook judges them.
DENIED = [
    "mount -t tmpfs none /workspace; echo rc=$?",
    "mknod /workspace/disk b 8 0; echo rc=$?",
    "mkfifo /workspace/fifo; echo rc=$?",
    "hostname agent; echo rc=$?",
    "date -s 2000-01-01 >/dev/null; echo rc=$?",
    "dmesg >/dev/null; echo rc=$?",
]
# Acting on another process: only the task's own subtree is reachable.
REACH = [
    "kill -0 1; echo rc=$?",
    "renice -n 5 -p 1 >/dev/null; echo rc=$?",
    "kill -0 $$; echo rc=$?",
    "sleep 30 & kill $!; wait $!; echo rc=$?",
]
# The task's own process state and its workspace keep working.
CONTROLS = [
    "ulimit -n 64; ulimit -n; echo rc=$?",
    "echo ok > /workspace/new.txt && cat /workspace/new.txt; echo rc=$?",
    "ls /workspace; echo rc=$?",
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
        s = rpc("session.create", protocol_version=3, workspace="/workspace",
                tools=["read", "ls", "bash"], network=False, transaction=True)["session_id"]
        for title, cmds in (("## no hook judges these: refused (EPERM)", DENIED),
                            ("## another process: only the task's own subtree", REACH),
                            ("## controls: the task's own state and workspace", CONTROLS)):
            print(title)
            for cmd in cmds:
                print(f"$ {cmd}\n  {bash(s, cmd)}")
        rpc("session.abort", session_id=s)
        rpc("session.end", session_id=s)
        print("DEFAULT-DENY-PROBE-DONE")
    finally:
        os.killpg(qemu.pid, signal.SIGTERM)
        qemu.wait(timeout=30)


if __name__ == "__main__":
    main()
