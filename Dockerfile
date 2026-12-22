FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/server/package.json ./apps/server/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/game-sdk/package.json ./packages/game-sdk/package.json
COPY packages/content-vn/package.json ./packages/content-vn/package.json
COPY packages/game-ui/package.json ./packages/game-ui/package.json
COPY packages/games/spy-undercover/package.json ./packages/games/spy-undercover/package.json
COPY packages/games/draw-guess/package.json ./packages/games/draw-guess/package.json
COPY packages/games/party-trivia/package.json ./packages/games/party-trivia/package.json
RUN npm ci
COPY packages ./packages
COPY apps/server ./apps/server
RUN npm run build -w @partybox/server

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/apps/server/package.json ./apps/server/package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/server/dist ./apps/server/dist
EXPOSE 3001
CMD ["node", "apps/server/dist/index.js"]
