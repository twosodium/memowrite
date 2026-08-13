import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { BackupScheduler } from "./components/BackupScheduler";
import { ProjectLayout } from "./components/ProjectLayout";
import { LandingPage } from "./pages/LandingPage";
import { ProjectPage } from "./pages/ProjectPage";
import { ChapterEditorPage } from "./pages/ChapterEditorPage";
import { WikiDirectoryPage } from "./pages/WikiDirectoryPage";
import { WikiKindIndexPage } from "./pages/WikiKindIndexPage";
import { WikiPage } from "./pages/WikiPage";
import { GraphPage } from "./pages/GraphPage";
import { NovelPreviewPage } from "./pages/NovelPreviewPage";
import { ProjectOverviewPage } from "./pages/ProjectOverviewPage";
import { PlotSummaryPage } from "./pages/PlotSummaryPage";
import bookIcon from "./assets/book-icon.png";
import "./App.css";

function App() {
  return (
    <BrowserRouter>
      <div className="app-shell">
        <img
          className="app-brand-mark"
          src={bookIcon}
          alt=""
          width={40}
          height={40}
          draggable={false}
        />
        <BackupScheduler />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/project/:projectId" element={<ProjectLayout />}>
            <Route index element={<ProjectOverviewPage />} />
            <Route path="chapters" element={<ProjectPage />} />
            <Route path="chapter/:chapterId" element={<ChapterEditorPage />} />
            <Route path="manuscript" element={<NovelPreviewPage />} />
            <Route path="plot" element={<PlotSummaryPage />} />
            <Route
              path="todos"
              element={<Navigate to="../plot" replace />}
            />
            <Route path="wiki" element={<WikiDirectoryPage />} />
            <Route path="wiki/:kind" element={<WikiKindIndexPage />} />
            <Route path="wiki/:kind/:entryId" element={<WikiPage />} />
            <Route path="graph" element={<GraphPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}

export default App;
