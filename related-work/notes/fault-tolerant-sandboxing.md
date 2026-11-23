# Fault-Tolerant Sandboxing for AI Coding Agents: A Transactional Approach to Safe Autonomous Execution

- **arXiv**：[2512.12806](https://arxiv.org/abs/2512.12806)（2025-12），7 页
- **作者**：Boyang Yan（单作者）
- **分类**：C · 事务与回滚
- **PDF**：[`../papers/fault-tolerant-sandboxing/paper.pdf`](../papers/fault-tolerant-sandboxing/paper.pdf)

## 做了什么

由两部分组成：

- **策略拦截层**：拦截高危命令；
- **事务式文件系统快照**：执行前打快照，失败就回滚。

用 Python context manager 把 agent 的每个动作包成一个原子事务。实验平台是 Proxmox 加 EVPN/VXLAN 网络隔离，模型是 Minimind-MoE，用 nano-vllm 部署。

## 创新点与优势

- 强调**无人值守**（headless）的自主循环。文中对比了 Gemini CLI 的沙箱：它要求交互式登录，没法用在无人值守场景。
- 结果：高危命令拦截率 100%，失败状态回滚成功率 100%，每个事务开销 14.5%（约 1.8 秒）。

## 不足

- **学术分量很轻**：单作者 7 页，用的是一个小模型；“100%”是在自己构造的场景下得出的。
- 拦截依赖命令模式匹配，很容易被绕过。
- 快照依赖本地文件系统的原子性，管不到外部有状态的 API（作者承认）。
- 讨论部分有相当篇幅在谈 “vibe coding” 的开发体验，和主题关系不大。

## 与 X-AgentOS 的关系

- 关系弱，只能作为“事务式 agent 沙箱”这条线的早期例子引用。
- X-AgentOS 的 Transaction 在内核里实现，有 Seal 预览、Commit、Rollback 和冲突检查，语义比它完整得多。
