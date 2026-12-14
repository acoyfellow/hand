mod ax;
use idevice::amfi::AmfiClient;
use idevice::core_device_proxy::CoreDeviceProxy;
use idevice::dvt::process_control::ProcessControlClient;
use idevice::dvt::remote_server::RemoteServerClient;
use idevice::dvt::screenshot::ScreenshotClient;
use idevice::installation_proxy::InstallationProxyClient;
use idevice::lockdown::LockdownClient;
use idevice::provider::{IdeviceProvider, RsdProvider, UsbmuxdProvider};
use idevice::rsd::RsdHandshake;
use idevice::tcp::handle::AdapterHandle;
use idevice::usbmuxd::{UsbmuxdAddr, UsbmuxdConnection, UsbmuxdDevice};
use idevice::{IdeviceService, RsdService};
use serde::Serialize;
use std::env;
use std::fs;
use std::process::ExitCode;

#[derive(Serialize)]
struct DeviceSummary {
    udid: String,
    name: Option<String>,
    product_type: Option<String>,
    ios_version: Option<String>,
    build_version: Option<String>,
    battery_pct: Option<i64>,
    developer_mode: Option<bool>,
    connection: String,
}

#[derive(Serialize)]
struct AppEntry {
    bundle: String,
    name: String,
    version: Option<String>,
    app_type: String,
}

#[derive(Serialize)]
struct ErrorOut {
    ok: bool,
    code: &'static str,
    message: String,
}

