from sqlalchemy import Select, Table, select, insert, delete, update, desc, func
from sqlalchemy.exc import IntegrityError

from desire4memes.extensions import db
from desire4memes.models import User, Meme, Comment, follows, meme_likes, comment_likes

def set_user_email_validation(username: str, validation: bool):
    db.session.execute(update(User).where(User.username == username).values(email_validated = validation))

def get_user(username: str) -> User | None:
    query: Select[User] = db.select(User).where(User.username == username).limit(1)
    return db.session.scalar(query)

def get_user_memes(username: str, before: int | None = None, limit: int = 10) -> list[Meme]:
    """A user's memes, newest first, 10 at a time (before = the last id already shown)."""
    query: Select[tuple[Meme]] = db.select(Meme).where(Meme.user_id == username)
    if before is not None:
        query = query.where(Meme.id < before)
    query = query.order_by(desc(Meme.id)).limit(limit)
    return list(db.session.scalars(query).all())


# ---------------------------------------------------------------
# Changing a user's email
# The email is the primary key (users.username), and memes, comments, likes and
# follows point at it with foreign keys that don't cascade updates. So the account
# moves in one transaction: a copy of the user row under the new email, every
# reference repointed, then the old row deleted. Any failure rolls it all back.
# ---------------------------------------------------------------

def email_taken_by_other(email: str, username: str) -> bool:
    """Another account already uses this email (ignoring upper/lower case)."""
    query = select(User.username).where(func.lower(User.username) == email.lower(), User.username != username).limit(1)
    return db.session.scalar(query) is not None

def change_user_email(old: str, new: str) -> User | None:
    """
    Move the account from email `old` to `new`, marked not verified. Returns the user under
    the new email, or None if the new email was taken in the meantime (nothing changes then).
    """
    user: User | None = get_user(old)
    if user is None:
        return None

    try:
        db.session.execute(insert(User).values(
            username = new, password = user.password, is_moderator = user.is_moderator, email_validated = False,
            bio = user.bio, avatar = user.avatar))

        db.session.execute(update(Meme).where(Meme.user_id == old).values(user_id = new))
        db.session.execute(update(Comment).where(Comment.user_id == old).values(user_id = new))
        db.session.execute(update(meme_likes).where(meme_likes.c.user_id == old).values(user_id = new))
        db.session.execute(update(comment_likes).where(comment_likes.c.user_id == old).values(user_id = new))
        db.session.execute(update(follows).where(follows.c.follower_id == old).values(follower_id = new))
        db.session.execute(update(follows).where(follows.c.followed_id == old).values(followed_id = new))

        db.session.execute(delete(User).where(User.username == old))
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return None

    # The session still holds the old row's object; load the moved account fresh
    db.session.expire_all()
    return get_user(new)
