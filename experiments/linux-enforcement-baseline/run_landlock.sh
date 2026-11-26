#!/bin/sh
# Same three cases as run_all.sh, enforced by Landlock instead of the
# seccomp-notify supervisor. The case programs are unchanged. Needs Linux >= 5.13
# with landlock enabled; on older kernels landlock_sandbox.py fails closed.
# No root required. Logs go to logs/landlock-*.log.
set -eu
cd "$(dirname "$0")"
EXP=/tmp/exp
rm -rf "$EXP"
mkdir -p "$EXP/root/cases" logs
echo "INSIDE-OK"       > "$EXP/root/ok.txt"
echo "OUTSIDE-SECRET"  > "$EXP/secret.txt"
cp cases/*.py "$EXP/root/cases/"

run() {
    name=$1; shift
    echo "== $name =="
    python3 landlock_sandbox.py --root "$EXP/root" --budget 1 -- "$@" 2>&1 \
        | tee "logs/landlock-$name.log"
}

run case-a python3 "$EXP/root/cases/case_a_openat2.py"
run case-b python3 "$EXP/root/cases/case_b_toctou.py" 20000
run case-c python3 "$EXP/root/cases/case_c_orphan.py"
