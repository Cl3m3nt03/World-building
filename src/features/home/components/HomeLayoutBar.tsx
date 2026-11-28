import { Check, LayoutDashboard, Plus, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToasts } from "@/app/stores/toasts";
import { Button } from "@/components/ui/button";
import type { HomeBlock, HomeBlockKind, HomeLayout } from "@/lib/bindings";
import { useHomeLayout } from "../hooks/useHomeLayout";
import { add, addableKinds, type BlockOptions, remove } from "../layout/model";
import { useBlockTitle } from "./HomeBlocks";
import { AddBlockMenu } from "./HomeLayoutView";

/**
 * The Home's layout and its layout mode: add a block (focus on its handle),
 * remove one or reset the layout, each with « Annuler » in a notification.
 */
export function useHomeEditing() {
  const { t } = useTranslation();
  const show = useToasts((state) => state.show);
  const { layout, customized, saved, update, replace } = useHomeLayout();
  const [editing, setEditing] = useState(false);
  const title = useBlockTitle();

  const addBlock = (kind: HomeBlockKind, lineIndex: number | null, options?: BlockOptions) => {
    let id = "";
    update((previous) => {
      const added = add(previous, kind, lineIndex, undefined, options);
      id = added.id;
      return added.layout;
    });
    return id;
  };

  const removeBlock = (block: HomeBlock) => {
    const before: HomeLayout = layout;
    update((previous) => remove(previous, block.id));
    const name = title(block);
    show({
      message: t("home.layout.removed", { name }),
      action: {
        label: t("home.layout.undo"),
        altText: t("home.layout.undoRemove", { name }),
        run: () => replace(before),
      },
    });
  };

  const reset = () => {
    const before = saved();
    replace(null);
    show({
      message: t("home.layout.resetDone"),
      ...(before
        ? {
            action: {
              label: t("home.layout.undo"),
              altText: t("home.layout.undoReset"),
              run: () => replace(before),
            },
          }
        : {}),
    });
  };

  return {
    layout,
    customized,
    editing,
    setEditing,
    update,
    addable: addableKinds(layout),
    add: addBlock,
    remove: removeBlock,
    reset,
  };
}

type HomeEditing = ReturnType<typeof useHomeEditing>;

/**
 * « Modifier l'accueil », and in the layout mode: « Ajouter un bloc »,
 * « Rétablir la disposition » and « Terminé ». Entering the mode puts the
 * focus on « Terminé », leaving it on « Modifier l'accueil ».
 */
export function HomeLayoutBar({ state }: { state: HomeEditing }) {
  const { t } = useTranslation();
  const { editing, setEditing } = state;
  const done = useRef<HTMLButtonElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const entered = useRef(false);

  useEffect(() => {
    if (editing) done.current?.focus();
    else if (entered.current) edit.current?.focus();
    entered.current = editing;
  }, [editing]);

  if (!editing) {
    return (
      <Button
        ref={edit}
        variant="secondary"
        size="sm"
        className="rounded-full"
        onClick={() => setEditing(true)}
      >
        <LayoutDashboard />
        {t("home.layout.edit")}
      </Button>
    );
  }

  return (
    <div role="toolbar" aria-label={t("home.layout.toolbar")} className="flex flex-wrap gap-2">
      <AddBlockMenu
        kinds={state.addable}
        onAdd={(kind, options) => state.add(kind, null, options)}
        align="end"
      >
        <Button
          variant="secondary"
          size="sm"
          className="rounded-full"
          data-home-bar-add
          disabled={state.addable.length === 0}
          title={state.addable.length === 0 ? t("home.layout.addNone") : undefined}
        >
          <Plus />
          {t("home.layout.add")}
        </Button>
      </AddBlockMenu>
      <Button
        variant="ghost"
        size="sm"
        className="rounded-full"
        disabled={!state.customized}
        onClick={state.reset}
      >
        <RotateCcw />
        {t("home.layout.reset")}
      </Button>
      <Button
        ref={done}
        size="sm"
        className="rounded-full"
        data-home-bar-done
        onClick={() => setEditing(false)}
      >
        <Check />
        {t("home.layout.done")}
      </Button>
    </div>
  );
}
