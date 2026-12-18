import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  ensureTaraPushSubscription,
  getNotificationPermissionState,
  syncNewAspirasiNotifications,
} from '../../services/taraNotifications';
import {
  fetchAspirasi,
  getStoredAdminSession,
  subscribeToTableChanges,
} from '../../services/dataClient';

export default function TaraNotificationManager() {
  const [adminSession, setAdminSession] = useState(() => getStoredAdminSession());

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

    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [adminSession?.accountId, adminSession?.role, adminSession?.token]);

  // Foreground notification safety net for active Komisi 4 admins
  useEffect(() => {
    if (!adminSession || adminSession.role !== 'komisi4' || adminSession.mustChangePassword) {
      return;
    }

    let active = true;

    const checkIncomingAspirasi = async () => {
      if (!active) return;
      try {
        const items = await fetchAspirasi();
        if (active) {
          await syncNewAspirasiNotifications(items);
        }
      } catch {
        // ignore transient network errors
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
