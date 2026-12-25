import {
  createIdempotencyKey,
  downloadProtectedFile,
  requestApi,
  requestMultipartApi,
  type AppRole,
} from './api';

async function uploadPrivateFile<T>(path: string, token: string, file: File): Promise<T> {
  if (file.size <= 2 * 1024 * 1024) {
    const form = new FormData();
    form.append('file', file);
    return requestMultipartApi<T>(path, token, form);
  }
  if (file.size > 5 * 1024 * 1024) throw new Error('File must be at most 5 MB.');
  const session = await requestApi<{ id: string; partBytes: number }>('/uploads', token, {
    method: 'POST', body: JSON.stringify({ fileName: file.name, mimeType: file.type, byteSize: file.size }),
  });
  for (let offset = 0, index = 0; offset < file.size; offset += session.partBytes, index++) {
    const bytes = new Uint8Array(await file.slice(offset, offset + session.partBytes).arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    await requestApi(`/uploads/${session.id}/parts/${index}`, token, {
      method: 'PUT', body: JSON.stringify({ base64: btoa(binary) }),
    });
  }
  return requestApi<T>(path, token, { method: 'POST', body: JSON.stringify({ uploadId: session.id }) });
}

export type LiveCategory = {
  id: string;
  name: string;
  slug: string;
  tracksBatches: boolean;
  tracksExpiry: boolean;
};

export type LivePriceTier = {
  id: string;
  variantId: string;
  minQuantity: number;
  unitPricePaise: number;
};

export type LiveUnitAvailability = {
  variantId: string;
  productionUnitId: string;
  isAvailable: boolean;
  productionUnit?: { id: string; name: string; status: string };
};

export type LiveInventoryBatch = {
  id: string;
  variantId: string;
  productionUnitId: string;
  lotCode: string | null;
  manufacturingDate: string | null;
  expiryDate: string | null;
  quantityOnHand: number;
  quantityReserved: number;
  quantityAvailable: number;
  isExpired?: boolean;
  withinAlertLeadTime?: boolean;
  productionUnit?: { id: string; name: string; status: string };
  variant?: {
    id: string;
    sku: string;
    displayName: string;
    saleUnit: string;
    product?: {
      id: string;
      name: string;
      brandName: string;
      categoryId?: string;
      category?: LiveCategory;
      imageUrl?: string | null;
    };
  };
};

export type LiveStockMovement = {
  id: string;
  batchId: string;
  movementType: 'receipt' | 'adjustment' | 'reservation' | 'release' | 'dispatch_deduction';
  onHandDelta: number;
  reservedDelta: number;
  reason: string;
  orderId: string | null;
  createdAt: string;
  actor?: { id: string; fullName: string; email: string; role: string };
  batch?: {
    id: string;
    lotCode: string | null;
    productionUnit?: { id: string; name: string };
    variant?: {
      id: string;
      sku: string;
      displayName: string;
      product?: { id: string; name: string; brandName: string };
    };
  };
};

export type LiveProductVariant = {
  id: string;
  productId: string;
  businessId: string;
  sku: string;
  displayName: string;
  packageDescription: string;
  packageSizeText: string | null;
  saleUnit: string;
  moq: number;
  quantityIncrement: number | null;
  quantityIncrementEnforced?: boolean;
  imageUrl: string | null;
  status: 'active' | 'inactive';
  priceTiers: LivePriceTier[];
  unitAvailabilities: LiveUnitAvailability[];
  inventoryBatches?: LiveInventoryBatch[];
  stockSummary?: {
    totalOnHand: number;
    totalReserved: number;
    totalAvailable: number;
  };
};

export type LiveProduct = {
  id: string;
  businessId: string;
  categoryId: string;
  brandName: string;
  name: string;
  description: string;
  imageUrl: string | null;
  ingredients: string | null;
  allergenInfo: string | null;
  storageNotes: string | null;
  shelfLifeNotes: string | null;
  status: 'draft' | 'published' | 'archived';
  createdAt: string;
  updatedAt: string;
  category: LiveCategory;
  variants: LiveProductVariant[];
};

export type LiveDeliverySettings = {
  businessId?: string;
  chargePaise: number;
  conditionsNote: string | null;
  minimumOrderPaise: number | null;
};

export type LiveComplianceSummary = {
  hasVerifiedFssai: boolean;
  latestStatus: string | null;
  fssaiNumber: string | null;
  licenceType: string | null;
  expiryDate: string | null;
  governmentRegistryVerified: boolean;
};

export type LiveDiscoveryManufacturer = {
  id: string;
  displayName: string;
  legalName: string;
  email: string;
  phone: string;
  submittedDetails: string;
  gstin: string | null;
  fssaiNumber: string | null;
  registeredAddress: {
    line1: string;
    line2?: string | null;
    city: string;
    state: string;
    postalCode: string;
  };
  deliverySettings: LiveDeliverySettings | null;
  complianceSummary: LiveComplianceSummary;
  publishedProductCount?: number;
};

export type LiveDiscoveryVariant = {
  id: string;
  productId: string;
  sku: string;
  displayName: string;
  packageDescription: string;
  packageSizeText: string | null;
  saleUnit: string;
  moq: number;
  quantityIncrement: number | null;
  quantityIncrementEnforced: boolean;
  imageUrl: string | null;
  priceTiers: LivePriceTier[];
  isAvailableAtAnyUnit: boolean;
  availableUnitCount: number;
  availableStock: number;
  earliestExpiryDate: string | null;
  latestManufacturingDate: string | null;
  sampleLotCode: string | null;
};

export type LiveDiscoveryProduct = {
  id: string;
  businessId: string;
  brandName: string;
  name: string;
  description: string;
  imageUrl: string | null;
  ingredients: string | null;
  allergenInfo: string | null;
  storageNotes: string | null;
  shelfLifeNotes: string | null;
  category: LiveCategory;
  manufacturer: LiveDiscoveryManufacturer;
  variants: LiveDiscoveryVariant[];
};

export type LiveCartItem = {
  id: string;
  cartId: string;
  variantId: string;
  quantity: number;
  variant: LiveProductVariant & {
    product: LiveProduct;
  };
};

export type LiveCart = {
  id: string | null;
  manufacturerBusinessId: string | null;
  retailerBranchId: string | null;
  manufacturerBusiness: {
    id: string;
    displayName: string;
    legalName: string;
    manufacturerDeliverySettings: LiveDeliverySettings | null;
  } | null;
  retailerBranch: {
    id: string;
    name: string;
  } | null;
  items: LiveCartItem[];
};

export type LiveCartQuote = {
  manufacturerBusinessId: string;
  retailerBranchId: string | null;
  lines: Array<{
    variantId: string;
    snapshot: {
      productName: string;
      brandName: string;
      variantName: string;
      sku: string;
      packageDescription: string;
      saleUnit: string;
    };
    quantity: number;
    tierMinQuantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
  }>;
  subtotalPaise: number;
  deliveryChargePaise: number;
  deliveryConditionsNote: string | null;
  minimumOrderPaise: number | null;
  taxPaise: number | null;
  totalPaise: number;
  currency: string;
  paymentMethod: 'prepaid' | 'pay_on_delivery' | 'business_credit';
  credit: {
    termsText: string;
    creditLimitPaise: number | null;
    paymentTermDays: number | null;
    outstandingPaise: number;
    projectedOutstandingPaise: number;
    dueDate: string | null;
  } | null;
  simulated: boolean;
};

export type LiveDeliveryEvent = {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  note: string | null;
  createdAt: string;
  actor?: { id: string; fullName: string; role: string };
};

export type LiveDelivery = {
  id: string;
  orderId: string;
  mode: 'manufacturer_managed' | 'retailer_pickup' | 'third_party';
  providerKey: string;
  status: 'not_started' | 'assigned' | 'in_transit' | 'delivered' | 'exception';
  personnelName: string | null;
  personnelPhone: string | null;
  partnerName: string | null;
  bookingReference: string | null;
  trackingReference: string | null;
  pickupNotes: string | null;
  proofOfDeliveryNote: string | null;
  events: LiveDeliveryEvent[];
};

export type LivePaymentTransaction = {
  id: string;
  type: 'record' | 'settle' | 'void';
  amountPaise: number;
  note: string | null;
  createdAt: string;
  actor?: { id: string; fullName: string; role: string };
};

export type LivePayment = {
  id: string;
  orderId: string;
  method: 'prepaid' | 'pay_on_delivery' | 'business_credit';
  status: string;
  amountPaise: number;
  dueDate: string | null;
  simulated: boolean;
  notice?: string;
  transactions: LivePaymentTransaction[];
};

export type LiveInvoice = {
  id: string;
  orderId: string;
  invoiceNumber: string;
  status: 'issued' | 'cancelled';
  sellerSnapshot: Record<string, unknown>;
  buyerSnapshot: Record<string, unknown>;
  lineSnapshot: Array<{
    sku: string;
    productName: string;
    variantName: string;
    saleUnit: string;
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
  }>;
  subtotalPaise: number;
  deliveryChargePaise: number;
  totalPaise: number;
  taxPaise: number | null;
  simulated: boolean;
  issuedAt: string;
  cancelledAt: string | null;
  notice?: string;
};

export type LiveComplaintEvidence = {
  id: string;
  complaintId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  createdAt: string;
};

export type LiveComplaint = {
  id: string;
  orderId: string;
  type: 'damaged' | 'missing' | 'expired';
  description: string;
  status: 'open' | 'in_review' | 'resolved';
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
  order?: {
    id: string;
    orderNumber: string;
    status: string;
    manufacturerBusiness?: { id: string; displayName: string };
    retailerBusiness?: { id: string; displayName: string };
    retailerBranch?: { id: string; name: string };
  };
  reportedBy?: { id: string; fullName: string; email?: string };
  resolvedBy?: { id: string; fullName: string; email?: string } | null;
  evidence: LiveComplaintEvidence[];
};

export type LiveOrder = {
  id: string;
  orderNumber: string;
  status: string;
  statusBeforeCancellation: string | null;
  subtotalPaise: number;
  deliveryChargePaise: number;
  deliveryConditionsSnapshot: string | null;
  minimumOrderPaiseSnapshot: number | null;
  totalPaise: number;
  currency: string;
  rejectionReason: string | null;
  exceptionReason: string | null;
  createdAt: string;
  updatedAt: string;
  retailerBusiness: { id: string; displayName: string; legalName?: string };
  retailerBranch: { id: string; name: string };
  manufacturerBusiness: { id: string; displayName: string; legalName?: string };
  productionUnit: { id: string; name: string } | null;
  placedBy?: { id: string; fullName: string; email: string };
  items: Array<{
    id: string;
    variantId: string;
    productName: string;
    variantName: string;
    sku: string;
    packageDescription: string;
    saleUnit: string;
    quantity: number;
    unitPricePaise: number;
    tierMinQuantity: number;
    lineTotalPaise: number;
  }>;
  statusEvents: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string | null;
    createdAt: string;
    actor?: { id: string; fullName: string; role: string };
  }>;
  payment: LivePayment | null;
  delivery: LiveDelivery | null;
  invoice: LiveInvoice | null;
  stockReservations: Array<{
    id: string;
    quantity: number;
    status: string;
    batch: { id: string; lotCode: string | null; expiryDate: string | null };
  }>;
  complaints: LiveComplaint[];
};

