# Prompt and system design

This document explains *how* the AI is used and why. It is written so it can double as the "AI design choices" section of your report.

## 1. Task framing

The model gets one job per request: turn **one Urdu language concept + one grade** into a structured comic. It must answer by calling a tool, never in free text.

| Piece | File | Purpose |
|---|---|---|
| System prompt | `prompts/system.md` | Role, pedagogy, language rules, layout rules, rejection rules |
| Tool schemas | `server/tools.js` | `create_comic` (the output format) and `reject_request` (the safety valve) |
| User message | `server/generate.js → buildUserMessage` | Grade, concept (fenced as a topic name), optional theme, optional teacher's note, random variation seed |
| Validator | `server/comic.js` | Enforces everything the schema cannot |
| Vocabulary | `public/vocab.js` | The single list of scenes, characters, moods and props, used by the schema, the validator and the renderer |

## 2. Why a tool call instead of "reply in JSON"

- The model is given two tools and the system prompt says "always respond by calling exactly one tool", so the answer arrives as structured data with no prose to strip and no stray markdown fences to parse.
- The JSON Schema constrains shape and enumerations (e.g. `scene` can only be one of 11 values, `options` must have exactly 3 items).
- A second tool, `reject_request`, lets the model refuse cleanly. A refusal is a normal, typed result instead of an error string to guess at.
- **Forced tool use is not available on Claude Sonnet 5.5** (the API returns a 400 error for `tool_choice` of `any`), so the code uses `tool_choice: auto`. If the model ever answers in plain text, the app asks it once more to call the tool. *We found this by reading the current API documentation, not by testing, which is a good example of why mocked tests are not enough.*
- **Thinking.** Sonnet 5.5 uses adaptive thinking by default and bills thinking tokens as output. Setting `CLAUDE_THINKING=off` in `.env` sends the lowest setting (`between_tools`), which makes comics faster and cheaper; compare quality both ways in your evaluation.

## 3. The system prompt, section by section

| Section | What it does | Why |
|---|---|---|
| **Role** | "Experienced Pakistani primary Urdu teacher who also writes children's comics." | Anchors vocabulary, examples and tone in the right context. |
| **Why a comic** | Explains dual coding and gives concrete rules: choose props that are the words being taught; one idea per panel; concrete before abstract; story shape for 5 panels. | The model produces better lessons when it knows the *purpose* of the picture, not just the format. |
| **Language rules** | Urdu script for all learner text; per-grade sentence length and vocabulary; standard textbook terminology. | Pupils in grade 3 and grade 5 need different text; textbook terms keep the app aligned with school books. |
| **Grammar accuracy** | "A comic that teaches a wrong rule is worse than no comic." Teach the core idea only; use unambiguous examples; follow the teacher's note; every quiz question has exactly one defensible answer. | Accuracy is the biggest risk of generating educational content, so it gets its own heading. |
| **Marking target words** | Wrap key words in `[[ ]]`. | The UI turns them into highlights (signalling) without the model writing any markup. |
| **Characters and layout** | Names, ids, colours; Urdu reads right-to-left so the *first* cast member is drawn on the right; speakers must be in the cast; indoor/outdoor prop hints. | Lets the model "direct" the picture even though it cannot see it. |
| **Quiz and key points** | 3 questions × 3 options, mixing recognition, application and error-spotting; a child-friendly explanation for each. | Retrieval practice, and wrong answers teach too. |
| **Rejection rules** | Treat the typed concept as a *topic name only*; reject non-Urdu-language topics, unsuitable topics, and instructions. | Basic prompt-injection and misuse handling. |
| **Variation seed** | Each request includes a random number; the prompt says to vary names, setting and examples with it. | Two requests for the same concept should not return the same comic. |

## 3a. Noor, the constant guide

Noor (نور) is the guide of the app. The system prompt has a whole section about her, and the rest of the system supports it:

| Where | What |
|---|---|
| `prompts/system.md` | Noor must be in every comic (`id` and `kind` both `noor`). She opens the story, asks questions that let the other children discover the rule, states it simply, and ends with encouragement. She guides and does not lecture, and she is a child, not a teacher. |
| `server/tools.js` | The tool description repeats that the cast must include Noor. |
| `server/comic.js` | Whatever the model writes, the id `noor` becomes Noor's art, her name is forced to نور and her outfit to yellow. A comic without Noor is accepted but flagged with a warning (the warnings show in the "How was this made?" panel and are a good thing to count in your evaluation). |
| `public/app.js` | Noor also appears outside the comics: a welcome on the home screen, a "making your comic" screen, the "نور کہتی ہے" definition, a coach beside every quiz question, her reaction to the quiz score, and the notices. |

