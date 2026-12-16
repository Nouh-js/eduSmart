import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Ban,
  CalendarClock,
  CreditCard,
  History,
  Layers,
  Pencil,
  Plus,
} from 'lucide-react';
import { financeApi } from '../../../services/financeApi';
import { schoolAppApi } from '../../../services/schoolAppApi';
import {
  COMPUTED_STATUS_LABELS,
  FEE_CATEGORY_LABELS,
  type ChargeHistoryEntry,
  type ComputedChargeStatus,
  type EnrichedChargeItem,
  type EnrichedFeeTypeItem,
  type FinancialSettingsRecord,
} from '../../../types/finance';
import type { AcademicYearItem, SchoolClassItem, StudentListItem } from '../../../types/schoolApp';
import {
  ChargeEditPostponeModal,
  ChargeHistoryModal,
  PaymentCaptureModal,
  ReceiptPrintModal,
  type PrintableReceiptData,
} from './FinanceModals';

interface FinanceSchedulesTabProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  levels: string[];
  selectedYearId: string;
  currency: string;
  initialStudentQuery?: string;
  prefillFeeType?: EnrichedFeeTypeItem | null;
  onClearPrefillFee?: () => void;
  onRefreshParent: () => Promise<void>;
}

const STATUS_COLORS: Record<ComputedChargeStatus, string> = {
  upcoming: 'text-slate-600',
  pending: 'text-amber-700',
  partial: 'text-blue-700',
  paid: 'text-emerald-700',
  overdue: 'text-red-700 font-semibold',
  cancelled: 'text-slate-400 line-through',
};

