import { supabase } from './supabaseClient';
import { UserProfile } from '@/lib/types';
import { fetchAssistants } from './teacherService';

export type NotificationType =
  | 'new_course'
  | 'new_exam'
  | 'new_video'
  | 'new_material'
  | 'announcement'
  | 'support_reply'
  | 'support_ticket_new'
  | 'new_student_pending'
  | 'course_enrollment'
  | 'exam_submission'
  | 'security_alert'
  | 'student_message';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  fullMessage?: string;
  timestamp: string;
  link: string;
  courseId?: string;
  ticketId?: string;
  itemId?: string;
  isRead: boolean;
  category: 'academic' | 'support' | 'admin' | 'course' | 'message';
  badgeLabel?: string;
}

const READ_STORAGE_PREFIX = 'mr_radwan_read_notifs_';
const DEVICE_NOTIF_PREFIX = 'mr_radwan_device_notifs_enabled_';
const PROMPT_ANSWERED_PREFIX = 'mr_radwan_notif_prompt_answered_';
const SEEN_NOTIF_PREFIX = 'mr_radwan_seen_notifs_';

const PENDING_PUSH_TOKEN_STORAGE_KEY = 'mr_radwan_pending_push_token';

export async function ensureServiceWorkerReady(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    let reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) {
      reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    } else {
      reg.update().catch(() => {});
    }
    await navigator.serviceWorker.ready;
    return reg;
  } catch (err) {
    console.warn('SW registration info:', err);
    return null;
  }
}

// Register Service Worker immediately (works even when module loads after window 'load' event)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      ensureServiceWorkerReady().catch(() => {});
    });
  } else {
    ensureServiceWorkerReady().catch(() => {});
  }
}

export function savePendingPushToken(token?: string | null): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    localStorage.setItem(PENDING_PUSH_TOKEN_STORAGE_KEY, token);
  } catch {}
}

export function getSavedPendingPushToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(PENDING_PUSH_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

const GLOBAL_PROMPT_ANSWERED_KEY = 'mr_radwan_notif_prompt_answered_global';
const GLOBAL_DEVICE_NOTIF_KEY = 'mr_radwan_device_notifs_enabled_global';

/**
 * Check if user or visitor has already answered the one-time notification prompt
 */
export function hasAnsweredNotificationPrompt(userId?: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (localStorage.getItem(GLOBAL_PROMPT_ANSWERED_KEY) === 'true') return true;
    if (userId && localStorage.getItem(PROMPT_ANSWERED_PREFIX + userId) === 'true') return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * Mark notification prompt as answered (asked ONCE per device/user)
 */
export function setNotificationPromptAnswered(userId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GLOBAL_PROMPT_ANSWERED_KEY, 'true');
    if (userId) {
      localStorage.setItem(PROMPT_ANSWERED_PREFIX + userId, 'true');
    }
  } catch {}
}

/**
 * Explicitly set device notifications enabled or disabled
 */
export function setDeviceNotificationEnabled(userId?: string, enabled = true): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GLOBAL_DEVICE_NOTIF_KEY, enabled ? 'true' : 'false');
    if (userId) {
      localStorage.setItem(DEVICE_NOTIF_PREFIX + userId, enabled ? 'true' : 'false');
    }
    window.dispatchEvent(new CustomEvent('mr_radwan_notifications_updated'));
  } catch {}
}

/**
 * Get IDs of notifications marked as read by this user locally
 */
export function getStoredReadIds(userId: string): Set<string> {
  if (typeof window === 'undefined' || !userId) return new Set();
  try {
    const raw = localStorage.getItem(READ_STORAGE_PREFIX + userId);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

/**
 * Merge and store read IDs in local storage
 */
export function storeReadIdsLocally(userId: string, ids: string[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const current = getStoredReadIds(userId);
    ids.forEach((id) => current.add(id));
    const arr = Array.from(current).slice(-800);
    localStorage.setItem(READ_STORAGE_PREFIX + userId, JSON.stringify(arr));
  } catch (err) {
    console.error('Error saving local read IDs:', err);
  }
}

/**
 * Mark a single notification as read globally across all devices
 */
export async function markNotificationAsRead(userId: string, notifId: string): Promise<void> {
  if (!userId || !notifId) return;

  // 1. Immediate optimistic update in local storage for 0ms UI reaction
  if (typeof window !== 'undefined') {
    storeReadIdsLocally(userId, [notifId]);
    window.dispatchEvent(new CustomEvent('mr_radwan_notifications_updated'));
  }

  // 2. Global server-side persistence in database
  try {
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark_read',
        userId,
        notifId,
      }),
    });
  } catch (err) {
    console.warn('Failed to sync notification read status with server:', err);
  }
}

