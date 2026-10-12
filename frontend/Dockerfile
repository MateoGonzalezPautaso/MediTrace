# Some dev dependencies (jsdom, vitest) require Node ^22.22.2.
FROM node:22.22.2-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173

# Same command docker-compose.yml uses; --host exposes Vite outside the container.
CMD ["npm", "run", "dev", "--", "--host"]
