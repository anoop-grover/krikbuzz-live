# Build from the repository root: docker build -f docker/api.Dockerfile .
FROM node:22-bookworm-slim AS base
# Prisma's migration engine needs OpenSSL, which the slim image leaves out.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages packages
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w @krikbuzz/api -w @krikbuzz/shared --include-workspace-root
COPY prisma prisma
COPY prisma.config.ts ./
COPY apps/api apps/api
RUN npx prisma generate && npm run build -w @krikbuzz/api && npm prune --omit=dev -w @krikbuzz/api --include-workspace-root

FROM base
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Applying migrations is safe when several containers start at once: Prisma takes a database lock.
# `exec` makes Node the main process, so it hears the stop signal and can finish cleanly.
CMD ["sh", "-c", "npx prisma migrate deploy && exec node apps/api/dist/server.js"]
