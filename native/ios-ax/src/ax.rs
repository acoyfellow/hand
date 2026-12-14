use idevice::dvt::message::AuxValue;
use idevice::dvt::remote_server::RemoteServerClient;
use idevice::rsd::RsdHandshake;
use idevice::tcp::handle::AdapterHandle;
use idevice::ReadWrite;
use plist::{Dictionary, Value};
use serde::Serialize;
use std::collections::HashSet;
use std::time::Duration;

const AX_SERVICE: &str = "com.apple.accessibility.axAuditDaemon.remoteserver.shim.remote";

#[derive(Serialize, Clone)]
pub struct AxElement {
    pub index: usize,
    pub caption: String,
    pub spoken: String,
    pub uid: String,
    #[serde(skip_serializing)]
    pub platform_bytes: Vec<u8>,
}

fn passthrough(val: Value) -> Value {
    let mut d = Dictionary::new();
    d.insert("ObjectType".into(), Value::String("passthrough".into()));
    d.insert("Value".into(), val);
    Value::Dictionary(d)
}

fn unwrap_object(val: &Value) -> &Value {
    if let Some(d) = val.as_dictionary() {
        if let Some(inner) = d.get("Value") {
            return unwrap_object(inner);
        }
    }
    val
}

fn find_field<'a>(val: &'a Value, key: &str) -> Option<&'a Value> {
    let v = unwrap_object(val);
    if let Some(d) = v.as_dictionary() {
        if let Some(found) = d.get(key) {
            return Some(unwrap_object(found));
        }
        for (_, child) in d.iter() {
            if let Some(found) = find_field(child, key) {
                return Some(found);
            }
        }
    } else if let Some(arr) = v.as_array() {
        for child in arr {
            if let Some(found) = find_field(child, key) {
                return Some(found);
            }
        }
    }
    None
}

fn build_move_options(direction: i64) -> Value {
    let mut inner = Dictionary::new();
    inner.insert("allowNonAX".into(), passthrough(Value::Integer(0.into())));
    inner.insert("direction".into(), passthrough(Value::Integer(direction.into())));
    inner.insert("includeContainers".into(), passthrough(Value::Integer(1.into())));
    passthrough(Value::Dictionary(inner))
}

fn serialize_element(bytes: &[u8]) -> Value {
    let mut inner = Dictionary::new();
    inner.insert("PlatformElementValue_v1".into(), passthrough(Value::Data(bytes.to_vec())));
    let mut wrap = Dictionary::new();
    wrap.insert("ObjectType".into(), Value::String("AXAuditElement_v1".into()));
    wrap.insert("Value".into(), passthrough(Value::Dictionary(inner)));
    Value::Dictionary(wrap)
}

fn serialize_activate_action() -> Value {
    let mut inner = Dictionary::new();
    inner.insert("AttributeNameValue_v1".into(), passthrough(Value::String("AXAction-2010".into())));
    inner.insert("DisplayAsTree_v1".into(), passthrough(Value::Integer(0.into())));
    inner.insert("HumanReadableNameValue_v1".into(), passthrough(Value::String("Activate".into())));
    inner.insert("IsInternal_v1".into(), passthrough(Value::Integer(0.into())));
    inner.insert("PerformsActionValue_v1".into(), passthrough(Value::Integer(1.into())));
    inner.insert("SettableValue_v1".into(), passthrough(Value::Integer(0.into())));
    inner.insert("ValueTypeValue_v1".into(), passthrough(Value::Integer(1.into())));
    let mut wrap = Dictionary::new();
    wrap.insert("ObjectType".into(), Value::String("AXAuditElementAttribute_v1".into()));
    wrap.insert("Value".into(), passthrough(Value::Dictionary(inner)));
    Value::Dictionary(wrap)
}

struct AxAuditShim(RemoteServerClient<Box<dyn ReadWrite>>);

impl idevice::RsdService for AxAuditShim {
    fn rsd_service_name() -> std::borrow::Cow<'static, str> {
        std::borrow::Cow::Borrowed(AX_SERVICE)
    }
    async fn from_stream(stream: Box<dyn ReadWrite>) -> Result<Self, idevice::IdeviceError> {
        let mut dev = idevice::Idevice::new(stream, "hand-ios-ax");
        dev.rsd_checkin().await?;
        let sock = dev.get_socket().ok_or(idevice::IdeviceError::NoEstablishedConnection)?;
        Ok(Self(RemoteServerClient::new(sock)))
    }
}

