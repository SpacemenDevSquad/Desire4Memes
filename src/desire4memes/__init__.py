from __future__ import annotations
from typing import Any

def create_app(config: Any = None):
    from flask import Flask
    app = Flask(__name__)

    # Config options
    if config is None:
        from desire4memes.config import get_config
        config = get_config()
    
    app.config.from_object(config)

    # Behind a reverse proxy (PROXY_COUNT > 0), trust its X-Forwarded-* headers so request.host,
    # https:// and the client address are the real ones; url_for(_external = True) then builds
    # correct links in emails. Left off by default: without a proxy, anyone could set these
    # headers and make verification emails link to their own site.
    proxy_count: int = app.config.get("PROXY_COUNT", 0)
    if proxy_count > 0:
        from werkzeug.middleware.proxy_fix import ProxyFix
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for = proxy_count, x_proto = proxy_count,
                                x_host = proxy_count, x_port = proxy_count, x_prefix = proxy_count)

    # Setup db
    from desire4memes.extensions import db, InitializeDatabase
    InitializeDatabase(db, app)

    # Moderators: server owners (STARTING_MODERATORS) whose accounts already qualify are marked
    # moderators; templates get role_of() / is_owner() for badges and the owner-only settings.
    from desire4memes.admin.moderation import grant_starting_moderators, role_of, is_owner
    with app.app_context():
        grant_starting_moderators()
        db.engine.dispose()   # as in InitializeDatabase: no connections carried into forked workers
    app.jinja_env.globals.update(role_of = role_of, is_owner = is_owner)

    # Setup login
    from desire4memes.extensions import lm, InitializeLoginManager
    InitializeLoginManager(lm, app)

    # Setup mail
    from desire4memes.extensions import mail
    mail.init_app(app)
    
    # Register Routes
    from desire4memes.routes import register_routes
    register_routes(app)

    return app