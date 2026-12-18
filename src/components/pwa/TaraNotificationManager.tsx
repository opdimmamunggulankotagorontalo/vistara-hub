import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  ensureTaraPushSubscription,
  evaluateDailyAndHolidayNotification,
  getNotificationPermissionState,
  syncCustomTaraNotifications,
  syncNewAspirasiNotifications,
  syncNewContentNotifications,
  TARA_NOTIF_STATE_EVENT,
} from '../../services/taraNotifications';
import {
  fetchAspirasi,
  fetchBerita,
  fetchCustomNotifications,
  fetchEvents,
  getStoredAdminSession,
  subscribeToTableChanges,
} from '../../services/dataClient';

export default function TaraNotificationManager() {
  const [adminSession, setAdminSession] = useState(() => getStoredAdminSession());
  const publicSyncInFlight = useRef(false);
  const aspirasiSyncInFlight = useRef(false);

  useEffect(() => {
    const syncSession = () => {
      setAdminSession(getStoredAdminSession());
    };
    window.addEventListener('vistara:admin-session-changed', syncSession);
    window.addEventListener('storage', syncSession);
    return () => {
      window.removeEventListener('vistara:admin-session-changed', syncSession);
      window.removeEventListener('storage', syncSession);
    };
  }, []);

  useEffect(() => {
    let updateInterval: number | undefined;

    const updateSW = registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (registration && updateInterval === undefined) {
          updateInterval = window.setInterval(() => {
            void registration.update();
          }, 60 * 60 * 1000);
        }
      },
    });

    return () => {
      if (updateInterval !== undefined) {
        window.clearInterval(updateInterval);
      }
      void updateSW;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const syncExistingPermission = async () => {
      if (!active || getNotificationPermissionState() !== 'granted') return;
      try {
        await ensureTaraPushSubscription(adminSession?.token);
      } catch (error) {
        // Retry the subscription the next time the user returns to the app.
        console.warn('TARA background push subscription sync failed:', error);
      }
    };

    const initialTimer = window.setTimeout(() => {
      void syncExistingPermission();
    }, 900);

    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncExistingPermission();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    window.addEventListener(TARA_NOTIF_STATE_EVENT, handleFocus);

    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
      window.removeEventListener(TARA_NOTIF_STATE_EVENT, handleFocus);
    };
  }, [adminSession?.accountId, adminSession?.role, adminSession?.token]);

  // Foreground notification triggers: daily motivation/holiday, custom TARA notices, new events & berita
  useEffect(() => {
    let active = true;

    const runPublicNotificationSync = async () => {
      if (!active || publicSyncInFlight.current) return;
      publicSyncInFlight.current = true;
      try {
        const [customItems, events, berita] = await Promise.all([
          fetchCustomNotifications(false),
          fetchEvents(),
          fetchBerita(),
        ]);

        if (!active) return;

        // Always record baseline IDs for events & berita; shows toast only when granted & new items appear
        await syncNewContentNotifications({ events, berita });

        if (!active || getNotificationPermissionState() !== 'granted') return;

        await syncCustomTaraNotifications(customItems);
        if (!active) return;

        await evaluateDailyAndHolidayNotification();
      } catch {
        // ignore transient network errors
      } finally {
        publicSyncInFlight.current = false;
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runPublicNotificationSync();
    }, 1500);

    const unsub = subscribeToTableChanges(['custom_notifications', 'events', 'berita'], () => {
      void runPublicNotificationSync();
    });

    const handleVisibleOrStateChange = () => {
      if (document.visibilityState === 'visible') {
        void runPublicNotificationSync();
      }
    };

    window.addEventListener('focus', handleVisibleOrStateChange);
    document.addEventListener('visibilitychange', handleVisibleOrStateChange);
    window.addEventListener(TARA_NOTIF_STATE_EVENT, handleVisibleOrStateChange);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runPublicNotificationSync();
      }
    }, 60 * 1000);

    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      unsub();
      window.removeEventListener('focus', handleVisibleOrStateChange);
      document.removeEventListener('visibilitychange', handleVisibleOrStateChange);
      window.removeEventListener(TARA_NOTIF_STATE_EVENT, handleVisibleOrStateChange);
      window.clearInterval(interval);
    };
  }, []);

  // Foreground notification safety net for active Komisi 4 admins
  useEffect(() => {
    if (!adminSession || adminSession.role !== 'komisi4' || adminSession.mustChangePassword) {
      return;
    }

    let active = true;

    const checkIncomingAspirasi = async () => {
      if (!active || aspirasiSyncInFlight.current) return;
      aspirasiSyncInFlight.current = true;
      try {
        const items = await fetchAspirasi();
        if (active) {
          await syncNewAspirasiNotifications(items);
        }
      } catch {
        // ignore transient network errors
      } finally {
        aspirasiSyncInFlight.current = false;
      }
    };

    void checkIncomingAspirasi();

    const unsub = subscribeToTableChanges('aspirasi', () => {
      void checkIncomingAspirasi();
    });

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkIncomingAspirasi();
      }
    }, 30 * 1000);

    return () => {
      active = false;
      unsub();
      window.clearInterval(interval);
    };
  }, [adminSession]);

  return null;
}
