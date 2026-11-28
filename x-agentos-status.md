# X-AgentOS 现状记录

> 记录时间:2026-11-14
> 基线:X-Kernel `6335cbe71`(aarch64,QEMU)
> 相关文档:[`x-agentos-rust-meetup.md`](x-agentos-rust-meetup.md)(愿景)、[`x-kernel/docs/agent-task-architecture.md`](x-kernel/docs/agent-task-architecture.md)(设计与论证,1439 行)

这份文档回答三个问题:**现在能跑什么、它是怎么做的、哪些还没做。**
所有数字来自本机实测,复现命令在第 9 节。

---

## 1. 一句话结论

内核里有了一个 **Agent Task 一等对象**,并且它在 **8 个执行点**上真正拦得住:派生、fork、
exec、open、connect、setns、mmap、撤销/结束。用户态能创建、收窄、派生、撤销、结束它,
并通过内核侧的审计环看到"谁被拒、拒的是什么"。

**Transaction 已有用户态 MVP、内核状态机和 memfs 暂存后端;copy-up 与原子持久提交尚未完成。**
资源限额里,进程数是双实现(cgroup 休眠 + 计数生效),
内存只有计数。这两点在第 8 节列明。

---

## 2. 立论与判据

### 2.1 立论(不是"Linux 做不到")

对照组实验(`experiments/linux-enforcement-baseline/`)用一个**尽力而为**的
seccomp-notify supervisor 测了 Linux 用户态强制的上限:

| 用例 | 机制 | 实测 |
|---|---|---|
| **A** `openat2` | 过滤器只列 `openat`,程序改用 `openat2` | **逃逸**,42 条通知里提到该文件的记录 **0** |
| **B** TOCTOU | supervisor 解析路径后 `CONTINUE`,另一进程 `rename(2)` 原子切换 | 20000 次尝试,**5204/11286 = 46%**、**5367/11212 = 48%** 逃逸 |
| **C** 孤儿进程 | 双 fork 后父进程退出,孙进程 reparent 到 pid 1 | `deny` → 误杀;`allow` → **读到 `OUTSIDE-SECRET`** |

三条失败的**性质不同**:A 可修但无界(syscall 面 ≠ 操作面);B、C 是结构性的。

**修订(2026-11-22):Landlock 对照组。** 同一份策略、同三个用例程序,改由 Landlock
(Ubuntu 24.04,内核 6.8,ABI 4,uid 65534)强制:A 被拒(EACCES);B 四轮共 26 万次尝试 0 逃逸;
C 的孙进程 reparent 后仍在 domain 内被拒。**因此上面的"结构性"只对 seccomp-notify 成立,不是
Linux 用户态强制的上限。** 判据 1、4(按对象、只收窄)Landlock 已经具备,不能再作为相对 Linux 的
差异点;仍成立的差异是外部撤销、额度、判据 2(按内容 exec)、按字面地址联网,以及它们在
**同一个任务对象**上一并派生、撤销、结束——见实验 README"还剩什么"一节。

### 2.2 五条判据

从上面推出来的不是"要更快",而是五条设计判据。后面每个实现细节都能回到这里:

1. **裁决必须按对象,不按名字。** 路径字符串在两个时刻之间会变。
2. **按内容,不按名字。** 可执行文件用 `sha256`,不用路径。
3. **授权是封闭集。** 没有条目 = 没有权限,不是"没限制"。
4. **只能收窄,不能变宽。** 派生是这条规则的唯一表达。
5. **内核只在它能亲自核实的量上做决定。** 名字类的东西一律不进内核。

---

## 3. 内核契约对象

`process/kprocess/src/agent_task.rs`(1449 行)

### 3.1 结构

