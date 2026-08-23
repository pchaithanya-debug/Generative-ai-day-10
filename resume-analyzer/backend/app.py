import io
import json
import os
import re
from collections import Counter

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request, send_from_directory
from flask_cors import CORS

load_dotenv()

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(BACKEND_DIR)
FRONTEND_DIR = os.path.join(ROOT_DIR, "frontend")
DATA_DIR = os.path.join(BACKEND_DIR, "data")

app = Flask(
    __name__,
    template_folder=FRONTEND_DIR,
    static_folder=os.path.join(FRONTEND_DIR, "static"),
)

CORS(
    app,
    resources={
        r"/api/*": {
            "origins": [
                o.strip()
                for o in os.environ.get("CORS_ORIGINS", "*").split(",")
                if o.strip()
            ]
        }
    },
)

app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024
app.config["JSON_SORT_KEYS"] = False

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}
MAX_FILE_SIZE = 5 * 1024 * 1024

GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.6-flash")
GEMINI_FALLBACK_MODELS = [
    m.strip()
    for m in os.environ.get("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash,gemini-3.1-flash-lite").split(",")
    if m.strip()
]

ATS_WEIGHTS = {
    "skill_match": 0.50,
    "resume_health": 0.20,
    "keyword_coverage": 0.15,
    "sections": 0.10,
    "impact": 0.05,
}

HEALTH_THRESHOLDS = {
    "min_words": 200,
    "max_words": 1000,
    "action_verbs_min": 8,
    "quantified_min": 4,
}

ACTION_VERBS = [
    "developed", "built", "created", "designed", "implemented", "optimized",
    "automated", "led", "managed", "improved", "analyzed", "engineered",
    "deployed", "integrated", "reduced", "increased", "achieved", "delivered",
    "launched", "streamlined", "accelerated", "transformed", "spearheaded",
    "architected", "initiated", "orchestrated", "mentored", "collaborated",
    "coordinated", "established", "executed", "facilitated", "generated",
    "identified", "restructured", "simplified", "synthesized", "tested",
]

WEAK_PHRASES = [
    "responsible for", "helped with", "worked on", "assisted with",
    "duties included", "in charge of", "participated in", "involved in",
    "tasked with", "was responsible",
]

STOPWORDS = {
    "a", "about", "above", "after", "again", "against", "all", "also", "am",
    "an", "and", "any", "are", "as", "at", "be", "because", "been", "before",
    "being", "below", "between", "both", "but", "by", "can", "could", "did",
    "do", "does", "doing", "down", "during", "each", "few", "for", "from",
    "further", "had", "has", "have", "having", "he", "her", "here", "hers",
    "him", "his", "how", "i", "if", "in", "into", "is", "it", "its", "just",
    "me", "more", "most", "my", "no", "nor", "not", "now", "of", "off", "on",
    "once", "only", "or", "other", "our", "ours", "out", "over", "own", "same",
    "she", "should", "so", "some", "such", "than", "that", "the", "their",
    "them", "then", "there", "these", "they", "this", "those", "through",
    "to", "too", "under", "until", "up", "very", "was", "we", "were", "what",
    "when", "where", "which", "while", "who", "whom", "why", "will", "with",
    "would", "you", "your", "able", "ability", "will", "strong", "required",
    "requirement", "requirements", "responsibilities", "responsibility",
    "qualification", "qualifications", "preferred", "plus", "must", "years",
    "year", "experience", "candidate", "candidates", "team", "work", "working",
    "skills", "skill", "including", "include", "including", "related",
    "relevant", "etc", "job", "role", "position", "company", "nice", "have",
    "has", "minimum", "ideally", "well", "good", "excellent", "help", "may",
    "within", "per", "using", "use", "used", "one", "two", "three", "new",
    "get", "look", "looking", "seek", "seeking", "join", "opportunity",
}

_KEY_LIKE_PATTERNS = [
    re.compile(r"aq\.[a-z0-9._\-]{10,}", re.IGNORECASE),
    re.compile(r"ya29\.[a-z0-9._\-]{10,}", re.IGNORECASE),
    re.compile(r"ai[a-z0-9]{25,}", re.IGNORECASE),
    re.compile(r"\b[a-z0-9]{40,}\b"),
]

_REDACTED = "[REDACTED]"


