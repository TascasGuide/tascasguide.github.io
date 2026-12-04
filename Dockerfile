# syntax=docker/dockerfile:1

# Builds the guide. Also the image the compose "migrate" service runs the migrations from.
FROM node:24-alpine AS build
WORKDIR /app
RUN npm install -g pnpm@10
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# The reviews API address and key come from .env.production. Pass COMMUNITY_URL to point the
# page somewhere else (docker-compose.yml points it at the local API).
ARG COMMUNITY_URL=""
ARG COMMUNITY_KEY=""
RUN if [ -n "$COMMUNITY_URL" ]; then \
      export VITE_COMMUNITY_URL="$COMMUNITY_URL" VITE_COMMUNITY_KEY="$COMMUNITY_KEY"; \
    fi; \
    pnpm build

# Serves the static files as a non-root user on port 8080.
FROM nginxinc/nginx-unprivileged:1.29-alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
