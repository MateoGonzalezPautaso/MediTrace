"""OCR service: image validation, orientation retries and text grouping.

Tesseract is faked in most tests; the last ones use the real binary and are skipped
where it is not installed with the Spanish language (it is in the backend image).
"""

import pytest
from fastapi import HTTPException
from PIL import Image
from pytesseract import TesseractNotFoundError

from app.services import ocr_service
from tests.image_helpers import blank, encode, render_label, tesseract_has_spanish

Word = tuple[str, object, int, int, int]


def tesseract_output(*words: Word) -> dict[str, list]:
    """Build the dict pytesseract returns: (text, conf, block, paragraph, line)."""
    return {
        "text": [word[0] for word in words],
        "conf": [word[1] for word in words],
        "block_num": [word[2] for word in words],
        "par_num": [word[3] for word in words],
        "line_num": [word[4] for word in words],
    }


GOOD = tesseract_output(
    ("ZAFIROTAN", 95, 1, 1, 1), ("Sustancia", 95, 1, 1, 2), ("Ficticia", 95, 1, 1, 3)
)
GOOD_LINES = ["ZAFIROTAN", "Sustancia", "Ficticia"]
GARBAGE = tesseract_output(("a", 60, 1, 1, 1), ("li", 55, 1, 1, 1))
WEAK = tesseract_output(("Zafirotan", 90, 1, 1, 1))  # one clear word: below "good"
OTHER_WEAK = tesseract_output(("Quimerol", 90, 1, 1, 1))  # same score as WEAK


def fake_tesseract(monkeypatch: pytest.MonkeyPatch, *outputs: object) -> list[tuple[int, int]]:
    """Answer each call with the next output (the last one repeats).

    An exception in the list is raised instead. Returns the size of the image of
    every call, which tells the orientation: a 200x100 image turned 90° is 100x200.
    """
    sizes: list[tuple[int, int]] = []

    def fake(image: Image.Image, **kwargs: object) -> dict[str, list]:
        output = outputs[min(len(sizes), len(outputs) - 1)]
        sizes.append(image.size)
        if isinstance(output, Exception):
            raise output
        return output  # type: ignore[return-value]

    monkeypatch.setattr(ocr_service.pytesseract, "image_to_data", fake)
    return sizes


# --- _prepare_image -----------------------------------------------------------------


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_accepts_the_allowed_formats_and_returns_grayscale(fmt: str) -> None:
    prepared = ocr_service._prepare_image(encode(blank(), fmt))
    assert prepared.mode == "L"
    assert prepared.size == (200, 100)


def test_downscales_big_photos_keeping_the_ratio() -> None:
    prepared = ocr_service._prepare_image(encode(blank((3200, 2400)), "JPEG"))
    assert prepared.size == (1600, 1200)


def test_does_not_upscale_small_photos() -> None:
    prepared = ocr_service._prepare_image(encode(blank((120, 80)), "PNG"))
    assert prepared.size == (120, 80)


def test_applies_the_exif_rotation() -> None:
    exif = Image.Exif()
    exif[0x0112] = 6  # the phone stored the photo sideways and noted it in EXIF
    data = encode(blank((40, 20)), "JPEG", exif=exif)
    assert ocr_service._prepare_image(data).size == (20, 40)


def test_flattens_transparency_without_failing() -> None:
    prepared = ocr_service._prepare_image(encode(blank((50, 50), "RGBA"), "PNG"))
    assert prepared.mode == "L"


def test_refuses_a_photo_over_the_size_limit_with_413() -> None:
    with pytest.raises(HTTPException) as refused:
        ocr_service._prepare_image(b"0" * (ocr_service.MAX_IMAGE_BYTES + 1))
    assert refused.value.status_code == 413
    assert "5 MB" in refused.value.detail


def test_a_photo_exactly_at_the_limit_gets_past_the_size_check() -> None:
    with pytest.raises(HTTPException) as refused:
        ocr_service._prepare_image(b"0" * ocr_service.MAX_IMAGE_BYTES)
    assert refused.value.status_code == 422  # not an image, but not too big either


@pytest.mark.parametrize("fmt", ["GIF", "BMP", "TIFF"])
def test_refuses_other_image_formats_with_415(fmt: str) -> None:
    with pytest.raises(HTTPException) as refused:
        ocr_service._prepare_image(encode(blank(), fmt))
    assert refused.value.status_code == 415
    assert refused.value.detail == "Formato no soportado. Usá una foto JPG, PNG o WEBP."


@pytest.mark.parametrize("data", [b"", b"esto no es una imagen", b"%PDF-1.7 no es una imagen"])
def test_refuses_data_that_is_not_an_image_with_422(data: bytes) -> None:
    with pytest.raises(HTTPException) as refused:
        ocr_service._prepare_image(data)
    assert refused.value.status_code == 422
    assert refused.value.detail == "No pudimos leer la imagen."


