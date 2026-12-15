// Tests of handing the carried engine to an older installed one: when it is done,
// what is staged, and the conversation with a fake engine.

use std::path::Path;
use std::time::Duration;

use super::super::handoff::{decide, Facts, Plan};
use super::super::handoff_wait::{next, Look, Next};
use super::super::handoff_stage::{self as files, Attempt};
use super::super::*;
use super::{write, Scratch};

fn facts() -> Facts {
    Facts {
        bundle: "5.3.2-beta.2".into(),
        running: Some("5.3.1".into()),
        on_disk: Some("5.3.1".into()),
        supported: true,
        staged: None,
        managed: false,
        writable: true,
        copies: true,
        out_of_reach: false,
        last: None,
        now: 1_000_000,
    }
}

#[test]
fn a_newer_carried_engine_is_handed_to_the_installed_one() {
    assert_eq!(decide(&facts()), Plan::Hand);
    // The stable setup after the betas hands its engine over too.
    let f = Facts { bundle: "5.3.2".into(), running: Some("5.3.2-beta.2".into()), on_disk: Some("5.3.2-beta.2".into()), ..facts() };
    assert_eq!(decide(&f), Plan::Hand);
}

#[test]
fn an_engine_as_new_or_newer_is_left_alone() {
    let same = Facts { running: Some("5.3.2-beta.2".into()), on_disk: Some("5.3.2-beta.2".into()), ..facts() };
    assert_eq!(decide(&same), Plan::Leave("current"));
    let newer = Facts { running: Some("5.4.0".into()), on_disk: Some("5.4.0".into()), ..facts() };
    assert_eq!(decide(&newer), Plan::Leave("current"));
    assert_eq!(decide(&Facts { running: None, ..facts() }), Plan::Leave("no_version"));
}

#[test]
fn only_the_engine_in_the_registered_folder_is_updated() {
    // A checkout started by hand on the same port, or a second install.
    assert_eq!(decide(&Facts { on_disk: Some("5.2.0".into()), ..facts() }), Plan::Leave("other_engine"));
    assert_eq!(decide(&Facts { on_disk: None, ..facts() }), Plan::Leave("other_engine"));
}

#[test]
fn what_the_engine_or_the_system_owns_is_left_to_them() {
    assert_eq!(decide(&Facts { managed: true, ..facts() }), Plan::Leave("managed"));
    assert_eq!(decide(&Facts { supported: false, ..facts() }), Plan::Leave("unsupported"));
    assert_eq!(decide(&Facts { staged: Some("5.3.1".into()), ..facts() }), Plan::Leave("staged"));
    assert_eq!(decide(&Facts { writable: false, ..facts() }), Plan::Leave("read_only"));
    assert_eq!(decide(&Facts { copies: false, ..facts() }), Plan::Leave("no_rsync"));
}

#[test]
fn an_engine_its_updater_could_not_stop_is_never_handed_over() {
    // Before 5.1.0 the engine's logon task ran with highest privileges: started by
    // the Task Scheduler, that engine refuses PROCESS_TERMINATE to this unelevated
    // app and to the updater it starts. The updater would copy the new files under
    // the old engine, find the old version answering and roll back, every day.
    assert_eq!(decide(&Facts { out_of_reach: true, ..facts() }), Plan::Leave("engine_out_of_reach"));
}

#[test]
fn the_engines_listener_is_read_from_the_tcp_tables() {
    use super::super::handoff_reach::listeners_in;
    // MIB_TCPTABLE_OWNER_PID: a count, then rows of state, address, port in
    // network byte order, remote address, remote port, process id.
    let row4 = |port: u16, pid: u32| -> Vec<u8> {
        [2u32, 0x0100_007f, u32::from(port.to_be()), 0, 0, pid].iter().flat_map(|v| v.to_le_bytes()).collect()
    };
    let mut v4 = 2u32.to_le_bytes().to_vec();
    v4.extend(row4(3030, 4242));
    v4.extend(row4(5353, 99));
    assert_eq!(listeners_in(&v4, false, 3030), vec![4242]);
    assert_eq!(listeners_in(&v4, false, 3031), Vec::<u32>::new());
    // MIB_TCP6TABLE_OWNER_PID: the address and its scope come before the port.
    let mut row6 = vec![0u8; 16];
    for v in [0u32, u32::from(3030u16.to_be())] {
        row6.extend(v.to_le_bytes());
    }
    row6.extend([0u8; 16]);
    for v in [0u32, 0, 2, 777] {
        row6.extend(v.to_le_bytes());
    }
    let mut v6 = 1u32.to_le_bytes().to_vec();
    v6.extend(row6);
    assert_eq!(listeners_in(&v6, true, 3030), vec![777]);
    // A table cut short, or one claiming more rows than it holds, reads only whole rows.
    assert_eq!(listeners_in(&v4[..30], false, 3030), vec![4242]);
    assert_eq!(listeners_in(&[9, 0, 0, 0], false, 3030), Vec::<u32>::new());
    assert_eq!(listeners_in(&[], true, 3030), Vec::<u32>::new());
}