pub async fn connect_ax(
    handle: &mut AdapterHandle,
    handshake: &mut RsdHandshake,
) -> Result<RemoteServerClient<Box<dyn ReadWrite>>, String> {
    use idevice::RsdService;
    let mut client = AxAuditShim::connect_rsd(handle, handshake)
        .await
        .map_err(|e| format!("axAuditDaemon connect_rsd failed: {e}"))?
        .0;
    for _ in 0..2 {
        let _ = tokio::time::timeout(Duration::from_millis(400), client.read_message(0)).await;
    }
    Ok(client)
}

pub async fn collect_elements(
    client: &mut RemoteServerClient<Box<dyn ReadWrite>>,
    max_elements: usize,
) -> Result<Vec<AxElement>, String> {
    client
        .call_method(
            0,
            Some("deviceSetAppMonitoringEnabled:"),
            Some(vec![AuxValue::archived_value(Value::Boolean(true))]),
            false,
        )
        .await
        .map_err(|e| format!("deviceSetAppMonitoringEnabled failed: {e}"))?;

    client
        .call_method(
            0,
            Some("deviceInspectorEnable:"),
            Some(vec![AuxValue::archived_value(Value::Boolean(true))]),
            false,
        )
        .await
        .map_err(|e| format!("deviceInspectorEnable failed: {e}"))?;

    client
        .call_method(
            0,
            Some("deviceInspectorSetMonitoredEventType:"),
            Some(vec![AuxValue::archived_value(Value::Integer(2.into()))]),
            false,
        )
        .await
        .map_err(|e| format!("deviceInspectorSetMonitoredEventType failed: {e}"))?;

    let mut out: Vec<AxElement> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    for step in 0..max_elements {
        let dir = if step == 0 { 5 } else { 4 }; // 5 = First, 4 = Next
        client
            .call_method(
                0,
                Some("deviceInspectorMoveWithOptions:"),
                Some(vec![AuxValue::archived_value(build_move_options(dir))]),
                false,
            )
            .await
            .map_err(|e| format!("move_focus failed: {e}"))?;

        let deadline = tokio::time::Instant::now() + Duration::from_millis(1200);
        let mut got_focus = false;
        while tokio::time::Instant::now() < deadline {
            let rem = deadline.saturating_duration_since(tokio::time::Instant::now());
            match tokio::time::timeout(rem, client.read_message(0)).await {
                Ok(Ok(msg)) => {
                                        let sel = msg
                        .data
                        .as_ref()
                        .and_then(|v| v.as_string())
                        .unwrap_or("");
                    if sel == "hostInspectorCurrentElementChanged:" {
                        if let Some(aux) = msg.aux.as_ref() {
                            for val in &aux.values {
                                if let AuxValue::Array(bytes) = val {
                                    if let Ok(decoded) = ns_keyed_archive::decode::from_bytes(&bytes) {
                                        let caption = find_field(&decoded, "CaptionTextValue_v1")
                                            .and_then(|v| v.as_string())
                                            .unwrap_or("")
                                            .to_string();
                                        let spoken = find_field(&decoded, "SpokenDescriptionValue_v1")
                                            .and_then(|v| v.as_string())
                                            .unwrap_or("")
                                            .to_string();
                                        let platform_bytes = find_field(&decoded, "PlatformElementValue_v1")
                                            .and_then(|v| v.as_data())
                                            .map(|b| b.to_vec())
                                            .unwrap_or_default();
                                        let uid = format!(
                                            "{}:{}:{}",
                                            caption,
                                            spoken,
                                            platform_bytes.len()
                                        );
                                        if seen.contains(&uid) && step > 0 {
                                            return Ok(out);
                                        }
                                        seen.insert(uid.clone());
                                        out.push(AxElement {
                                            index: out.len(),
                                            caption,
                                            spoken,
                                            uid,
                                            platform_bytes,
                                        });
                                        got_focus = true;
                                    }
                                }
                            }
                        }
                        break;
                    }
                }
                _ => break,
            }
        }
        if !got_focus {
            break;
        }
    }
    Ok(out)
}

pub async fn press_element(
    client: &mut RemoteServerClient<Box<dyn ReadWrite>>,
    platform_bytes: &[u8],
) -> Result<(), String> {
    client
        .call_method(
            0,
            Some("deviceElement:performAction:withValue:"),
            Some(vec![
                AuxValue::archived_value(serialize_element(platform_bytes)),
                AuxValue::archived_value(serialize_activate_action()),
                AuxValue::archived_value(Value::Integer(0.into())),
            ]),
            false,
        )
        .await
        .map_err(|e| format!("performAction failed: {e}"))?;
    tokio::time::sleep(Duration::from_millis(500)).await;
    Ok(())
}
