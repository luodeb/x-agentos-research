# Linux 用户态强制的实测上限

X-AgentOS 的立论是"agent 的约束必须由内核强制"。这个说法很容易被反驳:
**Linux 已经有 seccomp + Landlock + namespace,凭什么说不行?**

这个实验不是去论证"不行",而是去**测量**它能到哪一步。做法是写一个
*尽力而为*的 supervisor(不是稻草人),然后拿三组对抗输入去打它。

## 装置

`supervisor.py`:seccomp user-notification 的标准形态 ——

1. fork 出子进程,子进程设 `PR_SET_NO_NEW_PRIVS`,装载 BPF 过滤器
   (`SECCOMP_RET_USER_NOTIF`),把 listener fd 交给父进程,然后 `execvp` 目标;
2. 父进程循环 `SECCOMP_IOCTL_NOTIF_RECV`,读子进程内存拿到路径,
   `realpath` 之后裁决,再 `NOTIF_SEND`。

策略与真实产品一致:运行时前缀(`/usr`、`/lib`、`/proc`…)可读,
`--root` 之下可读,写操作按 `--budget` 计数,其余拒绝。子进程 pid 通过
`/proc/<pid>/stat` 的 ppid **收养** —— 因为通知里拿不到 fork 的返回值。

```bash
python3 supervisor.py --root /tmp/exp/root --watch openat --budget 1 \
        --unknown deny -- <command>
```

## 用例与实测(2026-11-12,Python 3.12,bwrap 无关)

| 用例 | 机制 | 实测结果 |
|---|---|---|
| **A** `case_a_openat2.py` | 过滤器只列 `openat`,程序改用 `openat2` 打开同一文件 | **逃逸**:`content='OUTSIDE-SECRET'`;supervisor 全程 42 条通知里**提到该文件的记录为 0** |
| **B** `case_b_toctou.py` | supervisor 解析路径后 `CONTINUE`,让内核再解析一次;另一进程用 `rename(2)` 原子切换符号链接 | 20000 次尝试、1.3 秒;两次复现:允许 11286 次中逃逸 **5204(46%)**、允许 11212 次中逃逸 **5367(48%)** |
| **C** `case_c_orphan.py` | 双 fork 后父进程退出,孙进程被 reparent 到 pid 1,再读 secret | `--unknown deny` → `blocked (PermissionError)`;**`--unknown allow` → `READ 'OUTSIDE-SECRET'`** |

原始日志在 `logs/`。

## 三条失败的**性质不同**,不能混为一谈

这是整个实验最重要的部分。把三条都说成"Linux 做不到"是不诚实的。

### A. 可修,但无界 —— syscall 面 ≠ 操作面

把 `openat2` 加进 `--watch` 就修好了。问题是这种"修好"没有终点:
`open`/`openat`/`openat2`/`creat`/`open_by_handle_at`,以及将来新增的每一个。
少列一个,不是"这一次没管住",而是**这条路径上所有策略同时失效** —— 因为
BPF 的默认动作是 ALLOW。

真正致命的是它证明了:seccomp 看到的是 **syscall 的形状**,不是**操作的语义**。
一个 `openat` 是不是"读 /src 下的文件",取决于路径解析,而路径解析发生在
过滤器之后。

### B. 结构性 —— CONTINUE 语义上不安全

`SECCOMP_USER_NOTIF_FLAG_CONTINUE` 让内核在内核态重新执行该系统调用,而
supervisor 的检查与内核的使用之间**不是原子的**。seccomp(2) 的手册页自己
写明:对使用路径参数的系统调用不要用 CONTINUE,因为检查和使用之间存在
TOCTOU。46% 的逃逸率就是这句话的量化版本。

正确的替代是 `SECCOMP_IOCTL_NOTIF_ADDFD`:supervisor 自己 open 目标文件,
把 fd 注入子进程。但那样 supervisor 必须**复现内核的路径解析语义** ——
相对 dirfd 解析、magic link、RCU-walk 重试 —— 而它拿到的 dirfd 只能通过
`/proc/<pid>/fd` 反查,这本身又是一个可被 renumber 的窗口。

