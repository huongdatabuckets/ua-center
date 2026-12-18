"use client";

// Reports the user's grid changes (sort, row groups, shown columns) up to the page, which keeps them in the URL.
// Changes the grid makes itself after new props are ignored, so URL → grid → URL never loops.
import type { ColumnMovedEvent, ColumnRowGroupChangedEvent, ColumnVisibleEvent, GridApi, SortChangedEvent } from "ag-grid-community";
import { useCallback } from "react";
import { sameList } from "@/config/views";
import type { LeafRow } from "@/lib/data/types";
import type { GroupDimension } from "@/lib/metrics/aggregate";
import type { SortItem } from "@/lib/url-state/codec";
import { AUTO_GROUP_COL_ID, columnsFromState, sortFromState } from "./grid-model";

const PROGRAMMATIC_SOURCES = new Set(["api", "gridOptionsUpdated", "gridInitializing"]);
const sameSort = (a: readonly SortItem[], b: readonly SortItem[]) => JSON.stringify(a) === JSON.stringify(b);

interface ViewSyncInput {
  readonly metricIds: ReadonlySet<string>;
  readonly templateIds: readonly string[];
  readonly columns: readonly string[] | null;
  readonly groups: readonly GroupDimension[];
  readonly sort: readonly SortItem[];
  readonly onColumnsChange: (columns: string[] | null) => void;
  readonly onGroupsChange: (groups: GroupDimension[]) => void;
  readonly onSortChange: (sort: SortItem[]) => void;
}

export function useViewSync(input: ViewSyncInput) {
  const { metricIds, templateIds, columns, groups, sort, onColumnsChange, onGroupsChange, onSortChange } = input;

  const reportColumns = useCallback(
    (api: GridApi<LeafRow>) => {
      const next = columnsFromState(api.getColumnState(), metricIds, templateIds);
      if (JSON.stringify(next) !== JSON.stringify(columns)) onColumnsChange(next);
    },
    [metricIds, templateIds, columns, onColumnsChange],
  );

  const onSortChanged = useCallback(
    ({ api, source, columns: changed }: SortChangedEvent<LeafRow>) => {
      // The sort arrow takes room in the header: widen sorted columns so their names stay whole.
      const sorted = (changed ?? []).filter((col) => col.getSort() && col.getColId() !== AUTO_GROUP_COL_ID);
      if (sorted.length > 0) api.autoSizeColumns(sorted);
      if (PROGRAMMATIC_SOURCES.has(source)) return;
      const next = sortFromState(api.getColumnState());
      if (!sameSort(next, sort)) onSortChange(next);
    },
    [sort, onSortChange],
  );

  const onColumnRowGroupChanged = useCallback(
    ({ api, source }: ColumnRowGroupChangedEvent<LeafRow>) => {
      if (PROGRAMMATIC_SOURCES.has(source)) return;
      const next = api.getRowGroupColumns().map((col) => col.getColId() as GroupDimension);
      if (!sameList(next, groups)) onGroupsChange(next);
    },
    [groups, onGroupsChange],
  );

  const onColumnVisible = useCallback(
    ({ api, source }: ColumnVisibleEvent<LeafRow>) => {
      if (!PROGRAMMATIC_SOURCES.has(source)) reportColumns(api);
    },
    [reportColumns],
  );

  const onColumnMoved = useCallback(
    ({ api, source, finished }: ColumnMovedEvent<LeafRow>) => {
      if (finished && !PROGRAMMATIC_SOURCES.has(source)) reportColumns(api);
    },
    [reportColumns],
  );

  return { onSortChanged, onColumnRowGroupChanged, onColumnVisible, onColumnMoved };
}
