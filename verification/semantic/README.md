# 画面与文案一致性验证

2026-12-18 在本机完成。六条英文短片共 68 镜、394 个英文词。每条为 30 秒、1080 × 1920、30 fps，包含逐词高亮英文字幕、独立 SRT、Kokoro Heart 英文配音、程序化配乐和音效。六条均使用同一份动作组件、角色骨架和分镜编译器。没有向生图或视频模型发送请求。

## 建议先看两条同声对照

左边是原版，右边是新版。两条对照都复用了各自原始旁白与逐词时间，只播放一条混音。

- [自行车平衡对照](bike/compare.mp4)　[新版竖屏](bike/film.mp4)　[逐镜截图](bike/shots.jpg)。原版出现灯泡、山峰和暂停符号。新版 10 镜都保留车辆，区分静止、侧倾、失衡、转向和恢复。前视小图示意支点相对位置，属于示意动画，未做动力学仿真。
- [早晨手机对照](phone/compare.mp4)　[新版竖屏](phone/film.mp4)　[逐镜截图](phone/shots.jpg)。看放下手机、早晨起身、开窗、制作咖啡、查看消息的顺序。厨房与卧室沿用同一套室内布局，细节仍可加强。

## 生成记录

| 题材与成片 | 分镜输入 / 缓存命中 / 输出 tokens | 请求用时 | 估算文本费 | 有配音后本地处理 | 镜头 | 观察重点 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| [自行车](bike/film.mp4) | 1034 / 0 / 468 | 1.512 秒 | ¥0.00291 | 15.99 秒 | 10 | 部件归属与指向 |
| [手机](phone/film.mp4) | 1028 / 512 / 454 | 1.432 秒 | ¥0.00234 | 15.32 秒 | 10 | 物品放置与时间变化 |
| [种子发芽](garden/film.mp4) | 1022 / 512 / 501 | 1.539 秒 | ¥0.00252 | 15.68 秒 | 11 | [空盆、浇水、出芽](garden/shots.jpg) |
| [上台弹吉他](stage/film.mp4) | 1020 / 512 / 509 | 1.277 秒 | ¥0.00255 | 14.73 秒 | 11 | [怯场停奏、呼吸和弹奏](stage/shots.jpg) |
| [水果和找钥匙](kitchen/film.mp4) | 1027 / 512 / 587 | 1.624 秒 | ¥0.00287 | 16.78 秒 | 14 | [两个物件、否定和桌下搜索](kitchen/shots.jpg) |
| [找充电器](desk/film.mp4) | 1023 / 512 / 569 | 3.228 秒 | ¥0.00280 | 16.62 秒 | 12 | [未找到、插线和电量变化](desk/shots.jpg) |

[DeepSeek 官方价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)按当时的北京时间空闲时段计算。缓存命中输入、未命中输入和输出每百万 tokens 分别为 0.02、1、4 元。6 次总计输入 6,154，其中命中 2,560，输出 3,088，估算合计 0.0159972 元。金额基于服务端返回的用量，未查看账户账单。仅包括文本分镜，不含机器、配音服务、存储与传输。表中本地时间取最终渲染报告的 elapsedSeconds.qc，计入编排、混音、编码和解码质检，排除排队、配音、请求与上传。四条新配音单独批量合成，未逐条记录合成用时。

## 实现、验证及限制

[请求记录](requests/)仅保存文案哈希、模型、用量、耗时及通过校验的分镜。模型提供动作、提示词序号、物件、引用、方向、表情等数据，单主角绑定在本地完成。原始 67 个分镜经句界校正成为 68 镜。生成代码不读取样例名称或题材编号。新增动作或道具通过共享的[词表](../../web/renderer/story/catalog.json)、[编译器](../../web/renderer/story/planner.py)和[绘制组件](../../web/renderer/story/paint.cjs)生效。[图形来源与授权](../../web/renderer/story/NOTICE.txt)见同目录。

- [离线接口校验](director.log)覆盖 6 个文案哈希、42 个无效字段变体、无效 JSON、错误地址、限流和关闭开关。 [故障注入](recovery.log)用模拟模型和容器检查中断恢复、重复投递和结算次数。
- [时间轴回归](regression.log)覆盖原旁白中零本书和提前深呼吸的问题、同义表达、不同载具与其他物件、缺失提示、角色和非法时间轴。所有成片均核对逐词覆盖、时间连续性、900 帧解码、音轨与 SHA-256。
- 本地网页队列用保存的分镜和配音重放[手机](queue/phone/check.json)及[自行车](queue/bike/check.json)，验证本地 Worker、D1、队列、容器、下载和账户隔离。付费开关保持关闭。网站新输入默认走离线分镜，不能据此假设会与 DeepSeek 的结果完全相同。
- 这六条是开发样例，曾用于发现问题和迭代共享组件。没有独立盲测。自动检查不能证明每个像素符合文案。动作简化、重复布景、手离道具几像素或镜头间位置跳变仍可能出现。未知道具或识别到的近似动作会报告复看提示。复杂多人互动和任意新动作尚未验收。

## 离线复现

从项目根目录用 PowerShell 运行。前提是本机已按 [本地说明](../../LOCAL.md) 准备好语音镜像。以下操作使用已保存的分镜和配音。

```powershell
node web/scripts/sync-renderer.mjs
docker build --tag stickman-studio:next --file web/renderer/Dockerfile.dev web/renderer
docker run --rm --network none --mount "type=bind,source=$PWD\verification,target=/tests" stickman-studio:next python /tests/semantic/regression.py
Set-Location web
node scripts/check-director.mjs
node --experimental-transform-types scripts/check-recovery.mjs
```
