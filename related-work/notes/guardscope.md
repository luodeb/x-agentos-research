# guardscope: Measuring Which Actions Runtime Controls Check in LLM Agent Systems

- **arXiv**：[2611.15223](https://arxiv.org/abs/2611.15223)（2026-11-11，**最新**），11 页
- **作者**：Kentaroh Toyoda, Alex Leung, Bhuvaneswari U（Vulcan Research / AIFT 新加坡、庆应义塾大学）
- **代码**：<https://github.com/VulcanLab/guardscope>
- **分类**：F · 测量方法
- **PDF**：[`../papers/guardscope/paper.pdf`](../papers/guardscope/paper.pdf)

## 做了什么

论文的出发点是：一个运行时控制只能检查**穿过它所在位置**的动作，而 agent 可以走的路径远不止工具调用这一条。guardscope 用**内核级的 ground truth**（Tracee eBPF 传感器）来测量各种控制的覆盖率，分两个阶段：

1. **静态阶段**：根据控制的源码，预测它能检查 agent 的 15 条动作路径中的哪几条；
2. **实证阶段**：在 8 种部署拓扑之一上跑固定的工作负载，把控制自己的决策记录和内核观测到的动作对账，把每个动作分成三类：已检查（checked）、被绕过（bypassed）、被阻止（prevented）。

实验对象是两个 agent harness（包括 OpenClaw）和真实的控制产品：Microsoft Agent Governance Toolkit（网关）、agentgateway，以及作为内核级控制的 ActPlane。

## 关键发现

- 在网关类拓扑下，文件写、进程派生、直接网络访问、访问凭据这四类动作**每次都绕过**了执行点。
- ActPlane（内核级）这一组：6 个动作检查后放行，1 个检查后拒绝，**8 个被绕过**。被绕过的包括全部 7 个工具调用动作，还有 1 个 UDP 发送；后者绕过是因为 ActPlane 有一个已记录在案的 hook 缺口。
- 结论：内核这个位置只检查有 hook 覆盖的通道，**位置上限不等于实际覆盖**。

## 创新点与优势

- **第一个用内核级真值来验证“控制到底检查了什么”的方法**，让厂商的覆盖声明变得可以验证。
- 15 条路径 × 8 种拓扑的分类框架，可以复用。

## 不足

- 工作负载是固定的，规模小；只测“有没有检查”，不测“裁决对不对”。

## 与 X-AgentOS 的关系

- **这是 X-AgentOS 现成的评测方法论，强烈建议采用。** 用 guardscope 的 15 条动作路径去测 X-AgentOS，在同一张表里和 ActPlane、网关类控制并列。X-AgentOS 在 8 个执行点上做裁决，又在内核里有任务身份，**理论上应该没有“被绕过”**。这正是 X-AgentOS 最需要、目前也最缺的定量证据。
- 它测出的 ActPlane hook 缺口（UDP 发送）提醒我们：X-AgentOS 的 `connect` 执行点要确认 UDP 的 `sendto`/`sendmsg` 这类不建连就能发包的路径也覆盖到了。
