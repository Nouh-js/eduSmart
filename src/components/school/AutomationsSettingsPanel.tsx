import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { automationApi } from '../../services/automationApi';
import type { SchoolRole } from '../../types/saas';
import type {
  AutomationAiAssistResponse,
  AutomationCategory,
  AutomationChannel,
  AutomationExecutionItem,
  AutomationExecutionStatus,
  AutomationFrequency,
  AutomationRuleItem,
  AutomationWorkspaceStats,
} from '../../types/automation';
import { HarmonizedStatCard } from './ui/SchoolUiPrimitives';

interface AutomationsSettingsPanelProps {
  schoolRole: SchoolRole;
}

type PanelTab = 'rules' | 'history' | 'ai';

const CATEGORY_LABELS: Record<AutomationCategory, string> = {
  scolarite: 'Scolarité',
  pedagogie: 'Pédagogie',
  finance: 'Finances',
  documents: 'Documents',
  communication: 'Communication',
  support_saas: 'Support SaaS',
};

const CHANNEL_LABELS: Record<AutomationChannel, string> = {
  portail_parents: 'Portail Parents',
  email: 'Email',
  both: 'Portail + Email',
  interne: 'Interne (équipe)',
};

const FREQUENCY_LABELS: Record<AutomationFrequency, string> = {
  immediate: 'Immédiat',
  daily: 'Quotidien',
  weekly: 'Hebdomadaire',
  manual: 'Manuel',
};

const STATUS_META: Record<
  AutomationExecutionStatus,
  { label: string; badgeClass: string }
