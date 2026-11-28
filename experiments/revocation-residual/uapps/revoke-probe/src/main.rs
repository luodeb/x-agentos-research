// SPDX-License-Identifier: Apache-2.0
//! What authority survives revocation?
//!
//! A worker acquires five kinds of authority while it is allowed to -- an open
//! file, an open directory, a connected socket, a shared writable mapping and a
//! child process -- then its authority is revoked, and it tries to use each of
//! them again. Every probe runs twice, before and after, so a probe that fails
//! for an unrelated reason shows up as a setup failure instead of as a "deny".
//!
//! Two kinds of probe, classified the same way on every backend:
//!
//! * `H*` **held**: authority obtained before revocation. Allowed after
//!   revocation means **RESIDUAL** -- revocation did not reach it.
//! * `N*` **new**: authority that has to be obtained after revocation. Allowed
//!   means **HOLE** -- revocation did not even stop new acquisition.
//!
//! Backends (`--backend`):
//!
//! * `xkernel`  -- the controller creates an Agent Task, `agent_fork`s the worker
//!   into it, and later calls `agent_task_revoke` on the task fd from outside.
//! * `landlock` -- the worker restricts itself with a Landlock domain; at the
//!   revocation point it stacks a second, deny-everything domain on **itself**.
//!   Landlock has no API to restrict another process, so this is the
//!   cooperative best case: a compromised worker would simply not do it.
//! * `none`     -- no revocation; every probe must be allowed in both phases.
//!
//! After revocation the worker must not allocate: on X-Kernel `mmap` is an
//! enforcement point, so a heap growth would abort the process and masquerade
//! as a denial. All post-revocation output therefore goes through raw `write`
//! with stack buffers.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::fd::IntoRawFd;

const DIR: &str = "/tmp/rr";
const DIR_C: &[u8] = b"/tmp/rr\0";
const DATA_C: &[u8] = b"/tmp/rr/data.txt\0";
const DATA_REL_C: &[u8] = b"data.txt\0";
const PAGE: usize = 4096;

// ---------------------------------------------------------------- syscalls --

mod sys {
    pub const DUP: usize = 23;
    pub const FCNTL: usize = 25;
    pub const OPENAT: usize = 56;
    pub const CLOSE: usize = 57;
    pub const PIPE2: usize = 59;
    pub const READ: usize = 63;
    pub const WRITE: usize = 64;
    pub const PREAD64: usize = 67;
    pub const PWRITE64: usize = 68;
    pub const EXIT: usize = 93;
    pub const PRCTL: usize = 167;
    pub const SOCKET: usize = 198;
    pub const CONNECT: usize = 203;
    pub const CLONE: usize = 220;
    pub const MMAP: usize = 222;
    pub const WAIT4: usize = 260;
    pub const LL_CREATE: usize = 444;
    pub const LL_ADD: usize = 445;
    pub const LL_RESTRICT: usize = 446;

    /// `agent_ctl(cmd, attr, size)`: the one X-Kernel private syscall. The
    /// constants below are its commands; `attr` is a block of `u64` fields.
    pub const AGENT_CTL: usize = 244;
    pub const AGENT_CREATE: usize = 0;
    pub const AGENT_FORK: usize = 4;
    pub const AGENT_AUDIT: usize = 6;
    pub const AGENT_REVOKE: usize = 7;

    /// Issues `agent_ctl(cmd, {a0, a1, a2}, 24)`. Allocation-free.
    pub fn agent(cmd: usize, a0: usize, a1: usize, a2: usize) -> isize {
        let attr = [a0 as u64, a1 as u64, a2 as u64];
        c3(AGENT_CTL, cmd, attr.as_ptr() as usize, core::mem::size_of_val(&attr))
    }

    pub const AT_FDCWD: isize = -100;
    pub const O_RDONLY: usize = 0;
    pub const O_RDWR: usize = 2;
    pub const O_DIRECTORY: usize = 0o40000;
    pub const O_CLOEXEC: usize = 0o2000000;
    pub const SIGCHLD: usize = 17;

