import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Power, Sparkles, X } from 'lucide-react';
import { financeApi } from '../../../services/financeApi';
import {
  FEE_CATEGORY_LABELS,
  PERIODICITY_LABELS,
  type EnrichedFeeTypeItem,
  type FeeCategory,
  type FeePeriodicity,
} from '../../../types/finance';
import type { SchoolClassItem } from '../../../types/schoolApp';

interface FinanceFeesTabProps {
  classes: SchoolClassItem[];
  levels: string[];
  currency: string;
  onApplyFeeToSchedule: (feeType: EnrichedFeeTypeItem) => void;
}

export function FinanceFeesTab({
  classes,
  levels,
  currency,
  onApplyFeeToSchedule,
}: FinanceFeesTabProps) {
  const [feeTypes, setFeeTypes] = useState<EnrichedFeeTypeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Création
  const [name, setName] = useState('');
  const [category, setCategory] = useState<FeeCategory>('mensualite');
  const [defaultAmount, setDefaultAmount] = useState<number>(1200);
  const [periodicity, setPeriodicity] = useState<FeePeriodicity>('mensuel');
  const [targetLevel, setTargetLevel] = useState('');
  const [targetClassId, setTargetClassId] = useState('');
  const [description, setDescription] = useState('');

  // Édition modale
  const [editing, setEditing] = useState<EnrichedFeeTypeItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState<FeeCategory>('mensualite');
  const [editAmount, setEditAmount] = useState(0);
  const [editPeriodicity, setEditPeriodicity] = useState<FeePeriodicity>('unique');
  const [editLevel, setEditLevel] = useState('');
  const [editClassId, setEditClassId] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const loadFees = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await financeApi.listFeeTypes();
      setFeeTypes(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du barème.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFees();
  }, [loadFees]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await financeApi.createFeeType({
        name,
        category,
        defaultAmount,
        periodicity,
        targetLevel: targetLevel || null,
        targetClassId: targetClassId || null,
        description: description || null,
      });
      setName('');
      setDescription('');
      setTargetLevel('');
      setTargetClassId('');
      await loadFees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (ft: EnrichedFeeTypeItem) => {
    setEditing(ft);
    setEditName(ft.name);
    setEditCategory(ft.category);
    setEditAmount(ft.default_amount);
    setEditPeriodicity(ft.periodicity || 'unique');
    setEditLevel(ft.target_level || '');
    setEditClassId(ft.target_class_id || '');
    setEditDesc(ft.description || '');
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      await financeApi.updateFeeType(editing.id, {
        name: editName,
        category: editCategory,
        defaultAmount: editAmount,
        periodicity: editPeriodicity,
        targetLevel: editLevel || null,
        targetClassId: editClassId || null,
        description: editDesc || null,
      });
      setEditing(null);
      await loadFees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleEnabled = async (ft: EnrichedFeeTypeItem) => {
    setBusy(true);
    setError(null);
    try {
      await financeApi.updateFeeType(ft.id, { enabled: ft.enabled === 0 });
      await loadFees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
    } finally {
      setBusy(false);
    }
  };

  const visibleFeeTypes = feeTypes.filter((f) =>
    categoryFilter === 'all' ? true : f.category === categoryFilter
  );

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Formulaire création */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-xs">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900">
              Nouveau modèle de frais
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Configurez librement vos tarifs (inscription, scolarité, transport, cantine, options...).
            </p>
          </div>

          <form onSubmit={handleCreate} className="space-y-3">
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Libellé du frais *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Scolarité Primaire, Cantine mensuelle..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Catégorie *</span>
                <select
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value as FeeCategory;
                    setCategory(nextCat);
                    if (['mensualite', 'transport', 'cantine'].includes(nextCat)) {
                      setPeriodicity('mensuel');
                    } else if (['inscription', 'reinscription', 'fournitures'].includes(nextCat)) {
                      setPeriodicity('annuel');
                    } else {
                      setPeriodicity('unique');
                    }
                  }}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {Object.entries(FEE_CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Périodicité</span>
                <select
                  value={periodicity}
                  onChange={(e) => setPeriodicity(e.target.value as FeePeriodicity)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {Object.entries(PERIODICITY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Montant indicatif ({currency}) *</span>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={defaultAmount}
                onChange={(e) => setDefaultAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Niveau ciblé (opt.)</span>
                <select
                  value={targetLevel}
                  onChange={(e) => setTargetLevel(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Tous niveaux</option>
                  {levels.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Classe ciblée (opt.)</span>
                <select
                  value={targetClassId}
                  onChange={(e) => setTargetClassId(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Toutes classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Description (opt.)</span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Inclut manuels et assurance scolaire"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ajouter au barème</span>
            </button>
          </form>
        </section>

        {/* Catalogue configuré */}
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-bold text-slate-900">
                Catalogue des frais scolaires ({visibleFeeTypes.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Modifiez les tarifs, désactivez un frais ou appliquez-le directement à une classe.
              </p>
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">Toutes les catégories</option>
              {Object.entries(FEE_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Chargement du barème...</div>
          ) : visibleFeeTypes.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Aucun type de frais configuré pour ce filtre.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3 font-medium">Libellé & Code</th>
                    <th className="px-4 py-3 font-medium">Catégorie</th>
                    <th className="px-4 py-3 font-medium">Périodicité</th>
                    <th className="px-4 py-3 font-medium">Cible</th>
                    <th className="px-4 py-3 font-medium">Montant</th>
                    <th className="px-4 py-3 font-medium">Statut</th>
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleFeeTypes.map((ft) => (
                    <tr key={ft.id} className={ft.enabled === 0 ? 'bg-slate-50/70 opacity-70' : ''}>
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{ft.name}</p>
                        <p className="font-mono text-[11px] text-slate-400">
                          {ft.code}
                          {ft.description ? ` · ${ft.description}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {FEE_CATEGORY_LABELS[ft.category] || ft.category}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {PERIODICITY_LABELS[ft.periodicity || 'unique'] || ft.periodicity}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {ft.target_class_name || ft.target_level || 'Général'}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-bold text-slate-900">
                        {ft.default_amount.toLocaleString('fr-FR')} {currency}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            ft.enabled === 1 ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {ft.enabled === 1 ? 'Actif' : 'Désactivé'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {ft.enabled === 1 && (
                            <button
                              type="button"
                              onClick={() => onApplyFeeToSchedule(ft)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                              title="Appliquer ce frais à un élève ou une classe"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Appliquer</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(ft)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
                            title="Modifier"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleEnabled(ft)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
                            title={ft.enabled === 1 ? 'Désactiver' : 'Réactiver'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Modale d'édition */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-display font-bold text-slate-900">
                Modifier le modèle de frais ({editing.code})
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Libellé</span>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Catégorie</span>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as FeeCategory)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {Object.entries(FEE_CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Périodicité</span>
                <select
                  value={editPeriodicity}
                  onChange={(e) => setEditPeriodicity(e.target.value as FeePeriodicity)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {Object.entries(PERIODICITY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Montant par défaut ({currency})</span>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={editAmount}
                onChange={(e) => setEditAmount(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Niveau ciblé</span>
                <select
                  value={editLevel}
                  onChange={(e) => setEditLevel(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Tous niveaux</option>
                  {levels.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Classe ciblée</span>
                <select
                  value={editClassId}
                  onChange={(e) => setEditClassId(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Toutes classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Description</span>
              <input
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 px-4 py-2 font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Enregistrer</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
