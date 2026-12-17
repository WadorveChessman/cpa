import React from 'react';
import { CheckCircle2, HelpCircle, X, XCircle } from 'lucide-react';
import type { AttemptCorrectionSummary } from '../lib/pedagogicalEngine';

export const AttemptCorrectionView: React.FC<{
  summary: AttemptCorrectionSummary;
  titlePrefix?: string;
  onClose?: () => void;
}> = ({ summary, titlePrefix, onClose }) => {
  const { attempt, exam, scoreObtained, scoreMax, percentage, passingScore, passed } = summary;
  const isPendingManual = attempt.status === 'pending_review' || attempt.status === 'submitted';

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* En-tête résultat */}
      <div
        className={`px-6 py-5 border-b flex flex-wrap items-start justify-between gap-4 ${
          isPendingManual
            ? 'bg-amber-50/70 border-amber-200'
            : passed
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-rose-50/70 border-rose-200'
        }`}
      >
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            {titlePrefix ? `${titlePrefix} · ` : ''}Corrigé détaillé · Tentative #{attempt.attemptNumber}
          </p>
          <h3 className="font-display text-lg font-bold text-slate-900">{exam.title}</h3>
          <p className="text-xs text-slate-600">
            Seuil de validation CPA : <strong className="font-mono">{passingScore}%</strong> ·{' '}
            {attempt.submittedAt
              ? `Soumis le ${new Date(attempt.submittedAt).toLocaleString('fr-FR')}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="font-mono text-2xl font-extrabold tabular-nums text-slate-900">
              {percentage}%
            </p>
            <p className="font-mono text-xs text-slate-600">
              {scoreObtained} / {scoreMax} pts
            </p>
            <p
              className={`text-xs font-bold mt-0.5 ${
                isPendingManual
                  ? 'text-amber-700'
                  : passed
                    ? 'text-emerald-700'
                    : 'text-rose-700'
              }`}
            >
              {isPendingManual
                ? 'EN ATTENTE DE CORRECTION'
                : passed
                  ? 'RÉUSSI (≥ 75%)'
                  : 'ÉCHOUÉ (< 75%)'}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la correction"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-white/80"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Statistiques de réponses */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50 text-xs">
        <div className="px-4 py-3">
          <p className="text-slate-500">Bonnes réponses</p>
          <p className="font-mono text-base font-bold text-emerald-700 tabular-nums mt-0.5">
            {summary.correctCount}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-slate-500">Mauvaises réponses</p>
          <p className="font-mono text-base font-bold text-rose-700 tabular-nums mt-0.5">
            {summary.wrongCount}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-slate-500">Non répondues</p>
          <p className="font-mono text-base font-bold text-amber-700 tabular-nums mt-0.5">
            {summary.unansweredCount}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-slate-500">Total questions</p>
          <p className="font-mono text-base font-bold text-slate-900 tabular-nums mt-0.5">
            {summary.items.length}
          </p>
        </div>
      </div>

      {attempt.instructorFeedback && (
        <div className="px-6 py-3 bg-blue-50/60 border-b border-blue-100 text-xs text-blue-900">
          <strong>Commentaire pédagogique :</strong> {attempt.instructorFeedback}
        </div>
      )}

      {/* Liste détaillée question par question */}
      <div className="p-6 space-y-4">
        {summary.items.map((item, idx) => {
          const waitingManual = !item.isAutoGraded && isPendingManual;
          return (
            <div
              key={item.question.id}
              className={`rounded-lg border p-4 space-y-2.5 text-xs ${
                waitingManual
                  ? 'border-amber-200 bg-amber-50/30'
                  : item.isCorrect
                    ? 'border-emerald-200 bg-emerald-50/30'
                    : 'border-rose-200 bg-rose-50/30'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900 flex-1">
                  {idx + 1}. {item.question.prompt}
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-slate-600">
                    {item.pointsAwarded}/{item.question.points} pts
                  </span>
                  {waitingManual ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <HelpCircle className="w-3.5 h-3.5" /> À corriger
                    </span>
                  ) : item.isCorrect ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Correcte
                    </span>
                  ) : !item.isAnswered ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <HelpCircle className="w-3.5 h-3.5" /> Non répondue
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                      <XCircle className="w-3.5 h-3.5" /> Incorrecte
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Votre réponse</p>
                  <p className="mt-1 text-slate-900 whitespace-pre-line">
                    {item.isAnswered ? item.studentResponse.join(' · ') : 'Aucune réponse fournie'}
                  </p>
                </div>

                <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Réponse attendue</p>
                  <p className="mt-1 font-medium text-emerald-800 whitespace-pre-line">
                    {item.expectedAnswers.length > 0
                      ? item.expectedAnswers.join(' · ')
                      : 'Évaluation qualitative par le formateur'}
                  </p>
                </div>
              </div>

              {item.question.explanation && (
                <p className="text-slate-700 bg-white/80 rounded border border-slate-200/80 px-3 py-2">
                  <strong>Explication :</strong> {item.question.explanation}
                </p>
              )}

              {item.instructorComment && (
                <p className="text-blue-900 bg-blue-50/70 rounded border border-blue-200 px-3 py-2">
                  <strong>Remarque formateur :</strong> {item.instructorComment}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
