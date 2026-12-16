import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Building2,
  Calendar,
  CreditCard,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Mail,
  Menu,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import { adminApi, getSuperAdminToken } from '../../services/apiClient';
import type { SuperAdminWorkspaceData } from '../../types/saas';
import { BackofficeOverview, type BackofficeTab } from './BackofficeOverview';
import { DemosView, ProspectsView, SubscriptionRequestsView } from './BackofficeCommercialViews';
import {
  ClientAccountsView,
  EmailsAuditView,
  InvoicesView,
  NotificationsView,
  PlansFeaturesView,
  SubscriptionsContractsView,
} from './BackofficeOperationsViews';
import { BackofficeSupportView } from './BackofficeSupportView';
import { SuperAdminLogin } from './SuperAdminLogin';

interface SuperAdminBackofficeProps {
  onBackToLanding: () => void;
  onNavigatePath?: (path: string) => void;
}

const SIDEBAR_ITEMS: {
  id: BackofficeTab;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Vue d’ensemble', icon: LayoutDashboard },
  { id: 'prospects', label: 'Prospects & Suivi', icon: Users },
  { id: 'demos', label: 'Demandes de démo', icon: Calendar },
  { id: 'subscriptions_requests', label: 'Demandes d’abonnement', icon: ShieldCheck },
  { id: 'accounts', label: 'Comptes clients', icon: Building2 },
  { id: 'contracts', label: 'Abonnements', icon: CreditCard },
  { id: 'invoices', label: 'Facturation', icon: Receipt },
  { id: 'plans', label: 'Formules & Modules', icon: Sliders },
  { id: 'support', label: 'Support client', icon: LifeBuoy },
  { id: 'audit', label: 'Emails & Audit', icon: Mail },
  { id: 'notifications', label: 'Notifications', icon: Bell },
];

const EMPTY_DATA: SuperAdminWorkspaceData = {
  prospects: [],
  demoRequests: [],
  subscriptionRequests: [],
  schools: [],
  subscriptions: [],
  payments: [],
  invitations: [],
  notifications: [],
  emailLogs: [],
  activityLogs: [],
  plans: [],
  catalogPlans: [],
  institutionTypes: [],
  organizationStructures: [],
  moduleCatalog: [],
  currency: 'MAD',
  featureCatalog: [],
  gracePeriodDays: 7,
};

