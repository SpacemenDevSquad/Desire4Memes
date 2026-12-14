"""
Meme templates from Imgflip (https://imgflip.com/api), for "Choose Image" on the editor.

The list is fetched on the server so the IMGFLIP_API key never reaches the browser, and kept
for an hour (per worker process) so opening the dialog doesn't call Imgflip every time.
Imgflip's get_memes returns its 100 most popular templates (most captioned in the last 30 days).
"""
import time
from typing import TypedDict

import requests

GET_MEMES_URL = "https://api.imgflip.com/get_memes"
IMAGE_URL_PREFIX = "https://i.imgflip.com/"   # only template images from here are passed on
CACHE_SECONDS = 60 * 60
REQUEST_TIMEOUT = 10                           # seconds

class Template(TypedDict):
    id: str
    name: str
    url: str
    width: int
    height: int

class ImgflipError(Exception):
    """Imgflip couldn't be reached or sent something unexpected."""

_cache: dict[str, object] = { "fetched_at": 0.0, "templates": [] }

def _parse(body: object) -> list[Template]:
    if not isinstance(body, dict) or body.get("success") is not True:
        message = body.get("error_message") if isinstance(body, dict) else None
        raise ImgflipError(f"Imgflip refused the request: {message or 'unknown error'}")

    memes = body.get("data", {}).get("memes") if isinstance(body.get("data"), dict) else None
    if not isinstance(memes, list):
        raise ImgflipError("Imgflip's response had no template list")

    templates: list[Template] = []
    for meme in memes:
        # Skip anything malformed, or an image not hosted by Imgflip
        if not isinstance(meme, dict):
            continue
        url, name = meme.get("url"), meme.get("name")
        width, height = meme.get("width"), meme.get("height")
        if not (isinstance(url, str) and url.startswith(IMAGE_URL_PREFIX) and isinstance(name, str)
                and isinstance(width, int) and isinstance(height, int)):
            continue
        templates.append({ "id": str(meme.get("id", "")), "name": name, "url": url, "width": width, "height": height })
    return templates

def get_templates(api_key: str) -> list[Template]:
    """Imgflip's popular templates, from the cache when it's under an hour old. Raises ImgflipError."""
    fetched_at = float(_cache["fetched_at"])                # type: ignore[arg-type]
    if _cache["templates"] and time.time() - fetched_at < CACHE_SECONDS:
        return _cache["templates"]                          # type: ignore[return-value]

    try:
        response = requests.get(
            GET_MEMES_URL,
            headers = { "Authorization": f"Bearer {api_key}", "User-Agent": "Desire4Memes" },
            timeout = REQUEST_TIMEOUT,
        )
        response.raise_for_status()
        templates = _parse(response.json())
    except (requests.RequestException, ValueError) as error:   # ValueError: the body wasn't JSON
        raise ImgflipError(f"Couldn't get templates from Imgflip: {error}") from error

    _cache["templates"] = templates
    _cache["fetched_at"] = time.time()
    return templates
