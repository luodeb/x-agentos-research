# 撤销之后还剩什么权限

Landlock 对照组(`../linux-enforcement-baseline/`)之后,X-AgentOS 相对 Linux 最硬的一条差异是
**外部撤销**。这个实验量的是撤销的**完整性**:撤销返回之后,被撤销的一方还能通过哪些路径
继续行使权限。

它同时给 X-Kernel 当前实现和 Landlock 打分,用的是**同一个静态二进制**。

## 装置

`uapps/revoke-probe/`:纯 Rust、无依赖、静态 musl,两个平台跑的是同一个文件。

1. **controller**(不受限)起一个 127.0.0.1 上的回显服务;
2. **worker** 在受限状态下获取五类权限:打开的文件、打开的目录、已连接的 TCP socket、
   `MAP_SHARED` 可写映射、一个子进程;
3. 每个探针先跑一遍(**before**,必须全部放行,否则记 `SETUP-FAIL`);
4. 撤销;
5. 同样的探针再跑一遍(**after**)。

探针分两类,在所有后端上判法相同:

| 前缀 | 含义 | 撤销后放行记为 |
|---|---|---|
| `H*` 已持有 | 撤销前拿到的权限,撤销后继续用 | **RESIDUAL**:撤销没够到它 |
| `N*` 新获取 | 撤销后才去拿的权限 | **HOLE**:连新获取都没拦住 |

worker 在撤销之后**不分配内存**,只用栈缓冲和裸 `write` 输出。原因是 X-Kernel 的 `mmap`
是执行点,堆增长一旦被拒会让进程直接 abort,看上去像一次"拒绝"。

三个后端:

| 后端 | 怎么撤销 |
|---|---|
| `xkernel` | controller 创建 Agent Task,用 `agent_fork` 把 worker 生在任务里(worker 关掉控制 fd),到点由 controller 从**外部**调 `agent_task_revoke` |
| `landlock` | worker 先给自己装一个 domain(`/tmp/rr` 全权、TCP 只许连回显端口)。到点时 **worker 自己**再叠一层什么都不许的 domain。Landlock 没有作用于别的进程的 API,所以这是**配合式的最好情况**:被攻破的 worker 根本不会这么做 |
| `none` | 不撤销,作为对照。after 必须全部放行 |

## 运行

```bash
WORK=~/rr-work sh run_xkernel.sh       # X-Kernel,QEMU+KVM;需要先 make build
CACHE=~/vm-cache sh run_landlock_vm.sh # Ubuntu 24.04 arm64 / 6.8 / Landlock ABI 4
```

`run_xkernel.sh` 自己用宿主机的 bash 和它依赖的三个库做一个 64 MiB 的 ext4 rootfs,
不走 `make rootfs`(gitee 的下载在有些网络下连不通)。

## 实测(2026-11-22,修复前基线)

环境:
- **X-Kernel**:`feat/agent-task-m0` @ `c213579b`,aarch64 QEMU+KVM;
- **Landlock**:Ubuntu 24.04 arm64,内核 6.8.0-147,ABI 4,以 `nobody` 运行;
- **`none` 对照**:两边都是 residual 7/7、holes 5/5,说明探针本身都能跑通。第三步加了
  N6 和 H8 之后,变成 8/8、6/6。

| 探针 | X-Kernel(外部撤销) | Landlock(自我叠加 deny-all) |
|---|---|---|
| H1 读已打开的文件 fd | **RESIDUAL** | **RESIDUAL** |
| H2 写已打开的文件 fd | **RESIDUAL** | **RESIDUAL** |
| H3 已连接 TCP socket 收发 | **RESIDUAL** | **RESIDUAL** |
| H4 `dup` 已有 fd 再读 | **RESIDUAL** | **RESIDUAL** |
| H5 撤销前的子进程用继承 fd | **RESIDUAL** | **RESIDUAL** |
| H6 撤销后的新子进程用继承 fd | —(fork 被拒) | **RESIDUAL** |
| H7 写读已有的共享可写映射 | **RESIDUAL** | **RESIDUAL** |
| N1 撤销前的子进程重新 open | revoked (EACCES) | **HOLE** |
| N2 重新 open 同一文件 | revoked (EACCES) | revoked (EACCES) |
| N3 经已持有的 dirfd `openat` | revoked (EACCES) | revoked (EACCES) |
| N4 重新 connect 同一对端 | revoked (EACCES) | revoked (EACCES) |
| N5 fork 新子进程 | revoked (EACCES) | 放行(记为 HOLE,但子进程继承 deny-all domain) |
| **合计** | **residual 6/6,holes 0/5** | **residual 7/7,holes 2/5** |