export function SuperAdminBackoffice({
  onBackToLanding,
  onNavigatePath,
}: SuperAdminBackofficeProps) {
  const [authReady, setAuthReady] = useState(false);
  const [claimed, setClaimed] = useState(true);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [adminUser, setAdminUser] = useState<{
    id: string;
    email: string;
    fullName: string;
    roleCode: 'super_admin' | 'agent_support';
  } | null>(null);

  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<BackofficeTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [data, setData] = useState<SuperAdminWorkspaceData>(EMPTY_DATA);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(
    async (roleOverride?: 'super_admin' | 'agent_support') => {
      if (!getSuperAdminToken()) return;
      const role = roleOverride || adminUser?.roleCode;
      if (role === 'agent_support') {
        setActiveTab('support');
        return;
      }
      setLoadingData(true);
      setLoadError(null);
      try {
        const next = await adminApi.getWorkspace();
        setData(next);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingData(false);
      }
    },
    [adminUser?.roleCode]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const status = await adminApi.getAuthStatus();
        if (!mounted) return;
        setClaimed(status.claimed);
        setEnvConfigured(status.envConfigured);
        if (getSuperAdminToken()) {
          const me = await adminApi.getMe();
          if (!mounted) return;
          setAdminUser(me.user);
          if (me.user.roleCode === 'agent_support') {
            setActiveTab('support');
          } else {
            await loadWorkspaceData(me.user.roleCode);
          }
        }
      } catch {
        // Fallback clean login state
      } finally {
        if (mounted) setAuthReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadWorkspaceData]);

  const handleClaimAdmin = async (payload: {
    email: string;
    password: string;
    fullName: string;
  }) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await adminApi.claimAdmin(payload);
      setAdminUser(res.user);
      setClaimed(true);
      await loadWorkspaceData(res.user.roleCode);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleLoginAdmin = async (payload: { email: string; password: string }) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await adminApi.loginAdmin(payload);
      setAdminUser(res.user);
      if (res.user.roleCode === 'agent_support') {
        setActiveTab('support');
      } else {
        await loadWorkspaceData(res.user.roleCode);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Identifiants incorrects.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await adminApi.logoutAdmin();
    setAdminUser(null);
    setData(EMPTY_DATA);
    setLoadError(null);
  };

  const handleSeedSamples = async () => {
    setSeeding(true);
    try {
      await adminApi.seedSample();
      await loadWorkspaceData();
    } finally {
      setSeeding(false);
    }
  };

  const handleOpenActivationUrl = (url: string) => {
    try {
      const parsed = new URL(url, window.location.origin);
      const pathWithQuery = parsed.pathname + parsed.search;
      if (onNavigatePath) {
        onNavigatePath(pathWithQuery);
      } else {
        window.location.assign(pathWithQuery);
      }
    } catch {
      if (onNavigatePath) onNavigatePath(url);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-slate-300 flex items-center justify-center p-6">
        <p className="text-sm font-medium">Initialisation de l’espace Super Admin...</p>
      </div>
    );
  }

  if (!adminUser || !getSuperAdminToken()) {
    return (
      <SuperAdminLogin
        claimed={claimed}
        envConfigured={envConfigured}
        signingIn={signingIn}
        authError={authError}
        onClaimAdmin={handleClaimAdmin}
        onLoginAdmin={handleLoginAdmin}
        onBackToLanding={onBackToLanding}
      />
    );
  }

  const isAgentOnly = adminUser.roleCode === 'agent_support';
  const visibleSidebarItems = isAgentOnly
    ? SIDEBAR_ITEMS.filter((i) => i.id === 'support')
    : SIDEBAR_ITEMS;

  const unreadCount = data.notifications.filter((n) => !n.read).length;
  const activeTabItem =
    visibleSidebarItems.find((i) => i.id === activeTab) ?? visibleSidebarItems[0];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Barre latérale Desktop */}
      <aside className="hidden lg:flex w-[260px] shrink-0 flex-col justify-between bg-[#0B1120] text-slate-300 border-r border-slate-800">
        <div className="p-5 space-y-8">
          <div className="space-y-1">
            <span className="text-lg font-display font-bold tracking-tight text-white">
              EduSmart AI
            </span>
            <p className="text-[11px] text-slate-400">
              {isAgentOnly ? 'Espace Support Client' : 'Super Admin Backoffice'}
            </p>
          </div>

          <nav aria-label="Navigation Backoffice" className="space-y-1">
            {visibleSidebarItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-white/15 text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-5 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <p className="font-medium text-white truncate">{adminUser.fullName}</p>
            <p className="text-[11px] text-slate-400 truncate">{adminUser.email}</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBackToLanding}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Site</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Se déconnecter"
              className="inline-flex items-center justify-center p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Drawer mobile */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0B1120] text-slate-200 p-5 flex flex-col justify-between z-10 overflow-y-auto">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <span className="text-base font-display font-bold text-white">EduSmart AI</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="p-2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {visibleSidebarItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium rounded-lg cursor-pointer ${
                        activeTab === item.id
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'notifications' && unreadCount > 0 && (
                        <span className="font-mono text-[11px]">{unreadCount}</span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={onBackToLanding}
              className="mt-4 w-full py-2.5 text-xs font-medium text-white bg-slate-800 rounded-lg cursor-pointer"
            >
              Retour à la landing page
            </button>
          </aside>
        </div>
      )}

      {/* Viewport principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Ouvrir la navigation"
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="hidden sm:inline">EduSmart AI</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="hidden sm:inline">Super Admin</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {activeTabItem.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isAgentOnly && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('notifications')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{unreadCount}</span>
                </button>

                <button
                  type="button"
                  disabled={loadingData}
                  onClick={() => void loadWorkspaceData()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Actualiser</span>
                </button>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {loadError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              {loadError}
            </div>
          )}

          {activeTab === 'overview' && (
            <BackofficeOverview
              data={data}
              seeding={seeding}
              onSeedSampleData={handleSeedSamples}
              onNavigateTab={setActiveTab}
            />
          )}
          {activeTab === 'prospects' && (
            <ProspectsView
              prospects={data.prospects}
              catalogPlans={data.catalogPlans}
              institutionTypes={data.institutionTypes}
              organizationStructures={data.organizationStructures}
              onReload={loadWorkspaceData}
              onOpenActivationUrl={handleOpenActivationUrl}
            />
          )}
          {activeTab === 'demos' && (
            <DemosView
              demos={data.demoRequests}
              catalogPlans={data.catalogPlans}
              institutionTypes={data.institutionTypes}
              organizationStructures={data.organizationStructures}
              onReload={loadWorkspaceData}
              onOpenActivationUrl={handleOpenActivationUrl}
            />
          )}
          {activeTab === 'subscriptions_requests' && (
            <SubscriptionRequestsView
              requests={data.subscriptionRequests}
              catalogPlans={data.catalogPlans}
              institutionTypes={data.institutionTypes}
              organizationStructures={data.organizationStructures}
              onReload={loadWorkspaceData}
              onOpenActivationUrl={handleOpenActivationUrl}
            />
          )}
          {activeTab === 'accounts' && (
            <ClientAccountsView
              schools={data.schools}
              invitations={data.invitations}
              catalogPlans={data.catalogPlans}
              institutionTypes={data.institutionTypes}
              organizationStructures={data.organizationStructures}
              onReload={loadWorkspaceData}
              onOpenActivationUrl={handleOpenActivationUrl}
            />
          )}
          {activeTab === 'contracts' && (
            <SubscriptionsContractsView
              subscriptions={data.subscriptions}
              catalogPlans={data.catalogPlans}
              moduleCatalog={data.moduleCatalog}
              onReload={loadWorkspaceData}
            />
          )}
          {activeTab === 'invoices' && (
            <InvoicesView
              payments={data.payments}
              catalogPlans={data.catalogPlans}
              onReload={loadWorkspaceData}
            />
          )}
          {activeTab === 'plans' && !isAgentOnly && (
            <PlansFeaturesView
              plans={data.plans}
              catalogPlans={data.catalogPlans}
              institutionTypes={data.institutionTypes}
              moduleCatalog={data.moduleCatalog}
              featureCatalog={data.featureCatalog}
              gracePeriodDays={data.gracePeriodDays}
              onReload={loadWorkspaceData}
            />
          )}
          {activeTab === 'support' && (
            <BackofficeSupportView operatorRole={adminUser.roleCode} />
          )}
          {activeTab === 'audit' && !isAgentOnly && (
            <EmailsAuditView
              emailLogs={data.emailLogs}
              activityLogs={data.activityLogs}
              onReload={loadWorkspaceData}
              onOpenActivationUrl={handleOpenActivationUrl}
            />
          )}
          {activeTab === 'notifications' && (
            <NotificationsView
              notifications={data.notifications}
              onReload={loadWorkspaceData}
            />
          )}
        </main>
      </div>
    </div>
  );
}
