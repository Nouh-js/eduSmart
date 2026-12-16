import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import { financeApi } from '../../../services/financeApi';
import type { FinanceReportsResponse } from '../../../types/finance';
import type { AcademicYearItem, SchoolClassItem } from '../../../types/schoolApp';

interface FinanceReportsTabProps {
  academicYears: AcademicYearItem[];
  classes: SchoolClassItem[];
  selectedYearId: string;
  currency: string;
}

export function FinanceReportsTab({
  academicYears,
  classes,
  selectedYearId,
  currency,
}: FinanceReportsTabProps) {
  const [yearId, setYearId] = useState(selectedYearId || 'all');
  const [classId, setClassId] = useState('all');
  const [report, setReport] = useState<FinanceReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedYearId) setYearId(selectedYearId);
  }, [selectedYearId]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await financeApi.getReports({
        academicYearId: yearId,
        classId,
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de génération du rapport.');
    } finally {
      setLoading(false);
    }
  }, [yearId, classId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const effectiveCurrency = report?.currency || currency;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={yearId}
            onChange={(e) => setYearId(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes les années</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name}
              </option>
            ))}
          </select>
          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">Toutes les classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              void financeApi.downloadCsv('charges', { academicYearId: yearId, classId })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Échéances</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void financeApi.downloadCsv('payments', { academicYearId: yearId, classId })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Paiements</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void financeApi.downloadCsv('classes', { academicYearId: yearId, classId })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Par classe</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimer / PDF</span>
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {loading || !report ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Compilation des rapports financiers...
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-slate-500">Total facturé net</p>
              <p className="text-xl font-display font-bold font-mono tabular-nums text-slate-900">
                {report.kpis.totalBilled.toLocaleString('fr-FR')} {effectiveCurrency}
              </p>
              <p className="text-[11px] text-slate-400">{report.chargesCount} échéance(s)</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-slate-500">Total encaissé</p>
              <p className="text-xl font-display font-bold font-mono tabular-nums text-emerald-700">
                {report.kpis.totalCollected.toLocaleString('fr-FR')} {effectiveCurrency}
              </p>
              <p className="text-[11px] text-slate-400">{report.paymentsCount} paiement(s)</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-slate-500">Reste à recouvrer</p>
              <p className="text-xl font-display font-bold font-mono tabular-nums text-red-700">
                {report.kpis.totalUnpaid.toLocaleString('fr-FR')} {effectiveCurrency}
              </p>
              <p className="text-[11px] text-slate-400">{report.debtorsCount} élève(s) débiteur(s)</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-1">
              <p className="text-slate-500">Taux de recouvrement</p>
              <p className="text-xl font-display font-bold font-mono tabular-nums text-[#2563EB]">
                {report.kpis.collectionRate} %
              </p>
              <p className="text-[11px] text-slate-400">
                Retards : {report.kpis.overdueAmount.toLocaleString('fr-FR')} {effectiveCurrency}
              </p>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Ventilation par classe */}
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#2563EB]" />
                <h3 className="text-sm font-display font-bold text-slate-900">
                  Recouvrement par classe
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Classe</th>
                      <th className="px-4 py-2.5 font-medium">Facturé</th>
                      <th className="px-4 py-2.5 font-medium">Encaissé</th>
                      <th className="px-4 py-2.5 font-medium">Impayé</th>
                      <th className="px-5 py-2.5 font-medium text-right">Débiteurs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.byClass.map((c) => (
                      <tr key={c.classId}>
                        <td className="px-5 py-2.5 font-medium text-slate-900">{c.className}</td>
                        <td className="px-4 py-2.5 font-mono tabular-nums">
                          {c.billed.toLocaleString('fr-FR')} {effectiveCurrency}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-emerald-700">
                          {c.collected.toLocaleString('fr-FR')} {effectiveCurrency}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-red-700 font-semibold">
                          {c.unpaid.toLocaleString('fr-FR')} {effectiveCurrency}
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono">{c.debtorCount}</td>
                      </tr>
                    ))}
                    {report.byClass.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-5 py-6 text-center text-slate-500">
                          Aucune donnée par classe.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Ventilation par catégorie & modes de paiement */}
            <div className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100">
                  <h3 className="text-sm font-display font-bold text-slate-900">
                    Ventilation par catégorie de frais
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-5 py-2.5 font-medium">Catégorie</th>
                        <th className="px-4 py-2.5 font-medium">Facturé</th>
                        <th className="px-4 py-2.5 font-medium">Encaissé</th>
                        <th className="px-5 py-2.5 font-medium">Reste</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {report.byCategory.map((cat) => (
                        <tr key={cat.category}>
                          <td className="px-5 py-2.5 font-medium text-slate-900">{cat.label}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums">
                            {cat.billed.toLocaleString('fr-FR')} {effectiveCurrency}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-emerald-700">
                            {cat.collected.toLocaleString('fr-FR')} {effectiveCurrency}
                          </td>
                          <td className="px-5 py-2.5 font-mono tabular-nums text-red-700">
                            {cat.unpaid.toLocaleString('fr-FR')} {effectiveCurrency}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100">
                  <h3 className="text-sm font-display font-bold text-slate-900">
                    Encaissements par mode de règlement
                  </h3>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {report.byMethod.map((m) => (
                    <div key={m.method} className="px-6 py-3 flex items-center justify-between">
                      <span className="font-medium text-slate-800">
                        {m.label}{' '}
                        <span className="text-slate-400 font-mono">({m.count} op.)</span>
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {m.total.toLocaleString('fr-FR')} {effectiveCurrency}
                      </span>
                    </div>
                  ))}
                  {report.byMethod.length === 0 && (
                    <p className="px-6 py-5 text-center text-slate-500">
                      Aucun encaissement enregistré.
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
