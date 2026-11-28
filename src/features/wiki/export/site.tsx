import type { TFunction } from "i18next";
import type { CSSProperties, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { typeColor } from "@/features/card-types";
import { type Block, rows, statsRules } from "@/features/cards";
import { PATTERN_TILE, patternKey, patternScaleOf, patternShapes } from "@/features/maps/patterns";
import { objectPosition } from "@/features/media/focus";
import { formatDate } from "@/features/timelines/calendar";
import {
  eraBands,
  extent,
  frame,
  framed,
  itemEnd,
  labelled,
  lanes,
  ticks,
  xOf,
} from "@/features/timelines/scale";
import { calendarWords } from "@/features/timelines/useCalendar";
import type {
  CardProperty,
  CardType,
  MapPin,
  Timeline,
  TimelineItem,
  WikiPage,
  Map as WorldMap,
} from "@/lib/bindings";
import { featuredPages } from "../pages";
import type { CardData, MapData, SiteData, TimelineData } from "./collect";
import { type MentionTarget, textHtml } from "./text";

/**
 * The exported site's pages (ADR 0008): static versions of the wiki's pages,
 * rendered to HTML. Links are relative (`index.html`, `pages/<id>.html`,
 * `assets/<id>`), so the folder opens with a double click, offline.
 */

/** What every page of the site needs. */
export type SiteContext = {
  data: SiteData;
  t: TFunction;
  language: string;
  /** "" for `index.html`, "../" for a page in `pages/`. */
  base: string;
  /** Ids of the wiki's pages. */
  pageIds: Set<string>;
};

export function pageFile(id: string): string {
  return `pages/${id}.html`;
}

function href(ctx: SiteContext, id: string): string {
  return `${ctx.base}${pageFile(id)}`;
}

/**
 * An image's file name in the site: the start of its hash and its extension,
 * as the Rust side copies it (short paths stay under Windows' 260 characters).
 */
export function assetFile(id: string): string {
  const [hash = "", extension] = id.split(".", 2);
  return extension === undefined ? hash.slice(0, 16) : `${hash.slice(0, 16)}.${extension}`;
}

function asset(ctx: SiteContext, id: string): string {
  return `${ctx.base}assets/${assetFile(id)}`;
}

function typeOf(ctx: SiteContext, id: string | null): CardType | undefined {
  return ctx.data.types.find((type) => type.id === id);
}

/** The images a page set needs, to copy into `assets/`. */
export function usedAssets(data: SiteData): string[] {
  const ids = new Set<string>();
  const add = (id: string | null | undefined) => {
    if (id) ids.add(id);
  };
  add(data.settings.bannerAssetId);
  for (const page of data.pages) add(page.imageAssetId);
  for (const card of data.cards) add(card.imageAssetId);
  for (const { blocks } of data.cardPages) {
    for (const block of blocks) {
      if (block.type === "image") for (const image of block.images) add(image.assetId);
    }
  }
  for (const map of data.maps.values()) add(map.backgroundAssetId);
  for (const timeline of data.timelines.values()) {
    for (const item of timeline.items) if (!item.hidden) add(item.imageAssetId);
  }
  return [...ids];
}

/** A whole page: `<!doctype html>` and the static markup. */
export function renderDocument(element: ReactNode): string {
  return `<!doctype html>\n${renderToStaticMarkup(element)}`;
}

export function SiteDocument({
  ctx,
  title,
  children,
}: {
  ctx: SiteContext;
  title: string;
  children: ReactNode;
}) {
  return (
    <html lang={ctx.language}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <link rel="icon" type="image/svg+xml" href={`${ctx.base}favicon.svg`} />
        <link rel="stylesheet" href={`${ctx.base}fonts.css`} />
        <link rel="stylesheet" href={`${ctx.base}style.css`} />
        <script src={`${ctx.base}search.js`} defer />
        <script src={`${ctx.base}site.js`} defer />
      </head>
      <body data-base={ctx.base}>
        <SiteNav ctx={ctx} />
        {children}
        <footer className="site-footer">{ctx.t("wiki.export.footer")}</footer>
      </body>
    </html>
  );
}

/** The bar of every page: the wiki's name, the pages by type, the search. */
function SiteNav({ ctx }: { ctx: SiteContext }) {
  const { t, data } = ctx;
  const byTitle = (a: WikiPage, b: WikiPage) => a.title.localeCompare(b.title);
  const groups = [
    ...data.types.map((type) => ({
      key: type.id,
      label: type.name,
      pages: data.pages.filter((page) => page.kind === "card" && page.typeId === type.id),
    })),
    {
      key: "none",
      label: t("cards.noType"),
      pages: data.pages.filter(
        (page) => page.kind === "card" && !data.types.some((type) => type.id === page.typeId),
      ),
    },
    {
      key: "maps",
      label: t("wiki.bar.maps"),
      pages: data.pages.filter((page) => page.kind === "map"),
    },
    {
      key: "timelines",
      label: t("wiki.bar.timelines"),
      pages: data.pages.filter((page) => page.kind === "timeline"),
    },
  ].filter((group) => group.pages.length > 0);
  return (
    <nav className="site-nav" aria-label={t("wiki.bar.label")}>
      <a className="site-title" href={`${ctx.base}index.html`}>
        {data.title}
      </a>
      {groups.length > 0 && (
        <details className="site-pages">
          <summary>{t("wiki.bar.pages")}</summary>
          <div className="site-pages-list">
            {groups.map((group) => (
              <section key={group.key}>
                <h2>{group.label}</h2>
                <ul>
                  {[...group.pages].sort(byTitle).map((page) => (
                    <li key={page.id}>
                      <a href={href(ctx, page.id)}>{page.title}</a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </details>
      )}
      <SearchBox ctx={ctx} placeholder={t("wiki.bar.search")} />
    </nav>
  );
}

/** A search field; `site.js` fills its results from `search.js`. */
function SearchBox({ ctx, placeholder }: { ctx: SiteContext; placeholder: string }) {
  return (
    <search className="site-search">
      <input type="search" placeholder={placeholder} aria-label={placeholder} />
      <ul className="site-results" aria-label={ctx.t("wiki.home.results")} hidden />
      <p className="site-noresult" hidden>
        {ctx.t("wiki.home.noResult")}
      </p>
    </search>
  );
}

function Paragraphs({ text }: { text: string }) {
  return text
    .split(/\n{2,}/)
    .filter((part) => part.trim() !== "")
    .map((part, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: static paragraphs, never reordered.
      <p key={index}>{part}</p>
    ));
}

export function HomePage({ ctx }: { ctx: SiteContext }) {
  const { data, t } = ctx;
  const featured = featuredPages(data.settings.featured, data.pages);
  const slides = featured.filter((page) => page.imageAssetId);
  return (
    <SiteDocument ctx={ctx} title={data.title}>
      <main className="home">
        {slides.length > 0 && (
          <section className="hero" aria-label={t("wiki.hero.label")}>
            {slides.map((page, index) => (
              <a key={page.id} href={href(ctx, page.id)} className="hero-slide" hidden={index > 0}>
                <img
                  src={asset(ctx, page.imageAssetId ?? "")}
                  alt=""
                  style={{ objectPosition: objectPosition(page.imageFocus) }}
                />
                <span>{page.title}</span>
              </a>
            ))}
          </section>
        )}
        <div className="home-main">
          {data.settings.bannerAssetId && (
            <img
              className="banner"
              src={asset(ctx, data.settings.bannerAssetId)}
              alt=""
              style={{ objectPosition: objectPosition(data.settings.bannerFocus) }}
            />
          )}
          <h1>{data.title}</h1>
          <div className="description">
            <Paragraphs text={data.settings.description} />
          </div>
          <SearchBox ctx={ctx} placeholder={t("wiki.home.search", { title: data.title })} />
          {featured.length > 0 && (
            <section className="featured">
              <h2>{t("wiki.grid.title")}</h2>
              <ul className="tiles">
                {featured.map((page) => (
                  <li key={page.id}>
                    <a href={href(ctx, page.id)} className="tile">
                      {page.imageAssetId && (
                        <img
                          src={asset(ctx, page.imageAssetId)}
                          alt=""
                          style={{ objectPosition: objectPosition(page.imageFocus) }}
                        />
                      )}
                      <span>{page.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </SiteDocument>
  );
}

function mentionTarget(ctx: SiteContext): MentionTarget {
  return (id) => {
    const card = ctx.data.cards.find((candidate) => candidate.id === id);
    if (!card) return null;
    return { name: card.title, href: ctx.pageIds.has(id) ? href(ctx, id) : null };
  };
}

/** A card or map by its id: a link to its page, or its name only. */
function DocumentName({ ctx, id, name }: { ctx: SiteContext; id: string; name: string }) {
  return ctx.pageIds.has(id) ? <a href={href(ctx, id)}>{name}</a> : <span>{name}</span>;
}

function PropertyValue({ ctx, property }: { ctx: SiteContext; property: CardProperty }) {
  const value = property.value;
  if (!value) return null;
  if (value.kind === "text") return <>{value.value}</>;
  if (value.kind === "number") return <>{value.value ?? ""}</>;
  if (value.kind === "select") {
    const { options } = property.definition;
    return (
      <>
        {options
          .filter((option) => value.value.includes(option.id))
          .map((option) => option.label)
          .join(", ")}
      </>
    );
  }
  if (value.kind === "date") {
    const { days, precision } = value.value;
    return <>{formatDate(ctx.data.calendar, days, precision, calendarWords(ctx.t))}</>;
  }
  const ids = value.kind === "card" ? [value.value] : value.value;
  const names = ids.flatMap((id) => {
    const card = ctx.data.cards.find((candidate) => candidate.id === id);
    return card ? [{ id, name: card.title }] : [];
  });
  return (
    <>
      {names.map(({ id, name }, index) => (
        <span key={id}>
          {index > 0 && ", "}
          <DocumentName ctx={ctx} id={id} name={name} />
        </span>
      ))}
    </>
  );
}

function BlockView({ ctx, block }: { ctx: SiteContext; block: Block }) {
  const { t } = ctx;
  if (block.type === "text") {
    return (
      <div
        className="prose"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: TipTap's own HTML of the card's text.
        dangerouslySetInnerHTML={{ __html: textHtml(block.doc, mentionTarget(ctx)) }}
      />
    );
  }
  if (block.type === "image") {
    return (
      <div className="gallery">
        {block.images.map((image) => (
          <figure key={image.id}>
            <img src={asset(ctx, image.assetId)} alt={image.caption} />
            {image.caption && <figcaption>{image.caption}</figcaption>}
          </figure>
        ))}
      </div>
    );
  }
  if (block.type === "timeline") {
    const timeline = block.timelineId ? ctx.data.timelines.get(block.timelineId) : undefined;
    if (!timeline) return null;
    return (
      <figure className="timeline-block">
        <TimelineDrawing ctx={ctx} timeline={timeline} />
        <figcaption>
          <DocumentName ctx={ctx} id={timeline.id} name={timeline.title} />
        </figcaption>
      </figure>
    );
  }
  if (block.type === "map") {
    const map = block.mapId ? ctx.data.maps.get(block.mapId) : undefined;
    if (!map) return null;
    return (
      <figure className="map-block">
        <MapDrawing ctx={ctx} map={map} />
        <figcaption>
          <DocumentName ctx={ctx} id={map.id} name={map.title} />
        </figcaption>
      </figure>
    );
  }
  const { ABILITIES, SKILLS, formatBonus, modifier, skillBonus } = statsRules;
  return (
    <section className="stats" aria-label={t("stats.title")}>
      <dl className="abilities">
        {ABILITIES.map((ability) => (
          <div key={ability}>
            <dt>{t(`stats.abilityShort.${ability}`)}</dt>
            <dd>
              {`${block.abilities[ability]} (${formatBonus(modifier(block.abilities[ability]))})`}
            </dd>
          </div>
        ))}
      </dl>
      <dl className="stats-lines">
        {block.armorClass !== null && (
          <div>
            <dt>{t("stats.armorClass")}</dt>
            <dd>{block.armorClass}</dd>
          </div>
        )}
        {block.hitPoints !== null && (
          <div>
            <dt>{t("stats.hitPoints")}</dt>
            <dd>
              {block.hitPoints}
              {block.hitDice && ` (${block.hitDice})`}
            </dd>
          </div>
        )}
        {block.speed && (
          <div>
            <dt>{t("stats.speed")}</dt>
            <dd>{block.speed}</dd>
          </div>
        )}
        <div>
          <dt>{t("stats.proficiencyBonus")}</dt>
          <dd>{formatBonus(block.proficiencyBonus)}</dd>
        </div>
        {block.skills.length > 0 && (
          <div>
            <dt>{t("stats.skillsShort")}</dt>
            <dd>
              {SKILLS.filter((skill) => block.skills.includes(skill.key))
                .map(
                  (skill) =>
                    `${t(`stats.skill.${skill.key}`)} ${formatBonus(
                      skillBonus(block.abilities[skill.ability], true, block.proficiencyBonus),
                    )}`,
                )
                .join(", ")}
            </dd>
          </div>
        )}
      </dl>
      {block.actions.length > 0 && (
        <>
          <h3>{t("stats.actions")}</h3>
          {block.actions.map((action) => (
            <p key={action.id}>
              <strong>{`${action.name}.`}</strong> {action.description}
            </p>
          ))}
        </>
      )}
    </section>
  );
}

export function CardPageView({ ctx, card }: { ctx: SiteContext; card: CardData }) {
  const { t } = ctx;
  const type = typeOf(ctx, card.card.typeId);
  const parent = type?.parentId ? typeOf(ctx, type.parentId) : undefined;
  const shownProperties = card.properties.filter((property) => property.value !== null);
  const cited = card.backlinks.filter((backlink) => ctx.pageIds.has(backlink.sourceId));
  return (
    <SiteDocument ctx={ctx} title={`${card.card.title} — ${ctx.data.title}`}>
      <main className="page card-page">
        {card.card.imageAssetId && (
          <img className="card-image" src={asset(ctx, card.card.imageAssetId)} alt="" />
        )}
        <article>
          <h1>{card.card.title}</h1>
          {type && (
            <p className="card-type" style={{ "--type": typeColor(type.color) } as CSSProperties}>
              {parent ? `${parent.name} › ${type.name}` : type.name}
            </p>
          )}
          {shownProperties.length > 0 && (
            <dl className="properties" aria-label={t("properties.title")}>
              {shownProperties.map((property) => (
                <div key={property.definition.id}>
                  <dt>{property.definition.label}</dt>
                  <dd>
                    <PropertyValue ctx={ctx} property={property} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {rows(card.blocks).map((row, index) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: static rows, never reordered.
              key={index}
              className="block-row"
              style={{
                gridTemplateColumns: row.blocks.map((block) => `${block.width ?? 1}fr`).join(" "),
              }}
            >
              {row.blocks.map((block) => (
                <BlockView key={block.id} ctx={ctx} block={block} />
              ))}
            </div>
          ))}
          {cited.length > 0 && (
            <section className="cited">
              <h2>{t("backlinks.title")}</h2>
              <ul>
                {cited.map((backlink) => (
                  <li key={backlink.sourceId}>
                    <a href={href(ctx, backlink.sourceId)}>{backlink.sourceTitle}</a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      </main>
    </SiteDocument>
  );
}

/** A map drawn read only: its background, visible zones, texts and pins. */
function MapDrawing({ ctx, map }: { ctx: SiteContext; map: WorldMap }) {
  const { content } = map;
  const hidden = new Set(content.layers.filter((layer) => !layer.visible).map((layer) => layer.id));
  const pins = content.pins.filter((pin) => !hidden.has(pin.layerId));
  const zones = content.zones.filter((zone) => !hidden.has(zone.layerId));
  const at = (x: number | null, y: number | null): CSSProperties => ({
    left: `${(x ?? 0) * 100}%`,
    top: `${(y ?? 0) * 100}%`,
  });
  return (
    <div className="map" style={{ aspectRatio: `${map.width} / ${map.height}` }}>
      {map.backgroundAssetId && <img src={asset(ctx, map.backgroundAssetId)} alt="" />}
      <svg viewBox={`0 0 ${map.width} ${map.height}`} preserveAspectRatio="none" aria-hidden="true">
        <ZonePatterns map={map} zones={zones} />
        {zones.map((zone) => (
          <polygon
            key={zone.id}
            points={zone.points
              .map(([x, y]) => `${(x ?? 0) * map.width},${(y ?? 0) * map.height}`)
              .join(" ")}
            style={{
              fill:
                zone.pattern === "solid"
                  ? typeColor(zone.fillColor)
                  : `url(#${patternKey(zone.pattern, zone.fillColor, patternScaleOf(zone))})`,
              fillOpacity: zone.opacity ?? 0.35,
              stroke: typeColor(zone.fillColor),
            }}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {content.zones
        .filter((zone) => !hidden.has(zone.layerId) && zone.label)
        .map((zone) => {
          const xs = zone.points.map(([x]) => x ?? 0);
          const ys = zone.points.map(([, y]) => y ?? 0);
          const center = {
            x: xs.reduce((a, b) => a + b, 0) / xs.length,
            y: ys.reduce((a, b) => a + b, 0) / ys.length,
          };
          return (
            <span key={zone.id} className="map-label" style={at(center.x, center.y)}>
              {zone.label}
            </span>
          );
        })}
      {content.texts
        .filter((text) => !hidden.has(text.layerId))
        .map((text) => (
          <span
            key={text.id}
            className="map-text"
            style={{
              ...at(text.x, text.y),
              fontSize: `${((text.style.size ?? 16) / map.width) * 100}cqw`,
            }}
          >
            {text.text}
          </span>
        ))}
      {pins.map((pin) => (
        <MapPinView key={pin.id} ctx={ctx} pin={pin} style={at(pin.x, pin.y)} />
      ))}
    </div>
  );
}

/** The map's width the patterns are sized for in the site: a tile looks as in the app at this width. */
const PATTERN_REFERENCE_WIDTH = 1000;

/**
 * The fill patterns of the zones (#625), in the map's image units: a tile
 * of the app's size and the zone's scale, for a map shown about
 * {@link PATTERN_REFERENCE_WIDTH} px wide.
 */
function ZonePatterns({ map, zones }: { map: WorldMap; zones: WorldMap["content"]["zones"] }) {
  const unit = map.width / PATTERN_REFERENCE_WIDTH;
  const patterns = new Map<string, { zone: (typeof zones)[number]; scale: number }>();
  for (const zone of zones) {
    if (zone.pattern === "solid") continue;
    const scale = patternScaleOf(zone);
    patterns.set(patternKey(zone.pattern, zone.fillColor, scale), { zone, scale });
  }
  if (patterns.size === 0) return null;
  return (
    <defs>
      {[...patterns].map(([id, { zone, scale }]) => {
        const color = typeColor(zone.fillColor);
        return (
          <pattern
            key={id}
            id={id}
            patternUnits="userSpaceOnUse"
            width={PATTERN_TILE}
            height={PATTERN_TILE}
            patternTransform={`scale(${Number((scale * unit).toFixed(4))})`}
          >
            {zone.pattern !== "solid" &&
              patternShapes(zone.pattern).map((shape) =>
                shape.tag === "path" ? (
                  <path
                    key={shape.d}
                    d={shape.d}
                    strokeWidth={shape.strokeWidth}
                    style={{ stroke: color, fill: color }}
                  />
                ) : (
                  <circle
                    key="dot"
                    cx={shape.cx}
                    cy={shape.cy}
                    r={shape.r}
                    style={{ stroke: color, fill: color }}
                  />
                ),
              )}
          </pattern>
        );
      })}
    </defs>
  );
}

function MapPinView({ ctx, pin, style }: { ctx: SiteContext; pin: MapPin; style: CSSProperties }) {
  const card = pin.cardId ? ctx.data.cards.find((candidate) => candidate.id === pin.cardId) : null;
  const type = card ? typeOf(ctx, card.typeId) : undefined;
  const color = typeColor(card ? (type?.color ?? "slate") : pin.color);
  const label = card ? card.title : pin.label;
  const content = (
    <>
      <span className="pin-disc" style={{ backgroundColor: color }}>
        {card?.imageAssetId && <img src={asset(ctx, card.imageAssetId)} alt="" />}
      </span>
      {label && <span className="pin-label">{label}</span>}
    </>
  );
  return card && ctx.pageIds.has(card.id) ? (
    <a className="pin" href={href(ctx, card.id)} style={style}>
      {content}
    </a>
  ) : (
    <span className="pin" style={style}>
      {content}
    </span>
  );
}

export function MapPageView({ ctx, map }: { ctx: SiteContext; map: MapData }) {
  const { t } = ctx;
  const content = map.map.content;
  const hidden = new Set(content.layers.filter((layer) => !layer.visible).map((layer) => layer.id));
  const linked = ctx.data.pages
    .filter((page) =>
      content.pins.some((pin) => !hidden.has(pin.layerId) && pin.cardId === page.id),
    )
    .sort((a, b) => a.title.localeCompare(b.title));
  return (
    <SiteDocument ctx={ctx} title={`${map.map.title} — ${ctx.data.title}`}>
      <main className="page map-page">
        <h1>{map.map.title}</h1>
        <MapDrawing ctx={ctx} map={map.map} />
        {linked.length > 0 && (
          <section className="cited">
            <h2>{t("wiki.map.onMap")}</h2>
            <ul>
              {linked.map((page) => (
                <li key={page.id}>
                  <a href={href(ctx, page.id)}>{page.title}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </SiteDocument>
  );
}

/** The drawing's width in « pixels », turned into percentages: it fits any width. */
const DRAWING = 1000;
const LEVEL = 2.4;

/** An item's name: its own, or its card's. */
function nameOf(ctx: SiteContext, item: TimelineItem): string {
  return item.title.trim() || ctx.data.cards.find((card) => card.id === item.cardId)?.title || "";
}

/**
 * A timeline drawn without script (M11 step 11.6), after the app's axis
 * view: the axis and its graduation, the eras as bands, each item a dot
 * with its name in a bubble (a link to its card's page when it has one).
 * Positions are percentages, so it fits the page's width.
 */
function TimelineDrawing({ ctx, timeline }: { ctx: SiteContext; timeline: Timeline }) {
  const calendar = ctx.data.calendar;
  const words = calendarWords(ctx.t);
  const items = timeline.items.filter((item) => !item.hidden);
  // Its bounds (#623) where set, widened to the items outside them.
  const bounded = framed(calendar, { items, bounds: timeline.bounds });
  const shown = extent(calendar, items);
  if (!bounded || !shown) return null;
  const span = {
    from: Math.min(bounded.from, shown.from),
    to: Math.max(bounded.to, shown.to),
  };
  const view = frame(span.from, span.to, DRAWING, 80, 160);
  const percent = (day: number) => `${(xOf(view, day) / DRAWING) * 100}%`;
  const levelOf = lanes(items, (item) => {
    const at = xOf(view, item.start);
    const half = (nameOf(ctx, item).length * 7 + 30) / 2;
    return { left: at - half - 6, right: at + half + 6 };
  });
  const levels = Math.max(1, ...[...levelOf.values()].map((level) => level + 1));
  const graduation = ticks(calendar, view, DRAWING, words);
  const written = labelled(graduation, (day) => xOf(view, day), "center");
  const bands = eraBands(calendar).filter(
    (band) => (band.to ?? Number.POSITIVE_INFINITY) >= view.start,
  );
  return (
    <div
      className="timeline"
      style={{ "--levels": levels, "--level": `${LEVEL}rem` } as CSSProperties}
    >
      {bands.map((band) => (
        <div
          key={band.era.startYear}
          className="era"
          style={{
            left: percent(Math.max(band.from, view.start)),
            right: band.to === null ? 0 : `${100 - (xOf(view, band.to + 1) / DRAWING) * 100}%`,
          }}
        >
          <span>{band.era.name || band.era.abbreviation}</span>
        </div>
      ))}
      <div className="axis" />
      {graduation.map((tick) => (
        <span
          key={tick.day}
          className={tick.major ? "tick major" : "tick"}
          style={{ left: percent(tick.day) }}
        >
          {written.has(tick.day) ? tick.label : null}
        </span>
      ))}
      {items.map((item) => {
        const level = levelOf.get(item.id) ?? 0;
        const name = nameOf(ctx, item);
        const bubble = { left: percent(item.start), "--at": level } as CSSProperties;
        return (
          <div
            key={item.id}
            className="item"
            style={{ "--item": typeColor(item.color) } as CSSProperties}
          >
            {item.end !== null && (
              <span
                className="segment"
                style={{
                  left: percent(item.start),
                  width: `${Math.max(0.4, ((xOf(view, itemEnd(calendar, item) + 1) - xOf(view, item.start)) / DRAWING) * 100)}%`,
                }}
              />
            )}
            <span className="stem" style={bubble} />
            <span className="dot" style={{ left: percent(item.start) }} />
            {item.cardId && ctx.pageIds.has(item.cardId) ? (
              <a className="bubble" style={bubble} href={href(ctx, item.cardId)}>
                {name}
              </a>
            ) : (
              <span className="bubble" style={bubble}>
                {name}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function TimelinePageView({ ctx, timeline }: { ctx: SiteContext; timeline: TimelineData }) {
  const { t } = ctx;
  const calendar = ctx.data.calendar;
  const words = calendarWords(t);
  const items = timeline.timeline.items.filter((item) => !item.hidden);
  const dates = (item: TimelineItem) => {
    const start = formatDate(calendar, item.start, item.precision, words);
    return item.end === null
      ? start
      : `${start} – ${formatDate(calendar, item.end, item.precision, words)}`;
  };
  return (
    <SiteDocument ctx={ctx} title={`${timeline.timeline.title} — ${ctx.data.title}`}>
      <main className="page timeline-page">
        <h1>{timeline.timeline.title}</h1>
        <TimelineDrawing ctx={ctx} timeline={timeline.timeline} />
        <section className="chronicle">
          <h2>{t("wiki.timeline.chronicle")}</h2>
          {items.length === 0 ? (
            <p>{t("wiki.timeline.empty")}</p>
          ) : (
            <ol>
              {items.map((item) => {
                const card = ctx.data.cards.find((each) => each.id === item.cardId);
                const image = item.imageAssetId ?? card?.imageAssetId ?? null;
                return (
                  <li key={item.id}>
                    {image ? <img src={asset(ctx, image)} alt="" /> : null}
                    <div>
                      <span className="when">{dates(item)}</span>
                      <DocumentName
                        ctx={ctx}
                        id={item.cardId ?? item.id}
                        name={nameOf(ctx, item)}
                      />
                      {item.description ? <Paragraphs text={item.description} /> : null}
                      {(() => {
                        const names = (timeline.timeline.links ?? [])
                          .filter((link) => link.from === item.id)
                          .flatMap((link) => {
                            const target = items.find((each) => each.id === link.to);
                            return target ? [nameOf(ctx, target)] : [];
                          });
                        return names.length > 0 ? (
                          <p className="leads">
                            {t("wiki.timeline.leadsTo", { names: names.join(", ") })}
                          </p>
                        ) : null;
                      })()}
                      {(item.tags ?? []).length > 0 ? (
                        <ul className="tags">
                          {(item.tags ?? []).map((tag) => (
                            <li key={tag}>{tag}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </main>
    </SiteDocument>
  );
}
