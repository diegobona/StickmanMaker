import type { Locale } from '../i18n'

export type LegalDocumentKind = 'privacy' | 'terms' | 'refund'
export const support = 'zw83716@gmail.com'
export const legalUi = {
  en: {home:'Back to home',privacy:'Privacy Policy',terms:'Terms of Service',refund:'Refund Policy',
    operator:'ColdStone Technology Co., Ltd.',effective:'Effective December 26, 2026',privacyEffective:'Effective December 24, 2026',contact:'Contact'},
  zh: {home:'返回首页',privacy:'隐私政策',terms:'服务条款',refund:'退款政策',
    operator:'ColdStone科技有限公司',effective:'2026 年 12 月 26 日生效',privacyEffective:'2026 年 12 月 24 日生效',contact:'联系我们'},
}

type Document = { subtitle:string; sections:[string,string][] }

const en: Record<LegalDocumentKind,Document> = {
  privacy: {
    subtitle:'How Stickman Animation Maker handles your account, creative work and payment information.',
    sections:[
      ['Who handles your information','ColdStone Technology Co., Ltd. operates Stickman Animation Maker. We use Google sign-in information, including your account identifier, email, name and profile image, to authenticate you and associate your projects and credits with your account.'],
      ['Creating videos','We process your prompts, scripts, character references, settings and generated files to create and display your work. Relevant material is sent to providers for writing, image generation, animation and speech. Only upload material you are entitled to share. Avoid including sensitive personal information.'],
      ['Payments and operations','Stripe processes payments. We use transaction identifiers, purchase and refund status, credit history and support correspondence to fulfill orders and resolve issues. Cloudflare provides hosting, computing and storage. Network and error logs help us diagnose problems and protect accounts from abuse. Providers may process data outside your country.'],
      ['Browser storage','Session cookies keep you signed in. Browser storage remembers preferences such as language and helps restore work in progress. Clearing it may remove local preferences or interrupt your session.'],
      ['Purpose and retention','We use data to provide the service you request, meet legal obligations and protect the service against abuse. We keep work and account records as needed to provide access and support. We may retain transaction and security records longer for accounting, legal requirements and disputes.'],
      ['Your choices','Email us to request access, correction, export or deletion, or to raise a concern about processing. We may ask you to verify your account. Where applicable, you may object to processing, request restrictions or complain to your local data protection authority.'],
    ],
  },
  terms: {
    subtitle:'Using the animation maker, purchasing credits and working with AI-generated content.',
    sections:[
      ['Using Stickman Animation Maker','ColdStone Technology Co., Ltd. provides this service. By using it you agree to these terms. Keep your account secure. Do not circumvent credit limits, disrupt the service or access other users’ work without permission.'],
      ['Your content','You must have the rights and permissions needed for material you submit, including images and likenesses. You authorize us and our service providers to process that material to generate, store and deliver your work. Do not use the service for illegal, deceptive or infringing content.'],
      ['AI output','Generated results can contain errors or resemble other work. Check accuracy, permissions and suitability before publishing. The examples illustrate possible results. Reusing a prompt can produce a different video.'],
      ['Credits and orders','First sign-in includes 330 credits. The first script costs 30 credits. Each trial account gets two free script regenerations. After you buy a credit pack, generating or regenerating a script costs 30 credits each time. Failed script requests use no credits or free regenerations. Shortening or expanding a script costs no additional credits. Animation costs 10 credits per second. Review the estimate before you submit. A one-time US$9.90 pack includes 6,600 credits. Purchased credits never expire and purchases do not renew automatically.'],
      ['Problems and changes','We may restrict misuse to protect the service. Contact us about an account issue or an incorrect charge. See the Refund Policy for unused packs and failed jobs. Updates to these terms will show a new effective date. These terms do not limit mandatory consumer rights.'],
    ],
  },
  refund: {
    subtitle:'How to request a refund for an unused credit pack or get help with a failed animation.',
    sections:[
      ['Unused packs','You can request a full refund within 14 calendar days of purchase if none of the credits from that pack have been used. We review each purchase separately. This voluntary policy does not cover partially or fully used packs. Free trial credits have no cash refund value.'],
      ['Request a refund','Email us from your account address with the order number and purchase date. Do not send passwords or card details. We check the order and credit history. For approved refunds, we remove the refunded credits and return the payment through Stripe to the original payment method. Bank processing times vary.'],
      ['Animation not delivered','If a job ends without a usable video, reserved animation credits are returned automatically. Any charges for delivered scripts still apply. If credits are missing or an order was charged twice, contact us with the task or order details.'],
      ['Consumer rights','This voluntary policy does not restrict any rights or remedies you have under applicable law, including for a defective or undelivered service.'],
    ],
  },
}