def _redact_secrets(text, marker=_REDACTED):
    if not text:
        return text
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if api_key:
        text = text.replace(api_key, marker)
    for pattern in _KEY_LIKE_PATTERNS:
        text = pattern.sub(marker, text)
    return text


def _scrub_for_keywords(text):
    return re.sub(r"\[REDACTED\]", " ", _redact_secrets(text))


SECTION_PATTERNS = {
    "Summary": ["summary", "professional summary", "about me", "profile"],
    "Objective": ["objective", "career objective"],
    "Education": ["education", "academic background", "academics"],
    "Skills": ["skills", "technical skills", "core competencies", "core skills"],
    "Experience": ["experience", "work experience", "professional experience", "employment history", "work history"],
    "Projects": ["projects", "key projects", "project experience", "academic projects"],
    "Certifications": ["certification", "certifications", "licenses", "credentials"],
    "Achievements": ["achievement", "achievements", "accomplishments", "awards"],
    "Contact": ["contact", "contact information", "personal details"],
}

SKILL_CATEGORIES = None
ALL_SKILLS = None


def load_skills():
    global SKILL_CATEGORIES, ALL_SKILLS
    if ALL_SKILLS is not None:
        return ALL_SKILLS
    path = os.path.join(DATA_DIR, "skills_db.json")
    with open(path, "r", encoding="utf-8") as fh:
        data = json.load(fh)
    SKILL_CATEGORIES = {}
    ALL_SKILLS = []
    seen = set()
    for category, entries in data.get("categories", {}).items():
        names = []
        for entry in entries:
            name = entry["name"].strip()
            if name and name.lower() not in seen:
                seen.add(name.lower())
                ALL_SKILLS.append(name)
                names.append(name)
        if names:
            SKILL_CATEGORIES[category] = names
    return ALL_SKILLS


load_skills()

SPECIAL_PATTERNS = {
    "c++": r"(?<![a-z0-9+#])c\+\+(?![+#])",
    "c#": r"(?<![a-z0-9+#])c\#(?![+#])",
    "c": r"(?<![a-z0-9+#])c(?![a-z0-9+#])",
    "r": r"(?<![a-z0-9])r(?![a-z0-9])",
}

_WRAP = lambda term: r"(?<![a-z0-9])" + re.escape(term) + r"(?![a-z0-9])"
_ALIAS_CACHE = {}


def _aliases_for(skill_name):
    name = skill_name.lower().strip()
    if name in _ALIAS_CACHE:
        return _ALIAS_CACHE[name]
    path = os.path.join(DATA_DIR, "skills_db.json")
    aliases = []
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        for entries in data.get("categories", {}).values():
            for entry in entries:
                if entry["name"].strip().lower() == name:
                    aliases = [a.lower().strip() for a in entry.get("aliases", [])]
                    break
    except (OSError, json.JSONDecodeError):
        pass
    _ALIAS_CACHE[name] = aliases
    return aliases


def _patterns_for(skill_name):
    variants = [skill_name.lower().strip()] + _aliases_for(skill_name)
    patterns = []
    for variant in variants:
        if not variant:
            continue
        if variant in SPECIAL_PATTERNS:
            patterns.append(("norm", SPECIAL_PATTERNS[variant]))
        elif any(ch in variant for ch in (".", "-")):
            spaced = re.sub(r"[.\-]+", " ", variant)
            patterns.append(("spaced", _WRAP(spaced)))
        else:
            patterns.append(("norm", _WRAP(variant)))
    return patterns


def _normalize_text(text):
    text = re.sub(r"\s+", " ", text.lower())
    return text.strip()


def _search_targets(norm, spaced, kind, pattern):
    if kind == "spaced" or " " in pattern:
        return (norm, spaced)
    return (norm,)


def find_matching_skills(text, skill_list):
    if not skill_list:
        return set()
    norm = _normalize_text(text)
    spaced = re.sub(r"[.\-]+", " ", norm)
    found = set()
    for skill in skill_list:
        for kind, pattern in _patterns_for(skill):
            matched_skill = False
            for target in _search_targets(norm, spaced, kind, pattern):
                if re.search(pattern, target):
                    matched_skill = True
                    break
            if matched_skill:
                found.add(skill)
                break
    return found


def count_in_text(pattern, text):
    if not text:
        return 0
    return len(re.findall(pattern, text))


