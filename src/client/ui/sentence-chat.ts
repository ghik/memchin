/**
 * Talking with the teacher about the exercise just answered.
 *
 * The marking says its piece in three sentences and stops, which often leaves one more question:
 * why that aspect marker, whether the learner's own phrasing would pass elsewhere, what the
 * alternatives really differ in. The chat opens under the answer, with the exercise already
 * known, so the question can be asked in the terms of the sentence on the screen.
 *
 * The conversation lives here and nowhere else. Nothing is stored and nothing is restored: it
 * belongs to the answer it was opened under, and Next takes it away with the answer.
 */
import {
  sentenceChat,
  sentenceChatBtn,
  sentenceChatInput,
  sentenceChatLog,
  sentenceChatSend,
} from './dom.js';
import { escapeHtml, withButtonBusy } from './util.js';
import type { SentenceChatTurn } from '../services.js';
import { chatAboutSentence } from '../services.js';

/** The exercise the conversation is about, or null when there is nothing answered to discuss */
let exercise: { id: string; answer: string; verdict?: string; explanation?: string } | null = null;

let turns: SentenceChatTurn[] = [];

/**
 * Just enough markdown for what the replies actually use: bold for the fragment under
 * discussion, hyphen lists for a handful of examples, backticks now and then. Everything is
 * escaped first, so what is left is the structure and none of the characters it was made of.
 */
function renderReply(text: string): string {
  const inline = (line: string) =>
    escapeHtml(line)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`(.+?)`/g, '<code>$1</code>');

  const html: string[] = [];
  let list: string[] = [];
  const closeList = () => {
    if (list.length > 0) {
      html.push(`<ul>${list.map((item) => `<li>${item}</li>`).join('')}</ul>`);
      list = [];
    }
  };
  for (const line of text.split('\n')) {
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      list.push(inline(bullet[1]));
      continue;
    }
    closeList();
    if (line.trim() !== '') {
      html.push(`<p>${inline(line)}</p>`);
    }
  }
  closeList();
  return html.join('');
}

function render(pending = false): void {
  sentenceChatLog.innerHTML =
    turns
      .map((turn) =>
        turn.role === 'user'
          ? `<div class="chat-turn chat-asked">${escapeHtml(turn.content)}</div>`
          : `<div class="chat-turn chat-said">${renderReply(turn.content)}</div>`
      )
      .join('') + (pending ? `<div class="chat-turn chat-said chat-pending">…</div>` : '');
  sentenceChatLog.scrollTop = sentenceChatLog.scrollHeight;
}

/** Whatever is typed in the box, asked — and kept in the box if it could not be */
async function ask(): Promise<void> {
  const question = sentenceChatInput.value.trim();
  if (!question || !exercise) {
    return;
  }
  sentenceChatInput.value = '';
  turns.push({ role: 'user', content: question });
  render(true);

  const asked = exercise;
  try {
    const answered = await withButtonBusy(sentenceChatSend, '…', () =>
      chatAboutSentence({ ...asked, messages: turns })
    );
    // The round may have moved on while the answer was coming; it belongs to the old question
    if (exercise !== asked) {
      return;
    }
    if (!answered) {
      throw new Error('Could not answer that');
    }
    turns.push({ role: 'assistant', content: answered.reply });
    render();
  } catch (error) {
    if (exercise !== asked) {
      return;
    }
    // The question comes back out of the transcript and into the box, to be asked again
    turns.pop();
    sentenceChatInput.value = question;
    render();
    sentenceChatLog.insertAdjacentHTML(
      'beforeend',
      `<div class="chat-turn chat-failed">${escapeHtml(
        error instanceof Error ? error.message : 'Could not answer that'
      )}</div>`
    );
  }
}

/** Offers the chat, for an exercise that has just been answered */
export function armSentenceChat(about: {
  id: string;
  answer: string;
  verdict?: string;
  explanation?: string;
}): void {
  exercise = about;
  turns = [];
  render();
  sentenceChat.classList.add('hidden');
  sentenceChatBtn.classList.remove('hidden');
}

/** Takes the chat away, the answer it belonged to being gone */
export function resetSentenceChat(): void {
  exercise = null;
  turns = [];
  sentenceChatLog.innerHTML = '';
  sentenceChatInput.value = '';
  sentenceChat.classList.add('hidden');
  sentenceChatBtn.classList.add('hidden');
}

sentenceChatBtn.addEventListener('click', () => {
  sentenceChat.classList.toggle('hidden');
  if (!sentenceChat.classList.contains('hidden')) {
    sentenceChatInput.focus();
  }
});

sentenceChatSend.addEventListener('click', () => {
  void ask();
});

sentenceChatInput.addEventListener('keydown', (e) => {
  // Enter asks, and does not reach the round's own Enter, which would move to the next question
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    e.stopPropagation();
    void ask();
  }
});
