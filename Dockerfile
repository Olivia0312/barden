FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates tini \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY server/requirements*.txt ./server/
RUN python3 -m venv .venv && .venv/bin/pip install --no-cache-dir -r server/requirements-cloud.txt
COPY server/music/package*.json ./server/music/
RUN npm --prefix server/music ci --ignore-scripts --omit=dev && npm cache clean --force
COPY server/*.py ./server/
COPY server/vendor/ ./server/vendor/
COPY server/music/*.mjs ./server/music/
COPY scripts/start-cloud.mjs ./scripts/
RUN mkdir -p /app/server/.data && chown -R node:node /app/server/.data
USER node
ENV PORT=10000 PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
EXPOSE 10000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "scripts/start-cloud.mjs"]
