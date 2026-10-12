from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)

settings = get_settings()


def test_hash_password_returns_different_hash_each_time() -> None:
    first = hash_password("Synthetic#2026")
    second = hash_password("Synthetic#2026")

    assert first != second
    assert first != "Synthetic#2026"
    assert verify_password("Synthetic#2026", first)
    assert verify_password("Synthetic#2026", second)


def test_verify_password_rejects_wrong_password() -> None:
    password_hash = hash_password("Synthetic#2026")

    assert not verify_password("WrongPassword#1", password_hash)


def test_verify_password_handles_malformed_hash() -> None:
    assert not verify_password("Synthetic#2026", "not-a-bcrypt-hash")


def test_verify_password_is_case_sensitive() -> None:
    password_hash = hash_password("Synthetic#2026")

    assert not verify_password("synthetic#2026", password_hash)


def test_create_and_decode_access_token_roundtrip() -> None:
    token = create_access_token(subject="3f1b0c2e-0000-4000-8000-000000000001")

    payload = decode_access_token(token)

    assert payload["sub"] == "3f1b0c2e-0000-4000-8000-000000000001"
    assert "exp" in payload


def test_create_access_token_includes_extra_claims() -> None:
    token = create_access_token(subject="abc", extra_claims={"email": "synthetic@example.com"})

    payload = decode_access_token(token)

    assert payload["email"] == "synthetic@example.com"


def test_decode_access_token_rejects_expired_token() -> None:
    expired = datetime.now(timezone.utc) - timedelta(minutes=1)
    token = jwt.encode(
        {"sub": "abc", "exp": expired},
        settings.secret_key,
        algorithm=settings.jwt_algorithm,
    )

    with pytest.raises(jwt.ExpiredSignatureError):
        decode_access_token(token)


def test_decode_access_token_rejects_invalid_signature() -> None:
    token = jwt.encode(
        {"sub": "abc", "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        "another-fake-secret-key-that-is-long-enough-000000",
        algorithm=settings.jwt_algorithm,
    )

    with pytest.raises(jwt.InvalidSignatureError):
        decode_access_token(token)


def test_issued_tokens_carry_iat_sub_and_exp() -> None:
    payload = decode_access_token(create_access_token(subject="abc"))

    assert {"sub", "iat", "exp"} <= payload.keys()
    assert payload["exp"] - payload["iat"] == settings.access_token_expire_minutes * 60


def _signed(claims: dict) -> str:
    return jwt.encode(claims, settings.secret_key, algorithm=settings.jwt_algorithm)


def test_decode_access_token_rejects_a_token_without_exp() -> None:
    """A correctly signed token without exp would never expire."""
    with pytest.raises(jwt.MissingRequiredClaimError) as error:
        decode_access_token(_signed({"sub": "abc"}))

    assert error.value.claim == "exp"


def test_decode_access_token_rejects_a_token_without_sub() -> None:
    token = _signed({"exp": datetime.now(timezone.utc) + timedelta(minutes=5)})

    with pytest.raises(jwt.MissingRequiredClaimError) as error:
        decode_access_token(token)

    assert error.value.claim == "sub"
