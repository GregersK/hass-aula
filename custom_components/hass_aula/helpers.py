"""Helpers shared by the actions, the websocket API and the media proxy."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, cast

from aula import AulaAuthenticationError, HttpRequestError
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from .const import DOMAIN, LOGGER

if TYPE_CHECKING:
    from collections.abc import Callable, Coroutine

    from aula import AulaApiClient
    from homeassistant.core import HomeAssistant

    from .data import AulaConfigEntry


async def async_call_aula[T](
    entry: AulaConfigEntry,
    operation: Callable[[AulaApiClient], Coroutine[Any, Any, T]],
) -> T:
    """Run an Aula API operation, refreshing the session once on auth failure."""
    runtime = entry.runtime_data
    client = runtime.client
    try:
        try:
            return await operation(client)
        except AulaAuthenticationError:
            LOGGER.debug("Aula rejected the request, refreshing session and retrying")
            client = await runtime.token_manager.async_refresh_and_rebuild_client(
                client
            )
            return await operation(client)
    except AulaAuthenticationError as err:
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="auth_failed",
        ) from err
    except HttpRequestError as err:
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="action_failed",
            translation_placeholders={"error": str(err)},
        ) from err


@callback
def async_loaded_entries(hass: HomeAssistant) -> list[AulaConfigEntry]:
    """Return every loaded Aula config entry."""
    return [
        cast("AulaConfigEntry", entry)
        for entry in hass.config_entries.async_entries(DOMAIN)
        if entry.state is ConfigEntryState.LOADED
    ]


@callback
def async_get_loaded_entry(
    hass: HomeAssistant, entry_id: str | None
) -> AulaConfigEntry:
    """
    Return the loaded Aula entry with ``entry_id``.

    Without an ID, the only loaded entry is returned, which is the normal case.
    """
    if entry_id is not None:
        entry = hass.config_entries.async_get_entry(entry_id)
        if entry is None or entry.domain != DOMAIN:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_target",
                translation_placeholders={"target": entry_id},
            )
        if entry.state is not ConfigEntryState.LOADED:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="entry_not_loaded",
                translation_placeholders={"target": entry.title},
            )
        return cast("AulaConfigEntry", entry)

    loaded = async_loaded_entries(hass)
    if not loaded:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_loaded_account",
        )
    if len(loaded) > 1:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="ambiguous_account",
        )
    return loaded[0]
