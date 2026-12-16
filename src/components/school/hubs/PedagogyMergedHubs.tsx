import type { SchoolRole } from '../../../types/saas';
import type { AcademicYearItem, SchoolClassItem } from '../../../types/schoolApp';
import { AveragesView, GradesEntryView } from '../pedagogy/GradesAndAveragesViews';
import { ReportCardsView } from '../pedagogy/ReportCardsView';
import { PedagogyResultsView } from '../pedagogy/ResultsAndStatsViews';
import { SchoolTabBar } from '../ui/SchoolUiPrimitives';

export type GradesAveragesSubTab = 'grades' | 'averages';

interface GradesAndAveragesHubProps {
  activeSubTab: GradesAveragesSubTab;
  onSelectSubTab: (tab: GradesAveragesSubTab) => void;
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  initialAssessmentId?: string;
  sharedClassId: string;
  sharedTermId: string;
  onClassChange: (classId: string) => void;
  schoolRole: SchoolRole;
}

export function GradesAndAveragesHub({
  activeSubTab,
  onSelectSubTab,
  academicYears,
  classes,
  selectedYearId,
  initialAssessmentId,
  sharedClassId,
  sharedTermId,
  onClassChange,
  schoolRole,
}: GradesAndAveragesHubProps) {
  return (
    <div className="space-y-5">
      <SchoolTabBar
        tabs={[
          { id: 'grades', label: 'Saisie des notes' },
          { id: 'averages', label: 'Calcul des moyennes' },
        ]}
        activeTab={activeSubTab}
        onChange={(id) => onSelectSubTab(id as GradesAveragesSubTab)}
      />

      {activeSubTab === 'grades' ? (
        <GradesEntryView
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          initialAssessmentId={initialAssessmentId}
          initialClassId={sharedClassId || undefined}
          onClassChange={onClassChange}
          schoolRole={schoolRole}
        />
      ) : (
        <AveragesView
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          initialClassId={sharedClassId || undefined}
          initialTermId={sharedTermId || undefined}
          onClassChange={onClassChange}
        />
      )}
    </div>
  );
}

export type ReportsResultsSubTab = 'results' | 'report_cards' | 'validation' | 'history';

interface ReportCardsAndResultsHubProps {
  activeSubTab: ReportsResultsSubTab;
  onSelectSubTab: (tab: ReportsResultsSubTab) => void;
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  sharedClassId: string;
  initialSearchQuery?: string;
  onClassChange: (classId: string) => void;
  schoolRole: SchoolRole;
}

export function ReportCardsAndResultsHub({
  activeSubTab,
  onSelectSubTab,
  academicYears,
  classes,
  selectedYearId,
  sharedClassId,
  initialSearchQuery,
  onClassChange,
  schoolRole,
}: ReportCardsAndResultsHubProps) {
  return (
    <div className="space-y-5">
      <SchoolTabBar
        tabs={[
          { id: 'results', label: 'Résultats scolaires' },
          { id: 'report_cards', label: 'Bulletins' },
          { id: 'validation', label: 'Validation Direction' },
          { id: 'history', label: 'Historique archivé' },
        ]}
        activeTab={activeSubTab}
        onChange={(id) => onSelectSubTab(id as ReportsResultsSubTab)}
      />

      {activeSubTab === 'results' && (
        <PedagogyResultsView
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          schoolRole={schoolRole}
          initialClassId={sharedClassId || undefined}
          initialSearchQuery={initialSearchQuery}
          onClassChange={onClassChange}
        />
      )}

      {activeSubTab === 'report_cards' && (
        <ReportCardsView
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          schoolRole={schoolRole}
          initialClassId={sharedClassId || undefined}
          initialStatusFilter="all"
          initialSearchQuery={initialSearchQuery}
          onClassChange={onClassChange}
        />
      )}

      {activeSubTab === 'validation' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
            File des bulletins au statut <strong className="text-slate-900">Brouillon</strong> en
            attente de vérification des appréciations et de validation officielle par la Direction.
          </div>
          <ReportCardsView
            academicYears={academicYears}
            classes={classes}
            selectedYearId={selectedYearId}
            schoolRole={schoolRole}
            initialClassId={sharedClassId || undefined}
            initialStatusFilter="draft"
            lockStatusFilter
            initialSearchQuery={initialSearchQuery}
            onClassChange={onClassChange}
          />
        </div>
      )}

      {activeSubTab === 'history' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
            Historique des bulletins <strong className="text-slate-900">archivés</strong> après
            clôture et archivage officiel.
          </div>
          <ReportCardsView
            academicYears={academicYears}
            classes={classes}
            selectedYearId={selectedYearId}
            schoolRole={schoolRole}
            initialClassId={sharedClassId || undefined}
            initialStatusFilter="archived"
            lockStatusFilter
            initialSearchQuery={initialSearchQuery}
            onClassChange={onClassChange}
          />
        </div>
      )}
    </div>
  );
}
