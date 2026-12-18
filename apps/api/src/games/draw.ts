import type {
  DrawGuessGameState,
  DrawStroke,
  GameScoreEntry,
  Participant,
} from '@adda/shared';
import type { GameActionResult, GameEnginePlugin, SecretEmit } from './plugin.js';

const WORD_BANK = [
  'popcorn',
  'headphone',
  'campfire',
  'astronaut',
  'umbrella',
  'espresso',
  'projector',
  'skateboard',
  'lighthouse',
  'flamingo',
  'guitar',
  'pineapple',
  'submarine',
  'volcano',
  'backpack',
  'butterfly',
  'bicycle',
  'snowglobe',
];

function pickThreeWords(): string[] {
  const shuffled = [...WORD_BANK].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, 3);
}

function maskWord(word: string, revealAll: boolean): string {
  if (revealAll) return word;
  return word
    .split('')
    .map((ch) => (ch === ' ' ? '  ' : '_'))
    .join(' ');
}

interface DrawInternal {
  phase: 'choosing_word' | 'drawing' | 'round_end' | 'finished';
  round: number;
  totalRounds: number;
  drawerIndex: number;
  drawerId: string;
  drawerName: string;
  wordChoices: string[];
  secretWord: string;
  endsAtMs: number;
  strokes: DrawStroke[];
  guessedPlayerIds: Set<string>;
  scores: Map<string, GameScoreEntry>;
}

function setupTurn(
  state: DrawInternal,
  participants: Participant[],
): SecretEmit[] {
  const idx = state.drawerIndex % Math.max(1, participants.length);
  const drawer = participants[idx] ?? participants[0];
  state.drawerId = drawer?.id ?? '';
  state.drawerName = drawer?.displayName ?? 'Player';
  state.wordChoices = pickThreeWords();
  state.secretWord = state.wordChoices[0] ?? 'popcorn';
  state.phase = 'choosing_word';
  state.strokes = [];
  state.guessedPlayerIds.clear();
  state.endsAtMs = Date.now() + 60_000;

  return drawer
    ? [{ participantId: drawer.id, payload: { choices: state.wordChoices } }]
    : [];
}

export const drawGuessPlugin: GameEnginePlugin<DrawInternal> = {
  id: 'draw',
  label: 'Draw & Guess',

  createInitialState(participants) {
    const scores = new Map<string, GameScoreEntry>();
    for (const p of participants) {
      scores.set(p.id, { participantId: p.id, displayName: p.displayName, score: 0 });
    }
    const internalState: DrawInternal = {
      phase: 'choosing_word',
      round: 1,
      totalRounds: Math.max(3, Math.min(6, participants.length * 2)),
      drawerIndex: 0,
      drawerId: '',
      drawerName: '',
      wordChoices: [],
      secretWord: '',
      endsAtMs: Date.now() + 60_000,
      strokes: [],
      guessedPlayerIds: new Set(),
      scores,
    };
    const secrets = setupTurn(internalState, participants);
    return {
      internalState,
      publicState: this.toPublicState(internalState),
      secrets,
    };
  },

  toPublicState(state): DrawGuessGameState {
    const revealAll = state.phase === 'round_end' || state.phase === 'finished';
    return {
      gameId: 'draw',
      phase: state.phase,
      round: state.round,
      totalRounds: state.totalRounds,
      drawerId: state.drawerId,
      drawerName: state.drawerName,
      maskedWord: state.phase === 'choosing_word' ? '_ _ _ _' : maskWord(state.secretWord, revealAll),
      wordLength: state.secretWord.length,
      endsAtMs: state.endsAtMs,
      strokes: state.strokes,
      guessedPlayerIds: Array.from(state.guessedPlayerIds),
      revealedWord: revealAll ? state.secretWord : undefined,
      scores: Array.from(state.scores.values()).sort((a, b) => b.score - a.score),
    };
  },

  handleAction(state, actor, action, allParticipants): GameActionResult<DrawInternal> {
    if (action.gameId !== 'draw') {
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    for (const p of allParticipants) {
      if (!state.scores.has(p.id)) {
        state.scores.set(p.id, { participantId: p.id, displayName: p.displayName, score: 0 });
      }
    }

    if (action.type === 'choose_word' && actor.id === state.drawerId && state.phase === 'choosing_word') {
      const picked = state.wordChoices.includes(action.word ?? '')
        ? action.word!
        : state.wordChoices[0]!;
      state.secretWord = picked;
      state.phase = 'drawing';
      state.endsAtMs = Date.now() + 60_000;
      return {
        internalState: state,
        publicState: this.toPublicState(state),
        secrets: [{ participantId: actor.id, payload: { assignedWord: picked } }],
      };
    }

    if (action.type === 'stroke' && actor.id === state.drawerId && state.phase === 'drawing') {
      if (action.stroke && state.strokes.length < 300) {
        state.strokes.push(action.stroke);
      }
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    if (action.type === 'undo' && actor.id === state.drawerId && state.phase === 'drawing') {
      state.strokes.pop();
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    if (action.type === 'clear' && actor.id === state.drawerId && state.phase === 'drawing') {
      state.strokes = [];
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    if (action.type === 'guess' && actor.id !== state.drawerId && state.phase === 'drawing') {
      const cleanGuess = (action.guess ?? '').trim().toLowerCase();
      if (
        cleanGuess &&
        cleanGuess === state.secretWord.toLowerCase() &&
        !state.guessedPlayerIds.has(actor.id)
      ) {
        state.guessedPlayerIds.add(actor.id);
        const remainingBonus = Math.round(Math.max(0, state.endsAtMs - Date.now()) / 1500);
        const guesserScore = state.scores.get(actor.id);
        if (guesserScore) guesserScore.score += 100 + remainingBonus;
        const drawerScore = state.scores.get(state.drawerId);
        if (drawerScore) drawerScore.score += 40;

        const nonDrawers = allParticipants.filter((p) => p.id !== state.drawerId);
        if (nonDrawers.length > 0 && state.guessedPlayerIds.size >= nonDrawers.length) {
          state.phase = 'round_end';
        }
        return {
          internalState: state,
          publicState: this.toPublicState(state),
          systemNotice: `${actor.displayName} guessed the word!`,
        };
      }
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    if (action.type === 'next_round') {
      if (state.phase === 'drawing') {
        state.phase = 'round_end';
        return { internalState: state, publicState: this.toPublicState(state) };
      }
      if (state.round >= state.totalRounds) {
        state.phase = 'finished';
        return { internalState: state, publicState: this.toPublicState(state) };
      }
      state.round += 1;
      state.drawerIndex += 1;
      const secrets = setupTurn(state, allParticipants);
      return {
        internalState: state,
        publicState: this.toPublicState(state),
        secrets,
      };
    }

    return { internalState: state, publicState: this.toPublicState(state) };
  },

  onParticipantLeave(state, leftId, remaining) {
    if (remaining.length === 0) return null;
    if (state.drawerId === leftId && state.phase !== 'finished') {
      const secrets = setupTurn(state, remaining);
      return {
        internalState: state,
        publicState: this.toPublicState(state),
        secrets,
        systemNotice: `Drawer left — passing the brush to ${state.drawerName}!`,
      };
    }
    return null;
  },
};
