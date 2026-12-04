import re

# Curated canonical skill taxonomy and aliases for deterministic extraction and transparent matching.
SKILL_ALIASES: dict[str, list[str]] = {
    "Python": ["python", "python3", "py"],
    "JavaScript": ["javascript", "js", "ecmascript", "es6"],
    "TypeScript": ["typescript", "ts"],
    "Java": ["java"],
    "C++": ["c++", "cpp"],
    "C#": ["c#", "csharp", "dotnet", ".net"],
    "Go": ["golang", "go language"],
    "Rust": ["rust"],
    "SQL": ["sql", "structured query language"],
    "PostgreSQL": ["postgresql", "postgres", "psql"],
    "MySQL": ["mysql"],
    "MongoDB": ["mongodb", "mongo"],
    "Redis": ["redis"],
    "React": ["react", "react.js", "reactjs"],
    "Next.js": ["next.js", "nextjs"],
    "Vue.js": ["vue", "vue.js", "vuejs"],
    "Angular": ["angular", "angularjs"],
    "HTML5": ["html", "html5"],
    "CSS3": ["css", "css3"],
    "Bootstrap": ["bootstrap", "bootstrap 5", "bootstrap5"],
    "Tailwind CSS": ["tailwind", "tailwindcss", "tailwind css"],
    "Node.js": ["node.js", "nodejs", "node"],
    "Express.js": ["express", "express.js", "expressjs"],
    "FastAPI": ["fastapi"],
    "Django": ["django"],
    "Flask": ["flask"],
    "Spring Boot": ["spring boot", "springboot"],
    "REST API": ["rest", "rest api", "restful", "restful apis"],
    "GraphQL": ["graphql"],
    "Docker": ["docker", "containerization"],
    "Kubernetes": ["kubernetes", "k8s"],
    "AWS": ["aws", "amazon web services", "ec2", "s3", "lambda"],
    "Azure": ["azure", "microsoft azure"],
    "GCP": ["gcp", "google cloud", "google cloud platform"],
    "Git": ["git", "github", "gitlab"],
    "CI/CD": ["ci/cd", "cicd", "github actions", "jenkins"],
    "Linux": ["linux", "ubuntu", "bash", "shell scripting"],
    "Machine Learning": ["machine learning", "ml"],
    "Deep Learning": ["deep learning", "dl", "neural networks"],
    "Natural Language Processing": ["nlp", "natural language processing"],
    "Generative AI": ["generative ai", "gen ai", "genai"],
    "Large Language Models": ["llm", "llms", "large language models"],
    "LangChain": ["langchain"],
    "LangGraph": ["langgraph"],
    "Hugging Face": ["huggingface", "hugging face", "transformers"],
    "RAG": ["rag", "retrieval augmented generation", "retrieval-augmented generation"],
    "ChromaDB": ["chromadb", "chroma", "chroma db"],
    "Vector Databases": ["vector database", "vector databases", "pinecone", "faiss", "weaviate", "qdrant"],
    "Sentence Transformers": ["sentence transformers", "sentence-transformers"],
    "PyTorch": ["pytorch", "torch"],
    "TensorFlow": ["tensorflow", "keras"],
    "Scikit-Learn": ["scikit-learn", "sklearn"],
    "Pandas": ["pandas"],
    "NumPy": ["numpy"],
    "Data Visualization": ["matplotlib", "seaborn", "recharts", "plotly", "tableau", "power bi"],
    "Pytest": ["pytest", "unit testing", "testing"],
    "Prompt Engineering": ["prompt engineering"],
    "Microservices": ["microservices"],
    "System Design": ["system design", "distributed systems"],
    "Agile": ["agile", "scrum"],
}

# Related skill clusters for partial / transferable matching
SKILL_FAMILIES: dict[str, set[str]] = {
    "backend_python": {"Python", "FastAPI", "Django", "Flask"},
    "backend_node": {"JavaScript", "TypeScript", "Node.js", "Express.js"},
    "frontend_js": {"JavaScript", "TypeScript", "React", "Next.js", "Vue.js", "Angular"},
    "styling": {"CSS3", "Bootstrap", "Tailwind CSS", "HTML5"},
    "relational_db": {"SQL", "PostgreSQL", "MySQL"},
    "nosql_db": {"MongoDB", "Redis"},
    "vector_rag": {"RAG", "ChromaDB", "Vector Databases", "Sentence Transformers", "LangChain"},
    "llm_agents": {"Generative AI", "Large Language Models", "LangChain", "LangGraph", "Hugging Face", "Prompt Engineering"},
    "ml_dl": {"Machine Learning", "Deep Learning", "PyTorch", "TensorFlow", "Scikit-Learn", "Natural Language Processing"},
    "cloud": {"AWS", "Azure", "GCP"},
    "devops": {"Docker", "Kubernetes", "CI/CD", "Linux", "Git"},
}


def normalize_skill_name(skill: str) -> str:
    cleaned = skill.strip()
    lower = cleaned.lower()
    for canonical, aliases in SKILL_ALIASES.items():
        if lower == canonical.lower() or lower in aliases:
            return canonical
    return cleaned


def extract_skills_from_text(text: str) -> list[str]:
    """Deterministically extract canonical technical skills from text."""
    if not text:
        return []
    lower_text = text.lower()
    found: list[str] = []

    for canonical, aliases in SKILL_ALIASES.items():
        candidates = [canonical.lower(), *aliases]
        matched = False
        for alias in candidates:
            if alias in {"c++", "c#", ".net"}:
                if alias in lower_text:
                    matched = True
                    break
            else:
                pattern = r"(?<![a-z0-9])" + re.escape(alias) + r"(?![a-z0-9])"
                if re.search(pattern, lower_text):
                    matched = True
                    break
        if matched and canonical not in found:
            found.append(canonical)
    return found


def estimate_experience_years(text: str) -> float:
    """Heuristically extract maximum stated years of experience from text."""
    if not text:
        return 0.0
    matches = re.findall(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)?", text.lower())
    if not matches:
        return 0.0
    values = []
    for m in matches:
        try:
            val = float(m)
            if 0 <= val <= 40:
                values.append(val)
        except ValueError:
            continue
    return max(values) if values else 0.0
