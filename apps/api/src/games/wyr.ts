import { nanoid } from 'nanoid';
import type { Participant, WyrGameState, WyrPrompt } from '@adda/shared';
import type { GameActionResult, GameEnginePlugin } from './plugin.js';

const DEFAULT_PROMPTS: WyrPrompt[] = [
  {
    id: 'wyr-1',
    optionA: 'Always know when someone is lying to you',
    optionB: 'Always get away with every white lie you tell',
  },
  {
    id: 'wyr-2',
    optionA: 'Watch every new movie a month early alone',
    optionB: 'Watch movies a month late, only with your whole gang',
  },
  {
    id: 'wyr-3',
    optionA: 'Live in a cozy mountain cabin with fiber Wi-Fi',
    optionB: 'Live in a beachfront villa with zero cell service',
  },
  {
    id: 'wyr-4',
    optionA: 'Have unlimited free movie snacks forever',
    optionB: 'Never sit in traffic again for the rest of your life',
  },
  {
    id: 'wyr-5',
    optionA: 'Only listen to 2000s nostalgia hits for a year',
    optionB: 'Only watch comedies for a year',
  },
];

interface WyrInternal {
  phase: 'voting' | 'results' | 'finished';
  prompts: WyrPrompt[];
  promptIndex: number;
  votesA: Set<string>;
  votesB: Set<string>;
}

export const wyrPlugin: GameEnginePlugin<WyrInternal> = {
  id: 'wyr',
  label: 'Would You Rather',

  createInitialState() {
    const internalState: WyrInternal = {
      phase: 'voting',
      prompts: [...DEFAULT_PROMPTS],
      promptIndex: 0,
      votesA: new Set(),
      votesB: new Set(),
    };
    return {
      internalState,
      publicState: this.toPublicState(internalState),
    };
  },

  toPublicState(state): WyrGameState {
    const prompt = state.prompts[state.promptIndex] ?? DEFAULT_PROMPTS[0]!;
    return {
      gameId: 'wyr',
      phase: state.phase,
      promptIndex: state.promptIndex,
      totalPrompts: state.prompts.length,
      currentPrompt: prompt,
      votesA: Array.from(state.votesA),
      votesB: Array.from(state.votesB),
      customPromptsQueued: state.prompts.filter((p) => p.isCustom).length,
    };
  },

  handleAction(state, actor, action, allParticipants): GameActionResult<WyrInternal> {
    if (action.gameId !== 'wyr') {
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    if (action.type === 'vote' && state.phase === 'voting') {
      if (action.choice === 'A') {
        state.votesB.delete(actor.id);
        state.votesA.add(actor.id);
      } else if (action.choice === 'B') {
        state.votesA.delete(actor.id);
        state.votesB.add(actor.id);
      }

      if (state.votesA.size + state.votesB.size >= allParticipants.length) {
        state.phase = 'results';
      }
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    if (action.type === 'reveal') {
      state.phase = 'results';
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    if (action.type === 'add_custom') {
      const a = (action.optionA ?? '').trim().slice(0, 120);
      const b = (action.optionB ?? '').trim().slice(0, 120);
      if (a && b) {
        state.prompts.splice(state.promptIndex + 1, 0, {
          id: `custom-${nanoid(6)}`,
          optionA: a,
          optionB: b,
          isCustom: true,
          addedBy: actor.displayName,
        });
        return {
          internalState: state,
          publicState: this.toPublicState(state),
          systemNotice: `${actor.displayName} added a custom prompt for the next round!`,
        };
      }
    }

    if (action.type === 'next') {
      if (state.promptIndex + 1 < state.prompts.length) {
        state.promptIndex += 1;
        state.phase = 'voting';
        state.votesA.clear();
        state.votesB.clear();
      } else {
        state.phase = 'finished';
      }
      return { internalState: state, publicState: this.toPublicState(state) };
    }

    return { internalState: state, publicState: this.toPublicState(state) };
  },
};
