// Help text for the "i" popups on the Projects page. Same shape as fieldHelp.js:
// { id: { en: {title, what, when, example?}, ta: {...} } }. Ids are prefixed prj_ so they stay unique across the app.
const h = (en, ta) => ({ en, ta });

export const HELP = {
  prj_filterSearch: h(
    { title: 'Search projects', what: 'Filters the project list by name or by any of its URLs.', when: 'Use it when you have many projects and want to find one quickly.', example: 'fleet' },
    { title: 'Project தேடல்', what: 'Project பெயர் அல்லது அதன் URL மூலம் பட்டியலை வடிகட்டும்.', when: 'நிறைய projects இருக்கும்போது ஒன்றை விரைவாகக் கண்டுபிடிக்க.', example: 'fleet' }
  ),
  prj_filterLogin: h(
    { title: 'Filter by login type', what: 'Shows only projects that sign in with the chosen method (OTP or email & password).', when: 'Use it to find projects that need a particular kind of test user.' },
    { title: 'Login வகை வடிகட்டி', what: 'தேர்ந்த முறையில் (OTP அல்லது email & password) உள்நுழையும் projects-ஐ மட்டும் காட்டும்.', when: 'குறிப்பிட்ட வகை test user தேவைப்படும் projects-ஐ கண்டறிய.' }
  ),
  prj_filterToken: h(
    { title: 'Filter by token handling', what: 'Shows only projects that carry the login token the chosen way: Bearer header, Cookie or backend session.', when: 'Use it to group projects by how their API expects the token.' },
    { title: 'Token கையாளல் வடிகட்டி', what: 'Token-ஐ தேர்ந்த வழியில் (Bearer header, Cookie, backend session) கையாளும் projects-ஐ மட்டும் காட்டும்.', when: 'API token-ஐ எப்படி எதிர்பார்க்கிறது என்பதன்படி projects-ஐ குழுவாக்க.' }
  ),
  prj_filterEnv: h(
    { title: 'Filter by environment', what: 'Shows only projects that have a base URL set for the chosen environment (Dev, UAT, Staging...).', when: 'Use it to check which projects can already be tested on, for example, UAT.' },
    { title: 'Environment வடிகட்டி', what: 'தேர்ந்த environment-க்கு (Dev, UAT, Staging...) base URL கொடுத்த projects-ஐ மட்டும் காட்டும்.', when: 'உதா: UAT-இல் எந்த projects-ஐ ஏற்கனவே சோதிக்கலாம் என்று பார்க்க.' }
  ),
  prj_name: h(
    { title: 'Project name', what: 'The name of the system you are testing. Picking a known project fills its demo environment URLs for you.', when: 'Choose from the list, or "Other" to type your own. Use the name your team recognises; it appears in the Test Runner and in reports.', example: 'Fleetmate' },
    { title: 'Project பெயர்', what: 'நீங்கள் சோதிக்கும் அமைப்பின் பெயர். தெரிந்த project-ஐத் தேர்ந்தால் அதன் demo environment URL-கள் தானாக நிரம்பும்.', when: 'பட்டியலில் இருந்து தேர்வு செய்யவும், அல்லது "Other" மூலம் சொந்தப் பெயர் தட்டச்சு செய்யவும். Test Runner, அறிக்கைகளில் இந்தப் பெயர் தெரியும்.', example: 'Fleetmate' }
  ),
  prj_loginType: h(
    { title: 'Login type', what: 'How users sign in to this project: with a mobile OTP, or with email and password.', when: 'Pick the one your API really uses. It decides which login paths and test-user columns are needed in the next steps.' },
    { title: 'Login வகை', what: 'இந்த project-இல் பயனர்கள் எப்படி உள்நுழைகிறார்கள்: மொபைல் OTP அல்லது email & password.', when: 'உங்கள் API உண்மையில் பயன்படுத்துவதைத் தேர்ந்தெடுக்கவும். அடுத்த படிகளில் எந்த login paths, test-user columns தேவை என்பதை இது தீர்மானிக்கும்.' }
  ),
  prj_tokenHandling: h(
    { title: 'Token handling', what: 'How the login token is carried on later requests: in a Bearer header, in a Cookie, or kept by a backend session.', when: 'Choose what your API expects after login. Using the wrong one makes protected calls return 401.' },
    { title: 'Token கையாளல்', what: 'Login-க்குப் பிறகு token எப்படி அனுப்பப்படுகிறது: Bearer header, Cookie அல்லது backend session.', when: 'Login-க்குப் பின் உங்கள் API எதிர்பார்ப்பதைத் தேர்ந்தெடுக்கவும். தவறானதைத் தேர்ந்தால் பாதுகாக்கப்பட்ட அழைப்புகள் 401 தரும்.' }
  ),
  prj_envUrl: h(
    { title: 'Environment base URL', what: 'The root address of this project on this environment, such as the Dev or UAT server.', when: 'Fill only the environments this project has and leave the rest empty. Use the origin only; never put a username, password or token in it.', example: 'https://dev.example.com' },
    { title: 'Environment base URL', what: 'இந்த environment-இல் (Dev, UAT போன்றவை) project-இன் அடிப்படை முகவரி.', when: 'Project-க்கு உள்ள environments-ஐ மட்டும் நிரப்பவும், மற்றவற்றை காலியாக விடவும். Origin மட்டும் கொடுக்கவும்; username, password, token போடக்கூடாது.', example: 'https://dev.example.com' }
  ),
  prj_path_otpRequest: h(
    { title: 'Send OTP path', what: 'The path (after the base URL) of the API that sends an OTP to the user\'s mobile.', when: 'Required for OTP login. The same path is used on every environment.', example: '/api/v1/auth/otp/request' },
    { title: 'OTP அனுப்பும் path', what: 'பயனரின் மொபைலுக்கு OTP அனுப்பும் API-இன் path (base URL-க்குப் பிறகு).', when: 'OTP login-க்கு கட்டாயம். எல்லா environments-க்கும் ஒரே path பயன்படும்.', example: '/api/v1/auth/otp/request' }
  ),
  prj_path_otpVerify: h(
    { title: 'Verify OTP path', what: 'The path of the API that checks the OTP and returns the login token.', when: 'Required for OTP login.', example: '/api/v1/auth/otp/verify' },
    { title: 'OTP சரிபார்க்கும் path', what: 'OTP-ஐ சரிபார்த்து login token தரும் API-இன் path.', when: 'OTP login-க்கு கட்டாயம்.', example: '/api/v1/auth/otp/verify' }
  ),
  prj_path_emailLogin: h(
    { title: 'Email & password login path', what: 'The path of the API where email and password are sent to sign in.', when: 'Required for email & password login.', example: '/api/v1/auth/login' },
    { title: 'Email & password login path', what: 'Email, password அனுப்பி உள்நுழையும் API-இன் path.', when: 'Email & password login-க்கு கட்டாயம்.', example: '/api/v1/auth/login' }
  ),
  prj_path_protected: h(
    { title: 'Protected request path', what: 'A path that only works when logged in, such as "current user".', when: 'Required. The test calls it after login to prove the token really works.', example: '/api/v1/auth/me' },
    { title: 'பாதுகாக்கப்பட்ட கோரிக்கை path', what: 'உள்நுழைந்திருந்தால் மட்டும் வேலை செய்யும் path (உதா: தற்போதைய பயனர்).', when: 'கட்டாயம். Token உண்மையில் வேலை செய்கிறதா என்று உறுதி செய்ய login-க்குப் பிறகு டெஸ்ட் இதை அழைக்கும்.', example: '/api/v1/auth/me' }
  ),
  prj_path_dashboard: h(
    { title: 'Dashboard path', what: 'An extra path the test can call after login to simulate a typical first screen.', when: 'Optional. Add it if you want the test to include a realistic page load.', example: '/api/v1/dashboard/stats' },
    { title: 'Dashboard path', what: 'Login-க்குப் பிறகு, பொதுவான முதல் திரையைப் போல அழைக்கக்கூடிய கூடுதல் path.', when: 'விருப்பத்தேர்வு. நிஜமான பக்க ஏற்றத்தை டெஸ்டில் சேர்க்க விரும்பினால்.', example: '/api/v1/dashboard/stats' }
  ),
  prj_path_refresh: h(
    { title: 'Refresh token path', what: 'The path of the API that swaps an old token for a new one.', when: 'Optional. Needed only for long tests where the token expires during the run.', example: '/api/v1/auth/token/refresh' },
    { title: 'Refresh token path', what: 'பழைய token-ஐ புதியதாக மாற்றும் API-இன் path.', when: 'விருப்பத்தேர்வு. ஓட்டத்தின் நடுவில் token காலாவதியாகும் நீண்ட டெஸ்ட்களுக்கு மட்டும்.', example: '/api/v1/auth/token/refresh' }
  ),
  prj_bodyPayload: h(
    { title: 'Request body (JSON)', what: 'The JSON this login step sends to the API.', when: 'Every API expects its own fields. Use {{csv.mobile}}, {{csv.otp}}, {{csv.email}}, {{csv.password}} for test-user data and {{name}} for a value taken from an earlier step.', example: '{"mobile":"{{csv.mobile}}"}' },
    { title: 'Request body (JSON)', what: 'இந்த login படி API-க்கு அனுப்பும் JSON.', when: 'ஒவ்வொரு API-க்கும் தனி fields இருக்கும். Test-user தரவுக்கு {{csv.mobile}}, {{csv.otp}}, {{csv.email}}, {{csv.password}}; முந்தைய படியின் மதிப்புக்கு {{name}}.', example: '{"mobile":"{{csv.mobile}}"}' }
  ),
  prj_bodyExtract: h(
    { title: 'Values to extract', what: 'Tells the test which fields of this step\'s response to save, as "name": "response path", so later steps can use them.', when: 'Use it to capture the token or any id the next step needs.', example: '{"token":"data.accessToken"}' },
    { title: 'எடுக்க வேண்டிய மதிப்புகள்', what: 'இந்தப் படியின் பதிலில் எந்த fields-ஐச் சேமிக்க வேண்டும் ("பெயர்": "response path") என்று சொல்லும்; பின் வரும் படிகள் இவற்றைப் பயன்படுத்தும்.', when: 'அடுத்த படிக்குத் தேவையான token அல்லது id-ஐ பிடிக்க.', example: '{"token":"data.accessToken"}' }
  ),
  prj_endpointsText: h(
    { title: 'One API per line', what: 'The list of APIs of this project, one per line. It fills the Test Runner\'s "Pick from project endpoints" list.', when: 'Type them yourself, or use Upload file / Swagger URL to import many at once. Each line is a method and a path.', example: 'POST /api/v1/orders' },
    { title: 'ஒரு வரிக்கு ஒரு API', what: 'இந்த project-இன் API பட்டியல், ஒரு வரிக்கு ஒன்று. Test Runner-இன் "Pick from project endpoints" பட்டியலை நிரப்பும்.', when: 'நீங்களே தட்டச்சு செய்யலாம், அல்லது Upload file / Swagger URL மூலம் பலவற்றை ஒரே நேரத்தில் இறக்குமதி செய்யலாம். ஒவ்வொரு வரியும் method + path.', example: 'POST /api/v1/orders' }
  ),
  prj_importFile: h(
    { title: 'Upload file', what: 'Imports the API list from a file: OpenAPI / Swagger JSON, a Postman collection or a CSV (up to 5 MB).', when: 'Use it when you already have API documentation and don\'t want to type every endpoint.' },
    { title: 'Upload file', what: 'API பட்டியலை கோப்பிலிருந்து இறக்குமதி செய்யும்: OpenAPI / Swagger JSON, Postman collection அல்லது CSV (5 MB வரை).', when: 'API ஆவணம் ஏற்கனவே இருந்து, ஒவ்வொரு endpoint-ஐயும் தட்டச்சு செய்ய விரும்பாதபோது.' }
  ),
  prj_importUrl: h(
    { title: 'Swagger / OpenAPI JSON link', what: 'A web address that serves your API\'s OpenAPI (Swagger) JSON. The app fetches it once and reads the endpoints.', when: 'Use it when your dev server publishes its docs. If the link needs a login, download the file and use Upload file instead.', example: 'https://dev.example.com/api-json' },
    { title: 'Swagger / OpenAPI JSON இணைப்பு', what: 'உங்கள் API-இன் OpenAPI (Swagger) JSON-ஐ வழங்கும் இணையமுகவரி. App ஒரு முறை இதை எடுத்து endpoints-ஐப் படிக்கும்.', when: 'Dev server ஆவணத்தை வெளியிட்டால் பயன்படுத்தவும். இணைப்புக்கு login தேவைப்பட்டால், கோப்பைப் பதிவிறக்கி Upload file பயன்படுத்தவும்.', example: 'https://dev.example.com/api-json' }
  ),
};