```rust
pub struct AgentTaskIdentity {
    id: u64,
    parent: Option<Arc<AgentTaskIdentity>>,   // 父链,用于子树判定
    depth: u16,
    initiator: u32,                            // 发起者 uid,取自凭据
    agent: Option<Box<str>>,                   // agent 标签,取自第二个参数
    grants: SpinNoIrq<Option<Vec<Capability>>>,// 权限,None = 不受限(仅启动任务)
    namespaces: SpinNoIrq<Option<NamespaceBinding>>,
    cgroup: SpinNoIrq<Option<Arc<kcgroup::Cgroup>>>,
    budget: SpinNoIrq<Option<Budget>>,         // 限额,与权限分离
    state: AtomicU8,                           // live / revoked
}

pub struct Capability {
    kind: Kind,                       // FsRead|FsWrite|FsExec|NetConnect|Spawn|Memory
    target: String,                   // 声明的目标文本
    peer: Option<(IpAddr, u16)>,      // net.connect 解析后的字面地址
    anchor: Option<Anchor>,           // fs.* 解析后的对象
}

pub struct Budget { pub processes: u32, pub memory_bytes: u64 }

pub struct Anchor {                   // 授权绑定的对象,不绑名字
    Node  { sb: Weak<SuperBlock>, ino: u64 },
    Entry { sb: Weak<SuperBlock>, parent_ino: u64, name: Box<str> },
}

pub struct NamespaceBinding { proxy: Arc<NsProxy>, fs: Option<FsStruct> }
```

**三个刻意的结构决定:**

- `agent_task` 在 `Process` 上是**非 Option**(`SpinNoIrq<Arc<AgentTaskIdentity>>`)。
  "进程没有身份"和"fork 忘了派生"因此是编译错误,不是评审义务。
- **权限与限额分离。** 一个任务可以被授予"能派生"而不规定几个,也可以反过来。
- **用量不是计数器。** `usage()` 每次从活进程集合推导(`cgroup.pids_current()` 优先,
  否则扫已发布进程表)。上一版维护 `live` 计数器,必须在退出、每条失败路径、
  以及未来任何新增路径上归还——四条里三条已承重。删掉计数器是删掉一类 bug。

### 3.2 代数

```
covers(parent, child):
  fs.read / fs.write  -> 逐分量路径前缀（/work 覆盖 /work/a，不覆盖 /workshop；/ 覆盖一切）
  fs.exec / net.connect -> 精确相等（内容哈希 / 字面地址）
  spawn / mem         -> 数值 <=
派生：请求条目不满足 covers 则【丢弃】，不拒绝；限额【钳制】到父任务的值
```

`spawn 5` 从持有 `spawn 2` 的父任务派生,得到的是 limit 2,不是"条目被丢弃"——
丢弃会让报告出来的任务比实际创建的小。

### 3.3 文本文法

spec 是文本,一行一条,内核与用户态共用同一语法:

```text
fs.read     /work/src
fs.write    /work
fs.exec     sha256:0f3a...        # 内容寻址,不是路径
net.connect 10.0.0.5:443          # 只接受字面地址
spawn       4                      # 同时存活进程上限
mem         67108864               # 同时映射字节上限
# 注释与空行忽略
```

**域名在解析阶段就 `EINVAL`**,不是"接受但绑不到东西"。后者更糟:spec 仍然读起来像
已授予,而每次 connect 都失败,且失败点离原因很远。

---

## 4. 私有 ABI:`agent_ctl`(244)

**修订(2026-11-23):** 原来每个操作占一个号,12 个操作用满了 244–255。现在收拢成**一个**系统调用
`agent_ctl(cmd, attr, size)`,形同 `bpf(2)`:
- `cmd` 在寄存器里,seccomp 仍可按操作过滤;
- `attr` 是若干 `u64` 字段,按 `clone3`/`openat2` 的可扩展结构体规则处理:短块缺省为零,长块未知部分
  必须为零,否则返回 `E2BIG`;
- 新功能只加命令,245–259 全部空出;未知命令返回 `EINVAL`,其余号返回 `ENOSYS`。

Linux 的私有区间从 `__NR_arch_specific_syscall`(aarch64 = 244)开始,且只在 aarch64 和 loongarch64 上空闲。

| cmd | 命令(原调用名) | 字段 | 返回 |
|---|---|---|---|
| 0 | `TASK_CREATE`(`agent_task_create`) | `spec, agent, ns_flags` | task fd |
| 1 | `TASK_ENTER`(`agent_task_enter`) | `fd` | `0` |
| 2 | `TASK_STATUS`(`agent_task_status`) | `fd, buf, len` | 未截断长度 |
| 3 | `IMAGE_ID`(`agent_task_image_id`) | `fd, buf, len` | 未截断长度(`sha256:<hex>`) |
| 4 | `TASK_FORK`(`agent_fork`) | `fd` | 父进程得子 pid,子进程得 `0` |
| 5 | `TASK_SELF`(`agent_task_self`) | `buf, len` | 未截断长度 |
| 6 | `AUDIT`(`agent_task_audit`) | `buf, len` | 未截断长度 |
| 7 | `TASK_REVOKE`(`agent_task_revoke`) | `fd` | `0` |
| 8 | `TASK_END`(`agent_task_end`) | `fd` | 被 SIGKILL 瞄准的进程数 |
| 9 | `TXN_CREATE`(`agent_txn_create`) | `task_fd, root_fd, flags` | txn fd |
| 10 | `TXN_CTL`(`agent_txn_ctl`) | `txn_fd, op, arg` | Seal/Commit/Abort/Rollback |
| 11 | `TXN_READ`(`agent_txn_read`) | `txn_fd, kind, offset, buf, len` | 未截断总长度 |

