// Packs the output of tools/book.c into src/ai/openingBook.json.
//
//   node tools/pack-book.mjs 11 book-first.txt book-second.txt > src/ai/openingBook.json
//
// The first argument is the number of plies the book covers: positions with
// fewer moves than that played. Each entry is key * 8 + column, in base 36.
import { readFileSync } from 'node:fs';

const [plies, ...files] = process.argv.slice(2);
const entries = new Map();
for (const file of files) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const [key, column] = line.trim().split(/\s+/);
    const k = BigInt(key);
    const c = Number(column);
    if (entries.has(k) && entries.get(k) !== c) throw new Error(`Conflicting moves for ${key}`);
    entries.set(k, c);
  }
}
const packed = [...entries]
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .map(([k, c]) => (k * 8n + BigInt(c)).toString(36));
const about =
  'Best moves for the Perfect level early in a game, made by tools/book.c. ' +
  'Each entry is key * 8 + column (0-6) in base 36; the key is Position.key() ' +
  'of the position or its mirror image, whichever is smaller.';
process.stdout.write(
  JSON.stringify({ about, plies: Number(plies), count: packed.length, entries: packed.join(' ') }) +
    '\n',
);
