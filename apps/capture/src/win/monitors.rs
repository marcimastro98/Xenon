//! The monitors, in the order Windows enumerates them, with whether each one
//! is in HDR and the user's SDR white level on it.

use windows::core::{Interface, BOOL};
use windows::Win32::Devices::Display::{
    DisplayConfigGetDeviceInfo, GetDisplayConfigBufferSizes, QueryDisplayConfig,
    DISPLAYCONFIG_DEVICE_INFO_GET_SDR_WHITE_LEVEL, DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
    DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, DISPLAYCONFIG_DEVICE_INFO_HEADER,
    DISPLAYCONFIG_MODE_INFO, DISPLAYCONFIG_PATH_INFO, DISPLAYCONFIG_SDR_WHITE_LEVEL,
    DISPLAYCONFIG_SOURCE_DEVICE_NAME, DISPLAYCONFIG_TARGET_DEVICE_NAME, QDC_ONLY_ACTIVE_PATHS,
};
use windows::Win32::Foundation::{LPARAM, RECT, WIN32_ERROR};
use windows::Win32::Graphics::Dxgi::Common::DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020;
use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, IDXGIOutput6};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW,
};
use windows::Win32::UI::WindowsAndMessaging::MONITORINFOF_PRIMARY;

/// Windows' default SDR content brightness, in scRGB units (200 nits / 80).
pub const DEFAULT_WHITE: f32 = 2.5;

pub struct Monitor {
    pub handle: HMONITOR,
    pub index: usize,
    pub rect: RECT,
    pub primary: bool,
    /// The GDI name, `\\.\DISPLAY1`: Windows numbers these again on a reconnect.
    pub name: String,
    /// The monitor's device interface path (see Target); empty when Windows has none.
    pub id: String,
    /// The name the monitor reports, for people; may be empty.
    pub label: String,
    pub hdr: bool,
    /// SDR white in scRGB units (nits / 80); only meaningful when `hdr`.
    pub white: f32,
}

unsafe extern "system" fn collect(h: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> BOOL {
    let list = &mut *(data.0 as *mut Vec<HMONITOR>);
    list.push(h);
    BOOL(1)
}

fn wide_to_string(w: &[u16]) -> String {
    let end = w.iter().position(|&c| c == 0).unwrap_or(w.len());
    String::from_utf16_lossy(&w[..end])
}

fn info(h: HMONITOR) -> Option<(RECT, bool, String)> {
    let mut mi = MONITORINFOEXW::default();
    mi.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
    let ok = unsafe { GetMonitorInfoW(h, &mut mi as *mut MONITORINFOEXW as *mut MONITORINFO) };
    if !ok.as_bool() {
        return None;
    }
    let primary = mi.monitorInfo.dwFlags & MONITORINFOF_PRIMARY != 0;
    Some((
        mi.monitorInfo.rcMonitor,
        primary,
        wide_to_string(&mi.szDevice),
    ))
}

/// HMONITOR of every output DXGI reports as HDR10 (PQ, BT.2020).
fn hdr_monitors() -> Vec<HMONITOR> {
    let mut out = Vec::new();
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
        return out;
    };
    let mut a = 0;
    while let Ok(adapter) = unsafe { factory.EnumAdapters1(a) } {
        let mut o = 0;
        while let Ok(output) = unsafe { adapter.EnumOutputs(o) } {
            if let Ok(o6) = output.cast::<IDXGIOutput6>() {
                if let Ok(desc) = unsafe { o6.GetDesc1() } {
                    if desc.ColorSpace == DXGI_COLOR_SPACE_RGB_FULL_G2084_NONE_P2020 {
                        out.push(desc.Monitor);
                    }
                }
            }
            o += 1;
        }
        a += 1;
    }
    out
}

/// What Windows' display configuration says about the screen a GDI name shows.
#[derive(Default)]
struct Target {
    /// The monitor's device interface path, the id OBS saves too: it follows the
    /// monitor and its port, not the DISPLAYx number Windows gives out again on
    /// every reconnect.
    path: String,
    /// The name the monitor reports ("LG ULTRAGEAR"); empty for some panels.
    friendly: String,
    /// SDR white in scRGB units, when Windows has one.
    white: Option<f32>,
}

