# Agate: Capability Microkernels as a Natural Substrate for AI Agents

- **出处**：AgenticOS Workshop @ SOSP 2026（2026-09，布拉格），paper 13，3 页
  [PDF 原址](https://os-for-agent.github.io/papers/AgenticOS_SOSP_2026_paper_13.pdf)
- **作者**：Zhao Wei, Bin Fang（**华为**）
- **分类**：B · Agent OS 架构（能力微内核）
- **PDF**：[`../papers/agate/paper.pdf`](../papers/agate/paper.pdf)

## 做了什么

论点是：能力微内核（seL4、L4 一脉）是 agent 负载“结构上对应”的天然基底，而不只是类比。论文先列出六条 agent 需求：

- **D1** 最小权限的工具授权，并能统一级联撤销；
- **D2** 带身份的结构化 agent 间通信；
- **D3** 便宜的、隔离的生成代码沙箱；
- **D4** 决策溯源；
- **D5** 有版本的长期上下文；
- **D6** 感知延迟的调度。

D1–D3 由微内核的三件套（能力、带能力传递的 IPC、每个 agent 独立的地址空间）原生提供。D4–D6 是作者新增的三个扩展层：IPC 路径上的溯源、上下文对象状态、语义截止时间调度。

实现是一个 **AArch64 能力微内核**：45 个系统调用，12 种能力类型，完整的 VM 子系统（按需分页、写时复制）。它有派生树和**子树撤销**，并用不可变的 Image 能力**把启动能力绑定到 ELF 的 SHA-256 摘要**。

## 创新点

- 把“agent 需求 ↔ 微内核原语”的对应关系写成了表格化、可检验的论断。
- **正面回应了 Linux 组合基线**（seccomp + namespace + Landlock + eBPF，以及 Codex 的 Windows 受限令牌），并且克制地只主张三点结构性优势：
  1. **撤销按构造组合**：销毁一个能力，会作为一次逻辑内核操作级联撤掉它派生出的所有授权；而 pidfd、cgroup freezer、seccomp、ACL 的撤销各管各的，不能传递地收回所有派生访问。
  2. **身份在唯一的咽喉点由内核盖戳**：IPC 是触达能力的唯一路径，发送方身份由内核写入。
  3. **没有环境权限是默认的授权模型**，而不是事后拼出来的策略。

## 优势

- 立论非常诚实，有明确的“假设和局限”。
- D1–D6 背后的内核机制都实现了，并有单元测试；EL0 上 agent → 工具 → 回复的一次往返已经打通。

## 不足

- **只有 3 页**；端到端的 agent 负载评测、性能对比、多核正确性、形式化验证都是未来工作。
- 溯源依赖“agent 间调用都经过 IPC”这一设计约定。
- 微内核路线意味着要重写整个 agent 软件栈，生态迁移成本极高。

## 与 X-AgentOS 的关系

**这是和 X-AgentOS 撞车最严重的一篇，必须正面应对。**

| 维度 | Agate | X-AgentOS |
|---|---|---|
| 平台 | AArch64 能力微内核（自研） | AArch64 宏内核 X-Kernel（Linux ABI 兼容） |
| 撤销 | 能力派生树 + 子树撤销 | `agent_task_revoke`，最先检查 |
| exec 绑定 | Image 能力绑定 ELF 的 SHA-256 | `fs.exec sha256:`，按打开的镜像判定 |
| 身份 | IPC 由内核盖戳 | 任务对象 + 父链，执行点上用 `Arc::ptr_eq` 比较 |
| 兼容性 | 需要重写 agent 软件栈 | **任务里跑现有的 Linux 程序**（bash、busybox）；控制面的 Broker 和 Pi 适配层是新写的 |
| 评测 | 单元测试 + 一次往返 | 真实 QEMU 上跑通 Pi 端到端 + 对照实验 |

- **X-AgentOS 的差异化应该落在两点上**：一是“在兼容 Linux ABI 的宏内核里实现能力语义”，现有 agent 不用改就能跑；二是“完整端到端闭环”，包括事务和人工确认。
- Agate 对 Linux 基线的论证方式（只主张撤销按构造组合、身份盖戳、没有环境权限这三点）**值得 X-AgentOS 直接学习**。这比“Linux seccomp 能被绕过”的说法更站得住。
