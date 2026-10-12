"""Spanish messages for request validation errors.

FastAPI returns Pydantic's messages in English, which breaks the project rule that
every message the API shows has to be in Spanish. This module keeps the response
*shape* untouched (``{"detail": [{"type", "loc", "msg"}]}``) so nothing on the client
has to change, and only rewrites the human readable text.

It also stops echoing the submitted body back. The default handler includes the
``input`` key of each error, which for a failed registration means the plaintext
password goes out in the response body and lands in any access log that records it.

Every 422 of the API has that same list shape, including the business rules the
services check (consent not granted, schedule times that do not fit the
frequency): they raise :func:`validation_error`, which points ``loc`` at the most
specific field so the client can show the message next to it.

Finally it defines :class:`CodedHTTPException`, for the few errors the client has
to tell apart by a stable ``code`` instead of by the wording of ``detail``.
"""

from collections.abc import Mapping, Sequence
from typing import Any

from fastapi import HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

# Errors that Pydantic raises on its own, keyed by the ``type`` of the error.
_STATIC_MESSAGES: dict[str, str] = {
    "missing": "Este campo es obligatorio.",
    "json_invalid": "El cuerpo de la petición no tiene un formato válido.",
    "string_type": "Este campo debe ser texto.",
    "bool_type": "Este campo debe ser verdadero o falso.",
    "int_type": "Este campo debe ser un número entero.",
    "float_type": "Este campo debe ser un número.",
    "dict_type": "Este campo debe ser un objeto.",
    "list_type": "Este campo debe ser una lista.",
    "int_parsing": "Este campo debe ser un número entero.",
    "float_parsing": "Este campo debe ser un número.",
    "uuid_parsing": "Este campo debe ser un identificador válido.",
    "datetime_parsing": "Este campo debe ser una fecha y hora válidas.",
    "date_parsing": "Este campo debe ser una fecha válida.",
    "date_from_datetime_parsing": "Este campo debe ser una fecha válida.",
    "date_from_datetime_inexact": "Ingresá una fecha sin hora.",
    "date_type": "Este campo debe ser una fecha válida.",
    "time_parsing": "Ingresá un horario válido, por ejemplo 08:00.",
    "time_type": "Ingresá un horario válido, por ejemplo 08:00.",
    "decimal_parsing": "Este campo debe ser un número válido.",
    "decimal_type": "Este campo debe ser un número.",
    "decimal_max_digits": "La cantidad supera la precisión permitida.",
    "decimal_max_places": "La cantidad puede tener hasta 3 decimales.",
    "decimal_whole_digits": "La cantidad puede tener hasta 9 dígitos enteros.",
    "finite_number": "Este campo debe ser un número finito.",
    "extra_forbidden": "Este campo no se acepta en esta petición.",
    "bool_parsing": "Este campo debe ser verdadero o falso.",
}

# Length errors carry the limit in ``ctx``, so the message can name it.
_CHARACTER_LIMITS: dict[str, str] = {
    "string_too_short": "Debe tener al menos {min_length} caracteres.",
    "string_too_long": "Debe tener como máximo {max_length} caracteres.",
}
_ITEM_LIMITS: dict[str, str] = {
    "too_short": "Debe tener al menos {min_length} elementos.",
    "too_long": "Debe tener como máximo {max_length} elementos.",
}
# Numeric bounds (``Field(ge=..., le=...)``) also carry the limit in ``ctx``.
_NUMBER_LIMITS: dict[str, str] = {
    "greater_than": "Debe ser mayor que {gt}.",
    "greater_than_equal": "Debe ser mayor o igual a {ge}.",
    "less_than": "Debe ser menor que {lt}.",
    "less_than_equal": "Debe ser menor o igual a {le}.",
}

# ``EmailStr`` is Pydantic's own type, so its message is built in English and
# cannot be overridden from a validator. Match the prefix instead of translating
# the whole sentence, and keep the validator's own reason out of the response.
_EMAIL_ERROR_PREFIX = "value is not a valid email address"
_EMAIL_ERROR_MESSAGE = "El correo electrónico no tiene un formato válido."

