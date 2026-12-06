"""
Websocket API behind the Aula panel and card.

Everything the coordinators already poll is served from their data; the rest
(a whole thread, another calendar week, the gallery, posts) is read from Aula
on demand. Pictures and attachments go out as signed proxy paths, see media.py.
"""

from __future__ import annotations

import asyncio
import functools
import time
from datetime import date, datetime, timedelta
from datetime import time as dt_time
from typing import TYPE_CHECKING, Any

try:
    import probatio as vol
except ImportError:  # Home Assistant before 2026.9
    import voluptuous as vol  # type: ignore[no-redef]
from aula import ActivityType
from aula.models import Message, MessageThread
from homeassistant.components import websocket_api
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util
from homeassistant.util.hass_dict import HassKey

from .const import (
    ACTIVITY_TYPES,
    DOMAIN,
    LOGGER,
    MAX_CALENDAR_RANGE_DAYS,
    POSTS_CACHE_SECONDS,
)
from .helpers import async_call_aula, async_get_loaded_entry, async_loaded_entries
from .media import async_media_url

if TYPE_CHECKING:
    from collections.abc import Callable, Coroutine, Iterable

    from aula import Attachment, CalendarEvent, Child
    from aula.models import Notification, Post
    from aula.models.presence_template import DayTemplate
    from homeassistant.core import HomeAssistant

    from .coordinator import _PresenceChildData
    from .data import AbsencePeriod, AulaConfigEntry, MessagePreview

type _Handler = Callable[
    [HomeAssistant, websocket_api.ActiveConnection, dict[str, Any]],
    Coroutine[Any, Any, None],
]

DATA_POSTS: HassKey[dict[str, tuple[float, int, list[dict[str, Any]]]]] = HassKey(
    f"{DOMAIN}_posts"
)

_ENTRY = vol.Optional("entry_id")
_ACTIVITY_SLUGS = {activity.value: slug for slug, activity in ACTIVITY_TYPES.items()}
_UPCOMING_EVENTS = 6
_OVERVIEW_POSTS = 5
_OVERVIEW_NOTIFICATIONS = 15
_ALBUM_THUMBNAILS = 4


# ---------------------------------------------------------------------------
# Shaping
# ---------------------------------------------------------------------------


def _iso(value: datetime | date | None) -> str | None:
    return value.isoformat() if value is not None else None


def _hhmm(value: Any, *, placeholder: bool = False) -> str | None:
    """Return an Aula time as HH:MM, or None for a placeholder."""
    if placeholder or not value:
        return None
    if isinstance(value, datetime):
        return dt_util.as_local(value).strftime("%H:%M")
    if isinstance(value, dt_time):
        return value.strftime("%H:%M")
    if isinstance(value, str):
        # "08:00:00", or now and then a full timestamp.
        if "T" in value and (parsed := dt_util.parse_datetime(value)):
            return dt_util.as_local(parsed).strftime("%H:%M")
        return value[:5]
    return None


def _str(value: Any) -> str | None:
    return value if isinstance(value, str) and value else None


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _attachment(
    hass: HomeAssistant, entry_id: str, attachment: Attachment
) -> dict[str, Any]:
    """Shape an attachment, with proxy paths for anything held by Aula."""
    kind = "file"
    if attachment.media is not None:
        kind = (attachment.media.media_type or "image").lower()
    elif attachment.link is not None:
        kind = "link"
    elif attachment.document is not None:
        kind = "document"

    thumbnail = None
    if attachment.media is not None:
        thumbnail = async_media_url(hass, entry_id, attachment.media.thumbnail_url)
    url: str | None = None
    if attachment.link is not None:
        # A link points somewhere else on the internet; the browser goes there.
        url = attachment.link.url
    elif attachment.file is not None:
        url = async_media_url(hass, entry_id, attachment.file.url, attachment.name)

    return {
        "id": attachment.id,
        "name": attachment.name,
        "type": kind,
        "url": url,
        "thumbnail": thumbnail,
    }


