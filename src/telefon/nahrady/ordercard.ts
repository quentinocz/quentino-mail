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
/** Číslo záznamu v administraci z čísla objednávky — stejná rovnice jako v src/main/ordercard.ts */
export function adminOrderId(orderNumber: string): number | null {
  const ref = (getSetting('adminOrderRef', '') ?? '').trim();
  const num = Number((orderNumber ?? '').replace(/\D/g, ''));
  const m = ref.match(/^(\d+)\s*[:/]\s*(\d+)$/);
  if (!m || num <= 0) return null;
  const id = num - (Number(m[1]) - Number(m[2]));
  return id > 0 ? id : null;
}