**本实验没有实现 ADDFD**,所以严格说:B 的结论是"CONTINUE 路线实测失败",
而不是"所有路线都失败"。ADDFD 能把窗口收窄到 fd 反查那一层,但收不干净。

### C. 结构性 —— 通知里没有"谁的孩子"这个信息

`SECCOMP_IOCTL_NOTIF_RECV` 只给出**正在调用**的 tid,永远不给 `fork`/`clone`
的返回值。supervisor 想知道新进程是谁,只能事后扫 `/proc` 猜 ppid;父进程一死,
`ppid=1`,猜不出来。于是只剩两个选择,而且都错:

- 默认拒绝 → 合法的孤儿工作全部失败(误杀);
- 默认放行 → 策略空洞(实测直接读到 secret)。

缓解手段是给每个任务一个 **PID namespace + subreaper**,这样所有后代都在视野内。
但请注意这一步做了什么:**它是在用 namespace 充当"任务对象"** —— 也就是承认
Linux 缺的正是这个东西。而且每个任务一套 namespace + 一个常驻 supervisor,
代价和攻击面都摆在那里。

## 与契约的对应

| 契约不变量 | Linux 用户态强制的实测状态 |
|---|---|
| INV-2 派生只收窄 | 依赖收养猜测;父死即断链(C) |
| INV-5 父任务终止后不得再派生 | **不可表达**:内核不知道"父任务",只有 ppid;reparent 之后连 ppid 都没了 |
| 按 `(mount, inode)` 裁决,不按字符串 | 做不到:supervisor 只有路径字符串(`realpath`),没有 inode 句柄 |
| 追加式、不可否认的 provenance | supervisor 的日志写在同一个信任域内;A 类逃逸**根本不产生日志** |

最后一行值得单独说:A 的结论不是"被拒绝了",而是**"什么都没发生"** ——
在审计上,一次成功的逃逸和一次从未发生的访问无法区分。

## 对照组 2:Landlock(正确的用户态做法)

上面的 supervisor 是 seccomp-notify + `CONTINUE`,手册明确不推荐用于路径类裁决。
审稿人会问:**换成 Linux 正确的工具,还拦不拦得住?** 所以这里用 Landlock 重跑同一组用例:

- `landlock_sandbox.py`:与 `supervisor.py` **同一份策略**(运行时前缀可读可执行、`--root`
  下可读写、其余拒绝),但交给内核在 open 时按**已解析的 inode** 判定;
  `PR_SET_NO_NEW_PRIVS` 后 `landlock_restrict_self`,domain 随 fork/exec 继承、不可解除;
- 三个用例程序**一字未改**;以 `nobody`(uid 65534)运行,不需要 root;
- 环境:Ubuntu 24.04 arm64 云镜像,内核 **6.8.0-147**,LSM 列表含 `landlock`,**ABI 4**,
  QEMU+KVM 4 vCPU(本机内核 4.19 无 Landlock,见 `run_landlock_vm.sh`)。

```bash
sh run_landlock.sh                      # 内核 >= 5.13 的机器上直接跑
CACHE=~/vm-cache sh run_landlock_vm.sh  # 本机内核太旧时,起一台 6.8 的虚拟机跑
```

### 实测(2026-11-22)

| 用例 | seccomp-notify(上文) | **Landlock** |
|---|---|---|
| **A** `openat2` | 逃逸,0 条记录 | **拦住**:`errno=13`(EACCES) |
| **B** TOCTOU | 46% / 48% 逃逸 | **0 逃逸**:三轮各 20000 次,分别有 10382 / 10303 / 10505 次在打开瞬间解析到 secret,全部拒绝;另一轮 200000 次中 103691 次拒绝、0 逃逸(四轮共 26 万次) |
| **C** 孤儿进程 | `deny` 误杀 / `allow` 读到 secret | **拦住**:孙进程 `ppid=1` 仍在 domain 内,`PermissionError`;无需猜血缘,也无"未知 pid"默认值 |

