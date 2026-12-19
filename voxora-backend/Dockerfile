# --- Build stage ---
FROM node:22-slim AS builder

WORKDIR /app

# Copy workspace packages first for better layer caching
COPY packages/protocol/package*.json ./packages/protocol/
COPY packages/shared/package*.json ./packages/shared/
COPY voxora-backend/package*.json ./voxora-backend/

RUN npm --prefix packages/protocol install --include=dev --no-audit --no-fund \
  && npm --prefix packages/shared install --include=dev --no-audit --no-fund \
  && npm --prefix voxora-backend ci --include=dev --no-audit --no-fund

# Copy sources
COPY packages/protocol ./packages/protocol
COPY packages/shared ./packages/shared
COPY voxora-backend/tsconfig.json ./voxora-backend/
COPY voxora-backend/src ./voxora-backend/src

# Build shared packages and backend, then copy SQL migrations into dist/
RUN npm --prefix packages/protocol run build \
  && npm --prefix packages/shared run build \
  && npm --prefix voxora-backend run build \
  && mkdir -p voxora-backend/dist/db/migrations \
  && cp -r voxora-backend/src/db/migrations/. voxora-backend/dist/db/migrations/

# --- Runtime stage ---
FROM node:22-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

# Create non-root user
RUN groupadd --system voxora && useradd --system --gid voxora voxora

# Copy production manifests & install only production dependencies
COPY packages/protocol/package*.json ./packages/protocol/
COPY packages/shared/package*.json ./packages/shared/
COPY voxora-backend/package*.json ./voxora-backend/

RUN npm --prefix voxora-backend ci --omit=dev && npm cache clean --force

# Copy built artifacts (no TypeScript source needed at runtime)
COPY --from=builder /app/packages/protocol/dist ./packages/protocol/dist
COPY --from=builder /app/packages/protocol/node_modules ./packages/protocol/node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/voxora-backend/dist ./voxora-backend/dist

# Ensure non-root ownership
RUN chown -R voxora:voxora /app

USER voxora
WORKDIR /app/voxora-backend

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/server.js"]
