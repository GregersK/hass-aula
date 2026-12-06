"""The Aula sidebar panel and the aula-card dashboard card."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING

from homeassistant.components.http import StaticPathConfig
from homeassistant.core import callback
from homeassistant.loader import async_get_integration
from homeassistant.util.hass_dict import HassKey

from .const import (
    DOMAIN,
    FRONTEND_STATIC_PATH,
    LOGGER,
    PANEL_COMPONENT,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL_PATH,
)

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

FRONTEND_DIR = Path(__file__).parent / "frontend"
PANEL_FILE = "aula-panel.js"
DATA_FRONTEND: HassKey[dict[str, bool]] = HassKey(f"{DOMAIN}_frontend")


async def async_register_panel(hass: HomeAssistant) -> None:
    """Serve the frontend and add the Aula panel to the sidebar, once."""
    if "frontend" not in hass.config.components:
        LOGGER.debug("Frontend not loaded, not adding the Aula panel")
        return

    from homeassistant.components import frontend, panel_custom  # noqa: PLC0415

    state = hass.data.setdefault(DATA_FRONTEND, {})
    integration = await async_get_integration(hass, DOMAIN)
    module_url = f"{FRONTEND_STATIC_PATH}/{PANEL_FILE}?v={integration.version}"

    if not state.get("static"):
        await hass.http.async_register_static_paths(
            [
                StaticPathConfig(
                    FRONTEND_STATIC_PATH, str(FRONTEND_DIR), cache_headers=False
                )
            ]
        )
        # Loading the module on every page registers custom:aula-card too.
        frontend.add_extra_js_url(hass, module_url)
        state["static"] = True

    if state.get("panel"):
        return
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL_PATH,
        webcomponent_name=PANEL_COMPONENT,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=module_url,
        require_admin=False,
    )
    state["panel"] = True


@callback
def async_remove_panel(hass: HomeAssistant) -> None:
    """Take the panel out of the sidebar when no account is left."""
    state = hass.data.get(DATA_FRONTEND)
    if not state or not state.get("panel"):
        return
    from homeassistant.components import frontend  # noqa: PLC0415

    frontend.async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
    state["panel"] = False
