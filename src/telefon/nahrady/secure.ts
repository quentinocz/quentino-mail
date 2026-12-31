/** Šifru dělá klíčenka; tady se hodnota jen označí, viz `db.ts`. */
export type SecureMode = 'keychain' | 'local';
export const encrypt = (plain: string) => 'raw:' + Buffer.from(String(plain ?? ''), 'utf8').toString('base64');
export const decrypt = (stored: string) =>
  (String(stored ?? '').startsWith('raw:') ? Buffer.from(stored.slice(4), 'base64').toString('utf8') : String(stored ?? ''));
export const secureMode = (): SecureMode => 'keychain';
