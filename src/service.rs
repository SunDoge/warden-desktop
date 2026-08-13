use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};

use async_trait::async_trait;
use bitwarden_api_api::models::{CipherRequestModel, SyncResponseModel};
use bitwarden_core::auth::login::{
    PasswordLoginRequest, TwoFactorEmailRequest, TwoFactorProvider, TwoFactorRequest,
    response::two_factor::TwoFactorProviders,
};
use bitwarden_core::{ClientSettings, DeviceType, FromClient};
use bitwarden_crypto_sync_handler::CryptoSyncHandler;
use bitwarden_generators::{GeneratorClientsExt, PasswordGeneratorRequest};
use bitwarden_pm::PasswordManagerClient;
use bitwarden_sync::{SyncClient, SyncHandler, SyncHandlerError, SyncRequest};
use bitwarden_vault::{
    CardView, Cipher, CipherListViewType, CipherRepromptType, CipherType, CipherView,
    FolderAddEditRequest, FolderId, FolderSyncHandler, LoginUriView, LoginView, SecureNoteType,
    SecureNoteView, VaultClientExt, generate_totp,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use specta::Type;
use tokio::sync::{Mutex, RwLock};
use url::Url;
use zeroize::{Zeroize, Zeroizing};

const DEFAULT_CLIPBOARD_CLEAR_AFTER: Duration = Duration::from_secs(30);
pub const DEFAULT_AUTO_LOCK_AFTER: Duration = Duration::from_secs(5 * 60);

#[derive(Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LoginRequest {
    pub region: String,
    #[specta(optional)]
    pub server_url: Option<String>,
    pub email: String,
}

#[derive(Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorSubmitRequest {
    pub provider: String,
    pub token: String,
}

#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorOption {
    pub id: TwoFactorProviderId,
    pub label: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub hint: Option<String>,
    pub supported: bool,
}

#[derive(Clone, Copy, Debug, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum TwoFactorProviderId {
    Authenticator,
    Email,
    Yubikey,
    Duo,
    Webauthn,
}

#[derive(Debug, Serialize, Type)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum LoginOutcome {
    Authenticated { snapshot: VaultSnapshot },
    TwoFactorRequired { providers: Vec<TwoFactorOption> },
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, Type)]
#[serde(rename_all = "camelCase")]
pub struct VaultItem {
    pub id: String,
    pub name: String,
    pub subtitle: String,
    pub kind: &'static str,
    pub favorite: bool,
    pub has_username: bool,
    pub has_password: bool,
    pub has_totp: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub folder_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, Type)]
#[serde(rename_all = "camelCase")]
pub struct VaultFolder {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct VaultSnapshot {
    pub email: String,
    pub items: Vec<VaultItem>,
    pub folders: Vec<VaultFolder>,
    pub decrypt_failures: usize,
}

#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ItemDetails {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub password: Option<String>,
    pub uris: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub notes: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub totp: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub cardholder_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub card_brand: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub card_number: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub card_exp_month: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub card_exp_year: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub card_code: Option<String>,
    pub favorite: bool,
    pub has_password: bool,
    pub has_totp: bool,
    pub has_card_number: bool,
    pub has_card_code: bool,
    pub editable: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub folder_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq, Type)]
#[serde(rename_all = "camelCase")]
pub struct TotpCode {
    pub code: String,
    pub period: u32,
    pub expires_at: i64,
}

#[derive(Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ItemWriteRequest {
    pub kind: String,
    pub name: String,
    #[specta(optional)]
    pub notes: Option<String>,
    pub favorite: bool,
    #[specta(optional)]
    pub username: Option<String>,
    #[specta(optional)]
    pub password: Option<String>,
    #[specta(optional)]
    pub uri: Option<String>,
    #[specta(optional)]
    pub totp: Option<String>,
    #[specta(optional)]
    pub cardholder_name: Option<String>,
    #[specta(optional)]
    pub card_brand: Option<String>,
    #[specta(optional)]
    pub card_number: Option<String>,
    #[specta(optional)]
    pub card_exp_month: Option<String>,
    #[specta(optional)]
    pub card_exp_year: Option<String>,
    #[specta(optional)]
    pub card_code: Option<String>,
    #[specta(optional)]
    pub folder_id: Option<String>,
}

#[derive(Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GeneratePasswordRequest {
    pub length: u8,
    pub lowercase: bool,
    pub uppercase: bool,
    pub numbers: bool,
    pub special: bool,
    pub avoid_ambiguous: bool,
}

#[derive(Debug, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MutationOutcome {
    pub snapshot: VaultSnapshot,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[specta(type = String)]
    pub id: Option<String>,
}

#[derive(Default)]
struct CapturedVault {
    ciphers: Vec<Cipher>,
    parse_failures: usize,
    user_id: Option<uuid::Uuid>,
}

#[derive(Default)]
struct CipherCapture(RwLock<CapturedVault>);

