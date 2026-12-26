//! Drives the relay over JSON lines on stdin/stdout so the test suite can exercise the exact code the
//! desktop app ships. Requests: {"id":1,"cmd":"startHost",...}. Replies: {"id":1,"ok":...} or {"id":1,"err":"..."}.

use lan_core::{local_addresses, HostOptions, Relay};
use serde_json::{json, Value};
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::sync::mpsc::unbounded_channel;

#[tokio::main]
async fn main() {
    let (tx, mut rx) = unbounded_channel();
    let relay = Arc::new(Relay::new(tx));
    tokio::spawn(async move {
        while let Some(ev) = rx.recv().await {
            println!("{}", serde_json::to_string(&ev).unwrap());
        }
    });
    let mut lines = BufReader::new(tokio::io::stdin()).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
        let (id, conn) = (v["id"].clone(), v["conn"].as_u64().unwrap_or(0) as u32);
        let text = |k: &str| v[k].as_str().unwrap_or("").to_string();
        let out: Result<Value, String> = match v["cmd"].as_str().unwrap_or("") {
            "startHost" => match serde_json::from_value::<HostOptions>(v.clone()) {
                Ok(o) => relay.start_host(o).await.map(|i| json!(i)),
                Err(e) => Err(e.to_string()),
            },
            "advertise" => serde_json::from_value::<HostOptions>(v.clone()).map_err(|e| e.to_string()).and_then(|o| relay.advertise(&o.name, &o.meta)).map(|_| Value::Null),
            "stopHost" => { relay.stop_host(); Ok(Value::Null) }
            "connect" => relay.connect(&text("url")).await.map(|c| json!(c)),
            "send" => { relay.send(conn, text("text")); continue }
            "close" => { relay.close(conn); Ok(Value::Null) }
            "startBrowse" => relay.start_browse().map(|_| Value::Null),
            "stopBrowse" => { relay.stop_browse(); Ok(Value::Null) }
            "addresses" => Ok(json!(local_addresses())),
            other => Err(format!("unknown command {other}")),
        };
        println!("{}", match out { Ok(v) => json!({"id": id, "ok": v}), Err(e) => json!({"id": id, "err": e}) });
    }
}
