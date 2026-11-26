# 审批层：Pi 插件判断，内核按它给的清单执行

问题：审批层（auto 模式这一类）只看得到命令的样子。能不能让它不只决定“放不放行”，还决定“这一次能碰什么”，
并且由内核执行？命令返回后，它留在后台的东西能不能只收回这一次，而不动整个会话？

## 装置

| 部分 | 位置 | 做什么 |
|---|---|---|
| 审批插件 | `xagent-pi/extensions/x-agentos-approval.mjs` | Pi 的 `tool_call` 事件里判断并给清单；`tool_result` 事件里收回后台命令的这一次调用 |
| 控制入口 | `xagent-pi ctl` | 插件经 `pi.exec` 调它，转成 Broker 的 `session.grant` / `call.revoke` |
| Broker | `x-kernel/uapps/agent-broker`（协议 3） | 带清单的调用在会话任务派生出的“这次调用的任务”里执行 |
| 模型 | `xagent-pi --approval-demo` 的脚本化模型 | 本地 OpenAI 兼容端点按固定脚本返回工具调用，走 Pi 真实的 agent loop；不是模型的判断 |

## 运行

```bash
WORK=/tmp/appr BUSYBOX=/path/to/static/busybox sh run_xkernel.sh
```

日志写到 `logs/approval-demo.log`。`--approval-demo` 每一步都核对效果，任何一条不符就以非零退出。

## 结果（2026-11-26，X-Kernel 拆出 `kagent` 之后的工作区，QEMU + KVM）

| 调用 | 插件的决定 | 内核里发生的事 |
|---|---|---|
| `ls` | 只给读工作区 | 列出 `Cargo.toml README.md src` |
| 写 `tidy.sh` | 只给写这一个文件 | 写入 21 字节 |
| `sh tidy.sh`（脚本里写 `tidy.log`） | 看起来只读，只给读 | `can't create tidy.log: Permission denied`；之后核对 `tidy.log` 不存在 |
| `date >> sync.log; setsid sh -c '…每秒追加 sync.log…' & sleep 1` | 给写工作区；返回后收回这一次调用 | 调用期间写下的行在；收回后 3 秒 `sync.log` 停在 2 行；审计里这次调用的任务 12 次被拒（`open … deny` 重新打开 `sync.log`，`use … deny` 用已打开的 `sync.out`） |
| `read /etc/passwd` | 工作区外，拒绝 | 没到 Broker：Broker 的调用表里没有这一条 |

核对都在同一个会话里完成，会话任务一直可用：收回的只是那一次调用的任务。

同一条后台命令，不经插件直接在会话里跑作对照（手动探测，2026-11-26）：3 秒内 `sync.log` 从 6 行涨到 9 行；
经插件授权、返回后收回的那一份停在 5 行，审计里是 `open` 和 `use` 被拒。

## 联调中修的问题

- **内核（`kagent`）：** 在暂存工作区里运行的进程派生任务时，`fs.*` 条目绑定到了暂存副本的对象；
  而带事务的任务做检查时，先把对象换算回真实工作区（`Transaction::logical_path`），两边永远对不上，
  派生出的任务什么都访问不了。绑定时同样先换算（`resolve_anchor`）。
- **Broker：** 会话和每次调用的任务都加了 `fs.read` / `fs.write /dev/null`：shell 给后台命令的标准输入
  打开 `/dev/null`，之前这一步被拒。
- **演示命令：** bash 工具在命令返回时会杀掉整个进程组。后台任务要在命令返回前已经 `setsid`
  脱离进程组，否则会和进程组一起被杀，什么也证明不了；所以命令末尾 `sleep 1`。

## 没测什么

- 真实模型的判断：这里是脚本化模型，测的是插件和内核，不是模型；
- 联网：Broker 还没接网络，会话要求联网直接拒绝；
- 插件策略的完备性：策略是演示用的几条规则，`node --test extensions/` 只验证这几条。
