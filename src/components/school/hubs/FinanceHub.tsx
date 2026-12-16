import { useState } from 'react';
import type { EnrichedFeeTypeItem, FinanceSectionTab } from '../../../types/finance';
import type { SchoolRole } from '../../../types/saas';
import type {
  AcademicYearItem,
  OverviewResponse,
  SchoolClassItem,
} from '../../../types/schoolApp';
import { SchoolTabBar } from '../ui/SchoolUiPrimitives';
import { FinanceOverviewTab } from '../finance/FinanceOverviewTab';
import { FinanceFeesTab } from '../finance/FinanceFeesTab';
import { FinanceSchedulesTab } from '../finance/FinanceSchedulesTab';
import { FinancePaymentsReceiptsTab } from '../finance/FinancePaymentsReceiptsTab';
import { FinanceUnpaidRemindersTab } from '../finance/FinanceUnpaidRemindersTab';
import { FinanceReportsTab } from '../finance/FinanceReportsTab';
import { FinanceSettingsTab } from '../finance/FinanceSettingsTab';

interface FinanceHubProps {
  activeSubTab: FinanceSectionTab;
  onSelectSubTab: (tab: FinanceSectionTab) => void;
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  levels: string[];
  schoolRole: SchoolRole;
  selectedYearId: string;
  currency: string;
  overview: OverviewResponse | null;
  initialStudentQuery?: string;
  onRefreshParent: () => Promise<void>;
}

export function FinanceHub({
  activeSubTab,
  onSelectSubTab,
  academicYears,
  classes,
  levels,
  schoolRole,
  selectedYearId,
  currency,
  overview,
  initialStudentQuery,
  onRefreshParent,
}: FinanceHubProps) {
  const overdue = overview?.kpis.overdueChargesCount ?? 0;
  const [prefillFeeType, setPrefillFeeType] = useState<EnrichedFeeTypeItem | null>(null);

  const handleApplyFeeToSchedule = (feeType: EnrichedFeeTypeItem) => {
    setPrefillFeeType(feeType);
    onSelectSubTab('charges');
  };

  return (
    <div className="space-y-5">
      <SchoolTabBar
        tabs={[
          { id: 'overview', label: 'Vue d’ensemble' },
          { id: 'fees', label: 'Frais scolaires' },
          { id: 'charges', label: 'Échéanciers' },
          { id: 'payments', label: 'Paiements' },
          { id: 'unpaid', label: 'Impayés & Relances', count: overdue > 0 ? overdue : undefined },
          { id: 'receipts', label: 'Reçus & Documents' },
          { id: 'reports', label: 'Rapports financiers' },
          { id: 'settings', label: 'Paramètres financiers' },
        ]}
        activeTab={activeSubTab}
        onChange={(id) => onSelectSubTab(id as FinanceSectionTab)}
      />

      {activeSubTab === 'overview' && (
        <FinanceOverviewTab
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          currency={currency}
          onNavigateTab={onSelectSubTab}
        />
      )}

      {activeSubTab === 'fees' && (
        <FinanceFeesTab
          classes={classes}
          levels={levels}
          currency={currency}
          onApplyFeeToSchedule={handleApplyFeeToSchedule}
        />
      )}

      {activeSubTab === 'charges' && (
        <FinanceSchedulesTab
          academicYears={academicYears}
          classes={classes}
          levels={levels}
          selectedYearId={selectedYearId}
          currency={currency}
          initialStudentQuery={initialStudentQuery}
          prefillFeeType={prefillFeeType}
          onClearPrefillFee={() => setPrefillFeeType(null)}
          onRefreshParent={onRefreshParent}
        />
      )}

      {(activeSubTab === 'payments' || activeSubTab === 'receipts') && (
        <FinancePaymentsReceiptsTab
          mode={activeSubTab}
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          currency={currency}
          initialStudentQuery={initialStudentQuery}
          onRefreshParent={onRefreshParent}
        />
      )}

      {activeSubTab === 'unpaid' && (
        <FinanceUnpaidRemindersTab
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          currency={currency}
          initialStudentQuery={initialStudentQuery}
          onRefreshParent={onRefreshParent}
        />
      )}

      {activeSubTab === 'reports' && (
        <FinanceReportsTab
          academicYears={academicYears}
          classes={classes}
          selectedYearId={selectedYearId}
          currency={currency}
        />
      )}

      {activeSubTab === 'settings' && (
        <FinanceSettingsTab schoolRole={schoolRole} onRefreshParent={onRefreshParent} />
      )}
    </div>
  );
}
