import type { AspirasiRecord, BeritaItem, CustomNotificationItem, EventItem } from '../types';

export const TARA_NOTIF_ICON = '/tara-notif-icon.png';
export const TARA_NOTIF_BADGE = '/pwa-192x192.png';

const TARA_VAPID_PUBLIC_KEY =
  'BF51xr9J70q_iPwZvrQk9pbaO_xmR1orkiomC1NwkTneVqZng_wbgb9BntjCaTVQ37jtr563UbqZO6nstQcW-Dc';

const ADMIN_SESSION_STORAGE_KEY = 'vistara_admin_session_v2';

function readStoredAdminSessionLight(): { token: string; role: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; role?: string; loggedInAt?: number };
    if (!parsed?.token || !parsed?.role) return null;
    if (parsed.loggedInAt && Date.now() - parsed.loggedInAt > 1000 * 60 * 60 * 12) return null;
    return { token: parsed.token, role: parsed.role };
  } catch {
    return null;
  }
}

function getSupabaseConfig(): { baseUrl: string; apiKey: string } | null {
  const baseUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const apiKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!baseUrl || !apiKey) return null;
  return { baseUrl, apiKey };
}

function base64UrlToUint8Array(value: string): Uint8Array {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const normalized = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function getActiveVapidPublicKey(): Promise<string> {
  if (getSupabaseConfig()) {
    return TARA_VAPID_PUBLIC_KEY;
  }
  const res = await fetch('/api/push/vapid-public-key');
  const data = (await res.json().catch(() => ({}))) as { publicKey?: string; error?: string };
  if (!res.ok || !data.publicKey) {
    throw new Error(data.error || 'Kunci Web Push server lokal belum tersedia.');
  }
  return data.publicKey;
}

async function callTaraPushApi(
  action: string,
  payload: Record<string, unknown> = {},
  adminToken?: string | null
): Promise<Record<string, unknown>> {
  const supa = getSupabaseConfig();
  if (supa) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      apikey: supa.apiKey,
    };
    if (adminToken) {
      headers['X-Admin-Token'] = adminToken;
    }
    const response = await fetch(`${supa.baseUrl}/functions/v1/tara-push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, ...payload }),
    });
    const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      throw new Error(String(result.error || 'Layanan notifikasi TARA tidak dapat dihubungi.'));
    }
    return result;
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken) {
    headers['X-Admin-Token'] = adminToken;
  }

  if (action === 'subscribe') {
    const response = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(String(result.error || 'Gagal menyimpan langganan push.'));
    return result;
  }

  if (action === 'unlink-admin') {
    const response = await fetch('/api/push/unlink-admin', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(String(result.error || 'Gagal memutus tautan akun admin.'));
    return result;
  }

  if (action === 'unsubscribe') {
    const response = await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(String(result.error || 'Gagal menghapus langganan.'));
    return result;
  }

  if (action === 'admin-push-status') {
    const endpoint = String(payload.endpoint || '');
    const qs = endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : '';
    const response = await fetch(`/api/push/status${qs}`, { headers });
    const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(String(result.error || 'Gagal memeriksa status push.'));
    return result;
  }

  if (action === 'admin-test-aspirasi-push') {
    const response = await fetch('/api/push/test-admin', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(String(result.error || 'Gagal mengirim notifikasi uji coba.'));
    return result;
  }

  if (action === 'public-test-push') {
    const response = await fetch('/api/push/test-self', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) throw new Error(String(result.error || 'Gagal mengirim uji push dari server.'));
    return result;
  }

  throw new Error('Aksi notifikasi tidak dikenal.');
}

export const TARA_NOTIF_STATE_EVENT = 'vistara:notif-state-changed';

export function emitTaraNotifStateChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TARA_NOTIF_STATE_EVENT));
  }
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const readyReg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500)),
    ]);
    if (readyReg) return readyReg;
    const directReg = await navigator.serviceWorker.getRegistration('/');
    return directReg ?? (await navigator.serviceWorker.getRegistration()) ?? null;
  } catch {
    return null;
  }
}

/**
 * Registers this browser/PWA installation with the Web Push service.
 * When an admin session is active, binds the device to that admin account/role
 * so Komisi 4 admins receive background push alerts for incoming aspirasi.
 */
export async function ensureTaraPushSubscription(explicitAdminToken?: string): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window) ||
    Notification.permission !== 'granted'
  ) {
    return false;
  }

  const registration = await getReadyServiceWorkerRegistration();
  if (!registration || !registration.pushManager) return false;

  const vapidPublicKey = await getActiveVapidPublicKey();
  const expectedKeyBytes = base64UrlToUint8Array(vapidPublicKey);
  let subscription = await registration.pushManager.getSubscription();

  if (subscription?.options?.applicationServerKey) {
    const existingKeyBytes = new Uint8Array(subscription.options.applicationServerKey);
    if (!uint8ArraysEqual(existingKeyBytes, expectedKeyBytes)) {
      await subscription.unsubscribe().catch(() => false);
      subscription = null;
    }
  }

  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKeyBytes as BufferSource,
      });
    } catch (err) {
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        await existing.unsubscribe().catch(() => false);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: expectedKeyBytes as BufferSource,
        });
      } else {
        throw err;
      }
    }
  }

  const adminToken = explicitAdminToken || readStoredAdminSessionLight()?.token || null;
  await callTaraPushApi(
    'subscribe',
    { subscription: subscription.toJSON(), ...(adminToken ? { adminToken } : {}) },
    adminToken
  );
  emitTaraNotifStateChanged();
  return true;
}

export async function unlinkAdminFromPushSubscription(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await getReadyServiceWorkerRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;
    await callTaraPushApi('unlink-admin', { endpoint: subscription.endpoint });
  } catch {
    // ignore unlink failures on logout
  }
}

export async function unsubscribeTaraPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;

  await callTaraPushApi('unsubscribe', { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}

export interface AdminPushStatus {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  deviceSubscribed: boolean;
  deviceLinked: boolean;
  deviceRole: string | null;
  komisi4DeviceCount: number;
  totalDeviceCount: number;
}

export async function fetchAdminPushStatus(explicitAdminToken?: string): Promise<AdminPushStatus> {
  const permission = getNotificationPermissionState();
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  if (!supported) {
    return {
      supported: false,
      permission,
      deviceSubscribed: false,
      deviceLinked: false,
      deviceRole: null,
      komisi4DeviceCount: 0,
      totalDeviceCount: 0,
    };
  }

  const adminToken = explicitAdminToken || readStoredAdminSessionLight()?.token || null;
  let endpoint = '';
  let deviceSubscribed = false;

  try {
    const registration = await getReadyServiceWorkerRegistration();
    const sub = await registration?.pushManager?.getSubscription();
    if (sub) {
      endpoint = sub.endpoint;
      deviceSubscribed = true;
    }
  } catch {
    // ignore
  }

  if (!adminToken) {
    return {
      supported: true,
      permission,
      deviceSubscribed,
      deviceLinked: false,
      deviceRole: null,
      komisi4DeviceCount: 0,
      totalDeviceCount: 0,
    };
  }

  try {
    const result = await callTaraPushApi('admin-push-status', { endpoint }, adminToken);
    return {
      supported: true,
      permission,
      deviceSubscribed,
      deviceLinked: Boolean(result.deviceLinked),
      deviceRole: (result.deviceRole as string | null) ?? null,
      komisi4DeviceCount: Number(result.komisi4DeviceCount || 0),
      totalDeviceCount: Number(result.totalDeviceCount || 0),
    };
  } catch {
    return {
      supported: true,
      permission,
      deviceSubscribed,
      deviceLinked: false,
      deviceRole: null,
      komisi4DeviceCount: 0,
      totalDeviceCount: 0,
    };
  }
}

export async function sendAdminTestAspirasiPush(explicitAdminToken?: string): Promise<void> {
  const adminToken = explicitAdminToken || readStoredAdminSessionLight()?.token || null;
  if (!adminToken) {
    throw new Error('Sesi admin tidak ditemukan.');
  }
  await ensureTaraPushSubscription(adminToken);
  const registration = await getReadyServiceWorkerRegistration();
  const sub = await registration?.pushManager?.getSubscription();
  if (!sub) {
    throw new Error('Perangkat belum berhasil berlangganan notifikasi push PWA.');
  }
  await callTaraPushApi('admin-test-aspirasi-push', { endpoint: sub.endpoint }, adminToken);
}

export interface TaraEnvironmentDiagnosis {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  isStandalone: boolean;
  isIOS: boolean;
  isInIframe: boolean;
  isSecureContext: boolean;
  hasServiceWorker: boolean;
  hasPushSubscription: boolean;
  blockerReason: string | null;
}

export async function diagnoseTaraEnvironment(): Promise<TaraEnvironmentDiagnosis> {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      permission: 'unsupported',
      isStandalone: false,
      isIOS: false,
      isInIframe: false,
      isSecureContext: false,
      hasServiceWorker: false,
      hasPushSubscription: false,
      blockerReason: null,
    };
  }

  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  const permission = getNotificationPermissionState();
  const hasPushManager = 'PushManager' in window;
  const supported = 'serviceWorker' in navigator && 'Notification' in window && hasPushManager;

  let hasServiceWorker = false;
  let hasPushSubscription = false;
  try {
    const reg = await getReadyServiceWorkerRegistration();
    hasServiceWorker = Boolean(reg);
    if (reg?.pushManager) {
      const sub = await reg.pushManager.getSubscription();
      hasPushSubscription = Boolean(sub);
    }
  } catch {
    // ignore
  }

  let blockerReason: string | null = null;
  if (!window.isSecureContext) {
    blockerReason = 'Notifikasi PWA hanya berjalan di koneksi HTTPS atau localhost.';
  } else if (isInIframe) {
    blockerReason =
      'Anda membuka aplikasi di dalam frame pratinjau (iframe). Browser memblokir notifikasi PWA di dalam iframe — buka URL aplikasi langsung di tab browser atau pasang sebagai PWA.';
  } else if (isIOS && !isStandalone) {
    blockerReason =
      'Di iPhone/iPad (Safari), notifikasi TARA hanya aktif setelah situs dipasang ke Layar Utama (Bagikan → Tambah ke Layar Utama).';
  } else if (!supported) {
    blockerReason = 'Browser ini belum mendukung Web Push & Notification API.';
  } else if (permission === 'denied') {
    blockerReason = 'Izin notifikasi diblokir di pengaturan browser untuk situs ini.';
  }

  return {
    supported,
    permission,
    isStandalone,
    isIOS,
    isInIframe,
    isSecureContext: window.isSecureContext,
    hasServiceWorker,
    hasPushSubscription,
    blockerReason,
  };
}

export async function sendSelfTestPushNotification(): Promise<void> {
  if (getNotificationPermissionState() !== 'granted') {
    throw new Error('Izin notifikasi belum diberikan.');
  }
  await ensureTaraPushSubscription();
  const registration = await getReadyServiceWorkerRegistration();
  const sub = await registration?.pushManager?.getSubscription();
  if (!sub) {
    throw new Error('Langganan Web Push perangkat belum siap.');
  }
  await callTaraPushApi('public-test-push', { endpoint: sub.endpoint });
}

const STORAGE_KEYS = {
  lastDailyDate: 'vistara_tara_last_daily_date_v1',
  lastDailyIndex: 'vistara_tara_last_daily_idx_v1',
  lastHolidayDate: 'vistara_tara_last_holiday_date_v1',
  shownCustomIds: 'vistara_tara_shown_custom_ids_v1',
  seenEventIds: 'vistara_tara_seen_event_ids_v1',
  seenBeritaIds: 'vistara_tara_seen_berita_ids_v1',
  seenAspirasiIds: 'vistara_tara_seen_aspirasi_ids_v1',
  notifOptOut: 'vistara_tara_notif_banner_dismissed_v1',
};

const DAILY_MOTIVATIONS: Array<{ title: string; body: string }> = [
  {
    title: 'Semangat Pagi dari TARA!',
    body: 'Awali harimu di madrasah dengan niat tulus dan senyum. Satu langkah kecil hari ini mendekatkanmu pada mimpi besar.',
  },
  {
    title: 'Pesan Penyemangat TARA',
    body: 'Belajar bukan soal siapa yang paling cepat, tapi siapa yang terus bertahan dan bertumbuh. Semangat terus, sobat VISTARA!',
  },
  {
    title: 'Catatan Harian TARA',
    body: 'Jangan ragu menyuarakan ide baikmu di Kotak Aspirasi. Satu gagasan darimu bisa membawa perubahan untuk seluruh siswa.',
  },
  {
    title: 'TARA Mengingatkanmu',
    body: 'Jaga fokus belajarmu, selipkan doa sebelum ujian atau tugas, dan jangan lupa saling menyemangati dengan teman sekelas!',
  },
  {
    title: 'Inspirasi Hari Ini · TARA',
    body: 'Kesuksesan dibangun dari kebiasaan baik yang diulang setiap hari. Tetap disiplin, rendah hati, dan penuh semangat!',
  },
  {
    title: 'Halo Pejuang Ilmu!',
    body: 'Lelah itu wajar, menyerah jangan. Ambil jeda sebentar, minum air putih, lalu lanjutkan lagi dengan hati yang tenang.',
  },
  {
    title: 'Semangat Berkarya · OPDIM VISTARA',
    body: 'Setiap prestasi dimulai dari keberanian mencoba. Cek agenda event dan kompetisi terbaru di aplikasi OPDIM VISTARA!',
  },
  {
    title: 'Sapaan Hangat TARA',
    body: 'Ilmu yang bermanfaat lahir dari adab yang baik dan hati yang bersih. Semoga harimu penuh keberkahan dan kemudahan.',
  },
];

const HOLIDAY_MESSAGES: Array<{ title: string; body: string }> = [
  {
    title: 'Selamat Hari Libur dari TARA!',
    body: 'Gunakan waktu liburmu sebaik-baiknya untuk beristirahat cukup, berkumpul bersama keluarga, dan menyegarkan pikiran.',
  },
  {
    title: 'Waktunya Istirahat Berkualitas',
    body: 'Hari libur tiba! Kurangi begadang, jaga kesehatan, dan manfaatkan waktu luangmu untuk hal positif yang membuatmu bahagia.',
  },
  {
    title: 'Pesan Akhir Pekan TARA',
    body: 'Setelah sepekan penuh belajar, tubuh dan pikiranmu berhak beristirahat. Nikmati hari liburmu dengan kegiatan bermanfaat!',
  },
];

// Curated Indonesian national & madrasah holiday dates (YYYY-MM-DD) for 2026–2027
const HOLIDAY_DATES = new Set<string>([
  '2026-01-01',
  '2026-01-16',
  '2026-02-17',
  '2026-03-19',
  '2026-03-20',
  '2026-03-21',
  '2026-04-03',
  '2026-05-01',
  '2026-05-14',
  '2026-05-27',
  '2026-05-31',
  '2026-06-01',
  '2026-06-16',
  '2026-08-17',
  '2026-08-25',
  '2026-12-25',
  '2027-01-01',
  '2027-01-05',
  '2027-02-06',
  '2027-03-09',
  '2027-03-10',
  '2027-03-26',
  '2027-05-01',
  '2027-05-06',
  '2027-05-17',
  '2027-05-20',
  '2027-06-01',
  '2027-06-06',
  '2027-08-14',
  '2027-08-17',
  '2027-12-25',
]);

function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isHolidayToday(date = new Date()): boolean {
  const day = date.getDay();
  if (day === 0 || day === 6) return true;
  return HOLIDAY_DATES.has(getLocalDateKey(date));
}

function readStringSet(key: string): Set<string> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : null;
  } catch {
    return null;
  }
}

function writeStringSet(key: string, values: Set<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(values).slice(-250)));
  } catch {
    // ignore storage errors
  }
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestTaraNotificationPermission(
  explicitAdminToken?: string
): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const result = await Notification.requestPermission();
  if (result === 'granted') {
    try {
      await ensureTaraPushSubscription(explicitAdminToken);
    } catch (err) {
      console.warn('Langganan push server gagal disinkronkan:', err);
    }
  }
  emitTaraNotifStateChanged();
  return result;
}

export interface ShowTaraNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  targetPath?: string;
  renotify?: boolean;
}

type SwNotificationOptions = NotificationOptions & { renotify?: boolean };

export async function showTaraNotification(payload: ShowTaraNotificationPayload): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const targetPath = payload.targetPath || '/beranda';
  const options: SwNotificationOptions = {
    body: payload.body,
    icon: TARA_NOTIF_ICON,
    badge: TARA_NOTIF_BADGE,
    tag: payload.tag || `tara-${Date.now()}`,
    renotify: payload.renotify ?? true,
    data: { url: targetPath },
  };

  try {
    const reg = await getReadyServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(payload.title, options);
      return true;
    }
  } catch {
    // fall through to window Notification for desktop browsers without active SW
  }

  try {
    const notif = new Notification(payload.title, {
      body: options.body,
      icon: options.icon,
      badge: options.badge,
      tag: options.tag,
      data: options.data,
    });
    notif.onclick = () => {
      window.focus();
      if (targetPath && window.location.pathname !== targetPath) {
        window.location.assign(targetPath);
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function evaluateDailyAndHolidayNotification(): Promise<void> {
  if (getNotificationPermissionState() !== 'granted') return;
  const now = new Date();
  const todayKey = getLocalDateKey(now);

  try {
    if (isHolidayToday(now)) {
      const lastHoliday = localStorage.getItem(STORAGE_KEYS.lastHolidayDate);
      if (lastHoliday === todayKey) return;
      const pick = HOLIDAY_MESSAGES[Math.floor(Math.random() * HOLIDAY_MESSAGES.length)];
      const sent = await showTaraNotification({
        title: pick.title,
        body: pick.body,
        tag: `tara-holiday-${todayKey}`,
        targetPath: '/beranda',
      });
      if (sent) {
        localStorage.setItem(STORAGE_KEYS.lastHolidayDate, todayKey);
      }
      return;
    }

    const lastDaily = localStorage.getItem(STORAGE_KEYS.lastDailyDate);
    if (lastDaily === todayKey) return;
    const prevIdx = Number(localStorage.getItem(STORAGE_KEYS.lastDailyIndex) ?? -1);
    let nextIdx = Math.floor(Math.random() * DAILY_MOTIVATIONS.length);
    if (DAILY_MOTIVATIONS.length > 1 && nextIdx === prevIdx) {
      nextIdx = (nextIdx + 1) % DAILY_MOTIVATIONS.length;
    }
    const pick = DAILY_MOTIVATIONS[nextIdx];
    const sent = await showTaraNotification({
      title: pick.title,
      body: pick.body,
      tag: `tara-daily-${todayKey}`,
      targetPath: '/beranda',
    });
    if (sent) {
      localStorage.setItem(STORAGE_KEYS.lastDailyDate, todayKey);
      localStorage.setItem(STORAGE_KEYS.lastDailyIndex, String(nextIdx));
    }
  } catch {
    // ignore storage errors
  }
}

export async function syncCustomTaraNotifications(items: CustomNotificationItem[]): Promise<void> {
  if (getNotificationPermissionState() !== 'granted') return;
  const shown = readStringSet(STORAGE_KEYS.shownCustomIds) ?? new Set<string>();
  const todayIso = getLocalDateKey();
  let changed = false;

  for (const item of items) {
    if (!item.isActive) continue;
    if (item.expiresAt && item.expiresAt < todayIso) continue;
    if (shown.has(item.id)) continue;

    const sent = await showTaraNotification({
      title: item.title,
      body: item.message,
      tag: `tara-custom-${item.id}`,
      targetPath: item.targetPath || '/beranda',
    });
    if (sent) {
      shown.add(item.id);
      changed = true;
    }
  }

  if (changed) {
    writeStringSet(STORAGE_KEYS.shownCustomIds, shown);
  }
}

export async function syncNewContentNotifications(params: {
  events: EventItem[];
  berita: BeritaItem[];
}): Promise<void> {
  const seenEvents = readStringSet(STORAGE_KEYS.seenEventIds);
  const seenBerita = readStringSet(STORAGE_KEYS.seenBeritaIds);

  // First run: record baseline IDs without flooding old items
  if (!seenEvents) {
    writeStringSet(STORAGE_KEYS.seenEventIds, new Set(params.events.map((e) => e.id)));
  } else {
    const newEvents = params.events.filter((e) => !seenEvents.has(e.id));
    if (newEvents.length > 0) {
      if (getNotificationPermissionState() === 'granted') {
        const latest = newEvents[0];
        await showTaraNotification({
          title: `Event Baru: ${latest.title}`,
          body: `${latest.date} · ${latest.location}. Ketuk untuk lihat detail agenda OPDIM!`,
          tag: `tara-event-${latest.id}`,
          targetPath: '/beranda/event',
        });
      }
      for (const e of newEvents) seenEvents.add(e.id);
      writeStringSet(STORAGE_KEYS.seenEventIds, seenEvents);
    }
  }

  if (!seenBerita) {
    writeStringSet(STORAGE_KEYS.seenBeritaIds, new Set(params.berita.map((b) => b.id)));
  } else {
    const newBerita = params.berita.filter((b) => !seenBerita.has(b.id));
    if (newBerita.length > 0) {
      if (getNotificationPermissionState() === 'granted') {
        const latest = newBerita[0];
        await showTaraNotification({
          title: `Berita Baru: ${latest.title}`,
          body: latest.excerpt || 'Kabar terbaru dari OPDIM VISTARA telah terbit. Yuk baca sekarang!',
          tag: `tara-berita-${latest.id}`,
          targetPath: `/beranda/berita/${latest.slug}`,
        });
      }
      for (const b of newBerita) seenBerita.add(b.id);
      writeStringSet(STORAGE_KEYS.seenBeritaIds, seenBerita);
    }
  }
}

export async function syncNewAspirasiNotifications(items: AspirasiRecord[]): Promise<void> {
  const seen = readStringSet(STORAGE_KEYS.seenAspirasiIds);

  // First run: seed baseline IDs silently so existing aspirasi don't spam notifications
  if (!seen) {
    writeStringSet(STORAGE_KEYS.seenAspirasiIds, new Set(items.map((a) => a.id)));
    return;
  }

  const incoming = items.filter((a) => !seen.has(a.id));
  if (!incoming.length) return;

  if (getNotificationPermissionState() === 'granted') {
    const latest = incoming[0];
    await showTaraNotification({
      title: `Aspirasi Baru Masuk (${latest.jenis || 'Aspirasi'})`,
      body: `[${latest.kategori}] ${latest.judul} · ${latest.kodeLacak}`,
      tag: `tara-aspirasi-${latest.id}`,
      targetPath: '/admin?module=aspirasi',
    });
  }

  for (const item of incoming) {
    seen.add(item.id);
  }
  writeStringSet(STORAGE_KEYS.seenAspirasiIds, seen);
}

export function isNotifBannerDismissed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.notifOptOut) === '1';
  } catch {
    return false;
  }
}

export function setNotifBannerDismissed(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.notifOptOut, '1');
    emitTaraNotifStateChanged();
  } catch {
    // ignore
  }
}

export function clearNotifBannerDismissed(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.notifOptOut);
    emitTaraNotifStateChanged();
  } catch {
    // ignore
  }
}
