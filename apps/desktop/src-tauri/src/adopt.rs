//! Takes over what a copy from before the name YEK! Arena saved on this computer.
//!
//! The system files the saves of an app under its identifier, and the identifier changed with the name. Without this the
//! new app would start empty. It has to run before the window opens, because that creates the new folder. The names of
//! the entries inside are changed by the client itself (`adoptOldSaves` in `apps/client/src/lib/store.ts`).

use std::{fs, io, path::{Path, PathBuf}};

const OLD: &str = "com.unoarena.desktop";
const NEW: &str = "com.yekarena.desktop";

/// Where the web view of this system keeps its data: one folder per identifier.
fn data_folder() -> Option<PathBuf> {
    let var = |name: &str| std::env::var_os(name).map(PathBuf::from).filter(|p| p.is_absolute());
    if cfg!(target_os = "windows") { var("LOCALAPPDATA") }
    else if cfg!(target_os = "macos") { var("HOME").map(|h| h.join("Library/WebKit")) }
    else { var("XDG_DATA_HOME").or_else(|| var("HOME").map(|h| h.join(".local/share"))) }
}

pub fn run() {
    let Some(base) = data_folder() else { return };
    if let Err(e) = adopt(&base.join(OLD), &base.join(NEW)) { eprintln!("could not take over the older saves: {e}"); }
}

/// Copies `old` to `new` unless `new` exists. The copy only gets its final name once it is complete, and the old folder
/// stays, so an interruption or a return to the older app costs nothing.
fn adopt(old: &Path, new: &Path) -> io::Result<bool> {
    if new.exists() || !old.is_dir() { return Ok(false); }
    let mut part = new.as_os_str().to_owned(); part.push(".part"); let part = PathBuf::from(part);
    if part.exists() { fs::remove_dir_all(&part)?; }
    copy(old, &part)?;
    fs::rename(&part, new)?;
    Ok(true)
}

fn copy(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?; let (kind, target) = (entry.file_type()?, to.join(entry.file_name()));
        if kind.is_dir() { copy(&entry.path(), &target)?; } else if kind.is_file() { fs::copy(entry.path(), target)?; }
    }
    Ok(())
}

// This file needs nothing but the standard library, so its tests run on every system without building the app:
// rustc --edition 2021 --test src/adopt.rs -o adopt-tests && ./adopt-tests
#[cfg(test)]
mod tests {
    use super::*;

    fn place(name: &str) -> PathBuf { let p = std::env::temp_dir().join(format!("yek-adopt-{}-{name}", std::process::id())); let _ = fs::remove_dir_all(&p); fs::create_dir_all(&p).unwrap(); p }

    #[test]
    fn copies_everything_once_and_keeps_the_old_folder() {
        let p = place("copy"); let (old, new) = (p.join(OLD), p.join(NEW));
        fs::create_dir_all(old.join("localstorage/deep")).unwrap(); fs::write(old.join("localstorage/deep/save.db"), "level 7").unwrap();
        assert!(adopt(&old, &new).unwrap()); assert_eq!(fs::read_to_string(new.join("localstorage/deep/save.db")).unwrap(), "level 7"); assert!(old.join("localstorage/deep/save.db").exists());
        fs::write(old.join("localstorage/deep/save.db"), "level 1").unwrap();
        assert!(!adopt(&old, &new).unwrap()); assert_eq!(fs::read_to_string(new.join("localstorage/deep/save.db")).unwrap(), "level 7");
        fs::remove_dir_all(p).unwrap();
    }

    #[test]
    fn starts_again_after_an_interrupted_copy() {
        let p = place("part"); let (old, new) = (p.join(OLD), p.join(NEW)); fs::create_dir_all(&old).unwrap(); fs::write(old.join("a"), "whole").unwrap();
        let part = p.join(format!("{NEW}.part")); fs::create_dir_all(&part).unwrap(); fs::write(part.join("a"), "ha").unwrap(); fs::write(part.join("junk"), "x").unwrap();
        assert!(adopt(&old, &new).unwrap()); assert_eq!(fs::read_to_string(new.join("a")).unwrap(), "whole"); assert!(!new.join("junk").exists() && !part.exists());
        fs::remove_dir_all(p).unwrap();
    }

    #[test]
    fn does_nothing_for_a_new_player() {
        let p = place("new"); assert!(!adopt(&p.join(OLD), &p.join(NEW)).unwrap()); assert!(!p.join(NEW).exists()); fs::remove_dir_all(p).unwrap();
    }
}
