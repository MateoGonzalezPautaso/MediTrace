# Some dev dependencies (jsdom, vitest) require Node ^22.22.2.
FROM node:22.22.2-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund \
    && sha256sum package.json package-lock.json > node_modules/.meditrace-dependencies.sha256

COPY . .

EXPOSE 5173

# Same command docker-compose.yml uses; --host exposes Vite outside the container.
CMD ["sh", "scripts/start.sh", "npm", "run", "dev", "--", "--host"]
