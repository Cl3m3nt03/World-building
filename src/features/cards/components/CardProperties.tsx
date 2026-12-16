import { Link as RouterLink } from "@tanstack/react-router";
import { Plus, Settings2, X } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppErrorMessage } from "@/components/AppErrorMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { typeColor, typeIcon, useCardTypes } from "@/features/card-types";
import {
  AddPropertyPopover,
  PropertyEditor,
  SortablePropertyList,
  useCardProperties,
  useReorderCardProperties,
  useSetPropertyValue,
} from "@/features/properties";
import type { CardProperty, PropertyValue } from "@/lib/bindings";
import { type DocumentLink, useDocumentLink } from "@/lib/documentLinks";
import { useSaveOnLeave } from "@/lib/pendingSaves";
import { useCardList } from "../hooks/useCards";
import { CardPicker } from "./CardPicker";
import { ChoiceValue, DateValueField } from "./ChoiceAndDateValues";

/** Delay before a typed value is saved. */
const SAVE_DELAY_MS = 500;

function toText(value: PropertyValue | null): string {
  if (!value) return "";
  if (value.kind === "text") return value.value;
  if (value.kind === "number") return value.value === null ? "" : String(value.value);
  return "";
}

/** The value a text field holds, for a property of `kind` (`null`: empty or unreadable). */
function fromText(kind: CardProperty["definition"]["kind"], text: string): PropertyValue | null {
  if (text.trim() === "") return null;
  if (kind === "number") {
    const number = Number(text.replace(",", "."));
    return Number.isFinite(number) ? { kind: "number", value: number } : null;
  }
  return { kind: "text", value: text };
}

/** Whether `text` is typed in a number field and is not a number. */
function isInvalid(kind: CardProperty["definition"]["kind"], text: string): boolean {
  return kind === "number" && text.trim() !== "" && fromText(kind, text) === null;
}

/** Cards a link value points to. */
function linkedIds(value: PropertyValue | null): string[] {
  if (value?.kind === "card") return [value.value];
  if (value?.kind === "cards") return value.value;
  return [];
}

/** A linked card: a link to its page, or its name only (`link` is `null`). */
function LinkedCard({
  link,
  title,
  icon,
}: {
  link: DocumentLink | null;
  title: string;
  icon: ReactNode;
}) {
  if (!link) {
    return (
      <span className="flex items-center gap-1.5">
        {icon}
        {title}
      </span>
    );
  }
  return (
    <RouterLink
      {...link}
      className="flex items-center gap-1.5 rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {icon}
      {title}
    </RouterLink>
  );
}

type FieldProps = { cardId: string; property: CardProperty; inputId: string };

/**
 * A text or number value, saved shortly after the last keystroke, on blur,
 * and when the field goes away without a blur (the card left, #614).
 *
 * The saved value is shown only when nothing typed could be lost by it: not
 * between the first keystroke and the blur (a number keeps what was typed,
 * "1,5", until then), nor while a typed value waits or is on its way (#621).
 * A field that is only focused still follows a change made elsewhere.
 */
