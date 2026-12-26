//! Transport for local games: accepts WebSocket clients, dials hosts and advertises over mDNS.
//! Text frames pass through untouched; the shared TypeScript hub decides everything else.

use futures_util::{SinkExt, StreamExt};
use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::net::TcpListener;
use tokio::sync::mpsc::{channel, Receiver, Sender, UnboundedSender};
use tokio::task::JoinHandle;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{accept_async_with_config, connect_async_with_config, WebSocketStream};

pub const SERVICE: &str = "_yekarena._tcp.local.";
const MAX_CONNECTIONS: usize = 40;
const MAX_FRAME: usize = 64 * 1024;
/// Frames waiting for one slow client before it is dropped.
const QUEUE: usize = 256;

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "ev", rename_all = "lowercase")]
pub enum RelayEvent {
    /// `inbound` is true for players joining us and false for hosts we dialled.
    Open { conn: u32, addr: String, inbound: bool },
    Message { conn: u32, text: String },
    Close { conn: u32 },
    Found { id: String, name: String, host: String, port: u16, meta: HashMap<String, String> },
    Lost { id: String },
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct HostOptions {
    #[serde(default)]
    pub port: u16,
    pub name: String,
    #[serde(default)]
    pub meta: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct HostInfo {
    pub port: u16,
    pub addresses: Vec<String>,
    /// False when the operating system refused multicast: joining by address still works.
    pub advertised: bool,
}

type Conns = Arc<Mutex<HashMap<u32, Sender<Message>>>>;

struct Hosting {
    accept: JoinHandle<()>,
    conns: Vec<u32>,
    port: u16,
    fullname: Option<String>,
}

pub struct Relay {
    events: UnboundedSender<RelayEvent>,
    conns: Conns,
    next: Arc<AtomicU32>,
    hosting: Arc<Mutex<Option<Hosting>>>,
    mdns: Mutex<Option<ServiceDaemon>>,
    browsing: Mutex<bool>,
}

/// Private IPv4 addresses of this device, real network adapters first.
pub fn local_addresses() -> Vec<String> {
    let mut list: Vec<(bool, String)> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|i| match i.ip() {
            IpAddr::V4(ip) if !ip.is_loopback() => {
                let virt = ["docker", "veth", "br-", "virbr", "vmnet", "vboxnet", "utun", "tun"].iter().any(|p| i.name.starts_with(p));
                Some((virt || !ip.is_private(), ip.to_string()))
            }
            _ => None,
        })
        .collect();
    list.sort();
    list.into_iter().map(|(_, ip)| ip).collect()
}

impl Relay {
    pub fn new(events: UnboundedSender<RelayEvent>) -> Self {
        Relay { events, conns: Default::default(), next: Arc::new(AtomicU32::new(1)), hosting: Default::default(), mdns: Mutex::new(None), browsing: Mutex::new(false) }
    }

    fn daemon(&self) -> Result<ServiceDaemon, String> {
        let mut slot = self.mdns.lock().unwrap();
        if slot.is_none() {
            *slot = Some(ServiceDaemon::new().map_err(|e| e.to_string())?);
        }
        Ok(slot.as_ref().unwrap().clone())
    }

