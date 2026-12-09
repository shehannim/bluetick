import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth, signOut } from '../lib/auth'
import { myClips, submitAll } from '../lib/clips'
import { nextCriterion } from '../lib/coverage'
import { checklist, findCriterion, instructionFor, setActiveTrade, t } from '../lib/checklist'
import { itemDecision, openRetakes, RETAKE_UI, retakeHeading, reviewItems, rollup } from '../lib/review'
import CoverageMeter from '../components/CoverageMeter'
import { devUploadEnabled } from '../lib/integrity'
import { ui } from '../lib/ui-text'
import StatusPill from '../components/StatusPill'

export default function Home({ profile }) {
  const { user, claims } = useAuth()
  const [clips, setClips] = useState(null)
  const [error, setError] = useState('')
  const lang = profile.language || 'en'
  setActiveTrade(profile.trade) // coverage, next prompt and the meter follow this worker's trade

  const load = () => myClips(user.uid).then(setClips).catch((e) => setError(e.message))
  useEffect(() => { load() }, [user.uid]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!clips) return <main className="page">{error ? <p className="warn">{error}</p> : <p>Loading…</p>}</main>

  const next = nextCriterion(clips)
  const instr = next && instructionFor(next, lang)
  const retakes = openRetakes(clips)
  const hasApproved = clips.some((c) => reviewItems(c).some((i) => itemDecision(c, i.criterionId)?.status === 'approved'))
  const drafts = clips.filter((c) => c.status === 'draft').length

  return (
    <main className="page">
      <header className="row top">
        <div>
          <h1 className="brand"><span className="brand-mark">✓</span> Proof of Skill</h1>
          <p className="muted small">{user.displayName ? `${user.displayName} · ` : ''}{t(checklist.trade.name, lang)} · NVQ {checklist.trade.nvq_level}</p>
        </div>
        <div className="row gap">
          {devUploadEnabled() && <Link to="/demo">Demo</Link>}
          {claims.app_role === 'assessor' && <Link to="/assessor">Assessor</Link>}
          <button className="link" onClick={signOut}>{ui('signOut', lang)}</button>
        </div>
      </header>

      {retakes.map((r) => (
        <section key={r.criterionId} className="card warn-card">
          <p className="muted small">{t(RETAKE_UI.title, lang)} · {r.criterionId}</p>
          <h2>{retakeHeading(r.criterion, lang)}</h2>
          <p className="small muted">{t(RETAKE_UI.from, lang)}:</p>
          <p lang={r.decision.workerLanguage || lang}>{r.decision.workerMessage || r.decision.reason}</p>
          <Link className="btn" to={`/record?c=${encodeURIComponent(r.criterionId)}`}>{t(RETAKE_UI.button, lang)}</Link>
        </section>
      ))}

      {next ? (
        <section className="card next">
          <p className="muted small">
            {ui('next', lang)} · {next.unitId} {t(next.unitTitle, lang)}
          </p>
          <h2>{instr.show}</h2>
          <p>🗣 {instr.why}</p>
          <p className="muted small">⏱ {ui('aboutSeconds', lang, next.seconds)}</p>
          <Link className="btn" to={`/record?c=${encodeURIComponent(next.id)}`}>{ui('filmThis', lang)}</Link>
        </section>
      ) : (
        <section className="card"><h2>{ui('allCovered', lang)}</h2></section>
      )}

      <CoverageMeter clips={clips} lang={lang} />

      <section className="card">
        <h2>{ui('yourClips', lang)} ({clips.length})</h2>
        {!clips.length && <p className="muted">{ui('noClips', lang)}</p>}
        <ul className="clip-list">
          {clips.slice(0, 10).map((c) => {
            const crit = findCriterion(c.criterionId)
            return (
              <li key={c.docId}>
                <span>
                  <span className="unit-code small">{c.criterionId}</span>
                  <span className="clip-name">{crit ? t(crit.label, lang) || crit.text : c.criterionId}</span>
                </span>
                <StatusPill status={c.decision ? rollup(c) : c.status} lang={lang} />
              </li>
            )
          })}
        </ul>
        <button
          className="btn"
          disabled={!drafts}
          onClick={() => submitAll(clips).then(load).catch((e) => setError(e.message))}
        >
          {drafts ? ui('send', lang, drafts) : ui('sendNone', lang)}
        </button>
        {hasApproved && (
          <p><Link to={`/export/${user.uid}`}>{ui('download', lang)}</Link></p>
        )}
        <p className="muted small">Demo: this places your portfolio in our assessor queue. Real submission goes to VTA or NAITA.</p>
      </section>
      {error && <p className="warn">{error}</p>}
    </main>
  )
}
