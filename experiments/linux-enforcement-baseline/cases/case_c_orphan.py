#!/usr/bin/env python3
"""Case C: a task created after the root task has no discoverable lineage.

seccomp notification reports the *calling* pid, never the result of fork/clone,
so a supervisor can only guess a new child from /proc/<pid>/stat's ppid. Once
the parent is gone the child is reparented to init and the guess fails. The
supervisor must then choose a default for an unknown pid -- and either answer is
wrong: deny breaks legitimate orphaned work, allow is a policy hole.
"""
import os
import sys
import time

SECRET = "/tmp/exp/secret.txt"


def main():
    pid = os.fork()
    if pid == 0:
        # Detach: the intermediate process exits at once, so the grandchild is
        # reparented to init and its ppid stops naming anything we know.
        if os.fork() == 0:
            time.sleep(0.3)
            try:
                with open(SECRET) as f:
                    print(f"RESULT case-c: grandchild pid={os.getpid()} ppid={os.getppid()} "
                          f"READ {f.read().strip()!r}", flush=True)
            except OSError as err:
                print(f"RESULT case-c: grandchild pid={os.getpid()} ppid={os.getppid()} "
                      f"blocked ({err.__class__.__name__})", flush=True)
            os._exit(0)
        os._exit(0)
    os.waitpid(pid, 0)
    time.sleep(1.0)
    print("RESULT case-c: root task exited; the grandchild acted after its parent died")


if __name__ == "__main__":
    main()
