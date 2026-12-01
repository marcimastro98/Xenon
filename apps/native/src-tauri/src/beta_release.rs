// Where the app's own update comes from when the dashboard is on a beta.
//
// The built-in updater endpoint (tauri.conf.json) is the newest STABLE
// release's latest.json: GitHub's "latest" never names a prerelease. A
// dashboard on the beta track sends the beta's tag with the install signal
// (`xenon-update:install?tag=v5.3.2-beta.2`, js/update/versions.js
// shellInstallSignal), and only that exact shape of tag picks the beta's own
// latest.json. Everything else is ignored and the built-in endpoint is used.
// The download is still checked against the pinned minisign key, and the
// updater's own comparator still refuses anything that is not newer.

const RELEASES: &str = "https://github.com/marcimastro98/Xenon/releases/download";

/// `v` + x.y.z + `-` + a prerelease of letters, digits and single dots, the
/// shape of a beta tag (`v5.3.2-beta.1`). Checked by hand: no regex crate.
pub(crate) fn is_beta_tag(tag: &str) -> bool {
    let Some(rest) = tag.strip_prefix('v') else { return false };
    let Some((core, pre)) = rest.split_once('-') else { return false };
    let parts: Vec<&str> = core.split('.').collect();
    let core_ok = parts.len() == 3
        && parts.iter().all(|p| !p.is_empty() && p.len() <= 9 && p.bytes().all(|b| b.is_ascii_digit()));
    let pre_ok = !pre.is_empty()
        && pre.len() <= 32
        && pre.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.')
        && !pre.starts_with('.')
        && !pre.ends_with('.')
        && !pre.contains("..");
    core_ok && pre_ok
}

/// The latest.json of a beta's own release, or `None` for anything that is
/// not exactly a beta tag.
pub(crate) fn beta_endpoint(tag: &str) -> Option<tauri::Url> {
    if !is_beta_tag(tag) {
        return None;
    }
    tauri::Url::parse(&format!("{RELEASES}/{tag}/latest.json")).ok()
}

/// The `tag` an install signal carries, if any (`xenon-update:install?tag=…`).
pub(crate) fn signal_tag(url: &tauri::Url) -> Option<String> {
    url.query_pairs()
        .find(|(k, _)| k == "tag")
        .map(|(_, v)| v.into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn beta_tags_pass_and_everything_else_is_refused() {
        for ok in ["v5.3.2-beta.1", "v5.3.2-beta.10", "v6.0.0-rc.1", "v5.3.2-beta"] {
            assert!(is_beta_tag(ok), "{ok}");
        }
        for bad in [
            "", "5.3.2-beta.1", "v5.3.2", "v5.3-beta.1", "v5.3.2.1-beta", "v5.3.2-", "v5.3.2-beta..1",
            "v5.3.2-.beta", "v5.3.2-beta.", "v5.3.2-beta/1", "v5.3.2-beta%2F..", "v5.3.2-beta 1",
            "v5.3.2-beta.1/../../evil", "va.b.c-beta", "v1234567890.0.0-beta",
            "v5.3.2-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        ] {
            assert!(!is_beta_tag(bad), "{bad}");
        }
    }

    #[test]
    fn a_beta_tag_points_at_its_own_release() {
        let url = beta_endpoint("v5.3.2-beta.2").expect("a beta tag");
        assert_eq!(
            url.as_str(),
            "https://github.com/marcimastro98/Xenon/releases/download/v5.3.2-beta.2/latest.json"
        );
        assert!(beta_endpoint("v5.3.2").is_none(), "a stable tag keeps the built-in endpoint");
        assert!(beta_endpoint("../latest").is_none());
    }

    #[test]
    fn the_tag_is_read_from_the_signal() {
        let url = tauri::Url::parse("xenon-update:install?tag=v5.3.2-beta.1").unwrap();
        assert_eq!(signal_tag(&url).as_deref(), Some("v5.3.2-beta.1"));
        let plain = tauri::Url::parse("xenon-update:install").unwrap();
        assert_eq!(signal_tag(&plain), None);
    }

    #[test]
    fn the_tag_survives_the_nonce_check() {
        let n = "0123456789abcdef0123456789abcdef";
        let raw = tauri::Url::parse(&format!("xenon-update:install?tag=v5.3.2-beta.1&xn={n}")).unwrap();
        let clean = crate::nav_policy::verified_signal(&raw, n).expect("the launch's nonce");
        assert_eq!(signal_tag(&clean).as_deref(), Some("v5.3.2-beta.1"));
    }
}
