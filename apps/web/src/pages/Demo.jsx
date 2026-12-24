// Demo screen for judges: pick a task, drop a clip, watch it go through the real pipeline
// (hash -> upload -> Gemini -> NCS mapping). Uses the same API path as the camera, with
// source "upload", so every result is marked "Uploaded: not verified" and no spoken code is expected.
// Team only: behind the dev switch (?dev=1), and the server takes uploads from assessors and admins only.
// Candidates must film in the app (Record.jsx).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { checklistFor, criteria as allCriteriaOf, findCriterion, instructionFor, setActiveTrade, t, TRADES } from '../lib/checklist'
import { checkAndSave, startTake } from '../lib/evidence'
import { MAX_INLINE_BYTES } from '../lib/recorder'
import { devUploadEnabled } from '../lib/integrity'
import AnalysisView from '../components/AnalysisView'
import { isCovered } from '@pos/shared/analysis'
import './Demo.css'

const STAGES = [
  { id: 'hash', label: 'Fingerprint', note: 'SHA-256 of the exact file' },
  { id: 'upload', label: 'Secure upload', note: 'One-time signed URL' },
  { id: 'analyze', label: 'Gemini watches', note: 'Every second of the clip' },
  { id: 'done', label: 'Mapped to NCS', note: 'Units and criteria' },
]

const mb = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`

function videoDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.src = URL.createObjectURL(file)
    v.onloadedmetadata = () => { resolve(Math.round(v.duration || 0)); URL.revokeObjectURL(v.src) }
    v.onerror = () => { resolve(0); URL.revokeObjectURL(v.src) }
  })
}

function ScoreRing({ value, status }) {
  const r = 52
  const c = 2 * Math.PI * r
  const [shown, setShown] = useState(0)
  useEffect(() => { const id = requestAnimationFrame(() => setShown(value)); return () => cancelAnimationFrame(id) }, [value])
  return (
    <div className={`ring ring-${status}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r={r} className="ring-track" />
        <circle cx="60" cy="60" r={r} className="ring-bar" strokeDasharray={c} strokeDashoffset={c * (1 - shown / 100)} />
      </svg>
      <div className="ring-text">
        <strong>{value}</strong>
        <small>/ 100</small>
      </div>
    </div>
  )
}

