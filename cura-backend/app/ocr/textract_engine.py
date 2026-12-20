"""AWS Textract engine. Degrades with a friendly OcrUnavailable when boto3/credentials are missing."""
import io

from PIL import Image

from .base import OcrEngine, OcrLine, OcrResult, OcrUnavailable, OcrWord


class TextractEngine(OcrEngine):
    name = "textract"

    def run(self, data: bytes) -> OcrResult:
        try:
            import boto3
            from botocore.exceptions import BotoCoreError, ClientError
        except Exception as exc:  # pragma: no cover
            raise OcrUnavailable("boto3 is not installed, so Textract is unavailable.") from exc

        try:
            client = boto3.client("textract")
            response = client.detect_document_text(Document={"Bytes": data})
        except (BotoCoreError, ClientError, Exception) as exc:
            # No credentials, no network, unsupported format: all non-fatal.
            raise OcrUnavailable(f"Textract is unavailable (using local fallback): {type(exc).__name__}") from exc

        img = Image.open(io.BytesIO(data))
        width, height = img.width, img.height
        lines: list[OcrLine] = []
        words: list[OcrWord] = []
        for block in response.get("Blocks", []):
            if block.get("BlockType") not in {"LINE", "WORD"}:
                continue
            text = block.get("Text", "")
            box = block.get("Geometry", {}).get("BoundingBox", {})
            bbox = [box.get("Left", 0) * width, box.get("Top", 0) * height, box.get("Width", 0) * width, box.get("Height", 0) * height]
            conf = round(float(block.get("Confidence", 0)) / 100, 4)
            if block["BlockType"] == "LINE":
                lines.append(OcrLine(text=text, bbox=bbox, conf=conf))
            else:
                words.append(OcrWord(text=text, bbox=bbox, conf=conf))

        return OcrResult(
            text="\n".join(line.text for line in lines), lines=lines, words=words,
            engine=self.name, meta={"documents": len(response.get("Blocks", []))},
            width=width, height=height,
        )