export function FinanceSchedulesTab({
  academicYears,
  classes,
  levels,
  selectedYearId,
  currency,
  initialStudentQuery,
  prefillFeeType,
  onClearPrefillFee,
  onRefreshParent,
}: FinanceSchedulesTabProps) {
  const activeYearId =
    selectedYearId ||
    academicYears.find((y) => y.status === 'active')?.id ||
    academicYears[0]?.id ||
    '';

  const [charges, setCharges] = useState<EnrichedChargeItem[]>([]);
  const [feeTypes, setFeeTypes] = useState<EnrichedFeeTypeItem[]>([]);
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [settings, setSettings] = useState<FinancialSettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filtres table
  const [searchQuery, setSearchQuery] = useState(initialStudentQuery || '');
  const [classFilter, setClassFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Mode création : ponctuel vs échéancier mensuel automatique
  const [creatorMode, setCreatorMode] = useState<'single' | 'schedule'>('schedule');
  const [targetMode, setTargetMode] = useState<'student' | 'class' | 'level'>('class');
  const [targetStudentId, setTargetStudentId] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [targetLevel, setTargetLevel] = useState(levels[0] || '');
  const [selectedFeeTypeId, setSelectedFeeTypeId] = useState('');
  const [label, setLabel] = useState('Mensualité scolarité');
  const [baseAmount, setBaseAmount] = useState(1200);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [discountReason, setDiscountReason] = useState('');
  const [singleDueDate, setSingleDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [startMonth, setStartMonth] = useState(new Date().toISOString().slice(0, 7));
  const [monthsCount, setMonthsCount] = useState(10);
  const [dueDay, setDueDay] = useState(5);

  // Modales
  const [payTarget, setPayTarget] = useState<EnrichedChargeItem | null>(null);
  const [receiptModal, setReceiptModal] = useState<PrintableReceiptData | null>(null);
  const [editTarget, setEditTarget] = useState<EnrichedChargeItem | null>(null);
  const [historyModal, setHistoryModal] = useState<{
    chargeLabel: string;
    items: ChargeHistoryEntry[];
  } | null>(null);

  useEffect(() => {
    if (typeof initialStudentQuery === 'string') setSearchQuery(initialStudentQuery);
  }, [initialStudentQuery]);

  useEffect(() => {
    if (prefillFeeType) {
      setSelectedFeeTypeId(prefillFeeType.id);
      setLabel(prefillFeeType.name);
      setBaseAmount(prefillFeeType.default_amount);
      setCreatorMode(prefillFeeType.periodicity === 'mensuel' ? 'schedule' : 'single');
      if (prefillFeeType.target_class_id) {
        setTargetMode('class');
        setTargetClassId(prefillFeeType.target_class_id);
      } else if (prefillFeeType.target_level) {
        setTargetMode('level');
        setTargetLevel(prefillFeeType.target_level);
      }
      onClearPrefillFee?.();
    }
  }, [prefillFeeType, onClearPrefillFee]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [chRes, ftRes, stuRes] = await Promise.all([
        financeApi.listCharges({
          academicYearId: activeYearId || 'all',
          classId: classFilter,
          month: monthFilter,
          status: statusFilter,
          search: searchQuery,
        }),
        financeApi.listFeeTypes(),
        schoolAppApi.listStudents({ page: 1, pageSize: 100 }),
      ]);
      setCharges(chRes.charges);
      setSettings(chRes.settings);
      setDueDay(chRes.settings.defaultDueDay || 5);
      setMonthsCount(chRes.settings.defaultSchoolMonths || 10);
      setFeeTypes(ftRes.items.filter((f) => f.enabled === 1));
      setStudents(stuRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des échéances.');
    } finally {
      setLoading(false);
    }
  }, [activeYearId, classFilter, monthFilter, statusFilter, searchQuery]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleGenerateOrCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeYearId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (creatorMode === 'schedule') {
        const res = await financeApi.generateSchedule({
          academicYearId: activeYearId,
          targetMode,
          studentId: targetMode === 'student' ? targetStudentId : undefined,
          classId: targetMode === 'class' ? targetClassId : undefined,
          level: targetMode === 'level' ? targetLevel : undefined,
          feeTypeId: selectedFeeTypeId || null,
          labelPrefix: label,
          startMonth,
          monthsCount,
          dueDay,
          baseAmount,
          discountAmount,
          discountReason: discountReason || undefined,
        });
        setNotice(
          `${res.createdCount} échéance(s) générée(s) sur ${res.targetStudentsCount} élève(s)` +
            (res.skippedDuplicatesCount > 0
              ? ` (${res.skippedDuplicatesCount} doublon(s) déjà existant(s) ignoré(s)).`
              : '.')
        );
      } else {
        const res = await schoolAppApi.createCharge({
          academicYearId: activeYearId,
          studentId: targetMode === 'student' ? targetStudentId : undefined,
          classId: targetMode === 'class' ? targetClassId : undefined,
          feeTypeId: selectedFeeTypeId || null,
          label,
          dueDate: singleDueDate,
          baseAmount,
          discountAmount,
          notes: discountReason || undefined,
        });
        setNotice(`${res.count} échéance(s) ponctuelle(s) créée(s).`);
      }
      setDiscountAmount(0);
      setDiscountReason('');
      await Promise.all([loadData(), onRefreshParent()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Génération impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelCharge = async (ch: EnrichedChargeItem) => {
    setBusy(true);
    setError(null);
    try {
      await financeApi.editOrPostponeCharge(ch.id, { status: 'cancelled' });
      await Promise.all([loadData(), onRefreshParent()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Annulation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenHistory = async (ch: EnrichedChargeItem) => {
    try {
      const res = await financeApi.getChargeHistory(ch.id);
      setHistoryModal({
        chargeLabel: `${ch.last_name} ${ch.first_name} — ${res.charge.label}`,
        items: res.items,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Historique indisponible.');
    }
  };

  const availableMonths = Array.from(
    new Set(charges.map((c) => c.period_key || c.due_date.slice(0, 7)).filter(Boolean))
  ).sort();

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

      {/* Créateur : Échéancier automatique multi-mois OU Échéance ponctuelle */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#2563EB]" />
              <span>Générateur d’échéanciers & Facturation des frais</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Planifiez un échéancier multi-mois (avec protection anti-doublon) ou créez une échéance
              ponctuelle.
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setCreatorMode('schedule')}
              className={`px-3 py-1.5 font-medium cursor-pointer ${
                creatorMode === 'schedule'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Échéancier mensuel (1–12 mois)
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatorMode('single');
                if (targetMode === 'level') setTargetMode('class');
              }}
              className={`px-3 py-1.5 font-medium cursor-pointer ${
                creatorMode === 'single'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Échéance ponctuelle
            </button>
          </div>
        </div>

        <form onSubmit={handleGenerateOrCreate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span className="font-medium text-slate-700">Ciblage *</span>
            <select
              value={targetMode}
              onChange={(e) => setTargetMode(e.target.value as 'student' | 'class' | 'level')}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="class">Toute une classe</option>
              <option value="student">Un élève précis</option>
              {creatorMode === 'schedule' && <option value="level">Tout un niveau scolaire</option>}
            </select>
          </label>

          {targetMode === 'student' && (
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Élève *</span>
              <select
                required
                value={targetStudentId}
                onChange={(e) => setTargetStudentId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Choisir un élève</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.last_name} {s.first_name} ({s.student_code})
                  </option>
                ))}
              </select>
            </label>
          )}

          {targetMode === 'class' && (
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Classe *</span>
              <select
                required
                value={targetClassId}
                onChange={(e) => setTargetClassId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Choisir une classe</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.enrolled_count} inscrit{c.enrolled_count > 1 ? 's' : ''})
                  </option>
                ))}
              </select>
            </label>
          )}

          {targetMode === 'level' && creatorMode === 'schedule' && (
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Niveau scolaire *</span>
              <select
                required
                value={targetLevel}
                onChange={(e) => setTargetLevel(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Choisir un niveau</option>
                {levels.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="space-y-1">
            <span className="font-medium text-slate-700">Modèle de frais</span>
            <select
              value={selectedFeeTypeId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedFeeTypeId(id);
                const found = feeTypes.find((f) => f.id === id);
                if (found) {
                  setLabel(found.name);
                  setBaseAmount(found.default_amount);
                }
              }}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Saisie libre</option>
              {feeTypes.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.default_amount} {currency})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="font-medium text-slate-700">Libellé *</span>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ex: Scolarité mensuelle"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>

          {creatorMode === 'schedule' ? (
            <>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Mois de départ *</span>
                <input
                  type="month"
                  required
                  value={startMonth}
                  onChange={(e) => setStartMonth(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Nombre de mois (1–12)</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={monthsCount}
                  onChange={(e) => setMonthsCount(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Jour d’échéance (1–28)</span>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={dueDay}
                  onChange={(e) => setDueDay(Math.max(1, Math.min(28, Number(e.target.value) || 5)))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
            </>
          ) : (
            <label className="space-y-1">
              <span className="font-medium text-slate-700">Date d’échéance *</span>
              <input
                type="date"
                required
                value={singleDueDate}
                onChange={(e) => setSingleDueDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </label>
          )}

          <label className="space-y-1">
            <span className="font-medium text-slate-700">Montant brut ({currency}) *</span>
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={baseAmount}
              onChange={(e) => setBaseAmount(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </label>

          <label className="space-y-1">
            <span className="font-medium text-slate-700">Remise ({currency})</span>
            <input
              type="number"
              min={0}
              max={baseAmount}
              step="0.01"
              value={discountAmount}
              onChange={(e) => setDiscountAmount(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </label>

          <label className="space-y-1">
            <span className="font-medium text-slate-700">Motif remise / Note</span>
            <input
              type="text"
              value={discountReason}
              onChange={(e) => setDiscountReason(e.target.value)}
              placeholder="Bourse, fratrie..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>

          <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <p className="text-[11px] text-slate-500">
              Montant net par échéance :{' '}
              <strong className="font-mono text-slate-900">
                {Math.max(0, baseAmount - discountAmount).toLocaleString('fr-FR')} {currency}
              </strong>
              {creatorMode === 'schedule' && ` · ${monthsCount} mensualité(s) à partir de ${startMonth}`}
            </p>
            <button
              type="submit"
              disabled={busy || !activeYearId}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {creatorMode === 'schedule' ? (
                <Layers className="w-3.5 h-3.5" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>
                {creatorMode === 'schedule' ? 'Générer l’échéancier' : 'Créer l’échéance'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Tableau filtrable des échéances */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#2563EB]" />
            <span>Échéances & Soldes ({charges.length})</span>
          </h2>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Élève, matricule, libellé..."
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
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
            >
              <option value="all">Tous mois</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Tous statuts</option>
              <option value="overdue">En retard</option>
              <option value="pending">En attente</option>
              <option value="upcoming">À venir</option>
              <option value="partial">Partiellement payé</option>
              <option value="paid">Payé</option>
              <option value="cancelled">Annulé</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des échéances...</div>
        ) : charges.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucune échéance trouvée pour ces critères.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-medium">Élève / Classe</th>
                  <th className="px-4 py-3 font-medium">Frais & Catégorie</th>
                  <th className="px-4 py-3 font-medium">Échéance</th>
                  <th className="px-4 py-3 font-medium">Net (Remise)</th>
                  <th className="px-4 py-3 font-medium">Réglé</th>
                  <th className="px-4 py-3 font-medium">Reste</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {charges.map((ch) => (
                  <tr key={ch.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">
                        {ch.last_name} {ch.first_name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {ch.student_code}
                        {ch.class_name ? ` · ${ch.class_name}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{ch.label}</p>
                      <p className="text-[11px] text-slate-400">
                        {FEE_CATEGORY_LABELS[(ch.fee_category as keyof typeof FEE_CATEGORY_LABELS) || 'autre'] ||
                          ch.category_label}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      <p>{ch.due_date}</p>
                      {ch.postponed_from_date && (
                        <p className="text-[10px] text-amber-700">
                          Reporté de {ch.postponed_from_date}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">
                      <p className="text-slate-900">
                        {ch.net_amount.toLocaleString('fr-FR')} {currency}
                      </p>
                      {ch.discount_amount > 0 && (
                        <p className="text-[10px] text-slate-500">
                          -{ch.discount_amount.toLocaleString('fr-FR')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-emerald-700">
                      {ch.paid_amount.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums font-semibold text-slate-900">
                      {ch.remaining_amount.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-4 py-3">
                      <span className={STATUS_COLORS[ch.computed_status]}>
                        {COMPUTED_STATUS_LABELS[ch.computed_status]}
                      </span>
                      {ch.days_overdue > 0 && (
                        <p className="text-[10px] font-mono text-red-600">
                          +{ch.days_overdue} j
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {ch.remaining_amount > 0 && ch.computed_status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => setPayTarget(ch)}
                            className="px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md cursor-pointer"
                          >
                            Encaisser
                          </button>
                        )}
                        {ch.computed_status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => setEditTarget(ch)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title="Modifier / Reporter / Remise"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleOpenHistory(ch)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                          title="Historique"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        {ch.paid_amount === 0 && ch.computed_status !== 'cancelled' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCancelCharge(ch)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            title="Annuler cette échéance"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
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

      {editTarget && (
        <ChargeEditPostponeModal
          charge={editTarget}
          currency={currency}
          onClose={() => setEditTarget(null)}
          onSaved={async () => {
            await Promise.all([loadData(), onRefreshParent()]);
          }}
        />
      )}

      {historyModal && (
        <ChargeHistoryModal
          chargeLabel={historyModal.chargeLabel}
          items={historyModal.items}
          onClose={() => setHistoryModal(null)}
        />
      )}
    </div>
  );
}
