use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use serde_json::json;
use snafu::{ResultExt, Whatever};
use tokio::sync::Mutex;
use wabou_quick::rquickjs::{Function, prelude::Async};
use wabou_quick::{HostBuilder, SecretStore, WindowOptions};
use wabou_tray::{SystemTray, TrayImage};

use warden_desktop::bindings::{self, Theme};
use warden_desktop::preferences::{LoginPreferences, PreferencesStore, SecurityPreferences};
use warden_desktop::service::{
    GeneratePasswordRequest, ItemWriteRequest, LoginOutcome, LoginRequest, SharedVaultService,
    TwoFactorSubmitRequest, VaultService,
};

fn response<T: Serialize>(result: Result<T, String>) -> String {
    match result {
        Ok(value) => json!({ "ok": true, "value": value }).to_string(),
        Err(error) => json!({ "ok": false, "error": error }).to_string(),
    }
}

fn tray_icon() -> TrayImage {
    let size = 32_u32;
    let mut rgba = vec![0; (size * size * 4) as usize];
    for y in 2_u32..30 {
        for x in 4_u32..28 {
            let center_distance = x.abs_diff(16);
            let inside_top = y < 16 && center_distance <= 12;
            let inside_bottom = y >= 16 && center_distance + (y - 16) <= 12;
            if inside_top || inside_bottom {
                let offset = ((y * size + x) * 4) as usize;
                rgba[offset..offset + 4].copy_from_slice(&[23, 92, 211, 255]);
            }
        }
    }
    TrayImage::from_rgba(rgba, size, size).expect("valid built-in tray icon")
}

