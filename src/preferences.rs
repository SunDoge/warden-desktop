use std::fs;
use std::path::Path;

use redb::{Database, ReadableDatabase, ReadableTable, TableDefinition};
use serde::{Deserialize, Serialize};
use wabou_bindings::Type;

const CURRENT_SCHEMA_VERSION: u64 = 1;
const METADATA: TableDefinition<&str, u64> = TableDefinition::new("metadata");
const PREFERENCES: TableDefinition<&str, &str> = TableDefinition::new("preferences");

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize, Type)]
pub enum Region {
    #[serde(rename = "us")]
    #[specta(rename = "us")]
    Us,
    #[serde(rename = "eu")]
    #[specta(rename = "eu")]
    Eu,
    #[serde(rename = "self-hosted")]
    #[specta(rename = "self-hosted")]
    SelfHosted,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LoginPreferences {
    pub region: Region,
    #[specta(optional)]
    pub server_url: Option<String>,
    pub email: String,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SecurityPreferences {
    pub auto_lock_seconds: u64,
    pub clipboard_clear_seconds: u64,
}

impl Default for SecurityPreferences {
    fn default() -> Self {
        Self {
            auto_lock_seconds: 5 * 60,
            clipboard_clear_seconds: 30,
        }
    }
}

impl SecurityPreferences {
    pub fn validate(&self) -> Result<(), String> {
        if !matches!(self.auto_lock_seconds, 60 | 300 | 900 | 1800) {
            return Err("Unsupported auto-lock timeout.".into());
        }
        if !matches!(self.clipboard_clear_seconds, 0 | 15 | 30 | 60) {
            return Err("Unsupported clipboard timeout.".into());
        }
        Ok(())
    }
}

pub struct PreferencesStore {
    database: Database,
}

impl PreferencesStore {
    pub fn open_default() -> Result<Self, String> {
        let dirs = wabou_shell::AppDirectories::resolve(
            &crate::app_directory_config(),
            std::path::Path::new("."),
        )
        .ok_or_else(|| "Cannot determine the application data directory.".to_string())?;
        Self::open(dirs.local_data_dir.join("preferences.redb"))
    }

    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref();
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        let store = Self {
            database: Database::create(path).map_err(|error| error.to_string())?,
        };
        store.migrate()?;
        Ok(store)
    }

    fn migrate(&self) -> Result<(), String> {
        let write = self
            .database
            .begin_write()
            .map_err(|error| error.to_string())?;
        {
            let mut metadata = write
                .open_table(METADATA)
                .map_err(|error| error.to_string())?;
            let version = metadata
                .get("schema_version")
                .map_err(|error| error.to_string())?
                .map(|value| value.value())
                .unwrap_or(0);
            match version {
                0 => {
                    write
                        .open_table(PREFERENCES)
                        .map_err(|error| error.to_string())?;
                    metadata
                        .insert("schema_version", CURRENT_SCHEMA_VERSION)
                        .map_err(|error| error.to_string())?;
                }
                CURRENT_SCHEMA_VERSION => {}
                version if version > CURRENT_SCHEMA_VERSION => {
                    return Err(format!(
                        "Preferences schema {version} is newer than supported schema {CURRENT_SCHEMA_VERSION}."
                    ));
                }
                version => {
                    return Err(format!(
                        "No migration from preferences schema {version} to {CURRENT_SCHEMA_VERSION}."
                    ));
                }
            }
        }
        write.commit().map_err(|error| error.to_string())
    }

    pub fn load_login(&self) -> Result<Option<LoginPreferences>, String> {
        let read = self
            .database
            .begin_read()
            .map_err(|error| error.to_string())?;
        let table = read
            .open_table(PREFERENCES)
            .map_err(|error| error.to_string())?;
        let Some(raw) = table.get("login").map_err(|error| error.to_string())? else {
            return Ok(None);
        };
        serde_json::from_str(raw.value())
            .map(Some)
            .map_err(|error| error.to_string())
    }

    pub fn save_login(&self, preferences: &LoginPreferences) -> Result<(), String> {
        let encoded = serde_json::to_string(preferences).map_err(|error| error.to_string())?;
        let write = self
            .database
            .begin_write()
            .map_err(|error| error.to_string())?;
        {
            let mut table = write
                .open_table(PREFERENCES)
                .map_err(|error| error.to_string())?;
            table
                .insert("login", encoded.as_str())
                .map_err(|error| error.to_string())?;
        }
        write.commit().map_err(|error| error.to_string())
    }

    pub fn load_theme(&self) -> Result<Option<String>, String> {
        let read = self
            .database
            .begin_read()
            .map_err(|error| error.to_string())?;
        let table = read
            .open_table(PREFERENCES)
            .map_err(|error| error.to_string())?;
        Ok(table
            .get("theme")
            .map_err(|error| error.to_string())?
            .map(|value| value.value().to_owned()))
    }

    pub fn save_theme(&self, theme: &str) -> Result<(), String> {
        if !matches!(theme, "light" | "dark") {
            return Err("Unsupported theme.".to_string());
        }
        let write = self
            .database
            .begin_write()
            .map_err(|error| error.to_string())?;
        {
            let mut table = write
                .open_table(PREFERENCES)
                .map_err(|error| error.to_string())?;
            table
                .insert("theme", theme)
                .map_err(|error| error.to_string())?;
        }
        write.commit().map_err(|error| error.to_string())
    }

    pub fn load_security(&self) -> Result<SecurityPreferences, String> {
        let read = self
            .database
            .begin_read()
            .map_err(|error| error.to_string())?;
        let table = read
            .open_table(PREFERENCES)
            .map_err(|error| error.to_string())?;
        let Some(raw) = table.get("security").map_err(|error| error.to_string())? else {
            return Ok(SecurityPreferences::default());
        };
        let preferences: SecurityPreferences =
            serde_json::from_str(raw.value()).map_err(|error| error.to_string())?;
        preferences.validate()?;
        Ok(preferences)
    }

    pub fn save_security(&self, preferences: &SecurityPreferences) -> Result<(), String> {
        preferences.validate()?;
        let encoded = serde_json::to_string(preferences).map_err(|error| error.to_string())?;
        let write = self
            .database
            .begin_write()
            .map_err(|error| error.to_string())?;
        {
            let mut table = write
                .open_table(PREFERENCES)
                .map_err(|error| error.to_string())?;
            table
                .insert("security", encoded.as_str())
                .map_err(|error| error.to_string())?;
        }
        write.commit().map_err(|error| error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temporary_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "warden-{name}-{}-{}.redb",
            std::process::id(),
            uuid::Uuid::new_v4()
        ))
    }

