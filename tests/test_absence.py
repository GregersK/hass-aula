"""Tests for absence counting, its sensors, options and websocket command."""

from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING
from unittest.mock import AsyncMock, patch

from aula import AulaRejectedError, HttpRequestError, PresenceState
from aula.models.presence_registration import PresenceRegistration
from homeassistant.data_entry_flow import FlowResultType

from custom_components.hass_aula.const import (
    CONF_ABSENCE_CRITICAL,
    CONF_ABSENCE_WARNING,
    DOMAIN,
    EVENT_ABSENCE,
)
from custom_components.hass_aula.coordinator import (
    _month_ranges,
    compute_absence,
    school_year_start,
)

from .conftest import make_config_entry

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant
    from pytest_homeassistant.common import MockConfigEntry
    from pytest_homeassistant.typing import WebSocketGenerator

TODAY = date(2026, 12, 7)  # a Monday


def _reg(day: str, state: PresenceState, child: int = 1) -> PresenceRegistration:
    return PresenceRegistration(institution_profile_id=child, status=state, date=day)


def test_school_year_start() -> None:
    """School years start on 1 August."""
    assert school_year_start(date(2026, 12, 7)) == date(2026, 8, 1)
    assert school_year_start(date(2027, 3, 1)) == date(2026, 8, 1)
    assert school_year_start(date(2026, 8, 1)) == date(2026, 8, 1)


def test_month_ranges() -> None:
    """Ranges split on month boundaries and end at the end date."""
    assert _month_ranges(date(2026, 11, 15), date(2027, 1, 3)) == [
        (date(2026, 11, 15), date(2026, 11, 30)),
        (date(2026, 12, 1), date(2026, 12, 31)),
        (date(2027, 1, 1), date(2027, 1, 3)),
    ]


def test_compute_absence_counts_and_quarters() -> None:
    """Weekdays count once each, per quarter and for the year."""
    registrations = [
        _reg("2026-09-14", PresenceState.PRESENT),
        _reg("2026-09-15", PresenceState.SICK),
        _reg("2026-09-15", PresenceState.PRESENT),  # second for the day: ignored
        _reg("2026-09-19", PresenceState.SICK),  # Saturday: ignored
        _reg("2026-10-05", PresenceState.REPORTED_ABSENT),
        _reg("2026-10-06", PresenceState.CHECKED_OUT),
        _reg("2026-10-07", PresenceState.NOT_PRESENT),
        _reg("2026-10-08T00:00:00", PresenceState.FIELDTRIP),
        _reg("2026-07-30", PresenceState.SICK),  # last school year: ignored
        _reg("2026-12-07", PresenceState.NOT_PRESENT),  # today, not yet arrived
        _reg("2026-10-09", PresenceState.SICK, child=99),  # not ours
        PresenceRegistration(institution_profile_id=1, status=None, date="2026-10-12"),
        _reg("garbage", PresenceState.SICK),
    ]
    result = compute_absence(registrations, [1, 2], date(2026, 8, 1), TODAY)

    child = result[1]
    assert child.school_year.days == 6
    assert child.school_year.sick == 1
    assert child.school_year.reported_absent == 1
    assert child.school_year.not_present == 1
    assert child.school_year.absent == 3
    assert child.school_year.percent == 50.0
    assert [q.key for q in child.quarters] == ["2026-Q3", "2026-Q4"]
    assert child.quarters[0].start == date(2026, 8, 1)
    assert child.quarters[0].days == 2
    assert child.quarter.key == "2026-Q4"
    assert child.quarter.days == 4
    assert child.quarter.percent == 50.0
    assert child.absent_days == [
        ("2026-09-15", "sick"),
        ("2026-10-05", "reported_absent"),
        ("2026-10-07", "not_present"),
    ]
    assert result[2].school_year.days == 0
    assert result[2].school_year.percent == 0.0


def test_compute_absence_counts_settled_today() -> None:
    """A sick registration today counts straight away."""
    result = compute_absence(
        [_reg("2026-12-07", PresenceState.SICK)], [1], date(2026, 8, 1), TODAY
    )
    assert result[1].quarter.sick == 1


async def _setup(hass: HomeAssistant) -> MockConfigEntry:
    entry = make_config_entry()
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


def _now() -> datetime:
    return datetime(2026, 12, 7, 12, 0, tzinfo=datetime.now().astimezone().tzinfo)


