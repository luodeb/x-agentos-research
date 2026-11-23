# AIOS: LLM Agent Operating System

- **arXiv**：[2403.16971](https://arxiv.org/abs/2403.16971)（2024-03 首发，v5）；**COLM 2025 正式论文**，34 页
- **作者**：Kai Mei, Xi Zhu, Wujiang Xu, Yongfeng Zhang 等（Rutgers / AIOS Foundation）
- **代码**：<https://github.com/agiresearch/AIOS>
- **分类**：B · Agent OS 架构（这个方向的“开山”论文，引用量最高）
- **PDF**：[`../papers/aios/paper.pdf`](../papers/aios/paper.pdf)

## 做了什么

把 LLM、工具、记忆、存储这些“agent 资源”从 agent 应用中剥离出来，放进一个所谓的 **AIOS kernel**，由它提供调度、上下文管理、记忆管理、存储管理和访问控制。agent 的请求被拆成 “AIOS syscall”，由调度器分派到各个模块；上下文管理器负责 LLM 生成过程中的中断和恢复（快照）。另外提供 SDK 和多个框架的适配层（ReAct、AutoGen、MetaGPT 等）。

## 创新点

- **最早把“OS 隐喻”系统化地套到 LLM agent 上**：syscall、调度器、上下文切换、内存和存储分层。
- 实现了 LLM 推理的上下文快照和恢复，使多个 agent 可以抢占式地共享 LLM。

## 优势

- 开源生态完整，跨框架适配；对多个框架的 agent 最高加速 2.1 倍，而且不降低任务表现。
- 影响力大，是这个方向的标准引用。

## 不足

- **“kernel”只是一个用户态的 Python 服务**，不是操作系统内核。访问控制只是应用层的权限检查，agent 绕过 SDK 直接调用系统调用时没有任何约束。
- 关注点是**效率和资源调度**，不是安全隔离。威胁模型很弱。
- 用“syscall”“kernel”这些词只是隐喻，审稿人和读者容易误会。

## 与 X-AgentOS 的关系

- **在名字上最接近，但实质上正交。** AIOS 管的是“LLM 资源怎么调度”，X-AgentOS 管的是“agent 任务在真实内核里的权限和资源边界”。
- 写论文时建议**明确划清界限**：AIOS 这类工作是应用层的 agent runtime。X-AgentOS 是唯一一个在真实内核的执行点上新增 agent 对象的工作，这是差异化的关键表述。
