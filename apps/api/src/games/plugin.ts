import type { ActiveGameState, GameClientAction, GameId, Participant } from '@adda/shared';

export interface SecretEmit {
  participantId: string;
  payload: { choices?: string[]; assignedWord?: string };
}

export interface GameActionResult<TInternal> {
  internalState: TInternal;
  publicState: ActiveGameState;
  secrets?: SecretEmit[];
  systemNotice?: string;
}

export interface GameEnginePlugin<TInternal = unknown> {
  readonly id: GameId;
  readonly label: string;
  createInitialState(participants: Participant[]): {
    internalState: TInternal;
    publicState: ActiveGameState;
    secrets?: SecretEmit[];
  };
  toPublicState(internalState: TInternal, viewerId?: string): ActiveGameState;
  handleAction(
    internalState: TInternal,
    actor: Participant,
    action: GameClientAction,
    allParticipants: Participant[],
  ): GameActionResult<TInternal>;
  onParticipantLeave?(
    internalState: TInternal,
    leftId: string,
    remaining: Participant[],
  ): GameActionResult<TInternal> | null;
}
