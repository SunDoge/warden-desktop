pub mod bindings;
pub mod preferences;
pub mod service;

pub fn app_directory_config() -> wabou_shell::AppDirectoryConfig {
    wabou_shell::AppDirectoryConfig::new("dev", "Wabou", "Warden Desktop")
}
