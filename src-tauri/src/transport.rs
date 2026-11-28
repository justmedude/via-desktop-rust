use hidapi::{HidApi, HidDevice};
use serde::Serialize;
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub path: String,
    pub vendor_id: u16,
    pub product_id: u16,
    pub product_name: String,
}

trait ReportIo {
    fn write_report(&self, data: &[u8]) -> Result<usize, String>;
    fn read_report(&self, data: &mut [u8], timeout_ms: i32) -> Result<usize, String>;
}
impl ReportIo for HidDevice {
    fn write_report(&self, data: &[u8]) -> Result<usize, String> {
        self.write(data).map_err(|e| e.to_string())
    }
    fn read_report(&self, data: &mut [u8], timeout_ms: i32) -> Result<usize, String> {
        self.read_timeout(data, timeout_ms)
            .map_err(|e| e.to_string())
    }
}
fn exchange_reports(
    io: &impl ReportIo,
    data: &[u8],
    timeout: Duration,
) -> Result<Vec<Vec<u8>>, String> {
    if data.len() != 32 {
        return Err("VIA reports must contain exactly 32 bytes".into());
    }
    let mut report = [0u8; 33];
    report[1..].copy_from_slice(data);
    let written = io.write_report(&report)?;
    if written != report.len() {
        return Err(format!("Short HID write: {written}"));
    }
    let start = Instant::now();
    let mut reports = Vec::new();
    while start.elapsed() < timeout {
        let mut buffer = [0u8; 64];
        let count = io.read_report(&mut buffer, 100)?;
        if count == 0 {
            continue;
        }
        if count != 32 {
            return Err(format!("Invalid HID response length: {count}"));
        }
        let command = buffer[0];
        if command != data[0] && command != 0xff && command != 0x16 {
            return Err(format!("Unexpected HID response command: {command:#04x}"));
        }
        reports.push(buffer[..count].to_vec());
        if command == data[0] || command == 0xff {
            return Ok(reports);
        }
        if reports.len() > 32 {
            return Err("Too many unsolicited reports".into());
        }
    }
    Err("Keyboard response timed out; reconnect the keyboard and retry".into())
}

pub fn validate_read(offset: u16, size: u16) -> Result<(), String> {
    if size == 0 || size > 224 || u32::from(offset) + u32::from(size) > 65536 {
        return Err("Keymap read must contain 1–224 bytes within the 16-bit address space".into());
    }
    Ok(())
}

fn read_keymap_reports(
    offset: u16,
    size: u16,
    mut exchange: impl FnMut(&[u8]) -> Result<Vec<Vec<u8>>, String>,
) -> Result<Vec<Vec<u8>>, String> {
    validate_read(offset, size)?;
    let mut reports = Vec::new();
    for position in (0..usize::from(size)).step_by(28) {
        let count = (usize::from(size) - position).min(28);
        let address = offset + position as u16;
        let mut request = [0u8; 32];
        request[..4].copy_from_slice(&[0x12, (address >> 8) as u8, address as u8, count as u8]);
        let replies = exchange(&request)?;
        let response = replies.last().ok_or("Missing keymap response")?;
        if response.len() != 32 || response[..4] != request[..4] {
            return Err("Keymap response does not match requested address and size".into());
        }
        reports.extend(replies);
    }
    Ok(reports)
}

