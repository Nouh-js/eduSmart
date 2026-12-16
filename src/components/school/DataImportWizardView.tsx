import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { importsApi } from '../../services/onboardingApi';
import type {
  ColumnMappingSuggestion,
  ImportEntitySchema,
  ImportEntityType,
  ImportExecutionReport,
  ImportHistoryEntry,
  ImportJobSummary,
  ImportRowResolution,
  ImportValidationResult,
  ValidatedImportRow,
} from '../../types/onboarding';
import type { AcademicYearItem } from '../../types/schoolApp';
import { formatDateShort } from '../backoffice/BackofficeHelpers';
import {
  SchoolDrawer,
  SchoolEmptyState,
  SchoolStatusText,
  SchoolStepper,
  SchoolTabBar,
  SchoolToastBanner,
  type SchoolStepItem,
} from './ui/SchoolUiPrimitives';

export interface ExcelImportWizardProps {
  academicYears: AcademicYearItem[];
  selectedYearId: string;
  lockedEntityType?: ImportEntityType;
  defaultEntityType?: ImportEntityType;
  compact?: boolean;
  onImportCompleted?: () => Promise<void> | void;
  onCompleted?: () => Promise<void> | void;
  onClose?: () => void;
}

const ENTITY_LABELS: Record<ImportEntityType, string> = {
  students: 'Élèves',
  teachers: 'Enseignants',
  classes: 'Classes',
  subjects: 'Matières',
  guardians: 'Responsables légaux',
  assignments: 'Affectations pédagogiques',
  tuition: 'Frais de scolarité',
};

const ENTITY_ORDER: ImportEntityType[] = [
  'students',
  'teachers',
  'classes',
  'subjects',
  'assignments',
  'guardians',
  'tuition',
];

const STRATEGY_LABELS: Record<ColumnMappingSuggestion['strategy'], string> = {
  tenant_memory: 'Mémoire école',
  exact_alias: 'Correspondance exacte',
  fuzzy_alias: 'Reconnaissance similaire',
  ai_header_hint: 'Suggestion en-tête',
  unmapped: 'Non associé',
};

const WIZARD_STEPS: SchoolStepItem[] = [
  { id: 1, label: 'Télécharger modèle', shortLabel: 'Modèle' },
  { id: 2, label: 'Importer fichier', shortLabel: 'Fichier' },
  { id: 3, label: 'Associer les colonnes', shortLabel: 'Colonnes' },
  { id: 4, label: 'Prévisualiser & valider', shortLabel: 'Validation' },
  { id: 5, label: 'Confirmer & rapport', shortLabel: 'Rapport' },
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.readAsDataURL(file);
  });
}

