// The one place that decides where the window goes: the saved choice and the live screens in, a target out.

use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{Manager, Monitor, WebviewWindow};
use crate::prefs;
use crate::prefs::Placement;
use super::{DRIVER, EDGE_FOUND, EDGE_STARTUP_GRACE, find_edge, hide_window, HOME_MODE, is_edge_panel, is_remote_session, LAUNCHED, NO_SCREEN, place_fullscreen_on, place_on_edge, place_windowed_on, primary_or_first, show_for, SHOW_OVERRIDE, SIGN_IN_PARKED, VISIT};
use super::driver::visit_monitor;
use super::ids::preferred_monitor;
use super::pick::chosen_monitor;
use super::placement::push_display_state;
use super::screens::{current_of, placement_cache, PlacementCache};

/// What the shell should do right now, given the saved choice and the live
/// monitor list. The single source of the placement rule.
pub enum Target {
    /// Borderless kiosk owning the whole panel (the Edge treatment).
    Kiosk(Monitor),
    /// Ordinary window, or reachable full-screen, on this monitor.
    Windowed(Monitor, bool),
    /// Nothing on this PC: phone mode, or the chosen screen (or the Edge) is unplugged.
    Nothing(NoScreen),
}

pub enum NoScreen {
    Phone,
    ChosenMissing,
    /// `Auto`, and the Edge this PC has shown Xenon on is not attached right now.
    EdgeMissing,
}

/// What `Auto` does, from whether an Edge is attached, whether one has been
/// seen before (`DisplayPrefs::edge_seen`), whether the user asked to see the
/// window anyway this session (`SHOW_OVERRIDE`) and whether a start has waited
/// long enough for it (`startup_wait_over`).
#[derive(Debug, PartialEq, Clone, Copy)]
pub(super) enum AutoChoice {
    Edge,
    Window,
    Wait,
}

/// The `Auto` rule. A PC that has shown Xenon on its Edge waits for it, hidden,
/// instead of opening a window on the main screen: the Edge comes up after the
/// other screens at login and after a wake, and a placement made in that moment
/// put the dashboard on the main screen (issue #186). The same wait as an
/// explicit choice of the Edge (`Pick::Waiting`). A PC that never had an Edge
/// keeps the window it always had, and so does a start whose wait is over: an
/// Edge that is off, unplugged or at another mode must not hide Xenon for good.
pub(super) fn auto_choice(edge_attached: bool, edge_seen: bool, shown_anyway: bool, waited_enough: bool) -> AutoChoice {
    if edge_attached {
        AutoChoice::Edge
    } else if edge_seen && !shown_anyway && !waited_enough {
        AutoChoice::Wait
    } else {
        AutoChoice::Window
    }
}

/// Whether a start without the Edge has waited long enough for it: the grace
/// period is over and the Edge has not been found in this session. Once it has
/// been, a missing Edge was lost while Xenon ran and is waited for (issue #186).
pub(super) fn startup_wait_over(found_this_session: bool, since_launch: Duration) -> bool {
    !found_this_session && since_launch >= EDGE_STARTUP_GRACE
}

/// `startup_wait_over` for this process, now.
fn waited_enough() -> bool {
    let since_launch = LAUNCHED.get_or_init(Instant::now).elapsed();
    startup_wait_over(EDGE_FOUND.load(Ordering::SeqCst), since_launch)
}

pub(super) fn resolve(window: &WebviewWindow, cache: &PlacementCache) -> Target {
    if VISIT.load(Ordering::SeqCst) {
        return match visit_monitor(window) {
            Some(m) if is_edge_panel(&m) => Target::Kiosk(m),
            Some(m) => Target::Windowed(m, false),
            None => Target::Nothing(NoScreen::ChosenMissing),
        };
    }
    // The driver page has nothing to show, whatever the placement says.
    if DRIVER.load(Ordering::SeqCst) {
        return Target::Nothing(NoScreen::Phone);
    }
    // A sign-in the user switched off: nothing until they ask for the window.
    if parked(SIGN_IN_PARKED.load(Ordering::SeqCst), SHOW_OVERRIDE.load(Ordering::SeqCst)) {
        return Target::Nothing(NoScreen::Phone);
    }
    match cache.mode {
        Placement::Phone => Target::Nothing(NoScreen::Phone),
        Placement::Screen => match chosen_monitor(window, cache) {
            // Choosing the Edge is legal and means "the Edge, deliberately" —
            // and there is no windowed Edge: that panel IS the kiosk.
            Some(m) if is_edge_panel(&m) => Target::Kiosk(m),
            Some(m) => Target::Windowed(m, cache.fullscreen),
            // No fallback to primary on purpose. Putting the kiosk on a screen
            // the user did not pick, because the one they did pick is switched
            // off, is the "Xenon is covering my desktop" complaint.
            None => Target::Nothing(NoScreen::ChosenMissing),
        },
        Placement::Auto => match find_edge(window) {
            Some(edge) => Target::Kiosk(edge),
            None if auto_choice(false, cache.edge_seen, shown_anyway(), waited_enough()) == AutoChoice::Wait =>
            {
                Target::Nothing(NoScreen::EdgeMissing)
            }
            None => {
                let prefs = prefs::DisplayPrefs {
                    monitor: cache.monitor.clone(),
                    ..Default::default()
                };
                match preferred_monitor(window, &prefs) {
                    Some(m) => Target::Windowed(m, cache.fullscreen),
                    None => Target::Nothing(NoScreen::ChosenMissing),
                }
            }
        },
    }
}

