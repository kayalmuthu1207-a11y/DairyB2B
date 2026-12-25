import type { AuthSession, AppRole } from './api';

export type DemoBatch = {
  id: string;
  lot: string;
  expiryDate: string;
  onHand: number;
  reserved: number;
};

export type DemoProduct = {
  id: string;
  manufacturerId: string;
  name: string;
  category: string;
  description: string;
  status: 'draft' | 'published';
  sku: string;
  unit: string;
  moq: number;
  tiers: Array<{ minimumQuantity: number; unitPricePaise: number }>;
  batches: DemoBatch[];
};

export type DemoOrderItem = {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
};

export type DemoOrder = {
  id: string;
  orderNumber: string;
  manufacturerId: string;
  manufacturerName: string;
  retailerId: string;
  retailerName: string;
  branchId: string;
  branchName: string;
  items: DemoOrderItem[];
  subtotalPaise: number;
  deliveryChargePaise: number;
  totalPaise: number;
  status: 'submitted' | 'accepted' | 'reserved' | 'processing' | 'dispatched' | 'completed' | 'rejected';
  paymentMethod: 'prepaid' | 'pay_on_delivery';
  paymentStatus: 'awaiting_payment' | 'payment_recorded' | 'due_on_delivery' | 'settled';
  deliveryStatus: 'not_started' | 'assigned' | 'in_transit' | 'delivered' | 'failed';
  deliveryMode: 'manufacturer_managed' | 'third_party';
  trackingReference: string | null;
  productionUnitId: string | null;
  productionUnitName: string | null;
  history: Array<{ status: string; label: string; at: string }>;
  createdAt: string;
};

type DemoState = {
  accounts: Array<{ id: string; email: string; password: string; fullName: string; role: AppRole; businessId: string | null }>;
  businesses: Array<{ id: string; type: 'manufacturer' | 'retailer'; displayName: string; status: 'approved' | 'pending_review' | 'rejected' | 'suspended'; city: string; state: string }>;
  units: Array<{ id: string; name: string; status: 'active'; address: { line1: string; city: string; state: string; postalCode: string } }>;
  branches: Array<{ id: string; name: string; status: 'active'; address: { line1: string; city: string; state: string; postalCode: string } }>;
  products: DemoProduct[];
  orders: DemoOrder[];
  cart: Array<{ productId: string; quantity: number }>;
  deliverySettings: { chargePaise: number; minimumOrderPaise: number | null; conditionsNote: string };
};

const STORAGE_KEY = 'dairylink-demo-v1';