def job_skill_analysis(resume_text, job_text):
    all_skills = load_skills()
    resume_found = find_matching_skills(resume_text, all_skills)
    job_counts = {}
    norm_job = _normalize_text(job_text)
    spaced_job = re.sub(r"[.\-]+", " ", norm_job)
    for skill in all_skills:
        total = 0
        for kind, pattern in _patterns_for(skill):
            for target in _search_targets(norm_job, spaced_job, kind, pattern):
                total += count_in_text(pattern, target)
        if total > 0:
            job_counts[skill] = total
    ordered = sorted(job_counts.items(), key=lambda x: -x[1])
    matched = []
    missing = []
    for skill, count in ordered:
        priority = "HIGH" if count >= 3 else ("MEDIUM" if count >= 2 else "LOW")
        entry = {"skill": skill, "job_mentions": count, "priority": priority}
        if skill in resume_found:
            matched.append(entry)
        else:
            missing.append(entry)
    return matched, missing, sorted(resume_found)


def extract_keywords(text, top_n=30):
    words = re.findall(r"[a-z0-9][a-z0-9+.#\-]*", text.lower())
    words = [w.rstrip(".#+") for w in words]
    words = [w for w in words if len(w) > 2 and w not in STOPWORDS and not _looks_like_secret(w)]
    return Counter(words).most_common(top_n)


def _looks_like_secret(token):
    if len(token) > 30:
        return True
    return bool(re.match(r"^(aq|ya29)\.[a-z0-9._\-]{4,}$", token))


