# Crab: A Semantics-Aware Checkpoint/Restore Runtime for Agent Sandboxes

- **arXiv**：[2604.28138](https://arxiv.org/abs/2604.28138)（2026-04），15 页
- **作者**：Tianyuan Wu, Chaokun Chang, Lunxi Cao 等（**香港科技大学**；Tianyuan Wu 也是 ActPlane 的作者之一）
- **分类**：C · 事务与回滚（checkpoint/restore）
- **PDF**：[`../papers/crab/paper.pdf`](../papers/crab/paper.pdf)

## 做了什么

agent 沙箱会不断积累 OS 状态：装好的包、起的进程、shell 改过的文件。论文认为现有的 checkpoint/restore（C/R）存在 **agent 与 OS 之间的语义鸿沟**：

- 应用层的方法（编程助手的 rewind、框架自带的持久化）便宜，但会漏掉 OS 侧的效果；
- OS 层和 VM 层的方法正确，但不区分语义，每一步都全量保存，开销大、扩展性差。

Crab 是一个宿主侧的 runtime。它的关键观察是**大多数 agent 轮次不产生和恢复有关的状态**，因此：

- 根据 OS 可见的效果推断 checkpoint 的粒度；
- 把 C/R 和等待 LLM 的时间重叠起来；
- 在同一台机器的多个沙箱之间调度 checkpoint 流量。

## 创新点

- **把 OS 可见的效果当作轻量的语义信号**，用来驱动自适应的状态管理。这是一条可以推广的原则。
- 用 agent 回合的结构来决定 checkpoint 时机。

## 优势

- 在 shell 密集和代码修复两类负载上，恢复正确率从 8% 提升到 100%，checkpoint 流量最多减少 87%，执行时间只比无故障执行多 1.9% 以内。
- 应用场景覆盖容错、spot 实例被抢占、RL 树搜索和安全回滚。

## 不足

- 目标是恢复的效率和正确性，不处理权限和安全。
- 管不了外部副作用。
- 依赖宿主侧能观测沙箱内的 OS 效果。

## 与 X-AgentOS 的关系

- 和 DeltaBox 同类，属于“性能导向的 agent 状态回滚”。
- **可以借鉴“按 OS 可见效果推断粒度”的思路**：X-AgentOS 内核本来就知道任务做了哪些写操作，可以只在有变更时才 Seal，或者按轮次自动设检查点。
