import { useCallback, useEffect, useState } from 'react';
import { Bell, BellRing, Check, CheckCircle2, Copy, AlertTriangle, RefreshCw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  clearNotifBannerDismissed,
  diagnoseTaraEnvironment,
  ensureTaraPushSubscription,
  requestTaraNotificationPermission,
  sendSelfTestPushNotification,
  showTaraNotification,
  TARA_NOTIF_ICON,
  TARA_NOTIF_STATE_EVENT,
  type TaraEnvironmentDiagnosis,
} from '../../services/taraNotifications';

interface TaraNotificationControlProps {
  variant?: 'header' | 'drawer';
  onAfterOpen?: () => void;
}

export default function TaraNotificationControl({
  variant = 'header',
  onAfterOpen,
}: TaraNotificationControlProps) {
  const [open, setOpen] = useState(false);
  const [diag, setDiag] = useState<TaraEnvironmentDiagnosis | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const refreshDiagnosis = useCallback(async () => {
    const next = await diagnoseTaraEnvironment();
    setDiag(next);
  }, []);

  useEffect(() => {
    let active = true;
    const run = () => {
      void diagnoseTaraEnvironment().then((next) => {
        if (active) setDiag(next);
      });
    };
    run();
    window.addEventListener(TARA_NOTIF_STATE_EVENT, run);
    window.addEventListener('focus', run);
    return () => {
      active = false;
      window.removeEventListener(TARA_NOTIF_STATE_EVENT, run);
      window.removeEventListener('focus', run);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void diagnoseTaraEnvironment().then((next) => {
      if (active) setDiag(next);
    });
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      active = false;
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const isFullyActive = Boolean(diag?.permission === 'granted' && diag?.hasPushSubscription);
  const isPermGranted = diag?.permission === 'granted';

  const handleOpen = () => {
    setFeedback('');
    setError('');
    setOpen(true);
    onAfterOpen?.();
  };

  const handleEnable = async () => {
    setBusy(true);
    setFeedback('');
    setError('');
    try {
      clearNotifBannerDismissed();
      const perm = await requestTaraNotificationPermission();
      if (perm === 'unsupported') {
        setError('Browser atau konteks saat ini belum mendukung Notification API.');
        return;
      }
      if (perm === 'denied') {
        setError('Izin notifikasi ditolak. Buka pengaturan situs di browser lalu izinkan Notifikasi.');
        return;
      }
      const synced = await ensureTaraPushSubscription().catch(() => false);
      const shown = await showTaraNotification({
        title: 'Notifikasi TARA Aktif!',
        body: 'TARA siap mengirimkan info agenda, berita, pengumuman, dan penyemangat harian.',
        tag: 'tara-welcome-control',
        targetPath: '/beranda',
      });
      await refreshDiagnosis();
      if (synced && shown) {
        setFeedback('Berhasil! Perangkat terdaftar penuh untuk notifikasi background & lokal.');
      } else if (shown) {
        setFeedback('Notifikasi lokal aktif! (Push background menunggu koneksi Service Worker siap).');
      } else {
        setError('Izin diberikan, tetapi browser gagal menampilkan notifikasi uji coba.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengaktifkan notifikasi TARA.');
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setBusy(true);
    setFeedback('');
    setError('');
    try {
      await sendSelfTestPushNotification();
      await refreshDiagnosis();
      setFeedback('Web Push uji coba terkirim dari server! Cek bilah notifikasi perangkat Anda.');
    } catch {
      const localOk = await showTaraNotification({
        title: 'Pratinjau Notifikasi TARA',
        body: 'Notifikasi lokal tampil dengan ikon maskot TARA. Untuk push saat PWA ditutup, buka lewat HTTPS langsung.',
        tag: `tara-local-test-${Date.now()}`,
        targetPath: '/beranda',
      });
      await refreshDiagnosis();
      if (localOk) {
        setFeedback('Notifikasi lokal berhasil tampil! (Layanan Web Push server belum terjangkau di jaringan/pratinjau ini).');
      } else {
        setError('Notifikasi gagal tampil. Periksa catatan diagnostik di bawah.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={handleOpen}
          style={{
            width: '100%',
            minHeight: '42px',
            padding: '0.55rem 0.85rem',
            borderRadius: '10px',
            border: '1px solid rgba(185,154,225,0.28)',
            background: isFullyActive ? 'rgba(46, 125, 50, 0.22)' : 'rgba(255,255,255,0.08)',
            color: '#FFFFFF',
            fontFamily: 'var(--font-header)',
            fontSize: '0.82rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            cursor: 'pointer',
            marginBottom: '0.65rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            {isPermGranted ? <BellRing size={15} style={{ color: '#E6C875' }} /> : <Bell size={15} style={{ color: '#E6C875' }} />}
            Notifikasi TARA
          </span>
          <span
            style={{
              fontSize: '0.68rem',
              padding: '0.15rem 0.45rem',
              borderRadius: '6px',
              background: isFullyActive ? 'rgba(129, 199, 132, 0.25)' : 'rgba(230, 200, 117, 0.2)',
              color: isFullyActive ? '#A5D6A7' : '#E6C875',
            }}
          >
            {isFullyActive ? 'Aktif' : isPermGranted ? 'Lokal' : 'Atur'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleOpen}
          aria-label="Pengaturan & Uji Notifikasi TARA"
          title="Notifikasi TARA"
          style={{
            position: 'relative',
            minWidth: '40px',
            minHeight: '40px',
            borderRadius: '9px',
            border: '1px solid rgba(185,154,225,0.24)',
            background: 'rgba(255,255,255,0.08)',
            color: '#FFFFFF',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {isPermGranted ? <BellRing size={17} style={{ color: '#E6C875' }} /> : <Bell size={17} />}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '7px',
              right: '7px',
              width: '8px',
              height: '8px',
              borderRadius: '999px',
              background: isFullyActive ? '#4CAF50' : isPermGranted ? '#E6C875' : '#FF7043',
              border: '1.5px solid #2D1B69',
            }}
          />
        </button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-label="Pengaturan Notifikasi TARA"
            onClick={() => setOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 90,
              background: 'rgba(15, 10, 30, 0.68)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '420px',
                background: '#FFFFFF',
                borderRadius: '18px',
                border: '1px solid #DFD4F3',
                boxShadow: '0 24px 60px rgba(15, 10, 30, 0.34)',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.9rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                  <img
                    src={TARA_NOTIF_ICON}
                    alt="Maskot TARA"
                    width={42}
                    height={42}
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '11px',
                      objectFit: 'cover',
                      background: '#F5F0FC',
                      border: '1px solid #E5DDF5',
                    }}
                  />
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--deep-violet)' }}>
                      Notifikasi TARA
                    </h3>
                    <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--mid-grey)' }}>
                      Event, berita, pengumuman & penyemangat harian
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Tutup panel notifikasi TARA"
                  style={{
                    minWidth: '36px',
                    minHeight: '36px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#F5F0FC',
                    color: 'var(--deep-violet)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={17} />
                </button>
              </div>

              {/* Status Checklist */}
              <div
                style={{
                  background: '#FAF8FF',
                  border: '1px solid #E5DDF5',
                  borderRadius: '12px',
                  padding: '0.75rem 0.85rem',
                  fontSize: '0.78rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.38rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ color: 'var(--mid-grey)' }}>Izin Browser</span>
                  <strong style={{ color: isPermGranted ? '#2E7D32' : diag?.permission === 'denied' ? '#C62828' : 'var(--deep-violet)' }}>
                    {diag?.permission === 'granted'
                      ? 'Diizinkan'
                      : diag?.permission === 'denied'
                        ? 'Diblokir'
                        : diag?.permission === 'default'
                          ? 'Belum Diminta'
                          : 'Tidak Didukung'}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ color: 'var(--mid-grey)' }}>Service Worker PWA</span>
                  <strong style={{ color: diag?.hasServiceWorker ? '#2E7D32' : '#B78103' }}>
                    {diag?.hasServiceWorker ? 'Siap' : 'Belum Aktif'}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ color: 'var(--mid-grey)' }}>Langganan Background Push</span>
                  <strong style={{ color: diag?.hasPushSubscription ? '#2E7D32' : '#B78103' }}>
                    {diag?.hasPushSubscription ? 'Terdaftar' : 'Belum Terdaftar'}
                  </strong>
                </div>
              </div>

              {diag?.blockerReason && (
                <div
                  role="alert"
                  style={{
                    background: '#FFF8E1',
                    border: '1px solid #FFE082',
                    borderRadius: '10px',
                    padding: '0.7rem 0.85rem',
                    fontSize: '0.78rem',
                    color: '#6D4C00',
                    lineHeight: 1.48,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
                    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>{diag.blockerReason}</span>
                  </div>
                  {diag.isInIframe && (
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className="btn btn-outline btn-sm"
                      style={{ alignSelf: 'flex-start', minHeight: '34px', fontSize: '0.74rem' }}
                    >
                      {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedUrl ? 'URL Tersalin!' : 'Salin URL untuk Dibuka di Tab Baru'}</span>
                    </button>
                  )}
                </div>
              )}

              {feedback && (
                <div
                  role="status"
                  style={{
                    background: '#E8F5E9',
                    border: '1px solid #A5D6A7',
                    borderRadius: '10px',
                    padding: '0.65rem 0.8rem',
                    fontSize: '0.78rem',
                    color: '#1E6B34',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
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
                    background: '#FFF5F5',
                    border: '1px solid #FFCDD2',
                    borderRadius: '10px',
                    padding: '0.65rem 0.8rem',
                    fontSize: '0.78rem',
                    color: '#C62828',
                  }}
                >
                  {error}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => void refreshDiagnosis()}
                  className="btn btn-outline btn-sm"
                  style={{ minHeight: '42px' }}
                >
                  <RefreshCw size={14} /> Periksa Ulang
                </button>

                {isPermGranted ? (
                  <button
                    type="button"
                    onClick={() => void handleTest()}
                    disabled={busy}
                    className="btn btn-primary btn-sm"
                    style={{ minHeight: '42px' }}
                  >
                    <BellRing size={14} /> {busy ? 'Mengirim...' : 'Uji Notifikasi TARA'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleEnable()}
                    disabled={busy || diag?.permission === 'denied'}
                    className="btn btn-primary btn-sm"
                    style={{ minHeight: '42px' }}
                  >
                    <Bell size={14} /> {busy ? 'Memproses...' : 'Aktifkan Notifikasi TARA'}
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