def keyword_analysis(resume_text, job_text):
    keywords = extract_keywords(_scrub_for_keywords(job_text))
    rows = []
    norm = _normalize_text(_scrub_for_keywords(resume_text))
    spaced = re.sub(r"[.\-]+", " ", norm)
    found_weight = 0
    total_weight = 0
    for keyword, job_count in keywords:
        pattern = _WRAP(re.sub(r"[.\-]+", " ", keyword))
        resume_count = count_in_text(pattern, spaced) + count_in_text(pattern, norm)
        total_weight += job_count
        if resume_count > 0:
            found_weight += job_count
            if resume_count >= max(1, (job_count + 1) // 2):
                status = "ok"
            else:
                status = "warn"
        else:
            status = "missing"
        rows.append({
            "keyword": keyword,
            "job": job_count,
            "resume": resume_count,
            "status": status,
        })
    coverage = round((found_weight / total_weight * 100)) if total_weight else 0
    return rows, coverage


def detect_sections(text):
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    found = set()
    for section, keys in SECTION_PATTERNS.items():
        for line in lines:
            if len(line) > 60:
                continue
            low = line.lower()
            if any(key in low for key in keys):
                found.add(section)
                break
    email = bool(re.search(r"[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}", text.lower()))
    phone = bool(re.search(r"(\+?\d[\d\s().\-]{7,}\d)", text))
    linkedin = bool(re.search(r"linkedin\.com", text.lower()))
    github = bool(re.search(r"github\.com", text.lower()))
    if email or phone or linkedin or github:
        found.add("Contact")
    return found


def health_checks(text):
    word_count = len(re.findall(r"[a-z0-9'-]+", text.lower()))
    if word_count < HEALTH_THRESHOLDS["min_words"]:
        length_status = "too_short"
    elif word_count > HEALTH_THRESHOLDS["max_words"]:
        length_status = "too_long"
    else:
        length_status = "good"

    contact = {
        "email": bool(re.search(r"[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}", text.lower())),
        "phone": bool(re.search(r"(\+?\d[\d\s().\-]{7,}\d)", text)),
        "linkedin": bool(re.search(r"linkedin\.com", text.lower())),
        "github": bool(re.search(r"github\.com", text.lower())),
    }

    norm_lower = text.lower()
    action_verbs = {
        "count": 0,
        "verbs_found": [],
    }
    for verb in ACTION_VERBS:
        count = count_in_text(_WRAP(verb), norm_lower)
        if count:
            action_verbs["count"] += count
            action_verbs["verbs_found"].append(verb)
    action_verbs["verbs_found"] = action_verbs["verbs_found"][:8]

    weak_phrases = [p for p in WEAK_PHRASES if p in norm_lower]

    quant_count = 0
    quant_markers = re.compile(r"[%$]|x\b|\bby\b|\bfrom\b|\bto\b|\bof\b|\busers\b|\bK\b|\bM\b|\+")
    for line in text.splitlines():
        if re.search(r"\d", line) and quant_markers.search(line.lower()):
            quant_count += 1
    quantified = {
        "count": quant_count,
        "status": "good" if quant_count >= HEALTH_THRESHOLDS["quantified_min"] else "poor",
    }

    sections = detect_sections(text)

    return {
        "word_count": word_count,
        "length": length_status,
        "contact": contact,
        "action_verbs": action_verbs,
        "weak_phrases": weak_phrases,
        "quantified_results": quantified,
        "sections": sections,
    }


def length_score(status):
    return {"good": 100, "too_short": 60, "too_long": 70}[status]


def contact_score(contact):
    return round(sum(1 for v in contact.values() if v) / len(contact) * 100)


def verbs_score(count):
    return min(100, round(count / HEALTH_THRESHOLDS["action_verbs_min"] * 100))


def quantified_score(quantified):
    return min(100, round(quantified["count"] / HEALTH_THRESHOLDS["quantified_min"] * 100))


def resume_health_score(health):
    length = length_score(health["length"]) * 0.20
    contact = contact_score(health["contact"]) * 0.30
    verbs = verbs_score(health["action_verbs"]["count"]) * 0.25
    quant = quantified_score(health["quantified_results"]) * 0.25
    return round(length + contact + verbs + quant)


def sections_score(health):
    expected = 9
    found = len(health["sections"])
    return round(found / expected * 100)


def impact_score(health):
    verbs = verbs_score(health["action_verbs"]["count"])
    quant = quantified_score(health["quantified_results"])
    weak_penalty = 0
    if health["weak_phrases"]:
        weak_penalty = 10
    return max(0, round((verbs + quant) / 2) - weak_penalty)


def compute_score(matched, missing, health, keyword_rows, keyword_coverage):
    breakdown = {}
    total_required = len(matched) + len(missing)

    if total_required:
        skill_score = round(len(matched) / total_required * 100)
    else:
        skill_score = None

    health_score = resume_health_score(health)
    sections = sections_score(health)
    impact = impact_score(health)
    keyword = keyword_coverage

    weights = dict(ATS_WEIGHTS)
    if skill_score is None:
        weights["skill_match"] = 0.0
        weights["keyword_coverage"] = round(ATS_WEIGHTS["skill_match"] + ATS_WEIGHTS["keyword_coverage"], 3)

    components = {
        "skill_match": skill_score if skill_score is not None else 0,
        "resume_health": health_score,
        "keyword_coverage": keyword,
        "sections": sections,
        "impact": impact,
    }
    total = 0
    for key, weight in weights.items():
        total += components[key] * weight
    total = round(total)
    breakdown["weights"] = weights
    breakdown["components"] = components
    return total, breakdown, skill_score


def match_status(score):
    if score >= 80:
        return "Strong Match"
    if score >= 60:
        return "Good Match"
    if score >= 40:
        return "Fair Match"
    return "Needs Improvement"


def build_suggestions(matched, missing, health, keyword_coverage, note_no_skills):
    suggestions = []

    high_priority_missing = [m for m in missing if m["priority"] == "HIGH"]
    if missing:
        if high_priority_missing:
            skills = ", ".join(m["skill"] for m in high_priority_missing[:3])
            suggestions.append({
                "priority": "HIGH",
                "category": "Missing Skills",
                "text": f"The job emphasizes {skills}, but your resume does not mention them. If you genuinely have experience, add them to your Skills section and describe projects where you used them.",
            })
        else:
            skills = ", ".join(m["skill"] for m in missing[:3])
            suggestions.append({
                "priority": "HIGH",
                "category": "Missing Skills",
                "text": f"Add missing skills like {skills} to your Skills section, but only if you genuinely have experience with them.",
            })
    elif not note_no_skills:
        suggestions.append({
            "priority": "LOW",
            "category": "Skill Match",
            "text": "You already mention every skill the job requires. Keep this resume version for this role.",
        })

    quant = health["quantified_results"]["count"]
    if quant < HEALTH_THRESHOLDS["quantified_min"]:
        suggestions.append({
            "priority": "HIGH",
            "category": "Quantified Results",
            "text": f"Only {quant} measurable achievement{'s' if quant != 1 else ''} found. Add numbers, percentages, time or cost savings, and scale to demonstrate real impact.",
        })

    if health["weak_phrases"]:
        examples = ", ".join(f"'{p}'" for p in health["weak_phrases"][:2])
        suggestions.append({
            "priority": "MEDIUM",
            "category": "Action Verbs",
            "text": f"Replace passive wording such as {examples} with strong action verbs like Developed, Built, Delivered, or Automated.",
        })
    elif health["action_verbs"]["count"] < HEALTH_THRESHOLDS["action_verbs_min"]:
        suggestions.append({
            "priority": "MEDIUM",
            "category": "Action Verbs",
            "text": "Your resume uses few strong action verbs. Start each bullet with verbs like Built, Implemented, Optimized, or Led.",
        })

    if keyword_coverage < 60:
        suggestions.append({
            "priority": "MEDIUM",
            "category": "Keyword Coverage",
            "text": "Weave important keywords from the job description into your summary and bullet points so ATS software and recruiters see the alignment.",
        })

    length = health["length"]
    if length == "too_short":
        suggestions.append({
            "priority": "MEDIUM",
            "category": "Resume Length",
            "text": f"Your resume is only {health['word_count']} words. Expand it to at least {HEALTH_THRESHOLDS['min_words']} words by adding projects, metrics, and achievements.",
        })
    elif length == "too_long":
        suggestions.append({
            "priority": "MEDIUM",
            "category": "Resume Length",
            "text": f"Your resume is {health['word_count']} words, which is longer than the recommended {HEALTH_THRESHOLDS['max_words']}. Trim older or less relevant content.",
        })

    if not health["contact"]["github"]:
        suggestions.append({
            "priority": "MEDIUM",
            "category": "Contact",
            "text": "Consider adding a GitHub link to strengthen your technical profile.",
        })
    if not health["contact"]["linkedin"]:
        suggestions.append({
            "priority": "MEDIUM",
            "category": "Contact",
            "text": "Add a LinkedIn profile link so recruiters can verify your background.",
        })
    if not health["contact"]["phone"]:
        suggestions.append({
            "priority": "LOW",
            "category": "Contact",
            "text": "Add a phone number so employers can reach you directly.",
        })
    if not health["contact"]["email"]:
        suggestions.append({
            "priority": "LOW",
            "category": "Contact",
            "text": "Your resume does not show a professional email address. Add one.",
        })

    sections = health["sections"]
    if "Experience" not in sections:
        suggestions.append({
            "priority": "HIGH",
            "category": "Sections",
            "text": "Your resume appears to be missing an Experience section. This is one of the most important sections for ATS screening.",
        })
    if "Skills" not in sections:
        suggestions.append({
            "priority": "HIGH",
            "category": "Sections",
            "text": "Add a dedicated Skills section so ATS software and recruiters can quickly scan your core competencies.",
        })
    if "Education" not in sections:
        suggestions.append({
            "priority": "MEDIUM",
            "category": "Sections",
            "text": "Add an Education section with your degree and institution.",
        })
    if "Projects" not in sections:
        suggestions.append({
            "priority": "LOW",
            "category": "Sections",
            "text": "Consider adding a Projects section to demonstrate practical, hands-on work.",
        })
    if "Certifications" not in sections:
        suggestions.append({
            "priority": "LOW",
            "category": "Sections",
            "text": "Add a Certifications section if you hold any relevant credentials.",
        })
    if "Achievements" not in sections:
        suggestions.append({
            "priority": "LOW",
            "category": "Sections",
            "text": "A short Achievements section (awards, recognition) adds credibility.",
        })

    return suggestions


def run_analysis(resume_text, job_description):
    matched, missing, resume_skills = job_skill_analysis(resume_text, job_description)
    keyword_rows, keyword_coverage = keyword_analysis(resume_text, job_description)
    health = health_checks(resume_text)

    no_job_skills = (len(matched) + len(missing)) == 0
    score, breakdown, skill_score = compute_score(
        matched, missing, health, keyword_rows, keyword_coverage
    )
    suggestions = build_suggestions(matched, missing, health, keyword_coverage, no_job_skills)

    return {
        "success": True,
        "score": score,
        "match_status": match_status(score),
        "score_breakdown": breakdown,
        "skill_match": {
            "total_required": len(matched) + len(missing),
            "matched_count": len(matched),
            "percent": skill_score,
            "matched": matched,
            "missing": missing,
        },
        "resume_skills": resume_skills,
        "health": {
            "word_count": health["word_count"],
            "length": health["length"],
            "contact": health["contact"],
            "action_verbs": health["action_verbs"],
            "weak_phrases": health["weak_phrases"],
            "quantified_results": health["quantified_results"],
            "sections": sorted(health["sections"]),
        },
        "keywords": keyword_rows,
        "keyword_coverage": keyword_coverage,
        "suggestions": suggestions,
        "skill_warning": "Only add skills you genuinely have experience with. Never add skills you do not possess.",
        "note": "No known skills were detected in the job description. The skill component of the score was redistributed to keyword coverage." if no_job_skills else None,
        "resume_text": resume_text,
        "weights": ATS_WEIGHTS,
    }


def extract_text(file_storage):
    filename = (file_storage.filename or "").strip()
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return None, "Unsupported file type. Please upload a .pdf, .docx, or .txt file."
    raw = file_storage.read(MAX_FILE_SIZE + 1)
    if len(raw) > MAX_FILE_SIZE:
        return None, "File is too large. The maximum allowed size is 5 MB."
    if len(raw) == 0:
        return None, "The uploaded file appears to be empty."

    if ext == ".txt":
        text = raw.decode("utf-8", errors="replace").strip()
        if len(text) < 20:
            return None, "Very little readable text was found in this file. Please paste the resume text manually instead."
        return text, None

    if ext == ".pdf":
        if not raw.lstrip()[:5].lower().startswith(b"%pdf"):
            return None, "This file does not look like a real PDF. If it is a document that was renamed to .pdf, convert it properly or paste the resume text instead."
        try:
            try:
                import pymupdf
            except ImportError:
                import fitz as pymupdf
        except ImportError:
            return None, "The PDF reader library (PyMuPDF) is not installed. Run 'pip install -r requirements.txt' inside your virtual environment, then restart the server."
        try:
            doc = pymupdf.open(stream=raw, filetype="pdf")
            text = "\n".join(page.get_text() for page in doc)
            doc.close()
        except Exception:
            return None, "Could not read this PDF. It may be corrupted or password-protected. Try a different copy, or paste the resume text instead."
        text = text.strip()
        if len(text) < 20:
            return None, "No selectable text was found in this PDF (it may be a scanned image). Try pasting the resume text instead."
        return text, None

    try:
        import zipfile
        if not zipfile.is_zipfile(io.BytesIO(raw)):
            return None, "This does not appear to be a valid .docx file. It may be an older .doc format — open it in Word and Save As .docx, or paste the resume text instead."
    except ImportError:
        return None, "The DOCX reader library is not installed. Run 'pip install -r requirements.txt' inside your virtual environment, then restart the server."
    try:
        from docx import Document
    except ImportError:
        return None, "The DOCX reader library is not installed. Run 'pip install -r requirements.txt' inside your virtual environment, then restart the server."
    try:
        doc = Document(io.BytesIO(raw))
        text = "\n".join(p.text for p in doc.paragraphs)
    except Exception:
        return None, "Could not read this .docx file. It may be corrupted or password-protected. Save it again as .docx, or paste the resume text instead."
    text = text.strip()
    if len(text) < 20:
        return None, "Very little readable text was found in this file. Please paste the resume text manually instead."
    return text, None


def get_gemini_client():
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None, "The Gemini API key is not configured. Add GEMINI_API_KEY to your .env file, then restart the server."
    try:
        from google import genai
        return genai.Client(api_key=api_key), None
    except Exception:
        return None, "The Gemini SDK could not be loaded. Run 'pip install -r requirements.txt' and try again."


def _is_retryable_gemini_error(exc):
    code = getattr(exc, "code", None)
    if isinstance(code, int):
        if code in (404, 429, 500, 502, 503):
            return True
    message = str(exc).lower()
    return any(
        k in message
        for k in (
            "high demand",
            "unavailable",
            "resource exhausted",
            "rate limit",
            "no longer available",
            "too many requests",
        )
    )


def _friendly_gemini_error(exc, model_used):
    code = getattr(exc, "code", None)
    message = _redact_secrets(str(exc)[:250]).lower()
    if code == 401:
        return "The Gemini API key is invalid or has expired. Update GEMINI_API_KEY in your .env file."
    if code == 403:
        return "The Gemini API key is not permitted to use this model. Check your API key and billing settings."
    if code == 429:
        return "Gemini rate limit reached. Please wait a moment and try again."
    if code == 404:
        return (
            f"The Gemini model '{model_used}' is not available to this API key. "
            "Update GEMINI_MODEL in your .env file to a newer model."
        )
    if code in (500, 502, 503) or "high demand" in message or "unavailable" in message:
        return "Gemini is temporarily overloaded (high demand). Please try again in a few moments."
    return f"Gemini request failed: {_redact_secrets(str(exc)[:250])}"


def gemini_text(prompt, max_tokens=2048, temperature=0.6):
    client, error = get_gemini_client()
    if client is None:
        return None, error
    try:
        from google.genai import types
        models = [GEMINI_MODEL] + GEMINI_FALLBACK_MODELS
        last_error = None
        for model in models:
            try:
                response = client.models.generate_content(
                    model=model,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=(
                            "You are an expert resume coach and ATS optimization assistant. "
                            "Analyze the supplied resume against the supplied job description. "
                            "Do not invent experience, skills, achievements, metrics, companies, "
                            "technologies, or qualifications. Only recommend changes supported by "
                            "the user's actual resume. When information is missing, explicitly say "
                            "it is missing. Return concise, practical recommendations."
                        ),
                        temperature=temperature,
                        max_output_tokens=max_tokens,
                    ),
                )
                text = (response.text or "").strip()
                if not text:
                    return None, "Gemini returned an empty response. Please try again."
                return text, None
            except Exception as exc:
                last_error = exc
                if not _is_retryable_gemini_error(exc):
                    return None, _friendly_gemini_error(exc, model)
        return None, _friendly_gemini_error(last_error, models[-1])
    except Exception as exc:
        return None, _redact_secrets(f"Gemini request failed: {str(exc)[:300]}")


