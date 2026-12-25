/**
 * Rozmýšlení modelů řady 5 a stropy odpovědí (Patrik, 25. 12.: „Přeložit
 * tento banner" → „Odpověď se nevešla do limitu — je potřeba menší dávka").
 *
 * Sonnet 5 si před odpovědí rozmýšlí i bez vyžádání a rozmýšlení se počítá
 * do `max_tokens`. Zkouší se:
 *  1. co se kterému modelu pošle (vypnout / ubrat úsilí / nic),
 *  2. `ask` nad napodobeným API: s vypnutým rozmýšlením se překlad vejde,
 *     odmítnuté nastavení se naučí, vyčerpaný strop bez textu se zvětší,
 *  3. překlad pro web po dávkách — a useknutá dávka se rozpůlí.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist && node tools/ai-premysleni-test.cjs
 */
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}
function stub(rel, exports) {
  const p = require.resolve(path.join(DIST, rel));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
}
let model = 'claude-sonnet-5';
stub('settings.js', {
  getSettings: () => ({ draftModel: model, fastModel: model }),
  getApiKey: () => 'sk-zkouska', listKnowledge: () => []
});

const ai = require(path.join(DIST, 'ai.js'));
const webtexts = require(path.join(DIST, 'webtexts.js'));

(async () => {
  /* ---------- 1. co se kterému modelu pošle ---------- */
  console.log('\nrozmýšlení podle modelu:\n');
  ai.__zapomenPremysleni();
  check('řada 4 beze změny', ['claude-sonnet-4-5', 'claude-haiku-4-5-20251001', 'claude-opus-4-8', 'claude-3-5-sonnet-latest']
    .map(ai.premysleniModelu), ['nic', 'nic', 'nic', 'nic']);
  check('Sonnet 5, Opus 5 a Haiku 5.5 → vypnout', ['claude-sonnet-5', 'claude-opus-5', 'claude-haiku-5-5', 'claude-sonnet-5-20260301']
    .map(ai.premysleniModelu), ['vypnout', 'vypnout', 'vypnout', 'vypnout']);
  check('novější (vypnout nejde) → ubrat úsilí', ['claude-sonnet-5-5', 'claude-opus-5-6', 'claude-fable-5-2', 'claude-mythos-5']
    .map(ai.premysleniModelu), ['malo', 'malo', 'malo', 'malo']);
  const telo = { model: 'claude-sonnet-5', max_tokens: 2000, messages: [] };
  check('Sonnet 5: thinking disabled, strop stejný', [ai.sPremyslenim(telo).thinking, ai.sPremyslenim(telo).max_tokens], [{ type: 'disabled' }, 2000]);
  const nove = ai.sPremyslenim({ ...telo, model: 'claude-sonnet-5-5' });
  check('Sonnet 5.5: nízké úsilí a strop s rezervou', [nove.thinking, nove.output_config, nove.max_tokens], [undefined, { effort: 'low' }, 6000]);
  check('  u dlouhé odpovědi střední úsilí', ai.sPremyslenim({ ...telo, model: 'claude-sonnet-5-5', max_tokens: 16000 }).output_config, { effort: 'medium' });
  check('kdo rozmýšlení chce, toho se nesahá', ai.sPremyslenim({ ...telo, thinking: { type: 'adaptive' } }).thinking, { type: 'adaptive' });
  check('původní tělo zůstane nedotčené', telo.thinking, undefined);

  /* ---------- 2. ask nad napodobeným API ---------- */
  console.log('\nask nad napodobeným API:\n');
  /*
   * API jako Sonnet 5: bez vypnutí rozmýšlí za 2500 tokenů a teprve pak
   * píše. Co nevypnout nejde (Sonnet 5.5+), odmítne thinking disabled.
   */
  const poslano = [];
  const api = ai.client();
  api.messages.create = async body => {
    poslano.push(JSON.parse(JSON.stringify(body)));
    const nejdeVypnout = /-5-[5-9]|fable|mythos/.test(body.model);
    if (body.thinking?.type === 'disabled' && nejdeVypnout) {
      const e = new Error('400 {"type":"invalid_request_error","message":"thinking.type.disabled is not supported for this model. Use \\"thinking.type.adaptive\\""}');
      e.status = 400; throw e;
    }
    const rozmysli = body.thinking?.type === 'disabled' ? 0 : body.output_config?.effort === 'low' ? 600 : 2500;
    const odpoved = '[{"sk":"Silvester","en":"New Year\'s Eve"}]';
    if (rozmysli + 40 > body.max_tokens) {
      return { content: [{ type: 'thinking', thinking: '' }], stop_reason: 'max_tokens', usage: {} };
    }
    return { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: odpoved }], stop_reason: 'end_turn', usage: {} };
  };

  ai.__zapomenPremysleni();
  model = 'claude-sonnet-5';
  poslano.length = 0;
  let prelozeno = await webtexts.translateWeb(['Silvestr']);
  check('Sonnet 5: překlad jednoho banneru se vejde napoprvé', [prelozeno, poslano.length, poslano[0].thinking], [[{ sk: 'Silvester', en: "New Year's Eve" }], 1, { type: 'disabled' }]);

  model = 'claude-sonnet-5-5';
  poslano.length = 0;
  prelozeno = await webtexts.translateWeb(['Silvestr']);
  check('Sonnet 5.5: rovnou nízké úsilí (vypnout nejde)',
    [prelozeno[0].sk, poslano.map(b => b.thinking ? 'vypnout' : b.output_config?.effort)], ['Silvester', ['low']]);

  // Model, který podle názvu vypnout umí, ale API to odmítne → naučí se to
  ai.__zapomenPremysleni();
  model = 'claude-haiku-5-5';
  poslano.length = 0;
  prelozeno = await webtexts.translateWeb(['Silvestr']);
  check('odmítnuté vypnutí se naučí a hned projde s nízkým úsilím',
    [prelozeno[0].sk, poslano.map(b => b.thinking ? 'vypnout' : b.output_config?.effort)], ['Silvester', ['vypnout', 'low']]);
  poslano.length = 0;
  await webtexts.translateWeb(['Silvestr']);
  check('  příště už rovnou bez vypnutí', poslano.map(b => b.thinking ? 'vypnout' : b.output_config?.effort), ['low']);
  ai.__zapomenPremysleni();

  // Kdyby se rozmýšlení přesto nevešlo: strop bez textu se zvětší, nehlásí „menší dávku"
  api.messages.create = async body => {
    poslano.push(body.max_tokens);
    if (body.max_tokens < 5000) return { content: [], stop_reason: 'max_tokens', usage: {} };
    return { content: [{ type: 'text', text: 'hotovo' }], stop_reason: 'end_turn', usage: {} };
  };
  poslano.length = 0;
  check('vyčerpaný strop bez textu → zkusí se větší', [await ai.ask('claude-opus-4-8', 's', 'u', 2000), poslano.length > 1], ['hotovo', true]);
  api.messages.create = async () => ({ content: [{ type: 'text', text: '[{"sk":"Silvester","en":"New Year\'s Eve"},{"sk":"Darčekové sa' }], stop_reason: 'max_tokens', usage: {} });
  let chyba = null;
  try { await ai.ask('claude-opus-4-8', 's', 'u', 2000); } catch (e) { chyba = e; }
  check('useknutý text dál hlásí menší dávku', [!!chyba?.truncated], [true]);

  /* ---------- 3. překlad po dávkách ---------- */
  console.log('\npřeklad pro web po dávkách:\n');
  const puvodniAsk = ai.ask;
  const davky = [];
  let strop = 1e9;
  ai.ask = async (m, system, user, maxTokens) => {
    const list = JSON.parse(user);
    davky.push({ n: list.length, maxTokens });
    if (list.length > strop) { const e = new Error('Odpověď se nevešla do limitu'); e.truncated = true; throw e; }
    return JSON.stringify(list.map(t => ({ sk: `sk:${t}`, en: `en:${t}` })));
  };
  const texty = Array.from({ length: 100 }, (_, i) => i % 10 === 0 ? '' : `Text číslo ${i} — ${'x'.repeat(40)}`);
  let vysledek = await webtexts.translateWeb(texty);
  check('celá sada (100 textů) jde po dávkách', davky.length > 1 && davky.every(d => d.n <= 30), true);
  check('  prázdné se modelu neposílají a vrátí se prázdné', [davky.reduce((n, d) => n + d.n, 0), vysledek[0], vysledek[10]], [90, { sk: '', en: '' }, { sk: '', en: '' }]);
  check('  pořadí sedí', vysledek.every((v, i) => !texty[i] || (v.sk === `sk:${texty[i]}` && v.en === `en:${texty[i]}`)), true);
  check('  strop podle délky dávky (2000–8000)', davky.every(d => d.maxTokens >= 2000 && d.maxTokens <= 8000), true);
  davky.length = 0;
  strop = 4;
  vysledek = await webtexts.translateWeb(texty.slice(0, 20));
  check('useknutá dávka se rozpůlí a výsledek je celý', [vysledek.every((v, i) => !texty[i] || v.sk === `sk:${texty[i]}`), davky.some(d => d.n <= 4)], [true, true]);
  strop = 0;
  chyba = null;
  try { await webtexts.translateWeb(['jeden']); } catch (e) { chyba = e; }
  check('jeden text, který se nevejde → chyba (ne nekonečné dělení)', !!chyba?.truncated, true);
  ai.ask = puvodniAsk;

  console.log(failed ? `\n✗ ${failed} nesedí\n` : '\n✓ rozmýšlení a stropy sedí\n');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
