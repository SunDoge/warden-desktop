//! Rust-owned public API contract for Warden's QuickJS capabilities.
//!
//! Functions in `contract` are compile-time endpoint declarations. Specta
//! reads their real Rust argument and result types; `wabou-bindings` turns
//! those into the raw Host augmentation and the typed asynchronous clients.

use serde::{Deserialize, Serialize};
use specta::Type;
use wabou_bindings::{Bindings, Capability};

use crate::preferences::{LoginPreferences, SecurityPreferences};
use crate::service::{
    GeneratePasswordRequest, ItemDetails, ItemWriteRequest, LoginOutcome, LoginRequest,
    MutationOutcome, TotpCode, TwoFactorSubmitRequest, VaultSnapshot,
};

pub const CAPABILITY: &str = "preferences";
pub const VAULT_CAPABILITY: &str = "vault";
pub const LOAD_LOGIN: &str = "loadLogin";
pub const SAVE_LOGIN: &str = "saveLogin";
pub const LOAD_THEME: &str = "loadTheme";
pub const SAVE_THEME: &str = "saveTheme";
pub const LOAD_SECURITY: &str = "loadSecurity";
pub const SAVE_SECURITY: &str = "saveSecurity";

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
}

impl Theme {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Light => "light",
            Self::Dark => "dark",
        }
    }

    pub fn parse(value: &str) -> Result<Self, String> {
        match value {
            "light" => Ok(Self::Light),
            "dark" => Ok(Self::Dark),
            _ => Err("Unsupported theme.".into()),
        }
    }
}

#[allow(unused_variables)]
mod contract {
    use super::*;

    macro_rules! endpoint {
        ($name:ident() -> $response:ty) => {
            #[specta::specta]
            pub async fn $name() -> Result<$response, String> {
                unreachable!("binding contract functions are not invoked")
            }
        };
        ($name:ident($($argument:ident: $request:ty),+ $(,)?) -> $response:ty) => {
            #[specta::specta]
            pub async fn $name($($argument: $request),+) -> Result<$response, String> {
                unreachable!("binding contract functions are not invoked")
            }
        };
    }

    endpoint!(load_login() -> Option<LoginPreferences>);
    endpoint!(save_login(request: LoginPreferences) -> bool);
    endpoint!(load_theme() -> Option<Theme>);
    endpoint!(save_theme(request: Theme) -> bool);
    endpoint!(load_security() -> SecurityPreferences);
    endpoint!(save_security(request: SecurityPreferences) -> bool);

    endpoint!(login(request: LoginRequest) -> LoginOutcome);
    endpoint!(submit_two_factor(request: TwoFactorSubmitRequest) -> LoginOutcome);
    endpoint!(send_two_factor_email() -> bool);
    endpoint!(cancel_two_factor() -> bool);
    endpoint!(refresh() -> VaultSnapshot);
    endpoint!(details(id: String) -> ItemDetails);
    endpoint!(edit_details(id: String) -> ItemDetails);
    endpoint!(totp(id: String) -> TotpCode);
    endpoint!(copy(id: String, field: String) -> bool);
    endpoint!(generate_password(request: GeneratePasswordRequest) -> String);
    endpoint!(create_folder(name: String) -> MutationOutcome);
    endpoint!(rename_folder(id: String, name: String) -> MutationOutcome);
    endpoint!(delete_folder(id: String) -> MutationOutcome);
    endpoint!(create_item(request: ItemWriteRequest) -> MutationOutcome);
    endpoint!(update_item(id: String, request: ItemWriteRequest) -> MutationOutcome);
    endpoint!(set_favorite(id: String, favorite: bool) -> MutationOutcome);
    endpoint!(delete_item(id: String) -> MutationOutcome);
    endpoint!(lock() -> bool);
    endpoint!(is_locked() -> bool);
}

pub fn manifest() -> Bindings {
    Bindings::new()
        .capability(Capability::from_specta(
            CAPABILITY,
            specta::functions::collect_types![
                contract::load_login,
                contract::save_login,
                contract::load_theme,
                contract::save_theme,
                contract::load_security,
                contract::save_security,
            ],
        ))
        .capability(Capability::from_specta(
            VAULT_CAPABILITY,
            specta::functions::collect_types![
                contract::login,
                contract::submit_two_factor,
                contract::send_two_factor_email,
                contract::cancel_two_factor,
                contract::refresh,
                contract::details,
                contract::edit_details,
                contract::totp,
                contract::copy,
                contract::generate_password,
                contract::create_folder,
                contract::rename_folder,
                contract::delete_folder,
                contract::create_item,
                contract::update_item,
                contract::set_favorite,
                contract::delete_item,
                contract::lock,
                contract::is_locked,
            ],
        ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generated_clients_come_from_rust_function_signatures() {
        let output = manifest().render();
        assert!(output.contains("saveTheme(request: Theme): Promise<boolean>"));
        assert!(output.contains("login(request: LoginRequest): Promise<LoginOutcome>"));
        assert!(output.contains(
            "updateItem(id: string, request: ItemWriteRequest): Promise<MutationOutcome>"
        ));
        assert!(output.contains("nativeHost.vault.updateItem(id, JSON.stringify(request))"));
        assert!(output.contains("isLocked(): Promise<boolean>"));
    }
}
