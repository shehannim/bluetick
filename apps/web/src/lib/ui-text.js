// Worker-facing button and label text in the three languages. Read with t(UI.key, lang).
// Sinhala and Tamil: team draft, to be checked by a native speaker.
export const UI = {
  next: { en: 'Next', si: 'ඊළඟට', ta: 'அடுத்தது' },
  filmThis: { en: 'Film this', si: 'මෙය රූගත කරන්න', ta: 'இதைப் படம் எடுக்கவும்' },
  film: { en: 'Film', si: 'රූගත කරන්න', ta: 'படம் எடு' },
  aboutSeconds: { en: 'About {n} seconds', si: 'තත්පර {n}ක් පමණ', ta: 'சுமார் {n} விநாடிகள்' },
  allCovered: { en: 'All filmable criteria covered 🎉', si: 'රූගත කළ හැකි සියල්ල ආවරණය කළා 🎉', ta: 'படம் எடுக்கக்கூடிய அனைத்தும் முடிந்தது 🎉' },
  coverage: { en: 'Coverage', si: 'ආවරණය', ta: 'உள்ளடக்கம்' },
  covered: { en: 'covered', si: 'ආවරණය කළා', ta: 'முடிந்தது' },
  weak: { en: 'weak', si: 'දුර්වල', ta: 'பலவீனம்' },
  missing: { en: 'missing', si: 'නැත', ta: 'இல்லை' },
  ofFilmable: { en: 'of {n} filmable criteria', si: 'රූගත කළ හැකි නිර්ණායක {n}න්', ta: '{n} படம் எடுக்கக்கூடிய அளவுகோல்களில்' },
  yourClips: { en: 'Your clips', si: 'ඔබේ වීඩියෝ', ta: 'உங்கள் வீடியோக்கள்' },
  noClips: { en: 'No clips yet. Film the task above to start.', si: 'තවම වීඩියෝ නැත. ඉහත කාර්යය රූගත කර පටන් ගන්න.', ta: 'இன்னும் வீடியோ இல்லை. மேலே உள்ள பணியைப் படம் எடுத்துத் தொடங்குங்கள்.' },
  send: { en: 'Send {n} to the assessor', si: 'තක්සේරුකරුට {n}ක් යවන්න', ta: 'மதிப்பீட்டாளருக்கு {n} அனுப்பவும்' },
  sendNone: { en: 'Nothing new to send', si: 'යවන්න අලුත් දෙයක් නැත', ta: 'அனுப்ப புதிதாக எதுவும் இல்லை' },
  download: { en: 'Download my approved evidence (PDF)', si: 'අනුමත සාක්ෂි බාගන්න (PDF)', ta: 'அங்கீகரிக்கப்பட்ட சான்றுகளைப் பதிவிறக்கவும் (PDF)' },
  signOut: { en: 'Sign out', si: 'ඉවත් වන්න', ta: 'வெளியேறு' },
  back: { en: '← Back', si: '← ආපසු', ta: '← பின்செல்' },
  openCamera: { en: 'Open camera', si: 'කැමරාව විවෘත කරන්න', ta: 'கேமராவைத் திற' },
  start: { en: '● Start', si: '● අරඹන්න', ta: '● தொடங்கு' },
  gettingCode: { en: 'Getting your code…', si: 'ඔබේ කේතය ලබා ගනිමින්…', ta: 'உங்கள் குறியீட்டைப் பெறுகிறது…' },
  flip: { en: 'Flip', si: 'මාරු කරන්න', ta: 'மாற்று' },
  stop: { en: '■ Stop', si: '■ නවත්වන්න', ta: '■ நிறுத்து' },
  sayCode: { en: 'Say this code', si: 'මෙම කේතය කියන්න', ta: 'இந்தக் குறியீட்டைச் சொல்லுங்கள்' },
  checking: { en: 'Checking your clip… this takes up to a minute.', si: 'ඔබේ වීඩියෝව පරීක්ෂා කරමින්… විනාඩියක් පමණ ගත විය හැක.', ta: 'உங்கள் வீடியோவைச் சரிபார்க்கிறது… ஒரு நிமிடம் வரை ஆகலாம்.' },
  retake: { en: 'Re-take', si: 'නැවත රූගත කරන්න', ta: 'மீண்டும் எடு' },
  done: { en: 'Done', si: 'අවසන්', ta: 'முடிந்தது' },
  tryAgain: { en: 'Try again', si: 'නැවත උත්සාහ කරන්න', ta: 'மீண்டும் முயற்சிக்கவும்' },
  upload: { en: 'Upload a video instead', si: 'ඒ වෙනුවට වීඩියෝවක් උඩුගත කරන්න', ta: 'பதிலாக ஒரு வீடியோவைப் பதிவேற்றவும்' },
  uploadHint: {
    en: 'Drop a file here or tap to choose. Uploaded videos are marked “not verified”.',
    si: 'ගොනුවක් මෙතැනට දමන්න හෝ තෝරන්න. උඩුගත කළ වීඩියෝ “තහවුරු නොකළ” ලෙස සලකුණු වේ.',
    ta: 'கோப்பை இங்கே இழுக்கவும் அல்லது தேர்ந்தெடுக்கவும். பதிவேற்றிய வீடியோக்கள் “சரிபார்க்கப்படவில்லை” எனக் குறிக்கப்படும்.',
  },
}

/** UI text with {n} filled in. */
export const ui = (key, lang, n) => {
  const entry = UI[key]
  const s = (entry && (entry[lang] || entry.en)) || key
  return n === undefined ? s : s.replaceAll('{n}', n)
}

const STATUS = {
  covered: { en: 'Covered', si: 'ආවරණය', ta: 'முடிந்தது' },
  weak: { en: 'Weak', si: 'දුර්වල', ta: 'பலவீனம்' },
  missing: { en: 'Missing', si: 'නැත', ta: 'இல்லை' },
  approved: { en: 'Approved', si: 'අනුමතයි', ta: 'அங்கீகரிக்கப்பட்டது' },
  rejected: { en: 'Film again', si: 'නැවත රූගත කරන්න', ta: 'மீண்டும் எடு' },
  draft: { en: 'Not sent', si: 'නොයැවූ', ta: 'அனுப்பவில்லை' },
  submitted: { en: 'With assessor', si: 'තක්සේරුකරු වෙත', ta: 'மதிப்பீட்டாளரிடம்' },
  pending: { en: 'With assessor', si: 'තක්සේරුකරු වෙත', ta: 'மதிப்பீட்டாளரிடம்' },
  mixed: { en: 'Partly approved', si: 'අර්ධ වශයෙන් අනුමතයි', ta: 'பகுதி அங்கீகாரம்' },
}
export const statusText = (status, lang = 'en') => STATUS[status]?.[lang] || STATUS[status]?.en || status
