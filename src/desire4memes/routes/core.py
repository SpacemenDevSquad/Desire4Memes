from typing import cast, Any, Dict
import json

from flask import render_template, redirect, flash, url_for, Blueprint
from flask_login import login_required, current_user

from desire4memes.queries import get_recent_memes, get_oldest_memes
from desire4memes.routes import is_logged_in

core_bp = Blueprint("core", __name__)

@core_bp.get("/")
def get_index():
    return redirect(url_for("core.get_home"))

@core_bp.get("/home")
def get_home():
    return render_template("home.html", user = (None if not is_logged_in() else current_user), memes = get_recent_memes())

@core_bp.get("/home/oldest")
def get_home_oldest():
    return render_template("home.html", user = (None if not is_logged_in() else current_user), memes = get_oldest_memes())

@core_bp.get("/create")
@login_required
def get_create_meme():
    return render_template("create_meme.html", user = (None if not is_logged_in() else current_user))

@core_bp.get("/account")
@login_required
def get_account():
    return render_template("account.html", user = (None if not is_logged_in() else current_user))

@core_bp.get("/settings")
@login_required
def get_settings():
    return render_template("settings.html", user = (None if not is_logged_in() else current_user))