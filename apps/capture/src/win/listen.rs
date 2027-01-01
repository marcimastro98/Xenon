//! What the PC plays, for the spectrum (listen.rs): the default speakers
//! looped back, or one app and its children (process loopback).

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;

use windows::core::PWSTR;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};

use super::record::audio::{tap, Kind};
use crate::listen::{same_app, Deaf, Ring, Tap};

pub struct Ears;

struct Loopback {
    stop: Arc<AtomicBool>,
    gone: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Tap for Loopback {
    fn alive(&self) -> bool {
        !self.gone.load(Ordering::SeqCst)
    }
}

impl Drop for Loopback {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

impl Ears {
    pub fn new() -> Ears {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        Ears
    }

    /// The speakers' id, so a new default device is a new tap; for an app, the
    /// processes of that name nothing of the same name started (the loopback
    /// of a process takes in its children).
    pub fn find(&mut self, app: &str) -> Result<Vec<String>, Deaf> {
        if app.is_empty() {
            return speakers().map(|id| vec![id]).ok_or(Deaf::Failed);
        }
        Ok(roots(&processes(), app).iter().map(u32::to_string).collect())
    }

    pub fn open(&mut self, app: &str, key: &str, ring: Ring) -> Result<Box<dyn Tap>, Deaf> {
        let kind = if app.is_empty() {
            Kind::System
        } else {
            Kind::App(key.parse().map_err(|_| Deaf::NoApp)?)
        };
        let (stop, gone) = (Arc::new(AtomicBool::new(false)), Arc::new(AtomicBool::new(false)));
        let thread = tap(kind, stop.clone(), gone.clone(), move |samples| ring.push(samples)).ok_or(
            // Process loopback came with Windows 10 2004.
            if app.is_empty() { Deaf::Failed } else { Deaf::Unsupported },
        )?;
        Ok(Box::new(Loopback { stop, gone, thread: Some(thread) }))
    }
}

fn speakers() -> Option<String> {
    unsafe {
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let id: PWSTR = all.GetDefaultAudioEndpoint(eRender, eConsole).ok()?.GetId().ok()?;
        let text = id.to_string().ok();
        CoTaskMemFree(Some(id.0 as *const _));
        text
    }
}

struct Process {
    pid: u32,
    parent: u32,
    exe: String,
}

fn processes() -> Vec<Process> {
    let mut out = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return out;
        };
        let mut e = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut more = Process32FirstW(snap, &mut e).is_ok();
        while more {
            let n = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            out.push(Process {
                pid: e.th32ProcessID,
                parent: e.th32ParentProcessID,
                exe: String::from_utf16_lossy(&e.szExeFile[..n]),
            });
            more = Process32NextW(snap, &mut e).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    out
}

fn roots(all: &[Process], app: &str) -> Vec<u32> {
    let named: HashMap<u32, u32> = all
        .iter()
        .filter(|p| same_app(&p.exe, app))
        .map(|p| (p.pid, p.parent))
        .collect();
    let mut out: Vec<u32> = named
        .iter()
        .filter(|(pid, parent)| pid == parent || !named.contains_key(parent))
        .map(|(pid, _)| *pid)
        .collect();
    out.sort_unstable();
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_app_is_its_first_processes() {
        let p = |pid, parent, exe: &str| Process { pid, parent, exe: exe.into() };
        let all = [p(1, 0, "explorer.exe"), p(10, 1, "Spotify.exe"), p(11, 10, "Spotify.exe"), p(12, 11, "spotify.exe"), p(30, 1, "Spotify.exe")];
        assert_eq!(roots(&all, "spotify"), vec![10, 30]);
        assert!(roots(&all, "discord").is_empty());
    }
}
