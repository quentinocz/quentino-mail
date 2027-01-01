/**
 * Tabulky, které si moduly zakládají až při prvním použití.
 *
 * Obnovení zálohy je potřebuje hned: na novém počítači ještě žádný z těch
 * modulů neběžel, tabulka nebyla a její řádky se potichu zahodily.
 * Tvar musí být stejný jako v modulu — hlídá to `tools/telefon-test.cjs`.
 */
export const POZDNI = {
  tabulky: `
    CREATE TABLE IF NOT EXISTS upgates_kupony (
      code TEXT PRIMARY KEY, upgates_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS stitky_produktu (
      id TEXT PRIMARY KEY, kod TEXT NOT NULL, produkt TEXT NOT NULL DEFAULT '', nazev TEXT NOT NULL DEFAULT '',
      obsah TEXT NOT NULL DEFAULT '{}', format TEXT NOT NULL DEFAULT '', vytvoreno TEXT NOT NULL DEFAULT '',
      upraveno TEXT NOT NULL DEFAULT '', pouzito TEXT NOT NULL DEFAULT '', tisku INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS stitky_volne (
      id TEXT PRIMARY KEY, nazev TEXT NOT NULL DEFAULT '', obsah TEXT NOT NULL DEFAULT '{}',
      format TEXT NOT NULL DEFAULT '', vytvoreno TEXT NOT NULL DEFAULT '', upraveno TEXT NOT NULL DEFAULT '',
      pouzito TEXT NOT NULL DEFAULT '', tisku INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS zasilky_sled (
      code TEXT NOT NULL, cislo TEXT NOT NULL, dopravce TEXT NOT NULL DEFAULT '', zdroj TEXT NOT NULL DEFAULT '',
      faze TEXT NOT NULL DEFAULT '', stav TEXT NOT NULL DEFAULT '', stav_kdy TEXT NOT NULL DEFAULT '',
      kontrola_kdy TEXT NOT NULL DEFAULT '', doruceno_kdy TEXT NOT NULL DEFAULT '', chyba TEXT NOT NULL DEFAULT '',
      upgates_zpusob TEXT NOT NULL DEFAULT '', upgates_kdy TEXT NOT NULL DEFAULT '', upgates_chyba TEXT NOT NULL DEFAULT '',
      vytvoreno TEXT NOT NULL DEFAULT '', PRIMARY KEY (code, cislo)
    );
    CREATE TABLE IF NOT EXISTS shop_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL DEFAULT 'jine', title TEXT NOT NULL DEFAULT '',
      from_day TEXT NOT NULL, to_day TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS digest_reports (
      at TEXT PRIMARY KEY, facts TEXT NOT NULL DEFAULT '{}', insight TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS digest_months (
      month TEXT PRIMARY KEY, orders INTEGER NOT NULL DEFAULT 0, cancelled INTEGER NOT NULL DEFAULT 0,
      revenue REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT '', items INTEGER NOT NULL DEFAULT 0,
      customers INTEGER NOT NULL DEFAULT 0, complete INTEGER NOT NULL DEFAULT 0, computed_at TEXT NOT NULL DEFAULT ''
    );
  `,
  sloupce: [
    "ALTER TABLE shop_events ADD COLUMN source TEXT NOT NULL DEFAULT 'rucne'",
    "ALTER TABLE shop_events ADD COLUMN source_id TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE shop_orders ADD COLUMN note TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE shop_orders ADD COLUMN ship_price REAL',
    'ALTER TABLE shop_orders ADD COLUMN pay_price REAL',
    'ALTER TABLE accounts ADD COLUMN sig_json TEXT',
    'ALTER TABLE accounts ADD COLUMN signature_logo TEXT'
  ]
};

/** Štítky u objednávek, zásobník k tisku a co už je podané (stitky.ts, telefonSdileni.ts) */
export const STITKY_SQL = `
    CREATE TABLE IF NOT EXISTS stitky_obj (
      code TEXT PRIMARY KEY,
      dopravce TEXT NOT NULL DEFAULT '',
      soubor TEXT NOT NULL DEFAULT '',
      cislo TEXT NOT NULL DEFAULT '',
      zdroj TEXT NOT NULL DEFAULT '',
      kdy TEXT NOT NULL DEFAULT '',
      vytisknuto TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS stitky_zasobnik (
      code TEXT PRIMARY KEY,
      pridano TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS podani_obj (
      code TEXT PRIMARY KEY,
      dopravce TEXT NOT NULL DEFAULT '',
      zpusob TEXT NOT NULL DEFAULT '',
      kdy TEXT NOT NULL DEFAULT ''
    );
  `;

/** Zásilky založené přes API Zásilkovny (packeta.ts, telefonSdileni.ts) */
export const PACKETA_SQL = `
    CREATE TABLE IF NOT EXISTS packeta_packets (
      code TEXT PRIMARY KEY,
      packet_id TEXT NOT NULL DEFAULT '',
      barcode TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT '',
      carrier_id TEXT NOT NULL DEFAULT ''
    );
  `;
