import time
from typing import cast

from flask import render_template, flash, redirect, url_for, Blueprint, request, session
from sqlalchemy.exc import IntegrityError
from flask_login import login_user, logout_user, login_required, current_user, AnonymousUserMixin

from desire4memes.forms import SignUpForm, LoginForm, ResendVerificationForm, ConfirmEmailForm, ChangeEmailForm, ChangePasswordForm
from desire4memes.authentication.mailing import send_verification_email, read_verification_token, needs_verification
from desire4memes.extensions import db, hasher
from desire4memes.models import User
from desire4memes.queries import get_user, email_taken_by_other, change_user_email
from desire4memes.admin.moderation import grant_starting_moderator

auth_bp = Blueprint("auth", __name__)

# Seconds a user must wait between verification emails (stops the button flooding an inbox)
RESEND_COOLDOWN = 60
RESEND_SESSION_KEY = "verify_email_sent_at"

def is_logged_in() -> bool:
    return current_user.is_authenticated

def flash_form_errors(form) -> None:
    """Flash each validation message on its own; the messages in forms.py are written for users."""
    for errors in form.errors.values():
        for msg in errors:
            flash(msg)

@auth_bp.get("/signup")
def get_signup_form():
    if is_logged_in():
        return redirect(url_for("core.get_home"))

    form = SignUpForm()
    return render_template("signup.html", form = form)

@auth_bp.post("/signup")
def post_signup_form():
    if is_logged_in():
        return redirect(url_for("core.get_home"))

    form = SignUpForm()

    if form.validate():
        try:
            username: str | None = cast(str, form.username.data)
            password: str | None = cast(str, form.password.data)

            assert username is not None and password is not None

            # Check before hashing: Argon2 is deliberately slow, so don't spend it on a signup that will fail
            if get_user(username) is not None:
                flash("An account with this email already exists.")
                return render_template("signup.html", form = form), 422

            new_user: User = User(username = username, password = hasher.hash(password), is_moderator = False)

            db.session.add(new_user)
            db.session.commit()

            login_user(new_user)

            if not needs_verification(new_user):
                grant_starting_moderator(new_user)   # verification off: a server owner is a moderator right away
                return redirect(url_for("core.get_home")), 302

            # Send the link and show "Check your email"; if sending fails they can use Resend there
            if send_verification_email(new_user):
                session[RESEND_SESSION_KEY] = time.time()
            else:
                flash("We couldn't send your verification email. Use Resend email to try again.")
            return redirect(url_for("auth.get_verify_pending")), 302
        
        except IntegrityError:
            # Same email registered between the check above and the commit
            db.session.rollback()
            flash("An account with this email already exists.")
            return render_template("signup.html", form = form), 422

    flash_form_errors(form)

    form.password.data = ""
    return render_template("signup.html", form = form), 422

@auth_bp.get("/login")
def get_login_form():
    if is_logged_in():
        return redirect(url_for("core.get_home"))

    form = LoginForm()
    return render_template("login.html", form = form)

@auth_bp.post("/login")
def post_login_form():
    if is_logged_in():
        return redirect(url_for("core.get_home"))

    form = LoginForm()

    if form.validate():
        username: str | None = cast(str, form.username.data)
        password: str | None = cast(str, form.password.data)

        assert username is not None and password is not None

        user: User | None = get_user(username)

        if user is not None:
            is_valid, new_hash = hasher.check_and_update(password, user.password)

            if is_valid:
                if new_hash is not None:
                    user.password = new_hash
                    db.session.commit()

                login_user(user)
                return redirect(url_for("core.get_home")), 302

        flash("Incorrect email or password.")

    flash_form_errors(form)

    return render_template("login.html", form = form), 422

@auth_bp.get("/logout")
@login_required
def get_logout():
    logout_user()
    return redirect(url_for("core.get_home"))


# ---------------------------------------------------------------
# Email verification
# ---------------------------------------------------------------

def signed_in_user() -> User | None:
    return cast(User, current_user) if current_user.is_authenticated else None

@auth_bp.get("/verify")
@login_required
def get_verify_pending():
    """ "Check your email": where verified_required and the banner send unverified users """
    user: User = cast(User, current_user)
    if not needs_verification(user):
        return redirect(url_for("core.get_home"))

    return render_template("verify_email.html", user = user, form = ResendVerificationForm(),
                           sent = request.args.get("sent") == "1")

@auth_bp.post("/verify/resend")
@login_required
def post_resend_verification():
    user: User = cast(User, current_user)
    if not needs_verification(user):
        return redirect(url_for("core.get_home"))

    form = ResendVerificationForm()
    if not form.validate():
        flash("Your session expired. Please try again.")
        return redirect(url_for("auth.get_verify_pending"))

    last_sent: float = session.get(RESEND_SESSION_KEY, 0)
    wait = int(RESEND_COOLDOWN - (time.time() - last_sent))
    if wait > 0:
        flash(f"Please wait {wait} seconds before asking for another email.")
        return redirect(url_for("auth.get_verify_pending"))

    if not send_verification_email(user):
        flash("We couldn't send your verification email. Please try again later.")
        return redirect(url_for("auth.get_verify_pending"))

    session[RESEND_SESSION_KEY] = time.time()
    return redirect(url_for("auth.get_verify_pending", sent = 1))

