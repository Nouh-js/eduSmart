import { useCallback, useEffect, useState } from 'react';
import { CreditCard, Printer, Receipt, X } from 'lucide-react';
import { parentPortalApi } from '../../services/portalApi';
import type { ParentFinanceResponse, ParentReceiptDetailResponse } from '../../types/portal';

interface ParentFinanceViewProps {
  studentId: string;
  selectedYearId: string;
}

const CHARGE_STATUS_LABELS: Record<string, { label: string; colorClass: string }> = {
  paid: { label: 'Réglée', colorClass: 'text-emerald-700' },
  partial: { label: 'Partielle', colorClass: 'text-amber-700' },
  unpaid: { label: 'À régler', colorClass: 'text-red-700' },
};

export function ParentFinanceView({
  studentId,
  selectedYearId,
}: ParentFinanceViewProps) {
  const [data, setData] = useState<ParentFinanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<ParentReceiptDetailResponse | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);

  const load = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await parentPortalApi.getFinance(studentId, selectedYearId || undefined);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement financier impossible.');
    } finally {
      setLoading(false);
    }
  }, [studentId, selectedYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOpenReceipt = async (paymentId: string) => {
    setLoadingReceipt(true);
    setError(null);
    try {
      const res = await parentPortalApi.getReceiptDetail(paymentId);
      setReceiptModal(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger le reçu.');
    } finally {
      setLoadingReceipt(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement du suivi de scolarité...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
        {error}
      </div>
    );
  }

  const currency = data?.currency || 'MAD';

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {data && (
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
            <p className="text-xs text-slate-500">Total facturé (scolarité)</p>
            <p className="text-2xl font-display font-bold text-slate-900 font-mono tabular-nums">
              {data.totals.totalBilled.toLocaleString('fr-FR')} {currency}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
            <p className="text-xs text-slate-500">Montant payé</p>
            <p className="text-2xl font-display font-bold text-emerald-700 font-mono tabular-nums">
              {data.totals.totalPaid.toLocaleString('fr-FR')} {currency}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
            <p className="text-xs text-slate-500">Reste à régler</p>
            <p className="text-2xl font-display font-bold text-[#2563EB] font-mono tabular-nums">
              {data.totals.remainingAmount.toLocaleString('fr-FR')} {currency}
            </p>
            <p className="text-[11px] text-slate-500">
              {data.totals.openChargesCount} échéance(s) ouverte(s)
            </p>
          </div>
        </section>
      )}

      {/* Échéances */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#2563EB]" />
            <span>Échéances & Frais de scolarité ({data?.charges.length || 0})</span>
          </h2>
        </div>

        {!data || data.charges.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucune échéance de scolarité enregistrée pour cet enfant.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Libellé</th>
                  <th className="px-4 py-3 font-medium">Année</th>
                  <th className="px-4 py-3 font-medium">Échéance</th>
                  <th className="px-4 py-3 font-medium text-right">Net à payer</th>
                  <th className="px-4 py-3 font-medium text-right">Payé</th>
                  <th className="px-4 py-3 font-medium text-right">Reste</th>
                  <th className="px-6 py-3 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.charges.map((c) => {
                  const st = CHARGE_STATUS_LABELS[c.status] || {
                    label: c.status,
                    colorClass: 'text-slate-600',
                  };
                  const rem = Math.max(0, c.net_amount - c.paid_amount);
                  return (
                    <tr key={c.id}>
                      <td className="px-6 py-3 font-semibold text-slate-900">{c.label}</td>
                      <td className="px-4 py-3 text-slate-600">{c.academic_year_name}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{c.due_date}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {c.net_amount.toLocaleString('fr-FR')} {currency}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-700 tabular-nums">
                        {c.paid_amount.toLocaleString('fr-FR')} {currency}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {rem.toLocaleString('fr-FR')} {currency}
                      </td>
                      <td className={`px-6 py-3 font-medium ${st.colorClass}`}>{st.label}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Paiements & Reçus */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#2563EB]" />
            <span>Historique des paiements & Reçus ({data?.payments.length || 0})</span>
          </h3>
        </div>
        {!data || data.payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucun règlement enregistré pour le moment.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">N° Reçu</th>
                  <th className="px-4 py-3 font-medium">Frais</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Mode</th>
                  <th className="px-4 py-3 font-medium text-right">Montant</th>
                  <th className="px-6 py-3 font-medium text-right">Reçu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-6 py-3 font-mono font-semibold text-slate-900">
                      {p.receipt_number || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-800">{p.charge_label}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{p.payment_date}</td>
                    <td className="px-4 py-3 text-slate-600 capitalize">{p.payment_method}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                      {p.amount.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        disabled={loadingReceipt}
                        onClick={() => void handleOpenReceipt(p.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>Voir le reçu</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {receiptModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-5 text-xs">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <p className="text-[11px] font-mono text-slate-500">
                  REÇU DE PAIEMENT N° {receiptModal.receipt.receipt_number}
                </p>
                <h3 className="text-base font-display font-bold text-slate-900 mt-0.5">
                  {receiptModal.school.name}
                </h3>
                {receiptModal.school.city && (
                  <p className="text-slate-500">{receiptModal.school.city}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer print:hidden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-100 rounded-xl p-4">
              <div>
                <p className="text-[11px] text-slate-500">Élève</p>
                <p className="font-semibold text-slate-900">
                  {receiptModal.receipt.last_name} {receiptModal.receipt.first_name}
                </p>
                <p className="font-mono text-[11px] text-slate-500">
                  {receiptModal.receipt.student_code}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Année scolaire</p>
                <p className="font-semibold text-slate-900">
                  {receiptModal.receipt.academic_year_name}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Libellé du frais</p>
                <p className="font-medium text-slate-900">{receiptModal.receipt.charge_label}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Date & mode de règlement</p>
                <p className="font-mono text-slate-900">
                  {receiptModal.receipt.payment_date} · {receiptModal.receipt.payment_method}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-b border-slate-100 py-3">
              <span className="font-semibold text-slate-700">Montant réglé sur ce reçu</span>
              <span className="text-lg font-display font-bold text-emerald-700 font-mono tabular-nums">
                {receiptModal.receipt.amount.toLocaleString('fr-FR')} {currency}
              </span>
            </div>

            <p className="text-[11px] text-slate-500">
              Émis par {receiptModal.receipt.issued_by_name} le{' '}
              {new Date(receiptModal.receipt.issued_at).toLocaleString('fr-FR')}
            </p>

            <div className="flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setReceiptModal(null)}
                className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer le reçu</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
