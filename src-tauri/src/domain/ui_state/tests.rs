//! Interface state tests, on a real world (real migrations) in a temp folder.

use super::*;
use crate::db;
use crate::world::{self, OpenWorld};

async fn world() -> (tempfile::TempDir, OpenWorld) {
    let dir = tempfile::tempdir().unwrap();
    let world = world::create(&dir.path().join("W"), "W", &db::MIGRATOR)
        .await
        .unwrap();
    (dir, world)
}

#[tokio::test]
async fn a_new_world_has_the_default_sidebar() {
    let (_dir, world) = world().await;
    assert_eq!(sidebar(&world.pool).await.unwrap(), SidebarState::default());
}

#[tokio::test]
async fn the_sidebar_state_is_saved_and_bounded() {
    let (_dir, world) = world().await;
    let state = SidebarState {
        width: Some(9_999),
        collapsed: true,
        expanded: vec!["f:a".into(), "d:b".into()],
        view: SidebarView {
            kinds: vec![DocumentKind::Card],
            type_ids: vec!["character".into()],
            sort: SortBy::Name,
            reversed: true,
            wiki_only: true,
        },
    };

    let saved = set_sidebar(&world.pool, state.clone()).await.unwrap();

    assert_eq!(saved.width, Some(SIDEBAR_MAX_WIDTH));
    assert_eq!(
        sidebar(&world.pool).await.unwrap(),
        SidebarState {
            width: Some(SIDEBAR_MAX_WIDTH),
            ..state
        }
    );
}

#[tokio::test]
async fn an_unreadable_or_partial_state_is_read_tolerantly() {
    let (_dir, world) = world().await;
    queries::set(&world.pool, SIDEBAR_KEY, "not json")
        .await
        .unwrap();
    assert_eq!(sidebar(&world.pool).await.unwrap(), SidebarState::default());

    // A state from an older or newer app: missing and unknown fields.
    queries::set(
        &world.pool,
        SIDEBAR_KEY,
        r#"{"width":300,"future":1,"view":{"sort":"name"}}"#,
    )
    .await
    .unwrap();
    let state = sidebar(&world.pool).await.unwrap();
    assert_eq!(state.width, Some(300));
    assert_eq!(state.view.sort, SortBy::Name);
    assert!(state.expanded.is_empty());
}

fn block(id: &str, kind: HomeBlockKind, span: u8) -> HomeBlock {
    HomeBlock {
        id: id.into(),
        kind,
        span,
        sort: None,
        count: None,
        type_id: None,
        properties: None,
        rows: None,
    }
}

#[tokio::test]
async fn a_new_world_has_no_home_layout_so_the_default_one() {
    let (_dir, world) = world().await;
    assert_eq!(home_layout(&world.pool).await.unwrap(), None);
}

#[tokio::test]
async fn the_home_layout_is_saved_bounded_and_forgotten() {
    let (_dir, world) = world().await;
    let layout = HomeLayout {
        lines: vec![
            HomeLine {
                blocks: vec![
                    block("g", HomeBlockKind::Graph, 9),
                    block("m", HomeBlockKind::Manage, 1),
                ],
            },
            // Wider than the line: shared equally.
            HomeLine {
                blocks: vec![
                    block("r", HomeBlockKind::Recent, 12),
                    block("g", HomeBlockKind::Graph, 6),
                    block("x", HomeBlockKind::Manage, 6),
                ],
            },
            HomeLine { blocks: vec![] },
        ],
    };

    let saved = set_home_layout(&world.pool, Some(layout)).await.unwrap();

    let expected = HomeLayout {
        lines: vec![
            HomeLine {
                blocks: vec![
                    block("g", HomeBlockKind::Graph, 9),
                    block("m", HomeBlockKind::Manage, HOME_MIN_SPAN),
                ],
            },
            // The duplicate id is dropped, the empty line too.
            HomeLine {
                blocks: vec![
                    block("r", HomeBlockKind::Recent, 6),
                    block("x", HomeBlockKind::Manage, 6),
                ],
            },
        ],
    };
    assert_eq!(saved, Some(expected.clone()));
    assert_eq!(home_layout(&world.pool).await.unwrap(), Some(expected));

    set_home_layout(&world.pool, None).await.unwrap();
    assert_eq!(home_layout(&world.pool).await.unwrap(), None);
}

