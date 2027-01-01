use super::*;

#[test]
fn a_request_names_a_few_sources_once() {
    assert_eq!(wanted(r#"{"sources":["","Spotify","spotify "]}"#).unwrap(), vec!["", "spotify"]);
    assert_eq!(wanted(r#"{"sources":[]}"#).unwrap(), Vec::<String>::new());
    assert_eq!(wanted(r#"{"sources":["a","b","c","d","e","f"]}"#).unwrap().len(), MAX_SOURCES);
    assert!(wanted(r#"{"sources":["a\nb"]}"#).unwrap().is_empty());
    assert!(wanted(&format!(r#"{{"sources":["{}"]}}"#, "x".repeat(65))).unwrap().is_empty());
    assert!(wanted("nope").is_none());
    assert!(wanted(r#"{"sources":[1]}"#).is_none());
}

#[test]
fn an_app_is_named_with_or_without_exe() {
    assert!(same_app("Spotify.exe", "spotify"));
    assert!(same_app("spotify", "Spotify.EXE"));
    assert!(!same_app("SpotifyHelper.exe", "spotify"));
    assert!(!same_app("", ""));
}

struct Open;
impl Tap for Open {
    fn alive(&self) -> bool {
        true
    }
}

#[test]
fn silence_is_said_once() {
    let mut s = Source::new();
    assert!(s.read().is_none());
    let ring = Ring::default();
    s.taps.insert("x".into(), (ring.clone(), Box::new(Open)));
    assert!(s.read().is_none());
    let loud: Vec<i16> = (0..WINDOW * 2).map(|i| if (i / 50) % 2 == 0 { 9000 } else { -9000 }).collect();
    ring.push(&loud);
    assert!(s.read().unwrap().level > 0.5);
    ring.push(&vec![0; WINDOW * 2]);
    let sent = (0..40).filter_map(|_| { ring.push(&[0, 0]); s.read() }).collect::<Vec<_>>();
    assert!(sent.last().unwrap().silent());
    assert_eq!(sent.iter().filter(|r| r.silent()).count(), 1);
}

#[test]
fn the_ring_keeps_one_window() {
    let ring = Ring::default();
    ring.push(&vec![16_384; WINDOW * 4]);
    ring.push(&[-16_384, 0]);
    let got = ring.latest().unwrap();
    assert_eq!(got.len(), WINDOW);
    assert_eq!((got[0], *got.last().unwrap()), (0.5, -0.25));
}

#[test]
fn a_reading_is_written_in_thousandths() {
    let r = Reading { bands: [0.5; 32], bass: 0.1234, mid: 0.0, treble: 1.0, level: 0.9999, beats: 7 };
    let v = line_of("spotify", &r);
    assert_eq!((v["bass"].as_u64(), v["level"].as_u64(), v["beats"].as_u64()), (Some(123), Some(1000), Some(7)));
    assert_eq!(v["bands"].as_array().unwrap().len(), 32);
}

#[test]
fn an_app_that_closes_while_it_plays_is_not_heard_fading() {
    let mut s = Source::new();
    let ring = Ring::default();
    s.taps.insert("x".into(), (ring.clone(), Box::new(Open)));
    ring.push(&vec![9000; WINDOW * 2]);
    ring.push(&(0..WINDOW * 2).map(|i| if (i / 50) % 2 == 0 { 9000 } else { -9000 }).collect::<Vec<i16>>());
    assert!(s.read().is_some());
    s.taps.clear();
    assert!((0..40).all(|_| s.read().is_none()));
    assert!(s.quiet);
}
