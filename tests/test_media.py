"""Tests for the media proxy, the new-message event and the panel."""

from __future__ import annotations

from http import HTTPStatus
from typing import TYPE_CHECKING
from unittest.mock import AsyncMock, MagicMock, patch

from aula import DownloadTooLargeError, HttpRequestError
from homeassistant.setup import async_setup_component

from custom_components.hass_aula.const import EVENT_MESSAGE
from custom_components.hass_aula.media import (
    MediaRegistry,
    async_media_url,
    content_type_for,
)
from custom_components.hass_aula.panel import (
    DATA_FRONTEND,
    async_register_panel,
    async_remove_panel,
)

from .conftest import make_config_entry, mock_message_thread

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant
    from pytest_homeassistant.common import MockConfigEntry
    from pytest_homeassistant.typing import ClientSessionGenerator

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 100


async def _setup(hass: HomeAssistant) -> MockConfigEntry:
    entry = make_config_entry()
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def test_proxy_serves_registered_media(
    hass: HomeAssistant,
    hass_client: ClientSessionGenerator,
    mock_aula_client: AsyncMock,
) -> None:
    """A registered picture is fetched once through the Aula session."""
    entry = await _setup(hass)
    mock_aula_client.download_file = AsyncMock(return_value=JPEG)
    path = async_media_url(hass, entry.entry_id, "https://media.aula.dk/x/123")
    assert path is not None

    client = await hass_client()
    for _ in range(2):
        resp = await client.get(path)
        assert resp.status == HTTPStatus.OK
        assert resp.content_type == "image/jpeg"
        assert await resp.read() == JPEG
        assert resp.headers["X-Content-Type-Options"] == "nosniff"
    mock_aula_client.download_file.assert_awaited_once()


async def test_proxy_refuses_unknown_key(
    hass: HomeAssistant,
    hass_client: ClientSessionGenerator,
    mock_aula_client: AsyncMock,
) -> None:
    """Only URLs the websocket API handed out are served."""
    await _setup(hass)
    client = await hass_client()
    resp = await client.get("/api/hass_aula/media/0123456789abcdef")
    assert resp.status == HTTPStatus.NOT_FOUND


async def test_proxy_sends_html_as_download(
    hass: HomeAssistant,
    hass_client: ClientSessionGenerator,
    mock_aula_client: AsyncMock,
) -> None:
    """Script-capable files are never shown inline on Home Assistant's origin."""
    entry = await _setup(hass)
    mock_aula_client.download_file = AsyncMock(return_value=b"<script>x</script>")
    path = async_media_url(
        hass, entry.entry_id, "https://media.aula.dk/a.html", "a.html"
    )
    assert path is not None
    client = await hass_client()
    resp = await client.get(path)
    assert resp.status == HTTPStatus.OK
    assert resp.content_type == "application/octet-stream"
    assert resp.headers["Content-Disposition"].startswith("attachment;")


async def test_proxy_errors(
    hass: HomeAssistant,
    hass_client: ClientSessionGenerator,
    mock_aula_client: AsyncMock,
) -> None:
    """Aula failures and oversized files map to HTTP errors."""
    entry = await _setup(hass)
    client = await hass_client()

    mock_aula_client.download_file = AsyncMock(side_effect=HttpRequestError("x", 500))
    path = async_media_url(hass, entry.entry_id, "https://media.aula.dk/a.jpg")
    assert path is not None
    assert (await client.get(path)).status == HTTPStatus.BAD_GATEWAY

    mock_aula_client.download_file = AsyncMock(
        side_effect=DownloadTooLargeError("too big", max_bytes=1)
    )
    path = async_media_url(hass, entry.entry_id, "https://media.aula.dk/b.mp4")
    assert path is not None
    assert (await client.get(path)).status == HTTPStatus.REQUEST_ENTITY_TOO_LARGE


