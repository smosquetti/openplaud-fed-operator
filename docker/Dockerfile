# openplaud-fed-operator — operator web console (Next.js standalone)
#
# Build with the PROJECT ROOT as context:
#   docker build -f docker/Dockerfile -t openplaud-fed-operator .
#
# NEXT_PUBLIC_* values are inlined into the client bundle at BUILD time, so
# pass them as build args when they differ from the defaults (which mirror
# .env.example):
#   docker build -f docker/Dockerfile \
#     --build-arg NEXT_PUBLIC_XMPP_WS_URL=ws://<ejabberd-host>:5280/websocket \
#     -t openplaud-fed-operator .
#
# API_BASE_URL is read by the server-side proxy at RUNTIME, so set it per
# container instead of baking it in:
#   docker run -p 3000:3000 -e API_BASE_URL=http://<api-host>:8080/api/v1 \
#     openplaud-fed-operator
#
# Inside a docker network, "localhost" no longer means the host. Reach the
# Kotlin API and ejabberd via the Docker bridge, e.g.
#   -e API_BASE_URL=http://host.docker.internal:8080/api/v1
#   --build-arg NEXT_PUBLIC_XMPP_WS_URL=ws://host.docker.internal:5280/websocket
# (or via container names if both run in the same compose network).

FROM node:24-alpine AS builder
WORKDIR /app

ARG NEXT_PUBLIC_XMPP_DOMAIN=localhost
ARG NEXT_PUBLIC_XMPP_SERVICE=conference
ARG NEXT_PUBLIC_XMPP_WS_URL=ws://xmpp.localtest.me:8080/ws/websocket
ENV NEXT_PUBLIC_XMPP_DOMAIN=${NEXT_PUBLIC_XMPP_DOMAIN} \
    NEXT_PUBLIC_XMPP_SERVICE=${NEXT_PUBLIC_XMPP_SERVICE} \
    NEXT_PUBLIC_XMPP_WS_URL=${NEXT_PUBLIC_XMPP_WS_URL}

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# The standalone server ships its own pruned production node_modules;
# only the static assets live outside it.
RUN cp -r .next/standalone /out

FROM node:24-alpine
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    API_BASE_URL=http://localhost:8080/api/v1
WORKDIR /app
COPY --from=builder /out ./
COPY --from=builder /app/.next/static .next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000)).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server.js"]
