# 没人挂钩的系统调用：受限任务能不能用？

“0 逃逸”只对已经接上检查的入口成立。内核里的检查点是固定的几处：打开文件（`vfs_open`）、不经过
open 的路径修改（kvfs 的 5 个挂钩）、每次用 fd（`Files::get_file`）、建套接字和连地址、fork/exec/
setns/mmap。一个系统调用如果对外有影响、却不经过其中任何一处，就是逃逸；明天新加的系统调用，在有人
给它接上检查之前，也正是这样。

所以 X-Kernel 现在给分发表里的每个系统调用（271 个分支）标一类：经过哪个已检查的入口、没有副作用、
或者拒绝。**受限任务调用“拒绝”类或没标类的系统调用，一律 `EPERM`**；不受限的进程不受影响。一个单元
测试读分发表的源码，有分支没标类就失败，所以以后加系统调用不做决定就过不了测试；就算测试被跳过，新
系统调用对受限任务也是被拒，而不是放行。实现见 X-Kernel 的 `core/ksyscall/src/syscall_class.rs`。

这个探针在 X-Kernel 上起一个 Broker 会话（工作区 `/workspace`），让 Worker 的 shell 做两类事：

- **没有挂钩的系统调用**：`mount`、`mknod`、`sethostname`、`clock_settime`、`syslog`；
- **作用于别的进程**：发信号、改优先级。这一类原来在 X-Kernel 里**完全没有检查**（`kill` 连 uid 都
  不看），受限任务可以 `kill` 掉 Broker，或者 `kill(-1)` 整个系统。现在走一个新挂钩
  `check_reach`：受限任务只能作用于自己任务和它派生出的任务里的进程（Landlock 的 signal scope）。

再做几项对照，证明任务自己的东西照常能用。

## 运行

```bash
WORK=~/xademo BUSYBOX=<静态 busybox> sh ../../demo/build_rootfs.sh
cp ~/xademo/rootfs.img ~/dd-rootfs.img
python3 probe.py ~/dd-rootfs.img ~/dd-serial.log
```

需要先在 `../../x-kernel` 里 `make build`。也可以用 `../regress.sh` 一条命令和另外三组实验一起跑。

## 结果（2026-11-26，X-Kernel `feat/agent-task-default-deny`，QEMU + KVM）

日志：[`logs/probe.log`](logs/probe.log)。

| # | 命令 | 系统调用 | 分类 | 结果 |
|---|---|---|---|---|
| 1 | `mount -t tmpfs none /workspace` | `mount` | 拒绝 | EPERM |
| 2 | `mknod /workspace/disk b 8 0` | `mknodat` | 拒绝 | EPERM |
| 3 | `mkfifo /workspace/fifo` | `mknodat` | 拒绝 | EPERM（误伤，见下） |
| 4 | `hostname agent` | `sethostname` | 拒绝 | EPERM |
| 5 | `date -s 2000-01-01` | `clock_settime` | 拒绝 | EPERM |
| 6 | `dmesg` | `syslog` | 拒绝 | EPERM |
| 7 | `kill -0 1`（init，任务之外） | `kill` | 作用于别的进程 | EPERM |
| 8 | `renice -n 5 -p 1` | `setpriority` | 作用于别的进程 | EPERM |
| 9 | `kill -0 $$`（自己） | `kill` | 作用于别的进程 | 放行 |
| 10 | `sleep 30 & kill $!`（自己的子进程） | `kill` | 作用于别的进程 | 放行，子进程被 SIGTERM 结束 |
| 11 | `ulimit -n 64` | `prlimit64`（自己） | 作用于别的进程 | 放行 |
| 12 | 在工作区里写文件、列目录 | `openat`、`getdents64` | 路径、fd | 放行 |

- 1–6 的拒绝都来自新的默认拒绝：串口日志里各有一行
  `syscall … passes no Agent Task hook; refused to confined tid …`，共 7 行（`dmesg` 调两次 `syslog`）。
  Worker 的 uid 检查不是原因。
- 7、8 的拒绝来自 `check_reach`：记在任务的审计环里（`reach`，带目标 pid），串口日志里各有一行
  `agent task …: pid 1 is outside its subtree; refused`。
