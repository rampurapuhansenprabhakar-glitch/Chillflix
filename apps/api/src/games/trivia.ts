import type {
  GameClientAction,
  GameScoreEntry,
  Participant,
  TriviaGameState,
} from '@adda/shared';
import type { GameActionResult, GameEnginePlugin } from './plugin.js';

interface QuestionItem {
  category: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

const QUESTION_BANK: QuestionItem[] = [
  {
    category: 'Movies',
    prompt: 'Which animated film features the fictional island of Motunui?',
    options: ['Moana', 'Encanto', 'Coco', 'Luca'],
    correctIndex: 0,
  },
  {
    category: 'Movies',
    prompt: 'In "Inception", what object does Cobb use as his totem?',
    options: ['A silver coin', 'A spinning top', 'A chess piece', 'A pocket watch'],
    correctIndex: 1,
  },
  {
    category: 'Movies',
    prompt: 'Which director made "RRR" and "Baahubali"?',
    options: ['Mani Ratnam', 'S. S. Rajamouli', 'Trivikram Srinivas', 'Lokesh Kanagaraj'],
    correctIndex: 1,
  },
  {
    category: 'Tech & Gaming',
    prompt: 'What does "SFU" stand for in real-time video architecture?',
    options: [
      'Signal Frame Unit',
      'Selective Forwarding Unit',
      'Stream Frequency Utility',
      'Socket Federation Union',
    ],
    correctIndex: 1,
  },
  {
    category: 'Tech & Gaming',
    prompt: 'Which audio codec is the WebRTC standard for low-latency voice?',
    options: ['MP3', 'Opus', 'AAC-LC', 'FLAC'],
    correctIndex: 1,
  },
  {
    category: 'Tech & Gaming',
    prompt: 'Which game introduced the battle royale island named Erangel?',
    options: ['Apex Legends', 'PUBG', 'Fortnite', 'Warzone'],
    correctIndex: 1,
  },
  {
    category: 'World & Fun',
    prompt: 'Which planet in our solar system rotates on its side (~98° tilt)?',
    options: ['Neptune', 'Mars', 'Uranus', 'Saturn'],
    correctIndex: 2,
  },
  {
    category: 'World & Fun',
    prompt: 'What is the traditional South Asian spiced milk tea called?',
    options: ['Matcha', 'Masala Chai', 'Yerba Mate', 'Oolong'],
    correctIndex: 1,
  },
  {
    category: 'World & Fun',
    prompt: 'How many keys are on a standard full-size piano?',
    options: ['76', '84', '88', '92'],
    correctIndex: 2,
  },
];

interface TriviaInternal {
  phase: 'setup' | 'question' | 'reveal' | 'finished';
  category: string;
  roundDurationSec: number;
  questions: QuestionItem[];
  questionIndex: number;
  endsAtMs: number;
  answers: Map<string, { optionIndex: number; answeredAtMs: number }>;
  scores: Map<string, GameScoreEntry>;
}

function buildScores(participants: Participant[], existing?: Map<string, GameScoreEntry>) {
  const map = new Map<string, GameScoreEntry>();
  for (const p of participants) {
    map.set(p.id, existing?.get(p.id) ?? {
      participantId: p.id,
      displayName: p.displayName,
      score: 0,
    });
  }
  return map;
}

export const triviaPlugin: GameEnginePlugin<TriviaInternal> = {
  id: 'trivia',
  label: 'Speed Trivia',

  createInitialState(participants) {
    const internalState: TriviaInternal = {
      phase: 'setup',
      category: 'Mixed',
      roundDurationSec: 15,
      questions: QUESTION_BANK.slice(0, 5),
      questionIndex: 0,
      endsAtMs: 0,
      answers: new Map(),
      scores: buildScores(participants),
    };
    return {
      internalState,
      publicState: this.toPublicState(internalState),
    };
  },

  toPublicState(state, viewerId): TriviaGameState {
    const q = state.questions[state.questionIndex];
    const showQuestion = state.phase === 'question' || state.phase === 'reveal';
    const myAnswer = viewerId ? state.answers.get(viewerId)?.optionIndex : undefined;

    return {
      gameId: 'trivia',
      phase: state.phase,
      category: state.category,
      roundDurationSec: state.roundDurationSec,
      currentQuestion:
        showQuestion && q
          ? {
              index: state.questionIndex,
              total: state.questions.length,
              category: q.category,
              prompt: q.prompt,
              options: q.options,
              endsAtMs: state.endsAtMs,
              correctIndex: state.phase === 'reveal' ? q.correctIndex : undefined,
              answeredCount: state.answers.size,
            }
          : null,
      myAnswerIndex: myAnswer,
      scores: Array.from(state.scores.values()).sort((a, b) => b.score - a.score),
    };
  },

  handleAction(state, actor, action, allParticipants): GameActionResult<TriviaInternal> {
    if (action.gameId !== 'trivia') {
      return { internalState: state, publicState: this.toPublicState(state, actor.id) };
    }

    // Ensure any newly joined participants appear on scoreboard
    for (const p of allParticipants) {
      if (!state.scores.has(p.id)) {
        state.scores.set(p.id, {
          participantId: p.id,
          displayName: p.displayName,
          score: 0,
        });
      }
    }

    if (action.type === 'start') {
      const category = action.category || 'Mixed';
      const filtered =
        category === 'Mixed'
          ? QUESTION_BANK
          : QUESTION_BANK.filter((q) => q.category === category);
      const selected = (filtered.length > 0 ? filtered : QUESTION_BANK).slice(0, 5);
      state.category = category;
      state.questions = selected;
      state.questionIndex = 0;
      state.phase = 'question';
      state.answers.clear();
      state.endsAtMs = Date.now() + state.roundDurationSec * 1000;
      for (const entry of state.scores.values()) entry.score = 0;

      return {
        internalState: state,
        publicState: this.toPublicState(state),
        systemNotice: `Trivia started (${category})!`,
      };
    }

    if (action.type === 'answer' && state.phase === 'question') {
      if (typeof action.optionIndex === 'number' && !state.answers.has(actor.id)) {
        const now = Date.now();
        state.answers.set(actor.id, {
          optionIndex: action.optionIndex,
          answeredAtMs: now,
        });

        const q = state.questions[state.questionIndex];
        if (q && action.optionIndex === q.correctIndex) {
          const remainingMs = Math.max(0, state.endsAtMs - now);
          const speedBonus = Math.round((remainingMs / (state.roundDurationSec * 1000)) * 50);
          const entry = state.scores.get(actor.id);
          if (entry) entry.score += 100 + speedBonus;
        }

        // Auto-reveal if everyone currently in the room answered
        if (state.answers.size >= allParticipants.length) {
          state.phase = 'reveal';
        }
      }
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    if (action.type === 'next') {
      if (state.phase === 'question') {
        state.phase = 'reveal';
      } else if (state.phase === 'reveal') {
        if (state.questionIndex + 1 < state.questions.length) {
          state.questionIndex += 1;
          state.phase = 'question';
          state.answers.clear();
          state.endsAtMs = Date.now() + state.roundDurationSec * 1000;
        } else {
          state.phase = 'finished';
        }
      }
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    return { internalState: state, publicState: this.toPublicState(state) };
  },
};