def parse_bullet_response(text):
    original = ""
    improved = ""
    why = ""
    m_orig = re.search(r"Original:\s*(.*?)(?=Improved:|$)", text, re.DOTALL)
    m_imp = re.search(r"Improved:\s*(.*?)(?=Why it is better:|$)", text, re.DOTALL)
    m_why = re.search(r"Why it is better:\s*(.*)$", text, re.DOTALL)
    if m_orig:
        original = m_orig.group(1).strip()
    if m_imp:
        improved = m_imp.group(1).strip()
    if m_why:
        why = m_why.group(1).strip()
    return original, improved, why


@app.after_request
def security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.errorhandler(413)
def file_too_large(error):
    return jsonify({"success": False, "error": "The file is too large. The maximum allowed upload is 6 MB."}), 413


@app.errorhandler(404)
def not_found(error):
    if request.path.startswith("/api/"):
        return jsonify({"success": False, "error": "Endpoint not found."}), 404
    return error


@app.errorhandler(500)
def server_error(error):
    return jsonify({"success": False, "error": "An unexpected server error occurred. Please try again."}), 500


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


@app.route("/config.js")
def frontend_config():
    return send_from_directory(
        FRONTEND_DIR, "config.js", mimetype="application/javascript"
    )


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/analyze", methods=["POST"])
def analyze():
    job_description = ""
    resume_text = ""

    if request.files:
        resume_file = request.files.get("resume")
        job_description = (request.form.get("job_description") or "").strip()
        if resume_file:
            resume_text, error = extract_text(resume_file)
            if error:
                return jsonify({"success": False, "error": error}), 400
    else:
        payload = request.get_json(silent=True) or {}
        resume_text = (payload.get("resume_text") or "").strip()
        job_description = (payload.get("job_description") or "").strip()

    if not resume_text:
        return jsonify({"success": False, "error": "Please provide a resume: upload a file or paste your resume text."}), 400
    if len(resume_text) < 20:
        return jsonify({"success": False, "error": "The resume is too short. Please paste your full resume text or upload a complete file."}), 400
    if not job_description:
        return jsonify({"success": False, "error": "Please paste a job description before analyzing."}), 400
    if len(job_description) < 20:
        return jsonify({"success": False, "error": "The job description is too short to analyze. Paste the full job posting."}), 400

    result = run_analysis(resume_text, job_description)
    return jsonify(result)


