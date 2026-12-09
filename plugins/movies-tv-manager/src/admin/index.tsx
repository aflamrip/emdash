import type { PluginAdminExports } from "emdash";
import { ImportPage } from "./pages/ImportPage.tsx";
import { IntegrityPage } from "./pages/IntegrityPage.tsx";
import { ManagerPage } from "./pages/ManagerPage.tsx";
import { PeopleSlugsPage } from "./pages/PeopleSlugsPage.tsx";
import { contentEditorPanels } from "./panels/SeriesPanel.tsx";

export const pages: PluginAdminExports["pages"] = {
	"/manager": ManagerPage,
	"/import": ImportPage,
	"/integrity": IntegrityPage,
	"/people-slugs": PeopleSlugsPage,
};

export { contentEditorPanels };
