# MedNexa Events — BRD & SRS (Release 1 MVP Specification)

## 1. Business Objectives
Replace fragmented medical conference operations (Google Forms, spreadsheets, WhatsApp groups, manual UPI verification, email abstract handling, and manual certificates) with a unified, tenant-isolated platform tailored for Indian medical associations, hospitals, medical colleges, and conference organizers.

## 2. Release 1 MVP Functional Requirements

| ID | Module | Requirement | Acceptance Criteria |
| --- | --- | --- | --- |
| **FR-AUTH-01** | Auth & Identity | Email/mobile registration, OTP verification, JWT login | Self-registration never sets `credentialsVerified = true`. Suspended accounts cannot log in. |
| **FR-ORG-01** | Organization Onboarding | Register association/hospital/college/event company with GSTIN, PAN, and bank summary | Organization enters `UNDER_REVIEW`; Super Admin decision (`VERIFIED`, `CORRECTION_REQUESTED`, `REJECTED`) records mandatory reason & `AuditLog`. |
| **FR-CONF-01** | Conference Lifecycle | Create, edit, submit, approve, and publish conferences | Unverified organizations cannot submit or publish events. Unpublished drafts never appear on public search/sitemap. |
| **FR-DISC-01** | Public Discovery | Search by keyword, specialty, city, mode, open registration; SEO `/events/[slug]` | Only `PUBLISHED` conferences appear. All timestamps stored UTC and rendered in `Asia/Kolkata` (IST). |
| **FR-REG-01** | Registration & Ticketing | Individual/group registration, member/early-bird pricing, coupons, DPDP consent | Atomic seat reservation prevents overselling under concurrency. Tickets issue **only** when registration reaches `CONFIRMED`. |
| **FR-PAY-01** | Payments & Ledger | Order creation, webhook processing, GST invoice, refund workflow | Duplicate `(provider, eventId)` webhooks are idempotent. Pending payments never issue tickets. Approved refunds revoke QR tickets (`REVOKED`) and release seats. |
| **FR-CHK-01** | Event-Day Check-in | QR scan, manual lookup, multi-counter concurrency safety, live stats | Duplicate scans return `DUPLICATE_SCAN` with original timestamp/counter. Cancelled/refunded/unpaid tickets are rejected. |

## 3. Non-Functional Requirements
- **Tenant Isolation**: Every organization-scoped query verifies `OrganizationMember` membership or `SUPER_ADMIN` role.
- **Immutability**: `Transaction` and `AuditLog` rows are append-only; adjustments use separate entries.
- **DPDP Act 2023 Compliance**: Explicit `ConsentRecord` captured at registration before processing personal/professional details.
- **CME Compliance**: Events display CME accreditation notices only when `cmeAuthorized = true` with organizer-provided council reference.
