from fastapi import Response

from app.core.config import get_settings

settings = get_settings()


def set_refresh_cookie(response: Response, token: str) -> None:
    """Store the refresh token in an httpOnly cookie.

    The frontend never reads it, so an XSS cannot exfiltrate the long lived
    credential. The path is narrowed to the auth routes because it is the only
    place it is needed.
    """
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=token,
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
        path=settings.refresh_cookie_path,
    )


def clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.refresh_cookie_name,
        path=settings.refresh_cookie_path,
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite=settings.refresh_cookie_samesite,
    )
