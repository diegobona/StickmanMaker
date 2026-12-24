# IP38 · 动画制作服务本地容器验收

2026-12-24，方案 A 第一步。基于本机已验证的 Ubuntu 24.04 x86_64、Python 3.12、google-antigravity 0.1.24、Node 24.14.0、TypeScript 5.9.3、Canvas、FFmpeg 7.0.2 和本地语音模型构建 OCI 镜像。复用原版 local.py、SDK、工作室隔离脚本和导出校验。未改动线上 Worker、账户、账本、Helium 创作逻辑、预算或本地启动器。

## 验收结果

最终镜像位于本机 WSL 的 `/root/stickman-oci.KgNfjgJB`，清单 SHA-256 为 `9766ef8df26ce54f779f78ae604cceaf1dc9a9f31efa5ebb7904f90cff3d9f7e`。未压缩镜像层为 1,767,997,440 字节。测试日志仅保存在本地 `.tools/ip38/`。

SDK 12 项、网站对接 64 项、制作服务 169 项，共 245 项全部通过。首次回归发现缺失 TypeScript 导致脚本分析回退，已补入项目本身使用的 5.9.3，完整重测通过。

| 60 秒回放 | 绑定原图 | 成片规格 | 重编码耗时 | 容器峰值内存 | MP4 与复核拼图 SHA-256 对比 |
|---|---:|---|---:|---:|---|
| a439db20 | 2 | 1080×1920，30 fps | 83.98 秒 | 1,965 MiB | 两者均一致 |
| b9b4b607 | 0 | 1080×1920，24 fps | 69.88 秒 | 1,870 MiB | 两者均一致 |

两条回放在不同容器中并行执行。按各自原始帧率重新编码，H.264 视频与 44.1 kHz AAC 音频均为 60 秒，全片解码与冻结检查通过。首条样本两张角色原图在工作区、初始请求和带成片拼图的复核请求中均保持原字节。第二条覆盖无绑定原图场景。回放复用已制作的脚本和混音，另测了语音合成。耗时只统计执行导出命令，未计入实时创作和模型等待。结果验证了这两条历史样本的渲染一致性，新稿创作质量仍需实际验收。

## 本地复验

从项目根目录在本机 WSL2 的 Ubuntu 中执行。构建脚本使用 /root/.local/share/stickman-local-5194 下已安装的依赖和 web/node_modules/typescript。构建和测试都不需要访问网络。没有独立 runc 时，指定本机已安装的 Docker Desktop ISO，只读挂载以运行随附的 runc。

```bash
set -eu
export DOCKER_DESKTOP_ISO=/mnt/c/Users/zhouw/AppData/Local/Programs/DockerDesktop/resources/docker-desktop.iso
build=$(unshare -n -- bash web/animation/container/build.sh)
echo "$build"
image=${build%% *}
unshare -n -- bash verification/ip38/run.sh "$image" probe
unshare -n -- bash verification/ip38/run.sh "$image" tests
unshare -n -- bash verification/ip38/run.sh "$image" replay a439db20
unshare -n -- bash verification/ip38/run.sh "$image" replay b9b4b607
```

也可将最后四条合并为 `unshare -n -- bash verification/ip38/run.sh "$image" all a439db20 b9b4b607`。回放参数为本机已完成的第七版任务唯一短 ID。程序核对已登记的导出入口和输入版本，只向临时容器复制剧本、参考图、制作文件与校验基线，不带入旧 movie.mp4。执行时使用原有工作室隔离环境。旧任务不会被重试或写入。若项目有未固定的随机源，逐字节比较可能失败，需单独查明。

## 隔离和运行条件

- 镜像以 OCI Image Layout 形式保存在 WSL 的 /root/stickman-oci.*，权限受限，不进仓库。测试器校验配置、清单和镜像层 SHA-256，只用于自己刚构建的可信镜像。
- 使用 runc 1.3.6 和 cgroup v2，CPU 配额为 2 核，内存上限 8 GiB。容器根文件系统只读，工作区使用临时文件系统。独立用户、进程、挂载和网络命名空间。容器内仅启用回环，未开放主机端口，未启动 Docker Desktop。
- 服务端只读挂载一次性模拟配置。启动真实 local.py，校验签名请求、空任务列表、未签名请求拒绝、编剧与制作付费入口拒绝。工具执行 UID 为 65534，无有效特权，不可访问服务配置、检查程序及其他任务。验证字体、Canvas、编码器、54 个音色条目和一次中文语音合成（24 kHz，32,576 个采样点）。
- 现有 Windows 中文字体以只读文件挂载，未打入镜像。镜像不包含本机 .dev.vars、历史任务、成片、账户或支付配置。模拟模型及账单仅在隔离网络内运行，日志中的模拟金额不代表真实支出。

## 云端待验收

本机具备嵌套 unshare、挂载和 chroot 条件，Cloudflare 运行时仍需实测。云端需解决字体授权及视觉等效性、私有服务鉴权、跨实例存储和中断恢复，实测冷启动、并发和费用。不得为适配云端关闭隔离或降级画质。此阶段未上传镜像、未开通付费套餐、未调用真实生成接口。