fn flag_value(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

fn plist_string(v: Option<plist::Value>) -> Option<String> {
    v.and_then(|x| x.as_string().map(|s| s.to_string()))
}

fn plist_i64(v: Option<plist::Value>) -> Option<i64> {
    v.and_then(|x| {
        x.as_signed_integer()
            .or_else(|| x.as_unsigned_integer().map(|u| u as i64))
    })
}

fn plist_bool(v: Option<plist::Value>) -> Option<bool> {
    v.and_then(|x| x.as_boolean())
}

async fn pick_device(udid: Option<&str>) -> Result<(UsbmuxdDevice, UsbmuxdProvider), String> {
    let mut mux = UsbmuxdConnection::default()
        .await
        .map_err(|e| format!("usbmuxd connect failed: {e}"))?;
    let devices = mux
        .get_devices()
        .await
        .map_err(|e| format!("usbmuxd list devices failed: {e}"))?;
    if devices.is_empty() {
        return Err("NO_DEVICE: no USB iOS devices found via /var/run/usbmuxd".into());
    }
    let dev = match udid {
        Some(want) => devices
            .into_iter()
            .find(|d| d.udid == want)
            .ok_or_else(|| format!("NO_DEVICE: udid {want} not attached"))?,
        None => devices.into_iter().next().unwrap(),
    };
    let addr = UsbmuxdAddr::from_env_var().unwrap_or_default();
    let provider = dev.to_provider(addr, "hand-ios-ax");
    Ok((dev, provider))
}

async fn connect_rsd(provider: &UsbmuxdProvider) -> Result<(AdapterHandle, RsdHandshake), String> {
    let proxy = CoreDeviceProxy::connect(provider)
        .await
        .map_err(|e| format!("CoreDeviceProxy connect failed: {e}"))?;
    let rsd_port = proxy.tunnel_info().server_rsd_port;
    let adapter = proxy
        .create_software_tunnel()
        .map_err(|e| format!("software tunnel failed: {e}"))?;
    let mut handle = adapter.to_async_handle();
    let stream = handle
        .connect_to_service_port(rsd_port)
        .await
        .map_err(|e| format!("RSD port {rsd_port} connect failed: {e}"))?;
    let handshake = RsdHandshake::new(stream)
        .await
        .map_err(|e| format!("RSD handshake failed: {e}"))?;
    Ok((handle, handshake))
}

async fn cmd_doctor(udid: Option<&str>) -> Result<serde_json::Value, String> {
    let (dev, provider) = pick_device(udid).await?;
    let mut lockdown = LockdownClient::connect(&provider)
        .await
        .map_err(|e| format!("lockdownd connect failed: {e}"))?;

    let pairing = provider
        .get_pairing_file()
        .await
        .map_err(|e| format!("pairing file missing (tap Trust on iPhone): {e}"))?;
    lockdown
        .start_session(&pairing)
        .await
        .map_err(|e| format!("lockdownd start_session failed: {e}"))?;

    let name = plist_string(lockdown.get_value(Some("DeviceName"), None).await.ok());
    let product_type = plist_string(lockdown.get_value(Some("ProductType"), None).await.ok());
    let ios_version = plist_string(lockdown.get_value(Some("ProductVersion"), None).await.ok());
    let build_version = plist_string(lockdown.get_value(Some("BuildVersion"), None).await.ok());
    let battery_pct = plist_i64(
        lockdown
            .get_value(
                Some("BatteryCurrentCapacity"),
                Some("com.apple.mobile.battery"),
            )
            .await
            .ok(),
    );
    let developer_mode = plist_bool(
        lockdown
            .get_value(
                Some("DeveloperModeStatus"),
                Some("com.apple.security.mac.amfi"),
            )
            .await
            .ok(),
    );

    let summary = DeviceSummary {
        udid: dev.udid,
        name,
        product_type,
        ios_version,
        build_version,
        battery_pct,
        developer_mode,
        connection: format!("{:?}", dev.connection_type),
    };
    Ok(serde_json::json!({ "ok": true, "device": summary }))
}

async fn cmd_reveal_dev_mode(udid: Option<&str>) -> Result<serde_json::Value, String> {
    let (dev, provider) = pick_device(udid).await?;
    let mut amfi = AmfiClient::connect(&provider)
        .await
        .map_err(|e| format!("amfi connect failed: {e}"))?;
    amfi.reveal_developer_mode_option_in_ui()
        .await
        .map_err(|e| format!("reveal_developer_mode failed: {e}"))?;
    Ok(serde_json::json!({ "ok": true, "udid": dev.udid, "revealed": true }))
}

async fn cmd_apps(udid: Option<&str>, app_type: Option<&str>) -> Result<serde_json::Value, String> {
    let (dev, provider) = pick_device(udid).await?;
    let mut inst = InstallationProxyClient::connect(&provider)
        .await
        .map_err(|e| format!("installation_proxy connect failed: {e}"))?;
    let raw = inst
        .get_apps(app_type, None)
        .await
        .map_err(|e| format!("get_apps failed: {e}"))?;

    let mut apps: Vec<AppEntry> = raw
        .into_iter()
        .map(|(bundle, val)| {
            let dict = val.as_dictionary();
            let name = dict
                .and_then(|d| {
                    d.get("CFBundleDisplayName")
                        .or_else(|| d.get("CFBundleName"))
                })
                .and_then(|v| v.as_string())
                .unwrap_or(&bundle)
                .to_string();
            let version = dict
                .and_then(|d| d.get("CFBundleShortVersionString"))
                .and_then(|v| v.as_string())
                .map(|s| s.to_string());
            let kind = dict
                .and_then(|d| d.get("ApplicationType"))
                .and_then(|v| v.as_string())
                .unwrap_or("Unknown")
                .to_string();
            AppEntry {
                bundle,
                name,
                version,
                app_type: kind,
            }
        })
        .collect();
    apps.sort_by(|a, b| a.bundle.cmp(&b.bundle));
    Ok(serde_json::json!({ "ok": true, "udid": dev.udid, "count": apps.len(), "apps": apps }))
}

async fn cmd_services(udid: Option<&str>) -> Result<serde_json::Value, String> {
    let (dev, provider) = pick_device(udid).await?;
    let (_handle, handshake) = connect_rsd(&provider).await?;
    let mut names: Vec<String> = handshake.services.keys().cloned().collect();
    names.sort();
    Ok(serde_json::json!({ "ok": true, "udid": dev.udid, "count": names.len(), "services": names }))
}

async fn cmd_screenshot(udid: Option<&str>, out_path: &str) -> Result<serde_json::Value, String> {
    let (dev, provider) = pick_device(udid).await?;
    let (mut handle, mut handshake) = connect_rsd(&provider).await?;
    let mut dvt = RemoteServerClient::connect_rsd(&mut handle, &mut handshake)
        .await
        .map_err(|e| format!("DVT RemoteServer connect_rsd failed (is Developer Disk Image mounted?): {e}"))?;
    dvt.read_message(0).await.ok();
    let mut sc = ScreenshotClient::new(&mut dvt)
        .await
        .map_err(|e| format!("ScreenshotClient init failed: {e}"))?;
    let png = sc
        .take_screenshot()
        .await
        .map_err(|e| format!("take_screenshot failed: {e}"))?;
    fs::write(out_path, &png).map_err(|e| format!("write {out_path} failed: {e}"))?;
    Ok(serde_json::json!({ "ok": true, "udid": dev.udid, "path": out_path, "bytes": png.len() }))
}

async fn cmd_launch(udid: Option<&str>, bundle: &str) -> Result<serde_json::Value, String> {
    let (dev, provider) = pick_device(udid).await?;
    let (mut handle, mut handshake) = connect_rsd(&provider).await?;
    let mut dvt = RemoteServerClient::connect_rsd(&mut handle, &mut handshake)
        .await
        .map_err(|e| format!("DVT RemoteServer connect_rsd failed: {e}"))?;
    dvt.read_message(0).await.ok();
    let mut pc = ProcessControlClient::new(&mut dvt)
        .await
        .map_err(|e| format!("ProcessControlClient init failed: {e}"))?;
    let pid = pc
        .launch_app(bundle, None, None, false, false)
        .await
        .map_err(|e| format!("launch_app {bundle} failed: {e}"))?;
    Ok(serde_json::json!({ "ok": true, "udid": dev.udid, "bundle": bundle, "pid": pid }))
}


async fn cmd_snapshot(udid: Option<&str>, limit: usize) -> Result<serde_json::Value, String> {
    let (dev, provider) = pick_device(udid).await?;
    let (mut handle, mut handshake) = connect_rsd(&provider).await?;
    let mut client = ax::connect_ax(&mut handle, &mut handshake).await?;
    let elements = ax::collect_elements(&mut client, limit).await?;
    Ok(serde_json::json!({ "ok": true, "udid": dev.udid, "count": elements.len(), "elements": elements }))
}

async fn cmd_press(udid: Option<&str>, query: &str) -> Result<serde_json::Value, String> {
    let (dev, provider) = pick_device(udid).await?;
    let (mut handle, mut handshake) = connect_rsd(&provider).await?;
    let mut client = ax::connect_ax(&mut handle, &mut handshake).await?;
    let elements = ax::collect_elements(&mut client, 40).await?;
    let q = query.to_lowercase();
    let hit = elements
        .iter()
        .find(|e| e.caption.to_lowercase().contains(&q) || e.spoken.to_lowercase().contains(&q))
        .ok_or_else(|| format!("NO_MATCH: no element matching '{query}' among {} elements", elements.len()))?;
    ax::press_element(&mut client, &hit.platform_bytes).await?;
    Ok(serde_json::json!({ "ok": true, "udid": dev.udid, "pressed": { "index": hit.index, "caption": hit.caption, "spoken": hit.spoken } }))
}

#[tokio::main]
async fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();
    let cmd = args.get(1).map(|s| s.as_str()).unwrap_or("doctor");
    let udid = flag_value(&args, "--udid");

    let res = match cmd {
        "doctor" => cmd_doctor(udid.as_deref()).await,
        "reveal-dev-mode" => cmd_reveal_dev_mode(udid.as_deref()).await,
        "apps" => {
            let kind = flag_value(&args, "--type");
            cmd_apps(udid.as_deref(), kind.as_deref()).await
        }
        "services" => cmd_services(udid.as_deref()).await,
        "snapshot" => {
            let limit = flag_value(&args, "--limit").and_then(|v| v.parse().ok()).unwrap_or(25);
            cmd_snapshot(udid.as_deref(), limit).await
        }
        "press" => match args.get(2) {
            Some(q) => cmd_press(udid.as_deref(), q).await,
            None => Err("Usage: hand-ios-ax press <label>".into()),
        },
        "screenshot" => {
            let out = flag_value(&args, "--out").unwrap_or_else(|| "/tmp/hand-ios-screen.png".into());
            cmd_screenshot(udid.as_deref(), &out).await
        }
        "launch" | "activate" => match args.get(2) {
            Some(bundle) => cmd_launch(udid.as_deref(), bundle).await,
            None => Err("Usage: hand-ios-ax launch <bundle_id>".into()),
        },
        other => Err(format!(
            "NOT_IMPLEMENTED: subcommand '{other}' not yet wired"
        )),
    };

    match res {
        Ok(val) => {
            println!("{}", serde_json::to_string_pretty(&val).unwrap());
            ExitCode::SUCCESS
        }
        Err(msg) => {
            let code = if msg.starts_with("NO_DEVICE") {
                "NO_DEVICE"
            } else {
                "IOS_ERROR"
            };
            let out = ErrorOut {
                ok: false,
                code,
                message: msg,
            };
            println!("{}", serde_json::to_string_pretty(&out).unwrap());
            ExitCode::from(1)
        }
    }
}
