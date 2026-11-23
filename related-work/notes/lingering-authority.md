# Lingering Authority: Revocable Resource-and-Effect Capabilities for Coding Agents（PORTICO）

- **arXiv**：[2606.22504](https://arxiv.org/abs/2606.22504)（2026-06），20 页
- **作者**：Igor Santos-Grueiro（单作者）
- **代码**：<https://anonymous.4open.science/r/portico/>
- **分类**：A · 撤销与能力生命周期（应用层实现）
- **PDF**：[`../papers/lingering-authority/paper.pdf`](../papers/lingering-authority/paper.pdf)

## 做了什么

提出“残留权限”（lingering authority）问题：某个阶段临时授予的资源或效果能力，在这个阶段结束后仍然暴露给 planner。PORTICO 在任务合同里显式写明四样东西：

- 初始能力；
- 可申请的授权（边界能力）；
- 可信的关闭事件；
- 全局禁止规则。

planner 只能从合同里**已声明的规则中选择**，不能凭空创造权限。授权时发放不透明的句柄；阶段关闭时，句柄从下一轮暴露的接口里移除，之后拿旧句柄重放的请求会在产生效果前被拒绝。

## 创新点

- **把“暴露给 planner 的接口”本身当作安全状态**，与运行时可达性、沙箱可达性、执行检查这三者区分开。
- **能力有生命周期**：按任务阶段授予，按事件撤销。

## 优势

- 对比实验设计得很干净。不撤销的对照组拿到同样的授权，在关闭后的 10 次复用中全部被放行；PORTICO 全部拒绝。
- 关闭后的过期效果审计覆盖文件写入、git 修改和网络出站，包括 6 条真实 trace。
- 同等策略下，PORTICO 违规 0 次；部署基线虽然 20/20 完成任务，但每次运行都绕了一次被禁止的路。

## 不足

- **在 agent 工具接口层实现**，依赖宿主隔离已经固定。如果 agent 直接调用系统调用，它就管不到（作者把这一点放在范围外）。
- 只用了受控的固件任务集，规模小，单作者。

## 与 X-AgentOS 的关系

- **最接近 X-AgentOS 的“撤销”主张，但在不同的层。** X-AgentOS 的 `agent_task_revoke` 是内核级、只收权不杀进程，而且最先检查。PORTICO 证明了“权限生命周期”是真实需求，但它的执行在应用层。
- 论文里可以这样写：PORTICO 在接口层，X-AgentOS 在执行点；两者可以组合，PORTICO 的关闭事件可以触发 X-AgentOS 的派生或撤销。
- X-AgentOS 现在的撤销是整个任务一刀切。借鉴 PORTICO，可以考虑**按能力条目撤销**，或者给授权加上时限。