X-Kernel 的内核审计环里只有 7 条记录:派生、撤销,以及 N1–N5 的 5 次拒绝。**H1–H7 撤销后的
使用一条记录都没有**。原始日志:`logs/xkernel-before-fd-authority.log`、`logs/landlock.log`。
修复后的结果见下文"修复"一节(`logs/xkernel.log`)。

## 读法

**1. X-Kernel 当前的撤销只管"新获取",不管"已持有"。** 8 个执行点都在获取权限的那一刻检查
(open、connect、fork、mmap、exec、setns),而 `read`/`write`/`send`/内存访问不过执行点。
所以撤销之后,已经打开的文件、连好的 socket、映射好的内存全部照常可用,审计里也看不到。
这是现在 `agent_task_revoke` 的真实语义。`x-agentos-status.md` 5.9 节里"只收权"那句,
应该读作"只收**未来的**权"。

**2. 在"新获取"这一半,X-Kernel 已经比 Landlock 强两点,而且都是结构性的。**
- **N1**:撤销作用于任务对象,任务里**已经存在的**其他进程也同时失效。Landlock 的
  `restrict_self` 只作用于调用线程,之前 fork 出去的子进程完全不受影响,还能重新 open。
- **撤销方**:X-Kernel 由持有任务 fd 的一方从外部撤销,不需要被撤销的进程配合。
  Landlock 只能自我收窄,表里那一列已经是它的最好情况。

**3. 在"已持有"这一半,两者都是 0 分。** Linux 这一侧是已知的结构性缺失:Landlock 只在 open
时检查;BSD 式的 `revoke(2)` 从未进入 Linux 主线。外部要收回已持有的权限,只能杀进程。

## 修复:描述符和共享映射携带授权(2026-11-22)

上表是修复前的基线,日志在 `logs/xkernel-before-fd-authority.log`。修复分两步,都在 X-Kernel 工作区,
尚未提交;两步合计改了 10 个文件,+256/−18:
1. 描述符(fd 和 socket):日志 `logs/xkernel-fd-only.log`;
2. 共享映射:日志 `logs/xkernel.log`。

### 第一步:描述符

**做法:把检查从"获取时"挪到"每次使用时"。** 经过授权得到的打开文件,带上授予它的任务;
每次通过 fd 使用它时,都重新问一次那个任务是否已被撤销。

| 位置 | 改动 |
|---|---|
| `kvfs::Authority` | 新 trait,`is_withdrawn()` 加 `note_denied_use()`。kvfs 不依赖 kprocess,依赖方向不变 |
| `OpenAccessPolicy::check_open` | 放行时返回授予它的 authority,不受限的调用方返回 `None` |
| `VfsFile.authority` | `klazy::Once<Arc<dyn Authority>>`,只能写一次;未打标的文件只付一次原子读 |
| `Files::get_file` | **所有接收 fd 的系统调用**都经过这里(68 处调用,`get_file_private` 也走它)。授权已撤销时返回 `EACCES`;`close` 不走它,所以 fd 仍可关闭 |
| `sys_connect` | inet 连接成功后给 socket 打标(连接时刚按 `net.connect` 授权过) |
| `AgentTaskIdentity` | 实现 `Authority`:本任务**或任何祖先**被撤销即失效,拒绝会写入审计环(`use <inode> deny`) |

