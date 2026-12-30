// Help text for the "i" popups on Results, History and Saved Reports. Same shape as fieldHelp.js.
const h = (en, ta) => ({ en, ta });

export const HELP = {
  misc_reportsSearch: h(
    { title: 'Search saved reports', what: 'Filters the saved reports list as you type.', when: 'Type an API name, test type, run ID or a date (dd/mm/yyyy) to find a report quickly.', example: '15/03/2025' },
    { title: 'Saved reports தேடல்', what: 'நீங்கள் தட்டச்சு செய்யும்போதே சேமித்த reports பட்டியலை வடிகட்டும்.', when: 'API பெயர், test வகை, run ID அல்லது தேதி (dd/mm/yyyy) தட்டச்சு செய்து report-ஐ விரைவாகக் கண்டறியலாம்.', example: '15/03/2025' }
  ),
  misc_reportsPageSize: h(
    { title: 'Rows per page', what: 'How many saved reports are shown on one page.', when: 'Pick a bigger number to see more reports at once, a smaller one for a shorter page.' },
    { title: 'Rows per page', what: 'ஒரு பக்கத்தில் எத்தனை saved reports காட்டப்படும்.', when: 'ஒரே நேரத்தில் அதிகம் பார்க்க பெரிய எண்; பக்கம் சிறியதாக இருக்க சிறிய எண்.' }
  ),
  misc_historyChannel: h(
    { title: 'Channel filter', what: 'Shows runs from all channels, only Website tests, or only Mobile tests.', when: 'Use it to compare like with like, for example only mobile API runs.' },
    { title: 'Channel வடிகட்டி', what: 'எல்லா channels, Website டெஸ்ட்கள் மட்டும், அல்லது Mobile டெஸ்ட்கள் மட்டும் காட்டும்.', when: 'ஒத்தவற்றை ஒப்பிட பயன்படுத்தவும்; உதா: mobile API runs மட்டும்.' }
  ),
  misc_historyPageSize: h(
    { title: 'Rows per page', what: 'How many runs are shown on one page of the history table.', when: 'Pick a bigger number to see more runs at once, a smaller one for a shorter page.' },
    { title: 'Rows per page', what: 'History அட்டவணையின் ஒரு பக்கத்தில் எத்தனை runs காட்டப்படும்.', when: 'ஒரே நேரத்தில் அதிகம் பார்க்க பெரிய எண்; பக்கம் சிறியதாக இருக்க சிறிய எண்.' }
  ),
  misc_historyCompare: h(
    { title: 'Compare two runs', what: 'Pick any two runs (A and B) with the Compare button on a row. The panel shows how B changed against A.', when: 'Use it to check whether a code change made the API faster or slower. Selections stay when you change pages.' },
    { title: 'இரண்டு runs ஒப்பீடு', what: 'வரிசையில் உள்ள Compare பட்டனால் ஏதேனும் இரண்டு runs (A, B) தேர்வு செய்யவும். A-வுடன் ஒப்பிடும்போது B எப்படி மாறியது என்று panel காட்டும்.', when: 'Code மாற்றம் API-ஐ வேகமாக்கியதா மெதுவாக்கியதா என்று சோதிக்க. பக்கம் மாறினாலும் தேர்வு இருக்கும்.' }
  ),
  misc_userSearch: h(
    { title: 'Search users', what: 'Filters the user-wise results by account name as you type.', when: 'Use it to find one test user quickly in a long list.', example: 'user100@test.com' },
    { title: 'பயனர் தேடல்', what: 'தட்டச்சு செய்யும்போதே user வாரியான முடிவுகளை account பெயரால் வடிகட்டும்.', when: 'நீண்ட பட்டியலில் ஒரு test user-ஐ விரைவாகக் கண்டறிய.', example: 'user100@test.com' }
  ),
  misc_userFilter: h(
    { title: 'Pass / Fail filter', what: 'ALL shows every user, PASS only users with no failed requests, FAIL only users who had at least one failure.', when: 'Press FAIL to jump straight to the users that need investigation.' },
    { title: 'Pass / Fail வடிகட்டி', what: 'ALL = எல்லா users, PASS = தோல்வி கோரிக்கை இல்லாத users, FAIL = குறைந்தது ஒரு தோல்வி உள்ள users.', when: 'ஆராய வேண்டிய users-ஐ உடனே பார்க்க FAIL அழுத்தவும்.' }
  ),
  multi_name: h(
    { title: 'Name (optional)', what: 'A friendly name for this API. It is shown in the results instead of the method and URL.', when: 'Use it when URLs are long or similar, for example "Login page" or "Orders list".', example: 'Orders list' },
    { title: 'பெயர் (விருப்பம்)', what: 'இந்த API-க்கான எளிய பெயர். முடிவுகளில் method, URL-க்கு பதிலாக இது தெரியும்.', when: 'URL நீளமாக அல்லது ஒன்றுபோல் இருந்தால் பயன்படுத்தவும்; உதா: "Orders list".', example: 'Orders list' }
  ),
  multi_include: h(
    { title: 'Include in test', what: 'Tick to call this API in the test. Untick to keep it in the list but skip it.', when: 'Handy to switch an API off for one run without deleting it.' },
    { title: 'சோதனையில் சேர்', what: 'டிக் செய்தால் இந்த API சோதனையில் அழைக்கப்படும்; டிக் நீக்கினால் பட்டியலில் இருக்கும் ஆனால் தவிர்க்கப்படும்.', when: 'ஒரு API-ஐ நீக்காமல் ஒரு ஓட்டத்துக்கு மட்டும் நிறுத்த வசதி.' }
  ),
  multi_gap: h(
    { title: 'Wait between APIs', what: 'A short pause, in milliseconds, after each API call before the next one starts.', when: 'Use it to be gentle on a server, or to mimic a real user who does not click instantly. 0 means no pause.', example: '500' },
    { title: 'APIs இடையே காத்திருப்பு', what: 'ஒவ்வொரு API அழைப்புக்கும் பிறகு அடுத்தது தொடங்கும் முன் மில்லிவினாடிகளில் ஒரு சிறு இடைவெளி.', when: 'சர்வருக்கு சுமை குறைக்க அல்லது உண்மையான பயனர் போல் காட்ட பயன்படுத்தவும். 0 என்றால் இடைவெளி இல்லை.', example: '500' }
  ),
  multi_applyAll: h(
    { title: 'Apply to all', what: 'Sets the same authentication (and optionally expected status) on every API in the list in one go.', when: 'Use it when all your APIs share one token or cookie, so you paste it only once. It replaces the auth on every row.' },
    { title: 'அனைத்துக்கும் பொருத்து', what: 'பட்டியலில் உள்ள எல்லா API-களுக்கும் ஒரே authentication (மற்றும் விருப்பமாக expected status) ஒரே முறையில் அமைக்கும்.', when: 'எல்லா APIs-உம் ஒரே token அல்லது cookie பயன்படுத்தினால், ஒருமுறை ஒட்டினால் போதும். ஒவ்வொரு வரியின் auth-ஐயும் மாற்றும்.' }
  ),
};
