# -----------------------------------------------------------------------------
# Multi-stage Dockerfile for Spatial-VisKit (Next.js App Router)
# Targets:
#   - dev  : local development server (`npm run dev` on port 5173)
#   - prod : minimal production standalone server (`node server.js` on port 5173)
# -----------------------------------------------------------------------------

FROM node:22-slim AS deps
WORKDIR /app
COPY package*.json ./
RUN npm install --ignore-scripts

# Development target
FROM deps AS dev
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev"]

# Production build stage
FROM deps AS builder
ENV NEXT_TELEMETRY_DISABLED=1 \
    DOCKER_BUILD=1
COPY . .
RUN npm run build

# Minimal production runtime target
FROM node:22-slim AS prod
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=5173 \
    HOSTNAME=0.0.0.0

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

EXPOSE 5173
CMD ["node", "server.js"]