> = {
  en_attente: {
    label: 'En attente',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  en_cours: {
    label: 'En cours',
    badgeClass: 'bg-blue-50 text-[#2563EB] border-blue-200',
  },
  reussie: {
    label: 'Réussie',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  echouee: {
    label: 'Échouée',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
  },
  annulee: {
    label: 'Annulée',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Jamais';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function AutomationsSettingsPanel({ schoolRole }: AutomationsSettingsPanelProps) {
  const isDirection = schoolRole === 'direction';

  const [activeTab, setActiveTab] = useState<PanelTab>('rules');
  const [rules, setRules] = useState<AutomationRuleItem[]>([]);
  const [stats, setStats] = useState<AutomationWorkspaceStats>({
    totalRules: 0,
    activeRules: 0,
    pendingValidations: 0,
    succeededExecutions: 0,
    failedExecutions: 0,
    cancelledExecutions: 0,
  });
  const [executions, setExecutions] = useState<AutomationExecutionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [ruleFilter, setRuleFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedExecId, setExpandedExecId] = useState<string | null>(null);

  // Configuration modal/drawer state
  const [editingRule, setEditingRule] = useState<AutomationRuleItem | null>(null);
  const [draftEnabled, setDraftEnabled] = useState(true);
  const [draftChannel, setDraftChannel] = useState<AutomationChannel>('portail_parents');
  const [draftValidation, setDraftValidation] = useState(false);
  const [draftFrequency, setDraftFrequency] = useState<AutomationFrequency>('immediate');
  const [draftCooldown, setDraftCooldown] = useState(0);
  const [draftTemplate, setDraftTemplate] = useState('');
  const [draftConditions, setDraftConditions] = useState<Record<string, unknown>>({});

  // Advisory AI state
  const [aiMode, setAiMode] = useState<
    | 'summary'
    | 'diagnose_errors'
    | 'suggest_rules'
    | 'draft_message'
    | 'prepare_reminder'
    | 'explain_execution'
  >('summary');
  const [aiRuleKey, setAiRuleKey] = useState<string>('');
  const [aiExecutionId, setAiExecutionId] = useState<string>('');
  const [aiQuestion, setAiQuestion] = useState<string>('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<AutomationAiAssistResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadWorkspaceAndExecutions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ws, execRes] = await Promise.all([
        automationApi.getWorkspace(),
        automationApi.listExecutions({
          status: statusFilter,
          ruleKey: ruleFilter,
          q: searchQuery.trim() || undefined,
          limit: 80,
        }),
      ]);
      setRules(ws.rules);
      setStats(ws.stats);
      setExecutions(execRes.items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger les automatisations.'
      );
    } finally {
      setLoading(false);
    }
  }, [ruleFilter, searchQuery, statusFilter]);

  useEffect(() => {
    void loadWorkspaceAndExecutions();
  }, [loadWorkspaceAndExecutions]);

  const openRuleConfig = (rule: AutomationRuleItem, overrideTemplate?: string) => {
    setEditingRule(rule);
    setDraftEnabled(rule.enabled);
    setDraftChannel(rule.channel);
    setDraftValidation(rule.require_human_validation);
    setDraftFrequency(rule.frequency_mode);
    setDraftCooldown(rule.cooldown_minutes);
    setDraftTemplate(overrideTemplate ?? (rule.message_template || ''));
    const condMap: Record<string, unknown> = {};
    for (const c of rule.conditions) {
      condMap[c.condition_key] = c.value;
    }
    setDraftConditions(condMap);
  };

  const handleQuickToggle = async (rule: AutomationRuleItem) => {
    if (!isDirection) return;
    setBusyAction(`toggle:${rule.rule_key}`);
    setError(null);
    setNotice(null);
    try {
      await automationApi.updateRule(rule.rule_key, { enabled: !rule.enabled });
      setNotice(
        `Règle « ${rule.name} » ${!rule.enabled ? 'activée' : 'désactivée'}.`
      );
      await loadWorkspaceAndExecutions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveRuleConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingRule || !isDirection) return;
    setBusyAction('save_rule');
    setError(null);
    setNotice(null);
    try {
      await automationApi.updateRule(editingRule.rule_key, {
        enabled: draftEnabled,
        channel: draftChannel,
        requireHumanValidation: draftValidation,
        frequencyMode: draftFrequency,
        cooldownMinutes: Number(draftCooldown) || 0,
        messageTemplate: draftTemplate,
        conditions: draftConditions,
      });
      setNotice(`Configuration enregistrée pour « ${editingRule.name} ».`);
      setEditingRule(null);
      await loadWorkspaceAndExecutions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveExecution = async (execId: string) => {
    setBusyAction(`approve:${execId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await automationApi.approveExecution(execId);
      setNotice(res.summary || 'Exécution validée et traitée.');
      await loadWorkspaceAndExecutions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation impossible.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelExecution = async (execId: string) => {
    setBusyAction(`cancel:${execId}`);
    setError(null);
    setNotice(null);
    try {
      await automationApi.cancelExecution(execId, 'Annulée depuis le panneau Administration');
      setNotice('Exécution en attente annulée.');
      await loadWorkspaceAndExecutions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Annulation impossible.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetryExecution = async (execId: string) => {
    setBusyAction(`retry:${execId}`);
    setError(null);
    setNotice(null);
    try {
      const res = await automationApi.retryExecution(execId);
      setNotice(res.summary || `Reprise réussie (tentative #${res.attempts}).`);
      await loadWorkspaceAndExecutions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reprise échouée.');
      await loadWorkspaceAndExecutions();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunSchedules = async () => {
    setBusyAction('run_schedules');
    setError(null);
    setNotice(null);
    try {
      const res = await automationApi.runSchedulesNow();
      setNotice(
        `Balayage planifié exécuté sur ${res.rulesProcessed} règle(s) planifiée(s).`
      );
      await loadWorkspaceAndExecutions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec du balayage planifié.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAskAi = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await automationApi.assistAutomation({
        mode: aiMode,
        ruleKey: aiRuleKey || undefined,
        executionId: aiExecutionId || undefined,
        question: aiQuestion.trim() || undefined,
      });
      setAiResult(res);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Assistance IA temporairement indisponible.'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const filteredRules = useMemo(() => {
    if (categoryFilter === 'all') return rules;
    return rules.filter((r) => r.category === categoryFilter);
  }, [categoryFilter, rules]);

  return (
    <div className="space-y-6">
      {/* En-tête de pilotage */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#2563EB]" />
            <h2 className="text-sm font-display font-bold text-slate-900">
              Moteur d’automatisation centralisé (AutomationEngine)
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Orchestration événementielle et planifiée entre scolarité, pédagogie, finances,
            documents et communication — avec traçabilité complète et validation humaine.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleRunSchedules()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>
              {busyAction === 'run_schedules'
                ? 'Exécution...'
                : 'Exécuter les tâches planifiées'}
            </span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadWorkspaceAndExecutions()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {!isDirection && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-700 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
          <span>
            Mode consultation & validation opérationnelle : seule la Direction peut activer,
            désactiver ou reconfigurer les règles d’automatisation.
          </span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Indicateurs synthèse */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <HarmonizedStatCard
          label="Règles actives"
          value={`${stats.activeRules} / ${stats.totalRules}`}
          detail="Automatisations prêtes sur événements"
          icon={Zap}
          tone="accent"
          onClick={() => setActiveTab('rules')}
        />
        <HarmonizedStatCard
          label="En attente de validation"
          value={stats.pendingValidations}
          detail="Actions contrôlées avant envoi"
          icon={Clock}
          tone={stats.pendingValidations > 0 ? 'warning' : 'default'}
          onClick={() => {
            setStatusFilter('en_attente');
            setActiveTab('history');
          }}
        />
        <HarmonizedStatCard
          label="Exécutions réussies"
          value={stats.succeededExecutions}
          detail="Traitements tracés et idempotents"
          icon={CheckCircle2}
          tone="positive"
          onClick={() => {
            setStatusFilter('reussie');
            setActiveTab('history');
          }}
        />
        <HarmonizedStatCard
          label="Échecs à contrôler"
          value={stats.failedExecutions}
          detail={`${stats.cancelledExecutions} annulée(s)`}
          icon={AlertTriangle}
          tone={stats.failedExecutions > 0 ? 'warning' : 'default'}
          onClick={() => {
            setStatusFilter('echouee');
            setActiveTab('history');
          }}
        />
      </div>

      {/* Sous-onglets internes Automatisations */}
      <div className="flex flex-wrap items-center gap-6 border-b border-slate-200 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('rules')}
          className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'rules'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Règles configurables ({rules.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
            activeTab === 'history'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>Historique & Validations</span>
          {stats.pendingValidations > 0 && (
            <span className="font-mono font-bold text-amber-700">
              ({stats.pendingValidations} en attente)
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ai')}
          className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
            activeTab === 'ai'
              ? 'border-[#2563EB] text-[#2563EB]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <span>Assistant IA (conseil)</span>
        </button>
      </div>

      {/* 1. LISTE DES RÈGLES CONFIGURABLES */}
      {activeTab === 'rules' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Module :</span>
              {[
                { id: 'all', label: 'Tous' },
                { id: 'scolarite', label: 'Scolarité' },
                { id: 'pedagogie', label: 'Pédagogie' },
                { id: 'finance', label: 'Finances' },
                { id: 'documents', label: 'Documents' },
                { id: 'communication', label: 'Communication' },
                { id: 'support_saas', label: 'Support SaaS' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    categoryFilter === cat.id
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {loading && rules.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Chargement des règles d’automatisation...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredRules.map((rule) => {
                const trigger = rule.triggers[0];
                return (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-display font-bold text-slate-900">
                            {rule.name}
                          </h3>
                          <span className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-slate-200 bg-slate-50 text-slate-700">
                            {CATEGORY_LABELS[rule.category]}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-slate-200 bg-white text-slate-600">
                            {CHANNEL_LABELS[rule.channel]}
                          </span>
                          {rule.require_human_validation && (
                            <span className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-amber-200 bg-amber-50 text-amber-800">
                              Validation humaine requise
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600">{rule.description}</p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          disabled={!isDirection || busyAction === `toggle:${rule.rule_key}`}
                          onClick={() => void handleQuickToggle(rule)}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            !isDirection
                              ? 'opacity-60 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500'
                              : rule.enabled
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              rule.enabled ? 'bg-emerald-600' : 'bg-slate-400'
                            }`}
                          />
                          <span>{rule.enabled ? 'Active' : 'Inactive'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openRuleConfig(rule)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                          <span>Configurer</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-[11px]">
                      <div>
                        <span className="font-semibold text-slate-700">Déclencheur : </span>
                        <span className="text-slate-600">
                          {trigger
                            ? `${trigger.source_module} — ${trigger.description}`
                            : 'Événement métier'}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-700">Conditions : </span>
                        <span className="text-slate-600">
                          {rule.conditions.length === 0
                            ? 'Aucune condition additionnelle'
                            : rule.conditions
                                .map((c) => `${c.label}: ${String(c.value)}`)
                                .join(' · ')}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-700">Dernière exécution : </span>
                        <span className="font-mono text-slate-600">
                          {formatDateTime(rule.last_executed_at)}
                        </span>
                        {rule.last_status && (
                          <span className="ml-1.5 text-slate-500">({rule.last_status})</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. HISTORIQUE & VALIDATIONS */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <label className="relative md:col-span-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher par ID, déclencheur, résumé..."
                className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Tous les statuts</option>
              <option value="en_attente">En attente de validation</option>
              <option value="en_cours">En cours</option>
              <option value="reussie">Réussie</option>
              <option value="echouee">Échouée</option>
              <option value="annulee">Annulée</option>
            </select>
            <select
              value={ruleFilter}
              onChange={(e) => setRuleFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Toutes les automatisations</option>
              {rules.map((r) => (
                <option key={r.rule_key} value={r.rule_key}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-3 px-4">ID / Date</th>
                    <th className="py-3 px-4">Automatisation</th>
                    <th className="py-3 px-4">Déclencheur</th>
                    <th className="py-3 px-4">Résultat</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4">Erreurs & Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {executions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        Aucune exécution enregistrée pour ces filtres.
                      </td>
                    </tr>
                  ) : (
                    executions.map((exec) => {
                      const meta = STATUS_META[exec.status] || STATUS_META.en_cours;
                      const isExpanded = expandedExecId === exec.id;
                      return (
                        <FragmentRow
                          key={exec.id}
                          exec={exec}
                          meta={meta}
                          isExpanded={isExpanded}
                          busyAction={busyAction}
                          onToggleExpand={() =>
                            setExpandedExecId(isExpanded ? null : exec.id)
                          }
                          onApprove={() => void handleApproveExecution(exec.id)}
                          onCancel={() => void handleCancelExecution(exec.id)}
                          onRetry={() => void handleRetryExecution(exec.id)}
                          onDiagnoseWithAi={() => {
                            setAiMode('explain_execution');
                            setAiRuleKey(exec.rule_key);
                            setAiExecutionId(exec.id);
                            setActiveTab('ai');
                          }}
                        />
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. ASSISTANT IA CONSULTATIF */}
      {activeTab === 'ai' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-700 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900">
                Assistant IA consultatif — Contrôle humain permanent
              </p>
              <p className="text-slate-600 mt-0.5">
                L’assistant analyse les règles et journaux d’exécution, diagnostique les échecs
                et rédige des brouillons de messages sans jamais modifier vos règles, notes ou
                écritures financières.
              </p>
            </div>
          </div>

          <form onSubmit={handleAskAi} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Type d’assistance</span>
              <select
                value={aiMode}
                onChange={(e) => setAiMode(e.target.value as typeof aiMode)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="summary">Synthèse & santé des automatisations</option>
                <option value="diagnose_errors">Expliquer les erreurs et blocages</option>
                <option value="suggest_rules">Suggérer des réglages de règles</option>
                <option value="draft_message">Rédiger un modèle de message parent</option>
                <option value="prepare_reminder">Préparer une relance d’impayé</option>
                <option value="explain_execution">Expliquer une exécution précise</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Règle ciblée (optionnel)</span>
              <select
                value={aiRuleKey}
                onChange={(e) => setAiRuleKey(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Vue globale</option>
                {rules.map((r) => (
                  <option key={r.rule_key} value={r.rule_key}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Exécution ciblée (optionnel)</span>
              <select
                value={aiExecutionId}
                onChange={(e) => setAiExecutionId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Aucune</option>
                {executions.slice(0, 25).map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.id} — {ex.rule_name} ({STATUS_META[ex.status]?.label || ex.status})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 md:col-span-3">
              <span className="font-medium text-slate-700">Précision ou question</span>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder="Ex: Quelles relances sont en attente et quel ton recommandez-vous ?"
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={aiBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>{aiBusy ? 'Analyse en cours...' : 'Analyser'}</span>
                </button>
              </div>
            </label>
          </form>

          {aiError && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
            >
              {aiError}
            </div>
          )}

          {aiResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <span className="font-semibold text-slate-900">
                  Analyse consultative ({aiResult.modelUsed})
                </span>
                <span className="text-[11px] text-slate-500">
                  {aiResult.humanControlNotice}
                </span>
              </div>

              <div className="whitespace-pre-line text-slate-700 leading-relaxed">
                {aiResult.summary}
              </div>

              {aiResult.suggestedRuleIdeas.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900">Pistes proposées :</p>
                  <ul className="list-disc pl-5 space-y-1 text-slate-700">
                    {aiResult.suggestedRuleIdeas.map((idea, idx) => (
                      <li key={idx}>{idea}</li>
                    ))}
                  </ul>
                </div>
              )}

              {aiResult.suggestedMessageTemplate && (
                <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      Brouillon de modèle proposé
                    </span>
                    {isDirection && aiRuleKey && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = rules.find((r) => r.rule_key === aiRuleKey);
                          if (target) {
                            openRuleConfig(target, aiResult.suggestedMessageTemplate || undefined);
                          }
                        }}
                        className="px-3 py-1.5 text-[11px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                      >
                        Charger dans l’éditeur de la règle
                      </button>
                    )}
                  </div>
                  <p className="whitespace-pre-line text-slate-700 font-mono text-[11px]">
                    {aiResult.suggestedMessageTemplate}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PANNEAU DE CONFIGURATION DE RÈGLE */}
      {editingRule && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Configurer ${editingRule.name}`}
        >
          <form
            onSubmit={handleSaveRuleConfig}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-5 text-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  Configurer : {editingRule.name}
                </h3>
                <p className="text-slate-500 mt-0.5">{editingRule.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-slate-900">Règle active</p>
                  <p className="text-[11px] text-slate-500">
                    Déclencher lors des événements liés
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!isDirection}
                  checked={draftEnabled}
                  onChange={(e) => setDraftEnabled(e.target.checked)}
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-slate-900">Validation humaine requise</p>
                  <p className="text-[11px] text-slate-500">
                    Mettre en attente avant exécution finale
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!isDirection}
                  checked={draftValidation}
                  onChange={(e) => setDraftValidation(e.target.checked)}
                />
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700">Canal d’exécution</span>
                <select
                  disabled={!isDirection}
                  value={draftChannel}
                  onChange={(e) => setDraftChannel(e.target.value as AutomationChannel)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="portail_parents">Portail Parents</option>
                  <option value="email">Email</option>
                  <option value="both">Portail + Email</option>
                  <option value="interne">Interne (équipe)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-medium text-slate-700">Fréquence</span>
                <select
                  disabled={!isDirection}
                  value={draftFrequency}
                  onChange={(e) => setDraftFrequency(e.target.value as AutomationFrequency)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="immediate">Immédiat</option>
                  <option value="daily">Quotidien</option>
                  <option value="weekly">Hebdomadaire</option>
                  <option value="manual">Manuel</option>
                </select>
              </label>

              <label className="space-y-1 sm:col-span-2">
                <span className="font-medium text-slate-700">
                  Délai anti-répétition / Cooldown (minutes)
                </span>
                <input
                  type="number"
                  min={0}
                  max={43200}
                  disabled={!isDirection}
                  value={draftCooldown}
                  onChange={(e) => setDraftCooldown(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
            </div>

            {editingRule.conditions.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <p className="font-semibold text-slate-900">Conditions d’exécution</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {editingRule.conditions.map((cond) => {
                    const currentVal = draftConditions[cond.condition_key];
                    if (cond.operator === 'bool' || typeof cond.value === 'boolean') {
                      return (
                        <label
                          key={cond.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 cursor-pointer"
                        >
                          <span className="text-slate-700">{cond.label}</span>
                          <input
                            type="checkbox"
                            disabled={!isDirection}
                            checked={Boolean(currentVal)}
                            onChange={(e) =>
                              setDraftConditions((prev) => ({
                                ...prev,
                                [cond.condition_key]: e.target.checked,
                              }))
                            }
                          />
                        </label>
                      );
                    }
                    return (
                      <label key={cond.id} className="space-y-1">
                        <span className="text-slate-700">{cond.label}</span>
                        <input
                          type={typeof cond.value === 'number' ? 'number' : 'text'}
                          disabled={!isDirection}
                          value={String(currentVal ?? '')}
                          onChange={(e) =>
                            setDraftConditions((prev) => ({
                              ...prev,
                              [cond.condition_key]:
                                typeof cond.value === 'number'
                                  ? Number(e.target.value) || 0
                                  : e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">Modèle de message</span>
                <span className="text-[11px] text-slate-400">
                  Variables : {'{{student_name}}'}, {'{{class_name}}'}, {'{{term_name}}'},{' '}
                  {'{{amount}}'}
                </span>
              </div>
              <textarea
                rows={4}
                disabled={!isDirection}
                value={draftTemplate}
                onChange={(e) => setDraftTemplate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-sans"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-[11px] text-slate-500">
                Destinataires autorisés : {editingRule.allowed_recipients}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingRule(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Fermer
                </button>
                {isDirection && (
                  <button
                    type="submit"
                    disabled={busyAction === 'save_rule'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {busyAction === 'save_rule' ? 'Enregistrement...' : 'Enregistrer'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function FragmentRow({
  exec,
  meta,
  isExpanded,
  busyAction,
  onToggleExpand,
  onApprove,
  onCancel,
  onRetry,
  onDiagnoseWithAi,
}: {
  exec: AutomationExecutionItem;
  meta: { label: string; badgeClass: string };
  isExpanded: boolean;
  busyAction: string | null;
  onToggleExpand: () => void;
  onApprove: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onDiagnoseWithAi: () => void;
}) {
  const canRetry = exec.status === 'echouee' && exec.attempts < exec.max_attempts;

  return (
    <>
      <tr className="hover:bg-slate-50/70 align-top">
        <td className="py-3 px-4">
          <button
            type="button"
            onClick={onToggleExpand}
            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#2563EB] hover:underline cursor-pointer"
          >
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>{exec.id}</span>
          </button>
          <p className="text-[11px] text-slate-500 font-mono mt-0.5">
            {formatDateTime(exec.created_at)}
          </p>
        </td>
        <td className="py-3 px-4">
          <p className="font-semibold text-slate-900">{exec.rule_name}</p>
          <p className="text-[11px] text-slate-500">{exec.action_summary}</p>
        </td>
        <td className="py-3 px-4">
          <span className="font-mono text-[11px] text-slate-700">{exec.trigger_event}</span>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Tentatives : {exec.attempts}/{exec.max_attempts}
          </p>
        </td>
        <td className="py-3 px-4 max-w-xs">
          <p className="text-slate-700">{exec.result_summary || '—'}</p>
          {exec.validated_by_name && (
            <p className="text-[11px] text-slate-500 mt-0.5">
              Validé par {exec.validated_by_name}
            </p>
          )}
        </td>
        <td className="py-3 px-4 whitespace-nowrap">
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${meta.badgeClass}`}
          >
            {meta.label}
          </span>
        </td>
        <td className="py-3 px-4">
          {exec.error_message && (
            <p className="text-[11px] text-red-700 mb-2 max-w-xs">{exec.error_message}</p>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {exec.status === 'en_attente' && (
              <>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={onApprove}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Valider & Envoyer</span>
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={onCancel}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md disabled:opacity-50 cursor-pointer"
                >
                  <XCircle className="w-3 h-3" />
                  <span>Annuler</span>
                </button>
              </>
            )}
            {canRetry && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={onRetry}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Relancer</span>
              </button>
            )}
            <button
              type="button"
              onClick={onDiagnoseWithAi}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
            >
              <Bot className="w-3 h-3" />
              <span>IA</span>
            </button>
          </div>
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-slate-50/70">
          <td colSpan={6} className="px-6 py-4">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Journal détaillé du pipeline ({exec.logs.length} étape(s))
              </p>
              {exec.logs.length === 0 ? (
                <p className="text-xs text-slate-500">Aucun détail d’étape journalisé.</p>
              ) : (
                <div className="space-y-1.5">
                  {exec.logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center gap-3 text-[11px] rounded-lg border border-slate-200 bg-white px-3 py-2"
                    >
                      <span className="font-mono text-slate-400">#{log.step_order}</span>
                      <span className="font-semibold text-slate-800">{log.step_name}</span>
                      <span className="text-slate-500">({log.target_module})</span>
                      <span
                        className={`font-medium ${
                          log.status === 'error'
                            ? 'text-red-700'
                            : log.status === 'warning'
                            ? 'text-amber-700'
                            : log.status === 'skipped'
                            ? 'text-slate-500'
                            : 'text-emerald-700'
                        }`}
                      >
                        [{log.status}]
                      </span>
                      <span className="text-slate-600 flex-1">{log.details}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
