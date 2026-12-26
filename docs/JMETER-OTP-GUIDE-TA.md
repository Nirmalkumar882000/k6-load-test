# JMeter OTP லோடு டெஸ்ட் வழிகாட்டி (தமிழ்)

இந்த ஆவணம் லாஜிஸ்டிக் டெவ் சர்வரில் 100 யூசர்களுடன் OTP லாகின் ஃப்ளோவை JMeter-ல எப்படி டெஸ்ட் பண்ணுவது என்பதை விளக்குகிறது.

## 1. அடிப்படை விவரங்கள்

| விவரம் | மதிப்பு |
|---|---|
| டெவ் பேஸ் URL | `https://logistic-dev.skandavelwebtech.com` |
| Protocol | `https` |
| Server Name or IP | `logistic-dev.skandavelwebtech.com` |
| Port | காலியா விடவும் (https-க்கு default 443) |
| ஆதாரம் | `config/environments/logistic.json`, `config/apis/mobile/*.json` |

லாஜிஸ்டிக் டெவ் சர்வர் ஏற்கனவே ஓடுகிறது. அதனால் லேப்டாப்பில் பேக் எண்டை ரன் பண்ண வேண்டாம்.

## 2. ஃப்ளோ எப்படி வேலை செய்யும்

ஒவ்வொரு யூசர் த்ரெட்டும் வரிசையாக இந்த மூன்று படிகளை செய்யும்:

1. **Send OTP** – `POST /auth/send-otp` – மொபைல் நம்பருக்கு OTP அனுப்புகிறது.
2. **Verify OTP** – `POST /auth/verify-otp` – OTP-ஐ சரிபார்த்து `accessToken` திருப்பித் தருகிறது.
3. **Access Token எக்ஸ்ட்ராக்ட்** – Verify பதிலில் இருந்து `accessToken` எடுத்து ஒரு வேரியபிளில் சேமிக்கிறது.
4. (விருப்பம்) அடுத்த ஏபிஐ-களுக்கு ஹெடரில் `Authorization: Bearer ${accessToken}` சேர்க்கிறது.

## 3. JMeter டெஸ்ட் பிளான் அமைப்பு

```
Test Plan
├── User Defined Variables      (BASE_URL, TEST_OTP போன்றவை)
├── CSV Data Set Config         (ஒவ்வொரு த்ரெட்டுக்கும் ஒரு மொபைல் நம்பர்)
└── Thread Group                (100 த்ரெட், 30 செகண்ட் ramp-up, loop 1)
    ├── HTTP Header Manager     (Content-Type, Accept)
    ├── HTTP Request: Send OTP
    ├── HTTP Request: Verify OTP
    │   └── JSON Extractor      (accessToken → token)
    ├── (விருப்பம்) HTTP Request: அடுத்த ஏபிஐ
    │   └── Header: Authorization = Bearer ${token}
    └── View Results Tree / Summary Report (listener)
```

## 4. ஒவ்வொரு எலிமென்ட்டும் எப்படி அமைக்கணும்

### Thread Group
- Number of Threads (users): **100**
- Ramp-up period (seconds): **30**
- Loop Count: **1** (முதல் டெஸ்டுக்கு; ஒவ்வொரு யூசரும் ஒரு முறை மட்டும்)

### CSV Data Set Config
- Filename: `d:\k6-load-test\data\users.csv`
- Variable Names: `username,email,mobile,password,role,classId,studentCode`
- Recycle on EOF: **False**
- Stop thread on EOF: **True**

> குறிப்பு: `users.csv`-ல் 1000 perf_user வரிசைகள் இருக்கு (மொபைல் `9000000001` முதல்). 100 த்ரெட்டுக்கு போதும். ஒவ்வொரு த்ரெட்டும் தனி வரிசை எடுக்கும் வகையில் `Sharing mode: All threads` (default) வைத்தால் ஒரே நம்பர் ரெண்டு த்ரெட்ல வராது.

### HTTP Header Manager
- `Content-Type: application/json`
- `Accept: application/json`

### HTTP Request: Send OTP
- Protocol: `https`
- Server Name: `logistic-dev.skandavelwebtech.com`
- Method: `POST`
- Path: `/auth/send-otp`
- Body Data:
  ```json
  {"mobile": "${mobile}"}
  ```

### HTTP Request: Verify OTP
- Protocol: `https`
- Server Name: `logistic-dev.skandavelwebtech.com`
- Method: `POST`
- Path: `/auth/verify-otp`
- Body Data:
  ```json
  {"mobile": "${mobile}", "otp": "${devOtp}", "languageCode": "en"}
  ```

### JSON Extractor (Verify OTP-ன் கீழ்)
- Names of created variables: `token`
- JSON Path expression: `$.accessToken`
- Default value: `NOT_FOUND`
- (பதில் வேற வடிவத்துல வந்தா) மாற்று பாத்கள்: `$.data.accessToken`, `$.data.token`, `$.access_token`, `$.token`
- கோடு சில சமயம் HTTP-only cookie session-ம் ஏற்கும். அப்படி வந்தா token இல்லாம, cookie Manager (இயல்பா இருக்கும்) அதை தானா வச்சுக்கும்; அடுத்த ஏபிஐ-க்கு Bearer ஹெடர் தேவையில்லை.
- கோடு token-ஐ 15 நிமிஷம் அல்லது JWT `exp` வரை cache பண்ணி மறுபடி பயன்படுத்தும் (`reuseTokenForReadOnly: true`). JMeter-ல ஒவ்வொரு த்ரெட்டும் ஒரு முறை மட்டும் login பண்ணும், அதனால இது தேவையில்ல.