@app.route("/api/ai-review", methods=["POST"])
def ai_review():
    payload = request.get_json(silent=True) or {}
    resume_text = (payload.get("resume_text") or "").strip()
    job_description = (payload.get("job_description") or "").strip()
    if not resume_text or not job_description:
        return jsonify({"success": False, "error": "Resume and job description are required for an AI review."}), 400

    ats_context = ""
    try:
        summary = run_analysis(resume_text, job_description)
        ats_context = json.dumps({
            "ats_score": summary["score"],
            "matched_skills": [m["skill"] for m in summary["skill_match"]["matched"]],
            "missing_skills": [m["skill"] for m in summary["skill_match"]["missing"]],
            "top_suggestions": summary["suggestions"][:5],
        }, indent=2)
    except Exception:
        ats_context = ""

    prompt = (
        "Resume:\n"
        f"{resume_text[:12000]}\n\n"
        "Job Description:\n"
        f"{job_description[:6000]}\n\n"
    )
    if ats_context:
        prompt += "Rule-based ATS summary (for context only):\n" + ats_context + "\n\n"
    prompt += (
        "Return a structured review using exactly these headers:\n"
        "### What You're Doing Well\n"
        "### What Needs Improvement\n"
        "### Top 5 Recommendations\n"
        "### Suggested Resume Summary\n"
        "### Priority Skills to Highlight\n"
        "Be specific, honest, and practical."
    )
    text, error = gemini_text(prompt, max_tokens=2500, temperature=0.5)
    if text is None:
        return jsonify({"success": False, "error": error}), 500
    return jsonify({"success": True, "review": text})


