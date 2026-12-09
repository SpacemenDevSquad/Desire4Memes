from flask import Flask, jsonify, redirect, render_template, request, url_for
from flask_login import current_user
from werkzeug.exceptions import HTTPException, InternalServerError

from desire4memes.routes.auth import is_logged_in

def wants_json() -> bool:
    """API calls get JSON errors (the page scripts read them); everything else gets the error page."""
    return request.path.startswith("/api/")

def register_error_handlers(app: Flask) -> None:
    @app.errorhandler(HTTPException)
    def handle_http_error(error: HTTPException):
        if wants_json():
            return jsonify({ "error": error.description }), error.code
        return render_template(
            "error.html",
            user = current_user if is_logged_in() else None,
            code = error.code,
            name = error.name,
            message = error.description,
        ), error.code

    @app.errorhandler(Exception)
    def handle_unexpected_error(error: Exception):
        app.logger.exception("Unhandled error")
        return handle_http_error(InternalServerError())

def register_unauthorized_handler(login_manager) -> None:
    """Logged-out visitors to a members-only page go to the login page; API calls get a 401."""
    @login_manager.unauthorized_handler
    def unauthorized():
        if wants_json():
            return jsonify({ "error": "You need to sign in first." }), 401
        return redirect(url_for("auth.get_login_form"))
