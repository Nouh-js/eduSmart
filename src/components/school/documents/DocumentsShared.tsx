import type {
  DocumentCategory,
  DocumentLanguage,
  DocumentRequestStatus,
  DocumentStatus,
} from '../../../types/documents';

export const DOCUMENT_STATUS_META: Record<
  DocumentStatus,
  { label: string; className: string }
> = {
  brouillon: {
    label: 'Brouillon',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  en_attente_validation: {
    label: 'En attente validation',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  valide: {
    label: 'Validé',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  rejete: {
    label: 'Rejeté',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
  archive: {
    label: 'Archivé',
    className: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
};

export const REQUEST_STATUS_META: Record<
  DocumentRequestStatus,
  { label: string; className: string }
> = {
  en_attente: {
    label: 'En attente',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  en_preparation: {
    label: 'En préparation',
    className: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  pret: {
    label: 'Prêt',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  rejete: {
    label: 'Refusé',
    className: 'bg-red-50 text-red-700 border-red-200',
  },
  annule: {
    label: 'Annulé',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  eleve: 'Élève',
  administratif: 'Administratif',
  enseignant: 'Enseignant',
};

export const LANGUAGE_LABELS: Record<DocumentLanguage, string> = {
  fr: 'Français',
  ar: 'Arabe',
  fr_ar: 'Bilingue FR / AR',
};

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const meta = DOCUMENT_STATUS_META[status] || {
    label: status,
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

export function RequestStatusBadge({ status }: { status: DocumentRequestStatus }) {
  const meta = REQUEST_STATUS_META[status] || {
    label: status,
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

export function formatDocDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDocDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