@app.route("/api/improve-bullet", methods=["POST"])
def improve_bullet():
    payload = request.get_json(silent=True) or {}
    bullet = (payload.get("bullet") or "").strip()
    resume_text = (payload.get("resume_text") or "").strip()
    if not bullet:
        return jsonify({"success": False, "error": "Please provide a resume bullet to improve."}), 400
    prompt = (
        "Resume context (do not add information that is not here):\n"
        f"{resume_text[:6000]}\n\n"
        "Original resume bullet:\n"
        f"{bullet}\n\n"
        "Rewrite this bullet using the STAR method style for ATS friendliness. "
        "IMPORTANT: never invent facts, achievements, technologies, percentages, "
        "users, revenue, companies, or metrics that are not present in the original "
        "bullet. If a measurable figure is missing, use a clear placeholder such as "
        "[X]% or [number] instead of inventing a value.\n"
        "Return strictly in this format:\n"
        "Original:\n"
        f"{bullet}\n"
        "Improved:\n"
        "<rewritten bullet>\n"
        "Why it is better:\n"
        "- <reason>\n"
        "- <reason>\n"
        "- <reason>"
    )
    text, error = gemini_text(prompt, max_tokens=1000, temperature=0.6)
    if text is None:
        return jsonify({"success": False, "error": error}), 500
    original, improved, why = parse_bullet_response(text)
    if not improved:
        return jsonify({"success": True, "raw": text, "note": "Gemini did not follow the requested format. Showing its raw response."})
    return jsonify({"success": True, "original": original or bullet, "improved": improved, "why": why})