#[async_trait]
impl SyncHandler for CipherCapture {
    async fn on_sync(&self, response: &SyncResponseModel) -> Result<(), SyncHandlerError> {
        let mut ciphers = Vec::new();
        let mut parse_failures = 0;
        for model in response.ciphers.as_deref().unwrap_or_default() {
            match Cipher::try_from(model.clone()) {
                Ok(cipher) => ciphers.push(cipher),
                Err(_) => parse_failures += 1,
            }
        }
        *self.0.write().await = CapturedVault {
            ciphers,
            parse_failures,
            user_id: response.profile.as_ref().and_then(|profile| profile.id),
        };
        Ok(())
    }
}

struct Session {
    email: String,
    client: PasswordManagerClient,
    sync: SyncClient,
    capture: Arc<CipherCapture>,
    last_activity: StdMutex<Instant>,
}

struct PendingLogin {
    email: String,
    client: PasswordManagerClient,
    password: Zeroizing<String>,
    created_at: Instant,
}

pub struct VaultService {
    session: Option<Session>,
    pending_login: Option<PendingLogin>,
    auto_lock_after: Duration,
    clipboard_clear_after: Option<Duration>,
}

impl Default for VaultService {
    fn default() -> Self {
        Self {
            session: None,
            pending_login: None,
            auto_lock_after: DEFAULT_AUTO_LOCK_AFTER,
            clipboard_clear_after: Some(DEFAULT_CLIPBOARD_CLEAR_AFTER),
        }
    }
}

pub type SharedVaultService = Arc<Mutex<VaultService>>;

impl VaultService {
    pub fn with_security_timeouts(
        auto_lock_seconds: u64,
        clipboard_clear_seconds: u64,
    ) -> Result<Self, String> {
        let mut service = Self::default();
        service.set_security_timeouts(auto_lock_seconds, clipboard_clear_seconds)?;
        Ok(service)
    }

    pub fn set_security_timeouts(
        &mut self,
        auto_lock_seconds: u64,
        clipboard_clear_seconds: u64,
    ) -> Result<(), String> {
        if !matches!(auto_lock_seconds, 60 | 300 | 900 | 1800) {
            return Err("Unsupported auto-lock timeout.".into());
        }
        if !matches!(clipboard_clear_seconds, 0 | 15 | 30 | 60) {
            return Err("Unsupported clipboard timeout.".into());
        }
        self.auto_lock_after = Duration::from_secs(auto_lock_seconds);
        self.clipboard_clear_after =
            (clipboard_clear_seconds > 0).then(|| Duration::from_secs(clipboard_clear_seconds));
        Ok(())
    }

    pub async fn login(
        &mut self,
        request: LoginRequest,
        password: Zeroizing<String>,
    ) -> Result<LoginOutcome, String> {
        self.lock();
        let settings = settings_for(&request.region, request.server_url.as_deref())?;
        let client = PasswordManagerClient::new(Some(settings));
        let email = request.email.trim().to_owned();

        let mut sdk_request = PasswordLoginRequest {
            email: email.clone(),
            password: password.to_string(),
            two_factor: None::<TwoFactorRequest>,
        };
        let login = client.0.auth().login_password(&sdk_request).await;
        sdk_request.password.zeroize();
        let login = login.map_err(|error| format!("Login failed: {error}"))?;
        if !login.authenticated {
            let providers = login
                .two_factor
                .ok_or_else(|| "The server did not authenticate this account.".to_string())?;
            let options = two_factor_options(&providers);
            self.pending_login = Some(PendingLogin {
                email,
                client,
                password,
                created_at: Instant::now(),
            });
            return Ok(LoginOutcome::TwoFactorRequired { providers: options });
        }

        let snapshot = self.establish_session(email, client).await?;
        Ok(LoginOutcome::Authenticated { snapshot })
    }

    pub async fn submit_two_factor(
        &mut self,
        request: TwoFactorSubmitRequest,
    ) -> Result<LoginOutcome, String> {
        let mut pending = self
            .pending_login
            .take()
            .ok_or_else(|| "Two-step login has expired. Start again.".to_string())?;
        let provider = match parse_two_factor_provider(&request.provider) {
            Ok(provider) => provider,
            Err(error) => {
                self.pending_login = Some(pending);
                return Err(error);
            }
        };
        let token = request.token.trim();
        if token.is_empty() {
            self.pending_login = Some(pending);
            return Err("Enter the verification code.".into());
        }
        let mut sdk_request = PasswordLoginRequest {
            email: pending.email.clone(),
            password: pending.password.to_string(),
            two_factor: Some(TwoFactorRequest {
                token: token.to_owned(),
                provider,
                // Remembered-device tokens need secure persistence that this
                // prototype deliberately does not implement.
                remember: false,
            }),
        };
        let login = pending.client.0.auth().login_password(&sdk_request).await;
        sdk_request.password.zeroize();
        let login = match login {
            Ok(login) => login,
            Err(_) => {
                self.pending_login = Some(pending);
                return Err("Verification failed. Check the code and try again.".into());
            }
        };
        if !login.authenticated {
            self.pending_login = Some(pending);
            return Err("Verification failed. Check the code and try again.".into());
        }
        let email = pending.email.clone();
        let client = pending.client;
        pending.password.zeroize();
        let snapshot = self.establish_session(email, client).await?;
        Ok(LoginOutcome::Authenticated { snapshot })
    }

