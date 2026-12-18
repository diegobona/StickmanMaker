# 通用动作与布景验收

2026-12-18 在本机完成。建议先看 [六组同声对照，约 41 秒](compare.mp4)。左边是上一轮的语义分镜版本，右边是本轮版本。两侧的脚本、分镜、逐词时间和字幕一致，原始旁白与解码后的混音采样相同。对照片只保留一条音轨，片段间有很短的音量渐变。剪辑点只用于展示对照。

## 样片

| 完整 30 秒视频 | 检查重点 | 逐镜检查 | 本地处理 |
| --- | --- | --- | ---: |
| [水果和钥匙](kitchen/film.mp4) | 伸手、提起、放下、保留相邻物件，从桌下捡起 | [截图](kitchen/shots.jpg) | 18.50 秒 |
| [早晨的手机](phone/film.mp4) | 床边坐姿、夜晚、厨房、开窗与冲泡 | [截图](phone/shots.jpg) | 17.65 秒 |
| [寻找充电器](desk/film.mp4) | 俯身、拉抽屉、遮挡和接线 | [截图](desk/shots.jpg) | 21.90 秒 |
| [播种发芽](garden/film.mp4) | 浇水、移动花盆和物件状态 | [截图](garden/shots.jpg) | 18.40 秒 |
| [骑行](bike/film.mp4) | 踏板、转向、地面与不同速度的远近景 | [截图](bike/shots.jpg) | 17.76 秒 |
| [舞台演奏](stage/film.mp4) | 握琴、拨弦、吸气、观众与前景帷幕 | [截图](stage/shots.jpg) | 18.60 秒 |
| [新增图书馆与咖啡馆](library/film.mp4) | 本地分镜，书、手机和杯子的多次交互 | [截图](library/shots.jpg) | 20.00 秒 |

各目录保存 input.json、timeline.json、captions.srt、motion.json 和 report.json。表内为每条最终导出时从已有旁白开始的处理用时，含混音、动画、视频编码和解码质检，排除 TTS、排队、下载和启动时间。机器同时运行其他测试，耗时只反映此次本机表现。

## 工程检查

- [场景选择与质量记录](../../web/renderer/story/direction.cjs)使用地点、动作类型、昼夜和上一镜状态，按空间记住道具。每个桌面同时展示最多两件主要道具。摄像机随动作改变景别。没有按样例名、视频 ID 或文件哈希选择画面的逻辑。
- [布景](../../web/renderer/story/sets.cjs)、[人物](../../web/renderer/story/acting.cjs)、[物件](../../web/renderer/story/props.cjs)和[舞台调度](../../web/renderer/story/paint.cjs)分开维护。动作跟随真实旁白起点，接触时从握点反算关节，运动结束后松手。绘图全部在离线容器内完成。
- [核验脚本](verify.py)与[结果](verify.log)覆盖 82 镜、6,300 帧和 9 个拍摄地点。另用梨、橘子、杯子、笔记本、相机、雨伞、滑板、摩托车和滑板车做替换测试，未计入七条成片统计。原六条保留上一轮已授权的文本结果。新文案使用本地 Kokoro 与离线分镜。未新增付费请求。
- [旧分镜回归](legacy.log)和[故障恢复](recovery.log)通过。本地网页队列重放[水果](queue/kitchen/check.json)、[图书馆](queue/library/check.json)和[种植](queue/garden/check.json)，导出文件的 SHA-256 与本地直接生成一致。
- 记录的 5,140 次手部采样和 10,192 次脚底或踏板采样来自已绑定坐标的时段，同一帧可有多个采样。程序只检查已标注的握点、支撑点、主体道具高度与位移、连续机位，并不分析画面中的每个像素。道具尺寸、表演力度或前景遮挡是否自然仍需观看。现有测试以单主角为主，未做独立盲测。暂未使用生成图片。
- 复验时从项目根目录运行下面的命令，保留已有的语音和测试材料。开发镜像需要先准备本地语音基础镜像，详见[本机说明](../../LOCAL.md)。

```powershell
node web/scripts/sync-renderer.mjs
docker build --tag stickman-studio:motion --file web/renderer/Dockerfile.dev web/renderer
docker run --rm --network none --mount "type=bind,source=$PWD\verification,target=/tests,readonly" stickman-studio:motion python /tests/motion/verify.py
```
