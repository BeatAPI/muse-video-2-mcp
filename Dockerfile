FROM node:22-alpine
WORKDIR /app
COPY package*.json tsconfig.json ./
COPY src ./src
COPY configs ./configs
COPY server.json ./
RUN npm ci && npm run build
ENTRYPOINT ["node", "dist/index.js"]
