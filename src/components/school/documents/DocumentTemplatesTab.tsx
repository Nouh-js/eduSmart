import { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  Star,
  X,
} from 'lucide-react';
import { documentsApi } from '../../../services/documentsApi';
import type {
  DocumentCategory,
  DocumentLanguage,
  DocumentLayoutStyle,
  DocumentTemplateItem,
  DocumentTypeDefinition,
  DynamicVariableHelpItem,
} from '../../../types/documents';
import type { SchoolRole } from '../../../types/saas';
import { ModuleSectionCard } from '../ui/SchoolUiPrimitives';
import { CATEGORY_LABELS, LANGUAGE_LABELS } from './DocumentsShared';

interface DocumentTemplatesTabProps {
  templates: DocumentTemplateItem[];
  catalog: DocumentTypeDefinition[];
  variablesHelp: DynamicVariableHelpItem[];
  schoolRole: SchoolRole;
  onRefresh: () => Promise<void>;
}

interface TemplateFormState {
  id?: string;
  documentType: string;
  name: string;
  description: string;
  subjectTemplate: string;
  headerText: string;
  bodyTemplate: string;
  footerText: string;
  language: DocumentLanguage;
  layoutStyle: DocumentLayoutStyle;
  showLogo: boolean;
  showSignatureBlock: boolean;
  signatureLabel: string;
  signatoryName: string;
  stampLabel: string;
  showStampPlaceholder: boolean;
  isDefault: boolean;
}

