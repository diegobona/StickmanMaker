# IP26 · 2026-12-23 带图复核断连

上次任务 `975fa7a2` 在复核时发生 `SSLEOFError`，缺少请求编号。旧记录没有发送进度，无法确认断在哪一步，也没有证据表明是图片数量或大小触发。未重发旧任务，原有待核账单保持不变。

## 修复与边界

制作模型按块读取同一份 JSON，通过固定 Content-Length 发送。仍有未读取的正文时，临时网络错误允许按原有退避重连，受同一制作截止时间约束。重新连接沿用原始字节、轮次和预留金额，不重新执行工具。最后一块已读出就有可能已送达，此时不自动补发。预算、图片打包方式、角色原图、Helium 创作及导出逻辑均未改动。

## 断网结果

| 模拟情况 | 结果 |
|---|---|
| 原任务 12 张预览及 1 张成片拼图，上传一半断开 | 请求体 9,945,749 字节，13 张图摘要与历史记录一致。重连一次，完整提交一次，模拟账单一笔，复核标记生效 |
| 追加上次绑定的角色原图 | 782,155 字节原图完全一致，12 张预览仍为 864×1536，拼图仍为 720×960 |
| 网站复核途中断开 | 两张角色原图、预览、成片拼图均保留，原工具仅执行一次，账单无重复、无待核 |
| 最后一块已读取时断开 | 仅一次连接，保留首版和待核预留，未标记复核成功 |
| 临时故障持续、证书失败、HTTP 错误、超时 | 退避有界，证书和 HTTP 错误不重发，截止后不新建连接 |

所有测试均在隔离网络中运行。网站 63 项、SDK 12 项通过。制作服务 164 项中 163 项通过，单独启用预检后剩余 1 项也通过。共 239 项，另有两组历史素材模拟回放。服务商实际网络及新稿质量留待用户验收。

## 本机复验

从仓库根目录在 WSL 执行。历史回放需要保留两次本机任务。脚本只读原始图片与记录，历史文本使用等长占位，接收端和账单均为模拟。结果写入 `.tools/ip26/replay.json`。

```sh
bash verification/ip15/run.sh site
bash verification/ip15/run.sh
unshare --net -- bash -ec 'ip link set lo up; cd web/animation; ANIMATION_TEST_SANDBOX=1 python3 -B -m unittest discover; ANIMATION_TEST_PREFLIGHT=1 python3 -B -m unittest test_scene_guard'
unshare --net -- "$HOME/.local/share/stickman-local-5194/ip15/env/bin/python" -B verification/ip26/replay.py
```