export function ExcelImportWizard({
  academicYears,
  selectedYearId,
  lockedEntityType,
  defaultEntityType,
  compact = false,
  onImportCompleted,
  onCompleted,
  onClose,
}: ExcelImportWizardProps) {
  const [schemas, setSchemas] = useState<ImportEntitySchema[]>([]);
  const [entityType, setEntityType] = useState<ImportEntityType>(
    lockedEntityType || defaultEntityType || 'students'
  );
  const [yearId, setYearId] = useState(
    selectedYearId || academicYears.find((y) => y.status === 'active')?.id || academicYears[0]?.id || ''
  );

  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // État du job courant
  const [job, setJob] = useState<ImportJobSummary | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<ColumnMappingSuggestion[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState<ImportValidationResult | null>(null);
  const [classSeparator, setClassSeparator] = useState<'auto' | ';' | ',' | '|'>('auto');
  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'update'>('skip');
  const [rowResolutions, setRowResolutions] = useState<Record<string, ImportRowResolution>>({});
  const [ignoredRows, setIgnoredRows] = useState<number[]>([]);
  const [batchMode, setBatchMode] = useState<'skip_invalid' | 'atomic_all'>('skip_invalid');
  const [saveMemory, setSaveMemory] = useState(true);
  const [report, setReport] = useState<ImportExecutionReport | null>(null);

  // Preview filtre & édition inline
  const [rowFilter, setRowFilter] = useState<'all' | 'valid' | 'error' | 'duplicate' | 'ignored'>('all');
  const [editingRow, setEditingRow] = useState<ValidatedImportRow | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});

  // Historique
  const [history, setHistory] = useState<ImportHistoryEntry[]>([]);

  // Compteur pour ignorer les réponses obsolètes lors du mapping réactif
  const reqSeqRef = useRef(0);

  useEffect(() => {
    if (lockedEntityType) setEntityType(lockedEntityType);
  }, [lockedEntityType]);

  const loadSchemasAndHistory = useCallback(async () => {
    try {
      const [sRes, hRes] = await Promise.all([
        importsApi.getSchemas(),
        compact ? Promise.resolve({ history: [], pendingJobs: [] }) : importsApi.getHistory(),
      ]);
      setSchemas(sRes.entities);
      if (!compact) setHistory(hRes.history);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les modèles d’import.');
    }
  }, [compact]);

  useEffect(() => {
    void loadSchemasAndHistory();
  }, [loadSchemasAndHistory]);

  const currentSchema = useMemo(
    () => schemas.find((s) => s.entityType === entityType) || null,
    [schemas, entityType]
  );

  const resetWizard = () => {
    setJob(null);
    setHeaders([]);
    setSuggestions([]);
    setMapping({});
    setValidation(null);
    setRowResolutions({});
    setIgnoredRows([]);
    setReport(null);
    setError(null);
    setNotice(null);
    setRowFilter('all');
    setStep(1);
  };

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    setError(null);
    try {
      await importsApi.downloadTemplate(entityType, format);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Téléchargement impossible.');
    }
  };

  const processFile = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'xlsx' && ext !== 'csv') {
      setError('Seuls les fichiers Excel (.xlsx) et CSV (.csv) sont acceptés.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fileBase64 = await readFileAsBase64(file);
      const res = await importsApi.analyzeFile({
        entityType,
        fileName: file.name,
        fileBase64,
        academicYearId: currentSchema?.requiresAcademicYear ? yearId || undefined : undefined,
        useAiHeaderAssist: false,
      });
      setJob(res.job);
      setHeaders(res.headers);
      setSuggestions(res.suggestions);
      setMapping(res.mapping);
      setValidation(res.validation);
      setRowResolutions({});
      setIgnoredRows([]);
      setReport(null);
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analyse du fichier impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  // Revalidation réactive (mapping, séparateur, résolutions, lignes ignorées, corrections)
  const syncMappingAndValidate = useCallback(
    async (opts: {
      nextMapping?: Record<string, string>;
      nextSeparator?: 'auto' | ';' | ',' | '|';
      nextResolutions?: Record<string, ImportRowResolution>;
      nextIgnored?: number[];
      nextDupStrategy?: 'skip' | 'update';
      rowOverrides?: Record<string, Record<string, string>>;
      saveForTenant?: boolean;
    }) => {
      if (!job) return;
      const seq = ++reqSeqRef.current;
      setRevalidating(true);
      setError(null);
      try {
        const res = await importsApi.updateMappingAndValidate(job.id, {
          mapping: opts.nextMapping ?? mapping,
          replaceMapping: true,
          academicYearId: currentSchema?.requiresAcademicYear ? yearId || null : null,
          classSeparator: opts.nextSeparator ?? classSeparator,
          rowResolutions: opts.nextResolutions ?? rowResolutions,
          ignoredRows: opts.nextIgnored ?? ignoredRows,
          duplicateStrategy: opts.nextDupStrategy ?? duplicateStrategy,
          rowOverrides: opts.rowOverrides,
          saveMappingsForTenant: opts.saveForTenant === true,
        });
        if (seq !== reqSeqRef.current) return; // réponse obsolète ignorée
        setJob(res.job);
        setMapping(res.mapping);
        setValidation(res.validation);
        if (res.rowResolutions) setRowResolutions(res.rowResolutions);
        if (res.classSeparator) setClassSeparator(res.classSeparator);
        setIgnoredRows(res.ignoredRows || []);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Erreur de validation.');
      } finally {
        if (seq === reqSeqRef.current) setRevalidating(false);
      }
    },
    [job, mapping, currentSchema, yearId, classSeparator, rowResolutions, ignoredRows, duplicateStrategy]
  );

  const handleColumnChange = (sourceCol: string, targetField: string) => {
    const next: Record<string, string> = {};
    for (const [col, fld] of Object.entries(mapping)) {
      if (col === sourceCol) continue;
      if (targetField && fld === targetField) continue; // garantit l'unicité de la cible
      next[col] = fld;
    }
    if (targetField) next[sourceCol] = targetField;
    setMapping(next);
    void syncMappingAndValidate({ nextMapping: next, saveForTenant: false });
  };

  const handleSeparatorChange = (nextSep: 'auto' | ';' | ',' | '|') => {
    setClassSeparator(nextSep);
    void syncMappingAndValidate({ nextSeparator: nextSep, saveForTenant: false });
  };

  const handleRowResolutionChange = (rowNumber: number, action: ImportRowResolution) => {
    const next = { ...rowResolutions, [String(rowNumber)]: action };
    setRowResolutions(next);
    void syncMappingAndValidate({ nextResolutions: next, saveForTenant: false });
  };

  const handleToggleIgnoreRow = (rowNumber: number) => {
    const exists = ignoredRows.includes(rowNumber);
    const next = exists ? ignoredRows.filter((n) => n !== rowNumber) : [...ignoredRows, rowNumber];
    setIgnoredRows(next);
    void syncMappingAndValidate({ nextIgnored: next, saveForTenant: false });
  };

  const handleSaveRowEdit = async () => {
    if (!editingRow || !job) return;
    await syncMappingAndValidate({
      rowOverrides: { [String(editingRow.rowNumber)]: editDraft },
      saveForTenant: false,
    });
    setEditingRow(null);
  };

  const handleExecute = async () => {
    if (!job) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (saveMemory) {
        await importsApi.updateMappingAndValidate(job.id, {
          mapping,
          replaceMapping: true,
          classSeparator,
          rowResolutions,
          ignoredRows,
          duplicateStrategy,
          saveMappingsForTenant: true,
        });
      }
      const res = await importsApi.executeImport(job.id, {
        idempotencyKey: `imp-${job.id}-${Date.now()}`,
        mapping,
        rowResolutions,
        classSeparator,
        duplicateStrategy,
        batchMode,
      });
      setJob(res.job);
      setReport(res.report);
      setNotice('Importation terminée.');
      await onImportCompleted?.();
      await onCompleted?.();
      if (!compact) void loadSchemasAndHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Exécution de l’importation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const mappingErrors = validation?.mappingErrors || [];
  const hasMappingErrors = mappingErrors.length > 0;
  const suggestionMap = useMemo(
    () => new Map(suggestions.map((s) => [s.sourceColumn, s])),
    [suggestions]
  );

  const visibleRows = useMemo(() => {
    if (!validation) return [];
    if (rowFilter === 'all') return validation.rows;
    return validation.rows.filter((r) => r.status === rowFilter);
  }, [validation, rowFilter]);

  const previewFields = useMemo(() => {
    if (!currentSchema) return [];
    const mappedKeys = new Set(Object.values(mapping));
    const ordered = currentSchema.fields.filter((f) => mappedKeys.has(f.key));
    return ordered.length > 0 ? ordered.slice(0, 6) : currentSchema.fields.slice(0, 5);
  }, [currentSchema, mapping]);

  const nameOnlyDupCount = useMemo(
    () => (validation?.rows || []).filter((r) => r.status === 'duplicate' && r.duplicateMatchType === 'name_only').length,
    [validation]
  );

  return (
    <div className="space-y-5">
      {/* Stepper */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <SchoolStepper
          steps={WIZARD_STEPS}
          currentStep={step}
          completedSteps={Array.from({ length: step - 1 }, (_, i) => i + 1)}
          onStepClick={(s) => {
            if (s < step && !report) setStep(s);
          }}
        />
      </div>

      {error && <SchoolToastBanner tone="error" message={error} onClose={() => setError(null)} />}
      {notice && <SchoolToastBanner tone="success" message={notice} onClose={() => setNotice(null)} />}

      {/* ================= ÉTAPE 1 : MODÈLE ================= */}
      {step === 1 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Type de données à importer</span>
              <select
                disabled={Boolean(lockedEntityType)}
                value={entityType}
                onChange={(e) => setEntityType(e.target.value as ImportEntityType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-50"
              >
                {ENTITY_ORDER.map((t) => (
                  <option key={t} value={t}>{ENTITY_LABELS[t]}</option>
                ))}
              </select>
            </label>

            {currentSchema?.requiresAcademicYear && (
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Année scolaire cible</span>
                <select
                  value={yearId}
                  onChange={(e) => setYearId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  <option value="">Choisir une année...</option>
                  {academicYears.filter((y) => y.status !== 'archived').map((y) => (
                    <option key={y.id} value={y.id}>{y.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {currentSchema && (
            <div className="space-y-3">
              <p className="text-[#64748B]">{currentSchema.description}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadTemplate('xlsx')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-[#0F172A] hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Télécharger le modèle Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadTemplate('csv')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Modèle CSV</span>
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left">
                  <thead className="bg-[#F8FAFC] text-[11px] uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2">Colonne</th>
                      <th className="px-3.5 py-2">Requis</th>
                      <th className="px-3.5 py-2">Exemple</th>
                      <th className="px-3.5 py-2">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentSchema.fields.map((f) => (
                      <tr key={f.key}>
                        <td className="px-3.5 py-2 font-semibold text-[#0F172A]">{f.label}</td>
                        <td className="px-3.5 py-2">
                          <SchoolStatusText
                            tone={f.required ? 'danger' : 'neutral'}
                            label={f.required ? 'Obligatoire' : 'Optionnel'}
                          />
                        </td>
                        <td className="px-3.5 py-2 font-mono text-slate-600">{f.example}</td>
                        <td className="px-3.5 py-2 text-[#64748B]">{f.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={currentSchema?.requiresAcademicYear && !yearId}
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <span>Continuer vers l’import</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* ================= ÉTAPE 2 : FICHIER ================= */}
      {step === 2 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 text-xs">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
              dragging ? 'border-[#2563EB] bg-blue-50/60' : 'border-slate-300 bg-[#F8FAFC]'
            }`}
          >
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-white border border-slate-200 text-[#2563EB]">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <p className="text-sm font-display font-bold text-[#0F172A]">
              Déposez votre fichier {ENTITY_LABELS[entityType]} ici
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              Formats acceptés : Excel (.xlsx) ou CSV (.csv). Les colonnes seront associées automatiquement.
            </p>
            <label className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{busy ? 'Analyse en cours...' : 'Choisir un fichier'}</span>
              <input
                type="file"
                accept=".xlsx,.csv"
                disabled={busy}
                onChange={handleFileInput}
                className="sr-only"
              />
            </label>
          </div>

          <div className="flex justify-between">
            <button type="button" onClick={() => setStep(1)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-medium text-slate-700 cursor-pointer">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Précédent</span>
            </button>
          </div>
        </section>
      )}

      {/* ================= ÉTAPE 3 : MAPPING RÉACTIF ================= */}
      {step === 3 && job && currentSchema && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-display font-bold text-[#0F172A]">
                Association des colonnes — {job.fileName}
              </h3>
              <p className="text-[#64748B] mt-0.5">
                Chaque modification relance immédiatement la validation des lignes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {entityType === 'teachers' && (
                <label className="inline-flex items-center gap-1.5">
                  <span className="text-slate-600">Séparateur de classes :</span>
                  <select
                    value={classSeparator}
                    onChange={(e) => handleSeparatorChange(e.target.value as 'auto' | ';' | ',' | '|')}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1"
                  >
                    <option value="auto">Automatique</option>
                    <option value=";">Point-virgule (;)</option>
                    <option value=",">Virgule (,)</option>
                    <option value="|">Barre verticale (|)</option>
                  </select>
                </label>
              )}
              {revalidating && (
                <span className="inline-flex items-center gap-1 text-[#2563EB] font-medium">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Recalcul...</span>
                </span>
              )}
            </div>
          </div>

          {/* Compteurs temps réel */}
          {validation && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2">
                <span className="text-[11px] text-[#64748B]">Total lignes</span>
                <p className="text-base font-mono font-bold text-[#0F172A]">{validation.totalRows}</p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-3 py-2">
                <span className="text-[11px] text-emerald-700">Valides</span>
                <p className="text-base font-mono font-bold text-[#16A34A]">{validation.validRows}</p>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/50 px-3 py-2">
                <span className="text-[11px] text-red-700">Erreurs données</span>
                <p className="text-base font-mono font-bold text-[#DC2626]">{validation.errorRows}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2">
                <span className="text-[11px] text-amber-800">Doublons</span>
                <p className="text-base font-mono font-bold text-[#F59E0B]">{validation.duplicateRows}</p>
              </div>
            </div>
          )}

          {/* Bannière dédiée erreurs de mapping */}
          {hasMappingErrors && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 space-y-1 text-red-900">
              <p className="inline-flex items-center gap-1.5 font-semibold">
                <AlertCircle className="w-4 h-4 text-[#DC2626]" />
                <span>Colonnes obligatoires non associées ({mappingErrors.length})</span>
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {mappingErrors.map((me) => (
                  <li key={me.fieldKey}>{me.message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left">
              <thead className="bg-[#F8FAFC] text-[11px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5">Colonne du fichier</th>
                  <th className="px-3.5 py-2.5">Aperçu (ligne 1)</th>
                  <th className="px-3.5 py-2.5">Origine</th>
                  <th className="px-3.5 py-2.5">Champ cible EduSmart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {headers.map((col) => {
                  const currentTarget = mapping[col] || '';
                  const sug = suggestionMap.get(col);
                  const sampleVal = validation?.rows[0]?.raw?.[col] ?? '';
                  return (
                    <tr key={col}>
                      <td className="px-3.5 py-2.5 font-semibold text-[#0F172A]">{col}</td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#64748B] max-w-[180px] truncate">
                        {sampleVal || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[11px] text-[#64748B]">
                        {currentTarget
                          ? sug?.targetField === currentTarget
                            ? STRATEGY_LABELS[sug.strategy]
                            : 'Choix manuel'
                          : 'Ignorée'}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <select
                          value={currentTarget}
                          onChange={(e) => handleColumnChange(col, e.target.value)}
                          className="w-full min-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        >
                          <option value="">— Ignorer cette colonne —</option>
                          {currentSchema.fields.map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.label}{f.required ? ' *' : ''}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => setStep(2)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-medium text-slate-700 cursor-pointer">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Changer de fichier</span>
            </button>
            <button
              type="button"
              disabled={hasMappingErrors || revalidating}
              onClick={() => setStep(4)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <span>Prévisualiser les lignes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* ================= ÉTAPE 4 : PRÉVISUALISATION & DOUBLONS ================= */}
      {step === 4 && job && validation && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-display font-bold text-[#0F172A]">
                Validation et résolution des doublons
              </h3>
              <p className="text-[#64748B] mt-0.5">
                {validation.validRows} valide(s), {validation.errorRows} erreur(s), {validation.duplicateRows} doublon(s), {validation.ignoredRowsCount} ignorée(s).
              </p>
            </div>
            {validation.errorRows > 0 && (
              <button
                type="button"
                onClick={() => void importsApi.downloadErrorsReport(job.id, 'xlsx').catch(() => {})}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter les erreurs</span>
              </button>
            )}
          </div>

          {hasMappingErrors && (
            <SchoolToastBanner
              tone="error"
              message={`Mapping incomplet : ${mappingErrors.map((m) => m.fieldLabel).join(', ')}.`}
            />
          )}

          {validation.duplicateRows > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 space-y-2 text-amber-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                  <span>Stratégie globale pour les doublons fiables (email / code / matricule)</span>
                </p>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="dupStrat"
                      checked={duplicateStrategy === 'skip'}
                      onChange={() => {
                        setDuplicateStrategy('skip');
                        void syncMappingAndValidate({ nextDupStrategy: 'skip' });
                      }}
                    />
                    <span>Ignorer les doublons fiables</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="dupStrat"
                      checked={duplicateStrategy === 'update'}
                      onChange={() => {
                        setDuplicateStrategy('update');
                        void syncMappingAndValidate({ nextDupStrategy: 'update' });
                      }}
                    />
                    <span>Mettre à jour les doublons fiables</span>
                  </label>
                </div>
              </div>
              {nameOnlyDupCount > 0 && (
                <p className="text-[11px] text-amber-900">
                  <strong>{nameOnlyDupCount} homonyme(s) détecté(s) uniquement sur le nom/prénom :</strong> par sécurité, ils ne sont jamais fusionnés automatiquement. Choisissez manuellement l’action ligne par ligne ci-dessous.
                </p>
              )}
            </div>
          )}

          <SchoolTabBar
            activeTab={rowFilter}
            onChange={(id) => setRowFilter(id as typeof rowFilter)}
            tabs={[
              { id: 'all', label: 'Toutes', count: validation.totalRows },
              { id: 'valid', label: 'Valides', count: validation.validRows },
              { id: 'error', label: 'Erreurs', count: validation.errorRows },
              { id: 'duplicate', label: 'Doublons', count: validation.duplicateRows },
              { id: 'ignored', label: 'Ignorées', count: validation.ignoredRowsCount },
            ]}
          />

          <div className="overflow-x-auto rounded-lg border border-slate-200 max-h-[420px]">
            <table className="w-full text-left">
              <thead className="sticky top-0 bg-[#F8FAFC] text-[11px] uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 w-12">L.</th>
                  <th className="px-3 py-2">Statut</th>
                  {previewFields.map((f) => (
                    <th key={f.key} className="px-3 py-2">{f.label}</th>
                  ))}
                  <th className="px-3 py-2">Détail / Résolution</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRows.slice(0, 150).map((row) => {
                  const isIgnored = row.status === 'ignored';
                  const isDup = row.status === 'duplicate';
                  const isNameOnly = isDup && row.duplicateMatchType === 'name_only';
                  const resolution =
                    rowResolutions[String(row.rowNumber)] ||
                    (isNameOnly ? 'skip' : duplicateStrategy);

                  return (
                    <tr key={row.rowNumber} className={isIgnored ? 'opacity-50 bg-slate-50' : ''}>
                      <td className="px-3 py-2 font-mono text-slate-500">{row.rowNumber}</td>
                      <td className="px-3 py-2">
                        <SchoolStatusText
                          tone={
                            row.status === 'valid'
                              ? 'success'
                              : row.status === 'error'
                              ? 'danger'
                              : row.status === 'duplicate'
                              ? 'warning'
                              : 'neutral'
                          }
                          label={
                            row.status === 'valid'
                              ? 'Valide'
                              : row.status === 'error'
                              ? 'Erreur'
                              : row.status === 'duplicate'
                              ? 'Doublon'
                              : 'Ignorée'
                          }
                        />
                      </td>
                      {previewFields.map((f) => (
                        <td key={f.key} className="px-3 py-2 max-w-[140px] truncate text-slate-700">
                          {row.normalized[f.key] || '—'}
                        </td>
                      ))}
                      <td className="px-3 py-2 space-y-1 max-w-[260px]">
                        {isDup && (
                          <div className="space-y-1">
                            {isNameOnly && (
                              <span className="inline-block rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                                Vérification requise (homonyme)
                              </span>
                            )}
                            {row.matchedExistingSummary && (
                              <p className="text-[11px] text-[#64748B] truncate" title={row.matchedExistingSummary}>
                                Existant : {row.matchedExistingSummary}
                              </p>
                            )}
                            <select
                              value={resolution}
                              onChange={(e) =>
                                handleRowResolutionChange(row.rowNumber, e.target.value as ImportRowResolution)
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                            >
                              <option value="skip">Ignorer</option>
                              <option value="update">Mettre à jour l’existant</option>
                              <option value="create">Créer un nouvel enregistrement</option>
                            </select>
                          </div>
                        )}
                        {row.errors.length > 0 && !isDup && (
                          <ul className="space-y-0.5 text-[11px] text-[#DC2626]">
                            {row.errors.map((errItem, idx) => (
                              <li key={idx}>{errItem.message}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRow(row);
                            setEditDraft({ ...row.raw });
                          }}
                          className="mr-1.5 inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Corriger</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleIgnoreRow(row.rowNumber)}
                          className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          {isIgnored ? 'Inclure' : 'Ignorer'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visibleRows.length > 150 && (
            <p className="text-[11px] text-[#64748B]">
              Aperçu limité aux 150 premières lignes sur {visibleRows.length}. Toutes les lignes seront traitées à l’importation.
            </p>
          )}

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => setStep(3)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-medium text-slate-700 cursor-pointer">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Retour au mapping</span>
            </button>
            <button
              type="button"
              disabled={hasMappingErrors || revalidating}
              onClick={() => setStep(5)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <span>Confirmer l’importation</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* ================= ÉTAPE 5 : CONFIRMATION & RAPPORT ================= */}
      {step === 5 && job && validation && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 text-xs">
          {!report ? (
            <>
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB] shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-display font-bold text-[#0F172A]">
                    Prêt à importer {ENTITY_LABELS[entityType]}
                  </h3>
                  <p className="text-[#64748B] mt-0.5">
                    Fichier : <strong>{job.fileName}</strong> — {validation.validRows} ligne(s) valide(s), {validation.duplicateRows} doublon(s), {validation.errorRows} erreur(s).
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="font-semibold text-[#0F172A]">Mode d’exécution en cas d’erreurs</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="batchMode" checked={batchMode === 'skip_invalid'} onChange={() => setBatchMode('skip_invalid')} />
                  <span>Importer les lignes valides et ignorer les lignes en erreur (recommandé)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="batchMode" checked={batchMode === 'atomic_all'} onChange={() => setBatchMode('atomic_all')} />
                  <span>Tout ou rien (annuler l’import s’il reste une seule erreur)</span>
                </label>
              </div>

              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input type="checkbox" checked={saveMemory} onChange={(e) => setSaveMemory(e.target.checked)} />
                <span>Mémoriser ce mapping de colonnes pour les prochains imports de l’établissement</span>
              </label>

              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(4)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-medium text-slate-700 cursor-pointer">
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Précédent</span>
                </button>
                <button
                  type="button"
                  disabled={busy || (batchMode === 'atomic_all' && validation.errorRows > 0)}
                  onClick={() => void handleExecute()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-5 py-2 font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{busy ? 'Importation en cours...' : 'Lancer l’importation'}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#16A34A]" />
                <div>
                  <h3 className="text-sm font-display font-bold text-[#0F172A]">Importation terminée</h3>
                  <p className="text-[#64748B]">{report.fileName} — {report.entityLabel}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                  <p className="text-[11px] text-emerald-700">Créés</p>
                  <p className="text-xl font-mono font-bold text-[#16A34A]">{report.createdCount}</p>
                </div>
                <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
                  <p className="text-[11px] text-blue-700">Mis à jour</p>
                  <p className="text-xl font-mono font-bold text-[#2563EB]">{report.updatedCount}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3">
                  <p className="text-[11px] text-[#64748B]">Ignorés</p>
                  <p className="text-xl font-mono font-bold text-[#0F172A]">{report.skippedCount}</p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
                  <p className="text-[11px] text-red-700">Rejetés</p>
                  <p className="text-xl font-mono font-bold text-[#DC2626]">{report.rejectedCount}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void importsApi.downloadExecutionReport(report.jobId).catch(() => {})}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger le rapport CSV</span>
                </button>
                <button
                  type="button"
                  onClick={resetWizard}
                  className="rounded-lg bg-[#2563EB] px-4 py-2 font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  Nouvel import
                </button>
                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 font-medium text-slate-700 cursor-pointer"
                  >
                    Fermer
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Historique des imports (mode non compact) */}
      {!compact && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
            <History className="w-4 h-4 text-slate-500" />
            <h3 className="text-xs font-display font-bold text-[#0F172A]">Historique des importations</h3>
          </div>
          {history.length === 0 ? (
            <div className="p-5">
              <SchoolEmptyState
                icon={History}
                title="Aucune importation effectuée"
                description="L’historique de vos imports réussis ou partiels apparaîtra ici."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Fichier</th>
                    <th className="px-4 py-2.5">Par</th>
                    <th className="px-4 py-2.5 text-right">Créés / MàJ / Rejetés</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.slice(0, 15).map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-2.5 font-mono text-slate-600">{formatDateShort(h.created_at)}</td>
                      <td className="px-4 py-2.5 font-medium text-[#0F172A]">{ENTITY_LABELS[h.entity_type] || h.entity_type}</td>
                      <td className="px-4 py-2.5 text-slate-700">{h.file_name}</td>
                      <td className="px-4 py-2.5 text-[#64748B]">{h.actor_name}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        <span className="text-[#16A34A]">{h.created_count}</span> /{' '}
                        <span className="text-[#2563EB]">{h.updated_count}</span> /{' '}
                        <span className="text-[#DC2626]">{h.rejected_count}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Drawer correction inline d'une ligne */}
      <SchoolDrawer
        open={Boolean(editingRow)}
        onClose={() => setEditingRow(null)}
        title={editingRow ? `Corriger la ligne ${editingRow.rowNumber}` : ''}
        width="sm"
        footer={
          <>
            <button type="button" onClick={() => setEditingRow(null)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Annuler
            </button>
            <button type="button" disabled={revalidating} onClick={() => void handleSaveRowEdit()} className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer">
              {revalidating ? 'Validation...' : 'Enregistrer et revalider'}
            </button>
          </>
        }
      >
        {editingRow && (
          <div className="space-y-3 text-xs">
            {headers.map((col) => (
              <label key={col} className="block space-y-1">
                <span className="font-medium text-slate-700">{col}</span>
                <input
                  type="text"
                  value={editDraft[col] ?? ''}
                  onChange={(e) => setEditDraft((prev) => ({ ...prev, [col]: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            ))}
          </div>
        )}
      </SchoolDrawer>
    </div>
  );
}

export const DataImportWizardView = ExcelImportWizard;
