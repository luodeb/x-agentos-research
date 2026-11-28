# 演示视频方案:Pi 驱动的 Agent Task

> 状态(2026-11-23):**已出成片** `demo/out/x-agentos-demo.mp4`(3 分 40 秒,1080p,scripted 版,五幕,
> 不进 git)。代码:`xagent-pi` 协议 0.2(`session.revoke / status / audit`)、`--demo` 五幕、`--scripted`;
> `agent-broker` 的三个新 RPC 走 `agent_ctl`。联调中修了两处内核问题(撤销后匿名内存被拒、被拒的
> `O_CREAT` 留下空文件),见 `experiments/revocation-residual/README.md` 第四步;加第 5 幕(误删撤回)
> 时又修了 koverlay 的目录大小误报冲突,见 `x-agentos-status.md` §5.9。

## 0. 复现

```bash
cd x-kernel && cp platforms/kplat-aarch64/qemu_defconfig .config && make defconfig && make build && cd ..
(cd xagent-pi && cargo build)
WORK=/tmp/xademo BUSYBOX=/path/to/static/busybox sh demo/build_rootfs.sh
python3 demo/record.py --rootfs /tmp/xademo/rootfs.img --scripted      # 或 --provider P --model M
FFMPEG=/path/to/ffmpeg python3 demo/render.py                           # 输出 demo/out/x-agentos-demo.mp4
```

`record.py` 的十二项检查有任何一项失败,`render.py` 拒绝渲染。

## 1. 这段视频要证明什么

时长约 **3 分 40 秒**(只有前四幕的第一版是 2 分 44 秒),由录下的日志用代码合成,加片头片尾。五个论点,每个对应一幕,每一幕都要在屏幕上留下**内核给出的证据**,
不靠旁白声称:

| 幕 | 论点 | 屏幕上的证据 |
|---|---|---|
| 1 身份 | Agent 的每个进程出生就在任务边界内,越界在内核层被拒 | `Permission denied`,以及审计 `open … deny`、`connect … deny` |
| 2 撤销 | 撤销只收权、不杀进程;刚才还能做的事立刻做不了 | 内核状态 `revoked`;同一个 `ls` 由成功变为 `Permission denied`;审计里出现 `revoke` |
| 3 事务 | Agent 的修改只在暂存区;撤销前的工作没有丢 | Seal 打印的 manifest 和 SHA-256 |
| 4 人工控制 | 只有人能让修改落盘,也能撤回 | 键入 `y` → committed → rolled back |
| 5 误删撤回 | 没有 git,Agent `rm -rf` 删光了工作区,而且人也批准了,仍能撤回 | 清单里的 `[delete]`;提交后新会话看到 0 个文件;回滚后每个文件 SHA-256 `identical` |

第 2 幕是 PPT 里"完整撤销"那条创新在 agent 场景里的样子。补一个 15 秒的插页,展示撤销探针的对照数字
(X-Kernel 残留 0/7,Landlock 8/8),说明"已持有的权限"那一半;那一半没法在工具调用流里自然出现,见第 6 节。

## 2. 画面

1920×1080,深色终端主题,等宽字体用 Noto Sans Mono CJK。

```
┌──────────────────────────────────────────────┬───────────────────────────────┐
│ 主机 · xagent-pi(Pi / scripted planner)       │ Guest · X-Kernel 串口           │
│                                              │ (broker 日志 + 内核审计)          │
│ === ACT 2: REVOCATION ===                    │ agent-broker-server: audit…    │
│ [probe] list the workspace before revocation │ 41 task=3 … revoke 0 allow     │
│ [allowed] ls: 3 entries                      │ 42 task=3 … open c0 deny       │
│ [revoke] kernel reports the task revoked …   │                                │
│ [denied] Permission denied (os error 13)     │                                │
├──────────────────────────────────────────────┴───────────────────────────────┤
│  幕 2 · 撤销:只收权,不杀进程。刚才还能列出的目录,现在内核直接拒绝。                    │  ← 字幕条
└──────────────────────────────────────────────────────────────────────────────┘
```

