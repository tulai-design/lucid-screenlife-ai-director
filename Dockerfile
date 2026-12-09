FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.20.0 --activate

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

ARG VITE_UMAMI_SCRIPT_URL=""
ARG VITE_UMAMI_WEBSITE_ID=""
ARG VITE_UMAMI_DOMAINS=""
ARG VITE_UMAMI_HOST_URL=""

ENV VITE_UMAMI_SCRIPT_URL=${VITE_UMAMI_SCRIPT_URL}
ENV VITE_UMAMI_WEBSITE_ID=${VITE_UMAMI_WEBSITE_ID}
ENV VITE_UMAMI_DOMAINS=${VITE_UMAMI_DOMAINS}
ENV VITE_UMAMI_HOST_URL=${VITE_UMAMI_HOST_URL}

RUN pnpm build

FROM nginx:1.27-alpine AS runtime

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/40-inject-umami.sh /docker-entrypoint.d/40-inject-umami.sh
RUN chmod +x /docker-entrypoint.d/40-inject-umami.sh
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