#[snafu::report]
fn main() -> Result<(), Whatever> {
    let preferences =
        Arc::new(PreferencesStore::open_default().whatever_context("failed to open preferences")?);
    let security = preferences
        .load_security()
        .whatever_context("failed to load security preferences")?;
    let service: SharedVaultService = Arc::new(Mutex::new(
        VaultService::with_security_timeouts(
            security.auto_lock_seconds,
            security.clipboard_clear_seconds,
        )
        .whatever_context("failed to apply security preferences")?,
    ));
    let auto_lock_started = Arc::new(AtomicBool::new(false));
    let secrets = SecretStore::default();
    let tray = SystemTray::new(tray_icon())
        .tooltip("Warden Desktop")
        .item("warden.show", "Open Warden", |context| {
            context.show_window(1);
        })
        .separator()
        .item("warden.quit", "Quit", |context| context.exit())
        .context_item("warden.context.hide", "Hide Warden", |context| {
            context.hide_window(1);
        })
        .context_separator()
        .context_item("warden.context.quit", "Quit Warden", |context| {
            context.exit();
        })
        .hide_window_on_close(1);
    HostBuilder::new()
        .app_directory_config(warden_desktop::app_directory_config())
        .window(
            WindowOptions::new()
                .title("Warden Desktop")
                .initial_inner_size(1100, 720)
                .min_inner_size(760, 520),
        )
        // Debug snapshots can contain decrypted item titles and usernames.
        .devtools(false)
        .extension(tray)
        .password_inputs(secrets.clone())
        .capability(bindings::CAPABILITY, {
            let preferences_service = service.clone();
            move |ctx, capability| {
                let load_store = preferences.clone();
                capability.set(
                    bindings::LOAD_LOGIN,
                    Function::new(ctx.clone(), move || response(load_store.load_login()))?,
                )?;

                let save_store = preferences.clone();
                capability.set(
                    bindings::SAVE_LOGIN,
                    Function::new(ctx.clone(), move |raw: String| {
                        let parsed = serde_json::from_str::<LoginPreferences>(&raw)
                            .map_err(|_| "Invalid login preferences.".to_string());
                        response(
                            parsed.and_then(|value| save_store.save_login(&value).map(|()| true)),
                        )
                    })?,
                )?;

                let load_theme_store = preferences.clone();
                capability.set(
                    bindings::LOAD_THEME,
                    Function::new(ctx.clone(), move || {
                        response(
                            load_theme_store.load_theme().and_then(|theme| {
                                theme.map(|value| Theme::parse(&value)).transpose()
                            }),
                        )
                    })?,
                )?;

                let save_theme_store = preferences.clone();
                capability.set(
                    bindings::SAVE_THEME,
                    Function::new(ctx.clone(), move |raw: String| {
                        let parsed = serde_json::from_str::<Theme>(&raw)
                            .map_err(|_| "Invalid theme.".to_string());
                        response(parsed.and_then(|theme| {
                            save_theme_store.save_theme(theme.as_str()).map(|()| true)
                        }))
                    })?,
                )?;

                let load_security_store = preferences.clone();
                capability.set(
                    bindings::LOAD_SECURITY,
                    Function::new(ctx.clone(), move || {
                        response(load_security_store.load_security())
                    })?,
                )?;

                let save_security_store = preferences.clone();
                let save_security_service = preferences_service.clone();
                capability.set(
                    bindings::SAVE_SECURITY,
                    Function::new(
                        ctx,
                        Async(move |raw: String| {
                            let service = save_security_service.clone();
                            let parsed = serde_json::from_str::<SecurityPreferences>(&raw)
                                .map_err(|_| "Invalid security preferences.".to_string());
                            let persisted = parsed.and_then(|preferences| {
                                save_security_store
                                    .save_security(&preferences)
                                    .map(|()| preferences)
                            });
                            async move {
                                response(match persisted {
                                    Ok(preferences) => service
                                        .lock()
                                        .await
                                        .set_security_timeouts(
                                            preferences.auto_lock_seconds,
                                            preferences.clipboard_clear_seconds,
                                        )
                                        .map(|()| true),
                                    Err(error) => Err(error),
                                })
                            }
                        }),
                    )?,
                )?;
                Ok(())
            }
        })
        .capability(bindings::VAULT_CAPABILITY, move |ctx, capability| {
            let login_service = service.clone();
            let login_auto_lock_started = auto_lock_started.clone();
            let login_secrets = secrets.clone();
            capability.set(
                "login",
                Function::new(
                    ctx.clone(),
                    Async(move |raw: String| {
                        let service = login_service.clone();
                        let auto_lock_started = login_auto_lock_started.clone();
                        let password = login_secrets.take("master-password");
                        async move {
                            let request = serde_json::from_str::<LoginRequest>(&raw)
                                .map_err(|_| "Invalid login request.".to_string());
                            let result = match request {
                                Ok(_request) if password.is_empty() => {
                                    Err("Enter your master password.".to_string())
                                }
                                Ok(request) => service.lock().await.login(request, password).await,
                                Err(error) => Err(error),
                            };
                            if result.is_ok() && !auto_lock_started.swap(true, Ordering::AcqRel) {
                                let auto_lock_service = service.clone();
                                tokio::spawn(async move {
                                    loop {
                                        tokio::time::sleep(Duration::from_secs(15)).await;
                                        auto_lock_service.lock().await.lock_if_idle();
                                    }
                                });
                            }
                            response(result)
                        }
                    }),
                )?,
            )?;

            let two_factor_service = service.clone();
            let two_factor_auto_lock_started = auto_lock_started.clone();
            capability.set(
                "submitTwoFactor",
                Function::new(
                    ctx.clone(),
                    Async(move |raw: String| {
                        let service = two_factor_service.clone();
                        let auto_lock_started = two_factor_auto_lock_started.clone();
                        async move {
                            let request = serde_json::from_str::<TwoFactorSubmitRequest>(&raw)
                                .map_err(|_| "Invalid two-step login request.".to_string());
                            let result = match request {
                                Ok(request) => {
                                    service.lock().await.submit_two_factor(request).await
                                }
                                Err(error) => Err(error),
                            };
                            if matches!(result, Ok(LoginOutcome::Authenticated { .. }))
                                && !auto_lock_started.swap(true, Ordering::AcqRel)
                            {
                                let auto_lock_service = service.clone();
                                tokio::spawn(async move {
                                    loop {
                                        tokio::time::sleep(Duration::from_secs(15)).await;
                                        auto_lock_service.lock().await.lock_if_idle();
                                    }
                                });
                            }
                            response(result)
                        }
                    }),
                )?,
            )?;

            let email_service = service.clone();
            capability.set(
                "sendTwoFactorEmail",
                Function::new(
                    ctx.clone(),
                    Async(move || {
                        let service = email_service.clone();
                        async move {
                            response(
                                service
                                    .lock()
                                    .await
                                    .send_two_factor_email()
                                    .await
                                    .map(|()| true),
                            )
                        }
                    }),
                )?,
            )?;

            let cancel_two_factor_service = service.clone();
            capability.set(
                "cancelTwoFactor",
                Function::new(
                    ctx.clone(),
                    Async(move || {
                        let service = cancel_two_factor_service.clone();
                        async move {
                            service.lock().await.cancel_two_factor();
                            response(Ok(true))
                        }
                    }),
                )?,
            )?;

            let refresh_service = service.clone();
            capability.set(
                "refresh",
                Function::new(
                    ctx.clone(),
                    Async(move || {
                        let service = refresh_service.clone();
                        async move { response(service.lock().await.refresh().await) }
                    }),
                )?,
            )?;

            let details_service = service.clone();
            capability.set(
                "details",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String| {
                        let service = details_service.clone();
                        async move { response(service.lock().await.details(&id).await) }
                    }),
                )?,
            )?;

            let edit_details_service = service.clone();
            capability.set(
                "editDetails",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String| {
                        let service = edit_details_service.clone();
                        async move { response(service.lock().await.edit_details(&id).await) }
                    }),
                )?,
            )?;

            let totp_service = service.clone();
            capability.set(
                "totp",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String| {
                        let service = totp_service.clone();
                        async move { response(service.lock().await.totp_code(&id).await) }
                    }),
                )?,
            )?;

            let copy_service = service.clone();
            capability.set(
                "copy",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String, field: String| {
                        let service = copy_service.clone();
                        async move {
                            response(
                                service
                                    .lock()
                                    .await
                                    .copy_field(&id, &field)
                                    .await
                                    .map(|()| true),
                            )
                        }
                    }),
                )?,
            )?;

            let generator_service = service.clone();
            capability.set(
                "generatePassword",
                Function::new(
                    ctx.clone(),
                    Async(move |raw: String| {
                        let service = generator_service.clone();
                        async move {
                            let request = serde_json::from_str::<GeneratePasswordRequest>(&raw)
                                .map_err(|_| "Invalid password generator options.".to_string());
                            response(match request {
                                Ok(request) => service.lock().await.generate_password(request),
                                Err(error) => Err(error),
                            })
                        }
                    }),
                )?,
            )?;

            let create_folder_service = service.clone();
            capability.set(
                "createFolder",
                Function::new(
                    ctx.clone(),
                    Async(move |name: String| {
                        let service = create_folder_service.clone();
                        async move { response(service.lock().await.create_folder(&name).await) }
                    }),
                )?,
            )?;

            let rename_folder_service = service.clone();
            capability.set(
                "renameFolder",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String, name: String| {
                        let service = rename_folder_service.clone();
                        async move {
                            response(service.lock().await.rename_folder(&id, &name).await)
                        }
                    }),
                )?,
            )?;

            let delete_folder_service = service.clone();
            capability.set(
                "deleteFolder",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String| {
                        let service = delete_folder_service.clone();
                        async move { response(service.lock().await.delete_folder(&id).await) }
                    }),
                )?,
            )?;

            let create_service = service.clone();
            capability.set(
                "createItem",
                Function::new(
                    ctx.clone(),
                    Async(move |raw: String| {
                        let service = create_service.clone();
                        async move {
                            let request = serde_json::from_str::<ItemWriteRequest>(&raw)
                                .map_err(|_| "Invalid vault item.".to_string());
                            response(match request {
                                Ok(request) => service.lock().await.create_item(request).await,
                                Err(error) => Err(error),
                            })
                        }
                    }),
                )?,
            )?;

            let update_service = service.clone();
            capability.set(
                "updateItem",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String, raw: String| {
                        let service = update_service.clone();
                        async move {
                            let request = serde_json::from_str::<ItemWriteRequest>(&raw)
                                .map_err(|_| "Invalid vault item.".to_string());
                            response(match request {
                                Ok(request) => service.lock().await.update_item(&id, request).await,
                                Err(error) => Err(error),
                            })
                        }
                    }),
                )?,
            )?;

            let favorite_service = service.clone();
            capability.set(
                "setFavorite",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String, favorite: bool| {
                        let service = favorite_service.clone();
                        async move {
                            response(service.lock().await.set_favorite(&id, favorite).await)
                        }
                    }),
                )?,
            )?;

            let delete_service = service.clone();
            capability.set(
                "deleteItem",
                Function::new(
                    ctx.clone(),
                    Async(move |id: String| {
                        let service = delete_service.clone();
                        async move { response(service.lock().await.delete_item(&id).await) }
                    }),
                )?,
            )?;

            let lock_service = service.clone();
            capability.set(
                "lock",
                Function::new(
                    ctx.clone(),
                    Async(move || {
                        let service = lock_service.clone();
                        async move {
                            service.lock().await.lock();
                            response(Ok(true))
                        }
                    }),
                )?,
            )?;

            let status_service = service.clone();
            capability.set(
                "isLocked",
                Function::new(
                    ctx,
                    Async(move || {
                        let service = status_service.clone();
                        async move { response(Ok(service.lock().await.is_locked())) }
                    }),
                )?,
            )?;
            Ok(())
        })
        .run()
        .whatever_context("failed to run Warden Desktop")
}
