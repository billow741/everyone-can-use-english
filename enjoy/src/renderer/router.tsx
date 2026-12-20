import { createHashRouter, Navigate } from "react-router-dom";
import { Layout } from "@renderer/components";
import Vocabulary from "./pages/vocabulary";
import ErrorPage from "./pages/error-page";
import Landing from "./pages/landing";
import ResetPassword from "./pages/reset-password";
import Audio from "./pages/audio";
import Video from "./pages/video";
import Audios from "./pages/audios";
import Videos from "./pages/videos";
import Stories from "./pages/stories";
import Story from "./pages/story";
import Documents from "./pages/documents";
import Document from "./pages/document";
import Profile from "./pages/profile";
import User from "./pages/user";
import Home from "./pages/home";
import ContinuePage from "./pages/continue";
import ShadowingPage from "./pages/shadowing";
import CompanionPage from "./pages/companion";
import Community from "./pages/community";
import StoryPreview from "./pages/story-preview";
import Notes from "./pages/notes";
import PronunciationAssessmentsIndex from "./pages/pronunciation-assessments/index";
import PronunciationAssessmentsNew from "./pages/pronunciation-assessments/new";
import PronunciationAssessmentsShow from "./pages/pronunciation-assessments/show";
import AlphabetSongPage from "./pages/phonics/alphabet-song";
import PhonicsIndex from "./pages/phonics/index";
import PhonemesIndex from "./pages/phonemes/index";
import PhonemesParentPage from "./pages/phonemes/parent";
import FamiliesIndex from "./pages/families/index";
import PhonemeShow from "./pages/phonemes/show";
import DialoguesIndex from "./pages/dialogues/index";
import DialogueShow from "./pages/dialogues/show";
import Courses from "./pages/courses/index";
import Course from "./pages/courses/show";
import Chapter from "./pages/courses/chapter";
import Theater from "./pages/theater/index";
import TheaterShow from "./pages/theater/show";
import World from "./pages/world/index";
import WorldShow from "./pages/world/show";
import ListeningIndex from "./pages/listening/index";
import ListeningBook from "./pages/listening/book";
import ListeningPlayer from "./pages/listening/player";
import VoaIndex from "./pages/voa/index";
import FablesIndex from "./pages/fables/index";
import { ProtectedPage } from "./pages/protected-page";

// 邮箱找回兼容：邮件链接若建成根路径 ?token=…（无 hash 路由），转入重置落地页。
// 标准链接格式：https://app.sunnybridge.qzz.io/#/reset-password?token=…
if (typeof window !== "undefined") {
  const rootToken = new URLSearchParams(window.location.search).get("token");
  if (rootToken && !window.location.hash.includes("reset-password")) {
    window.location.hash = `#/reset-password?token=${encodeURIComponent(rootToken)}`;
  }
}

