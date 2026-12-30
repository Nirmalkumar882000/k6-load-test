// Help text for the "i" popups on the Rate Limits page. Same shape as fieldHelp.js.
const h = (en, ta) => ({ en, ta });

export const HELP = {
  rl_method: h(
    { title: 'HTTP Method', what: 'The kind of request (GET, POST, PUT, PATCH, DELETE) this limit applies to.', when: 'Rate limits are often set per method. Choose the one your API limits, for example POST for login or OTP requests.' },
    { title: 'HTTP Method', what: 'இந்த வரம்பு பொருந்தும் கோரிக்கை வகை (GET, POST, PUT, PATCH, DELETE).', when: 'வரம்புகள் பெரும்பாலும் method வாரியாக இருக்கும். உங்கள் API வரம்பிடும் method-ஐத் தேர்வு செய்யவும்; உதா: login / OTP-க்கு POST.' }
  ),
  rl_url: h(
    { title: 'Endpoint URL', what: 'The full address of the API endpoint that has a rate limit.', when: 'Enter the exact URL you test. The same method and URL together identify one policy.', example: 'https://api.example.com/v1/auth/otp/request' },
    { title: 'Endpoint URL', what: 'வரம்பு உள்ள API endpoint-இன் முழு முகவரி.', when: 'நீங்கள் சோதிக்கும் சரியான URL-ஐ உள்ளிடவும். Method + URL சேர்ந்து ஒரு கொள்கையை அடையாளப்படுத்தும்.', example: 'https://api.example.com/v1/auth/otp/request' }
  ),
  rl_mode: h(
    { title: 'Detection Mode', what: 'How the limit is found. Auto reads it from response headers, Manual uses the numbers you type, Hybrid uses headers and falls back to your numbers.', when: 'Choose Hybrid if you are not sure the API sends limit headers. Choose Manual when you know the exact limit.' },
    { title: 'Detection Mode', what: 'வரம்பு எப்படிக் கண்டறியப்படுகிறது. Auto = response headers, Manual = நீங்கள் தரும் எண்கள், Hybrid = headers, இல்லையெனில் உங்கள் எண்கள்.', when: 'API limit headers அனுப்புமா என்று தெரியாவிட்டால் Hybrid. சரியான வரம்பு தெரிந்தால் Manual.' }
  ),
  rl_max: h(
    { title: 'Max Requests', what: 'How many requests the API allows in one time window.', when: 'Fill it when you know the limit (for example 100 per minute) so the test stays under it. Leave empty to auto-detect.', example: '100' },
    { title: 'Max Requests', what: 'ஒரு நேர சாளரத்தில் API அனுமதிக்கும் கோரிக்கைகளின் எண்ணிக்கை.', when: 'வரம்பு தெரிந்தால் (உதா: நிமிடத்துக்கு 100) நிரப்பவும்; டெஸ்ட் அதற்குள் இருக்கும். தானாகக் கண்டறிய காலியாக விடவும்.', example: '100' }
  ),
  rl_window: h(
    { title: 'Window (sec)', what: 'The length of the time window the limit applies to, in seconds.', when: 'Use 60 for "per minute" limits and 1 for "per second".', example: '60' },
    { title: 'Window (sec)', what: 'வரம்பு பொருந்தும் நேர சாளரத்தின் நீளம் (விநாடிகளில்).', when: '"நிமிடத்துக்கு" வரம்புக்கு 60, "வினாடிக்கு" என்றால் 1.', example: '60' }
  ),
  rl_protection: h(
    { title: 'Protected Scheduling', what: 'Slows the test down automatically so it stays inside the rate limit.', when: 'Keep it on for normal tests. Turn it off only when you want to hit the limit on purpose (an intentional 429 stress test).' },
    { title: 'Protected Scheduling', what: 'Rate limit-க்குள் இருக்க டெஸ்ட் தானாக வேகத்தைக் குறைக்கும்.', when: 'சாதாரண டெஸ்ட்களுக்கு இயக்கியே வைக்கவும். வேண்டுமென்றே வரம்பை மீறி 429 சோதிக்க விரும்பினால் மட்டும் அணைக்கவும்.' }
  ),
  rl_burst: h(
    { title: 'Burst Limit', what: 'Extra requests the API allows in a very short spike on top of the normal limit.', when: 'Set it only if your API documents a burst allowance. Otherwise leave it empty.' },
    { title: 'Burst Limit', what: 'சாதாரண வரம்புக்கு மேல், மிகக் குறுகிய உச்சத்தில் API அனுமதிக்கும் கூடுதல் கோரிக்கைகள்.', when: 'உங்கள் API burst அனுமதியை ஆவணப்படுத்தியிருந்தால் மட்டும் நிரப்பவும்; இல்லையெனில் காலியாக விடவும்.' }
  ),
  rl_scope: h(
    { title: 'Scope', what: 'Who the limit applies to: each IP, each user, each API key, or everyone together.', when: 'Choose Unknown if you are not sure. The test then tracks the limit per endpoint.' },
    { title: 'Scope', what: 'வரம்பு யாருக்குப் பொருந்தும்: ஒவ்வொரு IP, பயனர், API key அல்லது அனைவருக்கும் சேர்த்து.', when: 'உறுதியில்லாவிட்டால் Unknown; அப்போது டெஸ்ட் ஒவ்வொரு endpoint-க்கும் வரம்பைக் கண்காணிக்கும்.' }
  ),
  rl_safety: h(
    { title: 'Safety Margin (%)', what: 'How far below the limit the test should stay, as a percentage.', when: 'A margin of 10 means the test uses at most 90% of the limit, which avoids accidental 429 errors.', example: '10' },
    { title: 'Safety Margin (%)', what: 'வரம்புக்கு எவ்வளவு சதவீதம் கீழே டெஸ்ட் இருக்க வேண்டும்.', when: '10 என்றால் வரம்பின் அதிகபட்சம் 90% மட்டுமே பயன்படுத்தப்படும்; தற்செயலான 429 பிழைகளைத் தவிர்க்கும்.', example: '10' }
  ),
  rl_retries: h(
    { title: 'Max 429 Retries', what: 'How many times to retry a request after a 429 (Too Many Requests) response.', when: 'Use 2–3 so short throttling does not count as a failure. Use 0 to see raw 429 errors.', example: '2' },
    { title: 'Max 429 Retries', what: '429 (Too Many Requests) வந்த பிறகு எத்தனை முறை மீண்டும் முயல வேண்டும்.', when: 'சிறு தடையை தோல்வியாகக் கணக்கிடாமல் இருக்க 2–3. நேரடி 429 பிழைகளைப் பார்க்க 0.', example: '2' }
  ),
  rl_search: h(
    { title: 'Search endpoints', what: 'Filters the endpoint list as you type.', when: 'Type part of a URL or a method (for example "otp" or "POST") to find an endpoint quickly.', example: 'otp' },
    { title: 'Endpoints தேடல்', what: 'நீங்கள் தட்டச்சு செய்யும்போதே endpoint பட்டியலை வடிகட்டும்.', when: 'URL-இன் ஒரு பகுதி அல்லது method (உதா: "otp", "POST") தட்டச்சு செய்து endpoint-ஐ விரைவாகக் கண்டறியலாம்.', example: 'otp' }
  ),
  rl_pageSize: h(
    { title: 'Rows per page', what: 'How many endpoints are shown on one page of the table.', when: 'Pick a bigger number to see more endpoints at once, a smaller one for a shorter page.' },
    { title: 'Rows per page', what: 'அட்டவணையின் ஒரு பக்கத்தில் எத்தனை endpoints காட்டப்படும்.', when: 'ஒரே நேரத்தில் அதிகம் பார்க்க பெரிய எண்; பக்கம் சிறியதாக இருக்க சிறிய எண்.' }
  ),
};