### அடுத்த ஏபிஐ-களுக்கான ஹெடர்
- `Authorization: Bearer ${token}`

## 5. முக்கியமான கவனிப்புகள்

1. **OTP எங்கிருந்து வரும்?** லாஜிஸ்டிக் கோடு (`scenarios/mobile/auth/mobile-otp.js`, `utils/auth.js`) இதை இப்படி கையாளுது:
   - Send OTP பதில் JSON-ல `otp` (அல்லது `data.otp`) இருந்தா, அதையே Verify OTP-க்கு பயன்படுத்தும். டெவ் சர்வர் OTP-ஐ திருப்பித் தந்தா, அதுவே சரி.
   - பதில்ல OTP இல்லன்னா, கோடு நிலையான `123456`-ஐ (`authenticateMobileOtp` இயல்புநிலை) பயன்படுத்தும்.
   - JMeter-ல இதுக்கு: Send OTP-ல **JSON Extractor** (`$.otp`, default `NOT_FOUND`) போட்டு `devOtp` வேரியபிள்ல சேமிங்க. Verify OTP-ல `"otp": "${devOtp}"`. அந்த வேரியபிள் `NOT_FOUND`-ஆ இருந்தா `123456` பயன்படுத்த `If Controller` வையுங்க. `${TEST_OTP}` வேண்டாம்.
   - முதல் ரன்ல Send OTP பதிலை View Results Tree-ல பார்த்து, `otp` இருக்கா என்று உறுதிப்படுத்துங்க.
2. **உண்மையான SMS:** டெவ்ல OTP திருப்பி வந்தாலும், `send-otp` உண்மையான SMS அனுப்பலாம். டெஸ்ட் மொபைல் நம்பர்களை மட்டும் பயன்படுத்தவும்.
3. **ரகசியங்கள்:** DB பாஸ்வேர்ட், API டோக்கன் ஆகியவற்றை இந்த கோப்பில் அல்லது ரெபோவில் எழுத வேண்டாம். `User Defined Variables` அல்லது லோக்கல் `.properties` கோப்பில் வைக்கவும்.
4. **Verify ஏபிஐ பதில் வடிவம்:** முதல் ரன்னில் View Results Tree-ல் பதிலை பார்த்து, `accessToken` எந்த பாத்தில் இருக்கிறது என்பதை உறுதிப்படுத்தவும்.
5. **Status code:** Send OTP மற்றும் Verify OTP இரண்டும் `200` அல்லது `201` திருப்ப வேண்டும். Assertion சேர்த்து இதை சரிபார்க்கலாம் (Response Assertion → Response Code).

## 5a. லாஜிஸ்டிக் கோடுடன் ஒப்பீடு

| விஷயம் | ஆவணம் (முந்தையது) | லாஜிஸ்டிக் கோடு | நிலை |
|---|---|---|---|
| Send OTP body | `{"mobile": ...}` | `{"mobile": ...}` | ஒத்துப்போகுது |
| Verify OTP body | `mobile`, `otp`, `languageCode: "en"` | அதே | ஒத்துப்போகுது |
| OTP மூலம் | `${TEST_OTP}` (நிரப்பணும்) | பதில்ல `otp` இருந்தா அது, இல்லன்னா `123456` | **திருத்தப்பட்டது** (மேல பார்க்கவும்) |
| Token பாத் | `$.accessToken` + மாற்று பாத்கள் | `accessToken` + `data.accessToken`, `data.token`, `access_token`, `token`, அல்லது cookie | ஒத்துப்போகுது, cookie குறிப்பு சேர்த்தாச்சு |
| CSV | 10 வரிசை என்று எழுதியிருந்தது | `users.csv`-ல் 1000 வரிசை | **திருத்தப்பட்டது** |
| Thread Group | 100 த்ரெட், 30 செகண்ட் ramp-up, loop 1 | `config/apis/mobile/*.json`-ல் vus 5 (இயல்பு) | நீங்கள் தேர்ந்தெடுத்த 100 இங்க பயன்படும், அதை கோடு நிலையா பயன்படுத்தல |
| Base URL | `logistic-dev.skandavelwebtech.com`, https | `logistic.json` அதே | ஒத்துப்போகுது |

## 6. Listeners (முடிவுகளைப் பார்க்க)

- **View Results Tree** – ஒவ்வொரு கோரிக்கை/பதிலை பார்க்க (முதல் டெஸ்டுக்கு மட்டும், பெரிய லோடில் நீக்கவும்)
- **Summary Report** – சராசரி, p95, p99, error % பார்க்க
- **Aggregate Report** – விரிவான அளவீடுகளுக்கு

## 7. ரன் செய்வது

1. JMeter-ல் Test Plan-ஐ `.jmx` ஆக சேமிக்கவும்.
2. முதலில் 1-2 த்ரெட்களுடன் சோதிக்கவும் (Number of Threads = 2).
3. எல்லாம் சரியாக இருந்தால் 100 த்ரெட்டுக்கு மாற்றி ரன் பண்ணவும்.
4. Summary Report-ல் error % 1%-க்கு கீழ் இருக்கிறதா என்று பார்க்கவும். (`config/thresholds.json`-ல் இருக்கும் வரம்பு: p95 1000ms, p99 2000ms, error 1%).
