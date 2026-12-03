# syntax=docker/dockerfile:1.7
# Build cache: dependencies are only re-installed when package.json/package-lock.json change,
# npm downloads and the Next.js build cache survive between builds (BuildKit cache mounts).
FROM node:22-alpine AS base
RUN apk add --no-cache openssl libc6-compat
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
# without scripts: the postinstall "prisma generate" needs the schema and runs in the build stage;
# only the Prisma engines need their download script
RUN --mount=type=cache,target=/root/.npm \
    npm ci --ignore-scripts --no-audit --no-fund && npm rebuild @prisma/engines

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Type checking happens in CI; skipping it here saves time and memory on small servers.
# Re-enable with: docker compose build --build-arg TYPECHECK=1
ARG TYPECHECK=0
# One build worker keeps the peak at about 1.2 GB instead of 1.5+ GB – enough for a 2 GB server
# that keeps running database and app while building. More: --build-arg BUILD_WORKERS=3
ARG BUILD_WORKERS=1
RUN --mount=type=cache,target=/app/.next/cache \
    npx prisma generate \
    && NEXT_SKIP_TYPECHECK=$([ "$TYPECHECK" = "1" ] && echo 0 || echo 1) NEXT_BUILD_CPUS=$BUILD_WORKERS npm run build

FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 UPLOAD_DIR=/data/uploads
# Prisma CLI for running migrations on start (npm cache stays out of the image)
RUN --mount=type=cache,target=/root/.npm \
    npm install -g --no-audit --no-fund prisma@7.10.1 \
    && addgroup -S app && adduser -S app -G app && mkdir -p /data/uploads && chown -R app:app /data
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/prisma ./prisma
# where the Prisma CLI finds schema, migrations and the database address (DATABASE_URL)
COPY --from=build --chown=app:app /app/prisma.config.ts ./prisma.config.ts
COPY --chown=app:app docker/entrypoint.sh /entrypoint.sh
USER app
EXPOSE 3000
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
