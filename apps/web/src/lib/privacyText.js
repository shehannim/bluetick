// The privacy policy (/privacy). Each line is [English, Sinhala, Tamil]. The Sinhala and Tamil are the team's
// draft and need a native speaker's check.
//
// It must describe what the app really does. When something is newly collected, shared, sent or kept, change
// this, the consent text (packages/shared/src/consent.ts) and POLICY_DATE together. The part on how long things
// are kept follows AUTO_DELETE_ON, so it never promises a deletion that is switched off.
import { AUTO_DELETE_ON, RETENTION_DAYS } from '@pos/shared/retention'
import { forEachLanguage, listOf } from './languages'

/** Shown at the top: when these words last changed. */
export const POLICY_DATE = '2027-01-02'

const autoDelete = AUTO_DELETE_ON
  ? [
      `${RETENTION_DAYS} days after your final result, or soon after: photos of your documents, the face photo from your NIC, the test video, your spoken answers, and clips an assessor did not approve are deleted automatically. If you have booked another final, they stay until its result.`,
      `ඔබේ අවසාන ප්‍රතිඵලයෙන් දින ${RETENTION_DAYS}කට පසු හෝ ඉන් ටික කලකින්: ඔබේ ලියවිලිවල ඡායාරූප, හැඳුනුම්පතෙන් ගත් මුහුණේ ඡායාරූපය, පරීක්ෂණයේ වීඩියෝව, ඔබ කියූ පිළිතුරු සහ තක්සේරුකරුවෙකු අනුමත නොකළ වීඩියෝ ස්වයංක්‍රීයව මැකේ. ඔබ තවත් අවසාන තක්සේරුවක් වෙන් කර ඇත්නම්, එහි ප්‍රතිඵලය ලැබෙන තෙක් ඒවා තබා ගනිමු.`,
      `உங்கள் இறுதி முடிவுக்கு ${RETENTION_DAYS} நாட்களுக்குப் பிறகு அல்லது அதன்பின் விரைவில்: உங்கள் ஆவணப் படங்கள், அடையாள அட்டையிலிருந்து எடுத்த முகப் படம், பரீட்சை வீடியோ, நீங்கள் பேசிய பதில்கள், மதிப்பீட்டாளர் அங்கீகரிக்காத வீடியோக்கள் தானாக நீக்கப்படும். இன்னொரு இறுதி மதிப்பீட்டைப் பதிவு செய்திருந்தால், அதன் முடிவு வரும் வரை அவை இருக்கும்.`,
    ]
  : [
      `Nothing is deleted automatically yet. We plan to delete document photos, test recordings and clips that were not approved ${RETENTION_DAYS} days after your final result, but this is not switched on. This page will change when it is.`,
      `තවම කිසිවක් ස්වයංක්‍රීයව මැකෙන්නේ නැත. ලියවිලිවල ඡායාරූප, පරීක්ෂණයේ පටිගත කිරීම් සහ අනුමත නොවූ වීඩියෝ ඔබේ අවසාන ප්‍රතිඵලයෙන් දින ${RETENTION_DAYS}කට පසු මැකීමට අප සැලසුම් කර ඇත. නමුත් එය තවම ක්‍රියාත්මක නැත. ක්‍රියාත්මක වූ විට මෙම පිටුව වෙනස් කරමු.`,
      `இப்போதைக்கு எதுவும் தானாக நீக்கப்படாது. ஆவணப் படங்கள், பரீட்சைப் பதிவுகள், அங்கீகரிக்கப்படாத வீடியோக்களை உங்கள் இறுதி முடிவுக்கு ${RETENTION_DAYS} நாட்களுக்குப் பிறகு நீக்கத் திட்டமிட்டுள்ளோம். ஆனால் அது இன்னும் செயல்பாட்டில் இல்லை. செயல்பாட்டுக்கு வரும்போது இந்தப் பக்கத்தை மாற்றுவோம்.`,
    ]

