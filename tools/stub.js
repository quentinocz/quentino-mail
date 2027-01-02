// Napodobenina nativního mostu — vrací tolik, aby se rozhraní vykreslilo
(function () {
  const listeners = new Map();
  const settings = {
    hasApiKey: true, secretsLocked: false, brandPrompt: '', draftModel: 'claude-sonnet-5',
    fastModel: 'claude-haiku-4-5', autoSummarize: true, autoCategorize: true, autoTranslate: true,
    loadRemoteImages: false, notifyNewMail: true,
    notifyPhone: true, notifyServer: '', notifyTopic: 'quentino-nahled123456789abcdef',
    notifyPhoneMail: true, notifyPhoneOrder: true, hlidacNtfy: true, hlidacUrl: '', hlidacTelefon: '', notifyPhoneChat: true, notifyPhoneLocal: true,
    categoryRules: [], autoSummarizeCategories: [],
    contactInfo: '', productFeedUrl: 'https://www.quentino.cz/export-products.xml', adminOrderRef: '', voucherLogo: '', defaultPersonId: 0, theme: 'light'
  };
  const accounts = [{
    id: 1, name: 'Quentino', email: 'info@quentino.cz', imapHost: 'imap.example.cz', imapPort: 993,
    imapSecure: true, smtpHost: 'smtp.example.cz', smtpPort: 465, smtpSecure: true,
    username: 'info@quentino.cz', logoPath: null, color: '#7c5cff',
    // Podpis je jeden z důvodů, proč se psaní na telefonu nevešlo na obrazovku
    // — bez něj by se to na náhledech nepoznalo
    signatureHtml: [
      '<div style="font-size:13px;line-height:1.5;color:#444">',
      '<b>Quentino</b><br>',
      'Kravaty, motýlky a doplňky, které vydrží<br>',
      '<a href="https://www.quentino.cz">www.quentino.cz</a> · ',
      '<a href="mailto:info@quentino.cz">info@quentino.cz</a> · +420 607 043 067<br>',
      'Quentino s.r.o., Bubenská 1477/1, 170 00 Praha 7, IČO 09876543',
      '</div>'
    ].join(''),
    sigConfig: null
  }];
  const folders = [
    { path: 'INBOX', name: 'Doručená pošta', specialUse: null, unseen: 3, total: 128 },
    { path: 'Sent', name: 'Odeslaná pošta', specialUse: '\\Sent', unseen: 0, total: 64 },
    { path: 'Trash', name: 'Koš', specialUse: '\\Trash', unseen: 0, total: 12 }
  ];
  const subjects = [
    'Dotaz k objednávce 20260819', 'Reklamace — poškozený obal', 'Faktura 2026/0841',
    'Kdy dorazí zásilka?', 'Děkuji za rychlé vyřízení'
  ];
  const messages = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, accountId: 1, folder: 'INBOX', uid: 100 + i, messageId: 'm' + i,
    // Každá pátá je potvrzení objednávky z vlastního e-shopu — jen u takové
    // se ukáže odznak objednávky, a právě ten je na telefonu jiný
    subject: i % 5 === 0 ? 'Potvrzení objednávky č. 20260819' : subjects[i % 5],
    fromAddr: i % 5 === 0 ? 'obchod@quentino.cz' : 'zakaznik' + i + '@seznam.cz',
    fromName: ['Jana Nováková', 'Petr Svoboda', 'Alfa s.r.o.'][i % 3],
    toAddr: 'info@quentino.cz', date: new Date(Date.now() - i * 3600e3).toISOString(),
    snippet: 'Dobrý den, chtěl bych se zeptat na stav mé objednávky, kterou jsem zadal minulý týden…',
    seen: i > 2, flagged: i === 1, answered: false, hasAttachments: i % 4 === 0,
    category: ['orders', 'people', 'companies'][i % 3], summary: null, archived: false,
    threadKey: 't' + i, size: 12345, orderRef: null
  }));
  const full = Object.assign({}, messages[0], {
    cc: '', bodyHtml: '<p>Dobrý den,</p><p>chtěl bych se zeptat na stav objednávky <b>20260819</b>. '
      + 'Peníze jsem posílal minulé úterý, ale zatím mi nepřišlo potvrzení o odeslání.</p>'
      + '<p>Předem děkuji za odpověď.</p><p>S pozdravem<br>Jana Nováková</p>',
    bodyText: 'Dobrý den, chtěl bych se zeptat na stav objednávky 20260819.',
    attachments: [{ id: 1, filename: 'potvrzeni.pdf', mime: 'application/pdf', size: 84210, path: '/x', cid: null }],
    detectedLang: null, translationCz: null
  });
  /*
   * Odeslaná pošta: odesílatel jsme pořád my, zajímavý je příjemce. Právě na
   * tom se ukázalo, že seznam ukazoval u každého řádku vlastní jméno.
   */
  const sent = Array.from({ length: 8 }, function (_, i) {
    return Object.assign({}, messages[i], {
      id: 200 + i, folder: 'Sent', uid: 300 + i,
      fromAddr: 'info@quentino.cz', fromName: 'Quentino',
      toAddr: i % 3 === 0
        ? 'jana.novakova@seznam.cz, petr@gmail.com, sklad@quentino.cz'
        : 'zakaznik' + i + '@seznam.cz',
      subject: 'Re: ' + messages[i].subject,
      seen: true, date: new Date(Date.now() - i * 5 * 3600e3).toISOString()
    });
  });

  /* Vložené náhledy: v náhledu se nic nestahuje ze sítě, takže obrázky
     musí být přímo v datech. Používají je příspěvky i fotky produktů. */
  const THUMBS = [
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAKAAWgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDQooorYyCiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAoooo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lQXZxn/Cvf8AqKf+S/8A9lR/wr3/AKin/kv/APZV2dFHKguzjP8AhXv/AFFP/Jf/AOyo/wCFe/8AUU/8l/8A7Kuzoo5UF2cZ/wAK9/6in/kv/wDZUf8ACvf+op/5L/8A2VdnRRyoLs4z/hXv/UU/8l//ALKj/hXv/UU/8l//ALKuzoo5UF2cZ/wr3/qKf+S//wBlR/wr3/qKf+S//wBlXZ0UcqC7OM/4V7/1FP8AyX/+yo/4V7/1FP8AyX/+yrs6KOVBdnGf8K9/6in/AJL/AP2VH/Cvf+op/wCS/wD9lXZ0UcqC7OM/4V7/ANRT/wAl/wD7Kj/hXv8A1FP/ACX/APsq7OijlQXZxn/Cvf8AqKf+S/8A9lR/wr3/AKin/kv/APZV2dFHKguzjP8AhXv/AFFP/Jf/AOyo/wCFe/8AUU/8l/8A7Kuzoo5UF2cZ/wAK9/6in/kv/wDZUf8ACvf+op/5L/8A2VdnRRyoLs4z/hXv/UU/8l//ALKj/hXv/UU/8l//ALKuzoo5UF2cZ/wr3/qKf+S//wBlR/wr3/qKf+S//wBlXZ0UcqC7OM/4V7/1FP8AyX/+yo/4V7/1FP8AyX/+yrs6KOVBdnGf8K9/6in/AJL/AP2VH/Cvf+op/wCS/wD9lXZ0UcqC7OM/4V7/ANRT/wAl/wD7Kj/hXv8A1FP/ACX/APsq7OijlQXZxn/Cvf8AqKf+S/8A9lRXZ0UcqC7CiiiqEFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAf/Z',
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAKAAWgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDh6KKK2GFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUVQ/tT/AKY/+Pf/AFqP7U/6Y/8Aj3/1qnmQF+iqH9qf9Mf/AB7/AOtR/an/AEx/8e/+tRzIC/RVD+1P+mP/AI9/9aj+1P8Apj/49/8AWo5kBfoqh/an/TH/AMe/+tR/an/TH/x7/wCtRzIC/RVD+1P+mP8A49/9aj+1P+mP/j3/ANajmQF+iqH9qf8ATH/x7/61H9qf9Mf/AB7/AOtRzIC/RVD+1P8Apj/49/8AWo/tT/pj/wCPf/Wo5kBfoqh/an/TH/x7/wCtR/an/TH/AMe/+tRzIC/RVD+1P+mP/j3/ANaj+1P+mP8A49/9ajmQF+iqH9qf9Mf/AB7/AOtR/an/AEx/8e/+tRzIC/RVD+1P+mP/AI9/9aj+1P8Apj/49/8AWo5kBfoqh/an/TH/AMe/+tR/an/TH/x7/wCtRzIC/RVD+1P+mP8A49/9aj+1P+mP/j3/ANajmQF+iqH9qf8ATH/x7/61H9qf9Mf/AB7/AOtRzIC/RVD+1P8Apj/49/8AWo/tT/pj/wCPf/Wo5kBfoqh/an/TH/x7/wCtR/an/TH/AMe/+tRzIC/RVD+1P+mP/j3/ANaj+1P+mP8A49/9ajmQF+iqH9qf9Mf/AB7/AOtR/an/AEx/8e/+tRzIC/RVD+1P+mP/AI9/9aj+1P8Apj/49/8AWo5kBfoqh/an/TH/AMe/+tR/an/TH/x7/wCtRzIC/RVD+1P+mP8A49/9aj+1P+mP/j3/ANajmQF+iqH9qf8ATH/x7/61H9qf9Mf/AB7/AOtRzIC/RVD+1P8Apj/49/8AWoo5kBQooorMQUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFdNoem6Zdadp/wBrt8y3V5dIZQzbiI4Y3SMLuAJZmx2PPUcEAHM0V26aDpLXEpXTbpp0ihJsfIYsNzOGbyxNuUALH1c435xgjDrHS7K5sPISylvLaDUL0QrzJt/49gpYRsC3yhvuE+uCAaAOGorutAgS2lkt3E0Vna6nILw2ziSN4QFBWVuPkADbTg7stwDisXw7cT29/d2whW3S40y43rs5YC1kIOTkgNw3BweOwFAHP0V2OphT4WZYftEdmllbNGzkGCSU7PMCDHEgYuScngMMdK46gAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigC//AGX/ANNv/Hf/AK9H9l/9Nv8Ax3/69X6K05UMof2X/wBNv/Hf/r0f2X/02/8AHf8A69X6KOVAUP7L/wCm3/jv/wBej+y/+m3/AI7/APXq/RRyoCh/Zf8A02/8d/8Ar0f2X/02/wDHf/r1foo5UBQ/sv8A6bf+O/8A16P7L/6bf+O//Xq/RRyoCh/Zf/Tb/wAd/wDr0f2X/wBNv/Hf/r1foo5UBQ/sv/pt/wCO/wD16P7L/wCm3/jv/wBer9FHKgKH9l/9Nv8Ax3/69H9l/wDTb/x3/wCvV+ijlQFD+y/+m3/jv/16P7L/AOm3/jv/ANer9FHKgKH9l/8ATb/x3/69H9l/9Nv/AB3/AOvV+ijlQFD+y/8Apt/47/8AXo/sv/pt/wCO/wD16v0UcqAof2X/ANNv/Hf/AK9H9l/9Nv8Ax3/69X6KOVAUP7L/AOm3/jv/ANej+y/+m3/jv/16v0UcqAof2X/02/8AHf8A69H9l/8ATb/x3/69X6KOVAUP7L/6bf8Ajv8A9ej+y/8Apt/47/8AXq/RRyoCh/Zf/Tb/AMd/+vR/Zf8A02/8d/8Ar1foo5UBQ/sv/pt/47/9ej+y/wDpt/47/wDXq/RRyoCh/Zf/AE2/8d/+vR/Zf/Tb/wAd/wDr1foo5UBQ/sv/AKbf+O//AF6P7L/6bf8Ajv8A9er9FHKgKH9l/wDTb/x3/wCvR/Zf/Tb/AMd/+vV+ijlQFD+y/wDpt/47/wDXo/sv/pt/47/9er9FHKgKH9l/9Nv/AB3/AOvR/Zf/AE2/8d/+vV+ijlQFD+y/+m3/AI7/APXoq/RRyoAoooqgCiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP//Z',
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAGQAZADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDpqKKKkoKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAorwOinYVz3yivA6KLBc98orwOiiwXPfKK8DoosFz3yivA6KLBc98orwOiiwXPfKK8DoosFz3yivA6KLBc98orwOiiwXPfKK8DoosFz3yivA6KLBc98orwOiiwXPfKK8DoosFz3yivA6KLBc98orwOiiwXPfKK8DoosFz3yivA6KLBc98orwOiiwXPfKK8DoosFz3yivA6KLBc98orwOiiwXPfKK8DoosFz3yivA6KLBc98orwOiiwXPfKK8DoosFwoorTXS7SPT7e4vL9oJLmNpoo1g3goHKctkYYlWwMY4GSM0xGZRXW3vg2GXxFNZ6Zdt9m+0zwK0seDHIkgRUPJyCXiG7/azjjFVD4XtftkES6tG0MkVxI7oI5Gj8mMyH5UkYYIGBkg9eOOQDnaK6RfB5ligWLUYftU/kNHC7RglZSoTgOWzh1JBXGM8njOLf29lCUNletcq2Q2+Hy2Ug+mSCD25+oFAFWiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAq4mr30dgbFZgICCozGpYKTkqGxuAJ6gHHX1qnRQBoy+IdVma4ZrshrmZZ5SiKhaRejZAGDnk46kAnJFJLr2pTTLK06KyxyxgRwoigSKVf5QAMkEgnGenPArPooAvjXdSFtHbrc7Vj27WVFD4U5UFwNxAOMAnAwPQVFfand6kyNcuh2Z2rHEsajJyThQBk9z1qrRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRXtv9gaN/0CLH/wABk/wo/sDRv+gRY/8AgMn+FK47HiVFe2/2Bo3/AECLH/wGT/Cj+wNG/wCgRY/+Ayf4UXCx4lRXtv8AYGjf9Aix/wDAZP8ACj+wNG/6BFj/AOAyf4UXCx4lRXtv9gaN/wBAix/8Bk/wo/sDRv8AoEWP/gMn+FFwseJUV7b/AGBo3/QIsf8AwGT/AAo/sDRv+gRY/wDgMn+FFwseJUV7b/YGjf8AQIsf/AZP8KP7A0b/AKBFj/4DJ/hRcLHiVFe2/wBgaN/0CLH/AMBk/wAKP7A0b/oEWP8A4DJ/hRcLHiVFe2/2Bo3/AECLH/wGT/Cj+wNG/wCgRY/+Ayf4UXCx4lRXtv8AYGjf9Aix/wDAZP8ACj+wNG/6BFj/AOAyf4UXCx4lRXtv9gaN/wBAix/8Bk/wo/sDRv8AoEWP/gMn+FFwseJUV7b/AGBo3/QIsf8AwGT/AAo/sDRv+gRY/wDgMn+FFwseJUV7b/YGjf8AQIsf/AZP8KP7A0b/AKBFj/4DJ/hRcLHiVFe2/wBgaN/0CLH/AMBk/wAKP7A0b/oEWP8A4DJ/hRcLHiVFe2/2Bo3/AECLH/wGT/Cj+wNG/wCgRY/+Ayf4UXCx4lRXtv8AYGjf9Aix/wDAZP8ACj+wNG/6BFj/AOAyf4UXCx4lRXtv9gaN/wBAix/8Bk/wo/sDRv8AoEWP/gMn+FFwseJUV7b/AGBo3/QIsf8AwGT/AAo/sDRv+gRY/wDgMn+FFwseJUV7b/YGjf8AQIsf/AZP8KP7A0b/AKBFj/4DJ/hRcLHiVFe2/wBgaN/0CLH/AMBk/wAKP7A0b/oEWP8A4DJ/hRcLHiVFe2/2Bo3/AECLH/wGT/Cj+wNG/wCgRY/+Ayf4UXCx4lRXtv8AYGjf9Aix/wDAZP8ACj+wNG/6BFj/AOAyf4UXCx4lRXtv9gaN/wBAix/8Bk/wo/sDRv8AoEWP/gMn+FFwseJUV7b/AGBo3/QIsf8AwGT/AAo/sDRv+gRY/wDgMn+FFwseJUV7b/YGjf8AQIsf/AZP8KP7A0b/AKBFj/4DJ/hRcLHiVFe2/wBgaN/0CLH/AMBk/wAKP7A0b/oEWP8A4DJ/hRcLF+iiikMKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP//Z',
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAHCAWgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwB9FFFYmIUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQBU/tbTf+gha/wDf5f8AGj+1tN/6CFr/AN/l/wAa8xorTlL5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xo/tbTf+gha/8Af5f8a8xoo5Q5D07+1tN/6CFr/wB/l/xorzGijlDkCiitnQ9Eh1GC6uLuV4o47ecwBMZlljiaTHP8IC8/VR3zVFmNRW9/YcK6GLtIpLuVhK3mRXSIoVDjcI2Xew4JJ4wOuKwaACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACtLTPEOq6QGS0vZ0iMcieV5rBBvQqWwCORnIPqBWbRQBpR628MDxw2NpE7LJGsyq2+NHyGUfNgjBIywJwetZtFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQB6zRRRWJiFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFAH//Z'
  ];

  const answers = {
  /*
   * Zkušební kabina. Vrstvy jsou tu jako jednobarevné čtverečky — na
   * náhledu okna jde o to, jestli se dílna vykreslí a jestli je poznat,
   * co je hotové a co nesedí, ne jak vypadá sako.
   */
  'zk:prehled': (function () {
    var postavy = [];
    /* Tři postavy: dospělý, dítě, kojenec. Vlasy a vousy jsou jejich
       součástí, ne vrstva na prodej. */
    var kombinace = [['dospely', 'bezny'], ['dite', 'bezny'], ['kojenec', 'bezny']];
    for (var i = 0; i < kombinace.length; i++) {
      postavy.push({
        id: kombinace[i][0] + '-' + kombinace[i][1],
        vek: kombinace[i][0], telo: kombinace[i][1],
        nazev: kombinace[i].join('-'),
        hotovo: i < 3,
        vrstev: i === 0 ? 14 : i < 2 ? 11 : 0,
        chystanych: 15,
        zakladnich: 11,
        nesedi: i === 0 ? 1 : 0,
        upozorneni: 0,
        schvalenych: i === 0 ? 3 : 0
      });
    }
    return {
      postavy: postavy,
      maKlic: true,
      model: 'gpt-image-2.5-sunburst',
      kvalita: 'high',
      modely: [
        { id: 'gpt-image-2.5-sunburst', nazev: 'gpt-image-2.5 Sunburst', popis: 'Nejpřesnější v úpravách.', verny: 'vzdy', cena: 0.05, volneRozmery: true },
        { id: 'gpt-image-2.5-flare', nazev: 'gpt-image-2.5 Flare', popis: 'Rychlejší, na kreslení od nuly.', verny: 'vzdy', cena: 0.05, volneRozmery: true }
      ],
      utrata: { mesic: '2026-10', usd: 6.84, kusu: 36, strop: 40 },
      produkty: { zarazenych: 412, sBarvou: 388, schvalenych: 120 },
      ukazkove: true,
      /* Skutečná podoba hlášky — dlouhá, anglická uprostřed a s radou na konci */
      posledniChyba: {
        kdy: '2026-11-23T08:14:00.000Z',
        model: 'gpt-image-2.5-sunburst',
        text: 'Obrázek se nepodařilo nakreslit: 403 Your organization must be verified to use the model '
          + '`gpt-image-2.5-sunburst`. Please go to: https://platform.openai.com/settings/organization/general '
          + 'and click on Verify Organization. — OpenAI chce u obrázkových modelů ověřenou organizaci. '
          + 'Ověř ji na platform.openai.com → Settings → Organization → General → Verify Organization '
          + '(po ověření to začne fungovat do pár minut).'
      },
      bezPruhlednosti: false
    };
  })(),
  'zk:vrstvy': (function () {
    var ctverec = 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';
    var kusy = [
      ['postava', 'zaklad', 'Postava', 'Základ', 'schvaleno', ''],
      ['kalhoty', 'oblekove', 'Kalhoty', 'Oblekové', 'hotovo', ''],
      ['kosile', 'klasicka', 'Košile', 'Klasický límec', 'hotovo', ''],
      ['kravata', 'kravata', 'Kravata nebo motýlek', 'Kravata', 'hotovo', ''],
      ['kravata', 'motylek', 'Kravata nebo motýlek', 'Motýlek', 'ceka', ''],
      ['sako', 'jednoradove', 'Sako', 'Jednořadové', 'nesedi',
        'Vrstva zabírá 92 % postavy, víc než 86 %. Model nejspíš překreslil i to, co měl nechat.'],
      /* Dvě vrstvy nad rámec potřebného — druhá podoba saka a vousy.
         Bez nich by v okně nebylo vidět, že levnější běh vynechává
         právě tyhle, a dvojí tlačítko by se nedalo posoudit. */
      ['sako', 'dvouradove', 'Sako', 'Dvouřadové', 'ceka', ''],
      ['kapesnicek', 'spicka', 'Kapesníček', 'Do špičky', 'ceka', '']
    ];
    return kusy.map(function (one) {
      return {
        postava: 'dospely-bezny', typ: one[0], varianta: one[1],
        soubor: one[4] === 'ceka' ? '' : '/tmp/' + one[0] + '.png', url: '',
        sirka: 1024, vyska: 1536, podil: 0.3, okraje: { x: 0, y: 0, w: 10, h: 10 },
        stav: one[4], potiz: one[5],
        zadani: 'Dress the person in a plain single-breasted suit jacket…',
        kdy: '2026-10-09T09:00:00.000Z',
        nazev: one[2], variantaNazev: one[3], barvitelna: one[0] !== 'postava',
        nahled: one[4] === 'ceka' ? '' : ctverec,
        /* Kravata: návrh od AI, který neprošel; kapesníček už realistický */
        realisticka: one[0] === 'kapesnicek' ? true : undefined,
        navrhAi: one[0] === 'kravata' && one[1] === 'kravata'
          ? { nahled: ctverec, potiz: 'Tvar od AI pokrývá jen 62 % šablony.', kdy: '2026-11-25T09:00:00.000Z' } : undefined
      };
    }).map(function (one) {
      return one.typ === 'kapesnicek' ? Object.assign(one, { stav: 'hotovo', soubor: '/tmp/kapesnicek.png', nahled: ctverec }) : one;
    });
  })(),
  /* Příprava a schválení: jeden připravený ke schválení, jeden schválený, jeden bez přípravy */
  'zk:fronta': [
    { kod: 'KRA1', nazev: 'Barevná pánská bavlněná kravata s květy', obrazek: '', typ: 'kravata', varianta: 'kravata',
      schvaleno: false, kontrola: '', kresba: 'hotovo', potiz: '', kresliSe: '', skladem: true, vykresleno: true, sada: false,
      kontrolaAi: { sedi: true, skore: 8, problemy: [] } },
    { kod: 'MOT1', nazev: 'Motýlek kostkovaný', obrazek: '', typ: 'kravata', varianta: 'motylek',
      schvaleno: true, kontrola: '', kresba: 'schvaleno', potiz: '', kresliSe: '', skladem: true, vykresleno: true, sada: false },
    { kod: 'KS1', nazev: 'Kšandy béžové', obrazek: '', typ: 'ksandy', varianta: 'siroke',
      schvaleno: false, kontrola: '', kresba: 'zadne', potiz: '', kresliSe: new Date(Date.now() - 42000).toISOString(), skladem: true, vykresleno: false, sada: false },
    { kod: 'KAP1', nazev: 'Kapesníček bílý s lemem', obrazek: '', typ: 'kapesnicek', varianta: 'spicka',
      schvaleno: false, kontrola: '', kresba: 'nesedi', potiz: 'Barvy se odchylují od fotky výrobku (shoda 21 %).', kresliSe: '', skladem: true, vykresleno: true, sada: false,
      kontrolaAi: { sedi: false, skore: 3, problemy: [{ kus: 'kapesnicek', co: 'lem je třikrát širší než na fotce' }] } }
  ],
  'zk:produkt-detail': { kod: 'KRA1', typ: 'kravata', varianta: 'kravata', hex: '#fcfdf7',
    vzorek: 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==',
    rucne: false, velikosti: false, schvaleno: false, nazev: 'Barevná pánská bavlněná kravata s květy', obrazek: '', cena: '599 Kč',
    vKabine: true, kontrola: '', meritko: 1, casti: [], fotky: ['', '', ''],
    vlastniFotky: [{ id: '1.png', obraz: 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==' }],
    ai: { kdy: '2026-11-25T17:00:00.000Z', model: 'claude', verze: 2, poznamky: [],
      fotky: [{ url: '', druh: 'cely' }, { url: '', druh: 'detail' }, { url: '', druh: 'na_modelu' }],
      kusy: [{ druh: 'kravata', popis: 'bílá kravata s barevnými květy', typ: 'kravata', cast: -1, jistota: 0.9, zdroj: 'fotka',
        vyrez: '', foto: 1, mira: { cm: 7, bodu: 312, zMereni: true, motivu: 3.5, co: 'šířka kravaty' },
        kontrolaMeritka: 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==' }] } },
  'zk:nahled-produktu': { obraz: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="#f2f2ee"/><path d="M140 40h20l12 300-22 30-22-30z" fill="#c43a8a"/></svg>'),
    postava: 'dospely-bezny', vykresleno: false },
  'zk:jen-schvalene': false,
  'zk:k-priprave': 1,
  'zk:soubezne': 4,
  'zk:schval-produkt': null,
  'zk:poznamka': 'jeden vodorovný pruh ve třetině délky',
  'zk:zpusob': '',
  'zk:realisticke-odhad': { kusu: 13, usd: 2.6 },
  'zk:realisticka': { ok: true, potiz: '', nahled: 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==' },
  'zk:realisticke-vse': { hotovo: 12, navrhu: 1, chyb: 0, posledniChyba: '' },
  'zk:kroky': [
    { poradi: 0, typ: 'postava', nahled: 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==' },
    { poradi: 4, typ: 'kalhoty', nahled: 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==' },
    { poradi: 5, typ: 'kosile', nahled: 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==' }
  ],
  'zk:nahled': { url: '/kabina.html', velikost: { seznamKb: 86.4, postav: 3, vrstev: 54, produktu: 180 },
    chybi: [{ postava: 'dospely-bezny', vek: 'dospely', telo: 'bezny', typ: 'sako', stav: 'nesedi',
      potiz: 'Postava se nakreslila znovu a tenhle kus je dokreslený na tu předchozí — dokresli ho znovu.' }] },
  'zk:prodej': {
    nastaveni: {
      stupne: [{ od: { cz: 1500, sk: 60, en: 60 }, kusu: 0, sleva: { cz: 'slevu 10 %', sk: 'zľavu 10 %', en: '10% off' }, kod: { cz: 'KABINA10', sk: 'KABINA10SK', en: 'LOOK10' } }],
      ukazatSlevu: 'blizko', blizko: 30,
      doprava: { cz: 1500, sk: 60, en: 60 },
      email: {
        zapnuto: true, odesilatel: 'Quentino <kabina@quentino.cz>', odpovedet: 'info@quentino.cz',
        souhlas: { cz: 'Souhlasím se zasíláním e-mailů', sk: 'Súhlasím so zasielaním e-mailov', en: 'I agree to receive emails' },
        podminky: { cz: 'https://www.quentino.cz/podminky', sk: '', en: '' },
        podminkyText: { cz: 'podmínky', sk: 'podmienky', en: 'terms' },
        souhlasPovinny: true,
        souhlasChyba: { cz: 'Pro zaslání vzhledu potřebujeme váš souhlas.', sk: '', en: '' },
        pobidka: { cz: '', sk: '', en: '' },
        uvod: { predmet: { cz: 'Váš vzhled ze zkušební kabiny', sk: 'Váš vzhľad', en: 'Your look' }, text: { cz: 'Tady je vzhled…', sk: 'Tu je…', en: 'Here…' } },
        kroky: [
          { zapnuto: true, poHodinach: 24, predmet: { cz: 'Váš vzhled na vás pořád čeká', sk: '', en: '' }, text: { cz: 'Uložili jste si vzhled…', sk: '', en: '' },
            kupon: { kod: { cz: '', sk: '', en: '' }, zasoba: { cz: '', sk: '', en: '' }, sleva: { cz: '', sk: '', en: '' } } },
          { zapnuto: false, poHodinach: 72, predmet: { cz: '{sleva} na váš vzhled', sk: '', en: '' }, text: { cz: 'Máte {sleva}.', sk: '', en: '' },
            kupon: { kod: { cz: 'VZHLED10', sk: 'VZHLAD10', en: '' }, zasoba: { cz: '', sk: '', en: '' }, sleva: { cz: 'slevu 10 %', sk: '', en: '' } } }
        ],
        zaHodinu: 60, od: 8, do: 20
      }
    },
    maResend: true,
    supabase: { url: 'https://xyz.supabase.co', anon: true, tajny: true },
    sql: 'create table if not exists public.quentino_kabina_zajemci (…);',
    beh: { kdy: '2026-12-05T15:40:00.000Z', chyba: null, odeslano: 14 },
    souhrn: { vzhledu: 14, souhlas: 9, pripominek: 11, nakoupilo: 4, trzba: { 'Kč': 5280 }, odhlaseno: 1 },
    zajemci: [
      { id: 'a', vytvoreno: '2026-12-05T14:02:00.000Z', email: 'jan@example.cz', souhlas: true, jazyk: 'cz', kusu: 2, suma: 1180, mena: 'Kč',
        krok: 2, chyba: '', odhlaseno: false, nakoupeno: '2600123', nakupSuma: 1180, kupon: '', obrazek: '' },
      { id: 'b', vytvoreno: '2026-12-05T13:10:00.000Z', email: 'eva@example.sk', souhlas: false, jazyk: 'sk', kusu: 1, suma: 39, mena: '€',
        krok: 1, chyba: '', odhlaseno: false, nakoupeno: '', nakupSuma: 0, kupon: '', obrazek: '' }
    ]
  },
  'zk:nastaveni': {
    maKlic: true, model: 'gpt-image-2.5-sunburst', kvalita: 'high', maska: true, strop: 40,
    kontakt: { text: 'Nevíte si rady? Rádi poradíme osobně.', telefon: '+420 607 043 067', mail: 'info@quentino.cz' },
    kategorie: { kapesnicek: { cz: '/kapesnicky', sk: '', en: '' } },
    ksandyDil: 0.62,
    vyber: {},
    vystaveno: {
      kod: '<script>/* zavaděč zkušební kabiny */</script>',
      skript: 'https://ulozi.ste/kabina/kabina.js',
      kdy: '2026-10-20T09:12:00.000Z'
    }
  },
  'zk:produkty': [
    /* Sada čeká na kontrolu — v okně jde první, s nahráním látky pro každý kus */
    { kod: 'SADA1', typ: 'ksandy', varianta: 'siroke', hex: '#1b1b1d', vzorek: '', rucne: false, velikosti: false,
      schvaleno: false, nazev: 'Sada kšandy a motýlek vínová', obrazek: '', cena: '1 190 Kč', vKabine: false,
      kontrola: 'AI na fotce: černé kšandy + vínový motýlek. Zkontroluj látky a potvrď.', meritko: 1,
      casti: [{ typ: 'kravata', varianta: 'motylek', hex: '#7a1f2b', vzorek: '' }],
      ai: { kdy: '2026-11-23T18:00:00.000Z', model: 'claude-sonnet-5', poznamky: ['Na model nepatří: krabička.'], kusy: [
        { druh: 'ksandy', popis: 'černé kšandy', typ: 'ksandy', cast: -1, jistota: 0.92, zdroj: 'fotka', vyrez: '' },
        { druh: 'motylek', popis: 'vínový motýlek s puntíkem', typ: 'kravata', cast: 0, jistota: 0.88, zdroj: 'ai', vyrez: '' },
        { druh: 'jine', popis: 'krabička', typ: '', cast: null, jistota: 0.8, zdroj: 'barva', vyrez: '' }
      ] } },
    { kod: 'MOT1', typ: 'kravata', varianta: 'motylek', hex: '#2d4a7c', vzorek: '', rucne: false, velikosti: false,
      schvaleno: true, nazev: 'Motýlek kostkovaný', obrazek: '', cena: '490 Kč', vKabine: true, kontrola: '', meritko: 1, casti: [], ai: null },
    { kod: 'KRA1', typ: 'kravata', varianta: 'kravata', hex: '#5b1d26', vzorek: '', rucne: true, velikosti: false,
      schvaleno: false, nazev: 'Kravata burgundská', obrazek: '', cena: '690 Kč', vKabine: true, kontrola: '', meritko: 1, casti: [], ai: null },
    { kod: 'DAREK', typ: '', varianta: '', hex: '', vzorek: '', rucne: false, velikosti: false,
      schvaleno: false, nazev: 'Dárkový poukaz', obrazek: '', cena: '1 000 Kč', vKabine: false, kontrola: '', meritko: 1, casti: [], ai: null }
  ],
  'zk:latka': { hex: '#7a1f2b', vzorek: '' },
  'zk:vykresleni': [
    { kod: 'KRA1', cast: -1, postava: 'dospely-bezny', typ: 'kravata', varianta: 'kravata', stav: 'hotovo', potiz: '',
      kdy: '2026-11-24T16:00:00.000Z', nahled: '', nazev: 'Kravata burgundská' },
    { kod: 'MOT1', cast: -1, postava: 'dospely-bezny', typ: 'kravata', varianta: 'motylek', stav: 'nesedi',
      potiz: 'Barvy nebo vzor se odchylují od látky výrobku (shoda 41 %).', kdy: '2026-11-24T16:01:00.000Z',
      nahled: 'data:image/gif;base64,R0lGODlhAQABAIAAAMLCwgAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==', nazev: 'Motýlek kostkovaný' }
  ],
  'zk:vykresleni-odhad': { kusu: 12, usd: 0.36, zdarma: 6 },
  'zk:vykresli': { hotovo: 1, nesedi: 0, chyb: 0, posledniChyba: '' },
  'zk:vzhledy': [],
  /* Body pro šablony: náhled postavy jako jednoduchá kresba, ať je na čem body ukázat */
  'zk:kotvy': (function () {
    var svg = function (sako) {
      return 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 768"><rect width="512" height="768" fill="#fafafa"/>'
        + '<ellipse cx="256" cy="70" rx="34" ry="46" fill="#e2b89a"/>'
        + '<rect x="176" y="115" width="160" height="200" fill="#f2f2ee"/>'
        + '<rect x="180" y="310" width="152" height="400" fill="#2f3540"/>'
        + (sako ? '<path d="M170 115h70l16 160 16-160h70v290H170z" fill="#232a3a"/>' : '') + '</svg>');
    };
    /* Doplňky zvlášť (živý náhled): kravata, motýlek a kapesníček jako malé obrázky ve svém obdélníku */
    var kus = function (w, h, telo) {
      return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '">' + telo + '</svg>');
    };
    return {
      pozadiBez: svg(false), pozadiSe: svg(true), sirka: 512, vyska: 768,
      vrstvy: [
        { obr: 0, co: 'kravata', src: kus(30, 200, '<path d="M8 0h14l-4 18 10 160-14 14-14-14 10-160z" fill="#7a1f2b"/>'), l: 240 / 512, t: 118 / 768, w: 30 / 512, h: 200 / 768 },
        { obr: 1, co: 'motylek', src: kus(60, 30, '<path d="M0 0l30 12L60 0v30L30 18 0 30z" fill="#7a1f2b"/>'), l: 226 / 512, t: 112 / 768, w: 60 / 512, h: 30 / 768 },
        { obr: 1, co: 'kapesnicek', src: kus(40, 26, '<path d="M0 26L24 0l16 26z" fill="#efe7d8"/>'), l: 280 / 512, t: 156 / 768, w: 40 / 512, h: 26 / 768 }
      ],
      orezKapesnicku: null, orezNavrh: [0.57, 0.17, 0.555, 0.25],
      vyrobky: [{ kod: 'KAPK1', nazev: 'Kapesníček na kartonku', druh: 'Kapesníčky' }],
      limec: [0.5, 0.152], pas: 0.404, kapsa: [0.585, 0.235], ramena: 0.085, ramenoY: 0.154, spony: 0.075, rucne: false,
      vyrez: { x: 0, y: 0, w: 1, h: 1 }, rucneBody: { pas: 0.404 }
    };
  })(),
  'zk:kotvy-vyrobek': [],
  'zk:orez-kapesnicku': [0.57, 0.17, 0.555, 0.25],
  'zk:zkouska': { ok: true, model: 'gpt-image-2.5-sunburst', pruhledne: false, bez: ['background'], sekund: 14, chyba: '' },
  'events:list': [
    { id: 1, kind: 'dovolena', title: 'Dovolená — zavřeno', from: '2026-08-04', to: '2026-08-10',
      note: 'balíky se neodesílaly', days: 7, future: false, orders: 3, revenue: 4200, currency: 'CZK',
      perDay: 0.4, basePerDay: 3.8, deltaPct: -89, moneyDiff: -58400, posts: 1, likes: 42, comments: 0 },
    { id: 2, kind: 'akce', title: 'Sleva 20 % na kšandy', from: '2026-09-05', to: '2026-09-08',
      note: 'newsletter + IG', source: 'webtext', days: 4, future: false, orders: 31, revenue: 41800, currency: 'CZK',
      perDay: 7.8, basePerDay: 3.6, deltaPct: 117, moneyDiff: 22600, posts: 3, likes: 214, comments: 7 },
    { id: 3, kind: 'inventura', title: 'Inventura skladu', from: '2026-10-02', to: '2026-10-02',
      note: '', days: 1, future: true, orders: 0, revenue: 0, currency: 'CZK',
      perDay: 0, basePerDay: null, deltaPct: null, moneyDiff: null, posts: 0, likes: 0, comments: 0 }
  ],
    'settings:get': settings,
    'accounts:list': accounts,
    'folders:list': folders,
    'messages:list': messages,
    'messages:get': full,
    'messages:thread': [messages[0]],
    'stats:categories': { orders: { cnt: 4, unseen: 1 }, people: { cnt: 5, unseen: 2 }, companies: { cnt: 3, unseen: 0 } },
    'persons:list': [
      { id: 1, name: 'Petra', positions: { cz: 'Zakladatelka', sk: 'Zakladateľka', en: 'Founder' }, displayNames: { cz: 'Petra z Quentino', sk: '', en: '' }, photoPath: '/osoby/petra.jpg' },
      { id: 2, name: 'David', positions: { cz: 'Zakladatel', sk: '', en: '' }, displayNames: { cz: '', sk: '', en: '' }, photoPath: null }
    ],
    'knowledge:list': [],
    'outbox:list': [],
    'quota:get': { used: 2000000000, limit: 10000000000 },
    'orderlinks:pending': 0,
    'orderlinks:refresh': { orders: 0, links: 0 },
    'orders:badge': {
      orderNumber: '20260819', total: '2\u00a0480 Kč', status: 'Odeslána', tone: 'sent',
      carrierName: 'Zásilkovna', shipmentStage: 'na cestě',
      // Na telefonu se místo čísla a částky ukáže doprava a platba
      shipmentShort: 'Zásilkovna', paymentShort: 'Dobírka'
    },
    /*
     * Přehled dne. Čísla vypadají jako z běžného týdne — víkendový propad
     * i storno tam jsou schválně, protože právě na nich je vidět, jestli
     * graf a dlaždice říkají to, co mají.
     */
    'digest:get': (function () {
      var days = [];
      for (var back = 29; back >= 0; back--) {
        var d = new Date(Date.now() - back * 86400e3);
        var key = d.toISOString().slice(0, 10);
        var weekend = [0, 6].indexOf(d.getDay()) >= 0;
        var orders = weekend ? 2 + (back % 3) : 6 + ((back * 7) % 9);
        days.push({ day: key, orders: orders, revenue: orders * 1650 });
      }
      var slice = function (list, split) {
        return list.map(function (one) {
          var row = { key: one[0], label: one[0], orders: one[1], revenue: one[1] * 1700 };
          // Rozpad po najetí myší: u dopravce podle platby
          if (split) {
            row.split = [
              { label: 'Karta', orders: Math.round(one[1] * 0.6) },
              { label: 'Dobírka', orders: Math.round(one[1] * 0.3) },
              { label: 'Převod', orders: one[1] - Math.round(one[1] * 0.6) - Math.round(one[1] * 0.3) }
            ].filter(function (part) { return part.orders > 0; });
          }
          return row;
        });
      };
      return {
        facts: {
          currency: 'CZK',
          today: { orders: 9, cancelled: 1, unpaid: 2, items: 14,
            revenue: [{ currency: 'CZK', amount: 14820 }, { currency: 'EUR', amount: 214 }] },
          yesterday: { orders: 7, cancelled: 0, unpaid: 1, items: 10,
            revenue: [{ currency: 'CZK', amount: 11430 }] },
          // Hlavní okno: klouzavých třicet dní proti předchozím třiceti
          window: { orders: 113, cancelled: 4, unpaid: 11, items: 172,
            revenue: [{ currency: 'CZK', amount: 194600 }, { currency: 'EUR', amount: 2140 }] },
          prevWindow: { orders: 96, cancelled: 6, unpaid: 9, items: 141,
            revenue: [{ currency: 'CZK', amount: 168300 }] },
          month: { orders: 96, cancelled: 4, unpaid: 11, items: 148,
            revenue: [{ currency: 'CZK', amount: 162400 }, { currency: 'EUR', amount: 1980 }] },
          prevMonth: { orders: 81, cancelled: 6, unpaid: 9, items: 121,
            revenue: [{ currency: 'CZK', amount: 141200 }] },
          monthLabel: 'září 2026',
          days: days,
          countries: slice([['CZ', 71], ['SK', 18], ['DE', 5], ['PL', 2]]),
          shipments: slice([['Zásilkovna', 44], ['PPL', 26], ['Balíkovna', 14], ['Osobně', 7], ['Hermes', 5]], true),
          payments: slice([['Karta', 58], ['Dobírka', 27], ['Převod', 11]]),
          products: [
            { code: 'QP-118', title: 'Kožený pásek Quentino — hnědý', qty: 34, orders: 31, revenue: 43860,
              revenueAll: [{ currency: 'CZK', amount: 43860 }, { currency: 'EUR', amount: 214 }],
              estimated: false, priceSource: 'feed', image: null, prevQty: 24, unit: 1290,
              countries: [{ key: 'CZ', label: 'CZ', qty: 22 }, { key: 'SK', label: 'SK', qty: 8 },
                { key: 'DE', label: 'DE', qty: 4 }],
              note: 'Nejvíc jde do CZ — 65 % kusů; proti předchozímu období +42 % (bylo 24 ks); '
                + 'průměrně 1 290 Kč za kus.',
              variants: [{ label: '110 cm', qty: 20 }, { label: '120 cm', qty: 14 }] },
            { code: 'QM-042', title: 'Manžetové knoflíčky Onyx', qty: 21, orders: 19, revenue: 12495,
              revenueAll: [{ currency: 'CZK', amount: 12495 }], estimated: false, priceSource: 'feed',
              image: null, prevQty: 20, unit: 595, countries: [{ key: 'CZ', label: 'CZ', qty: 21 }],
              note: 'Prodává se jen do CZ (21 z 21 ks); drží se na svém (předtím 20 ks); průměrně 595 Kč za kus.',
              variants: [] },
            { code: 'QK-007', title: 'Kšandy tmavě modré', qty: 12, orders: 12, revenue: 10680,
              revenueAll: [{ currency: 'CZK', amount: 10680 }], estimated: true, priceSource: 'ceník',
              image: null, prevQty: 4, unit: 890,
              countries: [{ key: 'CZ', label: 'CZ', qty: 9 }, { key: 'SK', label: 'SK', qty: 3 }],
              note: 'Nejvíc jde do CZ — 75 % kusů; proti předchozímu období +200 % (byly 4 ks).',
              variants: [{ label: '110 cm', qty: 7 }, { label: '120 cm', qty: 5 }] },
            /*
             * Kapesníček prodaný jen do zahraničí. V korunách má nulu —
             * a dřív se z ní v postřezích stalo „prodává se zadarmo".
             */
            { code: 'QH-009', title: 'Bílý pánský kapesníček s vínovým lemem', qty: 7, orders: 7,
              revenue: 0, revenueAll: [{ currency: 'EUR', amount: 98 }], estimated: false,
              priceSource: 'jiná měna', image: null, prevQty: 5, unit: 0,
              countries: [{ key: 'DE', label: 'DE', qty: 5 }, { key: 'AT', label: 'AT', qty: 2 }],
              note: 'Prodává se jen do DE (5 ze 7 ks); proti předchozímu období +40 % (bylo 5 ks).',
              variants: [] },
            { code: 'QW-311', title: 'Peněženka Slim', qty: 9, orders: 9, revenue: 11610,
              revenueAll: [{ currency: 'CZK', amount: 11610 }], estimated: false, priceSource: 'feed',
              image: null, prevQty: 11, unit: 1290, countries: [{ key: 'CZ', label: 'CZ', qty: 9 }],
              note: 'Prodává se jen do CZ (9 z 9 ks); proti předchozímu období −18 % (bylo 11 ks).',
              variants: [] }
          ],
          sizes: [
            {
              category: 'Kšandy', qty: 46,
              sizes: [
                { label: '110 cm', qty: 26, products: 7 },
                { label: '120 cm', qty: 14, products: 6 },
                { label: '100 cm', qty: 6, products: 3 }
              ]
            },
            {
              category: 'Pásky', qty: 21,
              sizes: [
                { label: '95 cm', qty: 12, products: 4 },
                { label: '105 cm', qty: 9, products: 4 }
              ]
            }
          ],
          returning: 23,
          average: 1765,
          monthDays: 3,
          purchases: 108,
          duplicates: 5,
          statuses: [
            { key: 'Vyřízena', label: 'Vyřízena', orders: 74, revenue: 128000 },
            { key: 'Přijata', label: 'Přijata', orders: 28, revenue: 51000 },
            { key: 'Čeká na platbu', label: 'Čeká na platbu', orders: 7, revenue: 11400 },
            { key: 'Stornována', label: 'Stornována', orders: 4, revenue: 0 }
          ],
          history: {
            coverage: 13,
            lastYear: { orders: 88, revenue: 141000 },
            rank: { better: 9, of: 12 },
            months: (function () {
              var out = [];
              for (var back = 12; back >= 0; back--) {
                var d = new Date(Date.now() - back * 30 * 86400e3);
                var month = d.toISOString().slice(0, 7);
                // Prosinec bývá silný — na tom je vidět, že sezóna není výmysl
                var vanoce = d.getMonth() === 11;
                var orders = vanoce ? 210 : 70 + ((back * 13) % 40);
                out.push({ month: month, orders: orders, cancelled: 3, revenue: orders * 1700,
                  currency: 'CZK', items: orders + 30, customers: orders - 8, complete: back > 0 });
              }
              return out;
            })(),
            /*
             * Sezóna i s tím, co se v ní prodávalo a které příspěvky tehdy
             * fungovaly — samotné „prosinec bývá silný" se nedá použít.
             */
            season: {
              month: '2026-12', label: 'prosinec', name: 'vánoční sezóna', index: 1.9,
              startBy: '2026-11-10', inDays: 86,
              text: 'Vánoční sezóna se blíží — začíná zhruba za 3 měsíce; prosinec bývá o 90 % silnější '
                + 'než průměrný měsíc — propagaci zahájit do 10. 11. Nejvíc se v ní prodávalo: '
                + 'Kožený pásek Quentino, Kšandy tmavě modré, Manžetové knoflíčky Onyx.',
              basis: 'průměrně 6,8 objednávky na den proti celoročním 3,6, z 13 měsíců historie',
              products: [
                { code: 'QP-118', title: 'Kožený pásek Quentino — hnědý', qty: 96, image: null },
                { code: 'QK-007', title: 'Kšandy tmavě modré', qty: 74, image: null },
                { code: 'QM-042', title: 'Manžetové knoflíčky Onyx', qty: 51, image: null }
              ],
              posts: [
                { at: '2025-12-04T18:20:00Z', caption: 'Dárek, který sedne — pásek v dárkové krabičce',
                  likes: 412, comments: 26, permalink: 'https://instagram.com/p/x1',
                  markets: 3, marketLabels: ['CZ', 'SK', 'EN'], channels: 'IG + FB' },
                { at: '2025-11-22T17:05:00Z', caption: 'Kšandy pod sako — tip na Vánoce',
                  likes: 388, comments: 19, permalink: 'https://instagram.com/p/x2',
                  markets: 2, marketLabels: ['CZ', 'SK'], channels: 'IG' }
              ]
            },
            /*
             * Tři období vedle sebe. Jedno z nich schválně slabé: karty
             * jsou tři vždycky a musí být na první pohled poznat, které
             * z nich je sezóna a které jen „co přijde".
             */
            seasons: [
              {
                month: '2026-12', label: 'prosinec', name: 'vánoční sezóna', index: 1.9, strong: true,
                startBy: '2026-11-10', inDays: 86,
                text: 'Vánoční sezóna se blíží — začíná zhruba za 3 měsíce.',
                basis: 'průměrně 6,8 objednávky na den proti celoročním 3,6, z 19 měsíců historie',
                products: [
                  { code: 'QP-118', title: 'Kožený pásek Quentino — hnědý', qty: 96, image: null },
                  { code: 'QK-007', title: 'Kšandy tmavě modré', qty: 74, image: null },
                  { code: 'QM-042', title: 'Manžetové knoflíčky Onyx', qty: 51, image: null }
                ],
                posts: [
                  { at: '2025-12-04T18:20:00Z', caption: 'Dárek, který sedne — pásek v dárkové krabičce',
                    likes: 412, comments: 26, permalink: 'https://instagram.com/p/x1',
                    markets: 3, marketLabels: ['CZ', 'SK', 'EN'], channels: 'IG + FB', boosted: false }
                ]
              },
              {
                month: '2027-01', label: 'leden', name: 'povánoční výprodej', index: 2.1, strong: true,
                startBy: '2026-12-11', inDays: 117,
                text: 'Povánoční výprodej se blíží — začíná zhruba za 4 měsíce.',
                basis: 'průměrně 7,5 objednávky na den proti celoročním 3,6, z 19 měsíců historie',
                products: [
                  { code: 'QW-311', title: 'Peněženka Slim', qty: 61, image: null },
                  { code: 'QM-042', title: 'Manžetové knoflíčky Onyx', qty: 44, image: null }
                ],
                posts: []
              },
              {
                month: '2027-05', label: 'květen', name: 'svatební sezóna', index: 0.9, strong: false,
                startBy: '2027-04-10', inDays: 237,
                text: 'Svatební sezóna se blíží — začíná zhruba za 8 měsíce; květen je na úrovni '
                  + 'průměrného měsíce.',
                basis: 'průměrně 3,2 objednávky na den proti celoročním 3,6, z 19 měsíců historie',
                products: [
                  { code: 'QT-220', title: 'Motýlek Bordó', qty: 38, image: null }
                ],
                posts: []
              }
            ]
          },
          social: {
            posts: 6, likes: 742, comments: 38,
            bestEver: [
              { at: '2025-12-04T18:20:00Z', caption: 'Dárek, který sedne — pásek v dárkové krabičce',
                likes: 412, comments: 26, permalink: 'https://instagram.com/p/x1',
                markets: 3, marketLabels: ['CZ', 'SK', 'EN'], channels: 'IG + FB' },
              { at: '2026-05-18T16:40:00Z', caption: 'Svatební sety pro ženicha i svědky',
                likes: 351, comments: 31, permalink: 'https://instagram.com/p/x3',
                markets: 3, marketLabels: ['CZ', 'SK', 'EN'], channels: 'IG + FB' }
            ],
            best: { at: new Date(Date.now() - 5 * 86400e3).toISOString(),
              caption: 'Nové kšandy v cihlové', likes: 214, comments: 12,
              permalink: 'https://instagram.com/p/x', markets: 3 },
            daysWithPost: 6, ordersWithPost: 5.2, ordersWithout: 3.4, prevPosts: 2,
            /*
             * Placené a neplacené zvlášť. Starší propagovaný příspěvek by
             * jinak přebil všechno ostatní a vypadal by jako recept.
             */
            boostKnown: true,
            candidates: [
              { at: new Date(Date.now() - 9 * 86400e3).toISOString(),
                caption: 'Jak vybrat šířku kravaty podle postavy',
                likes: 268, comments: 34, permalink: 'https://instagram.com/p/x7',
                markets: 3, marketLabels: ['CZ', 'SK', 'EN'], channels: 'IG + FB', boosted: false, lift: 22,
                why: 'Zaujal 2,4× víc než běžný neplacený příspěvek a rozpočet za ním nestál; '
                  + 'v den vydání a dva dny po něm chodilo o 22 % víc objednávek než obvykle '
                  + '(souvislost, ne důkaz).' }
            ],
            bestOlder: [
              { at: '2024-11-28T18:20:00Z', caption: 'Černý pátek — sety se slevou',
                likes: 540, comments: 41, permalink: 'https://instagram.com/p/x9',
                markets: 3, marketLabels: ['CZ', 'SK', 'EN'], channels: 'IG + FB', boosted: true }
            ]
          },
          /*
           * Signály. Spočítal je kód, ne AI — proto je pod každou větou
           * vidět, z čeho vznikla.
           */
          signals: [
            { kind: 'up', text: 'Objednávek je o 18 % víc než v předchozích 30 dnech.',
              basis: '113 proti 96' },
            { kind: 'watch', text: 'Platba: Karta roste — 60 % objednávek místo 48 %.',
              basis: '68 z 113 proti 46 z 96' },
            { kind: 'info', text: 'Nejvíc se objednává v úterý, nejmíň v sobotu.',
              basis: 'průměrně 5,4 proti 1,8 objednávky na den' },
            { kind: 'watch', text: '11 objednávek čeká na zaplacení déle než tři dny.',
              basis: 'dohromady 19 400 Kč' },
            { kind: 'up', text: 'Opakovaně nakupuje 20 % objednávek.', basis: '23 z 113 za 30 dní' }
          ],
          feedAt: new Date(Date.now() - 12 * 60e3).toISOString(),
          known: 1284
        },
        // Souhrn místo seznamu — ráno jde o to, jestli něco leží
        pending: { unshipped: 15, unpaidOld: 4, oldestDays: 6, mails: 2, urgentMails: 1, chats: 1 },
        tasks: [
          { kind: 'mail', id: '1', who: 'Jana Nováková', subject: 'Zásilka nedorazila',
            preview: 'Dobrý den, balík měl přijít v úterý…', at: new Date(Date.now() - 3 * 3600e3).toISOString(),
            urgent: true, reason: 'nikdo neodpověděl' },
          { kind: 'mail', id: '2', who: 'Petr Svoboda', subject: 'Dotaz na délku pásku',
            preview: 'Vejde se 110 cm na…', at: new Date(Date.now() - 9 * 3600e3).toISOString(),
            urgent: false, reason: 'nikdo neodpověděl' },
          { kind: 'chat', id: 'c-77', who: 'návštěvník chatu', subject: 'Chat na webu', preview: '',
            at: new Date(Date.now() - 26 * 3600e3).toISOString(), urgent: false, reason: 'čeká na odpověď' }
        ],
        insight: {
          at: new Date(Date.now() - 5 * 3600e3).toISOString(),
          headline: 'Měsíc jde o 15 % nad srpen, tahá to pásek QP-118 a karta jako platba.',
          notes: [
            { kind: 'trend', text: 'Podíl karty stoupl na 60 % objednávek, dobírka o tolik klesla.',
              basis: '68 ze 113 proti 46 z 96 v předchozích 30 dnech', check: null },
            { kind: 'napad', text: 'K pásku QP-118 nabídnout kšandy v setu.',
              basis: 'kupují se spolu u 12 ze 34 objednávek s páskem',
              check: 'za týden aspoň pět objednávek se setem' },
            { kind: 'pozor', text: 'Jedenáct nezaplacených objednávek za 19 400 Kč čeká déle než tři dny.',
              basis: '11 z 113 objednávek okna', check: null }
          ],
          followUp: 'Minulý týden jsi čekal propad po svátku — nepřišel, čtvrtek byl naopak nejsilnější den.',
          focus: 'ověřit, jestli růst SK drží i po skončení dopravy zdarma',
          questions: ['Které zboží táhne SK?', 'Kolik stojí dobírka proti kartě?'],
          model: 'claude-sonnet-5'
        },
        nextInsightAt: new Date(Date.now() + 19 * 3600e3).toISOString(),
        /*
         * Postřehy ze včerejška. Okno je samo negeneruje — náhled tak
         * ukáže i pruh s nabídkou sestavit dnešní přehled, což je stav,
         * ve kterém se okno ráno otevírá nejčastěji.
         */
        insightStale: true,
        insightError: null,
        chatError: null,
        // Návštěvnost z GA4 přes Sequel — jediná čísla, která nejsou z feedu
        ga4: {
          at: new Date(Date.now() - 4 * 3600e3).toISOString(),
          window: { sessions: 5120, users: 3980, purchases: 113, revenue: 194600 },
          prevWindow: { sessions: 4730, users: 3610, purchases: 96, revenue: 168300 },
          sources: [
            { name: 'google / organic', sessions: 2410 },
            { name: 'google / cpc', sessions: 1180 },
            { name: '(direct) / (none)', sessions: 760 }
          ],
          conversion: 2.2, prevConversion: 2, text: '', error: null,
          // GA4 měří zatím jen český web; objednávky chodí ze všech trhů
          scope: 'český web (.cz)'
        }
      };
    })(),
    'digest:archive': (function () {
      var out = [];
      for (var back = 0; back < 14; back++) {
        out.push({
          at: new Date(Date.now() - back * 86400e3).toISOString(),
          headline: back === 0 ? 'Měsíc jde o 15 % nad srpen.' : 'Klidný den, tržba drží.',
          orders: 113 - back, revenue: 194600 - back * 1500, currency: 'CZK'
        });
      }
      return out;
    })(),
    /*
     * Starší přehled **ve starém formátu** — jen hrstka souhrnů, tak jak se
     * ukládaly dřív. Přesně na tomhle okno padalo na šedou plochu, takže se
     * v náhledu schválně vrací takový.
     */
    'digest:old': {
      at: new Date(Date.now() - 3 * 86400e3).toISOString(),
      facts: {
        currency: 'CZK',
        today: { orders: 3, cancelled: 0, unpaid: 1, revenue: [{ currency: 'CZK', amount: 5400 }], items: 4 },
        window: { orders: 96, cancelled: 5, unpaid: 8, revenue: [{ currency: 'CZK', amount: 163400 }], items: 141 },
        prevWindow: { orders: 84, cancelled: 4, unpaid: 6, revenue: [{ currency: 'CZK', amount: 148900 }], items: 121 },
        month: { orders: 41, cancelled: 2, unpaid: 3, revenue: [{ currency: 'CZK', amount: 71200 }], items: 60 },
        average: 1702, returning: 22,
        products: [{ code: 'QP-118', title: 'Kožený pásek Quentino — hnědý', qty: 18, revenue: 23220,
          estimated: false, priceSource: 'feed' }],
        countries: [{ key: 'cz', label: 'Česko', orders: 74, revenue: 126000 }]
      },
      insight: {
        at: new Date(Date.now() - 3 * 86400e3).toISOString(),
        model: 'claude-opus-4-5',
        headline: 'Před třemi dny: tržba držela, dobírka ubývala.',
        followUp: null,
        notes: [{ kind: 'trend', text: 'Podíl dobírky klesl na 18 %.', basis: 'z 96 objednávek okna', check: null }],
        focus: null, questions: []
      }
    },
    /*
     * Hlubší rozbor návštěvnosti — sedm reportů z GA4. Na telefonu se
     * nenačítá, na počítači je to celá spodní část přehledu.
     */
    'ga4:deep': (function () {
      var months = [];
      for (var back = 11; back >= 0; back--) {
        var d = new Date(Date.now() - back * 30 * 86400e3);
        var vanoce = d.getMonth() === 11;
        var sessions = vanoce ? 9800 : 3800 + ((back * 311) % 1500);
        months.push({
          month: d.toISOString().slice(0, 7),
          sessions: sessions,
          users: Math.round(sessions * 0.78),
          purchases: Math.round(sessions * (vanoce ? 0.031 : 0.022)),
          revenue: Math.round(sessions * (vanoce ? 62 : 41))
        });
      }
      var slice = function (name, sessions, purchases, revenue) {
        return {
          name: name, sessions: sessions, users: Math.round(sessions * 0.8),
          purchases: purchases, revenue: revenue,
          conversion: sessions >= 100 ? Math.round((purchases / sessions) * 1000) / 10 : null,
          perSession: sessions >= 100 ? Math.round((revenue / sessions) * 10) / 10 : null
        };
      };
      return {
        at: new Date().toISOString(),
        days: 365,
        scope: 'český web (.cz)',
        months: months,
        channels: [
          slice('google / organic', 21400, 512, 892000),
          slice('seznam / organic', 6200, 141, 233000),
          slice('google / cpc', 5400, 63, 96000),
          slice('(direct) / (none)', 4900, 118, 201000),
          slice('instagram / social', 2600, 24, 33000),
          slice('facebook / referral', 900, 4, 5200)
        ],
        landings: [
          slice('/kravaty', 5200, 168, 291000),
          slice('/ksandy', 3900, 121, 214000),
          slice('/', 3100, 74, 132000),
          slice('/blog/jak-vybrat-kravatu', 2400, 21, 37000)
        ],
        pages: [
          slice('/kravaty', 9800, 0, 0),
          slice('/blog/jak-vybrat-kravatu', 4100, 0, 0),
          slice('/ksandy', 3600, 0, 0),
          slice('/kosik', 2100, 0, 0)
        ],
        devices: [slice('mobile', 26000, 540, 902000), slice('desktop', 13400, 402, 704000),
          slice('tablet', 2100, 31, 51000)],
        countries: [slice('Czechia', 33000, 880, 1420000), slice('Slovakia', 5200, 71, 121000),
          slice('Germany', 1900, 12, 22000)],
        funnel: { sessions: 41500, addToCarts: 5900, checkouts: 2100, purchases: 973 },
        error: null
      };
    })(),
    /*
     * Závěry k rozboru. Do náhledu patří dlouhé věty schválně — právě na
     * nich se pozná, jestli se text v kartě zalomí, nebo přeteče.
     */
    'ga4:notes': {
      at: new Date().toISOString(),
      from: new Date().toISOString(),
      days: 365,
      summary: 'Nejvíc peněz nosí vyhledávání na Googlu (892 000 Kč z 21 400 návštěv), zatímco placená '
        + 'reklama přivede skoro stejně lidí a prodá čtvrtinu. Největší ztráta je mezi košíkem '
        + 'a pokladnou — z 5 900 košíků dojde do pokladny 2 100. Jako první bych se podíval na dopravu '
        + 'a platbu v košíku, tam se ztrácí nejvíc.',
      notes: [
        { where: 'channels', row: 'google / cpc', kind: 'slabé',
          text: 'Placená reklama přivedla 5 400 návštěv, ale konverze 1,2 % je proti neplacenému '
            + 'vyhledávání (2,4 %) poloviční. Zkus omezit obecná slova a nechat jen kravaty a kšandy.' },
        { where: 'channels', row: 'google / organic', kind: 'dobré',
          text: 'Nejsilnější kanál: 512 nákupů a 892 000 Kč. Za to se neplatí, takže články a popisy '
            + 'zboží mají větší návratnost než reklama.' },
        { where: 'funnel', row: 'Do pokladny', kind: 'slabé',
          text: 'Z 5 900 košíků došlo do pokladny 2 100, tedy 64 % lidí odpadne s plným košíkem. '
            + 'Obvykle za to může cena dopravy, která se ukáže až tady.' },
        { where: 'pages', row: null, kind: 'zvážit',
          text: 'Článek o výběru kravaty čte 4 100 lidí měsíčně. Odkaz na kravaty rovnou v článku '
            + 'je nejlevnější způsob, jak z toho udělat objednávky.' }
      ],
      error: null
    },
    /* Statistika článků — čtenost proti vstupům, na tom stojí celý smysl */
    'articles:stats': {
      at: new Date().toISOString(), days: 365, scope: 'český web (.cz)',
      views: 14200, entries: 5100, revenue: 121000, missing: 3, error: null,
      rows: [
        { id: 1, title: 'Jak vybrat kravatu k obleku', path: '/a/jak-vybrat-kravatu', status: 'done',
          updatedAt: '2026-03-04', views: 4100, readers: 3280, entries: 2900, purchases: 41,
          revenue: 74000, found: true },
        { id: 2, title: 'Motýlek nebo kravata na svatbu?', path: '/a/motylek-nebo-kravata', status: 'done',
          updatedAt: '2026-02-11', views: 3100, readers: 2610, entries: 1800, purchases: 22,
          revenue: 34000, found: true },
        { id: 3, title: 'Kšandy: jak si vybrat délku', path: '/a/ksandy-delka', status: 'done',
          updatedAt: '2026-01-20', views: 2400, readers: 2050, entries: 300, purchases: 6,
          revenue: 13000, found: true },
        { id: 4, title: 'Jak se váže windsorský uzel', path: '/a/windsorsky-uzel', status: 'done',
          updatedAt: '2025-12-02', views: 2100, readers: 1900, entries: 60, purchases: 0,
          revenue: 0, found: true },
        { id: 5, title: 'Péče o hedvábnou kravatu', path: '/a/pece-o-kravatu', status: 'done',
          updatedAt: '2025-11-14', views: 1400, readers: 1210, entries: 40, purchases: 0,
          revenue: 0, found: true },
        { id: 6, title: 'Dárkové balení pro pány', path: '/a/darkove-baleni', status: 'draft',
          updatedAt: '2026-04-01', views: 0, readers: 0, entries: 0, purchases: 0,
          revenue: 0, found: false }
      ]
    },
    'articles:stat': (function () {
      var months = [];
      for (var back = 11; back >= 0; back--) {
        var d = new Date(Date.now() - back * 30 * 86400e3);
        var sessions = 180 + ((back * 137) % 420);
        months.push({ month: d.toISOString().slice(0, 7), sessions: sessions, users: Math.round(sessions * 0.84) });
      }
      return {
        stat: { id: 1, title: 'Jak vybrat kravatu k obleku', path: '/a/jak-vybrat-kravatu', status: 'done',
          updatedAt: '2026-03-04', views: 4100, readers: 3280, entries: 2900, purchases: 41,
          revenue: 74000, found: true },
        months: months, scope: 'český web (.cz)', days: 365,
        note: 'Většina čtenářů (71 %) přichází na tenhle článek rovnou z vyhledávání nebo z odkazu — '
          + 'je to vstupní brána do e-shopu. Z těch příchodů bylo 41 objednávek za 74 000 Kč. '
          + 'Je to 29 % veškeré čtenosti článků.',
        error: null
      };
    })(),
    // Doprava a doklady — nastavení faktur, PPL a Zásilkovny
    'logins:list': [
      { id: 'upgates', label: 'Administrace e-shopu (Upgates)', user: 'patrik', hasPassword: true, auto: true },
      { id: 'ppl', label: 'Klientská administrace PPL', user: 'quentino', hasPassword: true, auto: true },
      { id: 'cposta', label: 'Podání Online České pošty', user: 'quentino.1', hasPassword: false, auto: true }
    ],
    'invoices:setup': { template: 'https://eshop.admin.s1.upgates.com/manager/invoices/pdf/default/{invoice}/',
      adminHome: 'https://eshop.admin.s1.upgates.com/manager/', mode: 'detail',
      detailUrl: 'https://eshop.admin.s1.upgates.com/orders/edit-order/default/{id}/',
      parallel: 4, openAfter: true, vystup: 'pdf', tiskarna: '', kopie: 1, oboustranne: false, ulozitKopii: true },
    'invoices:zkusebni': { vytisknuto: true, poznamka: '' },
    /* Štítky produktů (26. 12.) */
    'stitky2:nastaveni': { materialy: ['100 % hedvábí', '100 % bavlna', '100 % polyester', '100 % vlna', 'Pravá kůže'],
      zeme: ['Vyrobeno v Česku', 'Vyrobeno v EU', 'Made in EU'], qr: 'odkaz', logoCesta: '', vlastniFormaty: [], formatId: 't-40x30', a4Start: {} },
    'stitky2:logo': { data: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><rect width="400" height="100" fill="none"/><text x="200" y="72" text-anchor="middle" font-family="Georgia, serif" font-size="70" letter-spacing="6" fill="#1a1a1a">QUENTINO</text></svg>'), pomer: 4, cesta: '/Users/patrik/logo.svg' },
    'stitky2:naskladneni': [{ id: 'n1', nazev: 'Dodávka kravat', kdy: '2026-12-26T09:00:00Z', stav: 'sent', polozek: 2, kusu: 7 }],
    'stitky2:volne': [
      { id: 'v1', nazev: 'Děkujeme', obsah: { text: 'Děkujeme', podtext: 'že jste nakoupili u nás', logo: true }, format: 't-50kruh', pouzito: '', tisku: 0 },
      { id: 'v2', nazev: 'Veselé Vánoce', obsah: { text: 'Veselé Vánoce', podtext: 'a šťastný nový rok', logo: true }, format: 't-50kruh', pouzito: '2026-12-20T10:00:00Z', tisku: 40 }
    ],
    /* Výběr souborů z počítače (26. 12.): začíná vždy na Ploše, samostatně */
    'soubory:nastaveni': { zacatek: 'plocha', cesta: '', rezim: 'samostatne', slozka: '/Users/patrik/Desktop',
      denik: '/Users/patrik/Library/Logs/Quentino App/vyber-souboru.log' },
    'soubory:zkusit': { vysledek: 'kravata.jpg', sekund: 2.4, zpusob: 'samostatný proces' },
    'invoices:download': { file: null, ok: 9, pages: 11, failed: [], needsLogin: false, needsTemplate: false,
      vytisknuto: true, tiskarna: 'HP_LaserJet', poznamka: '' },
    'invoices:ready': { ready: 6, total: 9 },
    'invoices:forget': { removed: 6 },
    'invoices:prefetch': { ready: 9, fetched: 3, stopped: null },
    'ppl:setup': { carrier: 'PPL', content: true, noteLimit: 30,
      importUrl: 'https://klient.ppl.cz/import.aspx?loadedControl=importZasilek',
      labelsUrl: 'https://klient.ppl.cz/zasilka.aspx?loadedControl=zasilkaList', mapping: 'Upgates',
      value: 'goods' },
    'tisk:nastaveni': { rezim: 'system', tiskarna: 'VEVOR_Y428BT', sirka: 100, vyska: 150, dpi: 300, mezera: 2, sytost: 8,
      obratit: false, bleId: '', bleNazev: '', portNazev: '', baud: 9600, poZabaleni: true, kopie: 1,
      a4Tiskarna: 'HP_LaserJet', a4PosunX: 0, a4PosunY: 0, a4Okraj: 4,
      dopravci: {
        zasilkovna: { kam: 'termo', arch: '4xA6', velikost: 'A6', rozlozeni: 'auto' },
        ppl: { kam: 'a4', arch: '4xA6', velikost: 'A6', rozlozeni: 'auto' },
        balikovna: { kam: 'a4', arch: '2xA5', velikost: 'A6', rozlozeni: 'auto' }
      },
      archStart: { '4xA6': 3 }, poStazeni: 'tisk' },
    /* Štítky u objednávek: jeden stažený, jeden už vytištěný */
    /* Ikonky u objednávek v Balení (26. 12.): každý stav aspoň jednou */
    'baleni:stavy': (function () {
      var z = function (code, o) {
        return Object.assign({ code: code, dopravce: 'zasilkovna', bezDopravce: '', podano: false, podanoKdy: '', podanoJak: '',
          faktura: 'nestazena', fakturaCislo: '', fakturaKdy: '', fakturaKde: '', stitek: 'zadny', stitekKdy: '',
          cislo: '', vEshopu: false, vEshopuJak: '', vEshopuKdy: '', sledovani: null }, o);
      };
      var sl = function (cislo, faze, stav, kdy, o) {
        return Object.assign({ cislo: cislo, dopravce: 'zasilkovna', faze: faze, stav: stav, stavKdy: kdy,
          kontrolaKdy: new Date(Date.now() - 20 * 60e3).toISOString(), dorucenoKdy: faze === 'delivered' ? kdy : '', chyba: '',
          url: 'https://tracking.packeta.com/cs/?id=' + cislo.replace(/\s+/g, '') }, o);
      };
      return {
        '022605': z('022605', { fakturaCislo: '999111', faktura: 'stazena', podano: true, podanoKdy: '2026-12-23T08:00:00Z',
          podanoJak: 'přes API Zásilkovny', stitek: 'zasobnik', stitekKdy: '2026-12-23T08:00:00Z', cislo: 'Z 123 4567 890' }),
        '022604': z('022604', { dopravce: 'ppl', fakturaCislo: '999110', faktura: 'vytistena', fakturaKdy: '2026-12-23T07:58:00Z',
          fakturaKde: 'HP_LaserJet', podano: true, podanoKdy: '2026-12-23T08:00:00Z', podanoJak: 'v administraci dopravce',
          stitek: 'vytisteny', stitekKdy: '2026-12-23T08:05:00Z', cislo: '40120000012', vEshopu: true, vEshopuJak: 'csv', vEshopuKdy: '2026-12-23T09:00:00Z' }),
        '022603': z('022603', { faktura: 'zadna', dopravce: null, bezDopravce: 'nevi' }),
        '022600': z('022600', { dopravce: 'balikovna', fakturaCislo: '999100', faktura: 'nestazena' }),
        '022599': z('022599', { fakturaCislo: '999099', faktura: 'pdf', fakturaKdy: '2026-12-25T10:00:00Z', fakturaKde: '/Users/x/Downloads/faktury.pdf',
          podano: true, podanoJak: 'přes API Zásilkovny', stitek: 'stazeny', stitekKdy: '2026-12-25T10:00:00Z', cislo: 'Z 222 3333 444',
          sledovani: sl('Z 222 3333 444', 'pending', 'Zásilka podána, čeká na převzetí', '2026-12-25T10:05:00Z') }),
        '022598': z('022598', { dopravce: null, bezDopravce: 'nevi', fakturaCislo: '999098', faktura: 'vytistena', fakturaKdy: '2026-12-24T10:00:00Z', fakturaKde: 'HP_LaserJet',
          podano: true, podanoJak: 'mimo aplikaci (číslo je v e-shopu)', cislo: '40990012345', vEshopu: true, vEshopuJak: 'eshop',
          sledovani: sl('40990012345', 'ready', 'Připraveno k vyzvednutí na výdejním místě', new Date(Date.now() - 3 * 3600e3).toISOString(), { dopravce: 'ppl', url: 'https://www.ppl.cz/vyhledat-zasilku?shipmentId=40990012345' }) }),
        '022596': z('022596', { fakturaCislo: '999096', faktura: 'vytistena', podano: true, podanoJak: 'mimo aplikaci (číslo je v e-shopu)',
          cislo: 'Z 555 6666 777', vEshopu: true, vEshopuJak: 'eshop',
          sledovani: sl('Z 555 6666 777', 'transit', 'Zásilka je na cestě k výdejnímu místu', new Date(Date.now() - 50 * 60e3).toISOString()) }),
        '022590': z('022590', { fakturaCislo: '999090', faktura: 'vytistena', podano: true, podanoJak: 'přes API Zásilkovny', stitek: 'vytisteny',
          stitekKdy: '2026-12-22T10:00:00Z', cislo: 'Z 999 8888 777', vEshopu: true, vEshopuJak: 'api', vEshopuKdy: '2026-12-22T12:00:00Z',
          sledovani: sl('Z 999 8888 777', 'delivered', 'Zásilka vyzvednuta příjemcem', '2026-12-24T15:12:00Z') }),
        '022589': z('022589', { dopravce: null, bezDopravce: 'nepodava', fakturaCislo: '999089', faktura: 'nestazena' })
      };
    })(),
    'stitky:stav': {
      '022605': { code: '022605', dopravce: 'zasilkovna', soubor: '/s/022605.pdf', cislo: 'Z 123 4567 890', zdroj: 'api', kdy: '2026-12-23T08:00:00Z', vytisknuto: '' },
      '022604': { code: '022604', dopravce: 'ppl', soubor: '/s/022604.pdf', cislo: '40120', zdroj: 'portál', kdy: '2026-12-23T08:00:00Z', vytisknuto: '2026-12-23T08:05:00Z' }
    },
    'stitky:tiskni': { hotove: ['022604'], podat: [], chybi: [], vytisknuto: 1, zprava: 'Tisknu 1 štítek na A4 (arch 4 na A4, od políčka 3).',
      vysledky: [{ vytisknuto: 1, soubor: '/s/x.pdf', rezim: 'a4', poznamka: '', pozice: { arch: '4xA6', od: 3, dalsi: 4, listu: 1 } }] },
    /* Balíkovna přes API České pošty (25. 12.) — zatím bez klíčů */
    'balikovna:apiNastaveni': { zapnuto: false, maToken: false, maTajne: false, test: true, idContract: '', customerId: '', postCode: '',
      odesilatel: { nazev: 'Quentino s.r.o.', ulice: '', obec: '', psc: '', telefon: '', email: '' }, ucet: { predcisli: '', cislo: '', banka: '' },
      prefixVydejna: 'NB', prefixAdresa: 'DR', sluzby: '', sluzbaDobirka: '41', idForm: null },
    /* Plán odeslání (26. 12.): Zásilkovna a Balíkovna přes API, PPL už podané, jedna bez dopravce */
    'odeslani:stav': { slozka: true, trezor: 'zamceny', dopravci: [{ id: 'zasilkovna', nazev: 'Zásilkovna', pripraveno: true, test: false }, { id: 'ppl', nazev: 'PPL', pripraveno: false, test: false }, { id: 'balikovna', nazev: 'Balíkovna', pripraveno: false, test: true }] },
    'odeslani:plan': { dopravci: [
      { id: 'zasilkovna', nazev: 'Zásilkovna', zpusob: 'api', duvod: 'přes API', kody: ['022605', '022606'], kOdeslani: ['022606'], podane: ['022605'], seStitkem: ['022605'] },
      { id: 'ppl', nazev: 'PPL', zpusob: 'administrace', duvod: 'přes administraci na pozadí (naučený postup)', kody: ['022604'], kOdeslani: [], podane: ['022604'], seStitkem: ['022604'] },
      { id: 'balikovna', nazev: 'Balíkovna', zpusob: 'api', duvod: 'přes API České pošty', kody: ['022600'], kOdeslani: ['022600'], podane: [], seStitkem: [] }
    ], bezDopravce: ['022601'] },
    /* Sledování zásilek (25. 12.) */
    'sledovani:prehled': { celkem: 4, naCeste: 1, kVyzvednuti: 1, doruceno: 1, problem: 1, doUpgates: 2 },
    'sledovani:seznam': [
      { code: '022605', cislo: 'Z1234567890', dopravce: 'zasilkovna', zdroj: 'api', faze: 'ready', stav: 'Zásilka je připravena k vyzvednutí — Z-BOX Praha 4, Budějovická 1667/64', stavKdy: '24. 12. 2026 10:12',
        kontrolaKdy: '2026-12-25T08:00:00Z', dorucenoKdy: '', chyba: '', upgatesZpusob: '', upgatesKdy: '', upgatesChyba: '', vytvoreno: '2026-12-23T08:00:00Z',
        jmeno: 'Jana Nováková', objednano: '2026-12-22', eshopCislo: '', url: 'https://tracking.packeta.com/cs/tracking/search?id=Z1234567890' },
      { code: '022604', cislo: '40990012345', dopravce: 'ppl', zdroj: 'štítek', faze: 'transit', stav: 'Zásilka je v přepravě', stavKdy: '25. 12. 2026 06:40',
        kontrolaKdy: '2026-12-25T08:00:00Z', dorucenoKdy: '', chyba: '', upgatesZpusob: 'csv', upgatesKdy: '2026-12-24T12:00:00Z', upgatesChyba: '', vytvoreno: '2026-12-23T07:00:00Z',
        jmeno: 'Petr Svoboda', objednano: '2026-12-22', eshopCislo: '', url: 'https://www.ppl.cz/vyhledat-zasilku?shipmentId=40990012345' },
      { code: '022600', cislo: 'NB4201253759E', dopravce: 'balikovna', zdroj: 'api', faze: 'delivered', stav: 'Dodání zásilky — Doručeno', stavKdy: '24. 12. 2026 11:30',
        kontrolaKdy: '2026-12-25T08:00:00Z', dorucenoKdy: '2026-12-24T11:30:00Z', chyba: '', upgatesZpusob: 'api', upgatesKdy: '2026-12-23T12:00:00Z', upgatesChyba: '', vytvoreno: '2026-12-22T08:00:00Z',
        jmeno: 'Eva Dvořáková', objednano: '2026-12-21', eshopCislo: '', url: 'https://www.postaonline.cz/trackandtrace/-/zasilka/cislo?parcelNumbers=NB4201253759E' },
      { code: '022598', cislo: 'Z7654321098', dopravce: 'zasilkovna', zdroj: 'e-shop', faze: 'problem', stav: 'Zásilka se vrací odesílateli — nevyzvednuto', stavKdy: '25. 12. 2026 07:05',
        kontrolaKdy: '2026-12-25T08:00:00Z', dorucenoKdy: '', chyba: '', upgatesZpusob: '', upgatesKdy: '', upgatesChyba: 'Objednávka neexistuje', vytvoreno: '2026-12-15T08:00:00Z',
        jmeno: 'Karel Novotný s velmi dlouhým jménem firmy', objednano: '2026-12-14', eshopCislo: '', url: '' }
    ],
    'sledovani:nastaveni': { kontrolovat: true, hodin: 3, upgates: 'csv', auto: false, menitStav: false, stav: '', stavId: '', emaily: true, potvrzovat: true, overeno: false, importUrl: '' },
    'sledovani:zkontroluj': { zkontrolovano: 3, doruceno: 1, chyby: 0 },
    'sledovani:doUpgates': { zpusob: 'csv', pocet: 2, hotovo: false, poznamka: 'Soubor je vložený (CSV · aktualizovat · jednorázově). Zkontroluj ho a dej „Vytvořit import".' },
    /* Zásobník: jeden štítek Zásilkovny čeká */
    'stitky:zasobnik': [
      { code: '022605', dopravce: 'zasilkovna', soubor: '/s/022605.pdf', cislo: 'Z 123 4567 890', zdroj: 'api', kdy: '2026-12-23T08:00:00Z', vytisknuto: '', pridano: '2026-12-23T08:01:00Z', jmeno: 'Jana Nováková' }
    ],
    'stitky:dopravce': 'ppl',
    /* Dopravci: co aplikace pozná sama a co ne (zahraničí přes Zásilkovnu, Balíkovo přes PPL) */
    'dopravci:seznam': [
      { nazev: 'Zásilkovna Z-Box', pocet: 40, sMistem: 40, trhy: ['cz'], navrh: { dopravce: 'zasilkovna', zdroj: 'nazev' }, prirazeni: null },
      { nazev: 'PPL ParcelBox', pocet: 12, sMistem: 12, trhy: ['cz'], navrh: { dopravce: 'ppl', zdroj: 'upgates', typUpgates: 'ppl' }, prirazeni: null },
      { nazev: 'Balíkovna', pocet: 9, sMistem: 9, trhy: ['cz'], navrh: { dopravce: 'balikovna', zdroj: 'nazev' }, prirazeni: null },
      { nazev: 'Balíkovo', pocet: 5, sMistem: 5, trhy: ['sk'], navrh: { dopravce: 'ppl', zdroj: 'nazev', typUpgates: 'sps' }, prirazeni: null },
      { nazev: 'Doručení na adresu – Slovensko', pocet: 7, sMistem: 0, trhy: ['sk'], navrh: { dopravce: null, zdroj: '' }, prirazeni: null },
      { nazev: 'Doručení na adresu – Maďarsko', pocet: 3, sMistem: 0, trhy: ['hu'], navrh: { dopravce: null, zdroj: '' },
        prirazeni: { dopravce: 'zasilkovna', zpusob: 'adresa', carrierId: '4159', carrierNazev: 'HU Magyar Posta HD' } },
      { nazev: 'Osobní odběr', pocet: 4, sMistem: 0, trhy: ['cz'], navrh: { dopravce: null, zdroj: '' }, prirazeni: null }
    ],
    'dopravci:packeta': [
      { id: '106', nazev: 'CZ Zásilkovna domů HD', zeme: 'CZ', vydejny: false, stitekApi: true },
      { id: '4159', nazev: 'HU Magyar Posta HD', zeme: 'HU', vydejny: false, stitekApi: true },
      { id: '4017', nazev: 'HU Foxpost', zeme: 'HU', vydejny: true, stitekApi: true },
      { id: '131', nazev: 'SK Packeta Home HD', zeme: 'SK', vydejny: false, stitekApi: true }
    ],
    'tisk:nastavStart': null,
    'tisk:zkusebniArch': { vytisknuto: 1, soubor: '', rezim: 'a4', poznamka: '' },
    'tisk:tiskarny': [{ nazev: 'VEVOR_Y428BT', popis: 'VEVOR Y428BT', vychozi: false, stitkova: true },
      { nazev: 'HP_LaserJet', popis: 'HP LaserJet', vychozi: true, stitkova: false }],
    'tisk:porty': ['/dev/cu.VEVOR-Y428BT'],
    'tisk:historie': [
      { id: 'a1', kdy: '2026-12-19T13:05:00Z', popis: 'Zásilkovna 3×', kody: ['2612001'], soubor: '/s/a1.pdf', stitku: 3, rezim: 'system', chyba: '' },
      { id: 'a2', kdy: '2026-12-19T12:40:00Z', popis: 'Zkušební štítek', kody: [], soubor: '/s/a2.pdf', stitku: 0, rezim: 'bluetooth', chyba: 'Tiskárna není v dosahu.' }
    ],
    'ppl:apiNastaveni': { zapnuto: false, clientId: '', maTajne: false, test: false,
      produkty: { adresa: 'PRIV', adresaDobirka: 'PRID', vydejna: 'SMAR', vydejnaDobirka: 'SMAD', zahranici: 'CONN',
        zahraniciDobirka: 'COND', zahraniciVydejna: 'SMEU', zahraniciVydejnaDobirka: 'SMED' } },
    'postup:stav': { portal: 'ppl', nauceno: true, kroku: 5, kdy: '2026-12-19T13:00:00Z', uspechu: 3, naposled: '2026-12-19T14:00:00Z',
      chyba: '', stitky: true, vypnuto: false, tiskStitku: 'z-podani', kroky: ['Vložení souboru', 'Klik: Vlož', 'Klik: Vybrat vše', 'Klik: Tisk etiket', 'Stažení štítků (PDF)'] },
    'postup:podat': { hotovo: true, poznamka: 'PPL: podáno 2 zásilky, štítky se tisknou (2).', stitku: 2 },
    'tisk:zkusebni': { vytisknuto: 1, soubor: '/s/t.pdf', rezim: 'system', poznamka: '' },
    'packeta:setup': { hasPassword: true, eshop: 'quentino.cz', carrier: 'Zásilkovna|Zasilkovna|Packeta',
      labelFormat: 'A6 on A4', labelOffset: 0, defaultWeight: 0.5, noteLimit: 128 },
    'balikovna:setup': { carrier: 'Balíkovna|Balikovna',
      order: 'prijmeni,jmeno,ic,dic,obec,castObce,ulice,cisloPopisne,cisloOrientacni,psc,stat,'
        + 'telefon,mobil,email,typ,hmotnost,cena,vs,sluzby,dobirka,mena,pocetVk,vsPoukazka',
      header: false, type: 'NB', services: '', noteLimit: 50,
      portalUrl: 'https://www.postaonline.cz/pol/', importUrl: '', value: 'goods' },
    'balikovna:fields': [
      { key: 'prijmeni', label: 'Příjmení/Název', hint: 'Jméno příjemce' },
      { key: 'jmeno', label: 'Jméno', hint: 'Křestní jméno' },
      { key: 'obec', label: 'Obec', hint: 'Město z doručovací adresy' },
      { key: 'ulice', label: 'Ulice', hint: 'Název ulice bez čísla' },
      { key: 'psc', label: 'PSČ', hint: 'Bez mezery' },
      { key: 'dobirka', label: 'Dobírka', hint: 'Částka k vybrání' },
      { key: 'obsah', label: 'Obsah zásilky', hint: 'Složený z položek' }
    ],
    /*
     * Reklamy — ilustrační čísla v řádu, v jakém se pohybuje Quentino:
     * třicet dní, jeden účet Google Ads, Sklik a Meta zatím nepřipojené.
     * Denní řady jsou spočítané, ne náhodné, aby se náhled neměnil
     * mezi dvěma běhy a srovnání obrázků mělo smysl.
     */
    'ads:status': {
      config: { targetProfitShare: 0.5, convValueWithVat: true, vat: { cz: 21, sk: 23, en: 21 }, eurRate: 25,
        markets: ['cz', 'sk'], shipping: [], defaultShipCost: 79, fallbackMargin: 0.6, autonomy: 'suggest',
        guards: { maxBudgetStep: 0.2, maxRoasStep: 0.15, cooldownDays: 7, minConversions: 20, monthlyBudget: 0 },
        sklik: { enabled: true, userId: '', name: 'Sklik' },
        meta: { enabled: true, accountId: 'act_1234567', name: 'Quentino Meta', currency: 'CZK', market: 'cz' },
        autopilot: { kinds: ['budget-up', 'budget-down', 'negatives', 'exclude'], maxPerNight: 3, minConfidence: 2,
          seasonPlans: true, pausedAt: '', pausedReason: '' },
        google: { accounts: [
            { id: '1234567890', name: 'Quentino CZ', currency: 'CZK', market: 'cz', enabled: true },
            { id: '2345678901', name: 'Quentino SK', currency: 'EUR', market: 'sk', enabled: true }],
          customerId: '', customerName: '', loginCustomerId: '', clientId: 'x.apps.googleusercontent.com',
          apiVersion: 'v26', currency: 'CZK', merchantId: '123456789', feedLabels: { cz: 'CZ' } }, feedToken: 'a1b2c3', updatedAt: '2026-11-19T10:00:00Z' },
      google: { connected: true, hasSecret: true, service: 'reklamy@quentino.iam.gserviceaccount.com', accountErrors: {}, account: 'Quentino CZ, Quentino SK', lastFetch: new Date(Date.now() - 5 * 3600e3).toISOString(), lastError: '' },
      autopilot: { eligible: false, missing: ['ještě 16 dní návrhů (4 týdny)', 'ještě 6 vyhodnocených změn (aspoň 10)'],
        daysOfProposals: 12, evaluated: 4, better: 3, active: false, lastRun: null },
      meta: { hasToken: true, lastFetch: new Date(Date.now() - 5 * 3600e3).toISOString(), lastError: '' },
      sklik: { hasToken: true, lastFetch: new Date(Date.now() - 5 * 3600e3).toISOString(), lastError: '' },
      lastRun: { day: '2026-11-20', device: 'MacBook Patrik (1a2b3c4d)', finishedAt: new Date(Date.now() - 5 * 3600e3).toISOString(), result: '6 kampaní', error: '' },
      shared: true,
      feedUrl: 'https://xyzabc.supabase.co/storage/v1/object/public/web/reklamy/a1b2c3/segmenty.tsv',
      feedPublishedAt: new Date(Date.now() - 5 * 3600e3).toISOString(),
      purchase: { withPrice: 1030, total: 1375 }
    },
    'ads:overview': (function () {
      var daily = [];
      var start = Date.UTC(2026, 9, 21);
      for (var i = 0; i < 30; i++) {
        var date = new Date(start + i * 86400e3).toISOString().slice(0, 10);
        var vlna = 1 + 0.25 * Math.sin(i / 3) + (i > 24 ? 0.35 : 0);
        daily.push({ date: date, orders: Math.round(14 * vlna), revenue: Math.round(16800 * vlna),
          profit: Math.round(10100 * vlna), cost: Math.round(1650 + 220 * Math.cos(i / 2)), conversions: Math.round(9 * vlna) });
      }
      var spark = daily.map(function (d) { return { date: d.date, cost: d.cost, value: Math.round(d.cost * 7.4) }; });
      var off = daily.map(function (d) { return { date: d.date, cost: 0, value: 0 }; });
      return {
        from: daily[0].date, to: daily[29].date, days: 30, market: 'all',
        markets: [
          { market: 'cz', revenue: 448300, cost: 41200, profitAfterAds: 223900, pno: 0.092, targetPno: 0.08 },
          { market: 'sk', revenue: 73000, cost: 8400, profitAfterAds: 28500, pno: 0.115, targetPno: 0.06 }],
        profitAfterAds: { value: 252400, prev: 221800 }, revenue: { value: 521300, prev: 468900 },
        cost: { value: 49600, prev: 47200 }, orders: { value: 468, prev: 431 },
        profitShare: 0.484, shopPno: 0.095, margin: 0.58, targetPno: 0.08,
        systems: [
          { system: 'google', connected: true, cost: 49600, value: 367000, conversions: 281, profit: 163260, pno: 0.135, targetPno: 0.08, daily: spark },
          { system: 'sklik', connected: true, cost: 6200, value: 51800, conversions: 44, profit: 23840, pno: 0.12, targetPno: 0.08, daily: spark.map(function (d) { return { date: d.date, cost: Math.round(d.cost / 8), value: Math.round(d.value / 7) }; }) },
          { system: 'meta', connected: true, cost: 3900, value: 23400, conversions: 17, profit: 9670, pno: 0.167, targetPno: 0.08, daily: spark.map(function (d) { return { date: d.date, cost: Math.round(d.cost / 12), value: Math.round(d.value / 14) }; }) }
        ],
        daily: daily,
        alerts: [
          { level: 'warn', title: 'Zisk po reklamě 48 % z obratu', text: 'Cíl je 50 %. Rozbor podle produktů ukáže, kde reklama utrácí bez zisku.' },
          { level: 'info', title: 'Nákupní cenu má 1030 z 1375 produktů', text: 'U ostatních se marže odhaduje podle kategorie. Doplněním nákupních cen v Upgates budou čísla přesnější.' },
          { level: 'info', title: 'Náklady na dopravu jsou zatím odhad', text: 'V Nastavení doplň, kolik stojí jednotlivé dopravy — zisk z každé objednávky je o ně nižší.' }
        ],
        estimatedOrders: 61
      };
    })(),
    /* Zdroj objednávek: kanály s dlouhou kampaní, objednávka bez zdroje, chyba měření */
    'zdroje:prehled': {
      radky: [
        { code: '2026101', market: 'cz', createdAt: '2026-11-25T09:12:00.000Z', total: 1290, currency: 'CZK', status: 'Nová', name: 'Jan Novák',
          zdroj: { kanal: 'google_ads', nazev: 'Google Ads', kampan: 'Vyhledávání – Kšandy a motýlky na svatbu (CZ, exact)', odkud: 'oboje', dotyku: 2,
            detail: ['sestava: svatební kšandy', 'klíčové slovo: kšandy na svatbu', 'vstup: /ksandy', 'mobil'],
            prvni: { kanal: 'meta_ads', nazev: 'Facebook / Instagram reklama', kampan: 'Advantage+ nákupy – kšandy' } } },
        { code: '2026102', market: 'sk', createdAt: '2026-11-25T08:40:00.000Z', total: 49, currency: 'EUR', status: 'Nová', name: 'Peter Kováč',
          zdroj: { kanal: 'meta', nazev: 'Facebook / Instagram', kampan: '', odkud: 'mereni', dotyku: 1, detail: ['vstup: /', 'počítač'], prvni: null } },
        { code: '2026103', market: 'cz', createdAt: '2026-11-24T21:05:00.000Z', total: 690, currency: 'CZK', status: 'Vyřízená', name: 'Eva Malá',
          zdroj: { kanal: 'google', nazev: 'Google (organicky)', kampan: '', odkud: 'ga4', dotyku: 0, detail: ['vstup: /blog/jak-uvazat-kravatu'], prvni: null } },
        { code: '2026104', market: 'cz', createdAt: '2026-11-24T18:30:00.000Z', total: 1590, currency: 'CZK', status: 'Nová', name: 'Tomáš Dvořák', zdroj: null }
      ],
      kanaly: [
        { kanal: 'google_ads', nazev: 'Google Ads', pocet: 1, trzba: { CZK: 1290 } },
        { kanal: 'meta', nazev: 'Facebook / Instagram', pocet: 1, trzba: { EUR: 49 } },
        { kanal: 'google', nazev: 'Google (organicky)', pocet: 1, trzba: { CZK: 690 } }
      ],
      bezZdroje: 1,
      stav: {
        ga4: { pripojeno: true, kdy: '2026-11-25T09:00:00.000Z', chyba: null, transakci: 812 },
        mereni: { nastaveno: true, kdy: '2026-11-25T09:30:00.000Z', chyba: null, zaznamu: 37, posledni: '2026-11-25T09:12:00.000Z' },
        googleAds: { pripojeno: true, kdy: '2026-11-25T09:30:00.000Z', chyba: null }
      }
    },
    'zdroje:objednavka': { kanal: 'google_ads', nazev: 'Google Ads', kampan: 'Vyhledávání – Kšandy', odkud: 'oboje', dotyku: 2,
      detail: ['sestava: svatební kšandy', 'klíčové slovo: kšandy na svatbu', 'vstup: /ksandy', 'mobil'],
      prvni: { kanal: 'meta_ads', nazev: 'Facebook / Instagram reklama', kampan: 'Advantage+ nákupy – kšandy' } },
    'zdroje:nastaveni': { url: 'https://abc.supabase.co', anonKey: 'eyJhbGciOi…', maTajny: true, tajnyZUloziste: true,
      skript: '<script>/* Quentino — zdroj objednávky */</script>', sql: 'create table if not exists public.quentino_zdroje (…);' },
    'zdroje:obnov': { ga4: { pripojeno: true, kdy: null, chyba: null, transakci: 812 }, mereni: { nastaveno: true, kdy: null, chyba: null, zaznamu: 37, posledni: null }, googleAds: { pripojeno: true, kdy: null, chyba: null } },
    'ads:campaigns': [
      { system: 'meta', account: 'meta', market: 'cz', id: '120200001', name: 'Advantage+ nákupy – kšandy', type: 'SALES', status: 'ENABLED', budget: 150, bidding: 'LOWEST_COST_WITHOUT_CAP', targetRoas: null, cost: 3900, clicks: 1800, conversions: 17, value: 23400, profit: 9670, pno: 0.167, targetPno: 0.08 },
      { system: 'sklik', account: 'sklik', market: 'cz', id: '9001', name: 'Zboží.cz – celý katalog', type: 'SHOPPING', status: 'ENABLED', budget: 220, bidding: 'MANUAL_CPC', targetRoas: null, cost: 6200, clicks: 3100, conversions: 44, value: 51800, profit: 23840, pno: 0.12, targetPno: 0.08 },
      { system: 'google', account: '1234567890', market: 'cz', id: '1', name: 'PMax – celý katalog CZ', type: 'PERFORMANCE_MAX', status: 'ENABLED', budget: 1100, bidding: 'MAXIMIZE_CONVERSION_VALUE', targetRoas: 6, cost: 31200, clicks: 9800, conversions: 188, value: 246000, profit: 111480, pno: 0.127, targetPno: 0.08 },
      { system: 'google', account: '1234567890', market: 'cz', id: '2', name: 'Vyhledávání – Kšandy', type: 'SEARCH', status: 'ENABLED', budget: 250, bidding: 'TARGET_ROAS', targetRoas: 7, cost: 7400, clicks: 2100, conversions: 41, value: 58900, profit: 26760, pno: 0.126, targetPno: 0.08 },
      { system: 'google', account: '2345678901', market: 'sk', id: '3', name: 'Vyhľadávanie – Motýliky a kravaty', type: 'SEARCH', status: 'ENABLED', budget: 200, bidding: 'MAXIMIZE_CONVERSION_VALUE', targetRoas: null, cost: 6100, clicks: 1900, conversions: 33, value: 41200, profit: 17800, pno: 0.148, targetPno: 0.08 },
      { system: 'google', account: '1234567890', market: 'cz', id: '4', name: 'Nákupy – Ponožky', type: 'SHOPPING', status: 'ENABLED', budget: 120, bidding: 'MANUAL_CPC', targetRoas: null, cost: 3900, clicks: 1500, conversions: 6, value: 5400, profit: -768, pno: 0.722, targetPno: 0.08 },
      { system: 'google', account: '1234567890', market: 'cz', id: '5', name: 'Brand', type: 'SEARCH', status: 'PAUSED', budget: 50, bidding: 'MANUAL_CPC', targetRoas: null, cost: 1000, clicks: 600, conversions: 13, value: 15500, profit: 7990, pno: 0.065, targetPno: 0.08 }
    ],
    'ads:products': (function () {
      var segs = ['hvezdy', 'hvezdy', 'pracanti', 'pracanti', 'pracanti', 'zrouti', 'spici', 'novinky', 'doprodej', 'pracanti', 'zrouti', 'spici'];
      var nazvy = ['Bordó pánské široké kšandy', 'Tmavě modrý motýlek s kapesníčkem', 'Béžová pletená kravata',
        'Černé kožené kšandy na háčky', 'Svatební regata s kapesníčkem', 'Ponožky PIVO a CHMEL', 'Smaragdový motýlek se vzorem',
        'Lněný motýlek přírodní', 'Bordó manžetové knoflíčky', 'Šedé úzké kšandy', 'Ponožky Dýmka', 'Hedvábná kravata modrá'];
      var why = { hvezdy: 'Zisk po reklamě 9 870 Kč — mezi nejlepšími.', pracanti: 'Prodává se se ziskem 3 310 Kč.',
        zrouti: '84 kliků za 1 120 Kč a žádný prodej — při běžném poměru by měl prodat 2×.', spici: 'Jen 40 zobrazení — reklama ho skoro neukazuje.',
        novinky: 'V katalogu 12 dní — ochranná doba, data ještě nejsou.', doprodej: 'Skladem 2 ks — brzy dojde.' };
      var rows = [];
      for (var i = 0; i < 60; i++) {
        var sg = segs[i % segs.length];
        var cost = sg === 'spici' ? 12 + i : Math.round(2400 / (1 + i * 0.25));
        var profit = sg === 'zrouti' ? -Math.round(cost * 0.8) : sg === 'spici' ? 0 : Math.round(cost * (sg === 'hvezdy' ? 4 : 1.4));
        rows.push({ code: 'P' + (100 + i), title: nazvy[i % nazvy.length] + (i >= nazvy.length ? ' ' + (i + 1) : ''), image: null,
          category: 'Kšandy', segment: sg, why: why[sg], margin: 0.45 + (i % 5) * 0.08, marginEstimated: i % 7 === 0,
          stock: sg === 'doprodej' ? 2 : 4 + (i % 30), cost: cost, clicks: Math.round(cost / 3), impressions: cost * 30,
          conversions: sg === 'zrouti' || sg === 'spici' ? 0 : 3, value: profit + cost, profit: profit,
          pno: profit + cost > 0 ? cost / (profit + cost) : null, breakEven: 0.45 + (i % 5) * 0.08, targetPno: 0.1, sold: (i * 7) % 11 });
      }
      return { from: '2026-10-21', to: '2026-11-19', rows: rows,
        counts: { hvezdy: 38, pracanti: 214, zrouti: 12, spici: 611, novinky: 27, doprodej: 44, vyprodano: 429 },
        unmatched: [{ itemId: 'ps99old', cost: 120 }] };
    })(),
    'ads:seasons': (function () {
      var idx = [];
      for (var w = 0; w < 53; w++) {
        var v = 1 + 0.15 * Math.sin(w / 4) + (w >= 4 && w <= 7 ? 0.35 : 0) + (w >= 46 && w <= 50 ? 0.5 + (w - 46) * 0.15 : 0) - (w >= 28 && w <= 32 ? 0.3 : 0);
        idx.push(Math.round(v * 100) / 100);
      }
      var kat = idx.map(function (v, w) { return Math.round((v + (w >= 18 && w <= 37 ? 0.3 : -0.1)) * 100) / 100; });
      return {
        today: '2026-11-21', index: idx, weeks: 104, years: [2024, 2025],
        categories: [{ name: 'Kšandy', index: kat }, { name: 'Motýlky', index: idx }],
        events: [
          { id: 'black-friday-2026', name: 'Black Friday', start: '2026-11-20', peak: '2026-11-27', end: '2026-11-30',
            note: 'Čtvrtý pátek v listopadu až Cyber Monday. Lidé srovnávají ceny — pomáhá sleva v reklamě i na webu.',
            uplift: 1.42, fromHistory: true, planned: 0, running: true },
          { id: 'vanoce-2026', name: 'Vánoce', start: '2026-11-28', peak: '2026-12-12', end: '2026-12-19',
            note: 'Nejsilnější období roku. Po 19. 12. už většina zásilek pod stromeček nedojde — rozpočty dolů.',
            uplift: 1.78, fromHistory: true, planned: 6, running: false },
          { id: 'plesy-2027', name: 'Plesová sezóna', start: '2027-01-05', peak: '2027-01-31', end: '2027-02-25',
            note: 'Motýlky, kšandy a kapesníčky k obleku. Nejvíc se nakupuje týden až dva před plesem.',
            uplift: 1.31, fromHistory: true, planned: 0, running: false },
          { id: 'valentyn-2027', name: 'Valentýn', start: '2027-02-01', peak: '2027-02-10', end: '2027-02-12',
            note: 'Dárky pro muže. Po 11. 2. už zásilka do 14. 2. nemusí dojít — rozpočet se pak vrací.',
            uplift: 1.3, fromHistory: false, planned: 0, running: false }
        ]
      };
    })(),
    'ads:seasonPlan': {
      eventId: 'plesy-2027', uplift: 1.31, saved: 0,
      steps: [
        { date: '2026-12-28', kind: 'budget-up', system: 'google', title: 'Plesová sezóna: přidat rozpočet PMax – celý katalog CZ 1 100 Kč → 1 320 Kč denně (od 28. 12.)', plain: '' },
        { date: '2027-01-01', kind: 'budget-up', system: 'google', title: 'Plesová sezóna: přidat rozpočet PMax – celý katalog CZ 1 320 Kč → 1 441 Kč denně (od 1. 1.)', plain: '' },
        { date: '2027-01-05', kind: 'budget-up', system: 'sklik', title: 'Plesová sezóna: přidat rozpočet Zboží.cz – celý katalog 220 Kč → 264 Kč denně (od 5. 1.)', plain: '' },
        { date: '2027-02-26', kind: 'budget-down', system: 'google', title: 'Plesová sezóna: ubrat rozpočet PMax – celý katalog CZ 1 441 Kč → 1 153 Kč denně (od 26. 2.)', plain: '' }
      ],
      notes: ['„Nákupy – Ponožky" teď nedrží cíl (PNO 72,2 % při cíli 15 %) — v sezóně by prodělala víc.']
    },
    'ads:seasonDrop': 6,
    'ads:report': (function () {
      var camp = function (sys, id, name, profit, pno) { return { system: sys, account: '', market: 'cz', id: id, name: name, type: 'SEARCH',
        status: 'ENABLED', budget: 100, bidding: 'MANUAL_CPC', targetRoas: null, cost: 2000, clicks: 100, conversions: 10, value: 20000,
        profit: profit, pno: pno, targetPno: 0.08 }; };
      var days = function (shift, k) {
        var out = [];
        for (var i = 0; i < 7; i++) {
          var date = new Date(Date.UTC(2026, 10, 9 + i + shift)).toISOString().slice(0, 10);
          var v = 1 + 0.3 * Math.sin(i + shift);
          out.push({ date: date, orders: Math.round(15 * v * k), revenue: Math.round(17000 * v * k), profit: Math.round(9200 * v * k),
            cost: Math.round(1650 + 200 * Math.cos(i)), conversions: Math.round(10 * v) });
        }
        return out;
      };
      var series = function (cost, value) {
        return days(0, 1).map(function (d, i) { return { date: d.date, cost: Math.round(cost * (1 + 0.2 * Math.sin(i))), value: Math.round(value * (1 + 0.35 * Math.cos(i))) }; });
      };
      var prod = function (code, title, profit, cost) { return { code: code, title: title, image: null, category: 'Kšandy', segment: 'hvezdy',
        why: '', margin: 0.7, marginEstimated: false, stock: 4, cost: cost, clicks: 20, impressions: 900, conversions: 3, value: 4000,
        profit: profit, pno: 0.1, breakEven: 0.7, targetPno: 0.2, sold: 5 }; };
      return {
        kind: 'week', offset: 0, label: 'Týden 9.–15. 11. 2026', from: '2026-11-09', to: '2026-11-15', prevFrom: '2026-11-02', prevTo: '2026-11-08',
        market: 'all', target: 0.5,
        overview: {
          from: '2026-11-09', to: '2026-11-15', days: 7, market: 'all',
          markets: [{ market: 'cz', revenue: 104000, cost: 9600, profitAfterAds: 52300, pno: 0.092, targetPno: 0.08 },
            { market: 'sk', revenue: 17000, cost: 2100, profitAfterAds: -300, pno: 0.124, targetPno: 0.06 }],
          profitAfterAds: { value: 52000, prev: 47800 }, revenue: { value: 121000, prev: 112400 }, cost: { value: 11700, prev: 10900 },
          orders: { value: 109, prev: 101 }, profitShare: 0.43, shopPno: 0.097, margin: 0.58, targetPno: 0.08,
          systems: [
            { system: 'google', connected: true, cost: 9500, value: 71000, conversions: 60, profit: 31700, pno: 0.134, targetPno: 0.08, daily: [] },
            { system: 'sklik', connected: true, cost: 1400, value: 11800, conversions: 10, profit: 5400, pno: 0.119, targetPno: 0.08, daily: [] },
            { system: 'meta', connected: true, cost: 800, value: 4200, conversions: 3, profit: 1600, pno: 0.19, targetPno: 0.08, daily: [] }],
          daily: days(0, 1), alerts: [], estimatedOrders: 12
        },
        best: [camp('google', '1', 'PMax – celý katalog CZ', 24800, 0.12), camp('sklik', '9001', 'Zboží.cz – celý katalog', 5400, 0.119)],
        worst: [camp('google', '5', 'Nákupy – Ponožky', -768, 0.72), camp('meta', '120', 'Advantage+ nákupy – kšandy', 1600, 0.19)],
        stars: [prod('K1', 'Bordó pánské široké kšandy', 3200, 400), prod('M2', 'Tmavě modrý motýlek', 2100, 300)],
        eaters: [prod('P9', 'Ponožky veselé – lama', -320, 320)],
        changes: [{ at: '2026-11-12T03:10:00Z', title: 'Přidat rozpočet: PMax – celý katalog CZ 1 100 Kč → 1 320 Kč denně', device: 'MacBook Patrik', verdict: 'pending', reverted: false }],
        stats: { applied: 1, autopilot: 0, dismissed: 2, open: 4 },
        findings: [
          { kind: 'up', text: 'Zisk po reklamě vzrostl o 8,8 % proti předchozímu období.', basis: '52 000 Kč proti 47 800 Kč' },
          { kind: 'watch', text: 'Pod cílem: po reklamě zůstalo 43 % z obratu, cíl je 50 %.', basis: 'zisk po reklamě 52 000 Kč z obratu 121 000 Kč' },
          { kind: 'down', text: 'Trh SK po reklamě prodělal.', basis: 'zisk po reklamě −300 Kč, útrata 2 100 Kč' }],
        summary: '',
        story: { tone: 'mixed', headline: 'Týden se smíšeným výsledkem: zisk po reklamě 52 000 Kč (+8,8 % proti předchozímu), 43 % z obratu při cíli 50 %.',
          why: ['Trh SK po reklamě prodělal.', 'Pod cílem: po reklamě zůstalo 43 % z obratu, cíl je 50 %.', 'Zisk po reklamě vzrostl o 8,8 % proti předchozímu období.'],
          next: ['Kampaň „Nákupy – Ponožky" prodělala −768 Kč — zeptej se poradce, jestli ubrat rozpočet nebo zpřísnit cíl.',
            'Trh SK po reklamě prodělal — zkontroluj jeho kampaně a cílové PNO.', 'Projdi 4 čekající návrhy v záložce Návrhy.'] },
        prevDaily: days(-7, 0.9),
        all: [
          Object.assign(camp('google', '1', 'PMax – celý katalog CZ', 24800, 0.12), { cost: 6400, value: 52000, prevProfit: 21000, prevCost: 6100, series: series(900, 7400) }),
          Object.assign(camp('sklik', '9001', 'Zboží.cz – celý katalog', 5400, 0.119), { cost: 1400, value: 11800, prevProfit: 5900, prevCost: 1300, series: series(200, 1700) }),
          Object.assign(camp('meta', '120', 'Advantage+ nákupy – kšandy', 1600, 0.19), { cost: 800, value: 4200, prevProfit: null, prevCost: 0, series: series(110, 600) }),
          Object.assign(camp('google', '5', 'Nákupy – Ponožky', -768, 0.72), { cost: 900, value: 1250, prevProfit: -300, prevCost: 700, series: series(130, 180) })]
      };
    })(),
    'ads:reportSummary': '- Zisk po reklamě **52 000 Kč**, o 9 % víc než týden předtím.\n- Slovensko prodělalo — zvaž ubrat rozpočet.',
    'ads:reportPdf': null,
    'ads:newCampaign': { id: 'n1', fingerprint: 'campaign-new|google|1234567890|hvezdy', kind: 'campaign-new', system: 'google',
      market: 'cz', targetId: '1234567890', targetName: 'Quentino · Hvězdy · CZ (Nákupy)', title: 'Nová kampaň', plain: '', why: '',
      impact: 0, confidence: 3, ops: [], status: 'open', snoozeUntil: '', error: '', createdAt: '', updatedAt: '', decidedBy: '' },
    'ads:metaConnect': [
      { id: 'act_1234567', name: 'Quentino Meta', currency: 'CZK', active: true },
      { id: 'act_7654321', name: 'Starý účet', currency: 'EUR', active: false }],
    'ads:ask': (function () {
      var answer = 'Za posledních 30 dní je **zisk po reklamě 48 %** z obratu — cíl je 50 %, chybí zhruba 10 000 Kč.\n\n'
        + '### Co brzdí\n- **Nákupy – Ponožky** utrácí 72 Kč ze 100 Kč tržby, ale na ponožkách vyděláme jen 55 Kč.\n'
        + '- Slovensko má PNO (podíl nákladů na reklamu z tržby) 11,5 % při cíli 6 %.\n\n'
        + '### Co udělat\n1. Ubrat rozpočet Ponožkám o 20 %.\n2. Na Slovensku přísnější cíl návratnosti.\n\n'
        + 'Návrhy najdeš pod odpovědí i v záložce Návrhy.';
      var prop = { id: '1', fingerprint: 'budget-down|google|5|chat|ab', kind: 'budget-down', system: 'google', market: 'cz',
        targetId: '5', targetName: 'Nákupy – Ponožky', title: 'Ubrat rozpočet: Nákupy – Ponožky 120 Kč → 96 Kč denně',
        plain: 'Ponožky prodělávají — ubrat 24 Kč denně, dokud se nezlepší.', why: 'Z poradce', impact: 0, confidence: 1,
        ops: [{ kind: 'budget', campaignId: '5', budgetId: '9', from: 120, to: 96 }], status: 'open', snoozeUntil: '', error: '',
        createdAt: '', updatedAt: '', decidedBy: '' };
      var turns = [
        { role: 'user', text: 'Jak si stojíme proti cíli za posledních 30 dní a co nás nejvíc brzdí?' },
        { role: 'assistant', text: answer, steps: ['Přehled období', 'Kampaně', 'Návrhy změn'], proposals: [prop], plans: ['plan-1'],
          notes: ['„Brand" má sdílený rozpočet — změna by se týkala i jiných kampaní, proto ji nenavrhuji.'] }];
      return { chat: { id: 'c1', title: 'Jak si stojíme proti cíli', turns: turns, createdAt: '', updatedAt: new Date().toISOString() },
        answer: answer, proposals: [prop], notes: turns[1].notes };
    })(),
    'ads:plans': (function () {
      var d = function (n) { var x = new Date(Date.now() + n * 864e5); return x.toISOString().slice(0, 10); };
      var img = function (c) { return 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="' + c + '"/><path d="M10 25 L40 45 L70 25 L70 55 L40 40 L10 55Z" fill="#fff" opacity=".85"/></svg>'); };
      var camp = function (o) { return Object.assign({ key: 'k', system: 'google', type: 'shopping', name: '', market: 'cz', budgetDay: 300, troas: 0, role: '', why: '',
        keywords: [], negatives: [], headlines: [], descriptions: [], finalUrl: 'https://www.quentino.cz/darky/', primaryText: '', audience: '',
        supported: true, note: '', status: 'planned', externalId: '', extra: {}, error: '' }, o); };
      return [{
        id: 'plan-1', chatId: 'c1', createdAt: new Date().toISOString(), updatedAt: '', status: 'draft', name: 'Vánoce 2026',
        brief: 'Kampaň na Vánoce na kšandy a motýlky, hlavně Meta.',
        summary: 'Vánoční dárky od 5. do 20. 12.: hlavní prodej přes Nákupy Googlu (vybrané kšandy a motýlky mají ROAS 6,3×), dárkové dotazy ve Vyhledávání a na Seznamu, na Metě nové publikum podobné zákazníkům a připomenutí košíku.',
        start: d(3), end: d(18), market: 'cz',
        products: { label: 'vanoce-2026', codes: ['PS120SR', 'PMVZBA03'], categories: ['Kšandy', 'Motýlky'], count: 64,
          sample: ['#7b1e2b', '#1d3557', '#2a9d8f', '#e9c46a', '#264653', '#9b2226', '#6d597a', '#386641'].map(function (c, i) { return { code: 'P' + i, title: 'Produkt ' + (i + 1), image: img(c) }; }),
          history: { cost: 18400, value: 116000, roas: 6.3, orders: 152 } },
        campaigns: [
          camp({ key: 'k1', name: 'Vánoce 2026 – Nákupy', budgetDay: 650, troas: 5, role: 'hlavní prodej', why: 'Vybrané produkty vrátily za 90 dní 6,3× útratu — tady je nejvíc zisku. Cíl 500 % drží zisk po reklamě nad 40 %.' }),
          camp({ key: 'k2', type: 'search', name: 'Vánoce 2026 – Dárky (Vyhledávání)', budgetDay: 250, role: 'dárkové dotazy', why: 'Lidé hledají „dárek pro muže" a „kšandy dárek" — 2 400 hledání měsíčně, zatím na ně nemáme reklamu.',
            keywords: [{ text: 'kšandy dárek', match: 'PHRASE' }, { text: 'dárek pro muže kšandy', match: 'PHRASE' }, { text: 'motýlek dárek', match: 'EXACT' }],
            negatives: ['zdarma', 'bazar', 'návod'], headlines: ['Kšandy jako dárek', 'Doručíme do Vánoc', 'Přes 300 vzorů skladem'],
            descriptions: ['Ručně šité kšandy a motýlky v dárkové krabičce. Objednejte do 18. 12. a doručíme do Vánoc.', 'Vrácení do 30 dní.'] }),
          camp({ key: 'k3', system: 'sklik', type: 'sklik-search', name: 'Vánoce 2026 – Seznam', budgetDay: 150, role: 'Seznam', why: 'Na Seznamu hledá kšandy čtvrtina lidí; ROAS Skliku 4,1×.',
            keywords: [{ text: 'kšandy', match: 'PHRASE' }], headlines: ['Kšandy na Vánoce', 'Doručíme včas'], descriptions: ['Dárek, který potěší — v krabičce.'] }),
          camp({ key: 'k4', system: 'meta', type: 'meta-sales', name: 'Vánoce 2026 – Meta prodej', budgetDay: 300, role: 'noví zákazníci', why: 'Karusel s 10 nejprodávanějšími dárky na lidi podobné zákazníkům.', primaryText: 'Hledáte dárek pro muže? Kšandy a motýlky v dárkové krabičce — doručíme do Vánoc. 🎁', audience: 'pod' }),
          camp({ key: 'k5', system: 'meta', type: 'meta-remarketing', name: 'Vánoce 2026 – Připomenutí košíku', budgetDay: 120, role: 'připomenutí', why: 'Košík bez nákupu za 30 dní: ~1 800 lidí. Nejlevnější prodej.', primaryText: 'Ještě to stihnete — doručíme do Vánoc.', audience: 'kosik' }),
          camp({ key: 'k6', type: 'pmax', name: 'Performance Max', budgetDay: 200, supported: false, note: 'Typ „pmax" aplikace zakládat neumí — Nákupy, Vyhledávání a prodejní kampaně Mety ano.' })
        ],
        audiences: [
          { key: 'kosik', system: 'meta', kind: 'cart', name: 'Quentino · Košík bez nákupu 30 d', days: 30, why: 'připomenutí', supported: true, note: '', status: 'planned', externalId: '', error: '' },
          { key: 'pod', system: 'meta', kind: 'lookalike', name: 'Quentino · Podobní zákazníkům 1 %', days: 0, why: 'akvizice', supported: true, note: '', status: 'planned', externalId: '', error: '' },
          { key: 'kup', system: 'ga4', kind: 'buyers', name: 'Quentino · Zákazníci 540 d', days: 540, why: 'vyloučit', supported: true, note: '', status: 'planned', externalId: '', error: '' }
        ],
        changes: [
          { from: 'hlavně Meta', to: 'Hlavní prodej přes Nákupy Googlu, Meta jako doplněk', why: 'Nákupy mají u těchto produktů ROAS 6,3×, Meta 2,1× — stejné peníze tam přinesou trojnásobek.' },
          { from: 'do 24. 12.', to: 'konec 20. 12.', why: 'Poslední den, kdy zboží dorazí do Vánoc (garance na webu do 18. 12. + 2 dny rezerva).' }
        ],
        risks: ['Kšandy PS120SR mají skladem jen 4 kusy — při výprodeji je feed sám vyřadí.'],
        forecast: { cost: 23520, revenue: 131000, profit: 41800, orders: 187, basis: 'Kontrola z dat: ROAS vybraných produktů 6.3× (posledních 90 dní) × náklady 23 520 Kč → obrat ~148 000 Kč.' },
        autoStart: true, steps: []
      }];
    })(),
    'ads:audiences': [
      { system: 'ga4', kind: 'cart', name: 'Quentino · Košík bez nákupu 30 d', days: 30, why: 'x', connected: true, exists: true, externalId: '1', error: '' },
      { system: 'ga4', kind: 'viewers', name: 'Quentino · Prohlíželi produkty 14 d', days: 14, why: 'x', connected: true, exists: false, externalId: '', error: '' },
      { system: 'ga4', kind: 'visitors', name: 'Quentino · Návštěvníci webu 90 d', days: 90, why: 'x', connected: true, exists: false, externalId: '', error: '' },
      { system: 'ga4', kind: 'buyers', name: 'Quentino · Zákazníci 540 d', days: 540, why: 'x', connected: true, exists: true, externalId: '2', error: '' },
      { system: 'meta', kind: 'cart', name: 'Quentino · Košík bez nákupu 30 d', days: 30, why: 'x', connected: true, exists: false, externalId: '', error: '' },
      { system: 'meta', kind: 'lookalike', name: 'Quentino · Podobní zákazníkům 1 %', days: 0, why: 'x', connected: true, exists: false, externalId: '', error: '' },
      { system: 'sklik', kind: 'cart', name: 'Quentino · Košík bez nákupu 30 d', days: 30, why: 'x', connected: false, exists: false, externalId: '', error: '' },
      { system: 'sklik', kind: 'visitors', name: 'Quentino · Návštěvníci webu 90 d', days: 90, why: 'x', connected: false, exists: false, externalId: '', error: '' }
    ],
    'ads:audienceCreate': '9',
    'ads:mergado': { shopId: '5', projects: [{ id: '21', name: 'Google CZ', url: '' }, { id: '22', name: 'Heureka CZ', url: '' }], hasToken: true, lastError: '' },
    'ads:mergadoProjects': [{ id: '21', name: 'Google CZ', url: '', produktu: 1200, skrytych: 40, zmenaDat: new Date().toISOString(), synchronizace: '', testovaci: false, vypnuty: false, chyba: '' }],
    'ads:chats': [{ id: 'c0', title: 'Plán na Vánoce', updatedAt: new Date(Date.now() - 86400e3).toISOString(), turns: 4 }],
    'ads:chat': { id: 'c0', title: 'Plán na Vánoce', turns: [{ role: 'user', text: 'Plán na Vánoce?' }, { role: 'assistant', text: 'Hotovo.' }], createdAt: '', updatedAt: '' },
    'ads:proposals': (function () {
      var now = new Date().toISOString();
      var p = function (id, kind, title, why, impact, conf, ops) {
        return { id: id, fingerprint: kind + '|google|' + id, kind: kind, system: 'google', targetId: id, targetName: '',
          market: id === '4' ? 'sk' : (kind === 'exclude' ? '' : 'cz'),
          plain: kind === 'budget-up'
            ? 'Kampaň „PMax – celý katalog CZ" vydělává, ale každý den jí dojdou peníze dřív, než den skončí — zbytek dne ji pak Google přestane ukazovat a zákazníci, kteří by nakoupili, ji neuvidí. Návrh: přidat 220 Kč denně.'
            : kind === 'negatives'
              ? 'Lidé hledali věci se slovy „bazar", „návod", „použité", „zdarma", klikli na reklamu, ale nic nekoupili — za měsíc to stálo 1 420 Kč. Návrh: u hledání s těmito slovy reklamu už neukazovat.'
              : '',
          title: title, why: why, impact: impact, confidence: conf, ops: ops, status: 'open', snoozeUntil: '', error: '',
          createdAt: now, updatedAt: now, decidedBy: '' };
      };
      return {
        open: [
          p('1', 'budget-up', 'Přidat rozpočet: PMax – celý katalog CZ 1 100 Kč → 1 320 Kč denně',
            'Kampaň brzdí rozpočet a má PNO 12,7 % při cíli 15 % (188 konverzí za 30 dní). Další koruna vydělá méně než průměrná — odhad počítá s PNO 17,1 %.',
            9800, 4, [{ kind: 'budget', campaignId: '1', budgetId: '77', from: 1100, to: 1320 }]),
          p('2', 'negatives', 'Vyloučit 4 slova v kampani Vyhledávání – Kšandy',
            'Dotazy s „bazar", „návod", „použité", „zdarma" stály za 30 dní 1 420 Kč bez jediné objednávky. Slova z názvů produktů a z dotazů, které prodaly, se nevylučují nikdy.',
            1280, 3, [
              { kind: 'negative', campaignId: '2', text: 'bazar', match: 'PHRASE', cost: 520, clicks: 88 },
              { kind: 'negative', campaignId: '2', text: 'návod', match: 'PHRASE', cost: 410, clicks: 71 },
              { kind: 'negative', campaignId: '2', text: 'použité', match: 'PHRASE', cost: 300, clicks: 64 },
              { kind: 'negative', campaignId: '2', text: 'zdarma', match: 'PHRASE', cost: 190, clicks: 66 }]),
          p('3', 'exclude', 'Vyřadit 12 žroutů z produktových kampaní na 30 dní',
            'Za 30 dní stály 2 900 Kč a na zisku po reklamě skončily na −1 150 Kč. Vyřazení jde přes doplňkový feed (custom_label_2 = vyradit); po 30 dnech se vrátí samy a dostanou novou šanci.',
            1150, 2, [{ kind: 'exclude', codes: ['PZ01', 'PZ02', 'PZ03', 'PZ04', 'PZ05', 'PZ06', 'PZ07', 'PZ08', 'PZ09', 'PZ10', 'PZ11', 'PZ12'], days: 30 }]),
          p('4', 'roas-up', 'Přísnější cíl: Nákupy – Ponožky cílové ROAS 400 % → 460 %',
            'PNO 72,2 % je nad cílem 15 % (marže 65 % − požadovaný zisk). Na cíl by bylo potřeba ROAS 807 %; krok je omezený na 15 %, aby se chytré nabízení nerozhodilo.',
            -420, 1, [{ kind: 'troas', campaignId: '4', field: 'maximize_conversion_value', from: 4, to: 4.6 }])
        ],
        waiting: [],
        planned: [Object.assign(p('7', 'budget-up', 'Přidat rozpočet: PMax – celý katalog CZ 1 100 Kč → 1 320 Kč denně (od 1. 12.)', '', 0, 1,
            [{ kind: 'budget', campaignId: '1', budgetId: '77', from: 1100, to: 1320 }]),
          { fingerprint: 'budget-up|google|1|chat|ab12', status: 'snoozed', snoozeUntil: '2026-12-01',
            plain: 'Začátek prosince je nejsilnější na dárky — přidat rozpočet, dokud lidé nakupují s časovou rezervou.' })],
        decided: [Object.assign(p('9', 'budget-down', 'Ubrat rozpočet: Brand 80 Kč → 64 Kč denně', '', 300, 1, []), { status: 'dismissed' })],
        changes: [
          { id: 'c1', proposalId: 'x', revertOf: '', kind: 'roas-up', system: 'google', targetId: '3', targetName: 'Motýlky',
            title: 'Přísnější cíl: Vyhledávání – Motýlky a kravaty cílové ROAS 500 % → 575 %', ops: [], undo: [{ kind: 'troas' }],
            at: new Date(Date.now() - 20 * 86400e3).toISOString(), device: 'MacBook Patrik (1a2b3c4d)',
            evaluation: { before: 410, after: 486, days: 14, verdict: 'better' } },
          { id: 'c2', proposalId: 'y', revertOf: '', kind: 'negatives', system: 'google', targetId: '2', targetName: 'Kšandy',
            title: 'Vyloučit 3 slova v kampani Vyhledávání – Kšandy', ops: [], undo: [{ kind: 'negative-remove' }],
            at: new Date(Date.now() - 3 * 86400e3).toISOString(), device: 'MacBook Pro kancelář (9f8e7d6c)' }
        ],
        dataDays: 90,
        track: { evaluated: 5, better: 4 },
        generatedAt: new Date(Date.now() - 5 * 3600e3).toISOString(),
        excluded: [{ code: 'PS99', until: '2026-12-15' }, { code: 'PZ00', until: '2026-12-15' }]
      };
    })(),
    // Trezor sdíleného nastavení — odemčený, sdílí se nastavení i klíče
    'vault:status': { unlocked: true, exists: true, mismatch: false, lastAt: new Date(Date.now() - 60e3).toISOString(),
      lastResult: 'nastavení aktuální', counts: { plain: 142, secret: 14 } },
    'vault:reveal': 'ukazkove-heslo-trezoru',
    'ads:ship': [
      { name: 'Zásilkovna Z-Box', orders: 812, paidAvg: 57, cost: 62, guessed: true },
      { name: 'PPL ParcelBox', orders: 344, paidAvg: 57, cost: 62, guessed: true },
      { name: 'PPL – doručení na adresu', orders: 120, paidAvg: 82, cost: 95, guessed: false },
      { name: 'E-mailem', orders: 41, paidAvg: 0, cost: 0, guessed: true }
    ],
    // Texty na webu — plán s běžící, chystanou a doběhlou změnou
    'webtexts:state': (function () {
      var den = 86400000;
      var ted = Date.now();
      var mistni = function (ms) {
        var d = new Date(ms);
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
          + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      };
      var zmena = function (id, name, odMs, doMs, extra) {
        return Object.assign({
          id: id, name: name, from: mistni(odMs), to: mistni(doMs),
          fromMs: odMs, toMs: doMs, off: false,
          product: { on: false, one: { cz: '', sk: '', en: '' }, above: { cz: '', sk: '', en: '' },
            header: { cz: '', sk: '', en: '' }, hideHeader: false,
            ship: { cz: '', sk: '', en: '' }, delivery: { cz: '', sk: '', en: '' },
            pickup: { cz: '', sk: '', en: '' }, shipFrom: '',
            hideShip: false, hideDelivery: false, hidePickup: false, below: { cz: '', sk: '', en: '' } },
          topbar: { on: false, text: { cz: '', sk: '', en: '' } },
          links: { on: false, mode: 'add', items: [] },
          button: { on: false, text: { cz: '', sk: '', en: '' } }
        }, extra);
      };
      return {
        config: { url: 'https://xyzabc.supabase.co', hasKey: true, bucket: 'web',
          path: 'quentino-texty.json', ttl: 300, ready: true,
          publicUrl: 'https://xyzabc.supabase.co/storage/v1/object/public/web/quentino-texty.json' },
        plans: [
          zmena('a', 'Dovolená 1.–7. 7.', ted - 2 * den, ted + 3 * den, {
            product: { on: true, one: { cz: '', sk: '', en: '' }, above: { cz: '', sk: '', en: '' },
              header: { cz: '', sk: '', en: '' }, hideHeader: false,
              ship: { cz: 'až **8. 7.**, máme dovolenou', sk: '', en: '' },
              delivery: { cz: '', sk: '', en: '' }, pickup: { cz: '', sk: '', en: '' },
              shipFrom: mistni(ted + 3 * den).slice(0, 10),
              hideShip: false, hideDelivery: false, hidePickup: true, below: { cz: '', sk: '', en: '' } },
            topbar: { on: true, text: { cz: '🏖️ Dovolená do 7. 7. • Objednávky odesíláme hned poté', sk: '', en: '' } },
            button: { on: true, text: { cz: 'Objednávku odešleme 8. 7., doprava zdarma zůstává', sk: '', en: '' } }
          }),
          zmena('b', 'Black Friday', ted + 20 * den, ted + 24 * den, {
            links: { on: true, mode: 'replace', items: [
              { text: { cz: '🔥 Black Friday: sleva 25 % na vše', sk: '', en: '' },
                href: { cz: 'https://www.quentino.cz/black-friday', sk: '', en: '' }, blank: false }
            ] }
          }),
          zmena('c', 'Velikonoce', ted - 40 * den, ted - 36 * den, {
            topbar: { on: true, text: { cz: '🐣 Velikonoce: expedujeme až v úterý', sk: '', en: '' } }
          })
        ],
        season: { on: true, fromDay: 1, fromMonth: 12, toDay: 18, toMonth: 12,
          text: { cz: '', sk: '', en: '' } },
        /* Odznaky u dopravců v košíku — jeden běžící vánoční */
        badges: [{ id: 'odz1', name: 'Vánoce 2026', off: false,
          text: { cz: '🎄 Doručíme do Vánoc', sk: '🎄 Doručíme do Vianoc', en: '' },
          note: { cz: 'při objednání do 19. 12.', sk: '', en: '' },
          look: 'vanoce', bg: '#b91c1c', fg: '#ffffff', carriers: ['2', '16', '17'],
          when: 'vzdy', from: '', to: '', fromMs: 0, toMs: 0, fromDay: 1, fromMonth: 12, toDay: 18, toMonth: 12 }],
        carriers: [
          { id: '2', name: 'PPL', logo: '', countries: ['cz'], typ: 'Vlastní', cena: '99 CZK' },
          { id: '21', name: 'PPL Parcelshop', logo: '', countries: ['cz'], typ: 'PPL', cena: '69 CZK' },
          { id: '16', name: 'Zásilkovna Výdejní místo', logo: '', countries: ['cz'], typ: 'Zásilkovna', cena: '99 CZK' },
          { id: '17', name: 'Zásilkovna Z-Box', logo: '', countries: ['cz'], typ: 'Zásilkovna', cena: '99 CZK' },
          { id: '11', name: 'Balíkovna', logo: '', countries: ['cz'], typ: 'Balíkovna', cena: '79 CZK' },
          { id: '44', name: 'PPL / DHL International', logo: '', countries: [], typ: 'Vlastní', cena: '220 CZK' }
        ],
        publishedAt: new Date(ted - 3600000).toISOString(),
        dirty: false,
        error: '',
        script: '<script>\n/* Quentino — texty o doručení */\n(function () {\n  var SOURCE = "https://xyzabc.supabase.co/storage/v1/object/public/web/quentino-texty.json";\n  /* … */\n})();\n<\/script>'
      };
    })(),
    /*
     * Bannery — sada, která je zrovna na webu, a jedna chystaná. Jsou v ní
     * schválně všechny tři chytré druhy i efekt, protože přesně na nich se
     * v náhledu pozná, jestli skript na e-shopu ještě dělá, co má.
     */
    'banners:state': (function () {
      var den = 86400000;
      var ted = Date.now();
      var mistni = function (ms) {
        var d = new Date(ms);
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
          + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      };
      var text = function (cz) { return { cz: cz || '', sk: '', en: '' }; };
      /*
       * Ikonka složená z ověřených tvarů — totéž, co vrací "banners:icon".
       * Zapsaná napevno v base64: stub běží v okně prohlížeče, kde žádný
       * "Buffer" není.
       */
      var IKONKA = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMDAwMDAwIiBzdHJva2Utd2lkdGg9IjEuNSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBkPSJNMTAgMyBMMTQgMyBMMTMgOSBMMTYgMTggTDEyIDIxIEw4IDE4IEwxMSA5IFoiLz48L3N2Zz4=';
      var banner = function (id, nadpis, smart, look, kicker) {
        return {
          id: id, name: '', off: false, ownLook: !!(look && look.ownLook),
          copy: {
            kicker: text(kicker), title: text(nadpis),
            text: text('Ručně šité, **skladem**'),
            button: text('Prohlédnout'), href: { cz: '/ksandy', sk: '', en: '' }
          },
          look: Object.assign({ style: 'overlay', image: '', video: '', bg: '#000000', fg: '#ffffff', overlay: 40,
            align: 'left', pos: 'bottom', focus: '50% 50%',
            font: 'shop', titleWeight: 400, titleSize: 100, caps: false,
            textWeight: 400, button: 'shop', radius: 0 }, look || {}),
          smart: Object.assign({ kind: 'none', until: '', untilMs: 0, code: '', emoji: '', effect: 'none' },
            smart || {})
        };
      };
      return {
        config: { url: 'https://xyzabc.supabase.co', hasKey: true, bucket: 'web',
          path: 'quentino-bannery.json', ttl: 300, ready: true,
          publicUrl: 'https://xyzabc.supabase.co/storage/v1/object/public/web/quentino-bannery.json' },
        sets: [
          { id: 's1', name: 'Podzimní sada', from: '', to: '', fromMs: 0,
            toMs: Number.MAX_SAFE_INTEGER, off: false,
            layout: 'quad', phone: 'grid', rotate: 6, ratio: 'auto', phoneRatio: 'auto',
            /* Sdílený vzhled sady — bannery bez výjimky si ho vezmou odtud */
            look: { fg: '#ffffff', overlay: 40, align: 'left', pos: 'bottom',
              font: 'shop', titleWeight: 400, titleSize: 100, caps: false,
              textWeight: 400, button: 'shop', radius: 0 },
            banners: [
              /* Jeden banner schválně vlastním písmem a obrysovým tlačítkem —
                 jinak by se v náhledu neověřilo, že se to vůbec projeví */
              banner('b1', 'Kšandy k obleku', null,
                { bg: '#111111', font: 'jost', titleWeight: 700, button: 'outline',
                  align: 'left', pos: 'bottom', ownLook: true }, 'Novinka'),
              /*
               * Odpočet do večera schválně: pod jeden den skript ukazuje
               * i vteřiny, takže je v náhledu vidět, že tiká. U víc dnů
               * se vteřiny neukazují — bylo by to blikání bez významu.
               */
              banner('b2', 'Motýlky ze sametu',
                { kind: 'countdown', until: mistni(ted + 3 * 3600000), untilMs: ted + 3 * 3600000,
                  emoji: '⏳', effect: 'pulse' },
                { bg: '#000000', align: 'center', caps: true, radius: 14, ownLook: true }, 'Končí brzy'),
              /* Jeden banner s videem na pozadí — jinak by se v náhledu
                 neověřilo, že se vrstva videa vůbec vykreslí a že do jeho
                 stažení zůstane vidět fotka pod ním */
              banner('b3', 'Sleva na kravaty',
                { kind: 'code', code: 'SLEVA10', emoji: '🏷️', effect: 'shine' },
                { bg: '#111111', button: 'fill',
                  video: 'https://cdn.example.test/quentino/ukazka.webm' }, 'Slevový kód'),
              banner('b4', 'Stihneme to pod stromeček',
                { kind: 'delivery', until: mistni(ted + 20 * den), untilMs: ted + 20 * den,
                  emoji: '❄️', effect: 'snow' },
                { bg: '#0b1a24', pos: 'middle', align: 'center', button: 'soft' }, 'Garance')
            ],
            /* Pruh kategorií pod bannerem — kvůli němu se ověřuje i on */
            /* Bloky pod bannerem — čtyři velké, jako je má e-shop dnes */
            highlights: {
              on: true, where: 'all', layout: 'mozaika', phone: 'carousel',
              ratio: 'auto', phoneRatio: 'auto', rotate: 0,
              look: { style: 'overlay', fg: '#ffffff', overlay: 45, align: 'left', pos: 'bottom',
                font: 'shop', titleWeight: 700, titleSize: 110, caps: true,
                textWeight: 400, button: 'shop', radius: 0 },
              banners: [
                banner('h1', 'Ženich & jeho parta', null, { bg: '#111111' }, 'Svatba'),
                banner('h2', 'Svatební stránky zdarma', null, { bg: '#1d2b33' }, 'Novinka'),
                /* Jeden blok schválně v jiné podobě — na něm se pozná, že volba podoby platí */
                banner('h3', 'Pro tátu a syna', null,
                  { bg: '#000000', style: 'under', ownLook: true }, 'Sety'),
                banner('h4', 'Tip na dárek', null, { bg: '#2a1e1e' }, 'Dárky')
              ]
            },
            links: { on: true, shape: 'circle', items: [
              /* Nakreslená ikonka (tak, jak ji vrací AI) — kvůli ní se měří,
                 že se v kolečku nenatáhne přes celou plochu jako fotka */
              { id: 'l1', image: IKONKA, emoji: '', text: text('Kravaty'),
                href: { cz: '/kravaty', sk: 'https://quentino.sk/kravaty', en: '' } },
              { id: 'l2', image: '', emoji: '🎀', text: text('Motýlky'),
                href: { cz: '/motylky', sk: '', en: '' } },
              { id: 'l3', image: '', emoji: '🧵', text: text('Kšandy'),
                href: { cz: '/ksandy', sk: '', en: '' } },
              /* Schválně dlouhý název: právě na něm se pozná, jestli se pruh
                 rozjíždí podle délky textu, nebo stojí ve stejných sloupcích */
              { id: 'l4', image: '', emoji: '🧦', text: text('Šle a Motýlek'),
                href: { cz: '/sle-a-motylek', sk: '', en: '' } }
            ] } },
          { id: 's2', name: 'Black Friday', from: mistni(ted + 20 * den), to: mistni(ted + 24 * den),
            fromMs: ted + 20 * den, toMs: ted + 24 * den, off: false,
            layout: 'wide', phone: 'wide', rotate: 0, ratio: 'auto', phoneRatio: 'auto',
            look: { fg: '#ffffff', overlay: 40, align: 'center', pos: 'middle',
              font: 'shop', titleWeight: 700, titleSize: 130, caps: false,
              textWeight: 400, button: 'shop', radius: 0 },
            banners: [banner('b5', 'Sleva 25 % na vše',
              { kind: 'countdown', until: mistni(ted + 24 * den), untilMs: ted + 24 * den,
                emoji: '🔥', effect: 'shine' },
              { bg: '#000000', align: 'center', pos: 'middle', titleSize: 130, titleWeight: 700 },
              'Black Friday')],
            links: { on: false, shape: 'circle', items: [] },
            highlights: { on: false, where: 'all', layout: 'mozaika', phone: 'carousel',
              ratio: 'auto', phoneRatio: 'auto', rotate: 0,
              look: { style: 'overlay', fg: '#ffffff', overlay: 40, align: 'center', pos: 'middle',
                font: 'shop', titleWeight: 400, titleSize: 100, caps: false,
                textWeight: 400, button: 'shop', radius: 0 },
              banners: [] } }
        ],
        fallbackId: 's1',
        publishedAt: new Date(ted - 3600000).toISOString(),
        dirty: false,
        error: '',
        /*
         * Skript sem dosadí zkouška náhledu — je to ten skutečný, vypsaný
         * hlavním procesem. Kdyby se v náhledu spouštěla vlastní zjednodušená
         * kopie, neověřilo by se nic z toho, proč náhled existuje.
         */
        script: (typeof window !== 'undefined' && window.__bannerScript)
          || '<script>/* skript pro e-shop */<\/script>'
      };
    })(),
    'banners:clashes': [],
    /* Odložené sady — v náhledu prázdné, ať se pozná i ten stav */
    'banners:templates': [],
    'banners:template-save': [],
    'banners:template-drop': [],
    'banners:template-export': '{"v":1,"templates":[]}',
    'banners:template-import': [],
    'banners:href': { sk: '/ksandy', en: '/suspenders', skVia: 'map', enVia: 'domain' },
    /*
     * Návrhy ikonek. V aplikaci je kreslí model a SVG skládá hlavní proces
     * z ověřených tvarů; tady se vracejí hotové, aby šel v náhledu proklikat
     * celý výběr včetně nastavení do odkazu.
     */
    'banners:icon': [
      { url: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMDAwMDAwIiBzdHJva2Utd2lkdGg9IjEuNSIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIj48cGF0aCBkPSJNMTAgMyBMMTQgMyBMMTMgOSBMMTYgMTggTDEyIDIxIEw4IDE4IEwxMSA5IFoiLz48L3N2Zz4=', note: 'kravata' },
      { url: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjMDAwMDAwIiBzdHJva2Utd2lkdGg9IjEuNSI+PGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iNyIvPjxwYXRoIGQ9Ik01IDEyIEwxOSAxMiIvPjwvc3ZnPg==', note: 'kolečko' }
    ],
    /* Zobrazení a prokliky z Analytics — první banner má čísla, ostatní ještě ne */
    'banners:stats': {
      at: '2026-11-16T08:00:00.000Z', days: 28, error: null,
      rows: [{ id: 'b1', name: 'Kšandy k obleku', views: 4820, clicks: 163, ctr: 3.4 }]
    },
    /* Video se při nahrání převádí: zpátky jde MP4, WebM a co se s ním stalo */
    'banners:video': {
      video: 'https://cdn.example.test/quentino/nahrane.mp4',
      videoAlt: 'https://cdn.example.test/quentino/nahrane.webm',
      poster: null,
      note: 'Video je na e-shopu · 1,8 MB místo 97,3 MB, 20 s, 1280×720, bez zvuku'
    },
    // Překryv počítá náhled sám z plánů výše — jinak by se varování nedalo ukázat
    'webtexts:clashes': [],
    // Překlad v náhledu nic nevolá — vrací se prázdno, aby šlo tlačítko zmáčknout
    'webtexts:translate': [],
    /* Adresa v jiném trhu — jako by ji aplikace přečetla z přepínače jazyků na stránce */
    'webtexts:href': { sk: 'https://www.quentino.sk/cierny-piatok', en: 'https://www.wearquentino.com/black-friday',
      skVia: 'page', enVia: 'page' },
    'packeta:formats': ['A6 on A4', 'A6 on A6', 'A7 on A7', 'A7 on A4', 'A8 on A8', '105x35mm on A4'],
    'packeta:packets': [],
    'digest:ask': 'Storno je letos 4 % objednávek, loni ve stejném období 7 %. Nejvíc jich je u dobírky (3 ze 4). '
      + 'Kdyby dobírka měla příplatek 30 Kč, spadla by nejspíš i ta zbylá čtvrtina.',
    'orders:card': {
      orderNumber: '20260819', lang: 'cz', placedAt: '2026-08-12T09:14:00Z',
      customerEmail: 'zakaznik0@seznam.cz', customerPhone: '+420 777 123 456',
      billing: { name: 'Jana Nováková', company: null, lines: ['Dlouhá 12', '110 00 Praha 1'], country: 'CZ' },
      shipping: { name: 'Jana Nováková', company: null, lines: ['Z-Box Praha 1, Dlouhá'], country: 'CZ' },
      items: [
        { qty: 1, unit: 'ks', title: 'Kožený pásek Quentino — hnědý', code: 'QP-118', url: null,
          price: '1\u00a0290 Kč', availability: 'Skladem', variants: ['Délka: 110 cm'],
          image: null, feedUrl: null, feedPrice: null, matched: false },
        { qty: 2, unit: 'ks', title: 'Manžetové knoflíčky Onyx', code: 'QM-042', url: null,
          price: '595 Kč', availability: 'Skladem', variants: [],
          image: null, feedUrl: null, feedPrice: null, matched: false }
      ],
      shipmentName: 'Zásilkovna', shipmentPrice: '79 Kč',
      paymentName: 'Kartou online', paymentPrice: '0 Kč',
      total: '2\u00a0480 Kč', historyUrl: null, adminUrl: 'https://example.upgates.cz/order/1', adminSource: 'api',
      live: {
        status: 'Odeslána', paid: true, paidDate: '2026-08-12', deliveredDate: null,
        trackingCode: 'Z 1234 5678', trackingUrl: 'https://tracking.packeta.com/Z12345678',
        adminUrl: 'https://example.upgates.cz/order/1'
      },
      tracking: {
        source: 'api', status: 'Odeslána', createdAt: '2026-08-12T09:14:00Z', paidDate: '2026-08-12',
        customerPhone: '+420 777 123 456', carrierId: null, carrierName: 'Zásilkovna',
        trackingCode: 'Z 1234 5678', trackingUrl: 'https://tracking.packeta.com/Z12345678',
        shipment: { description: 'Předáno dopravci', at: '2026-08-12T14:02:00Z', phase: 'transit' },
        shipmentError: null
      }
    },
    'customer:context': {
      email: 'zakaznik0@seznam.cz', name: 'Jana Nováková', total: 3,
      messages: [
        { id: 1, folder: 'INBOX', subject: 'Dotaz k objednávce 20260819', date: '2026-08-19T14:26:00Z',
          snippet: 'Dobrý den, chtěl bych se zeptat…', seen: false, outgoing: false },
        { id: 90, folder: 'Sent', subject: 'Re: Potvrzení objednávky', date: '2026-08-13T08:10:00Z',
          snippet: 'Dobrý den, objednávka byla expedována…', seen: true, outgoing: true }
      ],
      orders: []
    },
    'chat:overview': {
      config: { url: 'https://x.supabase.co', hasKey: true, apiBase: 'https://quentino.cz', ready: true,
        operatorPersonId: 1, signMode: 'first', signSuffix: 'Quentino',
        lastSeen: '2026-08-24T09:00:00Z', idleDays: 0 },
      persons: [{ id: 1, name: 'Petra Nováková', short: 'Petra' }, { id: 2, name: 'Tomáš Kraus', short: 'Tomáš' }],
      unread: 2, waiting: 1
    },
    'chat:conversations': [
      { id: 'c1', sessionId: 'abc123def', status: 'open', name: 'Jana Nováková', email: 'jana@seznam.cz',
        phone: '+420 777 123 456', locale: 'cs', lastMessageAt: new Date(Date.now() - 4 * 60e3).toISOString(),
        unread: 2, channel: 'widget', createdAt: new Date(Date.now() - 40 * 60e3).toISOString(),
        leftAt: null, answered: false },
      { id: 'c2', sessionId: 'ff8812aa', status: 'open', name: null, email: null, phone: null,
        locale: 'sk', lastMessageAt: new Date(Date.now() - 55 * 60e3).toISOString(), unread: 0,
        channel: 'widget', createdAt: new Date(Date.now() - 90 * 60e3).toISOString(),
        leftAt: new Date(Date.now() - 50 * 60e3).toISOString(), answered: true },
      { id: 'c3', sessionId: '77aa11bb', status: 'closed', name: 'Peter Kovac', email: 'peter@gmail.com',
        phone: null, locale: 'en', lastMessageAt: new Date(Date.now() - 26 * 3600e3).toISOString(),
        unread: 0, channel: 'telegram', createdAt: new Date(Date.now() - 30 * 3600e3).toISOString(),
        leftAt: null, answered: true }
    ].concat(Array.from({ length: 60 }, function (_, i) {
      // Dlouhý seznam: „Vše" jich u skutečného provozu vrací desítky a právě
      // na tom se ukázalo, že se řádky ve flex sloupci smršťují
      return {
        id: 'x' + i, sessionId: 'sess' + i, status: i % 3 === 0 ? 'closed' : 'open',
        name: i % 4 === 0 ? null : 'Zákazník ' + i,
        email: i % 4 === 0 ? null : 'z' + i + '@seznam.cz', phone: null,
        locale: ['cs', 'sk', 'en'][i % 3],
        lastMessageAt: new Date(Date.now() - (i + 2) * 3600e3).toISOString(),
        unread: i % 7 === 0 ? 1 : 0, channel: 'widget',
        createdAt: new Date(Date.now() - (i + 3) * 3600e3).toISOString(),
        leftAt: null, answered: i % 5 !== 0
      };
    })),
    'chat:messages': [
      { id: 'm1', conversationId: 'c1', sender: 'customer',
        content: 'Dobry den, objednala jsem u vas pasek a chtela bych vedet, jestli uz je odeslany.',
        contentType: 'text', createdAt: new Date(Date.now() - 30 * 60e3).toISOString(), readAt: null },
      { id: 'm2', conversationId: 'c1', sender: 'operator',
        content: 'Dobry den, dekuji za zpravu. Objednavku 20260819 jsme predali Zasilkovne dnes rano.\nPetra, Quentino',
        contentType: 'text', createdAt: new Date(Date.now() - 22 * 60e3).toISOString(),
        readAt: new Date(Date.now() - 21 * 60e3).toISOString() },
      { id: 'm3', conversationId: 'c1', sender: 'customer',
        content: 'Super, dekuji! A jeste bych se zeptala, jestli mate ten pasek i v cerne barve a v delce 115 cm?',
        contentType: 'text', createdAt: new Date(Date.now() - 6 * 60e3).toISOString(), readAt: null },
      { id: 'm4', conversationId: 'c1', sender: 'customer',
        content: 'Pripadne jestli byste mi mohli poslat foto.',
        contentType: 'text', createdAt: new Date(Date.now() - 4 * 60e3).toISOString(), readAt: null },
      // Cizojazyčná zpráva — u ní se pod bublinou nabízí překlad do češtiny
      { id: 'm5', conversationId: 'c1', sender: 'customer',
        content: 'Sorry, one more thing — do you ship to Germany and how long does it usually take?',
        contentType: 'text', createdAt: new Date(Date.now() - 2 * 60e3).toISOString(), readAt: null }
    ],
    'quota:get': { used: 7.4 * 1024 ** 3, limit: 10 * 1024 ** 3 },
    'mail:cleanupScan': {
      count: 214,
      bytes: 3.4 * 1024 ** 3,
      folders: ['INBOX', 'INBOX.Sent'],
      trash: { folder: 'INBOX.Trash', count: 318 },
      items: [
        { folder: 'INBOX', uid: 8812, subject: 'Fwd: Podklady k reklamaci — fotky', from: 'zakaznik@seznam.cz',
          date: new Date('2024-03-11').toISOString(), size: 24.6 * 1024 ** 2, attachments: true },
        { folder: 'INBOX.Sent', uid: 4410, subject: 'Grafika pro nový katalog (finální)', from: 'studio@tiskarna.cz',
          date: new Date('2024-05-02').toISOString(), size: 18.2 * 1024 ** 2, attachments: true },
        { folder: 'INBOX', uid: 8110, subject: 'Faktury 2024 Q1 — souhrn', from: 'ucetni@firma.cz',
          date: new Date('2024-04-18').toISOString(), size: 9.8 * 1024 ** 2, attachments: true },
        { folder: 'INBOX', uid: 7720, subject: 'Nabídka koženek — vzorník', from: 'obchod@kuze.cz',
          date: new Date('2024-02-27').toISOString(), size: 6.1 * 1024 ** 2, attachments: true },
        { folder: 'INBOX.Sent', uid: 4090, subject: 'Re: Objednávka 20240119 — potvrzení', from: 'petra@quentino.cz',
          date: new Date('2024-01-20').toISOString(), size: 1.4 * 1024 ** 2, attachments: false }
      ]
    },
    'mail:cleanupRun': { done: 5, failed: 0, freed: 60 * 1024 ** 2, errors: [] },
    'chat:markRead': null,
    /*
     * Kdo čeká na odpověď. V náhledu schválně jeden čekající dlouho —
     * na něm je vidět, že se bublina po půl hodině chová jinak.
     */
    'chat:waiting': { pocet: 2, minut: 41, jmena: ['Jana Nováková', 'Petr Klíma'], id: 'c1' },
    'chat:suggest': 'Dobry den, cerny pasek v delce 115 cm mame skladem.',
    'chat:cards': [],
    'chat:searchProducts': [],
    'ig:overview': {
      accounts: [], expiringSoon: 0,
      /* Trhů je víc než jeden — na jednom by se nikdy nepoznalo, že se
         v střihu videa dá přepínat jazyk titulků ani že se překládá */
      markets: [
        { lang: 'CS', label: 'Čeština', note: '', tags: '', color: '#232849', enabled: true },
        { lang: 'EN', label: 'Angličtina', note: '', tags: '', color: '#2F6BE0', enabled: true },
        { lang: 'DE', label: 'Němčina', note: '', tags: '', color: '#B5701A', enabled: true }
      ],
      brand: { context: '', loveOn: false, love: '', tones: [], avoid: '', rules: '', emoji: 'sparse', variants: 2, useKnowledge: false },
      connection: { hasAppId: false, hasAppSecret: false, appId: '', callbackUrl: '', storage: { url: '', bucket: 'instagram', hasKey: false }, autoSync: true },
      storageReady: true, queued: 2, failed: 0, hasSource: true
    },
    'ig:feed': Array.from({ length: 8 }, (_, i) => ({
      id: i + 1, igMediaId: 'm' + i, mediaType: i % 3 === 0 ? 'VIDEO' : 'IMAGE',
      permalink: 'https://instagram.com/p/x' + i,
      caption: 'Nová kolekce koženého zboží — ručně šité pásky z italské kůže. #quentino',
      postedAt: new Date(Date.now() - i * 86400e3).toISOString(),
      likeCount: 120 + i * 7, commentCount: 3 + i, childCount: i % 4 === 0 ? 3 : 0,
      done: i % 2 === 0 ? ['CS', 'EN'] : ['CS'], pending: i % 3 === 0 ? ['DE'] : []
    })),
    /* Náhledy příspěvků. Skutečný Instagram má většinu obsahu na výšku
       (Reels 9:16, fotky 4:5), takže náhled musí ukázat i je — na čtvercích
       by se nikdy nepoznalo, že se dlaždice roztahují. */
    'ig:thumb': THUMBS,
    /* Upozornění k médiím: prázdné, ne nic — rozhraní je prochází seznamem */
    'ig:warnings': [],
    /*
     * Střih videa. Projekt je schválně rozehraný: tři záběry (z toho
     * jedna znělka), jeden přechod, tři titulky ve dvou pásech a jeden
     * nepřeložený — na prázdném projektu by se nepoznalo nic z toho,
     * na čem v té obrazovce záleží.
     */
    'ig:video': {
      postId: 702, pomer: '9:16', zdroj: 'CS', doMrizky: true,
      klipy: [
        { id: 'k1', soubor: '/fotky/zaber-okno.mp4', zdrojDelka: 24, od: 2, do: 7, prechod: 'zadny', prechodDelka: 0.5 },
        { id: 'k2', soubor: '/fotky/zaber-detail.mp4', zdrojDelka: 12, od: 0, do: 4, prechod: 'prolinacka', prechodDelka: 0.6 },
        { id: 'k3', soubor: '/znelky/logo-konec.mp4', zdrojDelka: 2.5, od: 0, do: 2.5, prechod: 'cerna', prechodDelka: 0.5, znelka: true }
      ],
      titulky: [
        { id: 't1', od: 0.4, do: 2.6, styl: 'vyrazny', pozice: 'stred',
          texty: { CS: 'Samet není jen na zimu', EN: 'Velvet is not just for winter' } },
        { id: 't2', od: 3, do: 5.8, styl: 'pruh', pozice: 'dole',
          texty: { CS: 'Na svatbu i na ples 🤵', EN: 'For weddings and proms 🤵' } },
        { id: 't3', od: 6.2, do: 8.4, styl: 'cedule', pozice: 'dole',
          texty: { CS: 'Skladem na quentino.cz' } }
      ],
      trhy: { DE: { zvuk: { druh: 'soubor', soubor: '/zvuk/mluvene-de.m4a', od: 0, do: 8, zdrojDelka: 14, hlasitost: 1 } } },
      hotovo: { CS: { soubor: '/videa/702-CS.mp4', kdy: new Date().toISOString(), delka: 10.9 } }
    },
    'ig:videoPick': [],
    'ig:vyfot': ['/fotky/nova.jpg'], 'ig:hlasStart': null, 'ig:hlasStop': { soubor: '/zvuk/hlas.m4a', delka: 6.2, zvuk: true },
    'ig:volneTerminy': ['2027-01-06 18:00', '2027-01-08 18:00', '2027-01-11 18:00'],
    'ig:videoPickAudio': null,
    'ig:videoProbe': { soubor: '/x.mp4', delka: 8, sirka: 1080, vyska: 1920, zvuk: true },
    /* Náhled si video čte vlastním protokolem; v prohlížeči se podstrčí
       drobné video, ať se přehrávač opravdu vykreslí a nehlásí chybu */
    'ig:videoUrl': 'data:video/webm;base64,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',
    'ig:videoRender': null,
    'ig:videoStop': null,
    'ig:videoFeed': null,
    'ig:videoTranslate': null,
    'ig:galerie': [
      { id: 'g1', druh: 'nalepka', nazev: 'Logo', soubor: '/g/g1.png', delka: 0, zmeneno: '2027-01-02' },
      { id: 'g2', druh: 'hudba', nazev: 'Klidné piano', soubor: '/g/g2.mp3', delka: 92, zmeneno: '2027-01-02' },
      { id: 'g3', druh: 'hudba', nazev: 'Svatební valčík s dlouhým názvem skladby', soubor: '/g/g3.mp3', delka: 184, zmeneno: '2027-01-02' }
    ],
    'ig:galeriePridej': { galerie: [], potiz: '' }, 'ig:galerieUprav': [], 'ig:videoMix': '',
    'ig:galerieObrazek': 'data:image/png;base64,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',
    'ig:stings': [
      { id: 'z1', nazev: 'Logo na začátek', soubor: '/znelky/logo-zacatek.mp4', delka: 1.8, kam: 'zacatek' },
      { id: 'z2', nazev: 'Odkaz na e-shop', soubor: '/znelky/logo-konec.mp4', delka: 2.5, kam: 'konec' }
    ],
    'ig:videoExport': '/Users/patrik/Downloads/sametovy-motylek-CS.mp4',
    'ig:videoExportAll': ['/Users/patrik/Videa/sametovy-motylek-CS.mp4',
      '/Users/patrik/Videa/sametovy-motylek-EN.mp4', '/Users/patrik/Videa/sametovy-motylek-DE.mp4'],
    'ig:videoReveal': true,
    /* Písma z počítače — v náhledu jen pár, ať je vidět nabídka i vlastní */
    'ig:fonts': [
      { nazev: 'Quentino Sans', soubor: '/Users/patrik/Library/Fonts/QuentinoSans.otf', vlastni: true },
      { nazev: 'Avenir Next', soubor: '/Library/Fonts/AvenirNext.ttf' },
      { nazev: 'Georgia', soubor: '/Library/Fonts/Georgia.ttf' },
      { nazev: 'Helvetica Neue', soubor: '/Library/Fonts/HelveticaNeue.otf' }
    ],
    'ig:fontAdd': [],
    'ig:fontUrl': 'data:font/woff2;base64,',
    'ig:videoNew': 777,
    'ig:stingAdd': [],
    'ig:stingSave': [],
    'ig:stingRemove': [],
    /*
     * Rozdělané příspěvky. V náhledu jsou schválně různě daleko: jeden
     * bez fotek s blížícím se termínem, jeden hotový a odsouhlasený,
     * jeden po termínu — na nich je vidět, že karta říká, co zbývá.
     */
    'ig:drafts': (function () {
      var den = 86400000;
      var ted = Date.now();
      var kdy = function (za, hodina) {
        var d = new Date(ted + za * den);
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
          + ' ' + pad(hodina) + ':00';
      };
      var popisek = function (id, lang, text, status) {
        return { id: id, lang: lang, variants: [text], chosen: 0, edited: null,
          text: text, status: status || 'draft', updatedAt: new Date().toISOString() };
      };
      return [
        { id: 701, kind: 'new', sourcePostId: null,
          brief: 'Hedvábná kravata s drobným vzorem — nová série.\n\n#kravaty #quentino',
          mediaNote: 'Detail vzoru u okna, denní světlo',
          createdAt: new Date(ted - 2 * den).toISOString(),
          planAt: kdy(2, 18), planKind: 'bestseller', origin: 'ai',
          planTitle: 'Hedvábné kravaty — nová série vzorů',
          planIdea: 'Detail vzoru u okna, denní světlo', planCode: 'KR-120',
          approved: false, approvedAt: '',
          media: [],
          captions: [popisek(7011, 'CS', 'Hedvábná kravata s drobným vzorem — nová série.'),
            popisek(7012, 'EN', '')] },
        { id: 702, kind: 'new', sourcePostId: null,
          brief: 'Sametový motýlek na svatbu i na ples.',
          mediaNote: '', createdAt: new Date(ted - 4 * den).toISOString(),
          planAt: kdy(9, 18), planKind: 'lezak', origin: 'ai',
          planTitle: 'Sametový motýlek, o kterém nikdo neví',
          planIdea: 'Motýlek na tmavém dřevě', planCode: 'MO-44',
          approved: true, approvedAt: new Date().toISOString(),
          media: [
            { id: 1, path: '/fotky/motylek-1.jpg', mime: 'image/jpeg', isVideo: false },
            { id: 2, path: '/fotky/motylek-2.jpg', mime: 'image/jpeg', isVideo: false },
            { id: 3, path: '/fotky/motylek.mp4', mime: 'video/mp4', isVideo: true }
          ],
          captions: [popisek(7021, 'CS', 'Samet není jen na zimu. Na svatbu i na ples.'),
            popisek(7022, 'EN', 'Velvet is not just for winter.')] },
        { id: 703, kind: 'new', sourcePostId: null,
          brief: 'Šle k obleku — jak si vybrat šířku.',
          mediaNote: '', createdAt: new Date(ted - 9 * den).toISOString(),
          planAt: kdy(-1, 18), planKind: 'zakulisi', origin: 'hand',
          planTitle: 'Šle k obleku: jak vybrat šířku',
          planIdea: 'Ruce zapínající klipy', planCode: '',
          approved: false, approvedAt: '',
          media: [{ id: 4, path: '/fotky/sle.jpg', mime: 'image/jpeg', isVideo: false }],
          captions: [popisek(7031, 'CS', 'Šle k obleku: šířka rozhoduje víc než barva.')] },
        /* Propadlý: termín minul před týdnem — patří mezi propadlé, ne do proužku */
        { id: 704, kind: 'new', sourcePostId: null,
          brief: 'Vánoční dárek do 500 Kč.',
          mediaNote: '', createdAt: new Date(ted - 20 * den).toISOString(),
          planAt: kdy(-7, 18), planKind: 'sezona', origin: 'ai',
          planTitle: 'Vánoční dárek do 500 Kč',
          planIdea: 'Krabička s kapesníčkem pod stromkem', planCode: '',
          approved: false, approvedAt: '',
          media: [],
          captions: [] }
      ];
    })(),
    'ig:hromadne': { hotovo: 1, chyby: [] },
    'ig:produktFotky': [
      { kod: 'KR-120', zdroj: 'knihovna', soubor: '/k/KR-120/web/kravata-kr-120-01.webp', url: '', nazev: 'kravata-kr-120-01.webp', hlavni: true },
      { kod: 'KR-120', zdroj: 'knihovna', soubor: '/k/KR-120/web/kravata-kr-120-02.webp', url: '', nazev: 'kravata-kr-120-02.webp', hlavni: false },
      { kod: 'KR-120', zdroj: 'eshop', soubor: '', url: THUMBS[0], nazev: 'Kravata', hlavni: false },
      { kod: 'KR-120', zdroj: 'kabina', soubor: '/zk/KR-120~0.png', url: '', nazev: 'KR-120 · kabina', hlavni: false }
    ],
    'ig:pripravFotky': ['/k/KR-120/kravata-kr-120-01.jpg'],
    'ig:zProduktu': 701,
    'ig:obrazkyStav': { usd: 1.4, strop: 15, kusu: 7, cena: 0.05, klic: true },
    'ig:vytvorObrazky': { soubory: ['/ig/obrazek-1.jpg', '/ig/obrazek-2.jpg', '/ig/obrazek-3.jpg'], chyby: [], utraceno: 0.15, mesic: 1.55, strop: 15 },
    'ig:doplnTexty': { hotovo: 2, chyby: [] },
    'ig:skrytAlerty': null,
    'ig:alerts': (function () {
      var den = 86400000;
      var ted = Date.now();
      var kdy = function (za) {
        var d = new Date(ted + za * den);
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' 18:00';
      };
      return [
        { postId: 703, kind: 'late', at: kdy(-1), title: 'Šle k obleku — jak si vybrat šířku' },
        { postId: 701, kind: 'media', at: kdy(2), title: 'Hedvábná kravata s drobným vzorem' }
      ];
    })(),
    /* Kde jsou uložená hesla — v náhledu se ukazuje výchozí klíčenka */
    'secure:mode': { mode: 'keychain', keychain: true },
    'secure:setMode': { mode: 'local', changed: 7 },
    'ig:approve': null, 'ig:planSwap': null, 'ig:acceptOne': 704,
    'ig:proposeOne': { day: '', hour: 18, kind: 'sezona', title: 'Nové vzory hedvábných',
      text: 'Dorazily nové vzory hedvábných kravat.', idea: 'Trojice kravat vedle sebe',
      code: '', tags: ['#kravaty'] },
    'ig:jobs': [], 'ig:markets': [],
    /*
     * Plánovač. V náhledu jsou ukázkové příspěvky v plánu i hotový návrh,
     * aby šlo proklikat obojí: co už v plánu je a co AI nabízí.
     */
    'ig:planSetup': { count: 12, days: [1, 3, 5], hour: 18, mixBest: 60, langs: ['CS'], note: '' },
    'ig:savePlanSetup': { count: 12, days: [1, 3, 5], hour: 18, mixBest: 60, langs: ['CS'], note: '' },
    'ig:planned': (function () {
      var den = 86400000;
      var ted = Date.now();
      var kdy = function (za, hodina) {
        var d = new Date(ted + za * den);
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
          + ' ' + pad(hodina) + ':00';
      };
      return [
        { id: 901, at: kdy(1, 18), kind: 'bestseller', title: 'Kravata, která se nejvíc prodává',
          idea: 'Detail vazby na bílé košili, denní světlo', code: 'KR-120',
          media: 0, texts: 0, state: 'waiting' },
        { id: 902, at: kdy(3, 18), kind: 'lezak', title: 'Motýlek ze sametu, o kterém nikdo neví',
          idea: 'Motýlek položený na tmavém dřevě, boční světlo', code: 'MO-44',
          media: 3, texts: 1, state: 'ready' },
        { id: 903, at: kdy(6, 18), kind: 'sezona', title: 'Svatební sezóna začíná',
          idea: 'Série: ženich a svědci, detail kapesníčku', code: '',
          media: 4, texts: 2, state: 'scheduled' },
        { id: 904, at: kdy(9, 18), kind: 'zakulisi', title: 'Jak vzniká ruční šití',
          idea: 'Krátké video: látka, nůžky, švadlena — 15 vteřin', code: '',
          media: 0, texts: 0, state: 'waiting' }
      ];
    })(),
    'ig:planPropose': (function () {
      var den = 86400000;
      var ted = Date.now();
      var d = function (za) { return new Date(ted + za * den).toISOString().slice(0, 10); };
      return [
        { day: d(2), hour: 18, kind: 'bestseller', title: 'Nejprodávanější kravata měsíce',
          text: 'Tahle vazba se za poslední dva měsíce prodala nejčastěji.\n\n'
            + 'Hedvábí, ruční šití, a hlavně šířka, která sedí ke klasickému saku.',
          idea: 'Detail uzlu na bílé košili, denní světlo od okna',
          code: 'KR-120', tags: ['#kravaty', '#panskamoda', '#quentino'] },
        { day: d(4), hour: 18, kind: 'lezak', title: 'Sametový motýlek',
          text: 'Samet není jen na zimu.\n\nNa svatbu i na ples, a k tmavému obleku sedí líp než hedvábí.',
          idea: 'Motýlek na tmavém dřevě, boční světlo',
          code: 'MO-44', tags: ['#motylek', '#samet', '#svatba'] }
      ];
    })(),
    'ig:planAccept': 2,
    'ig:planMove': null,
    'packing:scan': null,   // doplní se níž, až bude karta objednávky sestavená
    'packing:setItem': { packed: [0], counts: { '0': 1 }, done: false, doneAt: null },
    'packing:setCount': { packed: [0], counts: { '0': 1 }, done: false, doneAt: null },
    'packing:scanItem': { ok: true, index: 1, code: 'QM-042', title: 'Manžetové knoflíčky Onyx',
      count: 1, qty: 2, needMore: 1, message: 'Manžetové knoflíčky Onyx — 1/2 ks, ještě 1' },
    // Načtená faktura otevře i půl roku starou doručenou objednávku
    'packing:openOrder': null,
    // Slovník zkratek dopravy a plateb — co se ukáže na odznaku v seznamu
    'shorthand:list': { scope: { orders: 428, withShipment: 428, withPayment: 428 }, rows: [
      { kind: 'shipment', name: 'Zásilkovna', short: '', guess: 'Zásilkovna', count: 148, distinct: 37,
        samples: ['Zásilkovna Z-Box - Z-BOX', 'Zásilkovna Výdejní místo - Libuň, Libuň 53, Potraviny'] },
      { kind: 'shipment', name: 'PPL', short: 'PPL box', guess: 'PPL', count: 61, distinct: 12,
        samples: ['PPL ParcelBox - ABOX BRN Kounicova (Billa)', 'PPL / DHL International'] },
      { kind: 'shipment', name: 'Balíkovna', short: '', guess: 'Balíkovna', count: 22, distinct: 6,
        samples: ['Balíkovna - Šumperk Sport Start'] },
      { kind: 'shipment', name: 'Osobně', short: '', guess: 'Osobně', count: 9, distinct: 1,
        samples: ['Osobní odběr - Lipová 656, Markvartovice 747 14'] },
      { kind: 'payment', name: 'Karta', short: '', guess: 'Karta', count: 171, distinct: 2,
        samples: ['Platba kartou online'] },
      { kind: 'payment', name: 'Dobírka', short: '', guess: 'Dobírka', count: 44, distinct: 1, samples: ['Dobírka'] },
      { kind: 'payment', name: 'Převod', short: '', guess: 'Převod', count: 16, distinct: 1,
        samples: ['Bankovním převodem'] }
    ] },
    'shorthand:save': { scope: { orders: 428, withShipment: 428, withPayment: 428 }, rows: [] },
    // Poznámky zákazníka u vybraných objednávek — dotaz před vývozem dopravci
    'ship:notes': {
      // Kolik znaků PPL doopravdy vytiskla — delší text uřízne uprostřed slova
      limit: 30,
      notes: [
        { code: '20260812', name: 'Jana Nováková',
          note: 'Prosím zavolejte předem, jsem doma až po 17. hodině',
          short: 'Prosím zavolejte předem, jsem' },
        { code: '20260814', name: 'Petr Dvořák',
          note: 'Zboží prosím předejte sousedce paní Novákové ve druhém patře vpravo, '
            + 'já budu do konce měsíce mimo republiku a nemám to jak převzít',
          short: 'Zboží prosím předejte' }
      ]
    },
    // Konvertor médií — v náhledu se nic nepřevádí, jen se ukazuje rozhraní
    'media:setup': { quality: 82, resize: 'max', maxWidth: 1600, maxHeight: 1600,
      exactWidth: 1000, exactHeight: 1000, percent: 50, keepSmaller: true,
      videoCodec: 'vp9', videoCrf: 33, videoWidth: 1280, videoAudio: 96,
      outDir: '/Users/patrik/Downloads/quentino-web' },
    'media:ffmpeg': { ok: true, path: '/opt/homebrew/bin/ffmpeg', version: 'ffmpeg version 7.1', note: '' },
    'media:watches': [
      { id: 'a', path: '/Users/patrik/Pictures/Foceni motylku', enabled: true, subfolder: 'web',
        crop: { x: 0.12, y: 0.08, w: 0.76, h: 0.76 }, quality: 82, resize: 'max',
        maxWidth: 1600, maxHeight: 1600, exactWidth: 1000, exactHeight: 1000, percent: 50,
        keepSmaller: true, done: 34, lastAt: new Date(Date.now() - 240000).toISOString() },
      { id: 'b', path: '/Users/patrik/Pictures/Kravaty detaily', enabled: false, subfolder: 'web',
        crop: null, quality: 88, resize: 'exact', maxWidth: 1600, maxHeight: 1600,
        exactWidth: 1200, exactHeight: 1200, percent: 50, keepSmaller: true, done: 0, lastAt: '' }
    ],
    /*
     * Fotky produktů. Náhledy jsou vložené jako data: adresy, aby se
     * v náhledu nic nestahovalo ze sítě; přípona proto chodí zvlášť —
     * v aplikaci ji počítá hlavní proces z adresy ve feedu.
     */
    'media:products': (function () {
      var foto = function (i) { return THUMBS[i % THUMBS.length]; };
      var produkt = function (code, title, id, pripony, at) {
        var images = pripony.map(function (ext, i) { return { url: foto(i), ext: ext }; });
        var webp = pripony.filter(function (e) { return e === 'webp'; }).length;
        return {
          code: code, productId: id, title: title,
          url: 'https://quentino.cz/' + code, thumb: foto(0), images: images, webp: webp,
          state: webp === 0 ? 'none' : (webp === pripony.length ? 'webp' : 'mixed'),
          convertedAt: at || ''
        };
      };
      return {
        items: [
          produkt('QK-118', 'Kožený pásek Quentino — hnědý', '1351', ['jpg', 'jpg', 'jpg', 'png']),
          produkt('QM-042', 'Manžetové knoflíčky Onyx', '1352', ['webp', 'jpg', 'jpg']),
          produkt('QK-221', 'Kravata Bordó se vzorem', '1353', ['jpg', 'jpg']),
          produkt('QMO-07', 'Motýlek Perla', '1354', ['jpg', 'png', 'jpg'],
            new Date(Date.now() - 600000).toISOString()),
          produkt('QKS-12', 'Kšandy tmavě modré', '1355', ['jpg', 'jpg', 'jpg'])
        ],
        total: 37, offset: 0, limit: 120
      };
    })(),
    'media:productStats': { total: 84, webp: 41, todo: 37, empty: 6 },
    // Vlastní nastavení u produktu: v náhledu se začíná od obecného
    'media:productSetup': null,
    'media:productSetupSave': null,
    'media:watchLog': [
      { at: new Date(Date.now() - 240000).toISOString(), folder: '/Users/patrik/Pictures/Foceni motylku',
        name: 'IMG_4821.JPG', before: 5242880, after: 214000, error: '' },
      { at: new Date(Date.now() - 300000).toISOString(), folder: '/Users/patrik/Pictures/Foceni motylku',
        name: 'IMG_4820.JPG', before: 4980736, after: 198000, error: '' },
      { at: new Date(Date.now() - 900000).toISOString(), folder: '/Users/patrik/Pictures/Foceni motylku',
        name: 'IMG_4790.HEIC', before: 3145728, after: 0, error: 'formát HEIC prohlížeč neotevře' }
    ],
    'packing:working': true,
    'stockin:working': true,
    // Upozornění na telefon přes ntfy — v náhledu se nikam neposílá
    'packing:mailFor': 1,
    'hlidac:stav': window.__hlidac || (document.documentElement.dataset.platform === 'ios'
      ? { zapnuto: true, projekt: '', ok: true, error: '', beh: '', ucty: [], telefony: [], apns: null, ntfy: false, push: null, stary: false, telefon: { povoleno: true, prihlaseno: true, chyba: '' } }
      : { zapnuto: true, projekt: 'https://x.supabase.co', ok: true, error: '', beh: new Date().toISOString(), ntfy: true, push: null, stary: false,
        ucty: [{ email: 'info@quentino.cz', kontrola: new Date().toISOString(), chyba: '', hlida: true }, { email: 'velkoobchod@wearquentino.com', kontrola: null, chyba: 'Přihlášení odmítnuto: Authentication failed.', hlida: false }], telefony: [], apns: null }),
    'hlidac:podklady': { sql: 'select 1;', kod: '//', klic: 'x', url: '', ref: 'x' },
    'notify:topic': 'quentino-nahled123456789abcdef',
    'notify:test': { ok: true },
    'notify:chatSql': [
      '-- Upozornění na nové zprávy v chatu, rovnou ze Supabase.',
      'create extension if not exists pg_net with schema extensions;',
      'create or replace function public.notify_new_chat_message() ...'
    ].join('\n'),
    'packing:setDone': true,
    'packing:reset': true,
    'ptrans:overview': {
      settings: {
        sourceLang: 'cz',
        languages: [
          { code: 'sk', label: 'Slovenština', enabled: true },
          { code: 'en', label: 'Angličtina', enabled: true },
          { code: 'de', label: 'Němčina', enabled: true }
        ],
        fields: { title: true, short: true, long: true, seo_title: true, seo_desc: true, seo_url: true,
          google_title: false, google_desc: false, params: false },
        prompt: '', glossary: [{ source: 'kšandy', targets: { sk: 'traky', en: 'suspenders' } }],
        googleTitle: { sk: '{title} {param:Barva} | Quentino' },
        limits: { seoTitle: 70, seoDesc: 155, googleTitle: 150, googleDesc: 5000 },
        model: '', concurrency: 2, secondsPerUnit: 11.4
      },
      feed: { syncedAt: new Date(Date.now() - 3 * 3600e3).toISOString(), products: 1204 },
      colors: { shades: 21, mapped: 20, missing: ['Vícebarevné'] },
      googleRules: {
        gender: [{ match: 'dámsk', value: 'female' }, { match: 'pánsk', value: 'male' }],
        age: [{ match: 'dětsk', value: 'kids' }],
        defaultGender: 'male', defaultAge: 'adult', condition: 'new'
      },
      langs: [
        { lang: 'sk', todo: 539, total: 7224, byState: { missing: 170, same: 350, source: 19, ok: 6685 } },
        { lang: 'en', todo: 481, total: 7224, byState: { missing: 169, same: 310, source: 2, ok: 6743 } }
      ],
      running: null
    },
    'ptrans:list': {
      total: 137, todo: 137,
      rows: [
        { code: 'PSSK120BR2', title: 'Bordó pánské široké kšandy s černou pravou kůží', image: null,
          category: 'Kšandy', manufacturer: 'Quentino', availability: 'Skladem', stock: 12, price: '649 CZK', active: true,
          origin: 'feed', url: 'https://www.quentino.cz/p/ukazkovy-produkt', doneLangs: [], todoLangs: ['sk', 'en', 'de'],
          states: { sk: { total: 6, todo: 6, worst: 'same' }, en: { total: 6, todo: 6, worst: 'same' },
            de: { total: 6, todo: 6, worst: 'missing' } } },
        { code: 'MZU01', title: 'Bordó manžetové uzlíky', image: null, category: 'Manžetové knoflíčky',
          manufacturer: 'Quentino', availability: 'Není skladem', stock: 0, price: '199 CZK', active: true,
          origin: 'file', url: 'https://www.quentino.cz/p/novinka', doneLangs: ['en'], todoLangs: ['sk', 'de'],
          states: { sk: { total: 6, todo: 2, worst: 'missing' }, en: { total: 6, todo: 0, worst: 'ok' },
            de: { total: 6, todo: 6, worst: 'missing' } } },
        { code: 'PKT23', title: 'Bordó pánská kravata BULDOČCI', image: null, category: 'Kravaty',
          manufacturer: 'Quentino', availability: 'Skladem více než 20 ks', stock: 2, price: '449 CZK', active: true,
          origin: 'feed', url: 'https://www.quentino.cz/p/ukazkovy-produkt', doneLangs: ['en'], todoLangs: ['sk', 'de'],
          states: { sk: { total: 6, todo: 1, worst: 'stale' }, en: { total: 6, todo: 0, worst: 'ok' },
            de: { total: 6, todo: 6, worst: 'missing' } } },
        /* Dlouhý název i kategorie jako na skutečném snímku — tady se pozná, jestli řádek drží tvar */
        { code: 'KAPHV01', title: 'Bordó pánský hedvábný kapesníček do saka s jemnou strukturou', image: null,
          category: 'Jednobarevné kapesníčky do saka', manufacturer: 'Quentino', availability: 'Skladem', stock: 5,
          price: '399 CZK', active: true, origin: 'feed', url: 'https://www.quentino.cz/p/ukazkovy-produkt',
          doneLangs: [], todoLangs: ['sk', 'en'],
          states: { sk: { total: 6, todo: 6, worst: 'same' }, en: { total: 6, todo: 6, worst: 'same' } } }
      ]
    },
    'ptrans:fields': [
      { code: 'PSSK120BR2', lang: 'sk', field: 'title', value: 'Bordó pánske široké traky s čiernou pravou kožou',
        source: 'Bordó pánské široké kšandy s černou pravou kůží', state: 'ok', translated: 'Bordó pánske široké traky s čiernou pravou kožou', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'sk', field: 'short', value: '<p>Bordó pánske traky z kvalitnej gumy…</p>',
        source: '<p>Bordó pánské kšandy z kvalitní pruženky…</p>', state: 'ok', translated: '<p>Bordó pánske traky z kvalitnej gumy…</p>', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      // Dvě věty z paměti odstavců (u sourozence už přeložené) — náhled je podbarví
      { code: 'PSSK120BR2', lang: 'sk', field: 'long', value: '<p>Široké traky v bordó odtieni s pravou kožou. Vyrobené ručne v našej dielni v Česku.</p><p>Gumu neprať v práčke.</p>',
        source: '<p>Široké kšandy v bordó odstínu s pravou kůží. Vyrobeno ručně v naší dílně v Česku.</p><p>Pruženku neprat v pračce.</p>', state: 'ok', translated: '<p>Široké traky v bordó odtieni s pravou kožou. Vyrobené ručne v našej dielni v Česku.</p><p>Gumu neprať v práčke.</p>', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false,
        reuseMarks: [{ b: 0, s: 'Vyrobené ručne v našej dielni v Česku.' }, { b: 1, s: 'Gumu neprať v práčke.' }] },
      { code: 'PSSK120BR2', lang: 'sk', field: 'seo_title', value: 'Bordó široké traky | Quentino',
        source: 'Bordó široké kšandy | Quentino', state: 'ok', translated: 'Bordó široké traky | Quentino', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'sk', field: 'seo_desc', value: 'Bordó pánske traky s pravou kožou, vyrobené v ČR.',
        source: 'Bordó pánské kšandy s pravou kůží, vyrobené v ČR.', state: 'ok', translated: 'Bordó pánske traky s pravou kožou, vyrobené v ČR.', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'sk', field: 'seo_url', value: 'bordo-panske-siroke-traky',
        source: 'bordo-panske-siroke-ksandy', state: 'ok', translated: 'bordo-panske-siroke-traky', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'sk', field: 'redirect', value: '/p/bordo-panske-siroke-ksandy',
        source: '/p/bordo-siroke-ksandy', state: 'ok', translated: '/p/bordo-panske-siroke-ksandy', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'en', field: 'title', value: 'Men\'s burgundy wide suspenders with black leather',
        source: 'Bordó pánské široké kšandy s černou pravou kůží', state: 'ok', translated: 'Men\'s burgundy wide suspenders with black leather', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'en', field: 'short', value: '<p>Burgundy wide suspenders made of quality elastic…</p>',
        source: '<p>Bordó pánské kšandy z kvalitní pruženky…</p>', state: 'ok', translated: '<p>Burgundy wide suspenders made of quality elastic…</p>', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'en', field: 'long', value: '<p data-start="67">Wide suspenders in burgundy with genuine leather…</p>',
        source: '<p data-start="67">Široké kšandy v bordó odstínu s pravou kůží…</p>', state: 'ok', translated: '<p data-start="67">Wide suspenders in burgundy with genuine leather…</p>', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'en', field: 'seo_title', value: 'Men\'s Burgundy Wide Suspenders | Quentino',
        source: 'Bordó široké kšandy | Quentino', state: 'ok', translated: 'Men\'s Burgundy Wide Suspenders | Quentino', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'en', field: 'seo_desc', value: 'Burgundy suspenders with genuine leather, made in Czechia.',
        source: 'Bordó pánské kšandy s pravou kůží, vyrobené v ČR.', state: 'ok', translated: 'Burgundy suspenders with genuine leather, made in Czechia.', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'paměť odstavců', manual: false, reuseMarks: [{ b: 0, s: 'Burgundy suspenders with genuine leather, made in Czechia.' }] },
      { code: 'PSSK120BR2', lang: 'en', field: 'seo_url', value: 'mens-burgundy-wide-suspenders',
        source: 'bordo-panske-siroke-ksandy', state: 'ok', translated: 'mens-burgundy-wide-suspenders', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'en', field: 'redirect', value: '/p/bordo-panske-siroke-ksandy\n/p/burgundy-suspenders',
        source: '/p/bordo-siroke-ksandy', state: 'ok', translated: '/p/bordo-panske-siroke-ksandy\n/p/burgundy-suspenders', translatedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
        model: 'claude-sonnet-5', manual: false },
      { code: 'PSSK120BR2', lang: 'de', field: 'title', value: '',
        source: 'Bordó pánské široké kšandy s černou pravou kůží', state: 'missing', translated: null, translatedAt: null,
        model: '', manual: false },
      { code: 'PSSK120BR2', lang: 'de', field: 'short', value: '',
        source: '<p>Bordó pánské kšandy z kvalitní pruženky…</p>', state: 'missing', translated: null, translatedAt: null,
        model: '', manual: false },
      { code: 'PSSK120BR2', lang: 'de', field: 'long', value: '',
        source: '<p data-start="67">Široké kšandy v bordó odstínu s pravou kůží…</p>', state: 'missing', translated: null, translatedAt: null,
        model: '', manual: false },
      { code: 'PSSK120BR2', lang: 'de', field: 'seo_title', value: '',
        source: 'Bordó široké kšandy | Quentino', state: 'missing', translated: null, translatedAt: null,
        model: '', manual: false },
      { code: 'PSSK120BR2', lang: 'de', field: 'seo_desc', value: '',
        source: 'Bordó pánské kšandy s pravou kůží, vyrobené v ČR.', state: 'missing', translated: null, translatedAt: null,
        model: '', manual: false },
      { code: 'PSSK120BR2', lang: 'de', field: 'seo_url', value: '',
        source: 'bordo-panske-siroke-ksandy', state: 'missing', translated: null, translatedAt: null,
        model: '', manual: false },
      { code: 'PSSK120BR2', lang: 'de', field: 'redirect', value: '',
        source: '/p/bordo-siroke-ksandy', state: 'missing', translated: null, translatedAt: null,
        model: '', manual: false }
    ],
    'ptrans:plan': 12,
    'ptrans:estimate': { products: 6, fields: 24, memory: 7, chars: 9400, seconds: 158,
      speed: { wait: 4, cps: 85 }, lanes: 2 },
    'ptrans:sourceGaps': {
      sourceLang: 'cz',
      total: 31,
      fields: [
        { field: 'seo_title', label: 'SEO titulek', missing: 7 },
        { field: 'seo_desc', label: 'SEO popis', missing: 12 },
        { field: 'seo_url', label: 'SEO adresa', missing: 0 },
        { field: 'google_title', label: 'Google titulek', missing: 9 },
        { field: 'google_desc', label: 'Google popis', missing: 3 }
      ]
    },
    'ptrans:fillSource': { done: 31, failed: 0, errors: [] },
    'ptrans:redirectPreview': { oldPath: '/p/bordo-panske-siroke-ksandy',
      list: ['/p/bordo-siroke-ksandy', '/p/bordo-panske-siroke-ksandy'] },
    'supabase:status': [
      { host: 'xyzchat.supabase.co', uses: ['chat'],
        lastSeen: '2026-08-24T09:00:00Z', idleDays: 0, warn: false },
      { host: 'xyzmedia.supabase.co', uses: ['média pro Instagram'],
        lastSeen: '2026-08-19T12:00:00Z', idleDays: 5, warn: true }
    ],
    'supabase:ping': { result: [], status: [] },
    'supabase:vypadky': [],
    'supabase:zaloha': { soubor: '', tabulky: {}, slozka: '/Users/patrik/iCloud/QuentinoMail-sync/Supabase-zalohy', kdy: '2026-12-24T03:12:00Z' },
    'orderfeed:contact': {
      phone: '+420607043067', name: 'Jana Nováková', orders: 3, via: 'podle e-mailu',
      order: { code: '023687', market: 'cz', status: 'Doručeno', paid: true, paidDate: '2026-08-10',
        resolved: true, invoice: '023689', createdAt: '2026-08-09T17:47:26+02:00',
        updatedAt: '2026-08-24T11:55:12+02:00', currency: 'CZK', total: 548,
        tracking: 'NB9574204633L', customerId: '20571', name: 'Jana Nováková',
        email: 'jana.novakova@seznam.cz', phone: '+420607043067',
        shipment: 'Balíkovna', payment: 'Bankovní převod',
        items: [{ title: 'Světle růžové pánské kšandy', code: 'PS120SR', quantity: 1, price: 479 }] }
    },
    'orderfeed:list': {
      stats: { total: 4182, withPhone: 3971, markets: [{ market: 'cz', n: 3410 }, { market: 'sk', n: 612 }, { market: 'en', n: 160 }] },
      feeds: [
        { id: 'feed1', label: 'posledních 24h', market: 'cz', recent: true, enabled: true,
          everyMinutes: 5, urlHint: 'www.quentino.cz/…-iBFIpamZa4', orders: 3410,
          newest: '2026-08-24T10:40:00+02:00', lastSync: '2026-08-24T11:58:00Z', lastError: '' },
        { id: 'feed2', label: 'CZ vše', market: 'cz', recent: false, enabled: true,
          everyMinutes: 720, urlHint: 'www.quentino.cz/…-qNj8D9bR95', orders: 3410,
          newest: '2026-08-24T10:40:00+02:00', lastSync: '2026-08-24T06:00:00Z', lastError: '' },
        { id: 'feed3', label: 'SK vše', market: 'sk', recent: false, enabled: true,
          everyMinutes: 720, urlHint: 'www.quentino.sk/…-KOfIk1SiRF', orders: 612,
          newest: '2026-08-23T19:12:00+02:00', lastSync: '2026-08-24T06:01:00Z', lastError: '' }
      ]
    },
    'orderfeed:byEmail': [],
    'orderfeed:byCode': null,
    'ptrans:trials': {
      open: 2,
      trials: [
        { id: 1, code: 'STUHA07', lang: 'cz', field: 'google_title', category: 'Stuhy',
          title: 'Barevná dámská stuha s květy', chosen: '', createdAt: '2026-08-24T09:00:00Z',
          variantA: 'Dámská stuha barevná s květy Quentino',
          variantB: 'Barevná dámská stuha s květy Quentino' },
        { id: 2, code: 'PSSK120BR2', lang: 'cz', field: 'google_title', category: 'Široké kšandy',
          title: 'Bordó pánské široké kšandy s černou kůží', chosen: '',
          createdAt: '2026-08-24T09:02:00Z',
          variantA: 'Pánské široké kšandy bordó s černou kůží Quentino',
          variantB: 'Bordó pánské široké kšandy s černou kůží Quentino' }
      ],
      styles: [
        { lang: 'cz', category: 'Úzké kšandy', kind: 'google_title', hits: 34,
          example: 'Pánské kšandy světle modré Quentino',
          rejected: 'Světle modré pánské kšandy Quentino', updatedAt: '2026-08-23T18:00:00Z' }
      ]
    },
    'ptrans:proposeFix': {
      code: 'PKSBA05', lang: 'cz', category: 'Vzorované kapesníčky do saka',
      current: 'Černý pánský kapesníček šedo růžovými květy',
      suggested: 'Černý pánský kapesníček se šedo růžovými květy',
      pattern: '{…} pánský kapesníček s {…}', note: 'přibylo: se'
    },
    'ptrans:acceptFix': true,
    'ptrans:chooseVariant': { trial: null, affected: ['A', 'B', 'C'], category: 'Stuhy', lang: 'cz' },
    'ptrans:dropTrial': true,
    'ptrans:dropStyle': true,
    'ptrans:consistency': {
      patterns: [
        { category: 'Kravaty', lang: 'en', pattern: "Men\'s {…} tie", samples: 42, matching: 39 },
        { category: 'Kšandy', lang: 'en', pattern: "Men\'s {…} suspenders", samples: 31, matching: 31 },
        { category: 'Motýlci', lang: 'en', pattern: "Men\'s {…} bow tie", samples: 18, matching: 13 }
      ],
      deviations: [
        { code: 'PKT23', title: 'Bordó pánská kravata BULDOČCI', translated: 'Burgundy tie for men BULLDOGS',
          category: 'Kravaty', lang: 'en', pattern: "Men\'s {…} tie" },
        { code: 'PMB07', title: 'Černý pánský motýlek', translated: 'Black bow tie mens',
          category: 'Motýlci', lang: 'en', pattern: "Men\'s {…} bow tie" }
      ]
    },
    'ptrans:exportPreview': { products: 137, fields: 812 },
    'ptrans:google': [
      { lang: 'cz', bundleReason: 'název spojuje dva výrobky (ksandy + motylek)', bundleLearned: false,
        fields: [
          { field: 'google_title', label: 'Titulek', manual: false,
            value: 'Bordó pánské široké kšandy s pravou kůží | Quentino',
            feed: 'Bordó pánské široké kšandy s pravou kůží | Quentino',
            suggested: 'Bordó pánské široké kšandy Bordó 3,5 cm | Quentino' },
          { field: 'google_desc', label: 'Popis', manual: false,
            value: 'Bordó pánské kšandy Quentino z kvalitní pruženky, šířka 3,5 cm, kovové klipy a pravá kůže. Vyrobeno v České republice.',
            feed: 'Bordó pánské kšandy Quentino z kvalitní pruženky, šířka 3,5 cm, kovové klipy a pravá kůže. Vyrobeno v České republice.',
            suggested: '' },
          { field: 'google_color', label: 'Barva', value: '', feed: '', suggested: 'Červená', manual: false },
          { field: 'google_gender', label: 'Pohlaví', value: 'male', feed: 'male', suggested: 'male', manual: false },
          { field: 'google_age', label: 'Věková skupina', value: '', feed: '', suggested: 'adult', manual: false },
          { field: 'google_condition', label: 'Stav', value: 'new', feed: 'new', suggested: 'new', manual: false },
          { field: 'google_bundle', label: 'Set', value: 'yes', feed: '', suggested: 'yes', manual: true },
          { field: 'google_identifier', label: 'Má čárový kód', value: 'no', feed: 'no', suggested: 'no', manual: false }
        ] }
    ],
    'ptrans:auditOf': [
      { code: 'PSSK120BR2', title: 'Bordó pánské široké kšandy s černou pravou kůží', lang: 'cz', score: 62,
        issues: [
          { key: 'google_color.missing', severity: 'warn', field: 'google_color', fixable: true,
            message: 'Chybí barva pro Google. Z parametru vychází „Červená".' },
          { key: 'google_age.missing', severity: 'warn', field: 'google_age', fixable: true,
            message: 'Chybí věková skupina (vychází „adult").' },
          { key: 'seo_desc.short', severity: 'warn', field: 'seo_desc', fixable: true,
            message: 'Meta popis má 48 znaků, nevyužívá dostupné místo.' },
          { key: 'param.material', severity: 'info', fixable: false,
            message: 'Produkt nemá parametr Materiál.' }
        ] }
    ],
    'ptrans:audit': {
      checked: 3612, averageScore: 88,
      byLang: [
        { lang: 'cz', average: 83, errors: 79, warnings: 239 },
        { lang: 'sk', average: 91, errors: 67, warnings: 63 },
        { lang: 'en', average: 91, errors: 67, warnings: 29 }
      ],
      top: [
        { key: 'identifier.mismatch', severity: 'warn', count: 200,
          message: 'Produkt nemá EAN, ale nemá ani nastavené „nemá čárový kód" — Google pak nabídku hůř páruje.' },
        { key: 'google_color.missing', severity: 'warn', count: 54,
          message: 'Chybí barva pro Google. Z parametru vychází „Červená".' },
        { key: 'seo_title.offtopic', severity: 'warn', count: 41,
          message: 'SEO titulek neobsahuje hlavní slovo z názvu produktu.' },
        { key: 'google_title.missing', severity: 'error', count: 39,
          message: 'Chybí titulek pro Google Nákupy.' },
        { key: 'google_desc.promo', severity: 'error', count: 25,
          message: 'Popis pro Google obsahuje reklamní text nebo výzvu ke kliknutí.' }
      ]
    },
    'ptrans:worst': [
      { code: 'PSSK120BR2', title: 'Bordó pánské široké kšandy s černou pravou kůží', score: 7, errors: 4 },
      { code: 'PKT23', title: 'Bílá svatební regata s jemnou strukturou a kapesníčkem', score: 7, errors: 4 },
      { code: 'MZU01', title: 'Bílý pánský kapesníček do saka s tmavě fialovým lemem', score: 24, errors: 3 }
    ],
    'ptrans:colors': {
      rules: [
        { source: 'modra', base: 'modra', hits: 210, origin: 'feed', locked: false },
        { source: 'vinova', base: 'cervena', hits: 58, origin: 'feed', locked: false },
        { source: 'smetanova', base: 'bezova', hits: 31, origin: 'feed', locked: false },
        { source: 'smaragdova', base: 'zelena', hits: 4, origin: 'manual', locked: true }
      ],
      base: [
        { key: 'cerna', labels: { cz: 'Černá', sk: 'Čierna', en: 'Black', de: 'Schwarz' } },
        { key: 'modra', labels: { cz: 'Modrá', sk: 'Modrá', en: 'Blue', de: 'Blau' } },
        { key: 'zelena', labels: { cz: 'Zelená', sk: 'Zelená', en: 'Green', de: 'Grün' } },
        { key: 'cervena', labels: { cz: 'Červená', sk: 'Červená', en: 'Red', de: 'Rot' } },
        { key: 'bezova', labels: { cz: 'Béžová', sk: 'Béžová', en: 'Beige', de: 'Beige' } },
        { key: 'vicebarevna', labels: { cz: 'Vícebarevná', sk: 'Viacfarebná', en: 'Multicolour', de: 'Mehrfarbig' } }
      ]
    },
    'ptrans:bundles': {
      rules: [
        { category: 'Pánské sety Motýlek a Kšandy', pattern: 'ksandy motylek', isBundle: true, hits: 30, updatedAt: null },
        { category: '', pattern: 'motylek kvetinka', isBundle: false, hits: 4, updatedAt: null }
      ],
      preview: {
        total: 1204, bundles: 153,
        samples: [
          { code: 'PSSK120BR2', title: 'Stříbrné pánské kšandy s motýlkem',
            reason: 'název spojuje dva výrobky (ksandy + motylek)' },
          { code: 'PKT23', title: 'Starorůžový set s květovaným motýlkem pro tátu a syna',
            reason: 'název obsahuje „set"' }
        ]
      }
    },
    'ptrans:learnColors': { products: 1192, learned: 19, unknown: [] },
    'ptrans:auditSummary': null,
    'ptrans:memory': {
      entries: [
        { id: 1, kind: 'term', lang: 'en', source: 'kšandy', target: 'suspenders', category: '',
          hits: 96, confidence: 0.97, origin: 'feed', locked: 0 },
        { id: 2, kind: 'term', lang: 'en', source: 'pánská kravata', target: "men's necktie", category: '',
          hits: 121, confidence: 0.98, origin: 'feed', locked: 0 },
        { id: 3, kind: 'term', lang: 'en', source: 'kapesníček', target: "men's pocket square",
          category: '', hits: 64, confidence: 0.93, origin: 'feed', locked: 0 },
        { id: 4, kind: 'term', lang: 'en', source: 'motýlek matný', target: 'matte bow tie',
          category: 'Motýlci', hits: 12, confidence: 1, origin: 'manual', locked: 1 }
      ],
      stats: [
        { lang: 'sk', terms: 503, patterns: 35, examples: 123, manual: 2 },
        { lang: 'en', terms: 461, patterns: 35, examples: 121, manual: 1 }
      ]
    },
    'ptrans:learn': [{ lang: 'en', pairs: 461, terms: 461, patterns: 35, examples: 121 }],
    // Přílohy článků: kam se nahrávají a jaké složky správce souborů zná
    // Recenze zákazníků — správa, překlad a vystavení do Supabase
    'reviews:state': (function () {
      var foto = function (i) { return THUMBS[i % THUMBS.length]; };
      var rec = function (id, caption, review, name, sk, en, active) {
        var langs = { cz: { caption: caption, review: review || '', name: name || '' } };
        if (sk) langs.sk = { caption: sk, review: review || '', name: name || '' };
        if (en) langs.en = { caption: en, review: review || '', name: name || '' };
        return {
          id: id, image: foto(id.length), width: 1000, height: 1000,
          sort: 0, active: active !== false, langs: langs,
          createdAt: '2026-09-01T10:00:00Z', updatedAt: '2026-09-13T09:00:00Z'
        };
      };
      return {
        items: [
          rec('a', 'Ženich a naše <strong><a href="https://www.quentino.cz/motylek-a-ksandy">sety kšand s motýlkem</a></strong>.',
            '„Doplňky sedly perfektně, všechno dorazilo rychle. Doporučuju!"', 'Tomáš',
            'Ženích a naše <strong><a href="https://www.quentino.sk/motylik-a-traky">sety trakov s motýlikom</a></strong>.',
            'The groom and our <strong><a href="https://www.wearquentino.com/bow-tie-and-suspenders-sets">brace sets</a></strong>.'),
          rec('bb', 'Nevěsta s měsíčním miminkem s <strong><a href="https://www.quentino.cz/mini-motylky">MINI motýlkem</a></strong>.',
            '„Nikde jinde jsme mini motýlka nenašli. Děkujeme!"', 'Kateřina'),
          rec('ccc', 'Tatínek se synem z kolekce Táta a syn.', '', '',
            'Otecko so synom z kolekcie Otec a syn.', 'Dad and son from the Father & Son collection.'),
          rec('dddd', 'Vánoční focení v béžových odstínech.', '', '', '', '', false)
        ],
        config: {
          url: 'https://xyzabc.supabase.co', hasKey: true, bucket: 'web',
          path: 'quentino-recenze.json', ready: true,
          publicUrl: 'https://xyzabc.supabase.co/storage/v1/object/public/web/quentino-recenze.json'
        },
        publishedAt: new Date(Date.now() - 7200000).toISOString(),
        dirty: true,
        error: '',
        script: '<script defer>\n(function (SOURCE, FALLBACK, CONFIG) {\n  /* … zeď s recenzemi … */\n})(\n'
          + '"https://xyzabc.supabase.co/storage/v1/object/public/web/quentino-recenze.json",\n'
          + '[{"img":"https://quentino.s19.cdn-upgates.com/…","w":1000,"h":1000}],\n'
          + '{"maxCards":32,"initialRows":2}\n);\n<\/script>'
      };
    })(),
    'reviews:nextSort': -1,

    /*
     * Nový produkt. Ukazuje se rozdělaný kus podle předlohy: část textu je
     * pořád z předlohy (modrá barva), část už přepsaná — přesně stav, ve
     * kterém se pozná, jestli je vidět, co ještě zbývá.
     */
    'np:state': (function () {
      var texty = function (title, short, long) {
        return {
          title: title, short: short, long: long,
          seo_title: '', seo_desc: '', seo_url: '', google_title: '', google_desc: ''
        };
      };
      return {
        sourceLang: 'cz',
        langs: ['cz', 'sk', 'en'],
        categories: null,
        // Slovensky i anglicky se prodává v eurech — políčko na cenu má být jedno
        currencies: { cz: 'CZK', sk: 'EUR', en: 'EUR' },
        drafts: [
          {
            id: 'np-1', code: 'KR00999', ean: '', manufacturer: 'Quentino',
            templateCode: 'KR00100',
            categories: ['K00028', 'K00010'], mainCategory: 'K00028',
            images: [
              { url: THUMBS[0], name: 'kravata-zelena-1.webp', main: true },
              { url: THUMBS[1], name: 'kravata-zelena-2.webp', main: false }
            ],
            params: [
              { name: 'Barva', value: 'zelená', fromTemplate: true },
              { name: 'Šířka', value: '7 cm', fromTemplate: true }
            ],
            langs: {
              cz: texty('Kravata zelená hladká',
                '<p>Zelená kravata bez vzoru.</p>',
                '<p>Modrá se hodí k šedému obleku a jemný vzor ji drží decentní.</p>')
            },
            google: {}, prices: { cz: '890' },
            /*
             * Půl práce hotové: krátký popis už je přepsaný (barva z předlohy
             * v něm není), dlouhý pořád mluví o modré. Přesně ten stav, ve
             * kterém se pozná, jestli je vidět, co ještě zbývá.
             */
            specifics: [
              { lang: 'cz', field: 'short', text: 'Modrá', why: 'barva' },
              { lang: 'cz', field: 'long', text: 'Modrá', why: 'barva' },
              { lang: 'cz', field: 'long', text: 'jemný vzor', why: 'vzor' }
            ],
            state: 'draft', createdAt: '2026-09-13T08:00:00Z',
            updatedAt: '2026-09-13T09:30:00Z', exportedAt: null,
            gaps: [
              { key: 'seo', label: 'SEO texty', level: 'warn' },
              { key: 'google', label: 'Texty pro Google', level: 'warn' },
              { key: 'lang:sk', label: 'Překlad do SK', level: 'warn' },
              { key: 'lang:en', label: 'Překlad do EN', level: 'warn' }
            ]
          },
          {
            id: 'np-2', code: '', ean: '', manufacturer: '', templateCode: '',
            categories: [], mainCategory: '', images: [], params: [],
            langs: { cz: texty('', '', '') },
            google: {}, prices: {}, specifics: [],
            state: 'draft', createdAt: '2026-09-12T08:00:00Z',
            updatedAt: '2026-09-12T08:00:00Z', exportedAt: null,
            gaps: [
              { key: 'code', label: 'Kód produktu', level: 'blocker' },
              { key: 'title', label: 'Český název', level: 'blocker' },
              { key: 'short', label: 'Krátký popis', level: 'blocker' },
              { key: 'long', label: 'Dlouhý popis', level: 'blocker' },
              { key: 'category', label: 'Hlavní kategorie', level: 'blocker' },
              { key: 'price', label: 'Cena v korunách', level: 'blocker' }
            ]
          },
          /*
           * Uložený v katalogu, přeložený — jenže čeština se po překladu
           * změnila. Slovenský název a krátký popis jsou zastaralé.
           */
          {
            id: 'np-3', code: 'PMKV93', ean: '', manufacturer: 'Quentino', templateCode: 'PMKV92',
            categories: ['K00028'], mainCategory: 'K00028',
            images: [{ url: THUMBS[2] || THUMBS[0], name: 'zeleny-motylek-pmkv93-01.webp', main: true }],
            params: [{ name: 'Barva', value: 'zelená', fromTemplate: false }],
            langs: {
              cz: texty('Zelený pánský motýlek s puntíky', '<p>Zelený motýlek s béžovými puntíky.</p>', '<p>Lahvově zelená s puntíky.</p>'),
              sk: texty('Bordový pánsky motýlik s bodkami', '<p>Bordový motýlik s béžovými bodkami.</p>', '<p>Fľašovo zelená s bodkami.</p>'),
              en: texty('Green men\'s bow tie with dots', '<p>Green bow tie with beige dots.</p>', '<p>Bottle green with dots.</p>')
            },
            google: {}, prices: { cz: '590' }, specifics: [],
            zdroj: { sk: { title: 'a', short: 'b' }, en: {} },
            state: 'exported', createdAt: '2026-12-18T08:00:00Z',
            updatedAt: '2026-12-19T09:30:00Z', exportedAt: '2026-12-19T09:00:00Z',
            gaps: [
              { key: 'stale:sk:title,short', label: 'Překlad SK je starší než čeština', level: 'warn' }
            ]
          }
        ]
      };
    })(),
    'np:nextCode': 'KR01000',
    'np:series': [],
    'articles:uploadFiles': [{ name: 'kravata.webp', url: 'https://quentino.cz/kravata.webp' }],
    'fotky:oznacNahrane': null,
    'np:categories': {
      at: '2026-09-13T08:00:00Z',
      source: 'https://www.quentino.cz/export-categories-tajne.xml',
      items: [
        { code: 'K00010', id: '10', parentId: '', active: true, type: 'siteWithProducts',
          names: { cz: 'Doplňky' }, holdsProducts: true, depth: 0, path: 'Doplňky' },
        { code: 'K00028', id: '28', parentId: '10', active: true, type: 'siteWithProducts',
          names: { cz: 'Kravaty' }, holdsProducts: true, depth: 1, path: 'Doplňky / Kravaty' },
        { code: 'K00029', id: '29', parentId: '10', active: true, type: 'siteWithProducts',
          names: { cz: 'Motýlky' }, holdsProducts: true, depth: 1, path: 'Doplňky / Motýlky' },
        { code: 'K00030', id: '30', parentId: '28', active: true, type: 'siteWithProducts',
          names: { cz: 'Úzké kravaty' }, holdsProducts: true, depth: 2, path: 'Doplňky / Kravaty / Úzké kravaty' },
        { code: 'K00040', id: '40', parentId: '', active: true, type: 'siteWithProducts',
          names: { cz: 'Kšandy' }, holdsProducts: true, depth: 0, path: 'Kšandy' },
        { code: 'K00041', id: '41', parentId: '40', active: true, type: 'siteWithProducts',
          names: { cz: 'Dětské kšandy' }, holdsProducts: true, depth: 1, path: 'Kšandy / Dětské kšandy' },
        // Stránka v menu — k zařazení zboží se nesmí nabídnout
        { code: 'C-ONAS', id: '5', parentId: '', active: true, type: 'url',
          names: { cz: 'O nás' }, holdsProducts: false, depth: 0, path: 'O nás' }
      ]
    },
    'np:checkCode': { taken: false, title: '' },
    /*
     * Číselník parametrů z feedu. „Barva" je zavedená i s překlady, „Šířka"
     * má jen češtinu — na obou se pozná, jestli rozhraní rozliší parametr,
     * který e-shop zná celý, od toho, kde překlad chybí.
     */
    'np:params': {
      names: [
        { key: 'barva', nameKey: '', hits: 420, langs: { cz: 'Barva', sk: 'Farba', en: 'Colour' } },
        { key: 'sirka', nameKey: '', hits: 180, langs: { cz: 'Šířka' } },
        { key: 'material', nameKey: '', hits: 150, langs: { cz: 'Materiál', sk: 'Materiál', en: 'Material' } }
      ],
      values: [
        { key: 'zelena', nameKey: 'barva', hits: 30, langs: { cz: 'zelená', sk: 'zelená', en: 'green' } },
        { key: 'modra', nameKey: 'barva', hits: 55, langs: { cz: 'modrá', sk: 'modrá', en: 'blue' } },
        { key: '7 cm', nameKey: 'sirka', hits: 60, langs: { cz: '7 cm' } }
      ]
    },
    'np:checkParam': { name: {}, value: {}, knownName: false, knownValue: false },
    'np:proposeParams': [
      { name: 'Materiál', value: 'mikrovlákno', why: 'z dlouhého popisu', known: true },
      { name: 'Vzor', value: 'hladká', why: 'z názvu', known: false }
    ],
    'np:relearnParams': { names: 3, values: 3 },
    // Kurz ČNB pro přibližnou cenu v eurech
    'np:rate': { rate: 24.26, day: '11.09.2026', at: '2026-09-14T06:00:00Z' },


    'articles:filesUrl': {
      url: 'https://quentino.admin.s19.upgates.com/manager/files/default/default/1019/?filesPaginator-page=1',
      learned: false, folder: '1019',
      folders: [
        { id: '1019', name: 'Blog' }, { id: '1000', name: 'Grafika' },
        { id: '2', name: 'Produkty' }, { id: '1', name: 'Soubory' }
      ]
    },
    'articles:filesFolder': '1019',
    // Strom kategorií s adresami v jazycích článků
    'articles:categories': {
      at: '2026-12-22T09:00:00Z', pozor: '',
      items: [
        { code: 'K00010', id: '10', depth: 0, path: 'Pro pány', name: 'Pro pány', type: 'site', holdsProducts: false, urls: {} },
        { code: 'K00028', id: '28', depth: 1, path: 'Pro pány / Kravaty', name: 'Kravaty', type: 'siteWithProducts', holdsProducts: true,
          urls: { cz: 'https://www.quentino.cz/kravaty', sk: 'https://www.quentino.sk/kravaty', en: 'https://www.wearquentino.com/neckties' } },
        { code: 'K00024', id: '24', depth: 1, path: 'Pro pány / Kšandy', name: 'Kšandy', type: 'siteWithProducts', holdsProducts: true,
          urls: { cz: 'https://www.quentino.cz/ksandy', sk: 'https://www.quentino.sk/traky' } },
        { code: 'K00040', id: '40', depth: 0, path: 'Pro děti', name: 'Pro děti', type: 'siteWithProducts', holdsProducts: true,
          urls: { cz: 'https://www.quentino.cz/pro-deti', sk: 'https://www.quentino.sk/pre-deti', en: 'https://www.wearquentino.com/kids' } }
      ]
    },
    'articles:linkTargets': [
      { id: 2, title: 'Jak vybrat motýlka na svatbu podle barvy obleku',
        urls: { cz: 'https://www.quentino.cz/a/jak-vybrat-motylka', sk: 'https://www.quentino.sk/a/ako-vybrat-motylika' } },
      { id: 4, title: 'Kšandy nebo pásek?', urls: { cz: 'https://www.quentino.cz/a/ksandy-nebo-pasek' } }
    ],
    'articles:knowledge': [
      { id: 1, kind: 'soubor', title: 'Příručka společenského oblékání', fileName: 'prirucka-etiketa.pdf', articleId: null,
        enabled: true, chars: 48200, preview: 'Společenský oděv se řídí příležitostí a denní dobou. Smoking patří k večerním akcím…',
        createdAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z' },
      { id: 2, kind: 'text', title: 'Barvy kravat k oblekům', fileName: '', articleId: null, enabled: true, chars: 3400,
        preview: '## Námořnická modř\nK tmavě modrému obleku sedí bordó, starorůžová, šalvějová…',
        createdAt: '2026-12-21T10:00:00Z', updatedAt: '2026-12-21T10:00:00Z' },
      { id: 3, kind: 'clanek', title: 'Jak vybrat motýlka na svatbu podle barvy obleku', fileName: '', articleId: 2,
        enabled: false, chars: 8900, preview: 'Motýlek je na svatbě vidět víc než kravata…',
        createdAt: '2026-12-22T10:00:00Z', updatedAt: '2026-12-22T10:00:00Z' }
    ],
    'articles:knowledgeText': '## Námořnická modř\nK tmavě modrému obleku sedí bordó, starorůžová, šalvějová.',
    'articles:knowledgePick': { added: [], pdf: [], errors: [] },
    'articles:knowledgeAdd': { id: 9, kind: 'text', title: 'Nový', fileName: '', articleId: null, enabled: true, chars: 10,
      preview: 'Nový text', createdAt: '2026-12-23T10:00:00Z', updatedAt: '2026-12-23T10:00:00Z' },
    'articles:knowledgeArticle': { id: 10, kind: 'clanek', title: 'Kšandy nebo pásek?', fileName: '', articleId: 4, enabled: true,
      chars: 5000, preview: '…', createdAt: '2026-12-23T10:00:00Z', updatedAt: '2026-12-23T10:00:00Z' },
    'articles:knowledgeUpdate': { id: 1, kind: 'soubor', title: 'Příručka', fileName: 'p.pdf', articleId: null, enabled: false,
      chars: 1, preview: '', createdAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z' },
    'articles:knowledgeRemove': true,
    'articles:overview': {
      settings: {
        sourceLang: 'cz',
        languages: [
          { code: 'cz', label: 'Čeština', enabled: true, domain: 'https://www.quentino.cz' },
          { code: 'sk', label: 'Slovenština', enabled: true, domain: 'https://www.quentino.sk' },
          { code: 'en', label: 'Angličtina', enabled: true, domain: 'https://www.wearquentino.com' }
        ],
        prompt: 'Jsi zkušený copywriter české rodinné značky Quentino…',
        wordCount: 900, model: '', researchTerms: true, productPrefix: '/p/', articlePrefix: '/a/'
      },
      summary: { total: 25, drafts: 3, byLang: [{ lang: 'cz', n: 25 }, { lang: 'sk', n: 25 }, { lang: 'en', n: 25 }] },
      running: null, checking: null, urlmap: 348
    },
    'articles:list': [
      { id: 1, articleId: '67', topic: 'Co obléct dětem na vysvědčení a první školní den',
        status: 'ready', sourceLang: 'cz', wordCount: 1200, langs: ['cz', 'sk', 'en'], prompt: '',
        brief: { products: ['PKT23'], productImages: {}, includeProductImages: true, productLayout: 'block',
          productSize: 'medium', images: [], links: [], titleFixed: false, title: '' },
        terms: '', origin: 'import', createdAt: '', updatedAt: '',
        versions: [{ lang: 'cz', state: 'imported', words: 1375 }, { lang: 'sk', state: 'translated', words: 1435 },
          { lang: 'en', state: 'imported', words: 1873 }] },
      { id: 2, articleId: null, topic: 'Jak vybrat motýlka na svatbu podle barvy obleku',
        status: 'draft', sourceLang: 'cz', wordCount: 900, langs: ['cz', 'sk'], prompt: '',
        brief: { products: [], productImages: {}, includeProductImages: true, productLayout: 'block',
          productSize: 'medium', images: [], links: [], titleFixed: false, title: '' },
        terms: '', origin: 'new', createdAt: '', updatedAt: '',
        versions: [{ lang: 'cz', state: 'generated', words: 942 }, { lang: 'sk', state: 'empty', words: 0 }] },
      { id: 3, articleId: null, topic: '', status: 'draft', sourceLang: 'cz', wordCount: 600,
        langs: ['cz'], prompt: '',
        brief: { products: [], productImages: {}, includeProductImages: true, productLayout: 'block',
          productSize: 'medium', images: [], links: [], titleFixed: false, title: '' },
        terms: '', origin: 'new', createdAt: '', updatedAt: '', versions: [] }
    ],
    'articles:get': {
      id: 1, articleId: '67', topic: 'Co obléct dětem na vysvědčení a první školní den',
      status: 'ready', sourceLang: 'cz', wordCount: 1200, langs: ['cz', 'sk', 'en'], prompt: '',
      brief: {
        products: ['PKT23', 'PMKV92', 'KSB12', 'PKS05', 'MZU01', 'DKR07'], productImages: {}, includeProductImages: true,
        productLayout: 'block', productSize: 'medium',
        images: [{ url: 'https://quentino.s19.cdn-upgates.com/q/priklad.jpg',
          description: 'Tobias s vysvědčením', size: 'auto', layout: 'block', isListing: true },
          { url: 'https://quentino.s19.cdn-upgates.com/q/detail.jpg', description: 'Detail uzlu dětské kravaty',
            caption: 'Šalvějová kravata sedí i k tmavému saku', captionMode: 'exact', size: 'medium', layout: 'right' }],
        videos: [{ url: 'https://youtu.be/dQw4w9WgXcQ', description: 'Jak uvázat dětskou kravatu',
          caption: 'Uzel zvládne i prvňák', captionMode: 'free', play: 'loop', size: 'medium', layout: 'block' }],
        links: [{ name: 'Dětské kravaty', urls: { cz: 'https://www.quentino.cz/detske-kravaty/' }, category: 'K00028' }],
        titleFixed: false, title: 'Co obléct dětem na vysvědčení',
        experience: 'Na vysvědčení si rodiče nejčastěji berou kravatu ve stejné barvě jako tatínek.',
        knowledge: { use: true, ids: null }
      },
      terms: 'HLAVNÍ: co obléct dětem na vysvědčení\nVEDLEJŠÍ: dětská kravata, slavnostní oblečení pro chlapce…',
      origin: 'import', createdAt: '2026-07-07T16:54:38Z', updatedAt: '2026-08-20T10:00:00Z',
      versions: [
        { lang: 'cz', title: 'Co obléct dětem na vysvědčení a první školní den', slug: 'co-oblect-detem',
          short: 'Jak slavnostně obléct chlapce na vysvědčení nebo první školní den.',
          long: '<div style="max-width:900px;margin:0 auto;line-height:1.7"><p style="text-align:justify">Vysvědčení nebo první školní den — to není jen další ráno.</p><h2 style="font-size:1.4rem">Proč na tom záleží</h2><p style="text-align:justify">Oblečení je jeden z nejjednodušších způsobů, jak dítěti ukázat, že daný den má váhu.</p><p><a href="https://www.quentino.cz/p/salvejove-zelena-detska-kravata">Šalvějově zelená dětská kravata</a></p></div>',
          seo_title: 'Co obléct dětem na vysvědčení | Quentino', seo_desc: 'Praktický průvodce slavnostním oblečením pro chlapce.',
          seo_url: 'co-oblect-detem-na-vysvedceni', state: 'imported', updatedAt: null, words: 1375 },
        { lang: 'sk', title: 'Čo obliecť deťom na vysvedčenie', slug: 'co-obliect-detom',
          short: 'Ako slávnostne obliecť chlapca na vysvedčenie.', long: '<p>Slovenská verze…</p>',
          seo_title: 'Čo obliecť deťom | Quentino', seo_desc: 'Sprievodca slávnostným oblečením.',
          seo_url: 'co-obliect-detom-na-vysvedcenie', state: 'translated', updatedAt: null, words: 1435 },
        { lang: 'en', title: 'What to Wear for the First Day of School', slug: 'what-to-wear',
          short: 'How to dress a boy for a school celebration.', long: '<p>English version…</p>',
          seo_title: 'What to Wear | Quentino', seo_desc: 'A practical guide.',
          seo_url: 'what-to-wear-first-day-school', state: 'imported', updatedAt: null, words: 1873 }
      ]
    },
    /* Fotky produktů — knihovna po kódech */
    'fotky:prehled': {
      koren: '/Users/p/Library/Mobile Documents/com~apple~CloudDocs/QuentinoMail-sync/Fotky produktů',
      celkem: 3, souhrn: { prace: 3, 'k-webu': 1, 'k-uprave': 1, 'ceka-na-produkt': 1, hotovo: 4 },
      polozky: [
        { kod: 'PMKV92', nazev: 'Bordó pánský motýlek s béžovým lemem a puntíky', nahled: '', nahledMistni: '/k/PMKV92/foceni/PMKV92-01.jpg',
          naEshopu: true, rozpracovany: false, pocty: { foceni: 3, upravene: 2, web: 1, eshop: 2 }, eshopFeed: 2,
          kUprave: 1, kWebu: 1, kNahrani: 0, stav: 'k-webu', zmeneno: '2026-12-19T09:00:00Z' },
        { kod: 'PMKVB', nazev: 'Bordó pánský motýlek s černým vzorem včetně kapesníčku', nahled: '', nahledMistni: '/k/PMKVB/foceni/PMKVB-01.jpg',
          naEshopu: true, rozpracovany: false, pocty: { foceni: 4, upravene: 0, web: 0, eshop: 0 }, eshopFeed: 6,
          kUprave: 4, kWebu: 0, kNahrani: 0, stav: 'k-uprave', zmeneno: '2026-12-19T08:00:00Z' },
        { kod: 'PMKV99', nazev: 'Zelený motýlek s jemným vzorem', nahled: '', nahledMistni: '/k/PMKV99/web/a.webp',
          naEshopu: false, rozpracovany: true, pocty: { foceni: 2, upravene: 2, web: 2, eshop: 0 }, eshopFeed: 0,
          kUprave: 0, kWebu: 0, kNahrani: 2, stav: 'ceka-na-produkt', zmeneno: '2026-12-18T15:00:00Z' }
      ]
    },
    'fotky:detail': (function () {
      var f = function (role, nazev, extra) {
        return Object.assign({ nazev: nazev, soubor: '/k/PMKV92/' + role + '/' + nazev, role: role, velikost: 4200000,
          zmeneno: '2026-12-19T09:00:00Z', raw: /CR3$/.test(nazev), prevoditelne: !/CR3$/.test(nazev),
          hlavni: false, nahrano: '', zdroj: '' }, extra || {});
      };
      return {
        kod: 'PMKV92', nazev: 'Bordó pánský motýlek s béžovým lemem a puntíky', nahled: '', naEshopu: true, rozpracovany: false,
        slozka: '/k/PMKV92', eshopFotky: [],
        fotky: {
          foceni: [f('foceni', 'PMKV92-01.CR3', { kUprave: false }), f('foceni', 'PMKV92-01.jpg', { kUprave: false }), f('foceni', 'PMKV92-02.jpg', { kUprave: true })],
          upravene: [f('upravene', 'PMKV92-01.jpg', { kWebu: false }), f('upravene', 'PMKV92-03.png', { kWebu: true })],
          web: [f('web', 'bordo-pansky-motylek-s-bezovym-lemem-a-puntiky-pmkv92-01.webp', { velikost: 180000, hlavni: true, nahrano: '2026-12-18T10:00:00Z', zdroj: 'PMKV92-01.jpg' })],
          eshop: []
        }
      };
    })(),
    'fotky:nahled': 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#fff"/><path d="M30 70 L100 100 L170 70 L170 130 L100 100 L30 130 Z" fill="#5a1f2b"/><circle cx="60" cy="95" r="4" fill="#e8dcb8"/><circle cx="140" cy="105" r="4" fill="#e8dcb8"/></svg>'),
    'fotky:precti': new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 8, 0, 0, 0, 8, 8, 2, 0, 0, 0, 75, 109, 41, 220, 0, 0, 0, 22, 73, 68, 65, 84, 120, 94, 99, 172, 208, 48, 98, 192, 6, 152, 176, 138, 50, 48, 12, 82, 9, 0, 169, 186, 0, 226, 134, 132, 66, 63, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]),
    'fotky:stavZalohy': { bezi: false, hotovo: 0, celkem: 0, stazeno: 0, preskoceno: 0, chyby: [], bajtu: 0, posledni: '2026-12-15T21:00:00Z' },
    'fotky:nastaveni': { koren: '/Users/p/Library/Mobile Documents/com~apple~CloudDocs/QuentinoMail-sync/Fotky produktů', vlastni: false,
      sdilena: '/Users/p/Library/Mobile Documents/com~apple~CloudDocs/QuentinoMail-sync', photoshop: '/Applications/Adobe Photoshop 2026/Adobe Photoshop 2026.app' },
    'fotky:photoshop': '/Applications/Adobe Photoshop 2026/Adobe Photoshop 2026.app',
    'fotky:autoZaloha': true,
    'fotky:misto': { foceni: 18e9, upravene: 4.2e9, web: 0.3e9, eshop: 2.1e9, celkem: 24.6e9 },
    'modely:stav': {
      zkontrolovano: new Date().toISOString(), chyba: '', nove: [],
      dostupne: [
        { id: 'claude-sonnet-5', nazev: 'Claude Sonnet 5', poskytovatel: 'anthropic', vydano: '2026-06-01' },
        { id: 'claude-sonnet-5-1', nazev: 'Claude Sonnet 5.1', poskytovatel: 'anthropic', vydano: '2026-11-20' },
        { id: 'claude-haiku-4-5-20251001', nazev: 'Claude Haiku 4.5', poskytovatel: 'anthropic', vydano: '2025-10-01' }
      ],
      ulohy: [
        { id: 'psani', nazev: 'Psaní', popis: 'Odpovědi, texty, koncepty', poskytovatel: 'anthropic', model: 'claude-sonnet-5', pouzity: 'claude-sonnet-5',
          novejsi: { id: 'claude-sonnet-5-1', nazev: 'Claude Sonnet 5.1', poskytovatel: 'anthropic', vydano: '2026-11-20' } },
        { id: 'clanky', nazev: 'Články', popis: 'Psaní a překlad článků', poskytovatel: 'anthropic', model: '', zdedi: 'psani', pouzity: 'claude-sonnet-5' }
      ]
    },
    'articles:seo': {
      skore: 76, hlavni: 'co obléct dětem na vysvědčení',
      body: [
        { uroven: 'ok', text: 'SEO titulek 41 znaků.' },
        { uroven: 'tip', text: 'SEO popis má jen 52 znaků — dá se využít víc (120–155).' },
        { uroven: 'pozor', text: 'Hlavní výraz „co obléct dětem na vysvědčení" chybí v prvním odstavci, žádném H2, SEO popisu.' },
        { uroven: 'tip', text: 'Bez čitelného FAQ — otázky a odpovědi rády citují AI vyhledávače. Otázka jako H3 s otazníkem, odpověď pod ní.' },
        { uroven: 'ok', text: '1 odkazů na e-shop.' },
        { uroven: 'ok', text: 'Strukturovaná data (článek, FAQ, drobečková navigace) doplní export.' }
      ],
      faq: [{ otazka: 'Musí mít kluk na vysvědčení kravatu?', odpoved: 'Nemusí — stačí košile a motýlek nebo jen pěkný svetr.' }],
      snippet: { titulek: 'Co obléct dětem na vysvědčení | Quentino', url: 'https://www.quentino.cz/a/co-oblect-detem-na-vysvedceni',
        popis: 'Praktický průvodce slavnostním oblečením pro chlapce.' },
      data: JSON.stringify({ '@context': 'https://schema.org', '@graph': [{ '@type': 'BlogPosting', headline: 'Co obléct dětem na vysvědčení a první školní den', inLanguage: 'cs-CZ' }] }, null, 2)
    },
    'articles:products': [
      { code: 'PKT23', title: 'Bordó pánská kravata BULDOČCI',
        url: 'https://www.quentino.cz/p/bordo-panska-kravata-buldocci', image: null,
        stock: 2, availability: 'Skladem více než 20 ks' },
      { code: 'MZU01', title: 'Bordó manžetové uzlíky',
        url: 'https://www.quentino.cz/p/bordo-manzetove-uzliky', image: null,
        stock: 0, availability: 'Není skladem' },
      { code: 'PMKV92', title: 'Bordó pánský motýlek s béžovým lemem', url: 'https://www.quentino.cz/p/bordo-motylek-lem', image: null, stock: 6, availability: 'Skladem' },
      { code: 'KSB12', title: 'Kšandy bordó s koženými poutky', url: 'https://www.quentino.cz/p/ksandy-bordo', image: null, stock: 4, availability: 'Skladem' },
      { code: 'PKS05', title: 'Kapesníček bílý hedvábný', url: 'https://www.quentino.cz/p/kapesnicek-bily', image: null, stock: 12, availability: 'Skladem' },
      { code: 'DKR07', title: 'Dětská kravata šalvějová', url: 'https://www.quentino.cz/p/detska-kravata-salvejova', image: null, stock: 3, availability: 'Skladem' }
    ],
    // Adresy odkazu na ostatních trzích — slovenská z mapy, anglická jen odhad
    'articles:linkUrls': {
      cz: { url: 'https://www.quentino.cz/detske-kravaty/', via: 'domain', kind: 'category' },
      sk: { url: 'https://www.quentino.sk/detske-kravaty/', via: 'map', kind: 'category' },
      en: { url: 'https://www.wearquentino.com/detske-kravaty/', via: 'domain', kind: 'category' }
    },
    'articles:links': [
      'https://www.quentino.cz/p/salvejove-zelena-detska-kravata',
      'https://www.quentino.cz/detske-kravaty/'
    ],
    'articles:review': {
      title: 'Co obléct dětem na vysvědčení',
      html: '<div style="max-width:900px;line-height:1.7"><p>Vysvědčení nebo první školní den — to není jen další ráno. Podívejte se na <a href="https://www.quentino.cz/p/salvejove-zelena-detska-kravata" data-link="1" data-tone="ok" target="_blank">šalvějově zelenou dětskou kravatu<sup class="lnk">1</sup></a>.</p><p>Další kousky najdete v kategorii <a href="https://www.quentino.cz/detske-kravaty/" data-link="2" data-tone="bad" target="_blank">dětské kravaty<sup class="lnk">2</sup></a> a taky mezi <a href="https://www.quentino.cz/p/stara-adresa" data-link="3" data-tone="unknown" target="_blank">novinkami<sup class="lnk">3</sup></a>.</p></div>',
      links: [
        { index: 1, url: 'https://www.quentino.cz/p/salvejove-zelena-detska-kravata',
          text: 'šalvějově zelenou dětskou kravatu', kind: 'product', status: null,
          note: '', suggestion: null, unverified: false },
        { index: 2, url: 'https://www.quentino.cz/detske-kravaty/', text: 'dětské kravaty',
          kind: 'category', status: 404, note: 'HTTP 404',
          suggestion: 'https://www.quentino.cz/detske/', unverified: false },
        { index: 3, url: 'https://www.quentino.cz/p/stara-adresa', text: 'novinkami',
          kind: 'product', status: null,
          note: 'nepodařilo se ověřit — server neodpověděl ani po opakování',
          suggestion: null, unverified: true }
      ]
    },
    'articles:dismissLink': true,
    'articles:lastCheck': [
      { id: 1, articleId: 1, articleTitle: 'Co obléct dětem na vysvědčení', lang: 'cz',
        url: 'https://www.quentino.cz/p/stara-adresa-kravaty', kind: 'product', status: 404,
        suggestion: 'https://www.quentino.cz/p/salvejove-zelena-detska-kravata',
        note: 'produkt PKT23 — adresa se změnila, stará vede přes 301' },
      { id: 2, articleId: 1, articleTitle: 'Co obléct dětem na vysvědčení', lang: 'sk',
        url: 'https://www.quentino.sk/detske-kravaty-stare/', kind: 'category', status: null,
        suggestion: null, unverified: true,
        note: 'nepodařilo se ověřit — server neodpověděl ani po opakování' }
    ],
    'articles:urlmap': [
      { fromLang: 'cz', fromPath: '/kravaty', toLang: 'en', toPath: '/neckties', kind: 'category',
        hits: 5, locked: 0, updatedAt: null },
      { fromLang: 'cz', fromPath: '/staroruzova-kolekce', toLang: 'sk', toPath: '/staroruzova-kolekcia',
        kind: 'category', hits: 3, locked: 0, updatedAt: null },
      { fromLang: 'cz', fromPath: '/detske-kravaty', toLang: 'en', toPath: '/kids-neckties',
        kind: 'category', hits: 1, locked: 1, updatedAt: null }
    ],
    'articles:progress': null,
    'articles:checkProgress': null,
    'products:status': { url: '', count: 84, lastSync: new Date(Date.now() - 5 * 3600e3).toISOString(), variants: 220 },
    /*
     * Katalog: pár produktů s obrázkem, jeden z nich s variantami a s nulou
     * skladem — na náhledu má být vidět i to, jak vypadá vyprodaná varianta.
     * Obrázky jsou vložené jako data URI, protože náhledový server nemá síť.
     */
    'products:list': { total: 84, offset: 0, limit: 60, items: (function () {
      var names = ['Kšandy Slim tmavě modré', 'Kravata Regent bordó', 'Motýlek Pino šedý',
        'Kapesníček do saka', 'Manžetové knoflíčky Onyx', 'Kravata Milano proužek',
        'Šle dětské červené', 'Motýlek samovazačka', 'Kravatová spona Classic',
        'Kšandy kožené hnědé', 'Kravata pletená khaki', 'Set kravata a kapesníček'];
      var tones = ['#7c5cff', '#2b5faa', '#b45c14', '#1d7a4f', '#a03a52', '#4a4458'];
      return names.map(function (name, i) {
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">'
          + '<rect width="240" height="240" fill="' + tones[i % tones.length] + '"/>'
          + '<circle cx="120" cy="96" r="46" fill="rgba(255,255,255,.22)"/>'
          + '<rect x="52" y="160" width="136" height="16" rx="8" fill="rgba(255,255,255,.28)"/></svg>';
        return {
          code: ['PS120SM', 'REGJ01', 'MOT14', 'KAP07', 'MKO02', 'MIL33',
            'DSL09', 'MOTS21', 'SPO05', 'PSK41', 'PLK18', 'SET77'][i],
          image: 'data:image/svg+xml;utf8,' + encodeURIComponent(svg),
          title: { cz: name, sk: name, en: name },
          url: { cz: 'https://www.quentino.cz/p/x', sk: '', en: '' },
          price: { cz: [690, 590, 490, 290, 890, 620, 450, 540, 390, 990, 640, 1190][i] + ' Kč', sk: '', en: '' },
          category: ['Kšandy', 'Kravaty', 'Motýlky', 'Kapesníčky', 'Manžetové knoflíčky'][i % 5],
          availability: 'Skladem',
          stock: [4, 0, 12, 2, 7, 0, 3, 25, 9, 1, 6, 14][i],
          // Délky u kšand a šlí; ostatní zboží varianty nemá, ať je na
          // náhledu vidět obojí podoba karty
          variants: [0, 6, 9].indexOf(i) < 0 ? undefined
            : [100, 110, 120, 130].map(function (len, n) {
                return {
                  code: ['PS120SM', 'REGJ01', 'MOT14', 'KAP07', 'MKO02', 'MIL33',
                    'DSL09', 'MOTS21', 'SPO05', 'PSK41', 'PLK18', 'SET77'][i] + '-' + len,
                  label: 'Délka: ' + len + 'cm',
                  stock: [0, 2, 5, 1][(n + i) % 4]
                };
              })
        };
      });
    })() },
    'products:facets': { total: 84, categories: [
      { name: 'Kravaty', count: 31 }, { name: 'Motýlky', count: 22 },
      { name: 'Kšandy', count: 14 }, { name: 'Kapesníčky', count: 11 },
      { name: 'Manžetové knoflíčky', count: 6 }
    ] },
    'catalog:stockAt': new Date(Date.now() - 42 * 60e3).toISOString(),
    // Rozvaha pro roli 50 × 30 mm při 203 dpi
    'labels:roll': {
      magnification: 5, qrMm: 15.6, qrDots: 125, widthDots: 399, heightDots: 240,
      qrX: 137, qrY: 12, codeY: 145, codeH: 28, nameY: 178, nameH: 21,
      shrunk: true, tooSmall: false
    },
    'catalog:codes': ['PS120SM', 'REGJ01', 'MOT14', 'KAP07', 'MKO02', 'MIL33'],
    'catalog:detail': {
      code: 'PS120SM',
      ean: '',
      image: 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">'
        + '<rect width="240" height="240" fill="#7c5cff"/>'
        + '<circle cx="120" cy="96" r="46" fill="rgba(255,255,255,.22)"/></svg>'),
      title: { cz: 'Kšandy Slim tmavě modré', sk: '', en: '' },
      url: { cz: 'https://www.quentino.cz/p/ps120sm', sk: '', en: '' },
      price: { cz: '690 Kč', sk: '', en: '' },
      category: 'Kšandy', availability: 'Skladem', stock: 4,
      stockAt: new Date(Date.now() - 42 * 60e3).toISOString(),
      variants: [
        { code: 'PS120SM-100', productCode: 'PS120SM', label: 'Délka: 100cm', ean: '',
          availability: 'Vyprodáno', stock: 0, price: '690 Kč', main: false },
        { code: 'PS120SM-110', productCode: 'PS120SM', label: 'Délka: 110cm', ean: '',
          availability: 'Skladem', stock: 1, price: '690 Kč', main: true },
        { code: 'PS120SM-120', productCode: 'PS120SM', label: 'Délka: 120cm', ean: '',
          availability: 'Skladem', stock: 3, price: '690 Kč', main: false }
      ]
    },
    // Naskladnění: jedno rozpracované z telefonu, jedno už odeslané
    'stockin:list': [
      { id: 'ph-a1', title: 'Naskladnění 30. 8. 2026', note: '', device: 'iPhone', state: 'open',
        createdAt: '2026-08-30T07:10:00Z', updatedAt: new Date(Date.now() - 12 * 60e3).toISOString(),
        sentAt: null, lines: 3, pieces: 11 },
      { id: 'mac-9', title: 'Doplnění kravat', note: '', device: 'MacBook', state: 'sent',
        createdAt: '2026-08-27T09:00:00Z', updatedAt: '2026-08-27T09:41:00Z',
        sentAt: '2026-08-27T09:41:00Z', lines: 7, pieces: 34 }
    ],
    'stockin:open': { session: null, items: [
      { code: 'PS120SM-120', productCode: 'PS120SM', title: 'Kšandy Slim tmavě modré',
        label: 'Délka: 120cm', qty: 6, stockBefore: 3, addedAt: '2026-08-30T07:12:00Z' },
      { code: 'REGJ01', productCode: 'REGJ01', title: 'Kravata Regent bordó',
        label: '', qty: 4, stockBefore: 0, addedAt: '2026-08-30T07:14:00Z' },
      { code: 'MOT14', productCode: 'MOT14', title: 'Motýlek Pino šedý',
        label: '', qty: 1, stockBefore: 12, addedAt: '2026-08-30T07:15:00Z' }
    ] },
    'stockin:plan': [
      { code: 'PS120SM-120', title: 'Kšandy Slim tmavě modré', label: 'Délka: 120cm', qty: 6,
        productId: '101', variantId: '9002', stockNow: 3, stockBefore: 3, moved: false },
      // Tenhle se mezitím prodal — kvůli tomuhle řádku se má člověk zastavit
      { code: 'REGJ01', title: 'Kravata Regent bordó', label: '', qty: 4,
        productId: '102', variantId: '', stockNow: 1, stockBefore: 0, moved: true },
      { code: 'MOT14', title: 'Motýlek Pino šedý', label: '', qty: 1,
        productId: '', variantId: '', stockNow: 12, stockBefore: 12, moved: false }
    ],
    // Napovídání podle názvu — u produktu s variantami se vybírá varianta
    'catalog:suggest': [
      { code: 'PS120SM', title: 'Kšandy Slim tmavě modré', image: null, stock: 4, price: '690 Kč',
        variants: [
          { code: 'PS120SM-100', productCode: 'PS120SM', label: 'Délka: 100cm', ean: '',
            availability: 'Vyprodáno', stock: 0, price: '690 Kč', main: false },
          { code: 'PS120SM-110', productCode: 'PS120SM', label: 'Délka: 110cm', ean: '',
            availability: 'Skladem', stock: 1, price: '690 Kč', main: true },
          { code: 'PS120SM-120', productCode: 'PS120SM', label: 'Délka: 120cm', ean: '',
            availability: 'Skladem', stock: 3, price: '690 Kč', main: false }
        ] },
      { code: 'PSK41', title: 'Kšandy kožené hnědé', image: null, stock: 1, price: '990 Kč', variants: [] },
      { code: 'DSL09', title: 'Šle dětské červené', image: null, stock: 3, price: '450 Kč', variants: [] }
    ],
    // Čtečka fotoaparátem je jen v aplikaci na telefonu; náhled běží
    // v prohlížeči, takže tlačítko schválně nesvítí
    // Živé propojení telefonu a počítače — v náhledu zapnuté a spojené,
    // ať je vidět, jak proužek s prací z telefonu vypadá
    'live:status': { enabled: true, channel: 'q-mkrp7had2xqf9bntsvwe', connected: true, error: null },
    'live:save': { enabled: true, channel: 'q-mkrp7had2xqf9bntsvwe', connected: true, error: null },
    'live:newChannel': 'q-mkrp7had2xqf9bntsvwe',
    'live:offers': [
      // Balení: proužek má okno otevřít rovnou u té krabice, ne v seznamu
      { key: 'packing:20260812', kind: 'packing', id: '20260812', from: 'iPhone Patrik',
        title: 'Objednávka 20260812', detail: 'balí se', at: '2026-09-01T08:06:00.000Z' }
    ],
    'live:dismiss': [],
    'scan:available': false,
    // Štítky rovnou z naskladnění: počty jsou ty, které se naskladňovaly
    'labels:stockin': [
      { code: 'PS120SM-110', title: 'Kšandy Slim tmavě modré', label: 'Délka: 110cm', count: 6 },
      { code: 'PS120SM-120', title: 'Kšandy Slim tmavě modré', label: 'Délka: 120cm', count: 4 },
      { code: 'REGJ01', title: 'Kravata Regent bordó', label: '', count: 12 }
    ],
    'labels:items': [
      { code: 'PS120SM-100', title: 'Kšandy Slim tmavě modré', label: 'Délka: 100cm', count: 1 },
      { code: 'PS120SM-110', title: 'Kšandy Slim tmavě modré', label: 'Délka: 110cm', count: 1 },
      { code: 'PS120SM-120', title: 'Kšandy Slim tmavě modré', label: 'Délka: 120cm', count: 1 },
      { code: 'REGJ01', title: 'Kravata Regent bordó', label: '', count: 1 }
    ],
    // Poukazy: jedna šablona s pevným kódem, jedna se zásobou — a k tomu
    // jeden kód, který podle synchronizace vydala dvě zařízení, aby bylo
    // vidět, jak vypadá hláška o kolizi
    'vouchers:list': [
      { id: 'tpl-300', name: 'Omluva za zpožděnou zásilku 300 Kč', value: '300', unit: 'CZK',
        validUntil: '2027-06-30', note: 'Platí při nákupu nad 1 500 Kč', lang: 'cz',
        codeMode: 'unique', fixedCode: '', codesTotal: 120, codesFree: 61, codesMine: 20,
        codesDup: 1, updatedAt: '2026-08-24T09:12:00Z' },
      { id: 'tpl-doprava', name: 'Doprava zdarma — reklamace', value: '', unit: 'shipping',
        validUntil: '2026-12-31', note: '', lang: 'cz', codeMode: 'fixed',
        fixedCode: 'DOPRAVAZDARMA', codesTotal: 0, codesFree: 0, codesMine: 0, codesDup: 0,
        updatedAt: '2026-08-11T14:40:00Z' }
    ],
    'vouchers:codes': [
      { code: 'Q7H2-4KDA', usedAt: null, usedFor: '', usedBy: '', claimedElsewhere: false, duplicate: '' },
      { code: 'Q7H2-9XPL', usedAt: null, usedFor: '', usedBy: '', claimedElsewhere: false, duplicate: '' },
      { code: 'Q7H2-2MRT', usedAt: null, usedFor: '', usedBy: '', claimedElsewhere: true, duplicate: '' },
      { code: 'Q7H2-8BQZ', usedAt: null, usedFor: '', usedBy: '', claimedElsewhere: true, duplicate: '' },
      { code: 'Q7H2-1CVN', usedAt: '2026-08-22T10:04:00Z', usedFor: 'novak@seznam.cz',
        usedBy: 'mac', claimedElsewhere: false, duplicate: '' },
      { code: 'Q7H2-5RGW', usedAt: '2026-08-23T16:20:00Z', usedFor: 'svobodova@gmail.com',
        usedBy: 'mac', claimedElsewhere: false, duplicate: 'iPhone (7e44a732)@2026-08-23T18:02:00Z' }
    ],
    'vouchers:clashes': [
      { templateId: 'tpl-300', templateName: 'Omluva za zpožděnou zásilku 300 Kč',
        code: 'Q7H2-5RGW', used: '2026-08-23T16:20:00Z', usedFor: 'svobodova@gmail.com',
        duplicate: 'iPhone (7e44a732)@2026-08-23T18:02:00Z' }
    ]
  };
  // „Sladit teď" vrací tentýž seznam — v náhledu není s čím se slaďovat
  answers['vouchers:sync'] = answers['vouchers:list'];
  // „Vybrat všech N" — v náhledu stačí kódy z první stránky
  answers['ptrans:codes'] = answers['ptrans:list'].rows.map(row => row.code);

  // Balení: dvě objednávky ze stejné karty, jedna rozdělaná a jedna hotová
  // Stav „Přijata" je ten, který se balí — „Odeslána" si aplikace schovává sama
  const toPack = (number) => Object.assign({}, answers['orders:card'], {
    orderNumber: number,
    live: Object.assign({}, answers['orders:card'].live, { status: 'Přijata' }),
    tracking: Object.assign({}, answers['orders:card'].tracking, { status: 'Přijata' })
  });
  /*
   * Balení: v seznamu je celé období, ne jen práce. Náhled proto míchá
   * všechny fáze — čekání na platbu, k zabalení, zabalené, odeslané,
   * doručené i storno — a k tomu dobírku, protože právě ta se v řádku
   * zvýrazňuje. Bez toho by se nedalo poznat, jestli barvy a dlaždice sedí.
   */
  var packOrder = function (id, hoursBack, number, invoice, status, opts) {
    var card = Object.assign({}, toPack(number), {
      shipmentName: (opts && opts.shipment) || 'Zásilkovna',
      paymentName: (opts && opts.payment) || 'Platba kartou online',
      total: (opts && opts.total) || '2\u00a0480 Kč',
      // Poznámka zákazníka — v detailu má být vidět, ne schovaná mezi údaji
      note: (opts && opts.note) || null
    });
    // Země doručení — do zahraničí jde jiný štítek i doba
    if (opts && opts.country) {
      card.shipping = Object.assign({}, card.shipping, { country: opts.country });
    }
    return {
      messageId: id,
      date: new Date(Date.now() - hoursBack * 3600e3).toISOString(),
      card: card,
      packed: (opts && opts.packed) || [],
      counts: (opts && opts.counts) || {},
      done: !!(opts && opts.done),
      doneAt: opts && opts.done ? new Date().toISOString() : null,
      source: 'feed',
      shop: { code: number, invoice: invoice, status: status,
        at: new Date(Date.now() - hoursBack * 3600e3).toISOString(),
        final: /doru|storn/i.test(status) }
    };
  };

  answers['packing:scan'] = {
    orders: [
      // Rozdělaná: pásek hotový, z manžetových knoflíčků jeden ze dvou —
      // právě na tomhle je vidět, že se počítá po kusech, ne po položkách
      packOrder(1, 3, '022605', '999111', 'Přijata', { packed: [0], counts: { '0': 1, '1': 1 },
        note: 'Prosím zavolejte předem, jsem doma až po 17. hodině' }),
      packOrder(2, 5, '022604', '999110', 'Přijata',
        { payment: 'Dobírka', shipment: 'PPL ParcelBox', total: '1\u00a0890 Kč' }),
      packOrder(3, 9, '022603', '999109', 'Čeká na platbu', { payment: 'Bankovním převodem' }),
      packOrder(4, 26, '022600', '999100', 'Přijata', { shipment: 'Balíkovna' }),
      packOrder(5, 28, '022599', '999099', 'Vyřizuje se', { done: true }),
      packOrder(6, 30, '022598', '999098', 'Odesláno', { shipment: 'PPL', country: 'DE' }),
      packOrder(7, 52, '022596', '999096', 'Odesláno', { payment: 'Dobírka', total: '790 Kč' }),
      packOrder(8, 74, '022590', '999090', 'Doručeno',
        { country: 'SK', note: 'Prosím zavolejte předem, jsem doma až po 17. hodině' }),
      packOrder(9, 76, '022589', '999089', 'Stornováno', { shipment: 'Osobní odběr' })
    ],
    statuses: ['Přijata', 'Čeká na platbu', 'Vyřizuje se', 'Odesláno', 'Doručeno', 'Stornováno'],
    scannedAt: new Date().toISOString()
  };

  // Stará doručená objednávka, jakou vrátí načtení faktury — kvůli výstraze
  answers['packing:openOrder'] = {
    ok: true,
    order: {
      messageId: -4, date: new Date(Date.now() - 190 * 24 * 3600e3).toISOString(),
      card: Object.assign({}, answers['orders:card'], {
        orderNumber: '021900',
        shipping: null,
        live: null,
        tracking: Object.assign({}, answers['orders:card'].tracking, { status: 'Doručeno' })
      }),
      packed: [], counts: {}, done: false, doneAt: null, source: 'feed',
      shop: { code: '021900', invoice: '998700', status: 'Doručeno', at: '2026-02-14', final: true }
    },
    // Číslo z faktury bývá zároveň číslem jiné objednávky — ta druhá musí být na dosah
    also: {
      orderNumber: '022605',
      note: 'Číslo 998700 je faktura objednávky 021900, ale existuje i objednávka 022605'
    }
  };

  /*
   * Focení. Fotoaparát v náhledu není, takže se tváří jako připojený a
   * náhled se posílá ručně přes `window.__emit('shoot:frame', …)`. Zkouší se
   * to, co je na focení rozhraní: kreslení vodítek, průsvitka, galerie
   * a posuvníky korekce.
   */
  var shootPhotos = [];
  var shootState = {
    tool: { ok: true, path: '/opt/homebrew/bin/gphoto2', version: 'gphoto2 2.5.28', note: '' },
    cameras: [{ model: 'Canon EOS 250D', port: 'usb:001,004' }],
    connected: true, camera: 'Canon EOS 250D', port: 'usb:001,004',
    live: true, error: '',
    setup: { keepOnCamera: true, pattern: '%n', webp: false, webpQuality: 82,
      lastFolder: '', backend: 'gphoto', lastCamera: 'Canon EOS 250D' },
    shoots: []
  };
  var shootOne = {
    id: 's1', name: 'Kravaty hedvábí', folder: '/Users/p/Obrázky/Kravaty',
    camera: 'Canon EOS 250D', port: 'usb:001,004',
    format: 'jpg', webp: true, webpQuality: 82,
    overlay: [], ghost: { file: '', opacity: 40, mirror: false },
    settings: {}, note: '',
    fix: { on: false, white: '', exposure: 0, contrast: 0, saturation: 0,
      temperature: 0, background: 0, backgroundLevel: 242, preset: '',
      zebra: false, zebraLevel: 250 },
    crop: { on: false, ratio: '1:1', x: 1 / 6, y: 1 / 6, w: 2 / 3, h: 2 / 3 },
    plan: [], reference: '',
    createdAt: '2026-09-16T08:00:00.000Z', updatedAt: '2026-09-16T08:00:00.000Z', photos: 0
  };
  shootState.shoots = [shootOne];
  answers['shoot:state'] = shootState;
  // Po otevření okna se tělo najde a známé se rovnou připojí
  answers['shoot:auto'] = shootState;
  answers['shoot:shoots'] = shootState.shoots;
  answers['shoot:shoot'] = shootOne;
  answers['fotky:zapisWeb'] = answers['fotky:detail'];
  answers['fotky:poradi'] = answers['fotky:detail'];
  /*
   * Aktualizace z GitHubu. Výchozí stav je „máš poslední" — proužek s novou
   * verzí by jinak trčel přes všechny ostatní snímky. Náhled si novinku
   * pošle sám událostí `update:changed`.
   */
  var updateState = {
    current: '5.1.0', latest: 'v5.1.0', notes: '', url: 'https://github.com/quentinocz/quentino-mail/releases/latest',
    asset: '', size: 0, newer: false, checking: false, downloading: false, progress: 0,
    ready: '', error: '', checkedAt: new Date().toISOString(), auto: true,
    repo: 'quentinocz/quentino-mail', canInstall: true
  };
  answers['update:state'] = updateState;
  // Sdílená složka mezi zařízeními — bez ní by záložka Sync zůstala prázdná
  answers['appsync:get'] = {
    enabled: true, folder: '/Users/p/Library/CloudStorage/iCloud/QuentinoMail-sync',
    lastRun: new Date(Date.now() - 4 * 60000).toISOString(), lastResult: 'vše aktuální'
  };

  answers['shoot:photos'] = shootPhotos;
  // Náhled si do nich sahá, aby poznal, že převod na WebP doopravdy proběhl
  window.__shootPhotosRaw = shootPhotos;
  answers['shoot:settings'] = {
    handy: [
      { path: '/main/imgsettings/iso', name: 'iso', label: 'ISO', type: 'RADIO',
        readonly: false, value: '100', group: 'expozice',
        choices: ['Auto', '100', '200', '400', '800'].map(function (v, i) { return { index: i, value: v }; }) },
      { path: '/main/capturesettings/aperture', name: 'aperture', label: 'Clona', type: 'RADIO',
        readonly: false, value: '8', group: 'expozice',
        choices: ['4', '5.6', '8', '11'].map(function (v, i) { return { index: i, value: v }; }) },
      { path: '/main/capturesettings/shutterspeed', name: 'shutterspeed', label: 'Čas', type: 'RADIO',
        readonly: false, value: '1/125', group: 'expozice',
        choices: ['1/60', '1/125', '1/200'].map(function (v, i) { return { index: i, value: v }; }) },
      { path: '/main/imgsettings/whitebalance', name: 'whitebalance', label: 'Vyvážení bílé',
        type: 'RADIO', readonly: false, value: 'Auto', group: 'barvy',
        choices: ['Auto', 'Daylight', 'Tungsten'].map(function (v, i) { return { index: i, value: v }; }) },
      { path: '/main/imgsettings/imageformat', name: 'imageformat', label: 'Formát snímku',
        type: 'RADIO', readonly: false, value: 'Large Fine JPEG', group: 'soubor',
        choices: ['Large Fine JPEG', 'RAW + Large Fine JPEG', 'RAW']
          .map(function (v, i) { return { index: i, value: v }; }) }
    ],
    rest: ['/main/status/batterylevel', '/main/other/d402'],
    error: ''
  };
  /*
   * Velká obrazovka. Náhled si počet monitorů podstrčí přes
   * `window.__shootScreens` — s jedním monitorem se volba vůbec nenabízí
   * a okno musí vypadat jako vždycky.
   */
  var shootSecond = { open: false, displayId: 2, mode: 'live', photoId: '', tile: 220, webcam: '', webcamLabel: '' };
  /*
   * Náhled si zařízení kamery podstrčí přes `window.__bigWebcam` — velká
   * obrazovka si obraz otevírá sama a bez zařízení by neměla co otevřít.
   */
  answers['shoot:secondState'] = shootSecond;
  answers['shoot:screens'] = [
    { id: 1, label: '1512 × 982 (hlavní)', primary: true, width: 1512, height: 982 },
    { id: 2, label: '2560 × 1440', primary: false, width: 2560, height: 1440 }
  ];
  answers['shoot:current'] = 's1';
  window.__shoot = { state: shootState, shoot: shootOne, photos: shootPhotos, second: shootSecond };

  // Uložení bodů vrací tytéž body — náhled hlídá jen to, co se poslalo
  answers['zk:kotvy-uloz'] = answers['zk:kotvy'];

  // Náhledy si potřebují data upravit za běhu (např. „právě doběhl překlad")
  window.__answers = answers;

  window.api = {
    // Cesta k souboru z výběru v okně (v aplikaci ji dá Electron)
    pathFor: function (file) { return '/Users/p/Desktop/' + file.name; },
    invoke: function (channel, arg) {
      var args = [].slice.call(arguments, 1);
      // Náhledy si na volání sahají: co se kam poslalo (okna nástrojů)
      (window.__calls = window.__calls || []).push([channel].concat([].slice.call(arguments, 1)));
      /*
       * Okna nástrojů. V náhledu žádná nejsou — prohlížeč okna aplikace
       * neotevírá — takže se jen zaznamená, že si o ně rozhraní řeklo.
       */
      if (channel === 'tool:list') return Promise.resolve({ ok: true, data: [] });
      /*
       * Systémový výběr souboru, který neodpoví (Patrik, 23. 12.: „reply was
       * never sent"). Náhled si ho zapne a ověří, že okno nabídne výběr samo.
       */
      if (channel === 'media:pick' && window.__mediaPickNeverSent) {
        return Promise.reject(new Error("Error invoking remote method 'media:pick': reply was never sent"));
      }
      /*
       * Systémový výběr souborů pro okno (dialogy.ts). Náhled si podstrčí,
       * co „uživatel vybral" (window.__vyber), jinak výběr zrušil.
       */
      if (channel === 'soubory:vyber') {
        var vyber = window.__vyber || [];
        window.__vyber = null;
        return Promise.resolve({ ok: true, data: vyber.map(function (f) {
          return { name: f.name, path: '/Users/p/Downloads/' + f.name, type: f.type || '', data: new Uint8Array(f.bytes || [1, 2, 3]) };
        }) });
      }
      /* Štítky a zásobník: náhled si stav drží sám */
      if (channel === 'stitky:tiskni' || channel === 'stitky:doZasobniku') {
        var kody = args[0] || []; var volby = args[1] || {};
        var nepodane = kody.filter(function (k) { return k === '022600' && !volby.podano && !volby.podat; });
        var hotove = kody.filter(function (k) { return nepodane.indexOf(k) < 0; });
        if (channel === 'stitky:doZasobniku') {
          hotove.forEach(function (k) {
            if (!answers['stitky:zasobnik'].some(function (z) { return z.code === k; })) {
              answers['stitky:zasobnik'].push({ code: k, dopravce: k === '022600' ? 'balikovna' : 'ppl', soubor: '/s/' + k + '.pdf', cislo: '', zdroj: 'portál', kdy: '', vytisknuto: '', pridano: new Date().toISOString(), jmeno: 'Jana Nováková' });
            }
          });
        }
        return Promise.resolve({ ok: true, data: { hotove: hotove, podat: nepodane.map(function (k) { return { code: k, dopravce: 'balikovna' }; }), chybi: [],
          vytisknuto: channel === 'stitky:tiskni' ? hotove.length : 0, vysledky: [],
          zprava: hotove.length ? (channel === 'stitky:tiskni' ? 'Tisknu ' + hotove.length + ' štítky.' : 'V zásobníku: ' + answers['stitky:zasobnik'].length + ' štítků.') : '' } });
      }
      if (channel === 'stitky:zeZasobniku' || channel === 'stitky:vyprazdni' || channel === 'stitky:tiskniZasobnik') {
        var pred = answers['stitky:zasobnik'].length;
        answers['stitky:zasobnik'] = channel === 'stitky:zeZasobniku'
          ? answers['stitky:zasobnik'].filter(function (z) { return (args[0] || []).indexOf(z.code) < 0; }) : [];
        if (channel === 'stitky:tiskniZasobnik') {
          return Promise.resolve({ ok: true, data: { hotove: [], podat: [], chybi: [], vysledky: [], vytisknuto: pred, zprava: 'Tisknu ' + pred + ' štítků.' } });
        }
        return Promise.resolve({ ok: true, data: answers['stitky:zasobnik'].slice() });
      }
      /* Dopravci: přiřazení se v náhledu projeví */
      if (channel === 'dopravci:uloz') {
        answers['dopravci:seznam'] = answers['dopravci:seznam'].map(function (r) {
          return r.nazev === args[0] ? Object.assign({}, r, { prirazeni: args[1] || null }) : r;
        });
        return Promise.resolve({ ok: true, data: JSON.parse(JSON.stringify(answers['dopravci:seznam'])) });
      }
      if (channel === 'dopravci:upgates') {
        return Promise.resolve({ ok: true, data: { pocet: 7, poznamka: 'Z Upgates načteno 7 druhů dopravy.', seznam: answers['dopravci:seznam'] } });
      }
      if (channel === 'soubory:ulozNastaveni') {
        var vs = Object.assign(answers['soubory:nastaveni'], args[0] || {});
        vs.slozka = vs.zacatek === 'stazene' ? '/Users/patrik/Downloads' : vs.zacatek === 'vlastni' ? vs.cesta : '/Users/patrik/Desktop';
        return Promise.resolve({ ok: true, data: JSON.parse(JSON.stringify(vs)) });
      }
      /* Vzhledy z kabiny v článku (30. 12.) */
      if (channel.indexOf('articles:look') === 0) {
        var KAB = {
          PKT23: { kod: 'PKT23', nazev: 'Bordó pánská kravata BULDOČCI', druh: 'Kravata', mista: ['kravata'], extra: false, veky: ['dospely'] },
          PMKV92: { kod: 'PMKV92', nazev: 'Bordó pánský motýlek s béžovým lemem', druh: 'Motýlek', mista: ['kravata'], extra: false, veky: ['dospely'] },
          KSB12: { kod: 'KSB12', nazev: 'Kšandy bordó s koženými poutky', druh: 'Kšandy', mista: ['ksandy'], extra: false, veky: ['dospely'] },
          PKS05: { kod: 'PKS05', nazev: 'Kapesníček bílý hedvábný', druh: 'Kapesníček', mista: ['kapesnicek'], extra: false, veky: ['dospely', 'dite'] },
          MZU01: { kod: 'MZU01', nazev: 'Bordó manžetové uzlíky', druh: 'Manžetové knoflíčky', mista: [], extra: true, veky: ['dospely'], vyprodano: true }
        };
        var a1 = args[0];
        var dataL;
        if (channel === 'articles:lookProducts') {
          dataL = (a1 || []).map(function (k) {
            var p = KAB[k];
            return p ? Object.assign({ obrazek: '', vKabine: true, duvod: '', vyprodano: false }, p)
              : { kod: k, nazev: k === 'DKR07' ? 'Dětská kravata šalvějová' : k, obrazek: '', vKabine: false, duvod: 'čeká na kontrolu ve Zkušebně', druh: '', mista: [], extra: false, veky: [], vyprodano: false };
          });
        } else if (channel === 'articles:looksSuggest') {
          dataL = [
            { id: 's1', nazev: 'Kravata BULDOČCI', kody: ['PKT23', 'KSB12', 'PKS05', 'MZU01'], vek: 'auto', popis: '' },
            { id: 's2', nazev: 'Motýlek s béžovým lemem', kody: ['PMKV92', 'KSB12'], vek: 'auto', popis: '' }
          ];
        } else if (channel === 'articles:looksCheck') {
          dataL = (a1 || []).map(function (l) {
            var naKrk = l.kody.filter(function (k) { return KAB[k] && KAB[k].mista.indexOf('kravata') >= 0; });
            return { id: l.id, zapis: 'dospely:bezny:180:x|' + l.kody.join(','), kontrola: {
              vek: 'dospely', kolize: naKrk.length > 1 ? [{ misto: 'kravata', kody: naKrk }] : [],
              spatnyVek: [], mimoKabinu: l.kody.filter(function (k) { return !KAB[k]; }),
              vyprodane: l.kody.filter(function (k) { return KAB[k] && KAB[k].vyprodano; }) } };
          });
        } else if (channel === 'articles:lookImage') {
          var barva = (a1 && a1.kody && a1.kody[0] === 'PMKV92') ? '#7a1f2b' : '#5b1d26';
          dataL = { zapis: 'dospely:bezny:180:x|' + ((a1 && a1.kody) || []).join(','), data: 'data:image/svg+xml;base64,' + btoa(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160"><rect width="120" height="160" fill="#f4f4f5"/>'
            + '<circle cx="60" cy="30" r="16" fill="#e0c3a8"/><path d="M22 160 L30 62 Q60 48 90 62 L98 160 Z" fill="#1f2d4d"/>'
            + '<path d="M50 52 L60 62 L70 52 L66 100 L60 110 L54 100 Z" fill="' + barva + '"/></svg>') };
        } else if (channel === 'articles:lookPreview') {
          dataL = { zapis: 'x', url: 'data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><html><body style="margin:0;font:14px system-ui;display:grid;place-items:center;height:100vh;background:#faf9fc"><div style="text-align:center"><b>Kabina — náhled vzhledu</b><p>' + ((a1 && a1.nazev) || '') + '</p><button>Přidat do košíku</button> <button>Upravit v kabině</button></div></body></html>') };
        }
        if (dataL !== undefined) return Promise.resolve({ ok: true, data: JSON.parse(JSON.stringify(dataL)) });
      }
      /* Štítky produktů: katalog tří řádků, uložené štítky v paměti náhledu */
      if (channel.indexOf('stitky2:') === 0) {
        var R = [
          { kod: 'KRAV-145', produkt: 'KRAV', nazev: 'Hedvábná kravata modrá', varianta: 'Délka: 145cm', velikost: '145 cm', sklad: 3, obrazek: null, ulozenych: 1 },
          { kod: 'KRAV-150', produkt: 'KRAV', nazev: 'Hedvábná kravata modrá', varianta: 'Délka: 150cm', velikost: '150 cm', sklad: 4, obrazek: null, ulozenych: 0 },
          { kod: 'MOT', produkt: 'MOT', nazev: 'Královsky modrý pánský motýlek matný', varianta: '', velikost: '', sklad: 2, obrazek: null, ulozenych: 0 }
        ];
        var U = window.__stitky2U = window.__stitky2U || [{ id: 's1', kod: 'KRAV-145', produkt: 'KRAV', nazev: 'Štítek 24. 12. 2026',
          obsah: { nazev: 'Hedvábná kravata modrá', zobrazNazev: true, velikost: '145 cm', material: ['100 % hedvábí'], pece: ['prani-rucni', 'beleni-ne', 'buben-ne', 'zehleni-1', 'cisteni-p'], vyrobeno: 'Vyrobeno v Česku', text: '', logo: true, qr: true, kod: false },
          format: 't-40x30', vytvoreno: '2026-12-24T10:00:00Z', upraveno: '2026-12-24T10:00:00Z', pouzito: '2026-12-24T10:05:00Z', tisku: 12, produktNazev: 'Hedvábná kravata modrá', varianta: 'Délka: 145cm' }];
        var a0 = args[0];
        var data;
        if (channel === 'stitky2:hledej') data = /krav|mot/i.test(String(a0)) ? R.filter(function (r) { return new RegExp(String(a0), 'i').test(r.nazev + r.kod); }) : [];
        else if (channel === 'stitky2:radky') data = R.filter(function (r) { return (a0 || []).some(function (k) { return k === r.kod || k === r.produkt; }); });
        else if (channel === 'stitky2:zNaskladneni') data = [{ radek: R[1], pocet: 5 }, { radek: R[2], pocet: 2 }];
        else if (channel === 'stitky2:ulozene') data = U.filter(function (u) { var f = a0 || {};
          return (!f.kod || u.kod === f.kod) && (!f.produkt || u.produkt === f.produkt) && (!f.hledat || new RegExp(f.hledat, 'i').test(u.produktNazev + u.kod + u.nazev)); });
        else if (channel === 'stitky2:uloz') {
          var ex = U.find(function (u) { return a0.id && u.id === a0.id; });
          var radekU = R.find(function (r) { return r.kod === a0.kod; }) || R[0];
          var novy = Object.assign(ex || { id: 's' + (U.length + 1), vytvoreno: new Date().toISOString(), pouzito: '', tisku: 0 },
            { kod: a0.kod, produkt: radekU.produkt, nazev: a0.nazev || 'Štítek 27. 12. 2026', obsah: a0.obsah, format: a0.format || '', upraveno: new Date().toISOString(), produktNazev: radekU.nazev, varianta: radekU.varianta });
          if (!ex) U.push(novy);
          data = novy;
        }
        else if (channel === 'stitky2:smaz') { window.__stitky2U = U.filter(function (u) { return u.id !== a0; }); data = true; }
        else if (channel === 'stitky2:qr') data = Object.fromEntries((a0 || []).map(function (k) { return [k, 'https://www.quentino.cz/kravata-modra#v=' + k]; }));
        else if (channel === 'stitky2:tiskni') {
          var kusu = (a0.kusy || []).reduce(function (n, k) { return n + k.pocet; }, 0);
          data = { vytisknuto: kusu, soubor: '', poznamka: '', dalsi: a0.start ? a0.start + kusu : 0, listu: 1 };
        }
        else if (channel === 'stitky2:ulozNastaveni') { Object.assign(answers['stitky2:nastaveni'], a0 || {}); data = JSON.parse(JSON.stringify(answers['stitky2:nastaveni'])); }
        else if (channel === 'stitky2:ulozVolny') data = Object.assign({ id: a0.id || 'v9', nazev: a0.nazev || a0.obsah.text, format: a0.format, pouzito: '', tisku: 0 }, { obsah: a0.obsah });
        if (data !== undefined) return Promise.resolve({ ok: true, data: JSON.parse(JSON.stringify(data)) });
      }
      /* Tisk faktur: uložení nastavení se v náhledu projeví (bez tiskárny zůstane PDF jako v aplikaci) */
      if (channel === 'invoices:saveSetup') {
        var inv = Object.assign(answers['invoices:setup'], args[0] || {});
        if (!inv.tiskarna) inv.vystup = 'pdf';
        return Promise.resolve({ ok: true, data: JSON.parse(JSON.stringify(inv)) });
      }
      /* Tiskárna: uložení nastavení a načatého archu se v náhledu projeví */
      if (channel === 'tisk:ulozNastaveni' || channel === 'tisk:nastavStart') {
        var tn = answers['tisk:nastaveni'];
        if (channel === 'tisk:nastavStart') tn.archStart = Object.assign({}, tn.archStart, { [args[0]]: args[1] });
        else Object.assign(tn, args[0] || {});
        return Promise.resolve({ ok: true, data: JSON.parse(JSON.stringify(tn)) });
      }
      if (channel === 'media:add') {
        return Promise.resolve({ ok: true, data: (args[0] || []).map(function (p) {
          var name = String(p).split('/').pop();
          return { path: p, name: name, size: 1000, kind: /\.(mp4|mov|webm|m4v|mkv|avi)$/i.test(name) ? 'video' : 'image' };
        }) });
      }
      /* Živý náhled bodů: doplňky posunuté o tah, s malým zpožděním jako z aplikace */
      if (channel === 'zk:kotvy-zive') {
        var kk = answers['zk:kotvy']; var dd = args[1] || {};
        var lx = dd.limec ? dd.limec[0] - kk.limec[0] : 0; var ly = dd.limec ? dd.limec[1] - kk.limec[1] : 0;
        var px = dd.kapsa ? dd.kapsa[0] - kk.kapsa[0] : 0; var py = dd.kapsa ? dd.kapsa[1] - kk.kapsa[1] : 0;
        var zive = kk.vrstvy.map(function (v) {
          var o = Object.assign({}, v);
          if (v.co === 'kapesnicek') { o.l += px; o.t += py; } else { o.l += lx; o.t += ly; }
          return o;
        });
        return new Promise(function (hotovo) { setTimeout(function () { hotovo({ ok: true, data: zive }); }, 120); });
      }
      /*
       * Události v přehledu. Náhled potřebuje aspoň jednu změřenou (dovolená
       * v mínusu) a jednu budoucí — na nich je vidět, že se řádek chová
       * jinak podle toho, jestli je co měřit.
       */
      if (channel === 'events:list' || channel === 'events:save' || channel === 'events:delete') {
        return Promise.resolve({ ok: true, data: answers['events:list'] });
      }
      // Poradce: rozhovor podle ID — ten z odpovědi, ne ten ze seznamu
      if (channel === 'ads:chat') {
        return Promise.resolve({ ok: true, data: arg === 'c1' ? answers['ads:ask'].chat : answers['ads:chat'] });
      }
      /* Plán kampaní: detail, úprava rozpočtu, schválení (připraví vše) */
      if (channel === 'ads:plan') return Promise.resolve({ ok: true, data: answers['ads:plans'][0] });
      if (channel === 'ads:planUpdate') {
        var pl = JSON.parse(JSON.stringify(answers['ads:plans'][0]));
        var patch = arguments[2] || {};
        (patch.campaigns || []).forEach(function (c) { pl.campaigns.forEach(function (k) { if (k.key === c.key) { if (c.budgetDay) k.budgetDay = c.budgetDay; if (typeof c.skip === 'boolean') k.status = c.skip ? 'skipped' : 'planned'; } }); });
        if (typeof patch.autoStart === 'boolean') pl.autoStart = patch.autoStart;
        answers['ads:plans'][0] = pl;
        return Promise.resolve({ ok: true, data: pl });
      }
      if (channel === 'ads:planApprove') {
        var hp = JSON.parse(JSON.stringify(answers['ads:plans'][0]));
        hp.status = 'ready';
        hp.campaigns.forEach(function (k) { if (k.supported && k.status !== 'skipped') { k.status = 'ready'; k.externalId = '1'; } });
        hp.audiences.forEach(function (a) { a.status = 'ready'; });
        hp.steps = [{ at: '', title: 'Štítek „vanoce-2026" u 64 produktů ve feedu', ok: true, detail: '' },
          { at: '', title: 'Publikum Quentino · Košík bez nákupu 30 d (Meta)', ok: true, detail: '' },
          { at: '', title: 'Kampaň Vánoce 2026 – Nákupy připravena (pozastavená)', ok: true, detail: '' }];
        answers['ads:plans'][0] = hp;
        return Promise.resolve({ ok: true, data: hp });
      }
      if (channel === 'tool:arg') {
        return Promise.resolve({ ok: true, data: window.__toolArg || '' });
      }
      if (channel === 'tool:open' || channel === 'tool:close' || channel === 'tool:goto') {
        return Promise.resolve({ ok: true, data: true });
      }
      /*
       * Balení: na fotoaparát chodí dvojí kód a rozhraní je rozlišuje tím, že
       * nejdřív zkusí položku v objednávce. Samé číslice jsou faktura, takže
       * v objednávce nejsou — jinak by se stará objednávka nikdy neotevřela.
       */
      if (channel === 'packing:scanItem' && /^\d+$/.test(String(arguments[2] || ''))) {
        return Promise.resolve({ ok: true, data: { ok: false, reason: 'notInOrder',
          message: 'Kód v objednávce není' } });
      }
      /*
       * Odznak objednávky proti krátké cestě ke zkratkám. Celý odznak čeká
       * v provozu na e-shop a na dopravce; náhled telefonu si to zapne přes
       * `window.__badgeDelay`, protože jinak by se nepoznalo, že doprava
       * s platbou naskočí hned a nekouká se do té doby na číslo s cenou.
       */
      /*
       * Uložení focení. Vrací **uložený** stav, přesně jako hlavní proces —
       * kdyby rozhraní nakreslené vodítko jen ukázalo a neuložilo, tenhle
       * stub by to prozradil: po překreslení by zmizelo.
       */
      if (channel === 'shoot:save') {
        Object.assign(shootOne, arguments[2] || {});
        return Promise.resolve({ ok: true, data: Object.assign({}, shootOne) });
      }
      /*
       * Spuštění a zastavení náhledu. Stav hlásí hlavní proces událostí,
       * ne návratovou hodnotou — stub to musí dělat stejně, jinak by se
       * nepoznalo, že se tlačítko zasekne.
       */
      if (channel === 'shoot:openSecond') {
        shootSecond.open = true;
        shootSecond.displayId = arguments[1];
        shootSecond.mode = arguments[2];
        window.__emit('shoot:second', Object.assign({}, shootSecond));
        return Promise.resolve({ ok: true, data: Object.assign({}, shootSecond) });
      }
      if (channel === 'shoot:closeSecond') {
        shootSecond.open = false;
        window.__emit('shoot:second', Object.assign({}, shootSecond));
        return Promise.resolve({ ok: true, data: Object.assign({}, shootSecond) });
      }
      if (channel === 'shoot:setSecond') {
        Object.assign(shootSecond, arguments[1] || {});
        window.__emit('shoot:second', Object.assign({}, shootSecond));
        return Promise.resolve({ ok: true, data: Object.assign({}, shootSecond) });
      }
      if (channel === 'shoot:secondState') {
        return Promise.resolve({ ok: true,
          data: Object.assign({}, shootSecond, { webcam: window.__bigWebcam || shootSecond.webcam }) });
      }
      if (channel === 'shoot:screens') {
        return Promise.resolve({ ok: true,
          data: window.__shootScreens || answers['shoot:screens'] });
      }
      if (channel === 'shoot:live') {
        shootState.live = !!arguments[1];
        /*
         * Událost odchází **dřív** než odpověď, přesně jako v Electronu:
         * hlavní proces ji pošle uvnitř obsluhy kanálu, takže do okna
         * dorazí před návratovou hodnotou. Na tomhle pořadí záleží —
         * s obráceným by se nepoznalo, že okno stav přepíše po události
         * a tlačítko se zasekne.
         */
        window.__emit('shoot:live', { running: shootState.live, error: '' });
        return Promise.resolve({ ok: true, data: true });
      }
      if (channel === 'shoot:capture') {
        var no = shootPhotos.length + 1;
        var kod = shootOne.product || '';
        var poKodu = shootPhotos.filter(function (one) { return kod && one.product === kod; }).length + 1;
        var photo = {
          id: 'p' + no, shootId: 's1',
          file: '/Users/p/Obrázky/Kravaty/' + (kod ? kod + '-' + String(poKodu).padStart(2, '0')
            : 'kravaty-hedvabi-' + String(no).padStart(3, '0')) + '.jpg',
          raw: '', webp: '', width: 6000, height: 4000, bytes: 5200000,
          sort: no, pick: false, slot: '', sharp: 0, clipped: 0, product: kod,
          createdAt: new Date().toISOString()
        };
        shootPhotos.push(photo);
        return Promise.resolve({ ok: true, data: { ok: true, error: '', photo: photo } });
      }
      /*
       * Ostrost a záběr se dopisují k fotce až po prohlédnutí na plátně.
       * Stub to musí uložit stejně jako hlavní proces, jinak by se nepoznalo,
       * že se výsledek kontroly do galerie vůbec nedostane.
       */
      if (channel === 'shoot:savePhoto') {
        var pid = arguments[1];
        var zmena = arguments[2] || {};
        var nalez = null;
        shootPhotos.forEach(function (one) {
          if (one.id === pid) { Object.assign(one, zmena); nalez = one; }
        });
        return Promise.resolve({ ok: true, data: nalez });
      }
      /*
       * Snímek, který vznikl v okně — z webkamery, nebo jako kopie ve WebP
       * vedle originálu. Kopie se v náhledu pozná právě tím, že se zapíše
       * k už nafocené fotce místo do řady jako další snímek; bez toho by
       * se nedalo vyzkoušet dodatečné převedení série na WebP.
       */
      /*
       * Aktualizace. Kontrola najde novější vydání, stahování skočí rovnou
       * na sto procent a nasazení se jen zaznamená — restartovat aplikaci
       * v náhledu nejde a ani není proč.
       */
      if (channel === 'update:check') {
        Object.assign(updateState, {
          latest: 'v5.1.2', newer: true, asset: 'quentino-app-5.1.2-arm64.zip',
          size: 118000000, checking: false, error: '', checkedAt: new Date().toISOString()
        });
        window.__emit('update:changed', Object.assign({}, updateState));
        return Promise.resolve({ ok: true, data: Object.assign({}, updateState) });
      }
      if (channel === 'update:download') {
        Object.assign(updateState, { downloading: false, progress: 100, ready: '/tmp/quentino.zip' });
        window.__emit('update:changed', Object.assign({}, updateState));
        return Promise.resolve({ ok: true, data: Object.assign({}, updateState) });
      }
      if (channel === 'update:install') {
        return Promise.resolve({ ok: true, data: Object.assign({}, updateState) });
      }
      if (channel === 'update:skip') {
        Object.assign(updateState, { newer: false });
        window.__emit('update:changed', Object.assign({}, updateState));
        return Promise.resolve({ ok: true, data: Object.assign({}, updateState) });
      }
      if (channel === 'update:auto' || channel === 'update:repo') {
        if (channel === 'update:auto') updateState.auto = !!arguments[1];
        else updateState.repo = String(arguments[1] || '');
        window.__emit('update:changed', Object.assign({}, updateState));
        return Promise.resolve({ ok: true, data: Object.assign({}, updateState) });
      }
      if (channel === 'update:state') {
        return Promise.resolve({ ok: true, data: Object.assign({}, updateState) });
      }
      /* Hledání v katalogu (výběr produktu při focení) */
      if (channel === 'products:search') {
        var q = String(arguments[1] || '').toUpperCase();
        var katalog = [
          { code: 'PMKVB', image: null, title: { cz: 'Bordó pánský motýlek s černým vzorem včetně kapesníčku', sk: '', en: '' },
            url: { cz: '', sk: '', en: '' }, price: { cz: '449 Kč', sk: '', en: '' }, stock: 12 },
          { code: 'PMKV16', image: null, title: { cz: 'Tmavě modrý motýlek s kapesníčkem', sk: '', en: '' },
            url: { cz: '', sk: '', en: '' }, price: { cz: '449 Kč', sk: '', en: '' }, stock: 0 }
        ];
        return Promise.resolve({ ok: true, data: katalog.filter(function (one) {
          return one.code.indexOf(q) >= 0 || one.title.cz.toUpperCase().indexOf(q) >= 0;
        }) });
      }
      if (channel === 'media:productUpload') {
        window.__nahrano = { code: arguments[1], files: arguments[2] };
        return Promise.resolve({ ok: true, data: { opened: true, filled: true,
          note: 'Nahráno ' + (arguments[2] || []).length + ' fotek. Zkontroluj pořadí, smaž staré verze a produkt ulož.' } });
      }
      if (channel === 'shoot:bytes') {
        var beside = arguments[4] || '';
        if (beside) {
          var k = null;
          shootPhotos.forEach(function (one) {
            if (one.file === beside) { one.webp = beside.replace(/\.[^.]+$/, '.webp'); k = one; }
          });
          return Promise.resolve({ ok: true, data: { ok: true, error: '', photo: k, file: k ? k.webp : '' } });
        }
        var poradi = shootPhotos.length + 1;
        var novy = {
          id: 'p' + poradi, shootId: 's1',
          file: '/Users/p/Obrázky/Kravaty/kravaty-hedvabi-' + String(poradi).padStart(3, '0') + '.jpg',
          raw: '', webp: '', width: 3840, height: 2160, bytes: 2400000,
          sort: poradi, pick: false, slot: '', sharp: 0, clipped: 0,
          createdAt: new Date().toISOString()
        };
        shootPhotos.push(novy);
        return Promise.resolve({ ok: true, data: { ok: true, error: '', photo: novy, file: novy.file } });
      }
      if (channel === 'shoot:dropPhoto') {
        var id = arguments[1];
        for (var i = shootPhotos.length - 1; i >= 0; i--) {
          if (shootPhotos[i].id === id) shootPhotos.splice(i, 1);
        }
        return Promise.resolve({ ok: true, data: true });
      }
      /*
       * Obsah souboru. Náhled si ho podstrčí přes `window.__shootFile` —
       * bez něj by galerie neměla co vykreslit a průsvitka by se nikdy
       * nenačetla, takže by se srovnání vedle sebe nedalo vyzkoušet.
       */
      if (channel === 'shoot:read' || channel === 'shoot:view') {
        return Promise.resolve({ ok: true, data: window.__shootFile || null });
      }
      if (channel === 'orders:shorts') {
        var shorts = {};
        (arg || []).forEach(function (code) {
          shorts[code] = { code: code, shipmentShort: 'Hermes', paymentShort: 'Karta' };
        });
        return Promise.resolve({ ok: true, data: shorts });
      }
      /*
       * Překryv změn. Skutečný výpočet je v hlavním procesu; náhled si ho
       * musí udělat sám, jinak by varování nikdy nenaskočilo a nepoznalo by
       * se, že se v rozhraní rozbilo.
       */
      if (channel === 'webtexts:translate') {
        var texty = arguments[1] || [];
        return Promise.resolve({ ok: true, data: texty.map(function (t) {
          return t ? { sk: '[sk] ' + t, en: '[en] ' + t } : { sk: '', en: '' };
        }) });
      }
      if (channel === 'webtexts:clashes') {
        var draft = arg || {};
        var od = Date.parse(String(draft.from || '').replace(' ', 'T'));
        var doK = draft.to ? Date.parse(String(draft.to).replace(' ', 'T')) : od;
        var strety = (answers['webtexts:state'].plans || []).filter(function (one) {
          return one.id !== draft.id && !one.off && one.fromMs <= doK && one.toMs >= od;
        }).map(function (one) {
          return { id: one.id, name: one.name, from: one.from, to: one.to,
            shortenTo: one.fromMs < od ? String(draft.from) : '' };
        });
        return Promise.resolve({ ok: true, data: strety });
      }
      /*
       * Uložení recenze. Odpovídá **ořezaným** textem schválně — přesně tak,
       * jak to dělá hlavní proces. Rozhraní si rozepsanou recenzi drží samo,
       * takže napsaná mezera musí v políčku zůstat; kdyby se ukládání po
       * každém úhozu vrátilo, tenhle stub by to prozradil.
       */
      if (channel === 'reviews:save') {
        var vstup = arg || {};
        var stav = answers['reviews:state'];
        var orez = function (t) { return String(t == null ? '' : t).trim(); };
        var jazyky = {};
        Object.keys(vstup.langs || {}).forEach(function (l) {
          var t = vstup.langs[l] || {};
          jazyky[l] = { caption: orez(t.caption), review: orez(t.review), name: orez(t.name) };
        });
        var kde = -1;
        stav.items.forEach(function (one, i) { if (one.id === vstup.id) kde = i; });
        var ulozena = Object.assign({}, kde >= 0 ? stav.items[kde] : {}, vstup, { langs: jazyky });
        if (kde >= 0) stav.items[kde] = ulozena; else stav.items.unshift(ulozena);
        stav.dirty = true;
        return Promise.resolve({ ok: true,
          data: Object.assign({}, stav, { items: stav.items.slice() }) });
      }
      /*
       * Stav parametru proti číselníku. Skutečné hledání je v databázi;
       * náhled si ho musí udělat sám, jinak by u všech řádků svítilo totéž
       * a nepoznalo by se, že rozhraní rozlišuje známý parametr od nového.
       */
      if (channel === 'np:checkParam') {
        var klic = function (t) {
          return String(t || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        };
        var slovnik = answers['np:params'];
        // Druhý argument se musí vzít tady; uvnitř `filter` už `arguments`
        // patří jeho vlastní funkci
        var hodnotaText = arguments[2];
        var jmeno = slovnik.names.filter(function (one) { return one.key === klic(arg); })[0];
        var hodnota = slovnik.values.filter(function (one) {
          return one.nameKey === klic(arg) && one.key === klic(hodnotaText);
        })[0];
        return Promise.resolve({ ok: true, data: {
          name: jmeno ? jmeno.langs : {},
          value: hodnota ? hodnota.langs : {},
          knownName: !!jmeno, knownValue: !!hodnota
        } });
      }
      /*
       * Srovnání před/po si stahuje originál přes hlavní proces a pak ho čte
       * ze souboru. V náhledu se místo toho vrátí vložený obrázek: jinak by
       * okno zůstalo na točícím se kolečku a nedalo by se na něj podívat.
       */
      if (channel === 'media:productFetch') {
        return Promise.resolve({ ok: true, data: {
          files: [{ path: '/tmp/nahled.jpg', name: 'nahled.jpg', size: 2145728, kind: 'image' }],
          urls: [(arguments[2] || [''])[0]], skipped: [], dir: '/tmp'
        } });
      }
      if (channel === 'media:read') {
        var dataUrl = THUMBS[0];
        var raw = atob(dataUrl.split(',')[1]);
        var bytes = new Uint8Array(raw.length);
        for (var bi = 0; bi < raw.length; bi++) bytes[bi] = raw.charCodeAt(bi);
        return Promise.resolve({ ok: true, data: bytes });
      }
      if (channel === 'orders:badge') {
        return new Promise(function (done) {
          setTimeout(function () { done({ ok: true, data: answers['orders:badge'] }); },
            window.__badgeDelay || 0);
        });
      }
      // Seznam zpráv je jiný podle složky — odeslaná pošta ukazuje příjemce
      if (channel === 'messages:list') {
        return Promise.resolve({ ok: true, data: arguments[2] === 'Sent' ? sent : messages });
      }
      // Náhledy se střídají podle příspěvku, ať je vidět víc poměrů stran
      if (channel === 'ig:thumb') {
        var list = answers['ig:thumb'] || [];
        return Promise.resolve({ ok: true, data: list[(Number(arg) || 0) % list.length] || null });
      }
      /*
       * Překlady: pro náhled se dá nasimulovat, že jeden produkt zrovna
       * doběhl a z filtru „čeká na překlad" vypadl. `window.__translated`
       * nastaví náhled; rozhraní ho má nechat na místě a označit jako hotový.
       */
      if (channel === 'ptrans:list') {
        var page = answers['ptrans:list'];
        var hidden = window.__translated || '';
        var picked = (arg && arg.codes)
          ? page.rows.filter(function (r) { return arg.codes.indexOf(r.code) >= 0; })
          : page.rows.filter(function (r) { return r.code !== hidden; });
        // Dotažení konkrétních kódů vrací hotový stav, jako po překladu
        if (arg && arg.codes) {
          picked = picked.map(function (r) {
            var states = {};
            Object.keys(r.states).forEach(function (k) {
              states[k] = { total: r.states[k].total, todo: 0, worst: 'ok' };
            });
            return Object.assign({}, r, { states: states, doneLangs: Object.keys(states), todoLangs: [] });
          });
        }
        return Promise.resolve({ ok: true, data: Object.assign({}, page, { rows: picked }) });
      }
      /*
       * Náhled štítků staví hlavní proces (kreslí skutečné QR). Pro náhled
       * rozhraní stačí stejná mřížka s černým čtvercem místo kódu — jde
       * o to, jestli se arch vejde do okna, ne jak vypadá QR.
       */
      if (channel === 'labels:preview') {
        var items = arguments[1] || [];
        var layout = arguments[2] || {};
        var cols = layout.cols || 4, rows = layout.rows || 8;
        var gap = layout.gap || 0;
        var gapY = layout.gapY == null ? gap : layout.gapY;
        var round = layout.shape === 'round';
        var safe = layout.safe == null ? (round ? 1.5 : 1) : layout.safe;
        var cellW = (210 - 2 * (layout.marginSide || 0) - (cols - 1) * gap) / cols;
        var cellH = (297 - 2 * (layout.marginTop || 0) - (rows - 1) * gapY) / rows;
        // Kolik QR zbude, se počítá stejně jako v hlavním procesu — u kulatého
        // štítku se do rohů políčka tisknout nedá
        var textH = (layout.fontSize || 9) * (25.4 / 72) * 1.1;
        var qr = layout.qr || 18;
        if (round) {
          var r = Math.min(cellW, cellH) / 2 - safe;
          var k = textH + 1;
          var under = 8 * r * r - k * k;
          qr = Math.min(qr, under > 0 ? (Math.sqrt(under) - k) / 2 : 0);
        } else {
          qr = Math.min(qr, cellH - 2 * safe - 1 - textH);
        }
        // Počet kusů znamená tolik štítků — jinak by náhled ukazoval tři
        // políčka tam, kde patička slibuje dvaadvacet
        var drawn = [];
        items.forEach(function (item) {
          for (var n = 0; n < Math.max(1, item.count || 1); n++) drawn.push(item);
        });
        var cells = '';
        for (var i = 0; i < Math.min(drawn.length, cols * rows); i++) {
          var left = (layout.marginSide || 0) + (i % cols) * (cellW + gap) + (layout.offsetX || 0);
          var top = (layout.marginTop || 0) + Math.floor(i / cols) * (cellH + gapY) + (layout.offsetY || 0);
          cells += '<div class="cell" style="left:' + left.toFixed(2) + 'mm;top:' + top.toFixed(2) + 'mm">'
            + '<div class="qr"></div><div class="code">' + drawn[i].code + '</div>'
            + (layout.withTitle ? '<div class="name">' + (drawn[i].label || drawn[i].title) + '</div>' : '')
            + '</div>';
        }
        var html = '<!doctype html><meta charset="utf-8"><style>'
          + '*{box-sizing:border-box}body{margin:0;font-family:-apple-system,sans-serif}'
          + '.page{position:relative;width:210mm;height:297mm}'
          + '.cell{position:absolute;width:' + cellW.toFixed(2) + 'mm;height:' + cellH.toFixed(2) + 'mm;'
          + 'display:flex;flex-direction:column;align-items:center;justify-content:center;'
          + 'gap:1mm;overflow:hidden;padding:' + safe + 'mm'
          + (round ? ';border-radius:50%' : '')
          + (layout.cutLines ? ';outline:.2mm dashed #bbb;outline-offset:-.1mm' : '') + '}'
          + '.qr{width:' + qr.toFixed(2) + 'mm;height:' + qr.toFixed(2) + 'mm;background:'
          + 'repeating-conic-gradient(#000 0 25%,#fff 0 50%) 0 0/4mm 4mm}'
          + '.code{font-family:ui-monospace,Menlo,monospace;font-size:' + (layout.fontSize || 9)
          + 'pt;font-weight:700;letter-spacing:.04em;text-align:center;word-break:break-all}'
          + '.name{font-size:' + Math.max(5, (layout.fontSize || 9) - 2) + 'pt;color:#444;text-align:center}'
          + '</style><div class="page">' + cells + '</div>';
        return Promise.resolve({ ok: true, data: html });
      }
      // Načtení i uložení vrací tentýž stav — náhled nic doopravdy nemění
      if (channel === 'webtexts:saveBadge' || channel === 'webtexts:deleteBadge' || channel === 'webtexts:toggleBadge'
        || channel === 'webtexts:carriers') {
        return Promise.resolve({ ok: true, data: answers['webtexts:state'] });
      }
      if (channel === 'webtexts:carriersFromAdmin' || channel === 'webtexts:carriersFromPage') {
        return Promise.resolve({ ok: true, data: { state: answers['webtexts:state'], added: 0, found: 6 } });
      }
      if (channel === 'webtexts:load' || channel === 'webtexts:publish') {
        return Promise.resolve({ ok: true, data: answers['webtexts:state'] });
      }
      /*
       * Překlad sady: „přeloží" jen vybrané bannery (a jen prázdná políčka,
       * když se o to řekne) — tak, jak to dělá hlavní proces. Podle předpony
       * se v náhledu pozná, co se přeložilo a co zůstalo.
       */
      if (channel === 'banners:translate') {
        var sadaT = JSON.parse(JSON.stringify(arguments[1] || {}));
        var rozsah = arguments[2] || {};
        var chci = function (id) { return !rozsah.ids || !rozsah.ids.length || rozsah.ids.indexOf(id) >= 0; };
        var prelozit = function (t) {
          if (!t || !t.cz) return;
          ['sk', 'en'].forEach(function (l) {
            if (!rozsah.onlyEmpty || !t[l]) t[l] = '[' + l + '] ' + t.cz;
          });
        };
        (sadaT.banners || []).concat((sadaT.highlights && sadaT.highlights.banners) || []).forEach(function (b) {
          if (!chci(b.id)) return;
          ['kicker', 'title', 'text', 'button', 'alt', 'badge'].forEach(function (f) { prelozit(b.copy[f]); });
        });
        if (chci('links') && sadaT.links) (sadaT.links.items || []).forEach(function (one) { prelozit(one.text); });
        return Promise.resolve({ ok: true, data: sadaT });
      }
      if (channel === 'banners:load' || channel === 'banners:publish'
        || channel === 'banners:save' || channel === 'banners:fallback'
        || channel === 'banners:copy') {
        return Promise.resolve({ ok: true, data: answers['banners:state'] });
      }
      /*
       * Náhled sady. Na e-shopu ho skládá hlavní proces z vystavené sady;
       * tady se rozepsaná sada podstrčí témuž skutečnému skriptu, který
       * zkouška náhledu vloží do okna. Tím se ověří přesně to, kvůli čemu
       * náhled je — že v něm běží totéž, co poběží na webu.
       */
      if (channel === 'banners:preview') {
        var sada = arg || {};
        var script = (typeof window !== 'undefined' && window.__bannerScript) || '';
        if (!script) return Promise.resolve({ ok: true, data: '' });
        var radky = (sada.banners || []).filter(function (one) {
          return !one.off && (one.copy
            && (one.copy.title.cz || one.copy.text.cz || (one.copy.kicker || {}).cz)
            || one.look.image);
        }).map(function (one) {
          return {
            id: one.id, kicker: one.copy.kicker, title: one.copy.title, text: one.copy.text,
            button: one.copy.button, href: one.copy.href,
            /* Banner bez výjimky si společnou část bere ze sady — jako v aplikaci */
            look: one.ownLook ? one.look : Object.assign({}, one.look, sada.look || {},
              { image: one.look.image, video: one.look.video,
                bg: one.look.bg, focus: one.look.focus }),
            smart: one.smart && one.smart.kind !== 'none' ? one.smart : undefined
          };
        });
        /* Bloky pod bannerem se v náhledu kreslí stejně jako na webu */
        var bloky = sada.highlights && sada.highlights.on
          ? (sada.highlights.banners || []).filter(function (one) {
            return !one.off && (one.copy.title.cz || one.copy.text.cz || one.look.image);
          }).map(function (one) {
            return {
              id: one.id, kicker: one.copy.kicker, title: one.copy.title, text: one.copy.text,
              button: one.copy.button, href: one.copy.href,
              look: one.ownLook ? one.look
                : Object.assign({}, one.look, sada.highlights.look || {},
                  { image: one.look.image, video: one.look.video,
                    bg: one.look.bg, focus: one.look.focus }),
              smart: one.smart && one.smart.kind !== 'none' ? one.smart : undefined
            };
          })
          : [];
        var zaloha = JSON.stringify({
          id: sada.id || 'nahled', fromMs: 0, toMs: Number.MAX_SAFE_INTEGER,
          layout: sada.layout || 'quad', phone: sada.phone || 'grid',
          ratio: sada.ratio || 'auto', phoneRatio: sada.phoneRatio || 'auto',
          rotate: sada.rotate || 0, loop: !!sada.loop, banners: radky,
          links: sada.links && sada.links.on ? sada.links : undefined,
          highlights: bloky.length > 0 ? {
            where: sada.highlights.where, layout: sada.highlights.layout,
            phone: sada.highlights.phone, ratio: sada.highlights.ratio,
            phoneRatio: sada.highlights.phoneRatio, rotate: sada.highlights.rotate,
            loop: !!sada.highlights.loop,
            banners: bloky
          } : undefined
        });
        /* Značku místo záložní sady tam dává preview-okna.mjs — viz tam */
        var telo = script.split('"__NAHLED_ZALOHA__"').join(zaloha);
        /*
         * V aplikaci vydává stránku hlavní proces na vlastní adrese, protože
         * vložený kód by okno neposlechlo. V náhledu je CSP odstraněná, takže
         * stačí blob — podstatné je, že rámeček dostane **adresu** a běží
         * v něm tentýž skript jako na e-shopu.
         */
        var html = '<!doctype html><meta charset="utf-8">'
          /* --gr je šalvějová zelená e-shopu, berou si z ní barvu tečky posuvníku */
          + '<style>:root{--gr:#acc2ab;--pr:#000}'
          + 'html,body{margin:0;background:#fff;color:#000;font-family:Rajdhani,sans-serif}'
          + '.qbn-ukazka{padding:0 16px;text-align:center}'
          + '.qbn-jako{height:64px;display:flex;align-items:center;justify-content:center;'
          + 'border-bottom:1px solid #e6e6e9;color:#9b9ba3;font-size:12px}'
          + '#banner1{margin:18px 0;padding:26px;border:1px dashed #d4d4d8;color:#9b9ba3;font-size:13px}'
          + '.btn{display:inline-flex;padding:12px 21px;border:0;border-radius:0;font-size:16px;color:#000}'
          + '.btn.bg-pr{background:#000}.btn.fg{color:#fff}'
          + '.btn.pt-3{padding-top:16px}.btn.pb-3{padding-bottom:16px}'
          + '.btn.pr-5{padding-right:32px}.btn.pl-5{padding-left:32px}.btn.fs-4{font-size:18px}'
          /*
           * Pozadí sekcí jako na quentino.cz (změřeno): obsah stránky je
           * bílý, sekce s bannerem i s bloky mají rgb(240,240,240). Dokud
           * byl náhled celý bílý, nešlo v něm poznat, že bloky spadly na
           * bílé pozadí — bílý pruh se ukázal až na e-shopu.
           */
          /* Sekce šablony mají svislé odsazení nulové — změřeno na webu */
          + '.section.bic-bnr,.section.bic-hdln{background:#f0f0f0}'
          + '.anim{opacity:0}'
          /* Kontejner šablony je flex sloupec — jinak by se svislé okraje
             slily s okrajem sekce a rozestupy by se měřily jinak než na webu */
          + '.section .container{width:100%;display:flex;flex-direction:column;align-items:center}'
          + '.section .max{width:100%}</style>'
          + '<script>window.__quentinoLang=' + JSON.stringify(args[1] || 'cz') + '<\/script>'
          + telo
          + '<div class="qbn-ukazka"><div class="qbn-jako">hlavi\u010dka e-shopu</div>'
          /* Obaly container a max má i šablona e-shopu — skript do toho
             vnitřního vkládá bloky, aby si nechal pozadí sekce */
          + '<div class="section bic-bnr"><div class="container"><div class="max">'
          + '<div id="banner1">p\u016fvodn\u00ed karusel'
          + '<img alt="" src="https://cdn.invalid/stary-banner.jpg" width="1" height="1"></div>'
          + '</div></div></div>'
          /* Sekce ze šablony, kam patří bloky pod bannerem — i v náhledu */
          /* Třída anim je tu schválně: šablona ji na té sekci má a bez
             našeho odkrytí by bloky zůstaly průhledné */
          + '<div class="section bic-hdln anim"><div class="container"><div class="max">'
          + 'p\u016fvodn\u00ed bloky'
          + '<img alt="" src="https://cdn.invalid/stary-blok.jpg" width="1" height="1">'
          + '</div></div></div>'
          + '<div class="qbn-jako" style="border:0;border-top:1px solid #e6e6e9">dal\u0161\u00ed obsah</div></div>'
          + '<script>(function(){function s(){try{parent.postMessage('
          + '{qbn:document.documentElement.scrollHeight},"*")}catch(e){}}'
          + 'if(window.ResizeObserver)new ResizeObserver(s).observe(document.documentElement);'
          + 'setTimeout(s,60);setTimeout(s,450);setTimeout(s,1200);})()<\/script>';
        return Promise.resolve({
          ok: true,
          data: URL.createObjectURL(new Blob([html], { type: 'text/html' }))
        });
      }
      /*
       * Uložení projektu střihu musí vrátit to, co se poslalo. Pevná
       * odpověď by rozhraní po uložení přepsala starým stavem a v náhledu
       * by se změny „vracely" — chyba, která by se hledala v rozhraní,
       * i když by byla tady.
       */
      /*
       * Otevřený příspěvek. Bez toho zůstal v náhledu prázdný formulář
       * „nového příspěvku" a nepoznalo se, že se z rozdělané práce
       * nedostane ke střihu videa.
       */
      if (channel === 'ig:post' || channel === 'ig:updateDraft' || channel === 'ig:createDraft') {
        var hledane = channel === 'ig:createDraft' ? 702 : Number(args[0]) || 702;
        var nalezeny = (answers['ig:drafts'] || []).filter(function (one) { return one.id === hledane; })[0];
        var kopie = Object.assign({}, nalezeny || (answers['ig:drafts'] || [])[1]);
        // Vykreslená videa podle trhu — v příspěvku se to má poznat
        kopie.videoLangs = Object.keys((answers['ig:video'] || {}).hotovo || {});
        kopie.reelFeed = true;
        return Promise.resolve({ ok: true, data: kopie });
      }
      // Nové video začíná prázdné
      if (channel === 'ig:video' && Number(args[0]) === 777) return Promise.resolve({ ok: true, data: Object.assign({}, answers['ig:video'], { postId: 777, klipy: [], titulky: [], hotovo: {} }) });
      if (channel === 'ig:videoSnimky') return Promise.resolve({ ok: true, data: args[1].map(function (c) { return answers['ig:thumb'][Math.floor(c) % answers['ig:thumb'].length]; }) });
      if (channel === 'ig:naplanuj') {
        var naplanovany = answers['ig:drafts'].filter(function (one) { return one.id === Number(args[0]); })[0];
        naplanovany.vydat = args[1] ? { at: args[1], channels: args[2] } : null;
        naplanovany.vydani = args[1] ? { at: args[1], kdo: 'MacBook Patrik', zarazeno: true } : null;
        return Promise.resolve({ ok: true, data: naplanovany });
      }
      if (channel === 'ig:videoSave') return Promise.resolve({ ok: true, data: args[0] });
      if (channel === 'ig:videoFeed') {
        var pr = answers['ig:video'];
        pr.doMrizky = !!args[1];
        return Promise.resolve({ ok: true, data: pr });
      }
      /* Vykreslení: hlavní proces hlásí postup událostí, ne návratem */
      if (channel === 'ig:videoRender') {
        var lang = args[1];
        [10, 55, 100].forEach(function (procent, i) {
          setTimeout(function () { window.__emit('ig:videoStep', { lang: lang, percent: procent }); }, 60 * (i + 1));
        });
        var hotovy = answers['ig:video'];
        hotovy.hotovo = Object.assign({}, hotovy.hotovo);
        hotovy.hotovo[lang] = { soubor: '/videa/702-' + lang + '.mp4', kdy: new Date().toISOString(), delka: 10.9 };
        return Promise.resolve({ ok: true, data: hotovy });
      }
      /* Překlad doplní chybějící texty — jinak by se nepoznalo, že se stal */
      if (channel === 'ig:videoTranslate') {
        var proj = answers['ig:video'];
        proj.titulky = proj.titulky.map(function (t) {
          var texty = Object.assign({}, t.texty);
          if (!texty.EN) texty.EN = '(EN) ' + texty.CS;
          if (!texty.DE) texty.DE = '(DE) ' + texty.CS;
          return Object.assign({}, t, { texty: texty });
        });
        return Promise.resolve({ ok: true, data: proj });
      }
      return Promise.resolve({ ok: true, data: channel in answers ? answers[channel] : null });
    },
    on: function (channel, cb) {
      if (!listeners.has(channel)) listeners.set(channel, new Set());
      listeners.get(channel).add(cb);
      return function () { listeners.get(channel).delete(cb); };
    }
  };
  // Jen pro náhledy: vyvolá událost, jako by ji poslal hlavní proces
  window.__emit = function (channel, payload) {
    (listeners.get(channel) || []).forEach(function (cb) { cb(payload); });
  };
  const root = document.documentElement;
  root.dataset.platform = 'ios';
  root.dataset.form = 'phone';   // přesně to, co teď posílá nativní obal
})();
