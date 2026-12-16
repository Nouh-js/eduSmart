import { useEffect, useState, type ReactNode } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LifeBuoy,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  findSectionAndItem,
  SCHOOL_NAV_SECTIONS,
} from '../../config/schoolNavigation';
import type { SchoolContextResponse, SchoolRole } from '../../types/saas';
import type {
  AcademicYearItem,
  UnifiedPageId,
  UnifiedSectionId,
} from '../../types/schoolApp';
import { getPlanLabel, SUPPORT_TIER_LABELS } from '../backoffice/BackofficeHelpers';
import { GlobalModuleSearch, SchoolBreadcrumbs } from './ui/SchoolUiPrimitives';

const ROLE_LABELS: Record<SchoolRole, string> = {
  direction: 'Direction',
  administration: 'Administration',
  enseignant: 'Enseignant',
  parent: 'Parent (À venir)',
  eleve: 'Élève (À venir)',
};

const PAGE_REQUIRED_FEATURE: Partial<Record<UnifiedPageId, string>> = {
  enrollments: 'enrollments_management',
  teachers: 'teachers_management',
  ped_overview: 'pedagogical_management',
  ped_subjects: 'pedagogical_management',
  ped_assessments: 'pedagogical_management',
  ped_grades_averages: 'pedagogical_management',
  ped_reports_results: 'pedagogical_management',
  ped_timetable: 'pedagogical_management',
  ped_homework: 'pedagogical_management',
  finance_overview: 'payments_management',
  finance_fees: 'payments_management',
  finance_charges: 'payments_management',
  finance_payments: 'payments_management',
  finance_unpaid: 'payments_management',
  comm_notifications: 'communication_module',
  comm_announcements: 'communication_module',
  comm_messages: 'communication_module',
  comm_parents: 'communication_module',
  analytics_school: 'advanced_reports',
  analytics_finance: 'advanced_reports',
  analytics_pedagogy: 'pedagogical_management',
  admin_documents: 'documents_management',
  admin_onboarding: 'onboarding_imports',
  admin_import: 'onboarding_imports',
  admin_support: 'support_center',
};

interface SchoolShellProps {
  context: SchoolContextResponse;
  activePage: UnifiedPageId;
  onSelectPage: (pageId: UnifiedPageId, subTab?: string) => void;
  contextDetail?: string | null;
  canGoBack?: boolean;
  backLabel?: string;
  onGoBack?: () => void;
  academicYears: AcademicYearItem[];
  selectedYearId: string;
  onSelectYearId: (id: string) => void;
  logoUrl?: string;
  onLogout: () => void;
  children: ReactNode;
}

