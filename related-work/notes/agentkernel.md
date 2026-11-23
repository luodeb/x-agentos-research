# AgentKernel: The Trust-Native Agentic Operating System

- **arXiv**：[2609.29647](https://arxiv.org/abs/2609.29647)（2026-08），38 页
- **作者**：Zhenhua Zou, Sheng Guo, Qiuyang Zhan 等（DeepKernel Lab）
- **分类**：B · Agent OS 架构（安全优先）
- **PDF**：[`../papers/agentkernel/paper.pdf`](../papers/agentkernel/paper.pdf)

## 做了什么

论点是：当前的 agent 治理栈都是**应用层中间件**，和 agent 同处一个进程信任边界，因此需要一个 OS 基底，提供强制且不可绕过的身份、输入中介、记忆治理和执行控制。AgentKernel 把 agent 的整个生命周期包进四根支柱：

- **Identity**：身份由内核管理，用 Ed25519 签名，私钥只在 Agent Kernel 里，有一个全局注册中心（GAR）作为信任根，支持跨组织协作；
- **Perception**：分级的输入过滤，包括轻量 LLM 分类器；
- **Cognition**：用信息流控制管理记忆，防止记忆投毒；
- **Execution**：四层执行检查，E1 规则引擎 → E2 LLM 判断意图是否一致 → E3 eBPF hook 和进程树监控 → E4 等。

## 创新点

- 把经典的引用监视器和信息流思想“提升”到语义层面，用四根支柱覆盖完整的 agent 生命周期。
- 提出“**结构性安全是能力放大器**”：边界不可绕过，所以运维可以放心授予更宽的工具权限。
- 有一张系统对比表，把大量 harness、runtime 和治理平台放在一起比较（第 6 节），很有参考价值。

## 优势

- 覆盖面最全，对身份、委托（A2A、H2A）和记忆投毒都有设计。
- 安全不变量和残留风险写得比较系统（5.2、5.5 节）。

## 不足

- **只有设计，没有实现评测。** 38 页里没有原型性能数据，也没有攻击实验。
- 信任假设很强：agent **必须**经过三个适配器（LLM、工具、存储）。如果 agent 手里有环境里的凭据或者能直接访问文件系统，中介就不完整（作者自己承认）。
- 底层执行依赖宿主 OS 上的 eBPF allowlist，“kernel”主要还是用户态的语义层。
- 多处由 LLM 做裁决（E2、Perception），结论不确定，本身也可能被注入。

## 与 X-AgentOS 的关系

- **愿景最接近**：两者都主张“agent 需要 OS 层的强制身份和执行控制”。区别在于 AgentKernel 在语义层设计、底层借 eBPF，X-AgentOS 在内核执行点上实现了真正的对象，而且主张**名字和语义不进内核**。
- **可以直接拿来对比**：AgentKernel 的 Identity 支柱用密码学签名，X-AgentOS 用内核对象加父链。X-AgentOS 有真实实现，这是相对 AgentKernel 的核心优势。
- 它的第 6 节对比表可以借来扩展 X-AgentOS 的相关工作章节。
