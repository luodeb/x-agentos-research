# 不经过 open 的文件变更：删除、改名、新建、改属性，别人怎么管

> 调研时间：2026-11-23。起因是一次 QEMU 实测（见第 0 节）。
> 范围：经典 OS 访问控制机制、本目录 31 篇同行工作里涉及这个问题的几篇、主流 agent 沙箱。
> **状态（2026-11-23）**：第 4 节建议 1（内核按 Landlock 模型补检查）已经实现，见 `x-kernel/fs/kvfs/src/access_policy.rs` 和 `x-kernel/process/kprocess/src/agent_task.rs`；第 0 节的 11 种操作在 QEMU 里复测全部被拒，工作区内的同类操作仍进暂存区。建议 2（Broker 收窄挂载视图）和 `mount`/`pivot_root` 的检查还没做。
>
> 标注：**[文档]** 是读过官方文档或手册页核实的；**[论文]** 出自 `papers/<slug>/paper.txt`；**[记忆]** 是凭已有知识写的，没有在这次调研里逐条核对。

---

## 0. 问题

Agent Task 的工作区授权是 `fs.read /workspace`、`fs.write /workspace`，Worker 以 uid 0 运行。在 QEMU 里对工作区**之外**的 `/etc` 执行：

| 调用 | 结果 |
|---|---|
| `cat /etc/passwd`、`echo x >> /etc/profile`、`ls /etc` | 拒绝（都要经过 `open`） |
| `rm`、`mv`、`mkdir`、`ln -s`、`chmod 777` | **全部成功，落到真实磁盘** |

Seal 报告 0 项变更，abort 撤不回来，审计里也没有记录。关掉虚拟机后用 `debugfs` 读镜像核实过：`passwd` 已被删除，`profile` 被改名，多了 `planted` 目录和 `link` 软链接。复现脚本是 scratchpad 里的 `escape_probe.py`，跑在镜像副本上。

**根因**：内核只在两处检查 Agent 的文件授权，一处是 `open`，一处是 `O_CREAT` 新建（[`access_policy.rs`](../x-kernel/fs/kvfs/src/access_policy.rs) 只定义了 `check_open` 和 `check_create`）。下面这些调用都不打开文件，所以一律放行：

- `unlink`、`rmdir`、`rename`、`link`、`symlink`、`mkdir`、`mknod`
- `chmod`、`chown`、`utimes`、`setxattr`
- 按路径的 `truncate(2)`（[`io.rs:229`](../x-kernel/posix/fs/src/io.rs)，只读了代码，未实测）

工作区内的同类操作落在 koverlay 暂存区，所以第 5 幕的撤回仍然成立。问题出在工作区外：任务的挂载命名空间是整棵根文件系统的副本，那里没有暂存区。

更要紧的一点：本仓库的 Landlock 基线（`experiments/linux-enforcement-baseline/landlock_sandbox.py`）处理了全部 `REMOVE_*`、`MAKE_*`、`REFER`、`TRUNCATE` 权限。**在这一项上，X-Kernel 目前比 Landlock 弱。**

---

## 1. 经典机制：把"对目录的写"拆开管