/// Whether a parked login launch still shows nothing: until the user asks to see it.
pub(super) fn parked(sign_in_parked: bool, show_override: bool) -> bool {
    sign_in_parked && !show_override
}

/// The user asked to see the window this session (`SHOW_OVERRIDE`), or is in a
/// Remote Desktop session, which has no Edge: it keeps its window there, as it
/// always did (hiding it for RDP is the `hide_on_rdp` choice).
fn shown_anyway() -> bool {
    SHOW_OVERRIDE.load(Ordering::SeqCst) || is_remote_session()
}

/// The Edge `Auto` shows Xenon on went away: a monitor asleep, a wake, a link
/// renegotiating. Windows moves the kiosk onto another screen, where it covered
/// part of the desktop until the Edge came back. Hide it and wait, as for a
/// chosen screen; the watchdog's NO_SCREEN check brings it back, and runs in
/// place of this from the next tick on, so this fires once per loss. A start
/// that never found the Edge is past its wait here (`waited_enough`), and keeps
/// the window it showed.
pub(super) fn wait_for_lost_edge(window: &WebviewWindow, cache: &PlacementCache) {
    if auto_choice(false, cache.edge_seen, shown_anyway(), waited_enough()) == AutoChoice::Wait {
        place_now(window);
        push_display_state(window.app_handle());
    }
}

/// Apply a resolved target to the window.
pub(super) fn apply_target(window: &WebviewWindow, target: Target, focus: bool) {
    if HOME_MODE.load(Ordering::SeqCst) && matches!(target, Target::Kiosk(_) | Target::Windowed(..)) {
        super::home::leave_home(window);
    }
    match target {
        Target::Kiosk(m) => {
            NO_SCREEN.store(false, Ordering::SeqCst);
            show_for(window, focus);
            place_on_edge(window, &m, focus);
        }
        Target::Windowed(m, true) => {
            NO_SCREEN.store(false, Ordering::SeqCst);
            show_for(window, focus);
            place_fullscreen_on(window, &m, focus);
        }
        Target::Windowed(m, false) => {
            NO_SCREEN.store(false, Ordering::SeqCst);
            show_for(window, focus);
            place_windowed_on(window, &m, focus);
        }
        Target::Nothing(NoScreen::Phone) => {
            // SHOW_OVERRIDE is what a DELIBERATE launch sets: the user chose
            // their phone, then double-clicked Xenon anyway, and an app that
            // opens and shows nothing reads as broken.
            if !SHOW_OVERRIDE.load(Ordering::SeqCst) {
                hide_window(window);
            } else {
                // Showing it is not enough: this arm used to leave the window with
                // whatever chrome it was BUILT with, which is the kiosk's —
                // undecorated and hidden from the taskbar and Alt-Tab. A window with
                // no title bar, no taskbar button and no way to move or close it is
                // not a dashboard somebody asked to see, it is a panel stuck to the
                // desktop. Give it the same ordinary window every other non-Edge
                // placement gets. (Same repair `exit_home` already performs for this
                // mode, and safe to do here: the watchdog `continue`s on `Phone`, so
                // this runs on deliberate placements only, never every tick.)
                if let Some(m) = current_of(window)
                    .or_else(|| primary_or_first(window))
                {
                    place_windowed_on(window, &m, true);
                }
            }
        }
        Target::Nothing(NoScreen::ChosenMissing) => {
            if !NO_SCREEN.swap(true, Ordering::SeqCst) && !SHOW_OVERRIDE.load(Ordering::SeqCst) {
                hide_window(window);
            }
        }
        // `resolve` gives this only without SHOW_OVERRIDE (see `auto_choice`).
        Target::Nothing(NoScreen::EdgeMissing) => {
            if !NO_SCREEN.swap(true, Ordering::SeqCst) {
                crate::crash_log::note("display", "automatic: the Edge is not connected; hidden while waiting for it");
                hide_window(window);
            }
        }
    }
}