def _message(hass: HomeAssistant, entry_id: str, message: Message) -> dict[str, Any]:
    return {
        "id": message.id,
        "sender": message.sender_name,
        "sent_at": _iso(message.send_datetime),
        "text": message.content,
        "markdown": message.content_markdown,
        "attachments": [
            _attachment(hass, entry_id, attachment)
            for attachment in message.attachments
        ],
    }


def _thread(thread: MessageThread) -> dict[str, Any]:
    latest = thread.latest_message
    return {
        "thread_id": thread.thread_id,
        "subject": thread.subject,
        "last_updated": _iso(thread.last_updated),
        "is_read": thread.is_read,
        "is_sensitive": thread.is_sensitive,
        "preview": (latest.text if latest else "")[:300],
        "children": [child.display_name for child in thread.regarding_children],
        "recipients": [r.full_name for r in thread.recipients][:20],
        "recipient_count": len(thread.recipients),
        "web_url": thread.web_url,
    }


def _preview(preview: MessagePreview) -> dict[str, Any]:
    return {
        "thread_id": preview.thread_id,
        "subject": preview.subject,
        "sender": preview.sender,
        "date": preview.date,
        "unread": preview.unread,
        "preview": preview.preview,
        "has_attachments": preview.has_attachments,
    }


def _event(event: CalendarEvent) -> dict[str, Any]:
    teachers = event.teacher_names or (
        [event.teacher_name] if event.teacher_name else []
    )
    substitutes = event.substitute_names or (
        [event.substitute_name] if event.substitute_name else []
    )
    return {
        "id": event.id,
        "title": event.title,
        "start": _iso(event.start_datetime),
        "end": _iso(event.end_datetime),
        "location": event.location,
        "teachers": teachers,
        "substitutes": substitutes if event.has_substitute else [],
        "type": event.event_type,
    }


def _plan_day(day: DayTemplate) -> dict[str, Any] | None:
    if not day.by_date:
        return None
    is_self_decider = day.activity_type == ActivityType.SELF_DECIDER.value
    return {
        "date": day.by_date[:10],
        "template_id": day.id,
        "activity": _ACTIVITY_SLUGS.get(day.activity_type)
        if day.activity_type is not None
        else None,
        "entry_time": _hhmm(day.entry_time, placeholder=day.is_default_entry_time),
        "exit_time": _hhmm(day.exit_time, placeholder=day.is_default_exit_time),
        "self_decider_start": _hhmm(
            day.self_decider_start_time, placeholder=day.is_default_exit_time
        )
        if is_self_decider
        else None,
        "self_decider_end": _hhmm(
            day.self_decider_end_time, placeholder=day.is_default_exit_time
        )
        if is_self_decider
        else None,
        "exit_with": day.exit_with,
        "comment": day.comment,
        "vacation": day.is_on_vacation,
        "repeat": day.repeat_pattern,
    }


def _plan(days: Iterable[DayTemplate]) -> list[dict[str, Any]]:
    shaped = [d for d in (_plan_day(day) for day in days) if d is not None]
    return sorted(shaped, key=lambda d: d["date"])


def _presence(data: _PresenceChildData | None) -> dict[str, Any] | None:
    if data is None or data.overview is None:
        return None
    overview = data.overview
    return {
        "status": overview.status.name.lower() if overview.status else None,
        "check_in": _hhmm(overview.check_in_time),
        "check_out": _hhmm(overview.check_out_time),
        "entry_time": _hhmm(
            overview.entry_time, placeholder=overview.is_default_entry_time
        ),
        "exit_time": _hhmm(
            overview.exit_time, placeholder=overview.is_default_exit_time
        ),
        "exit_with": overview.exit_with,
        "self_decider_start": _hhmm(data.self_decider_start),
        "self_decider_end": _hhmm(data.self_decider_end),
        "location": overview.location.name if overview.location else None,
        "comment": _str(overview.comment),
        "sleep": [
            {
                "start": _hhmm(_str(interval.get("startTime"))),
                "end": _hhmm(_str(interval.get("endTime"))),
            }
            for interval in overview.sleep_intervals
            if isinstance(interval, dict)
        ],
        "group": _str(getattr(overview.main_group, "name", None)),
    }


