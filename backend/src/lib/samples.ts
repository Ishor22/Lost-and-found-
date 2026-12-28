import { categorySamples, notSamples, Sample, samples } from '../samples';

const PREFIX = 'sample:'; // image_key of a listing that uses a sample picture, e.g. "sample:wallet"
export const sampleKey = (key: string) => PREFIX + key;
export const isSampleKey = (imageKey: string | null | undefined) => !!imageKey?.startsWith(PREFIX);

const byKey = new Map(samples.map((s) => [s.key, s]));
export const sampleView = (s: Sample) => ({ key: s.key, name: s.name, url: `/samples/${s.key}.webp` });
/** The sample stored with a listing, or null for a real photo and for no photo. */
export function sampleOf(imageKey: string | null | undefined) {
  const s = isSampleKey(imageKey) ? byKey.get(imageKey!.slice(PREFIX.length)) : undefined;
  return s ? sampleView(s) : null;
}

const words = (t: string) => t.toLowerCase().replace(/[’']s\b/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)
  .map((w) => (w.length > 2 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
const names = new Map<string, Sample | null>();
for (const s of samples) for (const n of [s.name, ...s.also]) names.set(words(n).join(' '), s);
for (const n of notSamples) names.set(words(n).join(' '), null);

// Words that may follow the item: "wallet black", "iPhone 13 Pro Max".
const AFTER = new Set(words(`black white red blue green yellow brown grey gray pink purple orange golden silver gold dark light navy maroon beige
  leather small big large medium new old mini pro max plus ultra lite note air lost found missing colour color no number`));
// Something that belongs to an item is not the item itself: "phone case", "key holder".
const PART = new Set(words('case cover holder strap stand box charger battery screen back sim cable protector guard lid lock stamp paper bag album'));

/**
 * The one sample picture for an item name, or null. English names end with the item itself ("black leather wallet"),
 * so only the end of the name counts: "phone case" is not a phone and "wallet with keys" is a wallet.
 */
export function matchSample(title: string, category?: string): Sample | null {
  const main = title.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/^\s*(a |an |the |my |one )?(set|bunch|pair|piece)s? of /, '')
    .split(/[,;:/|&+]|\s[-–—]\s|\s(?:with|in|near|at|from|for|on|and|of|containing|having|inside|by|lost|found)\s/)[0];
  const w = words(main);
  const tail = (list: string[]) => {
    for (let i = 0; i < list.length; i++) { // the longest name first: "car key" before "key"
      const n = list.slice(i).join(' ');
      if (names.has(n)) return names.get(n);
    }
  };
  for (let end = w.length; end > 0; end--) {
    const hit = tail(w.slice(0, end));
    if (hit !== undefined) return hit;
    const last = w[end - 1];
    if (!AFTER.has(last) && !/\d/.test(last) && last.length > 1) break;
  }
  if (!w.length || w.some((x) => PART.has(x))) return null;
  return byKey.get(categorySamples[category ?? ''] ?? '') ?? null;
}
