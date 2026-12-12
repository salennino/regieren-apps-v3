import type { AssistantMode, ResponseStyle } from "./types";

export const RESPONSE_STYLES: Record<ResponseStyle, { label: string; summary: string; temperature: number; directive: string }> = {
  precise: {
    label: "Precise",
    summary: "Crisp, rigorous, execution-focused answers.",
    temperature: 0.3,
    directive: "Keep answers crisp, rigorous, and technical without filler. State assumptions and prefer verifiable recommendations.",
  },
  balanced: {
    label: "Balanced",
    summary: "Clear reasoning with practical detail.",
    temperature: 0.7,
    directive: "Provide clear, balanced explanations with useful structure, concrete examples, and practical next steps.",
  },
  creative: {
    label: "Creative",
    summary: "Exploratory ideas and expressive output.",
    temperature: 1,
    directive: "Explore inventive approaches and non-obvious alternatives while keeping the result coherent and useful.",
  },
};

export const MODE_META: Record<AssistantMode, { label: string; title: string; subtitle: string; placeholder: string; eyebrow: string }> = {
  chat: {
    label: "Chat",
    title: "Think it through.",
    subtitle: "Automatic model routing for research, decisions, writing, vision, and questions that do not fit in a template.",
    placeholder: "Ask anything, or drop in an image to analyze…",
    eyebrow: "General intelligence",
  },
  code: {
    label: "Code",
    title: "Build the real thing.",
    subtitle: "Claude Code-compatible engineering with a 100k output ceiling, implementation, debugging, and live HTML previews.",
    placeholder: "Describe what you want to build or debug…",
    eyebrow: "Regieren Code",
  },
  imagine: {
    label: "Imagine",
    title: "Give ideas a form.",
    subtitle: "Art-direct original images with precise ratios and optional prompt refinement through Image Studio.",
    placeholder: "Describe a scene, subject, light, and visual style…",
    eyebrow: "Image Studio",
  },
};

export interface StarterPrompt {
  id: string;
  mode: AssistantMode;
  title: string;
  description: string;
  prompt: string;
  tag: string;
}

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: "decision-memo",
    mode: "chat",
    title: "Pressure-test a decision",
    description: "Turn uncertainty into a decision memo with tradeoffs and reversal points.",
    tag: "Strategy",
    prompt: "Help me pressure-test a decision I am facing. Ask me up to five focused questions first, then produce a one-page decision memo with the options, assumptions, second-order effects, a weighted tradeoff table, and the specific evidence that would change the recommendation.",
  },
  {
    id: "research-brief",
    mode: "chat",
    title: "Build a research map",
    description: "Separate what is known, contested, and still worth investigating.",
    tag: "Research",
    prompt: "Create a rigorous research plan for [topic]. Map the key sub-questions, identify likely consensus and contested claims, suggest primary-source types to consult, and finish with a searchable reading sequence. Clearly distinguish facts from hypotheses.",
  },
  {
    id: "rewrite-editor",
    mode: "chat",
    title: "Edit without flattening",
    description: "Sharpen structure and rhythm while preserving the writer’s voice.",
    tag: "Writing",
    prompt: "Act as a demanding but respectful editor. I will paste a draft below. Diagnose its argument, pacing, and voice before rewriting it. Preserve my natural phrasing, remove repetition, and explain the three edits that made the biggest difference.\n\nDRAFT:\n[paste your draft]",
  },
  {
    id: "learning-sprint",
    mode: "chat",
    title: "Design a learning sprint",
    description: "A practice-first plan calibrated to your current level and available time.",
    tag: "Learning",
    prompt: "Design a 14-day learning sprint for [skill]. My current level is [level] and I can practice [minutes] minutes per day. Use retrieval practice and increasingly difficult projects. Include daily outcomes, quick self-tests, common failure modes, and one final artifact that proves competence.",
  },
  {
    id: "react-component",
    mode: "code",
    title: "Engineer a React component",
    description: "Accessible behavior, edge states, tests, and clean component boundaries.",
    tag: "Frontend",
    prompt: "Build a production-ready React + TypeScript component for [component]. Include keyboard navigation, ARIA semantics, loading/empty/error states, controlled and uncontrolled usage where appropriate, and a concise test plan. Explain the state model before showing the complete implementation.",
  },
  {
    id: "debug-systematically",
    mode: "code",
    title: "Debug systematically",
    description: "Turn a vague defect into reproducible hypotheses and a durable fix.",
    tag: "Debugging",
    prompt: "Help me debug this failure without guessing. Here is the observed behavior, expected behavior, environment, and relevant code: [paste details]. Form a ranked hypothesis list, identify the smallest diagnostic for each, then propose a fix with regression tests. Flag any missing evidence explicitly.",
  },
  {
    id: "api-contract",
    mode: "code",
    title: "Design an API contract",
    description: "Resources, validation, idempotency, errors, and migration strategy.",
    tag: "Backend",
    prompt: "Design a production API for [product workflow]. Define resources and endpoints, request/response schemas, authorization boundaries, validation, idempotency, pagination, rate limits, and consistent errors. Include one full example request and discuss how the contract can evolve without breaking clients.",
  },
  {
    id: "html-prototype",
    mode: "code",
    title: "Create a live prototype",
    description: "A polished single-file HTML artifact you can preview immediately.",
    tag: "Prototype",
    prompt: "Create a complete single-file HTML prototype for a focused habit-tracking dashboard. Use semantic HTML, modern CSS, and vanilla JavaScript only. Include three sample habits, interactive check-ins, a seven-day progress view, responsive layouts, and reduced-motion support. Return the whole artifact in one html code block so I can preview it.",
  },
  {
    id: "editorial-still",
    mode: "imagine",
    title: "Editorial still life",
    description: "Tactile materials, directional light, and restrained art direction.",
    tag: "Photography",
    prompt: "An editorial still life of a brushed aluminum compass resting on folded ivory architectural drawings, one small vermilion thread crossing the frame, hard late-afternoon window light, deep precise shadows, medium-format photography, subtle film grain, quiet premium composition, no text.",
  },
  {
    id: "speculative-architecture",
    mode: "imagine",
    title: "Speculative architecture",
    description: "Believable structure in an impossible, atmospheric landscape.",
    tag: "Architecture",
    prompt: "A solitary concrete research station embedded into a black basalt coastline, cantilevered observatory above rough sea, warm light glowing from narrow windows, low silver mist, overcast blue hour, architecturally plausible details, wide cinematic composition, restrained color palette, photorealistic.",
  },
  {
    id: "character-sheet",
    mode: "imagine",
    title: "Character design sheet",
    description: "Consistent costume, silhouette, expression, and material studies.",
    tag: "Concept art",
    prompt: "Professional character concept sheet for a young urban botanist in a near-future coastal city, practical layered clothing with repaired canvas and recycled technical fabric, compact field tools, three poses and two expression studies, clean neutral background, refined linework, muted moss and clay palette, no captions.",
  },
  {
    id: "abstract-cover",
    mode: "imagine",
    title: "Abstract album artwork",
    description: "A distinctive visual system with strong form and controlled texture.",
    tag: "Graphic art",
    prompt: "Abstract album cover built from translucent amber glass ribbons intersecting a matte charcoal sphere, off-center composition, soft volumetric light, fine analog grain, Swiss modernist restraint, deep blacks and a single warm accent, square format, no lettering or logos.",
  },
];

export const ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const;
