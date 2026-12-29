import type { Variant } from '../../../server/src/protocol';

export const VARIANTS: { id: Variant; name: string; short: string; what: string }[] = [
  { id: 'classic', name: 'Classic', short: '', what: 'The strongest hand wins.' },
  { id: 'muflis', name: 'Muflis', short: 'Lowest hand wins', what: 'Upside down: the weakest hand wins. 5-3-2 is the best you can hold.' },
  { id: 'ak47', name: 'AK47', short: 'A, K, 4, 7 are wild', what: 'Aces, kings, fours and sevens are wild and become any card you need.' },
];
export const variantOf = (id: Variant) => VARIANTS.find((v) => v.id === id) ?? VARIANTS[0];
