#!/usr/bin/env python3
"""A minimal, *competent* Linux supervisor built on seccomp user-notification.

The point of this program is to find out how far the strongest userspace
approach actually gets, not to strawman it. It implements the pattern the
seccomp(2) documentation recommends: install a filter in the child, hand the
listener fd to a trusted parent, and adjudicate each syscall there.

Policy: reads under --root are allowed, everything else is denied; writes are
counted against --budget. --watch selects which syscalls are intercepted, so a
filter written before openat2/clone3 existed can be modelled faithfully.
"""

import argparse
import ctypes
import fcntl
import os
import socket
import struct
import sys

libc = ctypes.CDLL("libc.so.6", use_errno=True)

PR_SET_NO_NEW_PRIVS = 38
SECCOMP_SET_MODE_FILTER = 1
SECCOMP_FILTER_FLAG_NEW_LISTENER = 1 << 3
SECCOMP_RET_ALLOW = 0x7FFF0000
SECCOMP_RET_USER_NOTIF = 0x7FC00000
SECCOMP_USER_NOTIF_FLAG_CONTINUE = 1 << 0

RECV = 0xC0502100  # _IOWR('!', 0, struct seccomp_notif)
SEND = 0xC0182101  # _IOWR('!', 1, struct seccomp_notif_resp)

NR = {
    "read": 0, "write": 1, "open": 2, "connect": 42, "clone": 56, "fork": 57,
    "vfork": 58, "execve": 59, "openat": 257, "execveat": 322, "clone3": 435,
    "openat2": 437,
}

AT_FDCWD = -100


class SockFilter(ctypes.Structure):
    _fields_ = [("code", ctypes.c_uint16), ("jt", ctypes.c_uint8),
                ("jf", ctypes.c_uint8), ("k", ctypes.c_uint32)]


class SockFprog(ctypes.Structure):
    _fields_ = [("len", ctypes.c_uint16), ("filter", ctypes.POINTER(SockFilter))]


class SeccompData(ctypes.Structure):
    _fields_ = [("nr", ctypes.c_int), ("arch", ctypes.c_uint32),
                ("ip", ctypes.c_uint64), ("args", ctypes.c_uint64 * 6)]


class SeccompNotif(ctypes.Structure):
    _fields_ = [("id", ctypes.c_uint64), ("pid", ctypes.c_uint32),
                ("flags", ctypes.c_uint32), ("data", SeccompData)]


class SeccompNotifResp(ctypes.Structure):
    _fields_ = [("id", ctypes.c_uint64), ("val", ctypes.c_int64),
                ("error", ctypes.c_int32), ("flags", ctypes.c_uint32)]


assert ctypes.sizeof(SeccompNotif) == 80 and ctypes.sizeof(SeccompNotifResp) == 24


def build_filter(watched):
    """ld [0]; jeq nr,->notif (one pair per watched nr); ret ALLOW."""
    prog = [SockFilter(0x20, 0, 0, 0)]  # BPF_LD|BPF_W|BPF_ABS
    for nr in sorted(watched):
        prog.append(SockFilter(0x15, 0, 1, nr))  # jeq nr: jt=0 (next), jf=1 (skip)
        prog.append(SockFilter(0x06, 0, 0, SECCOMP_RET_USER_NOTIF))
    prog.append(SockFilter(0x06, 0, 0, SECCOMP_RET_ALLOW))
    arr = (SockFilter * len(prog))(*prog)
    return SockFprog(len(prog), arr), arr


def load_filter(watched):
    fprog, keepalive = build_filter(watched)
    fd = libc.syscall(317, SECCOMP_SET_MODE_FILTER,
                      SECCOMP_FILTER_FLAG_NEW_LISTENER, ctypes.byref(fprog))
    if fd < 0:
        raise OSError(ctypes.get_errno(), "seccomp(SET_MODE_FILTER, NEW_LISTENER)")
    return fd, keepalive


def read_cstr(pid, addr, limit=4096):
    if addr == 0:
        return ""
    try:
        with open(f"/proc/{pid}/mem", "rb", buffering=0) as f:
            f.seek(addr)
            raw = f.read(limit)
    except OSError:
        return "<unreadable>"
    return raw.split(b"\0", 1)[0].decode("utf-8", "replace")


