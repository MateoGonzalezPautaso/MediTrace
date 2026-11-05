"""Synthetic images and Tesseract detection shared by the photo scan tests."""

import io
import shutil

import pytesseract
from PIL import Image, ImageDraw, ImageFont


def encode(image: Image.Image, fmt: str, **options: object) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, format=fmt, **options)
    return buffer.getvalue()


def blank(size: tuple[int, int] = (200, 100), mode: str = "RGB") -> Image.Image:
    return Image.new(mode, size, "white")


def png_bytes(size: tuple[int, int] = (200, 100)) -> bytes:
    return encode(blank(size), "PNG")


def render_label(angle: int = 0) -> bytes:
    """A synthetic box label, turned `angle` degrees (as if photographed sideways)."""
    image = Image.new("L", (1400, 360), "white")
    font = ImageFont.load_default(size=110)
    draw = ImageDraw.Draw(image)
    draw.text((40, 30), "SUSTANCIA 160", fill="black", font=font)
    draw.text((40, 190), "Ficticia 160 mg", fill="black", font=font)
    return encode(image.rotate(angle, expand=True), "PNG")


def tesseract_has_spanish() -> bool:
    """True when the real OCR can run here (it can in the backend Docker image)."""
    if shutil.which("tesseract") is None:
        return False
    try:
        return "spa" in pytesseract.get_languages()
    except pytesseract.TesseractError:
        return False
