"""Small, replaceable OCR interfaces. Keep this module dependency-free."""
from dataclasses import dataclass, field
from typing import Protocol


class OcrUnavailable(RuntimeError):
    """Raised when an engine cannot run (missing binary, credentials, model...).

    ``status_code`` lets routers return an honest HTTP status instead of a generic
    500: 503 for missing configuration, 429 for quota, 422 for an unreadable image.
    """

    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.status_code = status_code


@dataclass
class OcrLine:
    text: str
    bbox: list[float]  # [x, y, width, height] in pixels
    conf: float


@dataclass
class OcrWord:
    text: str
    bbox: list[float]
    conf: float


@dataclass
class OcrResult:
    text: str
    lines: list[OcrLine] = field(default_factory=list)
    words: list[OcrWord] = field(default_factory=list)
    engine: str = "unknown"
    meta: dict = field(default_factory=dict)
    width: int = 0
    height: int = 0


class OcrEngine(Protocol):
    name: str

    def run(self, data: bytes) -> OcrResult:
        ...
