// Linux: the library search path of the process the graphics repair starts (host_graphics_linux.rs).

/// The library search path of the repaired process: the shim first, then what
/// AppRun set, each directory once. After a restart from inside the app that list
/// still carries what the process before this one left in it: its shim entry and,
/// when the restart got a new mount, the lib dirs of the old one, which is gone.
/// They are dropped, or the path would grow at every restart. `earlier_mount` comes
/// from the environment, so it counts only as an absolute path below the root that
/// neither holds the live mount nor lies inside it: an empty or "/" value would drop
/// every directory, one inside the live mount its own libraries.
/// Apart from the OS so the rule is testable anywhere.
#[cfg_attr(not(any(test, target_os = "linux")), allow(dead_code))]
pub(super) fn repaired_search_path(
    shim: &std::path::Path,
    inherited: &[std::path::PathBuf],
    earlier_mount: Option<&std::path::Path>,
    mount: &std::path::Path,
) -> Vec<std::path::PathBuf> {
    let dead_mount = earlier_mount.filter(|m| m.is_absolute() && m.components().count() > 1 && !mount.starts_with(m) && !m.starts_with(mount));
    let stale = |dir: &std::path::PathBuf| dir == shim || dead_mount.is_some_and(|m| dir.starts_with(m));
    let mut search = vec![shim.to_path_buf()];
    for dir in inherited.iter().filter(|dir| !stale(dir)) {
        if !search.contains(dir) {
            search.push(dir.clone());
        }
    }
    search
}

#[cfg(test)]
mod repaired_search_path_tests {
    use super::repaired_search_path;
    use std::path::{Path, PathBuf};

    fn dirs(list: &[&str]) -> Vec<PathBuf> {
        list.iter().map(PathBuf::from).collect()
    }

    #[test]
    fn a_first_launch_puts_the_shim_ahead_of_what_apprun_set() {
        let got = repaired_search_path(Path::new("/run/user/1000/xenon-host-libs"), &dirs(&["/tmp/.mount_a/usr/lib", "/opt/lib"]), None, Path::new("/tmp/.mount_a"));
        assert_eq!(got, dirs(&["/run/user/1000/xenon-host-libs", "/tmp/.mount_a/usr/lib", "/opt/lib"]));
    }

    #[test]
    fn a_restart_drops_the_earlier_shim_entry_and_the_dead_mount() {
        // What the restarted AppImage sees: AppRun's new mount first, then this app's old path.
        let inherited = dirs(&[
            "/tmp/.mount_b/usr/lib",
            "/tmp/.mount_b/usr/lib/x86_64-linux-gnu",
            "/run/user/1000/xenon-host-libs",
            "/tmp/.mount_a/usr/lib",
            "/tmp/.mount_a/usr/lib/x86_64-linux-gnu",
            "/opt/lib",
        ]);
        let got = repaired_search_path(Path::new("/run/user/1000/xenon-host-libs"), &inherited, Some(Path::new("/tmp/.mount_a")), Path::new("/tmp/.mount_b"));
        assert_eq!(
            got,
            dirs(&["/run/user/1000/xenon-host-libs", "/tmp/.mount_b/usr/lib", "/tmp/.mount_b/usr/lib/x86_64-linux-gnu", "/opt/lib"])
        );
    }

    #[test]
    fn a_mount_whose_name_only_starts_the_same_is_kept() {
        let got = repaired_search_path(Path::new("/s"), &dirs(&["/tmp/.mount_ab/usr/lib"]), Some(Path::new("/tmp/.mount_a")), Path::new("/tmp/.mount_ab"));
        assert_eq!(got, dirs(&["/s", "/tmp/.mount_ab/usr/lib"]));
    }

    #[test]
    fn a_restart_on_the_same_mount_keeps_it_once_behind_the_shim() {
        // Extracted (APPIMAGE_EXTRACT_AND_RUN): the same directory at every start.
        let inherited = dirs(&["/tmp/appimage_extracted_x/usr/lib", "/s", "/tmp/appimage_extracted_x/usr/lib", "/opt/lib"]);
        let got = repaired_search_path(Path::new("/s"), &inherited, Some(Path::new("/tmp/appimage_extracted_x")), Path::new("/tmp/appimage_extracted_x"));
        assert_eq!(got, dirs(&["/s", "/tmp/appimage_extracted_x/usr/lib", "/opt/lib"]));
    }

    #[test]
    fn a_guard_that_is_not_a_mount_drops_nothing() {
        let inherited = dirs(&["/tmp/.mount_b/usr/lib", "/opt/keep"]);
        for guard in ["", "/", "1", "tmp/.mount_a", "/tmp", "/tmp/.mount_b/usr", "/tmp/.mount_b/usr/lib"] {
            let got = repaired_search_path(Path::new("/s"), &inherited, Some(Path::new(guard)), Path::new("/tmp/.mount_b"));
            assert_eq!(got, dirs(&["/s", "/tmp/.mount_b/usr/lib", "/opt/keep"]), "guard {guard:?}");
        }
    }
}
