export interface PriceCalculationInput {
  unitPriceInPaise: number;
  quantity: number;
  discountPercent?: number;
  discountFlatInPaise?: number;
  gstRatePercent?: number;
  platformFeePercent?: number;
  gatewayFeePercent?: number;
}

export interface PriceBreakdown {
  baseAmountInPaise: number;
  discountInPaise: number;
  taxableAmountInPaise: number;
  gstAmountInPaise: number;
  totalPayableInPaise: number;
  platformFeeInPaise: number;
  gatewayFeeInPaise: number;
  organizerNetShareInPaise: number;
}

/**
 * Calculates transparent registration pricing and settlement split in integer paise.
 * Distinguishes attendee payable, GST, payment gateway fee, platform fee, and organizer share.
 */
export function calculateRegistrationPricing(input: PriceCalculationInput): PriceBreakdown {
  if (input.unitPriceInPaise < 0 || input.quantity < 1) {
    throw new Error('Invalid unit price or quantity');
  }

  const baseAmountInPaise = input.unitPriceInPaise * input.quantity;
  let discountInPaise = 0;

  if (input.discountPercent && input.discountPercent > 0) {
    discountInPaise = Math.round((baseAmountInPaise * Math.min(input.discountPercent, 100)) / 100);
  } else if (input.discountFlatInPaise && input.discountFlatInPaise > 0) {
    discountInPaise = Math.min(input.discountFlatInPaise, baseAmountInPaise);
  }

  const taxableAmountInPaise = Math.max(0, baseAmountInPaise - discountInPaise);
  const gstRate = input.gstRatePercent ?? 18;
  const gstAmountInPaise = Math.round((taxableAmountInPaise * gstRate) / 100);
  const totalPayableInPaise = taxableAmountInPaise + gstAmountInPaise;

  const platformFeeRate = input.platformFeePercent ?? 3;
  const gatewayFeeRate = input.gatewayFeePercent ?? 2;

  const platformFeeInPaise =
    totalPayableInPaise === 0 ? 0 : Math.round((taxableAmountInPaise * platformFeeRate) / 100);
  const gatewayFeeInPaise =
    totalPayableInPaise === 0 ? 0 : Math.round((totalPayableInPaise * gatewayFeeRate) / 100);

  const organizerNetShareInPaise = Math.max(
    0,
    totalPayableInPaise - gstAmountInPaise - platformFeeInPaise - gatewayFeeInPaise,
  );

  return {
    baseAmountInPaise,
    discountInPaise,
    taxableAmountInPaise,
    gstAmountInPaise,
    totalPayableInPaise,
    platformFeeInPaise,
    gatewayFeeInPaise,
    organizerNetShareInPaise,
  };
}

export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(rupees);
}
