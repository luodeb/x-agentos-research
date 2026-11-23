# Agent-Warden: eBPF-Based Kernel-Native Process-File Provenance Tracking for LLM Agents

- **arXiv**：[2609.38245](https://arxiv.org/abs/2609.38245)（2026-09），9 页；**已被 IEEE TPS 2026 接收**
- **作者**：Dongxu Cui, Zhichao Gu, Ping Zheng 等（和 ContractWarden 是同一个团队）
- **分类**：A · 内核层（观测与溯源）
- **PDF**：[`../papers/agent-warden/paper.pdf`](../papers/agent-warden/paper.pdf)

## 做了什么

用 eBPF 跟踪 LLM agent 在**进程创建、文件访问、进程退出**这几个环节上的因果关系，把增量因果边送到用户态，再异步重建出溯源图。状态存储有两种可互换的后端：

- 按 PID 索引的 hash map，用于没有 BPF local storage 的老内核；
- task/inode local storage，让状态回收跟随内核对象的生命周期。

## 创新点

- **两套状态后端**，在兼容性和正确性之间取舍：用 PID 做键会遇到 PID 复用的问题。
- 四条进程与文件之间的传播规则，覆盖派生、普通文件读写和重命名。
- **退出时的保守因果聚合**：短命的代理子进程退出时，把它的因果上下文并到父进程上。

## 优势

- 在一个经由文件传播的实验场景里，重建出了应用层 trace 看不到的跨进程因果链。
- 在 x86-64 和 ARM64 裸机上，端到端开销 0.2–3.5%，额外系统 CPU 0.6–3.7%。

## 不足

- **只观测，不强制。**
- 看不到 io_uring、mmap 方式的 I/O 和侧信道。
- 保守聚合会产生**因果过近似**（假阳性）。进程被 reparent 后，可能把因果关系错误地归到 subreaper（例如 systemd）上。
- 在系统调用层面没有 prompt 语义；状态的持久化也有限。

## 与 X-AgentOS 的关系

- 对应 X-AgentOS 的 provenance 审计环。X-AgentOS 现在只记录“谁被拒、拒的是什么”，Agent-Warden 记录的是**允许了的操作之间的因果链**，正好补上 X-AgentOS 状态文档 8.1 节里那条“⚠️ 系统知道变化由谁造成”。
- X-AgentOS 的优势在于：任务身份是内核对象，reparent 不会丢归属，因此不存在 Agent-Warden 遇到的 subreaper 误归问题。这是一个可以拿来做实验对比的具体点。
