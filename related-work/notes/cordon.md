# Cordon: Semantic Transactions for Tool-Using LLM Agents

- **arXiv**：[2606.17573](https://arxiv.org/abs/2606.17573)（2026-06），14 页；页眉标注的是 **EuroSys ’27**（2027-04，拉巴特）
- **作者**：Zheng Chen, Hanqing Liu, Duling Xu, Dong Dong, Jialin Li, Bangzheng Pu, Jidong Zhai（**清华大学**等）
- **分类**：C · 事务与回滚（语义事务）
- **PDF**：[`../papers/cordon/paper.pdf`](../papers/cordon/paper.pdf)

## 做了什么

现在的 agent runtime 把工具当作一个个孤立的 RPC 来暴露，缺少“以任务为单位”的执行边界来做提交、回滚、恢复和审计。Cordon 提出**语义事务**：把工具意图、runtime 跟踪的结果血缘、可逆的本地状态、暂存的外部效果、委托出去的权限和审计元数据，**绑定成同一个提交和回滚单位**。

实现上是一个事务管理器，它：

- 跟踪派生出的结果对象及其血缘（例如“这份摘要来自含密钥的日志”）；
- 在影子状态中执行可逆的修改；
- 把对外动作先放进效果发件箱（effect outbox），比如 Slack 消息；
- 在提交前**对组合后的整个流程做验证**，通过后才提升状态或放出效果。

## 创新点

- **跨步骤的违规检测**：每一步单独看都安全（读日志、写摘要、发 Slack），组合起来却泄露了密钥。逐个调用的防护看不到这种问题。
- 用效果发件箱处理不可逆的外部效果，这是 DeltaBox、NaSh 这类文件系统回滚管不到的。

## 优势

- 评测覆盖对抗性和正常工作流，横跨编程/DevOps、基础设施、数据、办公文档、客服销售等多个领域。
- 能发现现有防护漏掉的跨步骤违规；减少不可逆效果造成的失败，同时保留正常任务的完成率，审批和延迟开销都不大。
- 清华团队，目标顶会 EuroSys。

## 不足

- **在 runtime 层做中介**：如果 agent 绕过工具直接执行 shell 或系统调用，它就管不到。
- 不追求完整的语义正确性，也不追求对任意行为的通用遏制（作者自述）。
- 血缘跟踪依赖 runtime 能看到结果对象，对 shell 子进程内部的数据流无能为力。

## 与 X-AgentOS 的关系

- **在“任务级事务边界”这个概念上和 X-AgentOS 最接近。** X-AgentOS 的 Transaction 绑定的是 Agent Task 加文件暂存，外加 Seal 和人工确认；Cordon 绑定的是工具意图加血缘加外部效果。
- **两者互补**：Cordon 在 runtime 层看语义和外部效果，X-AgentOS 在内核层保证文件效果不可绕过。论文里可以把 Cordon 作为“上层语义事务”的代表，说明 X-AgentOS 提供的是它缺失的不可绕过的下层。
- Cordon 的效果发件箱可以启发 X-AgentOS Broker 处理网络等外部效果的方式。
