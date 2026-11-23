# DeltaBox: Millisecond-Scale Sandbox Checkpoint and Rollback for Stateful AI Agents

- **arXiv**：[2605.22781](https://arxiv.org/abs/2605.22781)（2026-05，v3），16 页；**已被 SIGOPS ATC 2026（香港）接收**
- **作者**：Yunpeng Dong, Jingkai He, Shiqi Liu, Dong Du, Yubin Xia, Haibo Chen 等（**上海交通大学 IPADS**）
- **代码**：<https://github.com/delta-box>；artifact 存档在 Zenodo
- **分类**：C · 事务与回滚（性能导向）
- **PDF**：[`../papers/deltabox/paper.pdf`](../papers/deltabox/paper.pdf)

## 做了什么

面向测试时树搜索和强化学习 rollout 这类需要高频 checkpoint/restore（C/R）的 agent 负载。核心观察是：相邻两个 checkpoint 之间的沙箱状态差别很小，所以只应该复制差量。为此提出新的 OS 抽象 **DeltaState**：

- **DeltaFS**：冻结当前可写层并插入新的一层，把更新变成写时复制，把回滚变成换层（overlayfs 动态换层，不需要 unmount）；
- **DeltaCR**：从一个冻结的模板进程 fork 出来，快速恢复进程状态（基于 CRIU 和预热好的模板 fork）；
- **协调器**：保证每个 checkpoint 都是一致的（文件系统，内存）状态对。

## 创新点

- **差量式 C/R** 作为 OS 级抽象；文件系统和进程内存协同 checkpoint。
- 不用 unmount 的 overlayfs 层切换。

## 优势

- 在 SWE-bench 上，checkpoint 的 10.83 ms 完全藏在推理时间里；回滚平均只要 1.86 ms。
- 同一套预热模板 fork 也能支撑低成本的 RL rollout 扇出。
- 顶会论文，代码和 artifact 齐全。

## 不足

- 目标是**性能**（搜索和 RL），不是安全。不处理权限、身份和人工确认。
- 管不了外部副作用（网络、API）。
- 依赖 overlayfs 和 CRIU 的语义边界。

## 与 X-AgentOS 的关系

- 在“OS 级的 agent 状态回滚”这件事上，它是**最强的已发表工作**。X-AgentOS 的 Transaction 需要和它区分开：
  - DeltaBox 做的是“快照和回滚”（不区分谁、为什么）；
  - X-AgentOS 做的是“**任务范围内的事务**”：变更归属到任务，Seal 后给人预览，由人决定 Commit 或 Rollback。
- 如果 X-AgentOS 要补 copy-up 和原子提交，DeltaFS 的换层设计值得参考。
- 又是 IPADS 的工作。这个团队在 agent OS 方向已经同时有 IntentOS 和 DeltaBox 两篇。
