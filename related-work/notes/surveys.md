# 综述与立场论文（F 类，合并成一份笔记）

这三篇没有系统实现，主要用作写论文时的动机和框架引用。

---

## 1. Systems Security Foundations for Agentic Computing

- **arXiv**：[2512.01295](https://arxiv.org/abs/2512.01295)（2025-12，v2 2026-02），27 页
- **作者**：Mihai Christodorescu, Earlence Fernandes, Somesh Jha, Johann Rehberger, Kamalika Chaudhuri 等（Google、UCSD、UW–Madison、Meta FAIR、Gray Swan、Cornell）
- **PDF**：[`../papers/systems-security-foundations/paper.pdf`](../papers/systems-security-foundations/paper.pdf)

**内容**：论文认为 agent 安全的文献大多出自 AI 视角，缺少系统安全的视角和保证。作者用经典网络安全研究的眼光审视**整个系统的端到端安全性质**，而不是孤立的模型；收录了 11 个真实攻击案例，并提出一系列 agent 特有的新研究问题。论文强调，防 prompt 注入需要最小权限的访问控制，而现有的策略执行方式不适合 computer-use 和 browser-use 这类 agent。

**优势**：作者阵容很强（Jha、Fernandes、Rehberger 都是领域里的关键人物），是这个方向的“权威问题清单”。
**不足**：只是问题清单，不给方案。
**对 X-AgentOS 的用处**：在引言里引用它，论证“agent 安全需要系统安全的手段”；X-AgentOS 可以说自己回答了其中关于最小权限和完全中介的问题。

---

## 2. Towards an Agent Operating System — Lessons from Classical and Cloud OS

- **arXiv**：[2607.25076](https://arxiv.org/abs/2607.25076)（2026-07），12 页
- **作者**：Gosia Steinder, Hubertus Franke（**IBM T.J. Watson**）
- **PDF**：[`../papers/towards-agent-os/paper.pdf`](../papers/towards-agent-os/paper.pdf)

**内容**：作者把平台软件的演进总结为三个阶段：先是各种框架互相竞争的实验期，然后提炼出少量语义清晰的稳定抽象，最后围绕这些抽象收敛成平台。POSIX 统一了经典 OS，Kubernetes 统一了云。作者认为 agent 正处在第三波的实验期，主张**把经典 OS 和云 OS 的原语扩展到随机的、以自然语言为媒介的执行上，精确定义它们的语义，再围绕它们收敛**。

**优势**：视角宏观，适合作为“为什么需要 agent OS 抽象”的论据。
**不足**：纯立场，没有具体设计。
**对 X-AgentOS 的用处**：X-AgentOS 的 Agent Task 正是“把经典 OS 原语扩展到 agent，并且精确定义语义”（8 个执行点、不变量、错误码映射），可以用这篇作为方法论上的背书。

---

## 3. Toward Securing AI Agents Like Operating Systems

- **arXiv**：[2605.14932](https://arxiv.org/abs/2605.14932)（2026-05），17 页，在投
- **作者**：Lukas Pirch, Micha Horlboge, Klim Kireev, Thorsten Holz, Konrad Rieck 等（**TU Berlin / BIFOLD、MPI-SP**）
- **PDF**：[`../papers/securing-agents-like-os/paper.pdf`](../papers/securing-agents-like-os/paper.pdf)

**内容**：用经典 OS 安全作为框架来刻画 agent 的攻击面，对应关系是：agent ↔ 不可信用户，工具和 Skill ↔ 系统调用和程序，agent runtime ↔ 内核，上下文 ↔ 进程内存。论文的论点是：只隔离工具执行是不够的，agent 还需要上下文隔离、清晰的信任边界、最小权限和防篡改日志。以 OpenClaw 为例，论文指出它暴露了 41 个高危漏洞，VirusTotal 也记录了数百个恶意的第三方 Skill，并认为多种 OS 安全机制可以直接拿来用。

**优势**：Holz 和 Rieck 是系统安全的知名学者，类比做得系统，有真实漏洞数据。
**不足**：类比的层面是“agent runtime 相当于内核”，**并没有涉及真正的 OS 内核**。
**对 X-AgentOS 的用处**：注意它的类比层级和 X-AgentOS 不同。它把 runtime 比作内核；X-AgentOS 的观点是 runtime 处在**不可信**的一侧，真正的内核才是引用监视器。论文里可以用它来说明：类比层级选错了，就会把 runtime 当成可信基。
