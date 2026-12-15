from datetime import datetime, UTC
from typing import cast

from flask import redirect, request, flash, url_for, Blueprint, jsonify, current_app
from flask_login import login_required, current_user
from sqlalchemy.exc import IntegrityError

from desire4memes.authentication.mailing import verified_required
from desire4memes.models import Meme, Comment, meme_schema, COMMENT_MAX_LENGTH, MEME_TITLE_MAX_LENGTH, MEME_CAPTION_MAX_LENGTH, BIO_MAX_LENGTH, as_utc
from desire4memes.extensions import db
from desire4memes.externalServices.imgflip import get_templates, ImgflipError
from desire4memes.queries import (
    get_recent_memes, get_oldest_memes, get_recent_memes_with_start, get_user, get_user_memes,
    search_memes, SEARCH_MAX_LENGTH,
    set_meme_like, set_comment_like, liked_meme_ids, liked_comment_ids,
    get_meme_comments, add_comment, delete_comment, delete_meme,
    set_follow, is_following, get_follower_count,
)
from desire4memes.routes import is_logged_in
from desire4memes.admin.moderation import Role, role_of, roles_for, is_moderator

api_bp = Blueprint("api", __name__)

@api_bp.post("/api/create")
@login_required
@verified_required
def post_create_meme():
    data = request.get_json()

    try:
        title: str | None = cast(str, data.get("title"))
        if title is None:
            title = "[Title not provided]"

        fabric: dict | None = cast(dict, data.get("fabric"))
        if fabric is None:
                    fabric = { }

        caption: str | None = cast(str, data.get("caption"))
        if caption is None:
                    caption = "[Caption not provided]"

        new_meme: Meme = Meme(user_id = current_user.username, title = title, fabric = fabric, caption = caption)
    
        db.session.add(new_meme)
        db.session.commit()
    
        return redirect(url_for("core.get_home")), 302
            
    except IntegrityError as error:
        print("DataBase Issue")
        print(error)
        flash("Database Issue")
        db.session.rollback()
    
    return "Something went wrong...", 422

def meme_index(memes: list[Meme]) -> dict:
    """A page of memes for the feeds, each marked with whether the current user has liked it."""
    liked: set[int] = set()
    if is_logged_in():
        liked = liked_meme_ids([m.id for m in memes], current_user.username)

    data = meme_schema.dump(memes, many = True)
    for item in data:
        item["liked"] = item["id"] in liked

    return {
        "timestamp": datetime.now(UTC).isoformat(),
        "count": len(memes),
        "data": data
    }

@api_bp.get("/api/newest")
def api_get_recent_memes():
    """
    Newest memes, 10 at a time.
      ?before=<id>  the next page: memes older than the last one shown
      ?q=<text>     only memes whose title, caption or canvas text contains every word
    """
    before: int | None = request.args.get("before", type = int)
    query: str = (request.args.get("q") or "").strip()[:SEARCH_MAX_LENGTH]

    if query:
        memes = search_memes(query, before)
    elif before is not None:
        memes = get_recent_memes_with_start(before)
    else:
        memes = get_recent_memes()
    return jsonify(meme_index(memes))

@api_bp.get("/api/user/<username>/memes")
def api_get_user_memes(username: str):
    if get_user(username) is None:
        return jsonify({ "error": "User not found." }), 404
    # ?before=<id>: the next 10, older than the last one shown
    return jsonify(meme_index(get_user_memes(username, request.args.get("before", type = int))))

@api_bp.get("/api/oldest")
def api_get_oldest_memes():
    return jsonify(meme_index(get_oldest_memes()))


# ---------------------------------------------------------------
# Likes, comments and follows
# PUT adds a like/follow and DELETE removes it, so repeating a request is harmless.
# Responses always carry the new state and count, for the page to display.
# ---------------------------------------------------------------

def comment_to_json(comment: Comment, liked: bool, author_role: Role | None = None) -> dict:
    return {
        "id": comment.id,
        "user_id": comment.user_id,
        "text": comment.text,
        "created_at": as_utc(comment.created_at).isoformat(),
        "like_count": comment.like_count,
        "liked": liked,
        # "owner" / "moderator" / None, for the badge beside the author's name
        "author_role": author_role,
    }

@api_bp.route("/api/meme/<int:meme_id>/like", methods = ["PUT", "DELETE"])
@login_required
@verified_required
def api_like_meme(meme_id: int):
    db.get_or_404(Meme, meme_id)
    liked: bool = request.method == "PUT"
    like_count: int = set_meme_like(meme_id, current_user.username, liked)
    return jsonify({ "liked": liked, "like_count": like_count })

