'use strict';

/*
 * Validation + sanitising of everything the model returns, and of everything
 * the browser sends us. The model is treated as an untrusted data source:
 * whatever it says is coerced into the allowed vocabulary, length-limited,
 * stripped of markup and checked for Urdu script before the UI ever sees it.
 */

const VOCAB = require('../public/vocab.js');
const L = VOCAB.limits;

class ValidationError extends Error {
  constructor(problems) {
    super('Comic failed validation: ' + problems.join('; '));
    this.name = 'ValidationError';
    this.problems = problems;
  }
}

class RequestError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RequestError';
    this.status = 400;
  }
}

/* ---------- text helpers ---------- */

const CONTROL_RE = /[\u0000-\u001F\u007F‎‏‪-‮]/g;
const ARABIC_LETTER_RE = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g;
const LETTER_RE = /\p{L}/gu;

/** Keep well-formed [[target word]] markers, drop any stray brackets. */
function balanceMarkers(s) {
  const kept = [];
  s = s.replace(/\[\[([^[\]]{1,40}?)\]\]/g, (_m, inner) => {
    const word = inner.trim();
    if (!word) return '';
    kept.push(word);
    return `\u0001${kept.length - 1}\u0002`;
  });
  s = s.replace(/\[\[|\]\]|\[|\]/g, '');
  return s.replace(/\u0001(\d+)\u0002/g, (_m, i) => `[[${kept[Number(i)]}]]`);
}

