# The two images of the production setup, see compose.yaml. Build from the repository's root:
# docker build -f infra/Dockerfile --target server .

FROM node:24-alpine AS build
WORKDIR /folio
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm build:server && pnpm build

# The API, the sync server, the worker and the migrations. They differ only in their command.
FROM node:24-alpine AS server
LABEL app=folio
ENV NODE_ENV=production
WORKDIR /folio/server
COPY --from=build /folio/dist /folio
USER node
CMD ["node", "main.mjs"]

# The app's files, and the only part that the internet can reach.
FROM caddy:2.11-alpine AS web
LABEL app=folio
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /folio/apps/web/dist /srv
