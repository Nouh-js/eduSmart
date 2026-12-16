import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Building2, CheckCircle2, KeyRound, Lock } from 'lucide-react';
import { schoolAuthApi } from '../../services/apiClient';
import type { SchoolContextResponse } from '../../types/saas';

type SchoolAuthMode = 'login' | 'forgot' | 'reset';

interface SchoolLoginPageProps {
  mode: SchoolAuthMode;
  resetToken?: string;
  onAuthenticated: (context: SchoolContextResponse) => void;
  onNavigateMode: (mode: SchoolAuthMode, token?: string) => void;
  onBackToLanding: () => void;
}

export function SchoolLoginPage({
  mode,
  resetToken,
  onAuthenticated,
  onNavigateMode,
  onBackToLanding,
}: SchoolLoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotResult, setForgotResult] = useState<{
    accepted: boolean;
    previewResetUrl: string | null;
  } | null>(null);
  const [resetDone, setResetDone] = useState(false);

  const [resetInfo, setResetInfo] = useState<{ email: string; schoolName: string } | null>(null);

  useEffect(() => {
    setError(null);
    if (mode === 'reset' && resetToken) {
      schoolAuthApi
        .verifyInvitation(resetToken, 'password_reset')
        .then((info) => setResetInfo({ email: info.email, schoolName: info.schoolName }))
        .catch((err) =>
          setError(err instanceof Error ? err.message : 'Lien de réinitialisation invalide.')
        );
    }
  }, [mode, resetToken]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const ctx = await schoolAuthApi.loginSchool(email.trim(), password);
      onAuthenticated(ctx);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connexion impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await schoolAuthApi.forgotPassword(email.trim());
      setForgotResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la demande.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    if (!resetToken) {
      setError('Jeton manquant.');
      return;
    }
    setBusy(true);
    try {
      await schoolAuthApi.resetPassword(resetToken, password);
      setResetDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Réinitialisation impossible.');
    } finally {
      setBusy(false);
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
          <span>Retour au site commercial</span>
        </button>
      </div>

      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 space-y-6 shadow-xl">
        {mode === 'login' && (
          <>
            <div className="space-y-2">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB]">
                <Building2 className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-display font-bold text-slate-900">
                Connexion Espace École
              </h1>
              <p className="text-sm text-slate-600">
                Accédez au tableau de bord de votre établissement avec votre compte activé.
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Email établissement</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="direction@ecole-atlas.ma"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Mot de passe</span>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#2563EB]"
                />
              </label>

              {error && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 py-3 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-xl cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>{busy ? 'Connexion...' : 'Accéder à mon espace école'}</span>
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => onNavigateMode('forgot')}
                  className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                >
                  Mot de passe oublié ?
                </button>
              </div>
            </form>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <div className="space-y-2">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB]">
                <KeyRound className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-display font-bold text-slate-900">
                Mot de passe oublié
              </h1>
              <p className="text-sm text-slate-600">
                Saisissez votre adresse email pour recevoir un lien temporaire de réinitialisation.
              </p>
            </div>

            {forgotResult ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 space-y-2">
                  <p className="font-semibold">
                    Si un compte correspond à cet email, un lien de réinitialisation a été généré.
                  </p>
                  {forgotResult.previewResetUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        const url = new URL(forgotResult.previewResetUrl!, window.location.origin);
                        const tok = url.searchParams.get('token') || '';
                        onNavigateMode('reset', tok);
                      }}
                      className="text-xs font-medium text-[#2563EB] underline cursor-pointer break-all text-left"
                    >
                      Ouvrir le lien de réinitialisation ({forgotResult.previewResetUrl})
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setForgotResult(null);
                    onNavigateMode('login');
                  }}
                  className="w-full py-2.5 text-xs font-medium text-white bg-slate-900 rounded-xl cursor-pointer"
                >
                  Retour à la connexion
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgot} className="space-y-4">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="direction@ecole.ma"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                {error && <p className="text-xs text-red-700">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 text-sm font-medium text-white bg-[#2563EB] rounded-xl cursor-pointer"
                >
                  {busy ? 'Envoi...' : 'Envoyer le lien de réinitialisation'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateMode('login')}
                  className="w-full text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Annuler
                </button>
              </form>
            )}
          </>
        )}

        {mode === 'reset' && (
          <>
            {resetDone ? (
              <div className="space-y-4 text-center">
                <div className="mx-auto w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h1 className="text-xl font-display font-bold text-slate-900">
                  Mot de passe mis à jour
                </h1>
                <p className="text-sm text-slate-600">
                  Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateMode('login')}
                  className="w-full py-2.5 text-sm font-medium text-white bg-[#2563EB] rounded-xl cursor-pointer"
                >
                  Se connecter
                </button>
              </div>
            ) : (
              <form onSubmit={handleReset} className="space-y-4">
                <h1 className="text-xl font-display font-bold text-slate-900">
                  Définir un nouveau mot de passe
                </h1>
                {resetInfo && (
                  <p className="text-xs text-slate-600">
                    Compte : <span className="font-mono">{resetInfo.email}</span>
                  </p>
                )}
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nouveau mot de passe (8 car. min)"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirmer le mot de passe"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-xl"
                />
                {error && <p className="text-xs text-red-700">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 text-sm font-medium text-white bg-[#2563EB] rounded-xl cursor-pointer"
                >
                  {busy ? 'Mise à jour...' : 'Valider le mot de passe'}
                </button>
              </form>
            )}
          </>
        )}
      </div>

      <div className="mx-auto w-full max-w-5xl text-xs text-slate-500 flex items-center justify-between">
        <span>EduSmart AI · Espace Établissement Multi-Tenant</span>
        <span>Données cloisonnées par établissement</span>
      </div>
    </div>
  );
}
