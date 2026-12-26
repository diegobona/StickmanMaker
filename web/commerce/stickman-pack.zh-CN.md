# Stickman 一次性积分包

只出售 `stickman-6600`。每笔订单 9.90 美元，到账 6,600 积分，无到期日。再次购买会新建订单。价格、数量和展示信息来自 [creditPack.ts](../src/stickman/creditPack.ts)，A7S 使用金额 990 美分和商品类型 `pack`。无需另写商品目录或开通订阅。

## 定价对比依据

2026-12-24 核对[公开价格](https://video.greenonion.ai/pricing)。以一家竞争对手的一次性 10 分钟积分包 $18.99 为基准，仅比较相同时长基础包，不含额外配音费用。1 − 9.90 / 18.99 ≈ 47.87%。对外只写「竞争对手」，不代表行业平均值。调整价格、时长或对方套餐时需重新核对。

## 试用作品与原片

托管制作服务在新建任务时给有注册赠送记录、没有同环境有效付费积分包的账户标记试用作品。历史作品不补标。恢复任务沿用原记录。制作服务保存原片和独立的移动水印副本，试用副本缺失时禁止回退到原片。

付款到账后，账户内的试用作品都可下载原片，不再扣积分。全部积分包退款后，试用作品恢复水印。已在购买期间生成的普通作品保持原样。

首次明确请求下载已解锁的试用原片时，账户对应的 Studio 存储在 `download:<订单 ID>:<作品 ID>` 下记录请求时间和版本。它仅供退款核对，不能证明文件已保存到用户设备，也不自动拒绝退款。单纯播放不计入该记录。

发布时需要同步更新容器镜像层、私有制作服务与网站。只发布网站无法启用水印。保留存有试用标记的服务端访问检查，避免回滚到直接返回原片的旧版制作服务。

## 本机验收

打开[定价页](http://127.0.0.1:5251/pricing?lang=zh)，或登录后点右上角积分。回环预览不会开通真实结账。未购买时保留原有本机测试余额，测试积分不叠加到 A7S 已购余额。

在 `web` 目录执行以下离线测试。测试用临时数据库和模拟支付响应，不修改真实订单，也不生成付费动画。

```powershell
node --test commerce/tests/stickman-pack.test.ts
node scripts/check-animation-edge.mjs --offline
node scripts/check-trial-watermark.mjs
```

第一项验证 A7S 下单、回调验签、重复通知、独立复购、永久有效、账户隔离、积分预留与结算。第二项在 Edge 验证商品状态、试用下载和付款后自动下载。第三项覆盖网站和制作服务间的签名请求、归档、下载权限、断点续传与退款。

## Stripe 正式环境

1. 已创建 [Stickman Animation Maker – 6,600 Credits](https://dashboard.stripe.com/acct_1TXtuTKmWtIG8s90/products/prod_Vrb2S6uAe7fhgZ) 和[一次性价格 USD 9.90](https://dashboard.stripe.com/acct_1TXtuTKmWtIG8s90/prices/price_1UprqWKmWtIG8s90lb6l6NFi)。正式主域名构建默认使用该价格，可通过 `STICKMAN_STRIPE_PRICE_ID` 覆盖。无需重复创建。
2. 上线时按 [A7S Commerce 配置](setup.zh-CN.md) 使用正式数据库，设置 `STARTER_COMMERCE_MODE=live`、`STARTER_COMMERCE_ORIGIN=https://stickman-animation-maker.com` 和 `STARTER_COMMERCE_ACTIVE=true`。待回调、服务端密钥与动画服务就绪后再启用 `STARTER_STRIPE_ENABLED=true`。
3. 正式站可用后，在 Stripe 创建[事件目标](https://docs.stripe.com/webhooks)，地址为 `https://stickman-animation-maker.com/api/commerce/webhooks/stripe`。订阅以下事件。
   - `checkout.session.completed`、`checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`、`checkout.session.expired`、`payment_intent.payment_failed`
   - `refund.created`、`refund.updated`
4. 用服务端密钥绑定设置 `STRIPE_SECRET_KEY` 和对应事件目标的 `STRIPE_WEBHOOK_SECRET`。不要在聊天、源码、前端变量或日志里放密钥。使用 A7S 现有 Stripe 适配器验证签名和付款状态，返回页面只查询订单，不能发积分。
5. 2026-12-24 已部署 [私有动画服务](../scripts/animation-live/cloudflare.config.ts)。正式站再发布时保留 `STICKMAN_ANIMATION_WORKER=stickman-studio-animation`，网站的 `STICKMAN_ANIMATION_SIGNING_KEY` 与私有服务的 `SIGNING` 配对。仅私有服务使用模型凭据 `STUDIO_KEY`。网站只通过私有绑定访问托管动画，既有本机预览仍连接本地助手。一次性验收积分已入账，后续发布无需开启 `STICKMAN_ACCEPTANCE_GRANT`。正式 Stripe 已开启，后续发布保留 STARTER_STRIPE_ENABLED=true 和两项 Stripe 密钥绑定。
6. 用本机离线模拟验证成功到账 6,600 分、同一事件重放余额不变、第二单后共 13,200 分、退款回收对应批次。验证 60 秒成片先扣剧本 30 分，再预留 600 分，未交付时仅释放动画预留。正式环境只处理真实业务。
