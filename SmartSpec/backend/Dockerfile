# syntax=docker/dockerfile:1
# Lõi ForgeAI (backend SmartSpec). Python workers (OCR/STT) are optional: build with --build-arg WITH_PYTHON=true to
# include them (large image); without them the text/DOCX/AI features still work.
FROM node:22-bookworm-slim
ARG WITH_PYTHON=false
WORKDIR /app
RUN if [ "$WITH_PYTHON" = "true" ]; then \
      apt-get update && apt-get install -y --no-install-recommends python3 python3-pip python3-venv tesseract-ocr ffmpeg \
      && rm -rf /var/lib/apt/lists/*; fi
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts=false && npm i --no-save ts-node typescript @types/node
COPY requirements.txt ./
RUN if [ "$WITH_PYTHON" = "true" ]; then python3 -m venv /venv && /venv/bin/pip install --no-cache-dir -r requirements.txt; fi
COPY . .
RUN useradd --system --uid 10001 core && mkdir -p /app/uploads && chown -R core /app/uploads
USER core
ENV NODE_ENV=production PORT=8000 UPLOADS_PATH=/app/uploads PYTHON_PATH=/venv/bin/python
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s CMD node -e "fetch('http://localhost:8000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npx", "ts-node", "--transpile-only", "executable/command-ingress/main.ts"]
