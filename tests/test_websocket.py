"""Tests for the panel's websocket API."""

from __future__ import annotations

from datetime import date
from typing import TYPE_CHECKING, Any
from unittest.mock import AsyncMock

import pytest
from aula import HttpRequestError
from aula.models.attachment import Attachment, AttachmentFile, AttachmentMedia
from aula.models.pagination import PaginationResult
from aula.models.pickup_responsible import ChildPickupResponsibles, PickupPerson
from aula.models.post import Post
from aula.models.profile_reference import ProfileReference

from custom_components.hass_aula.const import DOMAIN
from custom_components.hass_aula.media import DATA_MEDIA, MEDIA_PATH

from .conftest import (
    make_config_entry,
    mock_day_template,
    mock_message_thread,
    mock_presence_week,
)

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant
    from pytest_homeassistant.common import MockConfigEntry
    from pytest_homeassistant.typing import WebSocketGenerator


async def _setup(hass: HomeAssistant) -> MockConfigEntry:
    entry = make_config_entry()
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def _ws(
    hass_ws_client: WebSocketGenerator, hass: HomeAssistant, type_: str, **data: Any
) -> dict[str, Any]:
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": f"{DOMAIN}/{type_}", **data})
    return await client.receive_json()


def _post() -> Post:
    owner = ProfileReference(
        id=1,
        profile_id=2,
        first_name="Mette",
        last_name="F",
        full_name="Mette F",
        short_name="MF",
        role="employee",
        institution_name="Skole",
    )
    return Post(
        id=7,
        title="Julefrokost",
        content_html="<p>Husk <b>nissehue</b></p>",
        timestamp=None,
        owner=owner,
        allow_comments=False,
        shared_with_groups=[{"name": "3.A"}],
        publish_at=None,
        is_published=True,
        expire_at=None,
        is_expired=False,
        is_important=True,
        important_from=None,
        important_to=None,
        attachments=[
            Attachment(
                id=3,
                name="plakat.jpg",
                file=AttachmentFile(url="https://media.aula.dk/plakat.jpg"),
                media=AttachmentMedia(
                    media_type="image", thumbnail_url="https://media.aula.dk/t.jpg"
                ),
            )
        ],
        comment_count=0,
        can_current_user_delete=False,
        can_current_user_comment=False,
    )


