import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  GameStreamPayload,
  GameViewPayload,
  RoomJoinResponse,
  RoomSnapshot,
  ServerToClientEvents,
} from '@partybox/shared';
import { createPartyServer, type PartyServerInstance } from './app.js';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(socket: TestSocket, event: keyof ServerToClientEvents, predicate?: (data: T) => boolean): Promise<T> {
  return new Promise((resolve) => {
    const handler = (data: T) => {
      if (!predicate || predicate(data)) {
        socket.off(event, handler as never);
        resolve(data);
      }
    };
    socket.on(event, handler as never);
  });
}

describe('PartyBox Realtime Server Integration', () => {
  let server: PartyServerInstance | null = null;
  const openSockets: TestSocket[] = [];

  async function connectClient(url: string): Promise<TestSocket> {
    const sock: TestSocket = createClient(url, {
      transports: ['websocket'],
      forceNew: true,
    });
    openSockets.push(sock);
    await new Promise<void>((resolve, reject) => {
      sock.once('connect', () => resolve());
      sock.once('connect_error', reject);
    });
    return sock;
  }

  afterEach(async () => {
    for (const s of openSockets) s.disconnect();
    openSockets.length = 0;
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('supports room create/join, reconnect with sessionToken, host migration, spectator join, and game switching', async () => {
    server = await createPartyServer({ reconnectGraceMs: 5_000, hostMigrateMs: 2_000 });
    const address = await server.listen(0, '127.0.0.1');

    const host = await connectClient(address);
    const p2 = await connectClient(address);

    // 1. Host creates room with Party Trivia
    const created = await new Promise<RoomJoinResponse>((resolve) => {
      host.emit(
        'room:create',
        { profile: { name: 'Minh', avatarId: 'fox' }, gameId: 'party-trivia' },
        resolve,
      );
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const roomCode = created.roomCode;
    expect(roomCode).toHaveLength(4);

    // 2. Player 2 joins
    const joined = await new Promise<RoomJoinResponse>((resolve) => {
      p2.emit(
        'room:join',
        { roomCode, profile: { name: 'Linh', avatarId: 'cat' } },
        resolve,
      );
    });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    // 3. Host configures short 3-question game & starts
    await new Promise((resolve) => {
      host.emit('room:updateConfig', { patch: { questionCount: 3 } }, resolve);
    });

    const p2ViewPromise = waitForEvent<GameViewPayload>(p2, 'game:view');
    const started = await new Promise<{ ok: boolean }>((resolve) => {
      host.emit('room:startGame', (res) => resolve(res));
    });
    expect(started.ok).toBe(true);

    const firstView = await p2ViewPromise;
    expect(firstView.gameId).toBe('party-trivia');
    expect(firstView.phase).toBe('question');

    // 4. Player 3 joins mid-game as spectator
    const p3 = await connectClient(address);
    const specJoined = await new Promise<RoomJoinResponse>((resolve) => {
      p3.emit(
        'room:join',
        { roomCode, profile: { name: 'Nam', avatarId: 'panda' } },
        resolve,
      );
    });
    expect(specJoined.ok).toBe(true);
    if (!specJoined.ok) return;
    expect(specJoined.snapshot.players.find((p) => p.id === specJoined.playerId)?.isSpectator).toBe(true);
    expect(specJoined.gameView?.gameId).toBe('party-trivia');

    // Spectator cannot submit game actions
    const specActionRes = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      p3.emit('game:action', { action: { type: 'answer', optionIndex: 0 } }, (res) => resolve(res));
    });
    expect(specActionRes.ok).toBe(false);

    // 5. Player 2 disconnects & reconnects using sessionToken
    p2.disconnect();
    await new Promise((r) => setTimeout(r, 80));

    const p2Reconnected = await connectClient(address);
    const rejoinRes = await new Promise<RoomJoinResponse>((resolve) => {
      p2Reconnected.emit(
        'room:join',
        {
          roomCode,
          profile: { name: 'Linh', avatarId: 'cat' },
          sessionToken: joined.sessionToken,
        },
        resolve,
      );
    });
    expect(rejoinRes.ok).toBe(true);
    if (!rejoinRes.ok) return;
    expect(rejoinRes.playerId).toBe(joined.playerId);
    expect(rejoinRes.gameView?.gameId).toBe('party-trivia');

    // 6. Host returns to lobby & switches game to Draw & Guess
    const lobbyStatePromise = waitForEvent<RoomSnapshot>(
      p2Reconnected,
      'room:state',
      (snap) => snap.status === 'lobby',
    );
    await new Promise((resolve) => host.emit('room:returnToLobby', resolve));
    const lobbySnap = await lobbyStatePromise;
    expect(lobbySnap.players.find((p) => p.id === specJoined.playerId)?.isSpectator).toBe(false);

    await new Promise((resolve) => host.emit('room:selectGame', { gameId: 'draw-guess' }, resolve));
    const drawViewPromise = waitForEvent<GameViewPayload>(
      host,
      'game:view',
      (v) => v.gameId === 'draw-guess' && v.phase === 'choose_word',
    );
    const startedDraw = await new Promise<{ ok: boolean }>((resolve) => {
      host.emit('room:startGame', (res) => resolve(res));
    });
    expect(startedDraw.ok).toBe(true);

    // 6b. Verify low-latency game:stream relays drawing delta to non-drawer without echoing to drawer
    const drawView = await drawViewPromise;
    const viewData = drawView.view as { currentDrawerId: string };
    const drawerSock =
      viewData.currentDrawerId === created.playerId
        ? host
        : viewData.currentDrawerId === joined.playerId
          ? p2Reconnected
          : p3;
    const watcherSock = drawerSock === host ? p2Reconnected : host;

    await new Promise((resolve) =>
      drawerSock.emit('game:action', { action: { type: 'choose_word', index: 0 } }, resolve),
    );

    let drawerReceivedEcho = false;
    drawerSock.on('game:stream', () => {
      drawerReceivedEcho = true;
    });

    const streamPromise = waitForEvent<GameStreamPayload>(watcherSock, 'game:stream');
    drawerSock.emit('game:stream', {
      data: {
        type: 'stroke_delta',
        id: 'st-live',
        color: '#ef4444',
        size: 8,
        points: [
          [0.1, 0.1],
          [0.2, 0.25],
        ],
      },
    });
    const receivedStream = await streamPromise;
    expect(receivedStream.gameId).toBe('draw-guess');
    expect((receivedStream.payload as { type: string; id: string }).id).toBe('st-live');
    await new Promise((r) => setTimeout(r, 40));
    expect(drawerReceivedEcho).toBe(false);

    // 7. Host leaves room -> Host Migration transfers host to Linh
    const migratedPromise = waitForEvent<RoomSnapshot>(
      p2Reconnected,
      'room:state',
      (snap) => snap.players.some((p) => p.id === joined.playerId && p.isHost),
    );
    await new Promise((resolve) => host.emit('room:leave', resolve));
    const migrated = await migratedPromise;
    expect(migrated.players.find((p) => p.id === joined.playerId)?.isHost).toBe(true);
  });
});