/// Each active path's source GDI name with its target; one query for all screens.
fn targets() -> Vec<(String, Target)> {
    let (mut np, mut nm) = (0u32, 0u32);
    if unsafe { GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut np, &mut nm) }
        != WIN32_ERROR(0)
    {
        return Vec::new();
    }
    let mut paths = vec![DISPLAYCONFIG_PATH_INFO::default(); np as usize];
    let mut modes = vec![DISPLAYCONFIG_MODE_INFO::default(); nm as usize];
    let rc = unsafe {
        QueryDisplayConfig(
            QDC_ONLY_ACTIVE_PATHS,
            &mut np,
            paths.as_mut_ptr(),
            &mut nm,
            modes.as_mut_ptr(),
            None,
        )
    };
    if rc != WIN32_ERROR(0) {
        return Vec::new();
    }
    paths
        .iter()
        .take(np as usize)
        .filter_map(|p| {
            let mut src = DISPLAYCONFIG_SOURCE_DEVICE_NAME {
                header: DISPLAYCONFIG_DEVICE_INFO_HEADER {
                    r#type: DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
                    size: std::mem::size_of::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>() as u32,
                    adapterId: p.sourceInfo.adapterId,
                    id: p.sourceInfo.id,
                },
                ..Default::default()
            };
            if unsafe { DisplayConfigGetDeviceInfo(&mut src.header) } != 0 {
                return None;
            }
            Some((wide_to_string(&src.viewGdiDeviceName), target(p)))
        })
        .collect()
}

fn target(p: &DISPLAYCONFIG_PATH_INFO) -> Target {
    let mut out = Target::default();
    let mut name = DISPLAYCONFIG_TARGET_DEVICE_NAME {
        header: DISPLAYCONFIG_DEVICE_INFO_HEADER {
            r#type: DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME,
            size: std::mem::size_of::<DISPLAYCONFIG_TARGET_DEVICE_NAME>() as u32,
            adapterId: p.targetInfo.adapterId,
            id: p.targetInfo.id,
        },
        ..Default::default()
    };
    if unsafe { DisplayConfigGetDeviceInfo(&mut name.header) } == 0 {
        out.path = wide_to_string(&name.monitorDevicePath);
        out.friendly = wide_to_string(&name.monitorFriendlyDeviceName);
    }
    let mut w = DISPLAYCONFIG_SDR_WHITE_LEVEL {
        header: DISPLAYCONFIG_DEVICE_INFO_HEADER {
            r#type: DISPLAYCONFIG_DEVICE_INFO_GET_SDR_WHITE_LEVEL,
            size: std::mem::size_of::<DISPLAYCONFIG_SDR_WHITE_LEVEL>() as u32,
            adapterId: p.targetInfo.adapterId,
            id: p.targetInfo.id,
        },
        ..Default::default()
    };
    if unsafe { DisplayConfigGetDeviceInfo(&mut w.header) } == 0 {
        // SDRWhiteLevel is in thousandths of 80 nits, i.e. already scRGB x1000.
        let white = w.SDRWhiteLevel as f32 / 1000.0;
        out.white = (1.0..=50.0).contains(&white).then_some(white);
    }
    out
}

pub fn list() -> Vec<Monitor> {
    let mut handles: Vec<HMONITOR> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(collect),
            LPARAM(&mut handles as *mut Vec<HMONITOR> as isize),
        );
    }
    let hdr = hdr_monitors();
    let mut targets = targets();
    handles
        .into_iter()
        .filter_map(|h| info(h).map(|i| (h, i)))
        .enumerate()
        .map(|(index, (handle, (rect, primary, name)))| {
            let is_hdr = hdr.contains(&handle);
            // A mirrored screen has a path per monitor: the first one names it.
            let t = targets
                .iter()
                .position(|(gdi, _)| *gdi == name)
                .map(|i| targets.swap_remove(i).1)
                .unwrap_or_default();
            let white = if is_hdr {
                t.white.unwrap_or(DEFAULT_WHITE)
            } else {
                DEFAULT_WHITE
            };
            Monitor {
                handle,
                index,
                rect,
                primary,
                name,
                id: t.path,
                label: t.friendly,
                hdr: is_hdr,
                white,
            }
        })
        .collect()
}
