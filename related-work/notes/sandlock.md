# Sandlock: Confining AI Agent Code with Unprivileged Linux Primitives

- **arXiv**：[2605.26298](https://arxiv.org/abs/2605.26298)（2026-05），9 页；发表在 **Agentic OS Workshop（ASPLOS 2026，2026-03-23，匹兹堡）**
- **作者**：Cong Wang, Yusheng Zheng。Cong Wang 是 Linux 内核开发者，也是 seccomp `NOTIF_INJECT` RFC 的作者
- **代码**：<https://github.com/multikernel/sandlock>
- **分类**：A · Linux 内核层强制
- **PDF**：[`../papers/sandlock/paper.pdf`](../papers/sandlock/paper.pdf)

## 做了什么

一个面向 AI agent 工作站的**非特权**进程沙箱。核心是把策略拆成两层：

- **静态策略**（与输入无关）编译成 Landlock 和 seccomp-bpf 规则，由内核直接执行；
- **运行时决策**（取决于输入）交给一个窄的 seccomp user-notification supervisor。

不需要 root、cgroup、镜像，也不强制用 namespace。功能包括：

- 动态网络决策和 HTTP 级 ACL；
- 可编程的运行时策略回调 `policy_fn`，用 Rust 或 Python 编写；
- 不借助 mount namespace，由 seccomp 驱动的写时复制（COW）工作区，支持 commit、abort 和 dry-run；
- 每秒约 1900 次的沙箱内 COW-fork，用于 map-reduce；
- 管道算子，让管道的每一段各自隔离。

## 创新点

- **静态策略和动态策略分离**，但对外是统一的配置接口。
- **对 TOCTOU 安全的运行时检查**：supervisor 用 `pidfd_getfd` 把子进程的 fd 复制过来自己检查，原始系统调用不会被内核重新读取；`execve` 的 argv 也能安全检查。
- **非特权的可回滚文件系统效果**：不用 overlayfs 或 mount namespace 也能做 commit/abort。

## 优势

- 启动开销约 5 ms；Redis 吞吐和裸机持平（在测量噪声范围内）；p99 延迟比 Docker 低。
- 部署门槛极低，可以直接包住 agent 产生的每个命令，也可以让 agent runtime 在进程内用 `confine()` 自我收窄。
- 作者本人在向上游推 seccomp 改进，工程可信度高。

## 不足

- 继承了非特权 Linux 的上限：内核漏洞、侧信道、共享内核资源耗尽都不在范围内。作者自己承认多租户对抗场景还是 microVM 更合适。
- 评测是初步的：只有性能，**没有安全评测**，没有攻击集。
- 没有任务身份的概念：派生链、撤销、子树额度都没有。策略是针对单个沙箱的，不是一个可以委托的任务对象。
- 动态 supervisor 依赖单独的父进程，自我收窄模式下只有静态那一层生效。

## 与 X-AgentOS 的关系

- **对 X-AgentOS 对照实验的直接挑战。** X-AgentOS 的用例 B 用 `CONTINUE` 测出 46–48% 的逃逸率，而 Sandlock 展示的正是“正确的用户态做法”：静态部分交给 Landlock 按 inode 判定，动态部分用 `pidfd_getfd` 避免 TOCTOU。审稿人很可能会说“你们测的是错误用法”。
- **建议**：把 Sandlock 或至少 Landlock 加入对照组，并把论证改成“在正确的用户态方案下，仍然**表达不了**哪些语义”。候选包括外部撤销、子树额度、委托链和统一身份。
- 它的 COW 工作区和 X-AgentOS 的 Transaction 是同一类东西，可以对比两者的语义（Sandlock 不需要特权；X-AgentOS 在内核里，目标是原子提交）。
