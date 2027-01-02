import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { findCriterion, instructionFor } from '../lib/checklist'
import { apiEnabled, checkAndSave, checkCode, startTake, takeUsable } from '../lib/evidence'
import { AUDIO_CANDIDATES, MAX_INLINE_BYTES, MAX_SECONDS, openCamera, startRecording, stopStream } from '../lib/recorder'
import { cameraSupported, getCoarseLocation, inAppBrowser } from '../lib/integrity'
import { errorText } from '../lib/rplText'
import { workText } from '../lib/workText'
import AnalysisView from '../components/AnalysisView'
import { isManipulated } from '@pos/shared/analysis'
import { CODE_LISTEN_SECONDS } from '@pos/shared/limits'
import CodePopup from '../components/CodePopup'
import Icon from '../components/Icon'
import ListenButton from '../components/ListenButton'

/** How long the "Code heard" tick stays before it clears the view of the work. */
const HEARD_MS = 2500
/** After this many misses the worker may film on: a noisy kitchen must not lock anyone out. */
const MISSES_BEFORE_SKIP = 2

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// `preview` (dev-only /preview/record-*): { criterionId, phase, result, codeCheck } to show one phase without a camera or upload.
export default function Record({ profile, preview = null }) {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const criterion = findCriterion(preview?.criterionId || params.get('c'))
  const lang = profile.language || 'en'
  const text = workText(lang)
  const x = text.record

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const recRef = useRef(null)
  const gpsRef = useRef(null)
  const takeRef = useRef(null) // { takeId, spokenCode, expiresAt, source } from src/lib/evidence.js

  // idle -> preview -> recording -> checking -> result | error
  const [phase, setPhase] = useState(preview?.phase || 'idle')
  const [code, setCode] = useState(preview ? '4821' : '')
  // The live code check: { step, heard, misses }. step: off | listening | checking | heard | hidden | wrong | unclear
  const [codeCheck, setCodeCheck] = useState(preview?.codeCheck || { step: 'off' })
  const runRef = useRef(null) // the recording going on now: { dropped, asking, out }
  const missesRef = useRef(0)
  const [secs, setSecs] = useState(preview ? 42 : 0)
  const [result, setResult] = useState(preview?.result || null)
  const [error, setError] = useState('')
  const [facing, setFacing] = useState('environment')
  const [takeReady, setTakeReady] = useState(!!preview)
  const [copied, setCopied] = useState(false)

  useEffect(() => () => {
    if (runRef.current) runRef.current.closed = true
    stopStream(streamRef.current)
  }, [])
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
      <main className="wash rec-notice" lang={lang}>
        <div className="page cascade">
          <div className="topnav">
            <Link className="icon-btn back" to="/" aria-label={text.common.backHome}><Icon name="chevron-left" /></Link>
          </div>
          <div className="notice-body">
            <span className="icon-orb" aria-hidden="true"><Icon name="search" size={28} /></span>
            <h1 className="rec-title">{x.notFound}</h1>
            <p className="page-lead">{x.notFoundText}</p>
          </div>
          <div className="sticky-cta">
            <Link className="btn dark block cta" to="/">{text.common.backHome}</Link>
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
      <main className="wash rec-notice" lang={lang}>
        <div className="page cascade">
          <div className="topnav">
            <Link className="icon-btn back" to="/" aria-label={text.common.backHome}><Icon name="chevron-left" /></Link>
            <span className="rec-code">{criterion.id}</span>
          </div>
          <div className="notice-body">
            <span className="icon-orb warn" aria-hidden="true"><Icon name="globe" size={28} /></span>
            <h1 className="rec-title">{x.openChrome}</h1>
            <p className="page-lead">{x.openChromeText}</p>
          </div>
          <ol className="rec-steps how">
            <li>
              <span className="ic">1</span>
              <span className="body"><span className="label">{x.tapMenu}</span><span className="text">{x.tapMenuText}</span></span>
            </li>
            <li>
              <span className="ic">2</span>
              <span className="body"><span className="label">{x.chooseChrome}</span><span className="text">{x.chooseChromeText}</span></span>
            </li>
          </ol>
          {lang === 'en' && <div className="notice-langs">
            <p lang="si">WhatsApp/Facebook තුළ කැමරාව වැඩ නොකරයි. Chrome තුළ විවෘත කරන්න.</p>
            <p lang="ta">WhatsApp/Facebook-இல் கேமரா வேலை செய்யாது. Chrome-இல் திறக்கவும்.</p>
          </div>}
          <div className="sticky-cta">
            <button type="button" className="btn dark block cta" onClick={copyLink}>
              <Icon name={copied ? 'check' : 'doc'} size={20} />
              {copied ? x.linkCopied : x.copyLink}
            </button>
          </div>
        </div>
      </main>
    )
  }

  async function openPreview(mode = facing) {
    if (preview) return setPhase('preview')
    setError('')
    missesRef.current = 0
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
      setError(errorText(e, lang))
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
    const run = {}
    runRef.current = run
    recRef.current = startRecording(streamRef.current, { onTick: setSecs })
    setPhase('recording')
    recRef.current.done.then((out) => {
      if (run.dropped) return
      if (run.asking) run.out = out // time ran out behind the pop-up: wait for the worker's choice
      else finish(out, take)
    }).catch((e) => run.dropped || fail(e))
    listenForCode(run, take)
  }

  // Listens to the first seconds of the same microphone, beside the recording, and tells the worker whether the
  // code was heard. Only help: if it can't run, the code stays on the screen and the clip is checked as always.
  async function listenForCode(run, take) {
    if (!apiEnabled) return setCodeCheck({ step: 'off' })
    const current = () => runRef.current === run && !run.closed && !run.stopped
    try {
      const mic = new MediaStream(streamRef.current.getAudioTracks())
      const sound = startRecording(mic, { maxSeconds: CODE_LISTEN_SECONDS, candidates: AUDIO_CANDIDATES })
      run.stopListening = sound.stop
      setCodeCheck({ step: 'listening' })
      const out = await sound.done
      if (!current()) return
      setCodeCheck({ step: 'checking' })
      const { result, heard } = await checkCode(take, out, lang)
      if (!current()) return
      if (result === 'heard') {
        missesRef.current = 0
        setCodeCheck({ step: 'heard' })
        setTimeout(() => current() && setCodeCheck({ step: 'hidden' }), HEARD_MS)
      } else if (result === 'unavailable') {
        setCodeCheck({ step: 'off' })
      } else {
        run.asking = true
        missesRef.current += 1
        setCodeCheck({ step: result, heard, misses: missesRef.current })
      }
    } catch {
      if (current()) setCodeCheck({ step: 'off' })
    }
  }

  // A new code means a new take and a recording from zero, so the wrong code is never in the clip that is sent.
  function tryNewCode() {
    if (preview) return setCodeCheck({ step: 'listening' })
    runRef.current.dropped = true
    recRef.current.stop()
    takeRef.current = null
    setPhase('preview')
    setCodeCheck({ step: 'off' })
    begin()
  }

  function keepFilming() {
    setCodeCheck({ step: 'hidden' })
    const run = runRef.current
    if (!run) return
    run.asking = false
    if (run.out) finish(run.out, takeRef.current)
  }

  function stopFilming() {
    if (preview) return
    runRef.current.stopped = true
    runRef.current.stopListening?.()
    recRef.current.stop()
  }

  async function finish({ blob, mimeType, durationSec }, take) {
    stopStream(streamRef.current)
    setPhase('checking')
    try {
      if (blob.size > MAX_INLINE_BYTES) throw Object.assign(new Error('This clip is too large. Please record a shorter one.'), { code: 'too_large' })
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
    setError(errorText(e, lang))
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
    ? { title: x.again, text: result?.analysis?.retake_advice || x.againText }
    : isManipulated(result?.analysis)
      ? { title: x.needsPerson, text: x.needsPersonText }
    : match?.strength === 'strong'
      ? { title: x.good, text: x.goodText }
      : match
        ? { title: x.some, text: x.someText }
        : { title: x.none, text: x.noneText }
  // The main button is what the worker should do next: film again when this clip shows nothing usable.
  const filmFirst = !usable || (!match && !isManipulated(result?.analysis))
  const filmAgain = () => { setResult(null); openPreview() }
  const askingCode = phase === 'recording' && ['wrong', 'unclear'].includes(codeCheck.step)

  return (
    <>
      {/* Keep the video node mounted in one stable slot so srcObject survives the idle -> preview transition. */}
      <div className={inCamera ? 'cam-stage' : 'sr-only'} aria-hidden={!inCamera} lang={lang}>
        <video ref={videoRef} className="cam-video" playsInline autoPlay muted />
        {inCamera && (
          <>
            <div className="cam-top">
              <Link className="icon-btn glass" to="/" aria-label={x.closeCamera}>
                <Icon name="close" />
              </Link>
              {phase === 'recording' ? (
                <span className="rec-badge num" aria-live="off">{fmt(secs)} / {fmt(MAX_SECONDS)}</span>
              ) : (
                <span className="cam-pill num">{takeReady ? x.max(fmt(MAX_SECONDS)) : x.gettingCode}</span>
              )}
              <button
                type="button"
                className="icon-btn glass"
                onClick={flipCamera}
                disabled={phase === 'recording'}
                aria-label={x.flipCamera}
              >
                <Icon name="flip" />
              </button>
            </div>

            <div className="cam-center">
              {phase === 'recording' && (
                <CodePopup
                  {...codeCheck}
                  code={code}
                  x={x}
                  onNewCode={tryNewCode}
                  onKeep={codeCheck.misses >= MISSES_BEFORE_SKIP ? keepFilming : null}
                />
              )}
            </div>

            <div className="cam-bottom">
              <p className="cam-prompt" lang={lang}>{instr.show}</p>
              <button
                type="button"
                className={phase === 'recording' ? 'shutter recording' : 'shutter'}
                onClick={phase === 'recording' ? stopFilming : begin}
                disabled={askingCode || (phase === 'preview' && !takeReady)}
                aria-label={phase === 'recording' ? x.stop : x.start}
              />
            </div>
          </>
        )}
      </div>

      {(phase === 'idle' || phase === 'error') && (
        <main className="wash" lang={lang}>
          <div className="page rec-brief cascade">
            <div className="topnav">
              <Link className="icon-btn back" to="/" aria-label={text.common.backHome}><Icon name="chevron-left" /></Link>
              <span className="rec-code">{criterion.id}</span>
            </div>

            <header>
              <p className="slot-kicker">{x.filmThisUpTo(fmt(MAX_SECONDS))}</p>
              <h1 className="rec-title" lang={lang}>{instr.show}</h1>
              <ListenButton criterionId={criterion.id} lang={lang} />
            </header>

            <ul className="rec-steps">
              {instr.why && (
                <li>
                  <span className="ic"><Icon name="mic" size={20} /></span>
                  <span className="body">
                    <span className="label">{x.whileFilming}</span>
                    <span className="text" lang={lang}>{instr.why}</span>
                  </span>
                </li>
              )}
              <li>
                <span className="ic"><Icon name="hash" size={20} /></span>
                <span className="body">
                  <span className="label">{x.sayCode}</span>
                  <span className="text">{x.sayCodeText}</span>
                </span>
              </li>
              <li>
                <span className="ic"><Icon name="video" size={20} /></span>
                <span className="body">
                  <span className="label">{x.hands}</span>
                  <span className="text">{x.handsText}</span>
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
                {phase === 'error' ? text.common.tryAgain : x.openCamera}
              </button>
            </div>
          </div>
        </main>
      )}

      {phase === 'checking' && (
        <main className="wash rec-checking" aria-busy="true" lang={lang}>
          <div className="inner cascade">
            <span className="icon-orb" aria-hidden="true"><span className="spinner" /></span>
            <h1 className="rec-title" style={{ textAlign: 'center' }}>{x.checking}</h1>
            <ul className="check-list">
              <li><Icon name="shield" size={18} />{x.uploading}</li>
              <li><Icon name="check" size={18} />{x.unchanged}</li>
              <li><Icon name="video" size={18} />{x.matching}</li>
            </ul>
            <p className="form-hint" style={{ textAlign: 'center' }}>{x.aboutMinute}</p>
          </div>
        </main>
      )}

      {phase === 'result' && result && (
        <main className="wash" lang={lang}>
          <div className="page rec-result cascade">
            <div className="topnav">
              <span className="rec-code">{criterion.id}</span>
              <Link className="icon-btn" to="/" aria-label={text.common.close} style={{ marginLeft: 'auto' }}><Icon name="close" /></Link>
            </div>

            <header>
              <p className="slot-kicker">{x.checked}</p>
              <h1 className="rec-title">{verdict.title}</h1>
              <p className="page-lead">{verdict.text}</p>
            </header>

            {result.serverChecks?.hashMatches && (
              <div className="rec-proof">
                <span className="ic"><Icon name="shield" size={18} /></span>
                <span><b>{x.inApp}</b> {x.inAppText}</span>
              </div>
            )}

            {result.videoUrl && (
              <section className="rec-clip" aria-label={x.yourClip}>
                <video src={result.videoUrl} controls playsInline preload="metadata" />
              </section>
            )}

            <section className="rec-analysis">
              <AnalysisView analysis={result.analysis} lang={lang} worker />
            </section>

            <div className="sticky-cta rec-actions">
              {filmFirst ? (
                <>
                  <button type="button" className="btn dark block cta" onClick={filmAgain}><Icon name="retake" size={20} />{x.filmAgain}</button>
                  <button type="button" className="link" onClick={() => nav('/')}>{x.backToTasks}</button>
                </>
              ) : (
                <>
                  <button type="button" className="btn dark block cta" onClick={() => nav('/')}><Icon name="check" size={20} />{x.backToTasks}</button>
                  <button type="button" className="link" onClick={filmAgain}>{x.filmAgain}</button>
                </>
              )}
            </div>
          </div>
        </main>
      )}
    </>
  )
}
