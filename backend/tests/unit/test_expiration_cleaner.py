import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import generate_refresh_token, hash_password, hash_refresh_token
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.user import UserLoginRequest
from app.services.auth_service import authenticate_user
from app.tasks.expiration_cleaner import purge_stale_refresh_tokens

NOW = datetime(2026, 10, 12, 12, 0, tzinfo=timezone.utc)


async def _user(db: AsyncSession, email: str) -> User:
    user = User(
        email=email,
        full_name="Synthetic Test User",
        hashed_password=hash_password("Synthetic#2026"),
    )
    db.add(user)
    await db.commit()
    return user


def _token(
    user: User, expires_at: datetime, *, revoked: bool = False, label: str = ""
) -> RefreshToken:
    return RefreshToken(
        user_id=user.id,
        token_hash=hash_refresh_token(label or generate_refresh_token()),
        family_id=uuid.uuid4(),
        expires_at=expires_at,
        revoked_at=NOW - timedelta(days=30) if revoked else None,
        revoked_reason="rotated" if revoked else None,
    )


async def _labels(db: AsyncSession) -> set[str]:
    rows = (await db.execute(select(RefreshToken.token_hash))).scalars().all()
    return set(rows)


async def test_only_tokens_expired_beyond_the_retention_are_deleted(
    db_session: AsyncSession,
) -> None:
    user = await _user(db_session, "synthetic.owner@example.com")
    keep = {
        "live": _token(user, NOW + timedelta(days=3), label="live"),
        "revoked-not-expired": _token(user, NOW + timedelta(days=3), revoked=True, label="rnx"),
        "recently-expired": _token(user, NOW - timedelta(days=6), label="recent"),
    }
    drop = {
        "old-expired": _token(user, NOW - timedelta(days=8), label="old"),
        "old-expired-revoked": _token(user, NOW - timedelta(days=40), revoked=True, label="oldr"),
    }
    db_session.add_all([*keep.values(), *drop.values()])
    await db_session.commit()

    deleted = await purge_stale_refresh_tokens(db_session, retention_days=7, now=NOW)
    await db_session.commit()

    assert deleted == 2
    assert await _labels(db_session) == {token.token_hash for token in keep.values()}


async def test_purge_can_be_limited_to_one_account(db_session: AsyncSession) -> None:
    owner = await _user(db_session, "synthetic.owner@example.com")
    other = await _user(db_session, "synthetic.other@example.com")
    db_session.add_all(
        [
            _token(owner, NOW - timedelta(days=30), label="owner-old"),
            _token(other, NOW - timedelta(days=30), label="other-old"),
        ]
    )
    await db_session.commit()

    deleted = await purge_stale_refresh_tokens(
        db_session, user_id=owner.id, retention_days=7, now=NOW
    )
    await db_session.commit()

    assert deleted == 1
    assert await _labels(db_session) == {hash_refresh_token("other-old")}


async def test_login_purges_the_stale_tokens_of_that_account(db_session: AsyncSession) -> None:
    owner = await _user(db_session, "synthetic.owner@example.com")
    other = await _user(db_session, "synthetic.other@example.com")
    long_ago = datetime.now(timezone.utc) - timedelta(days=60)
    db_session.add_all(
        [
            _token(owner, long_ago, revoked=True, label="owner-old"),
            _token(other, long_ago, revoked=True, label="other-old"),
        ]
    )
    await db_session.commit()

    session = await authenticate_user(
        db_session,
        UserLoginRequest(email="synthetic.owner@example.com", password="Synthetic#2026"),
    )

    assert await _labels(db_session) == {
        hash_refresh_token("other-old"),
        hash_refresh_token(session.refresh_token),
    }
