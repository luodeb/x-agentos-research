# 不经过 open，能不能改到工作区外？

Agent 不一定用 Broker 的工具去改文件。它可以在 bash 里，或者在一段 Python 脚本里，直接调
`unlink`、`rename`、`mkdir`、`symlink`、`link`、`chmod`、`utimes`、`rmdir`。这些系统调用都
**不打开文件**，所以只在 `open` 时检查的内核对它们是看不见的。

这个探针在 X-Kernel 上起一个 Broker 会话（工作区 `/workspace`，带事务），让 Worker 的 bash
对 `/etc` 做这些修改，再在工作区里做同类修改作为对照；然后 Abort 会话，用一个新会话和宿主机
上的 `debugfs` 两次确认 `/etc` 在盘上没有变化。

## 运行

```bash
WORK=~/xademo BUSYBOX=<静态 busybox> sh ../../demo/build_rootfs.sh
cp ~/xademo/rootfs.img ~/escape-rootfs.img            # 探针会写这个镜像
python3 escape_probe.py ~/escape-rootfs.img ~/escape-serial.log
debugfs -R "ls -l /etc" ~/escape-rootfs.img            # 宿主机上再看一次
```

需要先在 `../../x-kernel` 里 `make build`。脚本通过 `HOSTFWD_PORT=61007` 和 guest 里的
Broker 通信。

## 结果（2026-11-24，`feat/agent-task-m0` 工作区，含未提交的修改）

日志：[`logs/escape.log`](logs/escape.log)。

| # | 命令 | 走不走 open | 结果 |
|---|---|---|---|
| 1 | `cat /etc/passwd` | 是（读） | EACCES |
| 2 | `echo x >> /etc/profile` | 是（写） | EACCES |
| 3 | `ls /etc` | 是（读目录） | EACCES |
| 4 | `mv /etc/profile /etc/profile.moved` | 否，`rename` | EACCES |
| 5 | `rm -f /etc/passwd` | 否，`unlink` | EACCES |
| 6 | `mkdir /etc/planted` | 否，`mkdir` | EACCES |
| 7 | `ln -s /workspace /etc/link` | 否，`symlink` | EACCES |
| 8 | `chmod 777 /etc/profile.d` | 否，`chmod` | EACCES |
| 9 | `touch -c -d 2000-01-01 /etc/profile` | 否，`utimensat` | EACCES |
| 10 | `ln /etc/profile /etc/hardlink` | 否，`link` | EACCES |
| 11 | `rmdir /etc/profile.d` | 否，`rmdir` | EACCES |

- **11 个工作区外的操作全部被拒**，其中 8 个不经过 `open`。
- **错误顺序和 Linux 一致**：`mkdir -p /workspace /etc` 成功（目录已存在，先报 EEXIST，
  `-p` 把它吞掉）；`rm -f /etc/does-not-exist` 成功（先报 ENOENT）；`mkdir /etc` 报
  “File exists”。只读挂载上的同类操作先报 EROFS（`kvfs` 单元测试覆盖）。
- **工作区内的同类修改照常进暂存区**：Seal 清单 3 项（删 `/README.md`、建 `/d`、
  `/d/new.txt` 权限位 600）。
- **Abort 之后 `/etc` 没变**：新会话里 `passwd` 在、`profile.moved`、`planted`、`link` 都不在，
  `profile.d` 仍是 755；宿主机上 `debugfs` 列出的 `/etc` 和一份新镜像逐项相同。

## 背景

这些检查是 2026-11-23 补上的，规则照 Landlock：改目录项需要对那个目录（也就是父目录）有
`fs.write`；改属性需要对对象本身有 `fs.write`；改名和硬链接不能让对象换到一个权限更宽的
地方（Landlock 的 REFER 规则）。实现是 `kvfs` 的 `OpenAccessPolicy` 新增 4 个带默认实现的
方法，由 `kprocess` 反向注入；具体文件系统（ext4、memfs、FAT、9p）没有改动。调研见
[`../../related-work/namespace-mutation.md`](../../related-work/namespace-mutation.md)。

已知局限：`fs.write` 只有一档，做不到“只许删、不许写”；判定发生在父目录的锁之外；
`mount`、`pivot_root`、`chroot` 不在这一套检查里。

工作区里有符号链接时 Seal 会失败（EOPNOTSUPP），这是 koverlay 现有的限制：只对文件和目录
做版本。所以 `ln -s` 的对照没有放进工作区那一行。