    pub async fn send_two_factor_email(&self) -> Result<(), String> {
        let pending = self
            .pending_login
            .as_ref()
            .ok_or_else(|| "Two-step login has expired. Start again.".to_string())?;
        let mut request = TwoFactorEmailRequest {
            email: pending.email.clone(),
            password: pending.password.to_string(),
        };
        let result = pending
            .client
            .0
            .auth()
            .send_two_factor_email(&request)
            .await;
        request.password.zeroize();
        result.map_err(|_| "Could not send the email verification code.".to_string())
    }

    pub fn cancel_two_factor(&mut self) {
        self.pending_login = None;
    }

    async fn establish_session(
        &mut self,
        email: String,
        client: PasswordManagerClient,
    ) -> Result<VaultSnapshot, String> {
        let sync = client.sync();
        let capture = Arc::new(CipherCapture::default());
        // Crypto must run before cipher capture is decrypted below: it installs
        // the user and organization keys supplied by the sync response.
        sync.register_sync_handler(Arc::new(CryptoSyncHandler::new(client.0.clone())));
        sync.register_sync_handler(Arc::new(FolderSyncHandler::from_client(&client.0)));
        sync.register_sync_handler(capture.clone());
        sync.sync(SyncRequest {
            force: true,
            exclude_subdomains: None,
        })
        .await
        .map_err(|error| format!("Login succeeded, but the first vault sync failed: {error}"))?;
        let user_id =
            capture.0.read().await.user_id.ok_or_else(|| {
                "The sync response did not identify the signed-in user.".to_string()
            })?;
        client
            .0
            .internal
            .init_user_id(bitwarden_core::UserId::new(user_id))
            .await
            .map_err(|_| "The SDK rejected the synced user identity.".to_string())?;

        self.session = Some(Session {
            email,
            client,
            sync,
            capture,
            last_activity: StdMutex::new(Instant::now()),
        });
        self.pending_login = None;
        self.snapshot().await
    }

