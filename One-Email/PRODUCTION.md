# One Email

[播放成片](../One-Email.mp4) · [下载英文字幕](../One-Email.en.srt)

成片时长 30 秒，1080 × 1920，30 fps，共 900 帧。画面已叠加逐词高亮的英文字幕，另附 31 条普通英文 SRT 字幕。播放时无需再载入 SRT。

## 镜头

| 起点（秒） | 画面 |
| --- | --- |
| 0.00 | 主角面对待写的邮件 |
| 2.08 | 把书按颜色排列 |
| 5.04 | 给仙人掌浇水，特写揭示塑料标签 |
| 8.10 | 三小时过去，光标仍在闪动 |
| 11.83 | 主角紧张起来 |
| 12.81 | 想象向老板提出加薪 |
| 14.72 | 想到先写一份糟糕的草稿 |
| 16.37 | 回到书桌打字 |
| 18.87 | 第一封草稿出现 |
| 21.02 | 捂脸 |
| 22.96 | 修改六次，点击发送 |
| 27.21 | 纸飞机飞向天空，主角庆祝 |

## 素材与制作

- `script.json` 为英文旁白稿。成片使用微软 Edge 的美式英语合成音色 `en-US-AndrewMultilingualNeural`。旁白在 `take/narration.wav`，词级时间记录在 `take/words.json`。早期试音保存在 `voice/`。
- `motion.mjs` 从 @vallahrich/stickman-mcp 0.5.2 采样 15 个动作，保存在 `joints.json`。授权说明见 [LICENSE](Stickman-MCP-LICENSE.txt) 和 [NOTICE](Stickman-MCP-NOTICE.txt)。
- `render.cjs` 使用 @napi-rs/canvas 绘制角色、表情、道具、镜头、转场和字幕。`picture.mp4` 是含字幕的无声画面。
- `sound.py` 合成原创配乐和音效。独立音乐、音效和合成混音分别为 `score.wav`、`foley.wav` 和 `mix.wav`。
- FFmpeg 将 H.264 画面与 48 kHz 立体声 AAC 合并。成片综合响度约为 −13.8 LUFS，真峰值约为 −1.5 dBTP。

## 复用说明

以上文件保留了本次样片所用的素材和中间结果。重新渲染需要本机的 Node.js、Canvas 依赖、字体目录、Python 音频依赖和 FFmpeg。重新设计动作时还需要 Stickman MCP。样片采用的合成语音服务尚未做面向付费 SaaS 的授权评估。