const LINES = {
  title: ['Privacy policy', 'පෞද්ගලිකත්ව ප්‍රතිපත්තිය', 'தனியுரிமைக் கொள்கை'],
  lead: [
    'What bluetick keeps about you, why, who sees it, and how to delete it.',
    'bluetick ඔබ ගැන තබා ගන්නා දේ, ඒ ඇයි, දකින්නේ කවුද සහ එය මකන ආකාරය.',
    'உங்களைப் பற்றி bluetick எதை வைத்திருக்கிறது, ஏன், யார் பார்க்கிறார்கள், எப்படி நீக்குவது.',
  ],
  updated: [(d) => `Last changed ${d}`, (d) => `අවසන් වරට වෙනස් කළේ ${d}`, (d) => `கடைசியாக மாற்றியது ${d}`],
  back: ['Back', 'ආපසු', 'பின்செல்'],
  onThisPage: ['On this page', 'මෙම පිටුවේ', 'இந்தப் பக்கத்தில்'],
  contact: ['Write to us', 'අපට ලියන්න', 'எங்களுக்கு எழுதுங்கள்'],
  email: ['Email', 'විද්‍යුත් තැපෑල', 'மின்னஞ்சல்'],
  phone: ['Phone', 'දුරකථනය', 'தொலைபேசி'],
  contactExample: [
    'This is only an example. This address and number do not work yet.',
    'මෙය උදාහරණයක් පමණි. මෙම ලිපිනය සහ අංකය තවම ක්‍රියා කරන්නේ නැත.',
    'இது ஓர் உதாரணம் மட்டுமே. இந்த முகவரியும் எண்ணும் இன்னும் வேலை செய்யாது.',
  ],
  sections: listOf([
    {
      id: 'who',
      title: ['Who we are', 'අප කවුද', 'நாங்கள் யார்'],
      items: listOf([
        ['bluetick is a test version made by a team in Sri Lanka called Division Zero. We decide how your information is used.', 'bluetick යනු ශ්‍රී ලංකාවේ Division Zero නම් කණ්ඩායමක් හදූ අත්හදා බැලීමේ සංස්කරණයකි. ඔබේ තොරතුරු භාවිත කරන ආකාරය තීරණය කරන්නේ අපයි.', 'bluetick என்பது இலங்கையில் Division Zero என்ற குழு உருவாக்கிய சோதனைப் பதிப்பு. உங்கள் தகவல்கள் எப்படிப் பயன்படுத்தப்படும் என்பதை நாங்கள் முடிவு செய்கிறோம்.'],
        ['It is not a government service and can’t give you an NVQ.', 'එය රජයේ සේවාවක් නොවේ. එයට ඔබට NVQ සහතිකයක් දිය නොහැක.', 'இது அரசாங்க சேவை அல்ல. இதனால் உங்களுக்கு NVQ சான்றிதழ் தர முடியாது.'],
      ]),
    },
    {
      id: 'keep',
      title: ['What we keep', 'අප තබා ගන්නා දේ', 'நாங்கள் வைத்திருப்பவை'],
      items: listOf([
        ['Your Google account’s name, email and picture link, to sign you in.', 'ඔබව පිවිසවීමට, ඔබේ Google ගිණුමේ නම, විද්‍යුත් තැපෑල සහ පින්තූරයේ සබැඳිය.', 'உங்களை உள்நுழைய வைக்க, உங்கள் Google கணக்கின் பெயர், மின்னஞ்சல், படத்தின் இணைப்பு.'],
        ['Your name, NIC number, date of birth, address, district and work history, and photos of your documents. An officer may cut a face photo from your NIC.', 'ඔබේ නම, හැඳුනුම්පත් අංකය, උපන් දිනය, ලිපිනය, දිස්ත්‍රික්කය, වැඩ කළ ඉතිහාසය සහ ඔබේ ලියවිලිවල ඡායාරූප. නිලධාරියෙකු ඔබේ හැඳුනුම්පතෙන් මුහුණේ ඡායාරූපයක් කපා ගත හැකිය.', 'உங்கள் பெயர், அடையாள அட்டை இலக்கம், பிறந்த திகதி, முகவரி, மாவட்டம், வேலை அனுபவம், உங்கள் ஆவணங்களின் படங்கள். ஓர் அதிகாரி உங்கள் அடையாள அட்டையிலிருந்து முகப் படத்தை வெட்டி எடுக்கலாம்.'],
        ['Your work clips, with your face and voice, and the time. If you allow location, your area to about 1 km, never the exact place.', 'ඔබේ මුහුණ සහ හඬ ඇතුළත් වැඩ වීඩියෝ, සහ වේලාව. ඔබ ස්ථානයට අවසර දුන්නොත් කිලෝමීටර 1ක පමණ ප්‍රදේශය; නිශ්චිත ස්ථානය කිසිවිටෙක නැත.', 'உங்கள் முகமும் குரலும் உள்ள வேலை வீடியோக்கள், மற்றும் நேரம். இருப்பிடத்திற்கு அனுமதி கொடுத்தால் சுமார் 1 கி.மீ. அளவிலான பகுதி; சரியான இடம் ஒருபோதும் இல்லை.'],
        ['Your knowledge test: a video of you, your spoken answers, the same answers in writing, your marks, and whether you left the app.', 'ඔබේ දැනුම පරීක්ෂණය: ඔබේ වීඩියෝවක්, ඔබ කියූ පිළිතුරු, ඒවා ලිඛිතව, ඔබේ ලකුණු, සහ ඔබ යෙදුමෙන් ඉවත් වූවාද යන්න.', 'உங்கள் அறிவுப் பரீட்சை: உங்கள் வீடியோ, நீங்கள் பேசிய பதில்கள், அவற்றின் எழுத்து வடிவம், உங்கள் புள்ளிகள், செயலியை விட்டு வெளியேறினீர்களா என்பது.'],
        ['What the AI, assessors and officers wrote or decided, your results and your sample certificate.', 'AI, තක්සේරුකරුවන් සහ නිලධාරීන් ලියූ හෝ තීරණය කළ දේ, ඔබේ ප්‍රතිඵල සහ ඔබේ ආදර්ශ සහතිකය.', 'AI, மதிப்பீட்டாளர்கள், அதிகாரிகள் எழுதியவை அல்லது முடிவு செய்தவை, உங்கள் முடிவுகள், உங்கள் மாதிரிச் சான்றிதழ்.'],
      ]),
    },
    {
      id: 'why',
      title: ['Why we use it', 'අප එය භාවිත කරන්නේ ඇයි', 'ஏன் பயன்படுத்துகிறோம்'],
      items: listOf([
        ['To build your portfolio, check your details, run the practice test and final, and show your work to assessors.', 'ඔබේ සාක්ෂි ගොනුව හැදීමට, ඔබේ විස්තර පරීක්ෂා කිරීමට, ආදර්ශ පරීක්ෂණය සහ අවසාන තක්සේරුව පැවැත්වීමට, සහ ඔබේ වැඩ තක්සේරුකරුවන්ට පෙන්වීමට.', 'உங்கள் சான்றுக் கோப்புறையை உருவாக்க, உங்கள் விபரங்களைச் சரிபார்க்க, மாதிரிப் பரீட்சையையும் இறுதி மதிப்பீட்டையும் நடத்த, உங்கள் வேலையை மதிப்பீட்டாளர்களுக்குக் காட்ட.'],
        ['We use it because you agreed. We don’t sell it or use it for advertising.', 'අප එය භාවිත කරන්නේ ඔබ එකඟ වූ නිසයි. අප එය විකුණන්නේ හෝ වෙළඳ දැන්වීම් සඳහා භාවිත කරන්නේ නැත.', 'நீங்கள் சம்மதித்ததால் அதைப் பயன்படுத்துகிறோம். நாங்கள் அதை விற்பதில்லை, விளம்பரங்களுக்குப் பயன்படுத்துவதில்லை.'],
      ]),
    },
    {
      id: 'ai',
      title: ['What goes to Google’s AI', 'Google හි AI වෙත යන දේ', 'Google-இன் AI-க்குச் செல்வது'],
      items: listOf([
        ['Your work clips and your test answers go to Google Gemini, which writes notes on them for you and the assessor. An assessor’s message to you may also go there to be translated.', 'ඔබේ වැඩ වීඩියෝ සහ පරීක්ෂණයේ පිළිතුරු Google Gemini වෙත යයි. එය ඔබටත් තක්සේරුකරුටත් ඒවා ගැන සටහන් ලියයි. තක්සේරුකරුවෙකු ඔබට ලියන පණිවිඩයක් ද පරිවර්තනය කිරීමට එහි යා හැකිය.', 'உங்கள் வேலை வீடியோக்களும் பரீட்சைப் பதில்களும் Google Gemini-க்குச் செல்லும். அது உங்களுக்கும் மதிப்பீட்டாளருக்கும் அவற்றைப் பற்றிக் குறிப்புகள் எழுதும். மதிப்பீட்டாளர் உங்களுக்கு எழுதும் செய்தியும் மொழிபெயர்க்க அங்கே செல்லலாம்.'],
        ['While you film, the first few seconds of sound go to Gemini straight away, to check that you said the code. We don’t keep that piece of sound, even if you start again with a new code.', 'ඔබ රූගත කරන අතරතුර, ඔබ කේතය කීවාදැයි බැලීමට මුල් තත්පර කිහිපයේ හඬ එවෙලේම Gemini වෙත යයි. ඔබ අලුත් කේතයකින් නැවත ආරම්භ කළත්, එම හඬ කොටස අප තබා ගන්නේ නැත.', 'நீங்கள் வீடியோ எடுக்கும்போது, குறியீட்டைச் சொன்னீர்களா என்று பார்க்க, முதல் சில விநாடிகளின் ஒலி உடனே Gemini-க்குச் செல்லும். புதிய குறியீட்டுடன் மீண்டும் தொடங்கினாலும், அந்த ஒலித் துண்டை நாங்கள் வைத்திருப்பதில்லை.'],
        ['We use Google’s free version. Google may use what it receives to improve its products, and its reviewers may see and hear it.', 'අප භාවිත කරන්නේ Google හි නොමිලේ දෙන සංස්කරණයයි. Google සිය නිෂ්පාදන දියුණු කිරීමට ලැබෙන දේ භාවිත කළ හැකි අතර, එහි පරීක්ෂකයන්ට ඒවා නැරඹීමට සහ ඇසීමට හැකිය.', 'நாங்கள் Google-இன் இலவசப் பதிப்பைப் பயன்படுத்துகிறோம். Google தனக்குக் கிடைப்பதைத் தன் தயாரிப்புகளை மேம்படுத்தப் பயன்படுத்தலாம்; அதன் மதிப்பாய்வாளர்கள் அவற்றைப் பார்க்கலாம், கேட்கலாம்.'],
        ['If Google is busy, your clips and answers may reach Gemini through another company, Roar AI. It can keep the written notes and answers for up to 30 days, but not your videos or voice recordings.', 'Google කාර්යබහුල නම්, ඔබේ වීඩියෝ සහ පිළිතුරු Roar AI නම් වෙනත් සමාගමක් හරහා Gemini වෙත යා හැකිය. එයට ලිඛිත සටහන් සහ පිළිතුරු දින 30ක් දක්වා තබා ගත හැකි නමුත්, ඔබේ වීඩියෝ හෝ හඬ පටිගත කිරීම් තබා ගන්නේ නැත.', 'Google பரபரப்பாக இருந்தால், உங்கள் வீடியோக்களும் பதில்களும் Roar AI என்ற வேறு நிறுவனம் வழியாக Gemini-க்குச் செல்லலாம். அது எழுத்து வடிவக் குறிப்புகளையும் பதில்களையும் 30 நாட்கள் வரை வைத்திருக்கலாம்; ஆனால் உங்கள் வீடியோக்களையோ குரல் பதிவுகளையோ வைத்திருக்காது.'],
        ['We don’t send your NIC number, date of birth, address, location, documents or test video there, and we don’t attach your name. Google can hear anything you say in a clip or an answer, so don’t say private details.', 'ඔබේ හැඳුනුම්පත් අංකය, උපන් දිනය, ලිපිනය, ස්ථානය, ලියවිලි හෝ පරීක්ෂණයේ වීඩියෝව අප එහි යවන්නේ නැත. ඔබේ නම ද එක් කරන්නේ නැත. වීඩියෝවක හෝ පිළිතුරක ඔබ කියන ඕනෑම දෙයක් Google වෙත ඇසේ. ඒ නිසා පෞද්ගලික විස්තර කියන්න එපා.', 'உங்கள் அடையாள அட்டை இலக்கம், பிறந்த திகதி, முகவரி, இருப்பிடம், ஆவணங்கள், பரீட்சை வீடியோ ஆகியவற்றை அங்கே அனுப்ப மாட்டோம். உங்கள் பெயரையும் இணைக்க மாட்டோம். வீடியோவிலோ பதிலிலோ நீங்கள் சொல்வது எல்லாம் Google-க்குக் கேட்கும். அதனால் தனிப்பட்ட விபரங்களைச் சொல்லாதீர்கள்.'],
        ['The AI gives advice only. People make every decision.', 'AI දෙන්නේ උපදෙස් පමණයි. සෑම තීරණයක්ම ගන්නේ මිනිසුන්ය.', 'AI ஆலோசனை மட்டுமே தரும். எல்லா முடிவுகளையும் மனிதர்களே எடுக்கிறார்கள்.'],
      ]),
    },
    {
      id: 'people',
      title: ['Who sees it', 'එය දකින්නේ කවුද', 'யார் பார்ப்பார்கள்'],
      items: listOf([
        ['Assessors: your name, trade, years of work, clips, test answers (spoken and written) with their marks, and results. For the final, also the face photo from your NIC.', 'තක්සේරුකරුවන්: ඔබේ නම, වෘත්තිය, වැඩ කළ වසර, වීඩියෝ, පරීක්ෂණයේදී කියූ සහ ලිඛිත පිළිතුරු සහ ඒවායේ ලකුණු, සහ ප්‍රතිඵල. අවසාන තක්සේරුවේදී හැඳුනුම්පතෙන් ගත් මුහුණේ ඡායාරූපයත්.', 'மதிப்பீட்டாளர்கள்: உங்கள் பெயர், தொழில், வேலை செய்த ஆண்டுகள், வீடியோக்கள், பரீட்சையில் பேசிய மற்றும் எழுத்து வடிவப் பதில்கள், அவற்றின் புள்ளிகள், முடிவுகள். இறுதி மதிப்பீட்டில், அடையாள அட்டையிலிருந்து எடுத்த முகப் படமும்.'],
        ['Officers: your details, documents, and test with its recordings. In this test version, the bluetick team chooses the assessors and officers. They are not from TVEC.', 'නිලධාරීන්: ඔබේ විස්තර, ලියවිලි, සහ පරීක්ෂණය එහි පටිගත කිරීම් සමඟ. මෙම අත්හදා බැලීමේ සංස්කරණයේදී තක්සේරුකරුවන් සහ නිලධාරීන් තෝරන්නේ bluetick කණ්ඩායමයි. ඔවුන් TVEC ආයතනයෙන් නොවේ.', 'அதிகாரிகள்: உங்கள் விபரங்கள், ஆவணங்கள், பதிவுகளுடன் பரீட்சை. இந்தச் சோதனைப் பதிப்பில் மதிப்பீட்டாளர்களையும் அதிகாரிகளையும் bluetick குழு தெரிவு செய்கிறது. அவர்கள் TVEC-ஐச் சேர்ந்தவர்கள் அல்ல.'],
        ['When an assessor or officer opens one of your videos, photos or recordings, or an officer opens your details, we record who it was and when. That record is deleted when you delete your data.', 'තක්සේරුකරුවෙකු හෝ නිලධාරියෙකු ඔබේ වීඩියෝවක්, ඡායාරූපයක් හෝ පටිගත කිරීමක් විවෘත කළ විට, හෝ නිලධාරියෙකු ඔබේ විස්තර විවෘත කළ විට, ඒ කවුද සහ කවදාද යන්න අප සටහන් කර ගනිමු. ඔබ ඔබේ දත්ත මැකූ විට එම සටහන ද මැකේ.', 'மதிப்பீட்டாளரோ அதிகாரியோ உங்கள் வீடியோ, படம் அல்லது பதிவைத் திறக்கும்போது, அல்லது அதிகாரி உங்கள் விபரங்களைத் திறக்கும்போது, அது யார், எப்போது என்பதைப் பதிவு செய்கிறோம். உங்கள் தரவை நீங்கள் நீக்கும்போது அந்தப் பதிவும் நீக்கப்படும்.'],
        ['The few team members who run the system can open what is stored.', 'පද්ධතිය පවත්වාගෙන යන කණ්ඩායමේ කිහිප දෙනෙකුට ගබඩා කර ඇති දේ විවෘත කළ හැකිය.', 'கணினி அமைப்பை நடத்தும் குழு உறுப்பினர்கள் சிலர் சேமிக்கப்பட்டவற்றைத் திறக்கலாம்.'],
        ['Anyone with the link or QR code of your sample certificate: your name, trade, the date and the units you passed.', 'ඔබේ ආදර්ශ සහතිකයේ සබැඳිය හෝ QR කේතය ඇති ඕනෑම කෙනෙකුට: ඔබේ නම, වෘත්තිය, දිනය සහ සමත් වූ ඒකක.', 'உங்கள் மாதிரிச் சான்றிதழின் இணைப்பு அல்லது QR குறியீடு உள்ள எவரும்: உங்கள் பெயர், தொழில், திகதி, நீங்கள் சித்தியடைந்த அலகுகள்.'],
      ]),
    },
    {
      id: 'where',
      title: ['Where it is kept', 'එය තබා ඇත්තේ කොහේද', 'எங்கே வைக்கப்படுகிறது'],
      items: listOf([
        ['With companies we use to run the app: Google Firebase (records and sign-in), Supabase (videos and photos) and Render (our server). Their computers are outside Sri Lanka.', 'යෙදුම පවත්වාගෙන යාමට අප භාවිත කරන සමාගම් ළඟ: Google Firebase (වාර්තා සහ පිවිසීම), Supabase (වීඩියෝ සහ ඡායාරූප) සහ Render (අපේ සේවාදායකය). ඒවායේ පරිගණක ඇත්තේ ශ්‍රී ලංකාවෙන් පිටතයි.', 'செயலியை நடத்த நாங்கள் பயன்படுத்தும் நிறுவனங்களிடம்: Google Firebase (பதிவுகள், உள்நுழைவு), Supabase (வீடியோக்கள், படங்கள்), Render (எங்கள் சேவையகம்). அவற்றின் கணினிகள் இலங்கைக்கு வெளியே உள்ளன.'],
        ['Videos and photos are private. They open only through links that stop working after a few minutes.', 'වීඩියෝ සහ ඡායාරූප පෞද්ගලිකයි. ඒවා විවෘත වන්නේ විනාඩි කිහිපයකින් ක්‍රියා විරහිත වන සබැඳි හරහා පමණයි.', 'வீடியோக்களும் படங்களும் தனிப்பட்டவை. சில நிமிடங்களில் செயலிழக்கும் இணைப்புகள் மூலம் மட்டுமே அவை திறக்கும்.'],
        ['These companies also keep technical records, such as your IP address. Google reCAPTCHA looks at your browser to keep out robots. Your browser remembers your sign-in and language.', 'මෙම සමාගම් ඔබේ IP ලිපිනය වැනි තාක්ෂණික වාර්තා ද තබා ගනී. රොබෝවන් වැළැක්වීමට Google reCAPTCHA ඔබේ බ්‍රවුසරය පරීක්ෂා කරයි. ඔබේ පිවිසීම සහ භාෂාව ඔබේ බ්‍රවුසරයේ මතක තබා ගැනේ.', 'இந்த நிறுவனங்கள் உங்கள் IP முகவரி போன்ற தொழில்நுட்பப் பதிவுகளையும் வைத்திருக்கும். ரோபோக்களைத் தடுக்க Google reCAPTCHA உங்கள் உலாவியைப் பார்க்கும். உங்கள் உள்நுழைவையும் மொழியையும் உங்கள் உலாவி நினைவில் வைத்திருக்கும்.'],
      ]),
    },
    {
      id: 'time',
      title: ['How long we keep it', 'එය තබා ගන්නා කාලය', 'எவ்வளவு காலம் வைத்திருப்போம்'],
      items: listOf([
        ['While you have an account: your details, approved clips, portfolio, written test answers and marks, results and certificate. Without them there is no portfolio to show.', 'ඔබට ගිණුමක් ඇති තෙක්: ඔබේ විස්තර, අනුමත වීඩියෝ, සාක්ෂි ගොනුව, පරීක්ෂණයේ ලිඛිත පිළිතුරු සහ ලකුණු, ප්‍රතිඵල සහ සහතිකය. ඒවා නැතිව පෙන්වීමට සාක්ෂි ගොනුවක් නැත.', 'உங்களிடம் கணக்கு இருக்கும் வரை: உங்கள் விபரங்கள், அங்கீகரிக்கப்பட்ட வீடியோக்கள், சான்றுக் கோப்புறை, பரீட்சையின் எழுத்துப் பதில்களும் புள்ளிகளும், முடிவுகள், சான்றிதழ். அவை இல்லாமல் காட்டுவதற்குச் சான்றுக் கோப்புறை இருக்காது.'],
        autoDelete,
        ['If you stop before a final result, everything stays until you delete it.', 'අවසාන ප්‍රතිඵලයකට පෙර ඔබ නතර කළොත්, ඔබ මකන තෙක් සියල්ල පවතී.', 'இறுதி முடிவுக்கு முன் நீங்கள் நிறுத்தினால், நீங்கள் நீக்கும் வரை எல்லாம் இருக்கும்.'],
      ]),
    },
    {
      id: 'choices',
      title: ['What you can do', 'ඔබට කළ හැකි දේ', 'நீங்கள் செய்யக்கூடியவை'],
      items: listOf([
        ['Delete everything yourself, at any time, with “Delete my data”. You don’t need to give a reason. Assessors and officers need to write to us instead.', '“මගේ දත්ත මකන්න” මගින් ඕනෑම වේලාවක ඔබටම සියල්ල මැකිය හැකිය. හේතුවක් කීමට අවශ්‍ය නැත. තක්සේරුකරුවන් සහ නිලධාරීන් ඒ සඳහා අපට ලිවිය යුතුය.', '“என் தரவை நீக்கு” மூலம் எப்போது வேண்டுமானாலும் நீங்களே எல்லாவற்றையும் நீக்கலாம். காரணம் சொல்ல வேண்டியதில்லை. மதிப்பீட்டாளர்களும் அதிகாரிகளும் அதற்கு எங்களுக்கு எழுத வேண்டும்.'],
        ['We can’t delete what Google or Roar AI already received for the AI check, or a PDF someone has downloaded.', 'AI පරීක්ෂාවට Google හෝ Roar AI වෙත දැනටමත් ගිය දේ හෝ යමෙකු බාගත් PDF එකක් අපට මැකිය නොහැක.', 'AI சரிபார்ப்புக்காக Google-க்கோ Roar AI-க்கோ ஏற்கனவே சென்றதையோ யாராவது பதிவிறக்கிய PDF-ஐயோ எங்களால் நீக்க முடியாது.'],
        ['See and correct your details in the app. To ask for a copy of the rest, or if something is wrong, write to us.', 'ඔබේ විස්තර යෙදුම තුළ බලා නිවැරදි කරන්න. ඉතිරි දේවල පිටපතක් ඉල්ලීමට හෝ යමක් වැරදි නම් අපට ලියන්න.', 'உங்கள் விபரங்களைச் செயலியில் பார்த்துத் திருத்துங்கள். மற்றவற்றின் பிரதியைக் கேட்க, அல்லது ஏதாவது தவறாக இருந்தால், எங்களுக்கு எழுதுங்கள்.'],
        ['You can also complain to the Data Protection Authority of Sri Lanka.', 'ශ්‍රී ලංකා දත්ත ආරක්ෂණ අධිකාරියටත් ඔබට පැමිණිලි කළ හැකිය.', 'இலங்கையின் தரவுப் பாதுகாப்பு அதிகாரசபையிடமும் நீங்கள் முறைப்பாடு செய்யலாம்.'],
      ]),
    },
    {
      id: 'changes',
      title: ['If this changes', 'මෙය වෙනස් වුවහොත්', 'இது மாறினால்'],
      items: listOf([
        ['We change this page first. If we want to keep or share something new, the app asks you to agree again.', 'අප මුලින් මෙම පිටුව වෙනස් කරමු. අලුත් දෙයක් තබා ගැනීමට හෝ බෙදා ගැනීමට අවශ්‍ය නම්, යෙදුම නැවත ඔබේ එකඟතාව ඉල්ලයි.', 'முதலில் இந்தப் பக்கத்தை மாற்றுவோம். புதிதாக ஒன்றை வைத்திருக்க அல்லது பகிர விரும்பினால், செயலி மீண்டும் உங்கள் சம்மதத்தைக் கேட்கும்.'],
      ]),
    },
  ]),
}

export const PRIVACY_TEXT = forEachLanguage(LINES)
