use super::{blocks, starts_at_sign_in, triggers_switched_off, without_sign_in};

// As the app writes it, as schtasks hands it back, and one with no `Enabled` at all.
const TASK: &str = r#"<Task><Triggers><LogonTrigger><Enabled>true</Enabled><UserId>PC\Jo</UserId></LogonTrigger></Triggers>
<Settings><AllowStartOnDemand>true</AllowStartOnDemand><Enabled>true</Enabled></Settings>
<Actions Context="Author"><Exec><Command>wscript.exe</Command></Exec></Actions></Task>"#;

fn bare() -> String {
    TASK.replace("<LogonTrigger><Enabled>true</Enabled>", "<LogonTrigger id=\"a\">")
}

#[test]
fn off_switches_only_the_sign_in_trigger() {
    let off = without_sign_in(TASK);
    assert!(!starts_at_sign_in(&off));
    assert_eq!(off, TASK.replace("<LogonTrigger><Enabled>true", "<LogonTrigger><Enabled>false"), "nothing else moved");
    assert!(crate::sign_in_switch::task_xml_is_enabled(&off), "the task itself still runs on demand");
}

#[test]
fn a_trigger_that_says_nothing_is_on_and_can_be_switched_off() {
    assert!(starts_at_sign_in(&bare()));
    let off = without_sign_in(&bare());
    assert!(off.contains("<LogonTrigger id=\"a\"><Enabled>false</Enabled><UserId>"), "{off}");
    assert!(!starts_at_sign_in(&off));
}

#[test]
fn a_task_switched_off_whole_does_not_start() {
    let disabled = TASK.replace("<Enabled>true</Enabled></Settings>", "<Enabled>false</Enabled></Settings>");
    assert!(!starts_at_sign_in(&disabled));
}

#[test]
fn a_repair_keeps_the_switch_of_this_app_and_not_a_cleanup_tools() {
    assert!(triggers_switched_off(&without_sign_in(TASK)));
    assert!(!triggers_switched_off(TASK));
    assert!(!triggers_switched_off(&bare()));
    assert!(!triggers_switched_off(&TASK.replace("<Enabled>true</Enabled></Settings>", "<Enabled>false</Enabled></Settings>")));
    assert!(!triggers_switched_off("<Task><Triggers /></Task>"));
}

#[test]
fn every_sign_in_trigger_is_switched_and_other_triggers_are_left_alone() {
    let other = "<TimeTrigger><Enabled>true</Enabled></TimeTrigger>";
    let two = TASK.replace("</Triggers>", &format!("<LogonTrigger><UserId>PC\\Al</UserId></LogonTrigger>{other}</Triggers>"));
    let off = without_sign_in(&two);
    assert!(!starts_at_sign_in(&off));
    assert!(off.contains(other));
}

#[test]
fn a_task_with_no_sign_in_trigger_stays_as_it_is() {
    let none = "<Task><Triggers /><Settings></Settings></Task>";
    assert!(!starts_at_sign_in(none));
    assert_eq!(without_sign_in(none), none);
    assert!(blocks("<LogonTrigger>cut short", "LogonTrigger").is_empty());
}
