# 30 秒英文火柴人短片 · 共用引擎实验

两个文件均为英文纯正文，不带分镜、表演指令、段落编号、生成选项或标签。文件名只用于指定输出位置。运行时用同一个入口读取文本。镜头选择、配音、配乐及渲染代码不接收片名。

- [锁定的引擎与资源摘要](locked.json)
- [语义检索与自动切分](engine/direct.py) · [通用场景描述](engine/catalog.tsv) · [渲染](engine/render.cjs) · [配乐](engine/audio.py)
- [所有镜头模板的测试图](review/atlas.jpg)

## 工作方式

1. 通过 edge-tts 合成一条连续英文旁白，取词级时间，自动调整语速以适配 30 秒，尾部留出收音时间。在线语音服务需要网络连接。仅用于试片，未验证该服务的付费 SaaS 授权。
2. 依据停顿、标点和镜头时长切分文案。用本地 [all-MiniLM-L6-v2 的量化 ONNX 版](https://huggingface.co/Xenova/all-MiniLM-L6-v2) 检索 29 个场景描述，再按关键词、重复次数和先前镜头调整排序。字幕独立分组。推断文案情绪并选择音乐进行。
3. 用固定的 Canvas 角色、动作和场景组件绘制 900 帧，配上由代码合成的音乐及音效。动作采样来自 Stickman MCP 0.5.2。字体、骨骼动作和相应声明在 engine/assets。bake.mjs 是开发阶段的离线导入工具，执行成片任务不需要它。
4. 验证视频流、音轨和引擎校验值。每条输出包含 input.txt、timeline.json、captions.srt、film.mp4、receipt.json 和 time.json。原始配音、音效、配乐分轨保存在同目录。重跑同名脚本会覆盖同名输出。

## 再次运行

本次环境为 Windows、Python 3.11、Node.js 24、FFmpeg/FFprobe 9。通过 requirements.txt 和 package.json 安装依赖后，在本目录运行以下命令。引擎每次启动时都会校验已锁定的代码和资源，且在结束时再校验一次。重跑时在线语音服务的响应时间、发音与词级时间戳可能发生变化。

```powershell
python -m pip install -r requirements.txt
npm install
python -B produce.py scripts/Why-Do-We-Overthink.txt scripts/The-Power-of-Small-Habits.txt
python -B review/check.py
```

新文案只需把约 70 至 80 个英文单词的旁白存成新的 UTF-8 纯文本文件，再将文件路径传给 produce.py。避免数字、缩写或不发音的符号。语音服务返回的字词如不能与文案一致，或原声时长超出允许的调速区间，引擎会报错。此原型只验证英文、30 秒、竖屏的制作流程，素材范围有限。
