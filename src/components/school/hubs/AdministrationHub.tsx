import type { SchoolContextResponse, SchoolRole } from '../../../types/saas';
import type {
  AcademicYearItem,
  SchoolClassItem,
  SchoolNavTarget,
  SchoolSettingsData,
  TeacherItem,
} from '../../../types/schoolApp';
import { SchoolSettingsView } from '../AcademicYearsAndSettingsViews';
import { SchoolUsersView } from '../UsersAndReportsViews';
import { PedagogySettingsView } from '../pedagogy/PedagogyOverviewAndSettingsViews';
import { OnboardingWizardView } from '../OnboardingWizardView';
import { DataImportWizardView } from '../DataImportWizardView';
import { DocumentsHub } from '../documents/DocumentsHub';
import { SchoolSupportHub } from '../support/SchoolSupportHub';
import { ModuleLockedPanel, SchoolTabBar } from '../ui/SchoolUiPrimitives';

export type AdministrationSubTab =
  | 'documents'
  | 'onboarding'
  | 'import'
  | 'users'
  | 'school'
  | 'pedagogy'
  | 'support';

interface AdministrationHubProps {
  activeSubTab: AdministrationSubTab;
  documentsSubTab?: string;
  schoolSubTab?: string;
  supportSubTab?: string;
  onSelectSubTab: (tab: AdministrationSubTab) => void;
  schoolRole: SchoolRole;
  classes: SchoolClassItem[];
  teachers: TeacherItem[];
  settings: SchoolSettingsData | null;
  academicYears: AcademicYearItem[];
  selectedYearId: string;
  saasContext?: SchoolContextResponse | null;
  onSavedSettings: (next: SchoolSettingsData) => void;
  onRefreshWorkspace: () => Promise<void>;
  onNavigateModule: (target: SchoolNavTarget) => void;
  onExitToDashboard: () => void;
}

export function AdministrationHub({
  activeSubTab,
  documentsSubTab,
  schoolSubTab,
  supportSubTab,
  onSelectSubTab,
  schoolRole,
  classes,
  teachers,
  settings,
  academicYears,
  selectedYearId,
  saasContext,
  onSavedSettings,
  onRefreshWorkspace,
  onNavigateModule,
  onExitToDashboard,
}: AdministrationHubProps) {
  const isDirection = schoolRole === 'direction';
  const isStaffAdmin = schoolRole === 'direction' || schoolRole === 'administration';
  const allowedFeatures = saasContext?.allowedFeatures;
  const hasDocuments = !allowedFeatures || allowedFeatures.includes('documents_management');
  const hasOnboarding = !allowedFeatures || allowedFeatures.includes('onboarding_imports');
  const openSupport = () => onNavigateModule({ pageId: 'admin_support', subTab: 'tickets' });

  const visibleTabs = [
    ...(isStaffAdmin ? [{ id: 'documents', label: 'Documents' }] : []),
    ...(isDirection ? [{ id: 'onboarding', label: 'Configuration initiale' }] : []),
    ...(isStaffAdmin ? [{ id: 'import', label: 'Importation de données' }] : []),
    ...(isDirection ? [{ id: 'users', label: 'Utilisateurs & Rôles' }] : []),
    ...(isStaffAdmin ? [{ id: 'school', label: 'Paramètres établissement' }] : []),
    { id: 'pedagogy', label: 'Paramètres pédagogiques' },
    ...(isStaffAdmin ? [{ id: 'support', label: 'Aide & Support' }] : []),
  ];

  const effectiveTab: AdministrationSubTab = visibleTabs.some((t) => t.id === activeSubTab)
    ? activeSubTab
    : 'pedagogy';

  return (
    <div className="space-y-5">
      <SchoolTabBar
        tabs={visibleTabs}
        activeTab={effectiveTab}
        onChange={(id) => onSelectSubTab(id as AdministrationSubTab)}
      />

      {effectiveTab === 'documents' && isStaffAdmin && (
        hasDocuments ? (
          <DocumentsHub
            schoolRole={schoolRole}
            classes={classes}
            teachers={teachers}
            academicYears={academicYears}
            selectedYearId={selectedYearId}
            initialSubTab={documentsSubTab}
          />
        ) : (
          <ModuleLockedPanel
            moduleLabel="Documents administratifs & modèles PDF"
            description="Attestations, certificats, modèles personnalisables, génération PDF et archivage."
            planName={saasContext?.subscription.planName}
            requiredPlanLabel="Business"
            onOpenSupport={openSupport}
          />
        )
      )}

      {effectiveTab === 'onboarding' && isDirection && (
        hasOnboarding ? (
          <OnboardingWizardView
            academicYears={academicYears}
            classes={classes}
            teachers={teachers}
            selectedYearId={selectedYearId}
            onRefreshWorkspace={onRefreshWorkspace}
            onNavigateModule={onNavigateModule}
            onExitToDashboard={onExitToDashboard}
          />
        ) : (
          <ModuleLockedPanel
            moduleLabel="Configuration initiale guidée"
            description="Assistant de mise en route étape par étape pour votre établissement."
            planName={saasContext?.subscription.planName}
            requiredPlanLabel="Essentiel"
            onOpenSupport={openSupport}
          />
        )
      )}

      {effectiveTab === 'import' && isStaffAdmin && (
        hasOnboarding ? (
          <DataImportWizardView
            academicYears={academicYears}
            selectedYearId={selectedYearId}
            onImportCompleted={onRefreshWorkspace}
          />
        ) : (
          <ModuleLockedPanel
            moduleLabel="Importation de données Excel / CSV"
            description="Import massif des élèves, classes, enseignants et frais."
            planName={saasContext?.subscription.planName}
            requiredPlanLabel="Essentiel"
            onOpenSupport={openSupport}
          />
        )
      )}

      {effectiveTab === 'users' && isDirection && <SchoolUsersView teachers={teachers} />}

      {effectiveTab === 'school' && isStaffAdmin && (
        <SchoolSettingsView
          settings={settings}
          onSaved={onSavedSettings}
          schoolRole={schoolRole}
          initialSubTab={schoolSubTab}
          saasContext={saasContext}
          onOpenSupport={openSupport}
        />
      )}

      {effectiveTab === 'pedagogy' && (
        <PedagogySettingsView
          academicYears={academicYears}
          selectedYearId={selectedYearId}
          schoolRole={schoolRole}
        />
      )}

      {effectiveTab === 'support' && isStaffAdmin && (
        <SchoolSupportHub initialSubTab={supportSubTab} />
      )}
    </div>
  );
}
