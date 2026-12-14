from sqlalchemy import asc, desc, exists, func, literal, or_, select, Select

from desire4memes.extensions import db
from desire4memes.models import Meme

def get_recent_memes() -> list[Meme]:
    query: Select[tuple[Meme]] = db.select(Meme).order_by(desc(Meme.id)).limit(10)
    return db.session.scalars(query).all()

def get_recent_memes_with_start(starting_id: int) -> list[Meme]:
    query: Select[tuple[Meme]] = db.select(Meme).where(Meme.id < starting_id).order_by(desc(Meme.id)).limit(10)
    return db.session.scalars(query).all()

def get_oldest_memes() -> list[Meme]:
    query: Select[tuple[Meme]] = db.select(Meme).order_by(asc(Meme.id)).limit(10)
    return db.session.scalars(query).all()

def get_oldest_memes_with_start(starting_id: int) -> list[Meme]:
    query: Select[tuple[Meme]] = db.select(Meme).where(Meme.id > starting_id).order_by(desc(Meme.id)).limit(10)
    return db.session.scalars(query).all()


# ---------------------------------------------------------------
# Search: newest first, 10 at a time (before = the last id already shown)
# ---------------------------------------------------------------

SEARCH_MAX_LENGTH: int = 100
SEARCH_MAX_TERMS: int = 10

def _like_pattern(term: str) -> str:
    """Matches term anywhere; % and _ in the term are literal, not wildcards."""
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"

def _canvas_text_contains(pattern: str):
    """
    True when a text box on the meme's Fabric canvas contains the pattern. json_tree walks
    every object (groups included); only string values under a "text" key are checked, so
    the image data and other properties never match. (SQLite's JSON functions.)
    """
    tree = func.json_tree(Meme.fabric).table_valued("key", "value", "type").alias("canvas_text")
    return exists(
        select(literal(1)).select_from(tree).where(
            tree.c.key == "text",
            tree.c.type == "text",
            tree.c.value.like(pattern, escape = "\\"),
        )
    )

def search_memes(query: str, before: int | None = None, limit: int = 10) -> list[Meme]:
    """
    Memes whose title, caption or canvas text contains every word of the query
    (case-insensitive for English letters), newest first.
    """
    terms = query[:SEARCH_MAX_LENGTH].split()[:SEARCH_MAX_TERMS]
    statement: Select[tuple[Meme]] = db.select(Meme)
    for term in terms:
        pattern = _like_pattern(term)
        statement = statement.where(or_(
            Meme.title.like(pattern, escape = "\\"),
            Meme.caption.like(pattern, escape = "\\"),
            _canvas_text_contains(pattern),
        ))
    if before is not None:
        statement = statement.where(Meme.id < before)
    return db.session.scalars(statement.order_by(desc(Meme.id)).limit(limit)).all()
