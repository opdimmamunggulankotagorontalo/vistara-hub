import { useCallback, useEffect, useState } from 'react';
import { Bell, BellRing, CheckCircle2, Download, RefreshCw, Share, Smartphone, AlertCircle } from 'lucide-react';
import type { AdminSession } from '../../types';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import {
  ensureTaraPushSubscription,
  fetchAdminPushStatus,
  requestTaraNotificationPermission,
  sendAdminTestAspirasiPush,
  showTaraNotification,
  type AdminPushStatus,
} from '../../services/taraNotifications';

interface Komisi4PushBannerProps {
  session: AdminSession;
}

export default function Komisi4PushBanner({ session }: Komisi4PushBannerProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [status, setStatus] = useState<AdminPushStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isActivating, setIsActivating] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const refreshStatus = useCallback(async () => {
    setIsLoading(true);
    try {
      const next = await fetchAdminPushStatus(session.token);
      setStatus(next);
    } finally {
      setIsLoading(false);
    }
  }, [session.token]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          await ensureTaraPushSubscription(session.token).catch(() => false);
        }
      } finally {
        if (active) {
          await refreshStatus();
        }
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [refreshStatus, session.token]);

  const handleActivate = async () => {
    setError('');
    setFeedback('');
    setIsActivating(true);
    try {
      const perm = await requestTaraNotificationPermission(session.token);
      if (perm === 'unsupported') {
        setError('Browser atau perangkat ini belum mendukung Push Notification PWA.');
        return;
      }
      if (perm === 'denied') {
        setError('Izin notifikasi ditolak. Aktifkan izin notifikasi di pengaturan situs browser / PWA perangkat Anda.');
        await refreshStatus();
        return;
      }

      const ok = await ensureTaraPushSubscription(session.token);
      await refreshStatus();
      if (ok) {
        await showTaraNotification({
          title: 'Notifikasi Aspirasi Komisi 4 Aktif!',
          body: 'Perangkat ini akan menerima pemberitahuan setiap kali ada aspirasi siswa baru.',
          tag: 'tara-komisi4-ready',
          targetPath: '/admin?module=aspirasi',
        });
        setFeedback('Berhasil! Perangkat ini terdaftar untuk menerima notifikasi aspirasi masuk.');
      } else {
        setError('Service Worker PWA belum siap. Muat ulang halaman lalu coba aktifkan lagi.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal mengaktifkan notifikasi push. Pastikan aplikasi dibuka lewat HTTPS atau PWA terpasang.'
      );
    } finally {
      setIsActivating(false);
    }
  };

  const handleTest = async () => {
    setError('');
    setFeedback('');
    setIsTesting(true);
    try {
      await sendAdminTestAspirasiPush(session.token);
      setFeedback('Push uji coba terkirim melalui server! Cek bilah notifikasi perangkat Anda.');
    } catch (err) {
      const fallbackShown = await showTaraNotification({
        title: 'Pratinjau Notifikasi Aspirasi Komisi 4',
        body: 'Notifikasi lokal aktif. Untuk push saat PWA ditutup, pastikan koneksi push service browser tersedia.',
        tag: `tara-komisi4-preview-${Date.now()}`,
        targetPath: '/admin?module=aspirasi',
      });
      if (fallbackShown) {
        setFeedback(
          'Notifikasi lokal berhasil ditampilkan (push background server tidak terjangkau di lingkungan pratinjau ini).'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Gagal mengirim notifikasi uji coba.');
      }
    } finally {
      setIsTesting(false);
    }
  };

  if (session.role !== 'komisi4') return null;

  const isActive = Boolean(status?.permission === 'granted' && status?.deviceLinked);
  const isDenied = status?.permission === 'denied';
  const showInstallBtn = !isInstalled && (isInstallable || isIOS);

  return (
    <div
      className="admin-surface"
      style={{
        padding: '0.95rem 1.05rem',
        marginBottom: '1rem',
        background: isActive ? '#F5FBF6' : '#F8F4FF',
        border: isActive ? '1px solid #C2E5CA' : '1px solid #DFD4F3',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', minWidth: 0, flex: '1 1 260px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: isActive ? '#E2F5E7' : '#EDE6F8',
              color: isActive ? '#1E6B34' : 'var(--vistara-purple)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {isActive ? <BellRing size={18} /> : <Bell size={18} />}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'var(--font-header)',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                  color: isActive ? '#1E6B34' : 'var(--deep-violet)',
                }}
              >
                {isLoading
                  ? 'Memeriksa Notifikasi PWA Komisi 4...'
                  : isActive
                    ? 'Notifikasi Aspirasi Masuk (PWA) Aktif'
                    : isDenied
                      ? 'Izin Notifikasi Diblokir Browser'
                      : 'Aktifkan Notifikasi Aspirasi Masuk di PWA'}
              </span>
              {isInstalled && (
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontFamily: 'var(--font-header)',
                    fontWeight: 700,
                    padding: '0.15rem 0.48rem',
                    borderRadius: '6px',
                    background: '#EDE6F8',
                    color: 'var(--vistara-purple)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  <Smartphone size={11} /> PWA Terpasang
                </span>
              )}
            </div>

            <div style={{ fontSize: '0.78rem', color: 'var(--mid-grey)', marginTop: '0.18rem', lineHeight: 1.45 }}>
              {isActive ? (
                <>
                  Setiap aspirasi siswa baru otomatis mengirim pemberitahuan ke semua admin Komisi 4 yang mengaktifkan notifikasi PWA
                  {status && status.komisi4DeviceCount > 0
                    ? ` (${status.komisi4DeviceCount} perangkat Komisi 4 terdaftar).`
                    : '.'}
                </>
              ) : isDenied ? (
                <>
                  Buka Pengaturan Situs / Izin Aplikasi pada perangkat ini, izinkan Notifikasi, lalu muat ulang halaman.
                </>
              ) : (
                <>
                  Pasang web sebagai aplikasi (PWA) dan izinkan notifikasi agar Anda langsung diberi tahu saat ada aspirasi baru masuk — bahkan saat aplikasi ditutup.
                </>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          {showInstallBtn && (
            <button
              type="button"
              onClick={() => {
                if (isInstallable) {
                  void install();
                } else if (isIOS) {
                  setShowIOSGuide(true);
                }
              }}
              className="btn btn-outline btn-sm"
              style={{ minHeight: '40px' }}
            >
              <Download size={14} /> {isIOS ? 'Cara Pasang PWA' : 'Pasang PWA'}
            </button>
          )}

          {isActive ? (
            <button
              type="button"
              onClick={() => void handleTest()}
              disabled={isTesting}
              className="btn btn-outline btn-sm"
              style={{ minHeight: '40px' }}
            >
              <BellRing size={14} /> {isTesting ? 'Mengirim...' : 'Uji Notifikasi'}
            </button>
          ) : !isDenied ? (
            <button
              type="button"
              onClick={() => void handleActivate()}
              disabled={isActivating || isLoading}
              className="btn btn-primary btn-sm"
              style={{ minHeight: '40px' }}
            >
              <Bell size={14} /> {isActivating ? 'Mengaktifkan...' : 'Aktifkan Notifikasi'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void refreshStatus()}
              className="btn btn-outline btn-sm"
              style={{ minHeight: '40px' }}
            >
              <RefreshCw size={14} /> Cek Ulang
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            fontSize: '0.78rem',
            color: '#1E6B34',
            background: '#E8F5E9',
            border: '1px solid #BDE5C8',
            borderRadius: '8px',
            padding: '0.5rem 0.75rem',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            fontSize: '0.78rem',
            color: '#C62828',
            background: '#FFF5F5',
            border: '1px solid #FFCDD2',
            borderRadius: '8px',
            padding: '0.5rem 0.75rem',
            fontWeight: 500,
          }}
        >
          <AlertCircle size={15} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Panduan Pasang PWA di iPhone atau iPad"
          onClick={() => setShowIOSGuide(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 95,
            background: 'rgba(15, 10, 30, 0.58)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '360px',
              background: '#FFFFFF',
              borderRadius: '14px',
              border: '1px solid #E5DDF5',
              padding: '1.2rem',
            }}
          >
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1rem', color: 'var(--deep-violet)' }}>
              Pasang PWA di iPhone / iPad
            </h3>
            <ol style={{ margin: '0 0 0.9rem', paddingLeft: '1.2rem', fontSize: '0.82rem', color: 'var(--charcoal)', lineHeight: 1.55 }}>
              <li>
                Ketuk tombol <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>Bagikan <Share size={13} /></strong> di Safari.
              </li>
              <li>Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.</li>
              <li>Buka aplikasi dari Layar Utama lalu tekan <strong>Aktifkan Notifikasi</strong>.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="btn btn-primary btn-sm"
              style={{ width: '100%', minHeight: '42px', justifyContent: 'center' }}
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
