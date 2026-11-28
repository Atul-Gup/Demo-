FROM node:24-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-liberation fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
COPY web ./web
ENV HOST=0.0.0.0 DATA_DIR=/data NODE_ENV=production
EXPOSE 8080
CMD ["npx", "tsx", "src/server.ts"]
