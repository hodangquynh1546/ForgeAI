# syntax=docker/dockerfile:1
# The ForgeAI web app behind the single-domain gateway (deploy/staging): the SPA calls /api (Core) and /wh (Work module)
# on its own origin, so VITE_BACKEND_URL is empty.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV VITE_BACKEND_URL="" VITE_WORKHUB_PROXY=/wh
RUN npm run build

FROM nginx:1.27-alpine
# nginx's image renders /etc/nginx/templates/*.template with envsubst at start (CORE_UPSTREAM, WORK_UPSTREAM, BRIDGE_UPSTREAM).
COPY deploy/gateway.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
ENV CORE_UPSTREAM=core:8000 WORK_UPSTREAM=work:8080 BRIDGE_UPSTREAM=bridge:8090
EXPOSE 80
