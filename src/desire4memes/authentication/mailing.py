from functools import wraps

from flask import current_app, render_template, url_for, request, redirect
from flask_login import current_user
from flask_mail import Message
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
import smtplib

from desire4memes.extensions import db, mail
from desire4memes.models import User

VERIFY_SALT = "email-verify"
VERIFY_MAX_AGE = 86400

def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt = VERIFY_SALT)

def make_verification_token(user: User) -> str:
    return _serializer().dumps(user.username)

def read_verification_token(token: str) -> str | None:
    """The email in the token, or None if it's forged or expired."""
    try:
        return _serializer().loads(token, max_age = VERIFY_MAX_AGE)
    except (SignatureExpired, BadSignature):
        return None

def send_verification_email(user: User) -> bool:
    link = url_for("auth.get_verify_email", token = make_verification_token(user), _external = True)
    message = Message(
        subject = "Verify your Desire4Memes email",
        recipients = [user.username],          # the username is the email address
        body = render_template("email/verify.txt", link = link),
        html = render_template("email/verify.html", link = link),
    )
    try:
        mail.send(message)
        return True
    except (smtplib.SMTPException, OSError):
        current_app.logger.exception("Couldn't send verification email to %s", user.username)
        return False

def verified_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        if not current_user.email_validated:
            if request.path.startswith("/api/"):
                return {"error": "Verify your email first."}, 403
            return redirect(url_for("auth.get_verify_pending"))
        return view(*args, **kwargs)
    return wrapper