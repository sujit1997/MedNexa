import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRegistrationPricing,
  canTransitionConferenceStatus,
  canTransitionOrganizationStatus,
  ConferenceStatus,
  isRegistrationEligibleForTicket,
  OrganizationVerificationStatus,
  RegistrationStatus,
} from '../index';

test('calculateRegistrationPricing computes GST, platform fee, gateway fee, and organizer share accurately', () => {
  const result = calculateRegistrationPricing({
    unitPriceInPaise: 500000, // ₹5,000
    quantity: 2, // ₹10,000
    discountPercent: 10, // ₹1,000 discount -> ₹9,000 taxable
    gstRatePercent: 18, // ₹1,620 GST -> ₹10,620 payable
    platformFeePercent: 3, // ₹270
    gatewayFeePercent: 2, // ₹212
  });

  assert.equal(result.baseAmountInPaise, 1000000);
  assert.equal(result.discountInPaise, 100000);
  assert.equal(result.taxableAmountInPaise, 900000);
  assert.equal(result.gstAmountInPaise, 162000);
  assert.equal(result.totalPayableInPaise, 1062000);
  assert.equal(result.platformFeeInPaise, 27000);
  assert.equal(result.gatewayFeeInPaise, 21240);
  assert.equal(result.organizerNetShareInPaise, 851760);
});

test('organization verification state transitions enforce Workflow A rules', () => {
  assert.equal(
    canTransitionOrganizationStatus(
      OrganizationVerificationStatus.PENDING_SUBMISSION,
      OrganizationVerificationStatus.UNDER_REVIEW,
    ),
    true,
  );
  assert.equal(
    canTransitionOrganizationStatus(
      OrganizationVerificationStatus.PENDING_SUBMISSION,
      OrganizationVerificationStatus.VERIFIED,
    ),
    false,
  );
  assert.equal(
    canTransitionOrganizationStatus(
      OrganizationVerificationStatus.UNDER_REVIEW,
      OrganizationVerificationStatus.CORRECTION_REQUESTED,
    ),
    true,
  );
});

test('conference lifecycle enforces DRAFT -> SUBMITTED -> APPROVED -> PUBLISHED', () => {
  assert.equal(
    canTransitionConferenceStatus(ConferenceStatus.DRAFT, ConferenceStatus.PUBLISHED),
    false,
  );
  assert.equal(
    canTransitionConferenceStatus(ConferenceStatus.APPROVED, ConferenceStatus.PUBLISHED),
    true,
  );
});

test('ticket eligibility only allows CONFIRMED registrations', () => {
  assert.equal(isRegistrationEligibleForTicket(RegistrationStatus.CONFIRMED), true);
  assert.equal(isRegistrationEligibleForTicket(RegistrationStatus.PENDING_PAYMENT), false);
  assert.equal(isRegistrationEligibleForTicket(RegistrationStatus.CANCELLED), false);
  assert.equal(isRegistrationEligibleForTicket(RegistrationStatus.REFUNDED), false);
});