function TextValue({ cardId, property, inputId }: FieldProps) {
  const { t } = useTranslation();
  const setValue = useSetPropertyValue(cardId);
  const { definition } = property;
  const saved = toText(property.value);
  const [text, setText] = useState(saved);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const invalid = isInvalid(definition.kind, text);

  /** The last value known to be saved. */
  const known = useRef(saved);
  /** Typed and not sent yet (`null`: nothing). */
  const typed = useRef<string | null>(null);
  /** The value sent last, until its save returns. */
  const sending = useRef<{ text: string; done: Promise<unknown> } | null>(null);
  /** From the first keystroke to the blur. */
  const editing = useRef(false);

  const showSaved = useCallback(() => {
    if (!editing.current && typed.current === null && sending.current === null) {
      setText(known.current);
    }
  }, []);
  useEffect(() => {
    known.current = saved;
    showSaved();
  }, [saved, showSaved]);

  // Returns the save in progress, awaited before the world or the window
  // closes. An unreadable number is not sent: it stays in the field.
  const save = () => {
    clearTimeout(timer.current);
    const value = typed.current;
    if (value === null || isInvalid(definition.kind, value)) return sending.current?.done;
    typed.current = null;
    const next = fromText(definition.kind, value);
    const nextText = toText(next);
    if (nextText === (sending.current?.text ?? known.current)) return sending.current?.done;
    const done = setValue.mutateAsync({ propertyId: definition.id, value: next }).then(
      () => {
        known.current = nextText;
        if (sending.current !== current) return;
        sending.current = null;
        showSaved();
      },
      () => {
        // Shown under the field (`setValue.error`); the value is sent again
        // with the next change or on the way out.
        if (sending.current !== current) return;
        sending.current = null;
        typed.current ??= value;
      },
    );
    const current = { text: nextText, done };
    sending.current = current;
    return done;
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useSaveOnLeave(save);

  return (
    <div className="flex flex-col gap-1">
      <Input
        id={inputId}
        aria-label={definition.label}
        value={text}
        placeholder={t("properties.emptyValue")}
        inputMode={definition.kind === "number" ? "decimal" : undefined}
        className="h-7 px-1.5 border-transparent bg-transparent shadow-none hover:border-border hover:bg-(--bz-field) focus-visible:bg-(--bz-field)"
        aria-invalid={invalid}
        onChange={(event) => {
          const value = event.target.value;
          setText(value);
          editing.current = true;
          typed.current = value;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void saveRef.current(), SAVE_DELAY_MS);
        }}
        onBlur={() => {
          editing.current = false;
          void save();
          showSaved();
        }}
      />
      {invalid && <p className="text-xs text-destructive">{t("properties.notANumber")}</p>}
      {setValue.isError && <AppErrorMessage error={setValue.error} />}
    </div>
  );
}

/** Link values as chips (each opens its card), with a picker to add or change. */
function LinkValue({ cardId, property }: FieldProps) {
  const { t } = useTranslation();
  const linkOf = useDocumentLink();
  const setValue = useSetPropertyValue(cardId);
  const cards = useCardList(false);
  const types = useCardTypes();
  const { definition } = property;
  const multiple = definition.kind === "cards";
  const ids = linkedIds(property.value);

  const save = (next: string[]) =>
    setValue.mutate({
      propertyId: definition.id,
      value:
        next.length === 0
          ? null
          : multiple
            ? { kind: "cards", value: next }
            : { kind: "card", value: next[0] as string },
    });

  return (
    <div className="flex flex-col gap-1">
      <ul aria-label={definition.label} className="flex flex-wrap items-center gap-1.5">
        {ids.map((id) => {
          const target = cards.data?.find((card) => card.id === id);
          const type = types.data?.find((candidate) => candidate.id === target?.typeId);
          const Icon = typeIcon(type?.icon ?? "shapes");
          return (
            <li
              key={id}
              className="flex items-center gap-1 rounded-full bg-secondary py-0.5 pr-0.5 pl-2.5 text-sm"
            >
              {target ? (
                <LinkedCard
                  link={linkOf("card", id)}
                  title={target.title}
                  icon={
                    <Icon
                      aria-hidden
                      className="size-3.5"
                      style={{ color: typeColor(type?.color ?? "slate") }}
                    />
                  }
                />
              ) : (
                <span className="text-muted-foreground italic">{t("properties.missingCard")}</span>
              )}
              <Button
                variant="ghost"
                size="icon-xs"
                className="rounded-full"
                aria-label={t("properties.removeLink", {
                  name: target?.title ?? t("properties.missingCard"),
                })}
                onClick={() => save(ids.filter((other) => other !== id))}
              >
                <X />
              </Button>
            </li>
          );
        })}
        {(multiple || ids.length === 0) && (
          <li>
            <CardPicker
              label={t("properties.pickFor", { name: definition.label })}
              allowedTypeIds={definition.targetTypeIds}
              excludeIds={[cardId, ...ids]}
              onPick={(picked) => save(multiple ? [...ids, picked] : [picked])}
            >
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                aria-label={t("properties.pickFor", { name: definition.label })}
              >
                <Plus />
                {multiple ? t("properties.addLink") : t("properties.chooseCard")}
              </Button>
            </CardPicker>
          </li>
        )}
      </ul>
      {setValue.isError && <AppErrorMessage error={setValue.error} />}
    </div>
  );
}

