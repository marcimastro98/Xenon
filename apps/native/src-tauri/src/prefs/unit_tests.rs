// Tests of the saved display choices.

use super::{clean_language, DisplayPrefs, Placement};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn files_written_before_widgets_only_read_as_the_dashboard() {
        let old: DisplayPrefs = serde_json::from_str(r#"{"fullscreen":true,"monitor":null}"#).unwrap();
        assert!(!old.widgets_only);
        assert!(old.fullscreen);
        let now: DisplayPrefs =
            serde_json::from_str(r#"{"fullscreen":false,"monitor":null,"widgets_only":true}"#).unwrap();
        assert!(now.widgets_only);
    }

    #[test]
    fn files_written_before_the_menu_window_open_it_in_the_middle() {
        let old: DisplayPrefs = serde_json::from_str(r#"{"fullscreen":true,"monitor":null}"#).unwrap();
        assert_eq!(old.menu_rect, None);
        let now: DisplayPrefs =
            serde_json::from_str(r#"{"fullscreen":true,"monitor":null,"menu_rect":[10,20,900,700]}"#).unwrap();
        assert_eq!(now.menu_rect, Some([10, 20, 900, 700]));
    }

    #[test]
    fn files_written_before_see_through_keep_an_opaque_window() {
        let old: DisplayPrefs = serde_json::from_str(r#"{"fullscreen":true,"monitor":null}"#).unwrap();
        assert!(!old.see_through);
        let now: DisplayPrefs =
            serde_json::from_str(r#"{"fullscreen":true,"monitor":null,"see_through":true}"#).unwrap();
        assert!(now.see_through);
    }

    #[test]
    fn files_written_before_the_taskbar_choice_keep_the_button() {
        let old: DisplayPrefs = serde_json::from_str(r#"{"fullscreen":true,"monitor":null}"#).unwrap();
        assert!(!old.taskbar_hidden);
        assert!(!DisplayPrefs::default().taskbar_hidden);
        let now: DisplayPrefs =
            serde_json::from_str(r#"{"fullscreen":true,"monitor":null,"taskbar_hidden":true}"#).unwrap();
        assert!(now.taskbar_hidden);
    }
}

#[cfg(test)]
mod language_tests {
    use super::clean_language;

    #[test]
    fn takes_only_two_lowercase_letters() {
        assert_eq!(clean_language("it").as_deref(), Some("it"));
        for bad in ["", "i", "ita", "IT", "i1", "../"] {
            assert_eq!(clean_language(bad), None, "{bad}");
        }
    }
}

#[cfg(test)]
mod edge_seen_tests {
    use super::DisplayPrefs;

    #[test]
    fn files_written_before_edge_seen_have_not_seen_an_edge() {
        let old: DisplayPrefs = serde_json::from_str(r#"{"fullscreen":false,"monitor":null,"placement":"auto"}"#).unwrap();
        assert!(!old.edge_seen);
        assert!(!DisplayPrefs::default().edge_seen);
        let now: DisplayPrefs =
            serde_json::from_str(r#"{"fullscreen":false,"monitor":null,"edge_seen":true}"#).unwrap();
        assert!(now.edge_seen);
    }
}

#[cfg(test)]
mod open_at_sign_in_tests {
    use super::{DisplayPrefs, Placement};

    #[test]
    fn files_written_before_the_switch_open_at_sign_in() {
        let old: DisplayPrefs = serde_json::from_str(r#"{"fullscreen":false,"monitor":null,"placement":"auto"}"#).unwrap();
        assert!(old.open_at_sign_in);
        assert!(DisplayPrefs::default().open_at_sign_in);
        let off: DisplayPrefs =
            serde_json::from_str(r#"{"fullscreen":false,"monitor":null,"open_at_sign_in":false}"#).unwrap();
        assert!(!off.open_at_sign_in);
    }

    #[test]
    fn a_sign_in_opens_the_window_only_with_a_screen_and_the_switch_on() {
        let mut p = DisplayPrefs::default();
        assert!(p.opens_at_sign_in());
        p.open_at_sign_in = false;
        assert!(!p.opens_at_sign_in());
        p.open_at_sign_in = true;
        p.placement = Placement::Phone;
        assert!(!p.opens_at_sign_in());
    }
}
