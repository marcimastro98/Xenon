//! What the PC plays, for the spectrum (listen.rs): the default speakers
//! looped back, or one app and its children (process loopback).

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;

use windows::core::{Interface, PWSTR};
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Media::Audio::{
    eConsole, eRender, AudioSessionStateActive, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
    MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};

use super::record::audio::{tap, Kind};
use crate::listen::{same_app, Deaf, Ring, Tap, MAX_TAPS};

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
        let all = processes();
        let mut found = roots(&all, app);
        // Dozens of programs can share a name (powershell, a webview).
        if found.len() > MAX_TAPS {
            playing_first(&mut found, &all, &sounding().unwrap_or_default());
        }
        Ok(found.iter().map(u32::to_string).collect())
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

/// The processes that play something now, on any output.
fn sounding() -> Option<HashSet<u32>> {
    let mut out = HashSet::new();
    unsafe {
        let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let outputs = all.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE).ok()?;
        for i in 0..outputs.GetCount().ok()? {
            let Ok(manager) = outputs.Item(i).and_then(|d| d.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)) else {
                continue;
            };
            let Ok(sessions) = manager.GetSessionEnumerator() else { continue };
            for n in 0..sessions.GetCount().unwrap_or(0) {
                let Ok(session) = sessions.GetSession(n).and_then(|s| s.cast::<IAudioSessionControl2>()) else {
                    continue;
                };
                if session.GetState().is_ok_and(|s| s == AudioSessionStateActive) {
                    out.extend(session.GetProcessId());
                }
            }
        }
    }
    Some(out)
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

/// Puts first the roots that play, themselves or through a process they started.
fn playing_first(roots: &mut [u32], all: &[Process], sounding: &HashSet<u32>) {
    let parents: HashMap<u32, u32> = all.iter().map(|p| (p.pid, p.parent)).collect();
    let mut loud: HashSet<u32> = HashSet::new();
    for &pid in sounding {
        let mut at = Some(pid);
        // A parent's number can be reused, so the way up can turn on itself.
        while let Some(pid) = at.filter(|&pid| loud.insert(pid)) {
            at = parents.get(&pid).copied();
        }
    }
    roots.sort_by_key(|pid| (!loud.contains(pid), *pid));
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

    #[test]
    fn of_many_with_one_name_the_ones_that_play_come_first() {
        let p = |pid, parent| Process { pid, parent, exe: "x.exe".into() };
        // 60 and 61 are each other's parent: a reused number.
        let all = [p(1, 0), p(2, 0), p(3, 0), p(40, 3), p(5, 0), p(60, 61), p(61, 60)];
        let mut found = vec![1, 2, 3, 5];
        playing_first(&mut found, &all, &HashSet::from([40, 5, 60]));
        assert_eq!(found, vec![3, 5, 1, 2]);
    }
}
