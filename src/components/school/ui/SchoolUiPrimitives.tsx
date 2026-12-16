import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ChevronRight, Lock, Search, Sparkles, type LucideIcon } from 'lucide-react';
import type { SchoolRole } from '../../../types/saas';
import type { UnifiedPageId } from '../../../types/schoolApp';
import { SCHOOL_NAV_SECTIONS } from '../../../config/schoolNavigation';

export interface SchoolTabOption {
  id: string;
  label: string;
  count?: number;
  disabled?: boolean;
}

interface SchoolTabBarProps {
  tabs: SchoolTabOption[];
  activeTab: string;
  onChange: (id: string) => void;
}

export function SchoolTabBar({ tabs, activeTab, onChange }: SchoolTabBarProps) {
  return (
    <div
      role="tablist"
      className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto print:hidden"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
            className={`relative px-4 py-2.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              active
                ? 'text-[#2563EB] font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span className="ml-1.5 font-mono text-[11px] tabular-nums text-slate-400">
                ({tab.count})
              </span>
            )}
            {active && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#2563EB]" aria-hidden="true" />
            )}
          </button>
        );
      })}
    </div>
  );
}

interface SchoolBreadcrumbsProps {
  sectionLabel: string;
  pageLabel: string;
  contextDetail?: string | null;
  canGoBack?: boolean;
  backLabel?: string;
  onGoBack?: () => void;
  onSectionClick?: () => void;
}

export function SchoolBreadcrumbs({
  sectionLabel,
  pageLabel,
  contextDetail,
  canGoBack,
  backLabel,
  onGoBack,
  onSectionClick,
}: SchoolBreadcrumbsProps) {
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0">
        {canGoBack && onGoBack && (
          <button
            type="button"
            onClick={onGoBack}
            className="inline-flex items-center gap-1 text-[#2563EB] hover:text-[#1D4ED8] font-medium mr-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>{backLabel || 'Retour'}</span>
          </button>
        )}
        {sectionLabel !== pageLabel && (
          <>
            {onSectionClick ? (
              <button
                type="button"
                onClick={onSectionClick}
                className="hover:text-slate-900 truncate cursor-pointer"
              >
                {sectionLabel}
              </button>
            ) : (
              <span className="truncate">{sectionLabel}</span>
            )}
            <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
          </>
        )}
        <span className="text-slate-700 font-medium truncate">{pageLabel}</span>
        {contextDetail && (
          <>
            <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
            <span className="text-[#2563EB] font-medium truncate">{contextDetail}</span>
          </>
        )}
      </div>
      <h1 className="text-base sm:text-lg font-display font-bold text-slate-900 truncate">
        {pageLabel}
      </h1>
    </div>
  );
}

interface GlobalModuleSearchProps {
  role: SchoolRole;
  onSelectPage: (pageId: UnifiedPageId, subTab?: string) => void;
}

export function GlobalModuleSearch({ role, onSelectPage }: GlobalModuleSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const allItems = SCHOOL_NAV_SECTIONS.flatMap((section) =>
    section.items
      .filter((item) => item.roles.includes(role))
      .map((item) => ({
        sectionLabel: section.label,
        item,
      }))
  );

  const q = query.trim().toLowerCase();
  const matches = q
    ? allItems.filter(
        ({ sectionLabel, item }) =>
          item.label.toLowerCase().includes(q) ||
          sectionLabel.toLowerCase().includes(q) ||
          item.keywords.some((kw) => kw.includes(q))
      )
    : allItems.slice(0, 7);

  return (
    <div ref={containerRef} className="relative w-full max-w-[260px] hidden md:block">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Accès rapide (Ctrl+K)..."
          aria-label="Recherche rapide de module"
          className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#2563EB]"
        />
      </div>

      {open && (
        <div className="absolute right-0 mt-1.5 w-80 rounded-xl border border-slate-200 bg-white shadow-lg z-50 overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-100 text-[10px] font-medium uppercase tracking-wider text-slate-400">
            {q ? `Résultats (${matches.length})` : 'Raccourcis modules'}
          </div>
          {matches.length === 0 ? (
            <div className="px-4 py-4 text-xs text-slate-500">
              Aucun module ne correspond à « {query} ».
            </div>
          ) : (
            <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {matches.map(({ sectionLabel, item }) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPage(item.id, item.defaultSubTab);
                        setQuery('');
                        setOpen(false);
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Icon className="w-4 h-4 text-[#2563EB] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">{item.label}</p>
                        <p className="text-[11px] text-slate-400 truncate">{sectionLabel}</p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

interface HarmonizedStatCardProps {
  label: string;
  value: string | number;
  detail?: string;
  icon: LucideIcon;
  tone?: 'default' | 'accent' | 'positive' | 'warning' | 'danger';
  onClick?: () => void;
}

export function HarmonizedStatCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = 'default',
  onClick,
}: HarmonizedStatCardProps) {
  const iconTone =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'warning'
      ? 'text-amber-600'
      : tone === 'danger'
      ? 'text-red-600'
      : tone === 'accent'
      ? 'text-[#2563EB]'
      : 'text-slate-500';

  const content = (
    <>
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>{label}</span>
        <Icon className={`w-4 h-4 shrink-0 ${iconTone}`} />
      </div>
      <p className="text-2xl font-display font-bold text-slate-900 font-mono tabular-nums">
        {value}
      </p>
      {detail && <p className="text-[11px] text-slate-500 truncate">{detail}</p>}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-left hover:border-[#2563EB]/40 transition-colors cursor-pointer w-full"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">{content}</div>
  );
}

export function ModuleSectionCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-display font-bold text-slate-900">{title}</h2>
          {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="p-6">{children}</div>
    </section>
  );
}

interface ModuleLockedPanelProps {
  moduleLabel: string;
  description?: string;
  unavailable?: boolean;
  unavailableReason?: string;
  planName?: string;
  requiredPlanLabel?: string;
  onOpenSupport?: () => void;
}

export function ModuleLockedPanel({
  moduleLabel,
  description,
  unavailable = false,
  unavailableReason,
  planName,
  requiredPlanLabel,
  onOpenSupport,
}: ModuleLockedPanelProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-8 max-w-2xl mx-auto text-center space-y-4">
      <div
        className={`mx-auto w-11 h-11 rounded-xl flex items-center justify-center ${
          unavailable ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-[#2563EB]'
        }`}
      >
        {unavailable ? <Sparkles className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          {unavailable ? 'Module en préparation' : 'Module non inclus dans votre formule'}
        </p>
        <h2 className="text-lg font-display font-bold text-slate-900">{moduleLabel}</h2>
        {description && <p className="text-xs text-slate-600 max-w-lg mx-auto">{description}</p>}
      </div>

      {unavailable ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950 max-w-lg mx-auto">
          {unavailableReason ||
            'Ce module est planifié sur votre type d’établissement mais n’est pas encore développé ni activable.'}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-700 max-w-lg mx-auto space-y-1">
          <p>
            Votre abonnement actif ({planName || 'Formule actuelle'}) n’inclut pas l’accès à ce
            module.
          </p>
          {requiredPlanLabel && (
            <p className="text-[11px] text-slate-500">
              Disponible à partir de la formule <strong className="text-slate-800">{requiredPlanLabel}</strong> ou sur activation par le Super Admin.
            </p>
          )}
        </div>
      )}

      {!unavailable && onOpenSupport && (
        <div className="pt-1">
          <button
            type="button"
            onClick={onOpenSupport}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <span>Demander l’évolution de formule</span>
          </button>
        </div>
      )}
    </section>
  );
}

export * from './SchoolDesignSystem';