#[tokio::test]
async fn an_unreadable_home_block_is_left_out_and_the_others_stay() {
    let (_dir, world) = world().await;
    queries::set(&world.pool, HOME_KEY, "not json")
        .await
        .unwrap();
    assert_eq!(home_layout(&world.pool).await.unwrap(), None);

    // A kind from a newer app, and an unknown field.
    queries::set(
        &world.pool,
        HOME_KEY,
        r#"{"lines":[{"blocks":[{"id":"f","kind":"future","span":6},{"id":"r","kind":"recent","span":6,"later":true}]}]}"#,
    )
    .await
    .unwrap();
    assert_eq!(
        home_layout(&world.pool).await.unwrap(),
        Some(HomeLayout {
            lines: vec![HomeLine {
                blocks: vec![block("r", HomeBlockKind::Recent, 6)],
            }],
        })
    );
}

#[tokio::test]
async fn a_list_block_keeps_its_sort_and_a_bounded_count() {
    let (_dir, world) = world().await;
    let layout = HomeLayout {
        lines: vec![HomeLine {
            blocks: vec![HomeBlock {
                sort: Some(HomeSort::Oldest),
                count: Some(200),
                ..block("c", HomeBlockKind::Chapters, 12)
            }],
        }],
    };

    let saved = set_home_layout(&world.pool, Some(layout)).await.unwrap();

    let expected = HomeLayout {
        lines: vec![HomeLine {
            blocks: vec![HomeBlock {
                sort: Some(HomeSort::Oldest),
                count: Some(HOME_MAX_COUNT),
                ..block("c", HomeBlockKind::Chapters, 12)
            }],
        }],
    };
    assert_eq!(saved, Some(expected.clone()));
    assert_eq!(home_layout(&world.pool).await.unwrap(), Some(expected));
}

#[tokio::test]
async fn a_type_cards_block_keeps_its_type_and_four_properties_at_most() {
    let (_dir, world) = world().await;
    let ids = |list: &[&str]| list.iter().map(|id| (*id).to_string()).collect::<Vec<_>>();
    let layout = HomeLayout {
        lines: vec![HomeLine {
            blocks: vec![HomeBlock {
                sort: Some(HomeSort::Name),
                type_id: Some("place".into()),
                properties: Some(ids(&["a", "b", "a", "", "c", "d", "e"])),
                ..block("t", HomeBlockKind::TypeCards, 12)
            }],
        }],
    };

    let saved = set_home_layout(&world.pool, Some(layout))
        .await
        .unwrap()
        .unwrap();

    let saved = &saved.lines[0].blocks[0];
    assert_eq!(saved.type_id.as_deref(), Some("place"));
    assert_eq!(saved.sort, Some(HomeSort::Name));
    assert_eq!(saved.properties, Some(ids(&["a", "b", "c", "d"])));
}

#[tokio::test]
async fn a_block_keeps_a_bounded_height_and_an_old_layout_has_none() {
    let (_dir, world) = world().await;
    let layout = HomeLayout {
        lines: vec![HomeLine {
            blocks: vec![
                HomeBlock {
                    rows: Some(1),
                    ..block("g", HomeBlockKind::Graph, 6)
                },
                HomeBlock {
                    rows: Some(200),
                    ..block("m", HomeBlockKind::Manage, 3)
                },
                HomeBlock {
                    rows: Some(12),
                    ..block("r", HomeBlockKind::Recent, 3)
                },
            ],
        }],
    };

    let saved = set_home_layout(&world.pool, Some(layout))
        .await
        .unwrap()
        .unwrap();
    let rows: Vec<Option<u8>> = saved.lines[0].blocks.iter().map(|b| b.rows).collect();
    assert_eq!(rows, [Some(HOME_MIN_ROWS), Some(HOME_MAX_ROWS), Some(12)]);

    // A layout saved before #658 has no height: each block keeps its content's.
    queries::set(
        &world.pool,
        HOME_KEY,
        r#"{"lines":[{"blocks":[{"id":"g","kind":"graph","span":9}]}]}"#,
    )
    .await
    .unwrap();
    let read = home_layout(&world.pool).await.unwrap().unwrap();
    assert_eq!(read.lines[0].blocks[0].rows, None);
}