def _notification(notification: Notification) -> dict[str, Any]:
    return {
        "id": notification.id,
        "title": notification.title,
        "module": notification.module,
        "event_type": notification.event_type,
        "child": notification.related_child_name,
        "child_id": notification.institution_profile_id,
        "created_at": notification.created_at,
        "web_url": getattr(notification, "web_url", None),
    }


def _post(hass: HomeAssistant, entry_id: str, post: Post) -> dict[str, Any]:
    owner = post.owner
    return {
        "id": post.id,
        "title": post.title,
        "markdown": post.content_markdown,
        "text": post.content,
        "timestamp": _iso(post.timestamp),
        "author": owner.full_name if owner else None,
        "important": post.is_important,
        "groups": [
            name
            for group in post.shared_with_groups
            if (name := _str(_dict(group).get("name")))
        ],
        "comment_count": post.comment_count,
        "attachments": [
            _attachment(hass, entry_id, attachment) for attachment in post.attachments
        ],
        "web_url": post.web_url,
    }


def _album(hass: HomeAssistant, entry_id: str, raw: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": raw.get("id"),
        "title": _str(raw.get("title")) or _str(raw.get("name")) or "",
        "description": _str(raw.get("description")),
        "created": _str(raw.get("creationDate")),
        "count": raw.get("totalSize") or raw.get("size"),
        "creator": _str(_dict(raw.get("creator")).get("name")),
        "groups": [
            name
            for group in _list(raw.get("sharedWithGroups"))
            if (name := _str(_dict(group).get("name")))
        ],
        "thumbnails": [
            url
            for thumb in _list(raw.get("thumbnailsUrls"))[:_ALBUM_THUMBNAILS]
            if (url := async_media_url(hass, entry_id, _str(thumb)))
        ],
    }


def _media_item(
    hass: HomeAssistant, entry_id: str, raw: dict[str, Any]
) -> dict[str, Any] | None:
    """Shape one gallery item; None for one with nothing to show."""
    file = _dict(raw.get("file"))
    media_type = (_str(raw.get("mediaType")) or "image").lower()
    file_url = _str(file.get("url"))
    name = _str(file.get("name"))
    thumb_src = (
        _str(raw.get("mediumThumbnailUrl"))
        or _str(raw.get("thumbnailUrl"))
        or _str(raw.get("largeThumbnailUrl"))
        or (file_url if media_type == "image" else None)
    )
    large_src = _str(raw.get("largeThumbnailUrl")) or (
        file_url if media_type == "image" else thumb_src
    )
    if not thumb_src and not file_url:
        return None
    tags = []
    for tag in _list(raw.get("tags")):
        tag_dict = _dict(tag)
        tag_name = _str(tag_dict.get("name"))
        if tag_name:
            tags.append(
                {
                    "name": tag_name,
                    "id": tag_dict.get("instProfileId") or tag_dict.get("id"),
                }
            )
    return {
        "id": raw.get("id"),
        "type": media_type,
        "title": _str(raw.get("title")),
        "description": _str(raw.get("description")),
        "name": name,
        "created": _str(file.get("created")),
        "album": _str(_dict(raw.get("album")).get("name")),
        "thumbnail": async_media_url(hass, entry_id, thumb_src),
        "large": async_media_url(hass, entry_id, large_src),
        "url": async_media_url(hass, entry_id, file_url, name),
        "tags": tags,
    }


def _media_items(
    hass: HomeAssistant, entry_id: str, raws: Iterable[Any]
) -> list[dict[str, Any]]:
    return [
        item
        for raw in raws
        if isinstance(raw, dict) and (item := _media_item(hass, entry_id, raw))
    ]


@callback
def _child_info(
    hass: HomeAssistant, entry: AulaConfigEntry, child: Child
) -> dict[str, Any]:
    device = dr.async_get(hass).async_get_device(identifiers={(DOMAIN, str(child.id))})
    first_name = child.name.split(" ")[0] if child.name else ""
    return {
        "id": child.id,
        "profile_id": child.profile_id,
        "name": child.name,
        "first_name": first_name,
        "institution": child.institution_name,
        "picture": async_media_url(hass, entry.entry_id, child.profile_picture),
        "device_id": device.id if device else None,
    }


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------


