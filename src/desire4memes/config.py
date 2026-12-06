from pathlib import Path
from dotenv import dotenv_values
import os
import secrets


def _ensure_secret_key(appenv_path: Path) -> str:
    """Return SECRET_KEY from .appenv, generating and saving one if missing."""
    env: dict[str, str | None] = dotenv_values(appenv_path)
    secret_key = env.get("SECRET_KEY")
    if secret_key:
        return secret_key

    secret_key = secrets.token_urlsafe(32)

    # Create the file owner-readable only, and append so other keys are kept.
    fd = os.open(appenv_path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    with os.fdopen(fd, "a", encoding="utf-8") as fout:
        if appenv_path.stat().st_size > 0 and not appenv_path.read_text(encoding="utf-8").endswith("\n"):
            fout.write("\n")
        fout.write(f"SECRET_KEY={secret_key}\n")

    return secret_key


def get_config() -> type:
    package_dir: Path = Path(__file__).parent.resolve()
    project_dir: Path = package_dir.parent.parent.resolve()

    db_file: Path = project_dir / "data.db"

    appenv_path: Path = project_dir / ".appenv"
    secret_key: str = _ensure_secret_key(appenv_path)

    class Config:
        SECRET_KEY: str = secret_key
        SQLALCHEMY_DATABASE_URI: str = f"sqlite:///{db_file}"

    return Config
