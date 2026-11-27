import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import multer from 'multer';
import { db, getUploadsDir } from './db.ts';
import {
  attachAuth,
  clearAuthCookie,
  generateRecoveryKey,
  getAdminUsername,
  hashPassword,
  isAdminClaimed,
  isAnyRiderCreated,
  normalizePhone,
  requireAdmin,
  requireAuth,
  requireRiderOrAdmin,
  setAuthCookie,
  signToken,
  verifyAdminCredentials,
  verifyAdminPasscode,
  verifyAdminRecoveryKey,
  verifyPassword,
  type AuthenticatedRequest,
} from './auth.ts';
import { initiateGatewayPayment, verifyGatewaySignature } from './payments.ts';
import { broadcastEvent, registerSseClient, unregisterSseClient } from './events.ts';
import type {
  CafeSettings,
  FulfillmentType,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Rider,
  SalesReport,
} from '../src/types.ts';

const ALLOWED_ORDER_STATUSES: OrderStatus[] = [
  'Order received',
  'Order confirmed',
  'Preparing food',
  'Ready for pickup / Out for delivery',
  'Delivered / Completed',
  'Cancelled',
];

function getPublicSettings(): CafeSettings {
  const rows = db
    .prepare(
      "SELECT key, value FROM cafe_settings WHERE key NOT IN ('admin_claimed_hash', 'admin_recovery_hash', 'admin_username')"
    )
    .all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  const approvalMode =
    map.payment_approval_mode === 'gateway_only' || map.payment_approval_mode === 'manual_staff'
      ? map.payment_approval_mode
      : 'both';
  return {
    guest_checkout_enabled: map.guest_checkout_enabled !== 'false',
    delivery_fee_etb: Number(map.delivery_fee_etb || '80'),
    free_delivery_threshold_etb: Number(map.free_delivery_threshold_etb || '1200'),
    phone: map.phone || '+251 11 667 4490',
    whatsapp: map.whatsapp || '+251 91 124 8890',
    address: map.address || 'Bole Medhanialem, Cameroon Street, Addis Ababa',
    maps_url: map.maps_url || 'https://maps.google.com/?q=Bole+Medhanialem+Addis+Ababa',
    opening_hours: map.opening_hours || 'Mon – Sun · 6:30 AM – 10:30 PM',
    instagram_url: map.instagram_url || 'https://instagram.com/naticafe.et',
    facebook_url: map.facebook_url || 'https://facebook.com/naticafe.et',
    tiktok_url: map.tiktok_url || 'https://tiktok.com/@naticafe.et',
    telebirr_account_name: map.telebirr_account_name || 'Nati Cafe',
    telebirr_account_number: map.telebirr_account_number || '+251 91 124 8890',
    cbebirr_account_name: map.cbebirr_account_name || 'Nati Cafe PLC',
    cbebirr_account_number: map.cbebirr_account_number || '1000482910384',
    payment_approval_mode: approvalMode,
  };
}

function hydrateOrder(order: Order): Order {
  const items = db
    .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
    .all(order.id) as OrderItem[];
  return { ...order, items };
}

