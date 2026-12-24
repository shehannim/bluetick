import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { findCriterion, instructionFor } from '../lib/checklist'
import { checkAndSave, startTake, takeUsable } from '../lib/evidence'
import { MAX_INLINE_BYTES, MAX_SECONDS, openCamera, startRecording, stopStream } from '../lib/recorder'
import { cameraSupported, getCoarseLocation, inAppBrowser } from '../lib/integrity'
import AnalysisView from '../components/AnalysisView'
import { isManipulated } from '@pos/shared/analysis'
import Icon from '../components/Icon'
import ListenButton from '../components/ListenButton'

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// `preview` (dev-only /preview/record-*): { criterionId, phase, result } to show one phase without a camera or upload.
export default function Record({ profile, preview = null }) {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const criterion = findCriterion(preview?.criterionId || params.get('c'))
  const lang = profile.language || 'en'

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const recRef = useRef(null)
  const gpsRef = useRef(null)
  const takeRef = useRef(null) // { takeId, spokenCode, expiresAt, source } from src/lib/evidence.js

  // idle -> preview -> recording -> checking -> result | error
  const [phase, setPhase] = useState(preview?.phase || 'idle')
  const [code, setCode] = useState(preview ? '4821' : '')
  const [secs, setSecs] = useState(preview ? 42 : 0)
  const [result, setResult] = useState(preview?.result || null)
  const [error, setError] = useState('')
  const [facing, setFacing] = useState('environment')
  const [takeReady, setTakeReady] = useState(!!preview)
  const [copied, setCopied] = useState(false)

  useEffect(() => () => stopStream(streamRef.current), [])
  // Free the local playback copy of a take when it is replaced or the screen closes.
  const videoUrl = result?.videoUrl
  useEffect(() => () => { if (videoUrl?.startsWith('blob:')) URL.revokeObjectURL(videoUrl) }, [videoUrl])
  // Preview pages: a stand-in clip plays where the camera would be (dev server only).
  const previewVideo = preview?.video
  useEffect(() => {
    const v = videoRef.current
    if (!previewVideo || !v) return
    v.src = previewVideo
    v.loop = true
    v.play().catch(() => {})
  }, [previewVideo, phase])

  if (!criterion) {
    return (
      <main className="wash rec-notice">
        <div className="page cascade">
          <div className="topnav">
            <Link className="icon-btn back" to="/" aria-label="Back to home"><Icon name="chevron-left" /></Link>
          </div>
          <div className="notice-body">
            <span className="icon-orb" aria-hidden="true"><Icon name="search" size={28} /></span>
            <h1 className="rec-title">We couldn’t find this task</h1>
            <p className="page-lead">Pick a task from Home to film it.</p>
          </div>
          <div className="sticky-cta">
            <Link className="btn dark block cta" to="/">Back to home</Link>
          </div>
        </div>
      </main>
    )
  }

  const instr = instructionFor(criterion, lang)

  if (preview ? preview.phase === 'nocam' : inAppBrowser() || !cameraSupported()) {
    function copyLink() {
      navigator.clipboard?.writeText(location.href).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      }).catch(() => {})
    }
    return (
      <main className="wash rec-notice">
        <div className="page cascade">
          <div className="topnav">
            <Link className="icon-btn back" to="/" aria-label="Back to home"><Icon name="chevron-left" /></Link>
            <span className="rec-code">{criterion.id}</span>
          </div>
          <div className="notice-body">
            <span className="icon-orb warn" aria-hidden="true"><Icon name="globe" size={28} /></span>
            <h1 className="rec-title">Open in Chrome to film</h1>
            <p className="page-lead">WhatsApp and Facebook block the camera. Open this page in Chrome (or Safari on iPhone).</p>
          </div>
          <ol className="rec-steps how">
            <li>
              <span className="ic">1</span>
              <span className="body"><span className="label">Tap the menu</span><span className="text">The ⋮ or ⋯ button at the top of this screen.</span></span>
            </li>
            <li>
              <span className="ic">2</span>
              <span className="body"><span className="label">Choose “Open in Chrome”</span><span className="text">Or copy the link below and paste it into Chrome.</span></span>
            </li>
          </ol>
          <div className="notice-langs">
            <p lang="si">WhatsApp/Facebook තුළ කැමරාව වැඩ නොකරයි. Chrome තුළ විවෘත කරන්න.</p>
            <p lang="ta">WhatsApp/Facebook-இல் கேமரா வேலை செய்யாது. Chrome-இல் திறக்கவும்.</p>
          </div>
          <div className="sticky-cta">
            <button type="button" className="btn dark block cta" onClick={copyLink}>
              <Icon name={copied ? 'check' : 'doc'} size={20} />
              {copied ? 'Link copied' : 'Copy link'}
            </button>
          </div>
        </div>
      </main>
    )
  }

  async function openPreview(mode = facing) {
    if (preview) return setPhase('preview')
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
      setError(e.name === 'NotAllowedError' ? 'Camera and microphone access is needed to record. Allow access in your browser settings and try again.' : e.message)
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
      if (blob.size > MAX_INLINE_BYTES) throw new Error('This take is too large. Please record a shorter clip.')
      const gpsArea = await gpsRef.current
      const { analysis, sha256, serverChecks } = await checkAndSave({
        take, blob, mimeType, durationSec, gpsArea, criterion, profile, uid: user.uid,
      })
      setResult({ analysis, sha256, serverChecks, videoUrl: URL.createObjectURL(blob) })
      setPhase('result')
    } catch (e) {
      fail(e)
    }
  }

  function fail(e) {
    stopStream(streamRef.current)
    setError(e.message || String(e))
    setPhase('error')
  }

  function flipCamera() {
    const m = facing === 'environment' ? 'user' : 'environment'
    setFacing(m)
    openPreview(m)
  }

  const inCamera = phase === 'preview' || phase === 'recording'
  // Headline for the result: how well this clip matched the task it was filmed for. A pre-check only.
  const match = result?.analysis?.matches?.find((m) => m.criterion_id === criterion.id)
  const usable = result?.analysis?.quality?.usable !== false
  const verdict = !usable
    ? { title: 'Please film this again', text: result?.analysis?.retake_advice || 'The clip could not be checked properly.' }
    : isManipulated(result?.analysis)
      ? { title: 'Your assessor will check this clip', text: 'Something said or shown in it needs a person to look. Next time, only show and explain the work.' }
    : match?.strength === 'strong'
      ? { title: 'Good evidence for this task', text: 'Your assessor makes the final decision.' }
      : match
        ? { title: 'Some of the task is shown', text: 'You can keep this clip or film again to show more.' }
        : { title: 'This task was not found in the clip', text: 'Check the tip below and try again.' }

  return (
    <>
      {/* Keep the video node mounted in one stable slot so srcObject survives the idle -> preview transition. */}
      <div className={inCamera ? 'cam-stage' : 'sr-only'} aria-hidden={!inCamera}>
        <video ref={videoRef} className="cam-video" playsInline autoPlay muted />
        {inCamera && (
          <>
            <div className="cam-top">
              <Link className="icon-btn glass" to="/" aria-label="Close camera">
                <Icon name="close" />
              </Link>
              {phase === 'recording' ? (
                <span className="rec-badge num" aria-live="off">{fmt(secs)} / {fmt(MAX_SECONDS)}</span>
              ) : (
                <span className="cam-pill num">{takeReady ? `Max ${fmt(MAX_SECONDS)}` : 'Getting code…'}</span>
              )}
              <button
                type="button"
                className="icon-btn glass"
                onClick={flipCamera}
                disabled={phase === 'recording'}
                aria-label="Flip camera"
              >
                <Icon name="flip" />
              </button>
            </div>

            <div className="cam-center">
              {phase === 'recording' && (
                <div className="spoken-code">
                  <small>Say this code</small>
                  <strong>{code}</strong>
                </div>
              )}
            </div>

            <div className="cam-bottom">
              <p className="cam-prompt" lang={lang}>{instr.show}</p>
              <button
                type="button"
                className={phase === 'recording' ? 'shutter recording' : 'shutter'}
                onClick={phase === 'recording' ? () => recRef.current.stop() : begin}
                disabled={phase === 'preview' && !takeReady}
                aria-label={phase === 'recording' ? 'Stop recording' : 'Start recording'}
              />
            </div>
          </>
        )}
      </div>

      {(phase === 'idle' || phase === 'error') && (
        <main className="wash">
          <div className="page rec-brief cascade">
            <div className="topnav">
              <Link className="icon-btn back" to="/" aria-label="Back to home"><Icon name="chevron-left" /></Link>
              <span className="rec-code">{criterion.id}</span>
            </div>

            <header>
              <p className="slot-kicker">Film this · up to {fmt(MAX_SECONDS)}</p>
              <h1 className="rec-title" lang={lang}>{instr.show}</h1>
              <ListenButton criterionId={criterion.id} lang={lang} />
            </header>

            <ul className="rec-steps">
              {instr.why && (
                <li>
                  <span className="ic"><Icon name="mic" size={20} /></span>
                  <span className="body">
                    <span className="label">While filming, say</span>
                    <span className="text" lang={lang}>{instr.why}</span>
                  </span>
                </li>
              )}
              <li>
                <span className="ic"><Icon name="hash" size={20} /></span>
                <span className="body">
                  <span className="label">Say the code out loud</span>
                  <span className="text">A 4-digit number appears when you start. Saying it shows the clip was filmed now.</span>
                </span>
              </li>
              <li>
                <span className="ic"><Icon name="video" size={20} /></span>
                <span className="body">
                  <span className="label">Keep your hands in view</span>
                  <span className="text">Film in one go, with the work and your hands in the frame.</span>
                </span>
              </li>
            </ul>

            {phase === 'error' && (
              <div className="banner danger" role="alert">
                <Icon name="alert" size={20} />
                <div className="body small">{error}</div>
              </div>
            )}
            <div className="sticky-cta">
              <button type="button" className="btn dark block cta" onClick={() => openPreview()}>
                <Icon name="video" size={22} />
                {phase === 'error' ? 'Try again' : 'Open camera'}
              </button>
            </div>
          </div>
        </main>
      )}

      {phase === 'checking' && (
        <main className="wash rec-checking" aria-busy="true">
          <div className="inner cascade">
            <span className="icon-orb" aria-hidden="true"><span className="spinner" /></span>
            <h1 className="rec-title" style={{ textAlign: 'center' }}>Checking your clip</h1>
            <ul className="check-list">
              <li><Icon name="shield" size={18} />Uploading it securely</li>
              <li><Icon name="check" size={18} />Making sure the file is unchanged since recorded in the app</li>
              <li><Icon name="video" size={18} />Matching your work to the checklist</li>
            </ul>
            <p className="form-hint" style={{ textAlign: 'center' }}>This takes about a minute. Keep this screen open.</p>
          </div>
        </main>
      )}

      {phase === 'result' && result && (
        <main className="wash">
          <div className="page rec-result cascade">
            <div className="topnav">
              <span className="rec-code">{criterion.id}</span>
              <Link className="icon-btn" to="/" aria-label="Close" style={{ marginLeft: 'auto' }}><Icon name="close" /></Link>
            </div>

            <header>
              <p className="slot-kicker">Clip checked</p>
              <h1 className="rec-title">{verdict.title}</h1>
              <p className="page-lead">{verdict.text}</p>
            </header>

            {result.serverChecks?.hashMatches && (
              <div className="rec-proof">
                <span className="ic"><Icon name="shield" size={18} /></span>
                <span><b>Recorded in the app.</b> The server received the same file this phone recorded.</span>
              </div>
            )}

            {result.videoUrl && (
              <section className="rec-clip" aria-label="Your clip">
                <video src={result.videoUrl} controls playsInline preload="metadata" />
              </section>
            )}

            <section className="rec-analysis">
              <AnalysisView analysis={result.analysis} />
            </section>

            <div className="sticky-cta rec-actions">
              <button type="button" className="btn secondary cta" onClick={() => { setResult(null); openPreview() }}>
                <Icon name="retake" size={20} />
                Re-take
              </button>
              <button type="button" className="btn dark cta" onClick={() => nav('/')}>
                <Icon name="check" size={20} />
                Back to my tasks
              </button>
            </div>
          </div>
        </main>
      )}
    </>
  )
}
