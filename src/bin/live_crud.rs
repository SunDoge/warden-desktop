//! Opt-in live CRUD verification for a disposable Vaultwarden account.

#[path = "../service.rs"]
#[allow(dead_code)]
mod service;

use std::{fs, path::PathBuf, time::SystemTime};

use serde::Deserialize;
use zeroize::{Zeroize, Zeroizing};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Credentials {
    server_url: String,
    email: String,
    password: String,
}

impl Drop for Credentials {
    fn drop(&mut self) {
        self.password.zeroize();
    }
}

fn main() {
    let path = std::env::args_os()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            eprintln!("usage: warden-live-crud /path/to/disposable-account.json");
            std::process::exit(2);
        });
    let runtime = tokio::runtime::Runtime::new().expect("create Tokio runtime");
    if let Err(error) = runtime.block_on(run(path)) {
        eprintln!("live CRUD failed: {error}");
        std::process::exit(1);
    }
}

async fn run(path: PathBuf) -> Result<(), String> {
    let raw = fs::read_to_string(path).map_err(|error| format!("read credentials: {error}"))?;
    let credentials: Credentials =
        serde_json::from_str(&raw).map_err(|error| format!("parse credentials: {error}"))?;
    let mut service = service::VaultService::default();
    let outcome = service
        .login(
            service::LoginRequest {
                region: "self-hosted".into(),
                server_url: Some(credentials.server_url.clone()),
                email: credentials.email.clone(),
            },
            Zeroizing::new(credentials.password.clone()),
        )
        .await?;
    if !matches!(outcome, service::LoginOutcome::Authenticated { .. }) {
        return Err("test account unexpectedly requires two-step login".into());
    }

    let nonce = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map_err(|_| "system clock is before the Unix epoch".to_string())?
        .as_millis();
    verify_type(&service, "login", nonce).await?;
    verify_type(&service, "note", nonce).await?;
    verify_type(&service, "card", nonce).await?;
    verify_folder(&service, nonce).await?;
    verify_generator(&service)?;

    println!("live CRUD and native password generation passed");
    Ok(())
}

fn verify_generator(service: &service::VaultService) -> Result<(), String> {
    let password = service.generate_password(service::GeneratePasswordRequest {
        length: 32,
        lowercase: true,
        uppercase: true,
        numbers: true,
        special: true,
        avoid_ambiguous: true,
    })?;
    if password.len() != 32
        || !password.chars().any(|value| value.is_ascii_lowercase())
        || !password.chars().any(|value| value.is_ascii_uppercase())
        || !password.chars().any(|value| value.is_ascii_digit())
        || !password.chars().any(|value| "!@#$%^&*".contains(value))
        || password.chars().any(|value| "IOl01".contains(value))
    {
        return Err("generated password did not satisfy its requested policy".into());
    }
    Ok(())
}

async fn verify_folder(service: &service::VaultService, nonce: u128) -> Result<(), String> {
    let name = format!("WABOU-E2E-FOLDER-{nonce}");
    let created_folder = service.create_folder(&name).await?;
    let folder_id = created_folder
        .id
        .ok_or_else(|| "create folder response did not contain an id".to_string())?;
    let mut request = item_request("login", &format!("{name}-ITEM"), false);
    request.folder_id = Some(folder_id.clone());
    let created_item = service.create_item(request).await?;
    let item_id = created_item
        .id
        .ok_or_else(|| "create response did not contain an item id".to_string())?;
    if service.details(&item_id).await?.folder_id.as_deref() != Some(&folder_id) {
        return Err("created item did not retain its folder".into());
    }

    let renamed = format!("{name}-RENAMED");
    let renamed_folder = service.rename_folder(&folder_id, &renamed).await?;
    if !renamed_folder
        .snapshot
        .folders
        .iter()
        .any(|folder| folder.id == folder_id && folder.name == renamed)
    {
        return Err("renamed folder did not round-trip".into());
    }

    let deleted_folder = service.delete_folder(&folder_id).await?;
    if deleted_folder
        .snapshot
        .folders
        .iter()
        .any(|folder| folder.id == folder_id)
        || !deleted_folder
            .snapshot
            .items
            .iter()
            .any(|item| item.id == item_id && item.folder_id.is_none())
    {
        return Err("folder deletion did not preserve and ungroup its item".into());
    }
    service.delete_item(&item_id).await?;
    Ok(())
}