/// One look at the update, as the app takes it every two seconds.
fn look(updated: bool, running: bool, rolled_back: Option<&str>, minutes: u64) -> Look {
    let rolled_back = rolled_back.map(str::to_string);
    Look { updated, updater_running: running, rolled_back, ended_before: !running, elapsed: Duration::from_secs(minutes * 60) }
}

#[test]
fn the_staged_build_is_never_taken_from_an_updater_that_still_runs() {
    // A slow updater (a big backup, an antivirus, a slow npm): the app used to give
    // up after 3 minutes without the engine stopping, or 6 without the new version,
    // and took the staged files away under it.
    assert_eq!(next(&look(false, true, None, 4)), Next::Wait, "the engine has not stopped yet");
    assert_eq!(next(&look(false, true, None, 7)), Next::Wait, "npm is still running");
    // It wrote its failed result but is still restoring: wait until it has ended.
    assert_eq!(next(&look(false, true, Some("npm_install_failed"), 9)), Next::Wait);
    assert_eq!(next(&look(false, true, None, 12)), Next::Wait, "past where the splash gave up");
}

#[test]
fn the_handoff_ends_when_the_new_version_answers_or_the_updater_has_ended() {
    assert_eq!(next(&look(true, true, None, 2)), Next::Done);
    assert_eq!(next(&look(true, false, None, 40)), Next::Done);
    assert_eq!(
        next(&look(false, false, Some("npm_install_failed"), 9)),
        Next::Failed("the updater rolled back: npm_install_failed".into())
    );
    // One that never got going (no worker), or died without a word: seen ended twice.
    assert_eq!(next(&look(false, false, None, 0)), Next::Failed("the updater ended without the new version".into()));
    let first = Look { ended_before: false, ..look(false, false, None, 3) };
    assert_eq!(next(&first), Next::Wait, "one /version that missed its answer is looked at again");
    let said = Look { ended_before: false, ..look(false, false, Some("copy_failed"), 3) };
    assert_eq!(next(&said), Next::Failed("the updater rolled back: copy_failed".into()), "its own word needs no second look");
}

#[test]
fn an_updater_that_hangs_is_given_up_on_and_its_files_are_left_to_it() {
    assert_eq!(next(&look(false, true, None, 29)), Next::Wait);
    assert_eq!(next(&look(false, true, None, 30)), Next::Hung);
    assert_eq!(next(&look(false, true, Some("verify_failed"), 31)), Next::Hung);
}

#[test]
fn the_windows_updater_is_followed_through_the_workers_it_starts() {
    use super::super::handoff_launch::chain_alive;
    let ps = |id: u32, parent: u32| (id, parent, "powershell.exe".to_string());
    // The app started 100; it started its -Worker (200) and ended.
    let worker = [ps(200, 100), (4, 0, "System".into())];
    assert!(chain_alive(&worker, 100));
    // The worker hands the rest to the updater the update installed (-Resume), and waits for it.
    assert!(chain_alive(&[ps(200, 100), ps(300, 200)], 100));
    assert!(chain_alive(&[(100, 1, "POWERSHELL.EXE".into())], 100), "the first one, before it started the worker");
    // All gone: the robocopy it ran, the engine's own PowerShell worker and the
    // restarted engine are not the updater.
    let after = [
        (500, 300, "robocopy.exe".to_string()),
        ps(600, 700),
        (700, 800, "node.exe".into()),
    ];
    assert!(!chain_alive(&after, 100));
    assert!(!chain_alive(&[], 100));
}

#[test]
fn an_updater_that_needs_rsync_is_not_asked_where_there_is_none() {
    let s = Scratch::new("handoff-copies");
    // An older applier: rsync only. Whether it can run depends on this machine.
    write(&s.0.join("server/update-apply.sh"), "rsync -a \"$ROOT_DIR\"/ \"$BACKUP_DIR\"/\n");
    let rsync_here = std::env::var_os("PATH").is_some_and(|p| std::env::split_paths(&p).any(|d| d.join("rsync").is_file()));
    assert_eq!(files::applier_copies(&s.0), cfg!(windows) || rsync_here);
    write(&s.0.join("server/updates/copy-tree.sh"), "copy_tree() { # rsync, else find and tar\n}\n");
    assert!(files::applier_copies(&s.0), "an applier that copies without rsync");
}

#[test]
fn a_failed_handoff_waits_a_day_before_the_same_version_tries_again() {
    let failed = |version: &str, at: u64, state: &str| Some(Attempt { version: version.into(), at, state: state.into() });
    let f = |last| Facts { last, ..facts() };
    assert_eq!(decide(&f(failed("5.3.2-beta.2", 999_000, "failed"))), Plan::Leave("tried"));
    // The macOS updater closes the app before it knows: "started" counts as tried.
    assert_eq!(decide(&f(failed("5.3.2-beta.2", 999_000, "started"))), Plan::Leave("tried"));
    assert_eq!(decide(&f(failed("5.3.2-beta.2", 1_000_000 - 24 * 3600, "failed"))), Plan::Hand, "a day later");
    assert_eq!(decide(&f(failed("5.3.2-beta.1", 999_000, "failed"))), Plan::Hand, "another version");
    assert_eq!(decide(&f(failed("5.3.2-beta.2", 999_000, "done"))), Plan::Hand, "done before, older again now");
}

