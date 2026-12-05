import type { ContentEditorPanelContext, ContentEditorPanelExtension } from "@emdash-cms/admin";
import { SeasonsManager } from "../components/SeasonsManager.tsx";

function SeriesPanel({ entry }: ContentEditorPanelContext) {
	return <SeasonsManager seriesId={entry.id} compact />;
}

export const contentEditorPanels = [
	{ id: "ma3ak-series-manager", title: "المواسم والحلقات", component: SeriesPanel, collections: ["tv"], order: 20 },
] satisfies readonly ContentEditorPanelExtension[];