    pub async fn refresh(&self) -> Result<VaultSnapshot, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        session
            .sync
            .sync(SyncRequest {
                force: true,
                exclude_subdomains: None,
            })
            .await
            .map_err(|error| format!("Vault sync failed: {error}"))?;
        self.snapshot().await
    }

    pub async fn snapshot(&self) -> Result<VaultSnapshot, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        touch(session);
        let capture = session.capture.0.read().await;
        let result = session
            .client
            .vault()
            .ciphers()
            .decrypt_list_with_failures(capture.ciphers.clone())
            .await;
        let mut items = result
            .successes
            .into_iter()
            .filter_map(to_vault_item)
            .collect::<Vec<_>>();
        items.sort_by_cached_key(|item| item.name.to_lowercase());
        let mut folders = session
            .client
            .0
            .vault()
            .folders()
            .list()
            .await
            .map_err(|error| format!("The SDK could not decrypt folders: {error}"))?
            .into_iter()
            .filter_map(|folder| {
                Some(VaultFolder {
                    id: folder.id?.to_string(),
                    name: folder.name,
                })
            })
            .collect::<Vec<_>>();
        folders.sort_by_cached_key(|folder| folder.name.to_lowercase());
        Ok(VaultSnapshot {
            email: session.email.clone(),
            items,
            folders,
            decrypt_failures: capture.parse_failures + result.failures.len(),
        })
    }

    pub async fn details(&self, id: &str) -> Result<ItemDetails, String> {
        self.item_details(id, false).await
    }

    pub async fn edit_details(&self, id: &str) -> Result<ItemDetails, String> {
        self.item_details(id, true).await
    }

    pub async fn totp_code(&self, id: &str) -> Result<TotpCode, String> {
        let view = self.decrypt_one(id).await?;
        totp_code_from_view(&view, Utc::now())
    }

    async fn item_details(&self, id: &str, include_secrets: bool) -> Result<ItemDetails, String> {
        let view = self.decrypt_one(id).await?;
        Ok(item_details_from_view(view, include_secrets))
    }

    pub async fn create_item(&self, request: ItemWriteRequest) -> Result<MutationOutcome, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        touch(session);
        let view = new_cipher_view(request)?;
        let response = submit_cipher(session, view, None).await?;
        let id = response.id.map(|id| id.to_string());
        let snapshot = self.refresh().await?;
        Ok(MutationOutcome { snapshot, id })
    }

    pub async fn create_folder(&self, name: &str) -> Result<MutationOutcome, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        touch(session);
        let name = name.trim();
        if name.is_empty() {
            return Err("Enter a folder name.".into());
        }
        let folder = session
            .client
            .0
            .vault()
            .folders()
            .create(FolderAddEditRequest {
                name: name.to_owned(),
            })
            .await
            .map_err(|error| format!("The server could not create this folder: {error}"))?;
        Ok(MutationOutcome {
            snapshot: self.snapshot().await?,
            id: folder.id.map(|id| id.to_string()),
        })
    }

    pub async fn rename_folder(&self, id: &str, name: &str) -> Result<MutationOutcome, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        touch(session);
        let folder_id = id
            .parse::<FolderId>()
            .map_err(|_| "Choose a valid folder.".to_string())?;
        let name = name.trim();
        if name.is_empty() {
            return Err("Enter a folder name.".into());
        }
        session
            .client
            .0
            .vault()
            .folders()
            .edit(
                folder_id,
                FolderAddEditRequest {
                    name: name.to_owned(),
                },
            )
            .await
            .map_err(|error| format!("The server could not rename this folder: {error}"))?;
        Ok(MutationOutcome {
            snapshot: self.snapshot().await?,
            id: Some(id.to_owned()),
        })
    }

    pub async fn delete_folder(&self, id: &str) -> Result<MutationOutcome, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        touch(session);
        id.parse::<FolderId>()
            .map_err(|_| "Choose a valid folder.".to_string())?;
        session
            .client
            .0
            .internal
            .get_api_configurations()
            .api_client
            .folders_api()
            .delete(id)
            .await
            .map_err(|_| "The server could not delete this folder.".to_string())?;
        Ok(MutationOutcome {
            snapshot: self.refresh().await?,
            id: None,
        })
    }

    pub async fn update_item(
        &self,
        id: &str,
        request: ItemWriteRequest,
    ) -> Result<MutationOutcome, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        let mut view = self.decrypt_one(id).await?;
        if view.organization_id.is_some() || !view.edit {
            return Err("This prototype edits personal vault items only.".into());
        }
        apply_write_request(&mut view, request)?;
        let cipher_id = view.id.ok_or_else(|| "Vault item has no id.".to_string())?;
        submit_cipher(session, view, Some(cipher_id.into())).await?;
        let snapshot = self.refresh().await?;
        Ok(MutationOutcome {
            snapshot,
            id: Some(id.to_owned()),
        })
    }

    pub async fn set_favorite(&self, id: &str, favorite: bool) -> Result<MutationOutcome, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        let mut view = self.decrypt_one(id).await?;
        if view.organization_id.is_some() || !view.edit {
            return Err("This prototype updates personal vault items only.".into());
        }
        view.favorite = favorite;
        let cipher_id = view.id.ok_or_else(|| "Vault item has no id.".to_string())?;
        submit_cipher(session, view, Some(cipher_id.into())).await?;
        let snapshot = self.refresh().await?;
        Ok(MutationOutcome {
            snapshot,
            id: Some(id.to_owned()),
        })
    }

    pub async fn delete_item(&self, id: &str) -> Result<MutationOutcome, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        let view = self.decrypt_one(id).await?;
        if view.organization_id.is_some() || !view.edit {
            return Err("This prototype deletes personal vault items only.".into());
        }
        let cipher_id = view.id.ok_or_else(|| "Vault item has no id.".to_string())?;
        session
            .client
            .0
            .internal
            .get_api_configurations()
            .api_client
            .ciphers_api()
            .put_delete(cipher_id.into())
            .await
            .map_err(|_| "The server could not move this item to trash.".to_string())?;
        let snapshot = self.refresh().await?;
        Ok(MutationOutcome { snapshot, id: None })
    }

    pub async fn copy_field(&self, id: &str, field: &str) -> Result<(), String> {
        let view = self.decrypt_one(id).await?;
        let value = match field {
            "username" => view.login.as_ref().and_then(|login| login.username.clone()),
            "password" => view.login.as_ref().and_then(|login| login.password.clone()),
            "totp" => Some(totp_code_from_view(&view, Utc::now())?.code),
            "cardNumber" => view.card.as_ref().and_then(|card| card.number.clone()),
            "cardCode" => view.card.as_ref().and_then(|card| card.code.clone()),
            _ => return Err("Unsupported copy field.".into()),
        }
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "This item does not contain that field.".to_string())?;
        write_clipboard(Zeroizing::new(value), self.clipboard_clear_after).await
    }

    pub fn generate_password(&self, request: GeneratePasswordRequest) -> Result<String, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        touch(session);
        session
            .client
            .0
            .generator()
            .password(PasswordGeneratorRequest {
                length: request.length,
                lowercase: request.lowercase,
                uppercase: request.uppercase,
                numbers: request.numbers,
                special: request.special,
                avoid_ambiguous: request.avoid_ambiguous,
                ..Default::default()
            })
            .map_err(|error| format!("Could not generate a password: {error}"))
    }

    async fn decrypt_one(&self, id: &str) -> Result<CipherView, String> {
        let session = self.session.as_ref().ok_or_else(locked)?;
        touch(session);
        let cipher = session
            .capture
            .0
            .read()
            .await
            .ciphers
            .iter()
            .find(|cipher| {
                cipher
                    .id
                    .is_some_and(|cipher_id| cipher_id.to_string() == id)
            })
            .cloned()
            .ok_or_else(|| "Vault item not found.".to_string())?;
        session
            .client
            .vault()
            .ciphers()
            .decrypt(cipher)
            .await
            .map_err(|_| "The SDK could not decrypt this item.".to_string())
    }

    pub fn lock(&mut self) {
        self.session = None;
        self.pending_login = None;
    }

    pub fn lock_if_idle(&mut self) -> bool {
        let expired = self.session.as_ref().is_some_and(|session| {
            session
                .last_activity
                .lock()
                .map(|activity| activity.elapsed() >= self.auto_lock_after)
                .unwrap_or(true)
        }) || self
            .pending_login
            .as_ref()
            .is_some_and(|pending| pending.created_at.elapsed() >= self.auto_lock_after);
        if expired {
            self.lock();
        }
        expired
    }

    pub fn is_locked(&self) -> bool {
        self.session.is_none()
    }
}

