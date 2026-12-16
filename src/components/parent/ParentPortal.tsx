import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  findParentSectionAndItem,
  PARENT_NAV_SECTIONS,
} from '../../config/parentNavigation';
import { schoolAuthApi, schoolPortalApi } from '../../services/apiClient';
import { parentPortalApi } from '../../services/portalApi';
import type { SchoolContextResponse, SchoolRole } from '../../types/saas';
import type {
  ParentAcademicYearOption,
  ParentChildSummary,
  ParentDashboardResponse,
  ParentPortalPageId,
  ParentPortalSectionId,
  ParentTermOption,
  PortalSchoolMeta,
} from '../../types/portal';
import { formatDateShort } from '../backoffice/BackofficeHelpers';
import { ParentDashboardView } from './ParentDashboardView';
import { ParentChildrenView } from './ParentChildrenView';
import { ParentGradesViews } from './ParentGradesViews';
import { ParentAttendanceView } from './ParentAttendanceView';
import { ParentHomeworkAndTimetableViews } from './ParentHomeworkAndTimetableViews';
import { ParentFinanceView } from './ParentFinanceView';
import { ParentDocumentsView } from './ParentDocumentsView';
import { ParentCommunicationView, type ParentCommTab } from './ParentCommunicationView';
import { ParentProfileView } from './ParentProfileView';
import { HelpCenterPanel } from '../shared/HelpCenterPanel';

interface ParentPortalProps {
  initialContext: SchoolContextResponse | null;
  onRequireLogin: () => void;
  onRedirectToRolePortal: (ctx: SchoolContextResponse) => void;
  onBackToLanding: () => void;
}

const COMM_TAB_BY_PAGE: Partial<Record<ParentPortalPageId, ParentCommTab>> = {
  parent_announcements: 'announcements',
  parent_messages: 'messages',
  parent_notifications: 'notifications',
};

const COMM_PAGE_BY_TAB: Record<ParentCommTab, ParentPortalPageId> = {
  announcements: 'parent_announcements',
  messages: 'parent_messages',
  notifications: 'parent_notifications',
};

