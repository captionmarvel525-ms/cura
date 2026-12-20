"""StorageProvider interface: LocalDisk by default, S3 with SSE + 5-minute presigned URLs."""
import io
import re
from pathlib import Path
from typing import Protocol

from .config import settings


class StorageProvider(Protocol):
    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None: ...
    def get(self, key: str) -> bytes: ...
    def exists(self, key: str) -> bool: ...
    def url(self, key: str) -> str | None: ...


class LocalDisk:
    def __init__(self, root: Path):
        self.root = root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        # Prevent path traversal: every key must stay inside the storage root.
        candidate = (self.root / key.replace("\\", "/")).resolve()
        if not candidate.is_relative_to(self.root):
            raise ValueError("Invalid storage key.")
        return candidate

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def get(self, key: str) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise FileNotFoundError(key)
        return path.read_bytes()

    def exists(self, key: str) -> bool:
        return self._path(key).is_file()

    def url(self, key: str) -> str | None:
        return None  # Local files are streamed only after an auth check.


class S3Storage:
    def __init__(self):
        import boto3

        self.bucket = settings.s3_bucket
        if not self.bucket:
            raise RuntimeError("S3_BUCKET is required when STORAGE_BACKEND=s3")
        self.client = boto3.client("s3", region_name=settings.aws_region)

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        self.client.put_object(
            Bucket=self.bucket, Key=key, Body=data, ContentType=content_type,
            ServerSideEncryption="AES256",
        )

    def get(self, key: str) -> bytes:
        obj = self.client.get_object(Bucket=self.bucket, Key=key)
        return obj["Body"].read()

    def exists(self, key: str) -> bool:
        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
            return True
        except Exception:
            return False

    def url(self, key: str) -> str | None:
        return self.client.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": key}, ExpiresIn=300
        )


class DBStorage:
    """Store file bytes in the application database.

    Free hosts usually give an ephemeral disk. Keeping uploads in Postgres means a
    redeploy does not lose documents, previews, crops or OCR JSON.
    """

    def get_session(self):
        from .database import SessionLocal

        return SessionLocal()

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        from .models import StoredBlob

        session = self.get_session()
        try:
            blob = session.get(StoredBlob, key)
            if blob is None:
                blob = StoredBlob(key=key, content_type=content_type, data=data)
                session.add(blob)
            else:
                blob.content_type = content_type
                blob.data = data
            session.commit()
        finally:
            session.close()

    def get(self, key: str) -> bytes:
        from .models import StoredBlob

        session = self.get_session()
        try:
            blob = session.get(StoredBlob, key)
            if blob is None:
                raise FileNotFoundError(key)
            return bytes(blob.data)
        finally:
            session.close()

    def exists(self, key: str) -> bool:
        from .models import StoredBlob

        session = self.get_session()
        try:
            return session.get(StoredBlob, key) is not None
        finally:
            session.close()

    def url(self, key: str) -> str | None:
        return None  # Streamed through an authorised endpoint.


def get_storage() -> StorageProvider:
    if settings.storage_backend == "s3":
        return S3Storage()
    if settings.storage_backend == "db":
        return DBStorage()
    return LocalDisk(settings.storage_dir)


def safe_filename(name: str) -> str:
    name = (name or "upload").replace("\\", "/").split("/")[-1]
    name = re.sub(r"[^A-Za-z0-9._ -]", "_", name).strip(" .")
    return (name or "upload")[:120]


def slug(text: str) -> str:
    value = re.sub(r"[^A-Za-z0-9]+", "-", (text or "unfiled").strip()).strip("-").lower()
    return value[:40] or "unfiled"


def sniff_mime(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:5] == b"%PDF-":
        return "application/pdf"
    return None


def image_bytes(data: bytes, mime: str) -> bytes:
    """Return a PNG rendering of an image/PDF (first page) for OCR and crops."""
    if mime == "application/pdf":
        import fitz

        doc = fitz.open(stream=data, filetype="pdf")
        page = doc.load_page(0)
        pix = page.get_pixmap(matrix=fitz.Matrix(2, 2))
        return pix.tobytes("png")
    return data


def build_key(patient_id: str, year: int, clinic: str, doc_id: int, name: str, suffix: str) -> str:
    return f"patients/{patient_id}/{year}/{slug(clinic)}/{doc_id}/{safe_filename(name)}.{suffix}"