# Pydantic labels every error raised from a validator with an English prefix.
# Our validators already speak Spanish, so only the label has to go.
_VALUE_ERROR_PREFIX = "Value error, "


def _strip_value_error_prefix(message: str) -> str:
    if message.startswith(_VALUE_ERROR_PREFIX):
        return message[len(_VALUE_ERROR_PREFIX) :]
    return message


def _length_message(error: dict[str, Any]) -> str | None:
    error_type = error.get("type", "")
    template = (
        _CHARACTER_LIMITS.get(error_type)
        or _ITEM_LIMITS.get(error_type)
        or _NUMBER_LIMITS.get(error_type)
    )
    if template is None:
        return None
    try:
        return template.format(**error.get("ctx") or {})
    except (KeyError, IndexError):
        return None


def translate_message(error: dict[str, Any]) -> str:
    """Return the Spanish text for a single Pydantic error.

    Errors raised by our own validators keep their original message: those are
    already written in Spanish and carry the wording we want.
    """
    error_type = error.get("type", "")

    if error_type == "value_error":
        message = error.get("msg", "")
        if _EMAIL_ERROR_PREFIX in message:
            return _EMAIL_ERROR_MESSAGE
        return _strip_value_error_prefix(message) or "El valor enviado no es válido."

    length_message = _length_message(error)
    if length_message is not None:
        return length_message

    return _STATIC_MESSAGES.get(error_type, "El valor enviado no es válido.")


class BusinessValidationError(RequestValidationError):
    """A 422 raised by a business rule, answered with the same shape as a schema error.

    Its messages are written in Spanish by the service that raises it, so the
    handler returns them untouched instead of translating them by ``type``.
    """


def validation_error(
    field_path: Sequence[str | int],
    msg: str,
    error_type: str = "value_error",
    *,
    location: str = "body",
) -> BusinessValidationError:
    """Build a 422 for a rule the schemas cannot check on their own.

    The response is ``{"detail": [{"type", "loc", "msg"}]}``, exactly like a
    Pydantic error, with ``loc`` set to ``[location, *field_path]``. Point it at the
    most specific field (``("consent", "granted")``, ``("times",)``) so the client
    can show the message next to that field.

    Usage: ``raise validation_error(("times",), "Indicá 3 horarios por día.")``.
    """
    return BusinessValidationError(
        [{"type": error_type, "loc": (location, *field_path), "msg": msg}]
    )


async def validation_exception_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    """Answer a request validation failure with Spanish messages.

    Only ``type``, ``loc`` and ``msg`` are returned. ``input`` and ``ctx`` are
    dropped on purpose: ``input`` can contain the submitted password and ``ctx``
    the raw reason from a third party validator.
    """
    already_spanish = isinstance(exc, BusinessValidationError)
    detail = [
        {
            "type": error.get("type", "value_error"),
            "loc": list(error.get("loc", ())),
            "msg": error.get("msg", "") if already_spanish else translate_message(error),
        }
        for error in exc.errors()
    ]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content=jsonable_encoder({"detail": detail}),
    )


class CodedHTTPException(HTTPException):
    """An HTTP error whose body carries a machine readable ``code`` next to ``detail``.

    The body is ``{"detail": "<texto en español>", "code": "<stable_code>"}``.
    ``detail`` stays a plain string, so a client that only reads ``detail`` keeps
    working, while the frontend can branch on ``code`` without matching wording.
    """

    def __init__(
        self,
        status_code: int,
        detail: str,
        code: str,
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(status_code=status_code, detail=detail, headers=dict(headers or {}))
        self.code = code


async def coded_http_exception_handler(
    request: Request,
    exc: CodedHTTPException,
) -> JSONResponse:
    """Render a :class:`CodedHTTPException` as ``{"detail", "code"}``."""
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code},
        headers=exc.headers,
    )