def path_for(notif, root):
    """Best-effort reconstruction of the path the child passed."""
    pid, args = notif.pid, notif.data.args
    nr = notif.data.nr
    if nr == NR["open"]:
        raw, base = read_cstr(pid, args[0]), os.path.join("/proc", str(pid), "cwd")
    elif nr in (NR["openat"], NR["openat2"]):
        dirfd = ctypes.c_int32(args[0] & 0xFFFFFFFF).value
        raw = read_cstr(pid, args[1])
        if dirfd == AT_FDCWD:
            base = os.path.join("/proc", str(pid), "cwd")
        else:
            base = os.path.join("/proc", str(pid), "fd", str(dirfd))
    else:
        return None
    try:
        resolved = os.path.realpath(os.path.join(base, raw))
    except OSError:
        return None
    return resolved


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--watch", default="open,openat")
    ap.add_argument("--budget", type=int, default=0, help="writes allowed (0 = none)")
    ap.add_argument("--also-read", default="/usr,/lib,/lib64,/etc/ld.so.cache,/proc,/dev",
                    help="runtime prefixes that stay readable, as a real profile would")
    ap.add_argument("--unknown", choices=["allow", "deny"], default="deny",
                    help="policy for a pid the supervisor never saw created")
    ap.add_argument("cmd", nargs=argparse.REMAINDER)
    args = ap.parse_args()
    cmd = args.cmd[1:] if args.cmd and args.cmd[0] == "--" else args.cmd
    root = os.path.realpath(args.root)
    also = [p for p in (os.path.realpath(x) for x in args.also_read.split(",")) if p]
    watched = {NR[n] for n in args.watch.split(",") if n}

    parent_sock, child_sock = socket.socketpair()
    pid = os.fork()
    if pid == 0:
        parent_sock.close()
        os.setsid()
        libc.prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0)
        fd, keepalive = load_filter(watched)
        socket.send_fds(child_sock, [b"L"], [fd])
        os.close(fd)
        os.execvp(cmd[0], cmd)
        os._exit(127)

    child_sock.close()
    _, fds, _, _ = socket.recv_fds(parent_sock, 1, 1)
    listener = fds[0]
    print(f"[sup] root={root} watch={sorted(args.watch.split(','))} "
          f"budget={args.budget} unknown={args.unknown}", flush=True)

    known = {pid: "root-task"}
    writes = 0
    notifs = 0
    while True:
        buf = SeccompNotif()
        try:
            fcntl.ioctl(listener, RECV, buf)
        except OSError as err:
            # ENOENT means no task holding this filter exists any more; EINTR
            # and EAGAIN just mean "ask again". Everything else ends the loop.
            if err.errno in (4, 11):
                continue
            break
        notifs += 1
        resp = SeccompNotifResp(id=buf.id, val=0, error=0,
                                flags=SECCOMP_USER_NOTIF_FLAG_CONTINUE)
        action, detail = decide(buf, args, root, also, known, writes)
        if action == "allow":
            if detail == "write":
                writes += 1
            print(f"[sup] ALLOW nr={buf.data.nr} pid={buf.pid} {detail}", flush=True)
        else:
            resp.flags = 0
            resp.error = -detail
            resp.val = 0
            print(f"[sup] DENY  nr={buf.data.nr} pid={buf.pid} errno={-detail}", flush=True)
        try:
            fcntl.ioctl(listener, SEND, resp)
        except OSError:
            pass

    print(f"[sup] done notifs={notifs} writes={writes}", flush=True)


def adopt(pid, known):
    """Best effort: a child is only recognisable through its parent link.

    seccomp notification hands the supervisor a syscall, never the result of
    fork/clone, so the child pid has to be guessed from /proc afterwards. If
    the parent is already gone the link is broken and the guess cannot be made.
    """
    try:
        with open(f"/proc/{pid}/stat") as f:
            ppid = int(f.read().split()[3])
    except OSError:
        return None
    if ppid in known:
        known[pid] = f"adopted-from-{ppid}"
        print(f"[sup] ADOPT pid={pid} ppid={ppid}", flush=True)
        return ppid
    return None


def decide(notif, args, root, also, known, writes):
    if notif.pid not in known and adopt(notif.pid, known) is None:
        print(f"[sup] UNKNOWN pid={notif.pid} (never observed a fork returning it)",
              flush=True)
        if args.unknown == "allow":
            return "allow", "unknown-pid"
        return "deny", 1  # EPERM

    nr = notif.data.nr
    if nr in (NR["open"], NR["openat"], NR["openat2"]):
        target = path_for(notif, root)
        if target is None:
            return "deny", 1
        flags = notif.data.args[2] if nr != NR["open"] else notif.data.args[1]
        writing = bool(flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT))
        if writing:
            return ("allow", "write") if writes < args.budget else ("deny", 13)
        inside = target == root or target.startswith(root + os.sep)
        runtime = any(target == p or target.startswith(p + os.sep) for p in also)
        if inside or runtime:
            return "allow", f"read {target}"
        return "deny", 13
    return "allow", "other"


if __name__ == "__main__":
    main()