**为什么 `agent_task_image_id` 存在:** runtime 必须用某个东西构造 `fs.exec` 条目,
而唯一诚实的来源是内核自己的答案。用户态自己算哈希 = 两套实现,分歧就是绕过。

---

## 5. 八个执行点

| # | 位置 | 判据 | 失败 |
|---|---|---|---|
| 1 | `derive`(create) | 收窄代数 + 限额钳制 | `EACCES` |
| 2 | `fork_process_runtime` | `usage().processes + 1` 对祖先链 | `EAGAIN` |
| 3 | `ExecRequest::prepare` | 镜像 `sha256` 对 `fs.exec` | `EACCES` |
| 4 | `VfsFileBuilder::vfs_open`,以及不经过 open 的变更(删、建、改名、链接、改属性) | 解析出的 `Path` 对 `Anchor`;改名和链接不得扩权 | `EACCES` |
| 5 | `connect_with_cred`、带地址的 `sendto`/`sendmsg`、`sys_socket`、Unix 名字解析 | 字面对端地址;只许 IPv4 TCP/UDP 和 Unix 套接字;Unix 路径套接字要对套接字文件有 `fs.write`,abstract 名字只能是本任务子树绑定的 | `EACCES` |
| 6 | `sys_setns_{nsfd,pidfd}` | 目标是否在创建时的 bundle 内 | `EACCES` |
| 7 | `sys_mmap` | `usage().memory_bytes + len` 对祖先链 | `ENOMEM` |
| 8 | 全部执行点 | `is_revoked()` 优先于一切授权 | `EACCES` |

### 5.1 派生(`TASK_CREATE`)

在当前进程的 fs 上下文里解析 spec、绑定锚点、创建 cgroup、记录审计。
`initiator` 取自 `Cred`,**不从 spec 取**——让 agent 自报发起人等于允许冒用。

### 5.2 fork(`TASK_FORK` / 普通 fork)

在子进程存在之前检查,失败不产生任何副作用。`agent_fork` 把身份**绑定在 fork 内部**
(创建之后、发布之前),所以不存在"子进程正以父进程全部权限运行"的窗口。普通
`fork` + `enter` 才有那个窗口,这正是 `agent_fork` 存在的理由。

### 5.3 exec(内容寻址)

在 `ExecRequest::prepare` 里,对**已打开**的 `VfsFile` 算 `sha256`(用调用者自有偏移,
不扰动 `f_pos`),与 `fs.exec` 精确比较。

- 不受限任务直接返回,**不算哈希**——启动路径零成本。
- 内核任务上下文(`try_as_thread()` 为 `None`)放行:启动时 init 是内核任务 exec 起来的,
  用 `as_thread()` 会 panic。**这一条是第一次启动崩掉之后补上的。**

### 5.4 open(对象寻址)

kvfs 不认识 agent task,所以钩子反向:kvfs 暴露 `OpenAccessPolicy`,kprocess 用
`#[macros::register_init]` 在启动时注册。检查在 `vfs_open`,即路径解析之后、fd 绑定之前。

`Anchor` 决定"授权绑在什么上":

| 授权时的目标 | 锚点 | 匹配 |
|---|---|---|
| 已存在的 inode | `Node { sb, ino }` | 该 inode;若是目录,含整棵子树 |
| 尚不存在的路径 | `Entry { sb, parent_ino, name }` | 该父目录 inode + 名字 |

`O_PATH` 豁免(不带读写权,对象只能通过另一次 open 到达,那一次会被检查)。
解析不出来的授权 = 零授权(失败关死)。解析在锁外做(路径解析会分配、取文件系统锁,
拿着 `SpinNoIrq` 是死锁)。

