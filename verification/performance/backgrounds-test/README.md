# 兔子 API 背景接入准备

2026-12-18 通过 Microsoft Edge 核对[指定模型页面](https://api.tu-zi.com/pricing?tag=%E7%94%9F%E5%9B%BE&vendor=OpenAI&model=gpt-image-2.5-1k)和[图片生成协议](https://api.tu-zi.com/docs/api/reference-relay-image-generation)。公开页显示默认分组 ¥0.02/次，竖屏 9∶16 支持 941×1672。gpt-image-2.5-1k 是渠道路由名。价格按公开信息估算，账户折扣、失败扣费、返回域名、图片使用条款与实际质量仍需确认。

## 本轮完成

- [本地适配代码](../../../web/scripts/image-pilot.mjs)按文档使用 `POST https://api.tu-zi.com/v1/images/generations` 与 Bearer 认证。一次提交一张，仅包含内置英文地点描述、光照、风格和尺寸。不会发送创作者的原文、角色外观和配音。
- 本地 `web/.dev.vars` 已预填模型、地址和尺寸，`STICKMAN_IMAGE_API_KEY` 留空，`STICKMAN_IMAGE_ENABLED=false`。测试阶段独立于网站队列，填入密钥不会触发请求。配置示例见 [web/.dev.vars.example](../../../web/.dev.vars.example)。
- [地点判断与载入](../../../web/renderer/story/backdrops.cjs)对照[可补充地点](../../../web/renderer/story/backdrops.json)，目前按常见英文地点短语生成候选清单。相同地点、相同昼夜复用一张。背景只画在角色与道具之后，缺图或解码失败保留原布景。没有接入在线素材库。
- 内置场景优先，调用方可以提供经过许可的缓存。默认预算为零。单次实验的预算范围为 0–6，单一任务目录内先占用请求编号再发送，同一目录重启保留已用编号。即使失败也不自动退回。实际跨实例任务需要在正式接入前增加持久化的请求与扣费记录。
- [模拟请求测试](transport.log)覆盖内联图片、同源下载、未验证域名、空结果、错误尺寸、限流和异常，下载不转发密钥。仅允许已验证的同源 HTTPS 地址，不跟随跳转，第三方 CDN 暂时回退。仅接收大小受限的 PNG 或 JPEG，最后由渲染器解码检查。
- [渲染记录](render.log)和[检查图](review.jpg)复查跨镜复用、地点切换、内置厨房和无效图片回退。博物馆与健身房刻意共用同一张手绘测试图。这里只验证图层与流程，两组测试都没有访问生图接口。

## 复现

1. 用当前渲染镜像挂载 verification 到 /tests，按 [check.sh](check.sh) 文件头设置 PYTHONPATH。在 /tests/performance 运行 `bash backgrounds-test/check.sh --prepare`。
2. 在 Windows 项目 web 目录运行 `node scripts/check-backdrops.mjs`。测试只使用模拟请求和本机样本。
3. 用步骤 1 的离线环境运行 `bash backgrounds-test/check.sh`。

下一次先对一个缺失地点做单次实测，确认图片格式、尺寸、响应耗时、是否画入人物和账户扣费，再决定是否接入生成队列。
