import { z } from 'zod';
import {
  AttendeeCategory,
  ConferenceCategory,
  ConferenceMode,
  OrganizationType,
} from './enums';

export const registerUserSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  mobile: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  password: z.string().min(8).max(100),
  roleIntent: z.enum(['DOCTOR', 'ORGANIZER']).default('DOCTOR'),
  medicalRegistrationNo: z.string().max(60).optional(),
  specialty: z.string().max(80).optional(),
  city: z.string().max(80).optional(),
  state: z.string().max(80).optional(),
});

export const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(1),
});

export const createOrganizationSchema = z.object({
  name: z.string().min(3).max(160),
  type: z.nativeEnum(OrganizationType),
  addressLine1: z.string().min(3).max(200),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  pincode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  authorizedRepName: z.string().min(2).max(120),
  authorizedRepDesignation: z.string().min(2).max(100),
  authorizedRepEmail: z.string().email(),
  authorizedRepMobile: z.string().regex(/^[6-9]\d{9}$/),
  gstin: z
    .string()
    .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}Z[A-Z\d]{1}$/, 'Invalid GSTIN format')
    .optional()
    .or(z.literal('')),
  pan: z
    .string()
    .regex(/^[A-Z]{5}\d{4}[A-Z]{1}$/, 'Invalid PAN format')
    .optional()
    .or(z.literal('')),
  bankAccountName: z.string().max(120).optional(),
  bankAccountNumberLast4: z.string().max(4).optional(),
  bankIfsc: z.string().max(15).optional(),
});

export const createConferenceSchema = z.object({
  title: z.string().min(5).max(180),
  slug: z
    .string()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain lowercase letters, numbers, and hyphens only')
    .optional(),
  shortDescription: z.string().min(10).max(300),
  description: z.string().min(20).max(10000),
  specialty: z.string().min(2).max(80),
  category: z.nativeEnum(ConferenceCategory),
  mode: z.nativeEnum(ConferenceMode),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  venueName: z.string().max(160).optional(),
  venueAddress: z.string().max(300).optional(),
  timezone: z.string().default('Asia/Kolkata'),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  registrationOpensAt: z.string().datetime(),
  registrationClosesAt: z.string().datetime(),
  refundPolicyText: z.string().min(10).max(3000),
  cancellationDeadlineHours: z.number().int().min(0).max(720).default(72),
  cmeAuthorized: z.boolean().default(false),
  cmeAccreditationNote: z.string().max(240).optional(),
});

export const createTicketCategorySchema = z.object({
  name: z.string().min(2).max(100),
  attendeeCategory: z.nativeEnum(AttendeeCategory),
  description: z.string().max(300).optional(),
  priceInPaise: z.number().int().min(0),
  earlyBirdPriceInPaise: z.number().int().min(0).optional(),
  earlyBirdEndsAt: z.string().datetime().optional(),
  memberPriceInPaise: z.number().int().min(0).optional(),
  gstRatePercent: z.number().min(0).max(28).default(18),
  seatLimit: z.number().int().min(1).max(50000),
  isWorkshopAddon: z.boolean().default(false),
  isComplimentary: z.boolean().default(false),
});

export const createRegistrationSchema = z.object({
  conferenceId: z.string().uuid(),
  ticketCategoryId: z.string().uuid(),
  quantity: z.number().int().min(1).max(20).default(1),
  couponCode: z.string().max(40).optional(),
  isAssociationMember: z.boolean().default(false),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'DPDP privacy & event terms consent is required' }),
  }),
  attendees: z
    .array(
      z.object({
        fullName: z.string().min(2).max(120),
        email: z.string().email(),
        mobile: z.string().regex(/^[6-9]\d{9}$/),
        category: z.nativeEnum(AttendeeCategory),
        institution: z.string().max(150).optional(),
        medicalRegistrationNo: z.string().max(60).optional(),
        specialty: z.string().max(80).optional(),
      }),
    )
    .min(1)
    .max(20),
});
