"""Custom types for the Aula integration."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Iterator
    from datetime import date

    from aula import AulaApiClient, Profile
    from aula.models import Appointment, EasyIQHomework, LibraryLoan
    from aula.models.meebook_weekplan import MeebookTask
    from aula.models.momo_huskeliste import AssignmentReminder, TeamReminder
    from homeassistant.config_entries import ConfigEntry
    from homeassistant.helpers.update_coordinator import DataUpdateCoordinator

    from .coordinator import (
        AulaAbsenceCoordinator,
        AulaCalendarCoordinator,
        AulaEasyIQCoordinator,
        AulaHuskelistenCoordinator,
        AulaLibraryCoordinator,
        AulaMeebookCoordinator,
        AulaMessagesCoordinator,
        AulaMUTasksCoordinator,
        AulaMUUgeplanCoordinator,
        AulaNotificationsCoordinator,
        AulaPresenceCoordinator,
    )
    from .token_manager import AulaTokenManager

type AulaConfigEntry = ConfigEntry[AulaRuntimeData]


@dataclass
class WidgetContext:
    """Context needed by widget API calls."""

    child_filter: list[str]
    institution_filter: list[str]
    session_uuid: str


@dataclass
class LibraryChildData:
    """Library data for a single child."""

    loans: list[LibraryLoan] = field(default_factory=list)
    longterm_loans: list[LibraryLoan] = field(default_factory=list)
    reservations: list[dict[str, Any]] = field(default_factory=list)


@dataclass
class EasyIQChildData:
    """EasyIQ data for a single child."""

    weekplan: list[Appointment] = field(default_factory=list)
    homework: list[EasyIQHomework] = field(default_factory=list)


@dataclass
class MeebookWeekplanData:
    """Meebook tasks by child; None means next week could not be fetched."""

    current: dict[int, list[MeebookTask]]
    next_week: dict[int, list[MeebookTask]] | None


@dataclass
class HuskelistenChildData:
    """Huskelisten data for a single child."""

    team_reminders: list[TeamReminder] = field(default_factory=list)
    assignment_reminders: list[AssignmentReminder] = field(default_factory=list)


@dataclass
class MessagePreview:
    """A single message shown by the latest-messages sensor."""

    thread_id: str
    subject: str
    sender: str | None
    date: str | None
    unread: bool
    preview: str
    #: Whether the newest message in the thread carries anything attached.
    #: False when the thread's messages could not be fetched, since an
    #: unreadable thread is not evidence of an attachment.
    has_attachments: bool = False


@dataclass
class MessagesData:
    """Inbox data for the active profile."""

    unread_count: int = 0
    messages: list[MessagePreview] = field(default_factory=list)


@dataclass
class AbsencePeriod:
    """Counted presence registrations over one period."""

    key: str
    start: date
    end: date
    days: int = 0
    present: int = 0
    sick: int = 0
    reported_absent: int = 0
    not_present: int = 0

    @property
    def absent(self) -> int:
        """Days the child was registered absent, for any reason."""
        return self.sick + self.reported_absent + self.not_present

    @property
    def percent(self) -> float:
        """Absent days as a share of registered days, in percent."""
        return round(self.absent / self.days * 100, 1) if self.days else 0.0


@dataclass
class AbsenceChildData:
    """A child's absence this school year."""

    school_year: AbsencePeriod
    quarter: AbsencePeriod
    quarters: list[AbsencePeriod] = field(default_factory=list)
    #: (ISO date, status) for every day counted as absent, oldest first.
    absent_days: list[tuple[str, str]] = field(default_factory=list)


@dataclass
class AbsenceData:
    """Absence per child; ``supported`` is False without comego registrations."""

    supported: bool = True
    children: dict[int, AbsenceChildData] = field(default_factory=dict)


@dataclass
class AulaRuntimeData:
    """Runtime data for the Aula integration."""

    client: AulaApiClient
    token_manager: AulaTokenManager
    profile: Profile
    presence_coordinator: AulaPresenceCoordinator
    calendar_coordinator: AulaCalendarCoordinator
    notifications_coordinator: AulaNotificationsCoordinator
    messages_coordinator: AulaMessagesCoordinator
    absence_coordinator: AulaAbsenceCoordinator | None = None
    library_coordinator: AulaLibraryCoordinator | None = None
    mu_tasks_coordinator: AulaMUTasksCoordinator | None = None
    mu_ugeplan_coordinator: AulaMUUgeplanCoordinator | None = None
    easyiq_coordinator: AulaEasyIQCoordinator | None = None
    meebook_coordinator: AulaMeebookCoordinator | None = None
    huskelisten_coordinator: AulaHuskelistenCoordinator | None = None

    @property
    def all_coordinators(self) -> Iterator[DataUpdateCoordinator[Any]]:
        """Yield all active coordinators."""
        for coord in (
            self.presence_coordinator,
            self.calendar_coordinator,
            self.notifications_coordinator,
            self.messages_coordinator,
            self.absence_coordinator,
            self.library_coordinator,
            self.mu_tasks_coordinator,
            self.mu_ugeplan_coordinator,
            self.easyiq_coordinator,
            self.meebook_coordinator,
            self.huskelisten_coordinator,
        ):
            if coord is not None:
                yield coord
