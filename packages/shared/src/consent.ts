// What a worker agrees to before giving any details or filming. The screen (apps/web/src/pages/Consent.jsx) shows it, the
// API checks it. It must describe what the app really does: when that changes, change the text in all
// three languages and CONSENT_VERSION together, and every worker is asked again.
import { AUTO_DELETE_ON, RETENTION_DAYS } from './retention.ts'
import type { Lang } from './types.ts'

export const CONSENT_VERSION = AUTO_DELETE_ON ? '2027-01-02-code-check-autodelete' : '2027-01-02-code-check'

/** users/{uid}/consents/{version}: written once by the worker, never changed (firestore.rules). */
export interface ConsentRecord {
  version: string
  /** The language the text was shown in when they agreed. */
  language: Lang
  /** Firestore server time. */
  agreedAt: unknown
}

export type ConsentPointId = 'record' | 'details' | 'ai' | 'person' | 'keep' | 'choice'

export interface ConsentText {
  title: string
  lead: string
  points: { id: ConsentPointId; label: string; text: string }[]
  /** Right above the button: what tapping it means. */
  statement: string
  agree: string
  decline: string
  saving: string
  failed: string
}

export const CONSENT_TEXT: Record<Lang, ConsentText> = {
  en: {
    title: 'Before you start',
    lead: 'Read what bluetick keeps about you and who sees it, then decide.',
    points: [
      {
        id: 'record',
        label: 'What we record',
        text: 'Your work clips, with your face and voice, and the time. If you allow location, we also save your area to about 1 km. The knowledge test records your spoken answers and films you the whole time. Ask other people before you film them.',
      },
      {
        id: 'details',
        label: 'Your details and documents',
        text: 'Your name, NIC number, date of birth, address and work history, and photos of your documents. We use them only for your NVQ application here. They never go to AI.',
      },
      {
        id: 'ai',
        label: 'What goes to Google’s AI',
        text: 'Your work clips and your spoken test answers go to Google Gemini, outside Sri Lanka. While you film, the first few seconds of sound go there straight away, to check that you said the code. This is a free test version, so Google may use them to improve its products, and its reviewers may see and hear them. If Google is busy, they may reach Gemini through another company, Roar AI. It can keep the written notes and answers for up to 30 days, but not your videos or voice recordings. We don’t send your name, details, location or the test video with them.',
      },
      {
        id: 'person',
        label: 'Who sees it',
        text: 'Assessors see your name and clips, hear your spoken test answers and check the marks, and for the final also a face photo cut from your NIC. An officer sees your details, documents, test answers and test video. In this test version, the bluetick team chooses the officers. People decide, not the AI. Anyone with the link to your sample certificate can see your name and the units you passed.',
      },
      {
        id: 'keep',
        label: 'How long we keep it',
        text: AUTO_DELETE_ON
          ? `Your details, approved clips, portfolio and results stay while you have an account. Document photos, test recordings and clips that were not approved are deleted ${RETENTION_DAYS} days after your final result.`
          : 'Everything stays in private storage while you have an account. Nothing is deleted automatically yet, but you can delete it all yourself.',
      },
      {
        id: 'choice',
        label: 'You can change your mind',
        text: 'You don’t have to agree, but you can’t use bluetick without agreeing. You can stop at any time: “Delete my data” on the home page removes everything we keep about you. It can’t remove what Google or Roar AI already received.',
      },
    ],
    statement: 'By tapping “I agree”, you let bluetick keep your details and documents, record your face and voice, and send your clips and spoken answers to Google, sometimes through Roar AI, outside Sri Lanka.',
    agree: 'I agree',
    decline: 'I don’t agree, sign me out',
    saving: 'Saving…',
    failed: 'Could not save your answer. Check your connection and try again.',
  },
  si: {
    title: 'ආරම්භ කිරීමට පෙර',
    lead: 'bluetick ඔබ ගැන තබා ගන්නා දේ සහ ඒවා දකින අය ගැන කියවා, ඔබම තීරණය කරන්න.',
    points: [
      {
        id: 'record',
        label: 'අප පටිගත කරන දේ',
        text: 'ඔබේ මුහුණ සහ හඬ ඇතුළත් වැඩ වීඩියෝ, සහ වේලාව. ඔබ ස්ථානයට අවසර දුන්නොත්, ඔබ සිටින ප්‍රදේශයත් කිලෝමීටර 1ක පමණ නිරවද්‍යතාවෙන් සුරකිමු. දැනුම පරීක්ෂණයේදී ඔබ කියන පිළිතුරු පටිගත කරන අතර, මුළු කාලය පුරාම ඔබව වීඩියෝ කරයි. වෙනත් අය වීඩියෝ කිරීමට පෙර ඔවුන්ගෙන් අසන්න.',
      },
      {
        id: 'details',
        label: 'ඔබේ විස්තර සහ ලියවිලි',
        text: 'ඔබේ නම, හැඳුනුම්පත් අංකය, උපන් දිනය, ලිපිනය, වැඩ කළ ඉතිහාසය සහ ඔබේ ලියවිලිවල ඡායාරූප. ඒවා භාවිත කරන්නේ මෙහි ඔබේ NVQ අයදුම්පතට පමණයි. ඒවා කිසිවිටෙක AI වෙත යවන්නේ නැත.',
      },
      {
        id: 'ai',
        label: 'Google හි AI වෙත යන දේ',
        text: 'ඔබේ වැඩ වීඩියෝ සහ පරීක්ෂණයේදී කියන පිළිතුරු ශ්‍රී ලංකාවෙන් පිටත ඇති Google Gemini වෙත යවනු ලැබේ. ඔබ රූගත කරන අතරතුර, ඔබ කේතය කීවාදැයි බැලීමට මුල් තත්පර කිහිපයේ හඬ එවෙලේම එහි යයි. මෙය නොමිලේ දෙන අත්හදා බැලීමේ සංස්කරණයක් නිසා, Google සිය නිෂ්පාදන දියුණු කිරීමට ඒවා භාවිත කළ හැකි අතර, එහි පරීක්ෂකයන්ට ඒවා නැරඹීමට සහ ඇසීමට හැකිය. Google කාර්යබහුල නම්, ඒවා Roar AI නම් වෙනත් සමාගමක් හරහා Gemini වෙත යා හැකිය. එයට ලිඛිත සටහන් සහ පිළිතුරු දින 30ක් දක්වා තබා ගත හැකි නමුත්, ඔබේ වීඩියෝ හෝ හඬ පටිගත කිරීම් තබා ගන්නේ නැත. ඒවා සමඟ ඔබේ නම, විස්තර, ස්ථානය හෝ පරීක්ෂණයේ වීඩියෝව අප යවන්නේ නැත.',
      },
      {
        id: 'person',
        label: 'ඒවා දකින්නේ කවුද',
        text: 'තක්සේරුකරුවන්ට ඔබේ නම සහ වැඩ වීඩියෝ පෙනේ. ඔවුන් පරීක්ෂණයේදී ඔබ කියන පිළිතුරු අසා ලකුණු පරීක්ෂා කරයි. අවසාන තක්සේරුවේදී, ඔබේ හැඳුනුම්පතෙන් කපා ගත් මුහුණේ ඡායාරූපයත් පෙනේ. නිලධාරියෙකුට ඔබේ විස්තර, ලියවිලි, පරීක්ෂණයේ පිළිතුරු සහ වීඩියෝව පෙනේ. මෙම අත්හදා බැලීමේ සංස්කරණයේදී නිලධාරීන් තෝරන්නේ bluetick කණ්ඩායමයි. තීරණය ගන්නේ මිනිසුන් මිස AI නොවේ. ඔබේ ආදර්ශ සහතිකයේ සබැඳිය ඇති ඕනෑම කෙනෙකුට ඔබේ නම සහ සමත් වූ ඒකක බැලිය හැකිය.',
      },
      {
        id: 'keep',
        label: 'තබා ගන්නා කාලය',
        text: AUTO_DELETE_ON
          ? `ඔබට ගිණුමක් ඇති තෙක් ඔබේ විස්තර, අනුමත වීඩියෝ, සාක්ෂි ගොනුව සහ ප්‍රතිඵල තබා ගනිමු. ලියවිලිවල ඡායාරූප, පරීක්ෂණයේ පටිගත කිරීම් සහ අනුමත නොවූ වීඩියෝ ඔබේ අවසාන ප්‍රතිඵලයෙන් දින ${RETENTION_DAYS}කට පසු මකා දමනු ලැබේ.`
          : 'ඔබට ගිණුමක් ඇති තෙක් සියල්ල පෞද්ගලික ගබඩාවක තබා ගනු ලැබේ. තවම කිසිවක් ස්වයංක්‍රීයව මැකෙන්නේ නැත. නමුත් ඔබටම සියල්ල මකා දැමිය හැකිය.',
      },
      {
        id: 'choice',
        label: 'ඔබට අදහස වෙනස් කළ හැකිය',
        text: 'එකඟ වීම අනිවාර්ය නැත, නමුත් එකඟ නොවී bluetick භාවිත කළ නොහැක. ඔබට ඕනෑම වේලාවක නතර කළ හැකිය: මුල් පිටුවේ “මගේ දත්ත මකන්න” මගින් අප ඔබ ගැන තබා ගන්නා සියල්ල මකා දැමේ. Google හෝ Roar AI වෙත දැනටමත් ගිය දේ එයින් මැකෙන්නේ නැත.',
      },
    ],
    statement: '“මම එකඟයි” එබීමෙන්, ඔබේ විස්තර සහ ලියවිලි තබා ගැනීමටත්, ඔබේ මුහුණ සහ හඬ පටිගත කිරීමටත්, ඔබේ වීඩියෝ සහ කියන පිළිතුරු ශ්‍රී ලංකාවෙන් පිටත Google වෙත (සමහර විට Roar AI හරහා) යැවීමටත් ඔබ bluetick වෙත අවසර දෙයි.',
    agree: 'මම එකඟයි',
    decline: 'මම එකඟ නැහැ, ගිණුමෙන් ඉවත් වන්න',
    saving: 'සුරකිමින්…',
    failed: 'ඔබේ පිළිතුර සුරැකීමට නොහැකි විය. අන්තර්ජාල සම්බන්ධතාව බලා නැවත උත්සාහ කරන්න.',
  },
  ta: {
    title: 'தொடங்கும் முன்',
    lead: 'உங்களைப் பற்றி bluetick எதை வைத்திருக்கிறது, யார் பார்க்கிறார்கள் என்று படித்து, நீங்களே முடிவு செய்யுங்கள்.',
    points: [
      {
        id: 'record',
        label: 'நாங்கள் பதிவு செய்வது',
        text: 'உங்கள் முகமும் குரலும் உள்ள வேலை வீடியோக்கள், மற்றும் நேரம். இருப்பிடத்திற்கு அனுமதி கொடுத்தால், நீங்கள் இருக்கும் பகுதியையும் சுமார் 1 கி.மீ. அளவில் சேமிப்போம். அறிவுப் பரீட்சையில் நீங்கள் பேசும் பதில்களைப் பதிவு செய்வோம்; முழு நேரமும் உங்களை வீடியோ எடுப்போம். மற்றவர்களைப் படம் எடுக்கும் முன் அவர்களிடம் கேளுங்கள்.',
      },
      {
        id: 'details',
        label: 'உங்கள் விபரங்களும் ஆவணங்களும்',
        text: 'உங்கள் பெயர், அடையாள அட்டை இலக்கம், பிறந்த திகதி, முகவரி, வேலை அனுபவம், உங்கள் ஆவணங்களின் படங்கள். இங்குள்ள உங்கள் NVQ விண்ணப்பத்துக்கு மட்டுமே அவற்றைப் பயன்படுத்துவோம். அவை ஒருபோதும் AI-க்கு அனுப்பப்படாது.',
      },
      {
        id: 'ai',
        label: 'Google-இன் AI-க்குச் செல்வது',
        text: 'உங்கள் வேலை வீடியோக்களும் பரீட்சையில் பேசும் பதில்களும் இலங்கைக்கு வெளியே உள்ள Google Gemini-க்கு அனுப்பப்படும். நீங்கள் வீடியோ எடுக்கும்போது, குறியீட்டைச் சொன்னீர்களா என்று பார்க்க, முதல் சில விநாடிகளின் ஒலி உடனே அங்கே செல்லும். இது இலவச சோதனைப் பதிப்பு என்பதால், Google தன் தயாரிப்புகளை மேம்படுத்த அவற்றைப் பயன்படுத்தலாம்; அதன் மதிப்பாய்வாளர்கள் அவற்றைப் பார்க்கலாம், கேட்கலாம். Google பரபரப்பாக இருந்தால், அவை Roar AI என்ற வேறு நிறுவனம் வழியாக Gemini-க்குச் செல்லலாம். அது எழுத்து வடிவக் குறிப்புகளையும் பதில்களையும் 30 நாட்கள் வரை வைத்திருக்கலாம்; ஆனால் உங்கள் வீடியோக்களையோ குரல் பதிவுகளையோ வைத்திருக்காது. அவற்றுடன் உங்கள் பெயர், விபரங்கள், இருப்பிடம் அல்லது பரீட்சை வீடியோவை அனுப்ப மாட்டோம்.',
      },
      {
        id: 'person',
        label: 'யார் பார்ப்பார்கள்',
        text: 'மதிப்பீட்டாளர்கள் உங்கள் பெயரையும் வேலை வீடியோக்களையும் பார்ப்பார்கள். பரீட்சையில் நீங்கள் பேசும் பதில்களைக் கேட்டு, புள்ளிகளைச் சரிபார்ப்பார்கள். இறுதி மதிப்பீட்டில், அடையாள அட்டையிலிருந்து வெட்டிய உங்கள் முகப் படத்தையும் பார்ப்பார்கள். ஓர் அதிகாரி உங்கள் விபரங்கள், ஆவணங்கள், பரீட்சைப் பதில்கள், பரீட்சை வீடியோவைப் பார்ப்பார். இந்தச் சோதனைப் பதிப்பில் அதிகாரிகளை bluetick குழு தெரிவு செய்கிறது. முடிவு செய்வது மனிதர்கள், AI அல்ல. உங்கள் மாதிரிச் சான்றிதழின் இணைப்பு உள்ள எவரும் உங்கள் பெயரையும் நீங்கள் சித்தியடைந்த அலகுகளையும் பார்க்கலாம்.',
      },
      {
        id: 'keep',
        label: 'எவ்வளவு காலம் வைத்திருப்போம்',
        text: AUTO_DELETE_ON
          ? `உங்களிடம் கணக்கு இருக்கும் வரை உங்கள் விபரங்கள், அங்கீகரிக்கப்பட்ட வீடியோக்கள், சான்றுக் கோப்புறை, முடிவுகள் இருக்கும். ஆவணப் படங்கள், பரீட்சைப் பதிவுகள், அங்கீகரிக்கப்படாத வீடியோக்கள் உங்கள் இறுதி முடிவுக்கு ${RETENTION_DAYS} நாட்களுக்குப் பிறகு நீக்கப்படும்.`
          : 'உங்களிடம் கணக்கு இருக்கும் வரை எல்லாம் தனிப்பட்ட சேமிப்பகத்தில் இருக்கும். இப்போதைக்கு எதுவும் தானாக நீக்கப்படாது. ஆனால் எல்லாவற்றையும் நீங்களே நீக்கலாம்.',
      },
      {
        id: 'choice',
        label: 'உங்கள் முடிவை மாற்றலாம்',
        text: 'நீங்கள் சம்மதிக்க வேண்டிய கட்டாயம் இல்லை, ஆனால் சம்மதிக்காமல் bluetick-ஐப் பயன்படுத்த முடியாது. எப்போது வேண்டுமானாலும் நிறுத்தலாம்: முகப்பில் உள்ள “என் தரவை நீக்கு” நாங்கள் உங்களைப் பற்றி வைத்திருக்கும் எல்லாவற்றையும் நீக்கும். Google-க்கோ Roar AI-க்கோ ஏற்கனவே சென்றதை அது நீக்காது.',
      },
    ],
    statement: '“சம்மதிக்கிறேன்” என்பதைத் தட்டினால், உங்கள் விபரங்களையும் ஆவணங்களையும் வைத்திருக்கவும், முகத்தையும் குரலையும் பதிவு செய்யவும், வீடியோக்களையும் பேசும் பதில்களையும் இலங்கைக்கு வெளியே Google-க்கு (சில நேரங்களில் Roar AI வழியாக) அனுப்பவும் bluetick-க்கு அனுமதி தருகிறீர்கள்.',
    agree: 'சம்மதிக்கிறேன்',
    decline: 'சம்மதிக்கவில்லை, வெளியேறு',
    saving: 'சேமிக்கிறது…',
    failed: 'உங்கள் பதிலைச் சேமிக்க முடியவில்லை. இணைய இணைப்பைப் பார்த்து மீண்டும் முயலுங்கள்.',
  },
}
