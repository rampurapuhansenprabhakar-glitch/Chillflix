import type { GameId } from '@adda/shared';
import type { GameEnginePlugin } from './plugin.js';
import { triviaPlugin } from './trivia.js';
import { drawGuessPlugin } from './draw.js';
import { wyrPlugin } from './wyr.js';

const PLUGINS: Record<GameId, GameEnginePlugin<any>> = {
  trivia: triviaPlugin,
  draw: drawGuessPlugin,
  wyr: wyrPlugin,
};

export function getGamePlugin(gameId: GameId): GameEnginePlugin<any> {
  return PLUGINS[gameId];
}