function cleanText(value) {
  if (typeof value !== 'string') return '';
  const s = value
    .replace(CONTROL_RE, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return balanceMarkers(s);
}

function visibleLength(s) {
  return s.replace(/\[\[|\]\]/g, '').length;
}

/**
 * Clean `value` and enforce `max` visible characters. Up to 35% over is kept
 * (and reported as a warning); beyond that it is a hard problem so the model
 * gets a chance to rewrite it instead of us cutting a sentence in half.
 */
function fit(value, max, label, ctx, { required = false } = {}) {
  const s = cleanText(value);
  if (!s) {
    if (required) ctx.problems.push(`${label} is missing or empty`);
    return '';
  }
  const len = visibleLength(s);
  if (len > Math.ceil(max * 1.35)) {
    ctx.problems.push(`${label} is too long (${len} characters, limit ${max})`);
  } else if (len > max) {
    ctx.warnings.push(`${label} slightly over the ${max}-character limit (${len})`);
  }
  return s;
}

function arabicRatio(text) {
  const letters = text.match(LETTER_RE);
  if (!letters || letters.length === 0) return 0;
  const arabic = text.match(ARABIC_LETTER_RE);
  return (arabic ? arabic.length : 0) / letters.length;
}

function shuffleOptions(options, answerIndex, rng) {
  const correct = options[answerIndex];
  const arr = options.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return { options: arr, answer_index: arr.indexOf(correct) };
}

/* ---------- comic normaliser ---------- */

function normalizeComic(raw, { grade, rng = Math.random } = {}) {
  const ctx = { problems: [], warnings: [] };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError(['the tool input was not an object']);
  }

  const title = fit(raw.title, L.title, 'title', ctx, { required: true });
  const concept = fit(raw.concept, 40, 'concept', ctx, { required: true });
  const conceptEn = fit(raw.concept_en, 40, 'concept_en', ctx);
  const explanation = fit(raw.explanation, L.explanation, 'explanation', ctx, { required: true });

  /* characters */
  const characters = [];
  const seenIds = new Set();
  const usedColors = new Set();
  const rawChars = Array.isArray(raw.characters) ? raw.characters : [];
  for (const c of rawChars.slice(0, L.maxCharacters)) {
    if (!c || typeof c !== 'object') continue;
    const id = cleanText(String(c.id ?? '')).slice(0, 24);
    if (!id || seenIds.has(id)) {
      ctx.warnings.push(`character with missing/duplicate id "${id}" ignored`);
      continue;
    }
    // Noor is the app's recurring guide: the id "noor" always means the Noor art
    let kind = id === 'noor' ? 'noor' : c.kind;
    if (!VOCAB.kinds.includes(kind)) {
      ctx.warnings.push(`unknown character kind "${kind}" replaced with "boy"`);
      kind = 'boy';
    }
    let color = c.color;
    if (kind === 'noor') {
      color = 'yellow'; // her outfit is fixed; the model's choice is ignored
    } else {
      if (!VOCAB.colorNames.includes(color)) {
        color = VOCAB.colorNames.find((n) => !usedColors.has(n)) || VOCAB.colorNames[0];
        ctx.warnings.push(`unknown colour for ${id}, using ${color}`);
      }
      usedColors.add(color);
    }
    seenIds.add(id);
    const name = kind === 'noor' ? 'نور' : fit(c.name, L.name, `character name (${id})`, ctx) || id;
    characters.push({ id, name, kind, color });
  }
  if (characters.length === 0) ctx.problems.push('no valid characters were provided');
  if (characters.length && !characters.some((c) => c.kind === 'noor')) {
    ctx.warnings.push('Noor (the guide) is not in this comic');
  }
  const charIds = new Set(characters.map((c) => c.id));

  /* panels */
  let rawPanels = Array.isArray(raw.panels) ? raw.panels.filter((p) => p && typeof p === 'object') : [];
  if (rawPanels.length < L.minPanels) {
    ctx.problems.push(`only ${rawPanels.length} panels; between ${L.minPanels} and ${L.maxPanels} are required`);
  }
  if (rawPanels.length > L.maxPanels) {
    ctx.warnings.push(`extra panels dropped (${rawPanels.length} > ${L.maxPanels})`);
    rawPanels = rawPanels.slice(0, L.maxPanels);
  }

  const panels = rawPanels.map((p, i) => {
    const n = i + 1;
    let scene = p.scene;
    if (!VOCAB.scenes.includes(scene)) {
      ctx.warnings.push(`panel ${n}: unknown scene "${scene}" replaced with "classroom"`);
      scene = 'classroom';
    }

    // cast: accept {id, mood} objects or bare id strings
    const cast = [];
    const castIds = new Set();
    for (const entry of Array.isArray(p.cast) ? p.cast : []) {
      const id = typeof entry === 'string' ? entry : entry && entry.id;
      let mood = typeof entry === 'object' && entry ? entry.mood : 'neutral';
      if (!charIds.has(id)) {
        ctx.warnings.push(`panel ${n}: cast member "${id}" is not a defined character`);
        continue;
      }
      if (castIds.has(id)) continue;
      if (!VOCAB.moods.includes(mood)) mood = 'neutral';
      if (cast.length >= L.maxCastPerPanel) {
        ctx.warnings.push(`panel ${n}: more than ${L.maxCastPerPanel} characters, extras dropped`);
        continue;
      }
      castIds.add(id);
      cast.push({ id, mood });
    }

    // dialogue
    const dialogue = [];
    const rawDialogue = Array.isArray(p.dialogue) ? p.dialogue : [];
    for (const d of rawDialogue) {
      if (!d || typeof d !== 'object') continue;
      if (dialogue.length >= L.maxDialoguePerPanel) {
        ctx.warnings.push(`panel ${n}: more than ${L.maxDialoguePerPanel} speech bubbles, extras dropped`);
        break;
      }
      if (!charIds.has(d.speaker)) {
        ctx.warnings.push(`panel ${n}: dialogue from unknown speaker "${d.speaker}" dropped`);
        continue;
      }
      const text = fit(d.text, L.dialogue, `panel ${n} dialogue`, ctx);
      if (!text) continue;
      if (!castIds.has(d.speaker)) {
        if (cast.length >= L.maxCastPerPanel) {
          ctx.warnings.push(`panel ${n}: speaker "${d.speaker}" not in cast and no room, line dropped`);
          continue;
        }
        castIds.add(d.speaker);
        cast.push({ id: d.speaker, mood: 'neutral' });
      }
      dialogue.push({ speaker: d.speaker, text });
    }

    if (cast.length === 0 && characters.length > 0) {
      cast.push({ id: characters[0].id, mood: 'neutral' });
    }

    // props
    const props = [];
    for (const name of Array.isArray(p.props) ? p.props : []) {
      if (!VOCAB.props.includes(name)) {
        ctx.warnings.push(`panel ${n}: unknown prop "${name}" dropped`);
        continue;
      }
      if (props.includes(name)) continue;
      if (props.length >= L.maxPropsPerPanel) break;
      props.push(name);
    }

    const caption = fit(p.caption, L.caption, `panel ${n} caption`, ctx);
    if (dialogue.length === 0 && !caption) {
      ctx.problems.push(`panel ${n} has neither dialogue nor a caption`);
    }
    return { scene, cast, props, dialogue, caption };
  });

  /* key points */
  const keyPoints = [];
  for (const kp of Array.isArray(raw.key_points) ? raw.key_points : []) {
    const s = fit(kp, L.keyPoint, 'key point', ctx);
    if (s && keyPoints.length < L.maxKeyPoints) keyPoints.push(s);
  }
  if (keyPoints.length === 0) ctx.warnings.push('no key points were provided');

  /* quiz */
  const quiz = [];
  for (const [i, q] of (Array.isArray(raw.quiz) ? raw.quiz : []).entries()) {
    if (!q || typeof q !== 'object') continue;
    if (quiz.length >= L.maxQuiz) break;
    const question = fit(q.question, L.question, `quiz ${i + 1} question`, ctx);
    const seen = new Set();
    const options = [];
    for (const o of Array.isArray(q.options) ? q.options : []) {
      const text = fit(o, L.option, `quiz ${i + 1} option`, ctx);
      if (text && !seen.has(text)) {
        seen.add(text);
        options.push(text);
      }
    }
    const idx = q.answer_index;
    if (!question || options.length < 2 || options.length > 4 || !Number.isInteger(idx) || idx < 0 || idx >= (Array.isArray(q.options) ? q.options.length : 0)) {
      ctx.warnings.push(`quiz question ${i + 1} dropped (malformed)`);
      continue;
    }
    // the correct answer text, looked up in the original (un-deduplicated) list
    const correctText = cleanText(q.options[idx]);
    const correctIdx = options.indexOf(correctText);
    if (correctIdx === -1) {
      ctx.warnings.push(`quiz question ${i + 1} dropped (answer not among options)`);
      continue;
    }
    const shuffled = shuffleOptions(options, correctIdx, rng);
    quiz.push({
      question,
      options: shuffled.options,
      answer_index: shuffled.answer_index,
      explanation: fit(q.explanation, L.quizExplanation, `quiz ${i + 1} explanation`, ctx),
    });
  }
  if (quiz.length === 0) ctx.problems.push('no valid quiz questions');

  /* language check: the learner-facing text must really be Urdu */
  const learnerText = [
    ...panels.flatMap((p) => [...p.dialogue.map((d) => d.text), p.caption]),
    explanation,
  ].join(' ');
  if (learnerText && arabicRatio(learnerText) < 0.6) {
    ctx.problems.push('the comic text is not written in Urdu script');
  }

  if (ctx.problems.length) throw new ValidationError(ctx.problems);

  return {
    comic: {
      title,
      concept,
      concept_en: conceptEn,
      grade,
      explanation,
      characters,
      panels,
      key_points: keyPoints,
      quiz,
    },
    warnings: ctx.warnings,
  };
}

/* ---------- request parsing ---------- */

function cleanPlain(value, max) {
  if (typeof value !== 'string') return '';
  return value
    .replace(CONTROL_RE, ' ')
    .replace(/[<>[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function parseRequest(body) {
  if (!body || typeof body !== 'object') throw new RequestError('Request body must be JSON.');
  const concept = cleanPlain(body.concept, 60);
  if (concept.length < 2) throw new RequestError('Please enter a grammar concept (at least 2 characters).');
  const grade = Number(body.grade);
  if (![3, 4, 5].includes(grade)) throw new RequestError('Grade must be 3, 4 or 5.');
  return {
    concept,
    grade,
    theme: cleanPlain(body.theme, 40),
    conceptId: cleanPlain(typeof body.conceptId === 'string' ? body.conceptId : '', 40),
  };
}

module.exports = {
  ValidationError,
  RequestError,
  normalizeComic,
  parseRequest,
  cleanText,
  balanceMarkers,
  arabicRatio,
};