fn totp_code_from_view(view: &CipherView, now: chrono::DateTime<Utc>) -> Result<TotpCode, String> {
    let key = view
        .login
        .as_ref()
        .and_then(|login| login.totp.clone())
        .filter(|key| !key.is_empty())
        .ok_or_else(|| "This item does not contain an authenticator key.".to_string())?;
    let response = generate_totp(key, Some(now))
        .map_err(|_| "The authenticator key is invalid.".to_string())?;
    let response_period = response.period.max(1);
    let period = i64::from(response_period);
    let expires_at = (now.timestamp().div_euclid(period) + 1) * period;
    Ok(TotpCode {
        code: response.code,
        period: response_period,
        expires_at,
    })
}

fn item_details_from_view(view: CipherView, include_secrets: bool) -> ItemDetails {
    let login = view.login.as_ref();
    let card = view.card.as_ref();
    ItemDetails {
        id: view.id.map(|id| id.to_string()).unwrap_or_default(),
        name: view.name,
        kind: cipher_kind(view.r#type),
        username: login.and_then(|login| login.username.clone()),
        password: include_secrets
            .then(|| login.and_then(|login| login.password.clone()))
            .flatten(),
        uris: login
            .and_then(|login| login.uris.as_ref())
            .into_iter()
            .flatten()
            .filter_map(|uri| uri.uri.clone())
            .collect(),
        notes: view.notes.clone(),
        totp: include_secrets
            .then(|| login.and_then(|login| login.totp.clone()))
            .flatten(),
        cardholder_name: card.and_then(|card| card.cardholder_name.clone()),
        card_brand: card.and_then(|card| card.brand.clone()),
        card_number: card.and_then(|card| {
            card.number.as_ref().map(|number| {
                if include_secrets {
                    number.clone()
                } else {
                    number
                        .chars()
                        .rev()
                        .take(4)
                        .collect::<Vec<_>>()
                        .into_iter()
                        .rev()
                        .collect()
                }
            })
        }),
        card_exp_month: card.and_then(|card| card.exp_month.clone()),
        card_exp_year: card.and_then(|card| card.exp_year.clone()),
        card_code: include_secrets
            .then(|| card.and_then(|card| card.code.clone()))
            .flatten(),
        favorite: view.favorite,
        has_password: login.and_then(|login| login.password.as_ref()).is_some(),
        has_totp: login.and_then(|login| login.totp.as_ref()).is_some(),
        has_card_number: card
            .and_then(|card| card.number.as_ref())
            .is_some_and(|number| !number.is_empty()),
        has_card_code: card
            .and_then(|card| card.code.as_ref())
            .is_some_and(|code| !code.is_empty()),
        editable: view.organization_id.is_none() && view.edit,
        folder_id: view.folder_id.map(|id| id.to_string()),
    }
}

async fn submit_cipher(
    session: &Session,
    view: CipherView,
    id: Option<uuid::Uuid>,
) -> Result<bitwarden_api_api::models::CipherResponseModel, String> {
    let encrypted = session
        .client
        .vault()
        .ciphers()
        .encrypt(view)
        .await
        .map_err(|error| format!("The SDK could not encrypt this item: {error}"))?;
    let mut model: CipherRequestModel = encrypted
        .cipher
        .try_into()
        .map_err(|error| format!("The SDK could not encode this item: {error}"))?;
    model.encrypted_for = Some(encrypted.encrypted_for.into());
    let api = &session
        .client
        .0
        .internal
        .get_api_configurations()
        .api_client;
    match id {
        Some(id) => api.ciphers_api().put(id, Some(model)).await,
        None => api.ciphers_api().post(Some(model)).await,
    }
    .map_err(|_| "The server rejected the vault item.".to_string())
}

fn new_cipher_view(request: ItemWriteRequest) -> Result<CipherView, String> {
    let now = Utc::now();
    let mut view = CipherView {
        id: None,
        organization_id: None,
        folder_id: None,
        collection_ids: Vec::new(),
        key: None,
        name: String::new(),
        notes: None,
        r#type: CipherType::Login,
        login: None,
        identity: None,
        card: None,
        secure_note: None,
        ssh_key: None,
        bank_account: None,
        drivers_license: None,
        passport: None,
        favorite: false,
        reprompt: CipherRepromptType::None,
        organization_use_totp: false,
        edit: true,
        permissions: None,
        view_password: true,
        local_data: None,
        attachments: None,
        attachment_decryption_failures: None,
        fields: Some(Vec::new()),
        password_history: None,
        creation_date: now,
        deleted_date: None,
        revision_date: now,
        archived_date: None,
    };
    apply_write_request(&mut view, request)?;
    Ok(view)
}

fn apply_write_request(view: &mut CipherView, request: ItemWriteRequest) -> Result<(), String> {
    let name = request.name.trim();
    if name.is_empty() {
        return Err("Enter a name for this item.".into());
    }
    view.name = name.to_owned();
    view.notes = non_empty(request.notes);
    view.favorite = request.favorite;
    view.folder_id = request
        .folder_id
        .map(|id| id.parse())
        .transpose()
        .map_err(|_| "Choose a valid folder.".to_string())?;
    view.login = None;
    view.card = None;
    view.secure_note = None;
    match request.kind.as_str() {
        "login" => {
            view.r#type = CipherType::Login;
            view.login = Some(LoginView {
                username: non_empty(request.username),
                password: non_empty(request.password),
                password_revision_date: None,
                uris: non_empty(request.uri).map(|uri| {
                    vec![LoginUriView {
                        uri: Some(uri),
                        r#match: None,
                        uri_checksum: None,
                    }]
                }),
                totp: non_empty(request.totp),
                autofill_on_page_load: None,
                fido2_credentials: None,
            });
        }
        "note" => {
            view.r#type = CipherType::SecureNote;
            view.secure_note = Some(SecureNoteView {
                r#type: SecureNoteType::Generic,
            });
        }
        "card" => {
            view.r#type = CipherType::Card;
            view.card = Some(CardView {
                cardholder_name: non_empty(request.cardholder_name),
                brand: non_empty(request.card_brand),
                number: non_empty(request.card_number),
                exp_month: non_empty(request.card_exp_month),
                exp_year: non_empty(request.card_exp_year),
                code: non_empty(request.card_code),
            });
        }
        _ => return Err("Choose a supported item type.".into()),
    }
    Ok(())
}

fn non_empty(value: Option<String>) -> Option<String> {
    value.and_then(|value| {
        let trimmed = value.trim();
        (!trimmed.is_empty()).then(|| trimmed.to_owned())
    })
}

fn two_factor_options(providers: &TwoFactorProviders) -> Vec<TwoFactorOption> {
    let mut options = Vec::new();
    if providers.authenticator.is_some() {
        options.push(TwoFactorOption {
            id: TwoFactorProviderId::Authenticator,
            label: "Authenticator app",
            hint: None,
            supported: true,
        });
    }
    if let Some(email) = &providers.email {
        options.push(TwoFactorOption {
            id: TwoFactorProviderId::Email,
            label: "Email",
            hint: Some(email.email.clone()),
            supported: true,
        });
    }
    if providers.yubi_key.is_some() {
        options.push(TwoFactorOption {
            id: TwoFactorProviderId::Yubikey,
            label: "YubiKey OTP",
            hint: None,
            supported: true,
        });
    }
    if providers.duo.is_some() || providers.organization_duo.is_some() {
        options.push(TwoFactorOption {
            id: TwoFactorProviderId::Duo,
            label: "Duo",
            hint: None,
            supported: false,
        });
    }
    if providers.web_authn.is_some() {
        options.push(TwoFactorOption {
            id: TwoFactorProviderId::Webauthn,
            label: "WebAuthn",
            hint: None,
            supported: false,
        });
    }
    options
}

fn parse_two_factor_provider(provider: &str) -> Result<TwoFactorProvider, String> {
    match provider {
        "authenticator" => Ok(TwoFactorProvider::Authenticator),
        "email" => Ok(TwoFactorProvider::Email),
        "yubikey" => Ok(TwoFactorProvider::Yubikey),
        _ => Err("This two-step login provider is not supported yet.".into()),
    }
}

fn touch(session: &Session) {
    if let Ok(mut activity) = session.last_activity.lock() {
        *activity = Instant::now();
    }
}

fn to_vault_item(view: bitwarden_vault::CipherListView) -> Option<VaultItem> {
    if view.deleted_date.is_some() {
        return None;
    }
    let id = view.id?.to_string();
    let (has_username, has_password, has_totp) = match &view.r#type {
        CipherListViewType::Login(login) => (
            login
                .username
                .as_ref()
                .is_some_and(|value| !value.is_empty()),
            // The SDK intentionally keeps CopyableCipherFields private. The
            // detail view determines password availability after decrypting
            // the selected item.
            false,
            login.totp.is_some(),
        ),
        _ => (false, false, false),
    };
    let folder_id = view.folder_id.map(|id| id.to_string());
    Some(VaultItem {
        id,
        name: view.name,
        subtitle: view.subtitle,
        kind: list_kind(&view.r#type),
        favorite: view.favorite,
        has_username,
        has_password,
        has_totp,
        folder_id,
    })
}

fn list_kind(kind: &CipherListViewType) -> &'static str {
    match kind {
        CipherListViewType::Login(_) => "login",
        CipherListViewType::SecureNote => "note",
        CipherListViewType::Card(_) => "card",
        CipherListViewType::Identity => "identity",
        CipherListViewType::SshKey => "ssh-key",
        CipherListViewType::BankAccount(_) => "bank-account",
        CipherListViewType::Passport => "passport",
        CipherListViewType::DriversLicense => "drivers-license",
    }
}

