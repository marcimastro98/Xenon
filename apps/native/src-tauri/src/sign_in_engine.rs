//! Whether the engine itself starts at sign-in, apart from the app (autostart.rs).
//!
//! With the app's "Open at sign-in" off the engine still starts in the background, for
//! a paired phone or the dashboard in a browser. This is the switch for that too, so
//! nothing of Xenon starts with the PC. Only the start at sign-in goes: the entry
//! stays registered, and opening Xenon starts the engine through it as always.
//!
//! Windows: the "Xenon Edge Widget" task keeps its place and only its sign-in trigger is
//! switched off. Disabling the whole task would also refuse `schtasks /Run`, which
//! is how the app, the updater and the sensors step start the engine. Linux: the user
//! unit is disabled, which `systemctl --user restart` ignores. macOS: the login entries
//! open the app and the app starts the engine, so both entries go (autostart.rs), and
//! the choice is kept in the prefs because no entry is left to say it.

#[cfg(windows)]
mod windows;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;

#[cfg(target_os = "linux")]
pub(crate) use linux::{set, starts, switched_off};
#[cfg(target_os = "macos")]
pub(crate) use macos::{set, starts};
#[cfg(windows)]
pub(crate) use windows::{keep_choice, set, starts};

/// The blocks of `xml` between `<name …>` and `</name>`, as byte ranges. Pure.
#[cfg_attr(not(windows), allow(dead_code))]
fn blocks(xml: &str, name: &str) -> Vec<std::ops::Range<usize>> {
    let (open, close) = (format!("<{name}"), format!("</{name}>"));
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(at) = xml[from..].find(&open).map(|i| from + i) {
        let Some(end) = xml[at..].find(&close).map(|i| at + i) else { break };
        let Some(start) = xml[at..end].find('>').map(|i| at + i + 1) else { break };
        found.push(start..end);
        from = end + close.len();
    }
    found
}

/// Whether a task starts by itself when the user signs in: the task is on, and so is a
/// sign-in trigger (an absent `Enabled` is the default, on). Pure.
#[cfg_attr(not(windows), allow(dead_code))]
fn starts_at_sign_in(xml: &str) -> bool {
    crate::sign_in_switch::task_xml_is_enabled(xml)
        && blocks(xml, "LogonTrigger").into_iter().any(|b| !xml[b].contains("<Enabled>false</Enabled>"))
}

/// Whether the user switched the sign-in triggers off, and only those: a task that is off
/// as a whole is what cleanup tools leave, not this app's switch. Pure.
#[cfg_attr(not(windows), allow(dead_code))]
fn triggers_switched_off(xml: &str) -> bool {
    let triggers = blocks(xml, "LogonTrigger");
    !triggers.is_empty() && triggers.into_iter().all(|b| xml[b].contains("<Enabled>false</Enabled>"))
}

/// The same task with its sign-in triggers off, everything else as it was. Pure.
#[cfg_attr(not(windows), allow(dead_code))]
fn without_sign_in(xml: &str) -> String {
    const OFF: &str = "<Enabled>false</Enabled>";
    let mut out = xml.to_string();
    // From the end, so the ranges before the one being changed still hold.
    for range in blocks(xml, "LogonTrigger").into_iter().rev() {
        let block = &xml[range.clone()];
        let next = if block.contains("<Enabled>") { block.replace("<Enabled>true</Enabled>", OFF) } else { format!("{OFF}{block}") };
        out.replace_range(range, &next);
    }
    out
}

#[cfg(test)]
mod unit_tests;