export type LiveDeliveryProvider = {
  mode: 'manufacturer_managed' | 'retailer_pickup' | 'third_party';
  providerKey: string;
  displayName: string;
  supportsLiveApi: boolean;
  description: string;
  supportedPartners?: string[];
};

export type LiveCreditApproval = {
  id: string;
  manufacturerBusinessId: string;
  retailerBusinessId: string;
  status: 'approved' | 'revoked';
  termsText: string;
  creditLimitPaise: number | null;
  paymentTermDays: number | null;
  outstandingPaise: number;
  createdAt: string;
  updatedAt: string;
  manufacturerBusiness?: { id: string; displayName: string; legalName?: string };
  retailerBusiness?: { id: string; displayName: string; legalName?: string };
  approvedBy?: { id: string; fullName: string };
};

export type LiveCreditBalance = {
  approvalId: string;
  status: 'approved' | 'revoked';
  creditLimitPaise: number | null;
  paymentTermDays: number | null;
  outstandingPaise: number;
  openCreditOrders: Array<{
    id: string;
    orderNumber: string;
    totalPaise: number;
    status: string;
    createdAt: string;
    payment: { dueDate: string | null; status: string } | null;
  }>;
};

export type LiveComplianceRecord = {
  id: string;
  businessId: string;
  fssaiNumber: string;
  licenceType: 'basic_registration' | 'state_licence' | 'central_licence';
  validFrom: string;
  expiryDate: string;
  gstin: string | null;
  documentFileName: string | null;
  documentMimeType: string | null;
  documentByteSize: number | null;
  documentReference: string | null;
  status: 'pending' | 'verified' | 'rejected' | 'expired';
  reviewNotes: string | null;
  reviewedAt: string | null;
  governmentRegistryVerified: boolean;
  verificationMethod: string;
  createdAt: string;
  business?: {
    id: string;
    displayName: string;
    legalName: string;
    type: string;
    status: string;
    gstin?: string | null;
  };
  submittedBy?: { id: string; fullName: string; email: string };
  reviewedBy?: { id: string; fullName: string; email: string } | null;
};

