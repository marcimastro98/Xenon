// Tests of the pure readings of the system's switch.

use super::*;

#[test]
fn task_manager_bytes_read_as_on_or_off() {
    assert_eq!(approved_is_on(&[0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), Some(true));
    assert_eq!(approved_is_on(&[0x06, 0, 0, 0]), Some(true));
    assert_eq!(approved_is_on(&[0x03, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]), Some(false));
    assert_eq!(approved_is_on(&[0x07, 0, 0, 0]), Some(false));
    assert_eq!(approved_is_on(&[]), None);
}

#[test]
fn switching_off_writes_what_task_manager_writes() {
    let data = approved_off_data(0x0102_0304_0506_0708);
    assert_eq!(data[..4], [0x03, 0, 0, 0]);
    assert_eq!(data[4..], [0x08, 0x07, 0x06, 0x05, 0x04, 0x03, 0x02, 0x01]);
    assert_eq!(approved_is_on(&data), Some(false));
}

#[test]
fn a_desktop_file_switched_off_by_the_desktop_reads_off() {
    let base = "[Desktop Entry]\nType=Application\nExec=xenon --autostart\n";
    assert!(desktop_entry_is_on(base));
    assert!(desktop_entry_is_on(&format!("{base}X-GNOME-Autostart-enabled=true\n")));
    assert!(!desktop_entry_is_on(&format!("{base}X-GNOME-Autostart-enabled=false\n")));
    assert!(!desktop_entry_is_on(&format!("{base}Hidden=true\n")));
    assert!(!desktop_entry_is_on(&format!("{base}Hidden = True\r\n")));
    assert!(desktop_entry_is_on(&format!("{base}Hidden=false\n")));
}

#[test]
fn only_the_settings_enabled_says_whether_a_task_is_off() {
    let on = "<Task><Triggers><LogonTrigger><Enabled>true</Enabled></LogonTrigger></Triggers>\
              <Settings><Priority>5</Priority></Settings></Task>";
    let off = "<Task><Triggers><LogonTrigger><Enabled>true</Enabled></LogonTrigger></Triggers>\
               <Settings><Enabled>false</Enabled></Settings></Task>";
    let trigger_off = "<Task><Triggers><LogonTrigger><Enabled>false</Enabled></LogonTrigger></Triggers>\
                       <Settings><Enabled>true</Enabled></Settings></Task>";
    assert!(task_xml_is_enabled(on));
    assert!(!task_xml_is_enabled(off));
    assert!(task_xml_is_enabled(trigger_off));
    assert!(task_xml_is_enabled(""));
}
