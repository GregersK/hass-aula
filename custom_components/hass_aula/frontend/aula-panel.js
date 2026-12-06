/*
 * Aula for Home Assistant: the sidebar panel (<aula-panel>) and the dashboard
 * card (custom:aula-card). Plain web components, no build step. Everything is
 * read through the hass_aula/* websocket commands; pictures and attachments
 * arrive as signed proxy paths. All text from Aula is escaped before it is
 * put in the page, and message bodies go through ha-markdown, which sanitises.
 */

const DOMAIN = "hass_aula";
const PANEL_PATH = "/aula";
const CHILD_COLORS = ["#3b82f6", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#14b8a6"];
const TABS = ["overview", "messages", "calendar", "presence", "absence", "gallery"];
const TAB_ICONS = {
  overview: "mdi:view-dashboard-outline",
  messages: "mdi:email-outline",
  calendar: "mdi:calendar-month-outline",
  presence: "mdi:account-clock-outline",
  absence: "mdi:chart-bar",
  gallery: "mdi:image-multiple-outline",
};
const REFRESH_MS = 5 * 60 * 1000;

const STRINGS = {
  da: {
    overview: "Overblik", messages: "Beskeder", calendar: "Kalender",
    presence: "Komme/gå", gallery: "Galleri", all: "Alle", refresh: "Opdater",
    loading: "Henter fra Aula…", retry: "Prøv igen", error: "Kunne ikke hente fra Aula",
    no_entries: "Ingen Aula-konto er sat op endnu.",
    unread: "ulæste", unread_one: "ulæst", unread_filter: "Ulæste", all_threads: "Alle",
    older: "Hent ældre beskeder", all_loaded: "Alt fra det seneste halve år er hentet",
    no_threads: "Ingen beskeder", pick_thread: "Vælg en besked",
    mark_read: "Markér som læst", auto_read: "Markér læst når åbnet",
    open_in_aula: "Åbn i Aula", back: "Tilbage", to: "Til", regarding: "Vedr.",
    attachments: "Vedhæftet", sensitive: "Følsom",
    today: "I dag", tomorrow: "I morgen", yesterday: "I går",
    checked_in: "Kom", checked_out: "Gik", planned: "Planlagt", not_planned: "Ikke udfyldt",
    location: "Sted", sleep: "Sov", vacation: "Ferie/fri", next_events: "Kommende",
    no_events: "Intet i kalenderen", latest_messages: "Seneste beskeder",
    posts: "Opslag", notifications: "Notifikationer", no_posts: "Ingen opslag",
    no_notifications: "Ingen notifikationer", important: "Vigtigt", comments: "kommentarer",
    show_more: "Vis mere", show_less: "Vis mindre",
    week: "Uge", prev: "Forrige", next: "Næste", this_week: "I dag",
    teacher: "Lærer", substitute: "Vikar", arrives: "Kommer", leaves: "Går",
    activity: "Aktivitet", comment: "Kommentar", edit: "Ret", save: "Gem", cancel: "Annuller",
    saving: "Gemmer…", saved: "Gemt i Aula", pickup_by: "Hvem henter",
    window_end: "Senest gå", repeat: "Gentag", pickup_people: "Må hente",
    albums: "Albums", pictures_of: "Billeder af", only_mine: "Kun mine børn",
    pictures: "billeder", no_albums: "Ingen albums", no_media: "Ingen billeder",
    load_more: "Hent flere", download: "Hent", close: "Luk", open_panel: "Åbn Aula",
    updated: "Opdateret", group: "Gruppe", plan_14: "De næste to uger",
    absence: "Fravær", this_quarter: "Dette kvartal", school_year: "Skoleåret",
    quarters: "Kvartaler", absent_days: "Fraværsdage", of_days: "af", registered_days: "registrerede dage",
    sick_days: "Syg", off_days: "Ferie/fri", not_present_days: "Ikke mødt", no_absence: "Intet fravær registreret",
    absence_unsupported: "Institutionen bruger ikke komme/gå, så der er ingen registreringer at tælle fravær fra.",
    absence_note: "Tallene bygger på komme/gå-registreringer (SFO/børnehave), ikke nødvendigvis skolens egen fraværsregistrering, og Aula skelner ikke mellem lovligt og ulovligt fravær. Grænserne kan ændres under integrationens indstillinger.",
    warning_at: "Advarsel", critical_at: "Kritisk", days_short: "dage",
  },
  en: {
    overview: "Overview", messages: "Messages", calendar: "Calendar",
    presence: "Check-in/out", gallery: "Gallery", all: "All", refresh: "Refresh",
    loading: "Fetching from Aula…", retry: "Try again", error: "Could not fetch from Aula",
    no_entries: "No Aula account is set up yet.",
    unread: "unread", unread_one: "unread", unread_filter: "Unread", all_threads: "All",
    older: "Load older messages", all_loaded: "Everything from the last six months is loaded",
    no_threads: "No messages", pick_thread: "Pick a message",
    mark_read: "Mark as read", auto_read: "Mark read when opened",
    open_in_aula: "Open in Aula", back: "Back", to: "To", regarding: "Re.",
    attachments: "Attachments", sensitive: "Sensitive",
    today: "Today", tomorrow: "Tomorrow", yesterday: "Yesterday",
    checked_in: "In", checked_out: "Out", planned: "Planned", not_planned: "Not filled in",
    location: "Location", sleep: "Slept", vacation: "Holiday/off", next_events: "Coming up",
    no_events: "Nothing in the calendar", latest_messages: "Latest messages",
    posts: "Posts", notifications: "Notifications", no_posts: "No posts",
    no_notifications: "No notifications", important: "Important", comments: "comments",
    show_more: "Show more", show_less: "Show less",
    week: "Week", prev: "Previous", next: "Next", this_week: "Today",
    teacher: "Teacher", substitute: "Substitute", arrives: "Arrives", leaves: "Leaves",
    activity: "Activity", comment: "Comment", edit: "Edit", save: "Save", cancel: "Cancel",
    saving: "Saving…", saved: "Saved in Aula", pickup_by: "Picked up by",
    window_end: "Leave by", repeat: "Repeat", pickup_people: "May pick up",
    albums: "Albums", pictures_of: "Pictures of", only_mine: "Only my children",
    pictures: "pictures", no_albums: "No albums", no_media: "No pictures",
    load_more: "Load more", download: "Download", close: "Close", open_panel: "Open Aula",
    updated: "Updated", group: "Group", plan_14: "The next two weeks",
    absence: "Absence", this_quarter: "This quarter", school_year: "School year",
    quarters: "Quarters", absent_days: "Days absent", of_days: "of", registered_days: "registered days",
    sick_days: "Sick", off_days: "Holiday/off", not_present_days: "Not present", no_absence: "No absence registered",
    absence_unsupported: "The institution does not use check-in/out, so there are no registrations to count absence from.",
    absence_note: "Figures come from check-in/out registrations (after-school care/daycare), not necessarily the school's own absence records, and Aula does not tell lawful from unlawful absence. The thresholds can be changed in the integration's options.",
    warning_at: "Warning", critical_at: "Critical", days_short: "days",
  },
};

const STATUS = {
  present: { da: "Til stede", en: "Present", color: "#10b981", icon: "mdi:check-circle" },
  checked_out: { da: "Gået", en: "Checked out", color: "#64748b", icon: "mdi:home-import-outline" },
  not_present: { da: "Ikke kommet", en: "Not arrived", color: "#f59e0b", icon: "mdi:clock-outline" },
  not_arrived: { da: "Ikke mødt", en: "Not arrived", color: "#f59e0b", icon: "mdi:clock-alert-outline" },
  sick: { da: "Syg", en: "Sick", color: "#ef4444", icon: "mdi:emoticon-sick-outline" },
  reported_absent: { da: "Ferie/fri", en: "Holiday/off", color: "#8b5cf6", icon: "mdi:beach" },
  fieldtrip: { da: "På tur", en: "Field trip", color: "#0ea5e9", icon: "mdi:bus" },
  sleeping: { da: "Sover", en: "Sleeping", color: "#6366f1", icon: "mdi:sleep" },
  spare_time_activity: { da: "Til aktivitet", en: "At activity", color: "#14b8a6", icon: "mdi:run" },
  physical_placement: { da: "Fysisk placering", en: "Placement", color: "#0ea5e9", icon: "mdi:map-marker" },
};

const ACTIVITIES = {
  picked_up_by: { da: "Hentes af", en: "Picked up by", needsWith: true },
  self_decider: { da: "Selvbestemmer", en: "Self-decider", needsWith: false },
  send_home: { da: "Sendes hjem", en: "Sent home", needsWith: false },
  go_home_with: { da: "Går hjem med", en: "Goes home with", needsWith: true },
  drop_off_time: { da: "Kun afleveringstid", en: "Drop-off time only", needsWith: false },
};
const REPEATS = {
  never: { da: "Aldrig", en: "Never" },
  weekly: { da: "Hver uge", en: "Weekly" },
  every_2_weeks: { da: "Hver anden uge", en: "Every 2 weeks" },
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const safeUrl = (url) =>
  typeof url === "string" && (/^https?:\/\//i.test(url) || url.startsWith("/")) ? url : "";
const linkify = (text) =>
  esc(text).replace(
    /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g,
    (m) => `<a href="${m}" target="_blank" rel="noopener noreferrer">${m}</a>`
  );
const initials = (name) =>
  String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

function ymdAdd(ymd, days) {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}
function ymdWeekday(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Monday = 0
}
function isoWeek(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + 3 - ((date.getUTCDay() + 6) % 7));
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((date - firstThursday) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

const loadedMarkdown = (() => {
  let promise;
  return () => {
    if (customElements.get("ha-markdown")) return Promise.resolve();
    if (!promise) {
      promise = (async () => {
        try {
          const helpers = await window.loadCardHelpers?.();
          await helpers?.createCardElement({ type: "markdown", content: " " });
          await Promise.race([
            customElements.whenDefined("ha-markdown"),
            new Promise((r) => setTimeout(r, 5000)),
          ]);
        } catch (_err) {
          /* plain text fallback */
        }
      })();
    }
    return promise;
  };
})();

// ---------------------------------------------------------------------------
// The shared view
// ---------------------------------------------------------------------------

class AulaView extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._narrow = false;
    this.mode = "panel";
    this.config = {};
    this.s = {
      info: null,
      entryId: null,
      tab: "overview",
      child: "all",
      overview: null,
      threads: null,
      threadFilter: "all",
      threadDays: null,
      threadsComplete: true,
      thread: null, // { id, subject, data }
      calStart: null,
      calendar: null,
      presence: null,
      absence: null,
      edit: null, // { childId, date, form }
      gallery: { albums: null, more: false, index: 0, album: null, media: null, childId: null, onlyMine: false },
      lightbox: null, // { items, index }
      expanded: new Set(),
      loading: new Set(),
      errors: {},
      notice: null,
    };
    this._booted = false;
    this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
    this.shadowRoot.addEventListener("change", (ev) => this._onChange(ev));
    this.shadowRoot.addEventListener("input", (ev) => this._onInput(ev));
    this._onKey = (ev) => this._onKeydown(ev);
    this._onVisible = () => {
      if (document.visibilityState === "visible") this._refreshCurrent(false);
    };
  }

  // -- Home Assistant hooks ---------------------------------------------------

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._boot();
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) menu.hass = hass;
  }
  get hass() {
    return this._hass;
  }
  set narrow(value) {
    if (this._narrow !== value) {
      this._narrow = value;
      if (this._booted) this.render();
    }
  }

  connectedCallback() {
    window.addEventListener("keydown", this._onKey);
    document.addEventListener("visibilitychange", this._onVisible);
    this._timer = setInterval(() => this._refreshCurrent(false), REFRESH_MS);
    if (this._booted) this.render();
  }
  disconnectedCallback() {
    window.removeEventListener("keydown", this._onKey);
    document.removeEventListener("visibilitychange", this._onVisible);
    clearInterval(this._timer);
  }

  // -- Text and formatting ----------------------------------------------------

  get lang() {
    const l = (this._hass?.locale?.language || this._hass?.language || "da").toLowerCase();
    return l.startsWith("da") || l.startsWith("nb") || l.startsWith("nn") ? "da" : "en";
  }
  get locale() {
    return this._hass?.locale?.language || this._hass?.language || "da";
  }
  get tz() {
    return this._hass?.config?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
  t(key) {
    return STRINGS[this.lang][key] ?? STRINGS.en[key] ?? key;
  }
  label(table, key) {
    const entry = table[key];
    return entry ? entry[this.lang] : key || "";
  }
  today() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: this.tz }).format(new Date());
  }
  ymdOf(iso) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: this.tz }).format(new Date(iso));
  }
  time(iso) {
    if (!iso) return "";
    return new Intl.DateTimeFormat(this.locale, { hour: "2-digit", minute: "2-digit", timeZone: this.tz }).format(new Date(iso));
  }
  dayName(ymd, style = "long") {
    const today = this.today();
    if (ymd === today) return this.t("today");
    if (ymd === ymdAdd(today, 1)) return this.t("tomorrow");
    if (ymd === ymdAdd(today, -1)) return this.t("yesterday");
    const [y, m, d] = ymd.split("-").map(Number);
    const name = new Intl.DateTimeFormat(this.locale, { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  shortDate(ymd) {
    const [y, m, d] = ymd.split("-").map(Number);
    return new Intl.DateTimeFormat(this.locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
  }
  when(iso) {
    if (!iso) return "";
    const ymd = this.ymdOf(iso);
    const today = this.today();
    if (ymd === today) return this.time(iso);
    if (ymd === ymdAdd(today, -1)) return `${this.t("yesterday")} ${this.time(iso)}`;
    if (ymd > ymdAdd(today, -7)) return `${this.dayName(ymd, "short")} ${this.time(iso)}`;
    return this.shortDate(ymd);
  }

  // -- Data -------------------------------------------------------------------

  get entry() {
    return this.s.info?.entries.find((e) => e.entry_id === this.s.entryId) || null;
  }
  get children() {
    return this.entry?.children || [];
  }
  childColor(id) {
    const index = this.children.findIndex((c) => c.id === id);
    return CHILD_COLORS[(index < 0 ? 0 : index) % CHILD_COLORS.length];
  }
  childById(id) {
    return this.children.find((c) => c.id === id);
  }
  shown(list) {
    return this.s.child === "all" ? list : list.filter((c) => (c.id ?? c) === this.s.child);
  }

  async ws(type, data = {}) {
    const msg = { type: `${DOMAIN}/${type}`, ...data };
    if (this.s.entryId && type !== "info") msg.entry_id = this.s.entryId;
    return this._hass.callWS(msg);
  }

  async load(key, fn) {
    this.s.loading.add(key);
    delete this.s.errors[key];
    this.render();
    try {
      await fn();
    } catch (err) {
      this.s.errors[key] = err?.message || String(err);
      // eslint-disable-next-line no-console
      console.warn("Aula:", key, err);
    } finally {
      this.s.loading.delete(key);
      this.render();
    }
  }

  async _boot() {
    this._booted = true;
    try {
      const stored = JSON.parse(localStorage.getItem("aula-panel") || "{}");
      this.s.autoRead = stored.autoRead !== false;
      if (this.mode === "panel" && TABS.includes(stored.tab)) this.s.tab = stored.tab;
    } catch (_err) {
      this.s.autoRead = true;
    }
    if (this.mode === "card") this.s.tab = this.config.view || "overview";
    loadedMarkdown().then(() => this.render());
    await this.load("info", async () => {
      this.s.info = await this.ws("info");
      const entries = this.s.info.entries;
      const wanted = this.config.entry_id;
      this.s.entryId = (entries.find((e) => e.entry_id === wanted) || entries[0])?.entry_id || null;
      if (this.config.child) {
        const match = this.children.find(
          (c) => String(c.id) === String(this.config.child) || c.first_name.toLowerCase() === String(this.config.child).toLowerCase()
        );
        if (match) this.s.child = match.id;
      }
    });
    if (this.s.entryId) this._openTab(this.s.tab);
  }

  _persist() {
    try {
      localStorage.setItem("aula-panel", JSON.stringify({ tab: this.s.tab, autoRead: this.s.autoRead }));
    } catch (_err) {
      /* storage may be unavailable */
    }
  }

  _openTab(tab) {
    this.s.tab = tab;
    if (this.mode === "panel") this._persist();
    const s = this.s;
    if (tab === "overview" && !s.overview) this.loadOverview(false);
    if (tab === "messages" && !s.threads && this.mode === "panel") this.loadThreads();
    if (tab === "calendar" && !s.calendar) this.loadCalendar(s.calStart || this._monday(this.today()));
    if (tab === "presence" && !s.presence) this.loadPresence();
    if (tab === "absence" && !s.absence) this.loadAbsence(false);
    if (tab === "gallery" && !s.gallery.albums && !s.gallery.childId) this.loadGallery(0);
    if (tab === "messages" && !s.overview) {
      if (this.mode === "card") this.loadOverview(false);
      else this.loadOverview(false, true);
    }
    this.render();
  }

  _refreshCurrent(force) {
    if (!this._hass || !this.s.entryId || !this.isConnected) return;
    const tab = this.s.tab;
    if (tab === "overview") this.loadOverview(force);
    else if (tab === "messages" && this.mode === "card") this.loadOverview(force);
    else if (tab === "messages") {
      this.loadThreads(this.s.threadDays);
      if (this.s.thread) this.loadThread(this.s.thread.id, this.s.thread.subject, false);
    } else if (tab === "calendar") this.loadCalendar(this.s.calStart);
    else if (tab === "presence") this.loadPresence();
    else if (tab === "absence") this.loadAbsence(force);
    else if (tab === "gallery") {
      if (this.s.gallery.album) this.loadAlbum(this.s.gallery.album);
      else if (this.s.gallery.childId) this.loadChildMedia(this.s.gallery.childId);
      else this.loadGallery(0);
    }
  }

  _monday(ymd) {
    return ymdAdd(ymd, -ymdWeekday(ymd));
  }

  loadOverview(refresh, quiet = false) {
    const run = async () => {
      this.s.overview = await this.ws("overview", { refresh });
    };
    return quiet ? run().then(() => this.render()).catch(() => {}) : this.load("overview", run);
  }
  loadThreads(days = null) {
    return this.load("threads", async () => {
      const data = { filter: this.s.threadFilter };
      if (days) data.days = days;
      const res = await this.ws("threads", data);
      this.s.threads = res.threads;
      this.s.threadDays = days;
      this.s.threadsComplete = res.complete;
    });
  }
  loadThread(id, subject, markRead = true) {
    this.s.thread = { id: String(id), subject, data: this.s.thread?.id === String(id) ? this.s.thread.data : null };
    return this.load("thread", async () => {
      const data = await this.ws("thread", { thread_id: String(id) });
      if (this.s.thread?.id !== String(id)) return;
      this.s.thread.data = data;
      if (markRead && this.s.autoRead && this._isUnread(id)) await this.markRead(id, true);
    });
  }
  _isUnread(id) {
    const thread = this.s.threads?.find((t) => String(t.thread_id) === String(id));
    if (thread) return thread.is_read === false;
    const preview = this.s.overview?.messages.latest.find((p) => String(p.thread_id) === String(id));
    return !!preview?.unread;
  }
  async markRead(id, quiet = false) {
    try {
      await this.ws("mark_read", { thread_id: String(id) });
      this.s.threads?.forEach((t) => {
        if (String(t.thread_id) === String(id)) t.is_read = true;
      });
      const ov = this.s.overview;
      if (ov) {
        ov.messages.latest.forEach((p) => {
          if (String(p.thread_id) === String(id) && p.unread) {
            p.unread = false;
            ov.messages.unread = Math.max(0, ov.messages.unread - 1);
          }
        });
      }
    } catch (err) {
      if (!quiet) this.s.errors.thread = err?.message || String(err);
    }
    this.render();
  }
  loadCalendar(start) {
    this.s.calStart = start;
    return this.load("calendar", async () => {
      const res = await this.ws("calendar", { start, end: ymdAdd(start, 6) });
      if (this.s.calStart === start) this.s.calendar = res;
    });
  }
  loadPresence() {
    return this.load("presence", async () => {
      const start = this.today();
      this.s.presence = await this.ws("presence", { start, end: ymdAdd(start, 13) });
    });
  }
  loadAbsence(refresh) {
    return this.load("absence", async () => {
      this.s.absence = await this.ws("absence", { refresh });
    });
  }
  loadGallery(index) {
    const g = this.s.gallery;
    g.album = null;
    g.childId = null;
    return this.load("gallery", async () => {
      const res = await this.ws("gallery", { index, limit: 24 });
      g.albums = index === 0 ? res.albums : [...(g.albums || []), ...res.albums];
      g.index = index;
      g.more = res.more;
    });
  }
  loadAlbum(album) {
    const g = this.s.gallery;
    g.album = album;
    g.childId = null;
    g.media = null;
    return this.load("media", async () => {
      const res = await this.ws("album", { album_id: album.id });
      if (g.album?.id === album.id) g.media = res.media;
    });
  }
  loadChildMedia(childId) {
    const g = this.s.gallery;
    g.album = null;
    g.childId = childId;
    g.media = null;
    return this.load("media", async () => {
      const res = await this.ws("child_media", { child_id: childId, limit: 120 });
      if (g.childId === childId) g.media = res.media;
    });
  }

  async savePlan() {
    const edit = this.s.edit;
    if (!edit) return;
    const child = this.childById(edit.childId);
    const f = edit.form;
    const data = {
      date: edit.date,
      entry_time: f.entry_time,
      exit_time: f.exit_time,
      activity_type: f.activity,
      repeat: f.repeat || "never",
    };
    if (ACTIVITIES[f.activity]?.needsWith || f.exit_with) data.exit_with = f.exit_with || "";
    if (f.comment) data.comment = f.comment;
    if (f.activity === "self_decider" && f.window_end) data.self_decider_end_time = f.window_end;
    edit.saving = true;
    edit.error = null;
    this.render();
    try {
      if (!child?.device_id) throw new Error("No device for child");
      await this._hass.callService(DOMAIN, "update_presence", data, { device_id: child.device_id });
      this.s.edit = null;
      this.s.notice = this.t("saved");
      setTimeout(() => {
        this.s.notice = null;
        this.render();
      }, 3000);
      await this.loadPresence();
      this.s.overview = null;
    } catch (err) {
      edit.saving = false;
      edit.error = err?.message || String(err);
      this.render();
    }
  }

  // -- Events -----------------------------------------------------------------

  _onClick(ev) {
    const el = ev.target.closest("[data-action]");
    if (!el || !this.shadowRoot.contains(el)) return;
    const a = el.dataset.action;
    const v = el.dataset.value;
    const s = this.s;
    switch (a) {
      case "tab":
        if (this.mode === "card") {
          history.pushState(null, "", PANEL_PATH);
          window.dispatchEvent(new CustomEvent("location-changed"));
        } else this._openTab(v);
        break;
      case "child":
        s.child = v === "all" ? "all" : Number(v);
        this.render();
        break;
      case "refresh":
        this._refreshCurrent(true);
        break;
      case "retry":
        this._refreshCurrent(false);
        break;
      case "open-panel":
        history.pushState(null, "", PANEL_PATH);
        window.dispatchEvent(new CustomEvent("location-changed"));
        break;
      case "thread":
        if (this.mode === "card") {
          history.pushState(null, "", PANEL_PATH);
          window.dispatchEvent(new CustomEvent("location-changed"));
          return;
        }
        if (s.tab !== "messages") this._openTab("messages");
        this.loadThread(v, el.dataset.subject || "");
        break;
      case "close-thread":
        s.thread = null;
        this.render();
        break;
      case "thread-filter":
        s.threadFilter = v;
        this.loadThreads(s.threadDays);
        break;
      case "older":
        this.loadThreads(180);
        break;
      case "mark-read":
        this.markRead(v);
        break;
      case "auto-read":
        s.autoRead = !s.autoRead;
        this._persist();
        this.render();
        break;
      case "toggle":
        s.expanded.has(v) ? s.expanded.delete(v) : s.expanded.add(v);
        this.render();
        break;
      case "cal-prev":
        this.loadCalendar(ymdAdd(s.calStart, -7));
        break;
      case "cal-next":
        this.loadCalendar(ymdAdd(s.calStart, 7));
        break;
      case "cal-today":
        this.loadCalendar(this._monday(this.today()));
        break;
      case "edit-plan": {
        const [childId, date] = v.split("|");
        const child = s.presence?.children.find((c) => c.id === Number(childId));
        const day = child?.plan.find((d) => d.date === date) || {};
        s.edit = {
          childId: Number(childId),
          date,
          form: {
            entry_time: day.entry_time || "08:00",
            exit_time: day.exit_time || "15:00",
            activity: day.activity || "picked_up_by",
            exit_with: day.exit_with || "",
            comment: day.comment || "",
            window_end: day.self_decider_end || "",
            repeat: "never",
          },
        };
        this.render();
        break;
      }
      case "cancel-plan":
        s.edit = null;
        this.render();
        break;
      case "save-plan":
        this.savePlan();
        break;
      case "gallery-albums":
        this.loadGallery(0);
        break;
      case "gallery-child":
        this.loadChildMedia(Number(v));
        break;
      case "album": {
        const album = s.gallery.albums?.find((x) => String(x.id) === v);
        if (album) this.loadAlbum(album);
        break;
      }
      case "gallery-more":
        this.loadGallery(s.gallery.index + 24);
        break;
      case "only-mine":
        s.gallery.onlyMine = !s.gallery.onlyMine;
        this.render();
        break;
      case "media": {
        const items = this._visibleMedia();
        const index = items.findIndex((m) => String(m.id) === v);
        if (index >= 0) s.lightbox = { items, index };
        this.render();
        break;
      }
      case "attachment-image": {
        const [scope, idx] = v.split("|");
        const items = this._attachmentImages(scope);
        s.lightbox = { items, index: Number(idx) || 0 };
        this.render();
        break;
      }
      case "lb-close":
        if (ev.target === el || el.tagName === "BUTTON") {
          s.lightbox = null;
          this.render();
        }
        break;
      case "lb-prev":
        this._step(-1);
        break;
      case "lb-next":
        this._step(1);
        break;
      default:
        break;
    }
  }

  _onChange(ev) {
    const el = ev.target;
    if (el.dataset.action === "entry") {
      this.s.entryId = el.value;
      Object.assign(this.s, { overview: null, threads: null, thread: null, calendar: null, presence: null, absence: null, child: "all" });
      this.s.gallery = { albums: null, more: false, index: 0, album: null, media: null, childId: null, onlyMine: false };
      this._openTab(this.s.tab);
    }
    if (el.dataset.field) this._onInput(ev);
  }
  _onInput(ev) {
    const el = ev.target;
    const field = el.dataset.field;
    if (!field || !this.s.edit) return;
    this.s.edit.form[field] = el.value;
    if (field === "activity") this.render();
  }
  _onKeydown(ev) {
    if (!this.s.lightbox) return;
    if (ev.key === "Escape") {
      this.s.lightbox = null;
      this.render();
    } else if (ev.key === "ArrowLeft") this._step(-1);
    else if (ev.key === "ArrowRight") this._step(1);
  }
  _step(delta) {
    const lb = this.s.lightbox;
    if (!lb) return;
    lb.index = (lb.index + delta + lb.items.length) % lb.items.length;
    this.render();
  }

  _visibleMedia() {
    const g = this.s.gallery;
    let media = g.media || [];
    if (g.onlyMine && g.album) {
      const ids = new Set(this.children.map((c) => c.id));
      const names = this.children.map((c) => c.first_name.toLowerCase());
      media = media.filter((m) =>
        m.tags.some((t) => ids.has(t.id) || names.some((n) => n && t.name.toLowerCase().startsWith(n)))
      );
    }
    return media;
  }
  _attachmentImages(scope) {
    const source = scope.startsWith("post:")
      ? this.s.overview?.posts?.find((p) => `post:${p.id}` === scope)?.attachments || []
      : (this.s.thread?.data?.messages || []).find((m) => `msg:${m.id}` === scope)?.attachments || [];
    return source
      .filter((a) => a.thumbnail || (a.type === "image" && a.url))
      .map((a) => ({ id: a.id, type: a.type, large: a.url || a.thumbnail, url: a.url, title: a.name, tags: [] }));
  }

  // -- Rendering --------------------------------------------------------------

  render() {
    if (!this._hass) return;
    const scrolls = {};
    this.shadowRoot.querySelectorAll("[data-scroll]").forEach((el) => {
      scrolls[el.dataset.scroll] = el.scrollTop;
    });
    const focused = this.shadowRoot.activeElement?.dataset?.field;

    this.shadowRoot.innerHTML = `<style>${STYLES}</style>${
      this.mode === "panel" ? this._renderPanel() : this._renderCard()
    }${this._renderLightbox()}`;

    this.shadowRoot.querySelectorAll("[data-scroll]").forEach((el) => {
      if (scrolls[el.dataset.scroll]) el.scrollTop = scrolls[el.dataset.scroll];
    });
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) {
      menu.hass = this._hass;
      menu.narrow = this._narrow;
    }
    this.shadowRoot.querySelectorAll("[data-md]").forEach((el) => {
      const text = this._markdown[Number(el.dataset.md)] ?? "";
      if (customElements.get("ha-markdown")) {
        const md = document.createElement("ha-markdown");
        md.breaks = true;
        md.content = text;
        el.replaceWith(md);
      }
    });
    if (focused) this.shadowRoot.querySelector(`[data-field="${focused}"]`)?.focus();
  }

  md(markdown, text) {
    // Markdown is handed to ha-markdown after render; until it is defined, or
    // if it never is, the plain text is shown with links made clickable.
    this._markdown.push(markdown || text || "");
    return `<div class="md" data-md="${this._markdown.length - 1}">${linkify(text || markdown || "")}</div>`;
  }

  _renderPanel() {
    this._markdown = [];
    const s = this.s;
    const unread = s.overview?.messages.unread || 0;
    const entries = s.info?.entries || [];
    const busy = [...s.loading].length > 0;
    return `
      <div class="panel">
        <header class="toolbar">
          ${this._narrow ? "<ha-menu-button></ha-menu-button>" : ""}
          <div class="title"><ha-icon icon="mdi:school"></ha-icon> Aula
            ${entries.length > 1 ? `<select data-action="entry">${entries
              .map((e) => `<option value="${esc(e.entry_id)}" ${e.entry_id === s.entryId ? "selected" : ""}>${esc(e.title)}</option>`)
              .join("")}</select>` : this.entry ? `<span class="sub">${esc(this.entry.profile_name)}</span>` : ""}
          </div>
          <button class="icon-btn ${busy ? "spin" : ""}" data-action="refresh" title="${esc(this.t("refresh"))}"><ha-icon icon="mdi:refresh"></ha-icon></button>
        </header>
        <nav class="tabs">
          ${TABS.map(
            (tab) => `<button class="tab ${s.tab === tab ? "active" : ""}" data-action="tab" data-value="${tab}">
              <ha-icon icon="${TAB_ICONS[tab]}"></ha-icon><span>${esc(this.t(tab))}</span>
              ${tab === "messages" && unread ? `<span class="badge">${unread}</span>` : ""}
            </button>`
          ).join("")}
        </nav>
        ${this.children.length > 1 && s.tab !== "gallery" ? this._renderChildChips() : ""}
        ${s.notice ? `<div class="notice">${esc(s.notice)}</div>` : ""}
        <main class="content ${s.tab}" data-scroll="main">${this._renderTab()}</main>
      </div>`;
  }

  _renderCard() {
    this._markdown = [];
    const s = this.s;
    const title = this.config.title ?? "Aula";
    return `<ha-card>
      <div class="card-head">
        <div class="title"><ha-icon icon="mdi:school"></ha-icon> ${esc(title)}</div>
        <button class="link-btn" data-action="open-panel">${esc(this.t("open_panel"))} <ha-icon icon="mdi:chevron-right"></ha-icon></button>
      </div>
      <div class="card-body">${s.info && !s.entryId ? `<p class="muted">${esc(this.t("no_entries"))}</p>` : this._renderTab(true)}</div>
    </ha-card>`;
  }

  _renderChildChips() {
    const s = this.s;
    return `<div class="chips">
      <button class="chip ${s.child === "all" ? "on" : ""}" data-action="child" data-value="all">${esc(this.t("all"))}</button>
      ${this.children
        .map(
          (c) => `<button class="chip ${s.child === c.id ? "on" : ""}" data-action="child" data-value="${c.id}" style="--c:${this.childColor(c.id)}">
            <span class="dot"></span>${esc(c.first_name)}</button>`
        )
        .join("")}
    </div>`;
  }

  _status(key, err, empty) {
    if (this.s.errors[key])
      return `<div class="state error"><ha-icon icon="mdi:alert-circle-outline"></ha-icon><div>${esc(this.t("error"))}<small>${esc(this.s.errors[key])}</small></div><button class="btn" data-action="retry">${esc(this.t("retry"))}</button></div>`;
    if (this.s.loading.has(key) && empty)
      return `<div class="state"><div class="spinner"></div>${esc(this.t("loading"))}</div>`;
    return "";
  }

  _renderTab(compact = false) {
    const s = this.s;
    if (s.errors.info) return this._status("info", true, true);
    if (!s.info) return this._status("info", false, true);
    if (!s.entryId) return `<div class="state">${esc(this.t("no_entries"))}</div>`;
    switch (s.tab) {
      case "messages":
        return compact ? this._renderOverview(true, "messages") : this._renderMessages();
      case "calendar":
        return this._renderCalendar(compact);
      case "presence":
        return this._renderPresence(compact);
      case "absence":
        return this._renderAbsence(compact);
      case "gallery":
        return this._renderGallery(compact);
      default:
        return this._renderOverview(compact);
    }
  }

  // -- Overview ---------------------------------------------------------------

  _avatar(child, size = 44) {
    const color = this.childColor(child.id);
    const pic = safeUrl(child.picture);
    return `<span class="avatar" style="--c:${color};width:${size}px;height:${size}px">${
      pic ? `<img src="${esc(pic)}" alt="" loading="lazy" onerror="this.remove()">` : ""
    }<span>${esc(initials(child.name))}</span></span>`;
  }

  _presenceLines(p, planToday) {
    if (!p) return `<div class="muted">–</div>`;
    const bits = [];
    if (p.check_in) bits.push(`<span><ha-icon icon="mdi:login"></ha-icon>${esc(this.t("checked_in"))} <b>${esc(p.check_in)}</b></span>`);
    if (p.check_out) bits.push(`<span><ha-icon icon="mdi:logout"></ha-icon>${esc(this.t("checked_out"))} <b>${esc(p.check_out)}</b></span>`);
    const entry = p.entry_time || planToday?.entry_time;
    const exit = p.exit_time || planToday?.exit_time;
    const withWho = p.exit_with || planToday?.exit_with;
    const lines = [];
    if (bits.length) lines.push(`<div class="times">${bits.join("")}</div>`);
    if (entry || exit) {
      const win = p.self_decider_start && p.self_decider_end ? ` (${esc(p.self_decider_start)}–${esc(p.self_decider_end)})` : "";
      lines.push(`<div class="plan-line"><ha-icon icon="mdi:calendar-clock"></ha-icon>${esc(this.t("planned"))} ${esc(entry || "?")}–${esc(exit || "?")}${win}${
        withWho ? ` · ${esc(this.label(ACTIVITIES, planToday?.activity || "picked_up_by"))} <b>${esc(withWho)}</b>` : ""
      }</div>`);
    }
    if (p.location) lines.push(`<div class="plan-line"><ha-icon icon="mdi:map-marker-outline"></ha-icon>${esc(p.location)}</div>`);
    if (p.sleep?.length)
      lines.push(`<div class="plan-line"><ha-icon icon="mdi:sleep"></ha-icon>${esc(this.t("sleep"))} ${p.sleep
        .map((x) => `${esc(x.start || "?")}–${esc(x.end || "…")}`)
        .join(", ")}</div>`);
    if (p.comment) lines.push(`<div class="plan-line"><ha-icon icon="mdi:comment-outline"></ha-icon>${esc(p.comment)}</div>`);
    return lines.join("");
  }

  _statusPill(status) {
    const meta = STATUS[status] || { color: "#94a3b8", icon: "mdi:help-circle-outline" };
    return `<span class="pill" style="--c:${meta.color}"><ha-icon icon="${meta.icon}"></ha-icon>${esc(this.label(STATUS, status) || "–")}</span>`;
  }

  _renderOverview(compact, only = null) {
    const ov = this.s.overview;
    if (!ov) return this._status("overview", false, true);
    const today = this.today();
    const children = this.shown(ov.children);
    const childCards = children
      .map((c) => {
        const planToday = c.plan.find((d) => d.date === today);
        const events = c.events.slice(0, compact ? 2 : 4);
        return `<section class="card child-card" style="--c:${this.childColor(c.id)}">
          <div class="child-head">
            ${this._avatar(c)}
            <div class="grow"><div class="name">${esc(c.name)}</div>
              <div class="muted small">${esc(c.presence?.group || c.institution || "")}</div></div>
            ${this._statusPill(c.presence?.status)}
          </div>
          ${this._presenceLines(c.presence, planToday)}
          ${events.length ? `<div class="mini-events">${events
            .map((e) => {
              const ymd = this.ymdOf(e.start);
              return `<div class="mini-event"><span class="when">${esc(ymd === today ? this.time(e.start) : `${this.dayName(ymd, "short")} ${this.time(e.start)}`)}</span><span class="what">${esc(e.title)}</span>${
                e.substitutes.length ? `<span class="tag warn">${esc(this.t("substitute"))}</span>` : ""
              }</div>`;
            })
            .join("")}</div>` : ""}
        </section>`;
      })
      .join("");

    const messages = ov.messages.latest
      .map(
        (m) => `<button class="row ${m.unread ? "unread" : ""}" data-action="thread" data-value="${esc(m.thread_id)}" data-subject="${esc(m.subject)}">
          <span class="row-main"><span class="row-title">${m.unread ? '<span class="unread-dot"></span>' : ""}${esc(m.subject)}</span>
          <span class="row-sub">${m.sender ? `<b>${esc(m.sender)}</b> · ` : ""}${esc(m.preview)}</span></span>
          <span class="row-meta">${esc(this.when(m.date))}${m.has_attachments ? '<ha-icon icon="mdi:paperclip"></ha-icon>' : ""}</span>
        </button>`
      )
      .join("");
    const messagesCard = `<section class="card">
      <h2><ha-icon icon="mdi:email-outline"></ha-icon>${esc(this.t("latest_messages"))}
        ${ov.messages.unread ? `<span class="badge">${ov.messages.unread} ${esc(ov.messages.unread === 1 ? this.t("unread_one") : this.t("unread"))}</span>` : ""}</h2>
      ${messages || `<p class="muted">${esc(this.t("no_threads"))}</p>`}
    </section>`;

    if (only === "messages") return messagesCard;
    if (compact) return `<div class="compact">${childCards}${messagesCard}</div>`;

    const posts =
      ov.posts === null
        ? `<p class="muted">${esc(this.t("error"))}</p>`
        : ov.posts.length
        ? ov.posts.map((p) => this._renderPost(p)).join("")
        : `<p class="muted">${esc(this.t("no_posts"))}</p>`;
    const notifications = ov.notifications.length
      ? ov.notifications
          .slice(0, 8)
          .map(
            (n) => `<div class="notif"><ha-icon icon="${this._moduleIcon(n.module)}"></ha-icon><div class="grow">
              <div>${esc(n.title)}</div><div class="muted small">${n.child ? `${esc(n.child)} · ` : ""}${esc(this.when(n.created_at))}</div></div>
              ${safeUrl(n.web_url) ? `<a class="icon-link" href="${esc(n.web_url)}" target="_blank" rel="noopener"><ha-icon icon="mdi:open-in-new"></ha-icon></a>` : ""}</div>`
          )
          .join("")
      : `<p class="muted">${esc(this.t("no_notifications"))}</p>`;

    return `
      ${this._status("overview", false, false)}
      <div class="overview-grid">
        <div class="col">${childCards}</div>
        <div class="col">${messagesCard}
          <section class="card"><h2><ha-icon icon="mdi:bell-outline"></ha-icon>${esc(this.t("notifications"))}${
            ov.notification_count ? `<span class="badge">${ov.notification_count}</span>` : ""
          }</h2>${notifications}</section>
        </div>
        <div class="col"><section class="card"><h2><ha-icon icon="mdi:bulletin-board"></ha-icon>${esc(this.t("posts"))}</h2>${posts}</section></div>
      </div>
      <div class="muted small footer">${esc(this.t("updated"))} ${esc(this.time(ov.updated))}</div>`;
  }

  _moduleIcon(module) {
    const m = String(module || "").toLowerCase();
    if (m.startsWith("mess")) return "mdi:email-outline";
    if (m.includes("calendar")) return "mdi:calendar";
    if (m.includes("gallery") || m.includes("album")) return "mdi:image-outline";
    if (m.includes("post")) return "mdi:bulletin-board";
    if (m.includes("presence")) return "mdi:account-clock-outline";
    return "mdi:bell-outline";
  }

  _renderPost(p) {
    const key = `post:${p.id}`;
    const open = this.s.expanded.has(key);
    const long = (p.text || "").length > 280;
    return `<article class="post ${p.important ? "important" : ""}">
      <div class="post-head"><div class="grow"><div class="row-title">${p.important ? `<span class="tag warn">${esc(this.t("important"))}</span>` : ""}${esc(p.title)}</div>
        <div class="muted small">${esc(p.author || "")}${p.groups.length ? ` · ${esc(p.groups.slice(0, 3).join(", "))}` : ""} · ${esc(this.when(p.timestamp))}</div></div>
        ${safeUrl(p.web_url) ? `<a class="icon-link" href="${esc(p.web_url)}" target="_blank" rel="noopener" title="${esc(this.t("open_in_aula"))}"><ha-icon icon="mdi:open-in-new"></ha-icon></a>` : ""}
      </div>
      <div class="post-body ${open || !long ? "" : "clamp"}">${this.md(p.markdown, p.text)}</div>
      ${long ? `<button class="link-btn" data-action="toggle" data-value="${esc(key)}">${esc(open ? this.t("show_less") : this.t("show_more"))}</button>` : ""}
      ${this._renderAttachments(p.attachments, key)}
    </article>`;
  }

  _renderAttachments(list, scope) {
    if (!list?.length) return "";
    let imageIndex = 0;
    const images = [];
    const files = [];
    for (const a of list) {
      if (a.thumbnail || (a.type === "image" && a.url)) {
        images.push(`<button class="thumb" data-action="attachment-image" data-value="${esc(scope)}|${imageIndex}">
          <img src="${esc(safeUrl(a.thumbnail || a.url))}" alt="${esc(a.name)}" loading="lazy">${a.type === "video" ? '<ha-icon class="play" icon="mdi:play-circle"></ha-icon>' : ""}</button>`);
        imageIndex += 1;
      } else {
        const url = safeUrl(a.url);
        const icon = a.type === "link" ? "mdi:link-variant" : a.type === "document" ? "mdi:file-lock-outline" : "mdi:file-outline";
        files.push(
          url
            ? `<a class="file" href="${esc(url)}" target="_blank" rel="noopener"><ha-icon icon="${icon}"></ha-icon>${esc(a.name || url)}</a>`
            : `<span class="file disabled"><ha-icon icon="${icon}"></ha-icon>${esc(a.name)}</span>`
        );
      }
    }
    return `<div class="attachments">${images.length ? `<div class="thumbs">${images.join("")}</div>` : ""}${files.join("")}</div>`;
  }

  // -- Messages ---------------------------------------------------------------

  _renderMessages() {
    const s = this.s;
    const twoPane = !this._narrow && this.offsetWidth > 900;
    const showList = twoPane || !s.thread;
    const showThread = twoPane || !!s.thread;
    let threads = s.threads || [];
    if (s.child !== "all") {
      const child = this.childById(s.child);
      const first = child?.first_name.toLowerCase();
      threads = threads.filter((t) => !t.children.length || t.children.some((n) => n.toLowerCase().startsWith(first)));
    }
    const list = `<div class="thread-list" data-scroll="threads">
      <div class="seg">
        <button class="${s.threadFilter === "all" ? "on" : ""}" data-action="thread-filter" data-value="all">${esc(this.t("all_threads"))}</button>
        <button class="${s.threadFilter === "unread" ? "on" : ""}" data-action="thread-filter" data-value="unread">${esc(this.t("unread_filter"))}</button>
      </div>
      ${this._status("threads", false, !s.threads)}
      ${threads
        .map(
          (t) => `<button class="row ${t.is_read === false ? "unread" : ""} ${s.thread?.id === String(t.thread_id) ? "selected" : ""}" data-action="thread" data-value="${esc(t.thread_id)}" data-subject="${esc(t.subject)}">
            <span class="row-main"><span class="row-title">${t.is_read === false ? '<span class="unread-dot"></span>' : ""}${t.is_sensitive ? '<ha-icon icon="mdi:shield-lock-outline"></ha-icon>' : ""}${esc(t.subject)}</span>
            <span class="row-sub">${esc(t.preview)}</span>
            ${t.children.length ? `<span class="row-children">${t.children.map((n) => `<span class="tag">${esc(n)}</span>`).join("")}</span>` : ""}</span>
            <span class="row-meta">${esc(this.when(t.last_updated))}</span>
          </button>`
        )
        .join("")}
      ${s.threads && !threads.length ? `<p class="muted pad">${esc(this.t("no_threads"))}</p>` : ""}
      ${s.threads ? (s.threadDays ? (s.threadsComplete ? `<p class="muted small pad">${esc(this.t("all_loaded"))}</p>` : "") : `<button class="btn ghost full" data-action="older">${esc(this.t("older"))}</button>`) : ""}
    </div>`;
    return `<div class="messages ${twoPane ? "two" : "one"}">${showList ? list : ""}${showThread ? this._renderThread(twoPane) : ""}</div>`;
  }

  _renderThread(twoPane) {
    const s = this.s;
    if (!s.thread) return `<div class="thread empty"><ha-icon icon="mdi:email-open-outline"></ha-icon><p class="muted">${esc(this.t("pick_thread"))}</p></div>`;
    const meta = s.threads?.find((t) => String(t.thread_id) === s.thread.id);
    const data = s.thread.data;
    const unread = this._isUnread(s.thread.id);
    const messages = data?.messages || [];
    const me = this.entry?.profile_name;
    return `<div class="thread" data-scroll="thread">
      <div class="thread-head">
        ${twoPane ? "" : `<button class="icon-btn" data-action="close-thread" title="${esc(this.t("back"))}"><ha-icon icon="mdi:arrow-left"></ha-icon></button>`}
        <div class="grow"><h2>${esc(s.thread.subject || meta?.subject || "")}</h2>
          ${meta?.recipients?.length ? `<div class="muted small">${esc(this.t("to"))}: ${esc(meta.recipients.slice(0, 6).join(", "))}${meta.recipient_count > 6 ? ` +${meta.recipient_count - 6}` : ""}</div>` : ""}
          ${meta?.children?.length ? `<div class="muted small">${esc(this.t("regarding"))}: ${esc(meta.children.join(", "))}</div>` : ""}
        </div>
        ${unread ? `<button class="btn ghost" data-action="mark-read" data-value="${esc(s.thread.id)}"><ha-icon icon="mdi:email-open-outline"></ha-icon>${esc(this.t("mark_read"))}</button>` : ""}
        ${safeUrl(meta?.web_url) ? `<a class="icon-link" href="${esc(meta.web_url)}" target="_blank" rel="noopener" title="${esc(this.t("open_in_aula"))}"><ha-icon icon="mdi:open-in-new"></ha-icon></a>` : ""}
      </div>
      <label class="switch small"><input type="checkbox" data-action="auto-read" ${s.autoRead ? "checked" : ""}> ${esc(this.t("auto_read"))}</label>
      ${this._status("thread", false, !data)}
      <div class="bubbles">
        ${messages
          .map((m) => {
            const mine = me && m.sender && m.sender === me;
            return `<div class="bubble ${mine ? "mine" : ""}">
              <div class="bubble-head"><span class="avatar small" style="--c:${mine ? "var(--primary-color)" : "#94a3b8"}"><span>${esc(initials(m.sender))}</span></span>
                <b>${esc(m.sender || "")}</b><span class="muted small">${esc(this.when(m.sent_at))}</span></div>
              ${this.md(m.markdown, m.text)}
              ${this._renderAttachments(m.attachments, `msg:${m.id}`)}
            </div>`;
          })
          .join("")}
      </div>
    </div>`;
  }

  // -- Calendar ---------------------------------------------------------------

  _renderCalendar(compact) {
    const s = this.s;
    const start = s.calStart || this._monday(this.today());
    const cal = s.calendar;
    const today = this.today();
    const days = Array.from({ length: 7 }, (_, i) => ymdAdd(start, i));
    const children = cal ? this.shown(cal.children) : [];
    const byDay = Object.fromEntries(days.map((d) => [d, { events: [], plans: [] }]));
    for (const child of children) {
      for (const e of child.events) {
        const ymd = this.ymdOf(e.start);
        if (byDay[ymd]) byDay[ymd].events.push({ ...e, childId: child.id });
      }
      for (const p of child.plan) if (byDay[p.date]) byDay[p.date].plans.push({ ...p, childId: child.id });
    }
    // Events shared by several children are listed once, with every child's colour.
    for (const d of days) {
      const merged = new Map();
      for (const e of byDay[d].events) {
        const key = `${e.id}|${e.start}`;
        if (merged.has(key)) merged.get(key).childIds.push(e.childId);
        else merged.set(key, { ...e, childIds: [e.childId] });
      }
      byDay[d].events = [...merged.values()].sort((a, b) => a.start.localeCompare(b.start));
    }
    const visible = days.filter((d, i) => i < 5 || byDay[d].events.length || byDay[d].plans.some((p) => p.entry_time));
    const columns = this._narrow || compact || this.offsetWidth < 760 ? "list" : "grid";
    return `
      <div class="cal-nav">
        <button class="icon-btn" data-action="cal-prev" title="${esc(this.t("prev"))}"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
        <button class="btn ghost" data-action="cal-today">${esc(this.t("this_week"))}</button>
        <button class="icon-btn" data-action="cal-next" title="${esc(this.t("next"))}"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
        <div class="grow cal-title">${esc(this.t("week"))} ${isoWeek(start)} · ${esc(this.shortDate(start))} – ${esc(this.shortDate(ymdAdd(start, 6)))}</div>
      </div>
      ${this._status("calendar", false, !cal)}
      ${cal ? `<div class="cal ${columns}" style="--days:${visible.length}">${visible
        .map((d) => {
          const day = byDay[d];
          const plans = day.plans
            .filter((p) => p.entry_time || p.exit_time || p.vacation)
            .map(
              (p) => `<div class="plan-chip" style="--c:${this.childColor(p.childId)}"><span class="dot"></span>${esc(this.childById(p.childId)?.first_name || "")} ${
                p.vacation ? esc(this.t("vacation")) : `${esc(p.entry_time || "?")}–${esc(p.self_decider_end || p.exit_time || "?")}`
              }</div>`
            )
            .join("");
          const events = day.events
            .map(
              (e) => `<div class="event" style="--c:${this.childColor(e.childIds[0])}">
                <div class="event-time">${esc(this.time(e.start))}–${esc(this.time(e.end))}${e.childIds.length > 1 || s.child === "all" ? `<span class="dots">${e.childIds.map((id) => `<span class="dot" style="--c:${this.childColor(id)}"></span>`).join("")}</span>` : ""}</div>
                <div class="event-title">${esc(e.title)}</div>
                ${e.location || e.teachers.length ? `<div class="muted small">${esc([e.location, e.teachers.join(", ")].filter(Boolean).join(" · "))}</div>` : ""}
                ${e.substitutes.length ? `<div class="tag warn">${esc(this.t("substitute"))}: ${esc(e.substitutes.join(", "))}</div>` : ""}
              </div>`
            )
            .join("");
          return `<div class="day ${d === today ? "today" : ""}">
            <div class="day-head"><span>${esc(this.dayName(d, columns === "grid" ? "short" : "long"))}</span><span class="muted">${esc(this.shortDate(d))}</span></div>
            ${plans}${events || `<div class="muted small empty-day">${esc(this.t("no_events"))}</div>`}
          </div>`;
        })
        .join("")}</div>` : ""}`;
  }

  // -- Presence ---------------------------------------------------------------

  _renderPresence(compact) {
    const s = this.s;
    const pr = s.presence;
    if (!pr) return this._status("presence", false, true);
    const today = this.today();
    const workdays = [];
    for (let d = pr.start; d <= pr.end; d = ymdAdd(d, 1)) if (ymdWeekday(d) < 5) workdays.push(d);
    return `${this._status("presence", false, false)}<div class="presence-grid">${this.shown(pr.children)
      .map((c) => {
        const child = this.childById(c.id) || c;
        const planByDate = Object.fromEntries(c.plan.map((p) => [p.date, p]));
        const dates = [...new Set([...workdays, ...c.plan.map((p) => p.date)])].sort().slice(0, compact ? 5 : 14);
        const rows = dates
          .map((d) => {
            const p = planByDate[d] || {};
            const editing = s.edit && s.edit.childId === c.id && s.edit.date === d;
            if (editing) return this._renderPlanForm(c, d);
            const selfDecider = p.activity === "self_decider";
            const activity = p.activity && !p.vacation ? this.label(ACTIVITIES, p.activity) : "";
            // For a self-decider, exit_time opens the window the child may leave in.
            const leave = selfDecider ? p.self_decider_end || p.exit_time : p.exit_time;
            const win = selfDecider && p.self_decider_start ? ` ${p.self_decider_start}–${p.self_decider_end || ""}` : "";
            return `<div class="plan-row ${d === today ? "today" : ""} ${p.vacation ? "vacation" : ""}">
              <div class="plan-date"><b>${esc(this.dayName(d, "short"))}</b><span class="muted small">${esc(this.shortDate(d))}</span></div>
              <div class="plan-times">${p.vacation ? `<span class="tag">${esc(this.t("vacation"))}</span>` : p.entry_time || leave ? `<b>${esc(p.entry_time || "?")}</b> – <b>${esc(leave || "?")}</b>` : `<span class="muted">${esc(this.t("not_planned"))}</span>`}</div>
              <div class="plan-what grow">${activity ? `${esc(activity)}${esc(win)}${p.exit_with ? ` <b>${esc(p.exit_with)}</b>` : ""}` : ""}${p.comment ? `<div class="muted small">${esc(p.comment)}</div>` : ""}</div>
              ${compact || !child.device_id ? "" : `<button class="icon-btn" data-action="edit-plan" data-value="${c.id}|${d}" title="${esc(this.t("edit"))}"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>`}
            </div>`;
          })
          .join("");
        return `<section class="card child-card" style="--c:${this.childColor(c.id)}">
          <div class="child-head">${this._avatar(child)}<div class="grow"><div class="name">${esc(child.name || "")}</div>
            <div class="muted small">${esc(c.presence?.group || child.institution || "")}</div></div>${this._statusPill(c.presence?.status)}</div>
          ${this._presenceLines(c.presence, planByDate[today])}
          ${c.pickup.length && !compact ? `<div class="plan-line muted"><ha-icon icon="mdi:account-group-outline"></ha-icon>${esc(this.t("pickup_people"))}: ${esc(c.pickup.join(", "))}</div>` : ""}
          <h3>${esc(this.t("plan_14"))}</h3>
          <div class="plan-list">${rows}</div>
        </section>`;
      })
      .join("")}</div>`;
  }

  _renderPlanForm(c, d) {
    const e = this.s.edit;
    const f = e.form;
    const needsWith = ACTIVITIES[f.activity]?.needsWith;
    const listId = `pickup-${c.id}`;
    return `<div class="plan-form">
      <div class="plan-date"><b>${esc(this.dayName(d, "short"))}</b><span class="muted small">${esc(this.shortDate(d))}</span></div>
      <div class="form-grid">
        <label>${esc(this.t("arrives"))}<input type="time" data-field="entry_time" value="${esc(f.entry_time)}"></label>
        <label>${esc(this.t("leaves"))}<input type="time" data-field="exit_time" value="${esc(f.exit_time)}"></label>
        <label>${esc(this.t("activity"))}<select data-field="activity">${Object.keys(ACTIVITIES)
          .map((k) => `<option value="${k}" ${k === f.activity ? "selected" : ""}>${esc(this.label(ACTIVITIES, k))}</option>`)
          .join("")}</select></label>
        ${needsWith ? `<label>${esc(this.t("pickup_by"))}<input list="${listId}" data-field="exit_with" value="${esc(f.exit_with)}"><datalist id="${listId}">${c.pickup
          .map((n) => `<option value="${esc(n)}"></option>`)
          .join("")}</datalist></label>` : ""}
        ${f.activity === "self_decider" ? `<label>${esc(this.t("window_end"))}<input type="time" data-field="window_end" value="${esc(f.window_end)}"></label>` : ""}
        <label>${esc(this.t("repeat"))}<select data-field="repeat">${Object.keys(REPEATS)
          .map((k) => `<option value="${k}" ${k === f.repeat ? "selected" : ""}>${esc(this.label(REPEATS, k))}</option>`)
          .join("")}</select></label>
        <label class="span2">${esc(this.t("comment"))}<input type="text" data-field="comment" maxlength="250" value="${esc(f.comment)}"></label>
      </div>
      ${e.error ? `<div class="state error small">${esc(e.error)}</div>` : ""}
      <div class="form-actions"><button class="btn ghost" data-action="cancel-plan">${esc(this.t("cancel"))}</button>
        <button class="btn" data-action="save-plan" ${e.saving ? "disabled" : ""}>${esc(e.saving ? this.t("saving") : this.t("save"))}</button></div>
    </div>`;
  }

  // -- Absence ----------------------------------------------------------------

  _levelColor(level) {
    return level === "critical" ? "var(--error-color, #db4437)" : level === "warning" ? "var(--warning-color, #ffa600)" : "var(--success-color, #43a047)";
  }

  _quarterLabel(key) {
    const [year, q] = key.split("-Q");
    return `${q}. ${this.lang === "da" ? "kvt." : "qtr."} ${year}`;
  }

  _renderAbsence(compact) {
    const ab = this.s.absence;
    if (!ab) return this._status("absence", false, true);
    if (!ab.supported) return `${this._status("absence", false, false)}<div class="state">${esc(this.t("absence_unsupported"))}</div>`;
    const scaleMax = Math.max(ab.critical * 1.5, 25, ...ab.children.flatMap((c) => c.quarters.map((q) => q.percent)));
    const pos = (v) => `${Math.min(100, (v / scaleMax) * 100)}%`;
    const statusLabel = { sick: this.t("sick_days"), reported_absent: this.t("off_days"), not_present: this.t("not_present_days"), not_arrived: this.t("not_present_days") };
    const statusColor = { sick: "#ef4444", reported_absent: "#8b5cf6", not_present: "#f59e0b", not_arrived: "#f59e0b" };
    const cards = this.shown(ab.children)
      .map((c) => {
        const child = this.childById(c.id) || { id: c.id, name: "", first_name: "" };
        const q = c.quarter;
        const y = c.school_year;
        const big = (period, label) => `<div class="stat">
            <div class="stat-value" style="color:${this._levelColor(period.level)}">${esc(period.percent.toLocaleString(this.locale, { maximumFractionDigits: 1 }))} %</div>
            <div class="stat-label">${esc(label)}</div>
            <div class="muted small">${period.absent} ${esc(this.t("of_days"))} ${period.days} ${esc(this.t("registered_days"))}</div>
          </div>`;
        const bars = c.quarters
          .map(
            (p) => `<div class="qbar">
              <div class="qbar-label">${esc(this._quarterLabel(p.key))}</div>
              <div class="qbar-track">
                <div class="qbar-fill" style="width:${pos(p.percent)};background:${this._levelColor(p.level)}"></div>
                <div class="qbar-mark warn" style="left:${pos(ab.warning)}"></div>
                <div class="qbar-mark crit" style="left:${pos(ab.critical)}"></div>
              </div>
              <div class="qbar-value">${esc(p.percent.toLocaleString(this.locale, { maximumFractionDigits: 1 }))} %<span class="muted small"> · ${p.absent}/${p.days}</span></div>
            </div>`
          )
          .join("");
        const days = [...c.absent_days].reverse();
        const dayChips = days
          .slice(0, compact ? 8 : 200)
          .map(
            (d) => `<span class="day-chip" style="--c:${statusColor[d.status] || "#94a3b8"}" title="${esc(statusLabel[d.status] || d.status)}">${esc(this.shortDate(d.date))}</span>`
          )
          .join("");
        return `<section class="card child-card" style="--c:${this.childColor(c.id)}">
          <div class="child-head">${this._avatar(child)}<div class="grow"><div class="name">${esc(child.name)}</div>
            <div class="muted small">${esc(child.institution || "")}</div></div></div>
          <div class="stats">${big(q, this.t("this_quarter"))}${big(y, this.t("school_year"))}</div>
          <div class="breakdown">
            <span><span class="dot" style="--c:#ef4444"></span>${esc(this.t("sick_days"))} <b>${y.sick}</b></span>
            <span><span class="dot" style="--c:#8b5cf6"></span>${esc(this.t("off_days"))} <b>${y.reported_absent}</b></span>
            <span><span class="dot" style="--c:#f59e0b"></span>${esc(this.t("not_present_days"))} <b>${y.not_present}</b></span>
          </div>
          ${compact ? "" : `<h3>${esc(this.t("quarters"))}</h3>${bars}
          <div class="legend muted small"><span><i class="mark warn"></i>${esc(this.t("warning_at"))} ${ab.warning} %</span><span><i class="mark crit"></i>${esc(this.t("critical_at"))} ${ab.critical} %</span></div>`}
          <h3>${esc(this.t("absent_days"))}</h3>
          ${dayChips ? `<div class="day-chips">${dayChips}</div>` : `<p class="muted">${esc(this.t("no_absence"))}</p>`}
        </section>`;
      })
      .join("");
    return `${this._status("absence", false, false)}<div class="presence-grid">${cards}</div>${compact ? "" : `<p class="muted small note">${esc(this.t("absence_note"))}</p>`}`;
  }

  // -- Gallery ----------------------------------------------------------------

  _renderGallery(compact) {
    const g = this.s.gallery;
    const chips = `<div class="chips">
      <button class="chip ${!g.childId ? "on" : ""}" data-action="gallery-albums"><ha-icon icon="mdi:image-album"></ha-icon>${esc(this.t("albums"))}</button>
      ${this.children
        .map(
          (c) => `<button class="chip ${g.childId === c.id ? "on" : ""}" data-action="gallery-child" data-value="${c.id}" style="--c:${this.childColor(c.id)}"><span class="dot"></span>${esc(this.t("pictures_of"))} ${esc(c.first_name)}</button>`
        )
        .join("")}
    </div>`;
    if (g.album || g.childId) {
      const media = this._visibleMedia();
      const title = g.album ? g.album.title : `${this.t("pictures_of")} ${this.childById(g.childId)?.first_name || ""}`;
      return `${compact ? "" : chips}<div class="album-head">
          <button class="icon-btn" data-action="gallery-albums" title="${esc(this.t("back"))}"><ha-icon icon="mdi:arrow-left"></ha-icon></button>
          <div class="grow"><h2>${esc(title)}</h2>${g.album?.description ? `<div class="muted small">${esc(g.album.description)}</div>` : ""}</div>
          ${g.album ? `<label class="switch small"><input type="checkbox" data-action="only-mine" ${g.onlyMine ? "checked" : ""}> ${esc(this.t("only_mine"))}</label>` : ""}
        </div>
        ${this._status("media", false, !g.media)}
        ${g.media ? (media.length ? `<div class="media-grid">${media
          .map(
            (m) => `<button class="media" data-action="media" data-value="${esc(m.id)}"><img src="${esc(safeUrl(m.thumbnail || m.large))}" alt="${esc(m.title || "")}" loading="lazy">${
              m.type === "video" ? '<ha-icon class="play" icon="mdi:play-circle"></ha-icon>' : ""
            }</button>`
          )
          .join("")}</div>` : `<p class="muted">${esc(this.t("no_media"))}</p>`) : ""}`;
    }
    const albums = g.albums || [];
    return `${compact ? "" : chips}${this._status("gallery", false, !g.albums)}
      <div class="album-grid ${compact ? "compact" : ""}">${albums
        .slice(0, compact ? 4 : albums.length)
        .map(
          (a) => `<button class="album" data-action="album" data-value="${esc(a.id)}">
            <div class="cover cover-${Math.min(a.thumbnails.length, 4)}">${a.thumbnails
              .map((u) => `<img src="${esc(safeUrl(u))}" alt="" loading="lazy">`)
              .join("") || '<ha-icon icon="mdi:image-outline"></ha-icon>'}</div>
            <div class="album-info"><div class="row-title">${esc(a.title)}</div>
            <div class="muted small">${a.created ? esc(this.shortDate(a.created.slice(0, 10))) : ""}${a.count ? ` · ${a.count} ${esc(this.t("pictures"))}` : ""}</div>
            ${a.groups.length ? `<div class="muted small ellipsis">${esc(a.groups.join(", "))}</div>` : ""}</div>
          </button>`
        )
        .join("")}</div>
      ${g.albums && !albums.length ? `<p class="muted">${esc(this.t("no_albums"))}</p>` : ""}
      ${g.more && !compact ? `<button class="btn ghost full" data-action="gallery-more">${esc(this.t("load_more"))}</button>` : ""}`;
  }

  _renderLightbox() {
    const lb = this.s.lightbox;
    if (!lb) return "";
    const m = lb.items[lb.index];
    if (!m) return "";
    const src = safeUrl(m.large || m.thumbnail);
    const full = safeUrl(m.url);
    const body =
      m.type === "video" && full
        ? `<video src="${esc(full)}" poster="${esc(src)}" controls autoplay playsinline></video>`
        : `<img src="${esc(src)}" alt="${esc(m.title || "")}">`;
    return `<div class="lightbox" data-action="lb-close">
      <div class="lb-top"><span class="muted">${lb.index + 1} / ${lb.items.length}</span>
        ${full ? `<a class="icon-link" href="${esc(full)}" target="_blank" rel="noopener" title="${esc(this.t("download"))}"><ha-icon icon="mdi:download"></ha-icon></a>` : ""}
        <button class="icon-btn" data-action="lb-close" title="${esc(this.t("close"))}"><ha-icon icon="mdi:close"></ha-icon></button></div>
      ${lb.items.length > 1 ? `<button class="lb-nav prev" data-action="lb-prev"><ha-icon icon="mdi:chevron-left"></ha-icon></button>` : ""}
      <div class="lb-media">${body}</div>
      ${lb.items.length > 1 ? `<button class="lb-nav next" data-action="lb-next"><ha-icon icon="mdi:chevron-right"></ha-icon></button>` : ""}
      ${m.title || m.description || m.tags?.length ? `<div class="lb-caption">${esc(m.title || "")}${m.description ? ` – ${esc(m.description)}` : ""}${
        m.tags?.length ? `<div>${m.tags.map((t) => `<span class="tag">${esc(t.name)}</span>`).join("")}</div>` : ""
      }</div>` : ""}
    </div>`;
  }
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const STYLES = `
:host { display:block; color:var(--primary-text-color); font-family:var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, sans-serif)); --gap:16px; --radius:var(--ha-card-border-radius, 12px); --card-bg:var(--ha-card-background, var(--card-background-color, #fff)); --line:var(--divider-color, rgba(0,0,0,.12)); }
* { box-sizing:border-box; }
ha-icon { --mdc-icon-size:18px; flex:none; }
button { font:inherit; color:inherit; background:none; border:0; cursor:pointer; text-align:left; padding:0; }
a { color:var(--primary-color); }
.muted { color:var(--secondary-text-color); }
.small { font-size:.85em; }
.grow { flex:1; min-width:0; }
.ellipsis { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pad { padding:12px 16px; }

.panel { display:flex; flex-direction:column; height:100vh; background:var(--primary-background-color); }
.toolbar { display:flex; align-items:center; gap:8px; height:var(--header-height, 56px); padding:0 12px 0 16px; background:var(--app-header-background-color, var(--primary-color)); color:var(--app-header-text-color, #fff); flex:none; }
.toolbar .title { flex:1; display:flex; align-items:center; gap:8px; font-size:20px; font-weight:500; min-width:0; }
.toolbar .title ha-icon { --mdc-icon-size:24px; }
.toolbar .sub { font-size:14px; opacity:.8; font-weight:400; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.toolbar select { background:transparent; color:inherit; border:1px solid rgba(255,255,255,.4); border-radius:8px; padding:4px 8px; font:inherit; font-size:14px; }
.toolbar select option { color:#000; }
.icon-btn { display:inline-flex; align-items:center; justify-content:center; width:40px; height:40px; border-radius:50%; flex:none; }
.icon-btn:hover { background:rgba(127,127,127,.15); }
.icon-btn ha-icon { --mdc-icon-size:22px; }
.spin ha-icon { animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }

.tabs { display:flex; gap:4px; padding:0 8px; background:var(--app-header-background-color, var(--primary-color)); color:var(--app-header-text-color, #fff); overflow-x:auto; flex:none; scrollbar-width:none; }
.tab { position:relative; display:flex; align-items:center; gap:6px; padding:10px 14px 12px; opacity:.75; white-space:nowrap; border-bottom:3px solid transparent; }
.tab.active { opacity:1; border-bottom-color:currentColor; font-weight:500; }
.tab .badge { background:var(--error-color, #db4437); color:#fff; }

.chips { display:flex; gap:8px; padding:12px var(--gap) 0; flex-wrap:wrap; }
.chip { display:inline-flex; align-items:center; gap:6px; padding:6px 12px; border-radius:999px; border:1px solid var(--line); background:var(--card-bg); font-size:14px; }
.chip.on { border-color:var(--c, var(--primary-color)); background:color-mix(in srgb, var(--c, var(--primary-color)) 14%, var(--card-bg)); font-weight:500; }
.dot { display:inline-block; width:10px; height:10px; border-radius:50%; background:var(--c, var(--primary-color)); flex:none; }
.notice { margin:12px var(--gap) 0; padding:10px 14px; border-radius:10px; background:color-mix(in srgb, var(--success-color, #43a047) 18%, var(--card-bg)); }

.content { flex:1; overflow-y:auto; padding:var(--gap); }
.content .chips { padding:0 0 4px; }
.content.messages { overflow:hidden; display:flex; flex-direction:column; }
.footer { text-align:center; padding:12px; }

.card { background:var(--card-bg); border-radius:var(--radius); box-shadow:var(--ha-card-box-shadow, none); border:var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--line)); padding:16px; margin-bottom:var(--gap); }
.card h2 { display:flex; align-items:center; gap:8px; margin:0 0 8px; font-size:16px; font-weight:500; }
.card h3 { margin:16px 0 6px; font-size:13px; font-weight:500; text-transform:uppercase; letter-spacing:.04em; color:var(--secondary-text-color); }
.badge { display:inline-flex; align-items:center; justify-content:center; min-width:20px; height:20px; padding:0 6px; border-radius:10px; background:var(--primary-color); color:var(--text-primary-color, #fff); font-size:12px; font-weight:500; }
.card h2 .badge { margin-left:auto; }

.overview-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(320px, 1fr)); gap:0 var(--gap); align-items:start; }
.child-card { border-top:4px solid var(--c); }
.child-head { display:flex; align-items:center; gap:12px; margin-bottom:10px; }
.child-head .name { font-size:17px; font-weight:500; }
.avatar { position:relative; display:inline-flex; align-items:center; justify-content:center; border-radius:50%; background:color-mix(in srgb, var(--c) 22%, var(--card-bg)); color:var(--c); font-weight:600; overflow:hidden; flex:none; }
.avatar img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
.avatar.small { width:28px; height:28px; font-size:11px; }
.pill { display:inline-flex; align-items:center; gap:6px; padding:5px 12px; border-radius:999px; background:color-mix(in srgb, var(--c) 16%, var(--card-bg)); color:var(--c); font-weight:600; font-size:14px; white-space:nowrap; }
.times { display:flex; gap:16px; flex-wrap:wrap; margin:4px 0 6px; font-size:15px; }
.times span, .plan-line { display:flex; align-items:center; gap:6px; }
.plan-line { margin:4px 0; font-size:14px; }
.plan-line ha-icon, .times ha-icon { color:var(--secondary-text-color); }
.mini-events { margin-top:10px; border-top:1px solid var(--line); padding-top:8px; }
.mini-event { display:flex; gap:10px; align-items:baseline; padding:3px 0; font-size:14px; }
.mini-event .when { color:var(--secondary-text-color); min-width:112px; font-variant-numeric:tabular-nums; }
.mini-event .what { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.tag { display:inline-block; padding:1px 8px; border-radius:6px; background:rgba(127,127,127,.15); font-size:12px; margin-right:4px; white-space:nowrap; }
.tag.warn { background:color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--card-bg)); }

.row { display:flex; width:100%; gap:12px; align-items:flex-start; padding:10px 8px; border-radius:10px; }
.row:hover, .row.selected { background:rgba(127,127,127,.1); }
.row-main { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
.row-title { display:flex; align-items:center; gap:6px; font-weight:500; overflow:hidden; text-overflow:ellipsis; }
.row.unread .row-title { font-weight:700; }
.row-sub { color:var(--secondary-text-color); font-size:14px; overflow:hidden; text-overflow:ellipsis; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; }
.row-children { margin-top:2px; }
.row-meta { display:flex; align-items:center; gap:4px; color:var(--secondary-text-color); font-size:13px; white-space:nowrap; }
.unread-dot { width:8px; height:8px; border-radius:50%; background:var(--primary-color); flex:none; }
.notif { display:flex; gap:10px; align-items:flex-start; padding:8px 0; border-bottom:1px solid var(--line); font-size:14px; }
.notif:last-child { border-bottom:0; }
.notif > ha-icon { color:var(--secondary-text-color); margin-top:2px; }
.icon-link { display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:50%; color:var(--secondary-text-color); flex:none; }
.icon-link:hover { background:rgba(127,127,127,.15); }

.post { padding:12px 0; border-bottom:1px solid var(--line); }
.post:last-child { border-bottom:0; }
.post.important { border-left:3px solid var(--warning-color, #ffa600); padding-left:12px; }
.post-head { display:flex; gap:8px; align-items:flex-start; margin-bottom:6px; }
.post-body.clamp { max-height:7.5em; overflow:hidden; -webkit-mask-image:linear-gradient(#000 60%, transparent); mask-image:linear-gradient(#000 60%, transparent); }
.md { white-space:pre-wrap; overflow-wrap:anywhere; }
ha-markdown { display:block; overflow-wrap:anywhere; }
.link-btn { display:inline-flex; align-items:center; gap:2px; color:var(--primary-color); font-weight:500; font-size:14px; padding:4px 0; }

.attachments { display:flex; flex-direction:column; gap:6px; margin-top:8px; }
.thumbs { display:flex; gap:6px; flex-wrap:wrap; }
.thumb { position:relative; width:96px; height:96px; border-radius:8px; overflow:hidden; background:rgba(127,127,127,.12); }
.thumb img, .media img { width:100%; height:100%; object-fit:cover; display:block; }
.play { position:absolute; inset:0; margin:auto; --mdc-icon-size:40px; color:#fff; filter:drop-shadow(0 1px 3px rgba(0,0,0,.6)); width:40px; height:40px; }
.file { display:inline-flex; align-items:center; gap:8px; padding:8px 12px; border-radius:8px; background:rgba(127,127,127,.1); text-decoration:none; color:inherit; font-size:14px; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.file.disabled { opacity:.6; }

.messages { display:flex; gap:var(--gap); flex:1; min-height:0; }
.thread-list { overflow-y:auto; background:var(--card-bg); border-radius:var(--radius); border:1px solid var(--line); padding:8px; }
.messages.two .thread-list { width:380px; flex:none; }
.messages.one .thread-list, .messages.one .thread { flex:1; }
.seg { display:flex; gap:4px; padding:4px; margin-bottom:8px; background:rgba(127,127,127,.1); border-radius:10px; }
.seg button { flex:1; text-align:center; padding:6px; border-radius:8px; font-size:14px; }
.seg button.on { background:var(--card-bg); font-weight:500; box-shadow:0 1px 2px rgba(0,0,0,.15); }
.thread { flex:1; overflow-y:auto; background:var(--card-bg); border-radius:var(--radius); border:1px solid var(--line); padding:16px; min-width:0; }
.thread.empty { display:flex; flex-direction:column; align-items:center; justify-content:center; color:var(--secondary-text-color); }
.thread.empty ha-icon { --mdc-icon-size:48px; opacity:.4; }
.thread-head { display:flex; gap:8px; align-items:flex-start; }
.thread-head h2 { margin:4px 0; font-size:18px; font-weight:500; }
.switch { display:inline-flex; align-items:center; gap:6px; color:var(--secondary-text-color); margin:6px 0 10px; cursor:pointer; }
.bubbles { display:flex; flex-direction:column; gap:12px; margin-top:8px; }
.bubble { max-width:min(720px, 92%); padding:12px 14px; border-radius:14px 14px 14px 4px; background:rgba(127,127,127,.1); }
.bubble.mine { align-self:flex-end; border-radius:14px 14px 4px 14px; background:color-mix(in srgb, var(--primary-color) 14%, var(--card-bg)); }
.bubble-head { display:flex; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap; }

.btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:8px 16px; border-radius:999px; background:var(--primary-color); color:var(--text-primary-color, #fff); font-weight:500; font-size:14px; white-space:nowrap; }
.btn.ghost { background:transparent; color:var(--primary-color); border:1px solid var(--line); }
.btn.full { width:100%; margin-top:8px; }
.btn[disabled] { opacity:.6; cursor:default; }

.state { display:flex; align-items:center; justify-content:center; gap:12px; padding:32px 16px; color:var(--secondary-text-color); text-align:left; }
.state.error { color:var(--error-color, #db4437); padding:12px 16px; margin-bottom:12px; border-radius:10px; background:color-mix(in srgb, var(--error-color, #db4437) 10%, var(--card-bg)); justify-content:flex-start; }
.state.error > div { flex:1; display:flex; flex-direction:column; }
.state.error small { color:var(--secondary-text-color); }
.spinner { width:22px; height:22px; border:3px solid rgba(127,127,127,.25); border-top-color:var(--primary-color); border-radius:50%; animation:spin .8s linear infinite; }

.cal-nav { display:flex; align-items:center; gap:4px; margin-bottom:12px; }
.cal-title { font-weight:500; margin-left:8px; }
.cal.grid { display:grid; grid-template-columns:repeat(var(--days), minmax(0, 1fr)); gap:8px; align-items:start; }
.cal.list { display:flex; flex-direction:column; gap:10px; }
.day { background:var(--card-bg); border-radius:var(--radius); border:1px solid var(--line); padding:10px; min-height:120px; }
.cal.list .day { min-height:0; }
.day.today { border-color:var(--primary-color); box-shadow:inset 0 3px 0 var(--primary-color); }
.day-head { display:flex; justify-content:space-between; font-weight:500; margin-bottom:8px; }
.plan-chip { display:flex; align-items:center; gap:6px; font-size:12px; padding:3px 8px; border-radius:6px; background:color-mix(in srgb, var(--c) 12%, var(--card-bg)); margin-bottom:4px; }
.event { border-left:3px solid var(--c); padding:6px 8px; margin:6px 0; border-radius:4px; background:rgba(127,127,127,.07); font-size:13px; }
.event-time { display:flex; justify-content:space-between; color:var(--secondary-text-color); font-variant-numeric:tabular-nums; }
.event-title { font-weight:500; overflow-wrap:anywhere; }
.dots { display:inline-flex; gap:3px; }
.dots .dot { width:8px; height:8px; }
.empty-day { padding:8px 0; }

.presence-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(340px, 1fr)); gap:0 var(--gap); align-items:start; }
.plan-list { display:flex; flex-direction:column; }
.plan-row { display:flex; align-items:center; gap:12px; padding:8px 4px; border-bottom:1px solid var(--line); font-size:14px; }
.plan-row.today { background:color-mix(in srgb, var(--c) 8%, transparent); border-radius:8px; }
.plan-row.vacation { opacity:.75; }
.plan-date { display:flex; flex-direction:column; width:64px; flex:none; }
.plan-times { width:110px; flex:none; font-variant-numeric:tabular-nums; }
.plan-form { padding:12px; margin:6px 0; border-radius:10px; border:1px solid var(--primary-color); background:color-mix(in srgb, var(--primary-color) 5%, var(--card-bg)); }
.form-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(140px, 1fr)); gap:10px; margin:8px 0; }
.form-grid label { display:flex; flex-direction:column; gap:4px; font-size:12px; color:var(--secondary-text-color); }
.form-grid .span2 { grid-column:1 / -1; }
.form-grid input, .form-grid select { font:inherit; font-size:15px; padding:8px; border-radius:8px; border:1px solid var(--line); background:var(--card-bg); color:var(--primary-text-color); }
.form-actions { display:flex; justify-content:flex-end; gap:8px; }

.album-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:var(--gap); margin-top:12px; }
.album-grid.compact { grid-template-columns:repeat(2, 1fr); gap:8px; }
.album { display:flex; flex-direction:column; border-radius:var(--radius); overflow:hidden; background:var(--card-bg); border:1px solid var(--line); }
.album:hover { box-shadow:0 2px 10px rgba(0,0,0,.15); }
.cover { display:grid; aspect-ratio:4/3; background:rgba(127,127,127,.12); gap:2px; place-items:center; }
.cover img { width:100%; height:100%; object-fit:cover; display:block; }
.cover-2 { grid-template-columns:1fr 1fr; }
.cover-3 { grid-template-columns:2fr 1fr; grid-template-rows:1fr 1fr; }
.cover-3 img:first-child { grid-row:1 / 3; }
.cover-4 { grid-template-columns:1fr 1fr; grid-template-rows:1fr 1fr; }
.cover ha-icon { --mdc-icon-size:40px; opacity:.4; }
.album-info { padding:10px 12px; display:flex; flex-direction:column; gap:2px; }
.album-head { display:flex; align-items:center; gap:8px; margin:12px 0; }
.album-head h2 { margin:0; font-size:18px; font-weight:500; }
.media-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(140px, 1fr)); gap:6px; }
.media { position:relative; aspect-ratio:1; border-radius:8px; overflow:hidden; background:rgba(127,127,127,.12); }

.lightbox { position:fixed; inset:0; z-index:10; background:rgba(0,0,0,.92); display:flex; align-items:center; justify-content:center; color:#fff; }
.lb-media { max-width:92vw; max-height:84vh; display:flex; pointer-events:none; }
.lb-media img, .lb-media video { max-width:92vw; max-height:84vh; object-fit:contain; border-radius:4px; pointer-events:auto; }
.lb-top { position:absolute; top:8px; right:8px; left:16px; display:flex; align-items:center; justify-content:flex-end; gap:4px; }
.lb-top .muted { color:rgba(255,255,255,.7); margin-right:auto; }
.lb-top .icon-link { color:#fff; }
.lb-nav { position:absolute; top:50%; transform:translateY(-50%); width:48px; height:48px; border-radius:50%; background:rgba(255,255,255,.12); display:flex; align-items:center; justify-content:center; }
.lb-nav ha-icon { --mdc-icon-size:32px; }
.lb-nav.prev { left:12px; } .lb-nav.next { right:12px; }
.lb-caption { position:absolute; bottom:12px; left:16px; right:16px; text-align:center; font-size:14px; }
.lb-caption .tag { background:rgba(255,255,255,.18); margin-top:6px; }

.stats { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin:4px 0 12px; }
.stat { padding:12px; border-radius:10px; background:rgba(127,127,127,.07); }
.stat-value { font-size:30px; font-weight:600; line-height:1.1; font-variant-numeric:tabular-nums; }
.stat-label { font-weight:500; margin-top:2px; }
.breakdown { display:flex; gap:16px; flex-wrap:wrap; font-size:14px; }
.breakdown > span { display:inline-flex; align-items:center; gap:6px; }
.qbar { display:grid; grid-template-columns:88px 1fr 92px; gap:10px; align-items:center; padding:5px 0; font-size:14px; }
.qbar-track { position:relative; height:12px; border-radius:6px; background:rgba(127,127,127,.15); }
.qbar-fill { position:absolute; left:0; top:0; bottom:0; border-radius:6px; min-width:2px; }
.qbar-mark { position:absolute; top:-4px; bottom:-4px; width:2px; transform:translateX(-1px); }
.qbar-mark.warn, .mark.warn { background:var(--warning-color, #ffa600); }
.qbar-mark.crit, .mark.crit { background:var(--error-color, #db4437); }
.qbar-value { text-align:right; font-variant-numeric:tabular-nums; }
.legend { display:flex; gap:16px; margin-top:6px; }
.legend span { display:inline-flex; align-items:center; gap:6px; }
.mark { display:inline-block; width:3px; height:12px; }
.day-chips { display:flex; flex-wrap:wrap; gap:6px; }
.day-chip { padding:3px 8px; border-radius:6px; font-size:12px; background:color-mix(in srgb, var(--c) 16%, var(--card-bg)); border-left:3px solid var(--c); }
.note { max-width:900px; padding:0 4px; }

ha-card { overflow:hidden; }
.card-head { display:flex; align-items:center; justify-content:space-between; padding:12px 16px 0; }
.card-head .title { display:flex; align-items:center; gap:8px; font-size:18px; font-weight:500; }
.card-body { padding:12px 16px 16px; }
.card-body .card { border:0; padding:0; box-shadow:none; margin-bottom:14px; background:none; }
.card-body .child-card { border-top:0; border-left:4px solid var(--c); padding-left:12px; }
.card-body .cal-nav .cal-title { font-size:14px; }

@media (max-width: 600px) {
  :host { --gap:12px; }
  .tabs { padding:0; }
  .tab { flex:1; flex-direction:column; gap:2px; padding:8px 2px 6px; font-size:11px; justify-content:center; align-items:center; text-align:center; }
  .tab .badge { position:absolute; top:4px; left:calc(50% + 6px); min-width:16px; height:16px; font-size:10px; padding:0 4px; }
  .overview-grid, .presence-grid { grid-template-columns:1fr; }
  .plan-times { width:96px; }
  .media-grid { grid-template-columns:repeat(3, 1fr); gap:3px; }
  .album-grid { grid-template-columns:repeat(2, 1fr); gap:10px; }
}
`;

// ---------------------------------------------------------------------------
// Elements
// ---------------------------------------------------------------------------

class AulaPanel extends AulaView {
  constructor() {
    super();
    this.mode = "panel";
  }
  set panel(panel) {
    this._panel = panel;
  }
  set route(_route) {}
}

class AulaCard extends AulaView {
  constructor() {
    super();
    this.mode = "card";
  }
  setConfig(config) {
    const view = config?.view || "overview";
    if (!TABS.includes(view)) throw new Error(`view must be one of: ${TABS.join(", ")}`);
    this.config = { ...config, view };
    this.s.tab = view;
    if (this._booted) this.render();
  }
  getCardSize() {
    return this.config.view === "overview" || this.config.view === "absence" ? 6 : 8;
  }
  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }
  static getStubConfig() {
    return { view: "overview" };
  }
}

if (!customElements.get("aula-panel")) customElements.define("aula-panel", AulaPanel);
if (!customElements.get("aula-card")) customElements.define("aula-card", AulaCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "aula-card")) {
  window.customCards.push({
    type: "aula-card",
    name: "Aula",
    description: "Børnenes status, komme/gå, beskeder, kalender eller galleri fra Aula.",
    preview: false,
    documentationURL: "https://github.com/GregersK/hass-aula",
  });
}
