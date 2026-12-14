from sqlalchemy import Select, Table, select, insert, delete, update, desc, func
from sqlalchemy.exc import IntegrityError

from desire4memes.extensions import db
from desire4memes.models import User, Meme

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