fn cipher_kind(kind: CipherType) -> &'static str {
    match kind {
        CipherType::Login => "login",
        CipherType::SecureNote => "note",
        CipherType::Card => "card",
        CipherType::Identity => "identity",
        CipherType::SshKey => "ssh-key",
        CipherType::BankAccount => "bank-account",
        CipherType::DriversLicense => "drivers-license",
        CipherType::Passport => "passport",
    }
}

fn settings_for(region: &str, custom_server: Option<&str>) -> Result<ClientSettings, String> {
    let mut settings = ClientSettings {
        user_agent: "Warden Desktop/0.1".into(),
        device_type: desktop_device_type(),
        ..Default::default()
    };
    match region {
        "us" => {}
        "eu" => {
            settings.identity_url = "https://identity.bitwarden.eu".into();
            settings.api_url = "https://api.bitwarden.eu".into();
        }
        "self-hosted" => {
            let base = validate_server(custom_server.unwrap_or_default())?;
            settings.identity_url = format!("{base}/identity");
            settings.api_url = format!("{base}/api");
        }
        _ => return Err("Unknown Bitwarden region.".into()),
    }
    Ok(settings)
}

fn validate_server(raw: &str) -> Result<String, String> {
    let mut url = Url::parse(raw.trim()).map_err(|_| "Enter a valid server URL.".to_string())?;
    let local_http =
        url.scheme() == "http" && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "::1"));
    if url.scheme() != "https" && !local_http {
        return Err(
            "Self-hosted servers must use HTTPS (HTTP is allowed only on localhost).".into(),
        );
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err("Server URL cannot contain a query or fragment.".into());
    }
    let path = url.path().trim_end_matches('/').to_owned();
    url.set_path(&path);
    Ok(url.to_string().trim_end_matches('/').to_owned())
}

