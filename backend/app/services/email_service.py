import logging
import secrets
import smtplib
from email.message import EmailMessage

from app.config import get_settings

logger = logging.getLogger(__name__)


def generate_otp() -> str:
    """Generate a cryptographically random 6-digit numeric OTP."""
    return f"{secrets.randbelow(1000000):06d}"


def send_otp_email(to_email: str, otp_code: str, purpose: str) -> bool:
    """Send an OTP verification email via SMTP.

    Returns True if sent via SMTP, or False if SMTP is not configured (dev fallback).
    """
    settings = get_settings()
    action_label = (
        "complete your registration"
        if purpose == "register"
        else "reset your password"
    )
    subject = (
        "CareerIQ AI - Verify Your Email"
        if purpose == "register"
        else "CareerIQ AI - Password Reset Code"
    )

    body_text = (
        f"Hello,\n\n"
        f"Use the following 6-digit verification code to {action_label}:\n\n"
        f"    {otp_code}\n\n"
        f"This code expires in {settings.OTP_EXPIRE_MINUTES} minutes.\n"
        f"If you did not request this, please ignore this email.\n\n"
        f"- CareerIQ AI"
    )

    if settings.RESEND_API_KEY:
        try:
            import httpx

            resp = httpx.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": settings.RESEND_FROM_EMAIL or "onboarding@resend.dev",
                    "to": [to_email],
                    "subject": subject,
                    "text": body_text,
                },
                timeout=15.0,
            )
            resp.raise_for_status()
            logger.info("Sent %s OTP email via Resend to %s", purpose, to_email)
            return True
        except Exception as exc:
            logger.error("Failed to send %s OTP email via Resend to %s: %s", purpose, to_email, exc)
            return False

    if not (settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD):
        logger.info(
            "SMTP not configured; OTP for %s (%s): %s",
            to_email,
            purpose,
            otp_code,
        )
        return False

    from_email = settings.SMTP_FROM_EMAIL or settings.SMTP_USER
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_email
    msg["To"] = to_email
    msg.set_content(body_text)

    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            if settings.SMTP_USE_TLS:
                server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
    except (smtplib.SMTPException, OSError) as exc:
        logger.error("Failed to send %s OTP email to %s: %s", purpose, to_email, exc)
        return False

    logger.info("Sent %s OTP email to %s", purpose, to_email)
    return True
