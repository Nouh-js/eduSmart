import { useEffect, useState } from 'react';
import { CheckCircle2, History, Save, ShieldAlert } from 'lucide-react';
import { documentsApi } from '../../../services/documentsApi';
import type {
  DocumentAuditLogItem,
  DocumentSettingsRecord,
  DocumentTypeDefinition,
} from '../../../types/documents';
import type { SchoolRole } from '../../../types/saas';
import { ModuleSectionCard } from '../ui/SchoolUiPrimitives';
import { formatDocDateTime } from './DocumentsShared';

interface DocumentSettingsTabProps {
  settings: DocumentSettingsRecord | null;
  catalog: DocumentTypeDefinition[];
  schoolRole: SchoolRole;
  onSaved: (next: DocumentSettingsRecord) => void;
}

export function DocumentSettingsTab({
  settings,
  catalog,
  schoolRole,
  onSaved,
}: DocumentSettingsTabProps) {
  const isDirection = schoolRole === 'direction';
  const [form, setForm] = useState<DocumentSettingsRecord | null>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<DocumentAuditLogItem[]>([]);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    void documentsApi
      .listAuditLogs(60)
      .then((res) => setAuditLogs(res.items))
      .catch(() => {});
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !isDirection) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const updated = await documentsApi.updateSettings(form);
      onSaved(updated);
      setSavedNotice(true);
      const logs = await documentsApi.listAuditLogs(60);
      setAuditLogs(logs.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’enregistrer les paramètres.');
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement des paramètres documentaires...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ModuleSectionCard
        title="Paramètres de numérotation, en-têtes & gouvernance documentaire"
        subtitle="Configurez les préfixes par type de document, les règles de validation Direction, les demandes portails et la durée d’archivage."
      >
        {!isDirection && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Lecture seule : seule la Direction peut modifier les règles de validation et de
              numérotation.
            </span>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Paramètres documentaires enregistrés.</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Format de référence unique
              </label>
              <input
                type="text"
                disabled={!isDirection}
                value={form.referenceFormat}
                onChange={(e) => setForm({ ...form, referenceFormat: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Variables obligatoires : {`{PREFIX}`}, {`{YEAR}`}, {`{SEQ}`}
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Signataire affiché par défaut
              </label>
              <input
                type="text"
                disabled={!isDirection}
                value={form.directorName}
                onChange={(e) => setForm({ ...form, directorName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Fonction du signataire
              </label>
              <input
                type="text"
                disabled={!isDirection}
                value={form.directorTitle}
                onChange={(e) => setForm({ ...form, directorTitle: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                En-tête institutionnel par défaut
              </label>
              <input
                type="text"
                disabled={!isDirection}
                value={form.headerLine}
                onChange={(e) => setForm({ ...form, headerLine: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Pied de page par défaut
              </label>
              <input
                type="text"
                disabled={!isDirection}
                value={form.footerLine}
                onChange={(e) => setForm({ ...form, footerLine: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Libellé zone cachet physique
              </label>
              <input
                type="text"
                disabled={!isDirection}
                value={form.stampLabel}
                onChange={(e) => setForm({ ...form, stampLabel: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Durée de conservation (jours)
              </label>
              <input
                type="number"
                min={90}
                max={36500}
                disabled={!isDirection}
                value={form.retentionDays}
                onChange={(e) =>
                  setForm({ ...form, retentionDays: Number(e.target.value) || 1825 })
                }
                className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Mention bas de page (non-certification publique)
              </label>
              <input
                type="text"
                disabled={!isDirection}
                value={form.disclaimerText}
                onChange={(e) => setForm({ ...form, disclaimerText: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isDirection}
                checked={form.requireDirectionValidation}
                onChange={(e) =>
                  setForm({ ...form, requireDirectionValidation: e.target.checked })
                }
                className="rounded border-slate-300 text-[#2563EB]"
              />
              <span>Validation Direction obligatoire</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isDirection}
                checked={form.allowParentRequests}
                onChange={(e) => setForm({ ...form, allowParentRequests: e.target.checked })}
                className="rounded border-slate-300 text-[#2563EB]"
              />
              <span>Demandes Portail Parents</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isDirection}
                checked={form.allowTeacherDrafts}
                onChange={(e) => setForm({ ...form, allowTeacherDrafts: e.target.checked })}
                className="rounded border-slate-300 text-[#2563EB]"
              />
              <span>Brouillons Enseignants</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                disabled={!isDirection}
                checked={form.showStampBlock}
                onChange={(e) => setForm({ ...form, showStampBlock: e.target.checked })}
                className="rounded border-slate-300 text-[#2563EB]"
              />
              <span>Afficher bloc cachet PDF</span>
            </label>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] font-medium text-slate-600 mb-2">
              Préfixes par type de document (2 à 6 caractères)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {catalog.map((def) => (
                <div key={def.code} className="space-y-1">
                  <label className="block text-[10px] text-slate-500 truncate" title={def.label}>
                    {def.label}
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    disabled={!isDirection}
                    value={form.referencePrefixMap[def.code] || def.defaultPrefix}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        referencePrefixMap: {
                          ...form.referencePrefixMap,
                          [def.code]: e.target.value.toUpperCase(),
                        },
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md disabled:bg-slate-50"
                  />
                </div>
              ))}
            </div>
          </div>

          {isDirection && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Enregistrement...' : 'Enregistrer les paramètres'}</span>
              </button>
            </div>
          )}
        </form>
      </ModuleSectionCard>

      <ModuleSectionCard
        title="Journal d’audit documentaire"
        subtitle="Traçabilité complète des créations, modifications, validations, téléchargements PDF et archivages."
      >
        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            Aucune opération enregistrée pour le moment.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="py-2.5 flex items-start justify-between gap-4 text-xs"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <History className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 mr-1.5">
                        {log.action}
                      </span>
                      {log.details}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Par {log.actor_name} ({log.actor_role})
                    </p>
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 whitespace-nowrap">
                  {formatDocDateTime(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </ModuleSectionCard>
    </div>
  );
}
