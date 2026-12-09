import { statusText } from '../lib/ui-text'

export default function StatusPill({ status, lang = 'en' }) {
  return <span className={`pill pill-${status}`}>{statusText(status, lang)}</span>
}
