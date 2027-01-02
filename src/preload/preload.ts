import { contextBridge, ipcRenderer, webUtils } from 'electron';

const invoke = (channel: string, ...args: any[]) => ipcRenderer.invoke(channel, ...args);

const on = (channel: string, cb: (payload: any) => void) => {
  const listener = (_e: any, payload: any) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

const ALLOWED_INVOKE = [
  'accounts:list', 'accounts:save', 'accounts:delete', 'accounts:test',
  'folders:list', 'sync:folder', 'sync:all',
  'messages:list', 'messages:get', 'messages:thread', 'messages:setFlag',
  'messages:delete', 'messages:move', 'messages:archive', 'messages:categorize',
  'messages:bulkFlag', 'messages:bulkDelete', 'messages:bulkArchive', 'trash:empty',
  'send:now', 'send:schedule', 'outbox:list', 'outbox:cancel', 'outbox:processNow',
  'settings:get', 'settings:save',
  'knowledge:list', 'knowledge:save', 'knowledge:delete', 'knowledge:importFile',
  'persons:list', 'persons:save', 'persons:delete',
  'config:export', 'config:import', 'config:importUnlock',
  'products:search', 'products:refresh', 'products:status', 'products:list', 'products:facets',
  'contacts:search',
  'appsync:get', 'appsync:save', 'appsync:run', 'appsync:pickFolder',
  'ai:summarize', 'ai:reply', 'ai:improve', 'ai:translateIncoming', 'ai:translateText',
  'ai:usage', 'digest:get', 'digest:facts', 'digest:ask', 'digest:archive', 'digest:old', 'digest:pdf', 'ga4:get', 'ga4:save', 'ga4:test', 'ga4:apps', 'ga4:diagnostics', 'ga4:detail', 'ga4:deep', 'ga4:notes', 'quota:get', 'mail:cleanupScan', 'mail:cleanupRun', 'shell:openUrl',
  'upgates:config', 'upgates:saveConfig', 'upgates:test', 'upgates:orders',
  'orders:card', 'orders:badge', 'orders:shorts', 'orders:refresh', 'orders:shipment',
  'shorthand:list', 'shorthand:save',
  'voucher:create',
  'vouchers:list', 'vouchers:save', 'vouchers:delete', 'vouchers:addCodes',
  'vouchers:codes', 'vouchers:deleteCode', 'vouchers:release', 'vouchers:use', 'vouchers:useCustom',
  'vouchers:clashes', 'vouchers:clearClash', 'vouchers:sync', 'vouchers:forOrder', 'vouchers:mailForOrder', 'vouchers:mailTexts', 'vouchers:saveMailTexts', 'ship:relearn', 'customer:context', 'customer:conversation', 'customer:messageText', 'orderlinks:refresh', 'orderlinks:pending', 'orderlinks:resolve',
  'packing:scan', 'packing:setItem', 'packing:setCount', 'packing:setDone', 'packing:reset',
  'packing:scanItem', 'packing:openOrder', 'packing:mailFor', 'packing:working',
  'notify:topic', 'notify:test', 'notify:chatSql',
  'hlidac:stav', 'hlidac:nainstaluj', 'hlidac:podklady', 'hlidac:propoj', 'hlidac:apns', 'hlidac:vypni', 'hlidac:test',
  'messages:exportPdf', 'files:saveTempImage',
  'files:openAttachment', 'files:showInFolder', 'files:pickAttachments', 'files:pickImage', 'files:readAsDataUrl',
  'stats:categories',
  // Instagram
  'ig:overview', 'ig:saveConnection', 'ig:installCallback', 'ig:testStorage',
  'ig:connect', 'ig:addMarket', 'ig:connectToken', 'ig:pasteCallback', 'ig:finishConnect', 'ig:disconnect', 'ig:setSource', 'ig:setShareFb', 'ig:limit',
  'ig:markets', 'ig:saveMarket', 'ig:deleteMarket', 'ig:brand', 'ig:saveBrand',
  'ig:feed', 'ig:sync', 'ig:thumb', 'ig:createFromSource',
  'ig:pickMedia', 'ig:preview', 'ig:createDraft', 'ig:updateDraft', 'ig:post', 'ig:drafts',
  'ig:deletePost', 'ig:warnings',
  'ig:generate', 'ig:blankCaptions', 'ig:chooseVariant', 'ig:editCaption', 'ig:publish', 'ig:publishPost', 'ig:retryFacebook', 'ig:relogin',
  'ig:planSetup', 'ig:savePlanSetup', 'ig:planPropose', 'ig:planAccept', 'ig:planned', 'ig:planMove',
  'ig:proposeOne', 'ig:acceptOne', 'ig:planSwap', 'ig:approve', 'ig:alerts', 'ig:skrytAlerty', 'ig:hromadne', 'ig:doplnTexty', 'ig:volneTerminy',
  'ig:produktFotky', 'ig:pripravFotky', 'ig:zProduktu', 'ig:vytvorObrazky', 'ig:obrazkyStav', 'ig:obrazkyStrop',
  'secure:mode', 'secure:setMode',
  'ig:jobs', 'ig:cancelJob', 'ig:retryJob', 'ig:runQueue', 'ig:refreshTokens',
  'ig:video', 'ig:videoSave', 'ig:videoPick', 'ig:videoPickAudio', 'ig:videoProbe', 'ig:videoUrl',
  'ig:videoRecord', 'ig:videoTranslate', 'ig:videoRender', 'ig:videoStop', 'ig:videoFeed',
  'ig:videoExport', 'ig:videoExportAll', 'ig:videoReveal', 'ig:videoNew',
  'ig:fonts', 'ig:fontAdd', 'ig:fontUrl',
  'ig:galerie', 'ig:galeriePridej', 'ig:galerieUprav', 'ig:galerieObrazek', 'ig:videoMix',
  'ig:stings', 'ig:stingAdd', 'ig:stingSave', 'ig:stingRemove',
  // Chat
  'chat:overview', 'chat:saveConfig', 'chat:test',
  'chat:conversations', 'chat:waiting', 'chat:messages', 'chat:send', 'chat:sendImage', 'chat:markRead', 'chat:setStatus',
  'chat:cards', 'chat:searchProducts', 'chat:productInDomain', 'chat:suggest',
  // Překlady produktů
  'ptrans:overview', 'ptrans:saveSettings', 'ptrans:refresh', 'ptrans:list', 'ptrans:codes', 'ptrans:fields',
  'ptrans:edit', 'ptrans:retranslate', 'ptrans:run', 'ptrans:stop', 'ptrans:progress', 'ptrans:plan', 'ptrans:estimate',
  'ptrans:googleTitles', 'ptrans:templatePreview', 'ptrans:generateSeo', 'ptrans:seoUrl',
  'ptrans:exportPreview', 'ptrans:export', 'ptrans:exportToAdmin', 'ptrans:importFile', 'ptrans:redirectPreview',
  'supabase:status', 'supabase:ping', 'supabase:vypadky', 'supabase:zaloha',
  'live:status', 'live:save', 'live:newChannel', 'live:offers', 'live:dismiss', 'live:watch',
  'orderfeed:list', 'orderfeed:save', 'orderfeed:refresh',
  'orderfeed:contact', 'orderfeed:byEmail', 'orderfeed:byCode',
  'ptrans:consistency', 'ptrans:suggestPattern',
  'ptrans:proposeFix', 'ptrans:acceptFix',
  'ptrans:trials', 'ptrans:chooseVariant', 'ptrans:dropTrial', 'ptrans:dropStyle',
  'ptrans:memory', 'ptrans:learn', 'ptrans:saveMemory', 'ptrans:deleteMemory',
  // Feed: srovnat celý, nebo jen donačíst nové; návrat ke stavu z e-shopu
  'ptrans:refreshNew', 'ptrans:revert',
  // Google Nákupy: texty modelem, číselníky pravidly, barvy a sety
  'ptrans:google', 'ptrans:googleWrite', 'ptrans:googleFill', 'ptrans:googleRules',
  'ptrans:saveGoogleRules', 'ptrans:colors', 'ptrans:learnColors', 'ptrans:saveColor',
  'ptrans:deleteColor', 'ptrans:bundles', 'ptrans:markBundle', 'ptrans:deleteBundleRule',
  // Audit kvality feedu
  'ptrans:audit', 'ptrans:auditOf', 'ptrans:worst', 'ptrans:fixIssues', 'ptrans:auditSummary',
  'ptrans:sourceGaps', 'ptrans:fillSource', 'ptrans:tidy', 'ptrans:tidyPreview',
  // Články — psaní, překlad, kontrola odkazů (jen na počítači)
  'articles:overview', 'articles:saveSettings', 'articles:defaultPrompt', 'articles:list',
  'articles:stats', 'articles:stat',
  'articles:get', 'articles:save', 'articles:delete', 'articles:editVersion',
  'articles:generate', 'articles:translate', 'articles:progress', 'articles:stop',
  'articles:terms', 'articles:products', 'articles:lookProducts', 'articles:looksSuggest', 'articles:looksCheck',
  'articles:lookImage', 'articles:lookPreview', 'articles:preview', 'articles:seo', 'articles:links',
  'articles:import', 'articles:export', 'articles:check', 'articles:lastCheck',
  'articles:review', 'articles:dismissLink', 'articles:testUrl',
  'articles:checkProgress', 'articles:stopCheck', 'articles:fix', 'articles:fixAll',
  'articles:linkUrls', 'articles:urlmap', 'articles:learnLinks', 'articles:saveUrlPair', 'articles:deleteUrlPair',
  'articles:uploadFiles', 'articles:filesUrl', 'articles:filesFolder',
  'articles:learnFilesUrl', 'articles:noteFileUrl', 'articles:categories', 'articles:linkTargets',
  'articles:knowledge', 'articles:knowledgeText', 'articles:knowledgePick', 'articles:knowledgeAdd',
  'articles:knowledgeArticle', 'articles:knowledgeUpdate', 'articles:knowledgeRemove',
  // Recenze zákazníků — správa a vystavení do Supabase (jen na počítači)
  'reviews:state', 'reviews:save', 'reviews:delete', 'reviews:move', 'reviews:publish',
  'reviews:pull', 'reviews:translate', 'reviews:path', 'reviews:nextSort', 'reviews:import',
  // Nový produkt — předloha, kategorie, export a import v administraci (jen na počítači)
  'np:state', 'np:categories', 'np:create', 'np:save', 'np:delete', 'np:nextCode', 'np:series', 'np:checkCode',
  'np:params', 'np:relearnParams', 'np:checkParam', 'np:proposeParams', 'np:rate',
  'np:template', 'np:specifics', 'np:rewrite', 'np:titleProposal',
  'np:toCatalog', 'np:complete', 'np:exportXml', 'np:openImport',
  // Katalog, štítky a naskladnění — jen na počítači
  'catalog:detail', 'catalog:scan', 'catalog:suggest', 'catalog:refreshStock', 'catalog:stockAt',
  'catalog:codes',
  'stockin:list', 'stockin:create', 'stockin:open', 'stockin:scan', 'stockin:qty', 'stockin:working',
  'stockin:rename', 'stockin:delete', 'stockin:plan', 'stockin:sendWindow',
  'stockin:sendApi', 'stockin:apiCheck', 'stockin:confirm',
  // Faktury se stahují z administrace v okně — to má jen počítač
  'invoices:zkusebni', 'stitky2:nastaveni', 'stitky2:ulozNastaveni', 'stitky2:formaty', 'stitky2:ulozFormat', 'stitky2:smazFormat', 'stitky2:hledej', 'stitky2:radky', 'stitky2:naskladneni', 'stitky2:zNaskladneni', 'stitky2:ulozene', 'stitky2:uloz', 'stitky2:smaz', 'stitky2:volne', 'stitky2:ulozVolny', 'stitky2:smazVolny', 'stitky2:qr', 'stitky2:logo', 'stitky2:vybratLogo', 'stitky2:tiskni', 'soubory:nastaveni', 'soubory:ulozNastaveni', 'soubory:zacatek', 'soubory:zkusit', 'soubory:denik', 'baleni:stavy', 'invoices:setup', 'invoices:saveSetup', 'invoices:learn', 'invoices:login',
  'invoices:since', 'invoices:download', 'invoices:detail', 'invoices:prefetch', 'invoices:ready', 'invoices:forget',
  // Zásilky pro PPL: soubor i import do jejich administrace dělá počítač
  'ppl:setup', 'ppl:saveSetup', 'ppl:rows', 'ppl:export', 'ppl:import', 'ppl:labels',
  'packeta:setup', 'packeta:saveSetup', 'packeta:test', 'packeta:packets',
  'packeta:create', 'packeta:labels', 'packeta:formats', 'packeta:sendPrint',
  'tisk:nastaveni', 'tisk:ulozNastaveni', 'tisk:tiskarny', 'tisk:porty', 'tisk:zkusebni', 'tisk:bleHledej', 'tisk:bleVyber',
  'tisk:historie', 'tisk:znovu', 'tisk:ukaz', 'tisk:zkusebniArch', 'tisk:nastavStart', 'tisk:vyberTiskarnu', 'tisk:zapomenTiskarnu',
  'stitky:stav', 'stitky:tiskni', 'stitky:ukaz', 'stitky:dopravce',
  'stitky:doZasobniku', 'stitky:zasobnik', 'stitky:zeZasobniku', 'stitky:vyprazdni', 'stitky:tiskniZasobnik',
  'dopravci:seznam', 'dopravci:uloz', 'dopravci:upgates', 'dopravci:packeta',
  'ppl:apiNastaveni', 'ppl:apiUloz', 'ppl:apiVyzkouset', 'ppl:apiOdeslat',
  'postup:stav', 'postup:naucit', 'postup:podat', 'postup:zapomen', 'postup:zapnout',
  'balikovna:setup', 'balikovna:saveSetup', 'balikovna:fields', 'balikovna:rows',
  'balikovna:export', 'balikovna:open', 'balikovna:import',
  'balikovna:apiNastaveni', 'balikovna:apiUloz', 'balikovna:apiVyzkouset', 'balikovna:apiOdeslat',
  'sledovani:seznam', 'sledovani:prehled', 'sledovani:nastaveni', 'sledovani:ulozNastaveni', 'sledovani:zkontroluj',
  'sledovani:nastavCislo', 'sledovani:odeber', 'sledovani:doUpgates', 'sledovani:csv', 'odeslani:plan', 'odeslani:stav',
  // Trezor sdíleného nastavení (heslo, stav)
  'vault:status', 'vault:set', 'vault:forget', 'vault:reveal',
  // Reklamy: přehled, kampaně, produkty, nastavení a připojení Google Ads
  'zdroje:prehled', 'zdroje:objednavka', 'zdroje:obnov', 'zdroje:nastaveni', 'zdroje:uloz', 'zdroje:over',
  'ads:status', 'ads:overview', 'ads:campaigns', 'ads:products', 'ads:ship', 'ads:config',
  'ads:connect', 'ads:disconnect', 'ads:customers', 'ads:fetch', 'ads:feed',
  'ads:service', 'ads:sklik', 'ads:sklikOff', 'ads:ask', 'ads:chats', 'ads:chat', 'ads:chatDelete', 'ads:chatRename', 'ads:seasons', 'ads:seasonPlan', 'ads:seasonDrop', 'ads:autopilotResume', 'ads:newCampaign', 'ads:report', 'ads:reportSummary', 'ads:reportPdf', 'ads:metaConnect', 'ads:metaUse', 'ads:metaOff', 'ads:proposals', 'ads:engine', 'ads:apply', 'ads:decide', 'ads:revert', 'ads:plans', 'ads:plan', 'ads:planApprove', 'ads:planUpdate', 'ads:planCancel', 'ads:audiences', 'ads:audienceCreate', 'ads:mergado', 'ads:mergadoConnect', 'ads:mergadoProjects',
  'webtexts:state', 'webtexts:load', 'webtexts:save', 'webtexts:delete', 'webtexts:toggle',
  'webtexts:clashes', 'webtexts:shorten', 'webtexts:publish', 'webtexts:config', 'webtexts:season', 'webtexts:translate', 'webtexts:href',
  'modely:stav', 'modely:nastav', 'modely:zkontroluj', 'modely:odloz', 'modely:videno',
  'webtexts:saveBadge', 'webtexts:deleteBadge', 'webtexts:toggleBadge', 'webtexts:carriers', 'webtexts:carriersFromPage', 'webtexts:carriersFromAdmin',
  'zk:prehled', 'zk:vrstvy', 'zk:kroky', 'zk:generuj-postavu', 'zk:generuj-vrstvu',
  'zk:generuj-vse', 'zk:ukazka', 'zk:ukazka-vse', 'zk:schval', 'zk:zadani', 'zk:zadani-zpet',
  'zk:nastaveni', 'zk:nastav', 'zk:kontakt', 'zk:katalog', 'zk:produkty', 'zk:produkt', 'zk:latka', 'zk:rozpoznej', 'zk:rozpoznej-vse', 'zk:revize-export', 'zk:revize-import', 'zk:vykresleni', 'zk:vykresleni-odhad', 'zk:vykresli', 'zk:vykresleni-stav', 'zk:realisticka', 'zk:realisticka-navrh', 'zk:realisticke-odhad', 'zk:realisticke-vse', 'zk:k-priprave', 'zk:nahled-produktu', 'zk:fronta', 'zk:schval-produkt', 'zk:soubezne', 'zk:produkt-detail', 'zk:poznamka', 'zk:zpusob', 'zk:jen-schvalene',
  'zk:nahled', 'zk:vzhledy', 'zk:vzhled-uloz', 'zk:vzhled-smaz', 'zk:vystav', 'zk:zavadec', 'zk:sync', 'zk:sync-stav', 'zk:sync-zapni', 'zk:zkouska', 'zk:kotvy', 'zk:kotvy-uloz', 'zk:kotvy-zive', 'zk:kotvy-vyrobek', 'zk:orez-kapesnicku',
  'zk:prizpusobit', 'zk:prizpusobit-vse', 'zk:veky', 'zk:prodej', 'zk:prodej-uloz', 'zk:prodej-resend', 'zk:prodej-supabase', 'zk:prodej-zpracuj', 'zk:prodej-test', 'zk:fotka-pridat', 'zk:fotka-smazat', 'zk:kontrola-ai',
  'banners:state', 'banners:load', 'banners:save', 'banners:delete', 'banners:copy', 'banners:toggle',
  'banners:clashes', 'banners:shorten', 'banners:translate', 'banners:href',
  'banners:fallback', 'banners:upload', 'banners:video', 'banners:icon', 'banners:stats',
  'banners:preview', 'banners:publish',
  'banners:templates', 'banners:template-save', 'banners:template-drop',
  'banners:template-use', 'banners:template-export', 'banners:template-import',
  'media:setup', 'media:saveSetup', 'media:pick', 'soubory:vyber', 'media:add', 'media:read', 'media:write',
  'media:outDir', 'media:reveal', 'media:ffmpeg', 'media:ffmpegPath', 'media:video', 'media:stop',
  'media:watches', 'media:watchAdd', 'media:watchSave', 'media:watchRemove', 'media:watchNewest',
  'media:watchLog', 'media:watchNote', 'media:writeBeside',
  'media:products', 'media:productStats', 'media:productFetch', 'media:productSave',
  'media:productUpload', 'media:productReveal', 'media:productSetup', 'media:productSetupSave',
  // Fotky produktů — knihovna po kódech
  // Jen telefon (na Macu je nikdo nevolá, seznam je ale společný)
  'fotky:telefon', 'fotky:telefonStav', 'reviews:pridejFotku', 'ig:keSchvaleni', 'ig:vyfot', 'ig:naplanuj', 'ig:videoSnimky', 'ig:hlasStart', 'ig:hlasStop', 'ads:telefon',
  'fotky:prehled', 'fotky:detail', 'fotky:nahled', 'fotky:precti', 'fotky:upravit', 'fotky:zapisWeb',
  'fotky:poradi', 'fotky:nahrat', 'fotky:oznacNahrane', 'fotky:vyhodit', 'fotky:pridat', 'fotky:ukazat',
  'fotky:ukazatSoubor', 'fotky:nastaveni', 'fotky:ulozNastaveni', 'fotky:vybratKoren', 'fotky:vybratSoubory',
  'fotky:photoshop', 'fotky:zaloha', 'fotky:stavZalohy', 'fotky:zastavZalohu', 'fotky:misto', 'fotky:autoZaloha',
  // Focení: živý náhled z fotoaparátu na USB, vodítka a uložené série
  'shoot:state', 'shoot:setup', 'shoot:scan', 'shoot:connect', 'shoot:auto', 'shoot:disconnect',
  'shoot:gphotoPath', 'shoot:live', 'shoot:settings', 'shoot:setting', 'shoot:setSetting',
  'shoot:reconnect', 'shoot:log',
  'shoot:focus', 'shoot:capture',
  'shoot:shoots', 'shoot:shoot', 'shoot:new', 'shoot:save', 'shoot:deleteShoot',
  'shoot:photos', 'shoot:savePhoto', 'shoot:dropPhoto', 'shoot:bytes', 'shoot:read', 'shoot:view',
  'shoot:folder', 'shoot:ghost', 'shoot:reveal', 'shoot:openFolder',
  'shoot:window', 'shoot:windowOpen', 'shoot:closeWindow',
  'shoot:screens', 'shoot:secondState', 'shoot:openSecond', 'shoot:closeSecond',
  'shoot:setSecond', 'shoot:current',
  // Okna nástrojů: každá funkce z nabídky má vlastní okno aplikace
  'tool:open', 'tool:close', 'tool:open?', 'tool:list', 'tool:arg', 'tool:goto',
  // Události, které vysvětlují čísla v přehledu
  'events:list', 'events:save', 'events:delete',
  'ship:notes',
  'logins:list', 'logins:save',
  'scan:available', 'scan:start', 'scan:stop', 'scan:feedback', 'scan:count',
  // Verze aplikace do hlavičky nastavení
  'app:version',
  // Aktualizace aplikace z vydání na GitHubu
  'update:state', 'update:check', 'update:download', 'update:install',
  'update:skip', 'update:auto', 'update:repo'
];

const ALLOWED_EVENTS = [
  'fotky:zmena', 'fotky:zaloha', 'fotky:pripraveno',
  'sync:state', 'messages:changed', 'folders:changed', 'outbox:changed', 'products:changed',
  'packing:progress', 'packing:stitek', 'tisk:bleZarizeni', 'tisk:hotovo', 'stitky:zmena', 'webtexts:changed', 'supabase:vypadek', 'sledovani:zmena', 'sledovani:upgates', 'ig:changed', 'ig:connected', 'ig:planStep', 'ig:doplnKrok', 'ig:obrazekKrok', 'ig:videoStep', 'chat:changed', 'chat:unread', 'mail:open', 'chat:open', 'hlidac:krok', 'telefon:nastroj', 'ads:changed',
  'ptrans:progress', 'ptrans:changed', 'ptrans:product', 'ptrans:field', 'np:step', 'zk:vystav-krok', 'zk:katalog-krok', 'modely:nove', 'zk:sync-krok', 'zk:synchronizovano',
  'articles:progress', 'articles:changed', 'articles:check',
  'media:progress', 'media:incoming', 'media:watched',
  // Snímek náhledu chodí jako bajty; data URL by za vteřinu nasypala megabajty řetězců
  'shoot:frame', 'shoot:live', 'shoot:photo', 'shoot:second', 'shoot:current',
  // Která okna nástrojů jsou otevřená, a skok z okna do pošty v hlavním okně
  'tool:windows', 'tool:look', 'app:goto',
  'orderfeed:changed', 'vouchers:clash', 'vouchers:changed', 'cleanup:progress',
  'stockin:changed', 'stockin:progress', 'invoices:progress', 'invoices:ready', 'scan:code', 'scan:qty', 'scan:closed',
  'live:state', 'live:offers', 'live:work', 'packing:changed',
  // Události zapsané na jiném zařízení — přehled se překreslí sám
  'events:changed',
  // Reklamy: nová data (stažení, cizí Mac, nastavení)
  'ads:changed', 'ads:advisor',
  // Nová verze na GitHubu: nález, průběh stahování, chyba
  'update:changed'
];

contextBridge.exposeInMainWorld('api', {
  invoke: (channel: string, ...args: any[]) => {
    if (!ALLOWED_INVOKE.includes(channel)) return Promise.resolve({ ok: false, error: 'Nepovolený kanál' });
    return invoke(channel, ...args);
  },
  on: (channel: string, cb: (payload: any) => void) => {
    if (!ALLOWED_EVENTS.includes(channel)) return () => {};
    return on(channel, cb);
  },
  /*
   * Cesta k souboru přetaženému do okna. `File.path` Electron od verze 32
   * nemá — přetažení fotek do knihovny a do příspěvku bez toho nedělalo nic.
   */
  pathFor: (file: File) => {
    try { return webUtils.getPathForFile(file) || ''; } catch { return ''; }
  }
});
