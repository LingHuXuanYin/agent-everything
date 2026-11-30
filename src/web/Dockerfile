# agent-everything · 前端（静态站）
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY src/web/package.json ./src/web/
COPY src/backend/package.json ./src/backend/
RUN npm ci

COPY data ./data
COPY src ./src
RUN npm run build --workspace=@agent-everything/web

FROM nginx:alpine
RUN rm /etc/nginx/conf.d/default.conf
COPY src/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/src/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
