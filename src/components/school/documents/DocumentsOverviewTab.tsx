import {
  Archive,
  CheckCircle2,
  Clock,
  FileCheck2,
  FilePlus2,
  FileText,
  Inbox,
  Layers,
  Sparkles,
} from 'lucide-react';
import type {
  DocumentsOverviewResponse,
  DocumentTypeDefinition,
  GeneratedDocumentItem,
} from '../../../types/documents';
import { HarmonizedStatCard, ModuleSectionCard } from '../ui/SchoolUiPrimitives';
import {
  CATEGORY_LABELS,
  DocumentStatusBadge,
  formatDocDate,
  RequestStatusBadge,
} from './DocumentsShared';

interface DocumentsOverviewTabProps {
  overview: DocumentsOverviewResponse | null;
  loading: boolean;
  onStartGenerate: (documentType?: string) => void;
  onOpenTab: (tab: 'generated' | 'requests' | 'templates' | 'archives') => void;
  onInspectDocument: (doc: GeneratedDocumentItem) => void;
}

const QUICK_GENERATE_CODES = [
  'attestation_scolarite',
  'certificat_inscription',
  'attestation_paiement',
  'attestation_travail',
  'convocation_parents',
  'courrier_officiel',
];

export function DocumentsOverviewTab({
  overview,
  loading,
  onStartGenerate,
  onOpenTab,
  onInspectDocument,
}: DocumentsOverviewTabProps) {
  if (loading && !overview) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Chargement de la synthèse documentaire...
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Impossible de charger la vue d’ensemble documentaire.
      </div>
    );
  }

  const { kpis, recentDocuments, recentRequests, catalog } = overview;
  const quickTypes: DocumentTypeDefinition[] = QUICK_GENERATE_CODES.map((code) =>
    catalog.find((d) => d.code === code)
  ).filter((d): d is DocumentTypeDefinition => Boolean(d));

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <HarmonizedStatCard
          label="Total générés"
          value={kpis.totalGenerated}
          detail={`${kpis.activeTemplatesCount} modèles actifs`}
          icon={FileText}
          tone="accent"
          onClick={() => onOpenTab('generated')}
        />
        <HarmonizedStatCard
          label="Ce mois"
          value={kpis.monthGenerated}
          detail="Documents créés"
          icon={Layers}
        />
        <HarmonizedStatCard
          label="En attente validation"
          value={kpis.pendingValidation}
          detail={`${kpis.draftCount} brouillon(s)`}
          icon={Clock}
          tone={kpis.pendingValidation > 0 ? 'warning' : 'default'}
          onClick={() => onOpenTab('generated')}
        />
        <HarmonizedStatCard
          label="Validés"
          value={kpis.validatedCount}
          detail="Prêts & certifiés école"
          icon={CheckCircle2}
          tone="positive"
          onClick={() => onOpenTab('generated')}
        />
        <HarmonizedStatCard
          label="Demandes en cours"
          value={kpis.pendingRequests}
          detail="Parents & enseignants"
          icon={Inbox}
          tone={kpis.pendingRequests > 0 ? 'accent' : 'default'}
          onClick={() => onOpenTab('requests')}
        />
        <HarmonizedStatCard
          label="Archivés"
          value={kpis.archivedCount}
          detail="Conservation historique"
          icon={Archive}
          onClick={() => onOpenTab('archives')}
        />
      </div>

      {/* Raccourcis de génération */}
      <ModuleSectionCard
        title="Génération rapide depuis les dossiers scolaires"
        subtitle="Modèles administratifs configurables préremplis automatiquement avec les données réelles de l’établissement."
        action={
          <button
            type="button"
            onClick={() => onStartGenerate()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Nouveau document</span>
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {quickTypes.map((def) => (
            <button
              key={def.code}
              type="button"
              onClick={() => onStartGenerate(def.code)}
              className="group rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-[#2563EB]/50 p-4 text-left transition-all cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#2563EB] font-semibold">
                  {CATEGORY_LABELS[def.category]} · {def.defaultPrefix}
                </span>
                <FileCheck2 className="w-4 h-4 text-slate-400 group-hover:text-[#2563EB] shrink-0" />
              </div>
              <p className="text-xs font-semibold text-slate-900">{def.label}</p>
              <p className="text-[11px] text-slate-500 line-clamp-2">{def.description}</p>
            </button>
          ))}
        </div>

        <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 flex items-center justify-between gap-3 text-[11px] text-blue-950">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>
              <strong>Rédaction assistée par EduAdmin AI :</strong> rédigez un courrier, une
              convocation ou une note d’information depuis l’onglet « Générer un document » sans
              inventer de faits.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('templates')}
            className="text-[#2563EB] hover:underline font-medium shrink-0 cursor-pointer"
          >
            Voir les 17 modèles
          </button>
        </div>
      </ModuleSectionCard>

      {/* Activité récente */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ModuleSectionCard
          title="Derniers documents préparés"
          subtitle="Brouillons, validations en attente et documents délivrés."
          action={
            <button
              type="button"
              onClick={() => onOpenTab('generated')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              Tout voir
            </button>
          }
        >
          {recentDocuments.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Aucun document administratif enregistré pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 -mx-2">
              {recentDocuments.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onInspectDocument(doc)}
                  className="w-full px-2 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-700">
                        {doc.reference_code}
                      </span>
                      <span className="text-xs font-medium text-slate-900 truncate">
                        {doc.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {doc.beneficiary_name}
                      {doc.class_name ? ` · ${doc.class_name}` : ''} ·{' '}
                      {formatDocDate(doc.created_at)}
                    </p>
                  </div>
                  <DocumentStatusBadge status={doc.status} />
                </button>
              ))}
            </div>
          )}
        </ModuleSectionCard>

        <ModuleSectionCard
          title="Demandes de documents récentes"
          subtitle="Demandes soumises via les portails Parents & Enseignants."
          action={
            <button
              type="button"
              onClick={() => onOpenTab('requests')}
              className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              Traiter les demandes
            </button>
          }
        >
          {recentRequests.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Aucune demande enregistrée pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 -mx-2">
              {recentRequests.map((req) => (
                <div
                  key={req.id}
                  className="px-2 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-700">
                        {req.request_code}
                      </span>
                      <span className="text-xs font-medium text-slate-900 truncate">
                        {catalog.find((c) => c.code === req.document_type)?.label ||
                          req.document_type}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      Demandeur : {req.requester_name} ({req.requester_role}) ·{' '}
                      {formatDocDate(req.created_at)}
                    </p>
                  </div>
                  <RequestStatusBadge status={req.status} />
                </div>
              ))}
            </div>
          )}
        </ModuleSectionCard>
      </div>
    </div>
  );
}
