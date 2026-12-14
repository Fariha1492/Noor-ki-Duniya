'use strict';

/*
 * Generates one comic for every concept in server/concepts.json (or for the ids
 * given on the command line) and saves the results for evaluation:
 *
 *   evaluation-output/<id>.json      the validated comic
 *   evaluation-output/results.csv    one row per concept: attempts, warnings, time, tokens
 *   evaluation-output/rating-sheet.csv  blank rubric for teachers (see docs/EVALUATION.md)
 *
 *   npm run evaluate                 # all concepts
 *   npm run evaluate -- ism zameer   # only these ids
 *
 * Needs ANTHROPIC_API_KEY (in .env or the environment). Makes real API calls.
 */

require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const concepts = require('../server/concepts.json');
const { generateComic, createClient } = require('../server/generate');

const OUT = path.join(__dirname, '..', 'evaluation-output');
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

async function main() {
  const client = createClient();
  if (!client) {
    console.error('ANTHROPIC_API_KEY is not set. Add it to .env (see .env.example) and try again.');
    process.exit(1);
  }
  const wanted = process.argv.slice(2);
  const list = wanted.length ? concepts.filter((c) => wanted.includes(c.id)) : concepts;
  if (!list.length) {
    console.error('No matching concept ids. Available:', concepts.map((c) => c.id).join(', '));
    process.exit(1);
  }

  fs.mkdirSync(OUT, { recursive: true });
  const rows = [['id', 'grade', 'concept', 'status', 'attempts', 'warnings', 'seconds', 'input_tokens', 'output_tokens', 'panels', 'quiz_questions']];
  const sheet = [['id', 'grade', 'concept', 'grammar_accuracy_1to5', 'urdu_quality_1to5', 'age_appropriateness_1to5', 'picture_text_match_1to5', 'quiz_quality_1to5', 'comments']];

  for (const c of list) {
    process.stdout.write(`${c.id} (grade ${c.grade}) ... `);
    try {
      const r = await generateComic({ concept: c.ur, grade: c.grade, theme: '', conceptId: c.id }, { client });
      if (r.rejected) {
        console.log('rejected by model');
        rows.push([c.id, c.grade, c.ur, 'rejected', '', '', '', '', '', '', '']);
        continue;
      }
      fs.writeFileSync(path.join(OUT, `${c.id}.json`), JSON.stringify({ comic: r.comic, meta: r.meta }, null, 2));
      const m = r.meta;
      rows.push([c.id, c.grade, c.ur, 'ok', m.attempts, m.warnings.length, (m.ms / 1000).toFixed(1), m.usage.input_tokens, m.usage.output_tokens, r.comic.panels.length, r.comic.quiz.length]);
      sheet.push([c.id, c.grade, c.ur, '', '', '', '', '', '']);
      console.log(`ok (${m.attempts} attempt${m.attempts > 1 ? 's' : ''}, ${(m.ms / 1000).toFixed(1)} s)`);
    } catch (err) {
      console.log('FAILED:', err.message);
      rows.push([c.id, c.grade, c.ur, 'failed', '', '', '', '', '', '', '']);
    }
  }

  fs.writeFileSync(path.join(OUT, 'results.csv'), '﻿' + rows.map((r) => r.map(csv).join(',')).join('\n'));
  fs.writeFileSync(path.join(OUT, 'rating-sheet.csv'), '﻿' + sheet.map((r) => r.map(csv).join(',')).join('\n'));
  const ok = rows.filter((r) => r[3] === 'ok').length;
  console.log(`\nDone: ${ok}/${list.length} comics generated. Files are in evaluation-output/`);
}

main().catch((e) => { console.error(e); process.exit(1); });
