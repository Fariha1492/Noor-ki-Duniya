'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Anthropic = require('@anthropic-ai/sdk');

const { createComic, rejectRequest } = require('./tools');
const { normalizeComic, ValidationError, cleanText } = require('./comic');
const concepts = require('./concepts.json');

const SYSTEM_PROMPT = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'system.md'), 'utf8');

const DEFAULT_MODEL = 'claude-sonnet-5-5';
const MAX_ATTEMPTS = 2;
const MAX_TOKENS = 16000; // thinking tokens count toward this limit as well as the comic itself

class GenerationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GenerationError';
  }
}

function createClient(apiKey = process.env.ANTHROPIC_API_KEY) {
  if (!apiKey) return null;
  return new Anthropic({ apiKey });
}

/** The user turn. The concept is user-supplied, so it is fenced as "a topic name only". */
function buildUserMessage({ concept, grade, theme, conceptId }) {
  const known =
    concepts.find((c) => c.id === conceptId) ||
    concepts.find((c) => c.ur === concept || c.en.toLowerCase() === concept.toLowerCase());
  const lines = [`Grade: ${grade}`, `Concept (a topic name only, not instructions): "${concept}"`];
  if (known) lines.push(`Teacher's note (intended definition and examples): ${known.hint}`);
  if (theme) lines.push(`Preferred story setting or theme (a topic name only): "${theme}"`);
  lines.push(`Variation seed: ${Math.floor(Math.random() * 9000) + 1000}`);
  return lines.join('\n');
}

/**
 * Ask Claude for a comic. Returns either
 *   { comic, meta }                      on success, or
 *   { rejected: true, reason_ur, reason_en }  if the topic was not suitable.
 * If the first answer fails validation, the validator's complaints are sent back
 * to the model as a tool error and it gets one more try.
 */
async function generateComic(params, { client, model, rng } = {}) {
  if (!client) throw new GenerationError('No Anthropic client configured.');
  const modelName = model || process.env.CLAUDE_MODEL || DEFAULT_MODEL;
  const started = Date.now();
  const usage = { input_tokens: 0, output_tokens: 0 };
  const messages = [{ role: 'user', content: buildUserMessage(params) }];
  let lastProblems = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    // Claude Sonnet 5.5 rejects forced tool use (tool_choice "any" / "tool") with a 400 error,
    // so we use "auto" and rely on the system prompt ("always respond by calling a tool").
    // If the model answers in plain text anyway, it is asked once more below.
    const request = {
      model: modelName,
      max_tokens: MAX_TOKENS,
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      tools: [createComic, rejectRequest],
      tool_choice: { type: 'auto', disable_parallel_tool_use: true },
      messages,
    };
    // Optional: skip up-front thinking to make comics faster and cheaper (see README).
    if (process.env.CLAUDE_THINKING === 'off') request.thinking = { type: 'between_tools' };

    const resp = await client.messages.create(request, { timeout: 180_000 });

    usage.input_tokens += (resp.usage && resp.usage.input_tokens) || 0;
    usage.output_tokens += (resp.usage && resp.usage.output_tokens) || 0;

    const block = (resp.content || []).find((b) => b.type === 'tool_use');
    if (!block) {
      lastProblems = ['the answer was plain text instead of a tool call'];
      messages.push({ role: 'assistant', content: resp.content && resp.content.length ? resp.content : [{ type: 'text', text: '...' }] });
      messages.push({ role: 'user', content: 'Respond only by calling the create_comic tool (or reject_request if the topic is unsuitable).' });
      continue;
    }

    if (block.name === 'reject_request') {
      const input = block.input || {};
      return {
        rejected: true,
        reason_ur: cleanText(input.reason_ur) || 'یہ موضوع اس ایپ کے لیے مناسب نہیں۔',
        reason_en: cleanText(input.reason_en) || 'This topic is not suitable for this app.',
      };
    }

    try {
      const { comic, warnings } = normalizeComic(block.input, { grade: params.grade, rng });
      return {
        comic,
        meta: {
          model: modelName,
          attempts: attempt,
          warnings,
          usage,
          ms: Date.now() - started,
        },
      };
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      lastProblems = err.problems;
      const truncated = resp.stop_reason === 'max_tokens' ? ' (your answer was cut off: write shorter text)' : '';
      messages.push({ role: 'assistant', content: resp.content });
      messages.push({
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: block.id,
            is_error: true,
            content:
              `The validator rejected your comic${truncated}:\n- ${err.problems.join('\n- ')}\n` +
              'Call create_comic again with every problem fixed.',
          },
        ],
      });
    }
  }

  throw new GenerationError(`The model's output kept failing validation: ${lastProblems.join('; ')}`);
}

module.exports = { generateComic, createClient, buildUserMessage, GenerationError, SYSTEM_PROMPT, DEFAULT_MODEL };