原始日志:`logs/landlock-case-{a,b,c}.log`、`logs/landlock-case-b-repeat.log`。

### 这推翻了什么

**A、B、C 都不是"Linux 做不到",而是"seccomp-notify 这条路做不到"。** 三条失败的根因——
syscall 面要枚举、检查与使用不原子、通知里没有血缘——Landlock 一条都没有:它挂在 LSM 的
文件打开路径上(与 syscall 无关),判定的是已解析对象(没有 TOCTOU),domain 绑在凭据上随
派生继承(reparent 无关)。所以:

- 上文 B、C 的"结构性"只对 seccomp-notify 成立,**不能**再推广为"Linux 用户态强制的上限";
- "与契约的对应"表里"按 `(mount, inode)` 裁决做不到"一行,对 Landlock 不成立;
- **"裁决按对象不按名字"和"派生只收窄"不再是 X-AgentOS 相对 Linux 的差异点**——Landlock 两者都有。

### 还剩什么:Landlock 表达不了的(分析,待逐条实测)

| X-AgentOS 语义 | Landlock(ABI 4,内核 6.8) | 需要再拼什么 |
|---|---|---|
| **外部撤销**(`agent_task_revoke`,只收权不杀进程) | 只能**自我**收窄,没有作用于另一个 domain 的 API;外部只能杀进程。**已实测**(`../revocation-residual/`):即使自我收窄,之前 fork 的子进程仍能重新 open;已持有的 fd、socket、映射全部残留。X-Kernel 拦住了全部新获取;加上"描述符和共享映射携带授权"之后,已持有的残留从 6/6 降到 0/6(加了 fcntl 锁一项后是 0/7) | 无;只能 kill |
| **写入/进程/内存额度** | 无计数(实测打印 `NOT EXPRESSIBLE: --budget`) | cgroup v2(pids、memory),是另一个对象、另一套生命周期 |
| **exec 按内容哈希** | `EXECUTE` 只按路径层级 | IMA appraisal,但它是全局策略,不按任务 |
| **网络按字面地址**(`net.connect 10.0.2.2:80`) | ABI 4 只有 TCP bind/connect **按端口**,无地址、无 UDP | netns + nftables,或 seccomp/eBPF |
| namespace bundle / `setns` 成员约束 | 不涉及 | seccomp 过滤 `setns`,按 fd 无法判定成员 |
| 被拒操作的内核侧审计 | 6.8 无;6.15 起有带 domain id 的审计记录 | auditd |
| 上述各项**在同一对象上原子一致** | — | 多机制各自状态,撤销/结束时没有统一收回点 |

前四行可以各写一个可运行的反例(下一步)。最后一行才是 X-AgentOS 真正的论点:
**不是"Linux 缺某个机制",而是这些机制分属不同对象,没有一个能被整体派生、撤销和结束的任务。**

## 这个实验不能证明什么

- 不能证明"Linux 无法约束 agent"。它能,而且 `bwrap`(codex 在用)做得比这个
  Python supervisor 更彻底。
- 不能证明"生产级 supervisor 也这么弱"。这里是一个 ~250 行的教学实现,
  但三条失败里只有 A 是"没写全",B 和 C 来自接口本身。
- 不能替代 X-Kernel 侧的对照数据 —— 那一半要等 Phase 1。

## 结论

**能做的部分**:静态的、按路径前缀的、粗粒度的读写与网络限制。今天就可以用
Linux 做到,而且应该用。

**做不到的部分**:一个跨进程、可撤销、带派生链与预算的**任务对象**。缺了它,
"父任务死了子任务不许再派生"这类规则无法表达;撤销、额度、按哈希 exec、按地址联网
分散在 Landlock / cgroup / IMA / netns 各自的对象里,没有统一的派生与收回点。

修订(2026-11-22):原结论说"path 级裁决只能在可能被 race 和必须再套一层 namespace 之间
二选一",Landlock 对照组证明这不成立——A、B、C 在 Landlock 下全部拦住。seccomp-notify 的三条
失败是**这一接口**的性质,不是 Linux 的上限。立论应以上面"还剩什么"一表为准。