const fn desktop_device_type() -> DeviceType {
    #[cfg(target_os = "windows")]
    return DeviceType::WindowsDesktop;
    #[cfg(target_os = "macos")]
    return DeviceType::MacOsDesktop;
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    return DeviceType::LinuxDesktop;
}

fn locked() -> String {
    "Vault is locked.".into()
}

async fn write_clipboard(
    value: Zeroizing<String>,
    clear_after: Option<Duration>,
) -> Result<(), String> {
    let fingerprint = blake3::hash(value.as_bytes());
    tokio::task::spawn_blocking(move || {
        let mut clipboard = arboard::Clipboard::new().map_err(|_| ())?;
        clipboard.set_text(value.as_str()).map_err(|_| ())
    })
    .await
    .map_err(|_| "Clipboard task failed.".to_string())?
    .map_err(|_| "Could not write to the system clipboard.".to_string())?;
    let Some(clear_after) = clear_after else {
        return Ok(());
    };
    tokio::spawn(async move {
        tokio::time::sleep(clear_after).await;
        let _ = tokio::task::spawn_blocking(move || {
            let mut clipboard = arboard::Clipboard::new().ok()?;
            let current = clipboard.get_text().ok()?;
            if blake3::hash(current.as_bytes()) == fingerprint {
                let _ = clipboard.set_text("");
            }
            Some(())
        })
        .await;
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_validation_requires_tls_except_for_loopback() {
        assert_eq!(
            validate_server("https://vault.example.test/").unwrap(),
            "https://vault.example.test"
        );
        assert!(validate_server("http://vault.example.test").is_err());
        assert_eq!(
            validate_server("http://127.0.0.1:8080/").unwrap(),
            "http://127.0.0.1:8080"
        );
    }

    #[test]
    fn lock_discards_the_entire_session() {
        let mut service = VaultService::default();
        service.lock();
        assert!(service.is_locked());
    }

    #[test]
    fn security_timeouts_are_validated_and_applied() {
        let mut service = VaultService::default();
        service.set_security_timeouts(900, 0).unwrap();
        assert_eq!(service.auto_lock_after, Duration::from_secs(900));
        assert_eq!(service.clipboard_clear_after, None);
        assert!(service.set_security_timeouts(2, 30).is_err());
        assert!(service.set_security_timeouts(300, 2).is_err());
    }

    #[test]
    fn configured_auto_lock_timeout_controls_pending_sessions() {
        let mut service = VaultService::with_security_timeouts(300, 30).unwrap();
        service.pending_login = Some(PendingLogin {
            email: "person@example.test".into(),
            client: PasswordManagerClient::new(None),
            password: Zeroizing::new("disposable-password".into()),
            created_at: Instant::now() - Duration::from_secs(61),
        });
        assert!(!service.lock_if_idle());
        assert!(service.pending_login.is_some());
        service.set_security_timeouts(60, 30).unwrap();
        assert!(service.lock_if_idle());
        assert!(service.pending_login.is_none());
    }

    #[test]
    fn two_factor_parser_accepts_only_supported_code_flows() {
        assert!(matches!(
            parse_two_factor_provider("authenticator"),
            Ok(TwoFactorProvider::Authenticator)
        ));
        assert!(matches!(
            parse_two_factor_provider("email"),
            Ok(TwoFactorProvider::Email)
        ));
        assert!(matches!(
            parse_two_factor_provider("yubikey"),
            Ok(TwoFactorProvider::Yubikey)
        ));
        assert!(parse_two_factor_provider("duo").is_err());
        assert!(parse_two_factor_provider("webauthn").is_err());
    }

    #[test]
    fn write_request_builds_supported_cipher_types() {
        let login = new_cipher_view(write_request("login")).unwrap();
        assert_eq!(login.r#type, CipherType::Login);
        assert_eq!(login.login.unwrap().username.as_deref(), Some("user"));

        let note = new_cipher_view(write_request("note")).unwrap();
        assert_eq!(note.r#type, CipherType::SecureNote);
        assert!(note.secure_note.is_some());

        let card = new_cipher_view(write_request("card")).unwrap();
        assert_eq!(card.r#type, CipherType::Card);
        assert!(card.card.is_some());
    }

    #[test]
    fn write_request_rejects_empty_names_and_unknown_types() {
        let mut empty = write_request("login");
        empty.name = "  ".into();
        assert!(new_cipher_view(empty).is_err());
        assert!(new_cipher_view(write_request("identity")).is_err());
        let mut invalid_folder = write_request("login");
        invalid_folder.folder_id = Some("not-a-folder-id".into());
        assert!(new_cipher_view(invalid_folder).is_err());
    }

    #[test]
    fn write_request_assigns_a_folder() {
        let mut request = write_request("login");
        request.folder_id = Some("25afb11c-9c95-4db5-8bac-c21cb204a3f1".into());
        let view = new_cipher_view(request).unwrap();
        assert_eq!(
            view.folder_id.map(|id| id.to_string()).as_deref(),
            Some("25afb11c-9c95-4db5-8bac-c21cb204a3f1")
        );
    }

    #[test]
    fn browse_details_redact_editing_secrets() {
        let mut login_request = write_request("login");
        login_request.totp = Some("JBSWY3DPEHPK3PXP".into());
        let login_view = new_cipher_view(login_request).unwrap();
        let safe_login = item_details_from_view(login_view, false);
        assert!(safe_login.password.is_none());
        assert!(safe_login.totp.is_none());
        assert!(safe_login.has_password);
        assert!(safe_login.has_totp);

        let card_view = new_cipher_view(write_request("card")).unwrap();
        let safe_card = item_details_from_view(card_view, false);
        assert_eq!(safe_card.card_number.as_deref(), Some("1111"));
        assert!(safe_card.card_code.is_none());
        assert!(safe_card.has_card_number);
        assert!(safe_card.has_card_code);
    }

    #[test]
    fn totp_generation_returns_only_the_code_and_expiry() {
        let mut request = write_request("login");
        request.totp = Some("WQIQ25BRKZYCJVYP".into());
        let view = new_cipher_view(request).unwrap();
        let now = chrono::DateTime::parse_from_rfc3339("2023-01-01T00:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let generated = totp_code_from_view(&view, now).unwrap();
        assert_eq!(generated.code, "194506");
        assert_eq!(generated.period, 30);
        assert_eq!(generated.expires_at, 1_672_531_230);

        let missing = new_cipher_view(write_request("login")).unwrap();
        assert!(totp_code_from_view(&missing, now).is_err());
    }

    #[test]
    fn edit_details_include_required_secrets() {
        let mut request = write_request("login");
        request.totp = Some("JBSWY3DPEHPK3PXP".into());
        let details = item_details_from_view(new_cipher_view(request).unwrap(), true);
        assert_eq!(details.password.as_deref(), Some("password"));
        assert_eq!(details.totp.as_deref(), Some("JBSWY3DPEHPK3PXP"));

        let card = item_details_from_view(new_cipher_view(write_request("card")).unwrap(), true);
        assert_eq!(card.card_number.as_deref(), Some("4111111111111111"));
        assert_eq!(card.card_code.as_deref(), Some("123"));
    }

    fn write_request(kind: &str) -> ItemWriteRequest {
        ItemWriteRequest {
            kind: kind.into(),
            name: "Example".into(),
            notes: Some("notes".into()),
            favorite: false,
            username: Some("user".into()),
            password: Some("password".into()),
            uri: Some("https://example.test".into()),
            totp: None,
            cardholder_name: Some("Test User".into()),
            card_brand: Some("Visa".into()),
            card_number: Some("4111111111111111".into()),
            card_exp_month: Some("12".into()),
            card_exp_year: Some("2030".into()),
            card_code: Some("123".into()),
            folder_id: None,
        }
    }
}