pub struct Transport {
    api: HidApi,
    handles: HashMap<String, HidDevice>,
}
fn via_device(d: &hidapi::DeviceInfo) -> bool {
    d.usage_page() == 0xff60 && d.usage() == 0x61
}
impl Transport {
    pub fn new() -> Result<Self, String> {
        Ok(Self {
            api: HidApi::new().map_err(|e| e.to_string())?,
            handles: HashMap::new(),
        })
    }
    pub fn list(&mut self) -> Result<Vec<Device>, String> {
        self.api.refresh_devices().map_err(|e| e.to_string())?;
        let devices: Vec<_> = self
            .api
            .device_list()
            .filter(|d| via_device(d))
            .map(|d| Device {
                path: d.path().to_string_lossy().into_owned(),
                vendor_id: d.vendor_id(),
                product_id: d.product_id(),
                product_name: d.product_string().unwrap_or("VIA keyboard").into(),
            })
            .collect();
        self.handles
            .retain(|path, _| devices.iter().any(|d| d.path == *path));
        Ok(devices)
    }
    pub fn open(&mut self, path: &str) -> Result<(), String> {
        if self.handles.contains_key(path) {
            return Ok(());
        }
        self.api.refresh_devices().map_err(|e| e.to_string())?;
        let info = self
            .api
            .device_list()
            .find(|d| via_device(d) && d.path().to_bytes() == path.as_bytes())
            .ok_or("VIA interface disconnected or not authorized")?;
        let device = info.open_device(&self.api).map_err(|e| e.to_string())?;
        self.handles.insert(path.into(), device);
        Ok(())
    }
    pub fn read_keymap(
        &mut self,
        path: &str,
        offset: u16,
        size: u16,
    ) -> Result<Vec<Vec<u8>>, String> {
        let result = read_keymap_reports(offset, size, |data| self.exchange(path, data));
        if result.is_err() {
            self.close(path);
        }
        result
    }
    pub fn close(&mut self, path: &str) {
        self.handles.remove(path);
    }
    pub fn exchange(&mut self, path: &str, data: &[u8]) -> Result<Vec<Vec<u8>>, String> {
        if data.len() != 32 {
            return Err("VIA reports must contain exactly 32 bytes".into());
        }
        self.open(path)?;
        let result = exchange_reports(
            self.handles.get(path).unwrap(),
            data,
            Duration::from_millis(1500),
        );
        if result.is_err() {
            self.close(path)
        }
        result
    }
}
pub fn probe() -> Result<serde_json::Value, String> {
    let mut io = Transport::new()?;
    let devices = io.list()?;
    let mut results = Vec::new();
    for d in devices {
        let mut request = [0u8; 32];
        request[0] = 1;
        let protocol = io.exchange(&d.path, &request)?;
        request[0] = 0x11;
        let layers = io.exchange(&d.path, &request)?;
        request = [0u8; 32];
        request[0] = 0x12;
        request[3] = 28;
        let keys = io.exchange(&d.path, &request)?;
        results.push(
            serde_json::json!({"device":d,"protocol":protocol,"layers":layers,"keymapRead":keys}),
        );
    }
    Ok(serde_json::json!(results))
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::{cell::RefCell, collections::VecDeque};
    struct Mock {
        written: RefCell<Vec<Vec<u8>>>,
        replies: RefCell<VecDeque<Result<Vec<u8>, String>>>,
        short: bool,
    }
    impl Mock {
        fn new(replies: Vec<Result<Vec<u8>, String>>) -> Self {
            Self {
                written: RefCell::new(vec![]),
                replies: RefCell::new(replies.into()),
                short: false,
            }
        }
    }
    impl ReportIo for Mock {
        fn write_report(&self, data: &[u8]) -> Result<usize, String> {
            self.written.borrow_mut().push(data.to_vec());
            Ok(if self.short { 5 } else { data.len() })
        }
        fn read_report(&self, data: &mut [u8], _: i32) -> Result<usize, String> {
            let reply = self
                .replies
                .borrow_mut()
                .pop_front()
                .unwrap_or(Ok(vec![]))?;
            data[..reply.len()].copy_from_slice(&reply);
            Ok(reply.len())
        }
    }
    fn report(command: u8) -> Vec<u8> {
        let mut r = vec![0; 32];
        r[0] = command;
        r
    }
    fn run(io: &Mock) -> Result<Vec<Vec<u8>>, String> {
        exchange_reports(io, &report(1), Duration::from_millis(30))
    }
    #[test]
    fn batches_keymap_chunks_with_exact_offsets_and_preserves_sync() {
        let mut requests = Vec::new();
        let reports = read_keymap_reports(250, 60, |request| {
            requests.push(request.to_vec());
            Ok(vec![report(0x16), request.to_vec()])
        })
        .unwrap();
        assert_eq!(
            requests.iter().map(|r| r[..4].to_vec()).collect::<Vec<_>>(),
            vec![
                vec![0x12, 0, 250, 28],
                vec![0x12, 1, 22, 28],
                vec![0x12, 1, 50, 4]
            ]
        );
        assert_eq!(reports.len(), 6);
    }
    #[test]
    fn batch_rejects_invalid_ranges_before_io_and_stops_at_bad_echo() {
        for (offset, size) in [(0, 0), (0, 225), (65535, 2)] {
            assert!(read_keymap_reports(offset, size, |_| panic!("must not access USB")).is_err());
        }
        let mut count = 0;
        assert!(read_keymap_reports(0, 60, |request| {
            count += 1;
            let mut response = request.to_vec();
            response[2] = 99;
            Ok(vec![response])
        })
        .is_err());
        assert_eq!(count, 1);
        assert!(validate_read(65535, 1).is_ok());
    }
    #[test]
    fn batch_stops_after_transport_failure() {
        let mut count = 0;
        assert!(read_keymap_reports(0, 224, |request| {
            count += 1;
            if count == 2 {
                Err("disconnected".into())
            } else {
                Ok(vec![request.to_vec()])
            }
        })
        .is_err());
        assert_eq!(count, 2);
    }
    #[test]
    fn invalid_request_never_writes() {
        let io = Mock::new(vec![]);
        assert!(exchange_reports(&io, &[1], Duration::ZERO).is_err());
        assert!(io.written.borrow().is_empty());
    }
    #[test]
    fn frames_report_id_and_payload() {
        let io = Mock::new(vec![Ok(report(1))]);
        assert_eq!(run(&io).unwrap(), vec![report(1)]);
        let writes = io.written.borrow();
        assert_eq!(writes[0].len(), 33);
        assert_eq!(writes[0][0], 0);
        assert_eq!(&writes[0][1..], report(1));
    }
    #[test]
    fn delivers_sync_before_response() {
        let io = Mock::new(vec![Ok(report(0x16)), Ok(report(1))]);
        assert_eq!(run(&io).unwrap(), vec![report(0x16), report(1)]);
    }
    #[test]
    fn rejects_short_write() {
        let mut io = Mock::new(vec![]);
        io.short = true;
        assert!(run(&io).unwrap_err().contains("Short HID write"));
    }
    #[test]
    fn rejects_malformed_reply() {
        let io = Mock::new(vec![Ok(vec![1, 0])]);
        assert!(run(&io).unwrap_err().contains("response length"));
    }
    #[test]
    fn rejects_stale_command() {
        let io = Mock::new(vec![Ok(report(5))]);
        assert!(run(&io).unwrap_err().contains("Unexpected HID response"));
    }
    #[test]
    fn propagates_disconnect() {
        let io = Mock::new(vec![Err("device disconnected".into())]);
        assert_eq!(run(&io).unwrap_err(), "device disconnected");
    }
    #[test]
    fn bounds_timeout() {
        let io = Mock::new(vec![]);
        assert!(exchange_reports(&io, &report(1), Duration::ZERO)
            .unwrap_err()
            .contains("timed out"));
    }
    #[test]
    fn bounds_unsolicited_reports() {
        let io = Mock::new(vec![Ok(report(0x16)); 33]);
        assert!(run(&io).unwrap_err().contains("Too many"));
    }
    #[test]
    fn preserves_unsupported_command_reply() {
        let io = Mock::new(vec![Ok(report(0xff))]);
        assert_eq!(run(&io).unwrap()[0][0], 0xff);
    }
}
