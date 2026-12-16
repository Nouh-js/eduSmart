import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  ClipboardEdit,
  FileSpreadsheet,
  Mail,
  Phone,
  Search,
  Users,
  X,
} from 'lucide-react';
import { teacherPortalApi } from '../../services/portalApi';
import type {
  TeacherClassRosterResponse,
  TeacherPortalPageId,
  TeacherScopedClass,
} from '../../types/portal';

interface TeacherClassesViewProps {
  selectedYearId: string;
  onNavigateWithClass: (pageId: TeacherPortalPageId, classId: string) => void;
}

export function TeacherClassesView({
  selectedYearId,
  onNavigateWithClass,
}: TeacherClassesViewProps) {
  const [classes, setClasses] = useState<TeacherScopedClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [roster, setRoster] = useState<TeacherClassRosterResponse | null>(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await teacherPortalApi.getClasses(selectedYearId || undefined);
      setClasses(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement des classes.');
    } finally {
      setLoading(false);
    }
  }, [selectedYearId]);

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  const openRoster = async (classId: string) => {
    setSelectedClassId(classId);
    setRosterLoading(true);
    setStudentSearch('');
    setError(null);
    try {
      const res = await teacherPortalApi.getClassRoster(classId);
      setRoster(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger la liste des élèves.');
    } finally {
      setRosterLoading(false);
    }
  };

  const filteredStudents = (roster?.students || []).filter((s) => {
    if (!studentSearch.trim()) return true;
    const q = studentSearch.trim().toLowerCase();
    return (
      s.first_name.toLowerCase().includes(q) ||
      s.last_name.toLowerCase().includes(q) ||
      s.student_code.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#2563EB]" />
            <span>Classes et matières affectées ({classes.length})</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Seules les classes dans lesquelles vous intervenez sont affichées dans votre espace.
          </p>
        </div>
      </section>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Chargement de vos classes...
        </div>
      ) : classes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Aucune classe ne vous est affectée sur cette année scolaire.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {classes.map((cls) => (
            <div
              key={cls.id}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-display font-bold text-slate-900">{cls.name}</h3>
                    <p className="text-xs text-slate-500">
                      {cls.level}
                      {cls.section_group ? ` · ${cls.section_group}` : ''} · {cls.academic_year_name}
                    </p>
                  </div>
                  {cls.is_homeroom && (
                    <span className="text-[11px] font-medium text-[#2563EB]">
                      Prof. principal
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 border border-slate-100 p-2.5 text-center text-xs">
                  <div>
                    <p className="font-mono font-bold text-slate-900 tabular-nums">{cls.enrolled_count}</p>
                    <p className="text-[10px] text-slate-500">Élèves</p>
                  </div>
                  <div>
                    <p className="font-mono font-bold text-slate-900 tabular-nums">{cls.assessments_count}</p>
                    <p className="text-[10px] text-slate-500">Évaluations</p>
                  </div>
                  <div>
                    <p className="font-mono font-bold text-amber-700 tabular-nums">{cls.today_absences_count}</p>
                    <p className="text-[10px] text-slate-500">Abs. jour</p>
                  </div>
                </div>

                <div className="text-xs space-y-1">
                  <p className="text-[11px] font-medium text-slate-500">Matières enseignées</p>
                  {cls.subjects.length === 0 ? (
                    <p className="text-[11px] text-slate-400">Responsable de classe / suivi général</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {cls.subjects.map((sub) => (
                        <span
                          key={sub.id}
                          className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-700"
                        >
                          {sub.name} (c.{sub.coefficient})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => void openRoster(cls.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Liste des élèves</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateWithClass('teacher_attendance', cls.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>Appel</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateWithClass('teacher_grades', cls.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Notes</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateWithClass('teacher_assessments', cls.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <ClipboardEdit className="w-3.5 h-3.5" />
                  <span>Éval.</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Liste des élèves de la classe sélectionnée */}
      {selectedClassId && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900">
                Effectif — {roster?.classInfo.name || 'Classe'} ({filteredStudents.length} élève(s))
              </h3>
              <p className="text-[11px] text-slate-500">
                Coordonnées des responsables légaux et suivi des absences de la classe
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Rechercher un élève..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedClassId(null);
                  setRoster(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-800 border border-slate-200 rounded-lg cursor-pointer"
                aria-label="Fermer la liste"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {rosterLoading ? (
            <div className="p-8 text-center text-xs text-slate-500">Chargement des élèves...</div>
          ) : filteredStudents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucun élève inscrit dans cette classe.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 font-medium">Matricule</th>
                    <th className="px-4 py-3 font-medium">Élève</th>
                    <th className="px-4 py-3 font-medium">Responsable légal</th>
                    <th className="px-4 py-3 font-medium">Absences</th>
                    <th className="px-4 py-3 font-medium">Retards</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((st) => (
                    <tr key={st.id} className="hover:bg-slate-50/60">
                      <td className="px-6 py-3 font-mono text-slate-600">{st.student_code}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {st.last_name} {st.first_name}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <p className="font-medium">{st.primary_guardian_name || 'Non renseigné'}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                          {st.primary_guardian_phone && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="w-3 h-3" /> {st.primary_guardian_phone}
                            </span>
                          )}
                          {st.primary_guardian_email && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="w-3 h-3" /> {st.primary_guardian_email}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-red-700 tabular-nums">
                        {st.absences_count}
                      </td>
                      <td className="px-4 py-3 font-mono text-amber-700 tabular-nums">
                        {st.lates_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
