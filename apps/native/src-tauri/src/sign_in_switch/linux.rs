//! Linux: the app's login desktop file.

use super::SystemSwitch;

fn entry(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    let home = std::env::var_os("HOME")?;
    let name = format!("{}.desktop", app.package_info().name);
    Some(std::path::Path::new(&home).join(".config/autostart").join(name))
}

/// The app's login desktop file, on or off, or missing.
pub(crate) fn read(app: &tauri::AppHandle) -> SystemSwitch {
    entry(app).map_or(SystemSwitch::Unreadable, |file| read_at(&file))
}

fn read_at(file: &std::path::Path) -> SystemSwitch {
    match std::fs::read_to_string(file) {
        Ok(text) => SystemSwitch::from_on(super::desktop_entry_is_on(&text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => SystemSwitch::Missing,
        Err(_) => SystemSwitch::Unreadable,
    }
}

/// The file is there and the desktop marked it off: it stays as the user left it.
pub(crate) fn user_switched_off(app: &tauri::AppHandle) -> bool {
    read(app) == SystemSwitch::Off
}

#[cfg(test)]
mod file_tests {
    use super::read_at;
    use crate::sign_in_switch::SystemSwitch;

    #[test]
    fn the_desktop_file_on_disk_is_read_as_the_desktop_left_it() {
        let dir = std::env::temp_dir().join(format!("xenon-sign-in-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("Xenon.desktop");
        assert_eq!(read_at(&file), SystemSwitch::Missing, "no file");
        let base = "[Desktop Entry]\nType=Application\nName=Xenon\nExec=/opt/Xenon/xenon --autostart\n";
        std::fs::write(&file, base).unwrap();
        assert_eq!(read_at(&file), SystemSwitch::On);
        std::fs::write(&file, format!("{base}X-GNOME-Autostart-enabled=false\n")).unwrap();
        assert_eq!(read_at(&file), SystemSwitch::Off, "GNOME's Startup Applications");
        std::fs::write(&file, format!("{base}Hidden=true\n")).unwrap();
        assert_eq!(read_at(&file), SystemSwitch::Off, "freedesktop Hidden");
        assert_eq!(read_at(&dir), SystemSwitch::Unreadable, "a read that fails decides nothing");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
