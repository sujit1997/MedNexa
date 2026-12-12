import {
  ConferenceStatus,
  OrganizationVerificationStatus,
  RefundStatus,
  RegistrationStatus,
} from './enums';

const ORG_TRANSITIONS: Record<OrganizationVerificationStatus, OrganizationVerificationStatus[]> = {
  [OrganizationVerificationStatus.PENDING_SUBMISSION]: [
    OrganizationVerificationStatus.UNDER_REVIEW,
  ],
  [OrganizationVerificationStatus.UNDER_REVIEW]: [
    OrganizationVerificationStatus.VERIFIED,
    OrganizationVerificationStatus.CORRECTION_REQUESTED,
    OrganizationVerificationStatus.REJECTED,
  ],
  [OrganizationVerificationStatus.CORRECTION_REQUESTED]: [
    OrganizationVerificationStatus.UNDER_REVIEW,
  ],
  [OrganizationVerificationStatus.VERIFIED]: [
    OrganizationVerificationStatus.SUSPENDED,
  ],
  [OrganizationVerificationStatus.REJECTED]: [
    OrganizationVerificationStatus.UNDER_REVIEW,
  ],
  [OrganizationVerificationStatus.SUSPENDED]: [
    OrganizationVerificationStatus.VERIFIED,
  ],
};

const CONFERENCE_TRANSITIONS: Record<ConferenceStatus, ConferenceStatus[]> = {
  [ConferenceStatus.DRAFT]: [ConferenceStatus.SUBMITTED, ConferenceStatus.ARCHIVED],
  [ConferenceStatus.SUBMITTED]: [
    ConferenceStatus.APPROVED,
    ConferenceStatus.CORRECTION_REQUESTED,
    ConferenceStatus.DRAFT,
  ],
  [ConferenceStatus.CORRECTION_REQUESTED]: [
    ConferenceStatus.SUBMITTED,
    ConferenceStatus.DRAFT,
  ],
  [ConferenceStatus.APPROVED]: [
    ConferenceStatus.PUBLISHED,
    ConferenceStatus.CANCELLED,
  ],
  [ConferenceStatus.PUBLISHED]: [
    ConferenceStatus.CANCELLED,
    ConferenceStatus.ARCHIVED,
  ],
  [ConferenceStatus.CANCELLED]: [ConferenceStatus.ARCHIVED],
  [ConferenceStatus.ARCHIVED]: [],
};

const REFUND_TRANSITIONS: Record<RefundStatus, RefundStatus[]> = {
  [RefundStatus.REQUESTED]: [RefundStatus.APPROVED, RefundStatus.REJECTED],
  [RefundStatus.APPROVED]: [RefundStatus.PROCESSING, RefundStatus.COMPLETED, RefundStatus.FAILED],
  [RefundStatus.REJECTED]: [],
  [RefundStatus.PROCESSING]: [RefundStatus.COMPLETED, RefundStatus.FAILED],
  [RefundStatus.COMPLETED]: [],
  [RefundStatus.FAILED]: [RefundStatus.PROCESSING, RefundStatus.COMPLETED],
};

export function canTransitionOrganizationStatus(
  from: OrganizationVerificationStatus,
  to: OrganizationVerificationStatus,
): boolean {
  return ORG_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionConferenceStatus(
  from: ConferenceStatus,
  to: ConferenceStatus,
): boolean {
  return CONFERENCE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionRefundStatus(from: RefundStatus, to: RefundStatus): boolean {
  return REFUND_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isRegistrationEligibleForTicket(status: RegistrationStatus): boolean {
  return status === RegistrationStatus.CONFIRMED;
}
