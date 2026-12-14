'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { normalizeComic, parseRequest, ValidationError, RequestError, cleanText, arabicRatio } = require('../server/comic');
const VOCAB = require('../public/vocab.js');
const ComicArt = require('../public/scenes.js');

const SRC = path.join(__dirname, '..', 'samples-src');
const loadRaw = (name) => JSON.parse(fs.readFileSync(path.join(SRC, name), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const noShuffle = () => 0.999;

test('all built-in sample comics pass the validator without warnings', () => {
  for (const f of fs.readdirSync(SRC).filter((n) => n.endsWith('.json'))) {
    const { comic, warnings } = normalizeComic(loadRaw(f), { grade: 3, rng: noShuffle });
    assert.deepEqual(warnings, [], `${f} produced warnings`);
    assert.ok(comic.panels.length >= 4 && comic.panels.length <= 6);
  }
});

test('every panel of every sample renders to SVG for every scene, prop and mood', () => {
  const chars = VOCAB.kinds.map((kind, i) => ({ id: kind, kind, color: VOCAB.colorNames[i], name: kind }));
  for (const scene of VOCAB.scenes) {
    const svg = ComicArt.renderPanelSVG(
      { scene, cast: chars.slice(0, 3).map((c, i) => ({ id: c.id, mood: VOCAB.moods[i] })), props: VOCAB.props.slice(0, 3) },
      chars,
    );
    assert.match(svg, /^<svg[\s\S]*<\/svg>$/);
  }
  for (const prop of VOCAB.props) {
    assert.ok(ComicArt.drawProp(prop).startsWith('<svg'), `no art for prop ${prop}`);
  }
  for (const mood of VOCAB.moods) {
    for (const kind of VOCAB.kinds) {
      const svg = ComicArt.renderPanelSVG({ scene: 'park', cast: [{ id: 'x', mood }], props: [] }, [{ id: 'x', kind, color: 'red', name: 'x' }]);
      assert.ok(svg.length > 500);
    }
  }
});

test('art library covers exactly the vocabulary the model may use', () => {
  assert.deepEqual(ComicArt.SCENE_NAMES.slice().sort(), VOCAB.scenes.slice().sort());
  assert.deepEqual(ComicArt.PROP_NAMES.slice().sort(), VOCAB.props.slice().sort());
});

test('unknown scene, colour, kind, mood and prop values are coerced to safe defaults', () => {
  const raw = loadRaw('ism.json');
  raw.characters[0].kind = 'dragon';
  raw.characters[0].color = 'ultraviolet';
  raw.panels[0].scene = 'moon_base';
  raw.panels[0].cast[0].mood = 'furious';
  raw.panels[0].props = ['book', 'rocket'];
  const { comic, warnings } = normalizeComic(raw, { grade: 3, rng: noShuffle });
  assert.equal(comic.characters[0].kind, 'boy');
  assert.ok(VOCAB.colorNames.includes(comic.characters[0].color));
  assert.equal(comic.panels[0].scene, 'classroom');
  assert.equal(comic.panels[0].cast[0].mood, 'neutral');
  assert.deepEqual(comic.panels[0].props, ['book']);
  assert.ok(warnings.length >= 4);
});

test('speakers missing from a panel cast are added when there is room, otherwise dropped', () => {
  const raw = loadRaw('ism.json');
  raw.panels[3].cast = [{ id: 'noor', mood: 'happy' }];
  raw.panels[3].dialogue.push({ speaker: 'sana', text: 'جی ٹیچر!' });
  let { comic } = normalizeComic(raw, { grade: 3, rng: noShuffle });
  assert.ok(comic.panels[3].cast.some((c) => c.id === 'sana'));

  raw.panels[3].dialogue.push({ speaker: 'nobody', text: 'میں کون ہوں؟' });
  ({ comic } = normalizeComic(raw, { grade: 3, rng: noShuffle }));
  assert.ok(comic.panels[3].dialogue.every((d) => d.speaker !== 'nobody'));
});

test('markup and control characters in text are removed; target markers are balanced', () => {
  assert.equal(cleanText('<script>x</script> علی'), 'scriptx/script علی');
  assert.equal(cleanText('[[کتاب]] اور [[ادھوری'), '[[کتاب]] اور ادھوری');
  assert.equal(cleanText('a\u0000b‮c'), 'a b c');
  assert.equal(cleanText(42), '');
});

test('text that is not Urdu script is rejected', () => {
  const raw = loadRaw('ism.json');
  raw.panels.forEach((p) => {
    p.dialogue.forEach((d) => { d.text = 'This is English text'; });
    p.caption = 'English caption';
  });
  raw.explanation = 'An English explanation.';
  assert.throws(() => normalizeComic(raw, { grade: 3 }), (e) => e instanceof ValidationError && /Urdu script/.test(e.message));
  assert.ok(arabicRatio('اسم') > 0.99);
  assert.equal(arabicRatio('abc'), 0);
});

test('too few panels, no quiz or hugely over-long text are hard errors with readable messages', () => {
  let raw = loadRaw('ism.json');
  raw.panels = raw.panels.slice(0, 2);
  assert.throws(() => normalizeComic(raw, { grade: 3 }), /only 2 panels/);

  raw = loadRaw('ism.json');
  raw.quiz = [];
  assert.throws(() => normalizeComic(raw, { grade: 3 }), /no valid quiz/);

  raw = loadRaw('ism.json');
  raw.panels[0].dialogue[0].text = 'ا'.repeat(400);
  assert.throws(() => normalizeComic(raw, { grade: 3 }), /too long/);

  assert.throws(() => normalizeComic(null), ValidationError);
  assert.throws(() => normalizeComic([]), ValidationError);
});

test('slightly long text only warns; extra panels are trimmed', () => {
  const raw = loadRaw('ism.json');
  raw.panels[1].dialogue[0].text = 'ا'.repeat(100); // limit 90
  raw.panels.push(clone(raw.panels[1]), clone(raw.panels[1]));
  const { comic, warnings } = normalizeComic(raw, { grade: 3, rng: noShuffle });
  assert.equal(comic.panels.length, VOCAB.limits.maxPanels);
  assert.ok(warnings.some((w) => /over the 90-character limit/.test(w)));
  assert.ok(warnings.some((w) => /extra panels dropped/.test(w)));
});

test('quiz: the correct answer follows the option when options are shuffled', () => {
  const raw = loadRaw('ism.json');
  for (let seed = 0; seed < 25; seed++) {
    let s = seed + 1;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const { comic } = normalizeComic(raw, { grade: 3, rng });
    comic.quiz.forEach((q, i) => {
      const originalCorrect = raw.quiz[i].options[raw.quiz[i].answer_index];
      assert.equal(q.options[q.answer_index], originalCorrect);
    });
  }
});

test('malformed quiz questions are dropped, not served', () => {
  const raw = loadRaw('ism.json');
  raw.quiz.push({ question: 'سوال؟', options: ['الف', 'ب', 'ج'], answer_index: 7, explanation: 'x' });
  raw.quiz.push({ question: 'سوال؟', options: ['الف', 'الف', 'الف'], answer_index: 0, explanation: 'x' });
  const { comic, warnings } = normalizeComic(raw, { grade: 3, rng: noShuffle });
  assert.equal(comic.quiz.length, 3);
  assert.ok(warnings.filter((w) => /dropped/.test(w)).length >= 2);
});

test('parseRequest validates grade and concept and strips unsafe characters', () => {
  const ok = parseRequest({ concept: '  اسم <b>  ', grade: '4', theme: 'عید', conceptId: 'ism' });
  assert.deepEqual(ok, { concept: 'اسم b', grade: 4, theme: 'عید', conceptId: 'ism' });
  assert.throws(() => parseRequest({ concept: 'اسم', grade: 7 }), RequestError);
  assert.throws(() => parseRequest({ concept: 'ا', grade: 3 }), RequestError);
  assert.throws(() => parseRequest(null), RequestError);
  assert.equal(parseRequest({ concept: 'x'.repeat(500), grade: 3 }).concept.length, 60);
});

test('Noor, the guide: the id "noor" always means the Noor art, with a fixed name and outfit', () => {
  const raw = loadRaw('ism.json');
  const noor = raw.characters.find((c) => c.id === 'noor');
  noor.kind = 'boy';
  noor.color = 'purple';
  noor.name = 'someone else';
  const { comic } = normalizeComic(raw, { grade: 3, rng: noShuffle });
  const c = comic.characters.find((x) => x.id === 'noor');
  assert.equal(c.kind, 'noor');
  assert.equal(c.name, 'نور');
  assert.equal(c.color, 'yellow');
});

test('a comic without Noor still works but is flagged with a warning', () => {
  const raw = loadRaw('ism.json');
  raw.characters = raw.characters.filter((c) => c.id !== 'noor');
  raw.panels.forEach((p) => {
    p.cast = p.cast.filter((m) => m.id !== 'noor');
    p.dialogue = p.dialogue.filter((d) => d.speaker !== 'noor');
  });
  raw.panels.forEach((p) => { if (p.cast.length === 0) p.cast = [{ id: 'ali', mood: 'happy' }]; if (!p.dialogue.length) p.caption = p.caption || 'ایک منظر۔'; });
  const { warnings } = normalizeComic(raw, { grade: 3, rng: noShuffle });
  assert.ok(warnings.some((w) => /Noor \(the guide\) is not in this comic/.test(w)));
});

test('Noor can be drawn in every mood, alone and inside a panel', () => {
  for (const mood of VOCAB.moods) {
    const svg = ComicArt.renderCharacter('noor', mood, 'نور');
    assert.match(svg, /^<svg[\s\S]*<\/svg>$/);
    assert.ok(svg.includes('#f5b82e'), 'yellow kameez');
  }
  assert.ok(VOCAB.kinds.includes('noor'));
});

test('every built-in sample comic features Noor', () => {
  for (const f of fs.readdirSync(SRC).filter((n) => n.endsWith('.json'))) {
    const { comic } = normalizeComic(loadRaw(f), { grade: 3, rng: noShuffle });
    assert.ok(comic.characters.some((c) => c.kind === 'noor'), f);
    assert.ok(comic.panels.some((p) => p.dialogue.some((d) => d.speaker === 'noor')), f);
  }
});

test('the system prompt tells the model that Noor is in every comic', () => {
  const { SYSTEM_PROMPT } = require('../server/generate');
  assert.match(SYSTEM_PROMPT, /Noor ki Duniya/);
  assert.match(SYSTEM_PROMPT, /`id` = `noor`/);
});

// ---- picture library mode ----
test('with the picture library loaded, panels use pictures and fall back to drawn art for missing ones', () => {
  const Art = require('../public/scenes.js');
  const manifest = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../public/art/manifest.json'), 'utf8'));
  Art.useImages(manifest, 'art/');
  try {
    const panel = { scene: 'park', cast: [{ id: 'a', mood: 'happy' }, { id: 'n', mood: 'neutral' }], props: ['ball', 'tree'] };
    const chars = [{ id: 'a', kind: 'boy', color: 'blue' }, { id: 'n', kind: 'noor', color: 'yellow' }];
    const svg = Art.renderPanelSVG(panel, chars);
    assert.match(svg, /art\/scenes\/park\.webp/);
    assert.match(svg, /art\/chars\/boy-happy\.webp/);
    assert.match(svg, /art\/chars\/noor-neutral\.webp/);
    assert.match(svg, /art\/props\/ball\.webp/);
    // a picture the library lacks is drawn in code instead
    Art.useImages({ ...manifest, props: { ...manifest.props, ball: undefined } }, 'art/');
    delete manifest.props.ball;
    Art.useImages(manifest, 'art/');
    const svg2 = Art.renderPanelSVG(panel, chars);
    assert.doesNotMatch(svg2, /props\/ball\.webp/);
    assert.match(svg2, /<g transform/);
  } finally {
    Art.useImages(null);
  }
});

test('every scene, character mood and prop in the vocabulary has a picture file', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const V = require('../public/vocab.js');
  const art = path.join(__dirname, '../public/art');
  for (const s of V.scenes) assert.ok(fs.existsSync(path.join(art, 'scenes', s + '.webp')), 'scene ' + s);
  for (const k of V.kinds) for (const m of V.moods) assert.ok(fs.existsSync(path.join(art, 'chars', `${k}-${m}.webp`)), `${k}-${m}`);
  for (const p of V.props) assert.ok(fs.existsSync(path.join(art, 'props', p + '.webp')), 'prop ' + p);
});
