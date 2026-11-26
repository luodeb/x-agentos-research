# X-AgentOS

> 为 AI Agent 重新设计操作系统的执行模型:当 Agent Task 成为系统的一等执行单元,
> 身份、能力、资源与事务能否形成统一的内核模型?

本仓库是**文档与实验**,内核实现位于 X-Kernel 的独立分支(见下)。

## 索引

| 内容 | 位置 |
|---|---|
| **现状记录**(实现了什么、怎么做的、还差什么) | [`x-agentos-status.md`](x-agentos-status.md) |
| 愿景与演讲主线(Identity / Transaction / Compositor) | [`x-agentos-rust-meetup.md`](x-agentos-rust-meetup.md) |
| 20 分钟逐页讲稿与三幕演示手册 | [`x-agentos-rust-meetup-speech-guide.md`](x-agentos-rust-meetup-speech-guide.md) |
| 设计与论证(1400 行,含实测数据) | `x-kernel/docs/agent-task-architecture.md`(在下面的内核分支里) |
| Pi SDK → Agent Broker 工具网关 | [`xagent-pi/`](xagent-pi/) |
| 对照组实验:Linux 用户态强制的实测上限 | [`experiments/linux-enforcement-baseline/`](experiments/linux-enforcement-baseline/) |
| 撤销完整性实验:撤销后还剩什么权限(X-Kernel vs Landlock) | [`experiments/revocation-residual/`](experiments/revocation-residual/) |
| 放行之后:后台外传、脱离进程组、委托链、撤销延迟、guardscope 15 条路径(三种做法对照) | [`experiments/after-approval/`](experiments/after-approval/) |
| 逃逸探针:不经过 open 能不能改到工作区外 | [`experiments/namespace-escape/`](experiments/namespace-escape/) |
| 默认拒绝:没人挂钩的系统调用、作用于别的进程,受限任务能不能用 | [`experiments/default-deny/`](experiments/default-deny/) |
| 回归:上面三组 + 审批层,一条命令,和各自 README 不一致就非零退出 | [`experiments/regress.sh`](experiments/regress.sh) |
| 演示视频方案(Pi 五幕:身份、撤销、事务、人工控制、误删撤回) | [`demo/demo-plan.md`](demo/demo-plan.md) |
| 工程汇报 PPT:2.0 按设计稿从零生成(`ppt/x-agentos-report-v2.0.pptx`,脚本 `ppt/build_deck_v2.0.js`,正文 23 页 + 附录 15 页);2.1 是同一内容的图标版,文字更少(`ppt/x-agentos-report-v2.1.pptx`,脚本 `ppt/build_deck_v2.1.js`);v1 成品 `ppt/x-agentos-report.pptx` 原样保留 | [`x-agentos-ppt-design-v2.md`](x-agentos-ppt-design-v2.md)、[`x-agentos-ppt-design.md`](x-agentos-ppt-design.md) |

## 内核实现

X-Kernel 是上游仓库的独立工程(约 70 万行),以 **submodule** 引入,固定在
`feat/agent-task-m0` 分支的某个提交上:

```bash
git clone --recurse-submodules git@gitee.com:luodeb/x-agentos-research.git
# 已经 clone 过的:
git submodule update --init --recursive
```

单独取内核:

```bash
git clone -b feat/agent-task-m0 https://gitee.com/luodeb/x-kernel.git
```

- 分支:`feat/agent-task-m0`,单个提交,46 个文件、8594 行新增
- 基线:`6335cbe71`(比上游 `origin/main` 落后 31 个提交;若要走 upstream PR,先 rebase)
- 提交前会跑仓库自带的 hygiene + clippy 检查

### 它做了什么

内核里新增一个 **Agent Task 对象**,并在 **8 个执行点**上强制:

| 执行点 | 判据 | 失败 |
|---|---|---|
| `derive` | 收窄代数,限额钳制到父任务 | `EACCES` |
| `fork` | 子树存活进程数对祖先链 | `EAGAIN` |
| `exec` | 已打开镜像的 `sha256` | `EACCES` |
| `open` | 解析出的 inode 对锚点;`O_CREAT` 在创建前查父目录和名字 | `EACCES` |
| `connect` | 字面对端地址 | `EACCES` |
| `setns` | 创建时 namespace bundle 的成员 | `EACCES` |
| `mmap` | 子树已映射字节对祖先链 | `ENOMEM` |
| 全部(内存额度除外) | 祖先链上有任务已撤销,先于任何授权 | `EACCES` |

私有 ABI:一个系统调用 `agent_ctl(cmd, attr, size)`(244,形同 `bpf(2)`),12 个命令。任务管理 `create / enter / status / image_id / fork / self / audit / revoke / end`,事务管理 `txn_create / txn_ctl / txn_read`。245–259 空出,新功能只加命令。

### 三条关键判据

1. **按对象,不按名字。** 授权绑到 `(superblock, inode)` 和内容哈希,不绑路径字符串——
   改名不会移动权限,名字永远不代表权限。
2. **用量推导,不计数。** `usage()` 每次从活进程集合算,而不是维护一个必须处处归还的计数器。
3. **只能收窄。** 派生是这条规则的唯一表达;插入、绑定、撤销与结束都围绕它。

## 对照组实验

`experiments/linux-enforcement-baseline/` 用一个**尽力而为**的 seccomp-notify supervisor
测 Linux 用户态强制的上限,而不是立一个稻草人:

| 用例 | seccomp-notify supervisor | Landlock(内核 6.8,ABI 4) |
|---|---|---|
| A `openat2` | 逃逸,42 条通知里提到该文件的记录 **0** | 拦住(EACCES) |
| B TOCTOU | 20000 次尝试,**46% / 48%** 逃逸 | 0 逃逸(四轮共 26 万次) |
| C 孤儿进程 | `deny` 误杀;`allow` 读到 `OUTSIDE-SECRET` | 拦住,孙进程仍在 domain 内 |

**修订(2026-11-22):** 三条失败是 seccomp-notify 这一接口的性质,换成 Landlock 全部拦住。
所以"按对象裁决""派生只收窄"不再是相对 Linux 的差异点;剩下的差异是撤销、额度、按哈希 exec、
按地址联网这些分散在不同机制里、没有一个可整体派生和收回的任务对象。详见实验 README 的"还剩什么"一节。

## 状态

**Identity 主线已完整;Transaction 已有用户态 MVP、内核状态机和 memfs 暂存后端,但 copy-up 与原子持久提交尚未完成。** 详见 [`x-agentos-status.md`](x-agentos-status.md)
第 8 节的偏离清单——那里也列了没做到的部分(cgroup 后端休眠、内存无控制器、并发创建竞争未关)。