function initialState(): DemoState {
  const now = new Date().toISOString();
  return {
    accounts: [
      { id: 'demo-mfg-owner', email: 'manufacturer.owner@dairylink.demo', password: 'DemoPass123!', fullName: 'Arjun Mehta', role: 'manufacturer_owner', businessId: 'demo-mfg' },
      { id: 'demo-mfg-staff', email: 'manufacturer.staff@dairylink.demo', password: 'DemoPass123!', fullName: 'Priya Nair', role: 'manufacturer_staff', businessId: 'demo-mfg' },
      { id: 'demo-ret-owner', email: 'retailer.owner@dairylink.demo', password: 'DemoPass123!', fullName: 'Kiran Shah', role: 'retailer_owner', businessId: 'demo-ret' },
      { id: 'demo-ret-staff', email: 'retailer.staff@dairylink.demo', password: 'DemoPass123!', fullName: 'Neha Rao', role: 'retailer_staff', businessId: 'demo-ret' },
      { id: 'demo-admin', email: 'admin@dairylink.demo', password: 'DemoPass123!', fullName: 'DairyLink Platform Admin', role: 'platform_admin', businessId: null },
    ],
    businesses: [
      { id: 'demo-mfg', type: 'manufacturer', displayName: 'Nandini Valley Dairy', status: 'approved', city: 'Coimbatore', state: 'Tamil Nadu' },
      { id: 'demo-ret', type: 'retailer', displayName: 'Fresh Cart Retail', status: 'approved', city: 'Bengaluru', state: 'Karnataka' },
    ],
    units: [
      { id: 'unit-a', name: 'Coimbatore Central Unit', status: 'active', address: { line1: '18 Dairy Park Road', city: 'Coimbatore', state: 'Tamil Nadu', postalCode: '641018' } },
      { id: 'unit-b', name: 'Pollachi Processing Unit', status: 'active', address: { line1: '7 Agro Industrial Estate', city: 'Pollachi', state: 'Tamil Nadu', postalCode: '642001' } },
    ],
    branches: [
      { id: 'branch-a', name: 'Indiranagar Branch', status: 'active', address: { line1: '42 12th Main', city: 'Bengaluru', state: 'Karnataka', postalCode: '560038' } },
      { id: 'branch-b', name: 'Whitefield Branch', status: 'active', address: { line1: '8 ITPL Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560066' } },
    ],
    products: [
      {
        id: 'product-milk', manufacturerId: 'demo-mfg', name: 'Toned Fresh Milk', category: 'Milk', description: 'Pasteurized toned milk for retail resale.',
        status: 'published', sku: 'MILK-1L', unit: '1 litre pouch', moq: 20,
        tiers: [{ minimumQuantity: 20, unitPricePaise: 5200 }, { minimumQuantity: 100, unitPricePaise: 4800 }],
        batches: [
          { id: 'batch-milk-1', lot: 'TM-2607', expiryDate: '2026-12-12', onHand: 180, reserved: 0 },
          { id: 'batch-milk-2', lot: 'TM-2609', expiryDate: '2026-12-18', onHand: 220, reserved: 0 },
        ],
      },
      {
        id: 'product-curd', manufacturerId: 'demo-mfg', name: 'Fresh Set Curd', category: 'Curd', description: 'Set curd packed for daily wholesale delivery.',
        status: 'published', sku: 'CURD-500', unit: '500 g cup', moq: 12,
        tiers: [{ minimumQuantity: 12, unitPricePaise: 3800 }, { minimumQuantity: 60, unitPricePaise: 3500 }],
        batches: [
          { id: 'batch-curd-1', lot: 'CU-2605', expiryDate: '2026-12-10', onHand: 96, reserved: 0 },
        ],
      },
      {
        id: 'product-paneer', manufacturerId: 'demo-mfg', name: 'Malai Paneer', category: 'Paneer', description: 'Fresh paneer in 200 g packs.',
        status: 'draft', sku: 'PAN-200', unit: '200 g pack', moq: 10,
        tiers: [{ minimumQuantity: 10, unitPricePaise: 8200 }],
        batches: [],
      },
    ],
    orders: [
      {
        id: 'order-demo-1', orderNumber: 'DL-0001', manufacturerId: 'demo-mfg', manufacturerName: 'Nandini Valley Dairy',
        retailerId: 'demo-ret', retailerName: 'Fresh Cart Retail', branchId: 'branch-a', branchName: 'Indiranagar Branch',
        items: [{ productId: 'product-milk', productName: 'Toned Fresh Milk', sku: 'MILK-1L', quantity: 40, unitPricePaise: 5200, lineTotalPaise: 208000 }],
        subtotalPaise: 208000, deliveryChargePaise: 5000, totalPaise: 213000,
        status: 'submitted', paymentMethod: 'pay_on_delivery', paymentStatus: 'due_on_delivery',
        deliveryStatus: 'not_started', deliveryMode: 'manufacturer_managed', trackingReference: null,
        productionUnitId: null, productionUnitName: null,
        history: [{ status: 'submitted', label: 'Order submitted', at: now }],
        createdAt: now,
      },
    ],
    cart: [],
    deliverySettings: { chargePaise: 5000, minimumOrderPaise: 100000, conditionsNote: 'Manual demo delivery within the Bengaluru service area.' },
  };
}

function load(): DemoState {
  if (typeof window === 'undefined') return initialState();
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) as DemoState : initialState();
  } catch {
    return initialState();
  }
}

function save(state: DemoState) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function mutate<T>(fn: (state: DemoState) => T): T {
  const state = load();
  const result = fn(state);
  save(state);
  return result;
}

function sessionFor(account: DemoState['accounts'][number]): AuthSession {
  return {
    accessToken: account.id,
    user: {
      id: account.id,
      email: account.email,
      fullName: account.fullName,
      phone: '+91-90000-00000',
      role: account.role,
      businessId: account.businessId,
      mustChangePassword: false,
      status: 'active',
    },
  };
}

