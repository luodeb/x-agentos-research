#!/bin/sh
# Approval layer end to end on X-Kernel (QEMU): Pi's agent loop with a
# scripted model, the X-AgentOS approval extension, the protocol-3 Broker and
# per-call Agent Tasks. Writes logs/approval-demo.log (or LOG); exits non-zero
# if any check in `xagent-pi --approval-demo` fails.
#
#   WORK=/path/outside/repo BUSYBOX=/path/to/static/busybox sh run_xkernel.sh
#
# Builds the kernel itself; needs a built xagent-pi (`cargo build` in
# xagent-pi). BUSYBOX must be a static aarch64 binary, as for
# demo/build_rootfs.sh.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)
WORK=${WORK:?set WORK to a scratch directory outside the repo}
BUSYBOX=${BUSYBOX:?set BUSYBOX to a static aarch64 busybox binary}
PORT=${PORT:-61005}
LOG=${LOG:-$HERE/logs/approval-demo.log}
mkdir -p "$WORK" "$HERE/logs"

cd "$ROOT/x-kernel" || exit 1
# `justrun` boots whatever image was built last; a unit-test build would boot
# the test runner instead of the Broker. Build the normal kernel first.
make build UNITTEST=n >/dev/null 2>&1 || { echo "x-kernel build failed" >&2; exit 1; }
WORK=$WORK BUSYBOX=$BUSYBOX sh "$ROOT/demo/build_rootfs.sh" >/dev/null || exit 1
setsid make --no-print-directory justrun DISK_IMG="$WORK/rootfs.img" HOSTFWD_PORT="$PORT" \
    > "$WORK/serial.log" 2>&1 &
ready=no
for _ in $(seq 1 120); do
    # QEMU accepts on the forwarded port before the guest is up; wait until
    # the Broker itself answers a JSON-RPC request (any response will do).
    if python3 -I -c "
import json, socket, sys
s = socket.create_connection(('127.0.0.1', $PORT), 2)
s.settimeout(2)
s.sendall(b'{\"jsonrpc\":\"2.0\",\"id\":0,\"method\":\"ping\",\"params\":{}}\n')
sys.exit(0 if s.recv(4096).startswith(b'{') else 1)
" 2>/dev/null; then
        ready=yes
        break
    fi
    sleep 2
done
status=1
if [ "$ready" = yes ]; then
    {
        echo "# $(date -u +%Y-%m-%dT%H:%MZ) X-Kernel $(git rev-parse --short HEAD) (QEMU)"
        cd "$ROOT/xagent-pi" && XAGENT_BROKER_TOKEN=development-token timeout 300 \
            ./target/debug/xagent-pi --broker "127.0.0.1:$PORT" --workspace /workspace \
            --approval-demo -y 2>&1
    } > "$LOG"
    status=$?
    cat "$LOG"
else
    echo "broker did not come up; see $WORK/serial.log" >&2
fi
# `kill -TERM -- -PGID` is a no-op under dash; match the QEMU command line.
pkill -f "$WORK/rootfs.img"
sleep 1
pkill -9 -f "$WORK/rootfs.img" 2>/dev/null
exit "$status"
