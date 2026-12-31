/** Podpis od Applu proti falešnému App Store Connect: první běh vše založí, druhý použije totéž. */
const { execFileSync, spawn } = require('child_process'); const crypto = require('crypto'); const fs = require('fs'); const http = require('http'); const os = require('os'); const path = require('path');
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'apple-')); let zle = 0;
const ok = (co, je, d) => { if (!je) zle++; console.log(`  ${je ? '✓' : '✗'} ${co}`); if (!je && d) console.log(d); };
const ssl = (...a) => execFileSync('openssl', a, { cwd: W, stdio: ['ignore', 'pipe', 'ignore'] });
// Falešná autorita umí vydat certifikát jen s OpenSSL 3; macOS má LibreSSL
let verze = ''; try { verze = String(ssl('version')); } catch { /* není */ }
if (!/^OpenSSL 3/.test(verze)) { console.log('· OpenSSL 3 tu není, zkouška podpisu se přeskakuje'); process.exit(0); }
ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-subj', '/CN=Apple CA', '-days', '9');
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const p8 = ec.privateKey.export({ type: 'pkcs8', format: 'pem' });
const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' });
const s = { bundleIds: [], cap: [], certificates: [], profiles: [{ id: 'p0', attributes: { name: 'Quentino App TestFlight' } }], apps: [] }; const log = []; let n = 0; let podpisOk = true;
const srv = http.createServer((q, r) => {
  let b = ''; q.on('data', d => { b += d; }); q.on('end', () => {
    const [h, c, g] = q.headers.authorization.slice(7).split('.');
    if (!crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(g, 'base64url'))) podpisOk = false;
    const p = decodeURIComponent(q.url.split('?')[0]).replace('/v1/', ''); log.push(`${q.method} ${p}`);
    const ven = (k, o) => { r.writeHead(k); r.end(o ? JSON.stringify(o) : ''); };
    if (q.method === 'GET') return ven(200, { data: p.endsWith('Capabilities') ? s.cap : s[p] });
    if (q.method === 'DELETE') { s.profiles = s.profiles.filter(x => !p.endsWith(x.id)); return ven(204); }
    const d = { ...JSON.parse(b).data, id: `x${++n}` };
    if (p === 'bundleIdCapabilities') s.cap.push(d);
    else {
      if (p === 'certificates') {
        fs.writeFileSync(`${W}/a.csr`, d.attributes.csrContent);
        ssl('req', '-in', 'a.csr', '-verify', '-noout');
        ssl('x509', '-req', '-in', 'a.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-days', '300', '-out', 'c.pem', '-subj', '/CN=Apple Distribution: Jan Novak (TEAM123456)/OU=TEAM123456/O=Jan Novak');
        d.attributes = { certificateType: 'DISTRIBUTION', expirationDate: new Date(Date.now() + 3e10).toISOString(), certificateContent: new crypto.X509Certificate(fs.readFileSync(`${W}/c.pem`)).raw.toString('base64') };
      }
      if (p === 'profiles') d.attributes.profileContent = Buffer.from('PROFIL').toString('base64');
      s[p].push(d);
    }
    ven(201, { data: d });
  });
});
srv.listen(0, () => {
  const beh = env => new Promise(done => { fs.writeFileSync(`${W}/env`, ''); const c = spawn(process.execPath, [path.join(__dirname, '../ios/ci/apple.mjs'), `${W}/out`], { env: { ...process.env, APPLE_API: `http://127.0.0.1:${srv.address().port}`, NO_PROXY: '*', GITHUB_ENV: `${W}/env`, APPLE_API_KLIC: p8.replace(/\n/g, ' '), APPLE_KEY_ID: 'K', APPLE_ISSUER_ID: 'I', APPLE_CERT_KLIC: rsa, ...env } }); let o = ''; c.stdout.on('data', d => { o += d; }); c.stderr.on('data', d => { o += d; }); c.on('close', k => done({ k, o })); });
  (async () => {
    let r = await beh({});
    ok('bez založené aplikace skončí srozumitelně', r.k === 1 && /New App/.test(r.o), r.o);
    s.apps.push({ id: '6700000001', attributes: { bundleId: 'cz.quentino.app' } });
    const prvni = s.profiles.map(x => x.id); log.length = 0; r = await beh({});
    const OCEKAVANO = prvni.map(x => `DELETE profiles/${x},POST profiles`).join();
    ok('druhý běh nic nezakládá znovu, jen obnoví profil', r.k === 0 && log.filter(x => !x.startsWith('GET')).join() === OCEKAVANO, r.o + log.join());
    ok('podpis požadavků sedí', podpisOk);
    ok('widget má vlastní identifikátor i profil', s.bundleIds.some(x => x.attributes.identifier === 'cz.quentino.app.widget') && s.profiles.some(x => /Widget/.test(x.attributes.name)) && /app\.widget<\/key><string>Quentino Widget/.test(fs.readFileSync(`${W}/out/export.plist`, 'utf8')) && fs.existsSync(`${W}/out/widget.mobileprovision`));
    ok('push je u identifikátoru', s.cap[0]?.attributes.capabilityType === 'PUSH_NOTIFICATIONS');
    const e = fs.readFileSync(`${W}/env`, 'utf8');
    ok('tým i identita se vyčtou z certifikátu', /APPLE_TEAM=TEAM123456/.test(e) && /APPLE_IDENTITA=Apple Distribution: Jan Novak \(TEAM123456\)/.test(e) && /APP_ID=6700000001/.test(e), e);
    const heslo = /P12_HESLO=(.+)/.exec(e)[1];
    const p12 = (...a) => { try { return ssl('pkcs12', '-in', 'out/cert.p12', '-passin', `pass:${heslo}`, ...a); } catch { return ssl('pkcs12', '-legacy', '-in', 'out/cert.p12', '-passin', `pass:${heslo}`, ...a); } };
    ok('balík pro klíčenku obsahuje klíč i certifikát', /PRIVATE KEY/.test(p12('-nodes')) && /CERTIFICATE/.test(p12('-nokeys')));
    r = await beh({ APPLE_CERT_KLIC: '', APPLE_P12: fs.readFileSync(`${W}/out/cert.p12`).toString('base64'), APPLE_P12_HESLO: heslo });
    ok('jde použít i vlastní .p12', r.k === 0, r.o);
    console.log(zle ? `✗ ${zle} nesedí` : '✓ podpis od Applu sedí'); process.exit(zle ? 1 : 0);
  })();
});