export type LiveNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  emailStatus: string;
  createdAt: string;
};

export type LiveManufacturerDashboard = {
  orderCountsByStatus: Record<string, number>;
  totalOrders: number;
  completedSubtotalPaise: number;
  completedTotalPaise: number;
  publishedProductCount: number;
  expiringBatchCount: number;
  stockByUnit: Array<{
    unitId: string;
    unitName: string;
    status: string;
    onHand: number;
    reserved: number;
    available: number;
  }>;
  simulated: boolean;
};

export type LiveRetailerDashboard = {
  totalOrders: number;
  activeOrdersCount: number;
  completedSpendPaise: number;
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    totalPaise: number;
    createdAt: string;
    manufacturerBusiness: { id: string; displayName: string };
    retailerBranch: { id: string; name: string };
    payment: { method: string; status: string } | null;
    delivery: { mode: string; status: string } | null;
  }>;
  simulated: boolean;
};

export type LiveStaffMember = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AppRole;
  status: 'active' | 'disabled';
  mustChangePassword: boolean;
  assignments: Array<{
    id: string;
    productionUnitId: string | null;
    retailerBranchId: string | null;
    productionUnit?: { id: string; name: string } | null;
    retailerBranch?: { id: string; name: string } | null;
  }>;
};

export type LiveAdminUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AppRole;
  businessId: string | null;
  mustChangePassword: boolean;
  status: 'active' | 'disabled';
  createdAt: string;
  business?: { id: string; displayName: string; type: string; status: string } | null;
};

