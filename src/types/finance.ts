import type { SchoolSettingsData } from './schoolApp';

export type FinanceSectionTab =
  | 'overview'
  | 'fees'
  | 'charges'
  | 'payments'
  | 'unpaid'
  | 'receipts'
  | 'reports'
  | 'settings';

export type FeeCategory =
  | 'inscription'
  | 'reinscription'
  | 'mensualite'
  | 'transport'
  | 'cantine'
  | 'activites'
  | 'fournitures'
  | 'autre';

export type FeePeriodicity = 'unique' | 'mensuel' | 'trimestriel' | 'annuel';
export type PaymentMethod = 'especes' | 'virement' | 'cheque' | 'carte';
export type ReminderChannel = 'portail_parent' | 'email' | 'sms_log' | 'courrier';
export type ComputedChargeStatus =
  | 'upcoming'
  | 'pending'
  | 'partial'
  | 'paid'
  | 'overdue'
  | 'cancelled';

export const FEE_CATEGORY_LABELS: Record<FeeCategory, string> = {
  inscription: 'Frais d’inscription',
  reinscription: 'Frais de réinscription',
  mensualite: 'Mensualité / Scolarité',
  transport: 'Transport scolaire',
  cantine: 'Cantine',
  activites: 'Activités extrascolaires',
  fournitures: 'Fournitures & manuels',
  autre: 'Autre frais',
};

export const PERIODICITY_LABELS: Record<FeePeriodicity, string> = {
  unique: 'Ponctuel / Unique',
  mensuel: 'Mensuel',
  trimestriel: 'Trimestriel',
  annuel: 'Annuel',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  especes: 'Espèces',
  virement: 'Virement bancaire',
  cheque: 'Chèque',
  carte: 'Carte bancaire',
};

export const COMPUTED_STATUS_LABELS: Record<ComputedChargeStatus, string> = {
  upcoming: 'À venir',
  pending: 'En attente',
  partial: 'Partiellement payé',
  paid: 'Payé',
  overdue: 'En retard',
  cancelled: 'Annulé',
};

export const REMINDER_CHANNEL_LABELS: Record<ReminderChannel, string> = {
  portail_parent: 'Portail Parents',
  email: 'E-mail parent',
  sms_log: 'Consignation SMS',
  courrier: 'Courrier / Avis papier',
};

export interface FinancialSettingsRecord {
  tenantId: string;
  currency: string;
  receiptPrefix: string;
  defaultDueDay: number;
  graceDaysBeforeOverdue: number;
  allowPartialPayments: boolean;
  defaultSchoolMonths: number;
  lateFeePercent: number;
  receiptFooterNote: string;
  reminderTemplateSubject: string;
  reminderTemplateBody: string;
  enabledPaymentMethods: PaymentMethod[];
  updatedByName: string | null;
  updatedAt: string;
}

export interface EnrichedFeeTypeItem {
  id: string;
  code: string;
  name: string;
  category: FeeCategory;
  default_amount: number;
  periodicity: FeePeriodicity;
  target_level: string | null;
  target_class_id: string | null;
  target_class_name: string | null;
  description: string | null;
  enabled: number;
  created_at: string;
  updated_at: string | null;
}

export interface EnrichedChargeItem {
  id: string;
  academic_year_id: string;
  academic_year_name: string;
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  class_id: string | null;
  class_name: string | null;
  class_level: string | null;
  fee_type_id: string | null;
  fee_category: string | null;
  fee_type_name: string | null;
  category_label: string;
  label: string;
  due_date: string;
  period_key: string | null;
  schedule_batch_id: string | null;
  base_amount: number;
  discount_amount: number;
  discount_reason: string | null;
  net_amount: number;
  paid_amount: number;
  remaining_amount: number;
  status: 'unpaid' | 'partial' | 'paid' | 'cancelled';
  computed_status: ComputedChargeStatus;
  days_overdue: number;
  notes: string | null;
  postponed_from_date: string | null;
  postponed_reason: string | null;
  reminder_count: number;
  last_reminded_at: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
}

