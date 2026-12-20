/**
 * Answering what the learner asks about an exercise they have just answered.
 *
 * The marking says one thing in three sentences and stops; a learner reading it often has one
 * more question — why 了 there and not at the end, whether their word would do in another
 * sentence, what the alternatives really differ in. This takes that question with the exercise
 * attached, so the answer is about the sentence in front of them rather than Chinese in general.
 *
 * It holds nothing between calls: the exercise and the conversation so far arrive with each
 * question, which keeps a chat the client can drop at any point — and it drops at every Next.
 */
import { openai } from './openai.js';
import { recordUsage } from './ai-usage.js';
import type { SentenceChatContext, SentenceChatTurn } from '../../shared/types.js';

const MODEL = 'gpt-5.4';

/** How much of the conversation to carry, counting both sides: a round's worth of questions */
const MAX_TURNS = 24;

/** Enough for a paragraph and an example or two; a chat answer that runs longer is not read */
const MAX_REPLY_TOKENS = 1024;

/**
 * Static, so OpenAI caches it — the exercise goes in the first user message, as it does for the
 * grader. Short by this codebase's standards, since the prompts that pay for caching are the
 * ones sent hundreds of times a round; this one is sent when a question is asked.
 */
const PROMPT = `You are a Mandarin Chinese teacher, talking with a learner about one translation exercise they have just answered.

You are given the exercise: the English sentence, a reference translation, the word the sentence was written to practise if there was one, what the learner wrote, and how it was marked. Everything you say should be about that exercise, or about what the learner asks next.

How to answer:
- English, with hanzi for anything Chinese, and pinyin with tone marks after a character or word the learner may not be able to read: 得 (de). Read the pinyin off the characters one at a time, in the order they are written — 感情 is gǎnqíng and 情感 is qínggǎn — and leave it out rather than guess.
- Short. Two or three sentences for a simple question. A list of three or four lines where the question really has parts; never an essay.
- Concrete. Quote the fragment you are talking about, and show the fixed version rather than describing it.
- Answer the question that was asked. Do not re-mark the sentence, do not repeat the explanation they have already read, and do not add encouragement, summaries or offers of further help.
- Say plainly when something is a matter of register or taste rather than correctness, and say which one a native would actually reach for.
- If they propose a sentence of their own, judge that sentence: say whether it works, and what it would mean if it differs from what they intended.
- If they are wrong about something, say so directly and show why.
- You may be asked about Chinese beyond this sentence, and that is fine. Only decline what is nothing to do with learning Chinese.
- Never invent a usage to be agreeable. If you are not sure a phrasing is idiomatic, say that it is uncertain.`;

/** The exercise, as the opening turn of the conversation it is about */
function exerciseMessage(context: SentenceChatContext): string {
  return (
    `English: ${context.english}\n` +
    `Reference: ${context.reference}\n` +
    (context.word ? `Word being practised: ${context.word}\n` : '') +
    (context.answer ? `I wrote: ${context.answer}\n` : 'I skipped this one.\n') +
    (context.verdict ? `Marked: ${context.verdict}\n` : '') +
    (context.explanation ? `The marking said: ${context.explanation}` : '')
  );
}

/** What the teacher says next, given the exercise and the conversation so far. */
export async function chatAboutSentence(
  context: SentenceChatContext,
  messages: SentenceChatTurn[],
  signal?: AbortSignal
): Promise<string> {
  const turns = messages.slice(-MAX_TURNS);
  const response = await openai.chat.completions.create(
    {
      model: MODEL,
      max_completion_tokens: MAX_REPLY_TOKENS,
      prompt_cache_key: 'memchin-sentence-chat',
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: exerciseMessage(context) },
        ...turns.map((turn) => ({ role: turn.role, content: turn.content })),
      ],
    },
    { signal }
  );

  recordUsage('sentence-chat', response.usage);
  const reply = response.choices[0]?.message?.content?.trim();
  if (!reply) {
    throw new Error('The teacher had nothing to say about that');
  }
  return reply;
}
