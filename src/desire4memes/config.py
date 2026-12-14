from pathlib import Path
from dotenv import dotenv_values
import os
import secrets


def get_data_dir() -> Path:
    """
    Folder holding data.db, pepper.bin and .appenv.
    DESIRE4MEMES_DATA_DIR overrides it (the Docker image sets /data, a volume); otherwise the project root.
    """
    configured: str | None = os.environ.get("DESIRE4MEMES_DATA_DIR")
    if configured:
        data_dir = Path(configured).resolve()
    else:
        package_dir: Path = Path(__file__).parent.resolve()
        data_dir = package_dir.parent.parent.resolve()

    data_dir.mkdir(parents = True, exist_ok = True)
    return data_dir


def _env_flag(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in ("1", "true", "yes", "on")


def _ensure_secret_key(appenv_path: Path) -> str:
    """
    Return SECRET_KEY: from the environment if set, else from .appenv,
    else generate one and save it in .appenv so it survives restarts.
    """
    from_environment: str | None = os.environ.get("SECRET_KEY")
    if from_environment:
        return from_environment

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

def _ensure_mail_credentials(appenv_path: Path) -> tuple[str, str]:
    """
    Return (MAIL_USERNAME, MAIL_PASSWORD): each from the environment if set, else from .appenv.
    Raises LookupError if either is missing, which stops the application from booting.
    """
    env: dict[str, str | None] = dotenv_values(appenv_path)

    email: str | None = os.environ.get("MAIL_USERNAME") or env.get("MAIL_USERNAME")
    app_password: str | None = os.environ.get("MAIL_PASSWORD") or env.get("MAIL_PASSWORD")

    if not email or not app_password:
        raise LookupError(f"MAIL_USERNAME and MAIL_PASSWORD must be set in the environment or in {appenv_path}")

    return email, app_password


def get_config() -> type:
    data_dir: Path = get_data_dir()

    db_file: Path = data_dir / "data.db"

    appenv_path: Path = data_dir / ".appenv"
    secret_key: str = _ensure_secret_key(appenv_path)

    # Set when the site is served over HTTPS, so browsers only send the login cookies over HTTPS
    cookies_secure: bool = _env_flag("SESSION_COOKIE_SECURE")

    mail_username, mail_password = _ensure_mail_credentials(appenv_path)

    class Config:
        SECRET_KEY: str = secret_key
        SQLALCHEMY_DATABASE_URI: str = f"sqlite:///{db_file}"
        SESSION_COOKIE_SECURE: bool = cookies_secure
        REMEMBER_COOKIE_SECURE: bool = cookies_secure

        MAIL_SERVER: str = "stmp.gmail.com"
        MAIL_PORT: int = 587
        MAIL_USE_TLS: bool = True
        MAIL_USE_SSL: bool = False
        MAIL_USERNAME: str = mail_username
        MAIL_PASSWORD: str = mail_password
        MAIL_DEFAULT_SENDER: tuple[str, str] = ("Desire4Memes", mail_username)

    return Config