export default function Demo({ profile }) {
  const { user } = useAuth()
  const [trade, setTrade] = useState(profile?.trade || TRADES[0].id)
  setActiveTrade(trade)
  const tasks = useMemo(() => allCriteriaOf.filter((c) => c.filmable), [trade]) // eslint-disable-line react-hooks/exhaustive-deps
  const [critId, setCritId] = useState(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [duration, setDuration] = useState(0)
  const [drag, setDrag] = useState(false)
  const [stage, setStage] = useState(null) // null | hash | upload | analyze | done | error
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const inputRef = useRef(null)
  const criterion = critId ? findCriterion(critId) : null
  const lang = 'en'
  const allowed = devUploadEnabled()

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])
  useEffect(() => {
    if (!stage || stage === 'done' || stage === 'error') return
    const start = Date.now()
    const id = setInterval(() => setElapsed((Date.now() - start) / 1000), 200)
    return () => clearInterval(id)
  }, [stage === null || stage === 'done' || stage === 'error']) // eslint-disable-line react-hooks/exhaustive-deps

  async function pick(f) {
    if (!f) return
    if (!f.type.startsWith('video/')) return setError('That is not a video file.')
    setError('')
    setResult(null)
    setStage(null)
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setDuration(await videoDuration(f))
  }

  async function run() {
    setError('')
    setResult(null)
    setElapsed(0)
    try {
      setStage('hash')
      const take = await startTake(criterion, 'upload')
      const out = await checkAndSave({
        take, blob: file, mimeType: file.type || 'video/mp4', durationSec: duration, gpsArea: null,
        criterion, profile, uid: user.uid, onStage: setStage,
      })
      setResult(out)
      setStage('done')
    } catch (e) {
      setError(e.message || String(e))
      setStage('error')
    }
  }

  function reset() {
    setFile(null)
    setPreview('')
    setResult(null)
    setStage(null)
    setError('')
  }

  const tooBig = file && file.size > MAX_INLINE_BYTES
  const busy = stage && stage !== 'done' && stage !== 'error'
  const stageIndex = STAGES.findIndex((s) => s.id === stage)
  const target = result?.analysis?.matches?.find((m) => m.criterion_id === critId)
  const usable = result?.analysis?.quality?.usable !== false
  const score = target && usable ? Math.round((target.confidence || 0) * 100) : 0
  const status = !target || !usable ? 'missing' : isCovered(target, result.analysis) ? 'covered' : 'weak'
  const STATUS_TEXT = { covered: 'Covered', weak: 'Partly shown', missing: 'Not shown' }

  if (!allowed) {
    return (
      <main className="page">
        <section className="card warn-card">
          <p>The demo upload is behind the developer switch. Open <code>/demo?dev=1</code> once on this device.</p>
          <Link to="/">Back</Link>
        </section>
      </main>
    )
  }

  return (
    <main className="page wide demo">
      <header className="row">
        <Link to="/" className="muted">← Home</Link>
        <div className="trade-switch" role="tablist">
          {TRADES.map((tr) => (
            <button
              key={tr.id}
              role="tab"
              aria-selected={trade === tr.id}
              className={trade === tr.id ? 'on' : ''}
              disabled={busy}
              onClick={() => { setTrade(tr.id); setCritId(null); reset() }}
            >
              {t(tr.name, 'en').split(' (')[0]}
            </button>
          ))}
        </div>
      </header>

      <h1 className="demo-title">bluetick <span>live check</span></h1>
      <p className="muted">
        {t(checklistFor(trade).trade.name, 'en')} · NVQ Level {checklistFor(trade).trade.nvq_level}. Pick a task, drop a clip, and Gemini maps
        what it sees to the National Competency Standard.
      </p>

      <section className="demo-step">
        <h2><span className="num">1</span> Task</h2>
        <div className="task-grid">
          {tasks.map((c) => (
            <button key={c.id} className={`task ${critId === c.id ? 'on' : ''}`} disabled={busy} onClick={() => { setCritId(c.id); setResult(null); setStage(null) }}>
              <span className="task-unit">{c.unitId}</span>
              <span>{instructionFor(c, lang).show}</span>
            </button>
          ))}
        </div>
      </section>

      <section className={`demo-step ${criterion ? '' : 'dim'}`}>
        <h2><span className="num">2</span> Clip</h2>
        {!file ? (
          <label
            className={`drop ${drag ? 'over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]) }}
          >
            <span className="drop-icon">🎬</span>
            <strong>Drop a video here</strong>
            <span className="muted small">or click to choose · up to {mb(MAX_INLINE_BYTES)}, short clips work best</span>
            <input ref={inputRef} type="file" accept="video/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        ) : (
          <div className="clip-card">
            <video src={preview} muted loop autoPlay playsInline />
            <div>
              <p><b>{file.name}</b></p>
              <p className="muted small">{mb(file.size)} · {fmt(duration)}</p>
              {tooBig && <p className="warn small">Too large. Use a shorter or lower-quality clip.</p>}
              <button className="link" onClick={reset} disabled={busy}>Change clip</button>
            </div>
          </div>
        )}
        {error && !busy && <p className="warn">{error}</p>}
      </section>

      <section className={`demo-step ${criterion && file ? '' : 'dim'}`}>
        <h2><span className="num">3</span> Check</h2>
        {!stage && (
          <button className="btn big" disabled={!criterion || !file || tooBig} onClick={run}>
            Analyse with Gemini
          </button>
        )}
        {stage && (
          <ol className="pipeline">
            {STAGES.map((s, i) => {
              const state = stage === 'error' ? (i < Math.max(stageIndex, 0) ? 'ok' : 'idle') : i < stageIndex || stage === 'done' ? 'ok' : i === stageIndex ? 'active' : 'idle'
              return (
                <li key={s.id} className={`stage ${state}`}>
                  <span className="dot">{state === 'ok' ? '✓' : i + 1}</span>
                  <span><b>{s.label}</b><small>{s.note}</small></span>
                </li>
              )
            })}
          </ol>
        )}
        {busy && <p className="muted small center-text">{elapsed.toFixed(0)} s · Gemini usually takes 10 to 40 s</p>}
        {stage === 'error' && <button className="btn" onClick={run}>Try again</button>}
      </section>

      {result && (
        <section className="demo-result card">
          <div className="result-head">
            <ScoreRing value={score} status={status} />
            <div>
              <p className="muted small">{critId}</p>
              <h2 className={`status-${status}`}>{STATUS_TEXT[status]}</h2>
              <p>{criterion.text}</p>
              <div className="badge badge-unverified">Uploaded: not verified</div>
            </div>
          </div>
          <AnalysisView analysis={result.analysis} />
          <div className="row gap start">
            <button className="btn" onClick={reset}>Try another clip</button>
          </div>
        </section>
      )}
    </main>
  )
}