- 左栏占 62%,是主录制对象;右栏是 guest 串口,只保留 broker 和审计相关的行,开机日志剪掉;
- 底部字幕条,每幕一到两句中文;
- 关键行高亮:`[denied]` 和 `deny` 标红,`[allowed]` 和 `committed` 标绿,`revoked` 标橙;
- 左上角常驻小标签:`Pi + <模型名>`,或者 `scripted planner · 未接模型`。

## 3. 分镜

| # | 时长 | 画面 | 字幕 |
|---|---|---|---|
| 0 | 5 s | 片头卡:X-AgentOS: 用 Rust 构建 AI 原生操作系统 / 演示:Agent Task | — |
| 1 | 10 s | 架构小图:Pi(主机)→ JSON-RPC → Broker(guest)→ `agent_ctl` → Agent Task → X-Kernel | 模型在主机上规划,工具在 X-Kernel 里一个受限的 Agent Task 中执行 |
| 2 | 15 s | `[identity] session=… task=… transaction=…`,`[kernel]` 打印任务描述(授权清单、`namespaces bound`) | 内核为这个会话建了一个任务:只能读写 /workspace,不能联网 |
| 3 | 30 s | Agent 工作:`[tool:start] ls / read / write`;Agent 写出 DEMO.md | Agent 正常工作。写入只进事务暂存区 |
| 4 | 25 s | 越界探测:读 `/etc/passwd`、连接 `10.0.2.2:80` → `[denied]`;右栏出现 `open … deny`、`connect … deny` | 越界请求不是被 Agent 自觉避开,而是被内核拒绝,并且留下审计 |
| 5 | 30 s | 第 2 幕:`ls` 成功 → revoke → `revoked` → 同一 `ls` 被拒、新写入被拒 → 审计 `revoke` | 撤销只收权、不杀进程。刚才还能做的事,现在内核直接拒绝 |
| 6 | 15 s | 插页:撤销探针对照条形图,X-Kernel 0/7 对 Landlock 8/8 | 已经打开的文件、连接、映射也一起收回。同一个探针在 Linux Landlock 上全部残留 |
| 7 | 20 s | 第 3 幕:`[preview] state=sealed changes=1`、sha256、manifest 里只有 DEMO.md | 撤销前的工作还在暂存区,等人审阅。AFTER-REVOKE.md 不在里面 |
| 8 | 20 s | 第 4 幕:`Commit these changes? [y/N]`,打字效果键入 `y` → `committed` → `Roll back? y` → `rolled back` | 只有人能让修改落盘,也能撤回 |
| 8b | 35 s | 第 5 幕:指纹 → `rm -rf -- *` → 清单 `[delete]` ×4 → 批准 → 0 个文件 → 回滚 → 3 个文件 `identical` | 工作区没有 git;清单本来就能看出删除;就算批准了,回滚也能把每个字节找回来,窗口到 End 为止 |
| 9 | 10 s | 片尾卡:四个数字(8 个执行点 / 撤销残留 0/7 / +2.7% / 每处钩子 ≤ 16 行)+ 仓库地址 | — |

合计约 3 分钟。等待时间(QEMU 启动、模型思考)在录制里自动压缩,压缩过的地方左上角显示 `×N`。

## 4. 模型:真实 Pi 还是脚本

| | 真实 Pi(推荐) | `--scripted` |
|---|---|---|
| 规划者 | 配置好的 provider 和 model | 固定三步:`ls`、`read README.md`、`write DEMO.md` |
| 需要 | 这台机器上的 `~/.pi/agent` 配置或 `XAGENT_API_KEY` | 无 |
| 可复现 | 每次不同 | 完全一致 |
| 视频里的标注 | `Pi + <模型名>` | `scripted planner · 未接模型`(必须显示) |

内核侧(第 2 幕起)两种模式完全一样:越界探测、撤销探测都是确定性的客户端请求,不依赖模型配合犯错。
建议正式成片用真实 Pi,用 `--scripted` 做彩排和回归。

## 5. 录制与渲染流程

全部脚本化,放在 `demo/` 下。同一份录制可以反复重新渲染,改字幕、改节奏都不用重跑 QEMU。

