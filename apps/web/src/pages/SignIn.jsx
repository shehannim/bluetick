import { useState } from 'react'
import { signIn } from '../lib/auth'
import { firebaseConfigured } from '../lib/firebase'

const STEPS = [
  { icon: '🎥', en: 'Film short clips of your real work', si: 'ඔබේ සැබෑ වැඩ කෙටි වීඩියෝ ලෙස රූගත කරන්න', ta: 'உங்கள் உண்மையான வேலையைச் சிறு வீடியோக்களாகப் படம் எடுங்கள்' },
  { icon: '✨', en: 'Gemini maps them to NVQ competency units', si: 'Gemini ඒවා NVQ නිපුණතා ඒකකවලට ගළපයි', ta: 'Gemini அவற்றை NVQ திறன் அலகுகளுடன் பொருத்துகிறது' },
  { icon: '✅', en: 'An assessor reviews your evidence portfolio', si: 'තක්සේරුකරුවෙක් ඔබේ සාක්ෂි පරීක්ෂා කරයි', ta: 'ஒரு மதிப்பீட்டாளர் உங்கள் சான்றுகளைப் பார்க்கிறார்' },
]

export default function SignIn() {
  const [error, setError] = useState('')
  return (
    <main className="page center signin">
      <div className="brand-badge">✓</div>
      <h1 className="signin-title">Proof of Skill</h1>
      <p className="lead">Film your work. Build your NVQ evidence portfolio.</p>
      <p className="muted">ඔබේ වැඩ පෙන්වන්න · உங்கள் வேலையைக் காட்டுங்கள்</p>
      <ol className="steps">
        {STEPS.map((s) => (
          <li key={s.icon}>
            <span className="step-icon">{s.icon}</span>
            <span>
              {s.en}
              <small lang="si">{s.si}</small>
              <small lang="ta">{s.ta}</small>
            </span>
          </li>
        ))}
      </ol>
      {!firebaseConfigured && <p className="warn">Firebase is not configured. Copy apps/web/.env.example to apps/web/.env.local and fill it in.</p>}
      <button className="btn big" onClick={() => signIn().catch((e) => setError(e.message))}>
        Sign in with Google
      </button>
      {error && <p className="warn">{error}</p>}
      <p className="muted small">Cook and Electrician, NVQ Level 4 · Pre-assessment only. The NVQ assessor makes the decision.</p>
    </main>
  )
}
