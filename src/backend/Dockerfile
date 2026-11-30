# agent-everything · 数据 API
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY src/web/package.json ./src/web/
COPY src/backend/package.json ./src/backend/
RUN npm ci

COPY tsconfig.server.json ./
COPY data ./data
COPY src ./src
RUN npm run build --workspace=@agent-everything/backend

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY src/web/package.json ./src/web/
COPY src/backend/package.json ./src/backend/
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist/server ./server
COPY data ./data

EXPOSE 3001
CMD ["node", "server/backend/index.js"]
