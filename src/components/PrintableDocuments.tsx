import React from 'react';
import { Printer, X } from 'lucide-react';
import type { Certificate, Course, Payment, SiteSettings, Student } from '../types/cpa';
import { formatMoney, formatOfficialCoordinatesLine, formatTelHref } from '../lib/domainRules';
import { QrCodeCanvas } from './QrCodeCanvas';

const RAW_BASE = import.meta.env.BASE_URL || '/';
const BASE_PREFIX = RAW_BASE === '/' ? '' : RAW_BASE.replace(/\/+$/, '');

export const PrintableReceiptModal: React.FC<{
  payment: Payment;
  student: Student | undefined;
  course: Course | undefined;
  settings: SiteSettings;
  onClose: () => void;
}> = ({ payment, student, course, settings, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 no-print">
          <h3 className="font-display text-base font-bold text-slate-900">
            Reçu officiel · {payment.reference}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer / Enregistrer PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le reçu"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 space-y-6 text-slate-900">
          <div className="flex items-start justify-between border-b border-slate-200 pb-6">
            <div>
              <p className="font-display text-xl font-bold text-slate-900">
                {settings.institutionName} ({settings.shortName})
              </p>
              <p className="text-xs text-slate-500 mt-1">{settings.slogan}</p>
              <p className="text-xs text-slate-600 mt-1">{settings.address}</p>
              <p className="text-xs text-slate-600 mt-0.5 font-mono flex flex-wrap items-center gap-x-1.5">
                <a href={formatTelHref(settings.phone)} className="hover:underline">
                  {settings.phone}
                </a>
                {settings.secondaryPhone && (
                  <>
                    <span aria-hidden="true">/</span>
                    <a href={formatTelHref(settings.secondaryPhone)} className="hover:underline">
                      {settings.secondaryPhone}
                    </a>
                  </>
                )}
                {settings.email?.trim() && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{settings.email.trim()}</span>
                  </>
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Référence reçu</p>
              <p className="font-mono text-sm font-semibold text-slate-900">{payment.reference}</p>
              <p className="text-xs text-slate-500 mt-1">
                Date : {new Date(payment.paidAt).toLocaleDateString('fr-FR')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 text-sm">
            <div>
              <p className="text-xs text-slate-500">Étudiant</p>
              <p className="font-semibold text-slate-900">
                {student ? `${student.firstName} ${student.lastName}` : 'Étudiant CPA'}
              </p>
              <p className="font-mono text-xs text-slate-600 mt-0.5">{student?.studentCode}</p>
              <p className="text-xs text-slate-500 mt-0.5">{student?.email}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Formation concernée</p>
              <p className="font-semibold text-slate-900">{course?.title ?? 'Formation CPA'}</p>
              <p className="text-xs text-slate-500 mt-0.5">Code : {course?.code}</p>
            </div>
          </div>

          <table className="w-full text-sm border-t border-b border-slate-200">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <th className="py-2.5">Description</th>
                <th className="py-2.5">Mode</th>
                <th className="py-2.5">Réf. Transaction</th>
                <th className="py-2.5 text-right">Montant</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-3 font-medium">Règlement ({payment.paymentKind})</td>
                <td className="py-3 uppercase font-mono text-xs">{payment.paymentMethodCode}</td>
                <td className="py-3 font-mono text-xs">{payment.transactionRef}</td>
                <td className="py-3 text-right font-mono font-semibold tabular-nums">
                  {formatMoney(payment.amount, payment.currency)}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
            <div>
              <p>
                Statut financier : <strong className="text-slate-900">{payment.status}</strong>
              </p>
              {payment.validatedBy && (
                <p className="mt-1">Validé par : {payment.validatedBy}</p>
              )}
            </div>
            <div className="text-right">
              <p className="font-semibold text-slate-900">{settings.certificateSignatory}</p>
              <p className="text-slate-400 mt-1">Document généré par CPA Platform 10.0</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PrintableCertificateModal: React.FC<{
  certificate: Certificate;
  settings: SiteSettings;
  onClose: () => void;
}> = ({ certificate, settings, onClose }) => {
  const verifyUrl = `${window.location.origin}${BASE_PREFIX}/certificats?code=${encodeURIComponent(certificate.certificateNumber)}`;
  const coordsLine = formatOfficialCoordinatesLine(settings);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 no-print">
          <h3 className="font-display text-base font-bold text-slate-900">
            Certificat officiel · {certificate.certificateNumber}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer / Télécharger PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le certificat"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-8 md:p-12 bg-white">
          <div className="border-4 border-double border-slate-900 p-8 md:p-10 relative">
            <div className="flex items-center justify-between border-b border-slate-200 pb-6">
              <div>
                <p className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
                  {settings.institutionName} ({settings.shortName})
                </p>
                <p className="text-xs text-slate-500 mt-1">{settings.slogan}</p>
                {coordsLine && (
                  <p className="text-[11px] text-slate-500 mt-1">{coordsLine}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Numéro de certificat</p>
                <p className="font-mono text-sm font-bold text-slate-900">{certificate.certificateNumber}</p>
                <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                  Empreinte : {certificate.verificationHash}
                </p>
              </div>
            </div>

            <div className="py-10 text-center space-y-4">
              <p className="text-xs font-semibold tracking-widest uppercase text-blue-700">
                Certificat de Réussite Professionnelle
              </p>
              <p className="text-sm text-slate-600">Il est officiellement attesté que</p>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-slate-900">
                {certificate.studentFullName}
              </h2>
              <p className="text-sm text-slate-600 max-w-xl mx-auto">
                a suivi avec succès et satisfait à l’ensemble des évaluations pédagogiques et pratiques de la formation
              </p>
              <p className="font-display text-xl md:text-2xl font-bold text-blue-800">
                {certificate.courseTitle}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-600 pt-2">
                <span>Durée : {certificate.durationLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">Résultat final : {certificate.finalScore}%</span>
                <span aria-hidden="true">·</span>
                <span>Délivré le : {new Date(certificate.issuedAt).toLocaleDateString('fr-FR')}</span>
                <span aria-hidden="true">·</span>
                <span>Statut : {certificate.status === 'valid' ? 'Valide' : 'Révoqué'}</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-6 border-t border-slate-200 pt-6">
              <div className="flex items-center gap-4">
                <QrCodeCanvas value={verifyUrl} size={88} />
                <div className="text-xs text-slate-500 max-w-[200px]">
                  <p className="font-semibold text-slate-800">Vérification publique</p>
                  <p className="mt-0.5">Scannez ce QR code ou saisissez l’identifiant sur le portail CPA.</p>
                </div>
              </div>
              <div className="text-center sm:text-right">
                <div className="h-10 border-b border-slate-400 w-56 mb-1.5 flex items-end justify-center sm:justify-end">
                  <span className="font-display italic text-sm text-slate-700 pb-1">
                    Direction CPA
                  </span>
                </div>
                <p className="text-xs font-semibold text-slate-900">{certificate.authorizedSignatory}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
