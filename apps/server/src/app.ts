import os from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { Server as SocketIOServer } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@partybox/shared';
import { getAllGameManifests } from './registry.js';
import { RoomManager, type RoomManagerOptions } from './core/roomManager.js';

export interface PartyServerInstance {
  fastify: FastifyInstance;
  io: SocketIOServer<ClientToServerEvents, ServerToClientEvents>;
  roomManager: RoomManager;
  listen: (port: number, host?: string) => Promise<string>;
  close: () => Promise<void>;
}

export function getLanAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

export async function createPartyServer(
  options: RoomManagerOptions = {},
): Promise<PartyServerInstance> {
  const fastify = Fastify({ logger: false });
  await fastify.register(cors, {
    origin: true,
    credentials: true,
  });

  const io = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(fastify.server, {
    cors: {
      origin: true,
      credentials: true,
    },
    pingInterval: 10_000,
    pingTimeout: 20_000,
    maxHttpBufferSize: 512 * 1024,
  });

  const roomManager = new RoomManager(
    {
      emitRoomState: (roomCode, snapshot) => {
        io.to(roomCode).emit('room:state', snapshot);
      },
      emitGameViewToSocket: (socketId, payload) => {
        io.to(socketId).emit('game:view', payload);
      },
      emitGameStream: (roomCode, payload, excludeSocketId) => {
        if (excludeSocketId) {
          const senderSocket = io.sockets.sockets.get(excludeSocketId);
          if (senderSocket) {
            senderSocket.to(roomCode).emit('game:stream', payload);
            return;
          }
        }
        io.to(roomCode).emit('game:stream', payload);
      },
      emitGameResults: (roomCode, results) => {
        io.to(roomCode).emit('game:results', results);
      },
      emitChatMessage: (roomCode, message) => {
        io.to(roomCode).emit('social:chat', message);
      },
      emitReaction: (roomCode, reaction) => {
        io.to(roomCode).emit('social:react', reaction);
      },
      emitKicked: (socketId, reason) => {
        io.to(socketId).emit('room:kicked', { reason });
      },
      joinSocketRoom: (socketId, roomCode) => {
        io.sockets.sockets.get(socketId)?.join(roomCode);
      },
      leaveSocketRoom: (socketId, roomCode) => {
        io.sockets.sockets.get(socketId)?.leave(roomCode);
      },
    },
    options,
  );

  fastify.get('/api/health', async () => ({
    ok: true,
    rooms: roomManager.getRoomCount(),
    games: getAllGameManifests().length,
    serverTime: Date.now(),
  }));

  fastify.get('/api/games', async () => ({
    games: getAllGameManifests(),
  }));

  fastify.get('/api/network', async () => ({
    lanIps: getLanAddresses(),
  }));

  io.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      const res = roomManager.createRoom(socket.id, payload?.profile, payload?.gameId);
      ack?.(res);
    });

    socket.on('room:join', (payload, ack) => {
      const res = roomManager.joinRoom(
        socket.id,
        payload?.roomCode ?? '',
        payload?.profile,
        payload?.sessionToken,
      );
      ack?.(res);
    });

    socket.on('room:leave', (ack) => {
      ack?.(roomManager.leaveRoom(socket.id));
    });

    socket.on('room:updateProfile', (payload, ack) => {
      ack?.(roomManager.updateProfile(socket.id, payload?.profile));
    });

    socket.on('room:selectGame', (payload, ack) => {
      ack?.(roomManager.selectGame(socket.id, payload?.gameId ?? ''));
    });

    socket.on('room:updateConfig', (payload, ack) => {
      ack?.(roomManager.updateConfig(socket.id, payload?.patch ?? {}));
    });

    socket.on('room:toggleReady', (ack) => {
      ack?.(roomManager.toggleReady(socket.id));
    });

    socket.on('room:kick', (payload, ack) => {
      ack?.(roomManager.kickPlayer(socket.id, payload?.targetPlayerId ?? ''));
    });

    socket.on('room:startGame', (ack) => {
      ack?.(roomManager.startGame(socket.id));
    });

    socket.on('room:playAgain', (ack) => {
      ack?.(roomManager.startGame(socket.id));
    });

    socket.on('room:returnToLobby', (ack) => {
      ack?.(roomManager.returnToLobby(socket.id));
    });

    socket.on('social:chat', (payload, ack) => {
      ack?.(roomManager.handleChat(socket.id, payload?.text ?? ''));
    });

    socket.on('social:react', (payload) => {
      roomManager.handleReaction(socket.id, payload?.emoji ?? '');
    });

    socket.on('game:action', (payload, ack) => {
      ack?.(roomManager.handleGameAction(socket.id, payload?.action));
    });

    socket.on('game:stream', (payload) => {
      roomManager.handleGameStream(socket.id, payload?.data);
    });

    socket.on('time:ping', (ack) => {
      ack?.({ serverTime: Date.now() });
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });

  return {
    fastify,
    io,
    roomManager,
    listen: async (port, host = '0.0.0.0') => {
      return fastify.listen({ port, host });
    },
    close: async () => {
      roomManager.destroyAll();
      await io.close();
      await fastify.close();
    },
  };
}
