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
"父任务死了子任务不许再派生"这类规则无法表达,path 级裁决只能在
"可能被 race"和"必须再套一层 namespace"之间二选一。

这三条实测把立论从"我认为"压到了"我测过":A 可修但无界,B 和 C 是接口性质决定的。
