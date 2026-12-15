from flask import render_template, Blueprint, abort, current_app, send_from_directory
from flask_login import login_required, current_user

from desire4memes.authentication.mailing import verified_required
from desire4memes.routes import is_logged_in
from desire4memes.extensions import db
from desire4memes.models import Meme, meme_schema, COMMENT_MAX_LENGTH, MEME_TITLE_MAX_LENGTH, MEME_CAPTION_MAX_LENGTH, BIO_MAX_LENGTH
from desire4memes.forms import ChangeEmailForm
from desire4memes.admin.moderation import role_of, is_moderator
from desire4memes.queries import get_user, has_liked_meme, is_following, get_follower_count, SEARCH_MAX_LENGTH

core_bp = Blueprint("core", __name__)

@core_bp.get("/favicon.ico")
def get_favicon():
    """
    Browsers ask for /favicon.ico on their own wherever a response has no <link rel="icon">
    (API JSON, an image opened in its own tab). Pages get it from base.html; this covers the rest.
    """
    return send_from_directory(current_app.static_folder or "static", "images/favicon.png",
                               mimetype = "image/png", max_age = 60 * 60 * 24)

@core_bp.get("/")
def get_index():
    # Front page for everyone: welcome card over rows of recent memes (front_page.ts loads them)
    return render_template("front.html", user = (None if not is_logged_in() else current_user))

@core_bp.get("/home")
@core_bp.get("/home/latest")
def get_home():
    return render_template("home.html", user = (None if not is_logged_in() else current_user), order = "newest",
                           search_max_length = SEARCH_MAX_LENGTH)

@core_bp.get("/home/oldest")
def get_home_oldest():
    return render_template("home.html", user = (None if not is_logged_in() else current_user), order = "oldest",
                           search_max_length = SEARCH_MAX_LENGTH)

@core_bp.get("/meme/<int:meme_id>")
def get_meme(meme_id: int):
    meme: Meme = db.get_or_404(Meme, meme_id)
    return render_template(
        "meme.html",
        user = (None if not is_logged_in() else current_user),
        meme = meme,
        meme_json = meme_schema.dump(meme),
        liked = is_logged_in() and has_liked_meme(meme.id, current_user.username),
        author_follower_count = get_follower_count(meme.user_id),
        author_role = role_of(get_user(meme.user_id)),
        comment_max_length = COMMENT_MAX_LENGTH,
        # The author sees an Edit button under the meme
        is_owner = is_logged_in() and current_user.username == meme.user_id,
        # Moderators can delete anyone's meme and comments (a Delete button where the author's Edit is)
        moderator = is_logged_in() and is_moderator(current_user),
    )

@core_bp.get("/user/<username>")
def get_user_profile(username: str):
    profile = get_user(username)
    if profile is None:
        abort(404)
    return render_template(
        "profile.html",
        user = (None if not is_logged_in() else current_user),
        profile = profile,
        follower_count = get_follower_count(profile.username),
        following = is_logged_in() and is_following(current_user.username, profile.username),
        bio_max_length = BIO_MAX_LENGTH,
    )

@core_bp.get("/settings")
@login_required
def get_settings():
    return render_template("settings.html", user = current_user, email_form = ChangeEmailForm(),
                           verification_on = bool(current_app.config.get("MAIL_VERIFICATION", True)))

@core_bp.get("/create")
@login_required
@verified_required
def get_create_meme():
    return render_template("create_meme.html", user = current_user,
                           title_max_length = MEME_TITLE_MAX_LENGTH, caption_max_length = MEME_CAPTION_MAX_LENGTH,
                           templates_enabled = bool(current_app.config.get("IMGFLIP_API")))

@core_bp.get("/profile/picture")
@login_required
@verified_required
def get_edit_profile_picture():
    """
    The meme editor, used to make the signed-in user's profile picture. Saved as a Fabric.js
    canvas (User.avatar) and shown cropped to a square from the top; the editor marks that square.
    """
    return render_template(
        "create_meme.html",
        user = current_user,
        picture_mode = True,
        # Their current picture, loaded onto the canvas to keep editing it
        edit_meme_json = { "fabric": current_user.avatar } if current_user.avatar else None,
        templates_enabled = bool(current_app.config.get("IMGFLIP_API")),
    )

@core_bp.get("/edit/<int:meme_id>")
@login_required
@verified_required
def get_edit_meme(meme_id: int):
    """The editor again, with the meme loaded and its title / description filled in. Author only."""
    meme: Meme = db.get_or_404(Meme, meme_id)
    if meme.user_id != current_user.username:
        abort(403, description = "You can only edit your own memes.")

    return render_template(
        "create_meme.html",
        user = current_user,
        edit_meme = meme,
        edit_meme_json = { "id": meme.id, "fabric": meme.fabric },
        title_max_length = MEME_TITLE_MAX_LENGTH,
        caption_max_length = MEME_CAPTION_MAX_LENGTH,
        templates_enabled = bool(current_app.config.get("IMGFLIP_API")),
    )