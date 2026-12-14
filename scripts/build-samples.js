'use strict';

/*
 * Builds public/samples/*.json from samples-src/*.json.
 *
 * The source files use exactly the shape the AI returns from the create_comic
 * tool. They go through the same normalizeComic() validator as live output, so
 * the built-in examples can never drift away from what the app accepts.
 *
 *   node scripts/build-samples.js
 */

const fs = require('node:fs');
const path = require('node:path');
const { normalizeComic } = require('../server/comic');

const SRC = path.join(__dirname, '..', 'samples-src');
const OUT = path.join(__dirname, '..', 'public', 'samples');

const MANIFEST = [
  { file: 'ism.json', grade: 3, label: 'اسم (تیسری)' },
  { file: 'mutazad.json', grade: 3, label: 'متضاد الفاظ (تیسری)' },
  { file: 'zameer.json', grade: 4, label: 'ضمیر (چوتھی)' },
];

fs.mkdirSync(OUT, { recursive: true });
const index = [];
for (const item of MANIFEST) {
  const raw = JSON.parse(fs.readFileSync(path.join(SRC, item.file), 'utf8'));
  // rng that never swaps keeps the hand-written answer order
  const { comic, warnings } = normalizeComic(raw, { grade: item.grade, rng: () => 0.999 });
  if (warnings.length) console.warn(item.file, 'warnings:', warnings);
  fs.writeFileSync(path.join(OUT, item.file), JSON.stringify({ comic, meta: null }, null, 2));
  index.push({ file: item.file, label: item.label });
  console.log('built', item.file, `(${comic.panels.length} panels, ${comic.quiz.length} questions)`);
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 2));
