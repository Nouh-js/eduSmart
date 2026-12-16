import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, BellRing, Mail, Send, Users } from 'lucide-react';
import { financeApi } from '../../../services/financeApi';
import {
  COMPUTED_STATUS_LABELS,
  REMINDER_CHANNEL_LABELS,
  type DebtorStudentSummary,
  type EnrichedChargeItem,
  type FinancialSettingsRecord,
  type PaymentReminderItem,
  type ReminderChannel,
} from '../../../types/finance';
import type { AcademicYearItem, SchoolClassItem } from '../../../types/schoolApp';
import {
  PaymentCaptureModal,
  ReceiptPrintModal,
  type PrintableReceiptData,
} from './FinanceModals';

interface FinanceUnpaidRemindersTabProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  currency: string;
  initialStudentQuery?: string;
  onRefreshParent: () => Promise<void>;
}

export function FinanceUnpaidRemindersTab({
  academicYears,
  classes,
  selectedYearId,
  currency,
  initialStudentQuery,
  onRefreshParent,
}: FinanceUnpaidRemindersTabProps) {
  const activeYearId =
    selectedYearId ||
    academicYears.find((y) => y.status === 'active')?.id ||
    academicYears[0]?.id ||
    '';

  const [viewMode, setViewMode] = useState<'students' | 'charges'>('students');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [classFilter, setClassFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState(initialStudentQuery || '');

  const [charges, setCharges] = useState<EnrichedChargeItem[]>([]);
  const [debtors, setDebtors] = useState<DebtorStudentSummary[]>([]);
  const [reminders, setReminders] = useState<PaymentReminderItem[]>([]);
  const [settings, setSettings] = useState<FinancialSettingsRecord | null>(null);

  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [selectedChargeIds, setSelectedChargeIds] = useState<string[]>([]);

  const [channel, setChannel] = useState<ReminderChannel>('portail_parent');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [payTarget, setPayTarget] = useState<EnrichedChargeItem | null>(null);
  const [receiptModal, setReceiptModal] = useState<PrintableReceiptData | null>(null);

  useEffect(() => {
    if (typeof initialStudentQuery === 'string') setSearchQuery(initialStudentQuery);
  }, [initialStudentQuery]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [chRes, remRes] = await Promise.all([
        financeApi.listCharges({
          academicYearId: activeYearId || 'all',
          classId: classFilter,
          status: onlyOverdue ? 'overdue' : 'unpaid_or_partial',
          search: searchQuery,
        }),
        financeApi.listReminders(),
      ]);
      setCharges(chRes.charges);
      setDebtors(chRes.debtorStudents);
      setSettings(chRes.settings);
      setReminders(remRes.items);
      if (!subject && chRes.settings.reminderTemplateSubject) {
        setSubject(chRes.settings.reminderTemplateSubject);
      }
      if (!message && chRes.settings.reminderTemplateBody) {
        setMessage(chRes.settings.reminderTemplateBody);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des impayés.');
    } finally {
      setLoading(false);
    }
  }, [activeYearId, classFilter, onlyOverdue, searchQuery]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleStudentSelection = (studentId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const toggleChargeSelection = (chargeId: string) => {
    setSelectedChargeIds((prev) =>
      prev.includes(chargeId) ? prev.filter((id) => id !== chargeId) : [...prev, chargeId]
    );
  };

  const handleSelectAllOverdue = () => {
    if (viewMode === 'students') {
      const overdueIds = debtors.filter((d) => d.overdueChargesCount > 0).map((d) => d.studentId);
      setSelectedStudentIds(overdueIds.length > 0 ? overdueIds : debtors.map((d) => d.studentId));
    } else {
      const overdueIds = charges.filter((c) => c.computed_status === 'overdue').map((c) => c.id);
      setSelectedChargeIds(overdueIds.length > 0 ? overdueIds : charges.map((c) => c.id));
    }
  };

  const handleSendBulkReminders = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await financeApi.sendReminders({
        academicYearId: activeYearId || undefined,
        studentIds: viewMode === 'students' ? selectedStudentIds : undefined,
        chargeIds: viewMode === 'charges' ? selectedChargeIds : undefined,
        channel,
        subject: subject || undefined,
        message: message || undefined,
      });
      setNotice(
        `${res.sentCount} relance(s) envoyée(s) avec succès via ${REMINDER_CHANNEL_LABELS[channel]}.`
      );
      setSelectedStudentIds([]);
      setSelectedChargeIds([]);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi de la relance impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleSingleReminder = async (studentId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await financeApi.sendReminders({
        academicYearId: activeYearId || undefined,
        studentIds: [studentId],
        channel,
        subject: subject || undefined,
        message: message || undefined,
      });
      setNotice(
        `Relance envoyée à ${res.reminders[0]?.studentName || 'la famille'} (${REMINDER_CHANNEL_LABELS[channel]}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Relance impossible.');
    } finally {
      setBusy(false);
    }
  };

  const selectedCount =
    viewMode === 'students' ? selectedStudentIds.length : selectedChargeIds.length;

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {/* En-tête filtres & bascule */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('students')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium cursor-pointer ${
                viewMode === 'students' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Par élève débiteur ({debtors.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('charges')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium cursor-pointer ${
                viewMode === 'charges' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Par échéance ({charges.length})</span>
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyOverdue}
              onChange={(e) => setOnlyOverdue(e.target.checked)}
            />
            <span className="font-medium text-slate-700">Retards dépassés uniquement</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Élève, matricule, parent..."
            className="px-3 py-1.5 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white min-w-[190px]"
          />
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Liste débiteurs / échéances */}
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
            <h2 className="text-sm font-display font-bold text-slate-900">
              {viewMode === 'students'
                ? 'Comptes élèves présentant un solde impayé'
                : 'Échéances impayées ou en retard'}
            </h2>
            <button
              type="button"
              onClick={handleSelectAllOverdue}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              Sélectionner les retards
            </button>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Analyse des impayés...</div>
          ) : viewMode === 'students' ? (
            debtors.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Aucun élève débiteur sur ce périmètre.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 w-8"></th>
                      <th className="px-4 py-3 font-medium">Élève & Classe</th>
                      <th className="px-4 py-3 font-medium">Responsable légal</th>
                      <th className="px-4 py-3 font-medium">Impayé total</th>
                      <th className="px-4 py-3 font-medium">En retard</th>
                      <th className="px-4 py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {debtors.map((d) => {
                      const checked = selectedStudentIds.includes(d.studentId);
                      return (
                        <tr key={d.studentId} className={checked ? 'bg-blue-50/40' : ''}>
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStudentSelection(d.studentId)}
                            />
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">
                              {d.lastName} {d.firstName}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {d.studentCode}
                              {d.className ? ` · ${d.className}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            <p className="font-medium text-slate-800">{d.guardianName || '—'}</p>
                            <p className="font-mono text-[11px] text-slate-400">
                              {d.guardianPhone || d.guardianEmail || 'Contact manquant'}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums font-bold text-slate-900">
                            {d.totalRemaining.toLocaleString('fr-FR')} {currency}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums">
                            {d.overdueAmount > 0 ? (
                              <span className="text-red-700 font-semibold">
                                {d.overdueAmount.toLocaleString('fr-FR')} {currency} (
                                {d.maxDaysOverdue} j)
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSingleReminder(d.studentId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                            >
                              <BellRing className="w-3 h-3" />
                              <span>Relancer</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : charges.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucune échéance impayée sur ce périmètre.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 w-8"></th>
                    <th className="px-4 py-3 font-medium">Élève</th>
                    <th className="px-4 py-3 font-medium">Échéance</th>
                    <th className="px-4 py-3 font-medium">Date limite</th>
                    <th className="px-4 py-3 font-medium">Reste dû</th>
                    <th className="px-4 py-3 font-medium">Statut</th>
                    <th className="px-4 py-3 font-medium text-right">Encaisser</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {charges.map((ch) => {
                    const checked = selectedChargeIds.includes(ch.id);
                    return (
                      <tr key={ch.id} className={checked ? 'bg-blue-50/40' : ''}>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleChargeSelection(ch.id)}
                          />
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {ch.last_name} {ch.first_name}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {ch.class_name || ch.student_code}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-800">{ch.label}</td>
                        <td className="px-4 py-3 font-mono text-slate-500">{ch.due_date}</td>
                        <td className="px-4 py-3 font-mono tabular-nums font-bold text-slate-900">
                          {ch.remaining_amount.toLocaleString('fr-FR')} {currency}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              ch.computed_status === 'overdue'
                                ? 'text-red-700 font-semibold'
                                : 'text-amber-700'
                            }
                          >
                            {COMPUTED_STATUS_LABELS[ch.computed_status]}
                            {ch.days_overdue > 0 ? ` (+${ch.days_overdue} j)` : ''}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setPayTarget(ch)}
                            className="px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md cursor-pointer"
                          >
                            Encaisser
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Panneau d'envoi de relances (en masse ou ciblé) */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#2563EB]" />
                <span>Console de relance</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                {selectedCount} sélectionné(s) · Variables : {'{{student_name}}'},{' '}
                {'{{amount_due}}'}, {'{{guardian_name}}'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSendBulkReminders} className="space-y-3">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Canal de diffusion</span>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as ReminderChannel)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {Object.entries(REMINDER_CHANNEL_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Objet du message</span>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Contenu de la relance</span>
              <textarea
                rows={6}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <button
              type="submit"
              disabled={busy || selectedCount === 0}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Envoyer la relance ({selectedCount})</span>
            </button>
          </form>
        </section>
      </div>

      {/* Historique des relances envoyées */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-sm font-display font-bold text-slate-900">
            Historique des relances envoyées ({reminders.length})
          </h3>
        </div>
        {reminders.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Aucune relance enregistrée pour le moment.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Élève & Parent</th>
                  <th className="px-4 py-3 font-medium">Canal</th>
                  <th className="px-4 py-3 font-medium">Objet</th>
                  <th className="px-4 py-3 font-medium">Montant dû</th>
                  <th className="px-5 py-3 font-medium">Émis par</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reminders.slice(0, 40).map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3 font-mono text-slate-500">
                      {new Date(r.created_at).toLocaleDateString('fr-FR')}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {r.last_name} {r.first_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {r.guardian_name || 'Responsable'}
                        {r.guardian_email ? ` · ${r.guardian_email}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {REMINDER_CHANNEL_LABELS[r.channel] || r.channel}
                    </td>
                    <td className="px-4 py-3 text-slate-800">{r.subject}</td>
                    <td className="px-4 py-3 font-mono tabular-nums font-semibold text-red-700">
                      {r.amount_due.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-5 py-3 text-slate-500">{r.sent_by_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {payTarget && (
        <PaymentCaptureModal
          charge={payTarget}
          currency={currency}
          settings={settings}
          onClose={() => setPayTarget(null)}
          onSuccess={(receipt) => {
            setPayTarget(null);
            setReceiptModal(receipt);
            void Promise.all([loadData(), onRefreshParent()]);
          }}
        />
      )}

      {receiptModal && (
        <ReceiptPrintModal
          data={receiptModal}
          currency={currency}
          footerNote={settings?.receiptFooterNote}
          onClose={() => setReceiptModal(null)}
        />
      )}
    </div>
  );
}
