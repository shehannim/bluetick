import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { decideItem, getProfile, submittedClipsFor } from '../lib/clips'
import { playbackUrlFor } from '../lib/evidence'
import { usePlaybackLink } from '../lib/usePlaybackLink'
import { composeRetake, LANGUAGE_NAMES } from '../lib/gemini'
import { checklistFor, findUnit, t } from '../lib/checklist'
import { toSeconds } from '../lib/coverage'
import { sha256Hex } from '../lib/integrity'
import { isManipulated } from '@pos/shared/analysis'
import { englishReason, itemDecision, REJECT_REASONS, reviewItems, rollup } from '../lib/review'
import { candidateRef, firstChar, fmtDay, itemCounts, tsMillis } from '../lib/assessor'
import AnalysisView from '../components/AnalysisView'
import Icon from '../components/Icon'
import IntegrityBadge from '../components/IntegrityBadge'
import StatusPill from '../components/StatusPill'

const clipRef = (c) => `V-${(c.clipId || c.docId).slice(0, 6).toUpperCase()}`

// One candidate. Left: the clip playing, its integrity facts and the list of clips.
// Right: a conversation about the selected clip — the worker's clip, Gemini's pre-check,
// one card per criterion, your decisions as replies, and a composer for the active criterion.
// Keys: J/K move between criteria (across clips), A approve, R reject.
// `preview` (dev-only): { uid, clips, profile, back }. Decisions stay in memory.
export default function AssessorCandidate({ preview = null }) {
  const params = useParams()
  const uid = preview?.uid || params.uid
  const { user, claims } = useAuth()
  const isAssessor = Boolean(preview) || claims.app_role === 'assessor'
  const back = preview?.back || '/assessor'
  const ownClips = !preview && uid === user?.uid // nobody decides their own clips; the Firestore rules refuse it too

  const [clips, setClips] = useState(preview?.clips || null)
  const [profile, setProfile] = useState(preview?.profile)
  const [activeKey, setActiveKey] = useState('')
  const [error, setError] = useState('')
  const [hashes, setHashes] = useState({}) // docId -> 'checking' | 'match' | 'changed' | 'error'
  const [composer, setComposer] = useState(null) // { key, mode: 'reject' | 'preview', codes, note, message, method }
  const [busy, setBusy] = useState(false)
  const cardRefs = useRef({})
  const threadRef = useRef(null)

  useEffect(() => {
    if (preview || !isAssessor) return
    submittedClipsFor(uid).then(setClips).catch((e) => setError(e.message))
    getProfile(uid).then(setProfile).catch(() => setProfile(null))
  }, [uid, isAssessor]) // eslint-disable-line react-hooks/exhaustive-deps

  // Clips in checklist order (unit), then oldest first; one key per criterion to review.
  const unitOrder = useMemo(() => Object.fromEntries(checklistFor(profile?.trade).units.map((u, i) => [u.id, i])), [profile?.trade])
  const ordered = useMemo(
    () => [...(clips || [])].sort((a, b) => (unitOrder[a.unitId] ?? 99) - (unitOrder[b.unitId] ?? 99) || tsMillis(a.recordedAt) - tsMillis(b.recordedAt)),
    [clips, unitOrder],
  )
  const itemKeys = useMemo(() => ordered.flatMap((c) => reviewItems(c).map((i) => `${c.docId}:${i.criterionId}`)), [ordered])
  const firstOpen = itemKeys.find((k) => {
    const [docId, id] = k.split(':')
    return !itemDecision(ordered.find((c) => c.docId === docId), id)
  })
  const currentKey = itemKeys.includes(activeKey) ? activeKey : firstOpen || itemKeys[0] || ''
  const clip = ordered.find((c) => c.docId === currentKey.split(':')[0]) || ordered[0]
  const items = clip ? reviewItems(clip) : []
  const activeItem = items.find((i) => `${clip.docId}:${i.criterionId}` === currentKey)
  const activeDecision = activeItem && itemDecision(clip, activeItem.criterionId)
  const language = profile?.language || 'en'
  const draft = composer?.key === currentKey ? composer : null
  const counts = itemCounts(ordered)
  const unit = clip && findUnit(clip.unitId)
  const targetItem = items.find((i) => i.target) || items[0]
  const decidedHere = clip ? items.filter((i) => itemDecision(clip, i.criterionId)).length : 0
  const approvedItem = { status: 'approved', reason: '', reasonCodes: [], workerMessage: '', workerLanguage: language }

  const { url, seek, videoProps } = usePlaybackLink(clip)

  // Keep the active criterion card in view inside the thread.
  // With the re-take form open, bring its buttons into view too.
  useEffect(() => {
    cardRefs.current[currentKey]?.scrollIntoView({ block: draft ? 'end' : 'nearest' })
  }, [currentKey, draft?.mode]) // eslint-disable-line react-hooks/exhaustive-deps

  async function checkHash() {
    const id = clip.docId
    setHashes((h) => ({ ...h, [id]: 'checking' }))
    try {
      const res = await fetch(await playbackUrlFor(clip)) // a new link: the one in the player may have run out
      if (!res.ok) throw new Error('Could not fetch the video')
      const blob = await res.blob()
      const result = (await sha256Hex(blob)) === clip.sha256 ? 'match' : 'changed'
      setHashes((h) => ({ ...h, [id]: result }))
    } catch {
      setHashes((h) => ({ ...h, [id]: 'error' }))
    }
  }

  // Save one decision (null = undo). Preview pages keep it in memory only.
  async function save(target, criterionId, item) {
    setBusy(true)
    try {
      let decision
      if (preview) {
        const all = { ...(target.decision?.items || {}) }
        if (item) all[criterionId] = { ...item, at: new Date().toISOString(), by: user.uid }
        else delete all[criterionId]
        decision = { ...target.decision, items: all }
      } else {
        decision = await decideItem(target, criterionId, item, user.uid)
      }
      setClips((list) => list.map((c) => (c.docId === target.docId ? { ...c, decision } : c)))
      setComposer(null)
      return true
    } catch (e) {
      setError(e.message || String(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  const approve = () => activeItem && save(clip, activeItem.criterionId, approvedItem)
  const startReject = (key = currentKey) => {
    setActiveKey(key)
    setComposer({ key, mode: 'reject', codes: [], note: '', message: '', method: '' })
  }
  const edit = (patch) => setComposer((c) => ({ ...c, ...patch }))

  async function previewMessage() {
    setBusy(true)
    try {
      const r = await composeRetake({ codes: draft.codes, note: draft.note, criterion: activeItem.criterion, language, reasons: REJECT_REASONS })
      edit({ mode: 'preview', message: r.text, method: r.method })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  const sendRetake = (message = draft.message) =>
    save(clip, activeItem.criterionId, {
      status: 'rejected',
      reason: englishReason(draft.codes, draft.note),
      reasonCodes: draft.codes,
      workerMessage: message.trim(),
      workerLanguage: language,
    })

  // Send straight away: write the worker's message (translated if needed) and save it.
  async function sendNow() {
    setBusy(true)
    let text = ''
    try {
      text = (await composeRetake({ codes: draft.codes, note: draft.note, criterion: activeItem.criterion, language, reasons: REJECT_REASONS })).text
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
    if (text.trim()) await sendRetake(text)
  }

  // Keyboard: J/K move, A approve, R reject. No animation on keyboard actions.
  useEffect(() => {
    function onKeyDown(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !itemKeys.length) return
      const key = e.key.toLowerCase()
      const idx = itemKeys.indexOf(currentKey)
      if (key === 'j' || key === 'k') {
        e.preventDefault()
        setActiveKey(itemKeys[key === 'j' ? Math.min(itemKeys.length - 1, idx + 1) : Math.max(0, idx - 1)])
      } else if (key === 'a' && !ownClips && activeItem && !activeDecision && !draft && !busy) {
        e.preventDefault()
        approve()
      } else if (key === 'r' && !ownClips && activeItem && !activeDecision && !draft) {
        e.preventDefault()
        startReject()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (!isAssessor) {
    return (
      <main className="page stack">
        <div className="banner danger" role="alert">
          <Icon name="alert" size={20} />
          <div className="body"><strong>Assessor access only</strong></div>
        </div>
      </main>
    )
  }

  const name = profile?.name || uid.slice(0, 8)

  return (
    <div className="desk as-shell as-review-page">
      <header className="as-topbar">
        <Link className="icon-btn" to={back} aria-label="Back to candidates"><Icon name="chevron-left" size={18} /></Link>
        <span className="as-avatar lg" aria-hidden="true">{firstChar(name)}</span>
        <div className="as-who">
          <h1>{name}</h1>
          <p>
            <span className="as-ref">{candidateRef(uid)}</span>
            {profile && <> · Writes in {LANGUAGE_NAMES[profile.language] || 'English'} · {profile.yearsExperience ?? '?'} yrs experience</>}
          </p>
        </div>
        <div className="as-chips" aria-label="This candidate">
          <span className="as-chip brand"><b>{counts.pending}</b> to review</span>
          <span className="as-chip success"><b>{counts.approved}</b> approved</span>
          <span className="as-chip warning"><b>{counts.rejected}</b> sent back</span>
        </div>
        <span className="as-keys xsmall muted">
          <span className="kbd">J</span> <span className="kbd">K</span> move · <span className="kbd">A</span> approve · <span className="kbd">R</span> reject
        </span>
        <Link className="btn secondary sm" to={preview?.portfolio || `/export/${uid}`}>
          <Icon name="download" size={16} />Portfolio PDF
        </Link>
      </header>

      {error && (
        <div className="banner danger as-error" role="alert"><Icon name="alert" size={20} /><div className="body small">{error}</div></div>
      )}

      {!clips ? (
        <div className="as-review" aria-busy="true">
          <div className="skeleton" style={{ height: 380 }} />
          <div className="skeleton" style={{ height: 520 }} />
        </div>
      ) : !clip ? (
        <div className="as-empty">
          <span className="icon-orb" aria-hidden="true"><Icon name="video" size={26} /></span>
          <h2>No clips sent yet</h2>
          <p className="muted small">This candidate has not sent any clips for review.</p>
        </div>
      ) : (
        <div className="as-review">
          {/* Left: video, integrity, clip list */}
          <section className="as-left" aria-label="Video">
            <div className="as-player">
              {url ? (
                <video key={clip.docId} {...videoProps} controls playsInline preload="metadata" />
              ) : (
                <div className="as-novideo">
                  <Icon name="video" size={28} />
                  <span>{url === null ? `Video not available (${clip.uploadError || 'no file'})` : 'Loading video…'}</span>
                </div>
              )}
            </div>
            <IntegritySummary key={clip.docId} clip={clip} hashCheck={hashes[clip.docId] || null} onCheckHash={url && clip.sha256 ? checkHash : null} />

            <div className="as-clips">
              <div className="as-clips-head">
                <h2 className="section-label">Clips</h2>
                <span className="count">{ordered.length}</span>
              </div>
              <ul>
                {ordered.map((c) => {
                  const crit = reviewItems(c).find((i) => i.target)?.criterion
                  return (
                    <li key={c.docId}>
                      <button
                        type="button"
                        aria-current={c.docId === clip.docId ? 'true' : undefined}
                        onClick={() => setActiveKey(`${c.docId}:${reviewItems(c)[0]?.criterionId}`)}
                      >
                        <span className="thumb" aria-hidden="true"><Icon name="play" size={14} /></span>
                        <span className="body">
                          <span className="title">{t(crit?.label, 'en') || crit?.text || c.criterionId}</span>
                          <span className="meta">{c.criterionId} · {clipRef(c)} · {fmtDay(c.recordedAt)}</span>
                        </span>
                        <StatusPill status={rollup(c)} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          </section>

          {/* Right: what to decide for this clip */}
          <section className="as-panel" aria-label={`Review of clip ${clipRef(clip)}`}>
            <header className="as-panel-head">
              <p className="slot-kicker">
                {clipRef(clip)} · {unit?.id} {t(unit?.title, 'en')} · Recorded {fmtDay(clip.recordedAt)}
              </p>
              <h2>{targetItem?.criterion.text || clip.criterionId}</h2>
              <div className="as-progress">
                <span className="bar" aria-hidden="true"><span style={{ width: `${items.length ? (decidedHere / items.length) * 100 : 0}%` }} /></span>
                <span className="xsmall muted num">{decidedHere} of {items.length} decided</span>
              </div>
            </header>

            <div className="as-panel-body" ref={threadRef}>
              <section className="as-block">
                <div className="as-block-head">
                  <h3 className="section-label"><Icon name="sparkle" size={14} /> AI pre-check</h3>
                  <span className="xsmall muted">Advice only. You make the decision.</span>
                </div>
                {isManipulated(clip.analysis) && (
                  <div className="banner danger" role="alert">
                    <Icon name="alert" size={20} />
                    <div className="body small">
                      <strong>This clip may be trying to influence the review. Judge only the work you see.</strong>
                      {clip.analysis.manipulation_flags.map((f, i) => (
                        <div key={i} className="cluster">
                          {f.start && (
                            <button type="button" className="stamp" onClick={() => seek(toSeconds(f.start))}>
                              <Icon name="play" size={12} />{f.start}
                            </button>
                          )}
                          <span>{f.note}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <AnalysisView analysis={clip.analysis} onSeek={seek} toSeconds={toSeconds} hideMatches />
              </section>

              <section className="as-block">
                <div className="as-block-head">
                  <h3 className="section-label">Criteria to decide</h3>
                  <span className="xsmall muted">{items.length} in this clip</span>
                </div>
                {ownClips && (
                  <div className="banner warning">
                    <Icon name="alert" size={20} />
                    <div className="body small">These are your own clips. Another assessor must decide them.</div>
                  </div>
                )}
                <div className="as-crit-list">
                  {items.map((item) => {
                    const key = `${clip.docId}:${item.criterionId}`
                    const d = itemDecision(clip, item.criterionId)
                    const isActive = key === currentKey
                    const form = composer?.key === key ? composer : null
                    return (
                      <div key={key} ref={(el) => { cardRefs.current[key] = el }}>
                        <CriterionCard item={item} decision={d} active={isActive} onActivate={() => setActiveKey(key)} onSeek={seek}>
                          {d ? (
                            <div className={`as-decision ${d.status}`}>
                              <div className="as-decision-head">
                                <Icon name={d.status === 'approved' ? 'check' : 'retake'} size={16} />
                                <b>{d.status === 'approved' ? 'Approved' : 'Re-take requested'}</b>
                                <span className="muted xsmall">{fmtDay(d.at)}</span>
                                {clip.decision?.items && !ownClips && (
                                  <button type="button" className="link xsmall" style={{ marginLeft: 'auto' }} disabled={busy} onClick={(e) => { e.stopPropagation(); save(clip, item.criterionId, null) }}>
                                    Change decision
                                  </button>
                                )}
                              </div>
                              {d.status === 'rejected' && (
                                <dl className="as-decision-body">
                                  <dt>Reason</dt>
                                  <dd>{d.reason}</dd>
                                  {d.workerMessage && d.workerMessage.trim() !== d.reason?.trim() && (
                                    <>
                                      <dt>Sent to {name} in {LANGUAGE_NAMES[d.workerLanguage] || 'English'}</dt>
                                      <dd lang={d.workerLanguage}>{d.workerMessage}</dd>
                                    </>
                                  )}
                                </dl>
                              )}
                            </div>
                          ) : ownClips ? null : !form ? (
                            <div className="as-actions">
                              <button type="button" className="btn secondary sm" disabled={busy} onClick={(e) => { e.stopPropagation(); startReject(key) }}>
                                <Icon name="retake" size={16} />Ask for a re-take{isActive && <span className="kbd">R</span>}
                              </button>
                              <button type="button" className="btn success sm" disabled={busy} onClick={(e) => { e.stopPropagation(); setActiveKey(key); save(clip, item.criterionId, approvedItem) }}>
                                <Icon name="check" size={16} />Approve{isActive && <span className="kbd on-dark">A</span>}
                              </button>
                            </div>
                          ) : form.mode === 'reject' ? (
                            <div className="as-form" onClick={(e) => e.stopPropagation()}>
                              <p className="as-form-label">What needs to change?</p>
                              <div className="cluster">
                                {REJECT_REASONS.map((r) => (
                                  <button
                                    key={r.code}
                                    type="button"
                                    className="chip-pick"
                                    aria-pressed={form.codes.includes(r.code)}
                                    onClick={() => edit({ codes: form.codes.includes(r.code) ? form.codes.filter((c) => c !== r.code) : [...form.codes, r.code] })}
                                  >
                                    {r.label}
                                  </button>
                                ))}
                              </div>
                              <textarea
                                className="textarea"
                                rows={2}
                                autoFocus
                                placeholder="Note to the worker (English, optional)…"
                                value={form.note}
                                onChange={(e) => edit({ note: e.target.value })}
                              />
                              <div className="as-form-row">
                                <button type="button" className="link small" onClick={() => setComposer(null)}>Cancel</button>
                                <div className="cluster">
                                  <button type="button" className="btn secondary sm" disabled={busy || (!form.codes.length && !form.note.trim())} onClick={previewMessage}>
                                    <Icon name="eye" size={16} />Preview{language !== 'en' ? ` in ${LANGUAGE_NAMES[language]}` : ''}
                                  </button>
                                  <button type="button" className="btn danger sm" disabled={busy || (!form.codes.length && !form.note.trim())} onClick={sendNow}>
                                    <Icon name="send" size={16} />{busy ? 'Sending…' : 'Send re-take request'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="as-form" onClick={(e) => e.stopPropagation()}>
                              <p className="as-form-label">
                                Message {name} will see
                                {form.method === 'gemini' ? ' (note translated by Gemini, please check)' : form.method === 'english-note' ? ' (translation failed: note left in English)' : ''}
                              </p>
                              <textarea className="textarea" rows={3} lang={language} value={form.message} onChange={(e) => edit({ message: e.target.value })} />
                              <div className="as-form-row">
                                <button type="button" className="link small" onClick={() => edit({ mode: 'reject' })}>Back</button>
                                <button type="button" className="btn danger sm" disabled={busy || !form.message.trim()} onClick={() => sendRetake()}>
                                  <Icon name="send" size={16} />Send re-take request
                                </button>
                              </div>
                            </div>
                          )}
                        </CriterionCard>
                      </div>
                    )
                  })}
                </div>
              </section>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

function CriterionCard({ item, decision, active, onActivate, onSeek, children }) {
  const { criterion, matches, target } = item
  return (
    <article
      className={`as-crit ${active ? 'is-active' : ''} ${decision ? `is-${decision.status}` : ''}`}
      onClick={onActivate}
    >
      <div className="as-crit-head">
        <button type="button" className="as-crit-id" onClick={onActivate} aria-pressed={active}>{criterion.id}</button>
        {target && <span className="pill pill-target no-dot">asked for</span>}
        <span style={{ marginLeft: 'auto' }}>{decision ? <StatusPill status={decision.status} /> : <span className="as-chip brand sm">to review</span>}</span>
      </div>
      <p className="as-crit-text">{criterion.text}</p>
      <div className="as-evidence">
        <span className="as-evidence-label">Evidence in the clip</span>
        {matches.length ? (
          matches.map((m, i) => (
            <div key={i} className="review-evidence">
              <button type="button" className="stamp" onClick={(e) => { e.stopPropagation(); onSeek(toSeconds(m.start)) }}>
                <Icon name="play" size={12} />
                {m.start}–{m.end}
              </button>
              <span className={`pill num pill-${m.strength === 'strong' ? 'covered' : 'weak'}`}>
                {m.strength} {Math.round((m.confidence || 0) * 100)}%
              </span>
              <span>{m.evidence}</span>
            </div>
          ))
        ) : (
          <p className="as-warn small"><Icon name="alert" size={14} /> Gemini found no evidence for this criterion. Watch the clip before deciding.</p>
        )}
      </div>
      {children}
    </article>
  )
}

// Integrity in one line when every check passed; the full card opens on click.
// Uploads and any failed check always show the full card, so a problem can't be skimmed past.
function IntegritySummary({ clip, hashCheck, onCheckHash }) {
  const q = clip.analysis?.quality || {}
  const sc = clip.serverChecks
  const inApp = clip.verified && clip.source === 'in-app'
  const failed = !inApp || !q.spoken_code_match || q.continuity === 'cut_suspected' || isManipulated(clip.analysis) ||
    !sc || !sc.hashMatches || !sc.withinTimeWindow || hashCheck === 'changed'
  const badge = <IntegrityBadge clip={clip} hashCheck={hashCheck} onCheckHash={onCheckHash} />
  if (failed) return badge
  return (
    <details className="as-integrity">
      <summary>
        <Icon name="shield" size={16} />
        <span><b>Recorded in the app</b> · all checks passed{hashCheck === 'match' ? ' · hash matches' : ''}</span>
        <span className="more">Details</span>
      </summary>
      {badge}
    </details>
  )
}
