import { cekej } from '../most';
import { getSetting } from './db';
export const getSyncConfig = () => ({ folder: getSetting('syncFolder', '') || null, enabled: getSetting('syncEnabled', '0') === '1' });
/** Srovnání poukazů má telefon vlastní (AppSync.swift) */
export const syncVouchersNow = () => {};
export const syncVouchersCloud = () => cekej('poukazySync');
export const pushVouchersSoon = () => { void cekej('poukazyBrzy').catch(() => {}); };
