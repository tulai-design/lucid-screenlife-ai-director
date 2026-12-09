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

RUN pnpm build && pnpm build:server \
    && find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.json' -o -name '*.svg' \) \
       -size +1024c -exec sh -c 'for asset do gzip -c "$asset" > "$asset.gz"; done' sh {} +

FROM node:22-alpine3.24 AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=80 \
    DIRECTOR_AI_CONFIG_DIR=/home/node/.config/screenlife-ai-director \
    CHROME_BIN=/usr/bin/chromium \
    FFMPEG_BIN=/usr/bin/ffmpeg \
    DIRECTOR_CONTAINER_RENDER=1
RUN apk add --no-cache chromium ffmpeg font-dejavu font-wqy-zenhei font-noto-emoji \
    && install -d -m 700 -o node -g node /home/node/.config /home/node/.cache /home/node/.config/screenlife-ai-director

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-ssr ./dist-ssr
COPY --from=builder /app/package.json ./
COPY docker/stage-fonts.conf /etc/fonts/local.conf
RUN fc-cache -f

USER node
EXPOSE 80
CMD ["node", "dist-ssr/production.js"]
