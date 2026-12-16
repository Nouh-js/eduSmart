import { useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import {
  INSTITUTION_OPTIONS,
  LEGAL_DOCUMENTS,
  ORGANIZATION_STRUCTURE_OPTIONS,
  type LegalModalTopic,
} from '../config/landingContent';
import { backofficeGateway } from '../services/backofficeGateway';
import type { InstitutionCategory, OrganizationStructure } from '../types/saas';

interface FooterProps {
  onRequestDemo: () => void;
  onOpenSuperAdmin: () => void;
  onOpenSchoolPortal: () => void;
  onProspectRecorded: () => void;
}

export function Footer({
  onRequestDemo,
  onOpenSuperAdmin,
  onOpenSchoolPortal,
  onProspectRecorded,
}: FooterProps) {
  const [fullName, setFullName] = useState('');
  const [institutionName, setInstitutionName] = useState('');
  const [email, setEmail] = useState('');
  const [institutionType, setInstitutionType] =
    useState<InstitutionCategory>('primaire_college_lycee');
  const [organizationStructure, setOrganizationStructure] =
    useState<OrganizationStructure>('etablissement_unique');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [websiteHp, setWebsiteHp] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reference, setReference] = useState<string | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalModalTopic | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim() || !institutionName.trim()) {
      setError('Veuillez indiquer votre nom et celui de votre établissement.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Veuillez saisir une adresse email valide.');
      return;
    }
    if (!privacyAccepted) {
      setError('Veuillez accepter la politique de confidentialité.');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await backofficeGateway.submitProspect({
        fullName: fullName.trim(),
        email: email.trim(),
        institutionName: institutionName.trim(),
        institutionType,
        organizationStructure,
        studentRange: 'À qualifier',
        sourceSection: 'footer_contact_prospect',
        privacyAccepted: true,
        websiteHp,
      });
      setReference(saved.referenceCode);
      setFullName('');
      setInstitutionName('');
      setEmail('');
      setPrivacyAccepted(false);
      onProspectRecorded();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Impossible d’enregistrer votre demande pour le moment.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeLegalDoc = legalTopic ? LEGAL_DOCUMENTS[legalTopic] : null;

  return (
    <footer id="contact" className="bg-[#0B1120] text-slate-300 border-t border-slate-800 scroll-mt-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-20 space-y-16">
        {/* Bloc capture de prospect rapide */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 pb-16 border-b border-slate-800">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-medium text-[#60A5FA]">Contact commercial</p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white [text-wrap:balance]">
              Échangez avec notre équipe sur votre projet d’établissement
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Laissez vos coordonnées pour recevoir la grille tarifaire en MAD et une proposition
              adaptée à votre organisation.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onRequestDemo}
                className="text-sm font-medium text-[#60A5FA] hover:text-white transition-colors cursor-pointer"
              >
                Ou réserver directement un créneau de démonstration →
              </button>
            </div>
          </div>

          <div className="lg:col-span-7">
            {reference ? (
              <div className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-3">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-emerald-400">
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Coordonnées enregistrées</span>
                </div>
                <p className="text-sm text-slate-300">
                  Votre demande de documentation est enregistrée sous la référence{' '}
                  <span className="font-mono text-white">{reference}</span>.
                </p>
                <button
                  type="button"
                  onClick={() => setReference(null)}
                  className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
                >
                  Enregistrer un autre contact
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4"
              >
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  value={websiteHp}
                  onChange={(e) => setWebsiteHp(e.target.value)}
                  className="hidden"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nom et prénom *"
                    aria-label="Nom et prénom"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB]"
                  />
                  <input
                    type="text"
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    placeholder="Établissement ou réseau *"
                    aria-label="Établissement ou réseau"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email professionnel *"
                    aria-label="Email professionnel"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB]"
                  />
                  <select
                    value={institutionType}
                    onChange={(e) => setInstitutionType(e.target.value as InstitutionCategory)}
                    aria-label="Type d'établissement"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#2563EB]"
                  >
                    {INSTITUTION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={organizationStructure}
                    onChange={(e) =>
                      setOrganizationStructure(e.target.value as OrganizationStructure)
                    }
                    aria-label="Structure organisationnelle"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#2563EB]"
                  >
                    {ORGANIZATION_STRUCTURE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={privacyAccepted}
                    onChange={(e) => setPrivacyAccepted(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 bg-[#0B1120] text-[#2563EB]"
                  />
                  <span>
                    J’accepte la{' '}
                    <button
                      type="button"
                      onClick={() => setLegalTopic('privacy')}
                      className="text-slate-200 underline hover:text-white cursor-pointer"
                    >
                      politique de confidentialité
                    </button>{' '}
                    pour le traitement de ma demande commerciale.
                  </span>
                </label>

                {error && (
                  <p role="alert" className="text-xs text-red-400">
                    {error}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-500">
                    Tarifs transparents en MAD HT · Aucun spam.
                  </span>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {submitting ? 'Envoi...' : 'Recevoir le dossier produit'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Navigation, Accès & Documents légaux */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-slate-500">
          <div className="space-y-1.5">
            <span className="block text-sm font-display font-bold text-white">EduSmart AI</span>
            <p>Plateforme SaaS de gestion et d’accompagnement pour l’éducation (MAD)</p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href="#solutions" className="hover:text-slate-300 transition-colors">
              Solutions
            </a>
            <a href="#fonctionnalites" className="hover:text-slate-300 transition-colors">
              Fonctionnalités
            </a>
            <a href="#configurateur" className="hover:text-slate-300 transition-colors">
              Configurateur
            </a>
            <a href="#tarifs" className="hover:text-slate-300 transition-colors">
              Tarifs
            </a>
            <a href="#faq" className="hover:text-slate-300 transition-colors">
              FAQ
            </a>
            <button
              type="button"
              onClick={onOpenSchoolPortal}
              className="text-slate-300 hover:text-white font-medium transition-colors cursor-pointer"
            >
              Espace École
            </button>
            <button
              type="button"
              onClick={onOpenSuperAdmin}
              className="text-slate-300 hover:text-white font-medium transition-colors cursor-pointer"
            >
              Super Admin
            </button>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[11px] text-slate-500">
          <span>© {new Date().getFullYear()} EduSmart AI. Tous droits réservés.</span>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setLegalTopic('privacy')}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Politique de confidentialité
            </button>
            <button
              type="button"
              onClick={() => setLegalTopic('terms')}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Conditions d’utilisation
            </button>
            <button
              type="button"
              onClick={() => setLegalTopic('mentions')}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Mentions légales
            </button>
          </div>
        </div>
      </div>

      {/* Modal Documents légaux */}
      {activeLegalDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white text-slate-900 border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 id="legal-modal-title" className="text-base font-display font-bold text-slate-900">
                  {activeLegalDoc.title}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Dernière mise à jour : {activeLegalDoc.updatedAt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLegalTopic(null)}
                aria-label="Fermer"
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 max-h-[70vh] overflow-y-auto space-y-5">
              {activeLegalDoc.sections.map((section) => (
                <div key={section.heading} className="space-y-1.5">
                  <h4 className="text-sm font-semibold text-slate-900">{section.heading}</h4>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {section.body}
                  </p>
                </div>
              ))}
            </div>
            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalTopic(null)}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
}
