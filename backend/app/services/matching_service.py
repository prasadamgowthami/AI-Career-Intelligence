import logging
import re
from typing import Any

from app.rag.embeddings import get_embedding_manager
from app.utils.skill_taxonomy import (
    SKILL_FAMILIES,
    estimate_experience_years,
    extract_skills_from_text,
    normalize_skill_name,
)

logger = logging.getLogger(__name__)


class TransparentMatcherService:
    """
    Deterministic, transparent Resume-JD compatibility scoring engine.
    Computes exact skill matches, partial/transferable skill similarity, and experience alignment
    without letting an LLM invent arbitrary scores.
    """

    WEIGHT_EXACT = 0.55
    WEIGHT_SEMANTIC = 0.25
    WEIGHT_EXPERIENCE = 0.20

    @staticmethod
    def _find_skill_family(skill: str) -> str | None:
        for family_name, members in SKILL_FAMILIES.items():
            if skill in members:
                return family_name
        return None

    @staticmethod
    def _parse_required_years(exp_text: str | None, jd_text: str) -> float:
        combined = f"{exp_text or ''} {jd_text}"
        lower = combined.lower()
        if any(term in lower for term in ["fresher", "entry level", "entry-level", "0-1 year", "0-2 years", "graduate"]):
            return 0.0
        matches = re.findall(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)", lower)
        if not matches:
            return 0.0
        nums = [float(m) for m in matches if 0 <= float(m) <= 25]
        return min(nums) if nums else 0.0

    def _compute_text_similarity(self, text_a: str, text_b: str) -> float:
        if not text_a.strip() or not text_b.strip():
            return 0.0
        try:
            embedder = get_embedding_manager()
            vec_a = embedder.embed_query(text_a[:2500])
            vec_b = embedder.embed_query(text_b[:2500])
            sim = embedder.cosine_similarity(vec_a, vec_b)
            return max(0.0, min(1.0, sim))
        except Exception as exc:
            logger.warning("Falling back to TF-IDF similarity because embeddings failed: %s", exc)
            from sklearn.feature_extraction.text import TfidfVectorizer
            from sklearn.metrics.pairwise import cosine_similarity as tfidf_cosine

            vec = TfidfVectorizer(stop_words="english")
            mat = vec.fit_transform([text_a, text_b])
            sim = float(tfidf_cosine(mat[0:1], mat[1:2])[0][0])
            return max(0.0, min(1.0, sim))

    def _compute_skill_pair_similarity(self, skill_a: str, skill_b: str) -> float:
        try:
            embedder = get_embedding_manager()
            vec_a = embedder.embed_query(skill_a)
            vec_b = embedder.embed_query(skill_b)
            return max(0.0, min(1.0, embedder.cosine_similarity(vec_a, vec_b)))
        except Exception:
            tokens_a = set(skill_a.lower().split())
            tokens_b = set(skill_b.lower().split())
            if not tokens_a or not tokens_b:
                return 0.0
            return len(tokens_a & tokens_b) / len(tokens_a | tokens_b)

    def match(
        self,
        resume_skills: list[str],
        resume_text: str,
        resume_experience_years: float,
        jd_required_skills: list[str],
        jd_preferred_skills: list[str],
        jd_experience_required: str | None,
        jd_raw_text: str,
    ) -> dict[str, Any]:
        # Combine provided extracted skills with deterministic taxonomy extraction for robustness
        norm_resume_skills = list(
            dict.fromkeys(
                [normalize_skill_name(s) for s in resume_skills] + extract_skills_from_text(resume_text)
            )
        )
        norm_required = list(
            dict.fromkeys(
                [normalize_skill_name(s) for s in jd_required_skills]
                + extract_skills_from_text(jd_raw_text)
            )
        )
        norm_preferred = list(
            dict.fromkeys(
                [
                    normalize_skill_name(s)
                    for s in jd_preferred_skills
                    if normalize_skill_name(s) not in norm_required
                ]
            )
        )

        resume_skill_set = {s.lower(): s for s in norm_resume_skills}

        matching_skills: list[str] = []
        partial_skills: list[dict[str, Any]] = []
        missing_skills: list[str] = []

        weighted_achieved = 0.0
        weighted_total = 0.0

        def evaluate_target_skill(target_skill: str, weight: float) -> None:
            nonlocal weighted_achieved, weighted_total
            weighted_total += weight
            key = target_skill.lower()

            if key in resume_skill_set:
                matching_skills.append(target_skill)
                weighted_achieved += weight * 1.0
                return

            # Check skill family overlap first
            target_family = self._find_skill_family(target_skill)
            best_partial_skill = None
            best_partial_sim = 0.0
            reason = ""

            for r_skill in norm_resume_skills:
                r_family = self._find_skill_family(r_skill)
                if target_family and r_family == target_family:
                    sim = 0.68
                    if sim > best_partial_sim:
                        best_partial_sim = sim
                        best_partial_skill = r_skill
                        reason = f"Transferable skill in the same technology family ({target_family.replace('_', ' ')})"
                else:
                    sim = self._compute_skill_pair_similarity(target_skill, r_skill)
                    if sim >= 0.55 and sim > best_partial_sim:
                        best_partial_sim = sim
                        best_partial_skill = r_skill
                        reason = f"Semantic similarity ({round(sim * 100)}%) with {r_skill}"

            if best_partial_skill and best_partial_sim >= 0.55:
                partial_skills.append(
                    {
                        "skill": target_skill,
                        "matched_with": best_partial_skill,
                        "similarity": round(best_partial_sim * 100, 1),
                        "reason": reason,
                    }
                )
                weighted_achieved += weight * 0.55
            else:
                missing_skills.append(target_skill)

        for skill in norm_required:
            evaluate_target_skill(skill, 1.0)
        for skill in norm_preferred:
            evaluate_target_skill(skill, 0.5)

        if weighted_total > 0:
            exact_match_score = round((weighted_achieved / weighted_total) * 100.0, 2)
        else:
            exact_match_score = 50.0

        doc_similarity = self._compute_text_similarity(resume_text, jd_raw_text)
        semantic_match_score = round(doc_similarity * 100.0, 2)

        parsed_resume_years = max(resume_experience_years, estimate_experience_years(resume_text))
        required_years = self._parse_required_years(jd_experience_required, jd_raw_text)
        if required_years <= 0:
            experience_match_score = 100.0
        elif parsed_resume_years >= required_years:
            experience_match_score = 100.0
        else:
            ratio = parsed_resume_years / required_years
            experience_match_score = round(max(25.0, min(100.0, ratio * 100.0)), 2)

        overall_score = round(
            self.WEIGHT_EXACT * exact_match_score
            + self.WEIGHT_SEMANTIC * semantic_match_score
            + self.WEIGHT_EXPERIENCE * experience_match_score,
            2,
        )

        recommendations: list[str] = []
        if missing_skills:
            top_missing = ", ".join(missing_skills[:5])
            recommendations.append(
                f"Prioritize hands-on projects and fundamentals in missing required skills: {top_missing}."
            )
        if partial_skills:
            p_list = ", ".join(f"{p['skill']} (via {p['matched_with']})" for p in partial_skills[:4])
            recommendations.append(
                f"Bridge partial skill gaps quickly by translating existing experience: {p_list}."
            )
        if experience_match_score < 80:
            recommendations.append(
                f"Role requests ~{required_years:g} yrs experience vs {parsed_resume_years:g} yrs detected; "
                "highlight measurable project impact, internships, and production deployments."
            )
        if semantic_match_score < 60:
            recommendations.append(
                "Tailor your resume bullet points to mirror the job description's domain terminology and responsibilities."
            )
        if not recommendations:
            recommendations.append(
                "Strong technical alignment! Focus on system design depth, behavioral STAR stories, and mock interviews."
            )

        score_breakdown = {
            "formula": "0.55 * ExactSkillMatch + 0.25 * SemanticAlignment + 0.20 * ExperienceAlignment",
            "weights": {
                "exact_skill_match": self.WEIGHT_EXACT,
                "semantic_alignment": self.WEIGHT_SEMANTIC,
                "experience_alignment": self.WEIGHT_EXPERIENCE,
            },
            "components": {
                "exact_match_score": exact_match_score,
                "semantic_match_score": semantic_match_score,
                "experience_match_score": experience_match_score,
            },
            "counts": {
                "total_target_skills": len(norm_required) + len(norm_preferred),
                "matched_count": len(matching_skills),
                "partial_count": len(partial_skills),
                "missing_count": len(missing_skills),
            },
            "experience_comparison": {
                "resume_years_detected": parsed_resume_years,
                "jd_years_required": required_years,
            },
        }

        return {
            "overall_score": overall_score,
            "exact_match_score": exact_match_score,
            "semantic_match_score": semantic_match_score,
            "experience_match_score": experience_match_score,
            "matching_skills": matching_skills,
            "missing_skills": missing_skills,
            "partial_skills": partial_skills,
            "recommendations": recommendations,
            "score_breakdown": score_breakdown,
        }


matcher_service = TransparentMatcherService()
