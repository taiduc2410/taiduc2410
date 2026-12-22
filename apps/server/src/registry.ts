import type { GameManifest } from '@partybox/shared';
import type { ServerGameModule } from '@partybox/game-sdk';
import { spyUndercoverServer } from '@partybox/game-spy-undercover/server';
import { drawGuessServer } from '@partybox/game-draw-guess/server';
import { partyTriviaServer } from '@partybox/game-party-trivia/server';

// Register all server-side game cartridges here.
// Adding a new game to the platform only requires importing and adding it to this list.
const REGISTERED_GAMES: ServerGameModule<any, any, any, any>[] = [
  spyUndercoverServer,
  drawGuessServer,
  partyTriviaServer,
];

export const SERVER_GAME_MAP = new Map<string, ServerGameModule<any, any, any, any>>(
  REGISTERED_GAMES.map((game) => [game.manifest.id, game]),
);

export const DEFAULT_GAME_ID = REGISTERED_GAMES[0]!.manifest.id;

export function getServerGame(gameId: string): ServerGameModule<any, any, any, any> | undefined {
  return SERVER_GAME_MAP.get(gameId);
}

export function getAllGameManifests(): GameManifest[] {
  return REGISTERED_GAMES.map((g) => g.manifest);
}
