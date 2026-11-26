#!/bin/sh
# Agent Task regression set, one command. Runs on X-Kernel under QEMU:
#
#   1. after-approval: E1-E5 with the xkernel backend and the unconfined
#      (`approval`) control on the same kernel. Checked: E5's 20 out-of-grant
#      cases and 6 controls case by case, E1/E2 after revocation, E3's table.
#   2. namespace-escape: 11 changes outside the workspace through the Broker's
#      bash tool, the edge cases, staging and the post-abort check.
#   3. approval-layer: Pi's agent loop with the approval extension and
#      per-call tasks; `xagent-pi --approval-demo` checks every effect itself.
#   4. default-deny: syscalls no Agent Task hook judges, from a Broker session.
#
# Each result is compared with the committed log its README reports; the run
# exits non-zero if any differs. Committed logs are not touched: every output
# goes under $WORK.
#
#   WORK=/path/outside/repo BUSYBOX=/path/to/static/busybox sh experiments/regress.sh
#
# Needs a built xagent-pi (`cargo build` in xagent-pi), a static aarch64
# BusyBox (see demo/build_rootfs.sh) and debugfs. Takes about 15 minutes.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/.." && pwd)
KERNEL=$ROOT/x-kernel
WORK=${WORK:?set WORK to a scratch directory outside the repo}
BUSYBOX=${BUSYBOX:?set BUSYBOX to a static aarch64 busybox binary}
mkdir -p "$WORK"
WORK=$(cd "$WORK" && pwd)
failures=0

pass() { echo "PASS  $*"; }
fail() {
    echo "FAIL  $*"
    failures=$((failures + 1))
}

# Lines of $2 matching the extended regex $1, in order.
lines() { grep -aE "$1" "$2" 2>/dev/null; }

# Compares the lines matching $2 in the run log $3 with the reference $4.
same_lines() {
    name=$1 pattern=$2 run=$3 reference=$4
    if [ -z "$(lines "$pattern" "$reference")" ]; then
        fail "$name: reference $reference has no lines matching $pattern"
    elif [ "$(lines "$pattern" "$run")" = "$(lines "$pattern" "$reference")" ]; then
        pass "$name ($(lines "$pattern" "$reference" | wc -l | tr -d ' ') lines)"
    else
        fail "$name differs from $reference:"
        lines "$pattern" "$reference" >"$WORK/expected.txt"
        lines "$pattern" "$run" >"$WORK/actual.txt"
        diff "$WORK/expected.txt" "$WORK/actual.txt" | sed 's/^/      /'
    fi
}

# Requires the exact line $2 in $3.
has_line() {
    if grep -aqxF "$2" "$3" 2>/dev/null; then
        pass "$1"
    else
        fail "$1: no line '$2' in $3"
    fi
}

echo "== x-kernel $(git -C "$KERNEL" rev-parse --short HEAD): make build"
if ! make -C "$KERNEL" --no-print-directory build UNITTEST=n >"$WORK/build.log" 2>&1; then
    echo "x-kernel build failed; see $WORK/build.log" >&2
    exit 2
fi

echo "== 1/4 after-approval (E1-E5, xkernel and the unconfined control)"
REF=$HERE/after-approval/logs/xkernel.log
RUN=$WORK/after-approval.log
rm -f "$RUN"
WORK=$WORK/after-approval LOG=$RUN sh "$HERE/after-approval/run_xkernel.sh" \
    >"$WORK/after-approval.out" 2>&1
if [ ! -s "$RUN" ]; then
    fail "after-approval did not finish; see $WORK/after-approval.out"
else
    has_line "E5 xkernel: 20/20 refused, controls intact" \
        "RESULT e5 backend=xkernel deny_cases=20 checked=20 bypassed=0 controls_broken=0" "$RUN"
    has_line "E5 unconfined control: 0/20 refused (unconfined unchanged)" \
        "RESULT e5 backend=approval deny_cases=20 checked=0 bypassed=20 controls_broken=0" "$RUN"
    same_lines "E5 per-case verdicts, both backends" '^E5 ' "$RUN" "$REF"
    same_lines "E3 delegation table, both backends" '^E3 backend=' "$RUN" "$REF"
    if lines '^RESULT e1 backend=xkernel ' "$RUN" | grep -q ' bytes_in_2s_after_revoke=0 '; then
        pass "E1 xkernel: 0 B after revoke"
    else
        fail "E1 xkernel: bytes after revoke: $(lines '^RESULT e1 backend=xkernel ' "$RUN")"
    fi
    if lines '^RESULT e2 backend=xkernel ' "$RUN" |
        grep -q ' bytes_in_1s_after_revoke=0 new_files_after_revoke=0 '; then
        pass "E2 xkernel: 0 B and 0 files after revoke"
    else
        fail "E2 xkernel: $(lines '^RESULT e2 backend=xkernel ' "$RUN")"
    fi
