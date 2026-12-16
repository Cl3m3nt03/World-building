//! Tauri commands: a thin layer that validates input, calls the domain and
//! maps errors to `AppError`. Every command is registered in `crate::specta_builder`
//! and allowed in `build.rs` / `capabilities/default.json`.

pub mod app;
pub mod assets;
pub mod canvases;
pub mod card_types;
pub mod cards;
pub mod documents;
pub mod fonts;
pub mod graphs;
pub mod home;
pub mod library;
pub mod links;
pub mod maps;
pub mod properties;
pub mod quill;
pub mod relation_trees;
pub mod settings;
pub mod timelines;
pub mod tree;
pub mod wiki;
pub mod world;
