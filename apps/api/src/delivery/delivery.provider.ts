import { Injectable } from '@nestjs/common';
import { DeliveryMode, Prisma } from '@prisma/client';
import { isNonEmptyString, throwApiError } from '../common/errors.js';

export interface DispatchBookingInput {
  mode: DeliveryMode;
  providerKey?: string;
  personnelName?: string;
  personnelPhone?: string;
  partnerName?: string;
  bookingReference?: string;
  trackingReference?: string;
  pickupNotes?: string;
}

export interface PreparedDeliveryBooking {
  mode: DeliveryMode;
  providerKey: string;
  personnelName: string | null;
  personnelPhone: string | null;
  partnerName: string | null;
  bookingReference: string | null;
  trackingReference: string | null;
  pickupNotes: string | null;
  metadata: Prisma.InputJsonValue;
}

export interface DeliveryProviderDescriptor {
  mode: DeliveryMode;
  providerKey: string;
  displayName: string;
  supportsLiveApi: boolean;
  description: string;
  supportedPartners?: string[];
}

export interface DeliveryProviderAdapter {
  readonly descriptor: DeliveryProviderDescriptor;
  prepareBooking(input: DispatchBookingInput, orderNumber: string): PreparedDeliveryBooking;
}

class ManufacturerManagedProvider implements DeliveryProviderAdapter {
  readonly descriptor: DeliveryProviderDescriptor = {
    mode: 'manufacturer_managed',
    providerKey: 'manufacturer_managed',
    displayName: 'Manufacturer-managed fleet',
    supportsLiveApi: false,
    description: 'Fulfilled directly by the manufacturer using assigned delivery personnel.',
  };

  prepareBooking(input: DispatchBookingInput): PreparedDeliveryBooking {
    const personnelName = String(input.personnelName ?? '').trim();
    const personnelPhone = String(input.personnelPhone ?? '').trim();

    if (!isNonEmptyString(personnelName, 2, 120) || !isNonEmptyString(personnelPhone, 6, 32)) {
      throwApiError(
        400,
        'delivery_details_required',
        'Manufacturer-managed delivery requires personnelName and personnelPhone.',
      );
    }

    return {
      mode: 'manufacturer_managed',
      providerKey: this.descriptor.providerKey,
      personnelName,
      personnelPhone,
      partnerName: null,
      bookingReference: input.bookingReference?.trim() || null,
      trackingReference: input.trackingReference?.trim() || null,
      pickupNotes: null,
      metadata: {
        liveApiIntegrated: false,
        integrationType: 'internal_fleet',
      },
    };
  }
}

class RetailerSelfPickupProvider implements DeliveryProviderAdapter {
  readonly descriptor: DeliveryProviderDescriptor = {
    mode: 'retailer_pickup',
    providerKey: 'retailer_pickup',
    displayName: 'Retailer self-pickup',
    supportsLiveApi: false,
    description: 'Retailer collects the order directly from the allocated production unit.',
  };

  prepareBooking(input: DispatchBookingInput, orderNumber: string): PreparedDeliveryBooking {
    const bookingReference = input.bookingReference?.trim() || `PKP-${orderNumber}`;
    const pickupNotes = input.pickupNotes?.trim() || 'Ready for retailer self-pickup at allocated production unit.';

    return {
      mode: 'retailer_pickup',
      providerKey: this.descriptor.providerKey,
      personnelName: input.personnelName?.trim() || null,
      personnelPhone: input.personnelPhone?.trim() || null,
      partnerName: null,
      bookingReference,
      trackingReference: input.trackingReference?.trim() || bookingReference,
      pickupNotes,
      metadata: {
        liveApiIntegrated: false,
        integrationType: 'self_pickup',
      },
    };
  }
}

class ManualThirdPartyDeliveryProvider implements DeliveryProviderAdapter {
  readonly descriptor: DeliveryProviderDescriptor = {
    mode: 'third_party',
    providerKey: 'manual_third_party',
    displayName: 'Third-party logistics (Manual MVP booking)',
    supportsLiveApi: false,
    description:
      'Provider-independent manual booking and reference workflow for third-party logistics (e.g., Porter, Rapido, local carriers). Live API integration requires partner credentials.',
    supportedPartners: ['Porter', 'Rapido', 'Delhivery', 'Shadowfax', 'Local Cold-Chain Carrier'],
  };

  prepareBooking(input: DispatchBookingInput): PreparedDeliveryBooking {
    const partnerName = String(input.partnerName ?? '').trim();
    if (!isNonEmptyString(partnerName, 2, 120)) {
      throwApiError(
        400,
        'delivery_details_required',
        'Third-party delivery requires partnerName (e.g., Porter, Rapido, or local carrier).',
      );
    }

    return {
      mode: 'third_party',
      providerKey: input.providerKey?.trim() || this.descriptor.providerKey,
      personnelName: null,
      personnelPhone: null,
      partnerName,
      bookingReference: input.bookingReference?.trim() || null,
      trackingReference: input.trackingReference?.trim() || null,
      pickupNotes: input.pickupNotes?.trim() || null,
      metadata: {
        liveApiIntegrated: false,
        integrationType: 'manual_third_party_booking',
        note: 'Manual booking reference recorded for MVP. Ready for future Porter/Rapido API adapter.',
      },
    };
  }
}

@Injectable()
export class DeliveryProviderRegistry {
  private readonly adapters: Map<DeliveryMode, DeliveryProviderAdapter>;

  constructor() {
    this.adapters = new Map<DeliveryMode, DeliveryProviderAdapter>([
      ['manufacturer_managed', new ManufacturerManagedProvider()],
      ['retailer_pickup', new RetailerSelfPickupProvider()],
      ['third_party', new ManualThirdPartyDeliveryProvider()],
    ]);
  }

  listProviders(): DeliveryProviderDescriptor[] {
    return Array.from(this.adapters.values()).map((adapter) => adapter.descriptor);
  }

  getAdapter(mode: DeliveryMode): DeliveryProviderAdapter {
    const adapter = this.adapters.get(mode);
    if (!adapter) {
      throwApiError(400, 'validation_failed', `Unsupported delivery mode: ${String(mode)}`);
    }
    return adapter;
  }
}
