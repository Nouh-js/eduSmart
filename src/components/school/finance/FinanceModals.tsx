import { useState, type FormEvent } from 'react';
import { History, Printer, X } from 'lucide-react';
import { schoolAppApi } from '../../../services/schoolAppApi';
import { financeApi } from '../../../services/financeApi';
import {
  COMPUTED_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  type ChargeHistoryEntry,
  type EnrichedChargeItem,
  type FinancialSettingsRecord,
  type PaymentMethod,
  type StudentFinancialStatementResponse,
} from '../../../types/finance';
import type { SchoolPaymentItem, SchoolSettingsData } from '../../../types/schoolApp';

export interface PrintableReceiptData {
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
}

export function PaymentCaptureModal({
  charge,
  currency,
  settings,
  onClose,
  onSuccess,
}: {
  charge: EnrichedChargeItem;
  currency: string;
  settings: FinancialSettingsRecord | null;
  onClose: () => void;
  onSuccess: (receipt: PrintableReceiptData) => void;
}) {
  const allowPartial = settings ? settings.allowPartialPayments : true;
  const enabledMethods: PaymentMethod[] =
    settings && settings.enabledPaymentMethods.length > 0
      ? settings.enabledPaymentMethods
      : ['especes', 'virement', 'cheque', 'carte'];

  const [amount, setAmount] = useState<number>(charge.remaining_amount);
  const [method, setMethod] = useState<PaymentMethod>(enabledMethods[0] || 'especes');
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const effectiveAmount = allowPartial ? amount : charge.remaining_amount;
      const res = await schoolAppApi.recordPayment({
        chargeId: charge.id,
        amount: effectiveAmount,
        paymentMethod: method,
        paymentDate,
        reference: reference || undefined,
      });
      const receipt = await schoolAppApi.getReceipt(res.paymentId);
      onSuccess(receipt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement du paiement.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 text-xs shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-display font-bold text-slate-900">
              Enregistrer un encaissement
            </h3>
            <p className="text-[11px] text-slate-500">
              {charge.last_name} {charge.first_name} ({charge.student_code})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Échéance :</span>
            <span className="font-semibold text-slate-900">{charge.label}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Solde restant dû :</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {charge.remaining_amount.toLocaleString('fr-FR')} {currency}
            </span>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Montant encaissé ({currency})</span>
            <input
              type="number"
              required
              min={0.01}
              max={charge.remaining_amount}
              step="0.01"
              disabled={!allowPartial}
              value={allowPartial ? amount : charge.remaining_amount}
              onChange={(e) => setAmount(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums disabled:bg-slate-100"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Date du paiement</span>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </label>
        </div>

        {!allowPartial && (
          <p className="text-[11px] text-amber-700">
            Les paiements partiels sont désactivés dans les paramètres financiers : règlement intégral
            requis.
          </p>
        )}

        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Mode de règlement</span>
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
          >
            {enabledMethods.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHOD_LABELS[m] || m}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Référence (N° chèque / virement / bordereau)</span>
          <input
            type="text"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Optionnel"
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Enregistrement...' : 'Valider & Générer le reçu'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ReceiptPrintModal({
  data,
  currency,
  footerNote,
  onClose,
}: {
  data: PrintableReceiptData;
  currency: string;
  footerNote?: string;
  onClose: () => void;
}) {
  const remainingAfter = Math.max(
    0,
    Math.round((data.receipt.net_amount - data.receipt.paid_amount) * 100) / 100
  );
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-8 space-y-5 text-xs shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900">
              {data.school.name}
            </h3>
            <p className="text-slate-500">
              {[data.school.address, data.school.city].filter(Boolean).join(', ')}
              {data.school.phone ? ` · ${data.school.phone}` : ''}
            </p>
          </div>
          <div className="text-right font-mono">
            <p className="font-bold text-slate-900">REÇU {data.receipt.receipt_number}</p>
            <p className="text-[11px] text-slate-500">
              {new Date(data.receipt.issued_at).toLocaleDateString('fr-FR')}
            </p>
          </div>
        </div>

        <div className="space-y-2 bg-slate-50 p-4 rounded-xl border border-slate-200">
          <p>
            <span className="text-slate-500">Élève :</span>{' '}
            <strong>
              {data.receipt.first_name} {data.receipt.last_name}
            </strong>{' '}
            <span className="font-mono text-slate-500">({data.receipt.student_code})</span>
          </p>
          <p>
            <span className="text-slate-500">Année scolaire :</span> {data.receipt.academic_year_name}
          </p>
          <p>
            <span className="text-slate-500">Frais concerné :</span> {data.receipt.charge_label}
          </p>
          <p>
            <span className="text-slate-500">Montant encaissé :</span>{' '}
            <strong className="font-mono tabular-nums text-emerald-700">
              {data.receipt.amount.toLocaleString('fr-FR')} {currency}
            </strong>{' '}
            ({PAYMENT_METHOD_LABELS[data.receipt.payment_method] || data.receipt.payment_method})
          </p>
          {data.receipt.reference && (
            <p>
              <span className="text-slate-500">Référence :</span>{' '}
              <span className="font-mono">{data.receipt.reference}</span>
            </p>
          )}
          <p>
            <span className="text-slate-500">Reste à régler sur cette échéance :</span>{' '}
            <span className="font-mono tabular-nums font-semibold">
              {remainingAfter.toLocaleString('fr-FR')} {currency}
            </span>
          </p>
          <p className="text-[11px] text-slate-500 pt-1">
            Établi par : {data.receipt.issued_by_name}
          </p>
        </div>

        {footerNote && (
          <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-3">{footerNote}</p>
        )}

        <div className="flex justify-end gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimer / PDF</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Fermer</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function StudentStatementModal({
  statement,
  currency,
  onClose,
}: {
  statement: StudentFinancialStatementResponse;
  currency: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full p-8 space-y-6 text-xs shadow-xl my-8">
        <div className="flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Relevé financier & Attestation de scolarité
            </p>
            <h3 className="text-lg font-display font-bold text-slate-900 mt-0.5">
              {statement.school.name}
            </h3>
            <p className="text-slate-500">
              {[statement.school.address, statement.school.city, statement.school.phone]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="text-right font-mono">
            <p className="font-semibold text-slate-900">
              Édité le {new Date(statement.generatedAt).toLocaleDateString('fr-FR')}
            </p>
            {statement.enrollment && (
              <p className="text-[11px] text-slate-500">
                Année : {statement.enrollment.academic_year_name}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
          <div className="space-y-1">
            <p className="text-[11px] text-slate-500 uppercase font-semibold">Élève</p>
            <p className="font-bold text-slate-900 text-sm">
              {statement.student.last_name} {statement.student.first_name}
            </p>
            <p className="font-mono text-slate-600">
              Matricule : {statement.student.student_code}
              {statement.enrollment ? ` · Classe : ${statement.enrollment.class_name}` : ''}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-[11px] text-slate-500 uppercase font-semibold">Responsable légal</p>
            {statement.guardian ? (
              <>
                <p className="font-semibold text-slate-900">
                  {statement.guardian.full_name} ({statement.guardian.relationship})
                </p>
                <p className="font-mono text-slate-600">
                  {statement.guardian.phone}
                  {statement.guardian.email ? ` · ${statement.guardian.email}` : ''}
                </p>
              </>
            ) : (
              <p className="text-slate-500">Non renseigné</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Total facturé net</p>
            <p className="font-mono tabular-nums font-bold text-slate-900 text-sm mt-0.5">
              {statement.totals.totalBilled.toLocaleString('fr-FR')} {currency}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Total remises</p>
            <p className="font-mono tabular-nums font-bold text-slate-700 text-sm mt-0.5">
              {statement.totals.totalDiscount.toLocaleString('fr-FR')} {currency}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Total réglé</p>
            <p className="font-mono tabular-nums font-bold text-emerald-700 text-sm mt-0.5">
              {statement.totals.totalPaid.toLocaleString('fr-FR')} {currency}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">Solde restant</p>
            <p
              className={`font-mono tabular-nums font-bold text-sm mt-0.5 ${
                statement.totals.totalRemaining > 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {statement.totals.totalRemaining.toLocaleString('fr-FR')} {currency}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="font-display font-bold text-slate-900">Détail des échéances</h4>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 font-medium">Libellé</th>
                  <th className="px-3 py-2 font-medium">Échéance</th>
                  <th className="px-3 py-2 font-medium">Net dû</th>
                  <th className="px-3 py-2 font-medium">Réglé</th>
                  <th className="px-3 py-2 font-medium">Reste</th>
                  <th className="px-3 py-2 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {statement.charges.map((ch) => (
                  <tr key={ch.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">{ch.label}</td>
                    <td className="px-3 py-2 font-mono text-slate-500">{ch.due_date}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {ch.net_amount.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums text-emerald-700">
                      {ch.paid_amount.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums font-semibold">
                      {ch.remaining_amount.toLocaleString('fr-FR')} {currency}
                    </td>
                    <td className="px-3 py-2">
                      {COMPUTED_STATUS_LABELS[ch.computed_status] || ch.computed_status}
                    </td>
                  </tr>
                ))}
                {statement.charges.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-slate-500">
                      Aucune échéance enregistrée sur cette période.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {statement.payments.length > 0 && (
          <div className="space-y-2">
            <h4 className="font-display font-bold text-slate-900">Historique des règlements</h4>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-medium">N° Reçu</th>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Échéance</th>
                    <th className="px-3 py-2 font-medium">Mode</th>
                    <th className="px-3 py-2 font-medium text-right">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statement.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                        {p.receipt_number || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-500">{p.payment_date}</td>
                      <td className="px-3 py-2 text-slate-700">{p.charge_label}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {PAYMENT_METHOD_LABELS[p.payment_method] || p.payment_method}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {p.amount.toLocaleString('fr-FR')} {currency}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimer / PDF</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChargeEditPostponeModal({
  charge,
  currency,
  onClose,
  onSaved,
}: {
  charge: EnrichedChargeItem;
  currency: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [label, setLabel] = useState(charge.label);
  const [dueDate, setDueDate] = useState(charge.due_date);
  const [postponedReason, setPostponedReason] = useState(charge.postponed_reason || '');
  const [baseAmount, setBaseAmount] = useState(charge.base_amount);
  const [discountAmount, setDiscountAmount] = useState(charge.discount_amount);
  const [discountReason, setDiscountReason] = useState(charge.discount_reason || '');
  const [notes, setNotes] = useState(charge.notes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dateChanged = dueDate !== charge.due_date;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await financeApi.editOrPostponeCharge(charge.id, {
        label,
        dueDate,
        postponedReason: dateChanged ? postponedReason || 'Report administratif' : undefined,
        baseAmount: charge.paid_amount === 0 ? baseAmount : undefined,
        discountAmount,
        discountReason: discountReason || null,
        notes: notes || null,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-display font-bold text-slate-900">
              Modifier ou reporter l’échéance
            </h3>
            <p className="text-[11px] text-slate-500">
              {charge.last_name} {charge.first_name} ({charge.student_code})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800">
            {error}
          </div>
        )}

        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Libellé de l’échéance</span>
          <input
            type="text"
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Date d’échéance</span>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Motif du report</span>
            <input
              type="text"
              value={postponedReason}
              onChange={(e) => setPostponedReason(e.target.value)}
              placeholder={dateChanged ? 'Ex: Accord direction' : 'Inchangé'}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Montant brut ({currency})</span>
            <input
              type="number"
              min={1}
              step="0.01"
              disabled={charge.paid_amount > 0}
              value={baseAmount}
              onChange={(e) => setBaseAmount(Number(e.target.value) || 0)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-100"
            />
          </label>
          <label className="block space-y-1">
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
        </div>

        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Motif de la remise (bourse, fratrie...)</span>
          <input
            type="text"
            value={discountReason}
            onChange={(e) => setDiscountReason(e.target.value)}
            placeholder="Optionnel"
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Notes internes</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
        </label>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="text-slate-600">
            Nouveau net :{' '}
            <strong className="font-mono text-slate-900">
              {Math.max(0, baseAmount - discountAmount).toLocaleString('fr-FR')} {currency}
            </strong>
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function ChargeHistoryModal({
  chargeLabel,
  items,
  onClose,
}: {
  chargeLabel: string;
  items: ChargeHistoryEntry[];
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#2563EB]" />
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900">
                Historique de l’échéance
              </h3>
              <p className="text-[11px] text-slate-500">{chargeLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {items.length === 0 ? (
            <p className="py-6 text-center text-slate-500">Aucun événement enregistré.</p>
          ) : (
            items.map((item) => (
              <div key={item.id} className="py-3 space-y-1">
                <p className="font-medium text-slate-900">{item.details}</p>
                <p className="text-[11px] text-slate-500">
                  Par {item.actor_name} ·{' '}
                  <span className="font-mono">
                    {new Date(item.created_at).toLocaleString('fr-FR')}
                  </span>
                </p>
              </div>
            ))
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
