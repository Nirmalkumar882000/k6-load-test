// Help text for the "i" popups on the Databases & Test Data page. Same shape as fieldHelp.js.
// Ids are prefixed db_ so they stay unique across the whole app.
const h = (en, ta) => ({ en, ta });

export const HELP = {
  // ---- Connection ----
  db_connName: h(
    { title: 'Connection name', what: 'A friendly label for this database connection.', when: 'Use a clear name (for example "UAT Postgres") so you can pick it again from the saved connections list.' },
    { title: 'இணைப்பு பெயர்', what: 'இந்த database இணைப்புக்கான எளிய பெயர்.', when: 'சேமித்த இணைப்புகள் பட்டியலில் மீண்டும் தேர்வு செய்ய தெளிவான பெயர் (உதா: "UAT Postgres") வைக்கவும்.' }
  ),
  db_mongoUri: h(
    { title: 'MongoDB connection URI', what: 'The full MongoDB address, including host, port and database (and credentials if needed).', when: 'Use it for MongoDB, especially Atlas (mongodb+srv://). It is encrypted on the server and never shown again.', example: 'mongodb://localhost:27017/k6_load_test' },
    { title: 'MongoDB connection URI', what: 'Host, port, database (தேவையானால் credentials) உடன் முழு MongoDB முகவரி.', when: 'MongoDB-க்கு, குறிப்பாக Atlas (mongodb+srv://) பயன்படுத்தும்போது. இது server-இல் குறியாக்கம் செய்யப்படும், மீண்டும் காட்டப்படாது.', example: 'mongodb://localhost:27017/k6_load_test' }
  ),
  db_host: h(
    { title: 'Host', what: 'The server name or IP address where the database runs.', when: 'Use localhost for a database on this machine, or the server address for a remote database.', example: 'localhost, db.example.com' },
    { title: 'Host', what: 'Database ஓடும் server பெயர் அல்லது IP முகவரி.', when: 'இந்த கணினியில் உள்ள database-க்கு localhost; தொலைதூர database-க்கு server முகவரி.', example: 'localhost, db.example.com' }
  ),
  db_port: h(
    { title: 'Port', what: 'The network port the database listens on.', when: 'Leave the default unless your database uses a custom port: PostgreSQL 5432, MySQL / MariaDB 3306, MongoDB 27017.', example: '5432' },
    { title: 'Port', what: 'Database கேட்டுக்கொண்டிருக்கும் network port.', when: 'உங்கள் database தனி port பயன்படுத்தாவிட்டால் இயல்பானதையே வைக்கவும்: PostgreSQL 5432, MySQL / MariaDB 3306, MongoDB 27017.', example: '5432' }
  ),
  db_database: h(
    { title: 'Database name', what: 'The name of the database (schema) to connect to.', when: 'Use the database that holds, or will hold, your test data.', example: 'k6_load_test' },
    { title: 'Database பெயர்', what: 'இணைக்க வேண்டிய database (schema) பெயர்.', when: 'உங்கள் test data உள்ள அல்லது சேமிக்கப்போகும் database-ஐக் கொடுக்கவும்.', example: 'k6_load_test' }
  ),
  db_username: h(
    { title: 'Username', what: 'The database user the test signs in as.', when: 'Prefer a dedicated test or read-only monitoring user instead of an admin account.', example: 'postgres_monitor' },
    { title: 'Username', what: 'டெஸ்ட் உள்நுழையும் database பயனர்.', when: 'நிர்வாகி கணக்குக்குப் பதிலாக தனி test அல்லது read-only monitoring பயனரைப் பயன்படுத்துவது நல்லது.', example: 'postgres_monitor' }
  ),
  db_password: h(
    { title: 'Password', what: 'The password for the database user.', when: 'It is encrypted on the server and is never written to logs or reports. When editing a saved connection, leave it empty to keep the saved password.' },
    { title: 'Password', what: 'Database பயனரின் கடவுச்சொல்.', when: 'இது server-இல் குறியாக்கம் செய்யப்படும்; logs அல்லது reports-இல் எழுதப்படாது. சேமித்த இணைப்பைத் திருத்தும்போது காலியாக விட்டால் சேமித்த கடவுச்சொல்லே தொடரும்.' }
  ),
  db_authDb: h(
    { title: 'Auth database', what: 'The MongoDB database that stores the user account used to sign in.', when: 'Usually "admin". Change it only if your user was created in a different database.', example: 'admin' },
    { title: 'Auth database', what: 'உள்நுழையும் பயனர் கணக்கு சேமிக்கப்பட்டுள்ள MongoDB database.', when: 'பொதுவாக "admin". உங்கள் பயனர் வேறு database-இல் உருவாக்கப்பட்டிருந்தால் மட்டும் மாற்றவும்.', example: 'admin' }
  ),
  db_ssl: h(
    { title: 'Enable SSL', what: 'Encrypts the connection between this app and the database.', when: 'Turn it on for cloud or remote databases that require secure connections. Leave off for a local database.' },
    { title: 'SSL இயக்கு', what: 'இந்த app-க்கும் database-க்கும் இடையிலான இணைப்பை குறியாக்கம் செய்யும்.', when: 'பாதுகாப்பான இணைப்பு கோரும் cloud / தொலைதூர database-களுக்கு இயக்கவும். உள்ளூர் database-க்கு தேவையில்லை.' }
  ),
  db_tls: h(
    { title: 'Enable TLS', what: 'Encrypts the connection to MongoDB using TLS.', when: 'Turn it on for MongoDB Atlas or any server that requires TLS. Not needed for a plain local MongoDB.' },
    { title: 'TLS இயக்கு', what: 'MongoDB-க்கான இணைப்பை TLS மூலம் குறியாக்கம் செய்யும்.', when: 'MongoDB Atlas அல்லது TLS கோரும் server-க்கு இயக்கவும். சாதாரண உள்ளூர் MongoDB-க்கு தேவையில்லை.' }
  ),
  db_savedConnections: h(
    { title: 'Saved connections', what: 'Connections you saved earlier. Click one to load it into the form.', when: 'Use the icons to reconnect, edit or delete a saved connection.' },
    { title: 'சேமித்த இணைப்புகள்', what: 'நீங்கள் முன்பு சேமித்த இணைப்புகள். ஒன்றை அழுத்தினால் form-இல் ஏற்றப்படும்.', when: 'ஐகான்களால் மீண்டும் இணைக்க, திருத்த அல்லது நீக்கலாம்.' }
  ),

  // ---- Test data ----
  db_recordCount: h(
    { title: 'Synthetic record count', what: 'How many fake test users to create. Pick a preset or type your own below.', when: 'Use 100–1,000 for quick checks and 10,000 or more when you need large data volumes for load tests.' },
    { title: 'செயற்கை பதிவு எண்ணிக்கை', what: 'எத்தனை போலி test users உருவாக்க வேண்டும். முன்னமைவைத் தேர்வு செய்யலாம் அல்லது கீழே எழுதலாம்.', when: 'விரைவு சோதனைக்கு 100–1,000; பெரிய தரவு அளவு தேவைப்படும் load டெஸ்ட்களுக்கு 10,000 அல்லது அதிகம்.' }
  ),
  db_userCount: h(
    { title: 'User count', what: 'The exact number of synthetic users to create (1–100,000).', when: 'Set it to the number of unique accounts your load test needs.', example: '1000' },
    { title: 'Users எண்ணிக்கை', what: 'உருவாக்க வேண்டிய செயற்கை users-இன் சரியான எண்ணிக்கை (1–100,000).', when: 'உங்கள் load டெஸ்டுக்குத் தேவையான தனித்துவக் கணக்குகளின் எண்ணிக்கையை வைக்கவும்.', example: '1000' }
  ),
  db_batchSize: h(
    { title: 'Batch size', what: 'How many records are inserted in one go.', when: 'Larger batches are faster but use more memory. 250–500 is a good balance; lower it if inserts time out.', example: '250' },
    { title: 'Batch அளவு', what: 'ஒரே முறையில் எத்தனை பதிவுகள் சேர்க்கப்படும்.', when: 'பெரிய batch வேகமானது ஆனால் நினைவகம் அதிகம் எடுக்கும். 250–500 சமநிலையானது; insert நேரம் முடிந்தால் குறைக்கவும்.', example: '250' }
  ),
  db_testRunId: h(
    { title: 'Test Run ID', what: 'A tag stamped on every record created in this seeding run.', when: 'Use it later in Cleanup to delete exactly the records from this run. A new one is generated for you; press the refresh button for another.', example: 'run_1798610032967' },
    { title: 'Test Run ID', what: 'இந்த seeding ஓட்டத்தில் உருவாகும் ஒவ்வொரு பதிவிலும் இடப்படும் அடையாளக் குறி.', when: 'பிறகு Cleanup-இல் இந்த ஓட்டத்தின் பதிவுகளை மட்டும் நீக்க இதைப் பயன்படுத்தவும். புதியது தானாக உருவாகும்; வேறொன்றுக்கு refresh பட்டன்.', example: 'run_1798610032967' }
  ),
  db_cleanupRunId: h(
    { title: 'Cleanup Test Run ID', what: 'The run tag of the synthetic records you want to delete.', when: 'Paste the Test Run ID used when seeding to remove only that run. Leave it blank to target all synthetic rows. Use Preview first to see the count.', example: 'run_1798610032967' },
    { title: 'Cleanup Test Run ID', what: 'நீக்க விரும்பும் செயற்கைப் பதிவுகளின் run அடையாளம்.', when: 'அந்த ஓட்டத்தை மட்டும் நீக்க, seeding-இல் பயன்படுத்திய Test Run ID-ஐ ஒட்டவும். காலியாக விட்டால் எல்லா செயற்கை வரிசைகளும் இலக்காகும். முதலில் Preview மூலம் எண்ணிக்கையைப் பாருங்கள்.', example: 'run_1798610032967' }
  ),
  db_csvUpload: h(
    { title: 'Upload CSV', what: 'Replaces the test users file (data/users.csv) that k6 virtual users read from.', when: 'Use it when you already have a list of real test accounts. The file needs columns like username, email, mobile and role.', example: 'users.csv' },
    { title: 'CSV பதிவேற்று', what: 'k6 virtual users படிக்கும் test users கோப்பை (data/users.csv) மாற்றும்.', when: 'உங்களிடம் ஏற்கனவே உண்மையான test கணக்குகளின் பட்டியல் இருந்தால் பயன்படுத்தவும். கோப்பில் username, email, mobile, role போன்ற columns வேண்டும்.', example: 'users.csv' }
  ),

  // ---- DB performance ----
  db_concurrentConns: h(
    { title: 'Concurrent connections', what: 'How many database connections run the benchmark at the same time (1–200).', when: 'Set it close to the number of connections your application opens at peak.', example: '10' },
    { title: 'ஒரே நேர இணைப்புகள்', what: 'Benchmark-ஐ ஒரே நேரத்தில் எத்தனை database இணைப்புகள் ஓட்டும் (1–200).', when: 'உங்கள் application உச்ச நேரத்தில் திறக்கும் இணைப்புகளுக்கு நெருக்கமாக வைக்கவும்.', example: '10' }
  ),
  db_iterations: h(
    { title: 'Iterations / worker', what: 'How many times each connection repeats the SELECT, INSERT, UPDATE and DELETE cycle (1–100).', when: 'More iterations give steadier averages but take longer. 5–20 is enough for a quick comparison.', example: '5' },
    { title: 'Iterations / worker', what: 'ஒவ்வொரு இணைப்பும் SELECT, INSERT, UPDATE, DELETE சுழற்சியை எத்தனை முறை மீண்டும் செய்யும் (1–100).', when: 'அதிக iterations நிலையான சராசரி தரும் ஆனால் நேரம் எடுக்கும். விரைவு ஒப்பீட்டுக்கு 5–20 போதும்.', example: '5' }
  ),
  db_bulkBatch: h(
    { title: 'Bulk insert batch size', what: 'How many rows the bulk-insert test writes in one operation (10–1000).', when: 'Use the batch size your application normally uses for bulk writes.', example: '50' },
    { title: 'Bulk insert batch அளவு', what: 'Bulk-insert டெஸ்ட் ஒரே செயலில் எத்தனை வரிசைகளை எழுதும் (10–1000).', when: 'உங்கள் application bulk எழுதுதலுக்குப் பொதுவாகப் பயன்படுத்தும் batch அளவை வைக்கவும்.', example: '50' }
  ),
};
