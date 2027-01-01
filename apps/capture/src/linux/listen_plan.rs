//! Reading `pactl list sink-inputs` and the arguments `parec` takes. Pure, so
//! it is tested on every OS.

use crate::audio::{CHANNELS, RATE};
use crate::listen::same_app;

/// The numbers of the streams the app plays. It is known by its program, or by
/// the name it gives itself (a Flatpak's program can be a launcher's).
pub fn streams_of(listing: &str, app: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut number = None;
    for line in listing.lines() {
        if let Some(n) = line.strip_prefix("Sink Input #") {
            number = Some(n.trim()).filter(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()));
            continue;
        }
        let Some((key, value)) = line.trim().split_once(" = ") else { continue };
        let names = matches!(key, "application.process.binary" | "application.name");
        if let (true, Some(n)) = (names && same_app(value.trim_matches('"'), app), number) {
            if !out.iter().any(|o| o == n) {
                out.push(n.to_owned());
            }
        }
    }
    out
}

/// Raw stereo on stdout, in small pieces: a tick is 33 ms.
pub fn parec_args(one_stream: bool, key: &str) -> Vec<String> {
    let from = if one_stream { format!("--monitor-stream={key}") } else { format!("--device={key}") };
    vec![
        from,
        "--raw".into(),
        "--format=s16le".into(),
        format!("--rate={RATE}"),
        format!("--channels={CHANNELS}"),
        "--latency-msec=20".into(),
        "--client-name=Xenon".into(),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIST: &str = "Sink Input #41\n\tDriver: PipeWire\n\tProperties:\n\t\tapplication.name = \"Spotify\"\n\t\tapplication.process.binary = \"spotify\"\n\nSink Input #57\n\tProperties:\n\t\tapplication.name = \"Firefox\"\n\t\tapplication.process.binary = \"firefox\"\n\nSink Input #58\n\tProperties:\n\t\tapplication.name = \"Firefox\"\n";

    #[test]
    fn finds_every_stream_of_an_app_once() {
        assert_eq!(streams_of(LIST, "spotify"), vec!["41"]);
        assert_eq!(streams_of(LIST, "firefox"), vec!["57", "58"]);
        assert!(streams_of(LIST, "discord").is_empty());
        assert!(streams_of("Sink Input #x; rm\n\tapplication.name = \"a\"", "a").is_empty());
        assert!(streams_of("", "a").is_empty());
    }

    #[test]
    fn listens_to_the_output_or_to_one_stream() {
        assert_eq!(parec_args(false, "out.monitor")[0], "--device=out.monitor");
        assert_eq!(parec_args(true, "41")[0], "--monitor-stream=41");
    }
}
