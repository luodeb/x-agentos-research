#!/bin/sh
# Build the guest disk for the demo: a 64 MiB ext4 rootfs with
#   - the host's bash and its libraries (login shell that runs the autostart hook),
#   - a static BusyBox at /bin/busybox (the broker's `bash` tool and the `nc` probe use it),
#   - demo/workspace at /workspace,
#   - agent-broker-server, installed and autostarted by `make uapps`.
#
#   WORK=/path/outside/repo BUSYBOX=/path/to/static/busybox sh build_rootfs.sh
#
# BusyBox must be statically linked: the Agent Task only grants fs.read on the
# workspace and on the images it may exec, so a dynamic loader could not open
# its libraries. Ubuntu's busybox-static package provides one
# (`apt-get download busybox-static`, then `dpkg-deb -x`; binary at usr/bin/busybox).
set -eu
cd "$(dirname "$0")"
HERE=$(pwd)
KERNEL=$HERE/../x-kernel
WORK=${WORK:?set WORK to a scratch directory outside the repo}
BUSYBOX=${BUSYBOX:?set BUSYBOX to a static aarch64 busybox binary}

if readelf -l "$BUSYBOX" | grep -q 'INTERP'; then
    echo "$BUSYBOX is dynamically linked; a static build is required" >&2
    exit 1
fi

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
cp "$BUSYBOX" "$TREE/bin/busybox"
chmod 0755 "$TREE/bin/busybox"
cp -R "$HERE/workspace" "$TREE/workspace"
echo 'for f in /etc/profile.d/*.sh; do [ -r "$f" ] && . "$f"; done' > "$TREE/etc/profile"
echo 'root:x:0:0:root:/root:/bin/bash' > "$TREE/etc/passwd"
rm -f "$WORK/rootfs.img"
mkfs.ext4 -q -L xkroot -d "$TREE" "$WORK/rootfs.img" 64M

make -C "$KERNEL" --no-print-directory uapps DISK_IMG="$WORK/rootfs.img" UAPPS=agent-broker >/dev/null
echo "rootfs ready: $WORK/rootfs.img"
