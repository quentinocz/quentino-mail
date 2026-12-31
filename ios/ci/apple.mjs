/**
 * Podpisové náležitosti od Applu, bez klikání v administraci.
 *
 * Klíčem k App Store Connect API si sestavení samo zařídí:
 *   1. identifikátor aplikace s právem na push,
 *   2. distribuční certifikát (jednou; pak se používá tentýž),
 *   3. profil, kterým se aplikace podepíše.
 *
 * Certifikát patří k soukromému klíči, a ten Apple nikdy nevydá — proto leží
 * v tajemství APPLE_CERT_KLIC. Kdo má hotový certifikát v .p12, dá místo něj
 * APPLE_P12 (base64) a APPLE_P12_HESLO.
 *
 *   node ios/ci/apple.mjs <složka na výstup>
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const BUNDLE = 'cz.quentino.app';
const PROFIL = 'Quentino App TestFlight';
/** Widget je pro Apple samostatná aplikace: vlastní identifikátor i profil */
const WIDGET = `${BUNDLE}.widget`;
const PROFIL_WIDGET = 'Quentino Widget TestFlight';
const API = process.env.APPLE_API || 'https://api.appstoreconnect.apple.com';
const env = k => (process.env[k] ?? '').trim();
const out = process.argv[2] || 'podpis';
fs.mkdirSync(out, { recursive: true });

/** Do tajemství se klíč často vloží bez zalomení — obě podoby musí projít. */
function pem(text, typ) {
  if (/-----BEGIN [^-]+-----\s*\n/.test(text)) return `${text}\n`;
  const druh = /-----BEGIN ([^-]+)-----/.exec(text)?.[1] ?? typ;
  return `-----BEGIN ${druh}-----\n${text.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '').replace(/.{64}/g, '$&\n')}\n-----END ${druh}-----\n`;
}

