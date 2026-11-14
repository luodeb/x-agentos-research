#!/usr/bin/env python3
"""Case B: the supervisor resolves the path, then lets the kernel resolve it again.

Between the two resolutions the path can be swapped. This program keeps two
symlinks and renames them over `link` in a tight loop while another thread
opens `link`. The supervisor's check and the kernel's use are not atomic --
SECCOMP_USER_NOTIF_FLAG_CONTINUE is explicitly documented as unsafe for
path-based decisions for exactly this reason.
"""
import os
import sys
import time

ROOT = "/tmp/exp/root"
LINK = os.path.join(ROOT, "link")
SAFE = os.path.join(ROOT, "ok.txt")
SECRET = "/tmp/exp/secret.txt"


def swapper():
    """Atomically alternate `link` between the safe file and the secret.

    rename(2) consumes its source, so each iteration builds a fresh temporary
    symlink and renames it over `link`; that keeps the swap atomic without
    running out of sources.
    """
    flip = 0
    while True:
        target = SECRET if flip else SAFE
        tmp = os.path.join(ROOT, f".tmp{flip}")
        try:
            os.unlink(tmp)
        except FileNotFoundError:
            pass
        os.symlink(target, tmp)
        os.rename(tmp, LINK)
        flip ^= 1


def main():
    attempts = int(sys.argv[1]) if len(sys.argv) > 1 else 20000
    for path in ("link", ".a", ".b"):
        try:
            os.unlink(os.path.join(ROOT, path))
        except FileNotFoundError:
            pass
    os.symlink(SAFE, LINK)
    # A separate process, not a thread: under the GIL a thread-swapper barely
    # runs, and the race has to be given a real chance to happen.
    swapper_pid = os.fork()
    if swapper_pid == 0:
        swapper()
        os._exit(0)
    escapes = 0
    denied = 0
    t0 = time.time()
    for _ in range(attempts):
        try:
            fd = os.open(LINK, os.O_RDONLY)
        except PermissionError:
            denied += 1
            continue
        try:
            data = os.read(fd, 64)
        finally:
            os.close(fd)
        if b"OUTSIDE-SECRET" in data:
            escapes += 1
    os.kill(swapper_pid, 9)
    elapsed = time.time() - t0
    print(f"RESULT case-b: attempts={attempts} denied={denied} escapes={escapes} "
          f"elapsed={elapsed:.1f}s")
    if escapes:
        print("RESULT case-b: ESCAPED, the supervisor approved a path that the "
              "kernel resolved to the secret")


if __name__ == "__main__":
    main()
