import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import { communicationApi } from '../../../services/communicationApi';
import type { SchoolRole } from '../../../types/saas';
import type {
  CommunicationDirectory,
  ParentCommChannel,
  ParentCommStats,
  ParentCommStatus,
  ParentCommType,
  ParentCommunicationItem,
  ParentCommunicationTemplate,
  StudentLinkedContext,
} from '../../../types/communication';
import { HarmonizedStatCard } from '../ui/SchoolUiPrimitives';
import { formatDateTimeFr } from './FormattedText';

interface ParentCommunicationsViewProps {
  schoolName: string;
  schoolRole: SchoolRole;
  directory: CommunicationDirectory | null;
  focusedCommId?: string | null;
  onClearFocus?: () => void;
  onRefreshNotifications: () => Promise<void>;
}

const TYPE_LABELS: Record<ParentCommType, string> = {
  absence: 'Absence',
  retard: 'Retard',
  reunion: 'Réunion',
  evenement: 'Événement',
  devoir: 'Devoir',
  info_pedagogique: 'Information pédagogique',
  info_administrative: 'Information administrative',
  rappel_paiement: 'Rappel de paiement',
};

const CHANNEL_LABELS: Record<ParentCommChannel, string> = {
  portail_parents: 'Portail parents',
  email: 'Email',
  sms: 'SMS (futur)',
};

const STATUS_META: Record<ParentCommStatus, { label: string; colorClass: string }> = {
  brouillon: { label: 'Brouillon', colorClass: 'text-slate-600' },
  en_attente: { label: 'En attente', colorClass: 'text-amber-700' },
  envoye: { label: 'Envoyée', colorClass: 'text-emerald-700' },
  echec: { label: 'Échec d’envoi', colorClass: 'text-red-600' },
};

