import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  HelpCircle,
  MessageSquare,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import { portalHelpApi, schoolSupportApi } from '../../services/supportApi';
import type {
  EduSupportAiResponse,
  KnowledgeArticleItem,
  SupportCategoryOption,
  SupportGuideItem,
  SupportPriority,
} from '../../types/support';

export interface TicketDraftPayload {
  subject: string;
  category: string;
  priority: SupportPriority;
  description: string;
}

interface HelpCenterPanelProps {
  audience: 'school_admin' | 'teacher' | 'parent';
  initialSection?: 'resources' | 'ai';
  onUseTicketDraft?: (draft: TicketDraftPayload) => void;
  onNavigateSchoolMessages?: () => void;
}

export function HelpCenterPanel({
  audience,
  initialSection = 'resources',
  onUseTicketDraft,
  onNavigateSchoolMessages,
}: HelpCenterPanelProps) {
  const [categories, setCategories] = useState<SupportCategoryOption[]>([]);
  const [articles, setArticles] = useState<KnowledgeArticleItem[]>([]);
  const [guides, setGuides] = useState<SupportGuideItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<'guides' | 'articles' | 'ai'>(
    initialSection === 'ai' ? 'ai' : 'guides'
  );

  const [expandedGuideId, setExpandedGuideId] = useState<string | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<KnowledgeArticleItem | null>(null);

  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<EduSupportAiResponse | null>(null);

  useEffect(() => {
    if (initialSection === 'ai') setActiveTab('ai');
  }, [initialSection]);

  const loadHelpCenter = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res =
        audience === 'school_admin'
          ? await schoolSupportApi.getHelpCenter({
              category: categoryFilter,
              search: search.trim() || undefined,
            })
          : await portalHelpApi.getHelpCenter(audience, {
              category: categoryFilter,
              search: search.trim() || undefined,
            });
      setCategories(res.categories);
      setArticles(res.articles);
      setGuides(res.guides);
      if (res.guides.length > 0 && !expandedGuideId) {
        setExpandedGuideId(res.guides[0].id);
      }
      if (res.articles.length > 0 && !selectedArticle) {
        setSelectedArticle(res.articles[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger le centre d’aide.');
    } finally {
      setLoading(false);
    }
  }, [audience, categoryFilter, search]);

  useEffect(() => {
    void loadHelpCenter();
  }, [loadHelpCenter]);

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiQuestion.trim().length < 3) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res =
        audience === 'school_admin'
          ? await schoolSupportApi.askEduSupportAi(aiQuestion.trim())
          : await portalHelpApi.askEduSupportAi(aiQuestion.trim());
      setAiResult(res);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'L’assistant EduSupport AI est momentanément indisponible.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const openMatchedResource = (res: { id: string; type: 'article' | 'guide' }) => {
    if (res.type === 'article') {
      const found = articles.find((a) => a.id === res.id);
      if (found) {
        setSelectedArticle(found);
        setActiveTab('articles');
      }
    } else {
      setExpandedGuideId(res.id);
      setActiveTab('guides');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 border border-slate-200 rounded-lg p-1 bg-slate-50 w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('guides')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                activeTab === 'guides'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Guides d’utilisation ({guides.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('articles')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                activeTab === 'articles'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Base de connaissances ({articles.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'ai'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>EduSupport AI</span>
            </button>
          </div>

          {activeTab !== 'ai' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher un guide ou article..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#2563EB] w-56"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:border-[#2563EB]"
              >
                <option value="all">Toutes catégories</option>
                {categories.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {audience !== 'school_admin' && onNavigateSchoolMessages && (
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <span>
              Pour toute question liée à la scolarité (absences, notes, frais ou compte), adressez
              votre message directement à votre établissement.
            </span>
            <button
              type="button"
              onClick={onNavigateSchoolMessages}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-[#2563EB] font-medium hover:bg-blue-50 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Ouvrir Messages établissement</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          {error}
        </div>
      )}

      {activeTab === 'guides' && (
        <div className="space-y-3">
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Chargement des guides d’utilisation...
            </div>
          ) : guides.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Aucun guide publié ne correspond à votre recherche.
            </div>
          ) : (
            guides.map((guide) => {
              const isOpen = expandedGuideId === guide.id;
              return (
                <div
                  key={guide.id}
                  className="rounded-xl border border-slate-200 bg-white overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedGuideId(isOpen ? null : guide.id)}
                    className="w-full px-5 py-4 flex items-start justify-between gap-4 text-left hover:bg-slate-50/70 cursor-pointer"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                        <span>{guide.category_label}</span>
                        <span>•</span>
                        <span>{guide.steps.length} étapes</span>
                        {guide.faqItems.length > 0 && (
                          <>
                            <span>•</span>
                            <span>{guide.faqItems.length} FAQ</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-sm font-display font-semibold text-slate-900">
                        {guide.title}
                      </h3>
                      <p className="text-xs text-slate-600">{guide.summary}</p>
                    </div>
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0 mt-1" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 mt-1" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="border-t border-slate-100 px-5 py-4 space-y-5 bg-slate-50/40">
                      <div className="space-y-2.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Procédure pas à pas
                        </p>
                        <ol className="space-y-2.5">
                          {guide.steps.map((step, idx) => (
                            <li
                              key={`${guide.id}_step_${idx}`}
                              className="rounded-lg border border-slate-200 bg-white p-3.5 flex gap-3"
                            >
                              <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <div className="space-y-0.5 min-w-0">
                                <p className="text-xs font-semibold text-slate-900">
                                  {step.title}
                                </p>
                                <p className="text-xs text-slate-600 leading-relaxed">
                                  {step.detail}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>

                      {guide.faqItems.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Questions fréquentes
                          </p>
                          <div className="space-y-2">
                            {guide.faqItems.map((faq, idx) => (
                              <div
                                key={`${guide.id}_faq_${idx}`}
                                className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-1"
                              >
                                <p className="text-xs font-semibold text-slate-900">
                                  {faq.question}
                                </p>
                                <p className="text-xs text-slate-600 leading-relaxed">
                                  {faq.answer}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {guide.pdf_url && (
                        <div>
                          <a
                            href={guide.pdf_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Ouvrir la documentation PDF associée</span>
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'articles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">Chargement...</div>
            ) : articles.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Aucun article publié pour ces critères.
              </div>
            ) : (
              articles.map((art) => {
                const active = selectedArticle?.id === art.id;
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => setSelectedArticle(art)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      active ? 'bg-blue-50/70 border-l-2 border-[#2563EB]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-[11px] font-medium text-slate-500">{art.category_label}</p>
                    <p className="text-xs font-semibold text-slate-900 mt-0.5">{art.title}</p>
                    <p className="text-xs text-slate-600 line-clamp-2 mt-1">{art.summary}</p>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5">
            {selectedArticle ? (
              <div className="space-y-4">
                <div className="border-b border-slate-100 pb-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>{selectedArticle.category_label}</span>
                    <span>Mis à jour par {selectedArticle.author_name}</span>
                  </div>
                  <h3 className="text-base font-display font-bold text-slate-900">
                    {selectedArticle.title}
                  </h3>
                  <p className="text-xs text-slate-600">{selectedArticle.summary}</p>
                </div>

                <div className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                  {selectedArticle.content}
                </div>

                {selectedArticle.tags.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-[11px] text-slate-500">
                    <span>Mots-clés :</span>
                    {selectedArticle.tags.map((t) => (
                      <span key={t} className="font-mono text-slate-700">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                <BookOpen className="w-6 h-6 mx-auto text-slate-400" />
                <p>Sélectionnez un article dans la liste pour consulter la documentation.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'ai' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
            <div className="space-y-1">
              <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#2563EB]" />
                <span>Assistant EduSupport AI</span>
              </h3>
              <p className="text-xs text-slate-600">
                Posez une question sur l’utilisation d’EduSmart AI. Les réponses s’appuient
                exclusivement sur la documentation officielle publiée.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleAskAi(e)} className="space-y-3">
            <textarea
              rows={3}
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="Ex. : Comment importer une liste d’élèves Excel ? ou Comment publier un bulletin ?"
              className="w-full px-3.5 py-2.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-[#2563EB]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(audience === 'school_admin'
                  ? [
                      'Comment importer les élèves via Excel ?',
                      'Comment envoyer une relance pour impayé ?',
                      'Un parent ne reçoit pas son accès portail',
                    ]
                  : audience === 'teacher'
                  ? [
                      'Comment saisir les notes et absences ?',
                      'Où consulter mon emploi du temps ?',
                    ]
                  : [
                      'Comment télécharger un bulletin scolaire PDF ?',
                      'Comment justifier une absence ?',
                    ]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAiQuestion(preset)}
                    className="px-2.5 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={aiLoading || aiQuestion.trim().length < 3}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{aiLoading ? 'Analyse...' : 'Interroger EduSupport AI'}</span>
              </button>
            </div>
          </form>

          {aiError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {aiError}
            </div>
          )}

          {aiResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
              <div className="text-xs text-slate-800 whitespace-pre-line leading-relaxed">
                {aiResult.answer}
              </div>

              {aiResult.matchedResources.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">
                    Ressources du centre d’aide associées :
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {aiResult.matchedResources.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => openMatchedResource(r)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 hover:border-[#2563EB] cursor-pointer"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>{r.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {audience === 'school_admin' && aiResult.ticketDraft && onUseTicketDraft && (
                <div className="rounded-lg border border-blue-200 bg-white p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">
                        Brouillon de demande d’assistance préparé
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Vérifiez et confirmez ce brouillon avant son envoi à l’équipe support.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => aiResult.ticketDraft && onUseTicketDraft(aiResult.ticketDraft)}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg cursor-pointer"
                    >
                      Créer un ticket depuis ce brouillon
                    </button>
                  </div>
                  <div className="text-xs text-slate-700 bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                    <p className="font-semibold">{aiResult.ticketDraft.subject}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Priorité suggérée : {aiResult.ticketDraft.priority} • Catégorie :{' '}
                      {aiResult.ticketDraft.category}
                    </p>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-500">{aiResult.notice}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