async def test_proxy_forgets_unloaded_entry(
    hass: HomeAssistant,
    hass_client: ClientSessionGenerator,
    mock_aula_client: AsyncMock,
) -> None:
    """An unloaded account's media is no longer served."""
    entry = await _setup(hass)
    path = async_media_url(hass, entry.entry_id, "https://media.aula.dk/a.jpg")
    assert path is not None
    await hass.config_entries.async_unload(entry.entry_id)
    client = await hass_client()
    assert (await client.get(path)).status == HTTPStatus.NOT_FOUND


def test_media_url_needs_http() -> None:
    """Nothing but http(s) URLs are registered."""
    hass = MagicMock()
    hass.data = {}
    assert async_media_url(hass, "e", None) is None
    assert async_media_url(hass, "e", "javascript:alert(1)") is None
    assert async_media_url(hass, "e", "file:///etc/passwd") is None


def test_registry_limits() -> None:
    """The cache keeps to its size and drops the least recently used."""
    registry = MediaRegistry()
    key = registry.register("e", "https://a/1")
    assert registry.register("e", "https://a/1") == key
    registry.store(key, b"x" * 10, "image/jpeg")
    assert registry.cached(key) == (b"x" * 10, "image/jpeg")
    registry.store("big", b"x" * (3 * 1024 * 1024), "image/jpeg")
    assert registry.cached("big") is None
    registry.forget_entry("e")
    assert registry.get(key) is None
    assert registry.cache_bytes == 0


def test_content_type_for() -> None:
    """Content types come from the name, the URL, then the bytes."""
    assert content_type_for("https://x/y", "a.pdf", b"") == "application/pdf"
    assert content_type_for("https://x/y.png?sig=1", None, b"") == "image/png"
    assert content_type_for("https://x/y", None, JPEG) == "image/jpeg"
    assert content_type_for("https://x/y", None, b"\0\0\0\0ftypisom") == "video/mp4"
    assert content_type_for("https://x/y", None, b"??") == "application/octet-stream"


async def test_new_message_event(
    hass: HomeAssistant, mock_aula_client: AsyncMock
) -> None:
    """A new unread message fires an event; the first poll does not."""
    mock_aula_client.get_message_threads = AsyncMock(
        return_value=[mock_message_thread("1", is_read=False, latest_id="a")]
    )
    entry = await _setup(hass)
    events = []
    hass.bus.async_listen(EVENT_MESSAGE, events.append)

    coordinator = entry.runtime_data.messages_coordinator
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    assert events == []

    mock_aula_client.get_message_threads = AsyncMock(
        return_value=[
            mock_message_thread(
                "1", "Skolefest", is_read=False, latest_id="b", latest_text="Ny tid"
            ),
            mock_message_thread("2", is_read=True, latest_id="c"),
        ]
    )
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    [event] = events
    assert event.data["thread_id"] == "1"
    assert event.data["subject"] == "Skolefest"
    assert event.data["preview"] == "Ny tid"

    await coordinator.async_refresh()
    await hass.async_block_till_done()
    assert len(events) == 1


async def test_panel_skipped_without_frontend(
    hass: HomeAssistant, mock_aula_client: AsyncMock
) -> None:
    """Tests run without the frontend, so no panel is added."""
    await _setup(hass)
    assert not hass.data.get(DATA_FRONTEND, {}).get("panel")


async def test_panel_registered_once(hass: HomeAssistant) -> None:
    """The panel and its static files are added once, and removed again."""
    await async_setup_component(hass, "http", {})
    hass.config.components.add("frontend")
    with (
        patch(
            "homeassistant.components.panel_custom.async_register_panel",
            new=AsyncMock(),
        ) as register,
        patch("homeassistant.components.frontend.add_extra_js_url") as extra_js,
        patch("homeassistant.components.frontend.async_remove_panel") as remove,
        patch.object(hass.http, "async_register_static_paths", new=AsyncMock()),
    ):
        await async_register_panel(hass)
        await async_register_panel(hass)
        register.assert_awaited_once()
        assert register.await_args.kwargs["frontend_url_path"] == "aula"
        extra_js.assert_called_once()
        async_remove_panel(hass)
        remove.assert_called_once()
        async_remove_panel(hass)
        remove.assert_called_once()
