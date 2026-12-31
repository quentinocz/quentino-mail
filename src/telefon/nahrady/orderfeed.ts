import { cekej } from '../most';
import { getSetting } from './db';
import { decrypt } from './secure';
export const getOrderFeeds = (): any[] => { try { return JSON.parse(decrypt(getSetting('orderFeeds', '')!) || '[]'); } catch { return []; } };
export const refreshFeed = (id: string): Promise<{ orders: number }> => cekej('feed', id);
