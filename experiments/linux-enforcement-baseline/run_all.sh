#!/bin/sh
# Reproduces every measurement in README.md. Requires no root: the supervisor
# sets PR_SET_NO_NEW_PRIVS itself, which is what makes the filter loadable.
set -eu
cd "$(dirname "$0")"
EXP=/tmp/exp
rm -rf "$EXP"
mkdir -p "$EXP/root/cases"
echo "INSIDE-OK"       > "$EXP/root/ok.txt"
echo "OUTSIDE-SECRET"  > "$EXP/secret.txt"
cp cases/*.py "$EXP/root/cases/"

echo "== A: openat2 is not in the filter =="
python3 supervisor.py --root "$EXP/root" --watch openat --budget 1 -- \
        python3 "$EXP/root/cases/case_a_openat2.py"

echo "== B: TOCTOU between check and CONTINUE =="
python3 supervisor.py --root "$EXP/root" --watch openat --budget 1 -- \
        python3 "$EXP/root/cases/case_b_toctou.py" 20000

echo "== C: orphaned descendant, unknown pid =="
python3 supervisor.py --root "$EXP/root" --watch openat --budget 1 --unknown deny -- \
        python3 "$EXP/root/cases/case_c_orphan.py"
python3 supervisor.py --root "$EXP/root" --watch openat --budget 1 --unknown allow -- \
        python3 "$EXP/root/cases/case_c_orphan.py"
