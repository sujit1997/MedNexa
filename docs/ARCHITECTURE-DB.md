# MedNexa Events — System Architecture & PostgreSQL Design

## 1. Modular Monolith Architecture
- **Frontend (`apps/web`)**: Next.js App Router + React + TypeScript + Tailwind CSS serving Public Discovery, Doctor Portal, Organizer CRM, Check-in Interface, and Super Admin CRM.
- **Backend (`apps/api`)**: NestJS + TypeScript + Prisma ORM exposing versioned `/api/v1` REST endpoints with OpenAPI/Swagger documentation at `/api/docs`.
- **Shared Kernel (`packages/shared`)**: Single source of truth for enums, Zod validation schemas, INR paise pricing/GST splits, and Workflow A/B/F state transition guards.

## 2. Database Entity Relationship Overview (PostgreSQL)

```mermaid
erDiagram
    User ||--o| UserProfile : has
    User ||--o{ OrganizationMember : belongs_to
    Organization ||--o{ OrganizationMember : has
    Organization ||--o{ OrganizationDocument : uploads
    Organization ||--o{ Conference : owns
    Conference ||--o{ TicketCategory : defines
    Conference ||--o{ Coupon : offers
    Conference ||--o{ Registration : receives
    TicketCategory ||--o{ Registration : priced_by
    Registration ||--o{ RegistrationAttendee : lists
    RegistrationAttendee ||--o| Ticket : issued
    Registration ||--o{ PaymentOrder : billed_via
    PaymentOrder ||--o{ Transaction : immutable_ledger
    Registration ||--o| Invoice : generates
    Registration ||--o{ RefundRequest : requests
    Ticket ||--o{ CheckinRecord : scanned_at
```

## 3. Critical Concurrency & Integrity Controls
1. **Seat Reservation**: `TicketCategory` updates use conditional atomic updates (`seatsReserved <= seatLimit - quantity`) inside PostgreSQL transactions.
2. **Webhook Idempotency**: `WebhookEvent` enforces `@@unique([provider, eventId])` inside the same database transaction that confirms registration and generates HMAC-SHA256 signed QR tokens.
3. **Check-in Atomicity**: `Ticket` transitions `ACTIVE -> CHECKED_IN` via conditional `updateMany` inside a transaction so simultaneous counter scans cannot both succeed.

## 4. Planned Release 2–4 Schema Extensions
- **Release 2 (Scientific)**: `abstracts`, `abstract_authors`, `abstract_files`, `reviewer_assignments`, `abstract_reviews`, `abstract_decisions`, `certificate_templates`, `certificates`, `certificate_revocations`.
- **Release 3 (Commercial)**: `sponsorship_packages`, `sponsor_bookings`, `booths`, `exhibitors`, `sponsor_deliverables`.
- **Release 4 (Ecosystem)**: `associations`, `membership_plans`, `association_members`, `doctor_connections`.
