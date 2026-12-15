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

def _setting(name: str, appenv_path: Path) -> str | None:
    """A setting from the environment if set (and not empty), else from .appenv."""
    return os.environ.get(name) or dotenv_values(appenv_path).get(name)


def _mail_verification_enabled(appenv_path: Path) -> bool:
    """
    MAIL_VERIFICATION from the environment or .appenv. On unless set to false / 0 / no / off,
    so a missing setting never silently turns verification off.
    """
    value: str | None = _setting("MAIL_VERIFICATION", appenv_path)
    if value is None or value.strip() == "":
        return True
    value = value.strip().lower()
    if value in ("1", "true", "yes", "on"):
        return True
    if value in ("0", "false", "no", "off"):
        return False
    raise ValueError(f"MAIL_VERIFICATION must be true or false, not {value!r}")


def _ensure_mail_credentials(appenv_path: Path, required: bool) -> tuple[str | None, str | None]:
    """
    Return (MAIL_USERNAME, MAIL_PASSWORD): each from the environment if set, else from .appenv.
    When required (MAIL_VERIFICATION is on), raises LookupError if either is missing,
    which stops the application from booting.
    """
    email: str | None = _setting("MAIL_USERNAME", appenv_path)
    app_password: str | None = _setting("MAIL_PASSWORD", appenv_path)

    if required and (not email or not app_password):
        raise LookupError(f"MAIL_USERNAME and MAIL_PASSWORD must be set in the environment or in {appenv_path} "
                          "(or set MAIL_VERIFICATION=false to run without email verification)")

    return email, app_password


def _starting_moderators(appenv_path: Path) -> frozenset[str]:
    """
    STARTING_MODERATORS from the environment or .appenv: the server owners' emails, separated by
    commas (spaces and semicolons work too). Compared without case. Empty: no owners.
    """
    value: str = _setting("STARTING_MODERATORS", appenv_path) or ""
    return frozenset(email.strip().lower() for email in value.replace(";", ",").replace(" ", ",").split(",") if email.strip())


def _env_int(name: str, default: int) -> int:
    value: str = os.environ.get(name, "").strip()
    return int(value) if value.isdigit() else default


def get_config() -> type:
    data_dir: Path = get_data_dir()

    db_file: Path = data_dir / "data.db"

    appenv_path: Path = data_dir / ".appenv"
    secret_key: str = _ensure_secret_key(appenv_path)

    # Set when the site is served over HTTPS, so browsers only send the login cookies over HTTPS
    cookies_secure: bool = _env_flag("SESSION_COOKIE_SECURE")

    # Email verification can be switched off (MAIL_VERIFICATION=false), e.g. on a network that blocks SMTP
    mail_verification: bool = _mail_verification_enabled(appenv_path)
    mail_username, mail_password = _ensure_mail_credentials(appenv_path, required = mail_verification)

    # Number of reverse proxies in front of the app (0 = none, the site is reached directly)
    proxy_count: int = _env_int("PROXY_COUNT", 0)

    # Optional Imgflip API key: enables "Choose Image" (meme templates) on the editor
    imgflip_api: str | None = (_setting("IMGFLIP_API", appenv_path) or "").strip() or None

    # Server owners: these emails become moderators once verified, and only they can add more
    starting_moderators: frozenset[str] = _starting_moderators(appenv_path)

    class Config:
        SECRET_KEY: str = secret_key
        SQLALCHEMY_DATABASE_URI: str = f"sqlite:///{db_file}"
        SESSION_COOKIE_SECURE: bool = cookies_secure
        REMEMBER_COOKIE_SECURE: bool = cookies_secure

        MAIL_VERIFICATION: bool = mail_verification
        MAIL_SERVER: str = "smtp.gmail.com"
        # Port 587 + STARTTLS. Some networks block or hold this port; MAIL_TIMEOUT stops that hanging a page.
        MAIL_PORT: int = 587
        MAIL_USE_TLS: bool = True
        MAIL_USE_SSL: bool = False
        MAIL_TIMEOUT: int = 15             # seconds; our own setting, applied in mailing.py
        MAIL_USERNAME: str | None = mail_username
        MAIL_PASSWORD: str | None = mail_password
        MAIL_DEFAULT_SENDER: tuple[str, str | None] = ("Desire4Memes", mail_username)

        PROXY_COUNT: int = proxy_count
        IMGFLIP_API: str | None = imgflip_api
        STARTING_MODERATORS: frozenset[str] = starting_moderators

    return Config
