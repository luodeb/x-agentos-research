#!/bin/sh
# Run revoke-probe on X-Kernel (aarch64, QEMU+KVM) and save the serial output.
#
#   WORK=/path/outside/repo sh run_xkernel.sh
#
# Needs a built kernel (`make build` in ../../x-kernel after copying
# platforms/kplat-aarch64/qemu_defconfig to .config) and the musl target:
#   rustup target add aarch64-unknown-linux-musl --toolchain 1.95.0
#
# The rootfs is a 64 MiB ext4 image holding only the host's bash and its three
# shared libraries -- the probe is static and needs nothing else. This replaces
# `make rootfs`, whose download from gitee is not reachable from every network.
# The probe runs from /etc/profile.d via the uapp autostart hook; the guest
# stays at a shell afterwards, so the run is bounded by `timeout` and success is
# judged by the REVOKE-PROBE-DONE line.
set -eu
cd "$(dirname "$0")"
HERE=$(pwd)
KERNEL=$HERE/../../x-kernel
WORK=${WORK:?set WORK to a scratch directory outside the repo}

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

make -C "$KERNEL" --no-print-directory uapps DISK_IMG="$WORK/rootfs.img" \
    UAPP_DIR="$HERE/uapps" UAPPS=revoke-probe >/dev/null
timeout 150 make -C "$KERNEL" --no-print-directory justrun DISK_IMG="$WORK/rootfs.img" \
    </dev/null >"$WORK/serial.log" 2>&1 || true

grep -q '^REVOKE-PROBE-DONE' "$WORK/serial.log" || { echo "guest did not finish; see $WORK/serial.log" >&2; exit 1; }
sed -n '/^== revoke-probe backend=xkernel/,/^REVOKE-PROBE-DONE/p' "$WORK/serial.log" \
    | tr -d '\r' > "$HERE/logs/xkernel.log"
grep '^SUMMARY' "$HERE/logs/xkernel.log"
echo "log written to $HERE/logs/xkernel.log"
