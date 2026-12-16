import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';

interface SuperAdminLoginProps {
  claimed: boolean;
  envConfigured: boolean;
  signingIn: boolean;
  authError: string | null;
  onClaimAdmin: (payload: { email: string; password: string; fullName: string }) => Promise<void>;
  onLoginAdmin: (payload: { email: string; password: string }) => Promise<void>;
  onBackToLanding: () => void;
}

export function SuperAdminLogin({
  claimed,
  envConfigured,
  signingIn,
  authError,
  onClaimAdmin,
  onLoginAdmin,
  onBackToLanding,
}: SuperAdminLoginProps) {
  const isFirstRunClaim = !claimed && !envConfigured;
  const [fullName, setFullName] = useState('Super Admin EduSmart');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isFirstRunClaim) {
      await onClaimAdmin({ email: email.trim(), password, fullName: fullName.trim() });
    } else {
      await onLoginAdmin({ email: email.trim(), password });
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col justify-between p-6">
      <div className="mx-auto w-full max-w-6xl flex items-center justify-between">
        <span className="text-lg font-display font-bold tracking-tight text-white">
          EduSmart AI
        </span>
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Retour au site commercial</span>
        </button>
      </div>

      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-800 bg-[#111827] p-8 space-y-6 shadow-2xl">
        <div className="space-y-2">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#2563EB]/15 text-[#60A5FA]">
            {isFirstRunClaim ? (
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Lock className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-white">
            {isFirstRunClaim ? 'Initialiser le Super Admin' : 'Super Admin Backoffice'}
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            {isFirstRunClaim
              ? 'Aucun compte administrateur n’est encore configuré. Définissez votre accès principal sécurisé.'
              : 'Console centrale d’exploitation commerciale, d’activation des établissements et de facturation EduSmart AI.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isFirstRunClaim && (
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Nom complet</span>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Administrateur Plateforme"
                className="w-full px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB]"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-slate-300">Email administrateur</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@edusmart.ai"
              className="w-full px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-slate-300">
              Mot de passe {isFirstRunClaim ? '(8 caractères minimum)' : ''}
            </span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB]"
            />
          </label>

          {authError && (
            <p
              role="alert"
              className="text-xs text-red-300 bg-red-950/50 border border-red-900 rounded-lg px-3.5 py-2.5"
            >
              {authError}
            </p>
          )}

          <button
            type="submit"
            disabled={signingIn}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            <span>
              {signingIn
                ? 'Vérification...'
                : isFirstRunClaim
                ? 'Créer l’accès Super Admin'
                : 'Se connecter au Backoffice'}
            </span>
          </button>
        </form>

        <p className="text-xs text-slate-500 leading-relaxed">
          Session signée côté serveur (HMAC-SHA256) et contrôle d’accès RBAC strict sur toutes les
          routes d’administration.
        </p>
      </div>

      <div className="mx-auto w-full max-w-6xl text-xs text-slate-600 flex items-center justify-between">
        <span>EduSmart AI · Administration plateforme</span>
        <span>Accès restreint</span>
      </div>
    </div>
  );
}
