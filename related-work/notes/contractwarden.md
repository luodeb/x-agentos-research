# ContractWarden: Kernel-Enforced Damage Boundaries for AI Agents via Human-Authorized Contracts

- **arXiv**：[2609.38248](https://arxiv.org/abs/2609.38248)（2026-09-29，已投 IEEE），6 页
- **作者**：Dongxu Cui, Zhichao Gu, Ping Zheng 等（和 Agent-Warden 是同一个团队）
- **分类**：A · Linux 内核层强制
- **PDF**：[`../papers/contractwarden/paper.pdf`](../papers/contractwarden/paper.pdf)

## 做了什么

一个 Linux 上的引用监视器（reference monitor），用来强制执行“人批准过的损害边界”。流程分三步：

1. 模型为一组声明过的资产提出三态合同：`allow`、`deny` 或 `no_egress`；
2. 人对每一项做最终确认；
3. 特权控制面先装好完整的合同，再放行任务。

绑定方式是在 exec 之前设一道闸，用 pidfd 指向具体的任务。数据面是 eBPF LSM：把状态挂在 task 和 inode 的 local storage 上，`no_egress` 会沿进程、普通文件、管道、FIFO 和 Unix socket **单调传播**，这样受限任务就不能借一个看似没受限的载体把状态“洗白”。

## 创新点

- **先在 exec 前绑定，再执行**：消除“进程已经跑起来、策略还没注册”的竞争窗口。
- **对象级的单调传播**：除了进程树继承，还沿文件和 IPC 横向传播污点，堵住借载体洗白状态的路。
- **策略提出、语义授权、特权安装三者分离**：模型只能提议，批准的人才是授权的根。

## 优势

- 跑在原生 Linux 6.15 上，不用改内核。
- 19 项安全属性 × 30 次，共 570 次运行全部通过；还有一项是 PID 复用后新进程不会继承旧状态。
- 和冻结版本的 ActPlane 在同一台机器上对比：VM 中开销 12–13%，物理机 36–62%，都比 ActPlane 低。
- 论断的范围写得很克制，明确说只覆盖“已声明的资产、已支持的路径、受控的对象生命周期”。

## 不足（作者自述的加上我的判断）

- 只覆盖**已声明的资产**；隐式流、字节级流、部分 IPC 和设备类型、root 被攻破、目的地址白名单都不在范围内。
- 来源用 64 位位图表示，会限制同时活跃的任务数；cgroup 排空不代表持久 inode 上的污点已经清掉，复用这些位需要代际标记。
- 多键更新不是线性一致的。
- 权限级的传播会**过度污染**；没有可信的解密级（declassification）机制。
- 只有 6 页，没有用真实 agent 工作负载评测，也没有用户研究。物理机上的开销偏高。

## 与 X-AgentOS 的关系

- **这是最直接的对手。** 它说明“在 exec 前绑定”“随派生单调收窄”“按对象而不是按 PID 判定”在 Linux 上用 BPF LSM 就能做到，正好削弱 X-AgentOS“必须新增一个内核对象”的论点。
- **X-AgentOS 有、它没有的**：外部撤销；按内容哈希放行 exec；子树级的资源额度；namespace bundle；统一的身份对象（initiator、agent、父链）；事务。
- **它有、X-AgentOS 没有的**：经文件和 IPC 的信息流传播（X-AgentOS 只管访问控制，不追踪数据流向）。
- **建议**：论文里要正面对比，用“它的模型是位图 + 外挂状态，X-AgentOS 是单一对象 + 构造期绑定”这条线来区分；另外可以考虑借鉴它的 `no_egress` 传播。
