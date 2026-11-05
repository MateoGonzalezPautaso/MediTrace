"""Extract text lines from a photo of a medication box.

The image lives only in memory for the duration of the request: it is never
written to disk, stored or logged. The text read is not logged either, since
it can reveal what medication the person takes.
"""

import asyncio
import io
import time

import pytesseract
from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError
from pytesseract import Output, TesseractNotFoundError

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 25_000_000  # guards against decompression bombs
MAX_SIDE = 1600  # enough for printed boxes, keeps Tesseract fast
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
OCR_LANGS = "spa+eng"
OCR_TIMEOUT_SECONDS = 15
MIN_WORD_CONFIDENCE = 40
MAX_LINES = 60

# A box photographed sideways or upside down reads as garbage, so when the upright
# reading is poor the other orientations are tried too and the best one is kept.
# Sideways is far more common than upside down, hence the order.
EXTRA_ROTATIONS = (90, 270, 180)
GOOD_READING_SCORE = 200.0  # about 3 or more clearly read words: no need to retry
MIN_SCORED_LETTERS = 3  # short fragments are what garbage readings are made of
OCR_TOTAL_BUDGET_SECONDS = 30  # across all orientations, so a retry cannot pile up

# OCR is CPU-bound: bound how many run at once so a burst cannot starve the API.
_ocr_slots = asyncio.Semaphore(2)


def _invalid_image(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail)


def _prepare_image(data: bytes) -> Image.Image:
    """Validate and normalise the upload: grayscale, upright, bounded size."""
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            "La foto es muy pesada. Probá con una de hasta 5 MB.",
        )
    try:
        image = Image.open(io.BytesIO(data))  # lazy: only reads the header
        if image.format not in ALLOWED_FORMATS:
            raise HTTPException(
                status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                "Formato no soportado. Usá una foto JPG, PNG o WEBP.",
            )
        if image.width * image.height > MAX_PIXELS:
            raise _invalid_image("La foto tiene demasiada resolución.")
        # Phones store rotation in EXIF; re-encoding below also drops EXIF/GPS.
        image = ImageOps.exif_transpose(image).convert("L")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise _invalid_image("No pudimos leer la imagen.") from None
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    return ImageOps.autocontrast(image)


def _tesseract_data(image: Image.Image) -> dict[str, list]:
    # psm 11 = sparse text: fits packaging, where text is scattered and mixed.
    try:
        return pytesseract.image_to_data(
            image,
            lang=OCR_LANGS,
            config="--psm 11",
            output_type=Output.DICT,
            timeout=OCR_TIMEOUT_SECONDS,
        )
    except TesseractNotFoundError:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "La lectura de fotos no está disponible por ahora. Cargá el medicamento a mano.",
        ) from None
    except RuntimeError:  # pytesseract raises RuntimeError on timeout
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            "No pudimos leer la foto a tiempo. Probá con una más clara.",
        ) from None


def _read_lines(image: Image.Image) -> tuple[list[str], float]:
    """Text lines in the image plus a score of how trustworthy the reading is.

    The score adds up the confidence of the words with a few letters: upright text
    gives many confident words, text read in the wrong orientation gives few.
    """
    data = _tesseract_data(image)
    lines: dict[tuple[int, int, int], list[str]] = {}
    score = 0.0
    for i, word in enumerate(data["text"]):
        word = word.strip()
        try:
            confidence = float(data["conf"][i])
        except (TypeError, ValueError):
            continue
        if not word or confidence < MIN_WORD_CONFIDENCE:
            continue
        if sum(character.isalpha() for character in word) >= MIN_SCORED_LETTERS:
            score += confidence
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        lines.setdefault(key, []).append(word)
    return [" ".join(words) for words in lines.values()][:MAX_LINES], score


def _run_tesseract(image: Image.Image) -> list[str]:
    started = time.monotonic()
    best_lines, best_score = _read_lines(image)  # errors here are the person's answer
    if best_score >= GOOD_READING_SCORE:
        return best_lines
    for angle in EXTRA_ROTATIONS:
        if time.monotonic() - started > OCR_TOTAL_BUDGET_SECONDS:
            break
        try:
            lines, score = _read_lines(image.rotate(angle, expand=True))
        except HTTPException:
            continue  # a failed retry must not hide what the upright reading found
        if score > best_score:  # strictly: on a tie the upright reading stays
            best_lines, best_score = lines, score
        if best_score >= GOOD_READING_SCORE:
            break
    return best_lines


async def read_text_lines(data: bytes) -> list[str]:
    """Return the text lines found in the photo, in reading order.

    Raises:
        HTTPException: 413/415/422 for an unusable image, 503 if OCR is not installed.
    """
    image = await asyncio.to_thread(_prepare_image, data)
    async with _ocr_slots:
        return await asyncio.to_thread(_run_tesseract, image)