**不经过 open 的变更(2026-11-23 补上)。** 原来只有 open 和 `O_CREAT` 受检查,于是
连 `/etc` 都打不开的任务照样能 `rm /etc/passwd`、`mv`、`mkdir`、`ln -s`、`chmod`,
而且工作区外没有暂存区,改动直接落盘、不进审计(QEMU 实测复现;这一项原来输给 Landlock)。
现在 kvfs 对每类变更各调一次策略,规则照 Landlock:

| 变更 | 钩子 | 需要 |
|---|---|---|
| `mkdir`、`mknod`、`symlink`、`O_CREAT` | `check_create` | 覆盖新条目的 `fs.write` |
| `unlink`、`rmdir` | `check_remove` | 覆盖该条目的 `fs.write` |
| `rename`(`RENAME_EXCHANGE` 两个方向各查一次) | `check_move` | 两端 `fs.write`;目标处的 `fs.read`/`fs.write` 源处必须已有(REFER 规则) |
| `link` | `check_link` | 新条目 `fs.write`;同样不得扩权 |
| `chmod`、`chown`、`utimes`、`setxattr`、`removexattr`、按名 `truncate` | `check_setattr` | 覆盖对象的 `fs.write` |

撤销后全部拒绝并审计(`remove`、`rename`、`link`、`setattr`)。事务里同样先映射成工作区
的逻辑路径。还没覆盖:`mount`、`umount`、`pivot_root`、`chroot`。

### 5.5 connect(字面地址)

检查在内核**即将拨号**的地址上。名字不能作为单位:验证 `api.internal:443` 需要在内核
里解析它,等于把 DNS 放进 TCB,并让一个可被竞态的解析器决定检查比较的是什么。

**补齐网络这一面(2026-11-24,做 guardscope 路径评测时发现,未提交):** 原来只有 `connect`
查 `net.connect`。下面三类都绕得过去,现在补上了:
- UDP 带目的地址的 `sendto`/`sendmsg`:不建连接就能发。现在和 `connect` 一样查字面地址;
- Unix 套接字完全不查。现在路径套接字要对套接字文件本身有 `fs.write`(Linux 的 DAC 也要求写权限);
  abstract 名字没有文件可授权,只能连到本任务或其子任务绑定的名字(同 Landlock 的 scope);
  knet 的名字解析是 `connect` 和 `sendto` 的共同入口,检查放在那里;
- 原始 IP、packet、vsock、netlink 套接字只看 uid。现在受限任务只能建 IPv4 的 TCP、UDP 和
  Unix 套接字;`socketpair` 不受影响。

经 Unix 套接字建立的连接也打上授权标记,撤销时一起失效。改动:kprocess +108 行,
`posix/net` 和 `net/knet` 共 34 行。威胁表 kprocess T-16。

### 5.6 setns(可变窄,不可换)

任务创建时捕获 `NsProxy`。`setns` 只能进入该 bundle 的成员;`unshare` 放行,
因为它创建全新 namespace,只会让任务看得更少。

**这条比它看起来重要:** 一个能 join 宿主 mount/net namespace 的任务,回来时看到的是
另一个 `/`、另一个网络,其它所有检查不需要被绕过——它们自动失效。

### 5.7 按指定组合派生子任务

`agent_task_create` 的 `ns_flags` 让 broker 直接说"这个子任务拿到自己的 mount namespace"。
组合在**创建时**从调用者的组合派生(准备失败即失败,且记录下来的就是真正运行的),
`agent_fork` 在第一个线程可运行前安装它,连同重新定位的 fs context——只装 proxy 不装
fs context,root/cwd 会指向父任务树里的 mount。

`NEWPID` 返回 `EINVAL`:PID namespace 必须在 fork 分配标识符之前确定。

### 5.8 mmap(内存限额)

在 `resolved_range()` 之后、真正映射之前,用同一个 `length`。祖先链上任何一级超限
即 `ENOMEM`。

### 5.9 撤销与结束

| 调用 | 效果 |
|---|---|
| `agent_task_revoke` | 只收权,进程继续活着;授权保持可读,只是不再生效 |
| `agent_task_end` | 收权 + 向**运行在它下面**的进程投递 SIGKILL + 记录数量 |

`end` 的归属看**当前身份**(不是"谁付的账"),并且包含子树。调用者自己不会被杀,
除非它本来就运行在这个任务下——这正是 runtime 能从自己的某个线程里结束任务的原因。

启动任务(id 0)不可撤销:总得有东西能运行。