export default createHashRouter([
  {
    path: "/",
    element: <Layout />,
    errorElement: <ErrorPage />,
    children: [
      { path: "/landing", element: <Landing /> },
      { path: "/reset-password", element: <ResetPassword /> },
      {
        index: true,
        element: (
          <ProtectedPage>
            <Home />
          </ProtectedPage>
        ),
      },
      {
        path: "/continue",
        element: (
          <ProtectedPage>
            <ContinuePage />
          </ProtectedPage>
        ),
      },
      {
        path: "/shadowing",
        element: (
          <ProtectedPage>
            <ShadowingPage />
          </ProtectedPage>
        ),
      },
      {
        // 旧链接兼容：每日一句已并入跟读练习版块
        path: "/daily-sentence",
        element: (
          <ProtectedPage>
            <ShadowingPage />
          </ProtectedPage>
        ),
      },
      {
        path: "/companion",
        element: (
          <ProtectedPage>
            <CompanionPage />
          </ProtectedPage>
        ),
      },
      {
        path: "/courses",
        element: (
          <ProtectedPage>
            <Courses />
          </ProtectedPage>
        ),
      },
      {
        path: "/courses/:id",
        element: (
          <ProtectedPage>
            <Course />
          </ProtectedPage>
        ),
      },
      {
        path: "/courses/:id/chapters/:sequence",
        element: (
          <ProtectedPage>
            <Chapter />
          </ProtectedPage>
        ),
      },
      {
        path: "/theater",
        element: (
          <ProtectedPage>
            <Theater />
          </ProtectedPage>
        ),
      },
      {
        path: "/theater/:id",
        element: (
          <ProtectedPage>
            <TheaterShow />
          </ProtectedPage>
        ),
      },
      {
        path: "/world",
        element: (
          <ProtectedPage>
            <World />
          </ProtectedPage>
        ),
      },
      {
        path: "/world/:id",
        element: (
          <ProtectedPage>
            <WorldShow />
          </ProtectedPage>
        ),
      },
      {
        path: "/listening",
        element: (
          <ProtectedPage>
            <ListeningIndex />
          </ProtectedPage>
        ),
      },
      {
        path: "/listening/:book",
        element: (
          <ProtectedPage>
            <ListeningBook />
          </ProtectedPage>
        ),
      },
      {
        path: "/listening/:book/:chapter",
        element: (
          <ProtectedPage>
            <ListeningPlayer />
          </ProtectedPage>
        ),
      },
      {
        path: "/community",
        element: (
          <ProtectedPage>
            <Community />
          </ProtectedPage>
        ),
      },
      {
        path: "/users/:id",
        element: (
          <ProtectedPage>
            <User />
          </ProtectedPage>
        ),
      },
      {
        path: "/profile",
        element: (
          <ProtectedPage>
            <Profile />
          </ProtectedPage>
        ),
      },
      {
        path: "/pronunciation_assessments",
        element: (
          <ProtectedPage>
            <PronunciationAssessmentsIndex />
          </ProtectedPage>
        ),
      },
      {
        path: "/pronunciation_assessments/new",
        element: (
          <ProtectedPage>
            <PronunciationAssessmentsNew />
          </ProtectedPage>
        ),
      },
      {
        path: "/pronunciation_assessments/:id",
        element: (
          <ProtectedPage>
            <PronunciationAssessmentsShow />
          </ProtectedPage>
        ),
      },
      {
        path: "/dialogues",
        element: (
          <ProtectedPage>
            <DialoguesIndex />
          </ProtectedPage>
        ),
      },
      {
        path: "/dialogues/:lessonId",
        element: (
          <ProtectedPage>
            <DialogueShow />
          </ProtectedPage>
        ),
      },
      {
        path: "/phonics/alphabet-song",
        element: (
          <ProtectedPage>
            <AlphabetSongPage />
          </ProtectedPage>
        ),
      },
      {
        // 自然拼读目录页（2026-12-20 Roger 定版）：字母歌/音素卡/词族三入口等大
        path: "/phonics",
        element: (
          <ProtectedPage>
            <PhonicsIndex />
          </ProtectedPage>
        ),
      },
      {
        path: "/phonemes",
        element: (
          <ProtectedPage>
            <PhonemesIndex />
          </ProtectedPage>
        ),
      },
      {
        path: "/families",
        element: (
          <ProtectedPage>
            <FamiliesIndex />
          </ProtectedPage>
        ),
      },
      {
        path: "/phonemes/parent",
        element: (
          <ProtectedPage>
            <PhonemesParentPage />
          </ProtectedPage>
        ),
      },
      {
        path: "/phonemes/:id",
        element: (
          <ProtectedPage>
            <PhonemeShow />
          </ProtectedPage>
        ),
      },
      {
        path: "/vocabulary",
        element: (
          <ProtectedPage>
            <Vocabulary />
          </ProtectedPage>
        ),
      },
      {
        path: "/voa",
        element: (
          <ProtectedPage>
            <VoaIndex />
          </ProtectedPage>
        ),
      },
      {
        path: "/fables",
        element: (
          <ProtectedPage>
            <FablesIndex />
          </ProtectedPage>
        ),
      },
      {
        path: "/audios",
        element: (
          <ProtectedPage>
            <Audios />
          </ProtectedPage>
        ),
      },
      {
        path: "/audios/:id",
        element: (
          <ProtectedPage>
            <Audio />
          </ProtectedPage>
        ),
      },
      {
        path: "/videos",
        element: (
          <ProtectedPage>
            <Videos />
          </ProtectedPage>
        ),
      },
      {
        path: "/videos/:id",
        element: (
          <ProtectedPage>
            <Video />
          </ProtectedPage>
        ),
      },
      {
        path: "/documents",
        element: (
          <ProtectedPage>
            <Documents />
          </ProtectedPage>
        ),
      },
      {
        path: "/documents/:id",
        element: (
          <ProtectedPage>
            <Document />
          </ProtectedPage>
        ),
      },
      {
        path: "/stories",
        element: (
          <ProtectedPage>
            <Stories />
          </ProtectedPage>
        ),
      },
      {
        path: "/stories/:id",
        element: (
          <ProtectedPage>
            <Story />
          </ProtectedPage>
        ),
      },
      {
        path: "/stories/preview/:uri",
        element: (
          <ProtectedPage>
            <StoryPreview />
          </ProtectedPage>
        ),
      },
      {
        path: "/notes",
        element: (
          <ProtectedPage>
            <Notes />
          </ProtectedPage>
        ),
      },
    ],
  },
]);
