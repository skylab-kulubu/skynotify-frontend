# One image for sandbox and production: nothing environment-specific is baked
# in at build time. The container reads its settings (see .env.example) when it
# starts, from the environment Dokploy passes to it.

# Node 25 and later ship without Corepack and Yarn: the build stages install this
# pinned Corepack, whose yarn runs the Yarn packageManager names (the same
# release .yarnrc.yml points yarnPath at).
ARG COREPACK_VERSION=0.37.0

FROM node:26.15.1-alpine3.25@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS deps
ARG COREPACK_VERSION
RUN npm install -g corepack@${COREPACK_VERSION} && corepack enable
WORKDIR /app
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/releases .yarn/releases
RUN yarn install --immutable

FROM node:26.15.1-alpine3.25@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder
ARG COREPACK_VERSION
RUN npm install -g corepack@${COREPACK_VERSION} && corepack enable
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# The build's name (ghcr.yml passes the commit SHA), Next.js's deploymentId
# (next.config.ts). Empty for a local `docker build`.
ARG SKYNOTIFY_BUILD_ID=""
ENV SKYNOTIFY_BUILD_ID=${SKYNOTIFY_BUILD_ID}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN yarn build

FROM node:26.15.1-alpine3.25@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# The server needs node alone: npm, corepack and yarn (and the packages npm
# bundles) leave the runtime image.
# The base image still has BusyBox 1.38.0-r9; the apk upgrade takes its security
# fix (CVE-2026-124747, 1.38.0-r12 and later). Drop it once the base image has it.
# It runs after adduser: it adds a system user (klogd) and would shift nextjs's uid.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
    /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-* \
 && addgroup -S nextjs && adduser -S -G nextjs nextjs \
 && apk upgrade --no-cache busybox busybox-binsh ssl_client
COPY --from=builder --chown=nextjs:nextjs /app/public ./public
COPY --from=builder --chown=nextjs:nextjs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nextjs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
# Swarm's start-first deploy keeps the old task until this passes. /api/health
# answers from the process alone (no Keycloak, no SkyNotify API). wget is
# BusyBox's, already in the node Alpine image.
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --start-interval=2s --retries=3 \
  CMD wget -q -T 2 -O /dev/null http://127.0.0.1:3000/api/health || exit 1
# node is PID 1 and Next.js handles SIGTERM itself: it stops accepting
# connections, finishes the requests in flight, then exits (143). Give it a stop
# grace of at least 10 s.
CMD ["node", "server.js"]