export function demoSignIn(email: string, password: string): AuthSession {
  const state = load();
  const account = state.accounts.find((item) => item.email === email.trim().toLowerCase() && item.password === password);
  if (!account) throw new Error('Invalid demo credentials.');
  const session = sessionFor(account);
  window.localStorage.setItem('dairylink-demo-session', JSON.stringify(session));
  return session;
}

export function demoSignInByRole(role: 'manufacturer' | 'retailer'): AuthSession {
  const state = load();
  const targetRole = role === 'manufacturer' ? 'manufacturer_owner' : 'retailer_owner';
  const account = state.accounts.find((item) => item.role === targetRole);
  if (!account) throw new Error('Demo account is not configured.');
  const session = sessionFor(account);
  window.localStorage.setItem('dairylink-demo-session', JSON.stringify(session));
  return session;
}

export function demoRestoreSession(): AuthSession {
  const raw = window.localStorage.getItem('dairylink-demo-session');
  if (!raw) throw new Error('No demo session.');
  return JSON.parse(raw) as AuthSession;
}

export function demoSignOut() {
  window.localStorage.removeItem('dairylink-demo-session');
}

export function demoRegister(fullName: string, email: string, password: string, role: 'manufacturer_owner' | 'retailer_owner'): { email: string; fullName: string } {
  return mutate((state) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (state.accounts.some((account) => account.email === normalizedEmail)) throw new Error('An account with this email already exists.');
    const businessId = role === 'manufacturer_owner' ? `demo-mfg-${Date.now()}` : `demo-ret-${Date.now()}`;
    state.accounts.push({
      id: `demo-account-${Date.now()}`,
      email: normalizedEmail,
      password,
      fullName: fullName.trim(),
      role,
      businessId,
    });
    state.businesses.push({
      id: businessId,
      type: role === 'manufacturer_owner' ? 'manufacturer' : 'retailer',
      displayName: `${fullName.trim()} Business`,
      status: 'pending_review',
      city: 'India',
      state: 'India',
    });
    return { email: normalizedEmail, fullName: fullName.trim() };
  });
}

export function isDemoRepositoryEnabled(): boolean {
  return import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE === 'true';
}

