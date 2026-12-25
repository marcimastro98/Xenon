//! macOS: the footprint install.sh leaves. backend.json tells this app where the
//! engine is, and the login agent opens Xenon.app, which starts the engine as
//! its own child (so it inherits the app's Full Disk Access, see lib.rs).

use std::io;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};

const LABEL: &str = "com.marcimastro98.xenon.backend";

fn home() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from).filter(|p| p.is_absolute())
}

fn support_dir() -> Option<PathBuf> {
    Some(support_in(&home()?))
}

fn support_in(home: &Path) -> PathBuf {
    home.join("Library/Application Support/Xenon")
}

pub fn default_root() -> Option<PathBuf> {
    support_dir()
}

pub fn registered_root() -> Option<PathBuf> {
    let entry = crate::backend_entry(&home()?)?;
    entry.parent()?.parent().map(Path::to_path_buf)
}

pub fn after_copy(root: &Path) -> io::Result<()> {
    super::posix::make_runtime_executable(root)?;
    super::posix::make_helper_executable(root);
    Ok(())
}

/// `/Applications/Xenon.app` from `…/Xenon.app/Contents/MacOS/xenon-native`.
/// None while the app runs from the disk image: a login item pointing into
/// /Volumes would vanish with it.
fn app_bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let app = exe.parent()?.parent()?.parent()?.to_path_buf();
    let is_app = app.extension().map(|e| e == "app").unwrap_or(false);
    (is_app && !app.starts_with("/Volumes")).then_some(app)
}

/// The agent opens the app with `--autostart` (a running app ignores it), so a
/// sign-in that this agent wins is still a sign-in: no window, as on Windows.
fn plist(app: &Path, logs: &Path) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/open</string>
    <string>-a</string>
    <string>{app}</string>
    <string>--args</string>
    <string>--autostart</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>ProcessType</key>
  <string>Interactive</string>
  <key>StandardOutPath</key>
  <string>{logs}/backend.log</string>
  <key>StandardErrorPath</key>
  <string>{logs}/backend.err.log</string>
</dict>
</plist>
"#,
        app = super::posix::xml_escape(&app.to_string_lossy()),
        logs = super::posix::xml_escape(&logs.to_string_lossy()),
    )
}

fn write_backend_pointer(home: &Path, root: &Path) -> io::Result<()> {
    let dir = support_in(home);
    std::fs::create_dir_all(&dir)?;
    let entry = root.join("server/server.js");
    let body = serde_json::json!({ "entry": entry, "root": root });
    std::fs::write(dir.join("backend.json"), serde_json::to_vec_pretty(&body)?)
}

fn agent_path(home: &Path) -> PathBuf {
    home.join("Library/LaunchAgents").join(format!("{LABEL}.plist"))
}

/// Writes the login agent for the app at its current place; None when there
/// is no stable place yet (still on the disk image).
fn write_login_agent(home: &Path) -> io::Result<Option<PathBuf>> {
    let Some(app) = app_bundle() else {
        super::log("running from the disk image: no login item until Xenon is in Applications");
        return Ok(None);
    };
    let logs = home.join("Library/Logs/Xenon");
    let path = agent_path(home);
    std::fs::create_dir_all(path.parent().unwrap_or(home))?;
    std::fs::create_dir_all(&logs)?;
    std::fs::write(&path, plist(&app, &logs))?;
    Ok(Some(path))
}

/// An agent written before 5.3.2: it opens the app with no `--autostart`, so
/// the app took every sign-in it won for the user opening it, and showed its
/// window. A legacy agent that runs node itself is not this, and is left alone.
fn opens_as_by_hand(agent: &str) -> bool {
    agent.contains("<string>/usr/bin/open</string>") && !agent.contains("<string>--autostart</string>")
}

/// An install this app made while it ran from the disk image has no login
/// item. Once the app runs from a stable place, write it (it takes effect at
/// the next sign-in; this launch already started the engine). Installs made by
/// install.sh carry no runtime folder and keep theirs, only brought up to date
/// when it still opens the app as if by hand.
pub fn ensure_login_item(root: &Path) {
    let Some(home) = home() else { return };
    let path = agent_path(&home);
    if path.exists() {
        let old = std::fs::read_to_string(&path).map(|t| opens_as_by_hand(&t)).unwrap_or(false);
        if old {
            if let Err(e) = write_login_agent(&home) {
                super::log(&format!("login item: {e}"));
            }
        }
        return;
    }
    if !root.join(super::RUNTIME_DIR).is_dir() {
        return;
    }
    if let Err(e) = write_login_agent(&home) {
        super::log(&format!("login item: {e}"));
    }
}

