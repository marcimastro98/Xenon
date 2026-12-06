//! Hands a web link or a file to the system: the default browser, or whatever opens it.
//!
//! On Linux it runs the host's own `xdg-open` (or `gio open`) with the AppImage's environment
//! stripped (backend_nudge_linux::host_env_command). tauri-plugin-opener runs `xdg-open` with
//! the environment AppRun exports, LD_LIBRARY_PATH into the mount included, so the host programs
//! behind it load the AppImage's older GLib and stop on a missing symbol: `gio` and `flatpak`
//! (how a Steam Deck starts its browser) did, on Arch, and every link out of the app did
//! nothing there (Discord, Dec 2026). Outside an AppImage the environment is the app's own.
//! On Windows and macOS the opener does it.

use std::path::Path;

/// Opens an http(s), mailto or tel link; the caller has already checked the scheme.
pub(crate) fn open_url(app: &tauri::AppHandle, url: &str) {
    #[cfg(target_os = "linux")]
    {
        let _ = app;
        open_on_host(std::ffi::OsStr::new(url), "link");
    }
    #[cfg(not(target_os = "linux"))]
    {
        use tauri_plugin_opener::OpenerExt;
        if let Err(e) = app.opener().open_url(url, None::<&str>) {
            crate::crash_log::note("open", &format!("link: {e}"));
        }
    }
}

/// Opens a file with what handles it; false when nothing could be started for it.
pub(crate) fn open_path(app: &tauri::AppHandle, path: &Path) -> bool {
    #[cfg(target_os = "linux")]
    {
        let _ = app;
        open_on_host(path.as_os_str(), "file")
    }
    #[cfg(not(target_os = "linux"))]
    {
        use tauri_plugin_opener::OpenerExt;
        app.opener().open_path(path.to_string_lossy(), None::<&str>).is_ok()
    }
}

/// The launchers in order, each tried in the background until one ends well (`xdg-open`
/// can fail on a desktop it does not know, where `gio open` still works). True when at
/// least one exists to try.
#[cfg(target_os = "linux")]
fn open_on_host(target: &std::ffi::OsStr, what: &'static str) -> bool {
    use std::process::Stdio;
    let launchers: Vec<(std::path::PathBuf, &[&str])> = [("xdg-open", &[][..]), ("gio", &["open"][..])]
        .into_iter()
        .filter_map(|(bin, args)| host_binary(bin).map(|exe| (exe, args)))
        .collect();
    if launchers.is_empty() {
        crate::crash_log::note("open", &format!("{what}: no xdg-open or gio on this system"));
        return false;
    }
    let target = target.to_os_string();
    std::thread::spawn(move || {
        let mut failed = Vec::new();
        for (exe, args) in launchers {
            let mut command = crate::backend_nudge_linux::host_env_command(&exe);
            command.args(args).arg(&target).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
            match command.status() {
                Ok(status) if status.success() => return,
                Ok(status) => failed.push(format!("{}: {status}", exe.display())),
                Err(e) => failed.push(format!("{}: {e}", exe.display())),
            }
        }
        crate::crash_log::note("open", &format!("{what}: {}", failed.join("; ")));
    });
    true
}

/// A program of the host's, never the AppImage's own copy (it bundles an old `xdg-open`):
/// PATH without the entries inside the mount.
#[cfg(target_os = "linux")]
fn host_binary(bin: &str) -> Option<std::path::PathBuf> {
    let appdir = std::env::var("APPDIR").ok().filter(|d| !d.is_empty());
    let path = std::env::var_os("PATH")?;
    std::env::split_paths(&path)
        .filter(|dir| appdir.as_deref().is_none_or(|a| !dir.starts_with(a)))
        .map(|dir| dir.join(bin))
        .find(|p| p.is_file())
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use std::os::unix::fs::PermissionsExt;
    use std::path::Path;
    use std::time::{Duration, Instant};

    const CHILD: &str = "XENON_OPEN_TEST_CHILD";

    fn script(path: &Path, body: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    fn wait_for(file: &Path) -> String {
        let until = Instant::now() + Duration::from_secs(10);
        while Instant::now() < until {
            if let Ok(text) = std::fs::read_to_string(file) {
                if text.ends_with("END\n") {
                    return text;
                }
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        panic!("nothing was opened: {}", file.display());
    }

    /// The environment of an AppImage, in a child process of this test binary so no other
    /// test sees it: AppRun's variables into the mount, the mount's own xdg-open first on PATH.
    fn run_as_appimage(name: &str, host_xdg_fails: bool) -> String {
        if std::env::var_os(CHILD).is_some() {
            return String::new();
        }
        let dir = std::env::temp_dir().join(format!("xenon-open-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let appdir = dir.join("mount");
        let host = dir.join("host-bin");
        let out = dir.join("opened.txt");
        let record = format!(
            "{{ echo \"$(basename \"$0\") $*\"; env | grep -E '^(LD_LIBRARY_PATH|GIO_EXTRA_MODULES|XDG_DATA_DIRS|PATH)=' | sort; echo END; }} > {}",
            out.display()
        );
        script(&appdir.join("usr/bin/xdg-open"), &format!("echo 'the mount' > {}; echo END >> {}", out.display(), out.display()));
        script(&host.join("xdg-open"), if host_xdg_fails { "exit 3" } else { &record });
        script(&host.join("gio"), &record);
        let status = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", &format!("external_open::tests::{name}"), "--nocapture", "--test-threads=1"])
            .env(CHILD, "1")
            .env("APPDIR", &appdir)
            .env("PATH", format!("{}:{}:/usr/bin:/bin", appdir.join("usr/bin").display(), host.display()))
            .env("LD_LIBRARY_PATH", appdir.join("usr/lib"))
            .env("GIO_EXTRA_MODULES", appdir.join("usr/lib/gio/modules"))
            .env("XDG_DATA_DIRS", format!("{}:/usr/share", appdir.join("usr/share").display()))
            .env("XENON_OPEN_TEST_URL", "https://discord.gg/example")
            .status()
            .unwrap();
        assert!(status.success());
        let text = wait_for(&out);
        let _ = std::fs::remove_dir_all(&dir);
        text
    }

    fn open_in_child() {
        if let Ok(url) = std::env::var("XENON_OPEN_TEST_URL") {
            assert!(super::open_on_host(std::ffi::OsStr::new(&url), "link"));
            std::thread::sleep(Duration::from_secs(2));
        }
    }

    #[test]
    fn a_link_goes_to_the_hosts_xdg_open_without_the_appimages_environment() {
        open_in_child();
        let text = run_as_appimage("a_link_goes_to_the_hosts_xdg_open_without_the_appimages_environment", false);
        if text.is_empty() {
            return;
        }
        assert!(text.starts_with("xdg-open https://discord.gg/example\n"), "the host's xdg-open, not the mount's: {text}");
        assert!(!text.contains("LD_LIBRARY_PATH=") && !text.contains("GIO_EXTRA_MODULES="), "{text}");
        assert!(text.contains("XDG_DATA_DIRS=/usr/share\n"), "{text}");
        assert!(!text.contains("mount"), "nothing of the mount is left: {text}");
    }

    #[test]
    fn when_xdg_open_fails_gio_opens_it() {
        open_in_child();
        let text = run_as_appimage("when_xdg_open_fails_gio_opens_it", true);
        if text.is_empty() {
            return;
        }
        assert!(text.starts_with("gio open https://discord.gg/example\n"), "{text}");
        assert!(!text.contains("LD_LIBRARY_PATH="), "{text}");
    }
}