export function formatInrPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatEnumLabel(value: string): string {
  return value.replace(/_/g, ' ');
}

export function badgeClassForStatus(status: string): string {
  if (['approved', 'published', 'active', 'verified', 'completed', 'delivered', 'settled', 'credit_settled', 'payment_recorded', 'resolved'].includes(status)) {
    return 'status-approved';
  }
  if (['pending_review', 'pending', 'submitted', 'accepted', 'reserved', 'processing', 'dispatched', 'assigned', 'in_transit', 'open', 'in_review', 'awaiting_payment', 'due_on_delivery', 'on_credit', 'cancellation_requested'].includes(status)) {
    return 'status-pending';
  }
  if (['rejected', 'suspended', 'disabled', 'expired', 'exception', 'cancelled', 'revoked', 'void', 'inactive'].includes(status)) {
    return 'status-rejected';
  }
  return 'status-draft';
}

export const liveApi = {
  listCategories: (token: string) => requestApi<LiveCategory[]>('/categories', token),

  // Manufacturer catalogue
  listProducts: (token: string) => requestApi<LiveProduct[]>('/products', token),
  createProduct: (token: string, body: Record<string, unknown>) =>
    requestApi<LiveProduct>('/products', token, { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (token: string, productId: string, body: Record<string, unknown>) =>
    requestApi<LiveProduct>(`/products/${productId}`, token, { method: 'PATCH', body: JSON.stringify(body) }),
  createVariant: (token: string, productId: string, body: Record<string, unknown>) =>
    requestApi<LiveProductVariant>(`/products/${productId}/variants`, token, { method: 'POST', body: JSON.stringify(body) }),
  updateVariant: (token: string, variantId: string, body: Record<string, unknown>) =>
    requestApi<LiveProductVariant>(`/variants/${variantId}`, token, { method: 'PATCH', body: JSON.stringify(body) }),
  replacePriceTiers: (token: string, variantId: string, tiers: Array<{ minQuantity: number; unitPricePaise: number }>) =>
    requestApi<LivePriceTier[]>(`/variants/${variantId}/price-tiers`, token, { method: 'PUT', body: JSON.stringify({ tiers }) }),
  setVariantAvailability: (token: string, variantId: string, units: Array<{ productionUnitId: string; isAvailable: boolean }>) =>
    requestApi<LiveUnitAvailability[]>(`/variants/${variantId}/availability`, token, { method: 'PUT', body: JSON.stringify({ units }) }),

  // Inventory
  listInventory: (token: string, productionUnitId?: string) =>
    requestApi<LiveInventoryBatch[]>(
      `/inventory${productionUnitId ? `?productionUnitId=${encodeURIComponent(productionUnitId)}` : ''}`,
      token,
    ),
  listInventoryMovements: (token: string, productionUnitId?: string) =>
    requestApi<LiveStockMovement[]>(
      `/inventory/movements${productionUnitId ? `?productionUnitId=${encodeURIComponent(productionUnitId)}` : ''}`,
      token,
    ),
  listInventoryExpiries: (token: string, productionUnitId?: string) =>
    requestApi<LiveInventoryBatch[]>(
      `/inventory/expiries${productionUnitId ? `?productionUnitId=${encodeURIComponent(productionUnitId)}` : ''}`,
      token,
    ),
  receiveStock: (token: string, body: Record<string, unknown>) =>
    requestApi<LiveInventoryBatch>('/inventory/receipts', token, { method: 'POST', body: JSON.stringify(body) }),
  adjustStock: (token: string, body: { batchId: string; onHandDelta: number; reason: string }) =>
    requestApi<LiveInventoryBatch>('/inventory/adjustments', token, { method: 'POST', body: JSON.stringify(body) }),

  // Business delivery & alert settings, locations, staff
  getDeliverySettings: (token: string) =>
    requestApi<LiveDeliverySettings | null>('/businesses/current/delivery-settings', token),
  upsertDeliverySettings: (token: string, body: { chargePaise: number; minimumOrderPaise: number | null; conditionsNote?: string | null }) =>
    requestApi<LiveDeliverySettings>('/businesses/current/delivery-settings', token, { method: 'PUT', body: JSON.stringify(body) }),
  updateExpiryAlert: (token: string, expiryAlertLeadDays: number | null) =>
    requestApi('/businesses/current/expiry-alert', token, { method: 'PATCH', body: JSON.stringify({ expiryAlertLeadDays }) }),
  updateProductionUnit: (token: string, id: string, body: Record<string, unknown>) =>
    requestApi(`/production-units/${id}`, token, { method: 'PATCH', body: JSON.stringify(body) }),
  updateBranch: (token: string, id: string, body: Record<string, unknown>) =>
    requestApi(`/branches/${id}`, token, { method: 'PATCH', body: JSON.stringify(body) }),

  listStaff: (token: string) => requestApi<LiveStaffMember[]>('/staff', token),
  createStaff: (token: string, body: Record<string, unknown>) =>
    requestApi('/staff', token, { method: 'POST', body: JSON.stringify(body) }),
  updateStaff: (token: string, staffId: string, body: Record<string, unknown>) =>
    requestApi<LiveStaffMember>(`/staff/${staffId}`, token, { method: 'PATCH', body: JSON.stringify(body) }),

  // Discovery (Retailer / Admin)
  discoverManufacturers: (token: string, params: { q?: string; city?: string; state?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.city?.trim()) qs.set('city', params.city.trim());
    if (params.state?.trim()) qs.set('state', params.state.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestApi<LiveDiscoveryManufacturer[]>(`/discovery/manufacturers${suffix}`, token);
  },
  discoverManufacturerById: (token: string, id: string) =>
    requestApi<{ manufacturer: LiveDiscoveryManufacturer; products: LiveDiscoveryProduct[] }>(
      `/discovery/manufacturers/${id}`,
      token,
    ),
  discoverProducts: (
    token: string,
    params: { q?: string; categoryId?: string; manufacturerId?: string; city?: string; state?: string } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.categoryId) qs.set('categoryId', params.categoryId);
    if (params.manufacturerId) qs.set('manufacturerId', params.manufacturerId);
    if (params.city?.trim()) qs.set('city', params.city.trim());
    if (params.state?.trim()) qs.set('state', params.state.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestApi<LiveDiscoveryProduct[]>(`/discovery/products${suffix}`, token);
  },

  // Cart & Orders
  getCart: (token: string) => requestApi<LiveCart>('/cart', token),
  replaceCart: (
    token: string,
    body: { manufacturerBusinessId?: string | null; retailerBranchId?: string | null; items: Array<{ variantId: string; quantity: number }> },
  ) => requestApi<LiveCart>('/cart', token, { method: 'PUT', body: JSON.stringify(body) }),
  clearCart: (token: string) => requestApi<{ cleared: boolean }>('/cart', token, { method: 'DELETE' }),
  quoteCart: (token: string, body: { paymentMethod?: 'prepaid' | 'pay_on_delivery' | 'business_credit'; retailerBranchId?: string | null }) =>
    requestApi<LiveCartQuote>('/cart/quote', token, { method: 'POST', body: JSON.stringify(body) }),
  createOrder: (
    token: string,
    body: { paymentMethod: 'prepaid' | 'pay_on_delivery' | 'business_credit'; retailerBranchId: string },
    idempotencyKey = createIdempotencyKey(),
  ) =>
    requestApi<LiveOrder>('/orders', token, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
    }),

  listOrders: (token: string, status?: string) =>
    requestApi<LiveOrder[]>(`/orders${status ? `?status=${encodeURIComponent(status)}` : ''}`, token),
  getOrder: (token: string, orderId: string) => requestApi<LiveOrder>(`/orders/${orderId}`, token),
  acceptOrder: (token: string, orderId: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/accept`, token, { method: 'POST', body: JSON.stringify({}) }),
  rejectOrder: (token: string, orderId: string, reason: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/reject`, token, { method: 'POST', body: JSON.stringify({ reason }) }),
  allocateOrder: (token: string, orderId: string, productionUnitId: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/allocate`, token, { method: 'POST', body: JSON.stringify({ productionUnitId }) }),
  startProcessing: (token: string, orderId: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/processing`, token, { method: 'POST', body: JSON.stringify({}) }),
  dispatchOrder: (token: string, orderId: string, body: Record<string, unknown>) =>
    requestApi<LiveOrder>(`/orders/${orderId}/dispatch`, token, { method: 'POST', body: JSON.stringify(body) }),
  completeOrder: (token: string, orderId: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/complete`, token, { method: 'POST', body: JSON.stringify({}) }),
  recordOrderException: (token: string, orderId: string, reason: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/exception`, token, { method: 'POST', body: JSON.stringify({ reason }) }),
  cancelOrder: (token: string, orderId: string, reason?: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/cancel`, token, { method: 'POST', body: JSON.stringify({ reason }) }),
  requestCancellation: (token: string, orderId: string, reason: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/cancellation-requests`, token, { method: 'POST', body: JSON.stringify({ reason }) }),
  decideCancellation: (token: string, orderId: string, approved: boolean, reason: string) =>
    requestApi<LiveOrder>(`/orders/${orderId}/cancellation-decisions`, token, { method: 'POST', body: JSON.stringify({ approved, reason }) }),

  // Payments, Invoices & Credit
  getOrderPayment: (token: string, orderId: string) => requestApi<LivePayment>(`/orders/${orderId}/payment`, token),
  recordPrepaidPayment: (token: string, orderId: string, note?: string) =>
    requestApi<LivePayment>(`/orders/${orderId}/payment/record`, token, { method: 'POST', body: JSON.stringify(note ? { note } : {}) }),
  settlePayment: (token: string, orderId: string, note?: string) =>
    requestApi<LivePayment>(`/orders/${orderId}/payment/settle`, token, { method: 'POST', body: JSON.stringify(note ? { note } : {}) }),
  getOrderInvoice: (token: string, orderId: string) => requestApi<LiveInvoice>(`/orders/${orderId}/invoice`, token),
  listCreditApprovals: (token: string) => requestApi<LiveCreditApproval[]>('/credit-approvals', token),
  getCreditBalance: (token: string, approvalId: string) =>
    requestApi<LiveCreditBalance>(`/credit-approvals/${approvalId}/balance`, token),
  createCreditApproval: (token: string, body: Record<string, unknown>) =>
    requestApi<LiveCreditApproval>('/credit-approvals', token, { method: 'POST', body: JSON.stringify(body) }),
  updateCreditApproval: (token: string, id: string, body: Record<string, unknown>) =>
    requestApi<LiveCreditApproval>(`/credit-approvals/${id}`, token, { method: 'PATCH', body: JSON.stringify(body) }),

  // Delivery
  listDeliveryProviders: (token: string) => requestApi<LiveDeliveryProvider[]>('/delivery/providers', token),
  getOrderDelivery: (token: string, orderId: string) => requestApi<LiveDelivery | null>(`/orders/${orderId}/delivery`, token),
  recordDeliveryEvent: (token: string, orderId: string, body: Record<string, unknown>) =>
    requestApi<LiveDelivery>(`/orders/${orderId}/delivery/events`, token, { method: 'POST', body: JSON.stringify(body) }),

  // Complaints & Evidence
  listComplaints: (token: string) => requestApi<LiveComplaint[]>('/complaints', token),
  createComplaint: (token: string, orderId: string, body: { type: 'damaged' | 'missing' | 'expired'; description: string }) =>
    requestApi<LiveComplaint>(`/orders/${orderId}/complaints`, token, { method: 'POST', body: JSON.stringify(body) }),
  updateComplaint: (token: string, complaintId: string, body: { status: 'open' | 'in_review' | 'resolved'; resolutionNote?: string | null }) =>
    requestApi<LiveComplaint>(`/complaints/${complaintId}`, token, { method: 'PATCH', body: JSON.stringify(body) }),
  uploadComplaintEvidence: (token: string, complaintId: string, file: File) => {
    return uploadPrivateFile<LiveComplaintEvidence>(`/complaints/${complaintId}/evidence`, token, file);
  },
  downloadComplaintEvidence: (token: string, evidenceId: string, fileName: string) =>
    downloadProtectedFile(`/complaints/evidence/${evidenceId}`, token, fileName),

  // Compliance
  listCompliance: (token: string) => requestApi<LiveComplianceRecord[]>('/compliance', token),
  createCompliance: (token: string, body: Record<string, unknown>) =>
    requestApi<LiveComplianceRecord>('/compliance', token, { method: 'POST', body: JSON.stringify(body) }),
  uploadComplianceDocument: (token: string, recordId: string, file: File) => {
    return uploadPrivateFile<LiveComplianceRecord>(`/compliance/${recordId}/document`, token, file);
  },
  downloadComplianceDocument: (token: string, recordId: string, fileName: string) =>
    downloadProtectedFile(`/compliance/documents/${recordId}`, token, fileName),

  // Notifications & Dashboards
  listNotifications: (token: string) => requestApi<LiveNotification[]>('/notifications', token),
  getUnreadNotificationCount: (token: string) => requestApi<{ unreadCount: number }>('/notifications/unread-count', token),
  markNotificationRead: (token: string, id: string) =>
    requestApi<LiveNotification>(`/notifications/${id}/read`, token, { method: 'POST', body: JSON.stringify({}) }),
  markAllNotificationsRead: (token: string) =>
    requestApi<{ updatedCount: number }>('/notifications/read-all', token, { method: 'POST', body: JSON.stringify({}) }),
  getManufacturerDashboard: (token: string) => requestApi<LiveManufacturerDashboard>('/dashboards/manufacturer', token),
  getRetailerDashboard: (token: string, branchId?: string) =>
    requestApi<LiveRetailerDashboard>(
      `/dashboards/retailer${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`,
      token,
    ),

  // Admin additions
  adminListUsers: (token: string, params: { role?: string; status?: string; businessId?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.role) qs.set('role', params.role);
    if (params.status) qs.set('status', params.status);
    if (params.businessId) qs.set('businessId', params.businessId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestApi<LiveAdminUser[]>(`/admin/users${suffix}`, token);
  },
  adminSetUserStatus: (token: string, userId: string, action: 'disable' | 'enable') =>
    requestApi<LiveAdminUser>(`/admin/users/${userId}/${action}`, token, { method: 'POST', body: JSON.stringify({}) }),
  adminListCompliance: (token: string, status?: string) =>
    requestApi<LiveComplianceRecord[]>(
      `/admin/compliance${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      token,
    ),
  adminReviewCompliance: (token: string, recordId: string, body: { status: 'verified' | 'rejected' | 'expired'; reviewNotes: string }) =>
    requestApi<LiveComplianceRecord>(`/admin/compliance/${recordId}/review`, token, { method: 'POST', body: JSON.stringify(body) }),
};
