import React, { useState } from 'react';
import { BookOpen, Download, Mail, MapPin, Phone, RefreshCw, WifiOff } from 'lucide-react';
import { resolveAppAssetUrl, useAppUpdateStatus, useOnlineStatus, usePWAInstall } from '../lib/pwa';
import { formatTelHref, sanitizeMapUrl } from '../lib/domainRules';
import { useCpa } from '../lib/cpaStore';
import type { SiteSettings } from '../types/cpa';

export const CpaLogoMark: React.FC<{ dark?: boolean; label?: string }> = ({
  dark = false,
  label = 'CPA · Aliane',
}) => (
  <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
    <svg
      width="28"
      height="28"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="7" fill={dark ? '#1E293B' : '#0F172A'} />
      <rect x="2.5" y="2.5" width="27" height="27" rx="5" stroke="#1D4ED8" strokeWidth="1.5" />
      <text
        x="16"
        y="19.5"
        textAnchor="middle"
        fill="#F8FAFC"
        fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
        fontWeight="800"
        fontSize="10.2"
        letterSpacing="0.3"
      >
        CPA
      </text>
      <rect x="7" y="23" width="18" height="2" rx="1" fill="#D97706" />
    </svg>
    <span className={`font-display text-base font-bold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
      {label}
    </span>
  </span>
);

export const CpaOfficialCoordinates: React.FC<{
  settings: SiteSettings;
  dark?: boolean;
  compact?: boolean;
}> = ({ settings, dark = false, compact = false }) => {
  const safeMapUrl = sanitizeMapUrl(settings.mapUrl);
  const phone1Href = formatTelHref(settings.phone);
  const phone2Href = settings.secondaryPhone ? formatTelHref(settings.secondaryPhone) : '';
  const emailValue = settings.email?.trim();

  const textCls = dark ? 'text-slate-400' : 'text-slate-700';
  const linkCls = dark
    ? 'text-slate-300 hover:text-white underline-offset-2 hover:underline'
    : 'text-slate-800 hover:text-blue-700 underline-offset-2 hover:underline';
  const iconCls = dark ? 'w-3.5 h-3.5 text-blue-400 shrink-0' : 'w-4 h-4 text-blue-700 shrink-0';

  return (
    <div className={compact ? 'space-y-1.5 text-xs' : 'space-y-3 text-sm'}>
      <div className={`flex items-start gap-2 ${textCls}`}>
        <MapPin className={`${iconCls} mt-0.5`} aria-hidden="true" />
        {safeMapUrl ? (
          <a
            href={safeMapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={linkCls}
          >
            {settings.address}
          </a>
        ) : (
          <span>{settings.address}</span>
        )}
      </div>

      {phone1Href && (
        <div className={`flex items-center gap-2 ${textCls}`}>
          <Phone className={iconCls} aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono">
            <a href={phone1Href} className={linkCls}>
              {settings.phone}
            </a>
            {phone2Href && settings.secondaryPhone && (
              <>
                <span aria-hidden="true" className="text-slate-400">/</span>
                <a href={phone2Href} className={linkCls}>
                  {settings.secondaryPhone}
                </a>
              </>
            )}
          </div>
        </div>
      )}

      {emailValue && (
        <div className={`flex items-center gap-2 ${textCls}`}>
          <Mail className={iconCls} aria-hidden="true" />
          <a href={`mailto:${emailValue}`} className={linkCls}>
            {emailValue}
          </a>
        </div>
      )}
    </div>
  );
};

export const SafeCourseImage: React.FC<{
  src?: string;
  alt: string;
  title: string;
  className?: string;
}> = ({ src, alt, title, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 text-slate-100 p-6 text-center ${className}`}
      >
        <BookOpen className="w-8 h-8 text-blue-400 mb-2" aria-hidden="true" />
        <span className="text-xs font-medium text-slate-200 line-clamp-2">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={resolveAppAssetUrl(src)}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const StatusText: React.FC<{
  status: string;
  tone?: 'success' | 'warning' | 'danger' | 'neutral';
}> = ({ status, tone = 'neutral' }) => {
  const colorMap = {
    success: 'text-emerald-700 dark:text-emerald-400',
    warning: 'text-amber-700 dark:text-amber-400',
    danger: 'text-rose-700 dark:text-rose-400',
    neutral: 'text-slate-600 dark:text-slate-400',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${colorMap[tone]}`}>
      {status}
    </span>
  );
};

export function getStatusTone(status: string): 'success' | 'warning' | 'danger' | 'neutral' {
  if (
    [
      'Validé',
      'Actif',
      'Inscrit',
      'Diplômé',
      'published',
      'valid',
      'approved',
      'resolved',
      'present',
      'open',
      'paid',
    ].includes(status)
  ) {
    return 'success';
  }
  if (
    [
      'En attente',
      'En vérification',
      'En attente de validation',
      'En attente de paiement',
      'Nouveau',
      'pending_review',
      'pending',
      'preparing',
      'in_review',
      'draft',
      'in_progress',
      'planned',
      'late',
      'Partiellement payé',
    ].includes(status)
  ) {
    return 'warning';
  }
  if (
    [
      'Refusé',
      'Suspendu',
      'Archivé',
      'Annulé',
      'revoked',
      'rejected',
      'Remboursé',
      'suspended',
      'archived',
      'absent',
      'cancelled',
      'overdue',
    ].includes(status)
  ) {
    return 'danger';
  }
  return 'neutral';
}

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosModal, setShowIosModal] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => install()}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        Installer l’app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIosModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Installer sur iOS
        </button>
        {showIosModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl border border-slate-200">
              <h3 className="font-display text-lg font-bold text-slate-900">Installer CPA sur iPhone / iPad</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                1. Touchez le bouton <strong>Partager</strong> dans Safari.<br />
                2. Sélectionnez <strong>Sur l’écran d’accueil</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIosModal(false)}
                className="mt-4 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Fermer
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { pendingOfflineCount } = useCpa();
  const { updateAvailable, applyAppUpdate } = useAppUpdateStatus();

  if (isOnline && !updateAvailable) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 no-print">
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            {pendingOfflineCount > 0
              ? `Mode hors ligne — ${pendingOfflineCount} action(s) pédagogique(s) en attente`
              : 'Mode hors ligne — Modifications sensibles désactivées'}
          </span>
        </div>
      )}
      {updateAvailable && (
        <button
          type="button"
          onClick={() => applyAppUpdate()}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white shadow-lg hover:bg-blue-800 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Nouvelle version disponible · Mettre à jour
        </button>
      )}
    </div>
  );
};
