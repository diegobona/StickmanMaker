# 角色库与剧本选角

2026-12-20 · C14y-5a～d · 本地功能验证

## 创作者流程

从「角色库」浏览 12 个公共角色，或创建定制角色。上传 JPG、PNG、WebP 后按原比例完整保留人物，居中放在白底上。使用「AI 生成」时，只有点生成或重做才把外形描述和统一的画风说明发送到配置的兔子生图接口。预览后命名保存，定制角色只在自己的账户出现。

在创作输入框输入 @，或点「＋ 角色库」筛选公共和个人角色，也可以就地创建。剧本上方的角色引用决定演员，输入框旁的名字可一并替换全文同一角色。说话人可以用「@名字：台词」指定。主题编剧在没有指定角色时可推荐公共角色，已选角色必须保留。自带原稿默认保留措辞。配音继续自动分配，不需要额外选音色。

分步创作将出镜角色标准图送入首帧绘制，确认后使用所选首帧制作视频。一键与自由创作按各自已有的参考图规则提交。自由创作中的全能参考、首帧＋参考图可引用角色，首尾帧不添加人物参考。程序动画暂不能使用定制图片。每个剧本支持两名角色说话，另可有旁白和无对白人物。收起角色后已准备的分镜或排队中的视频继续复用原图。收起可恢复，不会删除文件。

## 验证证据

| 范围 | 本地结果 |
| --- | --- |
| 独立角色库 | Edge 桌面和 375 px 窄屏通过。检索、选项卡、上传、AI 预览、重做、保存、收起和恢复通过。实际预览站的 AI 生图和编剧按钮已就绪，未点击付费按钮 |
| 隔离和重复请求 | 在临时 workerd、D1、R2 内创建同名的两个账号角色，分别分配不同 ID，跨账号读图返回 404。同账号同名保存冲突被拒。同次生图请求重放只调用一次模拟服务 |
| 编剧与选角 | 公共角色 132 种两人排列、混合中英文标签、定制角色、上下文隔离、全篇替换、自动推荐、脚本中未选角色拦截通过 |
| 成片链路 | 30 秒独立测试稿，1 名公共角色和 1 名定制角色，6 镜 13 段字幕，最终合成 900 帧。逐个比对生图请求中的两张参考图，确认替换首帧和语音字节一致。一键使用同一组角色也完成 6 镜合成 |
| 自由创作 | 验证素材顺序、角色与图片编号、重复提及去重、首尾帧限制，以及收起后已提交的作品仍可加载所选图 |
| 工程检查 | 本地 0019 迁移和重放、TypeScript、Biome 和 git diff --check 通过 |

模型接口均为本地模拟。音轨、配音、字幕、FFmpeg、数据库和队列逻辑实际执行。测试数据未加入预览用户的个人角色库。真实生图质量、费用和成片表现由用户自行输入新内容验收。

## 复查

在 web 下运行。合成测试依赖本地 53147 测试渲染器，Edge 依赖 5248 本地站。测试截图及合成视频仅保存在本地。

```sh
node --experimental-transform-types scripts/check-identities.mjs
node --experimental-transform-types scripts/check-keyframes.mjs
node --experimental-transform-types scripts/check-studio.mjs
node scripts/check-studio-worker.mjs
node --experimental-transform-types scripts/check-guided.mjs 30 --personal
node --experimental-transform-types scripts/check-guided.mjs 30 --personal --instant
node scripts/check-library-edge.mjs
node scripts/check-characters-edge.mjs
node scripts/check-guided-edge.mjs
node scripts/check-studio-edge.mjs
node node_modules/typescript/bin/tsc --noEmit
```