/// "Nothing at sign-in": the agent goes, the engine stays.
pub fn remove_login_item() -> Result<(), String> {
    let Some(home) = home() else { return Ok(()) };
    remove_agent(&home).map_err(|e| format!("login item not removed: {e}"))
}

/// An install from before backend.json has only the agent to say where its engine is,
/// so that is written down first; if it cannot be, the agent stays.
fn remove_agent(home: &Path) -> io::Result<()> {
    let path = agent_path(home);
    if !path.exists() {
        return Ok(());
    }
    if let Some(root) = crate::backend_entry(home).as_deref().and_then(Path::parent).and_then(Path::parent) {
        write_backend_pointer(home, root)?;
    }
    std::fs::remove_file(&path)
}

fn register_login_agent() -> io::Result<()> {
    let home = home().ok_or_else(|| io::Error::other("HOME is not set"))?;
    let Some(path) = write_login_agent(&home)? else { return Ok(()) };
    if let Some(uid) = crate::current_uid() {
        let domain = format!("gui/{uid}");
        let _ = Command::new("launchctl").args(["bootout", &format!("{domain}/{LABEL}")]).status();
        let _ = Command::new("launchctl").args(["bootstrap", &domain]).arg(&path).status();
    }
    Ok(())
}

pub fn register(root: &Path, _version: &str) -> io::Result<()> {
    write_backend_pointer(&home().ok_or_else(|| io::Error::other("HOME is not set"))?, root)?;
    register_login_agent()?;
    super::posix::write_mode_marker(root)
}

pub fn start(root: &Path, _port: u16) -> io::Result<()> {
    if crate::start_backend_child(&root.join("server/server.js")) {
        Ok(())
    } else {
        Err(io::Error::other("the engine could not be started"))
    }
}

pub fn start_detached_for_test(root: &Path, port: u16) -> io::Result<Child> {
    super::posix::spawn_test_engine(root, port, Command::new(root.join(super::RUNTIME_DIR).join("bin/node")))
}

/// CI only (`--check-register`): the login agent this install writes, checked
/// by plutil in a scratch folder. Nothing is loaded into launchd.
pub fn check_register(root: &Path, scratch: &Path) -> Result<(), String> {
    let app = app_bundle().ok_or("not running from an .app outside a disk image")?;
    let path = scratch.join(format!("{LABEL}.plist"));
    std::fs::write(&path, plist(&app, scratch)).map_err(|e| e.to_string())?;
    let lint = Command::new("plutil").arg("-lint").arg(&path).output().map_err(|e| e.to_string())?;
    if !lint.status.success() {
        return Err(format!("plutil: {}", String::from_utf8_lossy(&lint.stdout).trim()));
    }
    let node = root.join(super::RUNTIME_DIR).join("bin/node");
    if node.is_file() { Ok(()) } else { Err(format!("{} is missing", node.display())) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_agent_opens_the_app_as_a_sign_in() {
        let text = plist(Path::new("/Applications/Xenon.app"), Path::new("/tmp/logs"));
        let args = "<string>/Applications/Xenon.app</string>\n    <string>--args</string>\n    <string>--autostart</string>";
        assert!(text.contains(args), "{text}");
        assert!(!opens_as_by_hand(&text));
    }

    #[test]
    fn removing_the_agent_never_loses_where_the_engine_is() {
        let home = std::env::temp_dir().join(format!("xenon-agent-{}", std::process::id()));
        let root = home.join("Xenon");
        let entry = root.join("server/server.js");
        let agent = agent_path(&home);
        std::fs::create_dir_all(entry.parent().unwrap()).unwrap();
        std::fs::create_dir_all(agent.parent().unwrap()).unwrap();
        std::fs::write(&entry, "").unwrap();
        // Before backend.json: the agent ran node on server.js itself.
        std::fs::write(&agent, format!("<array><string>/usr/local/bin/node</string><string>{}</string></array>", entry.display())).unwrap();
        assert_eq!(crate::backend_entry(&home), Some(entry.clone()));
        remove_agent(&home).unwrap();
        assert!(!agent.exists());
        assert_eq!(crate::backend_entry(&home), Some(entry), "opening Xenon still finds its engine");
        remove_agent(&home).expect("nothing left to remove is fine");
        let _ = std::fs::remove_dir_all(&home);
    }

    #[test]
    fn only_an_old_open_agent_is_rewritten() {
        let old = "<array>\n<string>/usr/bin/open</string>\n<string>-a</string>\n<string>/Applications/Xenon.app</string>\n</array>";
        assert!(opens_as_by_hand(old));
        let node = "<array>\n<string>/opt/homebrew/bin/node</string>\n<string>/x/server/server.js</string>\n</array>";
        assert!(!opens_as_by_hand(node), "a legacy node agent is not touched");
    }
}
