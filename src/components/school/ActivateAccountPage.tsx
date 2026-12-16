import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import { schoolAuthApi } from '../../services/apiClient';
import { PLAN_LABELS } from '../backoffice/BackofficeHelpers';
import type { PlanCode } from '../../types/saas';

interface ActivateAccountPageProps {
  token: string;
  onGoToSchoolLogin: () => void;
  onBackToLanding: () => void;
}

export function ActivateAccountPage({
  token,
  onGoToSchoolLogin,
  onBackToLanding,
}: ActivateAccountPageProps) {
  const [loading, setLoading] = useState(true);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [inviteInfo, setInviteInfo] = useState<{
    email: string;
    schoolName: string;
    planCode: PlanCode;
    tenantId: string | null;
  } | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activated, setActivated] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!token) {
        setTokenError('Aucun jeton d’activation n’a été fourni dans le lien.');
        setLoading(false);
        return;
      }
      try {
        const info = await schoolAuthApi.verifyInvitation(token, 'account_activation');
        if (active) setInviteInfo(info);
      } catch (err) {
        if (active) {
          setTokenError(
            err instanceof Error ? err.message : 'Ce lien d’activation est invalide ou expiré.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (password.length < 8) {
      setSubmitError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setSubmitting(true);
    try {
      await schoolAuthApi.activateAccount(token, password);
      setActivated(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Impossible d’activer le compte.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col justify-between p-6">
      <div className="mx-auto w-full max-w-5xl flex items-center justify-between">
        <span className="text-lg font-display font-bold tracking-tight text-slate-900">
          EduSmart AI
        </span>
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Retour au site</span>
        </button>
      </div>

      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 space-y-6 shadow-xl">
        {loading ? (
          <p className="text-sm text-slate-600 text-center py-6">
            Vérification du lien d’activation sécurisé...
          </p>
        ) : tokenError ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto w-11 h-11 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-display font-bold text-slate-900">
              Lien d’activation indisponible
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">{tokenError}</p>
            <p className="text-xs text-slate-500">
              Demandez à l’administrateur EduSmart AI de renvoyer une nouvelle invitation depuis le
              Backoffice.
            </p>
            <button
              type="button"
              onClick={onGoToSchoolLogin}
              className="w-full py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
            >
              Aller à la connexion École
            </button>
          </div>
        ) : activated ? (
          <div className="space-y-5 text-center">
            <div className="mx-auto w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-display font-bold text-slate-900">
                Compte établissement activé
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Votre accès pour <strong className="text-slate-900">{inviteInfo?.schoolName}</strong>{' '}
                est prêt. Connectez-vous avec votre email{' '}
                <span className="font-mono text-slate-800">{inviteInfo?.email}</span> et le mot de
                passe que vous venez de définir.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToSchoolLogin}
              className="w-full min-h-[44px] py-2.5 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl cursor-pointer"
            >
              Se connecter à mon espace école
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB]">
                <KeyRound className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-display font-bold text-slate-900">
                Activer votre espace école
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Bienvenue sur EduSmart AI. Définissez votre mot de passe personnel pour accéder à{' '}
                <strong className="text-slate-900">{inviteInfo?.schoolName}</strong>.
              </p>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Email administrateur</span>
                <span className="font-mono font-medium text-slate-900">{inviteInfo?.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Formule attribuée</span>
                <span className="font-medium text-[#1D4ED8]">
                  {inviteInfo?.planCode ? PLAN_LABELS[inviteInfo.planCode] : 'Business'}
                </span>
              </div>
              {inviteInfo?.tenantId && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Identifiant espace</span>
                  <span className="font-mono text-slate-700">{inviteInfo.tenantId}</span>
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  Nouveau mot de passe (8 caractères minimum)
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  Confirmer le mot de passe
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              {submitError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
                >
                  {submitError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[46px] py-3 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-xl cursor-pointer"
              >
                {submitting ? 'Activation en cours...' : 'Activer mon compte établissement'}
              </button>
            </form>
          </>
        )}
      </div>

      <div className="mx-auto w-full max-w-5xl text-xs text-slate-500 flex items-center justify-between">
        <span>EduSmart AI · Activation sécurisée</span>
        <span>Lien temporaire à usage unique</span>
      </div>
    </div>
  );
}
