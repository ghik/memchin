// Speech recording: mic state, encoding, and the spacebar wiring.

import { answerInput, feedbackDiv, practiceScreen, submitBtn } from './dom.js';
import { showFinalFeedback, showTryAgain } from './feedback.js';
import { answerIsHanzi, currentMode, isPinyinMode } from './modes.js';
import { currentIndex, incorrectThisRound, questions, results, roundNumber } from './practice.js';
import { validatePinyin } from '../../shared/pinyin.js';
import { assessSpeech } from '../services.js';

// whether current session uses character mode

// Speech recording state
export let mediaStream: MediaStream | null = null;

export let audioContext: AudioContext | null = null;

export let scriptProcessor: ScriptProcessorNode | null = null;

export let recordedSamples: Float32Array[] = [];

export let isRecording = false;

export let recordingTimeout: ReturnType<typeof setTimeout> | null = null;

export function encodePcm16(samples: Float32Array[]): ArrayBuffer {
  let totalLength = 0;
  for (const chunk of samples) totalLength += chunk.length;

  const pcmData = new Int16Array(totalLength);
  let offset = 0;
  for (const chunk of samples) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i]));
      pcmData[offset++] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
  }

  return pcmData.buffer;
}

export function finishRecording() {
  if (!isRecording) return;
  if (recordingTimeout) {
    clearTimeout(recordingTimeout);
    recordingTimeout = null;
  }
  answerInput.classList.remove('recording');
  stopRecording().then((wav) => {
    pendingAudioData = wav;
    answerInput.classList.add('has-audio');
  });
}

export async function startRecording() {
  mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  audioContext = new AudioContext({ sampleRate: 16000 });
  const source = audioContext.createMediaStreamSource(mediaStream);
  scriptProcessor = audioContext.createScriptProcessor(4096, 1, 1);
  recordedSamples = [];

  scriptProcessor.onaudioprocess = (e) => {
    const data = e.inputBuffer.getChannelData(0);
    recordedSamples.push(new Float32Array(data));
  };

  source.connect(scriptProcessor);
  scriptProcessor.connect(audioContext.destination);
  isRecording = true;
  recordingTimeout = setTimeout(finishRecording, 5000);
}

export async function stopRecording(): Promise<ArrayBuffer> {
  isRecording = false;
  scriptProcessor?.disconnect();
  scriptProcessor = null;
  mediaStream?.getTracks().forEach((t) => t.stop());
  mediaStream = null;

  audioContext?.close();
  audioContext = null;

  return encodePcm16(recordedSamples);
}

export let pendingAudioData: ArrayBuffer | null = null;

export let speechAssessing = false;

export let speechAttemptCount = 0;

export async function submitPendingAudio() {
  if (!pendingAudioData) return;
  const wavData = pendingAudioData;
  pendingAudioData = null;
  answerInput.classList.remove('has-audio');
  answerInput.classList.add('assessing');
  speechAssessing = true;
  const question = questions[currentIndex];

  try {
    speechAttemptCount++;
    const result = await assessSpeech(wavData, question.word.hanzi);
    const score = result.accuracyScore;
    const failThreshold = speechAttemptCount === 1 ? 0 : 30;

    if (result.synonym && score >= 50) {
      showTryAgain(
        `✓ "${result.synonym}" is correct, but not the word I'm looking for. Try again!`
      );
    } else if (score >= 50) {
      if (!results.has(question.word.hanzi)) {
        results.set(question.word.hanzi, roundNumber);
      }
      showFinalFeedback(question, 'correct', `✓ Correct! (accuracy: ${Math.round(score)}%)`);
    } else if (score >= failThreshold) {
      showTryAgain(`Accuracy: ${Math.round(score)}% — try again!`);
    } else {
      incorrectThisRound.push(question);
      showFinalFeedback(question, 'incorrect', `✗ Accuracy: ${Math.round(score)}%`);
    }
  } catch (error) {
    feedbackDiv.classList.remove('hidden', 'correct', 'incorrect', 'synonym');
    feedbackDiv.classList.add('incorrect');
    feedbackDiv.innerHTML = `Speech assessment failed: ${error instanceof Error ? error.message : 'unknown error'}`;
  } finally {
    answerInput.classList.remove('assessing');
    speechAssessing = false;
  }
}

export function canStartRecording(): boolean {
  return (
    isPinyinMode() &&
    practiceScreen.classList.contains('active') &&
    !submitBtn.classList.contains('hidden') &&
    answerInput.value.trim() === '' &&
    !isRecording &&
    !speechAssessing
  );
}

// Hold spacebar to record, release to buffer audio, hold again to re-record
export let validationTimer: ReturnType<typeof setTimeout> | null = null;

answerInput.addEventListener('input', (e) => {
  if ((e as InputEvent).isComposing) {
    return;
  }
  if (validationTimer !== null) {
    clearTimeout(validationTimer);
  }
  const val = answerInput.value.trim();
  if (!val) {
    answerInput.classList.remove('invalid');
    return;
  }
  validationTimer = setTimeout(() => {
    validationTimer = null;
    if (currentMode === 'hanzi2pinyin' || currentMode === 'english2pinyin') {
      answerInput.classList.toggle('invalid', !validatePinyin(val));
    } else if (answerIsHanzi()) {
      answerInput.classList.toggle('invalid', !/\p{Script=Han}/u.test(val));
    } else {
      answerInput.classList.remove('invalid');
    }
  }, 500);
});

answerInput.addEventListener('keydown', (e) => {
  if (e.key === ' ' && (canStartRecording() || isRecording)) {
    e.preventDefault();
    if (!isRecording) {
      pendingAudioData = null;
      answerInput.classList.remove('has-audio');
      startRecording()
        .then(() => {
          answerInput.classList.add('recording');
        })
        .catch((err) => console.error('Microphone access failed:', err));
    }
  }
});

answerInput.addEventListener('keyup', (e) => {
  if (e.key === ' ' && isRecording) {
    e.preventDefault();
    finishRecording();
  }
});

export function setPendingAudioData(data: ArrayBuffer | null): void {
  pendingAudioData = data;
}

export function setSpeechAttemptCount(count: number): void {
  speechAttemptCount = count;
}

export function clearValidationTimer(): void {
  if (validationTimer !== null) {
    clearTimeout(validationTimer);
    validationTimer = null;
  }
}