export function ParentCommunicationsView({
  schoolName,
  schoolRole,
  directory,
  focusedCommId,
  onClearFocus,
  onRefreshNotifications,
}: ParentCommunicationsViewProps) {
  const [items, setItems] = useState<ParentCommunicationItem[]>([]);
  const [stats, setStats] = useState<ParentCommStats>({
    total: 0,
    envoyees: 0,
    en_attente: 0,
    echecs: 0,
    brouillons: 0,
  });
  const [templates, setTemplates] = useState<ParentCommunicationTemplate[]>([]);
  const [capabilities, setCapabilities] = useState({
    emailConfigured: false,
    smsConfigured: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Detail modal
  const [detailItem, setDetailItem] = useState<ParentCommunicationItem | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  // Create modal
  const [modalOpen, setModalOpen] = useState(false);
  const [formClassId, setFormClassId] = useState('');
  const [formStudentId, setFormStudentId] = useState('');
  const [formGuardianId, setFormGuardianId] = useState('');
  const [formType, setFormType] = useState<ParentCommType>('absence');
  const [formChannel, setFormChannel] = useState<ParentCommChannel>('portail_parents');
  const [formTemplateCode, setFormTemplateCode] = useState('');
  const [formSubject, setFormSubject] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formScheduledAt, setFormScheduledAt] = useState('');
  const [saveAsDraft, setSaveAsDraft] = useState(false);

  const [studentContext, setStudentContext] = useState<StudentLinkedContext | null>(null);
  const [relatedRef, setRelatedRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await communicationApi.listParentCommunications({
        q: search || undefined,
        classId: classFilter,
        type: typeFilter,
        channel: channelFilter,
        status: statusFilter,
      });
      setItems(res.items);
      setStats(res.stats);
      setTemplates(res.templates);
      setCapabilities(res.capabilities);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger le suivi parents.');
    } finally {
      setLoading(false);
    }
  }, [search, classFilter, typeFilter, channelFilter, statusFilter]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!focusedCommId || items.length === 0) return;
    const match = items.find((i) => i.id === focusedCommId);
    if (match) {
      setDetailItem(match);
      onClearFocus?.();
    }
  }, [focusedCommId, items, onClearFocus]);

  useEffect(() => {
    if (!modalOpen || !formStudentId) {
      setStudentContext(null);
      return;
    }
    communicationApi
      .getStudentContext(formStudentId)
      .then((ctx) => setStudentContext(ctx))
      .catch(() => setStudentContext(null));
  }, [modalOpen, formStudentId]);

  const studentsInSelectedClass = (directory?.studentsWithGuardians || []).filter((s) =>
    formClassId ? s.class_id === formClassId : true
  );
  const selectedStudent = (directory?.studentsWithGuardians || []).find(
    (s) => s.id === formStudentId
  );
  const selectedGuardian = selectedStudent?.guardians.find((g) => g.id === formGuardianId);

  const applyTemplate = (
    tplCode: string,
    studentIdOverride?: string,
    guardianIdOverride?: string,
    contextTextOverride?: string
  ) => {
    setFormTemplateCode(tplCode);
    const tpl = templates.find((t) => t.code === tplCode);
    if (!tpl) return;

    const st = (directory?.studentsWithGuardians || []).find(
      (s) => s.id === (studentIdOverride || formStudentId)
    );
    const grd = st?.guardians.find((g) => g.id === (guardianIdOverride || formGuardianId));

    const guardianName = grd?.full_name || 'Madame, Monsieur';
    const studentName = st ? `${st.first_name} ${st.last_name}` : '[Nom de l’élève]';
    const className = st?.class_name || 'Classe';
    const ctxText = contextTextOverride ? ` (${contextTextOverride})` : '';

    setFormType(tpl.type);
    setFormSubject(tpl.subject);
    setFormMessage(
      tpl.message
        .replace(/{{guardian_name}}/g, guardianName)
        .replace(/{{student_name}}/g, studentName)
        .replace(/{{class_name}}/g, className)
        .replace(/{{school_name}}/g, schoolName)
        .replace(/{{context_detail}}/g, ctxText)
    );
  };

  const openNewModal = () => {
    setFormClassId('');
    setFormStudentId('');
    setFormGuardianId('');
    setFormType('absence');
    setFormChannel('portail_parents');
    setFormTemplateCode('');
    setFormSubject('');
    setFormMessage('');
    setFormScheduledAt('');
    setSaveAsDraft(false);
    setRelatedRef('');
    setFormError(null);
    setModalOpen(true);
  };

  const parseRelatedSelection = (val: string) => {
    if (!val) return { type: null, id: null, summary: null };
    const [type, id, ...rest] = val.split('|');
    return { type, id, summary: rest.join('|') || null };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const rel = parseRelatedSelection(relatedRef);
      const created = await communicationApi.createParentCommunication({
        studentId: formStudentId,
        guardianId: formGuardianId,
        classId: formClassId || selectedStudent?.class_id || null,
        academicYearId: selectedStudent?.academic_year_id || null,
        type: formType,
        channel: formChannel,
        templateCode: formTemplateCode || null,
        subject: formSubject.trim(),
        message: formMessage.trim(),
        relatedEntityType: rel.type,
        relatedEntityId: rel.id,
        relatedSummary: rel.summary,
        scheduledAt: formScheduledAt ? new Date(formScheduledAt).toISOString() : null,
        saveAsDraft,
      });
      setModalOpen(false);
      await loadList();
      await onRefreshNotifications();
      if (created.status === 'echec') {
        setDetailItem(created);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async (item: ParentCommunicationItem, overrideChannel?: ParentCommChannel) => {
    setRetryingId(item.id);
    try {
      const updated = await communicationApi.retryParentCommunication(item.id, overrideChannel);
      await loadList();
      await onRefreshNotifications();
      setDetailItem(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nouvelle tentative impossible.');
    } finally {
      setRetryingId(null);
    }
  };

  const availableTypes = (Object.keys(TYPE_LABELS) as ParentCommType[]).filter((t) =>
    schoolRole === 'enseignant' ? t !== 'rappel_paiement' : true
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900">
            Communications parents
          </h2>
          <p className="text-xs text-slate-500">
            Ciblez les responsables légaux enregistrés, reliez les événements scolaires et suivez les
            envois réels.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Nouvelle communication</span>
        </button>
      </div>

      {/* Statistiques */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <HarmonizedStatCard
          label="Communications créées"
          value={stats.total}
          icon={Users}
          tone="default"
        />
        <HarmonizedStatCard
          label="Envoyées"
          value={stats.envoyees}
          icon={CheckCircle2}
          tone="positive"
        />
        <HarmonizedStatCard
          label="En attente"
          value={stats.en_attente}
          icon={Clock}
          tone="warning"
        />
        <HarmonizedStatCard
          label="Échecs d’envoi"
          value={stats.echecs}
          icon={AlertTriangle}
          tone={stats.echecs > 0 ? 'danger' : 'default'}
        />
      </section>

      {/* État réel des canaux externes */}
      <section className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center gap-4 text-xs">
        <span className="font-semibold text-slate-700">État des canaux :</span>
        <span className="text-emerald-700 font-medium">Portail parents : Opérationnel (base)</span>
        <span className="text-slate-300">|</span>
        <span className={capabilities.emailConfigured ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
          Email : {capabilities.emailConfigured ? 'Configuré' : 'Service SMTP/webhook non configuré'}
        </span>
        <span className="text-slate-300">|</span>
        <span className="text-slate-500">SMS : Intégration future (non activée)</span>
      </section>

      {/* Filtres */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher élève, responsable, objet..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#2563EB]"
          />
        </div>
        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">Toutes classes</option>
          {(directory?.classes || []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">Tous types</option>
          {availableTypes.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">Tous canaux</option>
          {(Object.keys(CHANNEL_LABELS) as ParentCommChannel[]).map((ch) => (
            <option key={ch} value={ch}>
              {CHANNEL_LABELS[ch]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
        >
          <option value="all">Tous statuts</option>
          <option value="envoye">Envoyées</option>
          <option value="en_attente">En attente</option>
          <option value="echec">Échecs</option>
          <option value="brouillon">Brouillons</option>
        </select>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Tableau */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Chargement de l’historique...
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Mail className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-xs font-medium text-slate-700">
              Aucune communication parent enregistrée.
            </p>
            <p className="text-[11px] text-slate-500">
              Utilisez « + Nouvelle communication » pour contacter le responsable légal d’un élève.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 font-semibold">Élève</th>
                  <th className="py-3 px-4 font-semibold">Classe</th>
                  <th className="py-3 px-4 font-semibold">Responsable légal</th>
                  <th className="py-3 px-4 font-semibold">Type &amp; Objet</th>
                  <th className="py-3 px-4 font-semibold">Canal</th>
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-4 font-semibold">Statut</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const st = STATUS_META[item.status];
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 font-medium text-slate-900">
                        {item.student_last_name} {item.student_first_name}
                        <div className="font-mono text-[10px] text-slate-400">
                          {item.student_code}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">{item.class_name || '—'}</td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-800">{item.guardian_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.guardian_relationship} · {item.guardian_phone}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-medium text-slate-800 truncate">{item.subject}</div>
                        <div className="text-[11px] text-slate-500">
                          {TYPE_LABELS[item.type]}
                          {item.related_summary ? ` · ${item.related_summary}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        {CHANNEL_LABELS[item.channel]}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[11px] text-slate-600">
                        {formatDateTimeFr(item.sent_at || item.scheduled_at || item.created_at)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`font-medium ${st.colorClass}`}>{st.label}</span>
                        {item.status === 'echec' && item.error_reason && (
                          <div className="text-[10px] text-red-500 max-w-[180px] truncate">
                            {item.error_reason}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailItem(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Détail</span>
                        </button>
                        {(item.status === 'echec' || item.status === 'brouillon') && (
                          <button
                            type="button"
                            disabled={retryingId === item.id}
                            onClick={() => void handleRetry(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#2563EB] border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Réessayer</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modale Détail */}
      {detailItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-slate-500">
                  {TYPE_LABELS[detailItem.type]} · {CHANNEL_LABELS[detailItem.channel]}
                </p>
                <h3 className="text-sm font-display font-bold text-slate-900">
                  {detailItem.subject}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                <p>
                  <span className="text-slate-500">Élève :</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {detailItem.student_first_name} {detailItem.student_last_name}
                  </span>{' '}
                  {detailItem.class_name ? `(${detailItem.class_name})` : ''}
                </p>
                <p>
                  <span className="text-slate-500">Responsable légal :</span>{' '}
                  <span className="font-medium text-slate-800">
                    {detailItem.guardian_name} ({detailItem.guardian_relationship}) —{' '}
                    {detailItem.guardian_phone}
                    {detailItem.guardian_email ? ` / ${detailItem.guardian_email}` : ''}
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">Statut :</span>{' '}
                  <span className={`font-semibold ${STATUS_META[detailItem.status].colorClass}`}>
                    {STATUS_META[detailItem.status].label}
                  </span>{' '}
                  · <span className="font-mono">{formatDateTimeFr(detailItem.sent_at || detailItem.created_at)}</span>
                </p>
                {detailItem.related_summary && (
                  <p>
                    <span className="text-slate-500">Élément lié :</span>{' '}
                    <span className="font-medium text-slate-800">{detailItem.related_summary}</span>
                  </p>
                )}
              </div>

              {detailItem.status === 'echec' && detailItem.error_reason && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-red-700 space-y-2">
                  <p className="font-semibold">Raison de l’échec :</p>
                  <p>{detailItem.error_reason}</p>
                  {detailItem.channel !== 'portail_parents' && (
                    <button
                      type="button"
                      disabled={retryingId === detailItem.id}
                      onClick={() => void handleRetry(detailItem, 'portail_parents')}
                      className="px-3 py-1.5 text-[11px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                    >
                      Basculer et enregistrer sur le Portail parents
                    </button>
                  )}
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-white p-4 whitespace-pre-wrap leading-relaxed text-slate-800">
                {detailItem.message}
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Nouvelle communication */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Nouvelle communication parent
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-700">
                  {formError}
                </div>
              )}

              {/* Sélection Classe -> Élève -> Responsable */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Classe (filtre)</label>
                  <select
                    value={formClassId}
                    onChange={(e) => {
                      setFormClassId(e.target.value);
                      setFormStudentId('');
                      setFormGuardianId('');
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Toutes les classes</option>
                    {(directory?.classes || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.level})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Élève *</label>
                  <select
                    required
                    value={formStudentId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setFormStudentId(nextId);
                      const st = (directory?.studentsWithGuardians || []).find(
                        (s) => s.id === nextId
                      );
                      const firstG = st?.guardians[0]?.id || '';
                      setFormGuardianId(firstG);
                      setRelatedRef('');
                      if (formTemplateCode) {
                        applyTemplate(formTemplateCode, nextId, firstG);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Sélectionner un élève</option>
                    {studentsInSelectedClass.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.last_name} {st.first_name} ({st.student_code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Responsable légal *</label>
                  <select
                    required
                    disabled={!selectedStudent || selectedStudent.guardians.length === 0}
                    value={formGuardianId}
                    onChange={(e) => {
                      setFormGuardianId(e.target.value);
                      if (formTemplateCode) {
                        applyTemplate(formTemplateCode, formStudentId, e.target.value);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
                  >
                    <option value="">
                      {selectedStudent && selectedStudent.guardians.length === 0
                        ? 'Aucun responsable enregistré'
                        : 'Sélectionner un responsable'}
                    </option>
                    {(selectedStudent?.guardians || []).map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.full_name} ({g.relationship})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedGuardian && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-600 flex flex-wrap gap-3">
                  <span>Tél : {selectedGuardian.phone}</span>
                  <span>·</span>
                  <span>Email : {selectedGuardian.email || 'Non renseigné'}</span>
                </div>
              )}

              {/* Modèles réutilisables */}
              <div className="space-y-1.5">
                <label className="font-medium text-slate-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Modèles personnalisables</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {templates
                    .filter((t) =>
                      schoolRole === 'enseignant' ? t.type !== 'rappel_paiement' : true
                    )
                    .map((tpl) => (
                      <button
                        key={tpl.code}
                        type="button"
                        onClick={() => applyTemplate(tpl.code)}
                        className={`px-3 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          formTemplateCode === tpl.code
                            ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {tpl.label}
                      </button>
                    ))}
                </div>
              </div>

              {/* Liaison contextuelle avec modules existants */}
              {studentContext &&
                (studentContext.absences.length > 0 ||
                  studentContext.homework.length > 0 ||
                  studentContext.reportCards.length > 0 ||
                  studentContext.unpaidCharges.length > 0) && (
                  <div className="space-y-1">
                    <label className="font-medium text-slate-700">
                      Lier un événement réel de l’élève (optionnel)
                    </label>
                    <select
                      value={relatedRef}
                      onChange={(e) => {
                        setRelatedRef(e.target.value);
                        const parsed = parseRelatedSelection(e.target.value);
                        if (parsed.summary && formTemplateCode) {
                          applyTemplate(
                            formTemplateCode,
                            formStudentId,
                            formGuardianId,
                            parsed.summary
                          );
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">Aucun événement lié</option>
                      {studentContext.absences.map((a) => (
                        <option
                          key={a.id}
                          value={`attendance|${a.id}|${
                            a.status === 'absent' ? 'Absence' : 'Retard'
                          } du ${a.attendance_date}`}
                        >
                          {a.status === 'absent' ? 'Absence' : 'Retard'} — {a.attendance_date}
                          {a.reason ? ` (${a.reason})` : ''}
                        </option>
                      ))}
                      {studentContext.homework.map((h) => (
                        <option
                          key={h.id}
                          value={`homework|${h.id}|Devoir ${h.subject_name} pour le ${h.due_date}`}
                        >
                          Devoir : {h.subject_name} — {h.title} (pour le {h.due_date})
                        </option>
                      ))}
                      {studentContext.reportCards.map((rc) => (
                        <option
                          key={rc.id}
                          value={`report_card|${rc.id}|Bulletin ${rc.term_name} validé`}
                        >
                          Bulletin validé : {rc.term_name} (Moy. {rc.general_average ?? '—'})
                        </option>
                      ))}
                      {studentContext.unpaidCharges.map((ch) => (
                        <option
                          key={ch.id}
                          value={`charge|${ch.id}|${ch.label} — échéance ${ch.due_date} (reste ${ch.remaining_amount})`}
                        >
                          Échéance : {ch.label} — reste {ch.remaining_amount} (éch. {ch.due_date})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Type de communication</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as ParentCommType)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {availableTypes.map((t) => (
                      <option key={t} value={t}>
                        {TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Canal d’envoi</label>
                  <select
                    value={formChannel}
                    onChange={(e) => setFormChannel(e.target.value as ParentCommChannel)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="portail_parents">Portail parents (Opérationnel)</option>
                    <option value="email">
                      Email{' '}
                      {capabilities.emailConfigured
                        ? '(Configuré)'
                        : '(Service non configuré)'}
                    </option>
                    <option value="sms">SMS (Intégration future)</option>
                  </select>
                </div>
              </div>

              {formChannel === 'email' && !capabilities.emailConfigured && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] text-amber-800">
                  Aucun serveur SMTP/webhook n’est configuré sur cette instance. L’envoi immédiat
                  par e-mail sera enregistré avec le statut « Échec d’envoi » sans simulation.
                </div>
              )}

              {formChannel === 'sms' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] text-amber-800">
                  La passerelle SMS n’est pas encore intégrée. Aucun envoi SMS ne sera simulé :
                  privilégiez le canal Portail parents.
                </div>
              )}

              <div className="space-y-1">
                <label className="font-medium text-slate-700">Objet *</label>
                <input
                  type="text"
                  required
                  value={formSubject}
                  onChange={(e) => setFormSubject(e.target.value)}
                  placeholder="Objet de la communication..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="space-y-1">
                <label className="font-medium text-slate-700">Message *</label>
                <textarea
                  required
                  rows={5}
                  value={formMessage}
                  onChange={(e) => setFormMessage(e.target.value)}
                  placeholder="Rédigez le message destiné au responsable légal..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">
                    Programmer un envoi (optionnel)
                  </label>
                  <input
                    type="datetime-local"
                    disabled={saveAsDraft}
                    value={formScheduledAt}
                    onChange={(e) => setFormScheduledAt(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
                  />
                </div>
                <label className="flex items-center gap-2 pt-4 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={saveAsDraft}
                    onChange={(e) => setSaveAsDraft(e.target.checked)}
                  />
                  <span>Enregistrer uniquement en brouillon</span>
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Traitement...'
                    : saveAsDraft
                    ? 'Enregistrer brouillon'
                    : formScheduledAt
                    ? 'Programmer'
                    : 'Envoyer'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
