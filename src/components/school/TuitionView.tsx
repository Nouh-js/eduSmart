import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CreditCard, Plus, Printer, Receipt, X } from 'lucide-react';
import { schoolAppApi } from '../../services/schoolAppApi';
import type {
  AcademicYearItem,
  FeeTypeItem,
  SchoolClassItem,
  SchoolPaymentItem,
  SchoolSettingsData,
  StudentChargeItem,
  StudentListItem,
} from '../../types/schoolApp';

import type { FinanceSectionTab } from '../../types/finance';
export type { FinanceSectionTab };

interface TuitionViewProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  currency: string;
  onRefreshParent: () => Promise<void>;
  activeSection?: FinanceSectionTab;
  initialStudentQuery?: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  inscription: 'Frais d’inscription',
  mensualite: 'Mensualité / Scolarité',
  transport: 'Transport scolaire',
  cantine: 'Cantine',
  autre: 'Autre frais',
};

const CHARGE_STATUS_LABELS: Record<string, string> = {
  unpaid: 'Impayé',
  partial: 'Partiel',
  paid: 'Soldé',
  cancelled: 'Annulé',
};

export function TuitionView({
  academicYears,
  classes,
  selectedYearId,
  currency,
  onRefreshParent,
  activeSection = 'overview',
  initialStudentQuery,
}: TuitionViewProps) {
  const [feeTypes, setFeeTypes] = useState<FeeTypeItem[]>([]);
  const [charges, setCharges] = useState<StudentChargeItem[]>([]);
  const [recentPayments, setRecentPayments] = useState<SchoolPaymentItem[]>([]);
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [statusFilter, setStatusFilter] = useState(
    activeSection === 'unpaid' ? 'unpaid' : 'all'
  );
  const [studentQuery, setStudentQuery] = useState(initialStudentQuery || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (activeSection === 'unpaid') {
      setStatusFilter('unpaid');
    } else if (statusFilter === 'unpaid' && activeSection !== 'charges') {
      setStatusFilter('all');
    }
  }, [activeSection]);

  useEffect(() => {
    if (typeof initialStudentQuery === 'string') {
      setStudentQuery(initialStudentQuery);
    }
  }, [initialStudentQuery]);

  // Nouveau type de frais
  const [feeName, setFeeName] = useState('');
  const [feeCategory, setFeeCategory] = useState('mensualite');
  const [feeAmount, setFeeAmount] = useState(1200);

  // Nouvelle échéance (élève ou classe entière)
  const [targetMode, setTargetMode] = useState<'student' | 'class'>('student');
  const [chargeStudentId, setChargeStudentId] = useState('');
  const [chargeClassId, setChargeClassId] = useState('');
  const [chargeFeeTypeId, setChargeFeeTypeId] = useState('');
  const [chargeLabel, setChargeLabel] = useState('');
  const [chargeDueDate, setChargeDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [chargeAmount, setChargeAmount] = useState(1200);
  const [chargeDiscount, setChargeDiscount] = useState(0);

  // Modale paiement
  const [payTarget, setPayTarget] = useState<StudentChargeItem | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<'especes' | 'virement' | 'cheque' | 'carte'>('especes');
  const [payRef, setPayRef] = useState('');

  // Reçu imprimable
  const [receiptModal, setReceiptModal] = useState<{
    receipt: SchoolPaymentItem & {
      receipt_number: string;
      issued_at: string;
      issued_by_name: string;
      charge_label: string;
      net_amount: number;
      paid_amount: number;
      academic_year_name: string;
    };
    school: SchoolSettingsData;
  } | null>(null);

  const activeYearId =
    selectedYearId ||
    academicYears.find((y) => y.status === 'active')?.id ||
    academicYears[0]?.id ||
    '';

  const loadTuition = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ftRes, chRes, stuRes] = await Promise.all([
        schoolAppApi.listFeeTypes(),
        schoolAppApi.listCharges({
          academicYearId: activeYearId || undefined,
          status: statusFilter,
        }),
        schoolAppApi.listStudents({ page: 1, pageSize: 100 }),
      ]);
      setFeeTypes(ftRes.items);
      setCharges(chRes.charges);
      setRecentPayments(chRes.recentPayments);
      setStudents(stuRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setLoading(false);
    }
  }, [activeYearId, statusFilter]);

  useEffect(() => {
    void loadTuition();
  }, [loadTuition]);

  const handleCreateFeeType = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await schoolAppApi.createFeeType({
        name: feeName,
        category: feeCategory,
        defaultAmount: feeAmount,
      });
      setFeeName('');
      await loadTuition();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCharge = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeYearId) return;
    setBusy(true);
    setError(null);
    try {
      await schoolAppApi.createCharge({
        academicYearId: activeYearId,
        studentId: targetMode === 'student' ? chargeStudentId : undefined,
        classId: targetMode === 'class' ? chargeClassId : undefined,
        feeTypeId: chargeFeeTypeId || null,
        label: chargeLabel,
        dueDate: chargeDueDate,
        baseAmount: chargeAmount,
        discountAmount: chargeDiscount,
      });
      setChargeLabel('');
      setChargeDiscount(0);
      await Promise.all([loadTuition(), onRefreshParent()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setBusy(true);
    setError(null);
    try {
      const res = await schoolAppApi.recordPayment({
        chargeId: payTarget.id,
        amount: payAmount,
        paymentMethod: payMethod,
        reference: payRef || undefined,
      });
      setPayTarget(null);
      setPayRef('');
      await Promise.all([loadTuition(), onRefreshParent()]);
      const receipt = await schoolAppApi.getReceipt(res.paymentId);
      setReceiptModal(receipt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Paiement refusé.');
    } finally {
      setBusy(false);
    }
  };

  const qNorm = studentQuery.trim().toLowerCase();
  const visibleCharges = charges.filter((ch) => {
    if (activeSection === 'unpaid' && ch.status !== 'unpaid' && ch.status !== 'partial') {
      return false;
    }
    if (!qNorm) return true;
    return (
      ch.first_name.toLowerCase().includes(qNorm) ||
      ch.last_name.toLowerCase().includes(qNorm) ||
      ch.student_code.toLowerCase().includes(qNorm) ||
      ch.label.toLowerCase().includes(qNorm)
    );
  });

  const visiblePayments = recentPayments.filter((p) => {
    if (!qNorm) return true;
    return (
      p.first_name.toLowerCase().includes(qNorm) ||
      p.last_name.toLowerCase().includes(qNorm) ||
      p.student_code.toLowerCase().includes(qNorm) ||
      (p.receipt_number || '').toLowerCase().includes(qNorm)
    );
  });

  const showSetupGrid =
    activeSection === 'overview' || activeSection === 'fees' || activeSection === 'charges';
  const showFeeTypesCard = activeSection === 'overview' || activeSection === 'fees';
  const showNewChargeCard = activeSection === 'overview' || activeSection === 'charges';
  const showChargesTable =
    activeSection === 'overview' ||
    activeSection === 'charges' ||
    activeSection === 'payments' ||
    activeSection === 'unpaid';
  const showPaymentsSection = activeSection === 'overview' || activeSection === 'payments';

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
        <span>
          Gestion comptable interne des frais scolaires des élèves (distincte de la facturation
          SaaS de la plateforme).
        </span>
        <div className="flex items-center gap-3">
          <input
            type="search"
            value={studentQuery}
            onChange={(e) => setStudentQuery(e.target.value)}
            placeholder="Filtrer élève, code ELV ou reçu..."
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white min-w-[220px]"
          />
          <span className="font-mono font-semibold text-slate-800">Devise : {currency}</span>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {showSetupGrid && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Grille des types de frais */}
        {showFeeTypesCard && (
        <section className={`rounded-xl border border-slate-200 bg-white p-6 space-y-4 ${!showNewChargeCard ? 'lg:col-span-3' : ''}`}>
          <h2 className="text-sm font-display font-bold text-slate-900">Barème & Types de frais</h2>
          <form onSubmit={handleCreateFeeType} className="space-y-2.5 text-xs">
            <input
              type="text"
              required
              placeholder="Libellé (ex: Scolarité Octobre)"
              value={feeName}
              onChange={(e) => setFeeName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={feeCategory}
                onChange={(e) => setFeeCategory(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                step="0.01"
                value={feeAmount}
                onChange={(e) => setFeeAmount(Number(e.target.value) || 0)}
                className="px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full px-3 py-2 font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              + Ajouter au barème
            </button>
          </form>

          <div className="divide-y divide-slate-100 text-xs max-h-40 overflow-y-auto">
            {feeTypes.map((ft) => (
              <div key={ft.id} className="py-2 flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-900">{ft.name}</p>
                  <p className="text-[11px] text-slate-500">{CATEGORY_LABELS[ft.category]}</p>
                </div>
                <span className="font-mono font-semibold text-slate-800">
                  {ft.default_amount} {currency}
                </span>
              </div>
            ))}
          </div>
        </section>
        )}

        {/* Création d'une échéance élève / classe */}
        {showNewChargeCard && (
        <section className={`rounded-xl border border-slate-200 bg-white p-6 space-y-4 ${showFeeTypesCard ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-slate-900">
              Générer une échéance de frais
            </h2>
            <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setTargetMode('student')}
                className={`px-3 py-1 cursor-pointer ${
                  targetMode === 'student' ? 'bg-[#2563EB] text-white' : 'bg-white text-slate-600'
                }`}
              >
                Par élève
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('class')}
                className={`px-3 py-1 cursor-pointer ${
                  targetMode === 'class' ? 'bg-[#2563EB] text-white' : 'bg-white text-slate-600'
                }`}
              >
                Par classe
              </button>
            </div>
          </div>

          <form onSubmit={handleCreateCharge} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {targetMode === 'student' ? (
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Élève *</span>
                <select
                  required
                  value={chargeStudentId}
                  onChange={(e) => setChargeStudentId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Choisir un élève</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.last_name} {s.first_name} ({s.student_code})
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="space-y-1">
                <span className="font-medium text-slate-700">Classe *</span>
                <select
                  required
                  value={chargeClassId}
                  onChange={(e) => setChargeClassId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Choisir une classe</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.enrolled_count})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Modèle de frais</span>
              <select
                value={chargeFeeTypeId}
                onChange={(e) => {
                  const id = e.target.value;
                  setChargeFeeTypeId(id);
                  const found = feeTypes.find((f) => f.id === id);
                  if (found) {
                    setChargeLabel(found.name);
                    setChargeAmount(found.default_amount);
                  }
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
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
              <span className="font-medium text-slate-700">Échéance *</span>
              <input
                type="date"
                required
                value={chargeDueDate}
                onChange={(e) => setChargeDueDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Libellé échéance *</span>
              <input
                type="text"
                required
                value={chargeLabel}
                onChange={(e) => setChargeLabel(e.target.value)}
                placeholder="Ex: Mensualité Octobre"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Montant brut ({currency})</span>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={chargeAmount}
                onChange={(e) => setChargeAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700">Remise ({currency})</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={chargeDiscount}
                onChange={(e) => setChargeDiscount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </label>

            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={busy || !activeYearId}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Créer l’échéance</span>
              </button>
            </div>
          </form>
        </section>
        )}
      </div>
      )}

      {/* Liste des échéances & Encaissements */}
      {showChargesTable && (
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#2563EB]" />
            <span>Échéances & Soldes élèves ({visibleCharges.length})</span>
          </h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Tous statuts</option>
            <option value="unpaid">Impayés</option>
            <option value="partial">Partiels</option>
            <option value="paid">Soldés</option>
          </select>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement...</div>
        ) : visibleCharges.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucune échéance scolaire enregistrée.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Élève</th>
                  <th className="px-4 py-3 font-medium">Libellé</th>
                  <th className="px-4 py-3 font-medium">Échéance</th>
                  <th className="px-4 py-3 font-medium">Net dû</th>
                  <th className="px-4 py-3 font-medium">Payé</th>
                  <th className="px-4 py-3 font-medium">Reste</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-6 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleCharges.map((ch) => {
                  const remaining = Math.max(0, Math.round((ch.net_amount - ch.paid_amount) * 100) / 100);
                  return (
                    <tr key={ch.id} className="hover:bg-slate-50/60">
                      <td className="px-6 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {ch.last_name} {ch.first_name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">{ch.student_code}</p>
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800">{ch.label}</td>
                      <td className="px-4 py-3.5 font-mono text-slate-500">{ch.due_date}</td>
                      <td className="px-4 py-3.5 font-mono tabular-nums">
                        {ch.net_amount.toLocaleString('fr-FR')} {currency}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-emerald-700 tabular-nums">
                        {ch.paid_amount.toLocaleString('fr-FR')} {currency}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold text-slate-900 tabular-nums">
                        {remaining.toLocaleString('fr-FR')} {currency}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`font-medium ${
                            ch.status === 'paid'
                              ? 'text-emerald-700'
                              : ch.status === 'partial'
                              ? 'text-amber-700'
                              : ch.status === 'cancelled'
                              ? 'text-slate-400'
                              : 'text-red-700'
                          }`}
                        >
                          {CHARGE_STATUS_LABELS[ch.status] || ch.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        {remaining > 0 && ch.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget(ch);
                              setPayAmount(remaining);
                            }}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                          >
                            Encaisser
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
      )}

      {/* Derniers reçus émis */}
      {showPaymentsSection && visiblePayments.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#2563EB]" />
              <span>Derniers paiements & Reçus numérotés ({visiblePayments.length})</span>
            </h3>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {visiblePayments.slice(0, 20).map((p) => (
              <div key={p.id} className="px-6 py-3 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    {p.receipt_number} · {p.last_name} {p.first_name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {p.payment_date} · {p.payment_method} · Par {p.recorded_by_name}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-mono font-bold text-emerald-700">
                    +{p.amount.toLocaleString('fr-FR')} {currency}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const d = await schoolAppApi.getReceipt(p.id);
                      setReceiptModal(d);
                    }}
                    className="text-[#2563EB] hover:underline font-medium cursor-pointer"
                  >
                    Voir reçu
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Modale encaissement */}
      {payTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRecordPayment}
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Enregistrer un encaissement
              </h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-600">
              {payTarget.last_name} {payTarget.first_name} · <strong>{payTarget.label}</strong>
            </p>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Montant encaissé ({currency})</span>
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Mode de règlement</span>
              <select
                value={payMethod}
                onChange={(e) =>
                  setPayMethod(e.target.value as 'especes' | 'virement' | 'cheque' | 'carte')
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="especes">Espèces</option>
                <option value="virement">Virement bancaire</option>
                <option value="cheque">Chèque</option>
                <option value="carte">Carte bancaire</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Référence (N° chèque / virement)</span>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-3 py-2 bg-slate-100 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
              >
                Valider & Générer le reçu
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Reçu Imprimable */}
      {receiptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-8 space-y-5 text-xs">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-display font-bold text-slate-900">
                  {receiptModal.school.name}
                </h3>
                <p className="text-slate-500">
                  {receiptModal.school.address || receiptModal.school.city} ·{' '}
                  {receiptModal.school.phone}
                </p>
              </div>
              <div className="text-right font-mono">
                <p className="font-bold text-slate-900">
                  REÇU {receiptModal.receipt.receipt_number}
                </p>
                <p className="text-[11px] text-slate-500">
                  {new Date(receiptModal.receipt.issued_at).toLocaleDateString('fr-FR')}
                </p>
              </div>
            </div>

            <div className="space-y-2 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <p>
                <span className="text-slate-500">Élève :</span>{' '}
                <strong>
                  {receiptModal.receipt.first_name} {receiptModal.receipt.last_name}
                </strong>{' '}
                ({receiptModal.receipt.student_code})
              </p>
              <p>
                <span className="text-slate-500">Année scolaire :</span>{' '}
                {receiptModal.receipt.academic_year_name}
              </p>
              <p>
                <span className="text-slate-500">Frais concerné :</span>{' '}
                {receiptModal.receipt.charge_label}
              </p>
              <p>
                <span className="text-slate-500">Montant encaissé :</span>{' '}
                <strong className="font-mono text-emerald-700">
                  {receiptModal.receipt.amount.toLocaleString('fr-FR')} {currency}
                </strong>{' '}
                ({receiptModal.receipt.payment_method})
              </p>
              <p>
                <span className="text-slate-500">Reste à régler sur cette échéance :</span>{' '}
                <span className="font-mono">
                  {Math.max(
                    0,
                    receiptModal.receipt.net_amount - receiptModal.receipt.paid_amount
                  ).toLocaleString('fr-FR')}{' '}
                  {currency}
                </span>
              </p>
              <p className="text-[11px] text-slate-500 pt-1">
                Établi par : {receiptModal.receipt.issued_by_name}
              </p>
            </div>

            <div className="flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="inline-flex items-center gap-1 px-4 py-2 bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Fermer</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
