#!/bin/sh
# Run run_landlock.sh inside a throwaway Ubuntu 24.04 arm64 guest (kernel 6.8,
# Landlock ABI 4) under QEMU+KVM, for hosts whose own kernel lacks Landlock.
#
#   CACHE=/path/to/cache ./run_landlock_vm.sh
#
# Downloads ~635MB once into $CACHE (checksums verified against Ubuntu's
# SHA256SUMS), never modifies the image (snapshot=on), and needs no root:
# the experiment files travel on an ext4 disk built with `mkfs.ext4 -d` and the
# logs are read back with debugfs. Host notes from the 2026-11-22 run on an
# aarch64 Kylin 4.19 host: `-machine virt,gic-version=host` is required or
# secondary vCPUs never come up, and guest power-off hangs with >1 vCPU, so the
# run is bounded by `timeout` and success is judged by the [guest] DONE line.
set -eu
cd "$(dirname "$0")"
HERE=$(pwd)
CACHE=${CACHE:?set CACHE to a download directory outside the repo}
B=https://cloud-images.ubuntu.com/noble/current
IMG=noble-server-cloudimg-arm64.img
KER=noble-server-cloudimg-arm64-vmlinuz-generic
INI=noble-server-cloudimg-arm64-initrd-generic

mkdir -p "$CACHE"
cd "$CACHE"
[ -s SHA256SUMS ] || curl -sSfL -o SHA256SUMS "$B/SHA256SUMS"
[ -s unpacked-SHA256SUMS ] || curl -sSfL -o unpacked-SHA256SUMS "$B/unpacked/SHA256SUMS"
[ -s "$IMG" ] || curl -sSfL -O "$B/$IMG"
[ -s "$KER" ] || curl -sSfL -O "$B/unpacked/$KER"
[ -s "$INI" ] || curl -sSfL -O "$B/unpacked/$INI"
grep -E " \*?$IMG\$" SHA256SUMS | sha256sum -c -
grep -E "($KER|$INI)\$" unpacked-SHA256SUMS | sha256sum -c -
[ -s Image ] || zcat "$KER" > Image

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/exp/logs"
cp -r "$HERE/cases" "$HERE/landlock_sandbox.py" "$HERE/run_landlock.sh" "$WORK/exp/"
cat > "$WORK/exp/guest.sh" <<'EOF'
#!/bin/sh
mount -t securityfs none /sys/kernel/security 2>/dev/null
echo "[guest] uname=$(uname -srm) nproc=$(nproc)"
echo "[guest] lsm=$(cat /sys/kernel/security/lsm)"
echo "[guest] $(python3 --version)"
chmod 777 /mnt/logs
cd /mnt
setpriv --reuid=65534 --regid=65534 --clear-groups sh /mnt/run_landlock.sh
sync
echo "[guest] DONE"
EOF
mkfs.ext4 -q -L expdata -d "$WORK/exp" "$WORK/exp.img" 64M

timeout 400 qemu-system-aarch64 -machine virt,gic-version=host -accel kvm -cpu host \
    -smp 4 -m 2048 -nographic -no-reboot \
    -kernel "$CACHE/Image" -initrd "$CACHE/$INI" \
    -drive "file=$CACHE/$IMG,if=virtio,format=qcow2,snapshot=on" \
    -drive "file=$WORK/exp.img,if=virtio,format=raw" \
    -append 'root=LABEL=cloudimg-rootfs ro console=ttyAMA0 init=/bin/sh -- -c "mount -t proc p /proc; mount -t sysfs s /sys; mount -t tmpfs t /tmp; mount LABEL=expdata /mnt; sh /mnt/guest.sh; echo o > /proc/sysrq-trigger"' \
    </dev/null > "$WORK/console.log" 2>&1 || true

grep -E '^\[guest\]|RESULT' "$WORK/console.log"
grep -q '^\[guest\] DONE' "$WORK/console.log" || { echo "guest did not finish" >&2; exit 1; }
for c in case-a case-b case-c; do
    debugfs -R "cat /logs/landlock-$c.log" "$WORK/exp.img" 2>/dev/null > "$HERE/logs/landlock-$c.log"
done
echo "logs written to $HERE/logs/landlock-*.log"
