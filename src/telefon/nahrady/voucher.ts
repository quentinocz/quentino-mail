import { cekej } from '../most';
import type { VoucherSpec } from '../../shared/types';
/** Hodnota do textu e-mailu je z Macu, PDF sází telefon (VoucherPdf.swift) */
// @ts-ignore — „?mac" rozumí scripts/telefon-bundle.mjs: skutečný soubor z Macu
export { formatValue } from '../../main/voucher?mac';
export const createVouchers = (spec: VoucherSpec): Promise<string[]> => cekej('poukazPdf', spec);
