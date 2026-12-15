from sqlalchemy import Select, Table, select, insert, delete, update, desc, func
from sqlalchemy.exc import IntegrityError

from desire4memes.extensions import db
from desire4memes.models import Meme, Comment, follows, meme_likes, comment_likes

# ---------------------------------------------------------------
# Likes (memes and comments share the same logic)
# ---------------------------------------------------------------

def _set_like(table: Table, target_column: str, model: type[Meme] | type[Comment], target_id: int, username: str, liked: bool) -> int:
    """
    Add or remove username's like on a meme/comment, keep its like_count in step, and return the new count.
    Idempotent: liking twice or unliking something not liked leaves everything unchanged.
    """
    if liked:
        try:
            db.session.execute(insert(table).values({"user_id": username, target_column: target_id}))
            changed = True
        except IntegrityError:
            # Already liked (primary key clash)
            db.session.rollback()
            changed = False
        delta = 1
    else:
        result = db.session.execute(delete(table).where(table.c.user_id == username, table.c[target_column] == target_id))
        changed = result.rowcount > 0
        delta = -1

    if changed:
        # Done in SQL (like_count = like_count + 1) so two simultaneous likes can't overwrite each other
        db.session.execute(update(model).where(model.id == target_id).values(like_count = model.like_count + delta))
    db.session.commit()

    return db.session.scalar(select(model.like_count).where(model.id == target_id)) or 0

def set_meme_like(meme_id: int, username: str, liked: bool) -> int:
    return _set_like(meme_likes, "meme_id", Meme, meme_id, username, liked)

def set_comment_like(comment_id: int, username: str, liked: bool) -> int:
    return _set_like(comment_likes, "comment_id", Comment, comment_id, username, liked)

def has_liked_meme(meme_id: int, username: str) -> bool:
    query = select(meme_likes).where(meme_likes.c.user_id == username, meme_likes.c.meme_id == meme_id)
    return db.session.execute(query).first() is not None

def liked_meme_ids(meme_ids: list[int], username: str) -> set[int]:
    """Which of these memes username has liked."""
    if not meme_ids:
        return set()
    query = select(meme_likes.c.meme_id).where(meme_likes.c.user_id == username, meme_likes.c.meme_id.in_(meme_ids))
    return set(db.session.scalars(query).all())

def liked_comment_ids(comment_ids: list[int], username: str) -> set[int]:
    """Which of these comments username has liked."""
    if not comment_ids:
        return set()
    query = select(comment_likes.c.comment_id).where(comment_likes.c.user_id == username, comment_likes.c.comment_id.in_(comment_ids))
    return set(db.session.scalars(query).all())

# ---------------------------------------------------------------
# Comments
# ---------------------------------------------------------------

def get_meme_comments(meme_id: int) -> list[Comment]:
    """Comments on a meme, newest first."""
    query: Select[tuple[Comment]] = select(Comment).where(Comment.meme_id == meme_id).order_by(desc(Comment.created_at), desc(Comment.id))
    return list(db.session.scalars(query).all())

def add_comment(meme_id: int, username: str, text: str) -> Comment:
    comment = Comment(meme_id = meme_id, user_id = username, text = text)
    db.session.add(comment)
    # Same transaction as the insert, done in SQL so simultaneous comments can't overwrite the count
    db.session.execute(update(Meme).where(Meme.id == meme_id).values(comment_count = Meme.comment_count + 1))
    db.session.commit()
    return comment

def delete_meme(meme_id: int) -> None:
    """
    Delete a meme. Done in SQL so the database's ON DELETE CASCADE removes its likes,
    its comments, and those comments' likes in the same statement.
    """
    db.session.execute(delete(Meme).where(Meme.id == meme_id))
    db.session.commit()
    db.session.expire_all()   # objects loaded before the delete are stale now

def delete_comment(comment: Comment) -> None:
    """Delete a comment; its likes go with it (ON DELETE CASCADE), and the meme's count drops."""
    meme_id = comment.meme_id
    db.session.delete(comment)
    # Same transaction, done in SQL like add_comment; never below zero
    db.session.execute(update(Meme).where(Meme.id == meme_id, Meme.comment_count > 0)
                       .values(comment_count = Meme.comment_count - 1))
    db.session.commit()

# ---------------------------------------------------------------
# Follows
# ---------------------------------------------------------------

def set_follow(follower: str, followed: str, following: bool) -> None:
    """Make follower follow / unfollow followed. Idempotent."""
    if following:
        try:
            db.session.execute(insert(follows).values(follower_id = follower, followed_id = followed))
            db.session.commit()
        except IntegrityError:
            db.session.rollback()  # already following
    else:
        db.session.execute(delete(follows).where(follows.c.follower_id == follower, follows.c.followed_id == followed))
        db.session.commit()

def is_following(follower: str, followed: str) -> bool:
    query = select(follows).where(follows.c.follower_id == follower, follows.c.followed_id == followed)
    return db.session.execute(query).first() is not None

def get_follower_count(username: str) -> int:
    return db.session.scalar(select(func.count()).select_from(follows).where(follows.c.followed_id == username)) or 0
