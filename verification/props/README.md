# C08 · 物件和占位词回归

2026-12-18 · [35.2 秒同步对比](compare.mp4) · [对比图](compare.jpg) · [逐条审计](audit.json) · [首测记录](../hybrid/README.md)

原版保留不动。用首测的原文案、已记录的结构化分镜、角色和配音离线重放，按字节核对了 10 份输入、配音和字幕。处理脚本不按题材或影片编号选择动作。6 组对比只在两版成片中按相同时间码截取，声音取新版，片段交界加了短淡入淡出。个别场所变化来自 C07。

## 查看 10 条成片

左列链接打开新版，右侧两列可逐镜对照。视频、截图和审计数据仅保存在本地。

| 英文短片 | 原占位词镜头数 → 新版 | 旧版抽帧 | 新版抽帧 |
| --- | ---: | --- | --- |
| [工厂停机](after/w1/film.mp4) | 2 → 0 | [旧](before/w1/review.jpg) | [新](after/w1/review.jpg) |
| [和上司谈话](after/w2/film.mp4) | 3 → 0 | [旧](before/w2/review.jpg) | [新](after/w2/review.jpg) |
| [遗失的钱包](after/s1/film.mp4) | 5 → 0 | [旧](before/s1/review.jpg) | [新](after/s1/review.jpg) |
| [两份蛋糕](after/s2/film.mp4) | 4 → 0 | [旧](before/s2/review.jpg) | [新](after/s2/review.jpg) |
| [机场误会](after/p1/film.mp4) | 1 → 0 | [旧](before/p1/review.jpg) | [新](after/p1/review.jpg) |
| [课堂答错](after/p2/film.mp4) | 0 → 0 | [旧](before/p2/review.jpg) | [新](after/p2/review.jpg) |
| [健身房里的承诺](after/g1/film.mp4) | 0 → 0 | [旧](before/g1/review.jpg) | [新](after/g1/review.jpg) |
| [吉他练习](after/g2/film.mp4) | 1 → 0 | [旧](before/g2/review.jpg) | [新](after/g2/review.jpg) |
| [勺子与导热](after/k1/film.mp4) | 0 → 0 | [旧](before/k1/review.jpg) | [新](after/k1/review.jpg) |
| [苹果与米袋](after/k2/film.mp4) | 4 → 0 | [旧](before/k2/review.jpg) | [新](after/k2/review.jpg) |

## 验收范围

- 旧绘制器按原时间轴每镜取一帧，97 镜中 20 镜实际画出了英文占位词。部分缺道具告警原本就走了双人演出等路径，未画出标签。两者单独统计。
- 同一份 [Canvas 监听器](audit.cjs) 在新版完整编码期间记录 49,928 次文字绘制。9,000 帧中，标签函数绘制英文词 0 次。英文字幕和问号等表情符号保留。该检测不评价图像中自带的文字、语义准确率或整片可发布性。
- 10 条均为 30 秒、1080×1920、30 fps，逐条解码检查音视频。单条本机处理耗时 15.47–21.75 秒，包含离线重建时间轴、混音、编码、检测和抽帧。复用现有配音与图库，未请求外部模型。线上排队、文本分镜、配音和补图的时间不计在内。
- [独立测试](check.py) 另含 26 个输入，覆盖人物、地点、抽象概念、复合名词、否定、陌生物件、旧时间轴等。缺道具时通过手势表现并在报告给出镜号和原词。站点的提示文案和分镜提示词已更新，尚未用新提示词做在线盲测。
- 残留告警为地铁和超市各 1 次内置背景回退，以及蛋糕片第 5 镜开门时手背在身后的空间近似。工厂里举手的人、钱包递还和开门时的动作归属留给 C09。勺子的材质、两块蛋糕和秤上物件的位置留给 C10。本轮不修改首测评分。

## 本地复测

在 web 目录运行 `node scripts/sync-renderer.mjs`。使用本地开发渲染镜像，禁用网络，把 verification 挂到 /tests，更新后的 story 和 vendor/engine/stage.cjs 挂到 /app 下相应位置。进入 /tests/props，设置 `PYTHONPATH=/app/vendor/engine:/app/vendor:/app` 和 `STICKMAN_PREVIEW_LIBRARY=1`。

1. `python check.py` 可独立运行，不需要十条影片。
2. 本机保留了首测视频、恢复版和 C08 开发前用旧渲染器执行 `python replay.py before` 保存的基线。使用新引擎时保留这份基线。
3. `bash encode.sh` 从冻结输入重渲染全部新版，支持加影片编号只复测一条。随后执行 `python verify.py` 校验文件和时间轴，`python compare.py` 重新剪出 6 组对照并完整解码。
