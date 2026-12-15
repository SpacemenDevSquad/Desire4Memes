"""
Moderators and server owners.

Owners are the emails in STARTING_MODERATORS (.env / .appenv), checked live against the setting,
and only once the account has verified that email (or MAIL_VERIFICATION is off). Without that
check, anyone could sign up with an owner's email and act as an owner without the inbox.

Moderators are accounts with User.is_moderator set. Owners are given it automatically (when they
verify, at signup if verification is off, and at startup), and owners can add or remove other
moderators on /settings/moderators. Removing an email from STARTING_MODERATORS ends their owner
status but leaves them a moderator. Moderator status stays with an account when its email changes.
"""
from typing import Iterable, Literal

from flask import current_app
from sqlalchemy import select, func, or_

from desire4memes.extensions import db
from desire4memes.models import User

Role = Literal["owner", "moderator"]


def starting_moderators() -> frozenset[str]:
    """The owners' emails from the setting, lower-cased."""
    return current_app.config.get("STARTING_MODERATORS", frozenset())


def _verified(user: User) -> bool:
    return bool(user.email_validated) or not current_app.config.get("MAIL_VERIFICATION", True)


def _is_account(user: object) -> bool:
    """A real account (not None, not Flask-Login's anonymous user)."""
    return isinstance(user, User)


def is_owner(user: object) -> bool:
    return _is_account(user) and user.username.lower() in starting_moderators() and _verified(user)   # type: ignore[union-attr]


def is_moderator(user: object) -> bool:
    """Moderators and owners (owners are always moderators)."""
    return _is_account(user) and (bool(user.is_moderator) or is_owner(user))   # type: ignore[union-attr]


def role_of(user: object) -> Role | None:
    """ "owner", "moderator", or None. Templates use it (registered as a Jinja global) for badges."""
    if is_owner(user):
        return "owner"
    if is_moderator(user):
        return "moderator"
    return None


def roles_for(usernames: Iterable[str]) -> dict[str, Role]:
    """Roles of many users in one query (e.g. every comment author on a page); users without a role are left out."""
    names = set(usernames)
    if not names:
        return {}
    users = db.session.scalars(select(User).where(User.username.in_(names))).all()
    roles: dict[str, Role] = {}
    for user in users:
        role = role_of(user)
        if role is not None:
            roles[user.username] = role
    return roles


def grant_starting_moderator(user: User) -> bool:
    """If this account is an owner, make sure it's marked a moderator. Returns True if it changed."""
    if is_owner(user) and not user.is_moderator:
        user.is_moderator = True
        db.session.commit()
        return True
    return False


def grant_starting_moderators() -> int:
    """At startup: mark every existing owner account a moderator. Returns how many changed."""
    emails = starting_moderators()
    if not emails:
        return 0
    users = db.session.scalars(select(User).where(func.lower(User.username).in_(emails))).all()
    changed = 0
    for user in users:
        if is_owner(user) and not user.is_moderator:
            user.is_moderator = True
            changed += 1
    if changed:
        db.session.commit()
    return changed


def list_moderators() -> list[User]:
    """Every moderator account, owners included, sorted by email."""
    emails = starting_moderators()
    users = db.session.scalars(
        select(User).where(or_(User.is_moderator.is_(True), func.lower(User.username).in_(emails)))
        .order_by(func.lower(User.username))
    ).all()
    return [user for user in users if is_moderator(user)]


def find_account(email: str) -> User | None:
    """An account by email, ignoring case."""
    return db.session.scalars(select(User).where(func.lower(User.username) == email.strip().lower()).limit(1)).first()
