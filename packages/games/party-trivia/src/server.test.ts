import { describe, expect, it, vi } from 'vitest';
import type { GamePlayer, ServerGameContext } from '@partybox/game-sdk';
import { partyTriviaServer } from './server.js';

function createMockCtx() {
  let now = 2_000_000;
  const ctx: ServerGameContext = {
    roomCode: 'TRIV',
    now: () => now,
    random: () => 0.3,
    setPhaseTimeout: vi.fn(),
    broadcastViews: vi.fn(),
    broadcastStream: vi.fn(),
    sendSystemMessage: vi.fn(),
    finishGame: vi.fn(),
  };
  return {
    ctx,
    advanceTime: (ms: number) => {
      now += ms;
    },
  };
}

const PLAYERS: GamePlayer[] = [
  { id: 'p1', name: 'An', avatarId: 'fox', connected: true },
  { id: 'p2', name: 'Bình', avatarId: 'cat', connected: true },
];

describe('partyTriviaServer', () => {
  it('hides correctIndex during question phase and scores speed + streaks accurately', () => {
    const { ctx, advanceTime } = createMockCtx();
    const config = partyTriviaServer.validateConfig({ questionCount: 3, questionSeconds: 15 });
    const state = partyTriviaServer.init(PLAYERS, config, ctx);

    for (let qIdx = 0; qIdx < 3; qIdx++) {
      expect(state.phase).toBe('question');
      const viewBefore = partyTriviaServer.getViewForPlayer(state, 'p1');
      expect(viewBefore.correctIndex).toBeNull();
      expect(viewBefore.explanation).toBeNull();

      const correctIdx = state.questions[qIdx]!.correctIndex;
      const wrongIdx = (correctIdx + 1) % 4;

      // p1 answers fast & correctly; p2 answers slower & wrongly
      expect(partyTriviaServer.onAction(state, 'p1', { type: 'answer', optionIndex: correctIdx }, ctx).ok).toBe(true);
      advanceTime(4000);
      expect(partyTriviaServer.onAction(state, 'p2', { type: 'answer', optionIndex: wrongIdx }, ctx).ok).toBe(true);

      // Auto-reveals once everyone answered
      expect(state.phase).toBe('reveal');
      const viewReveal = partyTriviaServer.getViewForPlayer(state, 'p1');
      expect(viewReveal.correctIndex).toBe(correctIdx);
      expect(viewReveal.explanation).toBeTruthy();

      // Advance to next question
      partyTriviaServer.onPhaseTimeout(state, ctx);
    }

    expect(state.phase).toBe('finished');
    expect(ctx.finishGame).toHaveBeenCalledTimes(1);
    expect(state.scores.p1).toBeGreaterThan(250);
    expect(state.scores.p2).toBe(0);
    expect(state.bestStreaks.p1).toBe(3);

    const results = partyTriviaServer.getResults(state, PLAYERS);
    expect(results.winnerIds).toEqual(['p1']);
  });
});
