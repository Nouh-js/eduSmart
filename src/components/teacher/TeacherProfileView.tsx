import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Check, KeyRound, Mail, Phone, ShieldCheck, UserCircle2 } from 'lucide-react';
import { schoolAuthApi } from '../../services/apiClient';
import { teacherPortalApi } from '../../services/portalApi';
import type { TeacherProfileResponse } from '../../types/portal';

export function TeacherProfileView() {
  const [profile, setProfile] = useState<TeacherProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await teacherPortalApi.getProfile();
      setProfile(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger votre profil.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);
    if (newPassword.length < 8) {
      setPasswordError('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('La confirmation du mot de passe ne correspond pas.');
      return;
    }
    setSavingPassword(true);
    try {
      await schoolAuthApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice('Votre mot de passe a été mis à jour avec succès.');
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Impossible de modifier le mot de passe.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement de votre profil enseignant...
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
        {error || 'Profil indisponible.'}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Fiche Enseignant */}
      <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
              <UserCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-display font-bold text-slate-900">
                {profile.user.fullName}
              </h2>
              <p className="text-xs text-slate-500">
                Portail Enseignant · {profile.school.name}
              </p>
            </div>
          </div>
          {profile.teacher && (
            <span className="font-mono text-xs text-slate-600">{profile.teacher.employee_code}</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-1">
            <p className="text-[11px] text-slate-500">Adresse email</p>
            <p className="font-medium text-slate-900 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              <span>{profile.user.email}</span>
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-1">
            <p className="text-[11px] text-slate-500">Téléphone</p>
            <p className="font-mono font-medium text-slate-900 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span>{profile.teacher?.phone || 'Non renseigné'}</span>
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-1">
            <p className="text-[11px] text-slate-500">Spécialité principale</p>
            <p className="font-medium text-slate-900">
              {profile.teacher?.specialty || 'Enseignement général'}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 space-y-1">
            <p className="text-[11px] text-slate-500">Niveaux enseignés</p>
            <p className="font-medium text-slate-900">
              {profile.teacher && profile.teacher.levels.length > 0
                ? profile.teacher.levels.join(', ')
                : 'Tous niveaux affectés'}
            </p>
          </div>
        </div>

        <div className="space-y-2.5 pt-2">
          <h3 className="text-xs font-display font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#2563EB]" />
            <span>Classes & matières assignées ({profile.classes.length})</span>
          </h3>
          {profile.classes.length === 0 ? (
            <p className="text-xs text-slate-500">Aucune classe active associée.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
              {profile.classes.map((c) => (
                <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {c.name} ({c.level})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {c.subjects.length > 0
                        ? c.subjects.map((s) => `${s.name} (c.${s.coefficient})`).join(' · ')
                        : c.is_homeroom
                        ? 'Professeur principal'
                        : 'Intervenant'}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-600">
                    {c.enrolled_count} élève(s)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Sécurité & Mot de passe */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#2563EB]" />
          <span>Sécurité du compte</span>
        </h3>
        <p className="text-xs text-slate-500">
          Modifiez votre mot de passe personnel. Votre accès reste cloisonné à l’établissement{' '}
          <strong>{profile.school.name}</strong>.
        </p>

        {passwordError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {passwordError}
          </div>
        )}
        {passwordNotice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
            <Check className="w-4 h-4" />
            <span>{passwordNotice}</span>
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
            disabled={savingPassword}
            className="w-full py-2.5 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
          >
            {savingPassword ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-[11px] text-emerald-700">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Droits limités aux classes et matières assignées</span>
        </div>
      </section>
    </div>
  );
}
