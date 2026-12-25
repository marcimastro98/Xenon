//! macOS: the choice is in the prefs; autostart.rs matches the two login entries to it.

pub(crate) fn starts(app: &tauri::AppHandle) -> Option<bool> {
    Some(crate::prefs::load(app).engine_at_sign_in)
}

/// An entry that could not be written or removed leaves the choice as it was.
pub(crate) fn set(app: &tauri::AppHandle, on: bool) -> Result<(), String> {
    let before = crate::prefs::load(app).engine_at_sign_in;
    crate::prefs::update(app, |p| p.engine_at_sign_in = on);
    crate::autostart::apply(app).inspect_err(|_| crate::prefs::update(app, |p| p.engine_at_sign_in = before))
}