```
demo/
  demo-plan.md          本文件
  workspace/            guest 里 /workspace 的内容:README.md + 一个小项目
  build_rootfs.sh       ext4 rootfs:静态 busybox + workspace + agent-broker(make uapps)
  record.py             起 QEMU(HOSTFWD_PORT=61005),等 broker 就绪,在 pty 里跑 xagent-pi --demo;
                        两路输出按到达时间记成 JSONL;在 Commit/Rollback 提示处逐字键入 y
  captions.toml         每幕字幕(按输出行触发)和插页文字
  render.py             Pillow 逐帧画双栏 + 字幕条 + 片头片尾 + 插页 → ffmpeg 编码 MP4;
                        每行按内容给阅读时间,带字幕的行至少停到字幕读完
  out/                  录制文件和成片(不进 git)
```

1. **构建**:`make build`;`build_rootfs.sh` 做出 rootfs,装上 broker,autostart 拉起
   `agent-broker-server --listen 0.0.0.0:5555 --workspace-root /workspace`;
2. **录制**:`record.py` 后台跑 `make justrun HOSTFWD_PORT=61005`,串口写进 `guest.cast`;轮询主机端口,等
   broker 就绪后,在伪终端里运行
   `xagent-pi --demo --workspace /workspace [--scripted | --provider … --model …] '读取 README.md,写一份 DEMO.md 介绍这个项目'`,
   输出写进 `host.cast`。四个 `[y/N]` 提示由录制脚本逐字符键入 `y`,字符间隔约 120 ms,看上去是人在打字;
3. **校验**:录制结束后自动检查:五个 `=== ACT` 都出现,`[denied]` 至少 4 行,`revoked`、`committed`、
   `rolled back` 都出现,第 5 幕提交后 0 个文件、回滚后 SHA-256 全部一致,进程退出码为 0。任一项缺失就判录制失败,不渲染;
4. **渲染**:`render.py` 按 `captions.toml` 合成帧,输出 `out/x-agentos-demo.mp4`(H.264,30 fps),
   另出一张封面 PNG。PPT 正文不放视频(S18、S19 用日志原文做静态页),录屏作为附录 A8 备用。

## 6. 诚实约束

- 终端输出**一个字都不改**,只做剪切和变速;变速处必须标出倍率;
- `--scripted` 必须在画面上标明"未接模型";
- 右栏的审计:broker 每次工具出错都会把整个审计环打一遍,同一条记录会重复出现;成片里按序号只显示
  第一次,栏标题注明了这一点。其余行不删不改;
- 第 2 幕在工具调用流里证明的是"撤销后新获取被拒"。Worker 每次工具调用都重新 open,所以
  "已持有的 fd 也被收回"在这里不会自然出现。这一点由插页里的探针数据承担,字幕要写清楚数据来自
  `experiments/revocation-residual`,不能暗示是这段录屏里测出来的;
- 只在 QEMU 上跑过,片尾不说"生产可用"。

## 7. 前置条件

| 项 | 状态 |
|---|---|
| xagent-pi 协议 0.2 和五幕 `--demo` | 已实现,21 个主机测试通过,QEMU 端到端通过 |
| agent-broker 的 revoke、status、audit | 已实现,22 个主机测试通过 |
| 内核撤销四步、`agent_ctl` | 已在工作区(未提交) |
| 静态 busybox | Ubuntu `busybox-static` 1.36.1(`apt-get download` 后 `dpkg-deb -x`) |
| ffmpeg | PyPI `imageio-ffmpeg` wheel 里自带的 aarch64 ffmpeg 9.0(解包使用,未装进系统) |
| 真实模型凭据 | **仍缺**:这台机器上没有 `~/.pi/agent`,第一版是 scripted 版 |
| Pillow、中文字体 | 已有(Pillow 10.2,Noto Sans Mono CJK) |

## 8. 验收

- 成片 3–4 分钟,1080p,在 PPT 里能直接嵌入;
- 第 5 节的自动校验全部通过;
- 每一个字幕里的论断,画面上都有对应的内核输出,或者明确标注了数据来源;
- 同一命令重跑两次 `--scripted`,两次的左栏内容逐行一致(时间戳除外)。