/**
 * Mark all given notifications as read globally across all devices
 */
export async function markAllNotificationsAsRead(userId: string, notifIds: string[]): Promise<void> {
  if (!userId || !notifIds || notifIds.length === 0) return;

  // 1. Immediate optimistic update in local storage
  if (typeof window !== 'undefined') {
    storeReadIdsLocally(userId, notifIds);
    window.dispatchEvent(new CustomEvent('mr_radwan_notifications_updated'));
  }

  // 2. Global server-side persistence in database
  try {
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark_all_read',
        userId,
        notifIds,
      }),
    });
  } catch (err) {
    console.warn('Failed to sync all notifications read status with server:', err);
  }
}

const PUSH_SYNCED_USER_KEY = 'mr_radwan_push_synced_user';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isIosDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (window.navigator as any)?.standalone === true
  );
}

export function needsIosHomeScreenInstallForPush(): boolean {
  return isIosDevice() && !isRunningStandalone();
}

export function isPushManagerSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/**
 * Check if browser supports Device Push / Web Notifications
 */
export function isDeviceNotificationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'Notification' in window || isIosDevice();
}

/**
 * Get device notification permission state
 */
export function getDeviceNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

/**
 * Check if user or visitor has opted into device notifications
 */
export function isDeviceNotificationEnabled(userId?: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  try {
    if (userId) {
      const userVal = localStorage.getItem(DEVICE_NOTIF_PREFIX + userId);
      if (userVal === 'false') return false;
      if (userVal === 'true' && Notification.permission === 'granted') {
        return true;
      }
    }
    const globalVal = localStorage.getItem(GLOBAL_DEVICE_NOTIF_KEY);
    if (globalVal === 'false') return false;
    if (globalVal === 'true' && Notification.permission === 'granted') {
      return true;
    }
    if (Notification.permission === 'granted') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function applicationServerKeysMatch(
  existingSub: PushSubscription,
  expectedKeyBytes: Uint8Array
): boolean {
  try {
    const existingBuf = existingSub.options?.applicationServerKey;
    if (!existingBuf) return true; // Browser doesn't expose key; keep existing unless forced
    const existingBytes = new Uint8Array(existingBuf);
    if (existingBytes.length !== expectedKeyBytes.length) return false;
    for (let i = 0; i < existingBytes.length; i++) {
      if (existingBytes[i] !== expectedKeyBytes[i]) return false;
    }
    return true;
  } catch {
    return true;
  }
}

/**
 * Register SW and subscribe browser to server-side VAPID Web Push (works even when site/browser is closed).
 * Also verifies VAPID public key match & server DB endpoint registration.
 */
export async function syncDevicePushSubscription(
  userId?: string,
  force = false,
  pendingPushToken?: string
): Promise<boolean> {
  if (!isPushManagerSupported()) return false;
  if (!userId && !pendingPushToken) return false;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;

  try {
    const reg = await ensureServiceWorkerReady();
    if (!reg) return false;

    const keyRes = await fetch('/api/notifications/push', { cache: 'no-store' });
    if (!keyRes.ok) return false;
    const keyData = await keyRes.json();
    const publicKey = keyData?.publicKey;
    if (!publicKey) return false;

    const appServerKey = urlBase64ToUint8Array(publicKey);
    let sub = await reg.pushManager.getSubscription();

    // Auto-recover if existing subscription was created with an old/different VAPID public key
    if (sub && (force || !applicationServerKeysMatch(sub, appServerKey))) {
      try {
        await sub.unsubscribe();
        sub = null;
      } catch {}
    }

    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey as unknown as BufferSource,
      });
    }

    if (!sub) return false;

    // Verify with server whether this exact endpoint is already stored for this principal
    if (!force) {
      try {
        const statusRes = await fetch('/api/notifications/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'status',
            endpoint: sub.endpoint,
            pendingPushToken: pendingPushToken || undefined,
          }),
        });
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          if (statusData?.endpointRegistered === true) {
            return true;
          }
        }
      } catch {}
    }

    const subJson = sub.toJSON();
    const syncRes = await fetch('/api/notifications/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'subscribe',
        subscription: subJson,
        pendingPushToken: pendingPushToken || undefined,
        platform: isIosDevice() ? 'ios-pwa' : /android/i.test(navigator.userAgent) ? 'android' : 'desktop',
      }),
    });

    if (syncRes.ok) {
      try {
        const marker = userId || 'pending';
        sessionStorage.setItem(PUSH_SYNCED_USER_KEY, `${marker}:${sub.endpoint.slice(-24)}`);
      } catch {}
      return true;
    }
    return false;
  } catch (err) {
    console.warn('syncDevicePushSubscription warning:', err);
    return false;
  }
}

