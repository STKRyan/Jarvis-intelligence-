# Multi-stage production image for the TypeScript + Vite + Express application.
FROM node:22-bookworm-slim AS build
WORKDIR /app

RUN corepack enable && corepack prepare yarn@1.22.22 --activate
COPY package.json ./
RUN yarn install --non-interactive

COPY . .
ENV NODE_ENV=production
RUN yarn build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

RUN corepack enable && corepack prepare yarn@1.22.22 --activate
COPY package.json ./
RUN yarn install --production --non-interactive

COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/dist ./dist

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["yarn", "start"]
