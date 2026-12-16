//! Document tabs tests, on a real world (real migrations) in a temp folder.

use super::*;
use crate::db;
use crate::domain::documents::{self, DocumentKind};
use crate::world::{self, OpenWorld};

async fn world() -> (tempfile::TempDir, OpenWorld) {
    let dir = tempfile::tempdir().unwrap();
    let world = world::create(&dir.path().join("W"), "W", &db::MIGRATOR)
        .await
        .unwrap();
    (dir, world)
}

async fn document(world: &OpenWorld, title: &str) -> String {
    documents::create(&world.pool, DocumentKind::Card, title)
        .await
        .unwrap()
        .id
}

fn tab(document: Option<&str>) -> DocumentTab {
    DocumentTab {
        id: Uuid::new_v4().to_string(),
        document: document.map(str::to_owned),
    }
}

fn pane(tab: &DocumentTab, size: f64) -> TabPane {
    TabPane {
        tab: tab.id.clone(),
        size,
    }
}

#[tokio::test]
async fn a_new_world_has_no_tab() {
    let (_dir, world) = world().await;
    assert_eq!(
        document_tabs(&world.pool).await.unwrap(),
        DocumentTabs::default()
    );
}

#[tokio::test]
async fn the_tabs_are_saved_and_read_back_in_order() {
    let (_dir, world) = world().await;
    let a = document(&world, "A").await;
    let b = document(&world, "B").await;
    let state = DocumentTabs {
        tabs: vec![tab(Some(&b)), tab(None), tab(Some(&a))],
        active: None,
        panes: Vec::new(),
    };
    let state = DocumentTabs {
        active: Some(state.tabs[2].id.clone()),
        ..state
    };

    let saved = set_document_tabs(&world.pool, state.clone()).await.unwrap();

    assert_eq!(saved, state);
    assert_eq!(document_tabs(&world.pool).await.unwrap(), state);
}

#[tokio::test]
async fn unknown_trashed_and_duplicated_documents_are_left_out() {
    let (_dir, world) = world().await;
    let a = document(&world, "A").await;
    let trashed = document(&world, "Gone").await;
    documents::trash(&world.pool, &trashed).await.unwrap();
    let kept = tab(Some(&a));
    let gone = tab(Some(&trashed));
    let state = DocumentTabs {
        tabs: vec![
            kept.clone(),
            tab(Some("no-such-document")),
            gone.clone(),
            // One tab per document: the second is left out.
            tab(Some(&a)),
            // The same tab twice.
            kept.clone(),
            // Not a UUID.
            DocumentTab {
                id: "x".into(),
                document: None,
            },
        ],
        // The trashed document's tab was active: World's home shows.
        active: Some(gone.id.clone()),
        panes: Vec::new(),
    };

    let saved = set_document_tabs(&world.pool, state).await.unwrap();

    assert_eq!(saved.tabs, vec![kept]);
    assert_eq!(saved.active, None);
}

#[tokio::test]
async fn a_document_trashed_after_saving_is_left_out_at_reading() {
    let (_dir, world) = world().await;
    let a = document(&world, "A").await;
    let b = document(&world, "B").await;
    let first = tab(Some(&a));
    let second = tab(Some(&b));
    set_document_tabs(
        &world.pool,
        DocumentTabs {
            tabs: vec![first.clone(), second.clone()],
            active: Some(second.id.clone()),
            panes: Vec::new(),
        },
    )
    .await
    .unwrap();

    documents::trash(&world.pool, &b).await.unwrap();

    let read = document_tabs(&world.pool).await.unwrap();
    assert_eq!(read.tabs, vec![first]);
    assert_eq!(read.active, None);
}

#[tokio::test]
async fn at_most_twenty_tabs_are_kept() {
    let (_dir, world) = world().await;
    let tabs: Vec<DocumentTab> = (0..MAX_TABS + 5).map(|_| tab(None)).collect();
    let last = tabs.last().unwrap().id.clone();

    let saved = set_document_tabs(
        &world.pool,
        DocumentTabs {
            tabs: tabs.clone(),
            active: Some(last),
            panes: Vec::new(),
        },
    )
    .await
    .unwrap();

    assert_eq!(saved.tabs, tabs[..MAX_TABS]);
    // The active tab was past the limit.
    assert_eq!(saved.active, None);
}