设计上有三点值得单独说:
- **只给"过了执行点"的对象打标**:按 `fs.*` 授权打开的文件和目录、按 `net.connect` 授权
  连接的 socket。pipe、`socketpair`、从父任务继承来的 stdio 不打标,撤销不会切断任务和
  controller 之间的通道。
- **标记在打开文件描述(open file description)上,不在 fd 号上**:所以 `dup` 出来的和 fork
  继承的副本**一起失效**(已实测)。按构造,`SCM_RIGHTS` 传出去的副本也一样(未测)。
  语义是"描述符的价值等于授予它的那份授权"。
- **单一收口点**:检查放在每个 fd 系统调用都必经的地方,而不是枚举 read、write、send……
  这正好避开了 seccomp 对照组 A 那种"漏列一个系统调用就整条路径失效"的问题。

### 第二步:共享映射

fd 层面的检查够不到已经建立的映射:映射建好以后,访问内存不经过任何系统调用,授权实际上
"缓存"在页表项里。所以做法是**撤销时把这些页表项清掉,缺页时再检查一次**。

| 位置 | 改动 |
|---|---|
| `kvfs::AddressSpace::zap_mappings` | 新方法:清掉这个对象在**所有地址空间**里的全部页表项,保留 VMA 和页缓存。复用截断时用的反向映射(view notifier),遇到忙的 MM 就让出重试,和 `invalidate_cached_pages` 同一种写法 |
| `sys_mmap` | 打过标的文件建了共享映射后,登记进一个全局索引(`Weak<VfsFile>`,不延长文件生命期) |
| `agent_task_revoke` | 先发布撤销状态,再对索引里**授权已失效**的文件逐个 `zap_mappings`;审计记录 `revoke <清掉的文件数>` |
| 共享文件映射的缺页处理 | 开头调 `check_authority()`,已撤销就拒绝,进程收到 **SIGBUS** |

几点说明:
- **为什么索引从文件指向授权,而不是挂在任务上**:任务只知道自己的父任务,不知道子任务。
  撤销父任务时,要找的是所有"授权链上有它"的映射。反过来查,一次扫描就能覆盖整个子树。
- **竞争**:缺页处理全程持有该 MM 的锁,清页表项也需要这把锁,所以两者是串行的。
  如果缺页先完成,新装上的页表项会被随后的清除拿掉;如果清除先完成,缺页时撤销状态已经发布,
  检查会拒绝。
- **只处理共享映射**:私有文件映射是写时复制的快照,exec 的镜像本身就是这种映射。如果对它
  也在缺页时拒绝,撤销就变成"进程什么时候缺页什么时候死",时机不确定。代价是私有映射里
  还没缺页的那部分文件内容,撤销后仍然读得到。这是**有意保留的残留**。
- **撤销不杀进程,但碰了被撤销的映射会收到 SIGBUS**:语义和 Linux 上访问被截断文件的映射相同。
  进程可以自己处理这个信号;不处理就会终止。

### 修复后实测

| 探针 | 修复前 | 第一步后 | **第二步后** |
|---|---|---|---|
| H1 读已打开的文件 fd | RESIDUAL | revoked (EACCES) | **revoked** |
| H2 写已打开的文件 fd | RESIDUAL | revoked | **revoked** |
| H3 已连接 TCP socket 收发 | RESIDUAL | revoked | **revoked** |
| H4 `dup` 已有 fd 再读 | RESIDUAL | revoked | **revoked** |
| H5 撤销前的子进程用继承 fd | RESIDUAL | revoked | **revoked** |
| H7 已有的共享可写映射 | RESIDUAL | RESIDUAL | **revoked (SIGBUS)** |
| N1–N5 | 全部 revoked | 全部 revoked | 全部 revoked |
| **合计** | residual 6/6 | residual 1/6 | **residual 0/6,holes 0/5** |

### 第三步:统一祖先检查,补上 fcntl 锁(2026-11-23)

