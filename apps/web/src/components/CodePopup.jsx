import { CODE_LISTEN_SECONDS } from '@pos/shared/limits'
import Icon from './Icon'

const spaced = (digits) => [...(digits || '')].join('\u00a0')

/** The code to say, over the camera, and what the live check heard. Steps are set in Record.jsx (listenForCode). */
export default function CodePopup({ step, heard, code, x, onNewCode, onKeep }) {
  if (step === 'hidden') return null

  if (step === 'heard') {
    return (
      <div className="code-pop" role="status">
        <span className="icon-tile success"><Icon name="check" /></span>
        <strong className="title">{x.codeHeard}</strong>
        <p>{x.codeHeardText}</p>
      </div>
    )
  }

  if (step === 'wrong' || step === 'unclear') {
    return (
      <div className="code-pop" role="alertdialog" aria-labelledby="code-pop-title" aria-describedby="code-pop-text">
        <span className="icon-tile warning"><Icon name={step === 'wrong' ? 'alert' : 'mic'} /></span>
        <strong className="title" id="code-pop-title">{step === 'wrong' ? x.codeWrong : x.codeUnclear}</strong>
        <p className="num" id="code-pop-text">{step === 'wrong' ? x.codeWrongText(spaced(heard), spaced(code)) : x.codeUnclearText}</p>
        <button type="button" className="btn dark block" onClick={onNewCode} autoFocus>
          <Icon name="retake" size={20} />{x.newCode}
        </button>
        {onKeep && (
          <>
            <button type="button" className="link" onClick={onKeep}>{x.keepFilming}</button>
            <p className="small">{x.keepFilmingText}</p>
          </>
        )}
      </div>
    )
  }

  // off: no live check here, so only the code, as long as the recording runs.
  return (
    <div className="spoken-code">
      <small>{x.sayThisCode}</small>
      <strong>{code}</strong>
      {step === 'listening' && (
        <>
          <span className="listen-bar" style={{ '--listen': `${CODE_LISTEN_SECONDS}s` }} aria-hidden="true" />
          <small className="listen-note"><Icon name="mic" size={14} />{x.listening}</small>
        </>
      )}
      {step === 'checking' && <small className="listen-note" role="status"><span className="spinner" />{x.checkingCode}</small>}
    </div>
  )
}
