import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Lock, SlidersHorizontal } from 'lucide-react';
import { financeApi } from '../../../services/financeApi';
import {
  PAYMENT_METHOD_LABELS,
  type FinancialSettingsRecord,
  type PaymentMethod,
} from '../../../types/finance';
import type { SchoolRole } from '../../../types/saas';

interface FinanceSettingsTabProps {
  schoolRole: SchoolRole;
  onRefreshParent: () => Promise<void>;
}

const ALL_METHODS: PaymentMethod[] = ['especes', 'virement', 'cheque', 'carte'];

export function FinanceSettingsTab({ schoolRole, onRefreshParent }: FinanceSettingsTabProps) {
  const canEdit = schoolRole === 'direction';
  const [settings, setSettings] = useState<FinancialSettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await financeApi.getSettings();
      setSettings(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des paramètres.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const toggleMethod = (method: PaymentMethod) => {
    if (!settings || !canEdit) return;
    const exists = settings.enabledPaymentMethods.includes(method);
    const next = exists
      ? settings.enabledPaymentMethods.filter((m) => m !== method)
      : [...settings.enabledPaymentMethods, method];
    if (next.length === 0) return;
    setSettings({ ...settings, enabledPaymentMethods: next });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings || !canEdit) return;
    setBusy(true);
    setError(null);
    setSavedNotice(null);
    try {
      const updated = await financeApi.updateSettings({
        currency: settings.currency,
        receiptPrefix: settings.receiptPrefix,
        defaultDueDay: settings.defaultDueDay,
        graceDaysBeforeOverdue: settings.graceDaysBeforeOverdue,
        allowPartialPayments: settings.allowPartialPayments,
        defaultSchoolMonths: settings.defaultSchoolMonths,
        lateFeePercent: settings.lateFeePercent,
        receiptFooterNote: settings.receiptFooterNote,
        reminderTemplateSubject: settings.reminderTemplateSubject,
        reminderTemplateBody: settings.reminderTemplateBody,
        enabledPaymentMethods: settings.enabledPaymentMethods,
      });
      setSettings(updated);
      setSavedNotice('Paramètres financiers enregistrés et synchronisés avec l’établissement.');
      await onRefreshParent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement des paramètres financiers...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 text-xs">
      {!canEdit && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Consultation uniquement : la modification des règles financières est réservée au profil
            Direction.
          </span>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900">
          {savedNotice}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <SlidersHorizontal className="w-4 h-4 text-[#2563EB]" />
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900">
              Règles financières & Facturation scolaire
            </h2>
            <p className="text-[11px] text-slate-500">
              Ces paramètres pilotent la devise, la numérotation des reçus, les délais de retard et
              les paiements partiels.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Devise principale</span>
            <input
              type="text"
              required
              disabled={!canEdit}
              maxLength={8}
              value={settings.currency}
              onChange={(e) => setSettings({ ...settings, currency: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Préfixe des reçus numérotés</span>
            <input
              type="text"
              required
              disabled={!canEdit}
              maxLength={8}
              value={settings.receiptPrefix}
              onChange={(e) =>
                setSettings({ ...settings, receiptPrefix: e.target.value.toUpperCase() })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Jour d’échéance par défaut (1–28)</span>
            <input
              type="number"
              min={1}
              max={28}
              disabled={!canEdit}
              value={settings.defaultDueDay}
              onChange={(e) =>
                setSettings({ ...settings, defaultDueDay: Number(e.target.value) || 5 })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Délai de tolérance avant retard (jours)</span>
            <input
              type="number"
              min={0}
              max={60}
              disabled={!canEdit}
              value={settings.graceDaysBeforeOverdue}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  graceDaysBeforeOverdue: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Mois de scolarité par défaut (1–12)</span>
            <input
              type="number"
              min={1}
              max={12}
              disabled={!canEdit}
              value={settings.defaultSchoolMonths}
              onChange={(e) =>
                setSettings({ ...settings, defaultSchoolMonths: Number(e.target.value) || 10 })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono disabled:bg-slate-50"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Paiements partiels</span>
            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={settings.allowPartialPayments}
                onChange={(e) =>
                  setSettings({ ...settings, allowPartialPayments: e.target.checked })
                }
              />
              <span className="text-slate-700">Autoriser les acomptes / règlements partiels</span>
            </div>
          </label>
        </div>

        <div className="space-y-2">
          <span className="font-medium text-slate-700 block">Modes de règlement acceptés</span>
          <div className="flex flex-wrap gap-3">
            {ALL_METHODS.map((m) => (
              <label
                key={m}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={settings.enabledPaymentMethods.includes(m)}
                  onChange={() => toggleMethod(m)}
                />
                <span>{PAYMENT_METHOD_LABELS[m]}</span>
              </label>
            ))}
          </div>
        </div>

        <label className="block space-y-1">
          <span className="font-medium text-slate-700">Mention légale en pied de reçu</span>
          <input
            type="text"
            disabled={!canEdit}
            value={settings.receiptFooterNote}
            onChange={(e) => setSettings({ ...settings, receiptFooterNote: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
          />
        </label>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Objet par défaut des relances</span>
            <input
              type="text"
              disabled={!canEdit}
              value={settings.reminderTemplateSubject}
              onChange={(e) =>
                setSettings({ ...settings, reminderTemplateSubject: e.target.value })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Modèle de message de relance</span>
            <textarea
              rows={4}
              disabled={!canEdit}
              value={settings.reminderTemplateBody}
              onChange={(e) => setSettings({ ...settings, reminderTemplateBody: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </label>
        </div>

        {canEdit && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-400">
              {settings.updatedByName
                ? `Dernière modification par ${settings.updatedByName} le ${new Date(
                    settings.updatedAt
                  ).toLocaleDateString('fr-FR')}`
                : 'Configuration initiale par défaut'}
            </span>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{busy ? 'Enregistrement...' : 'Enregistrer les paramètres'}</span>
            </button>
          </div>
        )}
      </section>
    </form>
  );
}
