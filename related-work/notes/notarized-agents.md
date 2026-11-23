# Notarized Agents: Receiver-Attested Confidential Receipts for AI Agent Actions（Sello）

- **arXiv**：[2606.04193](https://arxiv.org/abs/2606.04193)（2026-06），22 页
- **作者**：Juan Figuera（单作者）
- **代码**：<https://github.com/juanfiguera/sello>
- **分类**：D · 审计与溯源（跨服务的密码学回执）
- **PDF**：[`../papers/notarized-agents/paper.pdf`](../papers/notarized-agents/paper.pdf)

## 做了什么

论文指出当前 agent 可观测性的结构性问题：**写日志的一方正是被记录的一方**。解决办法是反转信任边界：由**接收 agent 调用的服务**用自己的密钥签发一张回执，记下它观察到的内容，把回执加密给 agent 的所有者，再发布到公开的透明日志里。这样所有者不需要信任 agent 或它的运营方，也能重建出防篡改的记录。

具体协议叫 Sello，组合了四个性质：

- **P1** 接收方签名；
- **P2** 用 HPKE 加密给所有者的公钥，而这把公钥通过 JWS 绑定在授权令牌上；
- **P3** 发布到有见证方联署的 Merkle 日志；
- **P4** 所有者按令牌引用找到自己的回执。

## 创新点

- 用“记录方必须独立于被记录方”这个古老原则来重新设计 agent 审计。
- 用透明日志的集成时间作为判定密钥吊销的时钟，防止被攻破的服务把回执时间倒填。

## 优势

- 完全基于标准原语（COSE_Sign1、HPKE、Ed25519、透明日志），工程上可落地。
- 有在“agent 和运营方都被攻击者控制”这一模型下的安全分析，以及和多个同类协议的对比。

## 不足

- **采用激励问题**：服务没有动力签发回执，作者坦言 2026 年的采用量是零。
- **压制攻击**：agent 只要不调用服务，就不会产生回执；还有服务方串通的问题。
- 只有密码学操作的微基准，没有系统评测。

## 与 X-AgentOS 的关系

- 关系弱，属于跨组织的审计。
- 但它的核心原则“写入者不是被审计者”和 X-AgentOS 的 T6 防御（provenance 由内核追加）是同一个思想，可以作为互补引用：X-AgentOS 管本机内的审计，Sello 管跨服务的审计。
