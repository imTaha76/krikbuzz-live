FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci && npx prisma generate
COPY . .
RUN npm run build
FROM build AS verify
RUN mkdir -p /etc/postgresql-common && echo 'create_main_cluster = false' > /etc/postgresql-common/createcluster.conf
RUN apt-get update && apt-get install -y --no-install-recommends redis-server postgresql-15 && rm -rf /var/lib/apt/lists/*
USER node
RUN sed 's/\r$//' tests/gate.sh > /tmp/gate && sh /tmp/gate

FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/server ./server
COPY --from=build /app/dist ./dist
COPY --from=verify /tmp/verification.json ./dist/verification.json
COPY start.sh ./start.sh
USER node
EXPOSE 3000
CMD ["node","server/index.js"]



