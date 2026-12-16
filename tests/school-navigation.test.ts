import assert from 'node:assert/strict';
import {
  findSectionAndItem,
  isPageAccessibleForRole,
  resolveLegacyTab,
  SCHOOL_NAV_SECTIONS,
} from '../src/config/schoolNavigation';
import type { SchoolTabId } from '../src/types/schoolApp';

console.log('🧪 Vérification de l’architecture de navigation unifiée EduSmart AI...');

// 1. Exactement 7 rubriques principales
assert.equal(SCHOOL_NAV_SECTIONS.length, 7);
assert.deepEqual(
  SCHOOL_NAV_SECTIONS.map((s) => s.label),
  [
    'Tableau de bord',
    'Gestion scolaire',
    'Gestion pédagogique',
    'Gestion financière',
    'Communication',
    'Rapports & Analyses',
    'Administration',
  ]
);

// 2. Compatibilité 100 % des 22 anciens SchoolTabId
const legacyTabs: SchoolTabId[] = [
  'overview',
  'academic_years',
  'students',
  'enrollments',
  'teachers',
  'classes',
  'attendance',
  'tuition',
  'users',
  'reports',
  'settings',
  'ped_overview',
  'ped_subjects',
  'ped_assessments',
  'ped_grades',
  'ped_averages',
  'ped_report_cards',
  'ped_timetable',
  'ped_homework',
  'ped_results',
  'ped_stats',
  'ped_settings',
];

for (const tab of legacyTabs) {
  const target = resolveLegacyTab(tab);
  const resolved = findSectionAndItem(target.pageId);
  assert.equal(resolved.item.id, target.pageId, `Tab hérité non résolu : ${tab}`);
  assert.ok(isPageAccessibleForRole(target.pageId, 'direction'), `Direction doit accéder à ${target.pageId}`);
}

// 3. Vérification des fusions clés
assert.equal(resolveLegacyTab('ped_grades').pageId, 'ped_grades_averages');
assert.equal(resolveLegacyTab('ped_grades').subTab, 'grades');
assert.equal(resolveLegacyTab('ped_averages').pageId, 'ped_grades_averages');
assert.equal(resolveLegacyTab('ped_averages').subTab, 'averages');

assert.equal(resolveLegacyTab('ped_report_cards').pageId, 'ped_reports_results');
assert.equal(resolveLegacyTab('ped_report_cards').subTab, 'report_cards');
assert.equal(resolveLegacyTab('ped_results').pageId, 'ped_reports_results');
assert.equal(resolveLegacyTab('ped_results').subTab, 'results');

assert.equal(resolveLegacyTab('reports').pageId, 'analytics_school');
assert.equal(resolveLegacyTab('ped_stats').pageId, 'analytics_pedagogy');

// 4. Contrôle d'accès par rôle
assert.equal(isPageAccessibleForRole('finance_overview', 'enseignant'), false);
assert.equal(isPageAccessibleForRole('admin_users', 'enseignant'), false);
assert.equal(isPageAccessibleForRole('admin_users', 'administration'), false);
assert.equal(isPageAccessibleForRole('admin_pedagogy', 'administration'), true);
assert.equal(isPageAccessibleForRole('ped_grades_averages', 'enseignant'), true);
assert.equal(isPageAccessibleForRole('ped_reports_results', 'enseignant'), true);
assert.equal(isPageAccessibleForRole('unified_dashboard', 'enseignant'), true);

console.log('✅ Tous les tests de navigation unifiée et RBAC ont réussi !');
