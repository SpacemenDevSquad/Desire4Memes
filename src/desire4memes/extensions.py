import os
from pathlib import Path

from flask_sqlalchemy import SQLAlchemy
from flask_login import LoginManager
from flask import Flask
from sqlalchemy import event
from desire4memes.authentication import Hasher

db = SQLAlchemy()

def InitializeDatabase(database: SQLAlchemy, app: Flask):
    database.init_app(app)
    with app.app_context():
        # SQLite ignores foreign keys (and ON DELETE CASCADE) unless each connection turns them on
        if database.engine.dialect.name == "sqlite":
            @event.listens_for(database.engine, "connect")
            def enable_sqlite_foreign_keys(dbapi_connection, _):
                cursor = dbapi_connection.cursor()
                cursor.execute("PRAGMA foreign_keys = ON")
                cursor.close()

        from desire4memes.models import User, Meme

        database.create_all()

lm = LoginManager()

def InitializeLoginManager(LoginManager: LoginManager, app: Flask):
    LoginManager.init_app(app)
    LoginManager.session_protection = "strong"

    from desire4memes.queries import get_user

    @LoginManager.user_loader
    def load_user(username: str):
        return get_user(username)


package_dir: Path = Path(__file__).parent.resolve()
project_dir: Path = package_dir.parent.parent.resolve()
      
pep_file: Path = project_dir / "pepper.bin"

if not pep_file.exists():
    # Generate a pepper on first run, readable only by the owner.
    fd = os.open(pep_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'wb') as fout:
        fout.write(Hasher.random_pepper())

with open(pep_file, 'rb') as fin:
    pepper_key = fin.read()

hasher = Hasher(pepper_key = pepper_key)