    /// Listens on `port`, or on the next free one of the fifteen after it, and advertises the game.
    pub async fn start_host(&self, opts: HostOptions) -> Result<HostInfo, String> {
        self.stop_host();
        let first = if opts.port == 0 { 7777 } else { opts.port };
        let mut listener = None;
        for port in first..first.saturating_add(16) {
            if let Ok(l) = TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], port))).await {
                listener = Some((l, port));
                break;
            }
        }
        let (listener, port) = listener.ok_or("Every port from 7777 to 7792 is in use")?;
        let (events, conns, next, hosting) = (self.events.clone(), self.conns.clone(), self.next.clone(), self.hosting.clone());
        let accept = tokio::spawn(async move {
            while let Ok((stream, addr)) = listener.accept().await {
                if conns.lock().unwrap().len() >= MAX_CONNECTIONS {
                    continue;
                }
                let (events, conns, next, hosting) = (events.clone(), conns.clone(), next.clone(), hosting.clone());
                tokio::spawn(async move {
                    let _ = stream.set_nodelay(true);
                    let ws = tokio::time::timeout(Duration::from_secs(8), accept_async_with_config(stream, Some(config()))).await;
                    if let Ok(Ok(ws)) = ws {
                        let id = next.fetch_add(1, Ordering::Relaxed);
                        match hosting.lock().unwrap().as_mut() {
                            Some(h) => h.conns.push(id),
                            None => return,
                        }
                        let rx = register(id, &conns);
                        pump(id, ws, rx, addr.to_string(), true, events, conns).await;
                    }
                });
            }
        });
        *self.hosting.lock().unwrap() = Some(Hosting { accept, conns: vec![], port, fullname: None });
        let advertised = self.advertise(&opts.name, &opts.meta).is_ok();
        Ok(HostInfo { port, addresses: local_addresses(), advertised })
    }

    /// Publishes or refreshes the advertisement, for example when somebody joins.
    pub fn advertise(&self, name: &str, meta: &HashMap<String, String>) -> Result<(), String> {
        let port = self.hosting.lock().unwrap().as_ref().map(|h| h.port).ok_or("Not hosting")?;
        let daemon = self.daemon()?;
        let id = meta.get("id").cloned().unwrap_or_else(|| "game".into());
        // The instance name must be unique on the network, so it is the host id and not what people see.
        let mut props = meta.clone();
        props.insert("name".into(), name.chars().take(40).collect());
        let info = ServiceInfo::new(SERVICE, &id, &format!("{id}.local."), "", port, props).map_err(|e| e.to_string())?.enable_addr_auto();
        let fullname = info.get_fullname().to_string();
        daemon.register(info).map_err(|e| e.to_string())?;
        if let Some(h) = self.hosting.lock().unwrap().as_mut() {
            h.fullname = Some(fullname);
        }
        Ok(())
    }

    pub fn stop_host(&self) {
        if let Some(h) = self.hosting.lock().unwrap().take() {
            h.accept.abort();
            let mut conns = self.conns.lock().unwrap();
            for id in h.conns {
                conns.remove(&id);
            }
            if let (Some(name), Some(d)) = (h.fullname, self.mdns.lock().unwrap().as_ref()) {
                let _ = d.unregister(&name);
            }
        }
    }

    /// Dials a host as a client. Used instead of the WebView's own socket, which may refuse `ws://`.
    pub async fn connect(&self, url: &str) -> Result<u32, String> {
        if !url.starts_with("ws://") {
            return Err("Local games use ws:// addresses".into());
        }
        let dial = tokio::time::timeout(Duration::from_secs(6), connect_async_with_config(url, Some(config()), true)).await;
        let (ws, _) = dial.map_err(|_| "The host did not answer".to_string())?.map_err(|e| e.to_string())?;
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        // Registered before the caller learns the id: the first message may follow at once.
        let rx = register(id, &self.conns);
        tokio::spawn(pump(id, ws, rx, url.to_string(), false, self.events.clone(), self.conns.clone()));
        Ok(id)
    }

    pub fn send(&self, conn: u32, text: String) -> bool {
        let mut conns = self.conns.lock().unwrap();
        let ok = conns.get(&conn).is_some_and(|tx| tx.try_send(Message::text(text)).is_ok());
        if !ok {
            conns.remove(&conn); // a full queue means the client stopped reading
        }
        ok
    }

    pub fn close(&self, conn: u32) {
        self.conns.lock().unwrap().remove(&conn);
    }

    pub fn start_browse(&self) -> Result<(), String> {
        let mut on = self.browsing.lock().unwrap();
        if *on {
            return Ok(());
        }
        let rx = self.daemon()?.browse(SERVICE).map_err(|e| e.to_string())?;
        let events = self.events.clone();
        *on = true;
        tokio::spawn(async move {
            while let Ok(ev) = rx.recv_async().await {
                let out = match ev {
                    ServiceEvent::ServiceResolved(info) => {
                        let mut addrs: Vec<_> = info.get_addresses().iter().filter(|a| a.is_ipv4()).map(|a| a.to_string()).collect();
                        addrs.sort_by_key(|a| (!a.starts_with("192.168."), !a.starts_with("10."), a.clone()));
                        let Some(host) = addrs.first().cloned() else { continue };
                        let meta: HashMap<String, String> = info.get_properties().iter().map(|p| (p.key().to_string(), p.val_str().to_string())).collect();
                        let id = instance(info.get_fullname());
                        RelayEvent::Found { name: meta.get("name").cloned().unwrap_or_else(|| id.clone()), id, host, port: info.get_port(), meta }
                    }
                    ServiceEvent::ServiceRemoved(_, fullname) => RelayEvent::Lost { id: instance(&fullname) },
                    ServiceEvent::SearchStopped(_) => break,
                    _ => continue,
                };
                if events.send(out).is_err() {
                    break;
                }
            }
        });
        Ok(())
    }

    pub fn stop_browse(&self) {
        let mut on = self.browsing.lock().unwrap();
        if *on {
            if let Some(d) = self.mdns.lock().unwrap().as_ref() {
                let _ = d.stop_browse(SERVICE);
            }
            *on = false;
        }
    }
}

fn instance(fullname: &str) -> String {
    fullname.strip_suffix(&format!(".{SERVICE}")).unwrap_or(fullname).to_string()
}

fn config() -> WebSocketConfig {
    WebSocketConfig::default().max_message_size(Some(MAX_FRAME)).max_frame_size(Some(MAX_FRAME))
}

fn register(id: u32, conns: &Conns) -> Receiver<Message> {
    let (tx, rx) = channel(QUEUE);
    conns.lock().unwrap().insert(id, tx);
    rx
}

/// Moves frames both ways until either end goes away.
async fn pump<S>(id: u32, ws: WebSocketStream<S>, mut rx: Receiver<Message>, addr: String, inbound: bool, events: UnboundedSender<RelayEvent>, conns: Conns)
where
    S: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin + Send + 'static,
{
    let (mut write, mut read) = ws.split();
    let _ = events.send(RelayEvent::Open { conn: id, addr, inbound });
    loop {
        tokio::select! {
            out = rx.recv() => match out {
                Some(m) => if write.send(m).await.is_err() { break },
                None => { let _ = write.close().await; break }
            },
            got = read.next() => match got {
                Some(Ok(Message::Text(t))) => { let _ = events.send(RelayEvent::Message { conn: id, text: t.to_string() }); }
                Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
                Some(Ok(_)) => {}
            }
        }
    }
    conns.lock().unwrap().remove(&id);
    let _ = events.send(RelayEvent::Close { conn: id });
}

