// Which of two engine versions is newer, betas included, so the setup of a beta
// places its engine over the last stable one (5.3.1 < 5.3.2-beta.1) and the
// stable setup after the betas places its own (5.3.2-beta.2 < 5.3.2). Semver
// precedence, written by hand like packages/core/src/release-order.js: no crate.

use std::cmp::Ordering;

/// Numbers before the `-`, dot by dot; the words after it; build metadata dropped.
/// Anything unreadable counts as 0, as before.
fn split(v: &str) -> (Vec<u64>, Vec<&str>) {
    let v = v.trim().trim_start_matches(['v', 'V']);
    let v = v.split('+').next().unwrap_or("");
    let (core, pre) = v.split_once('-').unwrap_or((v, ""));
    let nums = core.split('.').map(|p| p.parse().unwrap_or(0)).collect();
    let pre = if pre.is_empty() { Vec::new() } else { pre.split('.').collect() };
    (nums, pre)
}

/// A release ranks above its own prereleases; numbers by value and below words.
fn compare_pre(a: &[&str], b: &[&str]) -> Ordering {
    match (a.is_empty(), b.is_empty()) {
        (true, true) => return Ordering::Equal,
        (true, false) => return Ordering::Greater,
        (false, true) => return Ordering::Less,
        (false, false) => {}
    }
    for (x, y) in a.iter().zip(b) {
        let order = match (x.parse::<u64>(), y.parse::<u64>()) {
            (Ok(m), Ok(n)) => m.cmp(&n),
            (Ok(_), Err(_)) => Ordering::Less,
            (Err(_), Ok(_)) => Ordering::Greater,
            _ => x.cmp(y),
        };
        if order != Ordering::Equal {
            return order;
        }
    }
    a.len().cmp(&b.len())
}

/// "5.1.0" > "5.0.12" and 5.3.2-beta.1 < 5.3.2-beta.2 < 5.3.2.
pub fn version_newer(a: &str, b: &str) -> bool {
    let (core_a, pre_a) = split(a);
    let (core_b, pre_b) = split(b);
    core_a.cmp(&core_b).then_with(|| compare_pre(&pre_a, &pre_b)) == Ordering::Greater
}
