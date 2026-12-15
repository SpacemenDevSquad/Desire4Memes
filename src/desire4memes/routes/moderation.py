from functools import wraps
from typing import cast

from flask import Blueprint, abort, flash, redirect, render_template, url_for, current_app
from flask_login import current_user, login_required

from desire4memes.extensions import db
from desire4memes.forms import AddModeratorForm, RemoveModeratorForm
from desire4memes.models import User
from desire4memes.admin.moderation import is_owner, is_moderator, list_moderators, find_account, starting_moderators

mod_bp = Blueprint("moderation", __name__)


def owner_required(view):
    """Server owners only (STARTING_MODERATORS, verified). Use below @login_required."""
    @wraps(view)
    def wrapper(*args, **kwargs):
        if not is_owner(current_user):
            abort(403, description = "Only server owners can manage moderators.")
        return view(*args, **kwargs)
    return wrapper


def owner_accounts_pending() -> list[tuple[str, str]]:
    """Owner emails from the setting that aren't owners yet, with why: no account, or not verified."""
    pending: list[tuple[str, str]] = []
    for email in sorted(starting_moderators()):
        account = find_account(email)
        if account is None:
            pending.append((email, "No account yet"))
        elif not is_owner(account):
            pending.append((email, "Email not verified yet"))
    return pending


@mod_bp.get("/settings/moderators")
@login_required
@owner_required
def get_moderators():
    return render_template(
        "moderators.html",
        user = current_user,
        moderators = list_moderators(),
        pending_owners = owner_accounts_pending(),
        add_form = AddModeratorForm(),
        remove_form = RemoveModeratorForm(),
    )


@mod_bp.post("/settings/moderators")
@login_required
@owner_required
def post_add_moderator():
    page = redirect(url_for("moderation.get_moderators"))
    form = AddModeratorForm()
    if not form.validate():
        for errors in form.errors.values():
            for message in errors:
                flash(message)
        return page

    email = cast(str, form.email.data).strip()
    account: User | None = find_account(email)
    if account is None:
        flash(f"There's no account with the email {email}. They need to sign up first.")
        return page
    if current_app.config.get("MAIL_VERIFICATION", True) and not account.email_validated:
        flash(f"{account.username} hasn't verified their email yet. Moderators must be verified.")
        return page
    if is_moderator(account):
        flash(f"{account.username} is already a moderator.")
        return page

    account.is_moderator = True
    db.session.commit()
    flash(f"{account.username} is now a moderator.", "success")
    return page


@mod_bp.post("/settings/moderators/<username>/remove")
@login_required
@owner_required
def post_remove_moderator(username: str):
    page = redirect(url_for("moderation.get_moderators"))
    if not RemoveModeratorForm().validate():
        flash("That didn't go through. Please try again.")
        return page

    account: User | None = find_account(username)
    if account is None or not is_moderator(account):
        flash("That account isn't a moderator.")
        return page
    if is_owner(account):
        # Owners come from STARTING_MODERATORS; they stop being owners only when removed from the setting
        flash(f"{account.username} is a server owner. Owners can only be changed in the server's settings (STARTING_MODERATORS).")
        return page

    account.is_moderator = False
    db.session.commit()
    flash(f"{account.username} is no longer a moderator.", "success")
    return page
