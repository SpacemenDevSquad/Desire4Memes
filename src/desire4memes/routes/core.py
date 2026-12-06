from flask import render_template, redirect, url_for, Blueprint, abort
from flask_login import login_required, current_user

from desire4memes.routes import is_logged_in
from desire4memes.extensions import db
from desire4memes.models import Meme, meme_schema
from desire4memes.queries import get_user

core_bp = Blueprint("core", __name__)

@core_bp.get("/")
def get_index():
    return redirect(url_for("core.get_home"))

@core_bp.get("/home")
@core_bp.get("/home/latest")
def get_home():
    return render_template("home.html", user = (None if not is_logged_in() else current_user), order = "newest")

@core_bp.get("/home/oldest")
def get_home_oldest():
    return render_template("home.html", user = (None if not is_logged_in() else current_user), order = "oldest")

@core_bp.get("/meme/<int:meme_id>")
def get_meme(meme_id: int):
    meme: Meme = db.get_or_404(Meme, meme_id)
    return render_template("meme.html", user = (None if not is_logged_in() else current_user), meme = meme, meme_json = meme_schema.dump(meme))

@core_bp.get("/user/<username>")
def get_user_profile(username: str):
    profile = get_user(username)
    if profile is None:
        abort(404)
    return render_template("profile.html", user = (None if not is_logged_in() else current_user), profile = profile)

@core_bp.get("/create")
@login_required
def get_create_meme():
    return render_template("create_meme.html", user = (None if not is_logged_in() else current_user))

@core_bp.get("/account")
@login_required
def get_account():
    return render_template("account.html", user = (None if not is_logged_in() else current_user))

# Temporary: preview of the shared frontend components
@core_bp.get("/styleguide")
def get_styleguide():
    return render_template("styleguide.html", user = (None if not is_logged_in() else current_user))

@core_bp.get("/settings")
@login_required
def get_settings():
    return render_template("settings.html", user = (None if not is_logged_in() else current_user))