async def test_info_lists_children_with_devices(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """The panel learns the account, its children and their devices."""
    entry = await _setup(hass)
    msg = await _ws(hass_ws_client, hass, "info")

    assert msg["success"]
    [info] = msg["result"]["entries"]
    assert info["entry_id"] == entry.entry_id
    [child] = info["children"]
    assert child["name"] == "Test Child"
    assert child["first_name"] == "Test"
    assert child["device_id"] is not None
    assert child["picture"] is None
    assert "picked_up_by" in info["activities"]


async def test_overview_combines_coordinators_and_posts(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """The overview carries presence, messages, notifications and posts."""
    mock_aula_client.get_posts = AsyncMock(return_value=[_post()])
    await _setup(hass)
    msg = await _ws(hass_ws_client, hass, "overview")

    assert msg["success"], msg
    result = msg["result"]
    [child] = result["children"]
    assert child["presence"]["status"] == "present"
    assert child["events"] == []  # the mock event lies in the past
    assert result["messages"]["latest"][0]["subject"] == "Skolefest"
    assert result["notification_count"] == 1
    [post] = result["posts"]
    assert post["title"] == "Julefrokost"
    assert post["important"] is True
    assert post["groups"] == ["3.A"]
    [attachment] = post["attachments"]
    assert attachment["type"] == "image"
    assert attachment["url"].startswith(f"{MEDIA_PATH}/")
    assert "authSig=" in attachment["thumbnail"]


async def test_overview_survives_posts_failure(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """A failed post read leaves the rest of the overview intact."""
    mock_aula_client.get_posts = AsyncMock(side_effect=HttpRequestError("down", 500))
    await _setup(hass)
    msg = await _ws(hass_ws_client, hass, "overview")

    assert msg["success"]
    assert msg["result"]["posts"] is None
    assert msg["result"]["children"]


async def test_threads_first_page_and_unread_filter(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """Threads come from Aula's first page, optionally unread only."""
    await _setup(hass)
    mock_aula_client.get_message_threads = AsyncMock(
        return_value=[
            mock_message_thread(
                "9", "Tur", is_read=False, latest_id="m9", latest_text="Husk madpakke"
            )
        ]
    )
    msg = await _ws(hass_ws_client, hass, "threads", filter="unread")

    assert msg["success"]
    [thread] = msg["result"]["threads"]
    assert thread["thread_id"] == "9"
    assert thread["is_read"] is False
    assert thread["preview"] == "Husk madpakke"
    mock_aula_client.get_message_threads.assert_awaited_with(filter_on="unread")


async def test_threads_with_days_pages_back(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """With days, threads are read page by page up to the cutoff."""
    await _setup(hass)
    mock_aula_client.get_all_message_threads_result = AsyncMock(
        return_value=PaginationResult(
            items=[
                {"id": 11, "subject": "Gammel", "read": True},
                {"id": 12, "subject": "Ny", "read": False},
            ],
            complete=True,
            termination_reason="cutoff",
        )
    )
    msg = await _ws(hass_ws_client, hass, "threads", days=30)

    assert msg["success"], msg
    assert [t["subject"] for t in msg["result"]["threads"]] == ["Gammel", "Ny"]
    assert msg["result"]["complete"] is True


async def test_thread_returns_messages_oldest_first(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """A thread is read in full, messages only, oldest first."""
    await _setup(hass)
    mock_aula_client.get_all_messages_for_thread_result = AsyncMock(
        return_value=PaginationResult(
            items=[
                {
                    "id": "2",
                    "messageType": "Message",
                    "text": {"html": "<p>Svar</p>"},
                    "sender": {"fullName": "Forælder"},
                    "sendDateTime": "2026-12-07T09:00:00+01:00",
                },
                {"id": "x", "messageType": "RecipientAdded"},
                {
                    "id": "1",
                    "messageType": "Message",
                    "text": {"html": "<p>Hej</p>"},
                    "sender": {"fullName": "Lærer"},
                    "sendDateTime": "2026-12-07T08:00:00+01:00",
                    "attachments": [
                        {
                            "id": 5,
                            "name": "plan.pdf",
                            "file": {
                                "id": 1,
                                "name": "plan.pdf",
                                "url": "https://media.aula.dk/plan.pdf",
                            },
                        }
                    ],
                },
            ],
            complete=True,
            termination_reason="exhausted",
        )
    )
    msg = await _ws(hass_ws_client, hass, "thread", thread_id="44")

    assert msg["success"], msg
    messages = msg["result"]["messages"]
    assert [m["id"] for m in messages] == ["1", "2"]
    assert messages[0]["sender"] == "Lærer"
    assert messages[0]["text"] == "Hej"
    [attachment] = messages[0]["attachments"]
    assert attachment["name"] == "plan.pdf"
    assert attachment["url"].startswith(f"{MEDIA_PATH}/")


async def test_mark_read_outside_own_mailbox(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """A thread aula will not mark is reported, not raised."""
    await _setup(hass)
    mock_aula_client.mark_thread_read = AsyncMock(side_effect=ValueError("inbox"))
    msg = await _ws(hass_ws_client, hass, "mark_read", thread_id="1")

    assert not msg["success"]
    assert msg["error"]["code"] == "invalid_request"


async def test_mark_read(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """Marking read goes to Aula."""
    await _setup(hass)
    mock_aula_client.mark_thread_read = AsyncMock(return_value=True)
    msg = await _ws(hass_ws_client, hass, "mark_read", thread_id="1")

    assert msg["success"]
    assert msg["result"] == {"thread_id": "1", "marked": True}
    mock_aula_client.mark_thread_read.assert_awaited_once_with("1")


async def test_calendar_week(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """A calendar range brings events and the presence plan."""
    await _setup(hass)
    mock_aula_client.get_presence_templates = AsyncMock(
        return_value=[mock_presence_week(1, [mock_day_template("2026-12-08")])]
    )
    msg = await _ws(
        hass_ws_client, hass, "calendar", start="2026-12-07", end="2026-12-13"
    )

    assert msg["success"], msg
    [child] = msg["result"]["children"]
    assert child["events"][0]["title"]
    assert child["plan"][0]["date"] == "2026-12-08"
    args = mock_aula_client.get_calendar_events_by_child.await_args.args
    assert args[1].date() == date(2026, 12, 7)
    assert args[2].date() == date(2026, 12, 13)


async def test_calendar_rejects_reversed_range(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """An end before the start is a validation error."""
    await _setup(hass)
    msg = await _ws(
        hass_ws_client, hass, "calendar", start="2026-12-07", end="2026-12-01"
    )
    assert not msg["success"]
    assert msg["error"]["code"] == "invalid_request"


async def test_presence_with_pickup_people(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """Presence lists the plan and who may pick the child up."""
    await _setup(hass)
    mock_aula_client.get_presence_templates = AsyncMock(
        return_value=[mock_presence_week(1, [mock_day_template("2026-12-08")])]
    )
    mock_aula_client.get_pickup_responsibles = AsyncMock(
        return_value=[
            ChildPickupResponsibles(
                uni_student_id=100,
                persons=[PickupPerson(name="Mor"), PickupPerson(name="Far")],
            )
        ]
    )
    msg = await _ws(hass_ws_client, hass, "presence", start="2026-12-07")

    assert msg["success"], msg
    [child] = msg["result"]["children"]
    assert child["pickup"] == ["Mor", "Far"]
    assert child["presence"]["status"] == "present"
    assert child["plan"][0]["activity"] == "picked_up_by"


async def test_gallery_and_album(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """Albums and their media come back with proxied picture paths."""
    await _setup(hass)
    mock_aula_client.get_gallery_albums = AsyncMock(
        return_value=[
            {
                "id": 3,
                "title": "Tivoli",
                "creationDate": "2026-12-01T10:00:00",
                "totalSize": 12,
                "creator": {"name": "Mette"},
                "sharedWithGroups": [{"name": "3.A"}],
                "thumbnailsUrls": ["https://media.aula.dk/a.jpg"],
            },
            {"title": "no id"},
        ]
    )
    mock_aula_client.get_album_pictures = AsyncMock(
        return_value=[
            {
                "id": 1,
                "mediaType": "image",
                "thumbnailUrl": "https://media.aula.dk/t1.jpg",
                "largeThumbnailUrl": "https://media.aula.dk/l1.jpg",
                "file": {"name": "1.jpg", "url": "https://media.aula.dk/1.jpg"},
                "tags": [{"name": "Test Child", "instProfileId": 1}],
            },
            {"id": 2, "mediaType": "video"},
            "garbage",
        ]
    )

    gallery = await _ws(hass_ws_client, hass, "gallery")
    assert gallery["success"], gallery
    [album] = gallery["result"]["albums"]
    assert album["title"] == "Tivoli"
    assert album["groups"] == ["3.A"]
    assert album["thumbnails"][0].startswith(f"{MEDIA_PATH}/")

    media = await _ws(hass_ws_client, hass, "album", album_id=3)
    assert media["success"], media
    [item] = media["result"]["media"]
    assert item["tags"] == [{"name": "Test Child", "id": 1}]
    assert item["large"].startswith(f"{MEDIA_PATH}/")


async def test_child_media_rejects_unknown_child(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """Only the account's own children can be asked for."""
    await _setup(hass)
    msg = await _ws(hass_ws_client, hass, "child_media", child_id=999)
    assert not msg["success"]
    assert msg["error"]["code"] == "invalid_request"

    mock_aula_client.get_media_by_profile = AsyncMock(return_value=[])
    msg = await _ws(hass_ws_client, hass, "child_media", child_id=1)
    assert msg["success"]
    mock_aula_client.get_media_by_profile.assert_awaited_once_with(1, 60)


async def test_aula_error_is_reported(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """An Aula failure becomes an error answer."""
    await _setup(hass)
    mock_aula_client.get_gallery_albums = AsyncMock(
        side_effect=HttpRequestError("boom", 500)
    )
    msg = await _ws(hass_ws_client, hass, "gallery")
    assert not msg["success"]
    assert msg["error"]["code"] == "aula_error"


async def test_no_loaded_entry(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """Without an account the panel is told so."""
    entry = await _setup(hass)
    await hass.config_entries.async_unload(entry.entry_id)
    msg = await _ws(hass_ws_client, hass, "overview")
    assert not msg["success"]

    info = await _ws(hass_ws_client, hass, "info")
    assert info["result"]["entries"] == []
    assert DATA_MEDIA in hass.data


@pytest.mark.parametrize("refresh", [True, False])
async def test_overview_refresh_flag(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    mock_aula_client: AsyncMock,
    refresh: bool,
) -> None:
    """Refresh asks the coordinators for new data and skips the post cache."""
    mock_aula_client.get_posts = AsyncMock(return_value=[])
    await _setup(hass)
    await _ws(hass_ws_client, hass, "overview")
    calls = mock_aula_client.get_posts.await_count
    await _ws(hass_ws_client, hass, "overview", refresh=refresh)
    assert mock_aula_client.get_posts.await_count == calls + (1 if refresh else 0)