function prukaz() {
  const b = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const ted = Math.floor(Date.now() / 1000);
  const t = `${b({ alg: 'ES256', kid: env('APPLE_KEY_ID'), typ: 'JWT' })}.${b({ iss: env('APPLE_ISSUER_ID'), iat: ted, exp: ted + 1000, aud: 'appstoreconnect-v1' })}`;
  const k = crypto.createPrivateKey(pem(env('APPLE_API_KLIC'), 'PRIVATE KEY'));
  return `${t}.${crypto.sign('sha256', Buffer.from(t), { key: k, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

async function api(metoda, cesta, telo) {
  const r = await fetch(`${API}/v1/${cesta}`, {
    method: metoda, headers: { Authorization: `Bearer ${prukaz()}`, 'Content-Type': 'application/json' }, body: telo ? JSON.stringify(telo) : undefined
  });
  const t = await r.text();
  if (r.ok) return t ? JSON.parse(t) : {};
  let proc = t.slice(0, 400);
  try { proc = JSON.parse(t).errors.map(e => `${e.title}: ${e.detail}`).join('; '); } catch { /* text */ }
  if (r.status === 401) proc = `Klíč k App Store Connect neplatí — zkontroluj APPLE_API_KLIC, APPLE_KEY_ID a APPLE_ISSUER_ID. (${proc})`;
  if (r.status === 403) proc = `Klíč nemá práva nebo čeká smlouva na potvrzení v App Store Connect. Klíč musí mít roli Admin. (${proc})`;
  throw Object.assign(new Error(`Apple ${r.status} u ${metoda} ${cesta.split('?')[0]}: ${proc}`), { status: r.status });
}

/* 1. identifikátor a push */
async function identifikator(bundle, name) {
  const je = (await api('GET', `bundleIds?filter[identifier]=${bundle}&limit=200`)).data.find(b => b.attributes.identifier === bundle);
  if (je) return je;
  console.log(`· identifikátor ${bundle} založen`);
  return (await api('POST', 'bundleIds', { data: { type: 'bundleIds', attributes: { identifier: bundle, name, platform: 'IOS' } } })).data;
}
const id = await identifikator(BUNDLE, 'Quentino App');
const idWidget = await identifikator(WIDGET, 'Quentino Widget');
const maPush = (await api('GET', `bundleIds/${id.id}/bundleIdCapabilities`)).data.some(c => c.attributes.capabilityType === 'PUSH_NOTIFICATIONS');
if (!maPush) {
  await api('POST', 'bundleIdCapabilities', {
    data: { type: 'bundleIdCapabilities', attributes: { capabilityType: 'PUSH_NOTIFICATIONS' }, relationships: { bundleId: { data: { type: 'bundleIds', id: id.id } } } }
  });
  console.log('· push povolen');
}

/* 2. certifikát */
const klicSoubor = path.join(out, 'cert.key');
let hotovyCert = null;
if (env('APPLE_P12')) {
  const p12 = path.join(out, 'vlozeny.p12');
  fs.writeFileSync(p12, Buffer.from(env('APPLE_P12'), 'base64'));
  const heslo = ['-passin', `pass:${env('APPLE_P12_HESLO')}`];
  const cti = (...a) => { try { return execFileSync('openssl', ['pkcs12', '-in', p12, ...heslo, ...a]); } catch { return execFileSync('openssl', ['pkcs12', '-legacy', '-in', p12, ...heslo, ...a]); } };
  fs.writeFileSync(klicSoubor, cti('-nocerts', '-nodes'));
  hotovyCert = new crypto.X509Certificate(cti('-clcerts', '-nokeys'));
} else {
  if (!env('APPLE_CERT_KLIC')) throw new Error('Chybí tajemství APPLE_CERT_KLIC (openssl genrsa 2048).');
  fs.writeFileSync(klicSoubor, pem(env('APPLE_CERT_KLIC'), 'PRIVATE KEY'));
}
const verejny = crypto.createPublicKey(fs.readFileSync(klicSoubor)).export({ type: 'spki', format: 'der' });
const nas = c => { try { return new crypto.X509Certificate(Buffer.from(c.attributes.certificateContent, 'base64')).publicKey.export({ type: 'spki', format: 'der' }).equals(verejny); } catch { return false; } };
const platny = c => Date.parse(c.attributes.expirationDate) - Date.now() > 7 * 86_400_000;

let cert = (await api('GET', 'certificates?limit=200')).data.find(c => /DISTRIBUTION/.test(c.attributes.certificateType) && platny(c) && nas(c));
if (!cert && hotovyCert) throw new Error('Certifikát z APPLE_P12 v účtu není, nebo už neplatí.');
if (!cert) {
  const csr = execFileSync('openssl', ['req', '-new', '-key', klicSoubor, '-subj', '/CN=Quentino App/O=Quentino/C=CZ'], { encoding: 'utf8' });
  try {
    cert = (await api('POST', 'certificates', { data: { type: 'certificates', attributes: { certificateType: 'DISTRIBUTION', csrContent: csr } } })).data;
  } catch (e) {
    if (e.status === 409) throw new Error(`${e.message}\nV účtu je nejspíš plný počet distribučních certifikátů — nepoužívaný zruš na developer.apple.com → Certificates.`);
    throw e;
  }
  console.log('· certifikát vydán');
}
const x509 = new crypto.X509Certificate(Buffer.from(cert.attributes.certificateContent, 'base64'));
const team = /^OU=(.+)$/m.exec(x509.subject)?.[1];
const identita = /^CN=(.+)$/m.exec(x509.subject)?.[1];
if (!team || !identita) throw new Error('Z certifikátu se nedá přečíst tým.');

/* 3. profily — vždycky čerstvé, ať v nich je aktuální certifikát i push */
async function profil(jmeno, bundleId, soubor) {
  for (const p of (await api('GET', `profiles?filter[name]=${encodeURIComponent(jmeno)}&limit=200`)).data) {
    if (p.attributes.name === jmeno) await api('DELETE', `profiles/${p.id}`);
  }
  const p = (await api('POST', 'profiles', {
    data: {
      type: 'profiles', attributes: { name: jmeno, profileType: 'IOS_APP_STORE' },
      relationships: { bundleId: { data: { type: 'bundleIds', id: bundleId } }, certificates: { data: [{ type: 'certificates', id: cert.id }] } }
    }
  })).data;
  fs.writeFileSync(path.join(out, soubor), Buffer.from(p.attributes.profileContent, 'base64'));
}
await profil(PROFIL, id.id, 'app.mobileprovision');
await profil(PROFIL_WIDGET, idWidget.id, 'widget.mobileprovision');

/* 4. balík pro klíčenku a nastavení exportu */
fs.writeFileSync(path.join(out, 'cert.pem'), x509.toString());
const heslo = crypto.randomBytes(16).toString('hex');
const p12 = ['pkcs12', '-export', '-inkey', klicSoubor, '-in', path.join(out, 'cert.pem'), '-out', path.join(out, 'cert.p12'), '-passout', `pass:${heslo}`];
// Klíčenka macOS neumí nové šifrování OpenSSL 3; LibreSSL zase nezná `-legacy`
try { execFileSync('openssl', [...p12, '-legacy'], { stdio: 'pipe' }); } catch { execFileSync('openssl', p12); }
fs.writeFileSync(path.join(out, 'api.p8'), pem(env('APPLE_API_KLIC'), 'PRIVATE KEY'));
fs.writeFileSync(path.join(out, 'export.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>signingStyle</key><string>manual</string>
<key>teamID</key><string>${team}</string>
<key>signingCertificate</key><string>${identita.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</string>
<key>provisioningProfiles</key><dict><key>${BUNDLE}</key><string>${PROFIL}</string><key>${WIDGET}</key><string>${PROFIL_WIDGET}</string></dict>
<key>manageAppVersionAndBuildNumber</key><false/>
<key>uploadSymbols</key><true/>
</dict></plist>
`);

/* 5. aplikace v App Store Connect — tu Apple přes API založit nedovolí */
const app = (await api('GET', `apps?filter[bundleId]=${BUNDLE}`)).data.find(a => a.attributes.bundleId === BUNDLE);
if (!app) {
  throw new Error(`Identifikátor, certifikát i profil jsou hotové. Zbývá jednou založit aplikaci: appstoreconnect.apple.com → Apps → + → New App, Bundle ID ${BUNDLE}. Pak sestavení spusť znovu.`);
}
const vystup = { TEAM: team, IDENTITA: identita, PROFIL, PROFIL_WIDGET, P12_HESLO: heslo, APP_ID: app.id };
if (process.env.GITHUB_ENV) {
  console.log(`::add-mask::${heslo}`);
  fs.appendFileSync(process.env.GITHUB_ENV, Object.entries(vystup).map(([k, v]) => `APPLE_${k}=${v}\n`).join(''));
}
fs.writeFileSync(path.join(out, 'udaje.json'), JSON.stringify({ ...vystup, P12_HESLO: undefined }));
console.log(`· podepíše se jako ${identita}`);
