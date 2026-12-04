import logging
from functools import lru_cache
from typing import Any, Sequence

from app.config import get_settings

logger = logging.getLogger(__name__)


class EmbeddingManager:
    """
    Manages text embeddings with Sentence Transformers (local), Hugging Face Inference API,
    or Chroma ONNX MiniLM / Hashing fallback when PyTorch/DLL policies restrict local model loading.
    """

    def __init__(self) -> None:
        self.settings = get_settings()
        self._local_model: Any = None
        self._hf_embeddings: Any = None
        self._onnx_fn: Any = None
        self._fallback_mode: str | None = None
        self._hashing_vectorizer: Any = None

    def _get_hashing_vectorizer(self):
        if self._hashing_vectorizer is None:
            from sklearn.feature_extraction.text import HashingVectorizer

            self._hashing_vectorizer = HashingVectorizer(
                n_features=384,
                alternate_sign=False,
                norm="l2",
                stop_words="english",
            )
        return self._hashing_vectorizer

    def _init_local_embedder(self) -> None:
        if self._local_model is not None or self._fallback_mode is not None:
            return

        if self.settings.EMBEDDING_PROVIDER.lower() == "offline":
            self._fallback_mode = "hashing_384"
            return

        # 1. Primary: SentenceTransformer
        try:
            from sentence_transformers import SentenceTransformer

            logger.info("Loading SentenceTransformer model: %s", self.settings.EMBEDDING_MODEL_NAME)
            self._local_model = SentenceTransformer(self.settings.EMBEDDING_MODEL_NAME)
            return
        except Exception as exc:
            logger.warning("SentenceTransformer unavailable (%s); trying ONNX MiniLM embedder.", exc)

        # 2. Secondary: ChromaDB ONNX MiniLM-L6-v2
        try:
            from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2

            self._onnx_fn = ONNXMiniLM_L6_V2()
            # Probe a single short string to verify model weights & onnxruntime DLL are usable
            self._onnx_fn(["probe"])
            self._fallback_mode = "onnx_minilm"
            logger.info("Using ChromaDB ONNXMiniLM_L6_V2 embeddings.")
            return
        except Exception as exc:
            logger.warning("ONNXMiniLM_L6_V2 unavailable (%s); using offline HashingVectorizer fallback.", exc)

        # 3. Offline / restricted-DLL fallback (384-dim L2-normalized sparse projection)
        self._fallback_mode = "hashing_384"

    def _get_hf_api_embedder(self):
        if self._hf_embeddings is None:
            if not self.settings.HF_API_TOKEN:
                raise RuntimeError("HF_API_TOKEN is required when EMBEDDING_PROVIDER=huggingface_api")
            from langchain_huggingface import HuggingFaceEndpointEmbeddings

            self._hf_embeddings = HuggingFaceEndpointEmbeddings(
                model=self.settings.EMBEDDING_MODEL_NAME,
                huggingfacehub_api_token=self.settings.HF_API_TOKEN,
            )
        return self._hf_embeddings

    def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        text_list = [str(t) for t in texts]
        if self.settings.EMBEDDING_PROVIDER.lower() == "huggingface_api":
            return self._get_hf_api_embedder().embed_documents(text_list)

        self._init_local_embedder()
        if self._local_model is not None:
            vectors = self._local_model.encode(text_list, normalize_embeddings=True, show_progress_bar=False)
            return [v.tolist() for v in vectors]
        if self._fallback_mode == "onnx_minilm" and self._onnx_fn is not None:
            return [list(map(float, vec)) for vec in self._onnx_fn(text_list)]

        mat = self._get_hashing_vectorizer().transform(text_list).toarray()
        return [row.tolist() for row in mat]

    def embed_query(self, text: str) -> list[float]:
        if self.settings.EMBEDDING_PROVIDER.lower() == "huggingface_api":
            return self._get_hf_api_embedder().embed_query(text)

        self._init_local_embedder()
        if self._local_model is not None:
            vector = self._local_model.encode([text], normalize_embeddings=True, show_progress_bar=False)[0]
            return vector.tolist()
        if self._fallback_mode == "onnx_minilm" and self._onnx_fn is not None:
            return list(map(float, self._onnx_fn([text])[0]))

        row = self._get_hashing_vectorizer().transform([text]).toarray()[0]
        return row.tolist()

    @staticmethod
    def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
        import math

        dot = sum(a * b for a, b in zip(vec_a, vec_b))
        norm_a = math.sqrt(sum(a * a for a in vec_a))
        norm_b = math.sqrt(sum(b * b for b in vec_b))
        denom = norm_a * norm_b
        if denom == 0.0:
            return 0.0
        return float(dot / denom)


@lru_cache
def get_embedding_manager() -> EmbeddingManager:
    return EmbeddingManager()