function createNotification(params: {
  orderNumber: string;
  userId: number | null;
  targetRole: 'customer' | 'admin' | 'all';
  type: string;
  title: string;
  message: string;
}): void {
  const info = db
    .prepare(
      `INSERT INTO notifications (order_number, user_id, target_role, type, title, message)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.orderNumber,
      params.userId,
      params.targetRole,
      params.type,
      params.title,
      params.message
    );

  const notification = db
    .prepare('SELECT * FROM notifications WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;

  broadcastEvent('notification', notification, {
    userId: params.userId,
    orderNumber: params.orderNumber,
    adminOnly: params.targetRole === 'admin',
  });
}

function generateOrderNumber(): string {
  const num = crypto.randomInt(100000, 999999);
  return `NATI-${num}`;
}

function parseCoordinatePair(
  rawLat: unknown,
  rawLng: unknown
): { lat: number; lng: number } | null | 'invalid' {
  if (
    (rawLat === undefined || rawLat === null || rawLat === '') &&
    (rawLng === undefined || rawLng === null || rawLng === '')
  ) {
    return null;
  }
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return 'invalid';
  }
  return { lat, lng };
}

export function registerRoutes(app: Express): void {
  app.use(express.json({ limit: '2mb' }));
  app.use(attachAuth);

  // Serve uploaded food images safely
  const uploadsDir = getUploadsDir();
  app.get('/uploads/:filename', (req, res) => {
    const cleanName = path.basename(req.params.filename);
    const resolved = path.resolve(uploadsDir, cleanName);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }
    res.sendFile(resolved);
  });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
      cb(null, `proof_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${safeExt}`);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
      const ext = path.extname(file.originalname).toLowerCase();
      const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
      if (!allowedMimes.includes(file.mimetype.toLowerCase()) && !allowedExts.includes(ext)) {
        cb(new Error('Only JPG, PNG, WEBP, or GIF images are allowed.'));
        return;
      }
      cb(null, true);
    },
  });

  const handleSingleUpload =
    (fieldName: string): express.RequestHandler =>
    (req, res, next) => {
      upload.single(fieldName)(req, res, (err: unknown) => {
        if (err) {
          const message =
            err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
              ? 'Image file is too large (maximum 10 MB).'
              : err instanceof Error
              ? err.message
              : 'Could not process uploaded image.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    };

  // ========== AUTH ROUTES ==========
  app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
    const settings = getPublicSettings();
    if (!req.authUser) {
      res.json({
        user: null,
        adminClaimed: isAdminClaimed(),
        guestCheckoutEnabled: settings.guest_checkout_enabled,
      });
      return;
    }
    if (req.authUser.role === 'admin' && req.authUser.uid === 0) {
      res.json({
        user: {
          id: 0,
          name: req.authUser.name,
          phone: req.authUser.phone,
          email: null,
          role: 'admin',
          saved_address: null,
        },
        adminClaimed: isAdminClaimed(),
        guestCheckoutEnabled: settings.guest_checkout_enabled,
      });
      return;
    }
    if (req.authUser.role === 'rider') {
      const rider = db
        .prepare(
          'SELECT id, name, phone, vehicle_info, is_active FROM riders WHERE id = ? AND is_active = 1'
        )
        .get(req.authUser.uid) as
        | { id: number; name: string; phone: string; vehicle_info: string | null; is_active: number }
        | undefined;
      res.json({
        user: rider
          ? {
              id: rider.id,
              name: rider.name,
              phone: rider.phone,
              email: null,
              role: 'rider',
              saved_address: rider.vehicle_info || null,
            }
          : null,
        adminClaimed: isAdminClaimed(),
        guestCheckoutEnabled: settings.guest_checkout_enabled,
      });
      return;
    }
    const user = db
      .prepare('SELECT id, name, phone, email, role, saved_address, saved_lat, saved_lng FROM users WHERE id = ?')
      .get(req.authUser.uid);
    res.json({
      user: user || null,
      adminClaimed: isAdminClaimed(),
      guestCheckoutEnabled: settings.guest_checkout_enabled,
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, phone, email, password, remember, savedAddress, savedLat, savedLng } = req.body as {
      name?: string;
      phone?: string;
      email?: string;
      password?: string;
      remember?: boolean;
      savedAddress?: string;
      savedLat?: number | null;
      savedLng?: number | null;
    };

    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!phone || phone.trim().length < 9) {
      res.status(400).json({ error: 'Please enter a valid Ethiopian phone number.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const coords = parseCoordinatePair(savedLat, savedLng);
    if (coords === 'invalid') {
      res.status(400).json({ error: 'Invalid map coordinates.' });
      return;
    }

    const normalized = normalizePhone(phone.trim());
    const cleanEmail = email && email.trim() ? email.trim().toLowerCase() : null;
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Invalid email address format.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(normalized);
    if (existing) {
      res.status(409).json({ error: 'An account with this phone number already exists.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const info = db
      .prepare(
        `INSERT INTO users (name, phone, email, password_hash, role, saved_address, saved_lat, saved_lng)
         VALUES (?, ?, ?, ?, 'customer', ?, ?, ?)`
      )
      .run(
        name.trim(),
        normalized,
        cleanEmail,
        passwordHash,
        savedAddress?.trim() || null,
        coords ? coords.lat : null,
        coords ? coords.lng : null
      );

    const uid = Number(info.lastInsertRowid);
    const user = db
      .prepare('SELECT id, name, phone, email, role, saved_address, saved_lat, saved_lng FROM users WHERE id = ?')
      .get(uid) as {
      id: number;
      name: string;
      phone: string;
      email: string | null;
      role: 'customer';
      saved_address: string | null;
      saved_lat: number | null;
      saved_lng: number | null;
    };

    const token = signToken({
      uid: user.id,
      role: 'customer',
      name: user.name,
      phone: user.phone,
    });
    if (remember) {
      setAuthCookie(res, token, true);
    }

    res.status(201).json({ user, token });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password, remember } = req.body as {
      identifier?: string;
      password?: string;
      remember?: boolean;
    };

    if (!identifier || !password) {
      res.status(400).json({ error: 'Phone number (or email) and password are required.' });
      return;
    }

    const trimmed = identifier.trim();
    const normalized = normalizePhone(trimmed);
    const userRow = db
      .prepare(
        'SELECT id, name, phone, email, password_hash, role, saved_address, saved_lat, saved_lng FROM users WHERE phone = ? OR lower(email) = lower(?)'
      )
      .get(normalized, trimmed) as
      | {
          id: number;
          name: string;
          phone: string;
          email: string | null;
          password_hash: string;
          role: 'customer' | 'admin';
          saved_address: string | null;
          saved_lat: number | null;
          saved_lng: number | null;
        }
      | undefined;

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid phone/email or password.' });
      return;
    }

    const token = signToken({
      uid: userRow.id,
      role: userRow.role,
      name: userRow.name,
      phone: userRow.phone,
    });
    if (remember) {
      setAuthCookie(res, token, true);
    }

    const { password_hash: _omit, ...user } = userRow;
    res.json({ user, token });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearAuthCookie(res);
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authUser!.uid === 0 || req.authUser!.role !== 'customer') {
      res.status(400).json({ error: 'Only customer accounts can edit profile details here.' });
      return;
    }
    const { name, email, saved_address, saved_lat, saved_lng } = req.body as {
      name?: string;
      email?: string | null;
      saved_address?: string | null;
      saved_lat?: number | null;
      saved_lng?: number | null;
    };
    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }
    const coords = parseCoordinatePair(saved_lat, saved_lng);
    if (coords === 'invalid') {
      res.status(400).json({ error: 'Invalid delivery map coordinates.' });
      return;
    }
    const cleanEmail = email && email.trim() ? email.trim().toLowerCase() : null;
    db.prepare(
      'UPDATE users SET name = ?, email = ?, saved_address = ?, saved_lat = ?, saved_lng = ? WHERE id = ?'
    ).run(
      name.trim(),
      cleanEmail,
      saved_address?.trim() || null,
      coords ? coords.lat : null,
      coords ? coords.lng : null,
      req.authUser!.uid
    );
    const user = db
      .prepare('SELECT id, name, phone, email, role, saved_address, saved_lat, saved_lng FROM users WHERE id = ?')
      .get(req.authUser!.uid);
    res.json({ user });
  });

  // First-run admin claim (only works when ADMIN_PASSCODE is unset and no admin has been claimed yet)
  app.post('/api/auth/admin-claim', (req, res) => {
    if (isAdminClaimed()) {
      res.status(409).json({ error: 'Administrator account has already been claimed. Please sign in.' });
      return;
    }
    const { username, passcode } = req.body as { username?: string; passcode?: string };
    const cleanUser = username?.trim() || '';
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUser)) {
      res.status(400).json({
        error: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
      });
      return;
    }
    if (!passcode || passcode.length < 8) {
      res.status(400).json({ error: 'Choose an admin password with at least 8 characters.' });
      return;
    }

    const hash = hashPassword(passcode);
    const recoveryKey = generateRecoveryKey();
    const recoveryHash = hashPassword(recoveryKey);

    const tx = db.transaction(() => {
      const existing = db
        .prepare("SELECT value FROM cafe_settings WHERE key = 'admin_claimed_hash'")
        .get();
      if (existing) {
        throw new Error('ALREADY_CLAIMED');
      }
      db.prepare(
        "INSERT OR REPLACE INTO cafe_settings (key, value) VALUES ('admin_username', ?)"
      ).run(cleanUser);
      db.prepare(
        "INSERT INTO cafe_settings (key, value) VALUES ('admin_claimed_hash', ?)"
      ).run(hash);
      db.prepare(
        "INSERT OR REPLACE INTO cafe_settings (key, value) VALUES ('admin_recovery_hash', ?)"
      ).run(recoveryHash);
    });

    try {
      tx();
    } catch {
      res.status(409).json({ error: 'Administrator account has already been claimed.' });
      return;
    }

    const token = signToken({
      uid: 0,
      role: 'admin',
      name: cleanUser,
      phone: '+251116674490',
    });
    setAuthCookie(res, token, false);
    res.status(201).json({
      user: {
        id: 0,
        name: cleanUser,
        phone: '+251116674490',
        email: null,
        role: 'admin',
        saved_address: null,
      },
      token,
      recoveryKey,
    });
  });

  app.post('/api/auth/admin-login', (req, res) => {
    const { username, passcode } = req.body as { username?: string; passcode?: string };
    if (!username || !username.trim() || !passcode) {
      res.status(400).json({ error: 'Administrator username and password are required.' });
      return;
    }
    if (!isAdminClaimed()) {
      res.status(400).json({ error: 'No admin account set up yet. Complete first-time setup first.' });
      return;
    }
    if (!verifyAdminCredentials(username, passcode)) {
      res.status(401).json({ error: 'Incorrect administrator username or password.' });
      return;
    }

    const adminName = getAdminUsername();
    const token = signToken({
      uid: 0,
      role: 'admin',
      name: adminName,
      phone: '+251116674490',
    });
    setAuthCookie(res, token, false);
    res.json({
      user: {
        id: 0,
        name: adminName,
        phone: '+251116674490',
        email: null,
        role: 'admin',
        saved_address: null,
      },
      token,
    });
  });

  app.post('/api/auth/admin-recover', (req, res) => {
    const { username, recoveryKey, newPassword } = req.body as {
      username?: string;
      recoveryKey?: string;
      newPassword?: string;
    };
    if (!username || !recoveryKey || !newPassword) {
      res.status(400).json({ error: 'Username, recovery key, and new password are required.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }
    if (!isAdminClaimed()) {
      res.status(400).json({ error: 'No admin account set up yet.' });
      return;
    }
    if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0) {
      res.status(400).json({
        error:
          'ADMIN_PASSCODE is locked by server Secrets. Update ADMIN_PASSCODE in Settings -> Secrets to change it.',
      });
      return;
    }
    if (!verifyAdminRecoveryKey(username, recoveryKey)) {
      res.status(401).json({ error: 'Invalid username or recovery key.' });
      return;
    }

    const nextHash = hashPassword(newPassword);
    const nextRecoveryKey = generateRecoveryKey();
    const nextRecoveryHash = hashPassword(nextRecoveryKey);

    db.transaction(() => {
      db.prepare(
        "INSERT OR REPLACE INTO cafe_settings (key, value) VALUES ('admin_claimed_hash', ?)"
      ).run(nextHash);
      db.prepare(
        "INSERT OR REPLACE INTO cafe_settings (key, value) VALUES ('admin_recovery_hash', ?)"
      ).run(nextRecoveryHash);
    })();

    const adminName = getAdminUsername();
    const token = signToken({
      uid: 0,
      role: 'admin',
      name: adminName,
      phone: '+251116674490',
    });
    setAuthCookie(res, token, false);
    res.json({
      user: {
        id: 0,
        name: adminName,
        phone: '+251116674490',
        email: null,
        role: 'admin',
        saved_address: null,
      },
      token,
      newRecoveryKey: nextRecoveryKey,
    });
  });

  app.get('/api/admin/security', requireAdmin, (_req, res) => {
    const recoveryRow = db
      .prepare("SELECT value FROM cafe_settings WHERE key = 'admin_recovery_hash'")
      .get() as { value: string } | undefined;
    res.json({
      adminUsername: getAdminUsername(),
      hasRecoveryKey: Boolean(recoveryRow?.value),
      envOverrideActive: Boolean(process.env.ADMIN_PASSCODE?.trim()),
    });
  });

  app.patch('/api/admin/credentials', requireAdmin, (req, res) => {
    const { currentPassword, newUsername, newPassword } = req.body as {
      currentPassword?: string;
      newUsername?: string;
      newPassword?: string;
    };
    if (!currentPassword || !verifyAdminPasscode(currentPassword)) {
      res.status(401).json({ error: 'Current administrator password is incorrect.' });
      return;
    }
    if (newUsername && !/^[a-zA-Z0-9._-]{3,32}$/.test(newUsername.trim())) {
      res.status(400).json({
        error: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
      });
      return;
    }
    if (newPassword && newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword && process.env.ADMIN_PASSCODE?.trim()) {
      res.status(400).json({
        error: 'Password is managed by ADMIN_PASSCODE in server Secrets.',
      });
      return;
    }

    if (newUsername && newUsername.trim()) {
      db.prepare(
        "INSERT OR REPLACE INTO cafe_settings (key, value) VALUES ('admin_username', ?)"
      ).run(newUsername.trim());
    }
    if (newPassword) {
      db.prepare(
        "INSERT OR REPLACE INTO cafe_settings (key, value) VALUES ('admin_claimed_hash', ?)"
      ).run(hashPassword(newPassword));
    }

    res.json({ adminUsername: getAdminUsername() });
  });

  app.post('/api/admin/recovery-code', requireAdmin, (_req, res) => {
    const newRecoveryKey = generateRecoveryKey();
    db.prepare(
      "INSERT OR REPLACE INTO cafe_settings (key, value) VALUES ('admin_recovery_hash', ?)"
    ).run(hashPassword(newRecoveryKey));
    res.json({ recoveryKey: newRecoveryKey });
  });

  // ========== PUBLIC CATALOG & OFFERS ==========
  app.get('/api/menu', (_req, res) => {
    const categories = db
      .prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
      .all();
    const items = db
      .prepare(
        `SELECT m.*, c.name as category_name, c.slug as category_slug
         FROM menu_items m
         JOIN categories c ON c.id = m.category_id
         WHERE c.is_active = 1
         ORDER BY m.is_featured DESC, c.sort_order ASC, m.id ASC`
      )
      .all();
    const offers = db
      .prepare("SELECT * FROM offers WHERE is_active = 1 AND date(valid_until) >= date('now') ORDER BY id DESC")
      .all();
    const settings = getPublicSettings();
    res.json({ categories, items, offers, settings });
  });

  app.post('/api/offers/validate', (req, res) => {
    const { code, subtotal } = req.body as { code?: string; subtotal?: number };
    if (!code || typeof subtotal !== 'number') {
      res.status(400).json({ error: 'Offer code and subtotal are required.' });
      return;
    }
    const offer = db
      .prepare(
        "SELECT * FROM offers WHERE upper(code) = upper(?) AND is_active = 1 AND date(valid_until) >= date('now')"
      )
      .get(code.trim()) as
      | {
          id: number;
          title: string;
          code: string;
          discount_percent: number;
          min_order_etb: number;
        }
      | undefined;

    if (!offer) {
      res.status(404).json({ error: 'Offer code is invalid or expired.' });
      return;
    }
    if (subtotal < offer.min_order_etb) {
      res.status(400).json({
        error: `Minimum order of ${offer.min_order_etb} ETB required for ${offer.code}.`,
      });
      return;
    }
    const discountAmount = Math.round((subtotal * offer.discount_percent) / 100);
    res.json({ offer, discountAmount });
  });

  // ========== GOOGLE MAPS PROXY & CONFIG ==========
  app.get('/api/maps/config', (_req, res) => {
    const key = (
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();
    res.json({ enabled: Boolean(key), apiKey: key });
  });

  app.get('/api/maps/reverse-geocode', async (req, res) => {
    const coords = parseCoordinatePair(req.query.lat, req.query.lng);
    if (!coords || coords === 'invalid') {
      res.status(400).json({ error: 'Valid lat and lng query parameters are required.' });
      return;
    }

    const apiKey = (
      process.env.GOOGLE_MAPS_API_KEY ||
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      ''
    ).trim();
    if (!apiKey) {
      res.status(503).json({ error: 'Google Maps API key is not configured on the server.' });
      return;
    }

    try {
      const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      url.searchParams.set('location.latitude', String(coords.lat));
      url.searchParams.set('location.longitude', String(coords.lng));
      url.searchParams.set('languageCode', 'en');
      url.searchParams.set('regionCode', 'ET');

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });

      const data = (await response.json().catch(() => ({}))) as {
        results?: Array<{ placeId?: string; formattedAddress?: string }>;
        error?: { status?: string; message?: string };
      };

      if (response.status === 429 || data.error?.status === 'RESOURCE_EXHAUSTED') {
        res.status(429).json({
          error: 'RESOURCE_EXHAUSTED',
          quotaExceeded: true,
        });
        return;
      }

      if (!response.ok) {
        res.status(response.status).json({
          error: data.error?.message || `Reverse geocoding failed (${response.status})`,
        });
        return;
      }

      const topResult = data.results?.[0];
      res.json({
        formattedAddress: topResult?.formattedAddress || '',
        placeId: topResult?.placeId || null,
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Google Geocoding service.' });
    }
  });

  // ========== ORDERS & CHECKOUT ==========
  app.post('/api/orders', (req: AuthenticatedRequest, res) => {
    const settings = getPublicSettings();
    if (!req.authUser && !settings.guest_checkout_enabled) {
      res.status(401).json({ error: 'Guest ordering is currently disabled. Please sign in to order.' });
      return;
    }

    const {
      customerName,
      customerPhone,
      customerEmail,
      fulfillmentType,
      deliveryAddress,
      deliveryLat,
      deliveryLng,
      deliveryPlaceId,
      deliveryInstructions,
      paymentMethod,
      promoCode,
      items,
    } = req.body as {
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      fulfillmentType?: FulfillmentType;
      deliveryAddress?: string;
      deliveryLat?: number | null;
      deliveryLng?: number | null;
      deliveryPlaceId?: string | null;
      deliveryInstructions?: string;
      paymentMethod?: PaymentMethod;
      promoCode?: string;
      items?: Array<{ menuItemId: number; quantity: number }>;
    };

    if (!customerName || customerName.trim().length < 2) {
      res.status(400).json({ error: 'Customer full name is required.' });
      return;
    }
    if (!customerPhone || customerPhone.trim().length < 9) {
      res.status(400).json({ error: 'A valid phone number is required.' });
      return;
    }
    if (fulfillmentType !== 'delivery' && fulfillmentType !== 'pickup') {
      res.status(400).json({ error: 'Please choose Home delivery or Cafe pickup.' });
      return;
    }
    if (fulfillmentType === 'delivery' && (!deliveryAddress || deliveryAddress.trim().length < 5)) {
      res.status(400).json({ error: 'Please provide a complete delivery address.' });
      return;
    }
    const coords = parseCoordinatePair(deliveryLat, deliveryLng);
    if (coords === 'invalid') {
      res.status(400).json({ error: 'Invalid delivery map coordinates.' });
      return;
    }
    if (paymentMethod !== 'telebirr' && paymentMethod !== 'cbebirr') {
      res.status(400).json({ error: 'Please choose Telebirr or CBE Birr.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    const cleanEmail = customerEmail && customerEmail.trim() ? customerEmail.trim().toLowerCase() : null;
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Invalid email address format.' });
      return;
    }

    const normalizedPhone = normalizePhone(customerPhone.trim());

    const lookupItem = db.prepare(
      'SELECT id, name, price_etb, is_available FROM menu_items WHERE id = ?'
    );

    const validatedLines: Array<{
      menuItemId: number;
      name: string;
      unitPrice: number;
      quantity: number;
      lineTotal: number;
    }> = [];

    let subtotal = 0;
    for (const line of items) {
      const qty = Math.floor(Number(line.quantity));
      if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
        res.status(400).json({ error: 'Invalid item quantity.' });
        return;
      }
      const dbItem = lookupItem.get(Number(line.menuItemId)) as
        | { id: number; name: string; price_etb: number; is_available: number }
        | undefined;
      if (!dbItem) {
        res.status(400).json({ error: 'One or more menu items no longer exist.' });
        return;
      }
      if (!dbItem.is_available) {
        res.status(400).json({ error: `"${dbItem.name}" is currently unavailable.` });
        return;
      }
      const lineTotal = dbItem.price_etb * qty;
      subtotal += lineTotal;
      validatedLines.push({
        menuItemId: dbItem.id,
        name: dbItem.name,
        unitPrice: dbItem.price_etb,
        quantity: qty,
        lineTotal,
      });
    }

    let discountEtb = 0;
    let appliedPromo: string | null = null;
    if (promoCode && promoCode.trim()) {
      const offer = db
        .prepare(
          "SELECT * FROM offers WHERE upper(code) = upper(?) AND is_active = 1 AND date(valid_until) >= date('now')"
        )
        .get(promoCode.trim()) as
        | { code: string; discount_percent: number; min_order_etb: number }
        | undefined;
      if (offer && subtotal >= offer.min_order_etb) {
        discountEtb = Math.round((subtotal * offer.discount_percent) / 100);
        appliedPromo = offer.code;
      }
    }

    const discountedSubtotal = Math.max(0, subtotal - discountEtb);
    const deliveryFee =
      fulfillmentType === 'pickup' || discountedSubtotal >= settings.free_delivery_threshold_etb
        ? 0
        : settings.delivery_fee_etb;
    const totalEtb = discountedSubtotal + deliveryFee;

    let orderNumber = generateOrderNumber();
    while (db.prepare('SELECT id FROM orders WHERE order_number = ?').get(orderNumber)) {
      orderNumber = generateOrderNumber();
    }

    const savedLat = fulfillmentType === 'delivery' && coords ? coords.lat : null;
    const savedLng = fulfillmentType === 'delivery' && coords ? coords.lng : null;
    const savedPlaceId =
      fulfillmentType === 'delivery' && deliveryPlaceId ? String(deliveryPlaceId).trim().slice(0, 128) : null;

    let validUserId: number | null = null;
    if (req.authUser && req.authUser.role === 'customer' && req.authUser.uid > 0) {
      const existingUser = db
        .prepare('SELECT id FROM users WHERE id = ?')
        .get(req.authUser.uid) as { id: number } | undefined;
      if (existingUser) {
        validUserId = existingUser.id;
      }
    }

    const insertTx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO orders (
            order_number, user_id, customer_name, customer_phone, customer_email,
            fulfillment_type, delivery_address, delivery_lat, delivery_lng, delivery_place_id,
            delivery_instructions, subtotal_etb, discount_etb, delivery_fee_etb, total_etb, promo_code,
            payment_method, payment_status, order_status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Order received')`
        )
        .run(
          orderNumber,
          validUserId,
          customerName.trim(),
          normalizedPhone,
          cleanEmail,
          fulfillmentType,
          fulfillmentType === 'delivery' ? deliveryAddress!.trim() : 'Cafe Pickup — Bole Medhanialem',
          savedLat,
          savedLng,
          savedPlaceId,
          deliveryInstructions?.trim() || null,
          subtotal,
          discountEtb,
          deliveryFee,
          totalEtb,
          appliedPromo,
          paymentMethod
        );

      const orderId = Number(info.lastInsertRowid);
      const insertOrderItem = db.prepare(
        `INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price_etb, quantity, line_total_etb)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const l of validatedLines) {
        insertOrderItem.run(orderId, l.menuItemId, l.name, l.unitPrice, l.quantity, l.lineTotal);
      }

      if (validUserId !== null && fulfillmentType === 'delivery' && deliveryAddress) {
        db.prepare(
          'UPDATE users SET saved_address = ?, saved_lat = COALESCE(?, saved_lat), saved_lng = COALESCE(?, saved_lng) WHERE id = ?'
        ).run(deliveryAddress.trim(), savedLat, savedLng, validUserId);
      }

      return orderId;
    });

    try {
      const newOrderId = insertTx();
      const createdOrder = hydrateOrder(
        db.prepare('SELECT * FROM orders WHERE id = ?').get(newOrderId) as Order
      );

      createNotification({
        orderNumber: createdOrder.order_number,
        userId: createdOrder.user_id,
        targetRole: 'admin',
        type: 'new_order',
        title: `New Order ${createdOrder.order_number}`,
        message: `${createdOrder.customer_name} placed a ${createdOrder.fulfillment_type} order for ${createdOrder.total_etb.toFixed(0)} ETB (${createdOrder.payment_method.toUpperCase()} · Payment Pending).`,
      });

      broadcastEvent('order:updated', createdOrder as unknown as Record<string, unknown>, {
        userId: createdOrder.user_id,
        orderNumber: createdOrder.order_number,
      });

      res.status(201).json({ order: createdOrder });
    } catch (err) {
      console.error('Failed to create order:', err);
      res.status(500).json({ error: 'Unable to save your order right now. Please try again.' });
    }
  });

  app.get('/api/orders/my', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authUser!.role !== 'customer') {
      res.json({ orders: [] });
      return;
    }
    const orders = db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY datetime(created_at) DESC, id DESC')
      .all(req.authUser!.uid) as Order[];
    res.json({ orders: orders.map(hydrateOrder) });
  });

  app.get('/api/orders/track/:orderNumber', (req, res) => {
    const orderNumber = req.params.orderNumber.trim().toUpperCase();
    const order = db
      .prepare('SELECT * FROM orders WHERE upper(order_number) = ?')
      .get(orderNumber) as Order | undefined;
    if (!order) {
      res.status(404).json({ error: `Order ${orderNumber} was not found.` });
      return;
    }
    const notifications = db
      .prepare(
        "SELECT * FROM notifications WHERE upper(order_number) = ? AND target_role != 'admin' ORDER BY id DESC"
      )
      .all(orderNumber);

    res.json({ order: hydrateOrder(order), notifications });
  });

  // Customer confirms they received their food / delivery
  app.post('/api/orders/:orderNumber/confirm-delivery', (req: AuthenticatedRequest, res) => {
    const orderNumber = req.params.orderNumber.trim().toUpperCase();
    const { customerPhone, rating, feedback } = req.body as {
      customerPhone?: string;
      rating?: number;
      feedback?: string;
    };

    const order = db
      .prepare('SELECT * FROM orders WHERE upper(order_number) = ?')
      .get(orderNumber) as Order | undefined;

    if (!order) {
      res.status(404).json({ error: `Order ${orderNumber} was not found.` });
      return;
    }

    if (order.payment_status !== 'Successful') {
      res.status(400).json({ error: 'Payment must be confirmed before confirming delivery.' });
      return;
    }

    if (
      order.order_status !== 'Ready for pickup / Out for delivery' &&
      order.order_status !== 'Delivered / Completed'
    ) {
      res.status(400).json({
        error: 'Delivery can only be confirmed once the order is ready or out for delivery.',
      });
      return;
    }

    const isAuthenticatedOwner =
      Boolean(req.authUser && req.authUser.uid > 0 && order.user_id === req.authUser.uid);
    const phoneMatches =
      Boolean(customerPhone && customerPhone.trim()) &&
      normalizePhone(customerPhone!.trim()) === order.customer_phone;

    if (!isAuthenticatedOwner && !phoneMatches) {
      res.status(403).json({
        error: 'Please enter the phone number used on this order to confirm delivery.',
      });
      return;
    }

    let cleanRating: number | null = null;
    if (rating !== undefined && rating !== null) {
      const r = Math.round(Number(rating));
      if (!Number.isFinite(r) || r < 1 || r > 5) {
        res.status(400).json({ error: 'Rating must be between 1 and 5.' });
        return;
      }
      cleanRating = r;
    }

    const cleanFeedback = feedback && feedback.trim() ? feedback.trim().slice(0, 300) : null;

    db.prepare(
      `UPDATE orders
       SET order_status = 'Delivered / Completed',
           delivered_at = COALESCE(delivered_at, datetime('now')),
           delivery_confirmed_by_customer = 1,
           delivery_confirmed_at = datetime('now'),
           delivery_confirmed_by = 'customer',
           delivery_rating = COALESCE(?, delivery_rating),
           delivery_feedback = COALESCE(?, delivery_feedback),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(cleanRating, cleanFeedback, order.id);

    const updated = hydrateOrder(
      db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
    );

    const ratingLabel = cleanRating ? ` · Rated ${cleanRating}/5` : '';
    const feedbackLabel = cleanFeedback ? ` — "${cleanFeedback}"` : '';

    createNotification({
      orderNumber: updated.order_number,
      userId: updated.user_id,
      targetRole: 'admin',
      type: 'delivery_confirmed',
      title: `Delivery Confirmed by Customer: ${updated.order_number}`,
      message: `${updated.customer_name} confirmed receiving their ${
        updated.fulfillment_type === 'pickup' ? 'pickup' : 'delivery'
      } order (${updated.total_etb.toFixed(0)} ETB)${ratingLabel}${feedbackLabel}.`,
    });

    broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
      userId: updated.user_id,
      orderNumber: updated.order_number,
    });

    res.json({ order: updated });
  });

  // ========== PAYMENT GATEWAY INTEGRATION ==========
  app.post('/api/payments/initiate', async (req, res) => {
    const { orderNumber, provider } = req.body as {
      orderNumber?: string;
      provider?: PaymentMethod;
    };
    if (!orderNumber) {
      res.status(400).json({ error: 'Order number is required.' });
      return;
    }

    const order = db
      .prepare('SELECT * FROM orders WHERE upper(order_number) = ?')
      .get(orderNumber.trim().toUpperCase()) as Order | undefined;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.payment_status === 'Successful') {
      res.status(400).json({ error: 'This order has already been paid.' });
      return;
    }

    const chosenProvider: PaymentMethod =
      provider === 'telebirr' || provider === 'cbebirr' ? provider : order.payment_method;

    const appBaseUrl =
      process.env.APP_URL ||
      `${req.protocol}://${req.get('x-forwarded-host') || req.get('host')}`;

    try {
      const result = await initiateGatewayPayment(order, chosenProvider, appBaseUrl);
      db.prepare(
        `UPDATE orders
         SET payment_method = ?, payment_status = 'Pending', payment_reference = ?, gateway_tx_id = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(chosenProvider, result.paymentReference, result.gatewayTxId, order.id);

      const updated = hydrateOrder(
        db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
      );
      broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
        userId: updated.user_id,
        orderNumber: updated.order_number,
      });

      res.json({ payment: result, order: updated });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to reach payment gateway.',
      });
    }
  });

  // Official provider callback / signed gateway verification webhook
  app.post('/api/payments/webhook/:provider', (req, res) => {
    const provider = req.params.provider;
    if (provider !== 'telebirr' && provider !== 'cbebirr') {
      res.status(400).json({ error: 'Unsupported payment provider.' });
      return;
    }

    const { orderNumber, paymentReference, status, signature, providerTxId } = req.body as {
      orderNumber?: string;
      paymentReference?: string;
      status?: 'Successful' | 'Failed';
      signature?: string;
      providerTxId?: string;
    };

    if (!orderNumber || !paymentReference || (status !== 'Successful' && status !== 'Failed')) {
      res.status(400).json({ error: 'Invalid payment callback payload.' });
      return;
    }

    const order = db
      .prepare('SELECT * FROM orders WHERE upper(order_number) = ?')
      .get(orderNumber.trim().toUpperCase()) as Order | undefined;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (order.payment_reference !== paymentReference) {
      res.status(400).json({ error: 'Payment reference mismatch.' });
      return;
    }

    const expectedData = `${order.order_number}:${paymentReference}:${order.total_etb.toFixed(2)}`;
    if (!signature || !verifyGatewaySignature(expectedData, signature)) {
      res.status(403).json({ error: 'Invalid payment gateway signature. Transaction not confirmed.' });
      return;
    }

    if (status === 'Successful') {
      const nextStatus: OrderStatus =
        order.order_status === 'Order received' ? 'Order confirmed' : order.order_status;

      db.prepare(
        `UPDATE orders
         SET payment_status = 'Successful',
             gateway_tx_id = COALESCE(?, gateway_tx_id),
             payment_verified_by = ?,
             payment_verified_at = datetime('now'),
             payment_note = 'Confirmed via payment gateway webhook',
             order_status = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(providerTxId || null, `gateway:${provider}`, nextStatus, order.id);

      const updated = hydrateOrder(
        db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
      );

      createNotification({
        orderNumber: updated.order_number,
        userId: updated.user_id,
        targetRole: 'customer',
        type: 'payment_confirmed',
        title: `Payment Confirmed (${provider === 'telebirr' ? 'Telebirr' : 'CBE Birr'})`,
        message: `${updated.total_etb.toFixed(0)} ETB received for order ${updated.order_number}. Ref: ${paymentReference}.`,
      });

      createNotification({
        orderNumber: updated.order_number,
        userId: updated.user_id,
        targetRole: 'customer',
        type: 'order_confirmed',
        title: `Order ${updated.order_number} Confirmed`,
        message: `Nati Cafe has confirmed your order and is queuing it for preparation.`,
      });

      broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
        userId: updated.user_id,
        orderNumber: updated.order_number,
      });

      res.json({ ok: true, order: updated });
      return;
    }

    db.prepare(
      `UPDATE orders
       SET payment_status = 'Failed',
           payment_verified_by = ?,
           payment_verified_at = datetime('now'),
           payment_note = 'Declined or failed at payment gateway',
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(`gateway:${provider}`, order.id);

    const updated = hydrateOrder(
      db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
    );

    createNotification({
      orderNumber: updated.order_number,
      userId: updated.user_id,
      targetRole: 'customer',
      type: 'payment_failed',
      title: `Payment Failed for ${updated.order_number}`,
      message: `${provider === 'telebirr' ? 'Telebirr' : 'CBE Birr'} transaction was declined or timed out. You can retry payment anytime.`,
    });

    broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
      userId: updated.user_id,
      orderNumber: updated.order_number,
    });

    res.json({ ok: true, order: updated });
  });

  // Customer submits Telebirr / CBE Birr transaction reference & optional receipt screenshot for staff verification
  app.post('/api/payments/proof', handleSingleUpload('proofImage'), (req, res) => {
    const { orderNumber, payerPhone, customerTxReference } = req.body as {
      orderNumber?: string;
      payerPhone?: string;
      customerTxReference?: string;
    };

    if (!orderNumber || !orderNumber.trim()) {
      res.status(400).json({ error: 'Order number is required.' });
      return;
    }

    const cleanTxRef = customerTxReference ? customerTxReference.trim() : '';
    if (!req.file && cleanTxRef.length < 4) {
      res.status(400).json({
        error:
          'Please enter a Telebirr or CBE Birr transaction ID (at least 4 characters) or upload a receipt screenshot.',
      });
      return;
    }

    const order = db
      .prepare('SELECT * FROM orders WHERE upper(order_number) = ?')
      .get(orderNumber.trim().toUpperCase()) as Order | undefined;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.order_status === 'Cancelled') {
      res.status(400).json({ error: 'Cannot attach payment proof to a cancelled order.' });
      return;
    }

    const proofUrl = req.file ? `/uploads/${req.file.filename}` : order.payment_proof_url;
    const nextTxRef = cleanTxRef.length >= 4 ? cleanTxRef : order.customer_tx_reference;
    const cleanPayerPhone = payerPhone?.trim() ? normalizePhone(payerPhone.trim()) : order.payer_phone;
    const nextPaymentStatus = order.payment_status === 'Successful' ? 'Successful' : 'Pending';

    db.prepare(
      `UPDATE orders
       SET payer_phone = ?,
           customer_tx_reference = ?,
           payment_proof_url = ?,
           payment_status = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(cleanPayerPhone, nextTxRef, proofUrl, nextPaymentStatus, order.id);

    const updated = hydrateOrder(
      db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
    );

    const proofSummaryParts: string[] = [];
    if (nextTxRef) proofSummaryParts.push(`TX ID "${nextTxRef}"`);
    if (req.file) proofSummaryParts.push('receipt screenshot');

    createNotification({
      orderNumber: updated.order_number,
      userId: updated.user_id,
      targetRole: 'admin',
      type: 'payment_proof_submitted',
      title: `Payment Proof Submitted: ${updated.order_number}`,
      message: `${updated.customer_name} uploaded ${updated.payment_method.toUpperCase()} ${proofSummaryParts.join(
        ' & '
      )} (${updated.total_etb.toFixed(0)} ETB).`,
    });

    broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
      userId: updated.user_id,
      orderNumber: updated.order_number,
    });

    res.json({ order: updated });
  });

  // ========== NOTIFICATIONS & REAL-TIME SSE ==========
  app.get('/api/notifications', (req: AuthenticatedRequest, res) => {
    const orderNumber = typeof req.query.orderNumber === 'string' ? req.query.orderNumber.trim().toUpperCase() : '';
    if (req.authUser?.role === 'admin') {
      const list = db
        .prepare("SELECT * FROM notifications WHERE target_role = 'admin' ORDER BY id DESC LIMIT 30")
        .all();
      res.json({ notifications: list });
      return;
    }
    if (req.authUser && req.authUser.uid > 0) {
      const list = db
        .prepare(
          "SELECT * FROM notifications WHERE user_id = ? AND target_role != 'admin' ORDER BY id DESC LIMIT 40"
        )
        .all(req.authUser.uid);
      res.json({ notifications: list });
      return;
    }
    if (orderNumber) {
      const list = db
        .prepare(
          "SELECT * FROM notifications WHERE upper(order_number) = ? AND target_role != 'admin' ORDER BY id DESC LIMIT 20"
        )
        .all(orderNumber);
      res.json({ notifications: list });
      return;
    }
    res.json({ notifications: [] });
  });

  app.patch('/api/notifications/:id/read', (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid notification ID' });
      return;
    }
    if (req.authUser?.role === 'admin') {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
    } else if (req.authUser && req.authUser.uid > 0) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
        id,
        req.authUser.uid
      );
    } else {
      const orderNumber = typeof req.body?.orderNumber === 'string' ? req.body.orderNumber.trim().toUpperCase() : '';
      if (!orderNumber) {
        res.status(403).json({ error: 'Unauthorized' });
        return;
      }
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND upper(order_number) = ?').run(
        id,
        orderNumber
      );
    }
    res.json({ ok: true });
  });

  app.get('/api/events', (req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const clientId = crypto.randomUUID();
    const orderNumber =
      typeof req.query.orderNumber === 'string'
        ? req.query.orderNumber.trim().toUpperCase()
        : undefined;

    registerSseClient({
      id: clientId,
      res,
      userId: req.authUser?.uid,
      role: req.authUser?.role,
      orderNumber,
    });

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unregisterSseClient(clientId);
    });
  });

  // ========== ADMIN DASHBOARD ROUTES ==========
  app.post('/api/admin/upload', requireAdmin, handleSingleUpload('image'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Please select an image file (JPG, PNG, WEBP, or GIF).' });
      return;
    }
    res.status(201).json({ imageUrl: `/uploads/${req.file.filename}` });
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const orders = (
      db.prepare('SELECT * FROM orders ORDER BY datetime(created_at) DESC, id DESC').all() as Order[]
    ).map(hydrateOrder);

    const categories = db
      .prepare('SELECT * FROM categories ORDER BY sort_order ASC, id ASC')
      .all();

    const items = db
      .prepare(
        `SELECT m.*, c.name as category_name, c.slug as category_slug
         FROM menu_items m
         JOIN categories c ON c.id = m.category_id
         ORDER BY c.sort_order ASC, m.id DESC`
      )
      .all();

    const offers = db.prepare('SELECT * FROM offers ORDER BY id DESC').all();
    const settings = getPublicSettings();

    const daily = db
      .prepare(
        `SELECT COUNT(*) as orders, COALESCE(SUM(total_etb), 0) as revenue_etb
         FROM orders
         WHERE payment_status = 'Successful' AND date(created_at) = date('now')`
      )
      .get() as { orders: number; revenue_etb: number };

    const weekly = db
      .prepare(
        `SELECT COUNT(*) as orders, COALESCE(SUM(total_etb), 0) as revenue_etb
         FROM orders
         WHERE payment_status = 'Successful' AND datetime(created_at) >= datetime('now', '-7 days')`
      )
      .get() as { orders: number; revenue_etb: number };

    const monthly = db
      .prepare(
        `SELECT COUNT(*) as orders, COALESCE(SUM(total_etb), 0) as revenue_etb
         FROM orders
         WHERE payment_status = 'Successful' AND datetime(created_at) >= datetime('now', '-30 days')`
      )
      .get() as { orders: number; revenue_etb: number };

    const allTime = db
      .prepare(
        `SELECT COUNT(*) as orders, COALESCE(SUM(total_etb), 0) as revenue_etb
         FROM orders
         WHERE payment_status = 'Successful'`
      )
      .get() as { orders: number; revenue_etb: number };

    const popularItems = db
      .prepare(
        `SELECT oi.item_name, SUM(oi.quantity) as total_quantity, SUM(oi.line_total_etb) as total_revenue_etb
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE o.order_status != 'Cancelled'
         GROUP BY oi.item_name
         ORDER BY total_quantity DESC
         LIMIT 6`
      )
      .all() as SalesReport['popular_items'];

    const recentDailySeries = db
      .prepare(
        `SELECT date(created_at) as day, COUNT(*) as orders, COALESCE(SUM(total_etb), 0) as revenue_etb
         FROM orders
         WHERE payment_status = 'Successful' AND datetime(created_at) >= datetime('now', '-7 days')
         GROUP BY date(created_at)
         ORDER BY day ASC`
      )
      .all() as SalesReport['recent_daily_series'];

    const reports: SalesReport = {
      daily,
      weekly,
      monthly,
      all_time: allTime,
      popular_items: popularItems,
      recent_daily_series: recentDailySeries,
    };

    const riders = db
      .prepare(
        'SELECT id, name, phone, vehicle_info, is_active, created_at FROM riders ORDER BY id DESC'
      )
      .all() as Rider[];

    res.json({ orders, categories, items, offers, settings, reports, riders });
  });

  app.post('/api/admin/menu', requireAdmin, (req, res) => {
    const { category_id, name, description, price_etb, image_url, is_available, is_featured, prep_minutes } =
      req.body as {
        category_id?: number;
        name?: string;
        description?: string;
        price_etb?: number;
        image_url?: string;
        is_available?: boolean | number;
        is_featured?: boolean | number;
        prep_minutes?: number;
      };

    if (!category_id || !name || !description || !price_etb || Number(price_etb) <= 0) {
      res.status(400).json({ error: 'Category, name, description, and positive ETB price are required.' });
      return;
    }

    const safeImage =
      image_url && (image_url.startsWith('/src/assets/') || image_url.startsWith('/uploads/') || image_url.startsWith('https://'))
        ? image_url
        : '/src/assets/images/dish_coffee_macchiato_1795596848251.jpg';

    const info = db
      .prepare(
        `INSERT INTO menu_items (category_id, name, description, price_etb, image_url, is_available, is_featured, prep_minutes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(category_id),
        name.trim(),
        description.trim(),
        Number(price_etb),
        safeImage,
        is_available === false || is_available === 0 ? 0 : 1,
        is_featured ? 1 : 0,
        Number(prep_minutes) || 15
      );

    const item = db
      .prepare(
        `SELECT m.*, c.name as category_name, c.slug as category_slug
         FROM menu_items m JOIN categories c ON c.id = m.category_id
         WHERE m.id = ?`
      )
      .get(Number(info.lastInsertRowid));
    res.status(201).json({ item });
  });

  app.patch('/api/admin/menu/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Menu item not found.' });
      return;
    }

    const { category_id, name, description, price_etb, image_url, is_available, is_featured, prep_minutes } =
      req.body as Record<string, unknown>;

    const nextImage =
      typeof image_url === 'string' &&
      (image_url.startsWith('/src/assets/') || image_url.startsWith('/uploads/') || image_url.startsWith('https://'))
        ? image_url
        : (existing.image_url as string);

    db.prepare(
      `UPDATE menu_items
       SET category_id = ?, name = ?, description = ?, price_etb = ?, image_url = ?, is_available = ?, is_featured = ?, prep_minutes = ?
       WHERE id = ?`
    ).run(
      category_id !== undefined ? Number(category_id) : existing.category_id,
      typeof name === 'string' && name.trim() ? name.trim() : existing.name,
      typeof description === 'string' && description.trim() ? description.trim() : existing.description,
      price_etb !== undefined && Number(price_etb) > 0 ? Number(price_etb) : existing.price_etb,
      nextImage,
      is_available !== undefined ? (is_available ? 1 : 0) : existing.is_available,
      is_featured !== undefined ? (is_featured ? 1 : 0) : existing.is_featured,
      prep_minutes !== undefined ? Number(prep_minutes) : existing.prep_minutes,
      id
    );

    const item = db
      .prepare(
        `SELECT m.*, c.name as category_name, c.slug as category_slug
         FROM menu_items m JOIN categories c ON c.id = m.category_id
         WHERE m.id = ?`
      )
      .get(id);
    res.json({ item });
  });

  app.delete('/api/admin/menu/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM menu_items WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const { name } = req.body as { name?: string };
    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const maxOrder = (
      db.prepare('SELECT COALESCE(MAX(sort_order), 0) as maxOrder FROM categories').get() as {
        maxOrder: number;
      }
    ).maxOrder;
    try {
      const info = db
        .prepare('INSERT INTO categories (name, slug, sort_order) VALUES (?, ?, ?)')
        .run(name.trim(), slug, maxOrder + 1);
      const category = db
        .prepare('SELECT * FROM categories WHERE id = ?')
        .get(Number(info.lastInsertRowid));
      res.status(201).json({ category });
    } catch {
      res.status(409).json({ error: 'Category already exists.' });
    }
  });

  app.patch('/api/admin/categories/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const { name, is_active } = req.body as { name?: string; is_active?: boolean | number };
    const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id) as
      | { id: number; name: string; is_active: number }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    db.prepare('UPDATE categories SET name = ?, is_active = ? WHERE id = ?').run(
      name && name.trim() ? name.trim() : existing.name,
      is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
      id
    );
    const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
    res.json({ category });
  });

  app.patch('/api/admin/orders/:id/status', requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const { status, rejectionReason } = req.body as {
      status?: OrderStatus;
      rejectionReason?: string;
    };

    if (!status || !ALLOWED_ORDER_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Order | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (
      status !== 'Cancelled' &&
      status !== 'Order received' &&
      existing.payment_status !== 'Successful'
    ) {
      res.status(400).json({
        error: 'Cannot confirm or prepare an order before payment provider confirmation.',
      });
      return;
    }

    if (status === 'Delivered / Completed') {
      const staffVerifier = `staff:${req.authUser?.name || 'admin'}`;
      db.prepare(
        `UPDATE orders
         SET order_status = ?,
             rejection_reason = NULL,
             delivered_at = COALESCE(delivered_at, datetime('now')),
             delivery_confirmed_by = COALESCE(delivery_confirmed_by, ?),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(status, staffVerifier, id);
    } else {
      db.prepare(
        `UPDATE orders
         SET order_status = ?, rejection_reason = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(status, status === 'Cancelled' ? rejectionReason?.trim() || 'Cancelled by cafe staff' : null, id);
    }

    const updated = hydrateOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Order);

    if (status === 'Cancelled') {
      createNotification({
        orderNumber: updated.order_number,
        userId: updated.user_id,
        targetRole: 'customer',
        type: 'order_cancelled',
        title: `Order ${updated.order_number} Cancelled`,
        message: updated.rejection_reason || 'Your order was cancelled by Nati Cafe staff.',
      });
    } else if (status === 'Order confirmed') {
      createNotification({
        orderNumber: updated.order_number,
        userId: updated.user_id,
        targetRole: 'customer',
        type: 'order_confirmed',
        title: `Order ${updated.order_number} Confirmed`,
        message: 'Your order has been accepted by the Nati Cafe kitchen.',
      });
    } else {
      createNotification({
        orderNumber: updated.order_number,
        userId: updated.user_id,
        targetRole: 'customer',
        type: 'status_updated',
        title: `Order ${updated.order_number}: ${status}`,
        message:
          status === 'Preparing food'
            ? 'Our chefs and baristas are freshly preparing your order.'
            : status === 'Ready for pickup / Out for delivery'
            ? updated.fulfillment_type === 'pickup'
              ? 'Your order is hot and ready for pickup at Nati Cafe counter.'
              : 'Your Nati Cafe rider is on the way to your address.'
            : 'Order completed. Enjoy your meal from Nati Cafe!',
      });
    }

    broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
      userId: updated.user_id,
      orderNumber: updated.order_number,
    });

    res.json({ order: updated });
  });

  // Staff manual payment approval / decline endpoint
  app.patch('/api/admin/orders/:id/payment', requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const { action, verifiedTxId, note } = req.body as {
      action?: 'approve' | 'decline';
      verifiedTxId?: string;
      note?: string;
    };

    if (action !== 'approve' && action !== 'decline') {
      res.status(400).json({ error: 'Payment action must be "approve" or "decline".' });
      return;
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Order | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const settings = getPublicSettings();
    if (action === 'approve' && settings.payment_approval_mode === 'gateway_only') {
      res.status(400).json({
        error:
          'Manual staff approval is disabled (Cafe Settings is set to Automatic Gateway Only).',
      });
      return;
    }
    if (action === 'approve' && !order.payment_proof_url) {
      res.status(400).json({
        error: 'Cannot approve payment until the customer has uploaded payment proof.',
      });
      return;
    }

    const verifier = `staff:${req.authUser?.name || 'admin'}`;

    if (action === 'approve') {
      const nextStatus: OrderStatus =
        order.order_status === 'Order received' ? 'Order confirmed' : order.order_status;
      const finalTxId = verifiedTxId?.trim() || order.customer_tx_reference || order.gateway_tx_id;

      db.prepare(
        `UPDATE orders
         SET payment_status = 'Successful',
             gateway_tx_id = COALESCE(?, gateway_tx_id),
             payment_verified_by = ?,
             payment_verified_at = datetime('now'),
             payment_note = ?,
             order_status = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        finalTxId || null,
        verifier,
        note?.trim() || 'Verified & approved by Nati Cafe staff',
        nextStatus,
        order.id
      );

      const updated = hydrateOrder(
        db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
      );

      createNotification({
        orderNumber: updated.order_number,
        userId: updated.user_id,
        targetRole: 'customer',
        type: 'payment_confirmed',
        title: `Payment Approved (${updated.payment_method === 'telebirr' ? 'Telebirr' : 'CBE Birr'})`,
        message: `${updated.total_etb.toFixed(0)} ETB verified for order ${updated.order_number}${
          finalTxId ? ` (TX: ${finalTxId})` : ''
        }.`,
      });

      createNotification({
        orderNumber: updated.order_number,
        userId: updated.user_id,
        targetRole: 'customer',
        type: 'order_confirmed',
        title: `Order ${updated.order_number} Confirmed`,
        message: 'Nati Cafe staff approved your payment and sent your order to the kitchen.',
      });

      broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
        userId: updated.user_id,
        orderNumber: updated.order_number,
      });

      res.json({ order: updated });
      return;
    }

    db.prepare(
      `UPDATE orders
       SET payment_status = 'Failed',
           payment_verified_by = ?,
           payment_verified_at = datetime('now'),
           payment_note = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(verifier, note?.trim() || 'Payment reference could not be verified by staff', order.id);

    const updated = hydrateOrder(
      db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
    );

    createNotification({
      orderNumber: updated.order_number,
      userId: updated.user_id,
      targetRole: 'customer',
      type: 'payment_failed',
      title: `Payment Not Verified: ${updated.order_number}`,
      message:
        updated.payment_note ||
        'Your payment could not be verified. Please double-check your transaction ID or retry payment.',
    });

    broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
      userId: updated.user_id,
      orderNumber: updated.order_number,
    });

    res.json({ order: updated });
  });

  app.post('/api/admin/offers', requireAdmin, (req, res) => {
    const { title, subtitle, code, discount_percent, min_order_etb, valid_until } = req.body as {
      title?: string;
      subtitle?: string;
      code?: string;
      discount_percent?: number;
      min_order_etb?: number;
      valid_until?: string;
    };
    if (!title || !code || !discount_percent || discount_percent <= 0 || discount_percent > 80) {
      res.status(400).json({ error: 'Valid offer title, code, and discount percentage (1-80) required.' });
      return;
    }
    try {
      const info = db
        .prepare(
          `INSERT INTO offers (title, subtitle, code, discount_percent, min_order_etb, is_active, valid_until)
           VALUES (?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          title.trim(),
          (subtitle || '').trim(),
          code.trim().toUpperCase(),
          Number(discount_percent),
          Number(min_order_etb) || 0,
          valid_until || '2026-12-31'
        );
      const offer = db.prepare('SELECT * FROM offers WHERE id = ?').get(Number(info.lastInsertRowid));
      res.status(201).json({ offer });
    } catch {
      res.status(409).json({ error: 'Promo code already exists.' });
    }
  });

  app.patch('/api/admin/offers/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const { is_active } = req.body as { is_active?: boolean | number };
    db.prepare('UPDATE offers SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, id);
    const offer = db.prepare('SELECT * FROM offers WHERE id = ?').get(id);
    res.json({ offer });
  });

  app.delete('/api/admin/offers/:id', requireAdmin, (req, res) => {
    db.prepare('DELETE FROM offers WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.patch('/api/admin/settings', requireAdmin, (req, res) => {
    const allowedKeys = [
      'guest_checkout_enabled',
      'delivery_fee_etb',
      'free_delivery_threshold_etb',
      'phone',
      'whatsapp',
      'address',
      'maps_url',
      'opening_hours',
      'instagram_url',
      'facebook_url',
      'tiktok_url',
      'telebirr_account_name',
      'telebirr_account_number',
      'cbebirr_account_name',
      'cbebirr_account_number',
      'payment_approval_mode',
    ];
    const urlKeys = new Set(['maps_url', 'instagram_url', 'facebook_url', 'tiktok_url']);
    const body = req.body as Record<string, unknown>;
    const upsert = db.prepare('INSERT OR REPLACE INTO cafe_settings (key, value) VALUES (?, ?)');
    for (const key of allowedKeys) {
      if (body[key] !== undefined) {
        const val = String(body[key]).trim();
        if (urlKeys.has(key) && val && !/^https?:\/\//i.test(val)) {
          res.status(400).json({ error: `Invalid URL scheme for ${key}. Use https://` });
          return;
        }
        if (
          key === 'payment_approval_mode' &&
          !['both', 'gateway_only', 'manual_staff'].includes(val)
        ) {
          res.status(400).json({ error: 'Invalid payment approval mode.' });
          return;
        }
        upsert.run(key, val);
      }
    }
    res.json({ settings: getPublicSettings() });
  });

  // ========== DELIVERY RIDER PORTAL & ADMIN RIDER MANAGEMENT ==========
  app.get('/api/delivery/status', (_req, res) => {
    res.json({ riderClaimed: isAnyRiderCreated() });
  });

  app.post('/api/delivery/claim', (req, res) => {
    if (isAnyRiderCreated()) {
      res.status(409).json({
        error: 'Delivery rider accounts already exist. Please sign in or ask Admin to add your rider account.',
      });
      return;
    }
    const { name, phone, password, vehicleInfo, remember } = req.body as {
      name?: string;
      phone?: string;
      password?: string;
      vehicleInfo?: string;
      remember?: boolean;
    };
    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Please enter the delivery rider full name.' });
      return;
    }
    if (!phone || phone.trim().length < 9) {
      res.status(400).json({ error: 'Please enter a valid Ethiopian phone number.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Choose a rider password with at least 8 characters.' });
      return;
    }

    const normalized = normalizePhone(phone.trim());
    const hash = hashPassword(password);
    const cleanVehicle = vehicleInfo?.trim() || null;

    let riderId = 0;
    try {
      const tx = db.transaction(() => {
        const countRow = db.prepare('SELECT COUNT(*) as count FROM riders').get() as {
          count: number;
        };
        if (countRow.count > 0) {
          throw new Error('ALREADY_CLAIMED');
        }
        const info = db
          .prepare(
            `INSERT INTO riders (name, phone, password_hash, vehicle_info, is_active)
             VALUES (?, ?, ?, ?, 1)`
          )
          .run(name.trim(), normalized, hash, cleanVehicle);
        return Number(info.lastInsertRowid);
      });
      riderId = tx();
    } catch {
      res.status(409).json({ error: 'Delivery rider accounts already exist. Please sign in.' });
      return;
    }

    const token = signToken({
      uid: riderId,
      role: 'rider',
      name: name.trim(),
      phone: normalized,
    });
    setAuthCookie(res, token, Boolean(remember));

    res.status(201).json({
      user: {
        id: riderId,
        name: name.trim(),
        phone: normalized,
        email: null,
        role: 'rider' as const,
        saved_address: cleanVehicle,
      },
      token,
    });
  });

  app.post('/api/delivery/login', (req, res) => {
    const { phone, password, remember } = req.body as {
      phone?: string;
      password?: string;
      remember?: boolean;
    };
    if (!phone || !password) {
      res.status(400).json({ error: 'Rider phone number and password are required.' });
      return;
    }

    const normalized = normalizePhone(phone.trim());
    const riderRow = db
      .prepare(
        'SELECT id, name, phone, password_hash, vehicle_info, is_active FROM riders WHERE phone = ?'
      )
      .get(normalized) as
      | {
          id: number;
          name: string;
          phone: string;
          password_hash: string;
          vehicle_info: string | null;
          is_active: number;
        }
      | undefined;

    if (!riderRow || !verifyPassword(password, riderRow.password_hash)) {
      res.status(401).json({ error: 'Invalid rider phone number or password.' });
      return;
    }
    if (!riderRow.is_active) {
      res.status(403).json({ error: 'This rider account is currently disabled by Nati Cafe Admin.' });
      return;
    }

    const token = signToken({
      uid: riderRow.id,
      role: 'rider',
      name: riderRow.name,
      phone: riderRow.phone,
    });
    setAuthCookie(res, token, Boolean(remember));

    res.json({
      user: {
        id: riderRow.id,
        name: riderRow.name,
        phone: riderRow.phone,
        email: null,
        role: 'rider' as const,
        saved_address: riderRow.vehicle_info || null,
      },
      token,
    });
  });

  app.get('/api/delivery/orders', requireRiderOrAdmin, (req: AuthenticatedRequest, res) => {
    if (req.authUser!.role === 'rider') {
      const activeRider = db
        .prepare('SELECT id FROM riders WHERE id = ? AND is_active = 1')
        .get(req.authUser!.uid);
      if (!activeRider) {
        res.status(403).json({ error: 'Rider account is inactive.' });
        return;
      }
    }

    const orders = (
      db
        .prepare(
          `SELECT * FROM orders
           WHERE fulfillment_type = 'delivery'
             AND payment_status = 'Successful'
             AND order_status != 'Cancelled'
           ORDER BY
             CASE order_status
               WHEN 'Ready for pickup / Out for delivery' THEN 1
               WHEN 'Preparing food' THEN 2
               WHEN 'Order confirmed' THEN 3
               WHEN 'Order received' THEN 4
               ELSE 5
             END ASC,
             datetime(created_at) DESC,
             id DESC`
        )
        .all() as Order[]
    ).map(hydrateOrder);

    res.json({ orders });
  });

  app.post('/api/delivery/orders/:id/pickup', requireRiderOrAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Order | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.fulfillment_type !== 'delivery') {
      res.status(400).json({ error: 'Only Home Delivery orders can be picked up by a rider.' });
      return;
    }
    if (order.payment_status !== 'Successful') {
      res.status(400).json({ error: 'Cannot start delivery before payment is confirmed.' });
      return;
    }
    if (order.order_status === 'Cancelled' || order.order_status === 'Delivered / Completed') {
      res.status(400).json({ error: `Order is already ${order.order_status}.` });
      return;
    }
    if (order.order_status === 'Order received') {
      res.status(400).json({ error: 'Kitchen has not confirmed this order yet.' });
      return;
    }

    let riderId: number | null = null;
    let riderName = req.authUser!.name;
    let riderPhone = req.authUser!.phone;

    if (req.authUser!.role === 'rider') {
      const rider = db
        .prepare('SELECT id, name, phone, is_active FROM riders WHERE id = ?')
        .get(req.authUser!.uid) as
        | { id: number; name: string; phone: string; is_active: number }
        | undefined;
      if (!rider || !rider.is_active) {
        res.status(403).json({ error: 'Rider account is inactive.' });
        return;
      }
      if (order.assigned_rider_id && order.assigned_rider_id !== rider.id) {
        res.status(409).json({
          error: `This order is already assigned to ${order.assigned_rider_name || 'another rider'}.`,
        });
        return;
      }
      riderId = rider.id;
      riderName = rider.name;
      riderPhone = rider.phone;
    } else if (order.assigned_rider_id) {
      riderId = order.assigned_rider_id;
      riderName = order.assigned_rider_name || req.authUser!.name;
      riderPhone = order.assigned_rider_phone || req.authUser!.phone;
    }

    db.prepare(
      `UPDATE orders
       SET order_status = 'Ready for pickup / Out for delivery',
           assigned_rider_id = ?,
           assigned_rider_name = ?,
           assigned_rider_phone = ?,
           picked_up_at = COALESCE(picked_up_at, datetime('now')),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(riderId, riderName, riderPhone, order.id);

    const updated = hydrateOrder(
      db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
    );

    createNotification({
      orderNumber: updated.order_number,
      userId: updated.user_id,
      targetRole: 'customer',
      type: 'status_updated',
      title: `Out for Delivery: ${updated.order_number}`,
      message: `Rider ${riderName} (${riderPhone}) picked up your order and is on the way to ${updated.delivery_address || 'your address'}.`,
    });

    broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
      userId: updated.user_id,
      orderNumber: updated.order_number,
    });

    res.json({ order: updated });
  });

  app.post('/api/delivery/orders/:id/deliver', requireRiderOrAdmin, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }

    const { note } = req.body as { note?: string };
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as Order | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.fulfillment_type !== 'delivery') {
      res.status(400).json({ error: 'Only Home Delivery orders can be completed here.' });
      return;
    }
    if (order.payment_status !== 'Successful') {
      res.status(400).json({ error: 'Payment must be confirmed before completing delivery.' });
      return;
    }
    if (order.order_status === 'Cancelled') {
      res.status(400).json({ error: 'Cannot deliver a cancelled order.' });
      return;
    }

    let confirmerName = req.authUser!.name;
    let riderId = order.assigned_rider_id;
    let riderName = order.assigned_rider_name;
    let riderPhone = order.assigned_rider_phone;

    if (req.authUser!.role === 'rider') {
      const rider = db
        .prepare('SELECT id, name, phone, is_active FROM riders WHERE id = ?')
        .get(req.authUser!.uid) as
        | { id: number; name: string; phone: string; is_active: number }
        | undefined;
      if (!rider || !rider.is_active) {
        res.status(403).json({ error: 'Rider account is inactive.' });
        return;
      }
      if (order.assigned_rider_id && order.assigned_rider_id !== rider.id) {
        res.status(403).json({
          error: `This delivery belongs to ${order.assigned_rider_name || 'another rider'}.`,
        });
        return;
      }
      confirmerName = rider.name;
      riderId = rider.id;
      riderName = rider.name;
      riderPhone = rider.phone;
    }

    const cleanNote = note && note.trim() ? note.trim().slice(0, 240) : null;
    const confirmedBy =
      req.authUser!.role === 'rider' ? `rider:${confirmerName}` : `staff:${confirmerName}`;

    db.prepare(
      `UPDATE orders
       SET order_status = 'Delivered / Completed',
           assigned_rider_id = COALESCE(?, assigned_rider_id),
           assigned_rider_name = COALESCE(?, assigned_rider_name),
           assigned_rider_phone = COALESCE(?, assigned_rider_phone),
           picked_up_at = COALESCE(picked_up_at, datetime('now')),
           delivered_at = COALESCE(delivered_at, datetime('now')),
           delivery_confirmed_by = COALESCE(delivery_confirmed_by, ?),
           rider_delivery_note = COALESCE(?, rider_delivery_note),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(riderId, riderName, riderPhone, confirmedBy, cleanNote, order.id);

    const updated = hydrateOrder(
      db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as Order
    );

    createNotification({
      orderNumber: updated.order_number,
      userId: updated.user_id,
      targetRole: 'customer',
      type: 'status_updated',
      title: `Order ${updated.order_number} Delivered`,
      message: `Your order has been handed over by ${riderName || confirmerName}. Enjoy your meal from Nati Cafe!`,
    });

    createNotification({
      orderNumber: updated.order_number,
      userId: updated.user_id,
      targetRole: 'admin',
      type: 'delivery_confirmed',
      title: `Delivered by Rider: ${updated.order_number}`,
      message: `${riderName || confirmerName} completed delivery to ${updated.customer_name} (${updated.total_etb.toFixed(0)} ETB)${
        cleanNote ? ` — Note: "${cleanNote}"` : ''
      }.`,
    });

    broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
      userId: updated.user_id,
      orderNumber: updated.order_number,
    });

    res.json({ order: updated });
  });

  // Admin Delivery Riders Management
  app.get('/api/admin/riders', requireAdmin, (_req, res) => {
    const riders = db
      .prepare(
        'SELECT id, name, phone, vehicle_info, is_active, created_at FROM riders ORDER BY id DESC'
      )
      .all() as Rider[];
    res.json({ riders });
  });

  app.post('/api/admin/riders', requireAdmin, (req, res) => {
    const { name, phone, password, vehicleInfo } = req.body as {
      name?: string;
      phone?: string;
      password?: string;
      vehicleInfo?: string;
    };
    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Rider name must be at least 2 characters.' });
      return;
    }
    if (!phone || phone.trim().length < 9) {
      res.status(400).json({ error: 'Valid Ethiopian phone number is required.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Rider password must be at least 6 characters.' });
      return;
    }

    const normalized = normalizePhone(phone.trim());
    const existing = db.prepare('SELECT id FROM riders WHERE phone = ?').get(normalized);
    if (existing) {
      res.status(409).json({ error: 'A rider with this phone number already exists.' });
      return;
    }

    const hash = hashPassword(password);
    const info = db
      .prepare(
        `INSERT INTO riders (name, phone, password_hash, vehicle_info, is_active)
         VALUES (?, ?, ?, ?, 1)`
      )
      .run(name.trim(), normalized, hash, vehicleInfo?.trim() || null);

    const rider = db
      .prepare('SELECT id, name, phone, vehicle_info, is_active, created_at FROM riders WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as Rider;

    res.status(201).json({ rider });
  });

  app.patch('/api/admin/riders/:id', requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare('SELECT id, name, phone, vehicle_info, is_active FROM riders WHERE id = ?')
      .get(id) as
      | { id: number; name: string; phone: string; vehicle_info: string | null; is_active: number }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Rider not found.' });
      return;
    }

    const { name, vehicle_info, is_active, password } = req.body as {
      name?: string;
      vehicle_info?: string | null;
      is_active?: boolean | number;
      password?: string;
    };

    if (password !== undefined && password.length > 0 && password.length < 6) {
      res.status(400).json({ error: 'New rider password must be at least 6 characters.' });
      return;
    }

    const nextName = name && name.trim().length >= 2 ? name.trim() : existing.name;
    const nextVehicle =
      vehicle_info !== undefined ? vehicle_info?.trim() || null : existing.vehicle_info;
    const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active;

    if (password && password.length >= 6) {
      db.prepare(
        'UPDATE riders SET name = ?, vehicle_info = ?, is_active = ?, password_hash = ? WHERE id = ?'
      ).run(nextName, nextVehicle, nextActive, hashPassword(password), id);
    } else {
      db.prepare('UPDATE riders SET name = ?, vehicle_info = ?, is_active = ? WHERE id = ?').run(
        nextName,
        nextVehicle,
        nextActive,
        id
      );
    }

    const rider = db
      .prepare('SELECT id, name, phone, vehicle_info, is_active, created_at FROM riders WHERE id = ?')
      .get(id) as Rider;
    res.json({ rider });
  });

  app.patch('/api/admin/orders/:id/assign-rider', requireAdmin, (req, res) => {
    const orderId = Number(req.params.id);
    const { riderId } = req.body as { riderId?: number | null };

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Order | undefined;
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.fulfillment_type !== 'delivery') {
      res.status(400).json({ error: 'Only Home Delivery orders can be assigned to a rider.' });
      return;
    }

    if (!riderId) {
      db.prepare(
        `UPDATE orders
         SET assigned_rider_id = NULL,
             assigned_rider_name = NULL,
             assigned_rider_phone = NULL,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(orderId);
    } else {
      const rider = db
        .prepare('SELECT id, name, phone, is_active FROM riders WHERE id = ?')
        .get(Number(riderId)) as
        | { id: number; name: string; phone: string; is_active: number }
        | undefined;
      if (!rider || !rider.is_active) {
        res.status(404).json({ error: 'Active rider not found.' });
        return;
      }
      db.prepare(
        `UPDATE orders
         SET assigned_rider_id = ?,
             assigned_rider_name = ?,
             assigned_rider_phone = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(rider.id, rider.name, rider.phone, orderId);
    }

    const updated = hydrateOrder(
      db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Order
    );

    broadcastEvent('order:updated', updated as unknown as Record<string, unknown>, {
      userId: updated.user_id,
      orderNumber: updated.order_number,
    });

    res.json({ order: updated });
  });

  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Server error processing request. Please try again.' });
    }
  });
}