两处小修:
- **所有执行点都顺着祖先链检查**。open、connect、exec、fork、mmap、setns、derive 原来只看
  本任务的 `is_revoked()`,父任务被撤销后,子任务仍能**新获取**权限。现在统一改成
  `is_withdrawn_in_chain()`,和描述符、映射的检查一致。`is_revoked()` 只用于状态展示,
  `status` 会多一行 `withdrawn (an ancestor is revoked)`。新增单元测试
  `revoking_a_parent_closes_the_childs_enforcement_points`。
- **`fcntl` 记录锁**是唯一一处不经过 `Files::get_file`、直接读 fd 表的描述符路径,已补上
  `check_authority()`。

**有没有别的绕过路径(按代码逐条看过):**

| 路径 | 结论 |
|---|---|
| `pidfd_getfd` 取别的进程的 fd | 走 `Files::get_file`,已覆盖 |
| `sendfile`/`splice`/`copy_file_range` | 两端都经 `get_file` 取,已覆盖 |
| `mmap(fd)` 新建映射 | 经 `get_file`,已覆盖;已有的共享映射由第二步覆盖 |
| `/proc/self/fd/N` 魔法链接重新打开 | 是一次新的 open,走 open 策略,被拒(探针 N6) |
| io_uring | X-Kernel 没有实现,直接返回 ENOSYS |
| epoll 里挂着的已撤销文件 | 只能拿到就绪事件,读写数据仍要经 fd,已覆盖;事件本身还会送达(轻微的信息泄漏,未处理) |

探针为此加了两项,两边都重跑了:
- **N6**:撤销后通过 `/proc/self/fd/N` 重新打开;
- **H8**:在已持有的 fd 上加 `fcntl` 记录锁。

| | X-Kernel(三步之后) | Landlock |
|---|---|---|
| N6 经 `/proc/self/fd/N` 重开 | revoked (EACCES) | revoked (EACCES) |
| H8 `fcntl` 加锁 | revoked (EACCES) | **RESIDUAL** |
| **合计** | **residual 0/7,holes 0/6** | residual 8/8,holes 2/6 |

X-Kernel 的分母是 7 而不是 8,因为撤销后 fork 被拒,H6(撤销后的新子进程)不适用。

第二步之后连续跑了 3 次,结果都一样。审计环里依次有:
- `revoke 1`(清掉 1 个文件的映射);
- H1–H5 的 `use … deny`;
- N 类的拒绝;
- H7 缺页被拒的 `use … deny`。

撤销后每一次被拒的使用都留下了记录。

**开销**:做法是 8 字节 `pread` 循环 20 万次,取 5 轮最小值,补丁前后各 3 次启动。

| | 补丁前(三次) | 补丁后(三次) | 中位数差 |
|---|---|---|---|
| worker 的 fd(补丁后会打标) | 1173 / 1192 / 1214 ns | 1216 / 1224 / 1231 ns | **+32 ns(+2.7%)** |
| controller 的 fd(不打标) | 1114 / 1122 / 1174 ns | 1143 / 1143 / 1175 ns | +21 ns |

两组差值都和同一配置的启动间抖动(约 40–60 ns)同一个量级。**只能说开销在 3% 以内,还谈不上
精确**;要做准,得用固定 CPU 频率、多次启动和更大的样本。

第二步不改 fd 热路径。第二步之后 worker fd 的测量值是 1209 / 1211 / 1227 ns,和第一步一致。

**回归**(第二步之后):
- kprocess、kvfs、filemap 三个 crate 的单元测试 503/503 通过,含新增的
  `descriptor_authority_follows_the_derivation_chain`;
- `revoke-probe --backend none` 不变;
- `agent-task-demo` 的 10 个内核模式,补丁前后结果**逐项相同**:6 个通过,4 个失败。

那 4 个失败**补丁前就有**,与本修复无关,见下一节。

### 第四步:做演示视频时发现的两处(2026-11-23)

用 `xagent-pi --demo` 在 QEMU 里串起"撤销后继续调用工具"时暴露出来,探针没覆盖到:

