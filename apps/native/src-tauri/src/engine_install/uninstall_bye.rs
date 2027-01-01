//! Where the uninstall sends the person when it is done: the goodbye page, with
//! what the Game performance tile last said about the FPS.

use std::path::Path;

/// The words server/performance/fps-outcome.js writes (its STATES), and nothing else.
const FPS_STATES: [&str; 8] = ["service", "own", "nopm", "signin", "rights", "stopping", "behind", "quiet"];

/// The goodbye page in the Windows language when the site has it (docs/<lang>/bye.html),
/// in English otherwise, with what the Game performance tile last said about the FPS.
/// Primary language ids from winnt.h.
pub(super) fn bye_page(primary: u16, fps: Option<&str>) -> String {
    let lang = match primary {
        0x10 => "it/",
        0x0a => "es/",
        0x0c => "fr/",
        0x11 => "ja/",
        0x12 => "ko/",
        0x04 => "zh/",
        _ => "",
    };
    let fps = fps.filter(|s| FPS_STATES.contains(s)).map(|s| format!("&fps={s}")).unwrap_or_default();
    format!("https://xenon-app.com/{lang}bye.html?os=win{fps}")
}

/// server/data/fps-outcome.json: one word from FPS_STATES, or nothing.
pub(super) fn fps_outcome(root: &Path) -> Option<&'static str> {
    let text = std::fs::read_to_string(root.join("server").join("data").join("fps-outcome.json")).ok()?;
    let value: serde_json::Value = serde_json::from_str(&text).ok()?;
    let state = value.get("state")?.as_str()?;
    FPS_STATES.iter().copied().find(|s| *s == state)
}