export interface DebtorStudentSummary {
  studentId: string;
  studentCode: string;
  firstName: string;
  lastName: string;
  classId: string | null;
  className: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
  totalBilled: number;
  totalPaid: number;
  totalRemaining: number;
  overdueAmount: number;
  openChargesCount: number;
  overdueChargesCount: number;
  maxDaysOverdue: number;
  lastRemindedAt: string | null;
  chargeIds: string[];
}

export interface EnrichedPaymentItem {
  id: string;
  charge_id: string;
  student_id: string;
  student_code: string;
  first_name: string;
  last_name: string;
  class_id: string | null;
  class_name: string | null;
  academic_year_id: string;
  academic_year_name: string;
  charge_label: string;
  fee_category: string | null;
  amount: number;
  net_amount: number;
  paid_amount: number;
  payment_method: PaymentMethod;
  payment_date: string;
  reference: string | null;
  recorded_by_name: string;
  receipt_id: string | null;
  receipt_number: string | null;
  issued_at: string | null;
  issued_by_name: string | null;
  created_at: string;
}

export interface FinanceDashboardResponse {
  currency: string;
  settings: FinancialSettingsRecord;
  kpis: {
    totalBilled: number;
    totalCollected: number;
    totalUnpaid: number;
    monthCollected: number;
    upcomingAmount: number;
    upcomingCount: number;
    overdueAmount: number;
    overdueCount: number;
    collectionRate: number;
    debtorStudentsCount: number;
  };
  monthlyEvolution: Array<{
    month: string;
    label: string;
    billed: number;
    collected: number;
    unpaid: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    label: string;
    billed: number;
    collected: number;
    unpaid: number;
    count: number;
  }>;
  unpaidByClass: Array<{
    classId: string;
    className: string;
    level: string;
    billed: number;
    collected: number;
    unpaid: number;
    debtorCount: number;
  }>;
  paymentMethodBreakdown: Array<{
    method: PaymentMethod;
    label: string;
    total: number;
    count: number;
  }>;
  periodComparison: {
    currentMonth: string;
    currentMonthLabel: string;
    currentCollected: number;
    currentBilled: number;
    previousMonth: string;
    previousMonthLabel: string;
    previousCollected: number;
    previousBilled: number;
    deltaPercent: number;
  };
}

export interface ChargeHistoryEntry {
  id: string;
  charge_id: string;
  action: string;
  details: string;
  previous_due_date: string | null;
  new_due_date: string | null;
  previous_net_amount: number | null;
  new_net_amount: number | null;
  actor_name: string;
  created_at: string;
}

export interface PaymentReminderItem {
  id: string;
  student_id: string;
  charge_id: string | null;
  student_code: string;
  first_name: string;
  last_name: string;
  charge_label: string | null;
  guardian_name: string | null;
  guardian_email: string | null;
  guardian_phone: string | null;
  channel: ReminderChannel;
  subject: string;
  message: string;
  amount_due: number;
  status: 'sent' | 'queued' | 'recorded';
  sent_by_name: string;
  created_at: string;
}

export interface StudentFinancialStatementResponse {
  generatedAt: string;
  school: SchoolSettingsData;
  financialSettings: FinancialSettingsRecord;
  student: {
    id: string;
    student_code: string;
    first_name: string;
    last_name: string;
    birth_date: string | null;
  };
  guardian: {
    full_name: string;
    relationship: string;
    phone: string;
    email: string | null;
  } | null;
  enrollment: {
    class_id: string;
    class_name: string;
    class_level: string;
    academic_year_id: string;
    academic_year_name: string;
  } | null;
  charges: EnrichedChargeItem[];
  payments: EnrichedPaymentItem[];
  totals: {
    totalBase: number;
    totalDiscount: number;
    totalBilled: number;
    totalPaid: number;
    totalRemaining: number;
  };
}

export interface FinanceReportsResponse {
  generatedAt: string;
  currency: string;
  kpis: FinanceDashboardResponse['kpis'];
  byClass: FinanceDashboardResponse['unpaidByClass'];
  byCategory: FinanceDashboardResponse['categoryBreakdown'];
  byMethod: FinanceDashboardResponse['paymentMethodBreakdown'];
  monthlyEvolution: FinanceDashboardResponse['monthlyEvolution'];
  chargesCount: number;
  paymentsCount: number;
  debtorsCount: number;
}
