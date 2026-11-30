#!/bin/sh
# 部署适配脚本：在远程构建环境安装依赖、构建前端与后端，并组装运行时产物 dist/。
# 注意：末尾会执行 npm prune --omit=dev，会移除本地 node_modules 中的开发依赖，
# 请勿在本地开发环境直接运行；日常构建请用 `npm run build`。
set -eu

export NPM_CONFIG_REGISTRY='https://registry.npmjs.org/'
# 抓取用的浏览器只在本机运行，构建环境不要下载 Chromium
export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD='1'

rm -rf dist
npm ci --registry='https://registry.npmjs.org/'
npm run build
npm prune --omit=dev

mkdir -p dist/web
cp -R src/web/dist dist/web/dist
cp -R data dist/
cp package.json run.sh dist/
cp -R node_modules dist/node_modules
# workspace 链接指向仓库源码目录，运行时不需要；复制后移除，
# 避免构建产物里出现悬空符号链接（$dist/node_modules/@agent-everything）。
rm -rf dist/node_modules/@agent-everything
chmod 755 dist/run.sh
