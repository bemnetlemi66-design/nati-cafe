import type {
  CafeSettings,
  Category,
  CustomerUser,
  MenuItem,
  NotificationItem,
  Offer,
  Order,
  OrderStatus,
  PaymentMethod,
  Rider,
  SalesReport,
} from '../types';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryToken) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getMe: () =>
    request<{
      user: CustomerUser | null;
      adminClaimed: boolean;
      guestCheckoutEnabled: boolean;
    }>('/api/auth/me'),

  register: (payload: {
    name: string;
    phone: string;
    email?: string;
    password: string;
    remember: boolean;
    savedAddress?: string;
    savedLat?: number | null;
    savedLng?: number | null;
  }) =>
    request<{ user: CustomerUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { identifier: string; password: string; remember: boolean }) =>
    request<{ user: CustomerUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  updateProfile: (payload: {
    name: string;
    email?: string | null;
    saved_address?: string | null;
    saved_lat?: number | null;
    saved_lng?: number | null;
  }) =>
    request<{ user: CustomerUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  claimAdmin: (username: string, passcode: string) =>
    request<{ user: CustomerUser; token: string; recoveryKey: string }>('/api/auth/admin-claim', {
      method: 'POST',
      body: JSON.stringify({ username, passcode }),
    }),

  loginAdmin: (username: string, passcode: string) =>
    request<{ user: CustomerUser; token: string }>('/api/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify({ username, passcode }),
    }),

  recoverAdmin: (username: string, recoveryKey: string, newPassword: string) =>
    request<{ user: CustomerUser; token: string; newRecoveryKey: string }>('/api/auth/admin-recover', {
      method: 'POST',
      body: JSON.stringify({ username, recoveryKey, newPassword }),
    }),

  adminGetSecurity: () =>
    request<{ adminUsername: string; hasRecoveryKey: boolean; envOverrideActive: boolean }>(
      '/api/admin/security'
    ),

  adminUpdateCredentials: (payload: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  }) =>
    request<{ adminUsername: string }>('/api/admin/credentials', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminGenerateRecoveryCode: () =>
    request<{ recoveryKey: string }>('/api/admin/recovery-code', {
      method: 'POST',
    }),

  getCatalog: () =>
    request<{
      categories: Category[];
      items: MenuItem[];
      offers: Offer[];
      settings: CafeSettings;
    }>('/api/menu'),

  validateOffer: (code: string, subtotal: number) =>
    request<{ offer: Offer; discountAmount: number }>('/api/offers/validate', {
      method: 'POST',
      body: JSON.stringify({ code, subtotal }),
    }),

  createOrder: (payload: {
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    fulfillmentType: 'delivery' | 'pickup';
    deliveryAddress?: string;
    deliveryLat?: number | null;
    deliveryLng?: number | null;
    deliveryPlaceId?: string | null;
    deliveryInstructions?: string;
    paymentMethod: PaymentMethod;
    promoCode?: string;
    items: Array<{ menuItemId: number; quantity: number }>;
  }) =>
    request<{ order: Order }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMapsConfig: () => request<{ enabled: boolean; apiKey: string }>('/api/maps/config'),

  reverseGeocode: async (lat: number, lng: number) => {
    const res = await fetch(
      `/api/maps/reverse-geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
      {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      formattedAddress?: string;
      placeId?: string | null;
      quotaExceeded?: boolean;
      error?: string;
    };
    if (res.status === 429 || data.quotaExceeded || data.error === 'RESOURCE_EXHAUSTED') {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      throw new Error('Google Maps quota reached for address lookup.');
    }
    if (!res.ok) {
      throw new Error(data.error || `Reverse geocoding failed (${res.status})`);
    }
    return {
      formattedAddress: data.formattedAddress || '',
      placeId: data.placeId || null,
    };
  },

  getMyOrders: () => request<{ orders: Order[] }>('/api/orders/my'),

  trackOrder: (orderNumber: string) =>
    request<{ order: Order; notifications: NotificationItem[] }>(
      `/api/orders/track/${encodeURIComponent(orderNumber)}`
    ),

  confirmDelivery: (
    orderNumber: string,
    payload: { customerPhone?: string; rating?: number; feedback?: string }
  ) =>
    request<{ order: Order }>(
      `/api/orders/${encodeURIComponent(orderNumber)}/confirm-delivery`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  initiatePayment: (orderNumber: string, provider: PaymentMethod) =>
    request<{
      payment: {
        provider: PaymentMethod;
        mode: 'live' | 'sandbox';
        paymentReference: string;
        gatewayTxId: string;
        checkoutUrl?: string;
        ussdPrompt: string;
        instructions: string;
        verificationSignature: string;
      };
      order: Order;
    }>('/api/payments/initiate', {
      method: 'POST',
      body: JSON.stringify({ orderNumber, provider }),
    }),

  sendPaymentWebhook: (
    provider: PaymentMethod,
    payload: {
      orderNumber: string;
      paymentReference: string;
      status: 'Successful' | 'Failed';
      signature: string;
      providerTxId?: string;
    }
  ) =>
    request<{ ok: boolean; order: Order }>(`/api/payments/webhook/${provider}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitPaymentProof: (payload: {
    orderNumber: string;
    payerPhone?: string;
    customerTxReference: string;
    proofImage?: File | null;
  }) => {
    const form = new FormData();
    form.append('orderNumber', payload.orderNumber);
    if (payload.payerPhone) form.append('payerPhone', payload.payerPhone);
    form.append('customerTxReference', payload.customerTxReference);
    if (payload.proofImage) form.append('proofImage', payload.proofImage);
    return request<{ order: Order }>('/api/payments/proof', {
      method: 'POST',
      body: form,
    });
  },

  adminReviewOrderPayment: (
    orderId: number,
    payload: { action: 'approve' | 'decline'; verifiedTxId?: string; note?: string }
  ) =>
    request<{ order: Order }>(`/api/admin/orders/${orderId}/payment`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getNotifications: (orderNumber?: string) =>
    request<{ notifications: NotificationItem[] }>(
      orderNumber
        ? `/api/notifications?orderNumber=${encodeURIComponent(orderNumber)}`
        : '/api/notifications'
    ),

  markNotificationRead: (id: number, orderNumber?: string) =>
    request<{ ok: boolean }>(`/api/notifications/${id}/read`, {
      method: 'PATCH',
      body: JSON.stringify({ orderNumber }),
    }),

  // Admin
  adminGetOverview: () =>
    request<{
      orders: Order[];
      categories: Category[];
      items: MenuItem[];
      offers: Offer[];
      settings: CafeSettings;
      reports: SalesReport;
      riders: Rider[];
    }>('/api/admin/overview'),

  adminUploadImage: (file: File) => {
    const form = new FormData();
    form.append('image', file);
    return request<{ imageUrl: string }>('/api/admin/upload', {
      method: 'POST',
      body: form,
    });
  },

  adminCreateMenuItem: (payload: Partial<MenuItem>) =>
    request<{ item: MenuItem }>('/api/admin/menu', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateMenuItem: (id: number, payload: Partial<MenuItem>) =>
    request<{ item: MenuItem }>(`/api/admin/menu/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminDeleteMenuItem: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/menu/${id}`, { method: 'DELETE' }),

  adminCreateCategory: (name: string) =>
    request<{ category: Category }>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  adminUpdateCategory: (id: number, payload: { name?: string; is_active?: boolean | number }) =>
    request<{ category: Category }>(`/api/admin/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminUpdateOrderStatus: (id: number, status: OrderStatus, rejectionReason?: string) =>
    request<{ order: Order }>(`/api/admin/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, rejectionReason }),
    }),

  adminCreateOffer: (payload: {
    title: string;
    subtitle: string;
    code: string;
    discount_percent: number;
    min_order_etb: number;
    valid_until: string;
  }) =>
    request<{ offer: Offer }>('/api/admin/offers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminToggleOffer: (id: number, is_active: boolean) =>
    request<{ offer: Offer }>(`/api/admin/offers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active }),
    }),

  adminDeleteOffer: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/offers/${id}`, { method: 'DELETE' }),

  adminUpdateSettings: (payload: Partial<CafeSettings>) =>
    request<{ settings: CafeSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Delivery Rider Portal & Admin Rider Management
  getDeliveryStatus: () => request<{ riderClaimed: boolean }>('/api/delivery/status'),

  claimFirstRider: (payload: {
    name: string;
    phone: string;
    password: string;
    vehicleInfo?: string;
    remember: boolean;
  }) =>
    request<{ user: CustomerUser; token: string }>('/api/delivery/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginRider: (payload: { phone: string; password: string; remember: boolean }) =>
    request<{ user: CustomerUser; token: string }>('/api/delivery/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDeliveryOrders: () => request<{ orders: Order[] }>('/api/delivery/orders'),

  pickupDeliveryOrder: (orderId: number) =>
    request<{ order: Order }>(`/api/delivery/orders/${orderId}/pickup`, {
      method: 'POST',
    }),

  deliverDeliveryOrder: (orderId: number, note?: string) =>
    request<{ order: Order }>(`/api/delivery/orders/${orderId}/deliver`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  adminCreateRider: (payload: {
    name: string;
    phone: string;
    password: string;
    vehicleInfo?: string;
  }) =>
    request<{ rider: Rider }>('/api/admin/riders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminUpdateRider: (
    id: number,
    payload: { name?: string; vehicle_info?: string | null; is_active?: boolean; password?: string }
  ) =>
    request<{ rider: Rider }>(`/api/admin/riders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminAssignRider: (orderId: number, riderId: number | null) =>
    request<{ order: Order }>(`/api/admin/orders/${orderId}/assign-rider`, {
      method: 'PATCH',
      body: JSON.stringify({ riderId }),
    }),
};