| 系统 | 怎么表达 | 覆盖的调用 | 检查在谁身上 | 缺口 |
|---|---|---|---|---|
| **Linux LSM 钩子** [记忆] | `security_path_unlink/rmdir/rename/link/symlink/mkdir/mknod/truncate/chmod/chown`，以及 `inode_setattr`、`inode_setxattr` | 全部名字空间操作和属性修改 | 父目录和对象都交给 LSM | 只是钩子，策略由各 LSM 决定 |
| **Landlock** [文档] | 访问权限位挂在目录上，对子树生效：`REMOVE_FILE`、`REMOVE_DIR`、`MAKE_REG/DIR/SYM/CHAR/BLOCK/FIFO/SOCK`；`REFER`（ABI 2）管跨目录改名和链接；`TRUNCATE`（ABI 3）管 `truncate(2)`、`ftruncate(2)`、`O_TRUNC` | 删、建、改名、链接、截断 | 父目录 | 没有 `chmod`、`chown`、`utime`、`setxattr` 对应的权限位（旧版文档明确列为限制，当前的权限列表里仍然没有）；ABI 1 只允许同目录内改名 |
| **SELinux** [记忆] | 目录类：`add_name`、`remove_name`、`reparent`、`rmdir`；文件类：`unlink`、`link`、`rename`、`setattr` | 全部 | **父目录和对象同时检查** | 策略复杂 |
| **Capsicum**（FreeBSD）[文档] | 权限挂在目录 fd 上：`CAP_UNLINKAT`、`CAP_RENAMEAT_SOURCE` / `CAP_RENAMEAT_TARGET`、`CAP_MKDIRAT`、`CAP_SYMLINKAT`、`CAP_LINKAT_*`、`CAP_FCHMODAT` 等；权限只能收窄 | 全部 `*at` 操作 | 目录 fd | 手册页提醒，`CAP_LINKAT_SOURCE` 可能让文件被链接进另一个权限更多的目录 |
| **Capsicum 能力模式** [记忆] | 进入能力模式后没有全局名字空间：绝对路径、`AT_FDCWD` 都不能用，只能相对于手里的目录 fd 操作 | — | — | 不能直接跑现成程序，需要改造 |
| **OpenBSD pledge / unveil** [文档] | `cpath` 承诺覆盖 `rename`、`link`、`symlink`、`unlink`、`mkdir`、`rmdir`；unveil 的 `c` 权限按路径授予"创建和删除"；没有 unveil 的路径直接看不见 | 删、建、改名、链接 | 路径 | 新版手册里 `c` 还对应 `dpath`、`unix` 两个承诺 |
| **WASI preview1** [记忆] | 权限挂在目录句柄上：`path_unlink_file`、`path_remove_directory`、`path_rename_source/target`、`path_create_directory`、`path_symlink`、`path_link_source/target`、`path_filestat_set_size/times` | 全部 | 目录句柄 | 根本没有 `chmod` 和属主的概念 |
| **macOS Seatbelt** [记忆] | 把 `file-write*` 细分为 `file-write-create`、`file-write-unlink`、`file-write-mode`、`file-write-owner`、`file-write-times`、`file-write-xattr`、`file-write-data` 等 | 全部 | 路径 | 文档不公开 |

**共识有三条：**

1. **删除、新建、改名是对父目录的写**，不是对文件的写。所以检查挂在父目录上：Landlock、Capsicum 和 WASI 只看父目录，SELinux 同时看父目录和对象。
2. **改名和链接要同时检查两端**，还要防止移动后权限变大。Landlock 的 `REFER` 要求，文件移到目标位置后不能比原来多出权限；Capsicum 把源和目标拆成两个权限。
3. **属性修改单独成类**。SELinux 有 `setattr`，Seatbelt 有 `file-write-mode/owner/times`。Landlock 在这一类上至今有缺口，WASI 干脆没有这类操作。

---

## 2. 同行研究

| 工作 | 做法 | 来源 |
|---|---|---|
| **ContractWarden** | 用 eBPF LSM 在内核里强制，"实现覆盖 `open`、create、truncate、`unlink` 和 rename 的两端"，挂的钩子包括 `lsm/path_truncate`、`lsm/inode_rename`；论文里有专门的"Unlink denial""Truncation denial"实验 | [论文] `contractwarden` 第 220 行附近 |
| **Sandlock** | 静态策略交给 Landlock（要求 ABI ≥ 6），删、建、改名都在里面；写时复制的工作区由 seccomp supervisor 拦截 `unlinkat`、`mkdirat`、`renameat2`，把它们改写到副本上 | [论文] `sandlock` 表 2 |
| **ActPlane** | eBPF 钩子包括 exec、open、read、write、unlink、connect、fork、exit，规则可以写 `block unlink "/data/**"`；钩子列表里没有 rename 和属性修改 | [论文] `actplane` |
| **Agate** | 能力微内核，没有环境权限：IPC 是拿到能力的唯一路径，进程手里没有的对象就碰不到 | [论文] `agate`，`notes/agate.md` |
| **Agent libOS** | 读、写、**删除**是三种不同类型的能力；破坏性的 git 操作要同时持有删除和管理权限，外加一次人工批准 | [论文] `agent-libos` 第 1341 行附近 |
| **NaSh** | "反向 overlay"：shell 命令对文件系统的修改都关在 overlay 里，用户看过后再提交或放弃 | [论文] `nash` §3.2 |
| **Cordon** | 影子状态引擎把写和删都放进事务视图。作者明确说，ACID 式的保证"只覆盖引擎能介入的本地状态"；沙箱快照会报告新建、修改、改权限、删除的路径 | [论文] `cordon` 第 1042–1050 行附近 |
| **DeltaBox** | 整个可写层是 overlayfs 的上层，checkpoint 冻结当前层再插一层新的，所以根文件系统上的任何修改都在快照里 | [论文] `deltabox` |

**Agent 产品** [文档]：Codex CLI 在 Linux 上优先用 bubblewrap，Landlock 加挂载保护是可以显式打开的旧版后备方案。默认策略是全部只读，只有显式列出的可写目录可以写，联网要单独打开。Claude Code 的沙箱也是同一个思路：Linux 上用 bubblewrap，macOS 上用 Seatbelt，只允许写当前目录 [记忆]。

