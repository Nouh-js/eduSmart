import { useCallback, useEffect, useState } from 'react';
import { documentsApi } from '../../../services/documentsApi';
import { schoolAppApi } from '../../../services/schoolAppApi';
import type {
  DocumentSettingsRecord,
  DocumentsOverviewResponse,
  DocumentTemplateItem,
  GeneratedDocumentItem,
} from '../../../types/documents';
import type { SchoolRole } from '../../../types/saas';
import type {
  AcademicYearItem,
  SchoolClassItem,
  StudentListItem,
  TeacherItem,
} from '../../../types/schoolApp';
import { SchoolTabBar } from '../ui/SchoolUiPrimitives';
import { DocumentsOverviewTab } from './DocumentsOverviewTab';
import { DocumentGeneratorTab } from './DocumentGeneratorTab';
import { DocumentTemplatesTab } from './DocumentTemplatesTab';
import { DocumentsRegistryTab } from './DocumentsRegistryTab';
import { DocumentRequestsTab } from './DocumentRequestsTab';
import { DocumentSettingsTab } from './DocumentSettingsTab';

export type DocumentsSubTab =
  | 'overview'
  | 'generate'
  | 'templates'
  | 'generated'
  | 'requests'
  | 'archives'
  | 'settings';

interface DocumentsHubProps {
  schoolRole: SchoolRole;
  classes: SchoolClassItem[];
  teachers: TeacherItem[];
  academicYears: AcademicYearItem[];
  selectedYearId: string;
  initialSubTab?: string;
}

export function DocumentsHub({
  schoolRole,
  classes,
  teachers,
  academicYears,
  selectedYearId,
  initialSubTab,
}: DocumentsHubProps) {
  const normalizedInitial = (
    ['overview', 'generate', 'templates', 'generated', 'requests', 'archives', 'settings'].includes(
      initialSubTab || ''
    )
      ? initialSubTab
      : 'overview'
  ) as DocumentsSubTab;

  const [activeTab, setActiveTab] = useState<DocumentsSubTab>(normalizedInitial);
  const [preselectedDocType, setPreselectedDocType] = useState<string | undefined>(undefined);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);

  const [overview, setOverview] = useState<DocumentsOverviewResponse | null>(null);
  const [templates, setTemplates] = useState<DocumentTemplateItem[]>([]);
  const [docSettings, setDocSettings] = useState<DocumentSettingsRecord | null>(null);
  const [students, setStudents] = useState<StudentListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (
      initialSubTab &&
      ['overview', 'generate', 'templates', 'generated', 'requests', 'archives', 'settings'].includes(
        initialSubTab
      )
    ) {
      setActiveTab(initialSubTab as DocumentsSubTab);
    }
  }, [initialSubTab]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, tplRes, setRes, stuRes] = await Promise.all([
        documentsApi.getOverview(),
        documentsApi.listTemplates({ includeArchived: true }),
        documentsApi.getSettings(),
        schoolAppApi.listStudents({}),
      ]);
      setOverview(ovRes);
      setTemplates(tplRes.items);
      setDocSettings(setRes);
      setStudents(stuRes.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const tabs = [
    { id: 'overview', label: 'Vue d’ensemble' },
    { id: 'generate', label: 'Générer un document' },
    { id: 'templates', label: 'Modèles de documents', count: overview?.kpis.activeTemplatesCount },
    { id: 'generated', label: 'Documents générés', count: overview?.kpis.totalGenerated },
    { id: 'requests', label: 'Demandes de documents', count: overview?.kpis.pendingRequests },
    { id: 'archives', label: 'Archives', count: overview?.kpis.archivedCount },
    { id: 'settings', label: 'Paramètres' },
  ];

  const handleOpenDocument = (doc: GeneratedDocumentItem) => {
    setSelectedDocId(doc.id);
    setActiveTab(doc.status === 'archive' ? 'archives' : 'generated');
  };

  return (
    <div className="space-y-5">
      <SchoolTabBar
        tabs={tabs}
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as DocumentsSubTab)}
      />

      {activeTab === 'overview' && (
        <DocumentsOverviewTab
          overview={overview}
          loading={loading}
          onStartGenerate={(docType) => {
            setPreselectedDocType(docType);
            setActiveTab('generate');
          }}
          onOpenTab={(tab) => setActiveTab(tab)}
          onInspectDocument={handleOpenDocument}
        />
      )}

      {activeTab === 'generate' && overview && (
        <DocumentGeneratorTab
          catalog={overview.catalog}
          variablesHelp={overview.variablesHelp}
          templates={templates}
          students={students}
          teachers={teachers}
          academicYears={academicYears}
          selectedYearId={selectedYearId}
          initialDocumentType={preselectedDocType}
          onDocumentCreated={(created) => {
            void loadWorkspace();
            setSelectedDocId(created.id);
            setActiveTab('generated');
          }}
        />
      )}

      {activeTab === 'templates' && overview && (
        <DocumentTemplatesTab
          templates={templates}
          catalog={overview.catalog}
          variablesHelp={overview.variablesHelp}
          schoolRole={schoolRole}
          onRefresh={loadWorkspace}
        />
      )}

      {activeTab === 'generated' && overview && (
        <DocumentsRegistryTab
          archivedOnly={false}
          catalog={overview.catalog}
          classes={classes}
          schoolRole={schoolRole}
          docSettings={docSettings}
          selectedDocumentId={selectedDocId}
          onClearSelectedDocument={() => setSelectedDocId(null)}
          onRefreshAll={loadWorkspace}
        />
      )}

      {activeTab === 'requests' && overview && (
        <DocumentRequestsTab
          catalog={overview.catalog}
          onPreparedDocument={handleOpenDocument}
          onRefreshOverview={loadWorkspace}
        />
      )}

      {activeTab === 'archives' && overview && (
        <DocumentsRegistryTab
          archivedOnly={true}
          catalog={overview.catalog}
          classes={classes}
          schoolRole={schoolRole}
          docSettings={docSettings}
          selectedDocumentId={selectedDocId}
          onClearSelectedDocument={() => setSelectedDocId(null)}
          onRefreshAll={loadWorkspace}
        />
      )}

      {activeTab === 'settings' && overview && (
        <DocumentSettingsTab
          settings={docSettings}
          catalog={overview.catalog}
          schoolRole={schoolRole}
          onSaved={(next) => {
            setDocSettings(next);
            void loadWorkspace();
          }}
        />
      )}
    </div>
  );
}