export async function triggerServerPushTest(
  pendingPushToken?: string
): Promise<{ success: boolean; sent: number }> {
  try {
    const res = await fetch('/api/notifications/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'test',
        pendingPushToken: pendingPushToken || undefined,
      }),
    });
    if (!res.ok) return { success: false, sent: 0 };
    const data = await res.json();
    return { success: Boolean(data.success), sent: Number(data.sent || 0) };
  } catch {
    return { success: false, sent: 0 };
  }
}

export async function requestPendingStudentPushPermission(
  pendingPushToken: string
): Promise<{ granted: boolean; synced: boolean; sent: number }> {
  if (typeof window === 'undefined' || !('Notification' in window) || !pendingPushToken) {
    return { granted: false, synced: false, sent: 0 };
  }
  savePendingPushToken(pendingPushToken);
  setNotificationPromptAnswered();

  try {
    let perm = Notification.permission;
    if (perm !== 'granted') {
      perm = await Notification.requestPermission();
    }
    if (perm !== 'granted') {
      return { granted: false, synced: false, sent: 0 };
    }
    setDeviceNotificationEnabled(undefined, true);
    playNotificationChime();
    const synced = await syncDevicePushSubscription(undefined, false, pendingPushToken);
    if (synced) {
      const testRes = await triggerServerPushTest(pendingPushToken);
      return { granted: true, synced: true, sent: testRes.sent };
    }
    return { granted: true, synced: false, sent: 0 };
  } catch {
    return { granted: false, synced: false, sent: 0 };
  }
}

/**
 * Toggle or enable device notifications, request browser permission, AND subscribe to background Web Push
 */
export async function requestDeviceNotificationPermission(userId?: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;

  setNotificationPromptAnswered(userId);

  try {
    let perm = Notification.permission;
    if (perm !== 'granted') {
      perm = await Notification.requestPermission();
    }

    if (perm === 'granted') {
      setDeviceNotificationEnabled(userId, true);
      playNotificationChime();

      // Register real background PushSubscription with VAPID server
      const pushSubscribed = await syncDevicePushSubscription(userId, true);
      if (pushSubscribed) {
        const pushRes = await triggerServerPushTest();
        if (pushRes.sent === 0) {
          await sendNativeDeviceNotification(
            'منصة مستر محمد رضوان 🌟',
            'تم تفعيل إشعارات الخلفية بنجاح! ستصلك التنبيهات على جهازك حتى عند إغلاق المنصة.',
            '/'
          );
        }
      } else {
        await sendNativeDeviceNotification(
          'منصة مستر محمد رضوان 🌟',
          'تم تفعيل إشعارات وتنبيهات المنصة بنجاح على هذا الجهاز! ستصلك التنبيهات الفورية بانتظام.',
          '/'
        );
      }

      window.dispatchEvent(new CustomEvent('mr_radwan_notifications_updated'));
      return true;
    } else {
      setDeviceNotificationEnabled(userId, false);
      return false;
    }
  } catch (err) {
    console.error('Error requesting notification permission:', err);
    return false;
  }
}

/**
 * Send native OS / device notification with full Mobile & Desktop Service Worker support
 */
export async function sendNativeDeviceNotification(
  title: string, 
  body: string, 
  url?: string,
  tag?: string
): Promise<void> {
  if (!isDeviceNotificationSupported() || Notification.permission !== 'granted') return;

  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([160, 80, 160]);
      } catch {}
    }

    const options: any = {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      dir: 'rtl',
      lang: 'ar',
      tag: tag || 'mr_radwan_' + Date.now(),
      renotify: true,
      data: {
        url: url || '/',
        timestamp: Date.now()
      }
    };

    // 1. Mobile (Android/Chrome/Edge/Samsung) and Modern Browsers: Try Service Worker registration
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        const reg = await Promise.race([
          navigator.serviceWorker.getRegistration().then(r => r || navigator.serviceWorker.ready),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200))
        ]);
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return;
        }
      } catch (swErr) {
        console.warn('SW notification fallback to Notification API:', swErr);
      }
    }

    // 2. Desktop Browser Fallback (Windows, macOS, Linux, Chrome/Safari/Firefox)
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        const n = new Notification(title, options);
        if (url) {
          n.onclick = () => {
            window.focus();
            window.location.href = url;
            n.close();
          };
        }
      }
    } catch (nErr) {
      console.warn('Desktop Notification constructor error:', nErr);
    }
  } catch (e) {
    console.warn('Native notification failed:', e);
  }
}

