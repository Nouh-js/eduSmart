import { useCallback, useEffect, useState } from 'react';
import { CreditCard, FileText, Printer, Receipt } from 'lucide-react';
import { financeApi } from '../../../services/financeApi';
import { schoolAppApi } from '../../../services/schoolAppApi';
import {
  PAYMENT_METHOD_LABELS,
  type EnrichedChargeItem,
  type EnrichedPaymentItem,
  type FinancialSettingsRecord,
  type StudentFinancialStatementResponse,
} from '../../../types/finance';
import type { AcademicYearItem, SchoolClassItem, StudentListItem } from '../../../types/schoolApp';
import {
  PaymentCaptureModal,
  ReceiptPrintModal,
  StudentStatementModal,
  type PrintableReceiptData,
} from './FinanceModals';

interface FinancePaymentsReceiptsTabProps {
  mode: 'payments' | 'receipts';
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  currency: string;
  initialStudentQuery?: string;
  onRefreshParent: () => Promise<void>;
}

export function FinancePaymentsReceiptsTab({
  mode,
  academicYears,
  classes,
  selectedYearId,
  currency,
  initialStudentQuery,
  onRefreshParent,
}: FinancePaymentsReceiptsTabProps) {
  const activeYearId =
    selectedYearId ||
    academicYears.find((y) => y.status === 'active')?.id ||
    academicYears[0]?.id ||
    '';

  const [openCharges, setOpenCharges] = useState<EnrichedChargeItem[]>([]);
  const [payments, setPayments] = useState<EnrichedPaymentItem[]>([]);
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [settings, setSettings] = useState<FinancialSettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialStudentQuery || '');
  const [classFilter, setClassFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [statementStudentId, setStatementStudentId] = useState('');

  const [payTarget, setPayTarget] = useState<EnrichedChargeItem | null>(null);
  const [receiptModal, setReceiptModal] = useState<PrintableReceiptData | null>(null);
  const [statementModal, setStatementModal] =
    useState<StudentFinancialStatementResponse | null>(null);

  useEffect(() => {
    if (typeof initialStudentQuery === 'string') setSearchQuery(initialStudentQuery);
  }, [initialStudentQuery]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [payRes, chRes, stuRes] = await Promise.all([
        financeApi.listPayments({
          academicYearId: activeYearId || 'all',
          classId: classFilter,
          paymentMethod: methodFilter,
          search: searchQuery,
        }),
        mode === 'payments'
          ? financeApi.listCharges({
              academicYearId: activeYearId || 'all',
              classId: classFilter,
              status: 'unpaid_or_partial',
              search: searchQuery,
            })
          : Promise.resolve(null),
        mode === 'receipts'
          ? schoolAppApi.listStudents({ page: 1, pageSize: 100 })
          : Promise.resolve(null),
      ]);
      setPayments(payRes.items);
      setSettings(payRes.settings);
      if (chRes) setOpenCharges(chRes.charges);
      if (stuRes) setStudents(stuRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [activeYearId, classFilter, methodFilter, searchQuery, mode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleOpenReceipt = async (paymentId: string) => {
    try {
      const d = await schoolAppApi.getReceipt(paymentId);
      setReceiptModal(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reçu introuvable.');
    }
  };

  const handleOpenStatement = async () => {
    if (!statementStudentId) return;
    setError(null);
    try {
      const stmt = await financeApi.getStudentStatement(
        statementStudentId,
        activeYearId || 'all'
      );
      setStatementModal(stmt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attestation indisponible.');
    }
  };

  const totalDisplayed = payments.reduce((s, p) => s + Number(p.amount), 0);

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {mode === 'payments' && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#2563EB]" />
                <span>Encaissement rapide — Échéances ouvertes ({openCharges.length})</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Sélectionnez une échéance pour enregistrer un règlement total ou partiel avec reçu
                immédiat.
              </p>
            </div>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un élève, code ELV..."
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white min-w-[220px]"
            />
          </div>

          {openCharges.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Aucune échéance ouverte ne correspond à votre recherche.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Élève</th>
                    <th className="px-4 py-2.5 font-medium">Échéance</th>
                    <th className="px-4 py-2.5 font-medium">Date limite</th>
                    <th className="px-4 py-2.5 font-medium">Reste à payer</th>
                    <th className="px-5 py-2.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {openCharges.slice(0, 50).map((ch) => (
                    <tr key={ch.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-2.5">
                        <span className="font-semibold text-slate-900">
                          {ch.last_name} {ch.first_name}
                        </span>{' '}
                        <span className="font-mono text-[11px] text-slate-500">
                          ({ch.student_code}{ch.class_name ? ` · ${ch.class_name}` : ''})
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-800">{ch.label}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-500">{ch.due_date}</td>
                      <td className="px-4 py-2.5 font-mono tabular-nums font-bold text-slate-900">
                        {ch.remaining_amount.toLocaleString('fr-FR')} {currency}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setPayTarget(ch)}
                          className="px-3 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md cursor-pointer"
                        >
                          Encaisser
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {mode === 'receipts' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#2563EB]" />
                <span>Attestation & Relevé financier annuel par élève</span>
              </h2>
              <p className="text-[11px] text-slate-500">
                Générez un relevé récapitulatif imprimable (frais facturés, remises, paiements et
                solde restant) pour les familles.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={statementStudentId}
              onChange={(e) => setStatementStudentId(e.target.value)}
              className="flex-1 min-w-[260px] px-3 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Sélectionner un élève...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.last_name} {s.first_name} ({s.student_code}
                  {s.current_class_name ? ` — ${s.current_class_name}` : ''})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!statementStudentId}
              onClick={() => void handleOpenStatement()}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-40"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Éditer le relevé annuel</span>
            </button>
          </div>
        </section>
      )}

      {/* Registre des paiements & reçus */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#2563EB]" />
              <span>
                {mode === 'receipts'
                  ? `Registre des reçus numérotés (${payments.length})`
                  : `Historique des paiements encaissés (${payments.length})`}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              Total affiché : {totalDisplayed.toLocaleString('fr-FR')} {currency}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="N° reçu, élève, référence..."
              className="px-3 py-1.5 border border-slate-200 rounded-lg bg-slate-50 focus:bg-white min-w-[200px]"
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
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Tous modes</option>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement des paiements...</div>
        ) : payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucun paiement ou reçu enregistré sur ces filtres.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3 font-medium">N° Reçu</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Élève / Classe</th>
                  <th className="px-4 py-3 font-medium">Échéance</th>
                  <th className="px-4 py-3 font-medium">Mode & Réf.</th>
                  <th className="px-4 py-3 font-medium">Montant</th>
                  <th className="px-5 py-3 font-medium text-right">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-mono font-bold text-slate-900">
                      {p.receipt_number || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">{p.payment_date}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {p.last_name} {p.first_name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {p.student_code}
                        {p.class_name ? ` · ${p.class_name}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{p.charge_label}</td>
                    <td className="px-4 py-3 text-slate-600">
                      <p>{PAYMENT_METHOD_LABELS[p.payment_method] || p.payment_method}</p>
                      {p.reference && (
                        <p className="font-mono text-[11px] text-slate-400">{p.reference}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums font-bold text-emerald-700">
                      +{p.amount.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleOpenReceipt(p.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#2563EB] hover:bg-blue-50 rounded-md cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Voir / Imprimer</span>
                      </button>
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

      {statementModal && (
        <StudentStatementModal
          statement={statementModal}
          currency={currency}
          onClose={() => setStatementModal(null)}
        />
      )}
    </div>
  );
}