export function demoRequest<T>(path: string, init: RequestInit = {}, accessToken?: string): T {
  const method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const session = accessToken ? { accessToken } : null;

  if (path === '/health') {
    return { status: 'ok', service: 'dairylink-demo', database: 'local-persistent-demo', timestamp: new Date().toISOString() } as T;
  }
  if (path === '/businesses/current') {
    const state = load();
    const accountId = session?.accessToken.replace('demo-', '');
    const account = state.accounts.find((item) => item.id === `demo-${accountId}`);
    const business = state.businesses.find((item) => item.id === account?.businessId);
    return business as T;
  }
  if (path === '/production-units') return load().units as T;
  if (path === '/branches') return load().branches as T;
  if (path === '/categories') return [{ id: 'cat-milk', name: 'Milk', slug: 'milk', tracksBatches: true, tracksExpiry: true }, { id: 'cat-curd', name: 'Curd', slug: 'curd', tracksBatches: true, tracksExpiry: true }] as T;
  if (/^\/admin\/businesses/.test(path)) {
    if (method === 'GET') {
      const status = new URLSearchParams(path.includes('?') ? path.split('?')[1] : '').get('status');
      const businesses = load().businesses
        .map((business) => ({
          ...business,
          legalName: `${business.displayName} Private Limited`,
          email: 'business@dairylink.demo',
          phone: '+91-90000-00000',
          submittedDetails: 'Fictional B2B dairy business for the development demo.',
          gstin: null,
          fssaiNumber: null,
          registeredAddress: { line1: 'Demo Industrial Estate', city: business.city, state: business.state, postalCode: '000000' },
        }))
        .filter((business) => !status || business.status === status);
      return businesses as T;
    }
  }
  const adminAction = path.match(/^\/admin\/businesses\/([^/]+)\/(approve|reject|suspend|reactivate)$/);
  if (adminAction) {
    return mutate((state) => {
      const [, businessId, action] = adminAction;
      const business = state.businesses.find((item) => item.id === businessId);
      if (!business) throw new Error('Business not found.');
      if (action === 'reject') business.status = 'rejected';
      if (action === 'suspend') business.status = 'suspended';
      if (action === 'approve' || action === 'reactivate') business.status = 'approved';
      return { ...business, registeredAddress: { line1: 'Demo Industrial Estate', city: business.city, state: business.state, postalCode: '000000' } } as T;
    });
  }
  if (path === '/admin/categories' && method === 'GET') {
    return [
      { id: 'cat-milk', name: 'Milk', slug: 'milk', tracksBatches: true, tracksExpiry: true },
      { id: 'cat-curd', name: 'Curd', slug: 'curd', tracksBatches: true, tracksExpiry: true },
      { id: 'cat-paneer', name: 'Paneer', slug: 'paneer', tracksBatches: true, tracksExpiry: true },
    ] as T;
  }
  if (path === '/manufacturers/discover') return load().businesses.filter((item) => item.type === 'manufacturer' && item.status === 'approved') as T;
  if (path === '/products/discover') return load().products.filter((item) => item.status === 'published') as T;
  if (path === '/cart') {
    if (method === 'PUT') {
      return mutate((state) => {
        if (!Array.isArray(body.items)) throw new Error('Cart items are required.');
        state.cart = body.items.map((item: { productId: string; quantity: number }) => ({ productId: item.productId, quantity: Number(item.quantity) }));
        return state.cart as T;
      });
    }
    return load().cart as T;
  }
  if (path === '/delivery-settings') {
    if (method === 'PUT') {
      return mutate((state) => {
        const chargePaise = Number(body.chargePaise);
        if (!Number.isInteger(chargePaise) || chargePaise < 0) throw new Error('Delivery charge must be a non-negative paise amount.');
        state.deliverySettings = {
          chargePaise,
          minimumOrderPaise: body.minimumOrderPaise == null ? null : Number(body.minimumOrderPaise),
          conditionsNote: String(body.conditionsNote ?? ''),
        };
        return state.deliverySettings as T;
      });
    }
    return load().deliverySettings as T;
  }

  if (path === '/products' && method === 'POST') {
    return mutate((state) => {
      const product: DemoProduct = {
        id: `product-${Date.now()}`,
        manufacturerId: 'demo-mfg',
        name: String(body.name ?? '').trim(),
        category: String(body.category ?? '').trim(),
        description: String(body.description ?? '').trim(),
        status: 'draft',
        sku: String(body.sku ?? '').trim(),
        unit: String(body.unit ?? '').trim(),
        moq: Number(body.moq),
        tiers: Array.isArray(body.tiers) ? body.tiers.map((tier: { minimumQuantity: number; unitPricePaise: number }) => ({
          minimumQuantity: Number(tier.minimumQuantity),
          unitPricePaise: Number(tier.unitPricePaise),
        })) : [],
        batches: [],
      };
      if (!product.name || !product.category || !product.sku || !product.unit || !Number.isInteger(product.moq) || product.moq < 1) {
        throw new Error('Product name, category, SKU, unit, and a valid MOQ are required.');
      }
      if (!product.tiers.length || product.tiers.some((tier) => tier.minimumQuantity < product.moq || tier.unitPricePaise < 1)) {
        throw new Error('Wholesale tiers must start at or above the MOQ and use positive paise prices.');
      }
      state.products.push(product);
      return product as T;
    });
  }
  if (path === '/products') return load().products.filter((item) => item.manufacturerId === 'demo-mfg') as T;
  if (/^\/products\/[^/]+\/publish$/.test(path) && method === 'POST') {
    return mutate((state) => {
      const id = path.split('/')[2];
      const product = state.products.find((item) => item.id === id);
      if (!product) throw new Error('Product not found.');
      if (!product.batches.length) throw new Error('Add inventory at a production unit before publishing.');
      product.status = 'published';
      return product as T;
    });
  }
  if (path === '/inventory') return load().products as T;
  if (path === '/inventory/receipt' && method === 'POST') {
    return mutate((state) => {
      const product = state.products.find((item) => item.id === body.productId);
      if (!product) throw new Error('Product not found.');
      const quantity = Number(body.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Receipt quantity must be a positive whole number.');
      if (!String(body.lot ?? '').trim()) throw new Error('A lot reference is required.');
      if (!String(body.expiryDate ?? '').match(/^\d{4}-\d{2}-\d{2}$/)) throw new Error('A valid expiry date is required.');
      const existing = product.batches.find((batch) => batch.lot === body.lot);
      if (existing) existing.onHand += quantity;
      else product.batches.push({ id: `batch-${Date.now()}`, lot: String(body.lot), expiryDate: String(body.expiryDate), onHand: quantity, reserved: 0 });
      return product as T;
    });
  }

  if (path === '/orders/checkout' && method === 'POST') {
    return mutate((state) => {
      if (!state.cart.length) throw new Error('Add at least one product to the cart.');
      if (!body.branchId) throw new Error('Select a receiving branch.');
      const branch = state.branches.find((item) => item.id === body.branchId);
      if (!branch) throw new Error('Receiving branch not found.');
      const items: DemoOrderItem[] = state.cart.map((cartItem) => {
        const product = state.products.find((item) => item.id === cartItem.productId);
        if (!product || product.status !== 'published') throw new Error('A cart item is no longer published.');
        if (cartItem.quantity < product.moq) throw new Error(`Minimum order quantity for ${product.name} is ${product.moq}.`);
        const tier = [...product.tiers].reverse().find((candidate) => cartItem.quantity >= candidate.minimumQuantity);
        if (!tier) throw new Error(`No valid wholesale tier for ${product.name}.`);
        return { productId: product.id, productName: product.name, sku: product.sku, quantity: cartItem.quantity, unitPricePaise: tier.unitPricePaise, lineTotalPaise: cartItem.quantity * tier.unitPricePaise };
      });
      const subtotalPaise = items.reduce((sum, item) => sum + item.lineTotalPaise, 0);
      if (subtotalPaise < 1) throw new Error('Order total is invalid.');
      const deliveryChargePaise = state.deliverySettings.chargePaise;
      const now = new Date().toISOString();
      const paymentMethod = body.paymentMethod === 'prepaid' ? 'prepaid' : 'pay_on_delivery';
      const order: DemoOrder = {
        id: `order-${Date.now()}`, orderNumber: `DL-${String(state.orders.length + 1).padStart(4, '0')}`,
        manufacturerId: 'demo-mfg', manufacturerName: 'Nandini Valley Dairy',
        retailerId: 'demo-ret', retailerName: 'Fresh Cart Retail', branchId: branch.id, branchName: branch.name,
        items, subtotalPaise, deliveryChargePaise, totalPaise: subtotalPaise + deliveryChargePaise,
        status: 'submitted', paymentMethod, paymentStatus: paymentMethod === 'prepaid' ? 'awaiting_payment' : 'due_on_delivery',
        deliveryStatus: 'not_started', deliveryMode: 'manufacturer_managed', trackingReference: null,
        productionUnitId: null, productionUnitName: null,
        history: [{ status: 'submitted', label: 'Order submitted', at: now }],
        createdAt: now,
      };
      state.orders.push(order);
      state.cart = [];
      return order as T;
    });
  }

  if (path === '/orders') return load().orders as T;

  const orderAction = path.match(/^\/orders\/([^/]+)\/([^/]+)$/);
  if (orderAction) {
    const [, orderId, action] = orderAction;
    return mutate((state) => {
      const order = state.orders.find((item) => item.id === orderId);
      if (!order) throw new Error('Order not found.');
      const now = new Date().toISOString();
      const addHistory = (status: string, label: string) => {
        order.status = status as DemoOrder['status'];
        order.history.push({ status, label, at: now });
      };

      if (action === 'reject') {
        if (order.status !== 'submitted') throw new Error('Only submitted orders can be rejected.');
        addHistory('rejected', 'Manufacturer rejected the order');
        return order as T;
      }
      if (action === 'accept') {
        if (order.status !== 'submitted') throw new Error('Only submitted orders can be accepted.');
        addHistory('accepted', 'Manufacturer accepted the order');
        return order as T;
      }
      if (action === 'reserve') {
        if (order.status !== 'accepted') throw new Error('Accept the order before reserving inventory.');
        if (order.paymentMethod === 'prepaid' && order.paymentStatus !== 'payment_recorded') throw new Error('Record the simulated prepaid payment before reserving inventory.');
        const unitId = body.productionUnitId ?? 'unit-a';
        const unit = state.units.find((item) => item.id === unitId);
        if (!unit) throw new Error('Production unit not found.');
        for (const item of order.items) {
          const product = state.products.find((candidate) => candidate.id === item.productId);
          if (!product) throw new Error('Ordered product not found.');
          const available = product.batches.reduce((sum, batch) => sum + batch.onHand - batch.reserved, 0);
          if (available < item.quantity) throw new Error(`Insufficient FEFO inventory for ${product.name}.`);
        }
        for (const item of order.items) {
          const product = state.products.find((candidate) => candidate.id === item.productId)!;
          let remaining = item.quantity;
          for (const batch of [...product.batches].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))) {
            if (remaining <= 0) break;
            const available = batch.onHand - batch.reserved;
            const quantity = Math.min(available, remaining);
            batch.reserved += quantity;
            remaining -= quantity;
          }
        }
        order.productionUnitId = unit.id;
        order.productionUnitName = unit.name;
        addHistory('reserved', `Inventory reserved FEFO at ${unit.name}`);
        return order as T;
      }
      if (action === 'process') {
        if (order.status !== 'reserved') throw new Error('Reserve inventory before processing.');
        addHistory('processing', 'Order processing started');
        return order as T;
      }
      if (action === 'dispatch') {
        if (order.status !== 'processing') throw new Error('Process the order before dispatch.');
        order.deliveryMode = body.deliveryMode === 'third_party' ? 'third_party' : 'manufacturer_managed';
        order.trackingReference = String(body.trackingReference ?? '').trim() || null;
        for (const item of order.items) {
          const product = state.products.find((candidate) => candidate.id === item.productId)!;
          let remaining = item.quantity;
          for (const batch of [...product.batches].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))) {
            if (remaining <= 0) break;
            const quantity = Math.min(batch.reserved, remaining);
            batch.reserved -= quantity;
            batch.onHand -= quantity;
            remaining -= quantity;
          }
        }
        order.deliveryStatus = 'assigned';
        addHistory('dispatched', 'Order dispatched for delivery');
        order.history.push({ status: 'delivery_assigned', label: 'Delivery assigned', at: now });
        return order as T;
      }
      if (action === 'delivery') {
        if (!['in_transit', 'delivered', 'failed'].includes(String(body.status))) throw new Error('Invalid delivery status.');
        if (!['dispatched', 'completed'].includes(order.status)) throw new Error('Dispatch the order before updating delivery.');
        order.deliveryStatus = body.status as DemoOrder['deliveryStatus'];
        order.trackingReference = String(body.trackingReference ?? '').trim() || order.trackingReference;
        order.history.push({ status: `delivery_${body.status}`, label: `Delivery marked ${body.status}`, at: now });
        if (body.status === 'delivered') {
          order.status = 'completed';
          order.history.push({ status: 'completed', label: 'Order completed after delivery', at: now });
          if (order.paymentMethod === 'pay_on_delivery') {
            order.paymentStatus = 'settled';
          }
        }
        return order as T;
      }
      throw new Error(`Unsupported demo order action: ${action}`);
    });
  }

  if (/^\/payments\/[^/]+\/simulate$/.test(path) && method === 'POST') {
    return mutate((state) => {
      const orderId = path.split('/')[2];
      const order = state.orders.find((item) => item.id === orderId);
      if (!order) throw new Error('Order not found.');
      if (order.paymentMethod !== 'prepaid') throw new Error('Only prepaid orders can be recorded here.');
      order.paymentStatus = 'payment_recorded';
      order.history.push({ status: 'payment_recorded', label: 'Simulated prepaid payment recorded', at: new Date().toISOString() });
      return order as T;
    });
  }

  throw new Error(`Demo repository does not implement ${method} ${path}.`);
}
