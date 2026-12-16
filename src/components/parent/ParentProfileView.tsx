import { useState, type FormEvent } from 'react';
import { Check, KeyRound, Mail, ShieldCheck, UserCircle2, Users } from 'lucide-react';
import { schoolAuthApi } from '../../services/apiClient';
import type { ParentChildSummary, PortalSchoolMeta } from '../../types/portal';

interface ParentProfileViewProps {
  parentName: string;
  parentEmail: string;
  school: PortalSchoolMeta;
  childrenList: ParentChildSummary[];
}

export function ParentProfileView({
  parentName,
  parentEmail,
  school,
  childrenList,
}: ParentProfileViewProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setSaving(true);
    try {
      await schoolAuthApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Mot de passe modifié avec succès.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de modifier le mot de passe.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
            <UserCircle2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-display font-bold text-slate-900">{parentName}</h2>
            <p className="text-xs text-slate-500">
              Compte Parent · {school.name}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-1">
            <p className="text-[11px] text-slate-500">Email de connexion</p>
            <p className="font-medium text-slate-900 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              <span>{parentEmail}</span>
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-1">
            <p className="text-[11px] text-slate-500">Contact établissement</p>
            <p className="font-medium text-slate-900">
              {school.contactEmail}
              {school.phone ? ` · ${school.phone}` : ''}
            </p>
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <h3 className="text-xs font-display font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#2563EB]" />
            <span>Enfants rattachés ({childrenList.length})</span>
          </h3>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
            {childrenList.map((c) => (
              <div key={c.student_id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    {c.first_name} {c.last_name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Lien : {c.relationship}
                    {c.current_enrollment ? ` · Classe ${c.current_enrollment.class_name}` : ''}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-slate-500">{c.student_code}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#2563EB]" />
          <span>Modifier mon mot de passe</span>
        </h3>

        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
            <Check className="w-4 h-4" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Mot de passe actuel *</span>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Nouveau mot de passe (8 car. min) *</span>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-slate-700">Confirmer le mot de passe *</span>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
          >
            {saving ? 'Mise à jour...' : 'Enregistrer le mot de passe'}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-[11px] text-emerald-700">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Accès strictement cloisonné à vos enfants</span>
        </div>
      </section>
    </div>
  );
}