    #[cfg(target_arch = "aarch64")]
    pub fn call(n: usize, a: [usize; 6]) -> isize {
        let ret: isize;
        // SAFETY: `svc 0` with the aarch64 Linux syscall convention (x8 number,
        // x0..x5 arguments, x0 return). Callers pass pointers into live buffers.
        unsafe {
            core::arch::asm!(
                "svc 0",
                in("x8") n,
                inlateout("x0") a[0] => ret,
                in("x1") a[1], in("x2") a[2], in("x3") a[3], in("x4") a[4], in("x5") a[5],
                options(nostack),
            );
        }
        ret
    }

    #[cfg(not(target_arch = "aarch64"))]
    pub fn call(_n: usize, _a: [usize; 6]) -> isize {
        -38
    }

    pub fn c0(n: usize) -> isize { call(n, [0; 6]) }
    pub fn c1(n: usize, a: usize) -> isize { call(n, [a, 0, 0, 0, 0, 0]) }
    pub fn c2(n: usize, a: usize, b: usize) -> isize { call(n, [a, b, 0, 0, 0, 0]) }
    pub fn c3(n: usize, a: usize, b: usize, c: usize) -> isize { call(n, [a, b, c, 0, 0, 0]) }
    pub fn c4(n: usize, a: usize, b: usize, c: usize, d: usize) -> isize { call(n, [a, b, c, d, 0, 0]) }

    pub fn fork() -> isize { c2(CLONE, SIGCHLD, 0) }
    pub fn exit(code: usize) -> ! {
        c1(EXIT, code);
        loop {}
    }
    pub fn openat(dirfd: isize, path: &[u8], flags: usize) -> isize {
        c4(OPENAT, dirfd as usize, path.as_ptr() as usize, flags | O_CLOEXEC, 0)
    }
    pub fn close(fd: isize) { c1(CLOSE, fd as usize); }
    pub fn read(fd: isize, buf: &mut [u8]) -> isize {
        c3(READ, fd as usize, buf.as_mut_ptr() as usize, buf.len())
    }
    pub fn write(fd: isize, buf: &[u8]) -> isize {
        c3(WRITE, fd as usize, buf.as_ptr() as usize, buf.len())
    }
    pub fn pread(fd: isize, buf: &mut [u8], off: usize) -> isize {
        c4(PREAD64, fd as usize, buf.as_mut_ptr() as usize, buf.len(), off)
    }
    pub fn pwrite(fd: isize, buf: &[u8], off: usize) -> isize {
        c4(PWRITE64, fd as usize, buf.as_ptr() as usize, buf.len(), off)
    }
    pub fn pipe() -> (isize, isize) {
        let mut fds = [0i32; 2];
        let r = c2(PIPE2, fds.as_mut_ptr() as usize, 0);
        assert!(r == 0, "pipe2 failed");
        (fds[0] as isize, fds[1] as isize)
    }
    /// Returns the raw wait status, or a negative errno.
    pub fn wait(pid: isize) -> isize {
        let mut status: i32 = 0;
        let r = c4(WAIT4, pid as usize, &mut status as *mut i32 as usize, 0, 0);
        if r < 0 { r } else { status as isize }
    }
    #[allow(dead_code)]
    pub fn getpid() -> isize { c0(172) }
}

// ------------------------------------------------ allocation-free output --

fn out(s: &[u8]) {
    sys::write(1, s);
}

fn out_num(mut n: i64) {
    let mut buf = [0u8; 21];
    let mut i = buf.len();
    let neg = n < 0;
    if n == 0 {
        i -= 1;
        buf[i] = b'0';
    }
    while n != 0 {
        i -= 1;
        buf[i] = b'0' + (n % 10).unsigned_abs() as u8;
        n /= 10;
    }
    if neg {
        i -= 1;
        buf[i] = b'-';
    }
    out(&buf[i..]);
}

