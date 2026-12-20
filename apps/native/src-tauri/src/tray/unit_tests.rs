// Tests of the tray's switches.

use super::toggled;

#[test]
fn a_click_flips_the_saved_state_whatever_the_item_shows() {
    // Off and saved off: one click turns it on, a second click turns it off.
    let mut saved = false;
    saved = toggled(saved);
    assert!(saved);
    saved = toggled(saved);
    assert!(!saved);
}

#[test]
fn no_handler_reads_the_item_to_decide() {
    // muda flips a check item before the click arrives, so a handler that
    // reads is_checked() and negates it undoes the click.
    let src = include_str!("../tray.rs");
    let handler = &src[src.find(".on_menu_event(").unwrap()..src.find("builder.build(app)").unwrap()];
    assert!(!handler.contains(".is_checked()"), "decide from the saved preference");
}
