from typing import cast

from flask import render_template, flash, redirect, url_for, Blueprint
from sqlalchemy.exc import IntegrityError
from flask_login import login_user, logout_user, login_required, current_user, AnonymousUserMixin

from desire4memes.forms import SignUpForm, LoginForm
from desire4memes.extensions import db, hasher
from desire4memes.models import User
from desire4memes.queries import get_user

auth_bp = Blueprint("auth", __name__)

def is_logged_in() -> bool:
    return current_user.is_authenticated

def flash_form_errors(form) -> None:
    """Flash each validation message on its own; the messages in forms.py are written for users."""
    for errors in form.errors.values():
        for msg in errors:
            flash(msg)

@auth_bp.get("/signup")
def get_signup_form():
    if is_logged_in():
        return redirect(url_for("core.get_home"))

    form = SignUpForm()
    return render_template("signup.html", form = form)

@auth_bp.post("/signup")
def post_signup_form():
    if is_logged_in():
        return redirect(url_for("core.get_home"))

    form = SignUpForm()

    if form.validate():
        try:
            username: str | None = cast(str, form.username.data)
            password: str | None = cast(str, form.password.data)

            assert username is not None and password is not None

            # Check before hashing: Argon2 is deliberately slow, so don't spend it on a signup that will fail
            if get_user(username) is not None:
                flash("An account with this email already exists.")
                return render_template("signup.html", form = form), 422

            new_user: User = User(username = username, password = hasher.hash(password), is_admin = False)

            db.session.add(new_user)
            db.session.commit()

            login_user(new_user)
            return redirect(url_for("core.get_home")), 302
        
        except IntegrityError:
            # Same email registered between the check above and the commit
            db.session.rollback()
            flash("An account with this email already exists.")
            return render_template("signup.html", form = form), 422

    flash_form_errors(form)

    form.password.data = ""
    return render_template("signup.html", form = form), 422

@auth_bp.get("/login")
def get_login_form():
    if is_logged_in():
        return redirect(url_for("core.get_home"))

    form = LoginForm()
    return render_template("login.html", form = form)

@auth_bp.post("/login")
def post_login_form():
    if is_logged_in():
        return redirect(url_for("core.get_home"))

    form = LoginForm()

    if form.validate():
        username: str | None = cast(str, form.username.data)
        password: str | None = cast(str, form.password.data)

        assert username is not None and password is not None

        user: User | None = get_user(username)

        if user is not None:
            is_valid, new_hash = hasher.check_and_update(password, user.password)

            if is_valid:
                if new_hash is not None:
                    user.password = new_hash
                    db.session.commit()

                login_user(user)
                return redirect(url_for("core.get_home")), 302

        flash("Incorrect email or password.")

    flash_form_errors(form)

    return render_template("login.html", form = form), 422

@auth_bp.get("/logout")
@login_required
def get_logout():
    logout_user()
    return redirect(url_for("core.get_home"))