@api_bp.get("/api/meme/<int:meme_id>/comments")
def api_get_comments(meme_id: int):
    db.get_or_404(Meme, meme_id)
    comments = get_meme_comments(meme_id)

    liked: set[int] = set()
    if is_logged_in():
        liked = liked_comment_ids([c.id for c in comments], current_user.username)
    roles = roles_for(c.user_id for c in comments)

    return jsonify({
        "timestamp": datetime.now(UTC).isoformat(),
        "count": len(comments),
        "data": [comment_to_json(c, c.id in liked, roles.get(c.user_id)) for c in comments]
    })

@api_bp.post("/api/meme/<int:meme_id>/comments")
@login_required
@verified_required
def api_post_comment(meme_id: int):
    # Requiring a JSON body means a form on another site can't post comments as the user
    if not request.is_json:
        return jsonify({ "error": "Expected a JSON body." }), 415

    db.get_or_404(Meme, meme_id)

    data = request.get_json(silent = True) or {}
    text = data.get("text")
    if not isinstance(text, str) or not text.strip():
        return jsonify({ "error": "Comment can't be empty." }), 422
    text = text.strip()
    if len(text) > COMMENT_MAX_LENGTH:
        return jsonify({ "error": f"Comment must be at most {COMMENT_MAX_LENGTH} characters." }), 422

    comment: Comment = add_comment(meme_id, current_user.username, text)
    return jsonify(comment_to_json(comment, False, role_of(current_user))), 201

@api_bp.route("/api/comment/<int:comment_id>/like", methods = ["PUT", "DELETE"])
@login_required
@verified_required
def api_like_comment(comment_id: int):
    db.get_or_404(Comment, comment_id)
    liked: bool = request.method == "PUT"
    like_count: int = set_comment_like(comment_id, current_user.username, liked)
    return jsonify({ "liked": liked, "like_count": like_count })

@api_bp.route("/api/user/<username>/follow", methods = ["PUT", "DELETE"])
@login_required
@verified_required
def api_follow_user(username: str):
    if get_user(username) is None:
        return jsonify({ "error": "User not found." }), 404
    if username == current_user.username:
        return jsonify({ "error": "You can't follow yourself." }), 400

    set_follow(current_user.username, username, request.method == "PUT")
    return jsonify({
        "following": is_following(current_user.username, username),
        "follower_count": get_follower_count(username)
    })


# ---------------------------------------------------------------
# Editing: only the author can change their meme (title, caption, and the image from /edit/<id>)
# or their comment's text.
# PATCH with a JSON body (a form on another site can't send one); the response carries the saved values.
# ---------------------------------------------------------------

def json_body() -> dict | None:
    if not request.is_json:
        return None
    data = request.get_json(silent = True)
    return data if isinstance(data, dict) else None

@api_bp.patch("/api/meme/<int:meme_id>")
@login_required
@verified_required
def api_edit_meme(meme_id: int):
    data = json_body()
    if data is None:
        return jsonify({ "error": "Expected a JSON body." }), 415

    meme: Meme = db.get_or_404(Meme, meme_id)
    if meme.user_id != current_user.username:
        return jsonify({ "error": "You can only edit your own memes." }), 403

    title = data.get("title")
    caption = data.get("caption", "")
    fabric = data.get("fabric")             # optional: the edited image, from /edit/<id>
    if not isinstance(title, str) or not title.strip():
        return jsonify({ "error": "Give your meme a title." }), 422
    if fabric is not None and not isinstance(fabric, dict):
        return jsonify({ "error": "The meme image is invalid." }), 422
    if not isinstance(caption, str):
        return jsonify({ "error": "The description must be text." }), 422
    title, caption = title.strip(), caption.strip()
    if len(title) > MEME_TITLE_MAX_LENGTH:
        return jsonify({ "error": f"Title must be at most {MEME_TITLE_MAX_LENGTH} characters." }), 422
    if len(caption) > MEME_CAPTION_MAX_LENGTH:
        return jsonify({ "error": f"Description must be at most {MEME_CAPTION_MAX_LENGTH} characters." }), 422

    meme.title = title
    meme.caption = caption or None
    if fabric is not None:
        meme.fabric = fabric
    db.session.commit()
    return jsonify({ "id": meme.id, "title": meme.title, "caption": meme.caption })

@api_bp.delete("/api/meme/<int:meme_id>")
@login_required
@verified_required
def api_delete_meme(meme_id: int):
    """
    Delete a meme with its likes and comments: your own, or anyone's if you're a moderator.
    Returns where to go next: your profile for your own meme, the home feed for a moderator's delete.
    """
    meme: Meme = db.get_or_404(Meme, meme_id)
    own: bool = meme.user_id == current_user.username
    if not own and not is_moderator(current_user):
        return jsonify({ "error": "You can only delete your own memes." }), 403

    title: str = meme.title
    delete_meme(meme_id)
    if own:
        return jsonify({ "deleted": meme_id, "redirect": url_for("core.get_user_profile", username = current_user.username) })
    flash(f"Post deleted: \u201c{title}\u201d", "success")   # shown on the home feed
    return jsonify({ "deleted": meme_id, "redirect": url_for("core.get_home") })