/// Whether the window owns a screen of its own right now: the Edge, or full
/// screen on a screen the user picked. A windowed dashboard shares its screen,
/// and the round home button or the "widgets only" driver are not the kiosk.
/// Read by show_desktop.rs, which keeps only such a window above Win+D, and by
/// layers/return_button.rs.
pub(crate) fn owns_its_screen(window: &WebviewWindow) -> bool {
    if HOME_MODE.load(Ordering::SeqCst) || DRIVER.load(Ordering::SeqCst) || VISIT.load(Ordering::SeqCst) {
        return false;
    }
    matches!(resolve(window, &placement_cache()), Target::Kiosk(_) | Target::Windowed(_, true))
}

/// The window is the round home button, which is meant to stay on top.
pub(crate) fn in_home_mode() -> bool {
    HOME_MODE.load(Ordering::SeqCst)
}

/// Place the window where the user's choice says it belongs. Called at startup,
/// after every choice, and whenever the watchdog decides a repair is due.
pub fn place_now(window: &WebviewWindow) {
    // The first call is the launch's: the bounded wait for the Edge counts from it.
    LAUNCHED.get_or_init(Instant::now);
    let cache = placement_cache();
    apply_target(window, resolve(window, &cache), true);
}

#[cfg(test)]
mod auto_tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn a_sign_in_switched_off_shows_nothing_until_the_user_asks() {
        assert!(parked(true, false));
        assert!(!parked(true, true));
        assert!(!parked(false, false));
    }

    const HOUR: Duration = Duration::from_secs(3600);

    #[test]
    fn an_attached_edge_is_always_the_kiosk() {
        assert_eq!(auto_choice(true, false, false, false), AutoChoice::Edge);
        assert_eq!(auto_choice(true, true, false, false), AutoChoice::Edge);
        assert_eq!(auto_choice(true, true, true, false), AutoChoice::Edge);
        assert_eq!(auto_choice(true, true, false, true), AutoChoice::Edge);
    }

    #[test]
    fn a_pc_that_never_had_an_edge_opens_a_window_as_before() {
        assert_eq!(auto_choice(false, false, false, false), AutoChoice::Window);
    }

    #[test]
    fn an_edge_seen_before_and_missing_now_is_waited_for_not_replaced_by_the_main_screen() {
        // Issue #186: logging in before the Edge is up, or a wake that brings it
        // back last, put a window on the main screen.
        assert_eq!(auto_choice(false, true, false, false), AutoChoice::Wait);
    }

    #[test]
    fn asking_to_see_it_still_opens_a_window_while_the_edge_is_missing() {
        // The tray's "Show Xenon", or Xenon opened by hand.
        assert_eq!(auto_choice(false, true, true, false), AutoChoice::Window);
    }

    #[test]
    fn a_start_without_the_edge_waits_for_it_only_for_the_grace_period() {
        // 5.3.2: an Edge seen once and missing at a login start (off, unplugged,
        // sold, at another mode) left Xenon running with nothing on any screen.
        let early = startup_wait_over(false, EDGE_STARTUP_GRACE - Duration::from_secs(1));
        assert_eq!(auto_choice(false, true, false, early), AutoChoice::Wait);
        let due = startup_wait_over(false, EDGE_STARTUP_GRACE);
        assert_eq!(auto_choice(false, true, false, due), AutoChoice::Window);
        let much_later = startup_wait_over(false, HOUR);
        assert_eq!(auto_choice(false, true, false, much_later), AutoChoice::Window);
    }

    #[test]
    fn an_edge_lost_while_xenon_runs_is_still_waited_for() {
        // Found in this session, then asleep or turned off: jumping onto the main
        // screen while the person works is what #186 was about.
        let over = startup_wait_over(true, HOUR);
        assert_eq!(auto_choice(false, true, false, over), AutoChoice::Wait);
    }

    #[test]
    fn an_edge_that_comes_up_after_the_grace_period_still_gets_the_kiosk() {
        let over = startup_wait_over(false, HOUR);
        assert_eq!(auto_choice(true, true, false, over), AutoChoice::Edge);
    }
}
