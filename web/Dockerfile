# Build context: repository root. docker build -f web/Dockerfile .
FROM node:22-slim
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app/web

COPY web/package.json web/package-lock.json ./
RUN npm ci

COPY web/ ./
COPY data/out/cards.json data/out/champions.json /app/data/out/

# Public variables are baked into the client bundle at build time.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_NPS_SRC
ARG NEXT_PUBLIC_NPS_SURVEY
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "start"]
