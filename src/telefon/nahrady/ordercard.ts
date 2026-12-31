import { cekej } from '../most';
import { getDb, getSetting } from './db';
import type { OrderCard } from '../../shared/types';
/** Kartu objednávky už telefon umí sám (Orders.swift) */
export const buildOrderCard = (dbId: number, ziva = true): Promise<OrderCard | null> => cekej('objednavka', dbId, ziva);
/** Stejné odvození adresy administrace jako na Macu */
export function adminBase(): string | null {
  const cfg = getSetting('upgatesUrl', '');
  if (cfg) return cfg.replace(/\/+$/, '');
  const row = getDb().prepare("SELECT image FROM products WHERE image != '' AND image IS NOT NULL LIMIT 1").get() as any;
  const m = String(row?.image ?? '').match(/^https?:\/\/([a-z0-9-]+)\.([a-z0-9]+)\.cdn-upgates\.com\//i);
  return m ? `https://${m[1]}.admin.${m[2]}.upgates.com` : null;
}
