#!/bin/sh
# Run lifecycle-probe (landlock and approval backends) inside an Ubuntu 24.04 arm64 guest
# (kernel 6.8, Landlock ABI 4) under QEMU+KVM -- the same static binary that
# runs on X-Kernel. Both backends run as nobody: `landlock` is the judge plus a
# Linux sandbox, `approval` the judge alone.
#
#   CACHE=/path/to/cache sh run_landlock_vm.sh
#
# Shares the image cache and boot recipe with
# ../linux-enforcement-baseline/run_landlock_vm.sh (see its header for the host
# notes: gic-version=host, timeout-bounded power-off). Run as nobody; no root.
set -eu
cd "$(dirname "$0")"
HERE=$(pwd)
CACHE=${CACHE:?set CACHE to a download directory outside the repo}
B=https://cloud-images.ubuntu.com/noble/current
IMG=noble-server-cloudimg-arm64.img
KER=noble-server-cloudimg-arm64-vmlinuz-generic
INI=noble-server-cloudimg-arm64-initrd-generic
PROBE=$HERE/uapps/lifecycle-probe/target/aarch64-unknown-linux-musl/release/lifecycle-probe

(cd uapps/lifecycle-probe && RUSTFLAGS="-C linker=rust-lld -C link-self-contained=yes" \
    cargo build --quiet --release --target aarch64-unknown-linux-musl)

mkdir -p "$CACHE"
cd "$CACHE"
[ -s SHA256SUMS ] || curl -sSfL -o SHA256SUMS "$B/SHA256SUMS"
[ -s unpacked-SHA256SUMS ] || curl -sSfL -o unpacked-SHA256SUMS "$B/unpacked/SHA256SUMS"
[ -s "$IMG" ] || curl -sSfL -O "$B/$IMG"
[ -s "$KER" ] || curl -sSfL -O "$B/unpacked/$KER"
[ -s "$INI" ] || curl -sSfL -O "$B/unpacked/$INI"
grep -E " \*?$IMG\$" SHA256SUMS | sha256sum -c - >/dev/null
grep -E "($KER|$INI)\$" unpacked-SHA256SUMS | sha256sum -c - >/dev/null
[ -s Image ] || zcat "$KER" > Image

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/exp"
cp "$PROBE" "$WORK/exp/lifecycle-probe"
cat > "$WORK/exp/guest.sh" <<'EOF'
#!/bin/sh
ip link set lo up
echo "[guest] uname=$(uname -srm)"
cd /tmp
setpriv --reuid=65534 --regid=65534 --clear-groups /mnt/lifecycle-probe --all landlock
setpriv --reuid=65534 --regid=65534 --clear-groups /mnt/lifecycle-probe --all approval
echo "[guest] DONE"
EOF
mkfs.ext4 -q -L expdata -d "$WORK/exp" "$WORK/exp.img" 16M

timeout 420 qemu-system-aarch64 -machine virt,gic-version=host -accel kvm -cpu host \
    -smp 4 -m 2048 -nographic -no-reboot \
    -kernel "$CACHE/Image" -initrd "$CACHE/$INI" \
    -drive "file=$CACHE/$IMG,if=virtio,format=qcow2,snapshot=on" \
    -drive "file=$WORK/exp.img,if=virtio,format=raw" \
    -append 'root=LABEL=cloudimg-rootfs ro console=ttyAMA0 init=/bin/sh -- -c "mount -t proc p /proc; mount -t sysfs s /sys; mount -t tmpfs t /tmp; mount LABEL=expdata /mnt; sh /mnt/guest.sh; echo o > /proc/sysrq-trigger"' \
    </dev/null > "$WORK/console.log" 2>&1 || true

grep -q '^\[guest\] DONE' "$WORK/console.log" || { cat "$WORK/console.log" | tail -30; echo "guest did not finish" >&2; exit 1; }
sed -n '/^\[guest\] uname/,/^\[guest\] DONE/p' "$WORK/console.log" | tr -d '\r' > "$HERE/logs/linux.log"
grep '^RESULT' "$HERE/logs/linux.log"
echo "log written to $HERE/logs/linux.log"
