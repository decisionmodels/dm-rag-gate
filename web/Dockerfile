FROM node:22-alpine

WORKDIR /app

# Copy package manifests first for layer caching
COPY web/package.json web/package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

# Copy web app and eval assets (results.json loaded dynamically if present)
COPY web/ ./
COPY eval/ ./eval/

RUN mkdir -p /data && chown -R node:node /app /data

USER node

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/data

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=4s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null 2>&1 || exit 1

CMD ["node", "server.mjs"]
