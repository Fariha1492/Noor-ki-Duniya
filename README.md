<p align="center"><img src="public/img/logo.webp" width="230" alt="Noor ki Duniya logo: a smiling sun above the project name, with an open book and a pencil"></p>

# نور کی دنیا · Noor ki Duniya

An AI tool that turns primary-level **Urdu grammar concepts into short comic strips** with a recap and a quiz, for pupils in **grades 3, 4 and 5**. **Noor (نور)**, a friendly guide character, walks the pupils through every lesson.

Built for the *Generative AI for Education* course. The educational need: grammar rules are abstract, and many children meet them only as definitions to memorise. A comic shows the same rule as a picture *and* as words at the same moment.

> **Team:** Fariha Ali (539775) and Faizeh Javed (537550)
> **Course / instructor:** Generative AI for Education, Dr Sohail Iqbal
> **Demo video:** [Watch on YouTube](https://www.youtube.com/watch?v=meStBg9aDDw) · **Slides:** [View the slides](https://drive.google.com/file/d/1DIBJA0G10KwGVkqLgsoTaermnnnnOQx2/view?usp=sharing)

---

## Contents

1. [The educational idea](#the-educational-idea)
2. [What the app does](#what-the-app-does)
3. [Screenshots](#screenshots)
4. [How it works](#how-it-works)
5. [Run it](#run-it)
6. [Project structure](#project-structure)
7. [Responsible-AI design choices](#responsible-ai-design-choices)
8. [Testing](#testing)
9. [Evaluation](#evaluation)
10. [Limitations and future work](#limitations-and-future-work)
11. [Credits](#credits)

## The educational idea

**Dual coding** (Paivio) says people store information in two linked systems, one verbal and one visual, and that a concept encoded in both is easier to recall. **Multimedia learning** research (Mayer) adds that words *with* well-matched pictures teach better than words alone, as long as the picture carries the meaning instead of decorating the page.

The app applies that directly:

| Principle | How the app does it |
|---|---|
| Same idea as words **and** picture | Every highlighted grammar word in a speech bubble has a matching prop in the panel (say *درخت*, see a tree). |
| One idea per panel | The AI is told to teach one point per panel, going from concrete example to the rule. |
| Signalling | Target words are highlighted in colour inside the bubbles. |
| Emotion helps memory | Characters show moods (happy, surprised, thinking, sad) that fit the story. |
| Audio channel | A 🔊 button reads each panel aloud using the browser's Urdu voice, if the device has one. |
| Retrieval practice | A three-question quiz with instant, explained feedback follows every comic. |
| Age fit | The prompt sets sentence length and vocabulary separately for grades 3, 4 and 5. |

## What the app does

- Pick a grade, then pick one of **20 built-in concepts** (noun, verb, adjective, singular/plural, gender, antonyms, synonyms, pronouns, tenses, prepositions, conjunctions, subject/object, idioms, proverbs and more) **or type any topic**.
- Optionally add a story setting (cricket match, bazaar, Eid …).
- **Noor is in every comic** as the guide: she opens the story, asks the questions that make the other children notice the rule, states it in simple words and closes with encouragement. She also welcomes pupils on the home screen, keeps them company while a comic is being made, explains the definition ("نور کہتی ہے") and reacts to quiz answers. A constant, familiar character is meant to make younger pupils feel safe and keep them engaged.
- Claude writes a 4–6 panel comic script in Urdu, a one-line definition, "remember this" points and a 3-question quiz.
- The app draws the panels, lays them out right-to-left, and shows the quiz.
- Off-topic or unsuitable requests are politely refused by the model (e.g. "write me a Python script").
- Three **built-in example comics** (one grade 3 noun lesson, one grade 3 antonyms lesson, one grade 4 pronouns lesson) work without an API key.
- Works on phones; panels can be printed for the classroom.

## Screenshots

| Choose a grade and a concept | A generated comic (grade 4, pronouns) |
|---|---|
| ![Home screen](docs/images/01-home.png) | ![Comic strip](docs/images/02-comic.png) |

![Quiz with instant feedback](docs/images/03-quiz.png)

## How it works

```
 Browser                              Node/Express server                      Claude API
 ───────                              ──────────────────                      ──────────
 grade + concept ──POST /api/comic──▶ validate request (parseRequest)
                                      build prompt (prompts/system.md
                                      + teacher's note for known concepts) ──▶ messages.create
                                                                               tool_choice: auto
                                                                               tools: create_comic,
                                                                                      reject_request
                                      ◀──────────── structured JSON (tool call) ◀──
                                      normalizeComic(): enforce vocabulary,
                                      lengths, Urdu script, quiz validity
                                        ├─ problems? send them back to Claude
                                        │   as a tool error, retry once
                                        └─ ok
 ◀─────────── validated comic JSON ───
 scenes.js builds each panel from the pictures in public/art, speech bubbles
 are HTML text, quiz + read-aloud in app.js
```

**Key design decision: the AI writes the story, the code draws the pictures.**
Claude never produces image data or markup. It picks scene, character, mood and prop *names* from a fixed list (`public/vocab.js`), and `public/scenes.js` assembles them from the pictures in `public/art/` (backgrounds, characters, objects). Reasons:

- **Consistency**: the same characters look the same in every panel.
- **Safety**: nothing the model writes is ever rendered as HTML; all text is inserted as text.
- **Cost and speed**: one API call per comic, not one per panel.
- **Dual coding by construction**: a prop can only be one of 22 everyday objects, so the prompt tells the model to choose props that *are* the words being taught.
- **Honest trade-off**: art is simple and limited to the library. A future version could add an image-generation model (see [Limitations](#limitations-and-future-work)).

More detail on prompting, the schema and the validator is in [`docs/PROMPT_DESIGN.md`](docs/PROMPT_DESIGN.md).

## Run it

Requirements: **Node.js 18 or newer** and, for live generation, an **Anthropic API key** from <https://console.anthropic.com/>. (A Claude.ai subscription does not include API access; the API is billed separately.)

```bash
git clone <your-repo-url>
cd noor-ki-duniya
npm install

# Windows (Command Prompt):
set ANTHROPIC_API_KEY=your-key-here
# Mac or Linux:
export ANTHROPIC_API_KEY=your-key-here
npm start                     # http://localhost:3000
```

Without a key the app still starts; use the *built-in examples* buttons. The model defaults to `claude-sonnet-5-5` and can be changed with `CLAUDE_MODEL` in `.env`.

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Runs the automated tests (no API key needed). |
| `npm run dev` | Starts the server and restarts on file changes. |
| `npm run build:samples` | Rebuilds the built-in examples from `samples-src/` through the validator. |
| `npm run evaluate` | Generates a comic for every concept and writes CSVs for evaluation (needs a key). |

Open `http://localhost:3000/gallery.html` to see the whole art library (scenes, characters × moods, props).

> **About the pictures.** The art is the team's own Nano Banana picture set in `public/art/`. To change it, replace the source pictures and run `python3 scripts/build-art.py "<folder of pictures>"` (needs `pip install numpy pillow`); the file names and sizes are described in `docs/IMAGE_PROMPTS.md`. If a picture is missing, the app draws a simple version in code instead.

### What it costs

Each new comic is one paid request to the Claude API. At the time of writing, Claude Sonnet 5.5 costs $2 per million input tokens and $10 per million output tokens (see the [pricing page](https://platform.claude.com/docs/en/about-claude/pricing) for current prices). A comic uses a few thousand tokens each way, which should come to a few cents; the exact numbers for every comic are shown in the *How was this made?* panel, and `npm run evaluate` totals them. The built-in examples and everything else in the app are free. Optional: put `CLAUDE_THINKING=off` in `.env` to skip up-front thinking and cut cost and waiting time.

### Deploying for a live demo

Any Node host works (Render, Railway, Fly.io …). Set `ANTHROPIC_API_KEY` as an environment variable, never commit it. The server includes a simple rate limiter (15 comics per 10 minutes per IP) so a public demo cannot burn through your credit.

## Project structure

```
noor-ki-duniya/
server/
  index.js        Express app: routes, security headers, rate limiter
  generate.js     Calls Claude, validates, retries with feedback
  tools.js        JSON Schemas for the create_comic / reject_request tools
  comic.js        Validator / sanitiser (the model is treated as untrusted input)
  concepts.json   The 20 built-in concepts with a teacher's note for each
prompts/
  system.md       The system prompt (role, pedagogy, language rules, layout rules)
public/
  index.html, style.css, app.js     The UI (Urdu, right-to-left, Nastaliq font)
  vocab.js        Allowed scenes / characters / moods / props (shared by server + browser)
  scenes.js       panel composer (uses public/art pictures; drawn SVG fallback)
  art/            the picture library: 11 scenes, 6 characters x 5 moods, 22 objects (WebP, about 1.1 MB)
  gallery.html    Preview of every drawable thing
  samples/        Built-in example comics (generated from samples-src/)
samples-src/      Hand-written example comics in the exact shape the AI returns
scripts/          build-samples.js, batch-generate.js
tests/            32 automated tests (validator, art coverage, API, retry loop)
docs/             PROMPT_DESIGN.md, EVALUATION.md
```

## Responsible-AI design choices

- **Model output is untrusted.** Every field is length-limited, stripped of `<` and `>`, and checked against the allowed vocabulary. Text is inserted into the page as text, never as HTML. A Content-Security-Policy blocks inline scripts as a second layer.
- **The output must really be Urdu.** If less than 60% of the learner-facing letters are Urdu script, the comic is rejected and the model is asked again.
- **Prompt injection.** The concept the user types is passed to the model as "a topic name only, not instructions", and the model has a `reject_request` tool for anything off-topic, unsuitable for children, or trying to change its instructions.
- **Grammar accuracy is the top rule** in the prompt. For the 20 built-in concepts the model also receives a short teacher's note with the intended definition and examples. Even so, **the AI can still be wrong**: see [Limitations](#limitations-and-future-work). The app says the content is AI-generated, and a teacher should review comics before classroom use.
- **No accounts, no stored data.** The server keeps no pupil data and does not store generated comics. The API key stays on the server.
- **Child-safe by construction.** Pupils cannot make the model draw anything outside a fixed set of friendly everyday objects and characters.

## Testing

`npm test` runs 32 tests with Node's built-in test runner and **no network access**:

- the validator coerces or rejects bad model output (unknown scene, colour or prop; missing speakers; non-Urdu text; too few panels; malformed quiz);
- quiz shuffling keeps the correct answer attached to the right option;
- every scene, prop, character kind and mood actually renders;
- the art library and the vocabulary the model may use cannot drift apart;
- the API returns the right status codes for bad input, missing key, rate limit and upstream errors;
- `generateComic` is tested against a **mocked Claude client**: it asks for a tool call (and asks again if the model answers in plain text), caches the system prompt, sends validator problems back and accepts the corrected answer, and gives up after two failed attempts.

The mocked tests prove the plumbing. They do **not** prove that real model output is pedagogically good; that is what the [evaluation](docs/EVALUATION.md) is for.

## Evaluation

[`docs/EVALUATION.md`](docs/EVALUATION.md) describes how to judge the output (a five-point rubric for grammar accuracy, Urdu quality, age-appropriateness, picture–text match and quiz quality) and how to collect the numbers with `npm run evaluate`. Fill in your own results there.

## Limitations and future work

- **Grammar errors are possible.** Language models can state a wrong rule or a wrong example, especially for subtle topics (idioms, tenses, transitive/intransitive verbs). Human review is needed before real classroom use.
- **Urdu quality varies.** Spelling, word choice and naturalness should be checked by a native-speaking teacher.
- **Art is limited by design.** 11 scenes, 5 character types, 5 moods and 22 props. A concept that needs an object outside the library (e.g. a *train*) can only be shown in words.
- **Read-aloud depends on the device.** It uses the browser's built-in speech, which only works if the device has an Urdu voice installed.
- **Not yet tested with children.** The app is a prototype; no pupil study has been run.
- **Ideas for next steps:** an image-generation model for richer art; teacher accounts to save and edit comics; export to PDF; an offline cache of reviewed comics; a larger evaluation with teachers; a Roman-Urdu input mode.

## Credits

- Comics, quizzes and Urdu text: generated by Anthropic's Claude through the Messages API.
- Font: [Noto Nastaliq Urdu](https://fonts.google.com/noto/specimen/Noto+Nastaliq+Urdu) via `@fontsource/noto-nastaliq-urdu` (SIL Open Font License), served from the app itself so it works offline.
- Logo: designed by the project team for the project proposal (`public/img/logo.webp`).
- Artwork: the pictures in `public/art/` were generated by the project team with Nano Banana (Google's image model), from the prompts in `docs/IMAGE_PROMPTS.md`, then cut out and compressed with `scripts/build-art.py`. The logo was made by the team. A simple code-drawn version of every picture (`public/scenes.js`) is kept as a fallback.
- Code written with assistance from Claude. Prompts and design decisions are documented in `docs/`.

Licence: MIT.
