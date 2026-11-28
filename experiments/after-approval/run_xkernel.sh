#!/bin/sh
# Run lifecycle-probe on X-Kernel (aarch64, QEMU+KVM): every experiment with the
# xkernel backend, then the judge-only control (`approval`) on the same kernel.
#
#   WORK=/path/outside/repo sh run_xkernel.sh
#
# The extracted log goes to logs/xkernel.log unless LOG names another file
# (../regress.sh uses that to compare a run against the committed log).
#
# Needs a built kernel (`make build` in ../../x-kernel) and the musl target:
#   rustup target add aarch64-unknown-linux-musl --toolchain 1.95.0
#
# Same minimal rootfs as ../revocation-residual/run_xkernel.sh: the host's bash
# and its shared libraries in a 64 MiB ext4 image. bash is needed here, not only
# as the login shell: e5 runs it as the agent's subprocess (guardscope P3).
set -eu
cd "$(dirname "$0")"
HERE=$(pwd)
KERNEL=$HERE/../../x-kernel
WORK=${WORK:?set WORK to a scratch directory outside the repo}
LOG=${LOG:-$HERE/logs/xkernel.log}

mkdir -p "$WORK"
TREE=$WORK/tree
rm -rf "$TREE"
mkdir -p "$TREE/bin" "$TREE/lib/aarch64-linux-gnu" "$TREE/etc/profile.d" \
    "$TREE/dev" "$TREE/proc" "$TREE/sys" "$TREE/tmp" "$TREE/root" "$TREE/usr/local/bin"
cp -L /bin/bash "$TREE/bin/bash"
ln -s bash "$TREE/bin/sh"
cp -L /lib/ld-linux-aarch64.so.1 "$TREE/lib/"
for lib in $(ldd /bin/bash | awk '/=> \//{print $3}'); do
    cp -L "$lib" "$TREE/lib/aarch64-linux-gnu/"
done
echo 'for f in /etc/profile.d/*.sh; do [ -r "$f" ] && . "$f"; done' > "$TREE/etc/profile"
echo 'root:x:0:0:root:/root:/bin/bash' > "$TREE/etc/passwd"
rm -f "$WORK/rootfs.img"
mkfs.ext4 -q -L xkroot -d "$TREE" "$WORK/rootfs.img" 64M

# The autostart line from uapp.toml runs the xkernel backend; append the
# judge-only control so both land in one boot.
make -C "$KERNEL" --no-print-directory uapps DISK_IMG="$WORK/rootfs.img" \
    UAPP_DIR="$HERE/uapps" UAPPS=lifecycle-probe >/dev/null
# The guest stays at a shell afterwards, so stop QEMU as soon as the probe
# prints its DONE line (bounded at 600 s).
setsid make -C "$KERNEL" --no-print-directory justrun DISK_IMG="$WORK/rootfs.img" \
    </dev/null >"$WORK/serial.log" 2>&1 &
QEMU=$!
i=0
while [ $i -lt 600 ] && ! grep -aq '^LIFECYCLE-PROBE-DONE' "$WORK/serial.log"; do
    sleep 1
    i=$((i + 1))
done
# `kill -TERM -- -PGID` is a no-op under dash and left this script waiting on
# QEMU forever; match the QEMU command line instead.
pkill -f "$WORK/rootfs.img" 2>/dev/null || true
sleep 1
pkill -9 -f "$WORK/rootfs.img" 2>/dev/null || true
wait "$QEMU" 2>/dev/null || true

grep -aq '^LIFECYCLE-PROBE-DONE' "$WORK/serial.log" || { echo "guest did not finish; see $WORK/serial.log" >&2; exit 1; }
# Kernel log records (ESC[37m[...] ... ESC[m ESC[m) interleave with the probe's
# output, sometimes mid-line and across lines; keep only the probe's text.
python3 - "$WORK/serial.log" "$LOG" <<'PY'
import re, sys
PROBE = re.compile(r"(RESULT |== e\d|E3 |E5 |e\d: |LIFECYCLE-PROBE-|worker: |    )")
raw = open(sys.argv[1], "rb").read().decode("utf-8", "replace").replace("\r", "")
start = raw.index("== e1 background exfiltration backend=xkernel")
end = raw.index("LIFECYCLE-PROBE-DONE", start) + len("LIFECYCLE-PROBE-DONE")
out = []
for line in raw[start:end].split("\n"):
    if "\x1b" in line:
        # A probe line that landed inside a kernel record: keep the probe part.
        clean = re.sub(r"\x1b\[[0-9;]*m", "", line)
        m = PROBE.search(clean)
        if not m or m.group(1) == "    ":
            continue
        line = clean[m.start():]
    if line.strip():
        out.append(line.rstrip())
open(sys.argv[2], "w").write("\n".join(out) + "\n")
PY
grep '^RESULT' "$LOG"
echo "log written to $LOG"
