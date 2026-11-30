# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN useradd --system --uid 10001 bridge && mkdir -p /app/data && chown -R bridge /app/data
USER bridge
ENV PORT=8090 DB_PATH=/app/data/bridge.db
EXPOSE 8090
CMD ["npx", "tsx", "src/main.ts"]