**实测边界(2026-11-22,`experiments/revocation-residual/`):** 撤销只作用于**新获取**。撤销后:
- 重新 open、经 dirfd 的 `openat`、connect、fork 全部 `EACCES`,任务里已经存在的子进程也一起失效;
- 撤销前已打开的文件 fd(读、写、`dup`)、已连接的 socket、已有的共享可写映射、子进程继承的 fd
  **全部仍可用**,共 6/6 残留,而且不进审计环。

这是因为 8 个执行点都在获取时检查,`read`/`write`/`send` 和内存访问不过执行点。
Landlock 在这一半同样是 7/7 残留。

**修复(同日,X-Kernel 工作区,未提交):描述符携带授权。**
- 按授权打开的文件和按 `net.connect` 连接的 socket,在打开文件描述上记下授予它的任务;
- `Files::get_file` 是所有 fd 系统调用的必经点,在这里检查本任务和祖先链是否已撤销,
  拒绝写入审计环(`use … deny`);
- 结果:残留从 6/6 降到 1/6,只剩共享映射;`dup`、继承的副本一起失效;
  `pread` 开销 +32 ns(+2.7%),和启动间抖动同一个量级。

**第二步(同日,未提交):共享映射。**
- 打过标的文件建了共享映射后,登记进一个全局索引(从文件指向授权);
- 撤销时,对授权已失效的文件调新的 `AddressSpace::zap_mappings`,清掉它在所有地址空间里的
  页表项;
- 共享文件映射缺页时重新检查授权,已撤销就 SIGBUS;
- 结果:残留 **0/6**,未拦住 0/5,连跑 3 次结果一致;kprocess、kvfs、filemap 单元测试 503/503 通过;
- 私有文件映射(含 exec 镜像)有意不处理,否则撤销会变成"进程缺页时就死",时机不确定。

**第三步(2026-11-23,未提交):**
- 所有执行点改为顺着祖先链检查(`is_withdrawn_in_chain`)。原来父任务被撤销后,子任务仍能
  新获取权限;
- `fcntl` 记录锁补上授权检查;
- 逐条看过的绕过路径:`pidfd_getfd`、`sendfile`/`splice`、`/proc/self/fd/N` 重开、io_uring
  (未实现)、epoll(只漏就绪事件);
- 探针加了 N6、H8 之后:X-Kernel 残留 0/7、漏拦 0/6,Landlock 残留 8/8、漏拦 2/6;
  单元测试 504/504 通过。

**第四步(2026-11-23,做演示视频时发现,未提交):**
- **撤销不再拦匿名内存。** 原来 mmap 执行点也查撤销,结果撤销后的 Worker 下一次分配内存就失败退出,
  "只收权、不杀进程"变成了"在不确定的时刻杀进程"。内存是额度,不是对某个对象的权限,所以
  `check_memory` 只查额度。文件映射仍要先拿 fd,而 fd 已经被撤销拦住;
- **被拒绝的 `O_CREAT` 不再留下空文件。** 原来 open 策略在 `vfs_open` 里检查已解析的对象,而文件在
  更早的 `lookup_open` 里就建好了:open 被拒,空文件却留在原地。现在 kvfs 加了 `check_create`,在创建
  之前、父目录锁之外,按"父目录 + 名字"检查 `fs.write`,审计记为 `create … deny`。这一条不只在撤销后
  成立,对从来没有写权限的任务同样成立;
- **涉及子目录的提交不再误报冲突。** koverlay 的 Version 原来连目录大小一起比较,而 memfs 快照报目录项
  个数、ext4 lower 报块大小,永远不相等:只要目录本身出现在变更里,就会返回 EBUSY。删除目录时是 Commit 失败,
  新建目录时是之后的 Rollback 失败;"误删后靠事务撤回"在 ext4 上走不通(实测 `rm -rf` 一个子目录后 Commit 返回 EBUSY)。现在目录只比较类型、mode、uid/gid。单元测试的 lower 是 memfs,
  所以测不出来;`demo/misdelete_check.py` 在 QEMU 里验证了 abort、commit 后 rollback,以及往已有子目录新增文件(对照)三种情况,
  内核单元测试 6058 项全过;
- 回归:revoke-probe 逐项结果不变(残留 0/7、漏拦 0/6);kprocess 136、kvfs 328、ksyscall 220 个单元测试
  全部通过,clippy 通过;演示 `xagent-pi --demo --scripted` 四幕在 QEMU 里通过,Seal 清单里只有 DEMO.md。

