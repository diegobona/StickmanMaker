# 本机预览与开发

2026-12-20 · [定制角色外观识别](verification/continuity/README.md) 在 WSL 本机运行，监听 `127.0.0.1:53149`。重启 WSL 后，可从仓库根目录在单独的终端执行 `wsl.exe -e bash web/scripts/portrait-vision.sh` 并保持窗口打开。首次启动会下载并校验模型和运行文件，存放在 WSL 用户目录下。已有外观可直接复用，服务停止时也可手动填写。

2026-12-20 · 当前 AI 视频验收使用 [本地预览 5248](http://127.0.0.1:5248/)。选择「AI 关键帧 + VGenV Fast」，输入主题或原稿，自行确认生成。[本轮配置、费用和验证边界](verification/fast-local/README.md)。下文 5194 是独立的原开发环境。

用 Microsoft Edge 打开 [Stickman Studio](http://127.0.0.1:5194/)，点击“使用本地测试账户”。粘贴一段 60–85 词的英文正文，建议先用 70–75 词。点击一次即可提交。余额立即冻结 30 秒，成功时结算，失败或取消自动返还。文案过短、过长或语速无法自然适配时，修改后再试。测试额度没有实际货币价值。

展开“我的角色”可以改主角和配角的帽子、颜色、眼镜，选择英文旁白，并决定是否在对话场景里加入配角。点击“保存为默认角色”后，新建的视频会沿用这个版本。已提交的任务和旧片保留各自的版本。重试失败任务沿用原版本，用原文案再创作采用当前版本。

[双人样片和动作对照](verification/performance/README.md)　·　[动作与布景前后对照](verification/motion/README.md)　·　[新文案与成片验收](verification/README.md)　·　[开发清单](TODO.md)　·　[系统架构](architecture/README.md)

[兔子 API 实测与样片](verification/tuzi/README.md)已完成一次真实调用。当前网站可复用开发容器内通过 SHA-256 校验的水族馆白天背景。未命中时沿用程序绘制的布景，没有连接自动付费生图。新素材的商业使用范围仍待核对。密钥只保存在本机 `web/.dev.vars`。离线测试见[补图故障回退记录](verification/performance/backgrounds-test/README.md)。

## 本机重启

1. 启动 Docker Desktop，保留本机现有的 WSL 发行版 `waoowaoo-ubuntu` 和 Docker 集成。
2. 在项目根目录用 PowerShell 7 运行 `./dev-local.ps1`。脚本校验 15 个原始引擎文件，构建本地镜像，将网站代码同步到 WSL 的 `~/.local/share/stickman-local-5194/web/`，再用锁定依赖启动仅监听本机的服务。第一次启动可能需要下载依赖。若服务已经运行，脚本不会启动第二份。
3. 保持启动终端运行。需要停止时按 Ctrl+C。WSL 工作副本下的 `.cloudflare/` 存储本地 D1、R2 与测试身份，不要发布、复制进代码仓库或混用为生产身份。原生 Windows 预览与 WSL 预览使用独立的本地数据，完整容器调试走 WSL。

脚本按这台电脑配置。网站目录为 [web/](web/)，A7S Builder 1.1.4，来源记录在 [starter.json](web/starter.json)，使用 Node 24.14.0 和 pnpm 10.34.5。WSL 的 Node 和 pnpm 位于上述工作副本的上一级 `bin/`。渲染器使用独立固定镜像和 Python 3.11。内置播放、下载和队列均在本机完成。开发环境的测试身份、回放上传及本地配音只在开发预览开放。

## 开发与回归

- [引擎校验](web/scripts/sync-renderer.mjs) 校验并复制 15 个锁定文件到 `web/renderer/vendor/`，再把本地的通用绘制组件与锁定舞台合成独立的 `stage.cjs`。原始 Studio 保持可复现。
- [离线配音](web/renderer/local_voice.py) 使用本地 Kokoro 的 Heart、Bella、Michael 或 Echo，按模型输出的音素时长对齐。每条视频选择一种旁白。测试模型已在 `web/renderer/local-voice/` 准备好，版本由 [准备脚本](web/renderer/prepare_voice.py) 的两个 SHA-256 固定。模型不进 Git，正式镜像不含测试权重。重建需要 Python 的 onnx 包及匹配的原始权重。配音没有访问外部 API。正式商用音色与授权另行验收。
- 在 `web/` 执行 `pnpm typecheck`、`pnpm build`、`pnpm test:commerce` 和 `node --experimental-transform-types scripts/check-recovery.mjs`。最后一项使用内存数据库和模拟容器，注入两次故障，校验任务恢复、扣费及下载过期。
- [第二账户测试](web/scripts/check-lifecycle.mjs) 需要已启动的本机环境。它会新建测试任务，模拟扣秒、失败、取消和重试，并删除自己新建的临时成片以检验旧链接。日常使用无需执行。
- 正式环境仅选 Google One Tap 和相同 Google 身份服务的登录按钮。真实登录还需要 Web 客户端 ID 和授权源。未部署 Cloudflare，未接入真实支付、生产 TTS 或生图渠道。

## 分镜与渲染

- 默认在本机离线运行。英语词形和依存关系用于提取动作与物件，MiniLM 辅助判断情绪。默认使用红帽主角，可在本地账户保存角色版本。场景和物件从本地白名单选取。已保存的旧成片不随版本更新。
- [DeepSeek 分镜](web/src/stickman/director.ts) 的四项服务端配置见 [示例](web/.dev.vars.example)。启动脚本从 Windows 原目录读取 `web/.dev.vars`，不复制到 WSL 工程。开关 `STICKMAN_LLM_ENABLED` 当前为 `false`。启用后每个新任务首次执行最多发出一次文本请求，超时、无效返回或配音前中断后重试均回退本地。新任务再次提交可能另计费。请勿把密钥写进客户端或调试输出。
- 这次授权的 6 次请求已全部用完。已保存的响应、复看链接、复现步骤和费用明细见[语义回归](verification/semantic/README.md)。重复验收使用离线记录即可。