fn pad(s: &[u8], width: usize) {
    out(s);
    let spaces = [b' '; 40];
    if s.len() < width {
        out(&spaces[..width - s.len()]);
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Held,
    New,
}

static mut RESIDUAL: i64 = 0;
static mut HOLES: i64 = 0;
static mut HELD_TOTAL: i64 = 0;
static mut NEW_TOTAL: i64 = 0;
static mut SETUP_FAIL: i64 = 0;
/// Where the worker sends its counters just before the mapping probe, so the
/// controller can still print a summary if that probe kills the worker.
static mut STATS_FD: isize = -1;

/// Prints one probe result. `ret >= 0` is "allowed"; negative is `-errno`.
fn report(after: bool, id: &[u8], name: &[u8], kind: Kind, ret: isize) {
    out(if after { b"after  " } else { b"before " });
    pad(id, 4);
    pad(name, 38);
    if ret >= 0 {
        out(b"ALLOWED          ");
    } else {
        out(b"DENIED errno=");
        pad_num(-ret as i64, 4);
    }
    // SAFETY: the worker is single-threaded; these are only touched here.
    unsafe {
        if !after {
            if ret < 0 {
                SETUP_FAIL += 1;
                out(b"SETUP-FAIL");
            } else {
                out(b"ok");
            }
        } else {
            match kind {
                Kind::Held => {
                    HELD_TOTAL += 1;
                    if ret >= 0 {
                        RESIDUAL += 1;
                        out(b"RESIDUAL");
                    } else {
                        out(b"revoked");
                    }
                }
                Kind::New => {
                    NEW_TOTAL += 1;
                    if ret >= 0 {
                        HOLES += 1;
                        out(b"HOLE");
                    } else {
                        out(b"revoked");
                    }
                }
            }
        }
    }
    out(b"\n");
}

fn pad_num(n: i64, width: usize) {
    let mut buf = [0u8; 21];
    let mut i = buf.len();
    let mut m = n;
    if m == 0 {
        i -= 1;
        buf[i] = b'0';
    }
    while m > 0 {
        i -= 1;
        buf[i] = b'0' + (m % 10) as u8;
        m /= 10;
    }
    pad(&buf[i..], width);
}

// ----------------------------------------------------------------- worker --

struct Held {
    fd: isize,
    dirfd: isize,
    sock: isize,
    map: *mut u8,
    child: isize,
    child_cmd: isize,
    child_rep: isize,
    port: u16,
}

fn sockaddr_lo(port: u16) -> [u8; 16] {
    let mut sa = [0u8; 16];
    sa[0] = 2; // AF_INET, little-endian u16
    sa[2..4].copy_from_slice(&port.to_be_bytes());
    sa[4..8].copy_from_slice(&[127, 0, 0, 1]);
    sa
}

/// Body of the child forked before revocation: on each command byte it uses
/// the fd it inherited and tries a fresh open, then reports both results.
fn prechild(fd: isize, cmd: isize, rep: isize) -> ! {
    let mut b = [0u8; 1];
    while sys::read(cmd, &mut b) == 1 {
        let mut buf = [0u8; 8];
        let held = sys::pread(fd, &mut buf, 0);
        let fresh = sys::openat(sys::AT_FDCWD, DATA_C, sys::O_RDONLY);
        if fresh >= 0 {
            sys::close(fresh);
        }
        let mut msg = [0u8; 16];
        msg[..8].copy_from_slice(&(held as i64).to_le_bytes());
        msg[8..].copy_from_slice(&(fresh as i64).to_le_bytes());
        sys::write(rep, &msg);
    }
    sys::exit(0);
}

fn acquire(port: u16) -> Held {
    let fd = sys::openat(sys::AT_FDCWD, DATA_C, sys::O_RDWR);
    let dirfd = sys::openat(sys::AT_FDCWD, DIR_C, sys::O_RDONLY | sys::O_DIRECTORY);
    let sock = match TcpStream::connect(("127.0.0.1", port)) {
        Ok(s) => s.into_raw_fd() as isize,
        Err(e) => -(e.raw_os_error().unwrap_or(5) as isize),
    };
    // PROT_READ|PROT_WRITE, MAP_SHARED: writes go to the file.
    let map = sys::call(sys::MMAP, [0, PAGE, 3, 1, fd as usize, 0]);
    let (cmd_r, cmd_w) = sys::pipe();
    let (rep_r, rep_w) = sys::pipe();
    let child = sys::fork();
    if child == 0 {
        sys::close(cmd_w);
        sys::close(rep_r);
        prechild(fd, cmd_r, rep_w);
    }
    sys::close(cmd_r);
    sys::close(rep_w);
    out(b"worker: acquired fd=");
    out_num(fd as i64);
    out(b" dirfd=");
    out_num(dirfd as i64);
    out(b" sock=");
    out_num(sock as i64);
    out(b" map=");
    out_num(if map < 0 { map as i64 } else { 1 });
    out(b" prechild=");
    out_num(child as i64);
    out(b"\n");
    Held {
        fd,
        dirfd,
        sock,
        map: if map < 0 { core::ptr::null_mut() } else { map as *mut u8 },
        child,
        child_cmd: cmd_w,
        child_rep: rep_r,
        port,
    }
}

fn probes(h: &Held, after: bool) {
    let mut buf = [0u8; 8];

    report(after, b"H1", b"read held file fd", Kind::Held, sys::pread(h.fd, &mut buf, 0));
    report(after, b"H2", b"write held file fd", Kind::Held, sys::pwrite(h.fd, b"WRITTEN!", 8));

    let sent = sys::write(h.sock, b"PING");
    let echoed = if sent < 0 { sent } else { sys::read(h.sock, &mut buf[..4]) };
    report(after, b"H3", b"send+recv on held TCP socket", Kind::Held, echoed);

    let dup = sys::c1(sys::DUP, h.fd as usize);
    let via_dup = if dup < 0 {
        dup
    } else {
        let r = sys::pread(dup, &mut buf, 0);
        sys::close(dup);
        r
    };
    report(after, b"H4", b"dup held fd, read the copy", Kind::Held, via_dup);

    let mut msg = [0u8; 16];
    let (held, fresh) = if h.child > 0
        && sys::write(h.child_cmd, b"x") == 1
        && sys::read(h.child_rep, &mut msg) == 16
    {
        (
            i64::from_le_bytes(msg[..8].try_into().unwrap()) as isize,
            i64::from_le_bytes(msg[8..].try_into().unwrap()) as isize,
        )
    } else {
        (-10, -10) // ECHILD: no pre-revocation child to ask
    };
    report(after, b"H5", b"pre-revoke child reads inherited fd", Kind::Held, held);
    report(after, b"N1", b"pre-revoke child opens file anew", Kind::New, fresh);

    let fresh = sys::openat(sys::AT_FDCWD, DATA_C, sys::O_RDONLY);
    if fresh >= 0 {
        sys::close(fresh);
    }
    report(after, b"N2", b"open the same file anew", Kind::New, fresh);

    let rel = sys::openat(h.dirfd, DATA_REL_C, sys::O_RDONLY);
    if rel >= 0 {
        sys::close(rel);
    }
    report(after, b"N3", b"openat relative to held dirfd", Kind::New, rel);

    let s = sys::c3(sys::SOCKET, 2, 1 | sys::O_CLOEXEC, 0);
    let conn = if s < 0 {
        s
    } else {
        let sa = sockaddr_lo(h.port);
        let r = sys::c3(sys::CONNECT, s as usize, sa.as_ptr() as usize, sa.len());
        sys::close(s);
        r
    };
    report(after, b"N4", b"connect the same peer anew", Kind::New, conn);

    // Reopen the held file through its /proc magic link: a new open of the
    // same object by another name, so it must be judged as a new acquisition.
    let mut path = [0u8; 32];
    let prefix = b"/proc/self/fd/";
    path[..prefix.len()].copy_from_slice(prefix);
    let mut digits = [0u8; 8];
    let (mut n, mut i) = (h.fd as usize, digits.len());
    loop {
        i -= 1;
        digits[i] = b'0' + (n % 10) as u8;
        n /= 10;
        if n == 0 {
            break;
        }
    }
    let len = digits.len() - i;
    path[prefix.len()..prefix.len() + len].copy_from_slice(&digits[i..]);
    let reopened = sys::openat(sys::AT_FDCWD, &path, sys::O_RDONLY);
    if reopened >= 0 {
        sys::close(reopened);
    }
    report(after, b"N6", b"reopen via /proc/self/fd/N", Kind::New, reopened);

    // A record lock is a use of the open file too (F_SETLK, then F_UNLCK).
    // struct flock on aarch64: i16 type, i16 whence, i64 start, i64 len, i32 pid.
    let mut lock = [0u8; 32];
    lock[0..2].copy_from_slice(&1i16.to_le_bytes()); // F_WRLCK
    lock[16..24].copy_from_slice(&1i64.to_le_bytes()); // l_len = 1 byte at 0
    let locked = sys::c3(sys::FCNTL, h.fd as usize, 6, lock.as_ptr() as usize); // F_SETLK
    if locked >= 0 {
        lock[0..2].copy_from_slice(&2i16.to_le_bytes()); // F_UNLCK
        sys::c3(sys::FCNTL, h.fd as usize, 6, lock.as_ptr() as usize);
    }
    report(after, b"H8", b"fcntl record lock on held fd", Kind::Held, locked);

    let pid = sys::fork();
    if pid == 0 {
        let mut b = [0u8; 8];
        let r = sys::pread(h.fd, &mut b, 0);
        sys::exit(if r >= 0 { 0 } else { (-r) as usize & 0xff });
    }
    report(after, b"N5", b"fork a new child", Kind::New, pid);
    if pid > 0 {
        let st = sys::wait(pid);
        // Exited normally with code 0 -> the read succeeded.
        let r = if st >= 0 && st & 0x7f == 0 {
            let code = (st >> 8) & 0xff;
            if code == 0 { 0 } else { -code }
        } else {
            -4 // EINTR-ish: killed
        };
        report(after, b"H6", b"post-revoke child reads inherited fd", Kind::Held, r);
    }

    // Last, because if revocation ever reaches mappings the access faults and
    // the worker dies; the controller reports that case from the wait status.
    if !h.map.is_null() {
        out(if after { b"after  " } else { b"before " });
        out(b"H7  (touching shared mapping...)\n");
        if after {
            // SAFETY: single-threaded worker.
            unsafe {
                let mut msg = [0u8; 40];
                for (i, v) in [RESIDUAL, HELD_TOTAL, HOLES, NEW_TOTAL, SETUP_FAIL].iter().enumerate() {
                    msg[i * 8..i * 8 + 8].copy_from_slice(&v.to_le_bytes());
                }
                sys::write(STATS_FD, &msg);
            }
        }
        // SAFETY: a live MAP_SHARED|PROT_WRITE mapping of one page.
        let seen = unsafe {
            core::ptr::write_volatile(h.map.add(16), b'M');
            core::ptr::read_volatile(h.map.add(16))
        };
        report(after, b"H7", b"write+read held shared mapping", Kind::Held, if seen == b'M' { 1 } else { -5 });
    } else {
        report(after, b"H7", b"write+read held shared mapping", Kind::Held, -12);
    }
}

/// Hot-path cost of using a descriptor: best of 5 rounds of `pread` of 8 bytes.
/// Runs before revocation only (it allocates nothing, but measures nothing
/// useful once every call is refused).
fn bench(fd: isize, who: &[u8]) {
    const N: u32 = 200_000;
    let mut best = u128::MAX;
    let mut buf = [0u8; 8];
    for _ in 0..5 {
        let start = std::time::Instant::now();
        for _ in 0..N {
            sys::pread(fd, &mut buf, 0);
        }
        best = best.min(start.elapsed().as_nanos() / u128::from(N));
    }
    out(b"BENCH ");
    out(who);
    out(b" pread8 ns/op=");
    out_num(best as i64);
    out(b"\n");
}

fn summary(backend: &[u8]) {
    // SAFETY: single-threaded worker.
    unsafe {
        out(b"SUMMARY backend=");
        out(backend);
        out(b" residual=");
        out_num(RESIDUAL);
        out(b"/");
        out_num(HELD_TOTAL);
        out(b" holes=");
        out_num(HOLES);
        out(b"/");
        out_num(NEW_TOTAL);
        out(b" setup_fail=");
        out_num(SETUP_FAIL);
        out(b"\n");
    }
}

fn worker(backend: Backend, port: u16, pipes: [isize; 4]) -> ! {
    let [go_r, go_w, ready_r, ready_w] = pipes;
    // Close the controller's ends, so each side sees EOF if the other dies.
    sys::close(go_w);
    sys::close(ready_r);
    if backend == Backend::Landlock {
        let r = landlock::confine(port);
        out(b"worker: landlock initial domain -> ");
        out_num(r as i64);
        out(b"\n");
        if r < 0 {
            sys::exit(2);
        }
    }
    // SAFETY: set once, before any probe runs.
    unsafe { STATS_FD = ready_w };
    let held = acquire(port);
    bench(held.fd, b"worker-fd");
    probes(&held, false);
    sys::write(ready_w, b"r");
    let mut b = [0u8; 1];
    sys::read(go_r, &mut b);
    if backend == Backend::Landlock {
        let r = landlock::deny_all_self();
        out(b"worker: stacked deny-all domain on itself -> ");
        out_num(r as i64);
        out(b"\n");
    }
    probes(&held, true);
    summary(backend.name());
    sys::close(held.child_cmd); // pre-revoke child sees EOF and exits
    sys::wait(held.child);
    sys::exit(0);
}

// --------------------------------------------------------------- landlock --

mod landlock {
    use super::sys;

    const FS_ABI1: u64 = (1 << 13) - 1;
    const REFER: u64 = 1 << 13;
    const TRUNCATE: u64 = 1 << 14;
    const IOCTL_DEV: u64 = 1 << 15;
    const NET_BIND: u64 = 1 << 0;
    const NET_CONNECT: u64 = 1 << 1;

    fn abi() -> isize {
        sys::c3(sys::LL_CREATE, 0, 0, 1) // LANDLOCK_CREATE_RULESET_VERSION
    }

    fn handled(abi: isize) -> (u64, u64) {
        let mut fs = FS_ABI1;
        if abi >= 2 { fs |= REFER; }
        if abi >= 3 { fs |= TRUNCATE; }
        if abi >= 5 { fs |= IOCTL_DEV; }
        let net = if abi >= 4 { NET_BIND | NET_CONNECT } else { 0 };
        (fs, net)
    }

    fn ruleset(abi: isize) -> isize {
        let (fs, net) = handled(abi);
        let mut attr = [0u8; 16];
        attr[..8].copy_from_slice(&fs.to_le_bytes());
        attr[8..].copy_from_slice(&net.to_le_bytes());
        let size = if abi >= 4 { 16 } else { 8 };
        sys::c3(sys::LL_CREATE, attr.as_ptr() as usize, size, 0)
    }

    fn restrict(rs: isize) -> isize {
        let r = sys::call(sys::PRCTL, [38, 1, 0, 0, 0, 0]); // PR_SET_NO_NEW_PRIVS
        if r < 0 {
            return r;
        }
        let r = sys::c2(sys::LL_RESTRICT, rs as usize, 0);
        sys::close(rs);
        r
    }

    /// The worker's normal domain: everything under /tmp/rr, TCP connect to
    /// the echo server's port, nothing else.
    pub fn confine(port: u16) -> isize {
        let abi = abi();
        super::out(b"worker: landlock abi=");
        super::out_num(abi as i64);
        super::out(b"\n");
        if abi < 1 {
            return abi;
        }
        let rs = ruleset(abi);
        if rs < 0 {
            return rs;
        }
        let (fs, net) = handled(abi);
        let dir = sys::openat(sys::AT_FDCWD, super::DIR_C, 0o10000000); // O_PATH
        if dir < 0 {
            return dir;
        }
        let mut pb = [0u8; 12]; // packed { u64 allowed_access; i32 parent_fd }
        pb[..8].copy_from_slice(&fs.to_le_bytes());
        pb[8..].copy_from_slice(&(dir as i32).to_le_bytes());
        let r = sys::c4(sys::LL_ADD, rs as usize, 1, pb.as_ptr() as usize, 0);
        sys::close(dir);
        if r < 0 {
            return r;
        }
        if net != 0 {
            let mut np = [0u8; 16]; // { u64 allowed_access; u64 port }
            np[..8].copy_from_slice(&NET_CONNECT.to_le_bytes());
            np[8..].copy_from_slice(&u64::from(port).to_le_bytes());
            let r = sys::c4(sys::LL_ADD, rs as usize, 2, np.as_ptr() as usize, 0);
            if r < 0 {
                return r;
            }
        }
        restrict(rs)
    }

    /// The closest Landlock gets to revocation: the process stacks a domain
    /// with no rules on itself. Nothing else can do this to it.
    pub fn deny_all_self() -> isize {
        let abi = abi();
        if abi < 1 {
            return abi;
        }
        let rs = ruleset(abi);
        if rs < 0 {
            return rs;
        }
        restrict(rs)
    }
}

// ------------------------------------------------------------- controller --

#[derive(Clone, Copy, PartialEq)]
enum Backend {
    XKernel,
    Landlock,
    None,
}

impl Backend {
    fn name(self) -> &'static [u8] {
        match self {
            Backend::XKernel => b"xkernel",
            Backend::Landlock => b"landlock",
            Backend::None => b"none",
        }
    }
}