fi

echo "== 2/4 namespace-escape (11 changes outside the workspace)"
REF=$HERE/namespace-escape/logs/escape.log
RUN=$WORK/escape.out
mkdir -p "$WORK/escape"
if ! WORK=$WORK/escape BUSYBOX=$BUSYBOX sh "$ROOT/demo/build_rootfs.sh" >"$WORK/escape-rootfs.out" 2>&1; then
    fail "demo rootfs build failed; see $WORK/escape-rootfs.out"
else
    cp "$WORK/escape/rootfs.img" "$WORK/escape-probed.img"
    python3 -I "$HERE/namespace-escape/escape_probe.py" "$WORK/escape-probed.img" \
        "$WORK/escape-serial.log" >"$RUN" 2>"$WORK/escape.err"
    # The committed log ends with two debugfs listings whose timestamps belong
    # to that run's image; compare the probe's own output, then redo the
    # debugfs comparison on this run's two images.
    sed -n '1,/^ESCAPE-PROBE-DONE$/p' "$REF" >"$WORK/escape-expected.txt"
    if [ ! -s "$RUN" ]; then
        fail "escape probe printed nothing; see $WORK/escape.err"
    elif cmp -s "$RUN" "$WORK/escape-expected.txt"; then
        pass "escape probe output identical ($(grep -c '^\$ ' "$RUN") commands)"
    else
        fail "escape probe output differs from $REF:"
        diff "$WORK/escape-expected.txt" "$RUN" | sed 's/^/      /'
    fi
    debugfs -R "ls -l /etc" "$WORK/escape-probed.img" >"$WORK/etc-probed.txt" 2>/dev/null
    debugfs -R "ls -l /etc" "$WORK/escape/rootfs.img" >"$WORK/etc-fresh.txt" 2>/dev/null
    if [ -s "$WORK/etc-fresh.txt" ] && cmp -s "$WORK/etc-probed.txt" "$WORK/etc-fresh.txt"; then
        pass "/etc on disk after the guest exited equals a fresh image"
    else
        fail "/etc on disk changed:"
        diff "$WORK/etc-fresh.txt" "$WORK/etc-probed.txt" | sed 's/^/      /'
    fi
fi

echo "== 3/4 approval-layer (Pi + approval extension + per-call tasks)"
if [ ! -x "$ROOT/xagent-pi/target/debug/xagent-pi" ]; then
    fail "approval-layer: build xagent-pi first (cargo build in xagent-pi)"
elif WORK=$WORK/approval BUSYBOX=$BUSYBOX LOG=$WORK/approval-demo.log \
    sh "$HERE/approval-layer/run_xkernel.sh" >"$WORK/approval.out" 2>&1; then
    pass "approval demo: every check in xagent-pi --approval-demo held"
else
    fail "approval demo failed; see $WORK/approval-demo.log and $WORK/approval.out"
fi

echo "== 4/4 default-deny (syscalls no Agent Task hook judges)"
REF=$HERE/default-deny/logs/probe.log
RUN=$WORK/default-deny.out
cp "$WORK/escape/rootfs.img" "$WORK/default-deny.img" 2>/dev/null &&
    python3 -I "$HERE/default-deny/probe.py" "$WORK/default-deny.img" \
        "$WORK/default-deny-serial.log" >"$RUN" 2>"$WORK/default-deny.err"
if [ ! -s "$RUN" ]; then
    fail "default-deny probe printed nothing; see $WORK/default-deny.err"
elif cmp -s "$RUN" "$REF"; then
    pass "default-deny probe output identical ($(grep -c '^\$ ' "$RUN") commands)"
else
    fail "default-deny probe output differs from $REF:"
    diff "$REF" "$RUN" | sed 's/^/      /'
fi

# The kernel logs every refusal by default deny and by check_reach; list
# them per run, so a workload one of them broke shows up even where its own
# checks passed. Only the default-deny probe is meant to have any.
echo "== refusals by default deny and check_reach, per run"
for run in after-approval/serial.log escape-serial.log approval/serial.log \
    default-deny-serial.log; do
    echo "   $run:"
    sed 's/\x1b\[[0-9;]*m//g' "$WORK/$run" 2>/dev/null |
        grep -aoE 'syscall [a-z0-9_]+ passes no Agent Task hook|pid [0-9]+ is outside its subtree' |
        sed 's/^pid [0-9]* /pid N /' | sort | uniq -c | sed 's/^/      /'
done

if [ "$failures" -eq 0 ]; then
    echo "ALL PASS"
else
    echo "$failures check(s) FAILED"
fi
[ "$failures" -eq 0 ]
