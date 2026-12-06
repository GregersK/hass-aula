"""
Media proxy for the Aula panel.

Aula's pictures and attachments are fetched with the Aula session, which the
browser does not have. The websocket API registers every URL it hands out and
replaces it with a short key; this view serves a key, and only a registered
key, through the account's client. The browser reaches it through a signed
path, so an ``<img>`` needs no auth header.
"""

from __future__ import annotations

import hashlib
import mimetypes
from collections import OrderedDict
from dataclasses import dataclass, field
from http import HTTPStatus
from typing import TYPE_CHECKING, cast
from urllib.parse import urlsplit

from aiohttp import web
from aula import DownloadTooLargeError, HttpRequestError
from homeassistant.components.http import HomeAssistantView
from homeassistant.components.http.auth import async_sign_path
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.util.hass_dict import HassKey

from .const import (
    DOMAIN,
    LOGGER,
    MAX_MEDIA_BYTES,
    MEDIA_CACHE_BYTES,
    MEDIA_CACHE_ITEM_BYTES,
    MEDIA_REGISTRY_SIZE,
    MEDIA_URL_EXPIRY,
)
from .helpers import async_call_aula

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

    from .data import AulaConfigEntry

MEDIA_PATH = f"/api/{DOMAIN}/media"
DATA_MEDIA: HassKey[MediaRegistry] = HassKey(f"{DOMAIN}_media")

# Content types a browser may show inline. Anything else, SVG and HTML among
# them, is sent as a download: served from Home Assistant's own origin, an
# inline HTML or SVG file from Aula could run script there.
_INLINE_TYPES = frozenset(
    {
        "image/jpeg",
        "image/png",
        "image/gif",
        "image/webp",
        "image/heic",
        "image/heif",
        "image/bmp",
        "video/mp4",
        "video/quicktime",
        "video/webm",
        "audio/mpeg",
        "audio/mp4",
        "application/pdf",
    }
)

_MAGIC: tuple[tuple[bytes, str], ...] = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"GIF8", "image/gif"),
    (b"%PDF", "application/pdf"),
)


@dataclass
class _Registered:
    entry_id: str
    url: str
    name: str | None


@dataclass
class MediaRegistry:
    """URLs the panel may load, by key, plus a small cache of their bytes."""

    urls: OrderedDict[str, _Registered] = field(default_factory=OrderedDict)
    cache: OrderedDict[str, tuple[bytes, str]] = field(default_factory=OrderedDict)
    cache_bytes: int = 0

    def register(self, entry_id: str, url: str, name: str | None = None) -> str:
        """Register a URL for an entry and return its key."""
        key = hashlib.sha256(f"{entry_id}\n{url}".encode()).hexdigest()[:32]
        self.urls[key] = _Registered(entry_id, url, name)
        self.urls.move_to_end(key)
        while len(self.urls) > MEDIA_REGISTRY_SIZE:
            old, _ = self.urls.popitem(last=False)
            self._evict(old)
        return key

    def get(self, key: str) -> _Registered | None:
        """Return what a key was registered for."""
        return self.urls.get(key)

    def cached(self, key: str) -> tuple[bytes, str] | None:
        """Return cached content for a key, marking it recently used."""
        item = self.cache.get(key)
        if item is not None:
            self.cache.move_to_end(key)
        return item

    def store(self, key: str, content: bytes, content_type: str) -> None:
        """Cache small files, dropping the least recently used past the limit."""
        if len(content) > MEDIA_CACHE_ITEM_BYTES:
            return
        self._evict(key)
        self.cache[key] = (content, content_type)
        self.cache_bytes += len(content)
        while self.cache_bytes > MEDIA_CACHE_BYTES and self.cache:
            old, (old_content, _) = self.cache.popitem(last=False)
            self.cache_bytes -= len(old_content)
            LOGGER.debug("Dropped cached media %s", old)

    def forget_entry(self, entry_id: str) -> None:
        """Forget everything registered for an entry."""
        for key in [k for k, v in self.urls.items() if v.entry_id == entry_id]:
            del self.urls[key]
            self._evict(key)

    def _evict(self, key: str) -> None:
        item = self.cache.pop(key, None)
        if item is not None:
            self.cache_bytes -= len(item[0])


