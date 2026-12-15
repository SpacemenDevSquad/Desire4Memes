from datetime import datetime, UTC
from typing import Dict

from flask_login import UserMixin
from sqlalchemy import String, Integer, LargeBinary, JSON, Boolean, DateTime, Table, Column, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from marshmallow_sqlalchemy import SQLAlchemyAutoSchema
import marshmallow.fields as marshmallow_fields

from desire4memes.extensions import db

def as_utc(moment: datetime) -> datetime:
    """SQLite drops the time zone; times are always stored in UTC, so label them as such."""
    return moment if moment.tzinfo is not None else moment.replace(tzinfo = UTC)

# ---------------------------------------------------------------
# Association tables: one row per (user, thing) pair.
# The composite primary key means a user can like / follow something only once.
# ---------------------------------------------------------------

# follower_id follows followed_id
follows = Table(
    "follows", db.metadata,
    Column("follower_id", String(64), ForeignKey("users.username", ondelete = "CASCADE"), primary_key = True),
    Column("followed_id", String(64), ForeignKey("users.username", ondelete = "CASCADE"), primary_key = True),
)

meme_likes = Table(
    "meme_likes", db.metadata,
    Column("user_id", String(64), ForeignKey("users.username", ondelete = "CASCADE"), primary_key = True),
    Column("meme_id", Integer, ForeignKey("posts.id", ondelete = "CASCADE"), primary_key = True),
)

comment_likes = Table(
    "comment_likes", db.metadata,
    Column("user_id", String(64), ForeignKey("users.username", ondelete = "CASCADE"), primary_key = True),
    Column("comment_id", Integer, ForeignKey("comments.id", ondelete = "CASCADE"), primary_key = True),
)


class Meme(db.Model):
    __tablename__ = "posts"
    id: Mapped[int] = mapped_column(Integer, primary_key = True)
    user_id: Mapped[str] = mapped_column(String(64), db.ForeignKey("users.username"), nullable = False)
    title: Mapped[str] = mapped_column(String(64), nullable = False)
    fabric: Mapped[Dict] = mapped_column(JSON, nullable = True)
    caption: Mapped[str] = mapped_column(String(128), nullable = True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone = True), default = lambda: datetime.now(UTC), nullable = False)
    # Kept in step with meme_likes / comments by the endpoints that change them, so feeds don't count rows
    like_count: Mapped[int] = mapped_column(Integer, default = 0, server_default = "0", nullable = False)
    comment_count: Mapped[int] = mapped_column(Integer, default = 0, server_default = "0", nullable = False)

    comments: Mapped[list["Comment"]] = relationship(back_populates = "meme", lazy = "dynamic", cascade = "all, delete-orphan")

class Comment(db.Model):
    __tablename__ = "comments"
    id: Mapped[int] = mapped_column(Integer, primary_key = True)
    meme_id: Mapped[int] = mapped_column(Integer, ForeignKey("posts.id", ondelete = "CASCADE"), nullable = False, index = True)
    user_id: Mapped[str] = mapped_column(String(64), ForeignKey("users.username", ondelete = "CASCADE"), nullable = False)
    text: Mapped[str] = mapped_column(String(500), nullable = False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone = True), default = lambda: datetime.now(UTC), nullable = False)
    # Kept in step with comment_likes by the like/unlike endpoints
    like_count: Mapped[int] = mapped_column(Integer, default = 0, server_default = "0", nullable = False)

    meme: Mapped[Meme] = relationship(back_populates = "comments")

COMMENT_MAX_LENGTH: int = 500
# Match the String() sizes of Meme.title and Meme.caption (checked by the edit endpoint)
MEME_TITLE_MAX_LENGTH: int = 64
MEME_CAPTION_MAX_LENGTH: int = 128
# Profile bio (User.bio)
BIO_MAX_LENGTH: int = 256


class User(UserMixin, db.Model):
    __tablename__ = "users"
    username: Mapped[str] = mapped_column(String(64), primary_key = True)
    password: Mapped[bytes] = mapped_column(LargeBinary, nullable = False)
    # Moderator (see admin/moderation.py). The column is still called is_admin in the database,
    # so existing databases keep working without a wipe.
    is_moderator: Mapped[bool] = mapped_column("is_admin", Boolean, default = False, nullable = False)
    email_validated: Mapped[bool] = mapped_column(Boolean, default = False, nullable = False)
    # Profile: a short bio, and the profile picture as a Fabric.js canvas (like Meme.fabric),
    # shown cropped to a square from the top. Both empty until the user sets them.
    bio: Mapped[str | None] = mapped_column(String(BIO_MAX_LENGTH), nullable = True)
    avatar: Mapped[Dict | None] = mapped_column(JSON, nullable = True)
    memes: Mapped[list[Meme]] = relationship(lazy = "dynamic")

    # Users this user follows, and users following this user (queries; use .count(), .all(), etc.)
    following: Mapped[list["User"]] = relationship(
        secondary = follows,
        primaryjoin = lambda: User.username == follows.c.follower_id,
        secondaryjoin = lambda: User.username == follows.c.followed_id,
        back_populates = "followers",
        lazy = "dynamic",
    )
    followers: Mapped[list["User"]] = relationship(
        secondary = follows,
        primaryjoin = lambda: User.username == follows.c.followed_id,
        secondaryjoin = lambda: User.username == follows.c.follower_id,
        back_populates = "following",
        lazy = "dynamic",
    )

    def get_id(self):
        return self.username


# Defined after every model: building it configures the mappers, so all related classes must exist by now
class MemeSchema(SQLAlchemyAutoSchema):
    class Meta:
        model = Meme
        load_instance = True
        include_relationships = False
        sqla_session = db.session

    user_id = marshmallow_fields.String()
    created_at = marshmallow_fields.Method("dump_created_at")

    def dump_created_at(self, meme: Meme) -> str:
        return as_utc(meme.created_at).isoformat()

meme_schema = MemeSchema()
