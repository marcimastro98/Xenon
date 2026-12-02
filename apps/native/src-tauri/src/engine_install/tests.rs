use super::*;
use std::path::{Path, PathBuf};

mod carried;
mod handoff;
mod handoff_run;
mod helper;


/// A fresh folder under the system temp dir, removed when dropped.
struct Scratch(PathBuf);

impl Scratch {
    fn new(name: &str) -> Scratch {
        let dir = std::env::temp_dir().join(format!("xenon-ei-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        Scratch(dir)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn write(path: &Path, text: &str) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, text).unwrap();
}

#[test]
fn versions_compare_by_number_not_by_text() {
    assert!(version_newer("5.1.0", "5.0.12"));
    assert!(version_newer("5.0.10", "5.0.9"));
    assert!(version_newer("v6.0.0", "5.9.9"));
    assert!(!version_newer("5.1.0", "5.1.0"));
    assert!(!version_newer("5.0.0", "5.1.0"));
    assert!(!version_newer("garbage", "0.0.1"));
}

#[test]
fn betas_rank_between_the_releases_around_them() {
    assert!(version_newer("5.3.2-beta.1", "5.3.1"), "a beta setup places its engine over the last stable");
    assert!(version_newer("5.3.2-beta.2", "5.3.2-beta.1"));
    assert!(version_newer("5.3.2-beta.10", "5.3.2-beta.9"), "numbers by value");
    assert!(version_newer("5.3.2", "5.3.2-beta.2"), "the stable build after its betas");
    assert!(!version_newer("5.3.1", "5.3.2-beta.1"), "never back to the last stable");
    assert!(!version_newer("5.3.2-beta.1", "5.3.2-beta.1"));
    assert!(version_newer("5.3.2-rc.1", "5.3.2-beta.3"), "words in ASCII order");
    assert!(!version_newer("5.3.2+7", "5.3.2"), "build metadata is not newer");
}

#[test]
fn user_data_is_recognised_in_any_case() {
    assert!(copy::is_user_data(Path::new("server/data")));
    assert!(copy::is_user_data(Path::new("Server/Data/settings.json")));
    assert!(!copy::is_user_data(Path::new("server/database.js")));
    assert!(!copy::is_user_data(Path::new("data/server")));
}

#[test]
fn merge_keeps_user_data_and_unrelated_files() {
    let s = Scratch::new("merge");
    let (src, dst) = (s.0.join("src"), s.0.join("dst"));
    write(&src.join("server/server.js"), "new");
    write(&src.join("server/data/settings.json"), "from the bundle");
    write(&dst.join("server/server.js"), "old");
    write(&dst.join("server/data/settings.json"), "the user's");
    write(&dst.join("extra.txt"), "kept");
    let mut counter = copy::Counter::new(2, 0, 100);
    copy::merge_tree(&src, &dst, &mut counter).unwrap();
    assert_eq!(std::fs::read_to_string(dst.join("server/server.js")).unwrap(), "new");
    assert_eq!(std::fs::read_to_string(dst.join("server/data/settings.json")).unwrap(), "the user's");
    assert_eq!(std::fs::read_to_string(dst.join("extra.txt")).unwrap(), "kept");
    assert_eq!(counter.percent(), 50);
}

#[test]
fn replace_swaps_the_whole_tree() {
    let s = Scratch::new("replace");
    let (src, dst) = (s.0.join("src"), s.0.join("node-runtime"));
    write(&src.join("bin/node"), "v26");
    write(&dst.join("bin/node"), "v24");
    write(&dst.join("stale.txt"), "gone");
    copy::replace_tree(&src, &dst, &mut copy::Counter::new(1, 0, 100)).unwrap();
    assert_eq!(std::fs::read_to_string(dst.join("bin/node")).unwrap(), "v26");
    assert!(!dst.join("stale.txt").exists());
    assert!(!s.0.join("node-runtime.new").exists());
    assert!(!s.0.join("node-runtime.old").exists());
}

#[test]
fn manifest_uses_os_separators() {
    let s = Scratch::new("manifest");
    std::fs::create_dir_all(s.0.join("server/data")).unwrap();
    copy::write_manifest(&s.0, "5.1.0", &["server/js/app.js".to_string()]).unwrap();
    let text = std::fs::read_to_string(s.0.join("server/data/update-manifest.json")).unwrap();
    let body: serde_json::Value = serde_json::from_str(&text).unwrap();
    assert_eq!(body["version"], "5.1.0");
    let expected = ["server", "js", "app.js"].join(std::path::MAIN_SEPARATOR_STR);
    assert_eq!(body["files"][0], expected.as_str());
    assert!(body["at"].as_str().unwrap().starts_with("20"));
}

#[cfg(windows)]
#[test]
fn the_task_points_at_the_root_it_was_made_for() {
    let root = Path::new(r"C:\Users\Example User\AppData\Local\Programs\Xenon & Co");
    let xml = windows::task_xml(root, r"PC\Example");
    assert!(xml.contains("<LogonType>InteractiveToken</LogonType>"));
    assert!(xml.contains("<RunLevel>LeastPrivilege</RunLevel>"));
    assert!(xml.contains("<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>"));
    assert!(xml.contains("Xenon &amp; Co"));
    assert_eq!(windows::root_from_task_xml(&xml).as_deref(), Some(root));
}

#[cfg(target_os = "linux")]
#[test]
fn the_unit_quotes_paths_with_spaces() {
    let unit = linux::unit_text(Path::new("/home/example/My Apps/Xenon"));
    assert!(unit.contains("ExecStart=\"/home/example/My Apps/Xenon/node-runtime/bin/node\""));
    assert!(unit.contains("WorkingDirectory=/home/example/My Apps/Xenon\n"));
}

#[cfg(target_os = "linux")]
#[test]
fn a_package_runtime_replaces_the_copy_and_follows_each_upgrade() {
    let s = Scratch::new("link");
    let (old_pkg, new_pkg, root) = (s.0.join("pkg-1/node-runtime"), s.0.join("pkg-2/node-runtime"), s.0.join("root"));
    write(&old_pkg.join("bin/node"), "1");
    write(&new_pkg.join("bin/node"), "2");
    write(&root.join(RUNTIME_DIR).join("bin/node"), "copied");
    let node = root.join(RUNTIME_DIR).join("bin/node");

    assert!(linux::link_runtime(&old_pkg, &root).unwrap(), "the copied folder gives way to the link");
    assert_eq!(std::fs::read_to_string(&node).unwrap(), "1");
    assert!(!linux::link_runtime(&old_pkg, &root).unwrap(), "the same package changes nothing");
    assert!(linux::link_runtime(&new_pkg, &root).unwrap());
    assert_eq!(std::fs::read_to_string(&node).unwrap(), "2");
    assert!(!root.join(format!("{RUNTIME_DIR}.link")).exists(), "no half-made link is left");
}

#[cfg(windows)]
mod uninstall_tests {
    use super::super::uninstall::{leftovers, remove_all_but, remove_tree};
    use super::super::uninstall_words::{for_language, ALL};
    use super::super::win_api::is_inside;
    use super::{write, Scratch};
    use std::path::Path;

    #[test]
    fn known_folders_come_from_windows_not_the_environment() {
        let pf = super::super::win_api::known_folder(&super::super::win_api::FOLDERID_PROGRAM_FILES).expect("Program Files");
        let pd = super::super::win_api::known_folder(&super::super::win_api::FOLDERID_PROGRAM_DATA).expect("ProgramData");
        assert!(pf.is_absolute() && pd.is_absolute());
        assert_ne!(pf, pd);
    }

    #[test]
    fn the_elevated_uninstall_runs_system_tools_with_fixed_commands() {
        use super::super::uninstall::elevated_command;
        let sys = Path::new(r"C:\Windows\System32");
        let dirs = [std::path::PathBuf::from(r"C:\Program Files\Xenon Sensors"), std::path::PathBuf::from(r"C:\ProgramData\Xenon Sensors")];
        let (exe, line) = elevated_command(sys, &dirs).expect("a command");
        assert_eq!(exe, sys.join("cmd.exe"), "never this program, which sits in a folder the user can write");
        assert!(line.starts_with("/d /c \""), "no AutoRun from the user's registry");
        assert!(line.contains(r#""C:\Windows\System32\schtasks.exe" /Delete /TN "Xenon Sensors" /F"#));
        assert!(line.contains(r#""C:\Windows\System32\schtasks.exe" /Delete /TN "Xenon Edge Widget" /F"#));
        assert!(line.contains(r#"rd /s /q "C:\Program Files\Xenon Sensors""#));
        assert!(line.contains(r#"rd /s /q "C:\ProgramData\Xenon Sensors""#));
        // A path cmd would read as syntax is never put on the line.
        for bad in [r#"C:\x"y"#, r"C:\%TEMP%", r"C:\a^b"] {
            assert!(elevated_command(sys, &[std::path::PathBuf::from(bad)]).is_none(), "{bad}");
        }
    }

    #[test]
    fn the_goodbye_page_follows_the_windows_language_and_is_https_only() {
        use super::super::uninstall::bye_page;
        assert_eq!(bye_page(0x10), "https://xenon-app.com/it/bye.html?os=win");
        assert_eq!(bye_page(0x04), "https://xenon-app.com/zh/bye.html?os=win");
        // German has no site page: English, never a page that does not exist.
        assert_eq!(bye_page(0x07), "https://xenon-app.com/bye.html?os=win");
        assert!(!super::super::win_api::open_web_page("file:///C:/Windows/System32/calc.exe"));
        assert!(!super::super::win_api::open_web_page("C:\\Windows\\System32\\cmd.exe"));
    }

    #[test]
    fn every_language_says_every_line_and_english_is_the_fallback() {
        for (id, w) in ALL {
            for line in [w.title, w.ask, w.done, w.done_kept, w.done_all, w.partial, w.not_ours, w.task_left] {
                assert!(!line.trim().is_empty(), "language {id:#x}");
                assert!(!line.contains('\u{2014}'), "no em dash in language {id:#x}");
            }
            for line in [w.done_kept, w.partial, w.not_ours] {
                assert!(line.contains("{path}"), "language {id:#x} names the folder");
            }
        }
        for (id, w) in ALL {
            assert!(w.task_left.contains("{task}"), "language {id:#x} names the task");
        }
        assert_eq!(for_language(0x10).title, "Disinstalla Xenon");
        assert_eq!(for_language(0x3e).title, "Uninstall Xenon");
    }

    #[test]
    fn inside_is_by_folder_not_by_text() {
        let root = Path::new(r"C:\Users\a\AppData\Local\Programs\Xenon");
        assert!(is_inside(Path::new(r"c:\users\A\appdata\local\programs\xenon\node-runtime\node.exe"), root));
        assert!(is_inside(Path::new(r"C:/Users/a/AppData/Local/Programs/Xenon/server/helper/x.exe"), root));
        assert!(is_inside(root, root));
        assert!(!is_inside(Path::new(r"C:\Users\a\AppData\Local\Programs\Xenon2\node.exe"), root));
        assert!(!is_inside(Path::new(r"C:\Windows\node.exe"), root));
        assert!(!is_inside(Path::new(r"C:\x.exe"), Path::new("")));
    }

    #[test]
    fn keeping_data_leaves_only_server_data() {
        let s = Scratch::new("uninstall-keep");
        let root = s.0.join("Xenon");
        write(&root.join("node-runtime").join("node.exe"), "x");
        write(&root.join("server").join("server.js"), "x");
        write(&root.join("server").join("data").join("settings.json"), "{}");
        write(&root.join("UNINSTALL.bat"), "x");
        assert!(leftovers(&root, true).is_some());
        remove_all_but(&root, "server");
        remove_all_but(&root.join("server"), "data");
        assert!(leftovers(&root, true).is_none());
        assert!(root.join("server").join("data").join("settings.json").is_file());
        remove_tree(&root).unwrap();
        assert!(leftovers(&root, false).is_none());
    }

    #[test]
    fn the_listed_folder_is_read_with_or_without_quotes() {
        use super::super::windows::reg_value;
        let out = |v: &str| format!("\r\nHKEY_CURRENT_USER\\Software\\X\r\n    InstallLocation    REG_SZ    {v}\r\n\r\n");
        assert_eq!(reg_value(&out(r"D:\My Xenon"), "InstallLocation").as_deref(), Some(r"D:\My Xenon"));
        assert_eq!(reg_value(&out(r#""D:\My Xenon""#), "InstallLocation").as_deref(), Some(r"D:\My Xenon"));
        assert_eq!(reg_value(&out(""), "InstallLocation"), None);
        let other = "    InstallLocationOld    REG_SZ    C:\\old\r\n";
        assert_eq!(reg_value(other, "InstallLocation"), None);
    }

    #[test]
    fn a_held_folder_does_not_stop_the_rest() {
        let s = Scratch::new("uninstall-held");
        let root = s.0.join("Xenon");
        write(&root.join("server").join("server.js"), "x");
        write(&root.join("tools").join("a.js"), "x");
        write(&root.join("UNINSTALL.bat"), "x");
        // As the engine's PowerShell worker does until its job ends: server\ is its folder.
        let mut child = std::process::Command::new("cmd")
            .args(["/C", "ping", "-n", "30", "127.0.0.1"])
            .current_dir(root.join("server"))
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        remove_all_but(&root, "");
        let _ = child.kill();
        let _ = child.wait();
        assert!(!root.join("tools").exists() && !root.join("UNINSTALL.bat").exists());
    }

    #[test]
    fn a_junction_is_removed_never_followed() {
        let s = Scratch::new("uninstall-link");
        let target = s.0.join("elsewhere");
        write(&target.join("keep.txt"), "x");
        let link = s.0.join("Xenon").join("server").join("shared");
        std::fs::create_dir_all(link.parent().unwrap()).unwrap();
        let made = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&link)
            .arg(&target)
            .output()
            .unwrap();
        assert!(made.status.success());
        remove_tree(&s.0.join("Xenon")).unwrap();
        assert!(target.join("keep.txt").is_file(), "the junction's target is untouched");
    }
}

#[cfg(windows)]
#[test]
fn phone_mode_puts_back_only_a_missing_task_of_a_carried_engine() {
    use crate::TaskState;
    assert!(windows::task_needs_putting_back(true, TaskState::Missing));
    // Switched off by the user: a decision, not a repair.
    assert!(!windows::task_needs_putting_back(true, TaskState::Disabled));
    assert!(!windows::task_needs_putting_back(true, TaskState::Enabled));
    // An engine installed some other way: its task is not ours to write.
    assert!(!windows::task_needs_putting_back(false, TaskState::Missing));
}