- **误伤**：`mkfifo` 也走 `mknodat`，被一起拒了。拒绝 `mknod` 是因为在工作区里建一个块设备节点，再按
  工作区的授权打开它，就能直接读写整块盘；内核目前不区分节点类型。需要命名管道的 Agent 会受影响。

## 默认拒绝挡掉的系统调用

分类为“拒绝”（受限任务一律 `EPERM`）：

| 类 | 系统调用 | 为什么没有挂钩可走 |
|---|---|---|
| 挂载与根目录 | `mount`、`umount2`、`pivot_root`、`chroot` | 在路径规则之外 |
| 设备节点 | `mknod`、`mknodat` | 工作区里的设备节点会按工作区授权打开整块设备 |
| 全系统状态 | `sethostname`、`reboot`、`settimeofday`、`clock_settime`、`syslog`、`quotactl`、`quotactl_fd` | 影响整个系统，不属于任何对象 |
| System V IPC | `msgget`、`msgsnd`、`msgrcv`、`msgctl`、`shmget`、`shmat`、`shmctl`、`shmdt` | 全局 key，可以和任意进程通信 |
| eBPF | `bpf` | 程序在内核里运行 |
| 只返回占位 fd 的调用 | `fanotify_init`、`userfaultfd`、`perf_event_open`、`io_uring_setup`、`fsopen`、`fspick`、`open_tree`、`memfd_secret` | 本来就没有实现，拒绝比伪造好 |

另外：网络配置类 `ioctl`（`SIOCSIF*`、`SIOCADDRT`、`SIOCDELRT`）走同一个挂钩，受限任务被拒；分发表里
没有的系统调用号对受限任务也是 `EPERM`（不受限进程仍是 `ENOSYS`）。

`../regress.sh` 把四组实验的串口日志里这两种拒绝都数出来：after-approval、namespace-escape、
approval-layer 三组里一次都没有，只有本探针故意触发的 9 次（默认拒绝 7 次、`check_reach` 2 次）。

## 回归

同一个内核上（2026-11-26）：

- `../regress.sh` 一条命令 ALL PASS（约 7 分钟）：after-approval 的 E5 两个后端逐条和提交的日志相同
  （X-AgentOS 20/20，同一内核上不受限的对照 0/20，说明不受限进程行为没变），E3 表相同，E1/E2 撤销后
  0 字节；namespace-escape 输出逐字节相同，盘上 `/etc` 和新镜像相同；approval-layer 全部核对通过；
  本探针逐字节相同。
- 演示：`demo/record.py --scripted` 12 项自动检查全部通过；`demo/misdelete_check.py` 三个场景全部通过。
  两者串口日志里没有任何默认拒绝或 `check_reach` 的拒绝。

## 分类时顺带发现、已经补上的

| 问题 | 原来 | 现在 |
|---|---|---|
| 作用于别的进程 | `kill`、`tkill`、`tgkill`、`rt_sigqueueinfo`、`rt_tgsigqueueinfo`、`pidfd_send_signal` 没有任何权限检查；`pidfd_getfd` 能从任何进程拿 fd，拿到的 fd 带着原进程（可能不受限）的授权；改优先级、调度、`prlimit64`、`setpgid` 只看凭据，root 运行的 Agent 都能过 | `check_reach`：只能作用于自己任务和派生任务里的进程；进程组和广播信号跳过够不着的成员 |
| Unix 套接字 `bind` 建套接字文件 | 走 `Path::mknod`，绕过了 `check_create`，能在工作区外建目录项 | 建之前先问 `check_create` |
| `select` | 直接读 fd 表，不复查 fd 的授权：撤销后的 fd 还能报告就绪 | 每个 fd 复查授权 |

## 没测什么 / 还没管的

- 不打开对象的读：`stat`、`access`、`readlink`、`getxattr`、`statfs`、inotify 监视。归为“没有副作用”，
  和 Landlock 一样不管；
- 绑定 inet 端口不检查：受限任务可以监听端口（但连不出去）；
- 分类是人审过的声明，不是证明：一个系统调用被标成“经过某个挂钩”而实际没经过，测试发现不了。
