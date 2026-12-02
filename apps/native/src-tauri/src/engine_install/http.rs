//! One request to the engine on this machine and its answer: the handoff reads
//! `/version` and `/update/self-status` and sends `/update/apply`. Loopback only
//! and small JSON bodies, so plain std and no HTTP crate.

use std::io::{ErrorKind, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

/// The engine's answers here are a few hundred bytes; anything past this is not one.
const MAX_ANSWER: usize = 256 * 1024;

/// Status and body of one request, or None when the engine did not answer.
/// No Origin or Sec-Fetch header is sent: the engine reads a request without
/// them as one from a program on this machine, not from a web page.
pub(super) fn request(port: u16, method: &str, path: &str, body: &str, timeout: Duration) -> Option<(u16, String)> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&addr, timeout).ok()?;
    stream.set_read_timeout(Some(timeout)).ok()?;
    stream.set_write_timeout(Some(timeout)).ok()?;
    let head = format!(
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\
         Content-Type: application/json\r\nContent-Length: {}\r\n\r\n",
        body.len()
    );
    stream.write_all(head.as_bytes()).ok()?;
    stream.write_all(body.as_bytes()).ok()?;
    let mut raw = Vec::new();
    let mut buf = [0u8; 8192];
    loop {
        match stream.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => {
                raw.extend_from_slice(&buf[..n]);
                if raw.len() > MAX_ANSWER {
                    return None;
                }
            }
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            // A socket kept open, or reset, after the answer: parse() says whether it came whole.
            Err(_) if !raw.is_empty() => break,
            Err(_) => return None,
        }
    }
    parse(&raw)
}

/// The JSON body of a GET that answered 200.
pub(super) fn get_json(port: u16, path: &str) -> Option<serde_json::Value> {
    let (status, body) = request(port, "GET", path, "", Duration::from_secs(5))?;
    (status == 200).then(|| serde_json::from_str(&body).ok()).flatten()
}

pub(super) fn parse(raw: &[u8]) -> Option<(u16, String)> {
    let split = raw.windows(4).position(|w| w == b"\r\n\r\n")?;
    let head = std::str::from_utf8(&raw[..split]).ok()?;
    let status = head.split_whitespace().nth(1)?.parse().ok()?;
    let chunked = head.lines().any(|l| {
        let l = l.to_ascii_lowercase();
        l.starts_with("transfer-encoding:") && l.contains("chunked")
    });
    let length = head.lines().find_map(|l| {
        l.to_ascii_lowercase().strip_prefix("content-length:").and_then(|v| v.trim().parse::<usize>().ok())
    });
    let rest = &raw[split + 4..];
    let body = match (chunked, length) {
        (true, _) => dechunk(rest)?,
        (false, Some(n)) => rest.get(..n)?.to_vec(),
        (false, None) => rest.to_vec(),
    };
    Some((status, String::from_utf8_lossy(&body).into_owned()))
}

fn dechunk(mut rest: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    loop {
        let line_end = rest.windows(2).position(|w| w == b"\r\n")?;
        let size_text = std::str::from_utf8(&rest[..line_end]).ok()?;
        let size = usize::from_str_radix(size_text.split(';').next()?.trim(), 16).ok()?;
        rest = &rest[line_end + 2..];
        if size == 0 {
            return Some(out);
        }
        out.extend_from_slice(rest.get(..size)?);
        rest = rest.get(size + 2..)?;
    }
}
