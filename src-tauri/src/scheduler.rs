//! One FIFO worker per keyboard. Enumeration has its own transport and never
//! waits for a keyboard's response timeout. Bounded queues reject overload.
use crate::transport::{Device, Transport};
use std::{
    collections::HashMap,
    sync::{mpsc, Mutex},
    thread,
};

type Reply = Result<Vec<Vec<u8>>, String>;
enum Operation {
    Open,
    Close,
    Exchange(Vec<u8>),
    Read(u16, u16),
}
struct Job {
    operation: Operation,
    reply: mpsc::Sender<Reply>,
}
fn spawn_worker(
    mut execute: impl FnMut(Operation) -> Reply + Send + 'static,
) -> Result<mpsc::SyncSender<Job>, String> {
    let (sender, receiver) = mpsc::sync_channel::<Job>(32);
    thread::Builder::new()
        .name("via-keyboard".into())
        .spawn(move || {
            for job in receiver {
                let _ = job.reply.send(execute(job.operation));
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(sender)
}
pub struct Scheduler {
    discovery: Mutex<Transport>,
    workers: Mutex<HashMap<String, mpsc::SyncSender<Job>>>,
}
impl Scheduler {
    pub fn new() -> Result<Self, String> {
        Ok(Self {
            discovery: Mutex::new(Transport::new()?),
            workers: Mutex::new(HashMap::new()),
        })
    }
    pub fn list(&self) -> Result<Vec<Device>, String> {
        let devices = self.discovery.lock().map_err(|e| e.to_string())?.list()?;
        self.workers
            .lock()
            .map_err(|e| e.to_string())?
            .retain(|path, _| devices.iter().any(|d| d.path == *path));
        Ok(devices)
    }
    fn submit(&self, path: &str, operation: Operation) -> Reply {
        let (reply, result) = mpsc::channel();
        {
            let mut workers = self.workers.lock().map_err(|e| e.to_string())?;
            if !workers.contains_key(path) {
                if workers.len() >= 16 {
                    return Err("Too many keyboard sessions; refresh devices".into());
                }
                let worker_path = path.to_owned();
                let mut transport = None;
                let sender = spawn_worker(move |operation| {
                    if transport.is_none() {
                        transport = Some(Transport::new()?);
                    }
                    let io = transport.as_mut().unwrap();
                    match operation {
                        Operation::Open => io.open(&worker_path).map(|_| vec![]),
                        Operation::Close => {
                            io.close(&worker_path);
                            Ok(vec![])
                        }
                        Operation::Exchange(data) => io.exchange(&worker_path, &data),
                        Operation::Read(offset, size) => io.read_keymap(&worker_path, offset, size),
                    }
                })?;
                workers.insert(path.to_owned(), sender);
            }
            workers[path]
                .try_send(Job { operation, reply })
                .map_err(|_| "Keyboard queue is full or disconnected; retry".to_string())?;
        }
        result
            .recv()
            .map_err(|_| "Keyboard worker disconnected".to_string())?
    }
    pub fn open(&self, path: &str) -> Result<(), String> {
        self.submit(path, Operation::Open).map(|_| ())
    }
    pub fn close(&self, path: &str) -> Result<(), String> {
        self.submit(path, Operation::Close).map(|_| ())
    }
    pub fn exchange(&self, path: &str, data: Vec<u8>) -> Reply {
        if data.len() != 32 {
            return Err("VIA reports must contain exactly 32 bytes".into());
        }
        self.submit(path, Operation::Exchange(data))
    }
    pub fn read_keymap(&self, path: &str, offset: u16, size: u16) -> Reply {
        crate::transport::validate_read(offset, size)?;
        self.submit(path, Operation::Read(offset, size))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;
    fn enqueue(worker: &mpsc::SyncSender<Job>, op: Operation) -> mpsc::Receiver<Reply> {
        let (reply, result) = mpsc::channel();
        worker
            .try_send(Job {
                operation: op,
                reply,
            })
            .ok()
            .unwrap();
        result
    }
    #[test]
    fn workers_are_fifo_and_continue_after_failure() {
        let worker = spawn_worker(|op| match op {
            Operation::Exchange(bytes) => Ok(vec![bytes]),
            _ => Err("simulated failure".into()),
        })
        .unwrap();
        let a = enqueue(&worker, Operation::Exchange(vec![1]));
        let b = enqueue(&worker, Operation::Close);
        let c = enqueue(&worker, Operation::Exchange(vec![2]));
        assert_eq!(a.recv().unwrap().unwrap(), vec![vec![1]]);
        assert!(b.recv().unwrap().is_err());
        assert_eq!(c.recv().unwrap().unwrap(), vec![vec![2]]);
    }
    #[test]
    fn blocked_worker_does_not_block_another_keyboard_and_queue_is_bounded() {
        let (release, wait) = mpsc::channel();
        let (started, running) = mpsc::channel();
        let mut first = true;
        let slow = spawn_worker(move |_| {
            if first {
                first = false;
                started.send(()).unwrap();
                wait.recv().unwrap();
            }
            Ok(vec![])
        })
        .unwrap();
        let pending = enqueue(&slow, Operation::Open);
        running.recv_timeout(Duration::from_secs(1)).unwrap();
        for _ in 0..32 {
            let _ = enqueue(&slow, Operation::Open);
        }
        let (reply, _) = mpsc::channel();
        assert!(matches!(
            slow.try_send(Job {
                operation: Operation::Open,
                reply
            }),
            Err(mpsc::TrySendError::Full(_))
        ));
        let fast = spawn_worker(|_| Ok(vec![vec![42]])).unwrap();
        assert_eq!(
            enqueue(&fast, Operation::Open)
                .recv_timeout(Duration::from_secs(1))
                .unwrap()
                .unwrap(),
            vec![vec![42]]
        );
        release.send(()).unwrap();
        pending
            .recv_timeout(Duration::from_secs(1))
            .unwrap()
            .unwrap();
    }
}

#[cfg(test)]
mod hardware_tests {
    use super::*;
    #[test]
    #[ignore = "Requires a connected VIA keyboard; reads only, never prints keycodes"]
    fn batched_reads_match_individual_usb_reads() {
        let scheduler = Scheduler::new().unwrap();
        let devices = scheduler.list().unwrap();
        assert!(!devices.is_empty(), "No VIA keyboard connected");
        for device in devices {
            let batch = scheduler.read_keymap(&device.path, 0, 112).unwrap();
            let mut individual = Vec::new();
            for offset in [0u8, 28, 56, 84] {
                let mut request = vec![0; 32];
                request[..4].copy_from_slice(&[0x12, 0, offset, 28]);
                individual.extend(scheduler.exchange(&device.path, request).unwrap());
            }
            let data = |reports: Vec<Vec<u8>>| {
                reports
                    .into_iter()
                    .filter(|r| r[0] == 0x12)
                    .flat_map(|r| r[4..4 + usize::from(r[3])].to_vec())
                    .collect::<Vec<_>>()
            };
            assert!(
                data(batch) == data(individual),
                "Batched and individual keymap bytes differ"
            );
            scheduler.close(&device.path).unwrap();
        }
    }
}
