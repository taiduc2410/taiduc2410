import { describe, expect, it, vi } from 'vitest';
import type { GamePlayer, ServerGameContext } from '@partybox/game-sdk';
import { drawGuessServer } from './server.js';

function createMockCtx() {
  let now = 1_000_000;
  const ctx: ServerGameContext = {
    roomCode: 'DRAW',
    now: () => now,
    random: () => 0.25,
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
];

describe('drawGuessServer', () => {
  it('streams stroke deltas without full view rebroadcast and matches accent-insensitive Vietnamese guesses', () => {
    const { ctx } = createMockCtx();
    const config = drawGuessServer.validateConfig({ rounds: 1, drawSeconds: 60 });
    const state = drawGuessServer.init(PLAYERS, config, ctx);

    const drawerId = state.currentDrawerId;
    const guessers = PLAYERS.filter((p) => p.id !== drawerId);

    // Only drawer sees wordChoices
    expect(drawGuessServer.getViewForPlayer(state, drawerId).wordChoices).toHaveLength(3);
    expect(drawGuessServer.getViewForPlayer(state, guessers[0]!.id).wordChoices).toBeNull();

    // Drawer chooses first word
    const chosenWord = state.wordChoices[0]!;
    expect(drawGuessServer.onAction(state, drawerId, { type: 'choose_word', index: 0 }, ctx).ok).toBe(true);
    expect(state.phase).toBe('drawing');

    // Secret word visible to drawer, hidden from guessers
    expect(drawGuessServer.getViewForPlayer(state, drawerId).secretWord).toBe(chosenWord);
    expect(drawGuessServer.getViewForPlayer(state, guessers[0]!.id).secretWord).toBeNull();
    expect(drawGuessServer.getViewForPlayer(state, guessers[0]!.id).maskedHint).toContain('_');

    // Stream incremental stroke deltas -> merges into 1 stroke, excludes drawer, NO full broadcastViews!
    const viewsBeforeStream = (ctx.broadcastViews as ReturnType<typeof vi.fn>).mock.calls.length;
    drawGuessServer.onStream?.(
      state,
      drawerId,
      { type: 'stroke_delta', id: 's1', color: '#111827', size: 8, points: [[0.1, 0.2], [0.2, 0.3]] },
      ctx,
    );
    drawGuessServer.onStream?.(
      state,
      drawerId,
      { type: 'stroke_delta', id: 's1', color: '#111827', size: 8, points: [[0.3, 0.4], [0.4, 0.5]] },
      ctx,
    );

    expect(state.strokes).toHaveLength(1);
    expect(state.strokes[0]!.points).toHaveLength(4);
    expect(state.strokeSeq).toBe(2);
    expect((ctx.broadcastViews as ReturnType<typeof vi.fn>).mock.calls.length).toBe(viewsBeforeStream);
    expect(ctx.broadcastStream).toHaveBeenCalledTimes(2);
    expect(ctx.broadcastStream).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'stroke_delta', id: 's1', seq: 2 }),
      { excludePlayerId: drawerId },
    );

    // Non-drawer stream is strictly ignored
    drawGuessServer.onStream?.(state, guessers[0]!.id, { type: 'clear' }, ctx);
    expect(state.strokes).toHaveLength(1);

    // First guesser submits accent-insensitive answer
    const asciiAnswer = chosenWord
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase();

    expect(
      drawGuessServer.onAction(state, guessers[0]!.id, { type: 'guess', text: asciiAnswer }, ctx).ok,
    ).toBe(true);
    expect(state.guessedPlayerIds).toContain(guessers[0]!.id);
    expect(state.scores[guessers[0]!.id]).toBeGreaterThan(0);
    expect(state.scores[drawerId]).toBeGreaterThan(0);

    // Second guesser guesses right -> turn completes early into turn_reveal
    expect(
      drawGuessServer.onAction(state, guessers[1]!.id, { type: 'guess', text: chosenWord }, ctx).ok,
    ).toBe(true);
    expect(state.phase).toBe('turn_reveal');
  });
});
