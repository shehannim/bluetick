import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { findCriterion, instructionFor } from '../lib/checklist'
import { checkAndSave, startTake, takeUsable } from '../lib/evidence'
import { MAX_INLINE_BYTES, MAX_SECONDS, openCamera, startRecording, stopStream } from '../lib/recorder'
import { cameraSupported, getCoarseLocation, inAppBrowser } from '../lib/integrity'
import AnalysisView from '../components/AnalysisView'
import './Demo.css'
import { ui } from '../lib/ui-text'

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export default function Record({ profile }) {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const criterion = findCriterion(params.get('c'))
  const lang = profile.language || 'en'

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const recRef = useRef(null)
  const gpsRef = useRef(null)
  const takeRef = useRef(null) // { takeId, spokenCode, expiresAt, source } from src/lib/evidence.js

  // idle -> preview -> recording -> checking -> result | error
  const [phase, setPhase] = useState('idle')
  const [code, setCode] = useState('')
  const [secs, setSecs] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [facing, setFacing] = useState('environment')
  const [takeReady, setTakeReady] = useState(false)
  const [drag, setDrag] = useState(false)

  useEffect(() => () => stopStream(streamRef.current), [])

  if (!criterion) return <main className="page"><p>Unknown criterion.</p><Link to="/">Back</Link></main>
  const instr = instructionFor(criterion, lang)

  if (inAppBrowser() || !cameraSupported()) {
    return (
      <main className="page">
        <section className="card warn-card">
          <h2>Open in Chrome to film</h2>
          <p>WhatsApp and Facebook block the camera. Tap ⋮ and choose “Open in Chrome” (or Safari on iPhone).</p>
          <p>WhatsApp/Facebook තුළ කැමරාව වැඩ නොකරයි. Chrome තුළ විවෘත කරන්න.</p>
          <p>WhatsApp/Facebook-இல் கேமரா வேலை செய்யாது. Chrome-இல் திறக்கவும்.</p>
          <button className="btn" onClick={() => navigator.clipboard?.writeText(location.href)}>Copy link</button>
        </section>
      </main>
    )
  }

  async function openPreview(mode = facing) {
    setError('')
    try {
      stopStream(streamRef.current)
      const stream = await openCamera(mode)
      streamRef.current = stream
      videoRef.current.srcObject = stream
      videoRef.current.muted = true
      await videoRef.current.play()
      setPhase('preview')
      gpsRef.current = getCoarseLocation() // ask early; resolves in background
      await prepareTake()
    } catch (e) {
      setError(e.name === 'NotAllowedError' ? 'Please allow camera and microphone.' : e.message)
      setPhase('error')
    }
  }

  // Get the spoken code while the preview is open (from the server when the API is on).
  // Flipping the camera keeps the same take; a used or nearly expired one is replaced.
  async function prepareTake() {
    if (takeUsable(takeRef.current)) return setTakeReady(true)
    setTakeReady(false)
    takeRef.current = await startTake(criterion, 'in-app')
    setTakeReady(true)
  }

  async function begin() {
    if (!takeUsable(takeRef.current)) {
      try {
        await prepareTake()
      } catch (e) {
        return fail(e)
      }
    }
    const take = takeRef.current
    setCode(take.spokenCode)
    setSecs(0)
    recRef.current = startRecording(streamRef.current, { onTick: setSecs })
    setPhase('recording')
    recRef.current.done.then((out) => finish(out, take)).catch((e) => fail(e))
  }

  async function finish({ blob, mimeType, durationSec }, take) {
    stopStream(streamRef.current)
    setPhase('checking')
    try {
      if (blob.size > MAX_INLINE_BYTES) throw new Error('This take is too large. Please record a shorter one.')
      const gpsArea = take.source === 'in-app' ? await gpsRef.current : null
      const { analysis, sha256, serverChecks } = await checkAndSave({
        take, blob, mimeType, durationSec, gpsArea, criterion, profile, uid: user.uid,
      })
      setResult({ analysis, sha256, source: take.source, serverChecks })
      setPhase('result')
    } catch (e) {
      fail(e)
    }
  }

  function fail(e) {
    setError(e.message || String(e))
    setPhase('error')
  }

  // Upload a saved video instead of filming. Always marked "Uploaded: not verified".
  async function onUpload(file) {
    if (!file) return
    if (!file.type.startsWith('video/')) return fail(new Error('That is not a video file.'))
    stopStream(streamRef.current)
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.src = URL.createObjectURL(file)
    const durationSec = await new Promise((r) => { v.onloadedmetadata = () => r(Math.round(v.duration || 0)); v.onerror = () => r(0) })
    URL.revokeObjectURL(v.src)
    setCode('UPLOAD')
    try {
      const take = await startTake(criterion, 'upload')
      finish({ blob: file, mimeType: file.type || 'video/mp4', durationSec }, take)
    } catch (err) {
      fail(err)
    }
  }

  return (
    <main className="page record">
      <Link to="/" className="muted">{ui('back', lang)}</Link>
      <section className="card">
        <p className="muted small">{criterion.id}</p>
        <h2>{instr.show}</h2>
        <p>🗣 {instr.why}</p>
      </section>

      <div className={`viewfinder ${phase === 'preview' || phase === 'recording' ? '' : 'hidden'}`}>
        <video ref={videoRef} playsInline autoPlay muted />
        {phase === 'recording' && (
          <>
            <div className="code-overlay">
              <small>{ui('sayCode', lang)}</small>
              <strong>{code}</strong>
            </div>
            <div className="rec-timer">● {fmt(secs)} / {fmt(MAX_SECONDS)}</div>
          </>
        )}
      </div>

      {phase === 'idle' && <button className="btn big" onClick={() => openPreview()}>{ui('openCamera', lang)}</button>}
      {phase === 'preview' && (
        <div className="row gap">
          <button className="btn big rec" onClick={begin} disabled={!takeReady}>
            {takeReady ? ui('start', lang) : ui('gettingCode', lang)}
          </button>
          <button
            className="btn secondary"
            onClick={() => { const m = facing === 'environment' ? 'user' : 'environment'; setFacing(m); openPreview(m) }}
          >
            {ui('flip', lang)}
          </button>
        </div>
      )}
      {phase === 'recording' && <button className="btn big stop" onClick={() => recRef.current.stop()}>{ui('stop', lang)}</button>}
      {phase === 'checking' && <p className="card checking"><span className="spinner" aria-hidden="true" /> {ui('checking', lang)}</p>}

      {phase === 'result' && result && (
        <section className="card">
          {result.source === 'upload' && <div className="badge badge-unverified">Uploaded: not verified</div>}
          {result.serverChecks?.hashMatches && result.source === 'in-app' && (
            <p className="muted small">✓ The server received the same file this phone recorded.</p>
          )}
          <AnalysisView analysis={result.analysis} />
          <div className="row gap">
            <button className="btn secondary" onClick={() => { setResult(null); openPreview() }}>{ui('retake', lang)}</button>
            <button className="btn" onClick={() => nav('/')}>{ui('done', lang)}</button>
          </div>
        </section>
      )}

      {phase === 'error' && (
        <section className="card warn-card">
          <p>{error}</p>
          <button className="btn" onClick={() => openPreview()}>{ui('tryAgain', lang)}</button>
        </section>
      )}

      {(phase === 'idle' || phase === 'preview' || phase === 'error') && (
        <label
          className={`drop drop-small ${drag ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); onUpload(e.dataTransfer.files?.[0]) }}
        >
          <span className="drop-icon">⬆</span>
          <strong>{ui('upload', lang)}</strong>
          <span className="muted small">{ui('uploadHint', lang)}</span>
          <input type="file" accept="video/*" hidden onChange={(e) => onUpload(e.target.files?.[0])} />
        </label>
      )}
    </main>
  )
}
