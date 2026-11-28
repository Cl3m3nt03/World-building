import { Link, type LinkProps } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AssetImage, objectPosition } from "@/features/media";
import type { ImageFocus } from "@/lib/bindings";

/** A grid of tiles: as many columns of at least 9 rem as the block has room for. */
export const TILE_GRID = "grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3";

/**
 * A tile of a Home list (recent documents, chapters, cards of a type): its
 * image, cropped at its focal point, or else its emblem large on a paper
 * tinted with its colour; its name, then a line or two about it. The whole
 * tile is a link, and lifts under the pointer.
 */
export function HomeTile({
  link,
  label,
  imageAssetId,
  imageFocus,
  icon: Icon,
  color,
  title,
  children,
}: {
  link: LinkProps;
  /** The link's name, when the tile's text does not say enough. */
  label?: string;
  imageAssetId: string | null;
  imageFocus?: ImageFocus | null;
  icon: LucideIcon;
  /** A CSS colour (a token or a type's colour). */
  color: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <Link
      {...link}
      {...(label ? { "aria-label": label } : {})}
      className="group flex h-full flex-col overflow-hidden rounded-lg border border-border bg-(--bz-field) outline-none transition-[translate,box-shadow,border-color] duration-(--bz-duration-base) ease-atlas hover:-translate-y-0.5 hover:border-border-strong hover:shadow-(--bz-shadow-panel) focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none"
    >
      <div className="aspect-[4/3] overflow-hidden bg-muted">
        {imageAssetId ? (
          <AssetImage
            assetId={imageAssetId}
            alt=""
            className="size-full object-cover transition-transform group-hover:scale-105"
            style={{ objectPosition: objectPosition(imageFocus ?? undefined) }}
          />
        ) : (
          <div
            className="flex size-full items-center justify-center"
            style={{
              background: `radial-gradient(circle at 50% 45%, color-mix(in oklab, ${color} 16%, transparent), transparent 70%)`,
            }}
          >
            <Icon
              aria-hidden
              className="size-10 shrink-0 opacity-80 transition-transform duration-(--bz-duration-slow) ease-atlas group-hover:scale-110 motion-reduce:transition-none"
              style={{ color }}
            />
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-0.5 p-2">
        <span className="truncate font-heading font-semibold">{title}</span>
        {children}
      </div>
    </Link>
  );
}
