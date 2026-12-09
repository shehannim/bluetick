import { Link } from 'react-router-dom'
import { coverage, totals } from '../lib/coverage'
import { t } from '../lib/checklist'
import { ui } from '../lib/ui-text'
import StatusPill from './StatusPill'

function Ring({ pct }) {
  const r = 26
  const c = 2 * Math.PI * r
  return (
    <div className="cov-ring" aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <circle cx="32" cy="32" r={r} className="cov-track" />
        <circle cx="32" cy="32" r={r} className="cov-bar" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
      </svg>
      <strong>{pct}%</strong>
    </div>
  )
}

export default function CoverageMeter({ clips, lang = 'en' }) {
  const units = coverage(clips)
  const sum = totals(clips)
  const pct = sum.total ? Math.round((sum.covered / sum.total) * 100) : 0

  return (
    <section className="card">
      <div className="cov-head">
        <Ring pct={pct} />
        <div className="cov-text">
          <h2>{ui('coverage', lang)}</h2>
          <div className="meter" aria-label={`${pct}%`}>
            <div className="meter-covered" style={{ width: `${(sum.covered / sum.total) * 100}%` }} />
            <div className="meter-weak" style={{ width: `${(sum.weak / sum.total) * 100}%` }} />
          </div>
          <p className="muted small">
            {sum.covered} {ui('covered', lang)} · {sum.weak} {ui('weak', lang)} · {sum.missing} {ui('missing', lang)} ({ui('ofFilmable', lang, sum.total)})
          </p>
        </div>
      </div>
      <ul className="units">
        {units.map((u) => (
          <li key={u.id}>
            <details>
              <summary>
                <span>
                  <b className="unit-code">{u.id}</b> {t(u.title, lang)}
                </span>
                <StatusPill status={u.status} lang={lang} />
              </summary>
              <ul className="criteria">
                {u.criteria.map((c) => (
                  <li key={c.id}>
                    <span>{t(c.label, lang) || c.text}</span>
                    {c.status === 'covered' ? (
                      <StatusPill status="covered" lang={lang} />
                    ) : (
                      <Link className="btn btn-small" to={`/record?c=${encodeURIComponent(c.id)}`}>
                        {ui('film', lang)}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}
