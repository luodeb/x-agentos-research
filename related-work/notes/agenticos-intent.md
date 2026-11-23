# AgenticOS: An Intent-Oriented Secure Operating System Architecture for Autonomous AI Agents

- **arXiv**：[2606.21129](https://arxiv.org/abs/2606.21129)（2026-06），11 页
- **作者**：Zhen Zhao, Yu Zhang, Yanpeng Zhu 等
- **分类**：B · Agent OS 架构（概念设计）
- **PDF**：[`../papers/agenticos-intent/paper.pdf`](../papers/agenticos-intent/paper.pdf)

## 做了什么

主张把操作系统从“资源管理器”重构为“**意图过滤器**”：agent 不再直接申请文件、网络、进程这些底层资源，而是提交结构化的意图声明（Manifest）。系统据此动态合成一个能力最小的环境，并对外部效果强制做中介、审计和信息流约束。架构分四层：

- **Ghost Kernel**：最小的可信隔离基底；
- **Logic Shutter**：负责意图中介和信息流控制；
- **Agent Capsule**：运行受限的 runtime；
- **Semantic Boundary Gateway**：代理外部协议和凭据。

另外提出了 Intent ABI、只认 Manifest 的 runtime、用 Weaver 动态生成能力，以及 AgenticOS 原生 Skill 的准入模型。

## 创新点

- **把 agent 的操作边界从资源原语迁移到意图原语**，这是一个大胆的范式主张。
- 凭据由系统侧的网关持有，agent 拿不到原始凭据。

## 优势

- 思路清晰，和能力安全、微内核、信息流控制这些经典工作对接得好。
- 坦率承认意图的完整表达是不可判定的，相当于停机问题的变体。

## 不足

- **纯概念架构，没有实现，也没有评测**（作者自称 conceptual architecture）。
- 每次语义调用都要穿过多层上下文切换，性能未知。
- 需要应用迁移到 Intent ABI，生态成本巨大。

## 与 X-AgentOS 的关系

- **方向几乎相反**：AgenticOS 让 OS 去理解意图；X-AgentOS 坚持“意图属于 runtime 和 Broker，内核只裁决自己能核实的对象”。
- 两者其实可以分层组合：AgenticOS 的 Semantic Boundary Gateway 相当于 X-AgentOS 的 Broker，Ghost Kernel 相当于 X-AgentOS 内核。X-AgentOS 可以把自己定位成“这类意图架构所需要的**可实现的最小内核契约**”。
