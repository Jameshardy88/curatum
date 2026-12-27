# Build stage: install everything and build the app.
FROM node:22-bookworm-slim AS build
WORKDIR /app
# Tools to compile the database driver if no ready-made copy exists for this machine.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# Run stage: just what is needed to run it.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3001 \
    DATA_DIR=/data \
    TZ=Europe/London
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY package.json server.js ./
VOLUME /data
EXPOSE 3001
CMD ["node", "server.js"]
