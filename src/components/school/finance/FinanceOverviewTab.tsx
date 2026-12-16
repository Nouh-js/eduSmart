import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CreditCard,
  Percent,
  TrendingUp,
  Users,
  Wallet,
  CalendarCheck,
} from 'lucide-react';
import { financeApi } from '../../../services/financeApi';
import {
  FEE_CATEGORY_LABELS,
  type EnrichedFeeTypeItem,
  type FinanceDashboardResponse,
  type FinanceSectionTab,
} from '../../../types/finance';
import type { AcademicYearItem, SchoolClassItem } from '../../../types/schoolApp';
import { HarmonizedStatCard } from '../ui/SchoolUiPrimitives';

interface FinanceOverviewTabProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  currency: string;
  onNavigateTab: (tab: FinanceSectionTab) => void;
}

export function FinanceOverviewTab({
  academicYears,
  classes,
  selectedYearId,
  currency,
  onNavigateTab,
}: FinanceOverviewTabProps) {
  const [yearId, setYearId] = useState(selectedYearId || 'all');
  const [month, setMonth] = useState('all');
  const [classId, setClassId] = useState('all');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [feeTypeId, setFeeTypeId] = useState('all');

  const [feeTypes, setFeeTypes] = useState<EnrichedFeeTypeItem[]>([]);
  const [data, setData] = useState<FinanceDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedYearId) setYearId(selectedYearId);
  }, [selectedYearId]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, ft] = await Promise.all([
        financeApi.getDashboard({
          academicYearId: yearId,
          month,
          classId,
          feeTypeId,
          category,
          status,
        }),
        financeApi.listFeeTypes(),
      ]);
      setData(dash);
      setFeeTypes(ft.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [yearId, month, classId, feeTypeId, category, status]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const effectiveCurrency = data?.currency || currency;
  const kpis = data?.kpis;

  // Préparer les coordonnées de la courbe d'évolution des encaissements (SVG sans dépendance)
  const monthly = data?.monthlyEvolution || [];
  const maxMonthlyVal = Math.max(
    1,
    ...monthly.map((m) => Math.max(m.billed, m.collected))
  );

  const monthOptions = Array.from(
    new Set([
      ...monthly.map((m) => m.month),
      new Date().toISOString().slice(0, 7),
    ])
  ).sort();

  const totalCategoryBilled = Math.max(
    1,
    ...(data?.categoryBreakdown || []).map((c) => c.billed),
    (data?.categoryBreakdown || []).reduce((s, c) => s + c.billed, 0)
  );
  const sumCategoryBilled = Math.max(
    1,
    (data?.categoryBreakdown || []).reduce((s, c) => s + c.billed, 0)
  );
  const maxClassUnpaid = Math.max(
    1,
    ...(data?.unpaidByClass || []).map((c) => Math.max(c.unpaid, c.collected))
  );

  return (
    <div className="space-y-6">
      {/* Barre de filtres multi-critères */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Année scolaire</span>
          <select
            value={yearId}
            onChange={(e) => setYearId(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes les années</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Mois</span>
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
          >
            <option value="all">Tous les mois</option>
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Classe</span>
          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes les classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Catégorie de frais</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes catégories</option>
            {Object.entries(FEE_CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Type de frais</span>
          <select
            value={feeTypeId}
            onChange={(e) => setFeeTypeId(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Tous types</option>
            {feeTypes.map((ft) => (
              <option key={ft.id} value={ft.id}>
                {ft.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Statut</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Tous statuts</option>
            <option value="upcoming">À venir</option>
            <option value="pending">En attente</option>
            <option value="partial">Partiellement payé</option>
            <option value="paid">Payé</option>
            <option value="overdue">En retard</option>
          </select>
        </label>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* 8 KPIs financiers en temps réel */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <HarmonizedStatCard
          label="Total facturé"
          value={`${(kpis?.totalBilled ?? 0).toLocaleString('fr-FR')} ${effectiveCurrency}`}
          detail="Montant net des échéances actives"
          icon={CreditCard}
          tone="accent"
          onClick={() => onNavigateTab('charges')}
        />
        <HarmonizedStatCard
          label="Paiements encaissés"
          value={`${(kpis?.totalCollected ?? 0).toLocaleString('fr-FR')} ${effectiveCurrency}`}
          detail="Règlements validés et reçus émis"
          icon={Wallet}
          tone="positive"
          onClick={() => onNavigateTab('payments')}
        />
        <HarmonizedStatCard
          label="Montant des impayés"
          value={`${(kpis?.totalUnpaid ?? 0).toLocaleString('fr-FR')} ${effectiveCurrency}`}
          detail="Solde restant à recouvrer"
          icon={AlertCircle}
          tone={(kpis?.totalUnpaid ?? 0) > 0 ? 'warning' : 'positive'}
          onClick={() => onNavigateTab('unpaid')}
        />
        <HarmonizedStatCard
          label="Paiements du mois"
          value={`${(kpis?.monthCollected ?? 0).toLocaleString('fr-FR')} ${effectiveCurrency}`}
          detail={data?.periodComparison.currentMonthLabel || 'Mois en cours'}
          icon={CalendarCheck}
          tone="positive"
          onClick={() => onNavigateTab('payments')}
        />
        <HarmonizedStatCard
          label="Échéances à venir"
          value={`${(kpis?.upcomingAmount ?? 0).toLocaleString('fr-FR')} ${effectiveCurrency}`}
          detail={`${kpis?.upcomingCount ?? 0} échéance(s) planifiée(s)`}
          icon={CalendarClock}
          tone="default"
          onClick={() => onNavigateTab('charges')}
        />
        <HarmonizedStatCard
          label="Paiements en retard"
          value={`${(kpis?.overdueAmount ?? 0).toLocaleString('fr-FR')} ${effectiveCurrency}`}
          detail={`${kpis?.overdueCount ?? 0} échéance(s) échue(s)`}
          icon={AlertCircle}
          tone={(kpis?.overdueCount ?? 0) > 0 ? 'danger' : 'positive'}
          onClick={() => onNavigateTab('unpaid')}
        />
        <HarmonizedStatCard
          label="Taux de recouvrement"
          value={`${(kpis?.collectionRate ?? 0).toLocaleString('fr-FR')} %`}
          detail="Encaissé / Facturé net"
          icon={Percent}
          tone={(kpis?.collectionRate ?? 0) >= 80 ? 'positive' : 'warning'}
          onClick={() => onNavigateTab('reports')}
        />
        <HarmonizedStatCard
          label="Élèves débiteurs"
          value={kpis?.debtorStudentsCount ?? 0}
          detail="Comptes avec solde ouvert"
          icon={Users}
          tone={(kpis?.debtorStudentsCount ?? 0) > 0 ? 'warning' : 'positive'}
          onClick={() => onNavigateTab('unpaid')}
        />
      </section>

      {loading && !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Calcul des indicateurs et graphiques financiers...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Graphique 1 : Évolution des encaissements (courbe SVG) */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Évolution des encaissements
                </h3>
                <p className="text-[11px] text-slate-500">
                  Montants réglés par mois ({effectiveCurrency})
                </p>
              </div>
              <TrendingUp className="w-4 h-4 text-[#2563EB]" />
            </div>

            {monthly.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                Aucune donnée mensuelle disponible pour ces filtres.
              </p>
            ) : (
              <div className="space-y-3">
                <svg viewBox="0 0 560 160" className="w-full h-40 overflow-visible">
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = 135 - ratio * 115;
                    return (
                      <line
                        key={ratio}
                        x1={10}
                        x2={550}
                        y1={y}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                  {(() => {
                    const pts = monthly.map((m, idx) => {
                      const x =
                        monthly.length === 1
                          ? 280
                          : 24 + (idx / (monthly.length - 1)) * 512;
                      const y = 135 - (m.collected / maxMonthlyVal) * 115;
                      return { x, y, item: m };
                    });
                    const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');
                    const area = `24,135 ${poly} ${pts[pts.length - 1].x},135`;
                    return (
                      <>
                        {pts.length > 1 && (
                          <polygon points={area} fill="#2563EB" fillOpacity="0.08" />
                        )}
                        {pts.length > 1 && (
                          <polyline
                            fill="none"
                            stroke="#2563EB"
                            strokeWidth="2.5"
                            points={poly}
                          />
                        )}
                        {pts.map((p) => (
                          <g key={p.item.month}>
                            <circle cx={p.x} cy={p.y} r="4" fill="#2563EB" />
                            <text
                              x={p.x}
                              y={153}
                              textAnchor="middle"
                              fontSize="10"
                              fill="#64748B"
                              fontFamily="monospace"
                            >
                              {p.item.month.slice(2)}
                            </text>
                          </g>
                        ))}
                      </>
                    );
                  })()}
                </svg>
              </div>
            )}
          </section>

          {/* Graphique 2 : Paiements vs Facturé par mois */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Paiements vs Facturé par mois
                </h3>
                <p className="text-[11px] text-slate-500">
                  Comparaison mensuelle facturation nette / recouvrement
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <span className="w-2.5 h-2.5 bg-slate-300 inline-block rounded-xs" /> Facturé
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <span className="w-2.5 h-2.5 bg-emerald-600 inline-block rounded-xs" /> Encaissé
                </span>
              </div>
            </div>

            {monthly.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                Aucune échéance ou paiement sur la période.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1 text-xs">
                {monthly.map((m) => (
                  <div key={m.month} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-700">{m.label}</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {m.collected.toLocaleString('fr-FR')} / {m.billed.toLocaleString('fr-FR')}{' '}
                        {effectiveCurrency}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-sm overflow-hidden relative">
                      <div
                        className="h-full bg-slate-300"
                        style={{ width: `${Math.min(100, (m.billed / maxMonthlyVal) * 100)}%` }}
                      />
                      <div
                        className="h-full bg-emerald-600 absolute inset-y-0 left-0"
                        style={{ width: `${Math.min(100, (m.collected / maxMonthlyVal) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Graphique 3 : Répartition par catégorie de frais */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h3 className="text-sm font-display font-bold text-slate-900">
                Répartition par catégorie de frais
              </h3>
              <p className="text-[11px] text-slate-500">
                Volume facturé et part relative par nature de frais
              </p>
            </div>

            {(data?.categoryBreakdown || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Aucune catégorie facturée sur ce périmètre.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                {(data?.categoryBreakdown || []).map((cat) => {
                  const pct = Math.round((cat.billed / sumCategoryBilled) * 1000) / 10;
                  return (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-800">{cat.label}</span>
                        <span className="font-mono tabular-nums text-slate-700">
                          {cat.billed.toLocaleString('fr-FR')} {effectiveCurrency}{' '}
                          <span className="text-slate-400">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className="h-full bg-[#2563EB]"
                          style={{
                            width: `${Math.min(100, (cat.billed / totalCategoryBilled) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Graphique 4 : Impayés par classe + Comparaison de périodes */}
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Impayés & Recouvrement par classe
                </h3>
                <p className="text-[11px] text-slate-500">
                  Solde restant dû par classe sur les filtres actifs
                </p>
              </div>

              {(data?.unpaidByClass || []).length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  Aucune classe facturée sur ce périmètre.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-44 overflow-y-auto pr-1 text-xs">
                  {(data?.unpaidByClass || []).map((cls) => (
                    <div key={cls.classId} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-800">
                          {cls.className}{' '}
                          <span className="text-slate-400">
                            ({cls.debtorCount} débiteur{cls.debtorCount > 1 ? 's' : ''})
                          </span>
                        </span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            cls.unpaid > 0 ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {cls.unpaid.toLocaleString('fr-FR')} {effectiveCurrency}
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-sm overflow-hidden">
                        <div
                          className={`h-full ${cls.unpaid > 0 ? 'bg-amber-500' : 'bg-emerald-600'}`}
                          style={{
                            width: `${Math.min(
                              100,
                              ((cls.unpaid > 0 ? cls.unpaid : cls.collected) / maxClassUnpaid) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Graphique / Carte 5 : Comparaison des périodes */}
            {data?.periodComparison && (
              <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-display font-bold text-slate-900">
                      Comparaison des périodes
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {data.periodComparison.currentMonthLabel} vs{' '}
                      {data.periodComparison.previousMonthLabel}
                    </p>
                  </div>
                  <span
                    className={`font-mono tabular-nums font-bold text-sm ${
                      data.periodComparison.deltaPercent >= 0
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {data.periodComparison.deltaPercent >= 0 ? '+' : ''}
                    {data.periodComparison.deltaPercent}%
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-0.5">
                    <p className="text-[11px] text-slate-500">
                      {data.periodComparison.currentMonthLabel}
                    </p>
                    <p className="font-mono tabular-nums font-bold text-slate-900">
                      {data.periodComparison.currentCollected.toLocaleString('fr-FR')}{' '}
                      {effectiveCurrency}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      Facturé : {data.periodComparison.currentBilled.toLocaleString('fr-FR')}{' '}
                      {effectiveCurrency}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-0.5">
                    <p className="text-[11px] text-slate-500">
                      {data.periodComparison.previousMonthLabel}
                    </p>
                    <p className="font-mono tabular-nums font-bold text-slate-700">
                      {data.periodComparison.previousCollected.toLocaleString('fr-FR')}{' '}
                      {effectiveCurrency}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      Facturé : {data.periodComparison.previousBilled.toLocaleString('fr-FR')}{' '}
                      {effectiveCurrency}
                    </p>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
