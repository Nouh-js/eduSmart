import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Paperclip,
  Plus,
  X,
  XCircle,
} from 'lucide-react';
import { parentPortalApi } from '../../services/portalApi';
import type { ParentAttendanceResponse } from '../../types/portal';

interface ParentAttendanceViewProps {
  studentId: string;
  selectedYearId: string;
  canSubmitJustifications: boolean;
}

export function ParentAttendanceView({
  studentId,
  selectedYearId,
  canSubmitJustifications,
}: ParentAttendanceViewProps) {
  const [data, setData] = useState<ParentAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [linkedRecordId, setLinkedRecordId] = useState<string | null>(null);
  const [absenceDate, setAbsenceDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await parentPortalApi.getAttendance(studentId, selectedYearId || undefined);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement des absences impossible.');
    } finally {
      setLoading(false);
    }
  }, [studentId, selectedYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openJustificationModal = (record?: { id: string; attendance_date: string }) => {
    setLinkedRecordId(record?.id || null);
    setAbsenceDate(record?.attendance_date || new Date().toISOString().slice(0, 10));
    setReason('');
    setAttachmentName('');
    setAttachmentUrl('');
    setShowModal(true);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_400_000) {
      setError('La pièce jointe ne doit pas dépasser 1,4 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachmentName(file.name);
        setAttachmentUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitJustification = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await parentPortalApi.submitJustification({
        studentId,
        attendanceRecordId: linkedRecordId,
        absenceDate,
        reason,
        attachmentName: attachmentName || null,
        attachmentUrl: attachmentUrl || null,
      });
      setShowModal(false);
      setNotice('Votre justificatif a bien été transmis à l’administration pour validation.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi du justificatif impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}

      {/* Synthèse */}
      {data && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Absences</p>
            <p className="text-2xl font-display font-bold text-red-700 font-mono tabular-nums mt-1">
              {data.summary.absent}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Retards</p>
            <p className="text-2xl font-display font-bold text-amber-700 font-mono tabular-nums mt-1">
              {data.summary.late}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Justifiés</p>
            <p className="text-2xl font-display font-bold text-emerald-700 font-mono tabular-nums mt-1">
              {data.summary.justified}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Non justifiés</p>
            <p className="text-2xl font-display font-bold text-slate-900 font-mono tabular-nums mt-1">
              {data.summary.unjustified}
            </p>
          </div>
        </section>
      )}

      {/* Absences & Retards enregistrés */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#2563EB]" />
            <span>Absences & Retards enregistrés ({data?.records.length || 0})</span>
          </h2>
          {canSubmitJustifications && (
            <button
              type="button"
              onClick={() => openJustificationModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Soumettre un justificatif</span>
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Chargement...</div>
        ) : !data || data.records.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucune absence ou retard enregistré pour cet enfant sur cette période.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Classe</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Motif</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  {canSubmitJustifications && <th className="px-6 py-3 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.records.map((r) => (
                  <tr key={r.id}>
                    <td className="px-6 py-3 font-mono text-slate-800">{r.attendance_date}</td>
                    <td className="px-4 py-3 text-slate-700">{r.class_name}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {r.status === 'absent' ? 'Absence' : 'Retard'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.reason || '—'}</td>
                    <td className="px-4 py-3">
                      {r.justified ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Justifié
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <Clock className="w-3.5 h-3.5" /> À justifier
                        </span>
                      )}
                    </td>
                    {canSubmitJustifications && (
                      <td className="px-6 py-3 text-right">
                        {!r.justified && (
                          <button
                            type="button"
                            onClick={() => openJustificationModal(r)}
                            className="px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                          >
                            Justifier
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Historique des justificatifs soumis */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#2563EB]" />
            <span>Justificatifs transmis ({data?.justifications.length || 0})</span>
          </h3>
        </div>
        {!data || data.justifications.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Aucun justificatif soumis pour le moment.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {data.justifications.map((j) => (
              <div key={j.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">
                    Absence du <span className="font-mono">{j.absence_date}</span>
                  </p>
                  <p className="text-slate-700">{j.reason}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>Envoyé le {new Date(j.created_at).toLocaleDateString('fr-FR')}</span>
                    {j.attachment_url && (
                      <a
                        href={j.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={j.attachment_name || 'justificatif'}
                        className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>{j.attachment_name || 'Pièce jointe'}</span>
                      </a>
                    )}
                  </div>
                  {j.review_note && (
                    <p className="text-[11px] text-slate-600">
                      Réponse établissement : {j.review_note}
                    </p>
                  )}
                </div>

                <div className="shrink-0 font-medium">
                  {j.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" /> Approuvé
                    </span>
                  ) : j.status === 'rejected' ? (
                    <span className="inline-flex items-center gap-1 text-red-700">
                      <XCircle className="w-4 h-4" /> Refusé
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <Clock className="w-4 h-4" /> En attente
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Soumettre un justificatif d’absence
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitJustification(e)} className="space-y-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Date concernée *</span>
                <input
                  type="date"
                  required
                  value={absenceDate}
                  onChange={(e) => setAbsenceDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Motif détaillé *</span>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ex : Certificat médical / rendez-vous médical justifié..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <p className="font-medium text-slate-700">
                  Pièce justificative (optionnel · PDF/image max 1,4 Mo ou lien https://)
                </p>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  className="block w-full text-xs text-slate-600"
                />
                {attachmentName && (
                  <p className="text-[11px] text-emerald-700">
                    Fichier prêt : {attachmentName}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {submitting ? 'Transmission...' : 'Envoyer le justificatif'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
