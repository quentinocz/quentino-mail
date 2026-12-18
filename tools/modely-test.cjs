/**
 * Modely AI: řada, verze a nabídka novějšího modelu (modely.ts).
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/modely-test.cjs
 */
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');
const m = require(path.join(DIST, 'modely.js')).__test;

let bad = 0;
const ok = (label, cond, note = '') => { if (!cond) bad++; console.log(`  ${cond ? '✓' : '✗'} ${label}${cond ? '' : `   ${JSON.stringify(note)}`}`); };

console.log('\nmodely AI:\n');
ok('řada Sonnet napříč jmény', m.rada('claude-sonnet-5') === 'claude-sonnet' && m.rada('claude-sonnet-4-5-20250929') === 'claude-sonnet' && m.rada('claude-3-5-sonnet-20241022') === 'claude-sonnet');
ok('řada Haiku a Opus', m.rada('claude-haiku-4-5-20251001') === 'claude-haiku' && m.rada('claude-opus-4-5') === 'claude-opus');
ok('řada gpt-image s variantou', m.rada('gpt-image-2.6-sunburst') === 'gpt-image-sunburst' && m.rada('gpt-image-2.5-flare') === 'gpt-image-flare' && m.rada('gpt-image-2') === 'gpt-image');
ok('verze', JSON.stringify(m.verze('claude-sonnet-4-5-20250929')) === '[4,5]' && JSON.stringify(m.verze('claude-opus-5')) === '[5]' && JSON.stringify(m.verze('gpt-image-2.6-sunburst')) === '[2,6]');

const A = (id, vydano = '') => ({ id, nazev: id, poskytovatel: 'anthropic', vydano });
const dostupne = [A('claude-sonnet-4-5-20250929', '2025-09-29'), A('claude-sonnet-5', '2026-06-01'), A('claude-sonnet-5-1', '2026-11-20'),
  A('claude-haiku-4-5-20251001', '2025-10-01'), A('claude-opus-4-5', '2025-11-01'), A('claude-opus-5', '2026-08-01')];
ok('Sonnet 5 → nabídne Sonnet 5.1', m.novejsiZRady('claude-sonnet-5', dostupne)?.id === 'claude-sonnet-5-1');
ok('nejnovější nic nenabídne', m.novejsiZRady('claude-sonnet-5-1', dostupne) === undefined);
ok('Opus 4.5 → Opus 5 (ne Sonnet)', m.novejsiZRady('claude-opus-4-5', dostupne)?.id === 'claude-opus-5');
ok('Haiku bez novější verze nic', m.novejsiZRady('claude-haiku-4-5-20251001', dostupne) === undefined);
ok('datovaný snímek téhož modelu není novější verze',
  m.novejsiZRady('claude-haiku-4-5', [A('claude-haiku-4-5', '2025-10-01'), A('claude-haiku-4-5-20251001', '2025-10-01')]) === undefined);
const O = (id, vydano) => ({ id, nazev: id, poskytovatel: 'openai', vydano });
const obr = [O('gpt-image-2.5-sunburst', '2026-05-01'), O('gpt-image-2.6-sunburst', '2026-10-01'), O('gpt-image-2.6-flare', '2026-10-01')];
ok('gpt-image Sunburst 2.5 → 2.6 Sunburst (ne Flare)', m.novejsiZRady('gpt-image-2.5-sunburst', obr)?.id === 'gpt-image-2.6-sunburst');

console.log(bad ? `\n${bad} chyb` : '\nvše v pořádku');
process.exit(bad ? 1 : 0);