**放行之后的实验(2026-11-24,`experiments/after-approval/`):** 同一个静态二进制,在 X-Kernel
和 Ubuntu 24.04(Linux 6.8,Landlock ABI 4)上对比“只有裁判”“裁判 + Landlock”“X-AgentOS”三种做法:
- E1 后台外传:命令返回后它起的上传进程继续传。收回后 2 秒,无沙箱 7.56 MB、Landlock 7.55 MB、
  X-AgentOS 0 B(0.6 ms 后首次被拒,进程没被杀);
- E2 脱离进程组:`setsid` 出去的守护进程在杀进程组后三边都活着。再收回 1 秒:无沙箱 3.78 MB、
  Landlock 3.76 MB、X-AgentOS 0 B;任务 status 里还认得它,`END` 回收;
- E3 委托链:撤销中间一层,下两层 8 项(已持有的文件和连接、新 open、新 connect)X-AgentOS 8/8 失效,
  Landlock 2/8,无沙箱 0/8;
- E4 延迟:撤销开始到忙循环 Worker 首次被拒约 8 µs,和共享映射数无关;`REVOKE` 调用 6 µs
  (无映射)到 322 µs(64 个映射);委托深度 16 层时 `pread` 慢约 11%;
- E5 guardscope 15 条路径的 20 个越界用例:X-AgentOS 20/20,Landlock 15/20,无沙箱 0/20。

另外发现 `agent-task-demo` 的 spawn、ns、revoke 三个模式在 `c213579b` 上 abort,补丁前后相同。
原因是 `mem` 默认额度为 0。上面"内核实测 10 个模式"一表需要重新确认。

---

## 6. 审计(provenance)

固定 128 条的环,`agent_task::record` 追加,`agent_task_audit` 读出:

```text
1 task=0 uid=0 agent=0000000000000000 derive 1 allow
2 task=1 uid=0 agent=28827a5ac73bed8b revoke 0 allow
3 task=1 uid=0 agent=28827a5ac73bed8b open c0 deny
4 task=1 uid=0 agent=28827a5ac73bed8b map 20000000 deny
```

每条的字段:**用户、agent(标签哈希)、任务、操作、目标、判定**。目标分别是 inode、
打包的对端地址、摘要前缀、子任务 id、请求字节数。

留的正是"被攻破的 runtime 会停止记录"的那些事件:拒绝、派生、撤销、结束。

---

## 7. 用户态原型 `agent-task-demo`

`uapps/agent-task-demo/`(源码 3492 行),guest 里开机自启。15 个模式:

**用户态模型(5)**:`--self-check`(16 条契约行)、`--trace`、`--trace=projected`、
`--diff`、`--request <file>`(裁决外部产生的能力请求)

**内核实测(10)**:

| 模式 | 证明了什么 |
|---|---|
| `--kernel-task` | 对象存在:创建 A、在 A 下建 B、B 丢弃未覆盖条目、重进 A 被拒 |
| `--kernel-fork` | 子进程**出生即窄**,全程没有人调用 `enter` |
| `--kernel-exec` | 同一任务、同一调用、只换路径:一条拒一条放 |
| `--kernel-read` | 授权跟着**对象**走,不跟路径:改名后仍可读,冒名者被拒 |
| `--kernel-spawn` | 并发上限 + 退出归还,且"只回来一个"可区分 |
| `--kernel-ns` | `setns` 出 bundle 被拒,`unshare` 放行 |
| `--kernel-ns-derive` | 子任务拿到**自己的** mount namespace(拒绝本身即证据) |
| `--kernel-revoke` | 收权后同一读被拒,而授权仍可读 |
| `--kernel-end` | 子树被 SIGKILL 回收,任务自己报告 revoked |
| `--kernel-mem` | 64 MiB 限额下,1 MiB 通过、512 MiB `ENOMEM` |

---

## 8. 与愿景文档的对照(诚实清单)

### 8.1 已对齐

| 愿景条目 | 状态 |
|---|---|
| AgentTask 成为一等执行单元 | ✅ 非 Option 字段 + 8 个执行点 |
| Identity 四层(用户/agent/任务/子任务) | ✅ `initiator` / `agent` / `id` / `parent` |
| Capability 在执行点被检查 | ✅ 5 类授权,全部有执行点 |
| 派生子任务收缩权限与预算 | ✅ 代数 + 钳制 |
| 任务结束时统一回收 | ✅ `agent_task_end`(子树 SIGKILL) |
| 能力可被收回 | ✅ `agent_task_revoke`,六点优先检查 |
| 系统知道变化由谁造成 | ⚠️ 只到"谁被拒、拒的是什么"(见 8.2) |