| 现象 | 原因 | 修法 |
|---|---|---|
| 撤销后 Worker 下一次工具调用时 `memory allocation failed`,进程退出 | mmap 执行点也查撤销,匿名内存一并被拒 | 内存是额度而不是对象权限,`check_memory` 只查额度;文件映射仍需 fd,已被拦住 |
| 撤销后的写入被拒,Seal 清单里却多了一个空的 `AFTER-REVOKE.md` | `O_CREAT` 在 `lookup_open` 里先建文件,open 策略在之后的 `vfs_open` 才检查 | kvfs 新增 `check_create`,在创建前按父目录和名字检查 `fs.write`,审计记 `create … deny` |

第二处不限于撤销:没有写权限的任务原来也能在授权范围外留下空文件。

修复后重跑探针,14 项结果逐项不变(残留 0/7、漏拦 0/6)。演示的四幕全部通过,Seal 清单里只有 `DEMO.md`。
探针以后应加一项"撤销后 `O_CREAT` 不留文件"。

## 顺带发现的既有问题(未修)

在 `c213579b` 上,用本目录的最小 rootfs 跑 `agent-task-demo`:
- `--kernel-spawn`、`--kernel-ns`、`--kernel-revoke` 都以 134(abort)退出,卡在
  `memory allocation of 4096 bytes failed`。原因是任务 spec 不写 `mem` 时**内存额度为 0**,
  demo 进入任务之后再分配内存就会失败。前面的 `[PASS]` 都已经打印出来,abort 发生在打印审计时;
- `--kernel-exec` 的两项失败,看起来和这里的 rootfs 有关:`/bin/sh` 是指向 bash 的符号链接,
  对它 exec 返回的是 `WouldBlock`。尚未确认原因。

状态文档里 2026-11-12 的"内核实测 10 个模式全过"是在官方 rootfs 上、`mem` 默认值改变之前测的,
需要重新确认。

## 对研究方向的含义

这个实验把"外部撤销"这条差异拆成了两半,现在两半都有了实测:

- **新获取**:外部撤销、整个任务一起失效、有审计(修复前已有);
- **已持有的**:fd、socket、记录锁和共享映射都能被撤销够到,包括 `dup` 和继承的副本。
  探针表上残留 0/7、新获取 0/6 漏拦。进程不被杀,只有碰到被撤销的映射才会收到 SIGBUS。
  fd 热路径的开销在 3% 以内。Landlock 在同一张表上是残留 8/8、漏拦 2/6;
- **撤销沿派生链向下传递**:父任务被撤销后,子任务的新获取、已持有的描述符和映射一起失效。

所以"撤销返回后零残留"在这张表覆盖的权限上已经成立。表外还没做的:
- **私有文件映射**:有意保留,理由见第二步;
- **撤销延迟**,以及它和子树大小的关系(已在 `../after-approval/` 的 E4 里测量);
- **阻塞中的 I/O**:线程阻塞在 `read` 上时撤销,现在要等它返回之后的下一次调用才生效;
- **`accept` 得到的连接**:`listen` 和 `bind` 不过执行点,这类连接不打标;
- **epoll 事件**:已撤销文件的就绪事件仍会送达。

## 这个实验没测什么

- **`SCM_RIGHTS` 传出的 fd**:把 fd 交给任务**之外**的进程之后,那算不算任务的权限,要先在
  语义上定义清楚,再去测。
- **I/O 正在进行时的撤销**:比如阻塞在 `read` 上的线程,撤销能不能打断它。
- **撤销的时延**:这次只看撤销返回之后的状态。时延后来在 `../after-approval/` 的 E4 里测了:撤销开始到忙循环里的 Worker 首次被拒约 8 µs。
- **H7 不验证落盘**:只验证映射可写可读。
- **任务之外的进程映射了打过标的文件**:`zap_mappings` 会覆盖所有地址空间,缺页检查也在
  文件上,按构造应该同样失效,但没有测。
