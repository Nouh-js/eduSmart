import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  MoreHorizontal,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';

// =============================================================================
// 1. SchoolDrawer — Panneau latéral glissant (création / édition / consultation)
// =============================================================================
export interface SchoolDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: ReactNode;
  children: ReactNode;
}

const DRAWER_WIDTHS: Record<NonNullable<SchoolDrawerProps['width']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function SchoolDrawer({
  open,
  onClose,
  title,
  subtitle,
  width = 'md',
  footer,
  children,
}: SchoolDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#0F172A]/40 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 flex h-full w-full ${DRAWER_WIDTHS[width]} flex-col bg-white border-l border-slate-200 shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-display font-bold text-[#0F172A] truncate">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#64748B] truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panneau"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-[#F8FAFC] px-6 py-3.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// 2. SchoolConfirmModal — Modale de confirmation sécurisée
// =============================================================================
export interface SchoolConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  loading?: boolean;
}

export function SchoolConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  tone = 'danger',
  loading = false,
}: SchoolConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, loading, onClose]);

  if (!open) return null;

  const btnCls =
    tone === 'danger'
      ? 'bg-[#DC2626] hover:bg-red-700 text-white'
      : tone === 'warning'
      ? 'bg-[#F59E0B] hover:bg-amber-600 text-white'
      : 'bg-[#2563EB] hover:bg-blue-700 text-white';

  const iconCls =
    tone === 'danger'
      ? 'bg-red-50 text-[#DC2626]'
      : tone === 'warning'
      ? 'bg-amber-50 text-[#F59E0B]'
      : 'bg-blue-50 text-[#2563EB]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#0F172A]/45"
        onClick={() => !loading && onClose()}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
        <div className="flex items-start gap-3.5">
          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconCls}`}>
            {tone === 'primary' ? (
              <Info className="w-4 h-4" />
            ) : (
              <AlertTriangle className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="text-sm font-display font-bold text-[#0F172A]">{title}</h3>
            <p className="text-xs text-[#64748B] leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0 ${btnCls}`}
          >
            {loading ? 'Traitement...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 3. SchoolContextMenu — Menu d'actions contextuel (⋯)
// =============================================================================
export interface SchoolContextMenuItem {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  hidden?: boolean;
}

export function SchoolContextMenu({
  items,
  label = 'Actions',
}: {
  items: SchoolContextMenuItem[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const visibleItems = items.filter((i) => !i.hidden);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (visibleItems.length === 0) return null;

  const toggle = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setOpenUp(window.innerHeight - rect.bottom < visibleItems.length * 36 + 24);
    }
    setOpen((prev) => !prev);
  };

  return (
    <div ref={ref} className="relative inline-block text-left">
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        aria-label={label}
        aria-expanded={open}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {open && (
        <div
          className={`absolute right-0 z-40 w-52 rounded-lg border border-slate-200 bg-white py-1 shadow-lg ${
            openUp ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          {visibleItems.map((item, idx) => {
            const Icon = item.icon;
            const danger = item.tone === 'danger';
            return (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  danger
                    ? 'text-[#DC2626] hover:bg-red-50'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-[#0F172A]'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// 4. SchoolPagination — Pagination unifiée
// =============================================================================
export function SchoolPagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}) {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  if (total <= 0) return null;
  const start = (page - 1) * safeSize + 1;
  const end = Math.min(total, page * safeSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-[#F8FAFC] px-4 py-3 text-xs text-[#64748B]">
      <span className="font-mono tabular-nums">
        {start}–{end} sur {total}
      </span>
      {totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Précédent</span>
          </button>
          <span className="px-2 font-mono tabular-nums text-slate-700">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Suivant</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// 5. SchoolEmptyState — État vide pédagogique et sobre
// =============================================================================
export function SchoolEmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-display font-bold text-[#0F172A]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[#64748B] leading-relaxed">{description}</p>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// 6. SchoolSkeletonTable & SchoolSkeletonCards — États de chargement propres
// =============================================================================
export function SchoolSkeletonTable({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="border-b border-slate-200 bg-[#F8FAFC] px-4 py-3 grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }).map((_, i) => (
          <div key={i} className="h-3 rounded bg-slate-200/80" />
        ))}
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="px-4 py-3.5 grid gap-4 items-center"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((_, c) => (
              <div
                key={c}
                className={`h-3 rounded bg-slate-100 ${c === 0 ? 'w-3/4' : c === cols - 1 ? 'w-8 ml-auto' : 'w-full'}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SchoolSkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="h-3 w-24 rounded bg-slate-100" />
          <div className="h-7 w-16 rounded bg-slate-200/80" />
          <div className="h-2.5 w-32 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

// =============================================================================
// 7. SchoolToastBanner — Bannière de retour utilisateur
// =============================================================================
export function SchoolToastBanner({
  tone,
  message,
  onClose,
}: {
  tone: 'success' | 'error' | 'warning' | 'info';
  message: string;
  onClose?: () => void;
}) {
  const styles =
    tone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : tone === 'error'
      ? 'border-red-200 bg-red-50 text-red-900'
      : tone === 'warning'
      ? 'border-amber-200 bg-amber-50 text-amber-950'
      : 'border-blue-200 bg-blue-50 text-blue-900';

  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'error'
      ? AlertCircle
      : tone === 'warning'
      ? AlertTriangle
      : Info;

  const iconCls =
    tone === 'success'
      ? 'text-[#16A34A]'
      : tone === 'error'
      ? 'text-[#DC2626]'
      : tone === 'warning'
      ? 'text-[#F59E0B]'
      : 'text-[#2563EB]';

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${styles}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconCls}`} />
        <span className="leading-relaxed break-words">{message}</span>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le message"
          className="rounded p-0.5 opacity-70 hover:opacity-100 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

// =============================================================================
// 8. SchoolStatusText — Statut sobre (point fixe + libellé, sans pilule criarde)
// =============================================================================
export function SchoolStatusText({
  tone = 'neutral',
  label,
}: {
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  label: string;
}) {
  const dot =
    tone === 'success'
      ? 'bg-[#16A34A]'
      : tone === 'warning'
      ? 'bg-[#F59E0B]'
      : tone === 'danger'
      ? 'bg-[#DC2626]'
      : tone === 'info'
      ? 'bg-[#2563EB]'
      : 'bg-slate-400';

  const text =
    tone === 'success'
      ? 'text-emerald-800'
      : tone === 'warning'
      ? 'text-amber-800'
      : tone === 'danger'
      ? 'text-red-700'
      : tone === 'info'
      ? 'text-blue-700'
      : 'text-slate-600';

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${text}`}>
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dot}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

// =============================================================================
// 9. SchoolCompactChips — Affiche jusqu'à N puces sobres + bouton "+K" cliquable
// =============================================================================
export function SchoolCompactChips({
  items,
  maxVisible = 2,
  emptyLabel = '—',
  popoverTitle,
}: {
  items: Array<{ id?: string; label: string; detail?: string }>;
  maxVisible?: number;
  emptyLabel?: string;
  popoverTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!items || items.length === 0) {
    return <span className="text-xs text-slate-400">{emptyLabel}</span>;
  }

  const visible = items.slice(0, maxVisible);
  const overflow = items.length - visible.length;

  return (
    <div ref={ref} className="relative inline-flex flex-wrap items-center gap-1">
      {visible.map((it, idx) => (
        <span
          key={it.id || `${it.label}-${idx}`}
          title={it.detail ? `${it.label} — ${it.detail}` : it.label}
          className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 whitespace-nowrap"
        >
          {it.label}
        </span>
      ))}
      {overflow > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((prev) => !prev);
          }}
          className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[11px] font-mono font-semibold text-[#2563EB] hover:bg-blue-100 cursor-pointer whitespace-nowrap"
          aria-expanded={open}
        >
          +{overflow}
        </button>
      )}
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-full z-40 mt-1.5 w-60 rounded-lg border border-slate-200 bg-white p-2.5 shadow-lg"
        >
          {popoverTitle && (
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {popoverTitle} ({items.length})
            </p>
          )}
          <ul className="max-h-48 overflow-y-auto space-y-1">
            {items.map((it, idx) => (
              <li
                key={it.id || `${it.label}-full-${idx}`}
                className="flex items-center justify-between gap-2 rounded px-1.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
              >
                <span className="font-medium truncate">{it.label}</span>
                {it.detail && <span className="text-[11px] text-slate-400 truncate">{it.detail}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// 10. SchoolMultiSelect — Liste déroulante multi-sélection avec recherche
// =============================================================================
export interface SchoolMultiSelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

export function SchoolMultiSelect({
  options,
  selected,
  onChange,
  placeholder = 'Sélectionner...',
  searchPlaceholder = 'Rechercher...',
  emptyMessage = 'Aucune option disponible.',
}: {
  options: SchoolMultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const selectedSet = new Set(selected);
  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          (o.sublabel && o.sublabel.toLowerCase().includes(q))
      )
    : options;

  const toggleVal = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(selected.filter((v) => v !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const selectedOptions = options.filter((o) => selectedSet.has(o.value));

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-left text-xs hover:border-slate-400 focus:border-[#2563EB] focus:outline-none cursor-pointer"
        aria-expanded={open}
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          {selectedOptions.length === 0 ? (
            <span className="text-slate-400">{placeholder}</span>
          ) : (
            selectedOptions.map((opt) => (
              <span
                key={opt.value}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-[#2563EB]"
              >
                <span>{opt.label}</span>
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleVal(opt.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      toggleVal(opt.value);
                    }
                  }}
                  aria-label={`Retirer ${opt.label}`}
                  className="hover:text-blue-900 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </span>
              </span>
            ))
          )}
        </div>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1 rounded-lg border border-slate-200 bg-white shadow-lg overflow-hidden">
          <div className="border-b border-slate-100 p-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                autoFocus
                className="w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-2.5 py-1.5 text-xs focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-400">{emptyMessage}</p>
            ) : (
              filtered.map((opt) => {
                const checked = selectedSet.has(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleVal(opt.value)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                        checked
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-800 truncate">{opt.label}</span>
                      {opt.sublabel && (
                        <span className="block text-[11px] text-slate-400 truncate">
                          {opt.sublabel}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// 11. SchoolStepper — Barre de progression par étapes (desktop + mobile)
// =============================================================================
export interface SchoolStepItem {
  id: number;
  label: string;
  shortLabel?: string;
}

export function SchoolStepper({
  steps,
  currentStep,
  completedSteps = [],
  onStepClick,
}: {
  steps: SchoolStepItem[];
  currentStep: number;
  completedSteps?: number[];
  onStepClick?: (stepId: number) => void;
}) {
  const completedSet = new Set(completedSteps);
  const currentIdx = Math.max(
    0,
    steps.findIndex((s) => s.id === currentStep)
  );
  const currentObj = steps[currentIdx] || steps[0];
  const pct = steps.length > 0 ? Math.round(((currentIdx + 1) / steps.length) * 100) : 0;

  return (
    <div className="w-full">
      {/* Mobile compact */}
      <div className="md:hidden space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#0F172A]">
            Étape {currentIdx + 1} sur {steps.length} — {currentObj?.label}
          </span>
          <span className="font-mono tabular-nums text-[#64748B]">{pct}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full bg-[#2563EB] transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Desktop horizontal */}
      <ol className="hidden md:flex items-center gap-1 overflow-x-auto pb-1">
        {steps.map((step, idx) => {
          const isCurrent = step.id === currentStep;
          const isCompleted = completedSet.has(step.id) && !isCurrent;
          const clickable = Boolean(onStepClick) && (isCompleted || isCurrent || idx <= currentIdx);
          return (
            <li key={step.id} className="flex items-center gap-1 min-w-0 flex-1 last:flex-initial">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onStepClick?.(step.id)}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors whitespace-nowrap shrink-0 ${
                  isCurrent
                    ? 'bg-blue-50 text-[#2563EB]'
                    : isCompleted
                    ? 'text-slate-700 hover:bg-slate-100 cursor-pointer'
                    : clickable
                    ? 'text-slate-500 hover:bg-slate-50 cursor-pointer'
                    : 'text-slate-400 cursor-default'
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-mono font-semibold shrink-0 ${
                    isCurrent
                      ? 'bg-[#2563EB] text-white'
                      : isCompleted
                      ? 'bg-[#16A34A] text-white'
                      : 'border border-slate-300 bg-white text-slate-500'
                  }`}
                >
                  {isCompleted ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                </span>
                <span className={`text-xs ${isCurrent ? 'font-semibold' : 'font-medium'}`}>
                  {step.shortLabel || step.label}
                </span>
              </button>
              {idx < steps.length - 1 && (
                <div
                  className={`h-px flex-1 min-w-[12px] ${
                    isCompleted ? 'bg-[#16A34A]/50' : 'bg-slate-200'
                  }`}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
