// ==============================================================================
// المنصة التعليمية الموحدة — سجل الاستوديوهات التفاعلية (Single Source of Truth)
// Keeps ConceptStudios lazy-loaded while preventing App.tsx routing drift
// ==============================================================================

export const LEGACY_HOST_STUDIO_SUBJECTS = new Set<string>(["toc", "rm"]);
export const CONCEPT_STUDIO_SUBJECTS = new Set<string>(["sec", "se", "pm", "phy", "mad", "comp", "cg", "alg"]);

export function hasInteractiveStudios(subjectCode: string): boolean {
  return (
    LEGACY_HOST_STUDIO_SUBJECTS.has(subjectCode) ||
    CONCEPT_STUDIO_SUBJECTS.has(subjectCode)
  );
}

export function usesConceptStudios(subjectCode: string): boolean {
  return CONCEPT_STUDIO_SUBJECTS.has(subjectCode);
}