export function DocumentTemplatesTab({
  templates,
  catalog,
  variablesHelp,
  schoolRole,
  onRefresh,
}: DocumentTemplatesTabProps) {
  const isDirection = schoolRole === 'direction';
  const [categoryFilter, setCategoryFilter] = useState<DocumentCategory | 'all'>('all');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<TemplateFormState>({
    documentType: catalog[0]?.code || 'attestation_scolarite',
    name: '',
    description: '',
    subjectTemplate: '',
    headerText: '',
    bodyTemplate: '',
    footerText: '',
    language: 'fr',
    layoutStyle: 'institutionnel',
    showLogo: true,
    showSignatureBlock: true,
    signatureLabel: 'Signature autorisée',
    signatoryName: '',
    stampLabel: 'Cachet de l’établissement',
    showStampPlaceholder: true,
    isDefault: false,
  });

  const visibleTemplates = useMemo(() => {
    return templates.filter((t) => {
      if (!includeArchived && t.status === 'archived') return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      return true;
    });
  }, [templates, includeArchived, categoryFilter]);

  const openCreateModal = () => {
    const firstType = catalog[0];
    setError(null);
    setForm({
      documentType: firstType?.code || 'attestation_scolarite',
      name: '',
      description: '',
      subjectTemplate: `${firstType?.label || 'Document'} — {{nom_etablissement}}`,
      headerText: '{{nom_etablissement}} — {{ville_etablissement}}',
      bodyTemplate:
        'La Direction de {{nom_etablissement}} atteste que {{nom_complet_eleve}} ({{matricule}}) pour l’année {{annee_scolaire}}...',
      footerText: '{{adresse_etablissement}} · {{telephone_etablissement}}',
      language: 'fr',
      layoutStyle: 'institutionnel',
      showLogo: true,
      showSignatureBlock: true,
      signatureLabel: 'Signature autorisée',
      signatoryName: '',
      stampLabel: 'Cachet de l’établissement',
      showStampPlaceholder: true,
      isDefault: false,
    });
    setModalOpen(true);
  };

  const openEditModal = (tpl: DocumentTemplateItem) => {
    setError(null);
    setForm({
      id: tpl.id,
      documentType: tpl.document_type,
      name: tpl.name,
      description: tpl.description || '',
      subjectTemplate: tpl.subject_template,
      headerText: tpl.header_text || '',
      bodyTemplate: tpl.body_template,
      footerText: tpl.footer_text || '',
      language: tpl.language,
      layoutStyle: tpl.layout_style,
      showLogo: tpl.show_logo === 1,
      showSignatureBlock: tpl.show_signature_block === 1,
      signatureLabel: tpl.signature_label || 'Signature autorisée',
      signatoryName: tpl.signatory_name || '',
      stampLabel: tpl.stamp_label || 'Cachet de l’établissement',
      showStampPlaceholder: tpl.show_stamp_placeholder === 1,
      isDefault: tpl.is_default === 1,
    });
    setModalOpen(true);
  };

  const insertVariable = (key: string) => {
    setForm((prev) => ({
      ...prev,
      bodyTemplate: `${prev.bodyTemplate}${prev.bodyTemplate.endsWith(' ') || !prev.bodyTemplate ? '' : ' '}{{${key}}}`,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (form.id) {
        await documentsApi.updateTemplate(form.id, {
          name: form.name,
          description: form.description,
          subjectTemplate: form.subjectTemplate,
          headerText: form.headerText,
          bodyTemplate: form.bodyTemplate,
          footerText: form.footerText,
          language: form.language,
          layoutStyle: form.layoutStyle,
          showLogo: form.showLogo,
          showSignatureBlock: form.showSignatureBlock,
          signatureLabel: form.signatureLabel,
          signatoryName: form.signatoryName,
          stampLabel: form.stampLabel,
          showStampPlaceholder: form.showStampPlaceholder,
          isDefault: form.isDefault,
        });
      } else {
        await documentsApi.createTemplate({
          documentType: form.documentType,
          name: form.name,
          description: form.description,
          subjectTemplate: form.subjectTemplate,
          headerText: form.headerText,
          bodyTemplate: form.bodyTemplate,
          footerText: form.footerText,
          language: form.language,
          layoutStyle: form.layoutStyle,
          showLogo: form.showLogo,
          showSignatureBlock: form.showSignatureBlock,
          signatureLabel: form.signatureLabel,
          signatoryName: form.signatoryName,
          stampLabel: form.stampLabel,
          showStampPlaceholder: form.showStampPlaceholder,
          isDefault: form.isDefault,
        });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement du modèle.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (id: string) => {
    await documentsApi.duplicateTemplate(id);
    await onRefresh();
  };

  const handleSetDefault = async (id: string) => {
    await documentsApi.setDefaultTemplate(id);
    await onRefresh();
  };

  const handleToggleArchive = async (tpl: DocumentTemplateItem) => {
    await documentsApi.updateTemplate(tpl.id, {
      status: tpl.status === 'archived' ? 'active' : 'archived',
    });
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <ModuleSectionCard
        title="Modèles de documents administratifs configurables"
        subtitle="Ces modèles sont configurables par l’établissement (non certifiés officiellement par un ministère). La Direction peut personnaliser le texte, les variables, les langues et la mise en page."
        action={
          isDirection ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouveau modèle</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">
              Modification réservée à la Direction
            </span>
          )
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'eleve', 'administratif', 'enseignant'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {cat === 'all' ? 'Toutes catégories' : CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-slate-300 text-[#2563EB]"
            />
            <span>Afficher les modèles archivés</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleTemplates.map((tpl) => {
            const typeDef = catalog.find((c) => c.code === tpl.document_type);
            return (
              <div
                key={tpl.id}
                className={`rounded-xl border p-4 space-y-3 ${
                  tpl.status === 'archived'
                    ? 'border-slate-200 bg-slate-50/70 opacity-75'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {CATEGORY_LABELS[tpl.category]}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                        {LANGUAGE_LABELS[tpl.language]}
                      </span>
                      {tpl.is_default === 1 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" />
                          Par défaut
                        </span>
                      )}
                      {tpl.status === 'archived' && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                          Archivé
                        </span>
                      )}
                    </div>
                    <h3 className="text-xs font-bold text-slate-900 truncate">{tpl.name}</h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {typeDef?.label || tpl.document_type} · {tpl.code}
                    </p>
                  </div>
                </div>

                {tpl.description && (
                  <p className="text-[11px] text-slate-600 line-clamp-2">{tpl.description}</p>
                )}

                <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-2.5 line-clamp-2 font-mono">
                  {tpl.body_template}
                </p>

                {isDirection && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openEditModal(tpl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Modifier</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDuplicate(tpl.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Dupliquer</span>
                    </button>
                    {tpl.is_default !== 1 && tpl.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => void handleSetDefault(tpl.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                      >
                        <Star className="w-3 h-3" />
                        <span>Définir par défaut</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(tpl)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 ml-auto cursor-pointer"
                    >
                      <Archive className="w-3 h-3" />
                      <span>{tpl.status === 'archived' ? 'Restaurer' : 'Archiver'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ModuleSectionCard>

      {/* Modal création / édition de modèle */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-sm font-display font-bold text-slate-900">
                  {form.id ? 'Modifier le modèle de document' : 'Nouveau modèle de document'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Insérez les variables dynamiques pour connecter le modèle aux données réelles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Type de document
                  </label>
                  <select
                    value={form.documentType}
                    disabled={Boolean(form.id)}
                    onChange={(e) => setForm((p) => ({ ...p, documentType: e.target.value }))}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg disabled:bg-slate-50"
                  >
                    {catalog.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.label} ({CATEGORY_LABELS[d.category]})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Nom du modèle *
                  </label>
                  <input
                    required
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Ex. : Attestation de scolarité bilingue"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Langue
                  </label>
                  <select
                    value={form.language}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, language: e.target.value as DocumentLanguage }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="fr">Français</option>
                    <option value="ar">Arabe</option>
                    <option value="fr_ar">Bilingue FR / AR</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Mise en page
                  </label>
                  <select
                    value={form.layoutStyle}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        layoutStyle: e.target.value as DocumentLayoutStyle,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="institutionnel">Institutionnelle (En-tête bleu)</option>
                    <option value="sobre">Sobre (Épurée)</option>
                    <option value="bilingue">Bilingue FR/AR</option>
                  </select>
                </div>

                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isDefault}
                      onChange={(e) => setForm((p) => ({ ...p, isDefault: e.target.checked }))}
                      className="rounded border-slate-300 text-[#2563EB]"
                    />
                    <span>Modèle par défaut pour ce type</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Objet du document (supporte les variables) *
                </label>
                <input
                  required
                  type="text"
                  value={form.subjectTemplate}
                  onChange={(e) => setForm((p) => ({ ...p, subjectTemplate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-medium text-slate-600">
                    Variables dynamiques cliquables
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-2 bg-slate-50 rounded-lg border border-slate-200 mb-2">
                  {variablesHelp.map((v) => (
                    <button
                      key={v.key}
                      type="button"
                      title={v.label}
                      onClick={() => insertVariable(v.key)}
                      className="px-2 py-0.5 text-[10px] font-mono bg-white border border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB] rounded cursor-pointer"
                    >
                      {`{{${v.key}}}`}
                    </button>
                  ))}
                </div>
                <textarea
                  required
                  rows={8}
                  value={form.bodyTemplate}
                  onChange={(e) => setForm((p) => ({ ...p, bodyTemplate: e.target.value }))}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    En-tête personnalisé
                  </label>
                  <input
                    type="text"
                    value={form.headerText}
                    onChange={(e) => setForm((p) => ({ ...p, headerText: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Pied de page personnalisé
                  </label>
                  <input
                    type="text"
                    value={form.footerText}
                    onChange={(e) => setForm((p) => ({ ...p, footerText: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.showLogo}
                    onChange={(e) => setForm((p) => ({ ...p, showLogo: e.target.checked }))}
                    className="rounded border-slate-300 text-[#2563EB]"
                  />
                  <span>Afficher logo / monogramme</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.showSignatureBlock}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, showSignatureBlock: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-[#2563EB]"
                  />
                  <span>Zone signature autorisée</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.showStampPlaceholder}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, showStampPlaceholder: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-[#2563EB]"
                  />
                  <span>Zone cachet physique</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Enregistrement...' : 'Enregistrer le modèle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
