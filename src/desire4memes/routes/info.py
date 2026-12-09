from flask import Blueprint, render_template
from flask_login import current_user

from desire4memes.routes.auth import is_logged_in

# Information pages linked from the footer: contact, legal text and the sitemap
info_bp = Blueprint("info", __name__)

def current_user_or_none():
    return current_user if is_logged_in() else None

@info_bp.get("/contact")
def get_contact():
    return render_template("contact.html", user = current_user_or_none())

@info_bp.get("/terms")
def get_terms():
    return render_template("legal.html", user = current_user_or_none(), title = "Terms of Service", body = "legal/terms_body.html")

@info_bp.get("/privacy")
def get_privacy():
    return render_template("legal.html", user = current_user_or_none(), title = "Privacy Policy", body = "legal/privacy_body.html")

@info_bp.get("/sitemap")
def get_sitemap():
    return render_template("sitemap.html", user = current_user_or_none())