---

## 3. 三条路线

| 路线 | 代表 | 能防住 | 代价 |
|---|---|---|---|
| **A. 细分权限，检查放在父目录** | Landlock、SELinux、Capsicum、WASI、unveil、ContractWarden | 每一个修改类调用都要有授权，撤销后一律拒绝 | 要逐个覆盖调用，漏一个就是一个洞（X-Kernel 现在就是漏了一类） |
| **B. 不给看见** | bubblewrap、Codex、Capsicum 能力模式、unveil、Agate | 授权之外的路径根本解析不到，其中包括还没想到的调用 | 要构造最小视图；只靠它，视图内部仍然要靠 A |
| **C. 写时复制整个根** | NaSh、DeltaBox、Sandlock 写时复制 | 任何修改都落在副本里，可以撤回 | 只解决"能撤回"，不解决"不该改"；文件系统之外的效果（网络、IPC）管不到 |

成熟的系统几乎都是 **A + B** 一起用。Landlock 加 bubblewrap、unveil 本身、Capsicum 的权限加能力模式，都是这样。C 是在 A + B 之上提供撤回能力，不能代替它们。X-AgentOS 现在只在工作区里有 C，工作区外 A 和 B 都没有。

---

## 4. 对 X-AgentOS 的建议

1. **内核补齐路线 A，这是根本修法。**
   - 把 `OpenAccessPolicy` 扩成覆盖所有路径操作的策略，新增三类检查：
     - **删除**：`unlink`、`rmdir`，以及 `rename` 覆盖已有目标时被删掉的那一个；
     - **新建**：`mkdir`、`mknod`、`symlink`、`link`（复用现有的 `check_create`）；
     - **属性**：`chmod`、`chown`、`utimes`、`setxattr`、按路径的 `truncate`。
   - 删除和新建要求父目录在 `fs.write` 之内，属性修改要求对象在 `fs.write` 之内。
   - `rename` 和 `link` 的源和目标都要在 `fs.write` 之内。这就等于 Landlock `REFER` 的"移动后权限不变大"，因为我们只有一种写授权。
   - 撤销之后全部拒绝，并写进审计。和 `open` 一样，判定用事务里的逻辑路径。
   - 授权文法先不拆：`fs.write` 隐含以上全部，和 Landlock 默认处理所有权限位的做法一致。以后需要时再像 Agent libOS 那样拆出 `fs.remove`。
   - 钩子要放在 VFS 层，不能放在系统调用层，这样 `renameat2`、`linkat` 和各种 `*at` 变体都走同一个检查点。

2. **Broker 补上路线 B，作为纵深防御。**
   - 任务的挂载命名空间里只留 `/workspace`、可执行镜像（只读）、`/dev/null`，以及按会话分配的 `/tmp`。
   - 做法和 bubblewrap、Codex 相同。这样即使 A 再漏掉一个调用，也碰不到工作区外的文件。

3. **评测和对外表述。**
   - 把这次的 5 个调用，加上 `truncate(2)`、硬链接、跨目录改名，做成撤销实验那样的探针表，X-Kernel 和 Landlock 对照跑。修复之前 X-Kernel 在这一项上输给 Landlock，这一点要如实写。
   - PPT 第 21 页"诚实清单"里那句"撤销后的删除、建目录、改名还没拦（只落在暂存区）"是错的，要更正：问题不限于撤销之后，在工作区外也不经过暂存区。
   - 第 8 页"八个执行点"本身没错，但这一类调用不在八个点里，被问到时要能讲清楚。

---

## 来源

- Landlock 用户态文档（当前版本，含 ABI 版本和"Current limitations"）：<https://docs.kernel.org/userspace-api/landlock.html>
- Landlock 旧版限制清单（5.15）：<https://docs.kernel.org/5.15/userspace-api/landlock.html>
- landlock(7)：<https://man.archlinux.org/man/landlock.7.pl>
- FreeBSD rights(4)：<https://man.freebsd.org/rights(4)>
- OpenBSD unveil(2)：<https://man.openbsd.org/unveil>；pledge(2)：<https://man.openbsd.org/pledge>
- Codex Linux 沙箱 README：<https://raw.githubusercontent.com/openai/codex/3a067484584861606ad842de5bc4ac735a865ddf/codex-rs/linux-sandbox/README.md>
- Codex 沙箱概念文档：<https://developers.openai.com/codex/concepts/sandboxing>
- 同行论文原文：本目录 `papers/{contractwarden,sandlock,actplane,agate,agent-libos,nash,cordon,deltabox}/paper.txt`
