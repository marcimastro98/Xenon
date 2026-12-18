//! The pocket window's place (pocket_window.rs `rect`), in physical pixels.

use super::*;

const WORK: [i32; 4] = [0, 0, 1920, 1032];

#[test]
fn it_opens_above_the_tap_centred_on_it() {
    let a = Anchor::tap(600, 1050, WORK, 1.0);
    assert_eq!(rect(a, 250.0), [420, 748, 360, 250]);
}

#[test]
fn it_stays_whole_at_the_screens_edges() {
    let left = rect(Anchor::tap(10, 1050, WORK, 1.0), 250.0);
    assert_eq!(left[0], 8);
    let right = rect(Anchor::tap(1915, 1050, WORK, 1.0), 250.0);
    assert_eq!(right[0] + right[2], 1912);
}

#[test]
fn with_no_room_above_it_opens_below() {
    let r = rect(Anchor::tap(600, 40, WORK, 1.0), 250.0);
    assert_eq!(r[1], 66);
}

#[test]
fn from_bit_in_a_macs_notch_it_opens_just_under_it() {
    // Scale 2: Bit's window runs off the top, its feet 86 px down; the work area starts under the menu bar.
    let a = Anchor { x: 1100, y: -19, bottom: 86, gap: BIT_GAP, work: [0, 74, 3024, 1890], scale: 2.0, island: None };
    let [x, y, _, _] = rect(a, 250.0);
    assert_eq!((x, y), (1100 - 360, 86 + 8));
}

#[test]
fn from_bit_on_a_bar_it_opens_just_over_its_window() {
    let a = Anchor { x: 600, y: 970, bottom: 1032, gap: BIT_GAP, work: WORK, scale: 1.0, island: None };
    assert_eq!(rect(a, 250.0)[1], 970 - 8 - 250);
}

#[test]
fn it_scales_and_keeps_to_a_second_screen() {
    let a = Anchor::tap(3000, 2150, [1920, 0, 2560, 2100], 1.5);
    let [x, y, w, h] = rect(a, 200.0);
    assert_eq!([w, h], [540, 300]);
    assert_eq!(x, 3000 - 270);
    assert_eq!(y, 2150 - 78 - 300);
}

#[test]
fn a_wild_height_is_kept_to_the_screen() {
    let small = Anchor::tap(400, 600, [0, 0, 800, 600], 1.0);
    let [_, y, _, h] = rect(small, 10_000.0);
    assert_eq!(h, 560);
    assert!(y >= 8 && y + h <= 592);
    assert_eq!(rect(small, -5.0)[3], 80);
}

#[test]
fn out_of_a_notch_it_hangs_from_the_screens_top_flush_with_bits_side_of_the_island() {
    // Scale 2: the island 600 px wide around the middle of a 3024 px screen, 74 px deep; Bit stands in a wing.
    let island = Some([1212, 0, 1812, 74]);
    let left = Anchor { x: 1300, y: -19, bottom: 70, gap: BIT_GAP, work: [0, 74, 3024, 1890], scale: 2.0, island };
    assert_eq!(rect(left, 250.0), [1212, 0, 720, 500], "Bit in the left wing: the left edges meet");
    let right = Anchor { x: 1760, ..left };
    assert_eq!(rect(right, 250.0), [1812 - 720, 0, 720, 500], "Bit in the right wing: the right edges meet");
    assert_eq!(left.notch(), Some((37, 300, 'l')), "logical, for the page");
    assert_eq!(right.notch(), Some((37, 300, 'r')));
}