*Why:* a familiar guide lowers the barrier for young pupils, ties every lesson together and gives the project a clear identity. It is also a design decision you can discuss in the report: a pedagogical agent in the sense of the multimedia-learning literature.

## 3b. Teacher's notes for built-in concepts

`server/concepts.json` stores a one-line definition with examples for each of the 20 built-in concepts, written to match primary textbooks. When a pupil picks a built-in concept, the note is added to the user message ("treat it as the intended definition and examples"). This **grounds** the model on the curriculum definition instead of relying on its memory. Custom topics get no note and so rely on the model's own knowledge, which is why they are more likely to need review.

> **Group task:** read each note in `concepts.json` and correct it against your grade's actual textbook before the demo. They were drafted by an AI and are the single most important piece of curriculum content in the project.

## 4. The validator: treating the model as an untrusted source

`normalizeComic()` runs on every response, including (in `npm run build:samples`) the hand-written examples.

| Check | Action |
|---|---|
| Unknown scene / kind / colour / mood / prop | Replace with a safe default and record a *warning* |
| Speaker not in the panel's cast | Add them if there is room, otherwise drop the line |
| Text slightly over its limit | Keep, record a warning |
| Text far over its limit (>35%) | **Problem**: ask the model to rewrite instead of cutting a sentence in half |
| `<`, `>`, control and bidi-override characters | Removed |
| `[[ ]]` markers | Balanced; stray brackets removed |
| Learner text < 60% Urdu-script letters | **Problem** |
| Fewer than 4 panels, no characters, no quiz, a panel with no text | **Problem** |
| Quiz question with a bad `answer_index`, duplicate options, or fewer than 2 options | Question dropped with a warning |
| Quiz options | Shuffled by the server so the right answer is not biased by position; correct index recomputed |

*Warnings* are repaired silently and shown to the team in the "How was this made?" panel. *Problems* trigger a retry.

## 5. Retry with feedback

If validation produces problems, the conversation continues like this:

1. `assistant`: the faulty `create_comic` tool call
2. `user`: a `tool_result` with `is_error: true` that lists every problem
3. `assistant`: a corrected `create_comic` call

One retry is allowed (`MAX_ATTEMPTS = 2`); after that the user sees a friendly error. If a response was cut off by `max_tokens`, the feedback tells the model to write shorter text. Token usage of both attempts is added up and shown in the details panel.

## 6. Cost and latency

- One API request per comic (two when a retry is needed).
- The system prompt (~7k characters) is marked `cache_control: ephemeral`, so repeated requests can reuse the cached prefix. Check the usage numbers in the details panel after a few comics to see the effect.
- Typical generation takes tens of seconds because the output is long (script + quiz). The UI shows skeleton panels while waiting.
- A per-IP rate limiter (15 / 10 min) protects the key during a public demo.

## 7. Decisions you may be asked to defend

**Why not generate the pictures with an image model?**
Image models are inconsistent across panels (the same child looks different each time), can render Urdu text badly, cost more per comic, and make child-safety harder to guarantee. A fixed art library gives consistent, safe pictures that are *chosen to match the words*. The library is generated once, offline, with an image model (see `docs/IMAGE_PROMPTS.md`) and reviewed by people; at run time nothing is generated. The cost is a limited object list, and characters keep their own outfit (the `color` the AI picks is only used by the drawn fallback).

**Why Claude writes the script instead of using templates?**
Templates cannot adapt to a typed-in concept, a story theme, or a grade level. A language model can, and the validator and schema keep it inside a safe envelope.

**Why include a quiz?**
Retrieval practice strengthens memory more than rereading, and it gives you something measurable for evaluation.

**What would make the output wrong?**
Hallucinated grammar rules; ambiguous examples; unnatural Urdu; a picture that does not match the words (e.g. the model lists `cat` but the text is about a dog). The first two are reduced by the teacher's notes and the accuracy rules, the last by the prop guidance in the prompt, and none are eliminated; see `EVALUATION.md` for how to measure them.

## 8. Changing the prompt

1. Edit `prompts/system.md`. It is read at server start, so restart the server.
2. Re-run `npm run evaluate -- ism zameer` on a few concepts and compare against your earlier ratings.
3. Record what you changed and what happened in the table below (keep this table in the repo; it is good evidence of iteration).

| Version | Change | Reason | Effect on ratings |
|---|---|---|---|
| v1 | Initial prompt | – | – |
| | | | |
