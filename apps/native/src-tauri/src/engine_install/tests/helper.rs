// The helper the setup carries (tools/engine-bundle/carry-helper.mjs): placed only where none is,
// since the engine keeps its own helper current and one may be held open by a leftover process.

use std::path::Path;
use super::{Scratch, write};
use super::super::*;

#[test]
fn the_carried_helper_only_fills_a_missing_one() {
    assert!(copy::is_helper(Path::new("server/helper/xenon-helper.exe")));
    assert!(copy::is_helper(Path::new("Server/Helper/xenon-helper.exe")));
    assert!(!copy::is_helper(Path::new("server/helpers.js")));
    assert!(!copy::is_helper(Path::new("helper/server")));
    let s = Scratch::new("helper");
    let (src, fresh, kept) = (s.0.join("src"), s.0.join("fresh"), s.0.join("kept"));
    write(&src.join("server/server.js"), "new");
    write(&src.join("server/helper/xenon-helper.exe"), "carried");
    write(&kept.join("server/helper/xenon-helper.exe"), "already there, maybe newer");
    copy::merge_tree(&src, &fresh, &mut copy::Counter::new(2, 0, 100)).unwrap();
    assert_eq!(std::fs::read_to_string(fresh.join("server/helper/xenon-helper.exe")).unwrap(), "carried");
    let mut counter = copy::Counter::new(2, 0, 100);
    copy::merge_tree(&src, &kept, &mut counter).unwrap();
    assert_eq!(std::fs::read_to_string(kept.join("server/helper/xenon-helper.exe")).unwrap(), "already there, maybe newer");
    assert_eq!(std::fs::read_to_string(kept.join("server/server.js")).unwrap(), "new");
    assert_eq!(counter.percent(), 100);
}

// A bundler may drop the executable bit on resources; the Mac helper gets it back after the copy.
#[cfg(target_os = "macos")]
#[test]
fn the_carried_mac_helper_is_made_runnable() {
    use std::os::unix::fs::PermissionsExt;
    let s = Scratch::new("helper-mode");
    let helper = s.0.join("server/helper/xenon-helper");
    write(&helper, "carried");
    std::fs::set_permissions(&helper, std::fs::Permissions::from_mode(0o644)).unwrap();
    posix::make_helper_executable(&s.0);
    assert_eq!(std::fs::metadata(&helper).unwrap().permissions().mode() & 0o777, 0o755);
    posix::make_helper_executable(&s.0.join("nothing-here"));
}
