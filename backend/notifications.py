"""
notifications.py
Dispatches off-site email alerts via SMTP when a machine enters CRITICAL stage,
so the registered user receives alerts even when not actively using the website.
"""
import os
import logging
import smtplib
from email.message import EmailMessage

logger = logging.getLogger("vigilant_ai.notifications")


def send_critical_email_alert(
    recipient_email: str,
    recipient_name: str,
    machine_name: str,
    machine_id: str,
    health_score: float,
    window_summary: str,
    recommendation_headline: str,
) -> bool:
    """
    Sends a CRITICAL alert email if SMTP_HOST is configured.
    Returns True if sent, False if skipped (unconfigured) or failed safely.
    """
    smtp_host = os.getenv("SMTP_HOST", "").strip()
    if not smtp_host or not recipient_email:
        logger.info(
            "CRITICAL alert generated for %s (%s); SMTP_HOST not set, email dispatch skipped.",
            machine_name,
            machine_id,
        )
        return False

    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_pass = os.getenv("SMTP_PASSWORD", "").strip()
    smtp_from = os.getenv("SMTP_FROM", smtp_user or "alerts@vigilant-ai.local").strip()
    use_tls = os.getenv("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes")

    msg = EmailMessage()
    msg["Subject"] = f"[CRITICAL ALERT] {machine_name} ({machine_id}) requires attention"
    msg["From"] = smtp_from
    msg["To"] = recipient_email
    msg.set_content(
        f"Hello {recipient_name or 'Operator'},\n\n"
        f"A monitored machine has entered the CRITICAL stage in VIGILANT AI Engine:\n\n"
        f"  Machine:          {machine_name} ({machine_id})\n"
        f"  Estimated Health: {round(health_score, 1)}%\n"
        f"  Window Estimate:  {window_summary}\n"
        f"  Recommended:      {recommendation_headline}\n\n"
        f"Note: All predictions and windows are estimates based on sensor data.\n"
    )

    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=5) as server:
            if use_tls:
                server.starttls()
            if smtp_user and smtp_pass:
                server.login(smtp_user, smtp_pass)
            server.send_message(msg)
        logger.info("Sent CRITICAL email alert for %s to %s", machine_id, recipient_email)
        return True
    except Exception as exc:
        logger.warning("Could not send CRITICAL email alert to %s: %s", recipient_email, exc)
        return False