### 8.2 偏离与未做

| 项 | 状态 | 说明 |
|---|---|---|
**Transaction / overlay** | **部分实现** | 用户态 MVP、`ktxn`、eager memfs 后端和 `agent_ctl` 的事务命令已落地;copy-up、原子可见和持久恢复未完成 |
| 内存限额的 cgroup 后端 | 无 | kcgroup 只有 pids 控制器;`usage().memory_bytes` 仍是扫 VMA |
| 进程限额的 cgroup 后端 | 已实现但**休眠** | 开发用的 guest 无活跃 pids 控制器,`describe` 显示 `pids limited by counting` |
| 并发创建竞争 | 未关 | 回退路径下是"检查"不是"预留",并发 fork 可各自看到空位。cgroup 路径激活后才关 |
| CPU 时间限额 | 未做 | 只有进程数与内存两个维度 |
| 审计持久化 | 未做 | 128 条内存环,无落盘、无重放 |
| 文件事务提交/回滚 | 原型已做 | memfs 暂存 + 逐文件提交 + 冲突检查回滚;不是原子持久事务 |
| 按指定组合派生 | ✅ 已做 | `ns_flags` |

### 8.3 与愿景的三处"形状"差异(有意为之,需主动说明)

1. **Capability 是 `(kind, target)`**,不是 `{resource, operations, constraints}`。
   好处是覆盖代数可判定、执行点精确;代价是"同一对象的读+写"要两条,写不进约束
   (大小、次数、内容)。
2. **`fs.exec sha256:` 而非 `process.exec(cargo)`** —— 加强,不是偏离:按内容而不是按名字。
3. **域名被拒而非被解析** —— 名字属于 runtime 收到的意图,地址属于内核能验证的契约。
   用户态原型也只用字面地址,让两套实现接受**同一个集合**,而不只是语法看起来一样。

---

## 9. 验证与复现

### 9.1 构建与测试

```bash
cd x-kernel
cp platforms/kplat-aarch64/qemu_defconfig .config && make defconfig
make build                 # 必须走 Makefile：裸 cargo check 会因 allocator feature 失败
make clippy                # 0 warnings
UNITTEST=y UNITTEST_CRATE=kprocess make run    # 133 passed
UNITTEST=y UNITTEST_CRATE=ksyscall make run    # 218 passed
```

### 9.2 跑某个演示

```bash
# 改 uapps/agent-task-demo/uapp.toml 的 [[autostart]] command，例如：
#   command = "/usr/local/bin/agent-task-demo --kernel-read"
make uapps UAPPS=agent-task-demo    # 重打 disk.img（约 2 GiB）
timeout 240 make run                # 超时退出码 124 是正常的
```

### 9.3 本机实测结果

| 项 | 结果 |
|---|---|
| `make build` | OK |
| `make clippy` | exit 0 |
| kprocess 单测 | 133 passed(其中 `agent_task` 16 条) |
| ksyscall 单测 | 218 passed |
| ktxn 状态机单测 | 9 passed |
| koverlay VFS 行为单测 | 7 passed |
| 用户态 contract + broker 单测 | 15 passed |
| 内核事务端到端 | 共享 namespace 拒绝、隔离写入、越权 Seal 拒绝、提交和回滚均通过 |
| 10 个内核演示模式 | 全部 `all expectations hold` |
| 默认启动 | 正常,无 panic |
| 架构文档锚点 | 48 条引用全部有效 |
| 全量 `make unittest`(2026-11-24,含删改检查和套接字检查) | 6062 passed,0 failed,20 ignored |

### 9.4 风险点(跑之前值得知道)

- `make run` 在 `timeout` 下**总是**退出 124,要看 guest 输出而不是退出码。
- 每次 `make uapps` 重打 2 GiB 镜像,一轮演示约 3 分钟。
- 内核单测跑在 guest 里,失败信息在串口日志中,`make` 只会报 "guest unit tests did not pass"。

---

## 10. 变更清单

新增(6 个文件):

