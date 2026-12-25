FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server.js apps.js lock.js ./
RUN mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production
CMD ["node", "server.js"]
