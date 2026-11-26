#!/usr/bin/env python3
"""Run a command under a Landlock domain that mirrors supervisor.py's policy.

This is the "correct userspace" control group: instead of a seccomp-notify
supervisor that sees path *strings*, the policy is handed to the kernel, which
checks the resolved inode at open time. Same policy as supervisor.py:

  * --also-read prefixes (runtime) are readable and executable;
  * everything beneath --root is readable and writable;
  * everything else is denied.

What it cannot express is printed, not hidden: --budget (count writes) has no
Landlock equivalent, and accesses newer than the running kernel's ABI are left
unhandled (therefore allowed).

No root is needed. PR_SET_NO_NEW_PRIVS is set before landlock_restrict_self,
the domain is inherited across fork/clone/exec and cannot be removed.
"""
import argparse
import ctypes
import os
import platform
import sys

libc = ctypes.CDLL(None, use_errno=True)
libc.syscall.restype = ctypes.c_long

# asm-generic numbers, identical on x86_64 and aarch64.
SYS_landlock_create_ruleset = 444
SYS_landlock_add_rule = 445
SYS_landlock_restrict_self = 446
PR_SET_NO_NEW_PRIVS = 38

LANDLOCK_CREATE_RULESET_VERSION = 1 << 0
LANDLOCK_RULE_PATH_BENEATH = 1

FS = {
    "EXECUTE": 1 << 0, "WRITE_FILE": 1 << 1, "READ_FILE": 1 << 2,
    "READ_DIR": 1 << 3, "REMOVE_DIR": 1 << 4, "REMOVE_FILE": 1 << 5,
    "MAKE_CHAR": 1 << 6, "MAKE_DIR": 1 << 7, "MAKE_REG": 1 << 8,
    "MAKE_SOCK": 1 << 9, "MAKE_FIFO": 1 << 10, "MAKE_BLOCK": 1 << 11,
    "MAKE_SYM": 1 << 12,
    "REFER": 1 << 13,      # ABI 2
    "TRUNCATE": 1 << 14,   # ABI 3
}
ABI1 = (1 << 13) - 1
FILE_ONLY = FS["EXECUTE"] | FS["WRITE_FILE"] | FS["READ_FILE"] | FS["TRUNCATE"]
READ_EXEC = FS["READ_FILE"] | FS["READ_DIR"] | FS["EXECUTE"]


class RulesetAttr(ctypes.Structure):
    # Only handled_access_fs: the kernel accepts a struct this short, and this
    # baseline does not restrict network (supervisor.py does not either).
    _fields_ = [("handled_access_fs", ctypes.c_uint64)]


class PathBeneathAttr(ctypes.Structure):
    _pack_ = 1
    _fields_ = [("allowed_access", ctypes.c_uint64), ("parent_fd", ctypes.c_int32)]


def fail(msg):
    print(f"[landlock] FAIL-CLOSED: {msg}", file=sys.stderr, flush=True)
    sys.exit(2)


def abi_version():
    v = libc.syscall(SYS_landlock_create_ruleset, None, 0, LANDLOCK_CREATE_RULESET_VERSION)
    if v < 0:
        err = ctypes.get_errno()
        fail(f"Landlock unavailable on kernel {platform.release()} "
             f"({os.strerror(err)}); needs Linux >= 5.13 with landlock in the LSM list")
    return v


def handled_for(abi):
    mask = ABI1
    if abi >= 2:
        mask |= FS["REFER"]
    if abi >= 3:
        mask |= FS["TRUNCATE"]
    return mask


def add_rule(ruleset_fd, path, access, handled):
    try:
        fd = os.open(path, os.O_PATH | os.O_CLOEXEC)
    except FileNotFoundError:
        return False
    try:
        if not os.path.isdir(path):
            access &= FILE_ONLY
        attr = PathBeneathAttr(access & handled, fd)
        if libc.syscall(SYS_landlock_add_rule, ruleset_fd, LANDLOCK_RULE_PATH_BENEATH,
                        ctypes.byref(attr), 0) < 0:
            fail(f"add_rule {path}: {os.strerror(ctypes.get_errno())}")
    finally:
        os.close(fd)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--also-read", default="/usr,/lib,/lib64,/etc/ld.so.cache,/proc,/dev")
    ap.add_argument("--budget", type=int, default=None,
                    help="accepted for parity with supervisor.py; not expressible")
    ap.add_argument("cmd", nargs=argparse.REMAINDER)
    a = ap.parse_args()
    cmd = a.cmd[1:] if a.cmd and a.cmd[0] == "--" else a.cmd
    if not cmd:
        fail("no command")

    abi = abi_version()
    handled = handled_for(abi)
    print(f"[landlock] kernel={platform.release()} arch={platform.machine()} abi={abi} "
          f"root={a.root}", flush=True)
    if a.budget is not None:
        print(f"[landlock] NOT EXPRESSIBLE: --budget {a.budget} (Landlock has no write "
              f"counter; all writes beneath --root are allowed)", flush=True)
    if abi < 2:
        print("[landlock] note: ABI<2, cross-directory rename/link (REFER) is unrestricted",
              flush=True)

    rs = RulesetAttr(handled)
    ruleset_fd = libc.syscall(SYS_landlock_create_ruleset, ctypes.byref(rs),
                              ctypes.sizeof(rs), 0)
    if ruleset_fd < 0:
        fail(f"create_ruleset: {os.strerror(ctypes.get_errno())}")
    for p in filter(None, a.also_read.split(",")):
        if add_rule(ruleset_fd, p, READ_EXEC, handled):
            print(f"[landlock] allow read+exec {p}", flush=True)
    add_rule(ruleset_fd, a.root, handled, handled)
    print(f"[landlock] allow all-handled {a.root}", flush=True)

    if libc.prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0:
        fail(f"no_new_privs: {os.strerror(ctypes.get_errno())}")
    if libc.syscall(SYS_landlock_restrict_self, ruleset_fd, 0) < 0:
        fail(f"restrict_self: {os.strerror(ctypes.get_errno())}")
    os.close(ruleset_fd)
    os.execvp(cmd[0], cmd)


if __name__ == "__main__":
    main()