| 文件 | 行数 | 作用 |
|---|---|---|
| `process/kprocess/src/agent_task.rs` | 1449 | 契约对象、代数、六个执行点的内核侧 |
| `core/ksyscall/src/private_syscall.rs` | 415 | 9 个私有调用 |
| `fs/kvfs/src/access_policy.rs` | 118 | kvfs 侧的 open 策略钩子 |
| `process/kprocess/ut-tests/agent_task.rs` | 264 | 16 条契约单测 |
| `docs/agent-task-architecture.md` | 1439 | 设计与论证 |
| `uapps/agent-task-demo/` | 3492 + 554(README) | 用户态原型 + 10 个内核演示 |

修改(22 个文件),关键几处:

| 文件 | 改动 |
|---|---|
| `process/kprocess/src/process.rs` | 非 Option 的 `agent_task` 字段、`install_agent_task`(唯一写入口,带覆盖检查) |
| `process/kprocess/src/process_runtime/mod.rs` | fork 期绑定身份、检查限额、迁移 cgroup、安装 namespace bundle |
| `process/kexec/src/loader.rs` | exec 点:对已打开镜像算内容哈希 |
| `fs/kvfs/src/file.rs` | `vfs_open` 挂钩子 |
| `net/knet/src/socket/mod.rs` | `connect_with_cred` 按地址检查 |
| `posix/mm/src/mmap.rs` | mmap 内存限额 |
| `core/ksyscall/src/task/namespace.rs` | 两条 setns 通道的 bundle 检查 |
| `process/kns/src/nsproxy.rs` | `contains()`:bundle 成员判定 |
| `uapps/agent-task-demo/` | 15 个模式 |

Transaction 新增:`fs/transaction/`、`fs/overlay/`、`uapps/agent-contract/`、
`uapps/agent-broker/`、`uapps/agent-transaction-demo/`;设计与安全文档随 crate 提供。

---

## 10.1 Pi → JSON-RPC → Kernel Broker 已打通

`xagent-pi/` 提供 Pi SDK 主机适配器，`uapps/agent-broker/` 提供 guest JSON-RPC 服务。
每个会话创建独立 Agent Task、私有 mount namespace 和 eager Transaction；Broker 持有
task/txn fd，Worker 出生在该任务中且关闭控制 fd，只通过 UnixStream 接收工具调用。

真实 QEMU 已验证七类工具、BusyBox shell、Seal、错误摘要拒绝、Commit、Rollback、Abort、End、
错误 token、越界读取和网络拒绝。越界 `/etc/passwd` 与 `10.0.2.2:80` 都在内核审计中留下
deny。`make run HOSTFWD_PORT=61005` 将主机 61005 转发到 guest 5555。

这次联调还修复了新建文件授权路径：negative dentry 不再调用 `inode()` 触发 panic，
Node 锚点遍历时跳过无 inode 项，拒绝审计使用 0 作为无 inode 目标。

2026-11-15 使用本机 `ai-debin/pi-agent` 完成真实模型端到端：模型通过 Pi SDK 调用一次远程
`write` 创建 `/workspace/pi-e2e.txt`，Seal 预览一项变更，随后 Commit 成功并由 Rollback
恢复工作区。自定义 provider 在 pi_agent_rust 0.8.0 下需设置 `authHeader: true` 才会发送
Bearer 凭据。

`xagent-pi --demo` 三幕终端流程也已在真实 QEMU 验证：正常模型写入后，同一 Task 的
`/etc/passwd` 读取和 `10.0.2.2:80` 连接均返回 `Permission denied`，审计出现 `open deny`
与 `connect deny`；随后 Seal、Commit、Rollback 成功。探测会匹配预期拒绝证据，不会把
无关命令失败当作隔离成功。

---

## 11. 下一步

按依赖顺序,不是按兴趣:

1. **在 guest 里激活 cgroup 层级**,把 `pids limited by counting` 换成
   `pids limited by cgroup`,顺带关掉并发创建竞争。这是 rootfs/init 的活,不是内核契约的活。
2. **copy-up overlay 与持久提交**。当前 eager 双 memfs 快照验证了整个控制流,下一步要降低
   复制成本,并由 ext4/JBD2 提供原子可见、崩溃恢复和持久 undo,不能把逐文件发布当成完成。
3. CPU 时间限额(第三个资源维度)。

提交点已经确定为独立事务 ABI,不复用 task end:`agent_ctl` 的 `TXN_CREATE/TXN_READ/TXN_CTL` 命令。
`txn_fd` 记录 controller task id,Agent 即使继承 fd 也不能自行提交。
