from urllib.parse import urlsplit

from fastapi import Request # type: ignore

from app.core.config import TRUSTED_ORIGINS

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def is_cross_site_write(request: Request) -> bool:
    """True if another website is trying to change data through this browser.

    Browsers attach cookies on their own, so a write must come from the app's
    own pages. Browsers always send Origin on cross-site writes, and a page
    can't fake it. Tools like curl send none, and hold no one else's cookie.
    """
    if request.method in SAFE_METHODS:
        return False

    origin = request.headers.get("origin")
    if origin is None or origin in TRUSTED_ORIGINS:
        return False

    # The frontend passes API calls on and puts the address the browser used
    # in X-Forwarded-Host.
    host = request.headers.get("x-forwarded-host") or request.headers.get("host")
    return urlsplit(origin).netloc.lower() != (host or "").lower()
