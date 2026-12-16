import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FilePlus2,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { documentsApi } from '../../../services/documentsApi';
import type {
  DocumentCategory,
  DocumentLanguage,
  DocumentPreviewResponse,
  DocumentTemplateItem,
  DocumentTypeDefinition,
  DynamicVariableHelpItem,
  GeneratedDocumentItem,
} from '../../../types/documents';
import type { AcademicYearItem, StudentListItem, TeacherItem } from '../../../types/schoolApp';
import { ModuleSectionCard } from '../ui/SchoolUiPrimitives';
import { CATEGORY_LABELS, LANGUAGE_LABELS } from './DocumentsShared';

interface DocumentGeneratorTabProps {
  catalog: DocumentTypeDefinition[];
  variablesHelp: DynamicVariableHelpItem[];
  templates: DocumentTemplateItem[];
  students: StudentListItem[];
  teachers: TeacherItem[];
  academicYears: AcademicYearItem[];
  selectedYearId: string;
  initialDocumentType?: string;
  onDocumentCreated: (doc: GeneratedDocumentItem) => void;
}

const AI_EXAMPLE_PROMPTS = [
  'Rédiger une convocation des parents pour faire un point bienveillant sur les résultats et l’assiduité.',
  'Rédiger une note d’information concernant l’organisation des examens de fin de trimestre.',
  'Rédiger une invitation à une réunion parents-professeurs de début de trimestre.',
  'Rédiger une attestation de bonne conduite et de scolarité régulière.',
];