#[tokio::test]
async fn panes_are_bounded_and_their_sizes_brought_back_to_100() {
    let (_dir, world) = world().await;
    let tabs: Vec<DocumentTab> = (0..5).map(|_| tab(None)).collect();
    let state = DocumentTabs {
        tabs: tabs.clone(),
        active: Some(tabs[0].id.clone()),
        panes: vec![
            pane(&tabs[0], 150.0),
            // Unknown tab.
            TabPane {
                tab: Uuid::new_v4().to_string(),
                size: 10.0,
            },
            // The same tab twice.
            pane(&tabs[0], 10.0),
            pane(&tabs[1], -20.0),
            pane(&tabs[2], 100.0),
            // A fourth pane.
            pane(&tabs[3], 30.0),
        ],
    };

    let saved = set_document_tabs(&world.pool, state).await.unwrap();

    let shown: Vec<&str> = saved.panes.iter().map(|pane| pane.tab.as_str()).collect();
    assert_eq!(shown, [&tabs[0].id, &tabs[1].id, &tabs[2].id]);
    let sizes: Vec<f64> = saved.panes.iter().map(|pane| pane.size).collect();
    assert_eq!(sizes, [50.0, 0.0, 50.0]);
}

#[tokio::test]
async fn a_single_pane_or_panes_of_no_size_are_handled() {
    let (_dir, world) = world().await;
    let tabs: Vec<DocumentTab> = (0..2).map(|_| tab(None)).collect();
    let one = DocumentTabs {
        tabs: tabs.clone(),
        active: None,
        panes: vec![pane(&tabs[0], 100.0)],
    };
    assert!(
        set_document_tabs(&world.pool, one)
            .await
            .unwrap()
            .panes
            .is_empty()
    );

    let zero = DocumentTabs {
        tabs: tabs.clone(),
        active: None,
        panes: vec![pane(&tabs[0], 0.0), pane(&tabs[1], 0.0)],
    };
    let saved = set_document_tabs(&world.pool, zero).await.unwrap();
    let sizes: Vec<f64> = saved.panes.iter().map(|pane| pane.size).collect();
    assert_eq!(sizes, [50.0, 50.0]);
}

#[tokio::test]
async fn an_unreadable_or_partial_state_is_read_tolerantly() {
    let (_dir, world) = world().await;
    queries::set(&world.pool, KEY, "not json").await.unwrap();
    assert_eq!(
        document_tabs(&world.pool).await.unwrap(),
        DocumentTabs::default()
    );

    // A state from a newer app: an unknown field, a tab and a pane that
    // cannot be read, `active` of the wrong type.
    let a = document(&world, "A").await;
    let kept = tab(Some(&a));
    let json = serde_json::json!({
        "tabs": [{ "id": kept.id, "document": a, "pinned": true }, { "id": 3 }, "tab"],
        "active": 7,
        "panes": [{ "tab": kept.id }],
        "future": 1,
    });
    queries::set(&world.pool, KEY, &json.to_string())
        .await
        .unwrap();
    let read = document_tabs(&world.pool).await.unwrap();
    assert_eq!(read.tabs, vec![kept]);
    assert_eq!(read.active, None);
    assert!(read.panes.is_empty());

    // `panes` absent: step 1's state.
    let empty = tab(None);
    let json =
        serde_json::json!({ "tabs": [{ "id": empty.id, "document": null }], "active": empty.id });
    queries::set(&world.pool, KEY, &json.to_string())
        .await
        .unwrap();
    let read = document_tabs(&world.pool).await.unwrap();
    assert_eq!(read.tabs, vec![empty.clone()]);
    assert_eq!(read.active, Some(empty.id));
}

#[tokio::test]
async fn step_one_writes_no_panes() {
    let (_dir, world) = world().await;
    let only = tab(None);
    set_document_tabs(
        &world.pool,
        DocumentTabs {
            tabs: vec![only.clone()],
            active: Some(only.id.clone()),
            panes: Vec::new(),
        },
    )
    .await
    .unwrap();
    let json = queries::get(&world.pool, KEY).await.unwrap().unwrap();
    assert!(!json.contains("panes"), "{json}");
}
