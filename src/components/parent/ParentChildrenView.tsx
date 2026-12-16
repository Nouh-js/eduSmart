import { CheckCircle2, ClipboardCheck, CreditCard, FileSpreadsheet, FileText, Users } from 'lucide-react';
import type { ParentChildSummary, ParentPortalPageId } from '../../types/portal';

interface ParentChildrenViewProps {
  childrenList: ParentChildSummary[];
  selectedStudentId: string;
  onSelectChild: (studentId: string) => void;
  onNavigateForChild: (studentId: string, pageId: ParentPortalPageId) => void;
}

export function ParentChildrenView({
  childrenList,
  selectedStudentId,
  onSelectChild,
  onNavigateForChild,
}: ParentChildrenViewProps) {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-[#2563EB]" />
          <span>Enfants rattachés à votre compte ({childrenList.length})</span>
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Sélectionnez un enfant pour consulter ses notes, bulletins, absences et frais de scolarité.
        </p>
      </section>

      {childrenList.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Aucun élève n’est actuellement rattaché à votre compte parent. Contactez l’administration
          de l’établissement.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {childrenList.map((child) => {
            const active = child.student_id === selectedStudentId;
            return (
              <div
                key={child.student_id}
                className={`rounded-xl border bg-white p-5 space-y-4 ${
                  active ? 'border-[#2563EB]' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-display font-bold text-slate-900">
                        {child.first_name} {child.last_name}
                      </h3>
                      {active && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Sélectionné
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-slate-500">
                      {child.student_code} · Lien : {child.relationship}
                    </p>
                  </div>
                  {!active && (
                    <button
                      type="button"
                      onClick={() => onSelectChild(child.student_id)}
                      className="px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                    >
                      Sélectionner
                    </button>
                  )}
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-xs space-y-1">
                  {child.current_enrollment ? (
                    <>
                      <p className="font-semibold text-slate-900">
                        Classe : {child.current_enrollment.class_name} (
                        {child.current_enrollment.class_level})
                      </p>
                      <p className="text-slate-600">
                        Année : {child.current_enrollment.academic_year_name}
                        {child.current_enrollment.homeroom_teacher_name
                          ? ` · Prof. principal : ${child.current_enrollment.homeroom_teacher_name}`
                          : ''}
                      </p>
                    </>
                  ) : (
                    <p className="text-slate-500">Aucune inscription active enregistrée.</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 text-xs pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigateForChild(child.student_id, 'parent_grades')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Notes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateForChild(child.student_id, 'parent_report_cards')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Bulletins</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateForChild(child.student_id, 'parent_attendance')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Absences</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateForChild(child.student_id, 'parent_finance')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Scolarité</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
