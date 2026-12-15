def register_routes(app):
    from .auth import auth_bp
    app.register_blueprint(auth_bp)
    from .core import core_bp
    app.register_blueprint(core_bp)
    from .api import api_bp
    app.register_blueprint(api_bp)
    from .info import info_bp
    app.register_blueprint(info_bp)
    from .moderation import mod_bp
    app.register_blueprint(mod_bp)

    from .errors import register_error_handlers, register_unauthorized_handler
    register_error_handlers(app)
    from desire4memes.extensions import lm
    register_unauthorized_handler(lm)

from desire4memes.routes.auth import is_logged_in