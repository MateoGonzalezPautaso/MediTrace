"""Delivery channels of the reminders (HU11): browser notifications and email.

Each function sends one message and reports whether it went out; none of them
raises for a delivery problem, so one broken browser or a mail server outage
never stops the reminders of the rest. The blocking clients (``pywebpush`` uses
``requests``, ``smtplib``) run in a worker thread.

Messages carry the name of a medication, which is health data, so the logs only
say which channel failed and why in general terms: never the recipient, the
endpoint or the content.
"""

import asyncio
import json
import logging
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from enum import StrEnum
from html import escape

from pywebpush import WebPushException, webpush

from app.core.config import get_settings
from app.schemas.reminder import is_push_service_url

logger = logging.getLogger(__name__)

# A reminder that waits longer than this at the push service is no longer useful.
PUSH_TTL_SECONDS = 60 * 60
PUSH_TIMEOUT_SECONDS = 10
# The push service says the subscription no longer exists.
GONE_STATUS_CODES = frozenset({404, 410})


@dataclass(frozen=True)
class ReminderMessage:
    """What a reminder says, ready for every channel."""

    title: str
    body: str
    # Path inside the app (``/agenda?...``); the email makes it absolute.
    path: str
    # Notifications with the same tag replace each other in the browser.
    tag: str
    email_subject: str
    # Paragraphs of the email, in order. The link goes after them.
    email_paragraphs: tuple[str, ...]
    email_link_text: str
    email_footer: str


@dataclass(frozen=True)
class PushTarget:
    """A browser subscription, as plain values (see ``PushSubscription``)."""

    id: int
    endpoint: str
    p256dh: str
    auth: str


class PushOutcome(StrEnum):
    DELIVERED = "delivered"
    # The browser unsubscribed or the subscription expired: delete it.
    GONE = "gone"
    FAILED = "failed"


def _send_push_blocking(subscription: PushTarget, message: ReminderMessage) -> PushOutcome:
    settings = get_settings()
    payload = json.dumps(
        {"title": message.title, "body": message.body, "url": message.path, "tag": message.tag},
        ensure_ascii=False,
    )
    try:
        webpush(
            subscription_info={
                "endpoint": subscription.endpoint,
                "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
            },
            data=payload,
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject},
            ttl=PUSH_TTL_SECONDS,
            timeout=PUSH_TIMEOUT_SECONDS,
            headers={"Urgency": "high"},
        )
    except WebPushException as error:
        status = error.response.status_code if error.response is not None else None
        if status in GONE_STATUS_CODES:
            return PushOutcome.GONE
        logger.warning("Push reminder rejected by the push service (status %s).", status)
        return PushOutcome.FAILED
    except Exception as error:  # noqa: BLE001  a broken browser must not stop the rest
        logger.warning("Push reminder could not be sent (%s).", type(error).__name__)
        return PushOutcome.FAILED
    return PushOutcome.DELIVERED


async def send_push(subscription: PushTarget, message: ReminderMessage) -> PushOutcome:
    """Send ``message`` to one browser. Requires the VAPID keys (``push_configured``).

    A subscription that does not point at a known push service (saved before the
    API checked it) is never contacted and is reported gone, so it gets deleted.
    """
    if not is_push_service_url(subscription.endpoint):
        return PushOutcome.GONE
    return await asyncio.to_thread(_send_push_blocking, subscription, message)


def app_link(path: str) -> str:
    return get_settings().frontend_url.rstrip("/") + path


def build_email(recipient: str, message: ReminderMessage) -> EmailMessage:
    """The email of a reminder, in plain text with an HTML alternative."""
    settings = get_settings()
    sender = settings.mail_from or settings.smtp_username
    link = app_link(message.path)

    email = EmailMessage()
    email["Subject"] = message.email_subject
    email["From"] = formataddr(("MediTrace", sender))
    email["To"] = recipient
    email["Message-ID"] = make_msgid(domain=sender.rpartition("@")[2] or None)
    text = "\n\n".join(
        (*message.email_paragraphs, f"{message.email_link_text}: {link}", message.email_footer)
    )
    email.set_content(text)
    paragraphs = "".join(
        f'<p style="margin:0 0 16px">{escape(paragraph)}</p>'
        for paragraph in message.email_paragraphs
    )
    email.add_alternative(
        '<!doctype html><html lang="es"><body style="margin:0;padding:24px;'
        'background:#f8f9f7;color:#16242c;font-family:Arial,Helvetica,sans-serif;'
        'font-size:16px;line-height:1.5">'
        '<div style="max-width:560px;margin:0 auto;background:#ffffff;padding:24px;'
        'border:1px solid #d6dde0;border-radius:12px">'
        f'<h1 style="margin:0 0 16px;font-size:22px;color:#1b3e50">{escape(message.title)}</h1>'
        f"{paragraphs}"
        f'<p style="margin:24px 0"><a href="{escape(link)}" style="display:inline-block;'
        "background:#1b3e50;color:#ffffff;padding:12px 20px;border-radius:8px;"
        f'text-decoration:none;font-weight:bold">{escape(message.email_link_text)}</a></p>'
        f'<p style="margin:0;font-size:14px;color:#4a5a62">{escape(message.email_footer)}</p>'
        "</div></body></html>",
        subtype="html",
    )
    return email


def _send_email_blocking(recipient: str, message: ReminderMessage) -> bool:
    settings = get_settings()
    email = build_email(recipient, message)
    timeout = settings.smtp_timeout_seconds
    try:
        if settings.smtp_security == "ssl":
            client: smtplib.SMTP = smtplib.SMTP_SSL(
                settings.smtp_host, settings.smtp_port, timeout=timeout,
                context=ssl.create_default_context(),
            )
        else:
            client = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=timeout)
        with client:
            if settings.smtp_security == "starttls":
                client.starttls(context=ssl.create_default_context())
            if settings.smtp_username:
                client.login(settings.smtp_username, settings.smtp_password)
            client.send_message(email)
    except (smtplib.SMTPException, OSError) as error:
        logger.warning("Email reminder could not be sent (%s).", type(error).__name__)
        return False
    return True


async def send_email(recipient: str, message: ReminderMessage) -> bool:
    """Send ``message`` by email. Requires SMTP settings (``email_configured``)."""
    return await asyncio.to_thread(_send_email_blocking, recipient, message)
