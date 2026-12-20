// Shared wording for a frame, a character preview, or a one-click job.
export const imageMessages = {
  guide_connection: '未收到本站确认。请重试同一请求，系统会先查询已有结果。',
  image_policy: '生图服务提示内容未通过审核。请检查画面描述和参考图，调整后再试。',
  image_parameter: '生图服务提示请求参数有误。请检查描述或更换参考图。',
  image_rejected: '生图服务拒绝了请求，未说明具体原因。请先核对描述和参考图。',
  image_access: '生图接口认证失败或权限不足，请检查服务配置。',
  image_balance: '生图账户余额或额度不足，请先核对账户。',
  image_busy: '生图服务请求过多，请稍后再试。',
  image_service: '生图服务暂时异常。请先核对生成记录，避免重复付费。',
  image_timeout: '等待生图服务超时，结果未知。请先核对生成记录，避免重复付费。',
  image_network: '生图连接中断，结果未知。请先核对生成记录，避免重复付费。',
  image_response: '生图服务未返回可用的图片数据。请先核对生成记录。',
  image_origin: '图片下载地址未通过安全检查，已停止下载。',
  image_download: '已收到图片地址，但下载失败。请先核对生成记录，避免重复付费。',
  image_request_size: '发送给生图服务的数据过大。请精简描述或减小参考图后再试。',
  image_size: '生图服务返回的数据过大，无法使用。请先核对生成记录。',
  image_dimensions: '返回的图片尺寸不符合竖屏要求。请上传替换图或检查生图尺寸设置。',
  image_format: '返回的图片损坏或格式不受支持。请使用完整的 PNG 或 JPG 图片。',
  image_storage: '图片未能保存，可能已产生生图费用。请先检查存储服务。',
  image_reference: '无法读取角色参考图。请重新选择角色后再试。',
}
export type ImageCode = keyof typeof imageMessages
export function isImageCode(code: string): code is ImageCode {
  return Object.hasOwn(imageMessages, code)
}
