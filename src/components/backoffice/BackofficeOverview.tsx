import { ArrowRight, Bell, Building2, Calendar, CreditCard, Database, Users } from 'lucide-react';
import type { SuperAdminWorkspaceData } from '../../types/saas';
import {
  formatCurrencyMad,
  formatDateShort,
  getPlanLabel,
  getSubRequestStatusProps,
  StatusIndicator,
} from './BackofficeHelpers';

export type BackofficeTab =
  | 'overview'
  | 'prospects'
  | 'demos'
  | 'subscriptions_requests'
  | 'accounts'
  | 'contracts'
  | 'invoices'
  | 'plans'
  | 'support'
  | 'audit'
  | 'notifications';

interface BackofficeOverviewProps {
  data: SuperAdminWorkspaceData;
  seeding: boolean;
  onSeedSampleData: () => void;
  onNavigateTab: (tab: BackofficeTab) => void;
}

export function BackofficeOverview({
  data,
  seeding,
  onSeedSampleData,
  onNavigateTab,
}: BackofficeOverviewProps) {
  const activeAccountsCount = data.schools.filter((a) => a.status === 'actif').length;
  const activeMrrMad = data.subscriptions
    .filter((s) => s.status === 'actif' || s.status === 'essai_gratuit')
    .reduce((sum, s) => sum + s.price_eur, 0);
  const pendingSubReqs = data.subscriptionRequests.filter(
    (r) => r.status !== 'confirmee' && r.status !== 'refusee'
  ).length;
  const pendingDemos = data.demoRequests.filter(
    (d) => d.status === 'nouveau' || d.status === 'en_cours'
  ).length;
  const pendingInvoicesAmount = data.payments
    .filter(
      (inv) => inv.status === 'en_attente' || inv.status === 'en_retard' || inv.status === 'confirme'
    )
    .reduce((sum, inv) => sum + inv.amount_incl_tax_eur, 0);
  const unreadNotifs = data.notifications.filter((n) => !n.read).length;

  const isCompletelyEmpty =
    data.prospects.length === 0 &&
    data.demoRequests.length === 0 &&
    data.subscriptionRequests.length === 0 &&
    data.schools.length === 0;

  return (
    <div className="space-y-8">
      {isCompletelyEmpty && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-display font-semibold text-slate-900">
              Votre plateforme est prête mais ne contient aucun dossier
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Soumettez une demande depuis la landing page ou chargez un jeu d’essai initial pour
              tester le workflow complet (démo, souscription, conversion client et activation école).
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedSampleData}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{seeding ? 'Chargement...' : 'Charger un jeu d’essai'}</span>
          </button>
        </div>
      )}

      {/* Grille KPI 6 indicateurs */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <KpiCard
          icon={Users}
          label="Prospects enregistrés"
          value={String(data.prospects.length)}
          subtext={`${pendingDemos} demandes de démo en cours`}
          onClick={() => onNavigateTab('prospects')}
        />
        <KpiCard
          icon={Calendar}
          label="Souscriptions à traiter"
          value={String(pendingSubReqs)}
          subtext="En attente de validation / paiement"
          onClick={() => onNavigateTab('subscriptions_requests')}
        />
        <KpiCard
          icon={Building2}
          label="Établissements actifs"
          value={String(activeAccountsCount)}
          subtext={`${data.schools.length} espaces multi-tenant`}
          onClick={() => onNavigateTab('accounts')}
        />
        <KpiCard
          icon={CreditCard}
          label="MRR actif (MAD HT)"
          value={formatCurrencyMad(activeMrrMad)}
          subtext={`${data.subscriptions.filter((s) => s.status === 'actif').length} abonnements actifs`}
          onClick={() => onNavigateTab('contracts')}
        />
        <KpiCard
          icon={CreditCard}
          label="Encours paiements (MAD TTC)"
          value={formatCurrencyMad(pendingInvoicesAmount)}
          subtext={`${data.payments.length} factures au total`}
          onClick={() => onNavigateTab('invoices')}
        />
        <KpiCard
          icon={Bell}
          label="Notifications non lues"
          value={String(unreadNotifs)}
          subtext={`${data.emailLogs.length} emails journalisés`}
          onClick={() => onNavigateTab('notifications')}
        />
      </div>

      {/* Deux colonnes : Demandes d'abonnement récentes + Journal d'audit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Demandes d’abonnement récentes
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('subscriptions_requests')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              <span>Tout gérer</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {data.subscriptionRequests.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucune demande d’abonnement enregistrée pour le moment.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.subscriptionRequests.slice(0, 5).map((req) => {
                const st = getSubRequestStatusProps(req.status);
                return (
                  <div
                    key={req.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {req.institution_name}
                      </p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {req.reference_code} · {getPlanLabel(req.plan_code, data.catalogPlans)} ({req.billing_cadence})
                      </p>
                    </div>
                    <StatusIndicator variant={st.variant} label={st.label} />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-slate-900">
              Journal d’activité récent
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('audit')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              Audit & Emails →
            </button>
          </div>

          {data.activityLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Les actions commerciales, conversions et activations apparaîtront ici.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
              {data.activityLogs.slice(0, 8).map((act) => (
                <div key={act.id} className="px-5 py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="font-medium text-slate-700 truncate">
                      {act.institution_name}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatDateShort(act.created_at)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-snug">{act.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  subtext,
  onClick,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  subtext: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left rounded-xl border border-slate-200 bg-white p-5 space-y-2 hover:border-slate-300 transition-colors cursor-pointer"
    >
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
        <span>{label}</span>
        <Icon className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
      </div>
      <p className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900">
        {value}
      </p>
      <p className="text-xs text-slate-500 truncate">{subtext}</p>
    </button>
  );
}
