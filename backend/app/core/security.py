import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Any

import bcrypt
import jwt

from app.core.config import get_settings

settings = get_settings()

# bcrypt only hashes the first 72 bytes of a password. The schemas reject longer
# passwords, so the truncation below is only a safety net.
BCRYPT_MAX_BYTES = 72
# 32 bytes of entropy, URL-safe encoded, gives a 43 character opaque token.
_REFRESH_TOKEN_BYTES = 32


def _encode_password(password: str) -> bytes:
    return password.encode("utf-8")[:BCRYPT_MAX_BYTES]


def hash_password(password: str) -> str:
    """Return a bcrypt hash for the given plain password."""
    hashed = bcrypt.hashpw(_encode_password(password), bcrypt.gensalt())
    return hashed.decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Check a plain password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(_encode_password(plain_password), password_hash.encode("utf-8"))
    except (ValueError, TypeError):
        return False


def create_access_token(subject: str, extra_claims: dict[str, Any] | None = None) -> str:
    """Create a signed JWT access token for the given user identifier.

    Access tokens are stateless: nothing on the server tracks them, so logging out
    only revokes the refresh token. An access token issued before the logout keeps
    working until its ``exp``, at most ``ACCESS_TOKEN_EXPIRE_MINUTES`` later. That is
    why that lifetime is kept short.
    """
    issued_at = datetime.now(timezone.utc)
    expires_at = issued_at + timedelta(minutes=settings.access_token_expire_minutes)
    payload: dict[str, Any] = {"sub": subject, "iat": issued_at, "exp": expires_at}
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


# A token without an expiry would never die, and one without a subject does not
# identify anybody, so both claims are mandatory instead of merely checked if present.
_REQUIRED_CLAIMS = ["exp", "sub"]


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token.

    Raises:
        jwt.PyJWTError: when the signature, the expiry or a required claim fails.
    """
    return jwt.decode(
        token,
        settings.secret_key,
        algorithms=[settings.jwt_algorithm],
        options={"require": _REQUIRED_CLAIMS},
    )


def generate_refresh_token() -> str:
    """Return a random opaque refresh token.

    It carries no claims on purpose: it is only meaningful to this server and is
    looked up by hash, so a leaked token cannot be inspected.
    """
    return secrets.token_urlsafe(_REFRESH_TOKEN_BYTES)


def hash_refresh_token(token: str) -> str:
    """Return the SHA-256 hex digest used to store a refresh token at rest."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@lru_cache(maxsize=1)
def decoy_password_hash() -> str:
    """Return a valid bcrypt hash of an unguessable value.

    Logging in with an unknown email still runs a bcrypt comparison against this
    hash so that response time does not reveal whether an account exists.
    """
    return hash_password(secrets.token_urlsafe(_REFRESH_TOKEN_BYTES))
