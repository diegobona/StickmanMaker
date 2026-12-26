import { useState } from 'react'
import { Icon } from '../stickman/StudioArt.tsx'
import { type locale, messages } from './messages.ts'

type Language = ReturnType<typeof locale>
export type GoogleProfile = { name?: string; email?: string; picture?: string }

export const overviewCopy = {
  en: {
    back: 'Back to home', settings: 'Account settings', orders: 'Order history',
    trial: 'Free trial · Watermarked videos', unlocked: 'Watermark-free downloads',
    credits: '{n} credits', terms: 'One-time purchase · Credits never expire', buy: 'Buy credits',
  },
  zh: {
    back: '返回首页', settings: '账户设置', orders: '订单记录',
    trial: '免费试用 · 视频带水印', unlocked: '可下载无水印视频',
    credits: '{n} 积分', terms: '一次性购买 · 积分永久有效', buy: '购买积分',
  },
  ja: {
    back: 'ホームに戻る', settings: 'アカウント設定', orders: '購入履歴',
    trial: '無料体験 · 透かし付き動画', unlocked: '透かしなしでダウンロード可能',
    credits: '{n} クレジット', terms: '買い切り · クレジットの有効期限なし', buy: 'クレジットを購入',
  },
  ko: {
    back: '홈으로 돌아가기', settings: '계정 설정', orders: '주문 내역',
    trial: '무료 체험 · 워터마크 포함', unlocked: '워터마크 없이 다운로드 가능',
    credits: '{n} 크레딧', terms: '일회성 구매 · 크레딧 유효 기간 없음', buy: '크레딧 구매',
  },
  de: {
    back: 'Zur Startseite', settings: 'Kontoeinstellungen', orders: 'Bestellverlauf',
    trial: 'Kostenlose Testversion · Videos mit Wasserzeichen', unlocked: 'Downloads ohne Wasserzeichen',
    credits: '{n} Credits', terms: 'Einmaliger Kauf · Credits verfallen nie', buy: 'Credits kaufen',
  },
  fr: {
    back: 'Retour à l’accueil', settings: 'Paramètres du compte', orders: 'Historique des commandes',
    trial: 'Essai gratuit · Vidéos avec filigrane', unlocked: 'Téléchargements sans filigrane',
    credits: '{n} crédits', terms: 'Achat unique · Crédits sans date d’expiration', buy: 'Acheter des crédits',
  },
  es: {
    back: 'Volver al inicio', settings: 'Ajustes de la cuenta', orders: 'Historial de pedidos',
    trial: 'Prueba gratuita · Vídeos con marca de agua', unlocked: 'Descargas sin marca de agua',
    credits: '{n} créditos', terms: 'Pago único · Los créditos no caducan', buy: 'Comprar créditos',
  },
  pt: {
    back: 'Voltar ao início', settings: 'Configurações da conta', orders: 'Histórico de pedidos',
    trial: 'Teste gratuito · Vídeos com marca d’água', unlocked: 'Downloads sem marca d’água',
    credits: '{n} créditos', terms: 'Compra única · Os créditos não expiram', buy: 'Comprar créditos',
  },
} satisfies Record<Language, Record<string, string>>

export function AccountIdentity({ language, profile, busy, signOut }: {
  language: Language; profile?: GoogleProfile; busy: boolean; signOut: () => void
}) {
  const [failed, setFailed] = useState(false)
  const name = profile?.name || profile?.email?.split('@')[0] || 'Google'
  return <div id="profile" className="account-identity">
    <span className="account-picture" aria-hidden="true">
      {profile?.picture && !failed
        ? <img src={profile.picture} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        : Array.from(name)[0]?.toUpperCase()}
    </span>
    <div><strong>{name}</strong>{profile?.email && <span>{profile.email}</span>}</div>
    <button type="button" disabled={busy} onClick={signOut}>{messages[language].signOut}</button>
  </div>
}

export function AccountBalance({ language, units, paid, welcome }: {
  language: Language; units: number; paid?: boolean; welcome?: boolean
}) {
  const words = overviewCopy[language]
  return <div className="account-balance" id="access">
    <h2>{messages[language].credits}</h2>
    <strong><Icon name="coin" />{units.toLocaleString(language)}</strong>
    {paid ? <p className="account-unlocked"><Icon name="check" />{words.unlocked}</p>
      : paid === false && welcome && <p>{words.trial}</p>}
  </div>
}
