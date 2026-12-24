import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { getProfile, submittedClipsFor } from '../lib/clips'
import { checklistFor, t, unitCriteria } from '../lib/checklist'
import { LANGUAGE_NAMES } from '../lib/gemini'
import { approvedByCriterion } from '../lib/review'
import { downloadSheetsAsPdf } from '../lib/portfolioPdf'
import Icon from '../components/Icon'
import './Export.css'

// Step 9: evidence portfolio, laid out like the NVQ RPL evidence portfolio
// (cover with candidate details, one evidence table per unit, assessor sign-off).
// Rendered as HTML so Sinhala and Tamil are shaped by the browser, then captured
// page by page into a PDF. A unit exports as soon as it has approved evidence.
// `preview` (dev-only /preview/portfolio*): { uid, clips, profile } instead of loading from Firestore.
export default function Export({ preview = null }) {
  const params0 = useParams()
  const uid = preview?.uid || params0.uid
  const [params, setParams] = useSearchParams()
  const { user, claims } = useAuth()
  const [clips, setClips] = useState(preview?.clips || null)
  const [profile, setProfile] = useState(preview ? preview.profile || null : undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [today] = useState(() => new Date())
  const sheetsRef = useRef(null)
  const isAssessor = Boolean(preview?.assessor) || claims.app_role === 'assessor'
  const onlyUnit = params.get('unit') || ''

  useEffect(() => {
    if (preview) return
    submittedClipsFor(uid).then(setClips).catch((e) => setError(e.message))
    getProfile(uid).then(setProfile).catch(() => setProfile(null))
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps

  const back = preview?.back || (isAssessor ? '/assessor' : '/')

  if (error) {
    return (
      <main className="wash">
        <div className="page">
          <div className="topnav">
            <Link className="icon-btn back" to={back} aria-label="Back"><Icon name="chevron-left" /></Link>
          </div>
          <div className="banner danger" role="alert" style={{ marginTop: 'var(--space-6)' }}>
            <Icon name="alert" size={20} />
            <div className="body small">{error}</div>
          </div>
        </div>
      </main>
    )
  }

  if (!clips || profile === undefined) {
    return (
      <main className="page wide stack" aria-busy="true" aria-label="Loading evidence portfolio">
        <div className="skeleton" style={{ height: 48, width: 240 }} />
        <div className="skeleton" style={{ height: 84 }} />
        <div className="skeleton" style={{ height: 420 }} />
      </main>
    )
  }

  const checklist = checklistFor(profile?.trade) // the candidate's own trade
  const units = checklist.units
    .map((u) => ({ unit: u, rows: approvedByCriterion(clips, u.id), all: unitCriteria(u.id) }))
    .filter((u) => u.rows.length)
  const shown = onlyUnit ? units.filter((u) => u.unit.id === onlyUnit) : units
  const portfolioId = `POS-${uid.slice(0, 6).toUpperCase()}-${today.toISOString().slice(0, 10).replaceAll('-', '')}`
  const lang = profile?.language || 'si'
  const assessorName = isAssessor ? user.displayName || '' : ''

  async function download() {
    setBusy(true)
    try {
      const name = `evidence-portfolio-${portfolioId}${onlyUnit ? `-${onlyUnit}` : ''}.pdf`
      await downloadSheetsAsPdf(sheetsRef.current, { fileName: name, footer: `${portfolioId} · Pre-assessment evidence, not an NVQ certificate` })
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setBusy(false)
    }
  }

  const acceptedCount = units.reduce((n, u) => n + u.rows.length, 0)
  const totalCount = units.reduce((n, u) => n + u.all.length, 0)

  return (
    <main className="wash export">
      <div className="page wide">
        <div className="no-print">
          <div className="topnav">
            <Link className="icon-btn back" to={back} aria-label="Back"><Icon name="chevron-left" /></Link>
          </div>

          <header className="pf-head">
            <p className="slot-kicker">{t(checklist.trade.name, 'en')} · NVQ {checklist.trade.nvq_level}</p>
            <h1 className="page-title">Evidence <span className="accent">portfolio</span></h1>
            <p className="page-lead">
              {isAssessor ? 'Accepted evidence for this candidate, laid out for RPL.' : 'Clips your assessor accepted, laid out for your RPL assessment.'}
            </p>
          </header>

          {!units.length ? (
            <div className="pf-empty">
              <span className="icon-orb" aria-hidden="true"><Icon name="doc" size={28} /></span>
              <h2 className="rec-title">No accepted evidence yet</h2>
              <p className="page-lead">Units appear here once the assessor accepts at least one clip.</p>
              <Link className="btn dark cta" to={back}>{isAssessor ? 'Back to the desk' : 'Back to home'}</Link>
            </div>
          ) : (
            <>
              <div className="pf-stats">
                <div><b>{acceptedCount}</b><span>criteria accepted</span></div>
                <div><b>{units.length}</b><span>{units.length === 1 ? 'unit' : 'units'} with evidence</span></div>
                <div><b>{totalCount - acceptedCount}</b><span>still to show</span></div>
              </div>

              <div className="pf-controls">
                <label className="pf-field">
                  <span className="section-label">Include</span>
                  <select
                    className="select"
                    value={onlyUnit}
                    onChange={(e) => setParams(e.target.value ? { unit: e.target.value } : {})}
                  >
                    <option value="">All accepted units ({units.length})</option>
                    {units.map((u) => (
                      <option key={u.unit.id} value={u.unit.id}>{u.unit.id} · {t(u.unit.title, 'en')}</option>
                    ))}
                  </select>
                </label>
                <div className="pf-actions">
                  <button type="button" className="btn dark cta" disabled={busy || !shown.length} onClick={download}>
                    {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="download" size={20} />}
                    {busy ? 'Making PDF…' : 'Download PDF'}
                  </button>
                  <button type="button" className="btn secondary cta" disabled={!shown.length} onClick={() => window.print()}>
                    Print
                  </button>
                </div>
                <p className="form-hint">Pre-assessment evidence, not an NVQ certificate. The practical test and interview still apply.</p>
              </div>

              <div className="home-section pf-preview-head">
                <div className="head">
                  <h2 className="section-label">Preview</h2>
                  <span className="count">{shown.length + 1} pages</span>
                </div>
              </div>
            </>
          )}
        </div>

      {shown.length > 0 && (
        <div className="sheets" ref={sheetsRef}>
          <Cover
            profile={profile}
            uid={uid}
            units={shown}
            portfolioId={portfolioId}
            today={today}
            lang={lang}
          />
          {shown.map((u) => (
            <UnitSheet key={u.unit.id} {...u} lang={lang} assessorName={assessorName} />
          ))}
        </div>
      )}
      </div>
    </main>
  )
}

const T = {
  rpl: { en: 'Recognition of Prior Learning (RPL)', si: 'පූර්ව ඉගෙනුම් පිළිගැනීම', ta: 'முன் கற்றல் அங்கீகாரம்' },
  title: { en: 'Evidence Portfolio', si: 'සාක්ෂි ගොනුව', ta: 'சான்றுக் கோப்புறை' },
  declare: {
    en: 'I declare that the video evidence in this portfolio shows my own work, recorded at my workplace.',
    si: 'මෙම ගොනුවේ ඇති වීඩියෝ සාක්ෂි මගේ සේවා ස්ථානයේදී රූගත කළ මගේම වැඩ බව මම ප්‍රකාශ කරමි.',
    ta: 'இந்தக் கோப்புறையில் உள்ள வீடியோ சான்றுகள் எனது பணியிடத்தில் பதிவு செய்யப்பட்ட எனது சொந்த வேலை என்று நான் உறுதியளிக்கிறேன்.',
  },
}

const fmtDate = (d) => (d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '')
const tsDate = (ts) => (ts?.toDate ? ts.toDate() : null)

function Cover({ profile, uid, units, portfolioId, today, lang }) {
  const checklist = checklistFor(profile?.trade)
  const accepted = units.reduce((n, u) => n + u.rows.length, 0)
  const total = units.reduce((n, u) => n + u.all.length, 0)
  return (
    <section className="sheet cover">
      <div className="band" data-break>
        <div>{T.rpl.en}</div>
        <div className="local">{T.rpl.si} · {T.rpl.ta}</div>
      </div>
      <h1 className="doc-title" data-break>
        {T.title.en}
        <span className="local">{T.title.si} · {T.title.ta}</span>
      </h1>
      <p className="trade" data-break>
        National Vocational Qualification · {t(checklist.trade.name, 'en')} · NVQ Level {checklist.trade.nvq_level}
        <span className="local">{t(checklist.trade.name, lang === 'en' ? 'si' : lang)}</span>
      </p>

      <h2 data-break>1. Candidate details</h2>
      <table className="kv" data-break>
        <tbody>
          <tr><th>Name of candidate</th><td>{profile?.name || <span className="blank" />}</td></tr>
          <tr><th>NIC number</th><td><span className="blank" /></td></tr>
          <tr><th>Address</th><td><span className="blank" /></td></tr>
          <tr><th>Occupation applied for</th><td>{t(checklist.trade.name, 'en')}, NVQ Level {checklist.trade.nvq_level}</td></tr>
          <tr><th>Experience (self-declared)</th><td>{profile?.yearsExperience ?? '-'} years</td></tr>
          <tr><th>Language of the candidate</th><td>{LANGUAGE_NAMES[profile?.language] || 'English'}</td></tr>
          <tr><th>Portfolio reference</th><td>{portfolioId} <span className="muted">({uid.slice(0, 8)})</span></td></tr>
          <tr><th>Date prepared</th><td>{fmtDate(today)}</td></tr>
        </tbody>
      </table>

      <h2 data-break>2. Units with accepted evidence</h2>
      <table className="grid" data-break>
        <thead>
          <tr><th>Unit</th><th>Title</th><th className="num">Criteria accepted</th></tr>
        </thead>
        <tbody>
          {units.map((u) => (
            <tr key={u.unit.id}>
              <td>{u.unit.id}</td>
              <td>{t(u.unit.title, 'en')}<div className="local">{t(u.unit.title, lang === 'en' ? 'si' : lang)}</div></td>
              <td className="num">{u.rows.length} / {u.all.length}</td>
            </tr>
          ))}
          <tr className="total"><td colSpan={2}>Total</td><td className="num">{accepted} / {total}</td></tr>
        </tbody>
      </table>

      <div className="notice" data-break>
        <b>Status of this document.</b> Pre-assessment evidence gathered with the bluetick app and reviewed by an NVQ
        assessor. It is not an NVQ certificate. The RPL practical test and interview still apply. {checklist.source.what_works_today_note}
      </div>

      <h2 data-break>3. Candidate declaration</h2>
      <p data-break>
        {T.declare.en}
        {lang !== 'en' && <span className="local block">{T.declare[lang]}</span>}
      </p>
      <div className="sign" data-break>
        <div>Signature of candidate<span className="line" /></div>
        <div>Date<span className="line" /></div>
      </div>
    </section>
  )
}

function UnitSheet({ unit, rows, all, lang, assessorName }) {
  const accepted = new Set(rows.map((r) => r.criterion.id))
  const gaps = all.filter((c) => !accepted.has(c.id))
  return (
    <section className="sheet unit">
      <header className="unit-head" data-break>
        <div className="code">{unit.id}</div>
        <div>
          <div className="unit-title">{t(unit.title, 'en')}</div>
          <div className="local">{t(unit.title, lang === 'en' ? 'si' : lang)}</div>
        </div>
      </header>
      <p className="small" data-break>
        Evidence type: video recorded at the workplace (direct evidence of performance). Times are mm:ss into each clip.
      </p>

      <table className="grid evidence">
        <thead data-break>
          <tr>
            <th style={{ width: '27%' }}>Performance criterion</th>
            <th>Evidence observed</th>
            <th style={{ width: '24%' }}>Integrity</th>
            <th style={{ width: '13%' }}>Assessor</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ criterion, evidence }) =>
            evidence.map(({ clip, matches, decision }, i) => (
              <tr key={`${criterion.id}-${clip.docId}`} data-break>
                {i === 0 && (
                  <td rowSpan={evidence.length}>
                    <b>{criterion.id}</b>
                    <div>{criterion.text}</div>
                    {lang !== 'en' && criterion.label?.[lang] && <div className="local">{criterion.label[lang]}</div>}
                  </td>
                )}
                <td>
                  <div className="ref">Clip V-{(clip.clipId || clip.docId).slice(0, 6).toUpperCase()} · {fmtDate(tsDate(clip.recordedAt))}</div>
                  {matches.length ? (
                    matches.map((m, j) => (
                      <div key={j}><span className="time">{m.start}–{m.end}</span> {m.evidence}</div>
                    ))
                  ) : (
                    <div>Accepted by the assessor after watching the clip.</div>
                  )}
                  {clip.analysis?.why_explanation?.present && (
                    <div><span className="time">{clip.analysis.why_explanation.start}–{clip.analysis.why_explanation.end}</span> Why: {clip.analysis.why_explanation.summary}</div>
                  )}
                </td>
                <td className="small">
                  {clip.verified && clip.source === 'in-app' ? (
                    <>
                      <div>Recorded in the app</div>
                      <div>Code {clip.spokenCode} {clip.analysis?.quality?.spoken_code_match ? 'heard' : 'not heard'}</div>
                      <div>{clip.gpsArea?.label || 'Area not shared'}</div>
                      <div className="hash">SHA-256 {clip.sha256?.slice(0, 16)}…</div>
                      <div className="muted">unchanged since recorded in the app</div>
                      {!clip.serverChecks && <div className="unverified">Not checked by the server</div>}
                      {clip.analysis?.quality?.continuity === 'cut_suspected' && <div className="unverified">Possible cut in the video</div>}
                    </>
                  ) : (
                    <b className="unverified">Uploaded: not verified</b>
                  )}
                </td>
                <td className="small">
                  <b>Accepted</b>
                  <div>{fmtDate(decision.at ? new Date(decision.at) : null)}</div>
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>

      {gaps.length > 0 && (
        <div className="gaps" data-break>
          <b>Not yet evidenced in this unit ({gaps.length}):</b> {gaps.map((c) => c.id).join(', ')}. To be covered in the practical test or interview.
        </div>
      )}

      <div className="signoff" data-break>
        <div className="comments">Assessor's comments</div>
        <div className="sign">
          <div>Name of assessor<span className="line">{assessorName}</span></div>
          <div>Signature<span className="line" /></div>
          <div>Date<span className="line" /></div>
        </div>
      </div>
    </section>
  )
}