def _handle_errors(func: _Handler) -> _Handler:
    """Report Aula and validation errors to the panel instead of raising."""

    @functools.wraps(func)
    async def _wrapper(
        hass: HomeAssistant,
        connection: websocket_api.ActiveConnection,
        msg: dict[str, Any],
    ) -> None:
        try:
            await func(hass, connection, msg)
        except ServiceValidationError as err:
            connection.send_error(
                msg["id"], "invalid_request", str(err) or err.translation_key or ""
            )
        except HomeAssistantError as err:
            connection.send_error(
                msg["id"], "aula_error", str(err) or err.translation_key or ""
            )

    return _wrapper


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/info"})
@callback
def ws_info(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """List the loaded Aula accounts and their children."""
    connection.send_result(
        msg["id"],
        {
            "entries": [
                {
                    "entry_id": entry.entry_id,
                    "title": entry.title,
                    "profile_name": entry.runtime_data.profile.display_name,
                    "children": [
                        _child_info(hass, entry, child)
                        for child in entry.runtime_data.profile.children
                    ],
                    "activities": list(ACTIVITY_TYPES),
                }
                for entry in async_loaded_entries(hass)
            ]
        },
    )


async def _async_posts(
    hass: HomeAssistant, entry: AulaConfigEntry, *, limit: int, refresh: bool
) -> list[dict[str, Any]]:
    """Read the newest posts, kept for a few minutes between overview loads."""
    cache = hass.data.setdefault(DATA_POSTS, {})
    cached = cache.get(entry.entry_id)
    now = time.monotonic()
    if (
        not refresh
        and cached is not None
        and now - cached[0] < POSTS_CACHE_SECONDS
        and cached[1] >= limit
    ):
        return cached[2][:limit]
    profile = entry.runtime_data.profile
    posts = await async_call_aula(
        entry,
        lambda client: client.get_posts(
            profile.institution_profile_ids or [child.id for child in profile.children],
            page=1,
            limit=limit,
        ),
    )
    shaped = [_post(hass, entry.entry_id, post) for post in posts]
    cache[entry.entry_id] = (now, limit, shaped)
    return shaped


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/overview",
        _ENTRY: str,
        vol.Optional("refresh", default=False): bool,
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_overview(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the day at a glance: presence, plans, events, messages, posts."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    runtime = entry.runtime_data
    if msg["refresh"]:
        await asyncio.gather(
            runtime.presence_coordinator.async_request_refresh(),
            runtime.messages_coordinator.async_request_refresh(),
            runtime.notifications_coordinator.async_request_refresh(),
        )

    presence = runtime.presence_coordinator.data or {}
    calendar = runtime.calendar_coordinator.data or {}
    notifications = runtime.notifications_coordinator.data or []
    messages = runtime.messages_coordinator.data
    now = dt_util.now()
    today = now.date().isoformat()

    children = []
    for child in runtime.profile.children:
        child_presence = presence.get(child.id)
        upcoming = sorted(
            (e for e in calendar.get(child.id, []) if e.end_datetime >= now),
            key=lambda e: e.start_datetime,
        )
        children.append(
            {
                **_child_info(hass, entry, child),
                "presence": _presence(child_presence),
                "plan": [
                    day
                    for day in _plan(
                        child_presence.planned_days if child_presence else []
                    )
                    if day["date"] >= today
                ],
                "events": [_event(e) for e in upcoming[:_UPCOMING_EVENTS]],
                "notification_count": sum(
                    1 for n in notifications if n.institution_profile_id == child.id
                ),
            }
        )

    posts: list[dict[str, Any]] | None
    try:
        posts = await _async_posts(
            hass, entry, limit=_OVERVIEW_POSTS, refresh=msg["refresh"]
        )
    except HomeAssistantError as err:
        LOGGER.debug("Could not read Aula posts: %s", err)
        posts = None

    connection.send_result(
        msg["id"],
        {
            "entry_id": entry.entry_id,
            "profile_name": runtime.profile.display_name,
            "updated": _iso(now),
            "children": children,
            "messages": {
                "unread": messages.unread_count if messages else 0,
                "latest": [_preview(p) for p in messages.messages] if messages else [],
            },
            "notifications": [
                _notification(n) for n in notifications[:_OVERVIEW_NOTIFICATIONS]
            ],
            "notification_count": len(notifications),
            "posts": posts,
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/posts",
        _ENTRY: str,
        vol.Optional("limit", default=20): vol.All(int, vol.Range(min=1, max=100)),
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_posts(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the newest posts."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    posts = await _async_posts(hass, entry, limit=msg["limit"], refresh=False)
    connection.send_result(msg["id"], {"posts": posts})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/threads",
        _ENTRY: str,
        vol.Optional("filter", default="all"): vol.In(["all", "unread"]),
        vol.Optional("days"): vol.All(int, vol.Range(min=1, max=730)),
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_threads(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """
    Return message threads, newest first.

    Without ``days`` this is Aula's first page; with it, every thread updated
    in that many days, read page by page.
    """
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    complete = True
    if (days := msg.get("days")) is not None:
        cutoff = dt_util.now().date() - timedelta(days=days)
        result = await async_call_aula(
            entry, lambda client: client.get_all_message_threads_result(cutoff)
        )
        threads = []
        for raw in result.items:
            try:
                threads.append(MessageThread.from_dict(raw))
            except (KeyError, TypeError, ValueError) as err:
                LOGGER.debug("Skipping unreadable thread: %s", err)
        complete = result.complete
        if msg["filter"] == "unread":
            threads = [t for t in threads if t.is_read is False]
    else:
        filter_on = "unread" if msg["filter"] == "unread" else None
        threads = await async_call_aula(
            entry, lambda client: client.get_message_threads(filter_on=filter_on)
        )
    connection.send_result(
        msg["id"],
        {"threads": [_thread(t) for t in threads], "complete": complete},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/thread",
        _ENTRY: str,
        vol.Required("thread_id"): vol.Coerce(str),
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_thread(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return every message in a thread, oldest first."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    thread_id: str = msg["thread_id"]
    result = await async_call_aula(
        entry, lambda client: client.get_all_messages_for_thread_result(thread_id)
    )
    messages: list[Message] = []
    for raw in result.items:
        if not isinstance(raw, dict) or raw.get("messageType") not in (
            "Message",
            "MessageEdited",
        ):
            continue
        try:
            messages.append(Message.from_dict(raw))
        except (KeyError, TypeError, ValueError) as err:
            LOGGER.debug("Skipping unreadable message in %s: %s", thread_id, err)
    messages.sort(key=lambda m: m.send_datetime.timestamp() if m.send_datetime else 0.0)
    connection.send_result(
        msg["id"],
        {
            "thread_id": thread_id,
            "messages": [_message(hass, entry.entry_id, m) for m in messages],
            "complete": result.complete,
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/mark_read",
        _ENTRY: str,
        vol.Required("thread_id"): vol.Coerce(str),
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_mark_read(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Mark a thread read in Aula."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    thread_id: str = msg["thread_id"]
    try:
        marked = await async_call_aula(
            entry, lambda client: client.mark_thread_read(thread_id)
        )
    except ValueError as err:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="thread_not_in_own_mailbox",
            translation_placeholders={"thread_id": thread_id},
        ) from err
    await entry.runtime_data.messages_coordinator.async_request_refresh()
    connection.send_result(msg["id"], {"thread_id": thread_id, "marked": marked})


def _date_range(msg: dict[str, Any], *, default_days: int) -> tuple[date, date]:
    start: date = msg.get("start") or dt_util.now().date()
    end: date = msg.get("end") or start + timedelta(days=default_days - 1)
    if end < start:
        raise ServiceValidationError(
            translation_domain=DOMAIN, translation_key="invalid_time_range"
        )
    if (end - start).days >= MAX_CALENDAR_RANGE_DAYS:
        end = start + timedelta(days=MAX_CALENDAR_RANGE_DAYS - 1)
    return start, end


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/calendar",
        _ENTRY: str,
        vol.Optional("start"): vol.Coerce(date.fromisoformat),
        vol.Optional("end"): vol.Coerce(date.fromisoformat),
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_calendar(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return calendar events and planned presence for a range of days."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    start, end = _date_range(msg, default_days=7)
    children = entry.runtime_data.profile.children
    child_ids = [child.id for child in children]
    time_zone = dt_util.get_default_time_zone()
    range_start = datetime.combine(start, datetime.min.time(), tzinfo=time_zone)
    range_end = datetime.combine(end, datetime.min.time(), tzinfo=time_zone)

    async def operation(client: Any) -> tuple[Any, Any]:
        return await asyncio.gather(
            client.get_calendar_events_by_child(child_ids, range_start, range_end),
            client.get_presence_templates(
                institution_profile_ids=child_ids, from_date=start, to_date=end
            ),
            return_exceptions=True,
        )

    events_result, templates_result = await async_call_aula(entry, operation)
    if isinstance(events_result, BaseException):
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="action_failed",
            translation_placeholders={"error": str(events_result)},
        ) from events_result

    plans: dict[int, list[DayTemplate]] = {}
    if isinstance(templates_result, BaseException):
        LOGGER.debug("Could not read presence plans: %s", templates_result)
    else:
        for week in templates_result:
            profile = week.institution_profile
            if profile is not None and profile.id is not None:
                plans.setdefault(profile.id, []).extend(week.day_templates)

    connection.send_result(
        msg["id"],
        {
            "start": start.isoformat(),
            "end": end.isoformat(),
            "children": [
                {
                    "id": child.id,
                    "events": [
                        _event(e)
                        for e in sorted(
                            events_result.get(child.id, []),
                            key=lambda e: e.start_datetime,
                        )
                        if e.end_datetime >= e.start_datetime
                    ],
                    "plan": _plan(plans.get(child.id, [])),
                }
                for child in children
            ],
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/presence",
        _ENTRY: str,
        vol.Optional("start"): vol.Coerce(date.fromisoformat),
        vol.Optional("end"): vol.Coerce(date.fromisoformat),
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_presence(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return today's check-in/out and the planned days, plus who may pick up."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    start, end = _date_range(msg, default_days=14)
    runtime = entry.runtime_data
    children = runtime.profile.children
    child_ids = [child.id for child in children]

    async def operation(client: Any) -> tuple[Any, Any]:
        return await asyncio.gather(
            client.get_presence_templates(
                institution_profile_ids=child_ids, from_date=start, to_date=end
            ),
            client.get_pickup_responsibles(child_ids),
            return_exceptions=True,
        )

    templates_result, pickup_result = await async_call_aula(entry, operation)
    if isinstance(templates_result, BaseException):
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="action_failed",
            translation_placeholders={"error": str(templates_result)},
        ) from templates_result

    plans: dict[int, list[DayTemplate]] = {}
    for week in templates_result:
        profile = week.institution_profile
        if profile is not None and profile.id is not None:
            plans.setdefault(profile.id, []).extend(week.day_templates)

    pickup: dict[int, list[str]] = {}
    if isinstance(pickup_result, BaseException):
        LOGGER.debug("Could not read pick-up responsibles: %s", pickup_result)
    else:
        # The answer names the child by uni_student_id, which is Child.profile_id
        # on accounts seen so far; also try Child.id rather than guess.
        by_any_id = {c.profile_id: c.id for c in children} | {
            c.id: c.id for c in children
        }
        for responsibles in pickup_result:
            child_id = by_any_id.get(responsibles.uni_student_id)
            names = [p.name for p in responsibles.persons if p.name]
            if child_id is not None:
                pickup[child_id] = names
            else:
                for cid in child_ids:
                    pickup.setdefault(cid, [])
                    pickup[cid].extend(n for n in names if n not in pickup[cid])

    presence = runtime.presence_coordinator.data or {}
    connection.send_result(
        msg["id"],
        {
            "start": start.isoformat(),
            "end": end.isoformat(),
            "children": [
                {
                    "id": child.id,
                    "presence": _presence(presence.get(child.id)),
                    "plan": _plan(plans.get(child.id, [])),
                    "pickup": pickup.get(child.id, []),
                }
                for child in children
            ],
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/gallery",
        _ENTRY: str,
        vol.Optional("index", default=0): vol.All(int, vol.Range(min=0)),
        vol.Optional("limit", default=24): vol.All(int, vol.Range(min=1, max=100)),
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_gallery(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return a page of gallery albums, newest first."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    profile = entry.runtime_data.profile
    ids = profile.institution_profile_ids or [c.id for c in profile.children]
    albums = await async_call_aula(
        entry,
        lambda client: client.get_gallery_albums(
            ids, limit=msg["limit"], index=msg["index"]
        ),
    )
    connection.send_result(
        msg["id"],
        {
            "albums": [
                _album(hass, entry.entry_id, raw)
                for raw in albums
                if isinstance(raw, dict) and raw.get("id") is not None
            ],
            "index": msg["index"],
            "more": len(albums) >= msg["limit"],
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/album",
        _ENTRY: str,
        vol.Required("album_id"): int,
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_album(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the pictures and videos in an album."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    profile = entry.runtime_data.profile
    ids = profile.institution_profile_ids or [c.id for c in profile.children]
    media = await async_call_aula(
        entry, lambda client: client.get_album_pictures(ids, msg["album_id"])
    )
    connection.send_result(
        msg["id"],
        {
            "album_id": msg["album_id"],
            "media": _media_items(hass, entry.entry_id, media),
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/child_media",
        _ENTRY: str,
        vol.Required("child_id"): int,
        vol.Optional("limit", default=60): vol.All(int, vol.Range(min=1, max=500)),
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_child_media(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the newest pictures a child is tagged in."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    child_id: int = msg["child_id"]
    if child_id not in {c.id for c in entry.runtime_data.profile.children}:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_target",
            translation_placeholders={"target": str(child_id)},
        )
    media = await async_call_aula(
        entry, lambda client: client.get_media_by_profile(child_id, msg["limit"])
    )
    connection.send_result(
        msg["id"],
        {"child_id": child_id, "media": _media_items(hass, entry.entry_id, media)},
    )


def _period(coordinator: Any, period: AbsencePeriod) -> dict[str, Any]:
    return {
        "key": period.key,
        "start": period.start.isoformat(),
        "end": period.end.isoformat(),
        "days": period.days,
        "absent": period.absent,
        "sick": period.sick,
        "reported_absent": period.reported_absent,
        "not_present": period.not_present,
        "percent": period.percent,
        "level": coordinator.level(period.percent),
    }


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/absence",
        _ENTRY: str,
        vol.Optional("refresh", default=False): bool,
    }
)
@websocket_api.async_response
@_handle_errors
async def ws_absence(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return each child's absence this school year, per quarter."""
    entry = async_get_loaded_entry(hass, msg.get("entry_id"))
    coordinator = entry.runtime_data.absence_coordinator
    if coordinator is None:
        connection.send_result(msg["id"], {"supported": False, "children": []})
        return
    if msg["refresh"] or coordinator.data is None:
        await coordinator.async_refresh()
    data = coordinator.data
    warning, critical = coordinator.thresholds
    connection.send_result(
        msg["id"],
        {
            "supported": bool(data and data.supported),
            "warning": warning,
            "critical": critical,
            "children": [
                {
                    "id": child_id,
                    "school_year": _period(coordinator, child.school_year),
                    "quarter": _period(coordinator, child.quarter),
                    "quarters": [_period(coordinator, q) for q in child.quarters],
                    "absent_days": [
                        {"date": day, "status": status}
                        for day, status in child.absent_days
                    ],
                }
                for child_id, child in (data.children.items() if data else [])
            ],
        },
    )


@callback
def async_setup_websocket(hass: HomeAssistant) -> None:
    """Register the panel's websocket commands."""
    for command in (
        ws_info,
        ws_overview,
        ws_posts,
        ws_threads,
        ws_thread,
        ws_mark_read,
        ws_calendar,
        ws_presence,
        ws_gallery,
        ws_album,
        ws_child_media,
        ws_absence,
    ):
        websocket_api.async_register_command(hass, command)