    #[test]
    fn persists_login_preferences_across_reopen() {
        let path = temporary_path("preferences");
        let expected = LoginPreferences {
            region: Region::SelfHosted,
            server_url: Some("https://vault.example.test".into()),
            email: "person@example.test".into(),
        };
        PreferencesStore::open(&path)
            .unwrap()
            .save_login(&expected)
            .unwrap();

        assert_eq!(
            PreferencesStore::open(&path).unwrap().load_login().unwrap(),
            Some(expected)
        );
        let _ = fs::remove_file(path);
    }

    #[test]
    fn new_database_starts_without_login_preferences() {
        let path = temporary_path("empty");
        let store = PreferencesStore::open(&path).unwrap();
        assert_eq!(store.load_login().unwrap(), None);
        let read = store.database.begin_read().unwrap();
        let metadata = read.open_table(METADATA).unwrap();
        assert_eq!(
            metadata.get("schema_version").unwrap().unwrap().value(),
            CURRENT_SCHEMA_VERSION
        );
        drop(metadata);
        drop(read);
        drop(store);
        let _ = fs::remove_file(path);
    }

    #[test]
    fn persists_and_validates_theme() {
        let path = temporary_path("theme");
        let store = PreferencesStore::open(&path).unwrap();
        assert_eq!(store.load_theme().unwrap(), None);
        store.save_theme("light").unwrap();
        assert_eq!(store.load_theme().unwrap().as_deref(), Some("light"));
        assert!(store.save_theme("system").is_err());
        drop(store);
        let _ = fs::remove_file(path);
    }

    #[test]
    fn persists_and_validates_security_preferences() {
        let path = temporary_path("security");
        let store = PreferencesStore::open(&path).unwrap();
        assert_eq!(
            store.load_security().unwrap(),
            SecurityPreferences::default()
        );
        let expected = SecurityPreferences {
            auto_lock_seconds: 900,
            clipboard_clear_seconds: 15,
        };
        store.save_security(&expected).unwrap();
        assert_eq!(store.load_security().unwrap(), expected);
        assert!(
            store
                .save_security(&SecurityPreferences {
                    auto_lock_seconds: 2,
                    clipboard_clear_seconds: 30,
                })
                .is_err()
        );
        drop(store);
        let _ = fs::remove_file(path);
    }
}