@auth_bp.get("/verify/<token>")
def get_verify_email(token: str):
    """
    The link in the verification email. Opening it changes nothing: it shows a "Verify my email"
    button that posts back here. Mail servers (e.g. Outlook / Microsoft 365 Safe Links) open every
    link in an incoming email to scan it, so verifying on GET would verify accounts before the
    person has even seen the email. Scanners fetch pages; they don't submit forms.
    """
    username: str | None = read_verification_token(token)
    user: User | None = get_user(username) if username is not None else None

    if user is None:
        # Forged, expired, or the account was deleted since
        form = ResendVerificationForm() if is_logged_in() else None
        return render_template("verify_email.html", user = signed_in_user(), form = form, invalid = True), 400

    if user.email_validated:
        return render_template("verify_email.html", user = signed_in_user(), verified = True)

    return render_template("verify_email.html", user = signed_in_user(), confirm = True,
                           confirm_form = ConfirmEmailForm(), token = token, email = user.username)

@auth_bp.post("/verify/<token>")
def post_verify_email(token: str):
    """
    The "Verify my email" button. Works signed out (people often open the email on another
    device), but never signs anyone in: the link only proves they can read that inbox.
    """
    username: str | None = read_verification_token(token)
    user: User | None = get_user(username) if username is not None else None

    if user is None:
        form = ResendVerificationForm() if is_logged_in() else None
        return render_template("verify_email.html", user = signed_in_user(), form = form, invalid = True), 400

    confirm_form = ConfirmEmailForm()
    if not confirm_form.validate_on_submit():
        # CSRF token missing or stale (e.g. the page sat open past the session): show the button again
        flash("That didn't go through. Please press the button again.")
        return render_template("verify_email.html", user = signed_in_user(), confirm = True,
                               confirm_form = ConfirmEmailForm(), token = token, email = user.username), 400

    if not user.email_validated:
        user.email_validated = True
        db.session.commit()
    grant_starting_moderator(user)   # a server owner (STARTING_MODERATORS) becomes a moderator once verified

    return render_template("verify_email.html", user = signed_in_user(), verified = True)


# ---------------------------------------------------------------
# Account settings: changing the email
# ---------------------------------------------------------------

@auth_bp.post("/settings/email")
@login_required
def post_change_email():
    """
    Move the account to a new email: refused if another account already uses it.
    The new email starts unverified, and a verification link is sent to it.
    """
    user: User = cast(User, current_user)
    settings_page = redirect(url_for("core.get_settings"))

    form = ChangeEmailForm()
    if not form.validate():
        flash_form_errors(form)
        return settings_page

    new_email: str = cast(str, form.email.data).strip()
    if new_email == user.username:
        flash("That's already your email.")
        return settings_page
    if email_taken_by_other(new_email, user.username):
        flash("That email is already used by another account.")
        return settings_page

    moved: User | None = change_user_email(user.username, new_email)
    if moved is None:
        # Taken between the check above and the change
        flash("That email is already used by another account.")
        return settings_page

    # The session still names the old email; sign in again as the moved account
    login_user(moved)
    session.pop(RESEND_SESSION_KEY, None)

    if not needs_verification(moved):
        grant_starting_moderator(moved)   # verification off: moving to an owner email makes them a moderator now
        flash("Your email has been changed.", "success")
    elif send_verification_email(moved):
        session[RESEND_SESSION_KEY] = time.time()
        flash(f"Your email has been changed. We sent a verification link to {new_email}.", "success")
    else:
        flash("Your email has been changed, but we couldn't send the verification email. "
              "Use Resend email on the verification page.")
    return settings_page


# ---------------------------------------------------------------
# Account settings: changing the password (its own page, styled like login)
# ---------------------------------------------------------------

@auth_bp.get("/settings/password")
@login_required
def get_change_password():
    return render_template("change_password.html", user = current_user, form = ChangePasswordForm())

@auth_bp.post("/settings/password")
@login_required
def post_change_password():
    """
    Needs the current password. The user stays signed in here afterwards. (Other devices
    stay signed in too: sessions live in browser cookies, with nothing in the database to revoke.)
    """
    user: User = cast(User, current_user)
    form = ChangePasswordForm()

    def show_form():
        # Never send passwords back into the page
        form.current_password.data = form.new_password.data = form.confirm_password.data = ""
        return render_template("change_password.html", user = user, form = form), 422

    if not form.validate():
        flash_form_errors(form)
        return show_form()

    current_password: str = cast(str, form.current_password.data)
    new_password: str = cast(str, form.new_password.data)

    is_valid, _ = hasher.check_and_update(current_password, user.password)
    if not is_valid:
        flash("Your current password is incorrect.")
        return show_form()
    if new_password == current_password:
        flash("Your new password must be different from your current one.")
        return show_form()

    user.password = hasher.hash(new_password)
    db.session.commit()

    flash("Your password has been changed.", "success")
    return redirect(url_for("core.get_settings"))
