// Tests of handing the carried engine to an older installed one: when it is done,
// what is staged, and the conversation with a fake engine.

use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;

use super::super::handoff::{decide, Facts, Plan};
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

fn fake_bundle(dir: &Path, version: &str) -> Bundle {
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

/// An engine on a free port: /version says `old` until /update/apply was asked
/// `busy` times with an answer of `apply`, then `new`.
fn fake_engine(old: &'static str, new: &'static str, apply: &'static str, busy: usize) -> (u16, Arc<AtomicUsize>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let asked = Arc::new(AtomicUsize::new(0));
    let applied = Arc::new(AtomicBool::new(false));
    let count = asked.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut line = String::new();
            let _ = reader.read_line(&mut line);
            // Read the whole request, body included, as the engine does: on
            // Windows a socket closed with unread data is reset, answer and all.
            let mut header = String::new();
            let mut length = 0;
            while reader.read_line(&mut header).is_ok_and(|n| n > 2) {
                if let Some(v) = header.to_ascii_lowercase().strip_prefix("content-length:") {
                    length = v.trim().parse().unwrap_or(0);
                }
                header.clear();
            }
            let mut body = vec![0; length];
            let _ = std::io::Read::read_exact(&mut reader, &mut body);
            let body = if line.starts_with("POST /update/apply") {
                let n = count.fetch_add(1, Ordering::SeqCst) + 1;
                if n <= busy {
                    r#"{"ok":false,"error":"apply_in_flight"}"#.to_string()
                } else {
                    applied.store(apply.contains("true"), Ordering::SeqCst);
                    apply.to_string()
                }
            } else {
                let v = if applied.load(Ordering::SeqCst) { new } else { old };
                format!(r#"{{"version":"{v}"}}"#)
            };
            let mut out = stream;
            let _ = write!(out, "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        }
    });
    (port, asked)
}

#[test]
fn the_installed_engine_is_asked_to_apply_and_answers_with_the_new_version() {
    let s = Scratch::new("handoff-ok");
    let bundle = fake_bundle(&s.0.join("bundle"), "5.3.2");
    let root = s.0.join("root");
    write(&root.join("server/server.js"), "5.3.1");
    let (port, asked) = fake_engine("5.3.1", "5.3.2", r#"{"ok":true,"started":true}"#, 1);
    assert_eq!(handoff::hand_over(&bundle, &root, port), Ok(()));
    assert_eq!(asked.load(Ordering::SeqCst), 2, "asked again after it was busy");
}

#[test]
fn an_engine_that_refuses_ends_the_handoff_with_its_reason() {
    let s = Scratch::new("handoff-refused");
    let bundle = fake_bundle(&s.0.join("bundle"), "5.3.2");
    let root = s.0.join("root");
    write(&root.join("server/server.js"), "5.3.1");
    let (port, _) = fake_engine("5.3.1", "5.3.2", r#"{"ok":false,"error":"git_checkout"}"#, 0);
    assert_eq!(handoff::hand_over(&bundle, &root, port), Err("apply: git_checkout".to_string()));
}

/// The whole handoff against a real installed engine, its own updater included.
/// tools/engine-handoff-e2e.mjs runs it in a Linux container over a 5.3.1 engine;
/// on its own it needs XENON_E2E_ROOT (the install), XENON_E2E_BUNDLE (a carried
/// engine), XENON_E2E_PORT and XENON_E2E_EXPECT (`updated`, `rolled_back`, or
/// `left` for an updater that cannot copy on this machine).
#[test]
#[ignore = "needs a real installed engine: tools/engine-handoff-e2e.mjs"]
fn e2e_a_real_engine_takes_the_carried_one_or_keeps_its_own() {
    let var = |k: &str| std::env::var(k).unwrap_or_else(|_| panic!("{k} is not set"));
    let root = std::path::PathBuf::from(var("XENON_E2E_ROOT"));
    let bundle = Bundle::open(Path::new(&var("XENON_E2E_BUNDLE"))).expect("a carried engine");
    let port: u16 = var("XENON_E2E_PORT").parse().unwrap();
    let version = |p| http::get_json(p, "/version").and_then(|v| Some(v.get("version")?.as_str()?.to_string()));
    let before = version(port).expect("the installed engine answers");

    let facts = handoff::gather(&bundle, port, Some(&root));
    if var("XENON_E2E_EXPECT") == "left" {
        assert_eq!(decide(&facts), Plan::Leave("no_rsync"), "{facts:?}");
        return;
    }
    assert_eq!(decide(&facts), Plan::Hand, "{facts:?}");
    let result = handoff::hand_over(&bundle, &root, port);
    // A rollback starts the old engine again: wait for it as the app would.
    let mut after = None;
    for _ in 0..90 {
        after = version(port);
        if after.is_some() {
            break;
        }
        std::thread::sleep(std::time::Duration::from_secs(2));
    }
    match var("XENON_E2E_EXPECT").as_str() {
        "updated" => {
            assert_eq!(result, Ok(()));
            assert_eq!(after.as_deref(), Some(bundle.version.as_str()));
        }
        _ => {
            assert!(result.is_err(), "{result:?}");
            files::unstage(&root, &bundle.version);
            assert_eq!(after.as_deref(), Some(before.as_str()), "the old engine is back");
            assert_eq!(files::staged_version(&root), None, "nothing left for the engine to retry");
        }
    }
}