@callback
def async_media_url(
    hass: HomeAssistant,
    entry_id: str,
    url: str | None,
    name: str | None = None,
) -> str | None:
    """Return a signed proxy path for an Aula URL, or None without a URL."""
    if not url or urlsplit(url).scheme not in ("http", "https"):
        return None
    registry = hass.data.setdefault(DATA_MEDIA, MediaRegistry())
    key = registry.register(entry_id, url, name)
    return async_sign_path(hass, f"{MEDIA_PATH}/{key}", MEDIA_URL_EXPIRY)


def content_type_for(url: str, name: str | None, content: bytes) -> str:
    """Work out a content type from the name, the URL path, then the bytes."""
    for candidate in (name, urlsplit(url).path):
        if candidate:
            guessed, _ = mimetypes.guess_type(candidate, strict=False)
            if guessed:
                return guessed
    for magic, content_type in _MAGIC:
        if content.startswith(magic):
            return content_type
    if content[4:12] in (b"ftypisom", b"ftypmp42", b"ftypMSNV"):
        return "video/mp4"
    if content.startswith(b"RIFF") and content[8:12] == b"WEBP":
        return "image/webp"
    return "application/octet-stream"


def _safe_file_name(name: str) -> str:
    """Keep a file name to characters that are safe in a header."""
    cleaned = "".join(c if c.isalnum() or c in " ._-()" else "_" for c in name)
    return cleaned.strip() or "aula"


class AulaMediaView(HomeAssistantView):
    """Serve a registered Aula picture or attachment through the Aula session."""

    url = MEDIA_PATH + "/{key}"
    name = f"api:{DOMAIN}:media"
    requires_auth = True

    async def get(self, request: web.Request, key: str) -> web.Response:
        """Serve one registered file."""
        hass: HomeAssistant = request.app["hass"]
        registry = hass.data.get(DATA_MEDIA)
        registered = registry.get(key) if registry else None
        if registry is None or registered is None:
            return web.Response(status=HTTPStatus.NOT_FOUND)

        cached = registry.cached(key)
        if cached is not None:
            content, content_type = cached
        else:
            entry = hass.config_entries.async_get_entry(registered.entry_id)
            if entry is None or entry.state is not ConfigEntryState.LOADED:
                return web.Response(status=HTTPStatus.NOT_FOUND)
            aula_entry = cast("AulaConfigEntry", entry)
            try:
                content = await async_call_aula(
                    aula_entry,
                    lambda client: client.download_file(
                        registered.url, max_bytes=MAX_MEDIA_BYTES
                    ),
                )
            except DownloadTooLargeError:
                return web.Response(status=HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
            except (HomeAssistantError, HttpRequestError) as err:
                LOGGER.debug("Could not fetch Aula media %s: %s", key, err)
                return web.Response(status=HTTPStatus.BAD_GATEWAY)
            content_type = content_type_for(registered.url, registered.name, content)
            registry.store(key, content, content_type)

        headers = {
            "Cache-Control": "private, max-age=86400",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox; default-src 'none'",
        }
        file_name = _safe_file_name(registered.name or key)
        if content_type in _INLINE_TYPES:
            headers["Content-Disposition"] = f'inline; filename="{file_name}"'
        else:
            content_type = "application/octet-stream"
            headers["Content-Disposition"] = f'attachment; filename="{file_name}"'
        return web.Response(body=content, content_type=content_type, headers=headers)


@callback
def async_setup_media(hass: HomeAssistant) -> None:
    """Register the media view once."""
    hass.data.setdefault(DATA_MEDIA, MediaRegistry())
    hass.http.register_view(AulaMediaView())


@callback
def async_forget_entry_media(hass: HomeAssistant, entry_id: str) -> None:
    """Drop an unloaded entry's registered media."""
    if (registry := hass.data.get(DATA_MEDIA)) is not None:
        registry.forget_entry(entry_id)
