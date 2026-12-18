export type GameId = 'trivia' | 'draw' | 'wyr';

export interface GameScoreEntry {
  participantId: string;
  displayName: string;
  score: number;
}

export interface TriviaQuestionPublic {
  index: number;
  total: number;
  category: string;
  prompt: string;
  options: string[];
  endsAtMs: number;
  correctIndex?: number;
  answeredCount: number;
}

export interface TriviaGameState {
  gameId: 'trivia';
  phase: 'setup' | 'question' | 'reveal' | 'finished';
  category: string;
  roundDurationSec: number;
  currentQuestion: TriviaQuestionPublic | null;
  myAnswerIndex?: number;
  scores: GameScoreEntry[];
}

export interface DrawStroke {
  id: string;
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

export interface DrawGuessGameState {
  gameId: 'draw';
  phase: 'choosing_word' | 'drawing' | 'round_end' | 'finished';
  round: number;
  totalRounds: number;
  drawerId: string;
  drawerName: string;
  maskedWord: string;
  wordLength: number;
  endsAtMs: number;
  strokes: DrawStroke[];
  guessedPlayerIds: string[];
  revealedWord?: string;
  scores: GameScoreEntry[];
}

export interface WyrPrompt {
  id: string;
  optionA: string;
  optionB: string;
  isCustom?: boolean;
  addedBy?: string;
}

export interface WyrGameState {
  gameId: 'wyr';
  phase: 'voting' | 'results' | 'finished';
  promptIndex: number;
  totalPrompts: number;
  currentPrompt: WyrPrompt;
  votesA: string[];
  votesB: string[];
  customPromptsQueued: number;
}

export type ActiveGameState = TriviaGameState | DrawGuessGameState | WyrGameState;

export type GameClientAction =
  | {
      gameId: 'trivia';
      type: 'start' | 'answer' | 'next';
      category?: string;
      optionIndex?: number;
    }
  | {
      gameId: 'draw';
      type: 'choose_word' | 'stroke' | 'clear' | 'undo' | 'guess' | 'next_round';
      word?: string;
      stroke?: DrawStroke;
      guess?: string;
    }
  | {
      gameId: 'wyr';
      type: 'vote' | 'reveal' | 'next' | 'add_custom';
      choice?: 'A' | 'B';
      optionA?: string;
      optionB?: string;
    };

export interface GamePluginDescriptor {
  id: GameId;
  name: string;
  tagline: string;
  minPlayers: number;
  maxPlayers: number;
}

export const GAME_CATALOG: GamePluginDescriptor[] = [
  {
    id: 'trivia',
    name: 'Speed Trivia',
    tagline: 'Categories, countdown timer & speed bonus points.',
    minPlayers: 1,
    maxPlayers: 10,
  },
  {
    id: 'draw',
    name: 'Draw & Guess',
    tagline: 'Real-time canvas sketching with word picks & fast guesses.',
    minPlayers: 2,
    maxPlayers: 10,
  },
  {
    id: 'wyr',
    name: 'Would You Rather',
    tagline: 'Vote on hilarious dilemmas + add custom room prompts.',
    minPlayers: 1,
    maxPlayers: 10,
  },
];
