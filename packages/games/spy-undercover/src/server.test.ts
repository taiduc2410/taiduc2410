import { describe, expect, it, vi } from 'vitest';
import type { GamePlayer, ServerGameContext } from '@partybox/game-sdk';
import { spyUndercoverServer } from './server.js';

function createMockCtx() {
  let now = 1_000_000;
  const ctx: ServerGameContext = {
    roomCode: 'TEST',
    now: () => now,
    random: () => 0.1,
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
  { id: 'p3', name: 'Chi', avatarId: 'panda', connected: true },
  { id: 'p4', name: 'Dũng', avatarId: 'frog', connected: true },
];

describe('spyUndercoverServer', () => {
  it('enforces strict hidden-information projection before game finishes', () => {
    const { ctx } = createMockCtx();
    const config = spyUndercoverServer.validateConfig({ spyCount: 1, spyLastChance: true });
    const state = spyUndercoverServer.init(PLAYERS, config, ctx);

    const spyId = Object.entries(state.roles).find(([, r]) => r === 'spy')![0];
    const civId = Object.entries(state.roles).find(([, r]) => r === 'civilian')![0];

    const spyView = spyUndercoverServer.getViewForPlayer(state, spyId);
    const civView = spyUndercoverServer.getViewForPlayer(state, civId);
    const specView = spyUndercoverServer.getViewForPlayer(state, null);

    expect(spyView.myWord).toBe(state.pair.spy);
    expect(civView.myWord).toBe(state.pair.civilian);
    expect(spyView.myWord).not.toBe(civView.myWord);
    expect(specView.myWord).toBeNull();
    expect(spyView.revealAll).toBeNull();
    expect(civView.revealAll).toBeNull();
  });

  it('plays through reveal -> discuss -> vote -> spy last-chance win', () => {
    const { ctx } = createMockCtx();
    const config = spyUndercoverServer.validateConfig({ spyCount: 1, spyLastChance: true });
    const state = spyUndercoverServer.init(PLAYERS, config, ctx);

    // Everyone confirms word -> automatically enters discuss
    for (const p of PLAYERS) {
      expect(spyUndercoverServer.onAction(state, p.id, { type: 'confirm_word' }, ctx).ok).toBe(true);
    }
    expect(state.phase).toBe('discuss');

    // Submit clue & vote ready (majority = 2 of 4)
    expect(
      spyUndercoverServer.onAction(state, 'p1', { type: 'submit_clue', text: 'Món nước ngon' }, ctx).ok,
    ).toBe(true);
    spyUndercoverServer.onAction(state, 'p1', { type: 'ready_vote' }, ctx);
    spyUndercoverServer.onAction(state, 'p2', { type: 'ready_vote' }, ctx);
    expect(state.phase).toBe('vote');

    // Civilians catch the spy
    const spyId = Object.entries(state.roles).find(([, r]) => r === 'spy')![0];
    const civilians = PLAYERS.filter((p) => p.id !== spyId);
    for (const civ of civilians) {
      expect(
        spyUndercoverServer.onAction(state, civ.id, { type: 'cast_vote', targetId: spyId }, ctx).ok,
      ).toBe(true);
    }
    // Spy votes for first civilian
    spyUndercoverServer.onAction(state, spyId, { type: 'cast_vote', targetId: civilians[0]!.id }, ctx);

    expect(state.phase).toBe('spy_guess');

    // Spy steals win by guessing civilian word without accents
    const asciiWord = state.pair.civilian
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd');
    const guessRes = spyUndercoverServer.onAction(
      state,
      spyId,
      { type: 'spy_guess', word: asciiWord },
      ctx,
    );
    expect(guessRes.ok).toBe(true);
    expect(state.phase).toBe('finished');
    expect(state.winnerFaction).toBe('spy');
    expect(ctx.finishGame).toHaveBeenCalledTimes(1);

    const results = spyUndercoverServer.getResults(state, PLAYERS);
    expect(results.winnerIds).toEqual([spyId]);
  });

  it('handles tie vote without eliminating anyone', () => {
    const { ctx } = createMockCtx();
    const config = spyUndercoverServer.validateConfig({ spyCount: 1 });
    const state = spyUndercoverServer.init(PLAYERS, config, ctx);

    spyUndercoverServer.onPhaseTimeout(state, ctx); // reveal -> discuss
    spyUndercoverServer.onPhaseTimeout(state, ctx); // discuss -> vote
    expect(state.phase).toBe('vote');

    // 2 votes on p1, 2 votes on p2 -> tie
    spyUndercoverServer.onAction(state, 'p1', { type: 'cast_vote', targetId: 'p2' }, ctx);
    spyUndercoverServer.onAction(state, 'p3', { type: 'cast_vote', targetId: 'p2' }, ctx);
    spyUndercoverServer.onAction(state, 'p2', { type: 'cast_vote', targetId: 'p1' }, ctx);
    spyUndercoverServer.onAction(state, 'p4', { type: 'cast_vote', targetId: 'p1' }, ctx);

    expect(state.phase).toBe('round_result');
    expect(state.lastElimination?.isTie).toBe(true);
    expect(state.aliveIds).toHaveLength(4);
  });
});
