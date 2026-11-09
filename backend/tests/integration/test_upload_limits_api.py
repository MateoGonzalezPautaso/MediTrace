"""The photo upload is checked before its body is read (audit 09/11)."""

import tempfile

import pytest
import starlette.formparsers as formparsers
from httpx import AsyncClient

from tests.image_helpers import png_bytes
from tests.integration.test_medication_scan_api import URL, fake_ocr, register

MB = 1024 * 1024


class SpoolRecorder(tempfile.SpooledTemporaryFile):  # type: ignore[type-arg]
    """Records each file part Starlette keeps, and whether it went to disk."""

    parts: list[dict[str, int | bool]] = []

    def __init__(self, *args, **kwargs) -> None:  # type: ignore[no-untyped-def]
        super().__init__(*args, **kwargs)
        self.info: dict[str, int | bool] = {"bytes": 0, "on_disk": False}
        SpoolRecorder.parts.append(self.info)

    def write(self, data):  # type: ignore[no-untyped-def]
        self.info["bytes"] = int(self.info["bytes"]) + len(data)
        return super().write(data)

    def rollover(self) -> None:
        self.info["on_disk"] = True
        super().rollover()


@pytest.fixture(autouse=True)
def spooled(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, int | bool]]:
    SpoolRecorder.parts = []
    monkeypatch.setattr(formparsers, "SpooledTemporaryFile", SpoolRecorder)
    return SpoolRecorder.parts


def big(size: int) -> dict:
    return {"photo": ("caja.png", b"\0" * size, "image/png")}


async def test_without_a_session_the_upload_is_not_read(
    client: AsyncClient, spooled: list
) -> None:
    for headers in ({}, {"Authorization": "Bearer no-es-un-token"}):
        response = await client.post(URL, headers=headers, files=big(30 * MB))
        assert response.status_code == 401
        assert response.headers["WWW-Authenticate"] == "Bearer"
    assert spooled == []


async def test_a_body_over_the_limit_is_refused_before_reading_it(
    client: AsyncClient, spooled: list
) -> None:
    headers = await register(client)

    response = await client.post(URL, headers=headers, files=big(30 * MB))

    assert response.status_code == 413
    assert response.json() == {"detail": "La foto es muy pesada. Probá con una de hasta 5 MB."}
    assert spooled == []


async def test_many_parts_count_toward_the_same_limit(client: AsyncClient, spooled: list) -> None:
    headers = await register(client)
    files = [("photo", (f"{i}.png", b"\0" * (2 * MB), "image/png")) for i in range(20)]

    response = await client.post(URL, headers=headers, files=files)

    assert response.status_code == 413
    assert sum(int(part["bytes"]) for part in spooled) == 0


async def test_a_body_without_length_stops_at_the_limit(client: AsyncClient) -> None:
    headers = await register(client)
    boundary = "limite-sintetico"

    async def chunks():  # no Content-Length: the body arrives in pieces
        yield (
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"photo\"; "
            'filename="caja.png"\r\nContent-Type: image/png\r\n\r\n'
        ).encode()
        for _ in range(12):
            yield b"\0" * MB
        yield f"\r\n--{boundary}--\r\n".encode()

    response = await client.post(
        URL,
        headers={**headers, "Content-Type": f"multipart/form-data; boundary={boundary}"},
        content=chunks(),
    )

    assert response.status_code == 413


async def test_a_photo_under_the_limit_stays_in_memory(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch, spooled: list
) -> None:
    headers = await register(client)
    fake_ocr(monkeypatch, ["IBUPROFENO 400 mg"])
    photo = {"photo": ("caja.png", png_bytes() + b"\0" * (4 * MB), "image/png")}

    response = await client.post(URL, headers=headers, files=photo)

    assert response.status_code != 413
    assert [part["on_disk"] for part in spooled] == [False]