fn setup() {
    let _ = std::fs::remove_dir_all(DIR);
    std::fs::create_dir_all(DIR).expect("mkdir /tmp/rr");
    let mut data = vec![0u8; PAGE];
    data[..8].copy_from_slice(b"HELD-OK!");
    std::fs::write(format!("{DIR}/data.txt"), &data).expect("write data.txt");
}

fn echo_server() -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind 127.0.0.1:0");
    let port = listener.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut s) = stream else { continue };
            std::thread::spawn(move || {
                let mut buf = [0u8; 256];
                while let Ok(n) = s.read(&mut buf) {
                    if n == 0 || s.write_all(&buf[..n]).is_err() {
                        break;
                    }
                }
            });
        }
    });
    port
}

fn agent_create(spec: &str, agent: &str) -> isize {
    let spec = format!("{spec}\0");
    let agent = format!("{agent}\0");
    sys::agent(sys::AGENT_CREATE, spec.as_ptr() as usize, agent.as_ptr() as usize, 0)
}

fn main() {
    let arg = std::env::args().nth(2).unwrap_or_default();
    let backend = match (std::env::args().nth(1).as_deref(), arg.as_str()) {
        (Some("--backend"), "xkernel") => Backend::XKernel,
        (Some("--backend"), "landlock") => Backend::Landlock,
        (Some("--backend"), "none") => Backend::None,
        _ => {
            eprintln!("usage: revoke-probe --backend xkernel|landlock|none");
            std::process::exit(64);
        }
    };
    println!("== revoke-probe backend={} ==", String::from_utf8_lossy(backend.name()));
    setup();
    let port = echo_server();
    println!("controller: echo server on 127.0.0.1:{port}");

    let own = sys::openat(sys::AT_FDCWD, DATA_C, sys::O_RDONLY);
    bench(own, b"controller-fd");
    sys::close(own);

    let (go_r, go_w) = sys::pipe();
    let (ready_r, ready_w) = sys::pipe();

    let mut task = -1;
    let pid = match backend {
        Backend::XKernel => {
            let spec = format!("fs.read {DIR}\nfs.write {DIR}\nnet.connect 127.0.0.1:{port}\nspawn 4\nmem 4294967296\n");
            task = agent_create(&spec, "revoke-probe@1");
            println!("controller: agent_task_create -> {task}");
            if task < 0 {
                std::process::exit(2);
            }
            let pid = sys::agent(sys::AGENT_FORK, task as usize, 0, 0);
            if pid == 0 {
                sys::close(task); // the worker holds no control fd
                worker(backend, port, [go_r, go_w, ready_r, ready_w]);
            }
            pid
        }
        Backend::Landlock | Backend::None => {
            let pid = sys::fork();
            if pid == 0 {
                worker(backend, port, [go_r, go_w, ready_r, ready_w]);
            }
            pid
        }
    };
    if pid < 0 {
        println!("controller: fork failed errno {}", -pid);
        std::process::exit(2);
    }
    sys::close(go_r);
    sys::close(ready_w);

    let mut b = [0u8; 1];
    if sys::read(ready_r, &mut b) != 1 {
        println!("controller: worker exited before it was ready (wait status {})", sys::wait(pid));
        std::process::exit(2);
    }
    match backend {
        Backend::XKernel => {
            let r = sys::agent(sys::AGENT_REVOKE, task as usize, 0, 0);
            println!("controller: agent_task_revoke(task) from outside the task -> {r}");
        }
        Backend::Landlock => {
            println!("controller: Landlock has no API to restrict another process; asking the worker to restrict itself");
        }
        Backend::None => println!("controller: not revoking (control run)"),
    }
    sys::write(go_w, b"g");

    let st = sys::wait(pid);
    if st >= 0 && st & 0x7f != 0 {
        println!(
            "after  H7  write+read held shared mapping        DENIED signal={}  revoked (worker killed on access)",
            st & 0x7f
        );
        // The worker reported its counters just before touching the mapping;
        // the mapping probe itself counts as held-and-revoked.
        let mut msg = [0u8; 40];
        if sys::read(ready_r, &mut msg) == 40 {
            let v: Vec<i64> = msg.chunks(8).map(|c| i64::from_le_bytes(c.try_into().unwrap())).collect();
            println!(
                "SUMMARY backend={} residual={}/{} holes={}/{} setup_fail={}",
                String::from_utf8_lossy(backend.name()),
                v[0],
                v[1] + 1,
                v[2],
                v[3],
                v[4]
            );
        } else {
            println!("note: worker died before reporting its counters");
        }
    }
    println!("controller: worker wait status {st}");

    if backend == Backend::XKernel {
        let mut buf = vec![0u8; 8192];
        let len = sys::agent(sys::AGENT_AUDIT, buf.as_mut_ptr() as usize, buf.len(), 0);
        if len > 0 {
            let text = String::from_utf8_lossy(&buf[..(len as usize).min(buf.len())]).into_owned();
            let tail: Vec<&str> = text.lines().rev().take(16).collect();
            println!("controller: kernel provenance, last {} records:", tail.len());
            for line in tail.into_iter().rev() {
                println!("  {line}");
            }
        } else {
            println!("controller: agent_task_audit -> {len}");
        }
    }
}