export function ParentPortal({
  initialContext,
  onRequireLogin,
  onRedirectToRolePortal,
  onBackToLanding,
}: ParentPortalProps) {
  const [context, setContext] = useState<SchoolContextResponse | null>(initialContext);
  const [loading, setLoading] = useState(!initialContext);

  const [activePage, setActivePage] = useState<ParentPortalPageId>('parent_dashboard');
  const [expandedSectionId, setExpandedSectionId] = useState<ParentPortalSectionId | null>(null);
  const [compactMode, setCompactMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const [schoolMeta, setSchoolMeta] = useState<PortalSchoolMeta>({
    name: initialContext?.school.name || 'Établissement',
    address: '',
    city: initialContext?.school.city || '',
    phone: '',
    contactEmail: '',
    website: '',
    currency: 'MAD',
  });
  const [childrenList, setChildrenList] = useState<ParentChildSummary[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [academicYears, setAcademicYears] = useState<ParentAcademicYearOption[]>([]);
  const [terms, setTerms] = useState<ParentTermOption[]>([]);
  const [selectedYearId, setSelectedYearId] = useState('');

  const [dashboardData, setDashboardData] = useState<ParentDashboardResponse | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifs, setUnreadNotifs] = useState(0);

  const loadChildDashboard = useCallback(async (studentId: string) => {
    if (!studentId) {
      setDashboardData(null);
      return;
    }
    setDashLoading(true);
    try {
      const dash = await parentPortalApi.getDashboard(studentId);
      setDashboardData(dash);
      setUnreadMessages(dash.kpis.unreadMessagesCount);
      setUnreadNotifs(dash.kpis.unreadNotificationsCount);
    } finally {
      setDashLoading(false);
    }
  }, []);

  const refreshContext = useCallback(async () => {
    setLoading(true);
    try {
      const next = await schoolPortalApi.getMe();
      const role = (next.user.schoolRole || 'direction') as SchoolRole;
      if (role !== 'parent') {
        onRedirectToRolePortal(next);
        return;
      }
      setContext(next);
      if (next.accessAllowed) {
        const res = await parentPortalApi.getChildren();
        setSchoolMeta(res.school);
        setChildrenList(res.children);
        setAcademicYears(res.academicYears);
        setTerms(res.terms);

        const defaultYear =
          res.academicYears.find((y) => y.status === 'active')?.id ||
          res.academicYears[0]?.id ||
          '';
        setSelectedYearId((prev) => prev || defaultYear);

        const firstChildId = res.children[0]?.student_id || '';
        setSelectedStudentId((prev) =>
          prev && res.children.some((c) => c.student_id === prev) ? prev : firstChildId
        );
        if (firstChildId) {
          await loadChildDashboard(firstChildId);
        }
      }
    } catch {
      onRequireLogin();
    } finally {
      setLoading(false);
    }
  }, [loadChildDashboard, onRedirectToRolePortal, onRequireLogin]);

  useEffect(() => {
    void refreshContext();
  }, [refreshContext]);

  const { section: currentSection, item: currentItem } = findParentSectionAndItem(activePage);

  useEffect(() => {
    if (currentSection.directPageId) {
      setExpandedSectionId(null);
    } else {
      setExpandedSectionId(currentSection.id);
    }
  }, [currentSection.id, currentSection.directPageId]);

  const handleSelectChild = (studentId: string) => {
    setSelectedStudentId(studentId);
    void loadChildDashboard(studentId);
  };

  const handleSelectPage = (pageId: ParentPortalPageId) => {
    setActivePage(pageId);
    setMobileMenuOpen(false);
  };

  const handleLogout = async () => {
    await schoolAuthApi.logoutSchool();
    onRequireLogin();
  };

  if (loading || !context) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 text-xs text-slate-600">
        Chargement de votre Portail Parents...
      </div>
    );
  }

  if (!context.accessAllowed) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="rounded-2xl border border-red-200 bg-white p-8 max-w-lg w-full text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-display font-bold text-slate-900">
            Accès établissement restreint
          </h1>
          <p className="text-sm text-slate-600 whitespace-pre-line">
            {context.restrictionReason ||
              'L’accès à votre établissement est actuellement suspendu. Veuillez contacter la direction de votre école.'}
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl cursor-pointer"
            >
              Déconnexion
            </button>
            <button
              type="button"
              onClick={onBackToLanding}
              className="px-4 py-2 text-xs font-medium text-white bg-[#2563EB] rounded-xl cursor-pointer"
            >
              Accueil EduSmart AI
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeChild = childrenList.find((c) => c.student_id === selectedStudentId) || null;
  const isChildScopedPage = [
    'parent_dashboard',
    'parent_grades',
    'parent_averages',
    'parent_report_cards',
    'parent_attendance',
    'parent_homework_planning',
    'parent_finance',
    'parent_documents',
  ].includes(activePage);

  const renderSidebar = (isMobileDrawer: boolean) => {
    const isCollapsed = compactMode && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col bg-[#0B1120] text-slate-200 select-none">
        <div
          className={`h-16 flex items-center justify-between border-b border-slate-800/80 shrink-0 ${
            isCollapsed ? 'px-3 justify-center' : 'px-4'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-display font-bold text-white truncate">
                  {schoolMeta.name}
                </p>
                <p className="text-[11px] font-mono text-slate-400 truncate">Portail Parents</p>
              </div>
            )}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-1.5 text-slate-400 hover:text-white rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={() => setCompactMode(true)}
                title="Réduire"
                className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md cursor-pointer"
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
              title="Déplier"
              className="w-full flex items-center justify-center py-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <nav className={`flex-1 overflow-y-auto py-4 space-y-1 ${isCollapsed ? 'px-2' : 'px-3'}`}>
          {PARENT_NAV_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const isSectionActive = currentSection.id === sec.id;
            const isExpanded = !isCollapsed && expandedSectionId === sec.id && !sec.directPageId;

            if (sec.directPageId) {
              return (
                <button
                  key={sec.id}
                  type="button"
                  title={isCollapsed ? sec.label : undefined}
                  onClick={() => handleSelectPage(sec.directPageId!)}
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
                  onClick={() => {
                    if (compactMode && !isMobileDrawer) {
                      handleSelectPage(sec.items[0].id);
                      return;
                    }
                    setExpandedSectionId((prev) => (prev === sec.id ? null : sec.id));
                  }}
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
                      const badgeCount =
                        sub.id === 'parent_messages'
                          ? unreadMessages
                          : sub.id === 'parent_notifications'
                          ? unreadNotifs
                          : 0;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => handleSelectPage(sub.id)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#2563EB] text-white font-semibold'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <SubIcon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{sub.label}</span>
                          </span>
                          {badgeCount > 0 && (
                            <span className="font-mono text-[10px] font-bold text-blue-300 tabular-nums">
                              {badgeCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className={`border-t border-slate-800/80 space-y-2.5 text-xs shrink-0 ${isCollapsed ? 'p-2' : 'p-4'}`}>
          {!isCollapsed && (
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Espace famille isolé</span>
              </div>
              <p className="text-[11px] text-slate-300 truncate">{context.user.fullName}</p>
              <p className="text-[10px] font-mono text-slate-500 truncate">{context.user.email}</p>
            </div>
          )}

          <button
            type="button"
            title={isCollapsed ? 'Déconnexion' : undefined}
            onClick={() => void handleLogout()}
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
      <aside
        className={`hidden md:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 print:hidden ${
          compactMode ? 'w-[72px]' : 'w-[256px]'
        }`}
      >
        {renderSidebar(false)}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-[270px] max-w-[85vw] h-full z-10">{renderSidebar(true)}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span>{currentSection.label}</span>
                {currentItem.label !== currentSection.label && (
                  <>
                    <span>/</span>
                    <span className="text-slate-700 font-medium">{currentItem.label}</span>
                  </>
                )}
              </div>
              <h1 className="text-sm sm:text-base font-display font-bold text-slate-900 truncate">
                {currentItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Sélecteur persistant "Choisir un enfant" */}
            {childrenList.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <span className="hidden lg:inline font-medium">Choisir un enfant :</span>
                <select
                  aria-label="Choisir un enfant"
                  value={selectedStudentId}
                  onChange={(e) => handleSelectChild(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-blue-50 border border-blue-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                >
                  {childrenList.map((c) => (
                    <option key={c.student_id} value={c.student_id}>
                      {c.first_name} {c.last_name}
                      {c.current_enrollment ? ` (${c.current_enrollment.class_name})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {academicYears.length > 0 && (
              <select
                aria-label="Année scolaire"
                value={selectedYearId}
                onChange={(e) => setSelectedYearId(e.target.value)}
                className="hidden sm:block px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg"
              >
                {academicYears.map((ay) => (
                  <option key={ay.id} value={ay.id}>
                    {ay.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-[#2563EB] border border-slate-200 rounded-lg cursor-pointer"
              title="Centre d’aide"
            >
              <HelpCircle className="w-4 h-4" />
              <span className="hidden md:inline">Aide</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectPage('parent_messages')}
              className="p-2 text-slate-600 hover:text-[#2563EB] border border-slate-200 rounded-lg cursor-pointer inline-flex items-center"
              title="Messages"
            >
              <MessageSquare className="w-4 h-4" />
              {unreadMessages > 0 && (
                <span className="ml-1 font-mono text-[10px] font-bold text-[#2563EB]">
                  {unreadMessages}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSelectPage('parent_notifications')}
              className="p-2 text-slate-600 hover:text-[#2563EB] border border-slate-200 rounded-lg cursor-pointer inline-flex items-center"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="ml-1 font-mono text-[10px] font-bold text-[#2563EB]">
                  {unreadNotifs}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {context.inGracePeriod && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-center gap-3 text-xs text-amber-950">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
              <p>
                Abonnement établissement en cours de renouvellement (échéance{' '}
                {formatDateShort(context.subscription.expirationDate)}).
              </p>
            </div>
          )}

          {isChildScopedPage && !selectedStudentId ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Aucun élève n’est rattaché à votre compte parent. Contactez la direction de
              l’établissement.
            </div>
          ) : (
            <>
              {activePage === 'parent_dashboard' && (
                <ParentDashboardView
                  data={dashboardData}
                  loading={dashLoading}
                  onNavigate={handleSelectPage}
                />
              )}

              {activePage === 'parent_children' && (
                <ParentChildrenView
                  childrenList={childrenList}
                  selectedStudentId={selectedStudentId}
                  onSelectChild={handleSelectChild}
                  onNavigateForChild={(studentId, pageId) => {
                    handleSelectChild(studentId);
                    handleSelectPage(pageId);
                  }}
                />
              )}

              {activePage === 'parent_grades' && (
                <ParentGradesViews
                  mode="grades"
                  studentId={selectedStudentId}
                  selectedYearId={selectedYearId}
                  terms={terms}
                />
              )}

              {activePage === 'parent_averages' && (
                <ParentGradesViews
                  mode="averages"
                  studentId={selectedStudentId}
                  selectedYearId={selectedYearId}
                  terms={terms}
                />
              )}

              {activePage === 'parent_report_cards' && (
                <ParentGradesViews
                  mode="report_cards"
                  studentId={selectedStudentId}
                  selectedYearId={selectedYearId}
                  terms={terms}
                />
              )}

              {activePage === 'parent_attendance' && (
                <ParentAttendanceView
                  studentId={selectedStudentId}
                  selectedYearId={selectedYearId}
                  canSubmitJustifications={
                    activeChild?.permissions.can_submit_justifications ?? true
                  }
                />
              )}

              {activePage === 'parent_homework_planning' && (
                <ParentHomeworkAndTimetableViews
                  studentId={selectedStudentId}
                  selectedYearId={selectedYearId}
                />
              )}

              {activePage === 'parent_finance' && (
                <ParentFinanceView
                  studentId={selectedStudentId}
                  selectedYearId={selectedYearId}
                />
              )}

              {activePage === 'parent_documents' && (
                <ParentDocumentsView
                  studentId={selectedStudentId}
                  selectedYearId={selectedYearId}
                  onNavigate={handleSelectPage}
                />
              )}

              {(activePage === 'parent_announcements' ||
                activePage === 'parent_messages' ||
                activePage === 'parent_notifications') && (
                <ParentCommunicationView
                  activeTab={COMM_TAB_BY_PAGE[activePage] || 'announcements'}
                  onSelectTab={(tab) => handleSelectPage(COMM_PAGE_BY_TAB[tab])}
                  currentUserId={context.user.id}
                  onNavigatePage={handleSelectPage}
                  onBadgesChange={({ unreadMessages: m, unreadNotifications: n }) => {
                    setUnreadMessages(m);
                    setUnreadNotifs(n);
                  }}
                />
              )}

              {activePage === 'parent_profile' && (
                <ParentProfileView
                  parentName={context.user.fullName}
                  parentEmail={context.user.email}
                  school={schoolMeta}
                  childrenList={childrenList}
                />
              )}
            </>
          )}
        </main>
      </div>

      {helpOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-[#F8FAFC] rounded-2xl border border-slate-200 max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-base font-display font-bold text-slate-900">
                  Centre d’aide — Portail Parents
                </h2>
                <p className="text-xs text-slate-500">
                  Guides d’utilisation, foire aux questions et assistant EduSupport AI.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Fermer le centre d'aide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">
              <HelpCenterPanel
                audience="parent"
                onNavigateSchoolMessages={() => {
                  setHelpOpen(false);
                  handleSelectPage('parent_messages');
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
