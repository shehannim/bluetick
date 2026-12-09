import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { allSubmittedClips, decideItem, getProfile } from '../lib/clips'
import { playbackUrlFor } from '../lib/evidence'
import { composeRetake, LANGUAGE_NAMES } from '../lib/gemini'
import { checklistFor, t, unitCriteria } from '../lib/checklist'
import { toSeconds } from '../lib/coverage'
import { sha256Hex } from '../lib/integrity'
import { englishReason, itemDecision, isApproved, REJECT_REASONS, reviewItems } from '../lib/review'
import AnalysisView from '../components/AnalysisView'
import IntegrityBadge from '../components/IntegrityBadge'
import StatusPill from '../components/StatusPill'

// Step 7-8 of the loop: the assessor reviews each submitted clip per NCS unit and
// approves or rejects every item (criterion) it gives evidence for.
//
// Candidate queue panel and "pending only" filter added 10 Dec. Still open: keyboard
// shortcuts (A approve, R reject, J/K next/previous item).
export default function Assessor() {
  const { user, claims } = useAuth()
  const [clips, setClips] = useState(null)
  const [profiles, setProfiles] = useState({})
  const [candidate, setCandidate] = useState('')
  const [pendingOnly, setPendingOnly] = useState(false)
  const [error, setError] = useState('')

  const load = () => allSubmittedClips().then(setClips).catch((e) => setError(e.message))
  useEffect(() => {
    if (claims.app_role === 'assessor') load()
  }, [claims.app_role])

  const candidates = useMemo(() => [...new Set((clips || []).map((c) => c.uid))], [clips])
  useEffect(() => {
    candidates.forEach((uid) => {
      if (profiles[uid] !== undefined) return
      getProfile(uid)
        .then((p) => setProfiles((all) => ({ ...all, [uid]: p })))
        .catch(() => setProfiles((all) => ({ ...all, [uid]: null })))
    })
  }, [candidates]) // eslint-disable-line react-hooks/exhaustive-deps

  const selected = candidate || candidates[0]
  const mine = (clips || []).filter((c) => c.uid === selected)
  const profile = profiles[selected]

  // Replace one clip in place after a decision, so the page doesn't jump.
  const patch = (docId, decision) => setClips((all) => all.map((c) => (c.docId === docId ? { ...c, decision } : c)))

  if (claims.app_role !== 'assessor') {
    return <main className="page"><p className="warn">Assessor access only. Run scripts/set-claims.mjs --assessor &lt;email&gt;.</p></main>
  }
  if (!clips) return <main className="page"><p>{error || 'Loading…'}</p></main>

  const countFor = (list) => {
    const n = { pending: 0, approved: 0, rejected: 0 }
    for (const c of list) for (const i of reviewItems(c)) n[itemDecision(c, i.criterionId)?.status || 'pending']++
    return n
  }
  const counts = countFor(mine)
  const hasPending = (c) => reviewItems(c).some((i) => !itemDecision(c, i.criterionId))
  const shown = pendingOnly ? mine.filter(hasPending) : mine

  return (
    <main className="page wide">
      <header className="row">
        <h1>Assessor review</h1>
        <div className="row gap">
          {selected && <Link to={`/export/${selected}`}>Portfolio PDF</Link>}
          <Link to="/">Home</Link>
        </div>
      </header>

      {candidates.length > 0 && (
        <section className="queue">
          {candidates.map((u) => {
            const p = profiles[u]
            const n = countFor((clips || []).filter((c) => c.uid === u))
            const total = n.pending + n.approved + n.rejected
            return (
              <button key={u} className={`queue-card ${u === selected ? 'on' : ''}`} onClick={() => setCandidate(u)}>
                <span className="row gap">
                  <b>{p?.name || u.slice(0, 8)}</b>
                  {n.pending > 0 && <span className="pill pill-weak">{n.pending} to review</span>}
                </span>
                <span className="muted small">
                  {p ? `${t(checklistFor(p.trade).trade.name, 'en').split(' (')[0]} · ${p.yearsExperience ?? '?'} yrs · ${LANGUAGE_NAMES[p.language] || 'English'}` : '…'}
                </span>
                <span className="meter queue-meter" aria-hidden="true">
                  <span className="meter-covered" style={{ width: `${total ? (n.approved / total) * 100 : 0}%` }} />
                  <span className="meter-rejected" style={{ width: `${total ? (n.rejected / total) * 100 : 0}%` }} />
                </span>
              </button>
            )
          })}
        </section>
      )}

      {selected && (
        <div className="row wrap gap">
          <span className="small">
            <b>{counts.pending}</b> to review · <b>{counts.approved}</b> approved · <b>{counts.rejected}</b> sent back
          </span>
          <label className="row gap small toggle">
            <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} /> Pending only
          </label>
        </div>
      )}

      {!mine.length && <p className="muted">No submitted portfolios yet.</p>}
      {pendingOnly && mine.length > 0 && !shown.length && <p className="card">All clips for this candidate are reviewed. ✓</p>}

      {checklistFor(profile?.trade).units.map((u) => {
        const unitAll = mine.filter((c) => c.unitId === u.id)
        const unitClips = shown.filter((c) => c.unitId === u.id)
        if (!unitClips.length) return null
        const all = unitCriteria(u.id)
        const done = all.filter((c) => isApproved(c.id, unitAll)).length
        return (
          <section key={u.id} className="card">
            <header className="row wrap gap">
              <h2><span className="unit-code">{u.id}</span> {t(u.title, 'en')}</h2>
              <div className="row gap">
                <span className="small muted">{done}/{all.length} criteria approved</span>
                {done > 0 && <Link className="btn btn-small" to={`/export/${selected}?unit=${u.id}`}>Unit PDF</Link>}
              </div>
            </header>
            {unitClips.map((c) => (
              <ClipReview key={c.docId} clip={c} profile={profile} assessorUid={user.uid} onDecided={patch} onError={setError} />
            ))}
          </section>
        )
      })}
      {error && <p className="warn">{error}</p>}
    </main>
  )
}

