from sqlalchemy import desc, Select

from desire4memes.extensions import db
from desire4memes.models import User, Meme

def get_user(username: str) -> User | None:
    query: Select[User] = db.select(User).where(User.username == username).limit(1)
    return db.session.scalar(query)

def get_user_memes(username: str, limit: int = 60) -> list[Meme]:
    """A user's memes, newest first."""
    query: Select[tuple[Meme]] = db.select(Meme).where(Meme.user_id == username).order_by(desc(Meme.id)).limit(limit)
    return list(db.session.scalars(query).all())
