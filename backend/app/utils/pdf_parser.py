import re
from pathlib import Path


def clean_extracted_text(text: str) -> str:
    """Normalize whitespace, line breaks, and non-printable characters."""
    if not text:
        return ""
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    lines = [line.strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line or True).strip()


def extract_text_from_pdf(file_path: str | Path) -> tuple[str, int, list[dict]]:
    """
    Extract text page-by-page from a PDF file.
    Returns (full_cleaned_text, page_count, pages_metadata).
    """
    from pypdf import PdfReader

    reader = PdfReader(str(file_path))
    pages_data: list[dict] = []
    text_parts: list[str] = []

    for idx, page in enumerate(reader.pages, start=1):
        raw_page_text = page.extract_text() or ""
        cleaned_page = clean_extracted_text(raw_page_text)
        if cleaned_page:
            pages_data.append({"page": idx, "text": cleaned_page})
            text_parts.append(cleaned_page)

    full_text = clean_extracted_text("\n\n".join(text_parts))
    return full_text, len(reader.pages), pages_data
