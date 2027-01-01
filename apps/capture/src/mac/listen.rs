//! What the Mac plays, for the spectrum (listen.rs): ScreenCaptureKit's sound
//! (macOS 13), of the whole Mac or of one app. Its picture is asked for at two
//! pixels, as slowly as it goes, and thrown away. The grant is the system's
//! own Screen Recording prompt, the only one that gives the sound of others.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use objc2_core_foundation::CFRetained;
use objc2_core_media::{CMSampleBuffer, CMTime};
use objc2_core_video::CVPixelBuffer;

use super::{media, sck};
use crate::listen::{Deaf, Ring, Tap};
use crate::proto::Fail;

pub struct Ears;

struct Hear {
    ring: Ring,
    gone: AtomicBool,
}

impl sck::Sink for Hear {
    fn picture(&self, _picture: CFRetained<CVPixelBuffer>) {}
    fn sound(&self, buffer: &CMSampleBuffer) {
        if let Some((_, samples)) = media::sound_of(buffer) {
            self.ring.push(&samples);
        }
    }
    fn ended(&self, _code: isize) {
        self.gone.store(true, Ordering::SeqCst);
    }
}

struct Listening {
    hear: Arc<Hear>,
    _stream: sck::Stream,
}
// The stream is only started and stopped, one thread at a time.
unsafe impl Send for Listening {}

impl Tap for Listening {
    fn alive(&self) -> bool {
        !self.hear.gone.load(Ordering::SeqCst)
    }
}

fn deaf(e: Fail) -> Deaf {
    match e.code {
        "no_permission" => Deaf::NoPermission,
        "unsupported" => Deaf::Unsupported,
        "no_app" => Deaf::NoApp,
        _ => Deaf::Failed,
    }
}

impl Ears {
    pub fn new() -> Ears {
        Ears
    }

    pub fn find(&mut self, app: &str) -> Result<Vec<String>, Deaf> {
        if !sck::sound_available() {
            return Err(Deaf::Unsupported);
        }
        // Follows the default output by itself: one tap, always the same.
        if app.is_empty() {
            return Ok(vec![String::new()]);
        }
        let pids = sck::apps_named(app).map_err(deaf)?;
        Ok(pids.iter().map(i32::to_string).collect())
    }

    pub fn open(&mut self, app: &str, key: &str, ring: Ring) -> Result<Box<dyn Tap>, Deaf> {
        let only = if app.is_empty() {
            None
        } else {
            Some(key.parse().map_err(|_| Deaf::NoApp)?)
        };
        let hear = Arc::new(Hear { ring, gone: AtomicBool::new(false) });
        let spec = sck::Spec {
            target: sck::Target::Sound(only),
            width: 2,
            height: 2,
            interval: unsafe { CMTime::new(10, 1) },
            cursor: false,
            sound: true,
        };
        let stream = sck::Stream::start(&spec, hear.clone()).map_err(deaf)?;
        Ok(Box::new(Listening { hear, _stream: stream }))
    }
}
