# Right to History: A Sovereignty Kernel for Verifiable AI Agent Execution（PunkGo）

- **arXiv**：[2602.20214](https://arxiv.org/abs/2602.20214)（2026-02），22 页
- **作者**：Jing Zhang（独立研究者）
- **代码**：<https://github.com/PunkGo/punkgo-kernel>（Rust crate `punkgo-kernel`）
- **分类**：D · 审计与溯源
- **PDF**：[`../papers/right-to-history/paper.pdf`](../papers/right-to-history/paper.pdf)

## 做了什么

论文把 Floridi 的信息权利框架从“关于个人的数据”扩展到“代表个人执行的动作”，提出 **Right to History**：个人有权在自己的硬件上，拿到 AI agent 每一个动作完整、可验证、防篡改的记录。动机之一是 EU AI Act 对高风险系统自动记录日志的要求。

形式化模型包括：

- 三个原语：Actor、Energy、State；
- 四种原子动作：observe、create、mutate、execute；
- 五条不变量：只追加（Append-Only）、完整（Completeness）、完整性（Integrity）、边界强制（Boundary Enforcement）、能量守恒（Energy Conservation）。

实现是 **PunkGo**，一个用 Rust 写的“主权内核”，它把四样东西放进同一个 TCB：

- RFC 6962 风格的 Merkle 树审计日志；
- 基于能力的可写目标边界；
- 能量额度治理；
- `hold_on` 人工审批。

## 创新点

- **从“agent 可以做什么”转向“agent 实际做了什么，有完整且可验证的记录”。**
- 把 Certificate Transparency 的密码学审计和 seL4 式的能力隔离放进同一个内核 TCB；明确反对 AIOS 那种把 LLM 当作 TCB 的做法。

## 优势

- 对抗测试下五条不变量都成立；单个动作的中位延迟低于 1.3 ms，吞吐约 400 动作每秒；1 万条记录时 Merkle 包含证明只有 448 字节。
- 有形式化（结构化的证明草图）和开源实现。

## 不足

- 所谓“内核”是用户态的提交者（committer），不是 OS 内核。它记录的是经过它的动作，**agent 绕过它直接调用系统调用时无法记录**。另一篇论文 Notarized Agents 也指出，它的前提是对 agent 环境有硬件级的控制。
- 单节点、单提交者；证明不是机器检查的；Merkle 证明生成是 O(n)，到 10 万条记录时已经跑不动。
- 单作者，没有同行评审。

## 与 X-AgentOS 的关系

- 对应 X-AgentOS 状态文档里的“审计持久化：未做”。PunkGo 的 Merkle 日志方案可以直接借鉴，用来把 X-AgentOS 的 128 条内存环持久化，并让它可以被验证。
- **X-AgentOS 的优势**：审计由真正的内核在执行点上追加，完整性有保证（Completeness 不依赖 agent 合作）。这正是 PunkGo 的弱点。
