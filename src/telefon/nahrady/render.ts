import { cekej } from '../most';
/** Skrytá stránka se skriptem: na telefonu WKWebView (HeadlessPage ve Swiftu) */
export const spustNaStrance = (url: string, skript: string, limitMs = 30_000): Promise<string> => cekej('stranka', url, skript, limitMs);
