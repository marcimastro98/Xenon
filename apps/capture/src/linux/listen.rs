//! What the PC plays, for the spectrum (listen.rs): `parec` on the default
//! output's monitor, or on the streams of one app. PulseAudio and PipeWire
//! both answer `pactl` and `parec`, which come in the same package.

use std::io::Read;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use super::listen_plan::{parec_args, streams_of};
use super::run;
use super::tools::parse_default_sink_monitor;
use crate::listen::{Deaf, Ring, Tap};

const ASK: Duration = Duration::from_secs(2);

pub struct Ears {
    pactl: Option<String>,
    parec: Option<String>,
}

struct Parec {
    child: Child,
    gone: Arc<AtomicBool>,
}

impl Tap for Parec {
    fn alive(&self) -> bool {
        !self.gone.load(Ordering::SeqCst)
    }
}

impl Drop for Parec {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Ears {
    pub fn new() -> Ears {
        Ears { pactl: run::which("pactl"), parec: run::which("parec") }
    }

    fn ask(&self, args: &[&str]) -> Result<String, Deaf> {
        let pactl = self.pactl.as_ref().ok_or(Deaf::Unsupported)?;
        let args: Vec<String> = args.iter().map(|a| a.to_string()).collect();
        let out = run::run(pactl, &args, None, ASK).ok_or(Deaf::Failed)?;
        if out.ok { Ok(out.stdout) } else { Err(Deaf::Failed) }
    }

    /// The monitor of the default output, or the number of each stream of the app.
    pub fn find(&mut self, app: &str) -> Result<Vec<String>, Deaf> {
        if self.parec.is_none() {
            return Err(Deaf::Unsupported);
        }
        if app.is_empty() {
            let info = self.ask(&["info"])?;
            return parse_default_sink_monitor(&info).map(|m| vec![m]).ok_or(Deaf::Failed);
        }
        Ok(streams_of(&self.ask(&["list", "sink-inputs"])?, app))
    }

    pub fn open(&mut self, app: &str, key: &str, ring: Ring) -> Result<Box<dyn Tap>, Deaf> {
        let parec = self.parec.as_ref().ok_or(Deaf::Unsupported)?;
        let mut child = Command::new(parec)
            .args(parec_args(!app.is_empty(), key))
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| Deaf::Failed)?;
        let mut out = child.stdout.take().ok_or(Deaf::Failed)?;
        let gone = Arc::new(AtomicBool::new(false));
        let ended = gone.clone();
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            let mut kept = 0;
            // A frame is four bytes; what is left of one waits for the next read.
            while let Ok(n) = out.read(&mut buf[kept..]) {
                if n == 0 {
                    break;
                }
                let have = kept + n;
                let whole = have - have % 4;
                let samples: Vec<i16> =
                    buf[..whole].chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]])).collect();
                ring.push(&samples);
                buf.copy_within(whole..have, 0);
                kept = have - whole;
            }
            ended.store(true, Ordering::SeqCst);
        });
        Ok(Box::new(Parec { child, gone }))
    }
}