function PropertyRow({
  cardId,
  property,
  editorOpen,
  handle = null,
}: {
  cardId: string;
  property: CardProperty;
  /** The property was just added: its editor opens to name it. */
  editorOpen: boolean;
  /** Moves the row among the card's own properties. */
  handle?: ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  const types = useCardTypes();
  const { definition } = property;
  const link = definition.kind === "card" || definition.kind === "cards";
  const select = definition.kind === "select";

  return (
    <div className="group/property grid min-h-7 grid-cols-[8.5rem_1fr] items-center gap-x-2">
      {definition.owner.on === "card" ? (
        <div className="flex min-w-0 items-center gap-0.5">
          {handle}
          <PropertyEditor property={definition} types={types.data ?? []} defaultOpen={editorOpen}>
            <button
              type="button"
              aria-label={t("properties.edit", { name: definition.label })}
              className="flex min-w-0 items-center gap-1 truncate rounded-sm text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="truncate">{definition.label}</span>
              <Settings2 aria-hidden className="size-3 shrink-0" />
            </button>
          </PropertyEditor>
        </div>
      ) : link || select ? (
        <span className="truncate text-sm text-muted-foreground">{definition.label}</span>
      ) : (
        <label htmlFor={id} className="truncate text-sm text-muted-foreground">
          {definition.label}
        </label>
      )}
      {link ? (
        <LinkValue cardId={cardId} property={property} inputId={id} />
      ) : select ? (
        <ChoiceValue cardId={cardId} property={property} inputId={id} />
      ) : definition.kind === "date" ? (
        <DateValueField cardId={cardId} property={property} inputId={id} />
      ) : (
        <TextValue cardId={cardId} property={property} inputId={id} />
      )}
    </div>
  );
}

/**
 * "Properties" of a card: its type's, then its own, with their values. Only
 * its own have a handle: the order of the type's is set on the types screen,
 * for all its cards.
 */
export function CardProperties({ cardId }: { cardId: string }) {
  const { t } = useTranslation();
  const properties = useCardProperties(cardId);
  const types = useCardTypes();
  const [justCreated, setJustCreated] = useState<string | null>(null);
  const order = useReorderCardProperties(cardId);
  const shown = properties.data ?? [];
  const own = shown.filter((property) => property.definition.owner.on === "card");

  return (
    <section aria-label={t("properties.title")} className="flex flex-col">
      <h2 className="rubric pb-1.5">{t("properties.title")}</h2>
      {properties.error && <AppErrorMessage error={properties.error} />}
      {shown
        .filter((property) => property.definition.owner.on !== "card")
        .map((property) => (
          <PropertyRow
            key={property.definition.id}
            cardId={cardId}
            property={property}
            editorOpen={false}
          />
        ))}
      {own.length > 0 && (
        <SortablePropertyList
          items={own}
          idOf={(property) => property.definition.id}
          nameOf={(property) => property.definition.label}
          onReorder={order.reorder}
          label={t("properties.ownList")}
          className="flex flex-col"
        >
          {(property, handle) => (
            <PropertyRow
              cardId={cardId}
              property={property}
              editorOpen={property.definition.id === justCreated}
              handle={handle}
            />
          )}
        </SortablePropertyList>
      )}
      {order.error && <AppErrorMessage error={order.error} />}
      {properties.data && shown.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("properties.cardNone")}</p>
      )}
      <AddPropertyPopover
        owner={{ on: "card", cardId }}
        types={types.data ?? []}
        onCreated={(property) => setJustCreated(property.id)}
      />
    </section>
  );
}