def test_refuses_a_truncated_image_with_422() -> None:
    data = encode(Image.effect_noise((300, 300), 80).convert("RGB"), "PNG")
    with pytest.raises(HTTPException) as refused:
        ocr_service._prepare_image(data[: len(data) // 2])
    assert refused.value.status_code == 422


def test_refuses_too_many_pixels_with_422() -> None:
    side = int(ocr_service.MAX_PIXELS**0.5) + 1
    data = encode(blank((side, side), "L"), "PNG")
    assert len(data) < ocr_service.MAX_IMAGE_BYTES  # a blank PNG is tiny: only pixels trip it
    with pytest.raises(HTTPException) as refused:
        ocr_service._prepare_image(data)
    assert refused.value.status_code == 422
    assert refused.value.detail == "La foto tiene demasiada resolución."


# --- Grouping words into lines ------------------------------------------------------


def test_groups_words_into_lines_in_reading_order(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_tesseract(
        monkeypatch,
        tesseract_output(
            ("ZAFIROTAN", 96, 1, 1, 1),
            ("160", 94, 1, 1, 1),
            ("Sustancia", 91, 1, 1, 2),
            ("Ficticia", 90, 1, 1, 2),
            ("160", 90, 1, 1, 2),
            ("mg", 88, 1, 1, 2),
            ("28", 95, 2, 1, 1),
            ("comprimidos", 80, 2, 1, 1),
        ),
    )
    assert ocr_service._run_tesseract(blank()) == [
        "ZAFIROTAN 160",
        "Sustancia Ficticia 160 mg",
        "28 comprimidos",
    ]


def test_drops_empty_and_low_confidence_words(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_tesseract(
        monkeypatch,
        tesseract_output(
            ("ZAFIROTAN", 96, 1, 1, 1),
            ("", 96, 1, 1, 1),  # blank word
            ("   ", 90, 1, 1, 1),  # only spaces
            ("ruido", ocr_service.MIN_WORD_CONFIDENCE - 1, 1, 1, 1),  # too unsure
            ("160", ocr_service.MIN_WORD_CONFIDENCE, 1, 1, 1),  # right at the minimum
        ),
    )
    assert ocr_service._run_tesseract(blank()) == ["ZAFIROTAN 160"]


def test_skips_rows_with_a_confidence_it_cannot_read(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_tesseract(
        monkeypatch,
        tesseract_output(
            ("ZAFIROTAN", "96.5", 1, 1, 1),  # tesseract sometimes gives strings
            ("basura", "-1", 1, 1, 1),  # -1 marks rows that are not words
            ("mas", "n/a", 1, 1, 1),
            ("160", None, 1, 1, 1),
        ),
    )
    assert ocr_service._run_tesseract(blank()) == ["ZAFIROTAN"]


def test_returns_no_lines_when_nothing_is_readable(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_tesseract(monkeypatch, tesseract_output(("x", 10, 1, 1, 1)))
    assert ocr_service._run_tesseract(blank()) == []


def test_caps_the_number_of_lines(monkeypatch: pytest.MonkeyPatch) -> None:
    count = ocr_service.MAX_LINES + 20
    fake_tesseract(
        monkeypatch,
        tesseract_output(*((f"palabra{line}", 90, 1, 1, line) for line in range(count))),
    )
    lines = ocr_service._run_tesseract(blank())
    assert len(lines) == ocr_service.MAX_LINES
    assert lines[0] == "palabra0"


def test_asks_tesseract_for_spanish_and_english_in_sparse_mode(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[dict] = []

    def fake(image: Image.Image, **kwargs: object) -> dict[str, list]:
        calls.append(kwargs)
        return GOOD

    monkeypatch.setattr(ocr_service.pytesseract, "image_to_data", fake)
    ocr_service._run_tesseract(blank())
    assert calls[0]["lang"] == "spa+eng"
    assert calls[0]["config"] == "--psm 11"
    assert calls[0]["timeout"] == ocr_service.OCR_TIMEOUT_SECONDS


# --- Tesseract failures -------------------------------------------------------------


def test_a_missing_tesseract_is_a_503(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_tesseract(monkeypatch, TesseractNotFoundError())
    with pytest.raises(HTTPException) as refused:
        ocr_service._run_tesseract(blank())
    assert refused.value.status_code == 503
    assert refused.value.detail == (
        "La lectura de fotos no está disponible por ahora. Cargá el medicamento a mano."
    )


def test_a_tesseract_timeout_is_a_422(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_tesseract(monkeypatch, RuntimeError("Tesseract process timeout"))
    with pytest.raises(HTTPException) as refused:
        ocr_service._run_tesseract(blank())
    assert refused.value.status_code == 422
    assert refused.value.detail == "No pudimos leer la foto a tiempo. Probá con una más clara."


# --- Orientation retries ------------------------------------------------------------

UPRIGHT = (200, 100)
TURNED = (100, 200)  # what a 200x100 image looks like after 90° or 270°


def test_a_good_upright_reading_is_not_retried(monkeypatch: pytest.MonkeyPatch) -> None:
    sizes = fake_tesseract(monkeypatch, GOOD)
    assert ocr_service._run_tesseract(blank(UPRIGHT)) == GOOD_LINES
    assert sizes == [UPRIGHT]


def test_retries_turned_when_the_upright_reading_is_garbage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sizes = fake_tesseract(monkeypatch, GARBAGE, GARBAGE, GOOD)  # 0°, 90°, 270°
    assert ocr_service._run_tesseract(blank(UPRIGHT)) == GOOD_LINES
    assert sizes == [UPRIGHT, TURNED, TURNED]  # stops at the first good one: no 180°


def test_tries_upside_down_last(monkeypatch: pytest.MonkeyPatch) -> None:
    sizes = fake_tesseract(monkeypatch, GARBAGE, GARBAGE, GARBAGE, GOOD)
    assert ocr_service._run_tesseract(blank(UPRIGHT)) == GOOD_LINES
    assert sizes == [UPRIGHT, TURNED, TURNED, UPRIGHT]


def test_keeps_the_best_reading_when_none_is_good(monkeypatch: pytest.MonkeyPatch) -> None:
    sizes = fake_tesseract(monkeypatch, GARBAGE, WEAK, GARBAGE, GARBAGE)
    assert ocr_service._run_tesseract(blank(UPRIGHT)) == ["Zafirotan"]
    assert len(sizes) == 4  # nothing was good enough to stop early


def test_on_a_tie_the_upright_reading_stays(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_tesseract(monkeypatch, WEAK, OTHER_WEAK)
    assert ocr_service._run_tesseract(blank(UPRIGHT)) == ["Zafirotan"]


def test_a_failed_retry_does_not_hide_the_upright_reading(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sizes = fake_tesseract(monkeypatch, WEAK, RuntimeError("timeout"))
    assert ocr_service._run_tesseract(blank(UPRIGHT)) == ["Zafirotan"]
    assert len(sizes) == 4


def test_the_total_time_budget_stops_the_retries(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ocr_service, "OCR_TOTAL_BUDGET_SECONDS", -1)
    sizes = fake_tesseract(monkeypatch, GARBAGE)
    assert ocr_service._run_tesseract(blank(UPRIGHT)) == ["a li"]
    assert sizes == [UPRIGHT]


@pytest.mark.parametrize(
    "words",
    [
        [("ab", 95, 1, 1, line) for line in range(1, 11)],  # short fragments
        [("160", 95, 1, 1, line) for line in range(1, 11)],  # numbers alone
    ],
    ids=["short-fragments", "numbers-only"],
)
def test_short_fragments_and_numbers_are_not_a_good_reading(
    monkeypatch: pytest.MonkeyPatch, words: list[Word]
) -> None:
    sizes = fake_tesseract(monkeypatch, tesseract_output(*words))
    ocr_service._run_tesseract(blank(UPRIGHT))
    assert len(sizes) == 4


# --- read_text_lines ----------------------------------------------------------------


async def test_read_text_lines_validates_then_reads(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[Image.Image] = []

    def fake(image: Image.Image, **kwargs: object) -> dict[str, list]:
        seen.append(image)
        return GOOD

    monkeypatch.setattr(ocr_service.pytesseract, "image_to_data", fake)
    lines = await ocr_service.read_text_lines(encode(blank((3200, 2400)), "JPEG"))
    assert lines == GOOD_LINES
    assert seen[0].mode == "L"
    assert seen[0].size == (1600, 1200)  # tesseract gets the bounded image


async def test_read_text_lines_does_not_reach_tesseract_with_a_bad_image(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def must_not_run(*args: object, **kwargs: object) -> None:
        raise AssertionError("tesseract should not run for an invalid image")

    monkeypatch.setattr(ocr_service.pytesseract, "image_to_data", must_not_run)
    with pytest.raises(HTTPException) as refused:
        await ocr_service.read_text_lines(b"no es una imagen")
    assert refused.value.status_code == 422


# --- Real Tesseract (skipped where it is not installed with Spanish) ----------------


@pytest.mark.skipif(
    not tesseract_has_spanish(), reason="Tesseract with the spa language is not installed"
)
@pytest.mark.parametrize("angle", [0, 90, 270, 180])
async def test_reads_the_label_in_any_orientation_with_the_real_tesseract(angle: int) -> None:
    """Smoke test of the whole OCR path, e.g. inside the backend Docker image."""
    lines = await ocr_service.read_text_lines(render_label(angle))

    text = " ".join(lines).upper()
    assert "SUSTANCIA" in text
    assert "FICTICIA" in text