async def test_sensors_and_threshold_event(
    hass: HomeAssistant, mock_aula_client: AsyncMock
) -> None:
    """Sensors show the percentages; crossing a threshold fires once."""
    mock_aula_client.get_presence_registrations = AsyncMock(
        side_effect=lambda _ids, start, _end: (
            [
                _reg("2026-12-01", PresenceState.PRESENT),
                _reg("2026-12-02", PresenceState.PRESENT),
            ]
            if start.month == 12
            else []
        )
    )
    with patch(
        "custom_components.hass_aula.coordinator.dt_util.now", return_value=_now()
    ):
        entry = await _setup(hass)
        coordinator = entry.runtime_data.absence_coordinator
        assert coordinator is not None

        state = hass.states.get("sensor.test_child_absence_this_quarter")
        assert state is not None
        assert state.state == "0.0"
        assert state.attributes["level"] == "ok"
        year = hass.states.get("sensor.test_child_absence_this_school_year")
        assert year is not None
        assert year.attributes["quarters"]["2026-Q4"]["days"] == 2

        events = []
        hass.bus.async_listen(EVENT_ABSENCE, events.append)
        mock_aula_client.get_presence_registrations = AsyncMock(
            side_effect=lambda _ids, start, _end: (
                [
                    _reg("2026-12-01", PresenceState.PRESENT),
                    _reg("2026-12-02", PresenceState.SICK),
                ]
                if start.month == 12
                else []
            )
        )
        await coordinator.async_refresh()
        await hass.async_block_till_done()
        [event] = events
        assert event.data["level"] == "critical"
        assert event.data["percent"] == 50.0
        assert event.data["quarter"] == "2026-Q4"

        await coordinator.async_refresh()
        await hass.async_block_till_done()
        assert len(events) == 1


async def test_unsupported_institution(
    hass: HomeAssistant, mock_aula_client: AsyncMock
) -> None:
    """Without comego registrations the sensors are unavailable, setup still works."""
    mock_aula_client.get_presence_registrations = AsyncMock(
        side_effect=HttpRequestError("no comego", 400)
    )
    entry = await _setup(hass)
    assert entry.runtime_data.absence_coordinator is not None
    data = entry.runtime_data.absence_coordinator.data
    assert data is not None
    assert data.supported is False
    state = hass.states.get("sensor.test_child_absence_this_quarter")
    assert state is not None
    assert state.state == "unavailable"


async def test_rejection_is_not_unsupported(
    hass: HomeAssistant, mock_aula_client: AsyncMock
) -> None:
    """Aula refusing the session is a failure, not a missing module."""
    mock_aula_client.get_presence_registrations = AsyncMock(
        side_effect=AulaRejectedError("denied", 400, code=10)
    )
    entry = await _setup(hass)
    coordinator = entry.runtime_data.absence_coordinator
    assert coordinator is not None
    assert coordinator.data is None
    assert coordinator.last_update_success is False


async def test_options_flow(hass: HomeAssistant, mock_aula_client: AsyncMock) -> None:
    """The thresholds can be changed, warning below critical."""
    entry = await _setup(hass)
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM

    result = await hass.config_entries.options.async_configure(
        result["flow_id"],
        {CONF_ABSENCE_WARNING: 20, CONF_ABSENCE_CRITICAL: 15},
    )
    assert result["errors"] == {"base": "absence_thresholds_order"}

    result = await hass.config_entries.options.async_configure(
        result["flow_id"],
        {CONF_ABSENCE_WARNING: 15, CONF_ABSENCE_CRITICAL: 20},
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    coordinator = entry.runtime_data.absence_coordinator
    assert coordinator is not None
    assert coordinator.thresholds == (15.0, 20.0)
    assert coordinator.level(16) == "warning"
    assert coordinator.level(20) == "critical"


async def test_ws_absence(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mock_aula_client: AsyncMock
) -> None:
    """The panel gets periods, levels and the absent days."""
    mock_aula_client.get_presence_registrations = AsyncMock(
        side_effect=lambda _ids, start, _end: (
            [_reg("2026-12-02", PresenceState.SICK)]
            if start.month == 12
            else []
        )
    )
    with patch(
        "custom_components.hass_aula.coordinator.dt_util.now", return_value=_now()
    ):
        await _setup(hass)
        client = await hass_ws_client(hass)
        await client.send_json_auto_id({"type": f"{DOMAIN}/absence", "refresh": True})
        msg = await client.receive_json()

    assert msg["success"], msg
    result = msg["result"]
    assert result["supported"] is True
    assert result["warning"] == 10.0
    [child] = result["children"]
    assert child["quarter"]["percent"] == 100.0
    assert child["quarter"]["level"] == "critical"
    assert child["absent_days"] == [{"date": "2026-12-02", "status": "sick"}]
