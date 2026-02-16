# Base stage
FROM node:20-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

# Dependencies stage
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc* ./
COPY packages/client/package.json ./packages/client/
COPY packages/server/package.json ./packages/server/
COPY shared/package.json ./shared/
RUN pnpm install --frozen-lockfile

# Builder stage
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/client/node_modules ./packages/client/node_modules
COPY --from=deps /app/packages/server/node_modules ./packages/server/node_modules
COPY . .
# Remove any potential stale build artifacts from local environment
RUN find . -name "*.tsbuildinfo" -type f -delete
# Explicit build order to avoid race conditions
RUN pnpm --filter @solbit/shared build
RUN pnpm --filter @solbit/server build
RUN pnpm --filter @solbit/client build
# Prune dependencies for production server (using --legacy for pnpm v10 compatibility)
RUN pnpm deploy --filter=@solbit/server --prod --legacy /app/deploy/server

# Server Runner Stage (Target: server)
FROM node:20-alpine AS server
WORKDIR /app
COPY --from=builder /app/deploy/server ./
ENV PORT=3001
ENV HOST=0.0.0.0
ENV NODE_ENV=production
EXPOSE 3001
CMD ["node", "dist/index.js"]

# Client Runner Stage (Target: client)
FROM nginx:alpine AS client
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/packages/client/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
