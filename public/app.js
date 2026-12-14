(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const form = $('make');
  const conceptInput = $('concept');
  const themeInput = $('theme');
  const goBtn = $('go');
  const statusEl = $('status');
  const resultEl = $('result');
  const chipsEl = $('chips');
  const examplesEl = $('examples');

  const state = { concepts: [], samples: [], conceptId: '', busy: false, speaking: null };

  const toUrduDigits = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const GRADE_UR = { 3: 'تیسری', 4: 'چوتھی', 5: 'پانچویں' };

  /** Noor, the app's guide, drawn in a given mood (locally generated SVG, never model text). */
  function noorFig(mood, size) {
    return el('span', { class: 'noor ' + (size || 'noor-md'), 'aria-hidden': 'true', html: ComicArt.renderCharacter('noor', mood, 'نور') });
  }

  /* ---------- tiny DOM helpers (all model text goes through textContent) ---------- */
  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v; // only ever used with locally generated SVG
      else if (k === 'style') node.setAttribute('style', v);
      else node.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c != null) node.append(c);
    return node;
  }

  /** "[[word]]" -> <mark>word</mark>, everything else stays plain text. */
  function marked(text, into) {
    String(text).split(/(\[\[[^\]]+\]\])/).forEach((part) => {
      const m = part.match(/^\[\[([^\]]+)\]\]$/);
      if (m) into.append(el('mark', { text: m[1] }));
      else if (part) into.append(document.createTextNode(part));
    });
    return into;
  }
  const plain = (text) => String(text).replace(/\[\[|\]\]/g, '');

  /* ---------- read aloud (browser speech, only if an Urdu voice exists) ---------- */
  const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
  let urduVoice = null;
  function findVoice() {
    if (!synth) return;
    urduVoice = synth.getVoices().find((v) => /^ur/i.test(v.lang)) || null;
    document.querySelectorAll('.speak').forEach((b) => {
      b.disabled = !urduVoice;
      b.title = urduVoice ? 'سنیں' : 'اس ڈیوائس پر اردو آواز موجود نہیں';
    });
  }
  if (synth) {
    synth.addEventListener && synth.addEventListener('voiceschanged', findVoice);
    findVoice();
  }

  function speak(text, btn) {
    if (!synth || !urduVoice) return;
    const wasMine = state.speaking === btn;
    synth.cancel();
    document.querySelectorAll('.speak[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    state.speaking = null;
    if (wasMine) return;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = urduVoice;
    u.lang = urduVoice.lang;
    u.rate = 0.85;
    u.onend = u.onerror = () => {
      btn.setAttribute('aria-pressed', 'false');
      if (state.speaking === btn) state.speaking = null;
    };
    state.speaking = btn;
    btn.setAttribute('aria-pressed', 'true');
    synth.speak(u);
  }

  const SPEAKER_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';

  function speakButton(getText, label) {
    const b = el('button', { class: 'speak', type: 'button', 'aria-label': label, 'aria-pressed': 'false', html: SPEAKER_SVG });
    b.disabled = !urduVoice;
    b.title = urduVoice ? 'سنیں' : 'اس ڈیوائس پر اردو آواز موجود نہیں';
    b.addEventListener('click', () => speak(getText(), b));
    return b;
  }

  /* ---------- comic rendering ---------- */
  function bubblePosition(x) {
    if (x >= 250) return 'at-right';
    if (x <= 150) return 'at-left';
    return 'at-center';
  }

  function renderPanel(panel, index, comic) {
    const byId = Object.fromEntries(comic.characters.map((c) => [c.id, c]));
    const xs = ComicArt.slotXs(panel.cast.length);
    const xOf = (id) => {
      const i = panel.cast.findIndex((c) => c.id === id);
      return i === -1 ? 200 : xs[i];
    };

    const label = (panel.dialogue.map((d) => plain(d.text)).join(' ') || plain(panel.caption));
    const art = el('div', { class: 'art', html: ComicArt.renderPanelSVG(panel, comic.characters, { label }) });

    if (panel.dialogue.length) {
      const bubbles = el('div', { class: 'bubbles' });
      panel.dialogue.forEach((d) => {
        const who = byId[d.speaker];
        const b = el('div', { class: 'bubble ' + bubblePosition(xOf(d.speaker)) });
        if (who) b.append(el('span', { class: 'who', text: who.name, style: `--c:${VOCAB.colors[who.color] || '#2b5fd9'}` }));
        marked(d.text, b);
        bubbles.append(b);
      });
      art.append(bubbles);
    }

    const spoken = () =>
      panel.dialogue.map((d) => plain(d.text)).join(' ') + (panel.caption ? ' ' + plain(panel.caption) : '');
    const foot = el('div', { class: 'panel-foot' }, [
      el('span', { class: 'num', text: toUrduDigits(index + 1), 'aria-hidden': 'true' }),
      marked(panel.caption || '', el('span', { class: 'cap' })),
      speakButton(spoken, `پینل ${toUrduDigits(index + 1)} سنیں`),
    ]);
    return el('figure', { class: 'panel' }, [art, foot]);
  }

  function renderQuiz(quiz) {
    const section = el('section', { class: 'quiz', 'aria-labelledby': 'quiz-h' }, [
      el('h3', { id: 'quiz-h', html: 'آزمائش <small lang="en" dir="ltr">Quick quiz</small>' }),
    ]);
    let answered = 0;
    let correct = 0;
    const score = el('div', { class: 'score', hidden: '' });

    quiz.forEach((q, qi) => {
      const fb = el('p', { class: 'fb', 'aria-live': 'polite' });
      const coach = noorFig('neutral', 'noor-sm');
      const opts = el('div', { class: 'opts' });
      const buttons = q.options.map((text, oi) => {
        const tick = el('span', { class: 'tick', 'aria-hidden': 'true', text: toUrduDigits(oi + 1) });
        const btn = el('button', { type: 'button', class: 'opt-btn' }, [tick, marked(text, el('span'))]);
        btn.addEventListener('click', () => {
          buttons.forEach((b, i) => {
            b.disabled = true;
            if (i === q.answer_index) { b.classList.add('right'); b.children[0].textContent = '✓'; }
          });
          const ok = oi === q.answer_index;
          coach.replaceWith((() => { const n = noorFig(ok ? 'happy' : 'thinking', 'noor-sm'); n.classList.add('coach'); return n; })());
          if (!ok) { btn.classList.add('wrong'); tick.textContent = '✗'; }
          fb.textContent = '';
          fb.append(el('strong', { class: ok ? 'ok' : 'no', text: ok ? 'شاباش! بالکل صحیح۔ ' : 'کوئی بات نہیں، پھر دیکھتے ہیں۔ ' }));
          marked(q.explanation || '', fb);
          answered += 1;
          if (ok) correct += 1;
          if (answered === quiz.length) {
            score.hidden = false;
            score.textContent = '';
            score.append(noorFig(correct * 3 >= quiz.length * 2 ? 'happy' : 'thinking', 'noor-sm'));
            score.append(el('span', { text: `نور کہتی ہے: آپ کے ${toUrduDigits(quiz.length)} میں سے ${toUrduDigits(correct)} جواب صحیح ہیں۔` }));
            const again = el('button', { type: 'button', class: 'tool', text: 'دوبارہ کوشش کریں' });
            again.addEventListener('click', () => {
              const fresh = renderQuiz(quiz);
              section.replaceWith(fresh);
              fresh.querySelector('.opt-btn').focus();
            });
            score.append(again);
          }
        });
        return btn;
      });
      opts.append(...buttons);
      coach.classList.add('coach');
      section.append(el('div', { class: 'q' }, [
        coach,
        el('div', { class: 'q-main' }, [marked(q.question, el('p', { class: 'q-text' })), opts, fb]),
      ]));
    });
    section.append(score);
    return section;
  }

  function renderComic(data, { source }) {
    const { comic, meta } = data;
    resultEl.hidden = false;
    resultEl.replaceChildren();

    const title = el('h2', { tabindex: '-1', text: comic.title });
    const tags = el('div', { class: 'tags' }, [
      el('span', { class: 'tag', text: comic.concept }),
      comic.concept_en ? el('span', { class: 'tag', lang: 'en', dir: 'ltr', text: comic.concept_en }) : null,
      el('span', { class: 'tag', text: `جماعت: ${GRADE_UR[comic.grade] || toUrduDigits(comic.grade)}` }),
    ]);
    const defText = el('p', { class: 'definition' }, [el('strong', { class: 'says', text: 'نور کہتی ہے: ' })]);
    marked(comic.explanation, defText);
    const definition = el('div', { class: 'guide-row' }, [noorFig('happy', 'noor-md'), defText]);

    const strip = el('div', { class: 'strip' });
    comic.panels.forEach((p, i) => strip.append(renderPanel(p, i, comic)));

    const readAll = speakButton(
      () => [comic.title, comic.explanation, ...comic.panels.map((p) => p.dialogue.map((d) => d.text).join(' ') + ' ' + p.caption)].map(plain).join('۔ '),
      'پوری کہانی سنیں',
    );
    readAll.classList.remove('speak');
    readAll.classList.add('tool', 'speak');
    readAll.append(' ');
    const toolbar = el('div', { class: 'toolbar' }, [
      (() => {
        const b = el('button', { type: 'button', class: 'tool', text: 'پرنٹ کریں' });
        b.addEventListener('click', () => window.print());
        return b;
      })(),
    ]);

    const recap = el('section', { class: 'recap', 'aria-labelledby': 'recap-h' }, [
      el('h3', { id: 'recap-h', text: 'یاد رکھیں' }),
      el('ul', {}, comic.key_points.map((k) => marked(k, el('li')))),
    ]);

    resultEl.append(title, tags, definition, strip, toolbar, recap);
    if (comic.quiz && comic.quiz.length) resultEl.append(renderQuiz(comic.quiz));
    resultEl.append(renderDetails(data, source));

    title.focus({ preventScroll: true });
    resultEl.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  function renderDetails(data, source) {
    const { meta, comic } = data;
    const d = el('details', { class: 'how', lang: 'en', dir: 'ltr' }, [el('summary', { text: 'How was this made?' })]);
    if (source === 'sample') {
      d.append(el('p', { text: 'This is a built-in example, saved as JSON from an earlier AI generation, so it works without an API key. Rendering is identical to a freshly generated comic.' }));
    } else if (meta) {
      const dl = el('dl');
      const row = (k, v) => dl.append(el('dt', { text: k }), el('dd', { text: v }));
      row('Model', meta.model);
      row('Attempts', `${meta.attempts} (validator feedback is sent back to the model if an attempt fails)`);
      row('Time', `${(meta.ms / 1000).toFixed(1)} s`);
      row('Tokens', `${meta.usage.input_tokens} in, ${meta.usage.output_tokens} out`);
      row('Warnings fixed by the validator', meta.warnings.length ? meta.warnings.join('; ') : 'none');
      d.append(dl);
    }
    d.append(el('p', { text: 'The AI returned only this structured data. The app draws every picture from a fixed art library.' }));
    const pre = el('pre', { text: JSON.stringify(comic, null, 2) });
    d.append(pre);
    return d;
  }

  /* ---------- notices ---------- */
  function showNotice(urdu, english, isError) {
    resultEl.hidden = false;
    resultEl.replaceChildren(
      el('div', { class: 'notice' + (isError ? ' error' : ''), role: isError ? 'alert' : 'status' }, [
        noorFig(isError ? 'sad' : 'thinking', 'noor-sm'),
        el('div', { class: 'notice-text' }, [
          el('p', { text: urdu }),
          english ? el('p', { class: 'en-line', lang: 'en', dir: 'ltr', text: english }) : null,
        ]),
      ]),
    );
  }

  function showSkeleton() {
    resultEl.hidden = false;
    const strip = el('div', { class: 'strip skeleton', 'aria-hidden': 'true' });
    for (let i = 0; i < 4; i++) strip.append(el('figure', { class: 'panel' }, [el('div', { class: 'art' }), el('div', { class: 'panel-foot' })]));
    resultEl.replaceChildren(
      el('div', { class: 'loading-card' }, [
        el('img', { class: 'loading-logo', src: 'img/logo.webp', alt: '', width: '240', height: '242' }),
        el('div', { class: 'guide-row' }, [noorFig('thinking', 'noor-md'), el('p', { class: 'loading-line', text: 'نور کہانی اور تصویریں تیار کر رہی ہے… (تقریباً آدھا منٹ لگ سکتا ہے)' })]),
      ]),
      strip,
    );
    resultEl.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  /* ---------- generating ---------- */
  function currentGrade() {
    return Number(form.elements.grade.value);
  }

  function setBusy(on) {
    state.busy = on;
    goBtn.disabled = on;
    goBtn.textContent = on ? 'بن رہا ہے…' : 'کامک بناؤ';
  }

  async function generate(evt) {
    evt.preventDefault();
    if (state.busy) return;
    const concept = conceptInput.value.trim();
    if (concept.length < 2) { statusEl.textContent = 'پہلے کوئی موضوع لکھیں یا چنیں۔'; statusEl.className = 'status error'; conceptInput.focus(); return; }
    statusEl.textContent = '';
    statusEl.className = 'status';
    setBusy(true);
    showSkeleton();
    try {
      const resp = await fetch('/api/comic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concept, grade: currentGrade(), theme: themeInput.value.trim(), conceptId: state.conceptId }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msgs = {
          NO_API_KEY: ['سرور پر API کلید نہیں لگی۔ نیچے دی گئی بنی بنائی مثالیں دیکھیں۔', data.message],
          RATE_LIMITED: ['بہت زیادہ کامک مانگے گئے۔ چند منٹ بعد دوبارہ کوشش کریں۔', data.message],
        };
        const [ur, en] = msgs[data.error] || ['کامک نہیں بن سکا۔ دوبارہ کوشش کریں۔', data.message];
        showNotice(ur, en, true);
        return;
      }
      if (data.rejected) {
        showNotice(data.reason_ur, data.reason_en, false);
        return;
      }
      renderComic(data, { source: 'ai' });
    } catch (_err) {
      showNotice('سرور سے رابطہ نہیں ہو سکا۔ انٹرنیٹ دیکھیں اور دوبارہ کوشش کریں۔', 'Could not reach the server. Check your connection and try again.', true);
    } finally {
      setBusy(false);
    }
  }

  /* ---------- chips ---------- */
  function renderConceptChips() {
    const grade = currentGrade();
    chipsEl.replaceChildren();
    state.concepts.filter((c) => c.grade === grade).forEach((c) => {
      const b = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.conceptId === c.id) }, [c.ur]);
      b.addEventListener('click', () => {
        state.conceptId = c.id;
        conceptInput.value = c.ur;
        renderConceptChips();
      });
      chipsEl.append(b);
    });
  }

  async function loadExamples() {
    try {
      const r = await fetch('samples/index.json');
      state.samples = await r.json();
    } catch (_e) { state.samples = []; }
    examplesEl.replaceChildren();
    for (const s of state.samples) {
      const b = el('button', { type: 'button', class: 'chip' }, [s.label]);
      b.addEventListener('click', async () => {
        try {
          const r = await fetch('samples/' + s.file);
          renderComic(await r.json(), { source: 'sample' });
        } catch (_e) {
          showNotice('مثال کھل نہیں سکی۔', 'Could not load the example.', true);
        }
      });
      examplesEl.append(b);
    }
  }

  /** Use the picture library when it is there; otherwise the code-drawn art is used. */
  async function loadArt() {
    try {
      const r = await fetch('art/manifest.json');
      if (r.ok) ComicArt.useImages(await r.json(), 'art/');
    } catch (_e) { /* keep the drawn art */ }
  }

  async function init() {
    await loadArt();
    const hello = $('hello');
    if (hello) hello.prepend(noorFig('happy', 'noor-lg'));
    form.addEventListener('submit', generate);
    form.elements.grade.forEach
      ? form.elements.grade.forEach((r) => r.addEventListener('change', renderConceptChips))
      : null;
    conceptInput.addEventListener('input', () => {
      const match = state.concepts.find((c) => c.ur === conceptInput.value.trim());
      const id = match ? match.id : '';
      if (id !== state.conceptId) { state.conceptId = id; renderConceptChips(); }
    });
    try {
      state.concepts = await (await fetch('/api/concepts')).json();
    } catch (_e) { state.concepts = []; }
    renderConceptChips();
    loadExamples();
    try {
      const h = await (await fetch('/api/health')).json();
      if (!h.hasApiKey) {
        statusEl.textContent = 'سرور پر API کلید نہیں ہے؛ صرف بنی بنائی مثالیں کھل سکتی ہیں۔';
      }
    } catch (_e) { /* ignore */ }
  }

  init();
})();
