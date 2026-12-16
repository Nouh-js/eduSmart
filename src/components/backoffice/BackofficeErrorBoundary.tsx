import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { FIREBASE_CONSOLE_DB_URL } from '../../firebase';

interface Props {
  children: ReactNode;
  onResetView?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export class BackofficeErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
    isQuotaError: false,
  };

  static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'Erreur inattendue';
    const isQuotaError = raw.toLowerCase().includes('quota exceeded');
    return {
      hasError: true,
      errorMessage: raw,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('BackofficeErrorBoundary:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 bg-white p-8 space-y-5">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-red-50 text-red-700">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-display font-bold text-slate-900">
              {this.state.isQuotaError
                ? 'Quota Firestore journalier atteint'
                : 'Erreur d’accès au Backoffice'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {this.state.isQuotaError
                ? 'Le quota gratuit quotidien de lectures/écritures Firestore a été atteint. Il sera réinitialisé le lendemain à minuit (heure du Pacifique).'
                : 'Une erreur technique ou de permission est survenue lors de la communication avec Firestore.'}
            </p>
            <p className="text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3 break-all">
              {this.state.errorMessage}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '', isQuotaError: false });
                this.props.onResetView?.();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Réessayer</span>
            </button>
            {this.state.isQuotaError && (
              <a
                href={`${FIREBASE_CONSOLE_DB_URL}?openUpgradeDialog=true`}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-medium text-[#2563EB] hover:underline"
              >
                Ouvrir la console Firebase →
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }
}