#[test]
fn the_staged_build_has_what_the_release_zip_has_and_nothing_the_updater_protects() {
    for kept in ["server/server.js", "package.json", "packages/core/src/format.js", "server/js/app.js", "server/updates/x.js"] {
        assert!(!files::left_out(Path::new(kept)), "{kept}");
    }
    for out in [
        "node_modules/ws/index.js", "packages/mcp/node_modules/a.js", "node-runtime/node.exe", ".git/HEAD",
        "server/data/settings.json", "server/helper/xenon-helper.exe", "server/shared/format.js",
        "server/presentmon/p.exe", "server/ffmpeg/ffmpeg", "server/whisper/w", "server/icue-sdk/x.dll",
        "server/mediaremote/m", "Server/Data/x",
    ] {
        assert!(files::left_out(Path::new(out)), "{out}");
    }
}

pub(super) fn fake_bundle(dir: &Path, version: &str) -> Bundle {
    write(&dir.join("bundle.json"), &format!(r#"{{"version":"{version}","files":["server/server.js"]}}"#));
    write(&dir.join("app/server/server.js"), version);
    write(&dir.join("app/server/js/app.js"), "app");
    write(&dir.join("app/package.json"), &format!(r#"{{"version":"{version}"}}"#));
    write(&dir.join("app/node_modules/ws/index.js"), "dep");
    write(&dir.join("app/server/data/settings.json"), "not the user's");
    write(&dir.join("app/server/helper/xenon-helper"), "helper");
    write(&dir.join(RUNTIME_DIR).join(if cfg!(windows) { "node.exe" } else { "bin/node" }), version);
    Bundle::open(dir).unwrap()
}

#[test]
fn staging_puts_the_build_where_the_engine_takes_it_and_unstage_takes_it_back() {
    let s = Scratch::new("handoff-stage");
    let bundle = fake_bundle(&s.0.join("bundle"), "5.3.2");
    let root = s.0.join("root");
    write(&root.join("server/server.js"), "5.3.1");
    write(&root.join("server/data/settings.json"), "mine");
    let mut calls = 0;
    files::stage(&bundle, &root, &mut |_, _| calls += 1).unwrap();
    assert!(calls > 0);
    let app = files::update_dir(&root).join("app");
    assert_eq!(std::fs::read_to_string(app.join("server/server.js")).unwrap(), "5.3.2");
    assert!(app.join("server/js/app.js").is_file());
    assert!(!app.join("node_modules").exists(), "the updater runs npm itself");
    assert!(!app.join("server/data").exists(), "never user data");
    assert!(!app.join("server/helper").exists(), "the engine keeps its helper current");
    assert_eq!(files::staged_version(&root).as_deref(), Some("5.3.2"));
    assert!(!files::update_dir(&root).join("app.handoff").exists());
    assert_eq!(std::fs::read_to_string(root.join("server/data/settings.json")).unwrap(), "mine");

    // A build the engine prepared itself is never taken back, ours is.
    files::unstage(&root, "5.3.1");
    assert_eq!(files::staged_version(&root).as_deref(), Some("5.3.2"));
    files::unstage(&root, "5.3.2");
    assert_eq!(files::staged_version(&root), None);
    assert!(!app.exists());
}

#[test]
fn a_build_the_engine_prepared_meanwhile_is_never_replaced() {
    let s = Scratch::new("handoff-race");
    let bundle = fake_bundle(&s.0.join("bundle"), "5.3.2");
    let root = s.0.join("root");
    write(&root.join("server/server.js"), "5.3.1");
    let upd = files::update_dir(&root);
    write(&upd.join("app/server/server.js"), "engine's own");
    write(&upd.join("staged.json"), r#"{"version":"5.3.1"}"#);
    assert!(files::stage(&bundle, &root, &mut |_, _| {}).is_err());
    assert_eq!(std::fs::read_to_string(upd.join("app/server/server.js")).unwrap(), "engine's own");
    assert!(!upd.join("app.handoff").exists());
}

#[test]
fn answers_are_read_with_a_length_or_in_chunks() {
    let plain = b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 19\r\n\r\n{\"version\":\"5.3.1\"}";
    assert_eq!(http::parse(plain), Some((200, r#"{"version":"5.3.1"}"#.to_string())));
    let chunked = b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\n{\"ok\"\r\n6\r\n:true}\r\n0\r\n\r\n";
    assert_eq!(http::parse(chunked), Some((200, r#"{"ok":true}"#.to_string())));
    assert_eq!(http::parse(b"garbage"), None);
    let cut = b"HTTP/1.1 200 OK\r\nContent-Length: 19\r\n\r\n{\"vers";
    assert_eq!(http::parse(cut), None, "an answer cut short is no answer");
}
