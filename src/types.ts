export type OrderStatus =
  | 'Order received'
  | 'Order confirmed'
  | 'Preparing food'
  | 'Ready for pickup / Out for delivery'
  | 'Delivered / Completed'
  | 'Cancelled';

export type PaymentMethod = 'telebirr' | 'cbebirr';
export type PaymentStatus = 'Pending' | 'Successful' | 'Failed';
export type PaymentApprovalMode = 'both' | 'gateway_only' | 'manual_staff';
export type FulfillmentType = 'delivery' | 'pickup';
export type UserRole = 'customer' | 'admin' | 'rider';

export interface Rider {
  id: number;
  name: string;
  phone: string;
  vehicle_info: string | null;
  is_active: number;
  created_at: string;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  sort_order: number;
  is_active: number;
}

export interface MenuItem {
  id: number;
  category_id: number;
  category_name?: string;
  category_slug?: string;
  name: string;
  description: string;
  price_etb: number;
  image_url: string;
  is_available: number;
  is_featured: number;
  prep_minutes: number;
  created_at: string;
}

export interface Offer {
  id: number;
  title: string;
  subtitle: string;
  code: string;
  discount_percent: number;
  min_order_etb: number;
  is_active: number;
  valid_until: string;
}

export interface CartItem {
  menuItem: MenuItem;
  quantity: number;
}

export interface OrderItem {
  id: number;
  order_id: number;
  menu_item_id: number;
  item_name: string;
  unit_price_etb: number;
  quantity: number;
  line_total_etb: number;
}

export interface Order {
  id: number;
  order_number: string;
  user_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  fulfillment_type: FulfillmentType;
  delivery_address: string | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
  delivery_place_id: string | null;
  delivery_instructions: string | null;
  subtotal_etb: number;
  discount_etb: number;
  delivery_fee_etb: number;
  total_etb: number;
  promo_code: string | null;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_reference: string | null;
  gateway_tx_id: string | null;
  payer_phone: string | null;
  customer_tx_reference: string | null;
  payment_proof_url: string | null;
  payment_verified_by: string | null;
  payment_verified_at: string | null;
  payment_note: string | null;
  order_status: OrderStatus;
  rejection_reason: string | null;
  assigned_rider_id: number | null;
  assigned_rider_name: string | null;
  assigned_rider_phone: string | null;
  picked_up_at: string | null;
  rider_delivery_note: string | null;
  delivered_at: string | null;
  delivery_confirmed_by_customer: number;
  delivery_confirmed_at: string | null;
  delivery_confirmed_by: string | null;
  delivery_rating: number | null;
  delivery_feedback: string | null;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
}

export interface CustomerUser {
  id: number;
  name: string;
  phone: string;
  email: string | null;
  role: UserRole;
  saved_address: string | null;
  saved_lat?: number | null;
  saved_lng?: number | null;
}

export interface NotificationItem {
  id: number;
  order_number: string;
  user_id: number | null;
  target_role: 'customer' | 'admin' | 'all';
  type:
    | 'order_confirmed'
    | 'payment_confirmed'
    | 'payment_failed'
    | 'payment_proof_submitted'
    | 'status_updated'
    | 'delivery_confirmed'
    | 'order_cancelled'
    | 'new_order';
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface CafeSettings {
  guest_checkout_enabled: boolean;
  delivery_fee_etb: number;
  free_delivery_threshold_etb: number;
  phone: string;
  whatsapp: string;
  address: string;
  maps_url: string;
  opening_hours: string;
  instagram_url: string;
  facebook_url: string;
  tiktok_url: string;
  telebirr_account_name: string;
  telebirr_account_number: string;
  cbebirr_account_name: string;
  cbebirr_account_number: string;
  payment_approval_mode: PaymentApprovalMode;
}

export interface SalesReport {
  daily: { orders: number; revenue_etb: number };
  weekly: { orders: number; revenue_etb: number };
  monthly: { orders: number; revenue_etb: number };
  all_time: { orders: number; revenue_etb: number };
  popular_items: Array<{
    item_name: string;
    total_quantity: number;
    total_revenue_etb: number;
  }>;
  recent_daily_series: Array<{
    day: string;
    orders: number;
    revenue_etb: number;
  }>;
}
