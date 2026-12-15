//! Windows: whether the updater the app would start could stop the engine.
//!
//! The updater (update-apply.ps1 `Stop-Server`) ends whatever listens on the
//! engine's port with Stop-Process, with the rights of the app that started it
//! (-NoElevate). Before 5.1.0 the engine's logon task ran with highest
//! privileges; an engine still started that way refuses PROCESS_TERMINATE to an
//! unelevated process, the stop fails without a word, the new files go in
//! under the running old engine and the update rolls back. So the app asks
//! Windows the same question first: can it open that listener to end it?

/// The process ids listening on `port` in a GetExtendedTcpTable answer
/// (TCP_TABLE_OWNER_PID_LISTENER): a row count, then MIB_TCPROW_OWNER_PID rows
/// (IPv4) or MIB_TCP6ROW_OWNER_PID rows (IPv6), each a run of 32-bit values,
/// the port in network byte order. Only whole rows are read.
pub(super) fn listeners_in(table: &[u8], ipv6: bool, port: u16) -> Vec<u32> {
    // Row length, then the byte offsets of the local port and of the owning process.
    let (len, port_at, pid_at) = if ipv6 { (56, 20, 52) } else { (24, 8, 20) };
    let word = |at: usize| table.get(at..at + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]));
    let Some(count) = word(0) else { return Vec::new() };
    (0..count as usize)
        .map(|i| 4 + i * len)
        .take_while(|&row| row + len <= table.len())
        .filter(|&row| word(row + port_at).is_some_and(|p| u16::from_be(p as u16) == port))
        .filter_map(|row| word(row + pid_at))
        .collect()
}

/// True only when Windows refused: a port nobody holds, or a table that could
/// not be read, leaves the handoff as it was before this check.
#[cfg(windows)]
pub(super) fn engine_out_of_reach(port: u16) -> bool {
    use super::win_api;
    [false, true]
        .into_iter()
        .filter_map(|ipv6| Some(listeners_in(&win_api::tcp_listeners(ipv6)?, ipv6, port)))
        .flatten()
        .any(|id| win_api::may_terminate(id) == Some(false))
}
