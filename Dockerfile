FROM node:22-alpine

WORKDIR /app

# 安装系统原生 ffmpeg（用于配音裁剪静音、拼接与 -16 LUFS 响度统一；在腾讯云优先走内网镜像）
RUN if wget -q --spider -T 3 http://mirrors.tencentyun.com/alpine/; then \
      sed -i -E 's|https?://[^/]+/(alpine/)?|http://mirrors.tencentyun.com/alpine/|g' /etc/apk/repositories; \
    fi && \
    apk add --no-cache ffmpeg

ARG NPM_REGISTRY=
COPY package.json package-lock.json ./
RUN if [ -n "$NPM_REGISTRY" ]; then npm config set registry "$NPM_REGISTRY"; fi && \
    npm ci --omit=dev && \
    npm cache clean --force

COPY server ./server
COPY admin ./admin
COPY public ./public
COPY stories ./stories
COPY scripts ./scripts

RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

ENV NODE_ENV=production
ENV PORT=4317
ENV HOST=0.0.0.0
ENV STORY_DATA=/app/data

EXPOSE 4317

CMD ["node", "server/index.mjs"]