async fn verify_type(
    service: &service::VaultService,
    kind: &str,
    nonce: u128,
) -> Result<(), String> {
    let name = format!("WABOU-E2E-CRUD-{kind}-{nonce}");
    let created = service
        .create_item(item_request(kind, &name, false))
        .await?;
    let id = created
        .id
        .ok_or_else(|| "create response did not contain an item id".to_string())?;
    let safe_details = service.details(&id).await?;
    if safe_details.password.is_some()
        || safe_details.totp.is_some()
        || safe_details.card_code.is_some()
        || (kind == "card" && safe_details.card_number.as_deref() != Some("1111"))
    {
        return Err("browse details exposed an editing secret".into());
    }
    if kind == "login" {
        if !safe_details.has_totp {
            return Err("created login did not retain its authenticator key".into());
        }
        let generated = service.totp_code(&id).await?;
        if generated.code.len() != 6
            || !generated
                .code
                .chars()
                .all(|character| character.is_ascii_digit())
            || generated.period != 30
        {
            return Err("created login did not generate a valid authenticator code".into());
        }
    }
    let details = service.edit_details(&id).await?;
    let fields_match = match kind {
        "login" => {
            details.username.as_deref() == Some("before")
                && details.password.as_deref() == Some("synthetic-password")
                && details.totp.as_deref() == Some("JBSWY3DPEHPK3PXP")
        }
        "note" => details.notes.as_deref() == Some("before"),
        "card" => {
            details.cardholder_name.as_deref() == Some("Before User")
                && details.card_number.as_deref() == Some("4111111111111111")
        }
        _ => false,
    };
    if details.name != name || details.kind != kind || !fields_match {
        return Err("created item did not decrypt to the submitted fields".into());
    }

    if kind == "login" {
        let favorited = service.set_favorite(&id, true).await?;
        if !favorited
            .snapshot
            .items
            .iter()
            .any(|item| item.id == id && item.favorite)
        {
            return Err("native favorite update did not round-trip".into());
        }
    }

    service
        .update_item(&id, item_request(kind, &name, true))
        .await?;
    let details = service.edit_details(&id).await?;
    let fields_match = match kind {
        "login" => details.username.as_deref() == Some("after"),
        "note" => details.notes.as_deref() == Some("after"),
        "card" => details.cardholder_name.as_deref() == Some("After User"),
        _ => false,
    };
    if !fields_match || !details.favorite {
        return Err("updated item did not round-trip".into());
    }

    let deleted = service.delete_item(&id).await?;
    if deleted.snapshot.items.iter().any(|item| item.id == id) {
        return Err("deleted item remains in the active vault list".into());
    }

    Ok(())
}

fn item_request(kind: &str, name: &str, updated: bool) -> service::ItemWriteRequest {
    service::ItemWriteRequest {
        kind: kind.into(),
        name: name.into(),
        notes: Some(if kind == "note" {
            if updated { "after" } else { "before" }.into()
        } else {
            "Disposable Warden Desktop live CRUD fixture.".into()
        }),
        favorite: updated,
        username: (kind == "login").then(|| if updated { "after" } else { "before" }.into()),
        password: (kind == "login").then(|| "synthetic-password".into()),
        uri: (kind == "login").then(|| "https://crud.example.test".into()),
        totp: (kind == "login").then(|| "JBSWY3DPEHPK3PXP".into()),
        cardholder_name: (kind == "card")
            .then(|| if updated { "After User" } else { "Before User" }.into()),
        card_brand: (kind == "card").then(|| "Visa".into()),
        card_number: (kind == "card").then(|| "4111111111111111".into()),
        card_exp_month: (kind == "card").then(|| "12".into()),
        card_exp_year: (kind == "card").then(|| "2030".into()),
        card_code: (kind == "card").then(|| "123".into()),
        folder_id: None,
    }
}
