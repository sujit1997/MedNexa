# Multi-stage Dockerfile for MedNexa Events NestJS API + Prisma
FROM node:22-alpine AS base
WORKDIR /app

RUN apk add --no-cache openssl

# Copy workspace manifests
COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --workspace=@mednexa/shared --workspace=@mednexa/api --include-workspace-root

# Copy source code
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Build shared package, generate Prisma client, and build NestJS API + compiled seed
RUN npm run build --workspace=packages/shared \
  && npm run prisma:generate --workspace=apps/api \
  && npm run build --workspace=apps/api

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

# Push schema, run idempotent seed, and start API
CMD ["sh", "-c", "npx prisma db push --schema=apps/api/prisma/schema.prisma --skip-generate && node apps/api/dist/prisma/seed.js && node apps/api/dist/src/main.js"]
