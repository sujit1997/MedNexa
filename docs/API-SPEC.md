# MedNexa Events — REST API Specification (`/api/v1`)

Interactive OpenAPI/Swagger docs are served by the NestJS API at `GET /api/docs`.

## Authentication (`/api/v1/auth`)
- `POST /auth/register` — Register Doctor or Organizer user (Zod validated)
- `POST /auth/login` — Login via email or 10-digit mobile; returns JWT access token & refresh token
- `POST /auth/otp/request` & `POST /auth/otp/verify` — Request/verify 6-digit OTP
- `GET /auth/me` — Get authenticated user, profile & organization memberships
- `PATCH /auth/profile` — Update professional details (`credentialsVerified` remains protected)

## Organizations (`/api/v1/organizations`)
- `POST /organizations` — Create organization & onboard representative (status -> `UNDER_REVIEW`)
- `GET /organizations/mine` — List caller's organizations & verification history
- `POST /organizations/:id/documents` — Attach verification document metadata
- `PATCH /organizations/:id/review` *(SUPER_ADMIN)* — Verify, request correction, reject, or suspend

## Conferences (`/api/v1/conferences`)
- `GET /conferences` — Public discovery with `q`, `specialty`, `city`, `state`, `mode`, `openOnly`, `featured`
- `GET /conferences/slug/:slug` — Public SEO detail page (`PUBLISHED` only)
- `GET /conferences/sitemap` — Published conference slugs for sitemap generation
- `GET /conferences/organizer/list` — Organizer-scoped conference list
- `POST /conferences/organization/:organizationId` — Create draft conference
- `POST /conferences/:id/tickets`, `POST /conferences/:id/coupons`, `POST /conferences/:id/agenda`, `POST /conferences/:id/speakers`
- `POST /conferences/:id/submit` — Submit for Super Admin approval (requires `VERIFIED` organization & >=1 ticket category)
- `PATCH /conferences/:id/review` *(SUPER_ADMIN)* — Approve or return for correction
- `POST /conferences/:id/publish` — Publish approved conference live

## Registrations, Payments & Refunds (`/api/v1/registrations`, `/api/v1/payments`)
- `POST /registrations` — Atomic seat reservation, pricing/GST calculation, DPDP consent log, PaymentOrder creation
- `GET /registrations/mine` — Doctor portal registrations, invoices & QR tickets
- `GET /registrations/tickets/:ticketId/qr` — Generate QR code Data URL for active ticket
- `POST /registrations/:id/refund-request` — Request cancellation/refund within conference deadline
- `GET /registrations/conference/:conferenceId/export` — CSV export for organizer
- `POST /payments/webhook` & `POST /payments/simulate` — Idempotent payment webhook processor
- `POST /payments/orders/:registrationId/retry` — Retry failed/pending payment
- `PATCH /payments/refunds/:refundId/review` — Approve/reject refund & revoke tickets
- `GET /payments/conference/:conferenceId/reconciliation` — Gross, GST, fees & organizer net share

## Check-in, Analytics & Super Admin
- `GET /checkin/assigned-conferences`, `POST /checkin/scan`, `GET /checkin/conference/:id/lookup`, `GET /checkin/conference/:id/dashboard`, `GET /checkin/conference/:id/export`
- `GET /analytics/organizer` — Organizer CRM dashboard KPIs
- `GET /admin/overview`, `GET /admin/audit-logs` *(SUPER_ADMIN)*
