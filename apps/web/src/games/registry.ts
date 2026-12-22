import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { GameManifest } from '@partybox/shared';
import type { ClientGameModule, ClientGameProps } from '@partybox/game-sdk';
import { spyUndercoverManifest } from '@partybox/game-spy-undercover/manifest';
import { drawGuessManifest } from '@partybox/game-draw-guess/manifest';
import { partyTriviaManifest } from '@partybox/game-party-trivia/manifest';

export interface RegisteredClientGame {
  manifest: GameManifest;
  Board: LazyExoticComponent<ComponentType<ClientGameProps<any, any>>>;
}

function lazyBoard(loader: () => Promise<{ default: ClientGameModule<any, any> }>) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod.default.GameBoard };
  });
}

// Register all client-side game cartridges here.
// Each game UI is lazy-loaded so adding dozens of games keeps the initial mobile bundle tiny.
export const CLIENT_GAME_CATALOG: RegisteredClientGame[] = [
  {
    manifest: spyUndercoverManifest,
    Board: lazyBoard(() => import('@partybox/game-spy-undercover/client')),
  },
  {
    manifest: drawGuessManifest,
    Board: lazyBoard(() => import('@partybox/game-draw-guess/client')),
  },
  {
    manifest: partyTriviaManifest,
    Board: lazyBoard(() => import('@partybox/game-party-trivia/client')),
  },
];

export const CLIENT_GAME_MAP = new Map<string, RegisteredClientGame>(
  CLIENT_GAME_CATALOG.map((entry) => [entry.manifest.id, entry]),
);

export function getClientGame(gameId: string): RegisteredClientGame | undefined {
  return CLIENT_GAME_MAP.get(gameId);
}
