# 分步创作本地验证

2026-12-20 · C14z-3 至 C14z-5

后续 C14y-5a～d 已把选角合并到剧本旁的 @ 引用，并收起手动配音设置。当前入口见[角色库与剧本选角](../library/README.md)。以下保留首次验证过程。

## 可操作流程

打开本地预览，使用本地测试账户。默认选择分步创作，支持 30 秒和 60 秒竖屏。

1. 输入主题或粘贴原稿，点「先看剧本和角色」。按主题写稿会请求一次文本模型，原稿可直接预览，也可以主动让 AI 调整长度。可改稿、选择公共角色、试听和更换音色。
2. 点「确认剧本和角色，生成分镜」。先测量实际语音时长，再规划 6 或 9 个镜头并请求首帧。静态首帧按时间播放，搭配本地合成的配音、字幕和配乐。没有视频请求，也不预留视频秒数。
3. 选缩略图查看该镜内容。动作可直接修改。修改首帧描述或出镜角色后需要重画、上传替换或撤销修改。上传会居中裁切成竖屏。返回改稿后没有修改就可以回到原分镜。同一标签页刷新后可恢复最近一次未提交的分镜，不自动补图。
4. 点「确认分镜，生成视频」才按成片时长预留秒数。向 VGenV Fast 发送已确认首帧和动作，复用同一份配音与时序。标准角色图仅在绘制首帧时使用。片段合成和配乐混音自动完成。

一键生成仍可在输入页跳过两次确认。自由创作保留三种单镜模式。程序动画仍从高级设置切换，沿用原有的 30 秒流程。

## 离线证据

| 检查 | 结果 |
| --- | --- |
| 中文混合配音，30 秒 | 6 镜，14 段字幕，900 帧，模拟视频报价 ¥0.60 |
| 中文混合配音，60 秒 | 9 镜，27 段字幕，1,800 帧，模拟视频报价 ¥1.20 |
| 英文旁白，一键 60 秒 | 自动生成 9 镜，完成合成和 60 秒结算检查 |
| 预览和成片一致性 | 模拟上游逐镜核对首帧内容，含上传替换的 JPEG。配音 WAV 字节比对一致。最终阶段没有再配音、编排分镜或生图 |
| 重复与异常请求 | 同一请求重放不重复预留，不同内容复用请求号被拒。跨账户读取、错序镜头、未登记角色被拒 |
| Microsoft Edge | 主题、原稿、时长、角色选择与试听、单镜修改/重画/替换、恢复、断网重试、375 px 窄屏、原有三种自由创作模式通过 |
| 其他 | 本地数据库迁移和重复执行、TypeScript、Biome、12 个公共角色和 132 种两人排列通过 |

外部编剧、分镜、生图、报价与视频服务均使用模拟响应。真实执行本地配音、音轨合成、字幕、FFmpeg、队列与测试库记账。Edge 使用本地站点和测试账户，拦截生成请求，以公共角色图展示控件。没有发起付费请求。画面质量、真实费用、等待时间和用户首次体验仍待 C14z-6。

## 复查方式

在 web 目录执行。集成脚本需要本地测试渲染器，默认端口 53147，也可用 LOCAL_RENDER_PORT 指定。先运行分步测试准备试听音频，再运行 Edge 测试。

```sh
node --experimental-transform-types scripts/check-guided.mjs 60
node --experimental-transform-types scripts/check-guided.mjs 30
node --experimental-transform-types scripts/check-guided.mjs 60 --instant
node scripts/check-guided-edge.mjs
node scripts/check-characters-edge.mjs
node scripts/check-studio-edge.mjs
node --experimental-transform-types scripts/check-studio.mjs
node --experimental-transform-types scripts/check-identities.mjs
node --experimental-transform-types scripts/check-keyframes.mjs
node node_modules/typescript/bin/tsc --noEmit
```

未完成分镜的恢复入口在当前浏览器标签页。自动清理临时素材和成片后的局部重做尚未实现。测试图片、音频和视频保持在本地，不纳入 Git。
