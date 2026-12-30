import { HELP as PROJECTS_HELP } from './help/projects.js';
import { HELP as DATABASE_HELP } from './help/database.js';
import { HELP as RATELIMIT_HELP } from './help/ratelimit.js';
import { HELP as MISC_HELP } from './help/misc.js';

// Help text for the "i" popups next to form labels. Keyed by field id.
// Each entry has an English and a Tamil version: { title, what, when, example? }.

const h = (en, ta) => ({ en, ta });

const RUNNER_HELP = {
  // ---- Request / authentication ----
  auth: h(
    { title: 'Authentication', what: 'How the test proves who it is to your API.', when: 'Pick Bearer token for JWT APIs, Cookie for session logins, or None for public endpoints. Login modes let the test sign in for you.' },
    { title: 'அங்கீகாரம் (Authentication)', what: 'உங்கள் API-க்கு டெஸ்ட் தன்னை எப்படி அடையாளப்படுத்தும் என்பது.', when: 'JWT API-க்கு Bearer token, session login-க்கு Cookie, பொது endpoint-க்கு None. Login முறைகளில் டெஸ்டே உள்நுழைந்துகொள்ளும்.' }
  ),
  expectedStatus: h(
    { title: 'Expected Status', what: 'The HTTP status code(s) that count as a successful response.', when: 'Use 200 for most reads, 201 for creates. List several with commas if more than one is fine. Any other status is counted as a failure.', example: '200,201' },
    { title: 'எதிர்பார்க்கும் Status', what: 'வெற்றியாகக் கருதப்படும் HTTP status code(கள்).', when: 'பெரும்பாலும் 200, உருவாக்கத்துக்கு 201. ஒன்றுக்கு மேல் ஏற்கலாம் என்றால் கமாவால் பிரிக்கவும். மற்ற status-கள் தோல்வியாகக் கணக்கிடப்படும்.', example: '200,201' }
  ),
  loginUrl: h(
    { title: 'Login Endpoint URL', what: 'The API address the test calls first to sign in and get a token.', when: 'Needed when each virtual user must log in before calling the main API.', example: 'https://api.example.com/auth/login' },
    { title: 'Login Endpoint URL', what: 'டோக்கன் பெற டெஸ்ட் முதலில் அழைக்கும் உள்நுழைவு API முகவரி.', when: 'ஒவ்வொரு virtual user-உம் முதன்மை API-ஐ அழைக்கும் முன் உள்நுழைய வேண்டியிருந்தால் தேவை.', example: 'https://api.example.com/auth/login' }
  ),
  refreshUrl: h(
    { title: 'Refresh Token URL', what: 'The API address used to get a new access token when the old one expires.', when: 'Only for long tests (endurance) where tokens expire mid-run. Optional.' },
    { title: 'Refresh Token URL', what: 'பழைய access token காலாவதியானதும் புதியதைப் பெற உதவும் API முகவரி.', when: 'டோக்கன் ஓட்டத்தின் நடுவில் காலாவதியாகும் நீண்ட டெஸ்ட்களுக்கு மட்டும். விருப்பத்தேர்வு.' }
  ),
  accessPath: h(
    { title: 'Access Token JSON Path(s)', what: 'Where to find the access token inside the login response.', when: 'Use dot notation. List several paths with commas and the first one found is used.', example: 'data.accessToken' },
    { title: 'Access Token JSON Path(s)', what: 'Login பதிலில் access token எங்கே உள்ளது என்பது.', when: 'புள்ளி குறிமுறையில் எழுதவும். பல பாதைகளை கமாவால் பிரிக்கலாம்; முதலில் கிடைப்பது பயன்படுத்தப்படும்.', example: 'data.accessToken' }
  ),
  refreshPath: h(
    { title: 'Refresh Token JSON Path(s)', what: 'Where to find the refresh token inside the login response.', when: 'Needed only if you set a Refresh Token URL.', example: 'data.refreshToken' },
    { title: 'Refresh Token JSON Path(s)', what: 'Login பதிலில் refresh token எங்கே உள்ளது என்பது.', when: 'Refresh Token URL கொடுத்திருந்தால் மட்டும் தேவை.', example: 'data.refreshToken' }
  ),
  usePicker: h(
    { title: 'Pick from project endpoints', what: 'Choose the URL from the APIs saved in your project instead of typing it.', when: 'Use it to avoid typos and reuse the project\'s saved headers and settings.' },
    { title: 'Project endpoints-இல் தேர்வு', what: 'URL-ஐ தட்டச்சு செய்யாமல், உங்கள் project-இல் சேமித்த API-களில் இருந்து தேர்வு செய்யலாம்.', when: 'எழுத்துப் பிழைகளைத் தவிர்க்கவும், project-இன் சேமித்த headers / அமைப்புகளை மீண்டும் பயன்படுத்தவும்.' }
  ),
  requiredFields: h(
    { title: 'Required response fields', what: 'Fields that must exist in the JSON response for the call to count as a success.', when: 'Use it to catch APIs that return 200 but with an empty or wrong body.', example: 'data.token, data.user.id' },
    { title: 'பதிலில் தேவையான fields', what: 'JSON பதிலில் கட்டாயம் இருக்க வேண்டிய fields. இல்லையெனில் அந்த அழைப்பு தோல்வி.', when: '200 வந்தாலும் உள்ளடக்கம் காலியாக அல்லது தவறாக இருக்கும் API-களைப் பிடிக்க.', example: 'data.token, data.user.id' }
  ),
  bearer: h(
    { title: 'Bearer Token', what: 'A ready-made token sent in the Authorization header.', when: 'When you already have a token and don\'t need the test to log in. Tokens can expire, so use fresh ones for long runs.' },
    { title: 'Bearer Token', what: 'Authorization header-இல் அனுப்பப்படும் தயார் token.', when: 'ஏற்கனவே token இருந்து, டெஸ்ட் உள்நுழைய வேண்டாம் என்றால். Token காலாவதியாகலாம்; நீண்ட டெஸ்ட்களுக்குப் புதியதைப் பயன்படுத்தவும்.' }
  ),
  cookie: h(
    { title: 'Cookie / Session', what: 'A session string sent in the Cookie header.', when: 'For APIs that use browser-style session logins instead of tokens.' },
    { title: 'Cookie / Session', what: 'Cookie header-இல் அனுப்பப்படும் session சரம்.', when: 'Token-க்குப் பதிலாக browser-பாணி session உள்நுழைவு பயன்படுத்தும் API-களுக்கு.' }
  ),
  headers: h(
    { title: 'Headers (JSON)', what: 'Extra HTTP headers sent with every request, written as a JSON object.', when: 'For content type, API keys, language or any custom header your API expects.', example: '{"Content-Type":"application/json"}' },
    { title: 'Headers (JSON)', what: 'ஒவ்வொரு கோரிக்கையுடனும் அனுப்பப்படும் கூடுதல் HTTP headers (JSON வடிவில்).', when: 'Content type, API key, மொழி அல்லது உங்கள் API எதிர்பார்க்கும் எந்த header-க்கும்.', example: '{"Content-Type":"application/json"}' }
  ),
  payload: h(
    { title: 'Payload (JSON)', what: 'The request body sent for POST, PUT and PATCH calls.', when: 'Use {{vu}} for the virtual user number or {{csv.email}} to read values from your test-users CSV so every user sends different data.', example: '{"email":"{{csv.email}}"}' },
    { title: 'Payload (JSON)', what: 'POST, PUT, PATCH அழைப்புகளில் அனுப்பப்படும் கோரிக்கை உள்ளடக்கம்.', when: 'ஒவ்வொரு user-உம் வெவ்வேறு தரவு அனுப்ப {{vu}} (virtual user எண்) அல்லது {{csv.email}} (CSV-இல் இருந்து) பயன்படுத்தலாம்.', example: '{"email":"{{csv.email}}"}' }
  ),

  // ---- Scenario details ----
  scenarioName: h(
    { title: 'Scenario Name', what: 'A label for this test run.', when: 'Use a clear name so you can recognise the run later in History and Reports.' },
    { title: 'Scenario பெயர்', what: 'இந்த டெஸ்ட் ஓட்டத்துக்கான பெயர்.', when: 'பிறகு History, Reports-இல் எளிதில் அடையாளம் காண தெளிவான பெயர் வைக்கவும்.' }
  ),
  project: h(
    { title: 'Project', what: 'The project this test belongs to.', when: 'Pick one to group results and to reuse its saved environments and endpoints.' },
    { title: 'Project', what: 'இந்த டெஸ்ட் எந்த project-ஐச் சேர்ந்தது என்பது.', when: 'முடிவுகளை குழுவாக்கவும், அதன் சேமித்த environments / endpoints-ஐப் பயன்படுத்தவும் தேர்வு செய்யவும்.' }
  ),
  environment: h(
    { title: 'Environment (URL Source)', what: 'Which base URL set (for example dev, UAT, production) the test should call.', when: 'Switch it to run the same test against a different environment without editing URLs.' },
    { title: 'Environment (URL மூலம்)', what: 'டெஸ்ட் எந்த base URL தொகுப்பை (dev, UAT, production) அழைக்க வேண்டும் என்பது.', when: 'URL-ஐ மாற்றாமல் அதே டெஸ்டை வேறு environment-இல் ஓட்ட இதை மாற்றவும்.' }
  ),

  // ---- Multi-step flow ----
  stepUrl: h(
    { title: 'Endpoint URL (step)', what: 'The API address this step calls.', when: 'You can use {{userId}}, {{vu}} or values extracted from earlier steps in the URL.', example: '/users/{{userId}}/orders' },
    { title: 'Endpoint URL (படி)', what: 'இந்தப் படி அழைக்கும் API முகவரி.', when: 'URL-இல் {{userId}}, {{vu}} அல்லது முந்தைய படிகளில் இருந்து எடுத்த மதிப்புகளைப் பயன்படுத்தலாம்.', example: '/users/{{userId}}/orders' }
  ),
  stepBearer: h(
    { title: 'Bearer Token (step)', what: 'A token used only for this step.', when: 'Leave empty to use the flow\'s login token. Fill it only when this step needs a different token.' },
    { title: 'Bearer Token (படி)', what: 'இந்தப் படிக்கு மட்டும் பயன்படும் token.', when: 'Flow-இன் login token போதும் என்றால் காலியாக விடவும். இந்தப் படிக்கு வேறு token வேண்டுமானால் மட்டும் நிரப்பவும்.' }
  ),
  stepPayload: h(
    { title: 'Request Payload (step)', what: 'The JSON body sent in this step.', when: 'Use {{variable}} to insert values captured by earlier steps.', example: '{"orderId":"{{orderId}}"}' },
    { title: 'Request Payload (படி)', what: 'இந்தப் படியில் அனுப்பப்படும் JSON உள்ளடக்கம்.', when: 'முந்தைய படிகளில் பிடித்த மதிப்புகளைச் சேர்க்க {{variable}} பயன்படுத்தவும்.', example: '{"orderId":"{{orderId}}"}' }
  ),
  stepExtract: h(
    { title: 'Extract Variables for Next Steps', what: 'Saves values from this step\'s response so later steps can reuse them.', when: 'Use it when a later step needs an id or token returned here, for example an order id after creating an order.', example: 'orderId = data.id' },
    { title: 'அடுத்த படிகளுக்கான Variables', what: 'இந்தப் படியின் பதிலில் இருந்து மதிப்புகளைச் சேமித்து, பின் வரும் படிகள் பயன்படுத்த உதவும்.', when: 'இங்கு கிடைக்கும் id அல்லது token அடுத்த படிக்குத் தேவைப்பட்டால் (உதா: order உருவாக்கியபின் order id).', example: 'orderId = data.id' }
  ),

  // ---- Load scenario & SLA ----
  testScenario: h(
    { title: 'Test type', what: 'The shape of the load: Smoke is a quick sanity check, Load is normal traffic, Stress and Spike push past normal, Endurance runs long.', when: 'Start with Smoke to confirm everything works, then Load for realistic traffic, then Stress / Spike to find limits.' },
    { title: 'டெஸ்ட் வகை', what: 'சுமையின் வடிவம்: Smoke = விரைவு சோதனை, Load = சாதாரண போக்குவரத்து, Stress / Spike = வரம்புக்கு மேல் தள்ளுவது, Endurance = நீண்ட நேரம்.', when: 'முதலில் Smoke-இல் எல்லாம் வேலை செய்கிறதா என்று பாருங்கள்; பிறகு Load; வரம்பைக் கண்டறிய Stress / Spike.' }
  ),
  executionMode: h(
    { title: 'Execution Mode', what: 'How the load is generated: by time (duration), by iterations per user, or at a target rate.', when: 'Use duration for most tests, per-user iterations when each user must do an exact number of calls.' },
    { title: 'Execution Mode', what: 'சுமை எப்படி உருவாக்கப்படுகிறது: நேரம் (duration), ஒவ்வொரு user-க்கும் எத்தனை முறை, அல்லது இலக்கு வீதம்.', when: 'பெரும்பாலான டெஸ்ட்களுக்கு duration; ஒவ்வொரு user-உம் சரியான எண்ணிக்கை அழைப்பு செய்ய வேண்டுமானால் per-user.' }
  ),
  vus: h(
    { title: 'Virtual Users (VUs)', what: 'How many simulated users call your API at the same time.', when: 'Set it to the number of users you expect at peak. Start small (1–10) and increase gradually.' },
    { title: 'Virtual Users (VUs)', what: 'ஒரே நேரத்தில் உங்கள் API-ஐ அழைக்கும் போலி பயனர்களின் எண்ணிக்கை.', when: 'உச்ச நேரத்தில் எதிர்பார்க்கும் பயனர் எண்ணிக்கையை வைக்கவும். சிறியதில் (1–10) தொடங்கி படிப்படியாக உயர்த்தவும்.' }
  ),
  duration: h(
    { title: 'Duration / Iterations', what: 'How long the test runs (or how many times each user repeats the call).', when: 'Short (10–30s) for a quick check; several minutes for stable averages; hours for endurance.', example: '30s, 5m' },
    { title: 'Duration / Iterations', what: 'டெஸ்ட் எவ்வளவு நேரம் ஓடும் (அல்லது ஒவ்வொரு user-உம் எத்தனை முறை அழைப்பார்).', when: 'விரைவு சோதனைக்கு 10–30s; நிலையான சராசரிக்கு சில நிமிடங்கள்; endurance-க்கு மணிநேரங்கள்.', example: '30s, 5m' }
  ),
  targetRps: h(
    { title: 'Target RPS', what: 'Requests per second you expect the API to handle.', when: 'The test passes the throughput check only if the achieved RPS reaches this number. Leave it low for a smoke test.' },
    { title: 'Target RPS', what: 'API வினாடிக்கு கையாள வேண்டும் என்று எதிர்பார்க்கும் கோரிக்கைகள்.', when: 'அடையப்பட்ட RPS இந்த எண்ணை எட்டினால் மட்டுமே throughput சோதனை வெற்றி. Smoke டெஸ்டுக்குக் குறைவாக வைக்கவும்.' }
  ),
  targetVus: h(
    { title: 'Target VUs', what: 'The number of concurrent users you expect in real use.', when: 'Used in the report to compare the users you planned with the users the test actually reached.' },
    { title: 'Target VUs', what: 'நிஜப் பயன்பாட்டில் எதிர்பார்க்கும் ஒரே நேரப் பயனர்கள்.', when: 'திட்டமிட்ட பயனர்களையும் டெஸ்ட் உண்மையில் எட்டிய பயனர்களையும் அறிக்கையில் ஒப்பிட பயன்படும்.' }
  ),
  maxAvg: h(
    { title: 'Max average response (ms)', what: 'The slowest average response time you accept.', when: 'Set it to your SLA. If the average goes above it, the run fails the SLA.', example: '500' },
    { title: 'அதிகபட்ச சராசரி பதில் (ms)', what: 'நீங்கள் ஏற்கும் மிகக் குறைந்த வேகமான சராசரி பதில் நேரம்.', when: 'உங்கள் SLA-வை வைக்கவும். சராசரி இதைத் தாண்டினால் SLA தோல்வி.', example: '500' }
  ),
  maxP95: h(
    { title: 'Max P95 (ms)', what: '95% of requests must finish within this time. It shows how slow the slower requests are.', when: 'More honest than the average because it exposes slow outliers. Usually 2–3× the average target.', example: '1000' },
    { title: 'அதிகபட்ச P95 (ms)', what: '95% கோரிக்கைகள் இந்த நேரத்துக்குள் முடிய வேண்டும். மெதுவான கோரிக்கைகள் எவ்வளவு மெதுவானவை என்பதைக் காட்டும்.', when: 'சராசரியை விட உண்மையானது; மெதுவான அழைப்புகளை வெளிப்படுத்தும். பொதுவாக சராசரி இலக்கின் 2–3 மடங்கு.', example: '1000' }
  ),
  maxError: h(
    { title: 'Max error rate (%)', what: 'The highest share of failed requests you accept.', when: 'Use 0–1% for normal tests. Raise it only for stress tests where some failures are expected.', example: '1' },
    { title: 'அதிகபட்ச பிழை விகிதம் (%)', what: 'நீங்கள் ஏற்கும் தோல்வி கோரிக்கைகளின் அதிகபட்ச சதவீதம்.', when: 'சாதாரண டெஸ்ட்களுக்கு 0–1%. சில தோல்விகள் எதிர்பார்க்கப்படும் stress டெஸ்ட்களில் மட்டும் உயர்த்தவும்.', example: '1' }
  ),

  // ---- Rate limit strategy ----
  rlStrategy: h(
    { title: 'Rate-Limit Execution Strategy', what: 'Tells the test how to behave when your API limits how many requests it accepts.', when: 'Use it when your API returns 429 (Too Many Requests) so the test slows down instead of failing, or turn protection off to stress the limit on purpose.' },
    { title: 'Rate-Limit Execution Strategy', what: 'உங்கள் API கோரிக்கைகளுக்கு வரம்பு வைத்திருக்கும்போது டெஸ்ட் எப்படி நடந்துகொள்ள வேண்டும் என்பது.', when: 'API 429 (Too Many Requests) தருமானால், டெஸ்ட் தோல்வியடையாமல் வேகத்தைக் குறைக்க; அல்லது வேண்டுமென்றே வரம்பை சோதிக்க பாதுகாப்பை அணைக்க.' }
  ),
  rlMode: h(
    { title: 'Rate-limit mode', what: 'How the limit is found. Auto reads it from response headers, Manual uses your numbers, Hybrid uses headers and falls back to your numbers.', when: 'Hybrid is the safe choice when you are not sure the API sends limit headers.' },
    { title: 'Rate-limit முறை', what: 'வரம்பு எப்படிக் கண்டறியப்படுகிறது. Auto = response headers, Manual = உங்கள் எண்கள், Hybrid = headers, இல்லையெனில் உங்கள் எண்கள்.', when: 'API limit headers அனுப்புமா என்று உறுதியில்லாவிட்டால் Hybrid பாதுகாப்பானது.' }
  ),
  rlScope: h(
    { title: 'Scope', what: 'Who the limit applies to: each IP, each user, each API key, or everyone together.', when: 'Choose Unknown if you don\'t know; the test then tracks the limit per endpoint.' },
    { title: 'Scope', what: 'வரம்பு யாருக்குப் பொருந்தும்: ஒவ்வொரு IP, பயனர், API key அல்லது அனைவருக்கும் சேர்த்து.', when: 'தெரியாவிட்டால் Unknown; அப்போது டெஸ்ட் ஒவ்வொரு endpoint-க்கும் வரம்பைக் கண்காணிக்கும்.' }
  ),
  rlMax: h(
    { title: 'Rate Limit (Max Reqs)', what: 'How many requests your API allows in one time window.', when: 'Fill it when you know the limit (for example 100 per minute) so the test stays under it.', example: '100' },
    { title: 'Rate Limit (Max Reqs)', what: 'ஒரு நேர சாளரத்தில் உங்கள் API அனுமதிக்கும் கோரிக்கைகள்.', when: 'வரம்பு தெரிந்தால் (உதா: நிமிடத்துக்கு 100) நிரப்பவும்; டெஸ்ட் அதற்குள் இருக்கும்.', example: '100' }
  ),
  rlWindow: h(
    { title: 'Window (sec)', what: 'The length of the time window the limit applies to, in seconds.', when: 'Use 60 for "per minute" limits, 1 for "per second".', example: '60' },
    { title: 'Window (sec)', what: 'வரம்பு பொருந்தும் நேர சாளரத்தின் நீளம் (விநாடிகளில்).', when: '"நிமிடத்துக்கு" வரம்புக்கு 60, "வினாடிக்கு" என்றால் 1.', example: '60' }
  ),
  rlRetries: h(
    { title: 'Max 429 Retries', what: 'How many times to retry a request after getting 429 (Too Many Requests), waiting as the API asks.', when: 'Use 2–3 so brief throttling doesn\'t count as a failure. Use 0 to see raw 429 errors.' },
    { title: 'Max 429 Retries', what: '429 (Too Many Requests) வந்ததும், API கேட்கும் நேரம் காத்திருந்து எத்தனை முறை மீண்டும் முயல வேண்டும்.', when: 'சிறு தடையை தோல்வியாகக் கணக்கிடாமல் இருக்க 2–3. நேரடி 429 பிழைகளைப் பார்க்க 0.' }
  ),
  dbMonitoring: h(
    { title: 'Database Load Monitoring', what: 'Watches your database (connections, locks, load) while the API test is running.', when: 'Turn it on when you want to know whether the database is the bottleneck. Needs a saved database connection.' },
    { title: 'Database Load Monitoring', what: 'API டெஸ்ட் ஓடும்போது உங்கள் database-ஐ (connections, locks, சுமை) கண்காணிக்கும்.', when: 'Database தான் தடையா என்று அறிய வேண்டுமானால் இயக்கவும். சேமித்த database இணைப்பு தேவை.' }
  ),

  requestUrl: h(
    { title: 'HTTP method & URL', what: 'The method (GET, POST, PUT, PATCH, DELETE) and the full address of the API you want to test.', when: 'Use GET to read data, POST to create, PUT / PATCH to update, DELETE to remove. Type the URL or use "Pick from project endpoints".', example: 'POST https://api.example.com/api/users' },
    { title: 'HTTP method & URL', what: 'டெஸ்ட் செய்ய வேண்டிய API-இன் method (GET, POST, PUT, PATCH, DELETE) மற்றும் முழு முகவரி.', when: 'தரவு படிக்க GET, உருவாக்க POST, புதுப்பிக்க PUT / PATCH, நீக்க DELETE. URL-ஐ தட்டச்சு செய்யலாம் அல்லது "Pick from project endpoints" பயன்படுத்தலாம்.', example: 'POST https://api.example.com/api/users' }
  ),
  refreshStep: h(
    { title: 'Include refresh-token step', what: 'Adds a step that exchanges the refresh token for a new access token during the flow.', when: 'Turn on for long runs where the access token expires (for example after 15 minutes).' },
    { title: 'Refresh-token படி சேர்', what: 'Flow-இல் refresh token கொடுத்து புதிய access token பெறும் ஒரு படியைச் சேர்க்கும்.', when: 'Access token காலாவதியாகும் (உதா: 15 நிமிடம்) நீண்ட ஓட்டங்களுக்கு இயக்கவும்.' }
  ),
  loginOnce: h(
    { title: 'Login once per user', what: 'Each virtual user logs in only in its first iteration; later iterations skip the login steps and reuse the session.', when: 'Use for timed tests so you measure the real API instead of logging in again and again (and sending an OTP every time).' },
    { title: 'ஒரு பயனருக்கு ஒரு முறை Login', what: 'ஒவ்வொரு virtual user-உம் முதல் சுற்றில் மட்டும் உள்நுழையும்; பின்வரும் சுற்றுகள் login படிகளைத் தவிர்த்து அதே session-ஐப் பயன்படுத்தும்.', when: 'நேர அடிப்படையிலான டெஸ்ட்களில், திரும்பத் திரும்ப login (மற்றும் ஒவ்வொரு முறையும் OTP) செய்யாமல் உண்மையான API-ஐ அளக்க.' }
  ),
  stepStatus: h(
    { title: 'Expected status (step)', what: 'The HTTP status code(s) that count as success for this step.', when: 'Use 200 for most calls and 201 for creates. Separate several codes with commas.', example: '200,201' },
    { title: 'எதிர்பார்க்கும் status (படி)', what: 'இந்தப் படிக்கு வெற்றியாகக் கருதப்படும் HTTP status code(கள்).', when: 'பெரும்பாலும் 200, உருவாக்கத்துக்கு 201. பலவற்றை கமாவால் பிரிக்கவும்.', example: '200,201' }
  ),
  stepMethod: h(
    { title: 'HTTP method (step)', what: 'The HTTP method this step uses.', when: 'GET to read, POST to create or submit, PUT / PATCH to update, DELETE to remove.' },
    { title: 'HTTP method (படி)', what: 'இந்தப் படி பயன்படுத்தும் HTTP method.', when: 'படிக்க GET, உருவாக்க / சமர்ப்பிக்க POST, புதுப்பிக்க PUT / PATCH, நீக்க DELETE.' }
  ),
};

// Everything, merged. Other areas keep their own files under src/help/.
export const FIELD_HELP = { ...RUNNER_HELP, ...PROJECTS_HELP, ...DATABASE_HELP, ...RATELIMIT_HELP, ...MISC_HELP };