/**
 * Automatically inspects fetched notifications and sends native device alerts
 * for any newly arrived unread notifications if enabled.
 * Accurately seeds existing notifications on first load to prevent noise.
 */
export function dispatchNewNotificationsToDevice(userId: string, notifs: AppNotification[]): void {
  if (typeof window === 'undefined' || !userId || !notifs || notifs.length === 0) return;

  try {
    const isEnabled = isDeviceNotificationEnabled(userId);
    const seenRaw = localStorage.getItem(SEEN_NOTIF_PREFIX + userId);
    
    // First run on this browser session: seed existing notifications without spamming
    if (seenRaw === null) {
      const initialSeen = notifs.map(n => n.id);
      localStorage.setItem(SEEN_NOTIF_PREFIX + userId, JSON.stringify(initialSeen.slice(-800)));
      return;
    }

    let seenSet = new Set<string>();
    try {
      seenSet = new Set(JSON.parse(seenRaw));
    } catch {}

    const unreadNewList = notifs.filter((n) => !n.isRead && !seenSet.has(n.id));

    // Update seen set with all current notifications
    notifs.forEach((n) => seenSet.add(n.id));
    const trimmedSeen = Array.from(seenSet).slice(-800);
    localStorage.setItem(SEEN_NOTIF_PREFIX + userId, JSON.stringify(trimmedSeen));

    // If notifications enabled and brand new unread notifications arrived
    if (isEnabled && unreadNewList.length > 0) {
      // Play pleasant futuristic audio chime once for the new batch
      playNotificationChime();

      // Send native alert for up to 2 newest items to be informative without spamming the OS tray
      const latestToNotify = unreadNewList.slice(0, 2);
      latestToNotify.forEach((notif) => {
        sendNativeDeviceNotification(notif.title, notif.message, notif.link, notif.id);
      });
    }
  } catch (err) {
    console.warn('Error in dispatchNewNotificationsToDevice:', err);
  }
}

/**
 * Synthesizes a futuristic, pleasant chime sound using Web Audio API
 */
export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    // First tone (E5 - 659.25Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0.12, now);
    gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.32);

    // Second tone (B5 - 987.77Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(987.77, now + 0.1);
    gain2.gain.setValueAtTime(0.15, now + 0.1);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.1);
    osc2.stop(now + 0.5);
  } catch {
    // AudioContext user gesture policy
  }
}

/**
 * Fetch and aggregate global real-time notifications for any user (Student, Teacher, Assistant)
 */