@api_bp.patch("/api/comment/<int:comment_id>")
@login_required
@verified_required
def api_edit_comment(comment_id: int):
    data = json_body()
    if data is None:
        return jsonify({ "error": "Expected a JSON body." }), 415

    comment: Comment = db.get_or_404(Comment, comment_id)
    if comment.user_id != current_user.username:
        return jsonify({ "error": "You can only edit your own comments." }), 403

    text = data.get("text")
    if not isinstance(text, str) or not text.strip():
        return jsonify({ "error": "Comment can't be empty." }), 422
    text = text.strip()
    if len(text) > COMMENT_MAX_LENGTH:
        return jsonify({ "error": f"Comment must be at most {COMMENT_MAX_LENGTH} characters." }), 422

    comment.text = text
    db.session.commit()
    liked: bool = comment.id in liked_comment_ids([comment.id], current_user.username)
    return jsonify(comment_to_json(comment, liked, role_of(current_user)))

@api_bp.delete("/api/comment/<int:comment_id>")
@login_required
@verified_required
def api_delete_comment(comment_id: int):
    """Delete a comment: your own, or anyone's if you're a moderator. Returns the meme's new comment count."""
    comment: Comment = db.get_or_404(Comment, comment_id)
    if comment.user_id != current_user.username and not is_moderator(current_user):
        return jsonify({ "error": "You can only delete your own comments." }), 403

    meme_id = comment.meme_id
    delete_comment(comment)
    meme: Meme | None = db.session.get(Meme, meme_id)
    return jsonify({ "deleted": comment_id, "comment_count": meme.comment_count if meme else 0 })


# ---------------------------------------------------------------
# Profile: bio and profile picture
# ---------------------------------------------------------------

@api_bp.patch("/api/user/bio")
@login_required
@verified_required
def api_edit_bio():
    """The signed-in user's bio. Empty text clears it."""
    data = json_body()
    if data is None:
        return jsonify({ "error": "Expected a JSON body." }), 415

    bio = data.get("bio", "")
    if not isinstance(bio, str):
        return jsonify({ "error": "The bio must be text." }), 422
    bio = bio.strip()
    if len(bio) > BIO_MAX_LENGTH:
        return jsonify({ "error": f"Bio must be at most {BIO_MAX_LENGTH} characters." }), 422

    current_user.bio = bio or None
    db.session.commit()
    return jsonify({ "bio": current_user.bio })

@api_bp.get("/api/user/<username>/avatar")
def api_get_avatar(username: str):
    """
    A user's profile picture as a Fabric.js canvas ({ "fabric": null } when they have none).
    avatars.ts draws it, cropped to a square from the top. An ETag lets browsers revalidate
    instead of downloading the canvas again on every page.
    """
    user = get_user(username)
    if user is None:
        return jsonify({ "error": "User not found." }), 404

    response = jsonify({ "fabric": user.avatar })
    response.headers["Cache-Control"] = "no-cache"
    response.add_etag()
    return response.make_conditional(request)

@api_bp.route("/api/user/avatar", methods = ["PUT", "DELETE"])
@login_required
@verified_required
def api_set_avatar():
    """PUT { "fabric": {...} } saves the signed-in user's profile picture; DELETE removes it."""
    if request.method == "DELETE":
        current_user.avatar = None
        db.session.commit()
        return jsonify({ "fabric": None })

    data = json_body()
    if data is None:
        return jsonify({ "error": "Expected a JSON body." }), 415

    fabric = data.get("fabric")
    if not isinstance(fabric, dict):
        return jsonify({ "error": "The profile picture is invalid." }), 422

    current_user.avatar = fabric
    db.session.commit()
    return jsonify({ "ok": True })


# ---------------------------------------------------------------
# Meme templates ("Choose Image" on the editor), from Imgflip. Needs IMGFLIP_API.
# ---------------------------------------------------------------

@api_bp.get("/api/templates")
@login_required
@verified_required
def api_get_templates():
    api_key: str | None = current_app.config.get("IMGFLIP_API")
    if not api_key:
        return jsonify({ "error": "Meme templates aren't set up on this server." }), 404

    try:
        templates = get_templates(api_key)
    except ImgflipError:
        current_app.logger.exception("Couldn't load meme templates")
        return jsonify({ "error": "Meme templates couldn't be loaded. Please try again later." }), 502

    return jsonify({ "count": len(templates), "data": templates })
