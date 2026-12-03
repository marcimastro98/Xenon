//! The handoff run against an engine: a fake one on a free port with a stand-in
//! updater, the real start of an updater, and (ignored) a real installed engine.

use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;

use super::super::handoff::{decide, Plan};
use super::super::handoff_stage as files;
use super::super::*;
use super::handoff::fake_bundle;
use super::{write, Scratch};

/// An engine on a free port: /version says `old` until POST /update/apply (what
/// the stand-in updater below sends) was answered with `apply`, then `new`.
fn fake_engine(old: &'static str, new: &'static str, apply: &'static str) -> (u16, Arc<AtomicUsize>) {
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
                count.fetch_add(1, Ordering::SeqCst);
                applied.store(apply.contains("true"), Ordering::SeqCst);
                apply.to_string()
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

/// Stands in for the installed engine's updater: it makes the fake engine update.
fn updater_that_applies(root: &Path, port: u16) -> Result<(), String> {
    assert!(root.join("server/data/update/staged.json").is_file(), "started only once the build is staged");
    http::request(port, "POST", "/update/apply", "", std::time::Duration::from_secs(5)).map(|_| ()).ok_or("no answer".into())
}

#[test]
fn the_installed_engines_updater_is_started_and_the_engine_answers_with_the_new_version() {
    let s = Scratch::new("handoff-ok");
    let bundle = fake_bundle(&s.0.join("bundle"), "5.3.2");
    let root = s.0.join("root");
    write(&root.join("server/server.js"), "5.3.1");
    let (port, asked) = fake_engine("5.3.1", "5.3.2", r#"{"ok":true,"started":true}"#);
    assert_eq!(handoff::hand_over_with(&bundle, &root, port, updater_that_applies), Ok(()));
    assert_eq!(asked.load(Ordering::SeqCst), 1);
}

#[test]
fn an_updater_that_cannot_start_ends_the_handoff_with_its_reason() {
    let s = Scratch::new("handoff-no-updater");
    let bundle = fake_bundle(&s.0.join("bundle"), "5.3.2");
    let root = s.0.join("root");
    write(&root.join("server/server.js"), "5.3.1");
    let (port, asked) = fake_engine("5.3.1", "5.3.2", r#"{"ok":true,"started":true}"#);
    let name = if cfg!(windows) { "update-apply.ps1" } else { "update-apply.sh" };
    assert_eq!(handoff::hand_over(&bundle, &root, port), Err(format!("launch: no {name}")));
    assert_eq!(asked.load(Ordering::SeqCst), 0, "the engine itself is never asked: old ones open a browser tab");
}

/// The real start, with an updater that only writes down what it was given:
/// the port, and quiet, which keeps every updater since 5.0 from opening a tab.
#[test]
fn the_updater_is_started_with_the_port_and_told_to_open_no_browser_tab() {
    #[cfg(target_os = "linux")]
    if crate::backend_nudge_linux::find_in_path("systemd-run").is_some() {
        return; // there it goes to a user unit of systemd, which a test machine may not run
    }
    let s = Scratch::new("handoff-launch");
    let out = s.0.join("given.txt");
    if cfg!(windows) {
        write(
            &s.0.join("server/update-apply.ps1"),
            &format!("param([switch]$NoElevate)\nSet-Content -LiteralPath '{}' -Value \"$env:XENON_PORT $env:XENON_UPDATE_QUIET $NoElevate\"\n", out.display()),
        );
    } else {
        write(
            &s.0.join("server/update-apply.sh"),
            &format!("printf '%s %s' \"$XENON_PORT\" \"$XENON_UPDATE_QUIET\" > '{}'\n", out.display()),
        );
    }
    assert_eq!(super::super::handoff_launch::launch(&s.0, 4567), Ok(()));
    let mut given = String::new();
    for _ in 0..100 {
        given = std::fs::read_to_string(&out).unwrap_or_default();
        if !given.trim().is_empty() {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    let expected = if cfg!(windows) { "4567 1 True" } else { "4567 1" };
    assert_eq!(given.trim(), expected);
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