@app.route("/api/interview-questions", methods=["POST"])
def interview_questions():
    payload = request.get_json(silent=True) or {}
    resume_text = (payload.get("resume_text") or "").strip()
    job_description = (payload.get("job_description") or "").strip()
    if not resume_text or not job_description:
        return jsonify({"success": False, "error": "Resume and job description are required to generate interview questions."}), 400
    prompt = (
        "Resume:\n"
        f"{resume_text[:10000]}\n\n"
        "Job Description:\n"
        f"{job_description[:6000]}\n\n"
        "Generate 8 realistic interview questions for this candidate based on the "
        "job description and their resume. Group them under the headers:\n"
        "### Role Fundamentals\n"
        "### Technical Depth\n"
        "### Behavioral\n"
        "Number each question. Do not invent facts about the candidate."
    )
    text, error = gemini_text(prompt, max_tokens=1800, temperature=0.6)
    if text is None:
        return jsonify({"success": False, "error": error}), 500
    return jsonify({"success": True, "questions": text})


if __name__ == "__main__":
    missing = []
    for module in ("pymupdf", "docx"):
        try:
            __import__(module)
        except ImportError:
            missing.append(module)
    if missing:
        print(
            "WARNING: Missing libraries: "
            + ", ".join(missing)
            + ". PDF/DOCX uploads will not work. "
            + "Activate your virtual environment and run 'pip install -r requirements.txt'."
        )
    port = int(os.environ.get("PORT", 5000))
    app.run(
        host="0.0.0.0",
        port=port,
        debug=os.environ.get("FLASK_DEBUG", "1") == "1",
    )