const zh: Record<LegalDocumentKind,Document> = {
  privacy: {
    subtitle:'了解 Stickman Animation Maker 如何处理你的账户、创作内容和付款信息。',
    sections:[
      ['运营主体与账户','ColdStone科技有限公司运营 Stickman Animation Maker。我们使用 Google 登录提供的账户标识、电子邮箱、姓名和头像来验证身份，关联你的项目和积分。'],
      ['制作动画','我们处理你的提示词、剧本、角色参考图、设置及生成文件，以制作和展示作品。编剧、图像生成、动画及语音服务商会收到完成任务所需的相关素材。请仅上传有权分享的内容，避免提交敏感个人信息。'],
      ['支付与运营','Stripe 处理付款。我们使用交易标识、付款和退款状态、积分记录及客服往来处理订单和问题。Cloudflare 提供托管、计算和存储服务。网络与错误日志用于排查故障和防范滥用。服务商可能在你所在国家或地区以外处理数据。'],
      ['浏览器存储','会话 Cookie 用于保持登录状态。浏览器本地存储用于记住语言等偏好和帮助恢复创作进度。清除这些数据可能导致偏好丢失或退出登录。'],
      ['用途和保留期限','我们为履行服务约定、遵守法律义务和防范滥用而处理数据。在提供作品访问和账户支持所需期间保留相关记录。因财务、法律义务或争议处理需要，交易及安全记录可能保留更长时间。'],
      ['你的选择','你可以发邮件申请查阅、更正、导出、删除信息或反馈数据处理问题。我们可能需要核实账户身份。适用法律允许时，你也可以反对或要求限制处理，并向当地数据保护机构投诉。'],
    ],
  },
  terms: {
    subtitle:'使用火柴人动画制作工具、购买积分和发布 AI 生成内容时的约定。',
    sections:[
      ['使用服务','本服务由 ColdStone科技有限公司提供。使用即表示你同意本条款。请保护账户安全，不得绕过积分限制、干扰服务或擅自访问他人作品。'],
      ['创作素材','请确保你有权使用并提交相关素材，包括图片及人物肖像。你授权我们和服务商为生成、存储及交付作品处理这些素材。不得用本服务制作违法、欺诈或侵权内容。'],
      ['生成结果','AI 生成内容可能存在错误，也可能与其他作品相似。发布前请自行核对准确性、授权范围和适用性。案例仅供参考，复用提示词可能得到不同的视频。'],
      ['积分与订单','首次登录赠送 330 积分。第一版剧本消耗 30 积分，试用期间每个账号可免费重新生成 2 次。购买积分包后，生成或重新生成剧本每次消耗 30 积分。剧本生成失败不扣积分，也不占用免费次数。精简或扩充剧本不额外消耗积分。动画每秒 10 积分，提交前请核对预估用量。一次性积分包 9.90 美元，含 6,600 积分，永久有效，不自动续费。'],
      ['服务与条款变更','我们可能为保护服务限制滥用行为。账户或扣款异常请联系客户支持。未用积分包与制作失败的处理方式见退款政策。条款更新时将标注新的生效日期。本条款不限制消费者依法享有的强制性权利。'],
    ],
  },
  refund: {
    subtitle:'未使用的积分包如何申请退款，以及动画未交付时如何退回积分。',
    sections:[
      ['未使用的积分包','购买后 14 个自然日内，只要该积分包内的积分完全未使用，即可申请全额退款。每一笔购买单独核对。部分或全部已使用的积分包不适用这项自愿退款政策。赠送的试用积分不可折现。'],
      ['申请流程','请使用账户邮箱发送订单号和购买日期，无需提供密码或银行卡信息。我们将核对订单及积分记录。通过后移除对应积分，并通过 Stripe 原路退款。到账时间取决于银行处理进度。'],
      ['动画未交付','任务结束后如未交付可用视频，预留的动画积分将自动退回。已交付剧本产生的费用不受影响。如积分未到账或出现重复扣款，请提供任务或订单信息联系我们。'],
      ['消费者权利','本自愿退款政策不限制适用法律赋予你的权利和救济，包括服务存在缺陷或未交付时的相关权利。'],
    ],
  },
}

export function getLegalDocument(locale: Locale, kind: LegalDocumentKind) {
  const lang = locale === 'zh' ? 'zh' : 'en'
  return { title:legalUi[lang][kind], ...(lang === 'zh' ? zh : en)[kind] }
}