export function DocumentGeneratorTab({
  catalog,
  variablesHelp,
  templates,
  students,
  teachers,
  academicYears,
  selectedYearId,
  initialDocumentType,
  onDocumentCreated,
}: DocumentGeneratorTabProps) {
  const [categoryFilter, setCategoryFilter] = useState<DocumentCategory | 'all'>('all');
  const [documentType, setDocumentType] = useState<string>(
    initialDocumentType || catalog[0]?.code || 'attestation_scolarite'
  );
  const [templateId, setTemplateId] = useState<string>('');
  const [studentId, setStudentId] = useState<string>('');
  const [teacherId, setTeacherId] = useState<string>('');
  const [academicYearId, setAcademicYearId] = useState<string>(selectedYearId || '');
  const [language, setLanguage] = useState<DocumentLanguage>('fr');

  const [title, setTitle] = useState('');
  const [renderedSubject, setRenderedSubject] = useState('');
  const [renderedBody, setRenderedBody] = useState('');
  const [headerText, setHeaderText] = useState('');
  const [footerText, setFooterText] = useState('');
  const [visibleToParent, setVisibleToParent] = useState(true);
  const [visibleToTeacher, setVisibleToTeacher] = useState(false);

  const [previewData, setPreviewData] = useState<DocumentPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Assistant IA intégré (EduAdmin AI centralisé)
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiTone, setAiTone] = useState('institutionnel et bienveillant');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotes, setAiNotes] = useState<string[]>([]);
  const [aiDisclaimer, setAiDisclaimer] = useState<string | null>(null);
  const [aiAssisted, setAiAssisted] = useState(false);

  useEffect(() => {
    if (initialDocumentType) {
      setDocumentType(initialDocumentType);
      setTemplateId('');
    }
  }, [initialDocumentType]);

  useEffect(() => {
    if (selectedYearId && !academicYearId) {
      setAcademicYearId(selectedYearId);
    }
  }, [selectedYearId, academicYearId]);

  const filteredCatalog = useMemo(() => {
    if (categoryFilter === 'all') return catalog;
    return catalog.filter((d) => d.category === categoryFilter);
  }, [catalog, categoryFilter]);

  const activeDefinition = useMemo(
    () => catalog.find((d) => d.code === documentType) || catalog[0],
    [catalog, documentType]
  );

  const matchingTemplates = useMemo(
    () =>
      templates.filter(
        (t) => t.status === 'active' && t.document_type === (activeDefinition?.code || documentType)
      ),
    [templates, activeDefinition, documentType]
  );

  useEffect(() => {
    if (!activeDefinition) return;
    setVisibleToParent(activeDefinition.defaultVisibleToParent);
    setVisibleToTeacher(activeDefinition.defaultVisibleToTeacher);
    const defaultTpl =
      matchingTemplates.find((t) => t.is_default === 1) || matchingTemplates[0] || null;
    if (defaultTpl && (!templateId || !matchingTemplates.some((t) => t.id === templateId))) {
      setTemplateId(defaultTpl.id);
      setLanguage(defaultTpl.language);
    }
  }, [activeDefinition, matchingTemplates, templateId]);

  const runPreview = useCallback(async () => {
    if (!activeDefinition) return;
    setPreviewLoading(true);
    setError(null);
    try {
      const res = await documentsApi.previewDocument({
        documentType: activeDefinition.code,
        templateId: templateId || null,
        studentId: activeDefinition.targetEntityType === 'student' ? studentId || null : null,
        teacherId: activeDefinition.targetEntityType === 'teacher' ? teacherId || null : null,
        academicYearId: academicYearId || null,
      });
      setPreviewData(res);
      setTitle(res.title);
      setRenderedSubject(res.renderedSubject);
      setRenderedBody(res.renderedBody);
      setHeaderText(res.headerText || '');
      setFooterText(res.footerText || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des données.');
    } finally {
      setPreviewLoading(false);
    }
  }, [activeDefinition, templateId, studentId, teacherId, academicYearId]);

  useEffect(() => {
    void runPreview();
  }, [runPreview]);

  const handleGenerateAiDraft = async () => {
    if (!aiPrompt.trim() || !activeDefinition) return;
    setAiLoading(true);
    setError(null);
    try {
      const beneficiary =
        activeDefinition.targetEntityType === 'student'
          ? students.find((s) => s.id === studentId)
            ? `${students.find((s) => s.id === studentId)?.first_name} ${students.find((s) => s.id === studentId)?.last_name}`
            : ''
          : activeDefinition.targetEntityType === 'teacher'
          ? teachers.find((t) => t.id === teacherId)
            ? `${teachers.find((t) => t.id === teacherId)?.first_name} ${teachers.find((t) => t.id === teacherId)?.last_name}`
            : ''
          : '';

      const res = await documentsApi.draftWithAi({
        prompt: aiPrompt.trim(),
        documentType: activeDefinition.code,
        documentTypeLabel: activeDefinition.label,
        language,
        tone: aiTone,
        beneficiaryName: beneficiary || undefined,
        academicYearId: academicYearId || undefined,
      });

      // Appliquer la résolution des variables {{...}} éventuellement retournées par l'IA via le moteur réel
      const resolvedAiPreview = await documentsApi.previewDocument({
        documentType: activeDefinition.code,
        templateId: templateId || null,
        studentId: activeDefinition.targetEntityType === 'student' ? studentId || null : null,
        teacherId: activeDefinition.targetEntityType === 'teacher' ? teacherId || null : null,
        academicYearId: academicYearId || null,
        customSubject: res.subject,
        customBody: res.body,
      });

      setTitle(res.title || activeDefinition.label);
      setRenderedSubject(resolvedAiPreview.renderedSubject);
      setRenderedBody(resolvedAiPreview.renderedBody);
      setPreviewData(resolvedAiPreview);
      setAiNotes(res.notes || []);
      setAiDisclaimer(res.disclaimer);
      setAiAssisted(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de générer le brouillon IA pour le moment.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleCreate = async (submitForValidation: boolean) => {
    if (!activeDefinition) return;
    if (activeDefinition.targetEntityType === 'student' && !studentId) {
      setError('Veuillez sélectionner l’élève concerné avant d’enregistrer.');
      return;
    }
    if (activeDefinition.targetEntityType === 'teacher' && !teacherId) {
      setError('Veuillez sélectionner l’enseignant concerné avant d’enregistrer.');
      return;
    }
    if (!renderedBody.trim()) {
      setError('Le contenu du document ne peut pas être vide.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const created = await documentsApi.createDocument({
        documentType: activeDefinition.code,
        templateId: templateId || null,
        studentId: activeDefinition.targetEntityType === 'student' ? studentId : null,
        teacherId: activeDefinition.targetEntityType === 'teacher' ? teacherId : null,
        academicYearId: academicYearId || null,
        title: title.trim() || activeDefinition.label,
        renderedSubject: renderedSubject.trim() || activeDefinition.label,
        renderedBody: renderedBody.trim(),
        headerText: headerText.trim() || null,
        footerText: footerText.trim() || null,
        language,
        visibleToParent,
        visibleToTeacher,
        aiAssisted,
        submitForValidation,
      });
      setSuccessMsg(
        submitForValidation
          ? `Document ${created.reference_code} créé et soumis à la validation de la Direction.`
          : `Brouillon ${created.reference_code} enregistré.`
      );
      setAiAssisted(false);
      onDocumentCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création du document.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Colonne gauche : Paramétrage & Source des données */}
        <div className="xl:col-span-5 space-y-5">
          <ModuleSectionCard
            title="1. Sélection du type & des données scolaires"
            subtitle="Les variables s’alimentent directement depuis les dossiers élèves, classes, notes, présences et paiements."
          >
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Catégorie
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'eleve', 'administratif', 'enseignant'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat);
                        if (cat !== 'all') {
                          const firstInCat = catalog.find((d) => d.category === cat);
                          if (firstInCat) {
                            setDocumentType(firstInCat.code);
                            setTemplateId('');
                          }
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                        categoryFilter === cat
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {cat === 'all' ? 'Tous (17)' : CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Type de document administratif
                </label>
                <select
                  value={documentType}
                  onChange={(e) => {
                    setDocumentType(e.target.value);
                    setTemplateId('');
                    setAiAssisted(false);
                  }}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                >
                  {filteredCatalog.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.label} ({CATEGORY_LABELS[d.category]})
                    </option>
                  ))}
                </select>
                {activeDefinition && (
                  <p className="text-[11px] text-slate-500 mt-1">{activeDefinition.description}</p>
                )}
              </div>

              {activeDefinition?.targetEntityType === 'student' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Élève concerné *
                  </label>
                  <select
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="">-- Sélectionner un élève --</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.last_name.toUpperCase()} {s.first_name} ({s.student_code})
                        {s.current_class_name ? ` — ${s.current_class_name}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeDefinition?.targetEntityType === 'teacher' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Enseignant concerné *
                  </label>
                  <select
                    value={teacherId}
                    onChange={(e) => setTeacherId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="">-- Sélectionner un enseignant --</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.last_name.toUpperCase()} {t.first_name} ({t.employee_code} · {t.specialty})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Modèle utilisé
                  </label>
                  <select
                    value={templateId}
                    onChange={(e) => setTemplateId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  >
                    {matchingTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.is_default === 1 ? ' (Défaut)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Année scolaire
                  </label>
                  <select
                    value={academicYearId}
                    onChange={(e) => setAcademicYearId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  >
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Langue du document
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as DocumentLanguage)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  >
                    {(['fr', 'ar', 'fr_ar'] as DocumentLanguage[]).map((lng) => (
                      <option key={lng} value={lng}>
                        {LANGUAGE_LABELS[lng]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => void runPreview()}
                    disabled={previewLoading}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${previewLoading ? 'animate-spin' : ''}`} />
                    <span>Recharger les données</span>
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <p className="text-[11px] font-medium text-slate-600">
                  Visibilité après validation Direction
                </p>
                <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleToParent}
                      onChange={(e) => setVisibleToParent(e.target.checked)}
                      className="rounded border-slate-300 text-[#2563EB]"
                    />
                    <span>Portail Parents</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={visibleToTeacher}
                      onChange={(e) => setVisibleToTeacher(e.target.checked)}
                      className="rounded border-slate-300 text-[#2563EB]"
                    />
                    <span>Portail Enseignants</span>
                  </label>
                </div>
              </div>
            </div>
          </ModuleSectionCard>

          {/* Assistant IA centralisé EduAdmin AI */}
          <ModuleSectionCard
            title="Assistance IA à la rédaction (EduAdmin AI)"
            subtitle="Génère une proposition de rédaction modifiable — sans inventer de données absentes."
            action={
              <button
                type="button"
                onClick={() => setAiOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiOpen ? 'Masquer' : 'Ouvrir l’assistant'}</span>
              </button>
            }
          >
            {!aiOpen ? (
              <p className="text-xs text-slate-500">
                Cliquez sur « Ouvrir l’assistant » pour rédiger un courrier officiel, une
                convocation, une note d’information ou une version bilingue FR/AR.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {AI_EXAMPLE_PROMPTS.map((ex, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setAiPrompt(ex)}
                      className="text-left text-[11px] px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-slate-700 cursor-pointer"
                    >
                      {ex.slice(0, 58)}...
                    </button>
                  ))}
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Consigne de rédaction
                  </label>
                  <textarea
                    rows={3}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="Ex. : Rédiger une convocation courtoise des parents pour un entretien pédagogique..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={aiTone}
                    onChange={(e) => setAiTone(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="institutionnel et bienveillant">Ton institutionnel & bienveillant</option>
                    <option value="formel et administratif">Ton formel & administratif</option>
                    <option value="informatif et concis">Ton informatif & concis</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleGenerateAiDraft()}
                    disabled={aiLoading || aiPrompt.trim().length < 5}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiLoading ? 'Rédaction en cours...' : 'Proposer un brouillon'}</span>
                  </button>
                </div>

                {aiDisclaimer && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-950 space-y-1">
                    <p className="font-semibold">{aiDisclaimer}</p>
                    {aiNotes.length > 0 && (
                      <ul className="list-disc pl-4 space-y-0.5">
                        {aiNotes.map((n, idx) => (
                          <li key={idx}>{n}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </ModuleSectionCard>
        </div>

        {/* Colonne droite : Édition + Aperçu + Alertes champs manquants */}
        <div className="xl:col-span-7 space-y-5">
          {previewData && previewData.missingFields.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Informations manquantes détectées ({previewData.missingFields.length}) — aucune
                  donnée n’a été inventée
                </span>
              </div>
              <ul className="text-[11px] text-amber-900 list-disc pl-5 space-y-0.5">
                {previewData.missingFields.map((w) => (
                  <li key={w.variable}>{w.message}</li>
                ))}
              </ul>
            </div>
          )}

          <ModuleSectionCard
            title="2. Contenu éditable & Prévisualisation en direct"
            subtitle="Vérifiez chaque champ avant d’enregistrer en brouillon ou de soumettre à la Direction."
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Intitulé du document
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Objet / Sous-titre
                  </label>
                  <input
                    type="text"
                    value={renderedSubject}
                    onChange={(e) => setRenderedSubject(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    En-tête établissement
                  </label>
                  <input
                    type="text"
                    value={headerText}
                    onChange={(e) => setHeaderText(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Pied de page
                  </label>
                  <input
                    type="text"
                    value={footerText}
                    onChange={(e) => setFooterText(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-600">
                    Corps du document
                  </label>
                  <span className="text-[10px] text-slate-400">
                    {variablesHelp.length} variables scolaires disponibles
                  </span>
                </div>
                <textarea
                  rows={12}
                  value={renderedBody}
                  onChange={(e) => setRenderedBody(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs leading-relaxed font-sans border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              {/* Aperçu visuel institutionnel */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500 border-b border-slate-200 pb-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Aperçu de mise en page A4 (modèle configurable)</span>
                  </span>
                  <span className="font-mono">Réf. attribuée à l’enregistrement</span>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 shadow-xs">
                  {headerText && (
                    <p className="text-[11px] font-medium text-slate-500 border-b border-slate-100 pb-2">
                      {headerText}
                    </p>
                  )}
                  <div className="space-y-0.5">
                    <p className="text-sm font-display font-bold text-slate-900">
                      {title || activeDefinition?.label}
                    </p>
                    <p className="text-xs text-[#2563EB] font-medium">{renderedSubject}</p>
                  </div>
                  <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed pt-1">
                    {renderedBody}
                  </div>
                  {footerText && (
                    <p className="text-[10px] text-slate-400 border-t border-slate-100 pt-2">
                      {footerText}
                    </p>
                  )}
                </div>
              </div>

              {/* Boutons d'action */}
              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleCreate(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Enregistrer en brouillon</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleCreate(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enregistrer & soumettre à la Direction</span>
                </button>
              </div>
            </div>
          </ModuleSectionCard>
        </div>
      </div>
    </div>
  );
}
