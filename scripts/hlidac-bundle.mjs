/**
 * Slepí hlídače pro Supabase do jednoho souboru a vloží ho do aplikace.
 *
 * Funkce se do Supabase nahrává jako jediný soubor (z aplikace i ručně přes
 * administraci), ale píše se ve více a sdílí rozbor objednávky s aplikací.
 *
 *   node scripts/hlidac-bundle.mjs          # sestavit
 *   node scripts/hlidac-bundle.mjs --check  # jen ověřit, že je aktuální
 */
import fs from 'fs';
import { build } from 'esbuild';

const out = await build({
  entryPoints: ['supabase/hlidac/index.ts'], bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'none'
});
const kod = `// Hlídač Quentino — sestaveno, neupravovat. Zdroj: supabase/hlidac\n${out.outputFiles[0].text}`;
const CIL = 'src/main/hlidacKod.ts';
const text = `/* Sestaveno z supabase/hlidac přes node scripts/hlidac-bundle.mjs — neupravovat ručně. */\nexport const HLIDAC_KOD = ${JSON.stringify(kod)};\n`;
if (process.argv.includes('--check')) {
  if (fs.readFileSync(CIL, 'utf8') !== text) { console.error('✗ hlídač není sestavený: node scripts/hlidac-bundle.mjs'); process.exit(1); }
  console.log('✓ hlídač v aplikaci odpovídá zdrojům');
} else { fs.writeFileSync(CIL, text); console.log(`${CIL} (${Math.round(kod.length / 1024)} kB)`); }
