# MedNexa Events

India-first B2B SaaS / B2B2C Medical Conference Management Platform built with **TypeScript** (`Next.js` + `NestJS` + `Prisma`) and **PostgreSQL**.

## Monorepo Structure

```text
MedNexa/
├── apps/
│   ├── api/                 # NestJS REST API (/api/v1), Prisma ORM, PostgreSQL schema & seed
│   └── web/                 # Next.js App Router (Public Discovery, Doctor, Organizer, Check-in, Admin)
├── packages/
│   └── shared/              # Shared TypeScript enums, Zod schemas, GST/fee pricing & state machines
├── docs/
│   ├── BRD-SRS.md           # Functional requirements, business rules & acceptance criteria
│   ├── ARCHITECTURE-DB.md   # System architecture, tenant isolation & PostgreSQL ERD
│   └── API-SPEC.md          # Versioned REST endpoints & security contracts
└── .env.example             # Environment template
```

## Quick Start with Docker Compose

Run PostgreSQL 18, the NestJS API (auto-pushing the Prisma schema and seeding UAT data), and the Next.js frontend in one command:

```bash
docker compose up --build
```

- **Web App**: http://localhost:3000
- **API**: http://localhost:4000/api/v1
- **Swagger / OpenAPI**: http://localhost:4000/api/docs

## Quick Start (Local PostgreSQL 18)

1. **Create environment files**:
   Copy `.env.example` to `.env` at the repo root and `apps/api/.env` (with your PostgreSQL 18 credentials), and ensure database `mednexa_events` exists in PostgreSQL:
   ```sql
   CREATE DATABASE mednexa_events;
   ```
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Generate Prisma client, push/migrate schema & seed UAT data**:
   ```bash
   npm run db:generate
   npm run db:migrate -- --name init
   npm run db:seed
   ```
4. **Run tests & start servers**:
   ```bash
   npm test
   npm run dev:api   # http://localhost:4000/api/v1 (Swagger: /api/docs)
   npm run dev:web   # http://localhost:3000
   ```

## Seeded Demo Credentials (Password: `MedNexa@2026`)
- **Super Admin**: `admin@mednexa.in`
- **Organizer Admin (Verified ISCC)**: `organizer@cardiosoc.in`
- **Doctor / Attendee**: `dr.ananya@mednexa.in`
- **Check-in Staff**: `desk@cardiosoc.in`