export async function fetchUserNotifications(user: UserProfile): Promise<AppNotification[]> {
  if (!user || !user.id) return [];

  const localReadIds = getStoredReadIds(user.id);

  // 1. Primary Global Source: Server API with Database Read Tracking
  try {
    const params = new URLSearchParams({
      userId: user.id,
      role: user.role,
      stage: user.stage || '',
      grade: String(user.grade || ''),
    });

    const res = await fetch(`/api/notifications?${params.toString()}`, {
      cache: 'no-store',
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.notifications)) {
        // Sync database readIds to local storage cache
        if (Array.isArray(data.readIds) && data.readIds.length > 0) {
          storeReadIdsLocally(user.id, data.readIds);
        }

        const serverReadIdsSet = new Set(data.readIds || []);

        return data.notifications.map((n: AppNotification) => ({
          ...n,
          fullMessage: n.fullMessage || n.message,
          // If marked read either in DB or locally, mark as read
          isRead: Boolean(n.isRead || serverReadIdsSet.has(n.id) || localReadIds.has(n.id)),
        }));
      }
    }
  } catch (apiErr) {
    console.warn('API /api/notifications failed, falling back to client queries:', apiErr);
  }

  // 2. Fallback Direct Supabase Client Aggregator
  const notifs: AppNotification[] = [];

  try {
    const role = user.role;

    if (role === 'student') {
      let enrolledCourseIds: string[] = [];
      try {
        const { data: enrolls } = await supabase
          .from('course_enrollments')
          .select('course_id')
          .eq('student_id', user.id)
          .eq('is_active', true);

        if (enrolls && enrolls.length > 0) {
          enrolledCourseIds = enrolls.map((e: any) => e.course_id);
        }
      } catch (err) {
        console.warn('Failed to load enrollments:', err);
      }

      const courseMap: Record<string, string> = {};
      try {
        const { data: courses } = await supabase
          .from('courses')
          .select('id, title, created_at, is_published')
          .eq('is_published', true)
          .order('created_at', { ascending: false });

        if (courses && courses.length > 0) {
          courses.forEach((c: any) => {
            courseMap[c.id] = c.title;
          });
        }
      } catch (err) {
        console.warn('Failed to load courses:', err);
      }

      if (enrolledCourseIds.length > 0) {
        try {
          const { data: items } = await supabase
            .from('unit_items')
            .select('id, course_id, unit_id, title, item_type, description, created_at')
            .in('course_id', enrolledCourseIds)
            .order('created_at', { ascending: false })
            .limit(30);

          if (items && items.length > 0) {
            items.forEach((item: any) => {
              const courseTitle = courseMap[item.course_id] || 'المقرر الدراسي';
              if (item.item_type === 'exam' || item.item_type === 'homework') {
                const notifId = `notif_item_exam_${item.id}`;
                const isExam = item.item_type === 'exam';
                notifs.push({
                  id: notifId,
                  type: 'new_exam',
                  title: isExam ? 'امتحان جديد متاح للحل 📝' : 'واجب جديد مطلوب حله 📚',
                  message: `تمت إضافة ${isExam ? 'امتحان جديد' : 'واجب جديد'}: "${item.title}" في (${courseTitle}).`,
                  fullMessage: `تمت إضافة ${isExam ? 'امتحان جديد' : 'واجب جديد'}: "${item.title}" في (${courseTitle}).\n${item.description ? '\nملاحظات: ' + item.description : ''}\n\nادخل الآن للحل في الوقت المحدد.`,
                  timestamp: item.created_at || new Date().toISOString(),
                  link: `/student/study/${item.course_id}?itemId=${item.id}`,
                  courseId: item.course_id,
                  itemId: item.id,
                  isRead: localReadIds.has(notifId),
                  category: 'academic',
                  badgeLabel: isExam ? 'امتحان' : 'واجب',
                });
              } else if (item.item_type === 'video') {
                const notifId = `notif_item_video_${item.id}`;
                notifs.push({
                  id: notifId,
                  type: 'new_video',
                  title: 'فيديو وشرح جديد متاح 🎬',
                  message: `تم رفع درس فيديو جديد: "${item.title}" في (${courseTitle}).`,
                  fullMessage: `تم رفع درس فيديو جديد: "${item.title}" في (${courseTitle}).\n${item.description ? '\nالتفاصيل: ' + item.description : ''}\n\nتابع الشرح الآن.`,
                  timestamp: item.created_at || new Date().toISOString(),
                  link: `/watch/${item.course_id}/${item.id}`,
                  courseId: item.course_id,
                  itemId: item.id,
                  isRead: localReadIds.has(notifId),
                  category: 'academic',
                  badgeLabel: 'شرح',
                });
              } else if (item.item_type === 'concept_sheet' || item.item_type === 'summary_pdf') {
                const notifId = `notif_item_mat_${item.id}`;
                notifs.push({
                  id: notifId,
                  type: 'new_material',
                  title: 'ملخص ومذكرة جديدة متاحة 📄',
                  message: `تمت إضافة مذكرة جديدة: "${item.title}" في (${courseTitle}).`,
                  fullMessage: `تمت إضافة ملف ومذكرة جديدة بعنوان: "${item.title}" في مقرر (${courseTitle}).\n\nقم بتحميلها لمتابعة المذاكرة.`,
                  timestamp: item.created_at || new Date().toISOString(),
                  link: `/student/study/${item.course_id}?itemId=${item.id}`,
                  courseId: item.course_id,
                  itemId: item.id,
                  isRead: localReadIds.has(notifId),
                  category: 'academic',
                  badgeLabel: 'مذكرة وملخص',
                });
              }
            });
          }
        } catch (err) {
          console.warn('Failed to load course items:', err);
        }
      }
    }

    return notifs.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  } catch (err) {
    console.error('Error aggregating notifications:', err);
    return notifs;
  }
}