function ClipReview({ clip, profile, assessorUid, onDecided, onError }) {
  const videoRef = useRef(null)
  const [url, setUrl] = useState(null)
  const [hash, setHash] = useState(null) // null | 'checking' | 'match' | 'changed' | 'error'

  useEffect(() => {
    playbackUrlFor(clip).then(setUrl).catch(() => setUrl(null))
  }, [clip.docId, clip.storagePath]) // eslint-disable-line react-hooks/exhaustive-deps

  const seek = (s) => {
    const v = videoRef.current
    if (!v) return
    v.currentTime = s
    v.play().catch(() => {})
    v.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  // Re-hash the stored file and compare with the hash taken on the phone at recording time.
  async function checkHash() {
    setHash('checking')
    try {
      const blob = await (await fetch(url)).blob()
      setHash((await sha256Hex(blob)) === clip.sha256 ? 'match' : 'changed')
    } catch {
      setHash('error')
    }
  }

  async function save(criterionId, item) {
    try {
      onDecided(clip.docId, await decideItem(clip, criterionId, item, assessorUid))
    } catch (e) {
      onError(e.message || String(e))
    }
  }

  return (
    <article className="clip">
      <div className="clip-grid">
        <div>
          {url ? (
            <video ref={videoRef} src={url} controls playsInline preload="metadata" />
          ) : (
            <p className="muted">Video not available ({clip.uploadError || 'no file'})</p>
          )}
          <IntegrityBadge clip={clip} hashCheck={hash} onCheckHash={url && clip.sha256 ? checkHash : null} />
        </div>
        <div>
          <AnalysisView analysis={clip.analysis} onSeek={seek} toSeconds={toSeconds} hideMatches />
          <ul className="items">
            {reviewItems(clip).map((item) => (
              <ReviewItem
                key={item.criterionId}
                item={item}
                decision={itemDecision(clip, item.criterionId)}
                legacy={Boolean(clip.decision && !clip.decision.items)}
                language={profile?.language || 'en'}
                onSeek={seek}
                onSave={(d) => save(item.criterionId, d)}
              />
            ))}
          </ul>
        </div>
      </div>
    </article>
  )
}

function ReviewItem({ item, decision, legacy, language, onSeek, onSave }) {
  const [mode, setMode] = useState('idle') // idle | reject | preview
  const [codes, setCodes] = useState([])
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const [method, setMethod] = useState('')
  const [busy, setBusy] = useState(false)
  const { criterion, matches, target } = item

  const toggle = (code) => setCodes((cs) => (cs.includes(code) ? cs.filter((c) => c !== code) : [...cs, code]))

  async function run(fn) {
    setBusy(true)
    try { await fn() } finally { setBusy(false) }
  }

  const approve = () => run(() => onSave({ status: 'approved', reason: '', reasonCodes: [], workerMessage: '', workerLanguage: language }))
  const undo = () => run(() => onSave(null))

  const preview = () =>
    run(async () => {
      const r = await composeRetake({ codes, note, criterion, language, reasons: REJECT_REASONS })
      setMessage(r.text)
      setMethod(r.method)
      setMode('preview')
    })

  const send = () =>
    run(async () => {
      await onSave({
        status: 'rejected',
        reason: englishReason(codes, note),
        reasonCodes: codes,
        workerMessage: message.trim(),
        workerLanguage: language,
      })
      setMode('idle')
    })

  return (
    <li className={`item item-${decision?.status || 'pending'}`}>
      <div className="row gap top">
        <div>
          <b>{criterion.id}</b> {target && <span className="pill pill-target">asked for</span>}
          <div className="small">{criterion.text}</div>
        </div>
        {decision && <StatusPill status={decision.status} />}
      </div>

      {matches.length ? (
        matches.map((m, i) => (
          <div key={i} className="evidence">
            <button type="button" className="stamp" onClick={() => onSeek(toSeconds(m.start))}>
              ▶ {m.start}–{m.end}
            </button>{' '}
            <span className={`pill pill-${m.strength === 'strong' ? 'covered' : 'weak'}`}>
              {m.strength} {Math.round((m.confidence || 0) * 100)}%
            </span>{' '}
            {m.evidence}
          </div>
        ))
      ) : (
        <p className="small warn">Gemini found no evidence for this criterion in the clip. Watch it before deciding.</p>
      )}

      {decision ? (
        <div className="small decided">
          {decision.status === 'rejected' && (
            <>
              <div><b>Reason:</b> {decision.reason}</div>
              {decision.workerMessage && <div lang={decision.workerLanguage}><b>Sent to worker:</b> {decision.workerMessage}</div>}
            </>
          )}
          {!legacy && <button className="link small" disabled={busy} onClick={undo}>Change decision</button>}
        </div>
      ) : mode === 'idle' ? (
        <div className="row gap start">
          <button className="btn btn-small" disabled={busy} onClick={approve}>Approve</button>
          <button className="btn btn-small danger" disabled={busy} onClick={() => setMode('reject')}>Reject…</button>
        </div>
      ) : mode === 'reject' ? (
        <div className="decide">
          <div className="chips">
            {REJECT_REASONS.map((r) => (
              <button key={r.code} type="button" className={`chip pick ${codes.includes(r.code) ? 'on' : ''}`} onClick={() => toggle(r.code)}>
                {r.label}
              </button>
            ))}
          </div>
          <textarea rows={2} placeholder="Note to the worker (English, optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="row gap start">
            <button className="btn btn-small danger" disabled={busy || (!codes.length && !note.trim())} onClick={preview}>
              {busy ? 'Writing…' : `Preview message in ${LANGUAGE_NAMES[language] || 'English'}`}
            </button>
            <button className="link small" onClick={() => setMode('idle')}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="decide">
          <p className="small muted">
            Re-take request the worker will see
            {method === 'gemini' ? ' (note translated by Gemini, please check)' : method === 'english-note' ? ' (translation failed: note left in English)' : ''}:
          </p>
          <textarea rows={3} lang={language} value={message} onChange={(e) => setMessage(e.target.value)} />
          <div className="row gap start">
            <button className="btn btn-small danger" disabled={busy || !message.trim()} onClick={send}>Send re-take request</button>
            <button className="link small" onClick={() => setMode('reject')}>Back</button>
          </div>
        </div>
      )}
    </li>
  )
}
