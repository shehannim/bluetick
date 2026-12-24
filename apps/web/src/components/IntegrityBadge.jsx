import { isManipulated } from '@pos/shared/analysis'
import Icon from './Icon'

// Wording is deliberate: the hash shows the file is unchanged since recording, not that it is real.
const HASH_LABEL = {
  checking: 'checking…',
  match: 'matches the stored video',
  changed: 'stored video differs from the recording',
  error: 'could not check',
}

const fmtDuration = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '?')

// One fact. ok=true shows a green check, ok=false a red alert and red bold text, ok=undefined plain.
function Fact({ ok, children, ...rest }) {
  const tone = ok === false ? 'var(--danger-text)' : ok === true ? 'var(--success-text)' : undefined
  return (
    <li {...rest} style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-start', ...(ok === false && { color: tone, fontWeight: 'var(--weight-bold)' }) }}>
      {ok !== undefined && <Icon name={ok ? 'check' : 'alert'} size={16} style={{ flex: 'none', marginTop: 3, color: tone }} />}
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span>
    </li>
  )
}

export default function IntegrityBadge({ clip, hashCheck = null, onCheckHash = null }) {
  if (!clip.verified || clip.source !== 'in-app') {
    return (
      <div className="banner danger">
        <Icon name="alert" size={20} />
        <div className="body">
          <strong>Uploaded: not verified</strong>
          {clip.originalSha256 && (
            <ul className="lines compact small">
              <Fact>Area saved in the video file: {clip.gpsArea?.label ? `${clip.gpsArea.label} (${clip.gpsArea.precision || 'coarse'})` : 'none'}</Fact>
              <Fact>The server removed the exact place and phone details from the file</Fact>
            </ul>
          )}
        </div>
      </div>
    )
  }

  const when = clip.recordedAt?.toDate ? clip.recordedAt.toDate().toLocaleString() : ''
  const q = clip.analysis?.quality || {}
  const sc = clip.serverChecks
  const cut = q.continuity === 'cut_suspected'
  // Any failed check turns the whole badge amber so it can't be skimmed past as "all good".
  const flagged = isManipulated(clip.analysis)
  const failed = !q.spoken_code_match || cut || flagged || !sc || !sc.hashMatches || !sc.withinTimeWindow || hashCheck === 'changed'

  return (
    <div className={`banner ${failed ? 'warning' : 'success'}`}>
      <Icon name={failed ? 'alert' : 'shield'} size={20} />
      <div className="body">
        <strong>Recorded in the app{failed ? ': some checks failed' : ''}</strong>
        <ul className="lines compact small">
          <Fact ok={Boolean(q.spoken_code_match)}>
            Spoken code <span className="num">{clip.spokenCode}</span>:{' '}
            {q.spoken_code_match ? 'heard' : `not heard${q.spoken_code_heard ? ` (heard ${q.spoken_code_heard})` : ''}`}
          </Fact>
          <Fact>Area: {clip.gpsArea?.label ? `${clip.gpsArea.label} (${clip.gpsArea.precision || 'coarse'})` : 'not shared'}</Fact>
          {flagged && <Fact ok={false}>Gemini flagged speech or text aimed at the review</Fact>}
          {cut && <Fact ok={false}>Gemini suspects a cut in the video</Fact>}
          <Fact><span className="num">Server time: {when}, length {fmtDuration(clip.durationSec)}</span></Fact>
          {!sc && <Fact ok={false}>Not checked by the server: the AI result was saved by the worker's browser</Fact>}
          {sc && <Fact ok>Code issued by the server</Fact>}
          {sc && <Fact ok={Boolean(sc.hashMatches)}>{sc.hashMatches ? "Stored file matches the phone's hash" : 'Hash differs'}</Fact>}
          {sc && (
            <Fact ok={Boolean(sc.withinTimeWindow)}>
              {sc.withinTimeWindow ? `Checked ${sc.secondsFromIssueToCheck}s after the code was issued` : 'Checked after the code expired'}
            </Fact>
          )}
          <Fact ok={hashCheck === 'match' ? true : hashCheck === 'changed' || hashCheck === 'error' ? false : undefined} title={clip.sha256}>
            SHA-256: <span className="num" style={{ fontFamily: 'var(--font-mono)' }}>{clip.sha256?.slice(0, 16)}…</span> (unchanged since recorded in the app)
            {hashCheck ? (
              <> — {HASH_LABEL[hashCheck]}</>
            ) : (
              onCheckHash && (
                <>
                  {' '}
                  <button type="button" className="link small" onClick={onCheckHash}>Check now</button>
                </>
              )
            )}
          </Fact>
        </ul>
      </div>
    </div>
  )
}