export function SchoolShell({
  context,
  activePage,
  onSelectPage,
  contextDetail,
  canGoBack,
  backLabel,
  onGoBack,
  academicYears,
  selectedYearId,
  onSelectYearId,
  logoUrl,
  onLogout,
  children,
}: SchoolShellProps) {
  const role = (context.user.schoolRole || 'direction') as SchoolRole;
  const { section: currentSection, item: currentItem } = findSectionAndItem(activePage);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [compactMode, setCompactMode] = useState(false);
  const [expandedSectionId, setExpandedSectionId] = useState<UnifiedSectionId | null>(
    currentSection.directPageId ? null : currentSection.id
  );

  useEffect(() => {
    if (currentSection.directPageId) {
      setExpandedSectionId(null);
    } else {
      setExpandedSectionId(currentSection.id);
    }
  }, [currentSection.id, currentSection.directPageId]);

  const allowedSet = new Set(context.allowedFeatures || []);
  const hasFeatureForPage = (pageId: UnifiedPageId) => {
    const req = PAGE_REQUIRED_FEATURE[pageId];
    if (!req) return true;
    if (!context.allowedFeatures || context.allowedFeatures.length === 0) return true;
    return allowedSet.has(req);
  };

  const visibleSections = SCHOOL_NAV_SECTIONS.filter((sec) => sec.roles.includes(role))
    .map((sec) => ({
      ...sec,
      items: sec.items.filter((it) => it.roles.includes(role) && hasFeatureForPage(it.id)),
    }))
    .filter((sec) => sec.items.length > 0);

  const handleSelectPage = (pageId: UnifiedPageId, defaultSubTab?: string) => {
    onSelectPage(pageId, defaultSubTab);
    setMobileMenuOpen(false);
  };

  const handleSectionClick = (sec: (typeof visibleSections)[number]) => {
    if (sec.directPageId) {
      setExpandedSectionId(null);
      handleSelectPage(sec.directPageId);
      return;
    }

    if (compactMode) {
      // En mode compact icône seule : ouvrir directement la première page du domaine
      // et déplier l'accordéon correspondant
      const firstItem = sec.items[0];
      if (firstItem) {
        setExpandedSectionId(sec.id);
        handleSelectPage(firstItem.id, firstItem.defaultSubTab);
      }
      return;
    }

    setExpandedSectionId((prev) => (prev === sec.id ? null : sec.id));
  };

  const renderSidebar = (isMobileDrawer: boolean) => {
    const isCollapsed = compactMode && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col bg-[#0F172A] text-slate-200 select-none">
        {/* En-tête Établissement */}
        <div
          className={`h-16 flex items-center justify-between border-b border-slate-800/80 shrink-0 ${
            isCollapsed ? 'px-3 justify-center' : 'px-4'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={context.school.name}
                className="w-8 h-8 rounded-lg object-cover bg-white shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
            )}
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-display font-bold text-white truncate">
                  {context.school.name}
                </p>
                <p className="text-[11px] font-mono text-slate-400 truncate">
                  {context.subscription.planName || getPlanLabel(context.subscription.planCode)} ·{' '}
                  {ROLE_LABELS[role]}
                </p>
                <p className="text-[10px] text-slate-400 truncate">
                  {context.school.institutionTypeLabel || 'Établissement'} ·{' '}
                  {context.school.organizationStructureLabel || 'Établissement unique'}
                </p>
              </div>
            )}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-1.5 text-slate-400 hover:text-white rounded-md cursor-pointer"
              aria-label="Fermer le menu"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={() => setCompactMode(true)}
                title="Réduire la barre latérale"
                aria-label="Réduire la barre latérale"
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {isCollapsed && (
          <div className="px-2 pt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setCompactMode(false)}
              title="Déplier la barre latérale"
              aria-label="Déplier la barre latérale"
              className="w-full flex items-center justify-center py-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 7 Rubriques Accordéon Minimalistes (1 seule barre de scroll) */}
        <nav
          className={`flex-1 overflow-y-auto py-4 space-y-1 ${isCollapsed ? 'px-2' : 'px-3'}`}
          aria-label="Navigation établissement"
        >
          {visibleSections.map((sec) => {
            const Icon = sec.icon;
            const isSectionActive = currentSection.id === sec.id;
            const isExpanded = !isCollapsed && expandedSectionId === sec.id && !sec.directPageId;

            if (sec.directPageId) {
              return (
                <button
                  key={sec.id}
                  type="button"
                  title={isCollapsed ? sec.label : undefined}
                  onClick={() => handleSectionClick(sec)}
                  className={`w-full flex items-center ${
                    isCollapsed ? 'justify-center px-2' : 'gap-3 px-3'
                  } py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isSectionActive
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span className="truncate">{sec.label}</span>}
                </button>
              );
            }

            return (
              <div key={sec.id} className="space-y-1">
                <button
                  type="button"
                  title={isCollapsed ? sec.label : undefined}
                  aria-expanded={isExpanded}
                  onClick={() => handleSectionClick(sec)}
                  className={`w-full flex items-center ${
                    isCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3'
                  } py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isSectionActive
                      ? isCollapsed
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-slate-800/90 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isSectionActive && !isCollapsed ? 'text-[#60A5FA]' : ''
                      }`}
                    />
                    {!isCollapsed && <span className="truncate">{sec.label}</span>}
                  </span>
                  {!isCollapsed &&
                    (isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ))}
                </button>

                {isExpanded && (
                  <div className="pl-3 ml-3 border-l border-slate-800 space-y-0.5 py-0.5">
                    {sec.items.map((sub) => {
                      const SubIcon = sub.icon;
                      const active = activePage === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => handleSelectPage(sub.id, sub.defaultSubTab)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#2563EB] text-white font-semibold'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                          }`}
                        >
                          <SubIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Pied de barre latérale */}
        <div className={`border-t border-slate-800/80 space-y-2.5 text-xs shrink-0 ${isCollapsed ? 'p-2' : 'p-4'}`}>
          {!isCollapsed && (
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Espace isolé actif</span>
                </div>
                {context.subscription.status === 'essai_gratuit' && (
                  <button
                    type="button"
                    onClick={() => handleSelectPage('admin_school', 'subscription')}
                    className="px-1.5 py-0.5 rounded bg-blue-500/20 text-[10px] font-mono text-blue-200 hover:bg-blue-500/30 cursor-pointer"
                  >
                    Essai · {context.subscription.trialDaysRemaining ?? 0}j
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-300 truncate">{context.user.fullName}</p>
              <p className="text-[10px] font-mono text-slate-500 truncate">
                {context.school.tenantId} · Support{' '}
                {SUPPORT_TIER_LABELS[context.subscription.supportTier] || 'Standard'}
              </p>
              {context.subscription.aiMonthlyQuota > 0 && (
                <p className="text-[10px] font-mono text-blue-300/90 tabular-nums truncate">
                  Quota IA : {context.subscription.aiUsedThisMonth} /{' '}
                  {context.subscription.aiMonthlyQuota} req. / mois
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            title={isCollapsed ? 'Déconnexion' : undefined}
            onClick={onLogout}
            className={`w-full flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-800/70 hover:bg-slate-800 transition-colors cursor-pointer ${
              isCollapsed ? 'px-2' : 'px-3'
            }`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!isCollapsed && <span>Déconnexion</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Sidebar Desktop / Tablette */}
      <aside
        className={`hidden md:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 print:hidden ${
          compactMode ? 'w-[72px]' : 'w-[256px]'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-[270px] max-w-[85vw] h-full z-10">{renderSidebar(true)}</div>
        </div>
      )}

      {/* Colonne principale */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Ouvrir la navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            <SchoolBreadcrumbs
              sectionLabel={currentSection.label}
              pageLabel={currentItem.label}
              contextDetail={contextDetail}
              canGoBack={canGoBack}
              backLabel={backLabel}
              onGoBack={onGoBack}
              onSectionClick={
                currentSection.items[0] && !currentSection.directPageId
                  ? () =>
                      handleSelectPage(
                        currentSection.items[0].id,
                        currentSection.items[0].defaultSubTab
                      )
                  : undefined
              }
            />
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <GlobalModuleSearch
              role={role}
              onSelectPage={(pageId, subTab) => handleSelectPage(pageId, subTab)}
            />

            {(role === 'direction' || role === 'administration') && (
              <button
                type="button"
                onClick={() => handleSelectPage('admin_support', 'tickets')}
                title="Aide & Support"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  activePage === 'admin_support'
                    ? 'bg-blue-50 text-[#2563EB] border-blue-200'
                    : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <LifeBuoy className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Aide</span>
              </button>
            )}

            {academicYears.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <span className="hidden xl:inline font-medium">Année :</span>
                <select
                  value={selectedYearId}
                  onChange={(e) => onSelectYearId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                >
                  {academicYears.map((ay) => (
                    <option key={ay.id} value={ay.id}>
                      {ay.name}
                      {ay.status === 'active'
                        ? ' (Active)'
                        : ay.status === 'archived'
                        ? ' (Clôturée)'
                        : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">{children}</main>
      </div>
    </div>
  );
}
